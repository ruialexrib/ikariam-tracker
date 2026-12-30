import {metrics,utc,validateObservation,type Account,type Summary,type HistoryRow,type Measurement} from '../../../packages/shared/src/index.ts';
type Value = string|number|null;
export interface Statement {bind(...values:Value[]):Statement; first<T>():Promise<T|null>; all<T>():Promise<{results:T[]}>}
export interface Database {prepare(sql:string):Statement; batch(statements:Statement[]):Promise<{meta:{changes:number};results?:unknown[]}[]>}
export type Env = {DB:Database; GITHUB_RELEASES_TOKEN?:string; DEV_TOKEN?:string; TRACKER_TOKEN?:string; EXTENSION_TOKEN?:string; ANDROID_TOKEN?:string; DASHBOARD_TOKEN?:string; DASHBOARD_ORIGIN?:string; PASSIVE_FIXTURES?:string; PASSIVE_COLLECTION?:string};
type AccountRow = Account & {id:string};
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
const error=(message:string,status:number,diagnostic?:string)=>{const response=json({error:message},status);if(diagnostic)response.headers.set('X-Tracker-Diagnostic',diagnostic);return response};
class DiagnosticFailure extends Error{constructor(readonly code:string){super(code)}}
async function dbStep<T>(code:string,work:()=>Promise<T>):Promise<T>{try{return await work()}catch{throw new DiagnosticFailure(code)}}
const query=(db:Database,sql:string,...args:Value[])=>db.prepare(sql).bind(...args);
const selectMetrics=metrics.map(m=>'s.'+m).join(',');
const MAX_OBSERVATION_BYTES=16*1024;
class TooLarge extends Error{}
async function readObservationJson(req:Request):Promise<unknown>{
 const length=req.headers.get('Content-Length');if(length!==null&&Number(length)>MAX_OBSERVATION_BYTES)throw new TooLarge();
 const reader=req.body?.getReader();if(!reader)throw Error('Pedido vazio');
 const decoder=new TextDecoder('utf-8',{fatal:true});let bytes=0,text='';
 try{for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>MAX_OBSERVATION_BYTES){await reader.cancel();throw new TooLarge()}text+=decoder.decode(value,{stream:true})}text+=decoder.decode();return JSON.parse(text)}
 finally{reader.releaseLock()}
}
async function write(req:Request,db:Database,allowFixture=false,allowPassive=false):Promise<Response>{
 let o;try{o=validateObservation(await readObservationJson(req));if(o.source==='passive'&&!(o.kind==='account_seen'&&((allowFixture&&o.account.community==='pt'&&o.account.server_id.startsWith('fixture-'))||(allowPassive&&!o.account.server_id.startsWith('fixture-')))))throw Error('Recolha passiva ainda não ativada')}catch(e){if(e instanceof TooLarge)return error('Pedido demasiado grande',413);return error(e instanceof Error?e.message:'Pedido inválido',400)}
 const a=o.account;const payload=JSON.stringify(o);const now=new Date().toISOString();
 const statements=[
 query(db,`INSERT INTO accounts(id,community,server_id,player_id,display_name,name_at)
 SELECT ?,?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM observations WHERE event_id=?)
 ON CONFLICT(community,server_id,player_id) DO UPDATE SET display_name=excluded.display_name,name_at=excluded.name_at WHERE excluded.name_at>=accounts.name_at`,crypto.randomUUID(),a.community,a.server_id,a.player_id,a.display_name,o.observed_at,o.event_id),
 query(db,`INSERT INTO observations(event_id,account_id,kind,source,observed_at,received_at,payload)
 SELECT ?,id,?,?,?,?,? FROM accounts WHERE community=? AND server_id=? AND player_id=?
 ON CONFLICT(event_id) DO NOTHING`,o.event_id,o.kind,o.source,o.observed_at,now,payload,a.community,a.server_id,a.player_id),
 query(db,`INSERT INTO scores(event_id,${metrics.join(',')})
 SELECT event_id,${metrics.map(()=>'?').join(',')} FROM observations WHERE event_id=? AND payload=? AND ?=1
 ON CONFLICT(event_id) DO NOTHING`,...metrics.map(m=>o.scores[m]??null),o.event_id,payload,Object.keys(o.scores).length?1:0)
 ];
 const result=await db.batch(statements);
 const stored=await query(db,'SELECT account_id,payload,received_at FROM observations WHERE event_id=?',o.event_id).first<{account_id:string;payload:string;received_at:string}>();
 if(!stored||stored.payload!==payload)return error('Identificador de evento em conflito',409);
 return json({event_id:o.event_id,account_id:stored.account_id,received_at:stored.received_at},result[1].meta.changes===1?201:200);
}
async function summaries(db:Database):Promise<Response>{
 const accounts=await dbStep('accounts-list',async()=>(await query(db,'SELECT id,community,server_id,player_id,display_name FROM accounts ORDER BY display_name,community,server_id,player_id').all<AccountRow>()).results);
 const result:Summary[]=[];
 for(const a of accounts){
  const dates=await dbStep('accounts-dates',()=>query(db,"SELECT MAX(observed_at) last_observation, MAX(CASE WHEN kind IN ('login_confirmed','account_seen') THEN observed_at END) last_access, MAX(CASE WHEN kind='login_confirmed' THEN observed_at END) last_login, MAX(received_at) last_sync FROM observations WHERE account_id=?",a.id).first<Pick<Summary,'last_observation'|'last_access'|'last_login'|'last_sync'>>());
  // Keep the proven indexed, parameterized per-metric SQL. D1 batch groups the
  // simple read statements into two round trips instead of a compound CTE.
  const base=(m:typeof metrics[number])=>'SELECT s.'+m+' value,o.observed_at FROM observations o JOIN scores s USING(event_id) WHERE o.account_id=? AND s.'+m+' IS NOT NULL';
  const order=' ORDER BY o.observed_at DESC,o.event_id DESC LIMIT 1';
  const latestRows=await dbStep('accounts-latest',()=>db.batch(metrics.map(m=>query(db,base(m)+order,a.id))));
  const readMeasurement=(row:{results?:unknown[]} | undefined):Measurement|null=>{
   if(!row||!Array.isArray(row.results))throw new DiagnosticFailure('accounts-result');
   return (row.results[0] as Measurement|undefined)??null;
  };
  const latest=latestRows.map(readMeasurement);
  const referenceIndexes=metrics.map((_,i)=>i).filter(i=>latest[i]!==null);
  const references=referenceIndexes.length?await dbStep('accounts-reference',()=>db.batch(referenceIndexes.map(i=>query(db,base(metrics[i])+' AND o.observed_at<=?'+order,a.id,new Date(Date.parse(latest[i]!.observed_at)-86400000).toISOString())))):[];
  const values={} as Summary['metrics'];
  for(let i=0;i<metrics.length;i++){
   const refIndex=referenceIndexes.indexOf(i),l=latest[i]??null,r=refIndex<0?null:readMeasurement(references[refIndex]);
   values[metrics[i]]={latest:l,reference:r,delta:l&&r?l.value-r.value:null};
  }
  result.push({...a,...dates!,metrics:values});
 }
 return json({accounts:result});
}
async function history(db:Database,id:string,url:URL):Promise<Response>{
 const p=url.searchParams;
 if([...p.keys()].some(k=>!['from','to','cursor','limit'].includes(k))||[...p.keys()].some(k=>p.getAll(k).length!==1))return error('Filtros inválidos',400);
 const limitText=p.get('limit')??'50';const limit=Number(limitText);
 if(!/^\d+$/.test(limitText)||!Number.isInteger(limit)||limit<1||limit>100)return error('Limite inválido',400);
 let sql=`SELECT o.event_id,o.kind,o.source,o.observed_at,o.received_at,${selectMetrics} FROM observations o LEFT JOIN scores s USING(event_id) WHERE o.account_id=?`;const args:Value[]=[id];
 try {const from=p.get('from'),to=p.get('to');if(from&&to&&utc(from)>utc(to))throw Error();
 if(from){sql+=' AND o.observed_at>=?';args.push(utc(from))}
 if(to){sql+=' AND o.observed_at<=?';args.push(utc(to))}
 const cursor=p.get('cursor');if(cursor!==null){const [date,event,...rest]=cursor.split('|');if(rest.length||!event||!/^[0-9a-f-]{36}$/.test(event))throw Error();sql+=' AND (o.observed_at<? OR (o.observed_at=? AND o.event_id<?))';args.push(utc(date),date,event)}
 }catch{return error('Período ou cursor inválido',400)}
 if(!await query(db,'SELECT id FROM accounts WHERE id=?',id).first())return error('Conta inexistente',404);
 const rows=(await query(db,sql+' ORDER BY o.observed_at DESC,o.event_id DESC LIMIT ?',...args,limit+1).all<HistoryRow>()).results;
 const items=rows.slice(0,limit);const last=items.at(-1);
 return json({items,next_cursor:rows.length>limit&&last?last.observed_at+'|'+last.event_id:null});
}
// Expose one validated APK, never arbitrary GitHub objects or signed redirect URLs.
const releasesUrl='https://api.github.com/repos/ruialexrib/ikariam-tracker/releases';
const publicDownloadsUrl='https://github.com/ruialexrib/ikariam-tracker/releases/download';
type AndroidAsset={tag:string;name:string;id:number;size:number;digest:string};
type Release={draft:boolean;prerelease:boolean;tag_name:string;assets:(AndroidAsset & {state:string})[]};

