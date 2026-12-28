import {test} from 'node:test';
import assert from 'node:assert/strict';
import {handle} from '../apps/api/src/core.ts';
import {localDatabase} from './sqlite-adapter.ts';
import {API,CLOUD_API,apiEndpoint,parsePoints,validateObservation,type Observation,type Summary,type HistoryPage} from '../packages/shared/src/index.ts';
import {gameProfile,resolveOwnAccount,gameHost} from '../apps/extension/src/game-profile.ts';
import {readOwnName,readOwnAccount,exactPoints,categoryIsCurrent} from '../apps/extension/src/game-reader.ts';
import {attachOpenGameTabs} from '../apps/extension/src/game-tabs.ts';
import {Queue,retryDelay,type State} from '../apps/extension/src/queue.ts';
const account={community:'pt',server_id:'alfa',player_id:'42',display_name:'Atena'};
const date=(day:number,hour=10,minute=0)=>new Date(Date.UTC(2025,0,day,hour,minute)).toISOString();
const event=(overrides:Partial<Observation>={}):Observation=>({event_id:crypto.randomUUID(),account,kind:'account_seen',source:'manual',observed_at:date(2),scores:{},...overrides});
function setup(){const DB=localDatabase();const env={DB,DEV_TOKEN:'test-only'};const request=(path:string,body?:unknown,auth=true)=>handle(new Request('http://127.0.0.1:8787/api/v1'+path,{method:body===undefined?'GET':'POST',headers:{...(auth?{Authorization:'Bearer test-only'}:{}),'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)}),env);const post=(o:unknown)=>request('/observations',o);const accounts=async()=>((await (await request('/accounts')).json()) as {accounts:Summary[]}).accounts;return {request,post,accounts,DB,env}}
test('contas homónimas, mudança de nome e histórico independente',async()=>{const {post,accounts,request}=setup();assert.equal((await post(event())).status,201);await post(event({account:{...account,server_id:'beta'}}));await post(event({account:{...account,display_name:'Atena II'},observed_at:date(3)}));const list=await accounts();assert.equal(list.length,2);const a=list.find(a=>a.server_id==='alfa')!;assert.equal(a.display_name,'Atena II');const h=await (await request('/accounts/'+a.id+'/history')).json() as HistoryPage;assert.equal(h.items.length,2);const b=list.find(a=>a.server_id==='beta')!;assert.equal((await (await request('/accounts/'+b.id+'/history')).json() as HistoryPage).items.length,1)});
test('observações não equivalem a início de sessão; cronologia de envios atrasados',async()=>{const {post,accounts}=setup();await post(event({observed_at:date(2,10)}));await post(event({observed_at:date(2,10,5)}));await post(event({observed_at:date(1)}));let [a]=await accounts();assert.equal(a.last_access,date(2,10,5));assert.equal(a.last_login,null);await post(event({kind:'login_confirmed',observed_at:date(1,9)}));[a]=await accounts();assert.equal(a.last_login,date(1,9));assert.equal(a.last_access,date(2,10,5))});
test('evolução em 24 h, zero e ausência de dados',async()=>{const {post,accounts}=setup();await post(event({observed_at:date(1),scores:{total:1000,generals:0}}));await post(event({observed_at:date(2),scores:{total:1250}}));const [a]=await accounts();assert.equal(a.metrics.total.delta,250);assert.equal(a.metrics.total.reference?.observed_at,date(1));assert.equal(a.metrics.generals.latest?.value,0);assert.equal(a.metrics.generals.delta,null);assert.equal(a.metrics.rank.latest,null)});
test('autenticação, validação, idempotência e conflito sem efeitos laterais',async()=>{const {request,post,accounts,DB}=setup();const o=event({scores:{total:0}});assert.equal((await request('/observations',o,false)).status,401);assert.equal((await post({...o,scores:{rank:0}})).status,400);assert.equal((await post({...o,source:'passive'})).status,400);assert.equal((await accounts()).length,0);assert.equal((await post(o)).status,201);assert.equal((await post(o)).status,200);assert.equal((await post({...o,account:{...account,server_id:'outro'}})).status,409);assert.equal((await accounts()).length,1);assert.equal((await DB.prepare('SELECT COUNT(*) n FROM observations').first<{n:number}>())?.n,1)});
test('cursor estável com datas iguais, filtros e limites',async()=>{const {post,accounts,request}=setup();for(let i=0;i<3;i++)await post(event());await post(event({observed_at:date(1)}));const [a]=await accounts();const path='/accounts/'+a.id+'/history?limit=2&from='+encodeURIComponent(date(2));const page=await (await request(path)).json() as HistoryPage;assert.equal(page.items.length,2);assert.ok(page.next_cursor);const next=await (await request(path+'&cursor='+encodeURIComponent(page.next_cursor!))).json() as HistoryPage;assert.equal(next.items.length,1);assert.notEqual(page.items[1].event_id,next.items[0].event_id);assert.equal(next.next_cursor,null);assert.equal((await request('/accounts/'+a.id+'/history?limit=0')).status,400)});
test('fila persistente, perda de resposta e reinício sem duplicação',async()=>{const {env,accounts,DB}=setup();let state:State={token:'test-only',entries:[],lastSync:null};let clock=0;const store={async load(){return structuredClone(state)},async save(s:State){state=structuredClone(s)}};const send:typeof fetch=async(input,init)=>{await handle(new Request(input,init),env);throw Error('rede perdida depois da gravação')};const observation=event({scores:{total:1000}});const first=new Queue(store,send,()=>clock);await first.enqueue(observation);await first.flush();assert.equal(state.entries[0].status,'pending');assert.equal(state.entries[0].observation.event_id,observation.event_id);clock=state.entries[0].nextAt;const second=new Queue(store,(input,init)=>handle(new Request(input,init),env),()=>clock);await second.flush();assert.equal(state.entries[0].status,'synced');assert.equal((await DB.prepare('SELECT COUNT(*) n FROM observations').first<{n:number}>())?.n,1);assert.equal((await accounts())[0].metrics.total.latest?.value,1000)});
test('fila respeita Retry-After e permite corrigir credencial e validação',async()=>{let state:State={token:'bad',entries:[],lastSync:null};const store={async load(){return structuredClone(state)},async save(s:State){state=structuredClone(s)}};let code=401;const queue=new Queue(store,async()=>Response.json({error:'teste'},{status:code,headers:{'Retry-After':'120'}}),()=>0);const o=event();await queue.enqueue(o);await queue.flush();assert.equal(state.entries[0].status,'error');await queue.configure('good');assert.equal(state.entries[0].status,'pending');code=400;await queue.flush();await queue.edit(o.event_id,{...o,scores:{total:0}});code=429;await queue.flush();assert.equal(state.entries[0].nextAt,120000);assert.equal(retryDelay(1,'120',0),120000)});
test('validação estrita, agrupamento numérico e datas',()=>{assert.equal(parsePoints('1 234 567'),1234567);assert.equal(parsePoints('0'),0);assert.throws(()=>parsePoints('1.234'));assert.throws(()=>parsePoints('1 23'));assert.throws(()=>validateObservation({...event(),observed_at:'2025-02-30T00:00:00.000Z'}));assert.throws(()=>validateObservation({...event(),unexpected:1}));assert.throws(()=>validateObservation({...event(),scores:{total:null}}))});

test('destinos autorizados, isolamento de ambientes e token Cloudflare',async()=>{assert.equal(apiEndpoint('https://tracker.example.invalid/'),CLOUD_API);assert.throws(()=>apiEndpoint('https://outro.example'));assert.throws(()=>apiEndpoint('http://tracker.example.invalid'));const {DB}=setup();const r=await handle(new Request('https://tracker.example.invalid/api/v1/accounts',{headers:{Authorization:'Bearer cloud-test'}}),{DB,TRACKER_TOKEN:'cloud-test'});assert.equal(r.status,200);let state:State={endpoint:API,token:'only-local',entries:[],lastSync:null};const store={async load(){return structuredClone(state)},async save(s:State){state=structuredClone(s)}};const queue=new Queue(store);await queue.enqueue(event());await assert.rejects(queue.configure('cloud-test',CLOUD_API));assert.equal(state.endpoint,API);assert.equal(state.token,'only-local')});

test('recolha passiva fictícia apenas local, sem início confirmado',async()=>{const {DB}=setup();const o=event({kind:'account_seen',source:'passive',account:{...account,server_id:'fixture-alfa'},scores:{total:1250}});const request=(origin:string,body:Observation,flag:string|undefined,token='local')=>handle(new Request(origin+'/api/v1/observations',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)}),{DB,DEV_TOKEN:'local',TRACKER_TOKEN:'cloud',PASSIVE_FIXTURES:flag});assert.equal((await request('http://127.0.0.1:8787',o,undefined)).status,400);assert.equal((await request('https://tracker.example.invalid',o,'true')).status,401);assert.equal((await request('http://127.0.0.1:8787',{...o,kind:'login_confirmed'},'true')).status,400);assert.equal((await request('http://127.0.0.1:8787',{...o,account},'true')).status,400);assert.equal((await request('http://127.0.0.1:8787',o,'true','cloud')).status,400);assert.equal((await request('http://127.0.0.1:8787',o,'true')).status,201)});
test('credencial Android exclusivamente de leitura',async()=>{const {DB}=setup();const env={DB,ANDROID_TOKEN:'read-only',EXTENSION_TOKEN:'write'};const request=(token:string,path:string,body?:Observation)=>handle(new Request('https://tracker.example.invalid/api/v1'+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined}),env);assert.equal((await request('read-only','/accounts')).status,200);assert.equal((await request('read-only','/observations',event())).status,403);assert.equal((await request('write','/observations',event())).status,201)});
test('fila DOM fictícia exige opção, isola ambiente e deduplica persistência',async()=>{let clock=100;let state:State={endpoint:API,entries:[],lastSync:null,token:'local'};const store={async load(){return structuredClone(state)},async save(s:State){state=structuredClone(s)}};const queue=new Queue(store,fetch,()=>clock);const o=event({source:'passive',account:{...account,server_id:'fixture-alfa'},scores:{total:1250}});assert.equal((await queue.enqueueFixture(o)).accepted,false);await queue.configureFixture(true);assert.equal((await queue.enqueueFixture(o)).accepted,true);const restarted=new Queue(store,fetch,()=>clock);assert.equal((await restarted.enqueueFixture({...o,event_id:crypto.randomUUID()})).accepted,false);assert.equal((await restarted.enqueueFixture({...o,event_id:crypto.randomUUID(),scores:{total:1500}})).accepted,true);await restarted.configureFixture(false);assert.equal((await restarted.enqueueFixture({...o,event_id:crypto.randomUUID(),scores:{total:1750}})).accepted,false);assert.equal(state.entries.length,2)});
test('perfis próprios separados por domínio e ID; contexto não reconhecido é recusado',async()=>{
 const p1=gameProfile({host:'s123-pt.ikariam.gameforge.com',player_id:'42',display_name:'Atena'}),p2=gameProfile({host:'s124-pt.ikariam.gameforge.com',player_id:'42',display_name:'Atena'});assert.equal(p1.account.server_id,'123');assert.equal(resolveOwnAccount([p1,p2],p2.host,'Atena').server_id,'124');assert.throws(()=>resolveOwnAccount([p1,p2],p2.host,'Outro jogador'));assert.throws(()=>resolveOwnAccount([p1,p1],p1.host,'Atena'));assert.throws(()=>gameHost('https://s123-pt.ikariam.gameforge.com/?session=secret'));assert.throws(()=>gameHost('s123-pt.ikariam.gameforge.com.example.com'));
 let state:State={endpoint:API,entries:[],lastSync:null,token:'local'};const store={async load(){return structuredClone(state)},async save(s:State){state=structuredClone(s)}};const queue=new Queue(store);await queue.addGameProfile(p1);await queue.addGameProfile(p2);await queue.configureGame(true);assert.equal((await queue.enqueueGame(p1.host,'Outro jogador')).accepted,false);assert.equal((await queue.enqueueGame(p1.host,'Atena')).accepted,true);assert.equal((await queue.enqueueGame(p1.host,'Atena')).accepted,false);assert.equal((await queue.enqueueGame(p2.host,'Atena')).accepted,true);assert.equal(state.entries.length,2);assert.equal(state.entries[0].observation.kind,'account_seen');assert.deepEqual(state.entries[0].observation.scores,{});await queue.configureGame(false);assert.equal((await queue.enqueueGame(p2.host,'Atena')).accepted,false);
});
test('parser da barra própria exige um elemento visível e não lê dados alheios',()=>{
 const fake=(count:number,hidden=false)=>({querySelectorAll(selector:string){assert.equal(selector,'#GF_toolbar li.avatarName > a.noViewParameters');return Array.from({length:count},()=>({closest:()=>hidden?{}:null,getClientRects:()=>[1],textContent:'Atena de teste'}))},defaultView:{getComputedStyle:()=>({visibility:'visible'})}} as unknown as Document);
 assert.equal(readOwnName(fake(1)),'Atena de teste');assert.throws(()=>readOwnName(fake(0)));assert.throws(()=>readOwnName(fake(2)));assert.throws(()=>readOwnName(fake(1,true)));
});
test('recolha real exige opção no Worker e não aceita login passivo',async()=>{const {DB}=setup();const o=event({kind:'account_seen',source:'passive',account:{...account,server_id:'123'}});const request=(body:Observation,enable?:string)=>handle(new Request('https://tracker.example.invalid/api/v1/observations',{method:'POST',headers:{Authorization:'Bearer writer','Content-Type':'application/json'},body:JSON.stringify(body)}),{DB,EXTENSION_TOKEN:'writer',PASSIVE_COLLECTION:enable});assert.equal((await request(o)).status,400);assert.equal((await request({...o,kind:'login_confirmed'},'true')).status,400);assert.equal((await request(o,'true')).status,201)});
test('pontuação DOM própria: valor exato, categorias, zero e rejeição de contexto ambíguo',()=>{
 const make=(category='score',title:string|null='12.345.678',name='Atena',count=1)=>{
  const el=(textContent='',attrs:Record<string,string>={},children:Record<string,unknown[]>={})=>({textContent,closest:()=>null,getClientRects:()=>[1],getAttribute:(k:string)=>attrs[k]??null,querySelectorAll:(k:string)=>children[k]??[]});
  const player=el(name), link=el('',{href:'?view=avatarProfile&avatarId=42'});
  const cell=el(title===null?'12,34M':'12,34M',title===null?{}:{title});
  const row=el('',{}, {'td.name span.avatarName':[player],'td.name a':[link],'td.score':[cell],'td.place':[el('123')]});
  const select={value:category};const panel=el('',{}, {'select#js_highscoreType':[select],'table.highscore tr.own':Array.from({length:count},()=>row)});
  return {querySelectorAll:(k:string)=>k==='#highscore'?[panel]:k==='#GF_toolbar li.avatarName > a.noViewParameters'?[el('Atena')]:[],defaultView:{getComputedStyle:()=>({visibility:'visible'})}} as unknown as Document;
 };
 assert.deepEqual(readOwnAccount(make()),{displayName:'Atena',playerId:'42',scores:{total:12345678,rank:123}});
 assert.deepEqual(readOwnAccount(make('army_score_main','0')).scores,{generals:0});
 assert.deepEqual(readOwnAccount(make('research_score_main','1.234')).scores,{scientists:1234});
 assert.deepEqual(readOwnAccount(make('offense')).scores,{});
 assert.throws(()=>readOwnAccount(make('score',null)));assert.throws(()=>readOwnAccount(make('score','1.234','Outra conta')));assert.throws(()=>readOwnAccount(make('score','1.234','Atena',2)));
 assert.equal(exactPoints('1 234'),1234);assert.throws(()=>exactPoints('1,23M'));
});
test('fila de pontuação própria valida ID e preserva mudanças de métrica',async()=>{
 const p=gameProfile({host:'s123-pt.ikariam.gameforge.com',player_id:'42',display_name:'Atena'});let state:State={endpoint:API,entries:[],lastSync:null,token:'local'};
 const store={async load(){return structuredClone(state)},async save(s:State){state=structuredClone(s)}};const queue=new Queue(store);
 await queue.addGameProfile(p);await queue.configureGame(true);
 assert.equal((await queue.enqueueGame(p.host,'Atena',{total:123},'99')).accepted,false);
 assert.equal((await queue.enqueueGame(p.host,'Atena',{total:123})).accepted,false);
 assert.equal((await queue.enqueueGame(p.host,'Atena',{total:123},'42')).accepted,true);
 assert.equal((await queue.enqueueGame(p.host,'Atena',{total:123},'42')).accepted,false);
 assert.equal((await queue.enqueueGame(p.host,'Atena',{generals:0},'42')).accepted,true);
 assert.equal((await queue.enqueueGame(p.host,'Atena',{total:123},'42')).accepted,false);
 assert.equal((await queue.enqueueGame(p.host,'Atena',{total:124},'42')).accepted,true);
 assert.equal((await queue.enqueueGame(p.host,'Atena',{total:123},'42')).accepted,true);
 assert.equal(state.entries.length,4);
});

test('ativação da recolha explica falta de credencial e permite ativar após configuração',async()=>{
 const p=gameProfile({host:'s123-pt.ikariam.gameforge.com',player_id:'42',display_name:'Atena'});
 let state:State={entries:[],lastSync:null,token:''};
 const store={async load(){return structuredClone(state)},async save(s:State){state=structuredClone(s)}};
 const queue=new Queue(store);
 await queue.addGameProfile(p);
 await assert.rejects(queue.configureGame(true),/credencial privada do Worker/);
 assert.notEqual(state.gameEnabled,true);
 await queue.configure('test-only',CLOUD_API);await queue.configureGame(true);
 assert.equal(state.gameEnabled,true);
});

test('ativação observa separadores já abertos apenas nos domínios permitidos, sem navegar',async()=>{
 const allowed='https://s123-pt.ikariam.gameforge.com/*';const other='https://s99-pt.ikariam.gameforge.com/*';
 const calls:number[]=[];let queries=0;
 const api={async query(options:{url:string[]}){queries++;assert.deepEqual(options.url,[allowed]);return [
  {id:1,url:'https://s123-pt.ikariam.gameforge.com/index.php'},
  {id:1,url:'https://s123-pt.ikariam.gameforge.com/index.php'},
  {id:2,url:'https://s99-pt.ikariam.gameforge.com/index.php'},
  {id:3,url:'https://s123-pt.ikariam.gameforge.com.evil.example/'},
  {id:4,url:'http://s123-pt.ikariam.gameforge.com/'},
  {id:5,url:'https://s123-pt.ikariam.gameforge.com/',discarded:true},
  {id:6,url:'https://s123-pt.ikariam.gameforge.com/',status:'loading'},
  {id:7,url:'https://s123-pt.ikariam.gameforge.com/'},
  {id:8}
 ]},async execute(options:{target:{tabId:number};files:string[]}){assert.deepEqual(options.files,['game-content.js']);calls.push(options.target.tabId);if(options.target.tabId===7)throw Error('separador fechado')}};
 assert.equal(await attachOpenGameTabs([],api),0);assert.equal(queries,0);
 assert.equal(await attachOpenGameTabs([allowed,allowed],api),1);assert.deepEqual(calls,[1,7]);assert.equal(queries,1);assert.notEqual(allowed,other);
});

test('mudança da categoria aceita células atualizadas e rejeita classificação antiga',()=>{
 const row={} as Element,cell={} as Element;
 const previous={category:'score',row,cell,value:'12.345'};
 assert.equal(categoryIsCurrent(previous,{...previous,category:'army_score_main'}),false);
 assert.equal(categoryIsCurrent(previous,{...previous,category:'army_score_main',value:'789'}),true);
 assert.equal(categoryIsCurrent(previous,{...previous,category:'research_score_main',cell:{} as Element}),true);
 assert.equal(categoryIsCurrent(previous,{...previous,category:'research_score_main',row:{} as Element}),true);
 assert.equal(categoryIsCurrent(previous,{...previous,value:'12.346'}),true);
});
test('cadeia completa de métricas passivas: fila, API, resumo e histórico preservam os quatro campos',async()=>{
 const {DB}=setup();const env={DB,EXTENSION_TOKEN:'test-only',PASSIVE_COLLECTION:'true'};
 const p=gameProfile({host:'s123-pt.ikariam.gameforge.com',player_id:'42',display_name:'Atena'});
 let state:State={endpoint:CLOUD_API,entries:[],lastSync:null,token:'test-only'};
 let clock=Date.now()-4000;
 const store={async load(){return structuredClone(state)},async save(s:State){state=structuredClone(s)}};
 const queue=new Queue(store,(input,init)=>handle(new Request(input,init),env),()=>clock++);
 await queue.addGameProfile(p);await queue.configureGame(true);
 assert.equal((await queue.enqueueGame(p.host,'Atena',{total:12345678,rank:123},'42')).accepted,true);
 assert.equal((await queue.enqueueGame(p.host,'Atena',{generals:0},'42')).accepted,true);
 assert.equal((await queue.enqueueGame(p.host,'Atena',{scientists:5678},'42')).accepted,true);
 await queue.flush();assert.ok(state.entries.every(e=>e.status==='synced'));
 const response=await handle(new Request(CLOUD_API+'/accounts',{headers:{Authorization:'Bearer test-only'}}),env);
 const data=await response.json() as {accounts:Summary[]};const a=data.accounts[0];
 assert.equal(a.metrics.total.latest?.value,12345678);assert.equal(a.metrics.rank.latest?.value,123);
 assert.equal(a.metrics.generals.latest?.value,0);assert.equal(a.metrics.scientists.latest?.value,5678);
 const history=await handle(new Request(CLOUD_API+'/accounts/'+a.id+'/history',{headers:{Authorization:'Bearer test-only'}}),env);
 const page=await history.json() as HistoryPage;assert.equal(page.items.length,3);assert.ok(page.items.some(r=>r.rank===123));assert.ok(page.items.some(r=>r.generals===0));
});

test('histórico paginado em 10, sem duplicação nem lacunas em 25 observações',async()=>{
 const {post,accounts,request}=setup();
 for(let i=0;i<25;i++)assert.equal((await post(event({observed_at:date(2,10,Math.floor(i/2)),scores:{total:i}}))).status,201);
 const [a]=await accounts();const path='/accounts/'+a.id+'/history?limit=10';
 let next:string|null=null;const pages:number[]=[];const ids=new Set<string>();
 do{const result=await request(path+(next?'&cursor='+encodeURIComponent(next):''));assert.equal(result.status,200);const page=await result.json() as HistoryPage;pages.push(page.items.length);assert.ok(page.items.length<=10);for(const row of page.items){assert.equal(ids.has(row.event_id),false);ids.add(row.event_id)}next=page.next_cursor}while(next);
 assert.deepEqual(pages,[10,10,5]);assert.equal(ids.size,25);
});

test('limite de corpo e credencial de desenvolvimento isolada do Worker remoto',async()=>{
 const {DB}=setup(),env={DB,DEV_TOKEN:'development-only',TRACKER_TOKEN:'private-test'};
 const request=(origin:string,token:string,body:string)=>handle(new Request(origin+'/api/v1/observations',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body}),env);
 const tooLarge=JSON.stringify({...event(),padding:'x'.repeat(17000)});
 assert.equal((await request('https://tracker.example.invalid','private-test',tooLarge)).status,413);
 assert.equal((await request('https://tracker.example.invalid','development-only',JSON.stringify(event()))).status,401);
 assert.equal((await DB.prepare('SELECT COUNT(*) n FROM observations').first<{n:number}>())?.n,0);
});