function newestAndroid(releases:Release[]):AndroidAsset|null{
 let latest:AndroidAsset|null=null;
 let best=-1n;
 for(const release of releases){
  if(release.draft!==false||release.prerelease!==false)continue;
  const match=/^android-v([0-9]{1,9}\.[0-9]{1,9}\.[0-9]{1,9})$/.exec(release.tag_name);
  if(!match)continue;
  const name='IkariamTracker-'+match[1]+'-cloud.apk';
  const assets=release.assets.filter(a=>a.name===name);
  if(assets.length!==1)continue;
  const {id,size,digest,state}=assets[0];
  if(state!=='uploaded'||!Number.isSafeInteger(id)||id<=0||!Number.isSafeInteger(size)||
     size<=0||size>64*1024*1024||!/^sha256:[a-f0-9]{64}$/.test(digest))continue;
  const rank=match[1].split('.').reduce((n,v)=>n*1000000000n+BigInt(v),0n);
  if(rank>best){best=rank;latest={tag:release.tag_name,name,id,size,digest};}
 }
 return latest;
}

async function androidUpdate(token:string|undefined,requested?:string):Promise<Response>{
 const headers:Record<string,string>={'User-Agent':'IkariamTracker-Updates'};
 if(token)headers.Authorization='Bearer '+token;
 let metadata:Response;
 try{metadata=await fetch(releasesUrl+'?per_page=100',{
  headers:{...headers,Accept:'application/vnd.github+json'},redirect:'manual'
 });}catch{return error('Consulta indisponível',502,'github-network')}
 if(metadata.status!==200){
  const limited=metadata.status===429||((metadata.status===403||metadata.status===401)&&metadata.headers.get('X-RateLimit-Remaining')==='0');
  return error('Consulta indisponível',502,limited?'github-rate-limit':'github-status-'+metadata.status);
 }
 let asset:AndroidAsset|null;
 try{asset=newestAndroid(await metadata.json() as Release[])}catch{return error('Consulta indisponível',502,'github-metadata')}

 if(!requested)return asset?json(asset):new Response(null,{status:204,headers:{'Cache-Control':'no-store'}});
 if(!asset||requested!==String(asset.id))return error('Versão indisponível',404);
 // Public releases do not need a repository credential. Use the fixed repository,
 // validated tag and asset name rather than following an arbitrary metadata URL.
 const downloadUrl=token?releasesUrl+'/assets/'+asset.id:publicDownloadsUrl+'/'+asset.tag+'/'+asset.name;
 let response=await fetch(downloadUrl,{
  headers:{...headers,Accept:'application/octet-stream'},redirect:'manual'
 });
 if(response.status===302){
  const destination=new URL(response.headers.get('Location')||'');
  if(destination.protocol!=='https:'||destination.username||destination.password||destination.port||
    !['release-assets.githubusercontent.com','objects.githubusercontent.com'].includes(destination.hostname))
   return error('Destino inválido',502);
  // A fresh request strips the repository credential at the origin boundary.
  response=await fetch(destination.href,{redirect:'manual'});
 }
 if(response.status!==200||!response.body)return error('Transferência indisponível',502);
 return new Response(response.body,{headers:{'Cache-Control':'private, no-store','Content-Type':'application/vnd.android.package-archive'}});
}

export async function handle(request:Request,env:Env):Promise<Response>{
 const url=new URL(request.url);const origin=request.headers.get('Origin');
 const allowed=origin==='http://127.0.0.1:5173'||origin==='http://localhost:5173'||(!!env.DASHBOARD_ORIGIN&&origin===env.DASHBOARD_ORIGIN);
 const cors=(r:Response)=>{if(allowed){r.headers.set('Access-Control-Allow-Origin',origin!);r.headers.set('Vary','Origin');r.headers.set('Access-Control-Allow-Headers','Authorization, Content-Type');r.headers.set('Access-Control-Allow-Methods','GET, POST, OPTIONS')}return r};
 if(request.method==='OPTIONS')return cors(new Response(null,{status:allowed?204:403}));
 const local=['127.0.0.1','localhost'].includes(url.hostname);
 const auth=request.headers.get('Authorization');const matches=(token:string|undefined)=>!!token&&auth==='Bearer '+token;const readOnly=matches(env.ANDROID_TOKEN)||matches(env.DASHBOARD_TOKEN);const authorized=readOnly||(local&&matches(env.DEV_TOKEN))||matches(env.TRACKER_TOKEN)||matches(env.EXTENSION_TOKEN);if(!authorized)return cors(error('Autenticação necessária',401));
 try{
 const update=/^\/api\/v1\/android\/update(?:\/([1-9]\d{0,15}))?$/.exec(url.pathname);
 if(update&&request.method==='GET'){
  if(!matches(env.ANDROID_TOKEN))return error('Acesso negado',403);
  return await androidUpdate(env.GITHUB_RELEASES_TOKEN,update[1]);
 }
 if(url.pathname==='/api/v1/observations'&&request.method==='POST'){if(readOnly)return cors(error('Credencial apenas de leitura',403));const allowFixture=env.PASSIVE_FIXTURES==='true'&&matches(env.DEV_TOKEN)&&local;return cors(await write(request,env.DB,allowFixture,env.PASSIVE_COLLECTION==='true'));}
 if(url.pathname==='/api/v1/accounts'&&request.method==='GET')return cors(await summaries(env.DB));
 const match=url.pathname.match(/^\/api\/v1\/accounts\/([^/]+)\/history$/);
 if(match&&request.method==='GET')return cors(await history(env.DB,match[1],url));
 return cors(error('Rota inexistente',404));
 }catch(e){return cors(error('Erro interno; tenta novamente',500,e instanceof DiagnosticFailure?e.code:'internal'))}
}

