import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {readFixture} from '../apps/extension/src/fixture-parser.ts';
import assert from 'node:assert/strict';
import {handle} from '../apps/api/src/core.ts';
import {localDatabase} from './sqlite-adapter.ts';
import {API,CLOUD_API,apiEndpoint,parsePoints,validateObservation,type Observation,type Summary,type HistoryPage} from '../packages/shared/src/index.ts';
import {gameProfile,resolveOwnAccount,gameHost} from '../apps/extension/src/game-profile.ts';
import {readOwnName,readOwnAccount,exactPoints,wholeGold,goldDetailsVisible,categoryIsCurrent} from '../apps/extension/src/game-reader.ts';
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

test('resource migration preserves pre-existing observations and initializes unknown values',()=>{
 const db=new DatabaseSync(':memory:');
 db.exec('PRAGMA foreign_keys=ON');
 const migrations=new URL('../apps/api/migrations/',import.meta.url);
 db.exec(readFileSync(new URL('0001_initial.sql',migrations),'utf8'));
 db.prepare('INSERT INTO accounts VALUES (?,?,?,?,?,?)').run('account','pt','alfa','42','Atena',date(1));
 db.prepare('INSERT INTO observations VALUES (?,?,?,?,?,?,?)').run('event','account','account_seen','manual',date(1),date(1),'{}');
 db.prepare('INSERT INTO scores(event_id,total,generals) VALUES (?,?,?)').run('event',1000,0);
 db.exec(readFileSync(new URL('0002_account_resources.sql',migrations),'utf8'));
 const row=db.prepare('SELECT * FROM scores WHERE event_id=?').get('event');
 assert.equal(row?.total,1000);assert.equal(row?.generals,0);
 for(const key of ['gold','trade_ships','freighters','ambrosia'])assert.equal(row?.[key],null);
 assert.throws(()=>db.prepare('UPDATE scores SET gold=-1').run());
 db.close();
});
test('fictional DOM resources reach persistent queue, summaries and history without erasing metrics',async()=>{
 const {env,accounts,request,DB}=setup();
 const values:Record<string,string>={community:'pt',server_id:'fixture-alfa',player_id:'42',display_name:'Atena',gold:'1 234 567',trade_ships:'100',freighters:'15',ambrosia:'0'};
 const el=(value:string)=>({textContent:value,closest:()=>null,getClientRects:()=>[1]});
 const root={querySelectorAll:(selector:string)=>Object.entries(values).filter(([k])=>selector==='[data-tracker-field="'+k+'"]').map(([,v])=>el(v))};
 const doc={querySelectorAll:()=>[root],defaultView:{getComputedStyle:()=>({visibility:'visible'})}} as unknown as Document;
 const observation=readFixture(doc,date(1));
 assert.deepEqual(observation.scores,{gold:1234567,trade_ships:100,freighters:15,ambrosia:0});
 let state:State={endpoint:API,entries:[],lastSync:null,token:'test-only'};
 const store={async load(){return structuredClone(state)},async save(s:State){state=structuredClone(s)}};
 const queue=new Queue(store,(input,init)=>handle(new Request(input,init),{...env,PASSIVE_FIXTURES:'true'}));
 await queue.configureFixture(true);assert.equal((await queue.enqueueFixture(observation)).accepted,true);
 assert.equal((await queue.enqueueFixture({...observation,event_id:crypto.randomUUID()})).accepted,false);
 await queue.flush();assert.equal(state.entries[0].status,'synced');
 const a=(await accounts())[0];assert.equal(a.metrics.gold.latest?.value,1234567);assert.equal(a.metrics.trade_ships.latest?.value,100);assert.equal(a.metrics.freighters.latest?.value,15);assert.equal(a.metrics.ambrosia.latest?.value,0);
 const next=event({account:observation.account,observed_at:date(2),scores:{gold:1234817,trade_ships:102,ambrosia:0}});
 assert.equal((await request('/observations',next)).status,201);
 assert.equal((await request('/observations',next)).status,200);
 assert.equal((await request('/observations',{...next,scores:{gold:1}})).status,409);
 const b=(await accounts())[0];assert.equal(b.metrics.gold.delta,250);assert.equal(b.metrics.trade_ships.delta,2);assert.equal(b.metrics.freighters.latest?.value,15);assert.equal(b.metrics.freighters.latest?.observed_at,date(1));assert.equal(b.metrics.ambrosia.delta,0);assert.equal(b.last_login,null);
 const history=await (await request('/accounts/'+b.id+'/history')).json() as HistoryPage;
 assert.equal(history.items.length,2);assert.equal(history.items[0].freighters,null);assert.equal(history.items[1].freighters,15);assert.equal(history.items[1].ambrosia,0);
 for(const key of ['gold','trade_ships','freighters','ambrosia'])for(const val of [-1,1.5,'100',null,Number.MAX_SAFE_INTEGER+1]){
  assert.equal((await request('/observations',{...event(),scores:{[key]:val}})).status,400);
 }
 assert.equal((await DB.prepare('SELECT COUNT(*) n FROM observations').first<{n:number}>())?.n,2);
});

test('own global resources use exact visible values and total ship counts only',async()=>{
 const selectors={
  name:'#GF_toolbar li.avatarName > a.noViewParameters',
  gold:'#globalResources li.gold #js_GlobalMenu_gold',
  exact:'#globalResources li.gold #js_GlobalMenu_gold_tooltip #js_GlobalMenu_gold_Total',
  trade:'#globalResources li.transporters #js_GlobalMenu_maxTransporters',
  freight:'#globalResources li.freighters #js_GlobalMenu_maxFreighters',
  ambrosia:'#GF_toolbar #headlineAmbrosia'
 };
 const el=(textContent:string,hidden=false)=>({textContent,closest:()=>hidden?{}:null,getClientRects:()=>hidden?[]:[1]});
 const nodes:Record<string,unknown[]>={[selectors.name]:[el('Atena')],[selectors.gold]:[el('1,23M')],[selectors.exact]:[el('1.234.567',true)],[selectors.trade]:[el('100')],[selectors.freight]:[el('15')],[selectors.ambrosia]:[el('0')]};
 const doc={querySelectorAll:(s:string)=>nodes[s]??[],defaultView:{getComputedStyle:()=>({visibility:'visible'})}} as unknown as Document;
 assert.deepEqual(readOwnAccount(doc).scores,{trade_ships:100,freighters:15,ambrosia:0});
 nodes[selectors.exact]=[el('1.234.567')];
 const reading=readOwnAccount(doc);assert.deepEqual(reading.scores,{trade_ships:100,freighters:15,ambrosia:0,gold:1234567});
 nodes[selectors.exact]=[];nodes[selectors.gold]=[el('0')];assert.equal(readOwnAccount(doc).scores.gold,0);
 nodes[selectors.trade]=[el('100'),el('200')];nodes[selectors.freight]=[el('15',true)];assert.equal(readOwnAccount(doc).scores.trade_ships,undefined);assert.equal(readOwnAccount(doc).scores.freighters,undefined);
 nodes[selectors.name]=[el('Atena'),el('Outra')];assert.throws(()=>readOwnAccount(doc));
 const profile=gameProfile({host:'s123-pt.ikariam.gameforge.com',player_id:'42',display_name:'Atena'});
 const {DB}=setup();let state:State={endpoint:CLOUD_API,entries:[],lastSync:null,token:'writer'};
 const store={async load(){return structuredClone(state)},async save(s:State){state=structuredClone(s)}};
 const queue=new Queue(store,(input,init)=>handle(new Request(input,init),{DB,EXTENSION_TOKEN:'writer',PASSIVE_COLLECTION:'true'}));
 await queue.addGameProfile(profile);await queue.configureGame(true);
 assert.equal((await queue.enqueueGame(profile.host,'Outra',reading.scores)).accepted,false);
 assert.equal((await queue.enqueueGame(profile.host,'Atena',reading.scores,'99')).accepted,false);
 assert.equal((await queue.enqueueGame(profile.host,'Atena',{total:1,...reading.scores})).accepted,false);
 assert.equal((await queue.enqueueGame(profile.host,reading.displayName,reading.scores,reading.playerId)).accepted,true);
 await queue.flush();assert.equal(state.entries[0].status,'synced');
 const a=(await (await handle(new Request(CLOUD_API+'/accounts',{headers:{Authorization:'Bearer writer'}}),{DB,EXTENSION_TOKEN:'writer'})).json() as {accounts:Summary[]}).accounts[0];
 assert.equal(a.metrics.gold.latest?.value,1234567);assert.equal(a.metrics.trade_ships.latest?.value,100);assert.equal(a.metrics.freighters.latest?.value,15);assert.equal(a.metrics.ambrosia.latest?.value,0);assert.equal(a.last_login,null);
});

test('account summaries use simple D1 read batches and expose only a bounded diagnostic on query failure',async()=>{
 const {DB,post,env}=setup();await post(event({scores:{gold:42,trade_ships:100}}));
 let batches=0;
 const readDB={prepare(sql:string){assert.doesNotMatch(sql,/WITH latest_|UNION ALL/);return DB.prepare(sql)},async batch(statements:Parameters<typeof DB.batch>[0]){batches++;return DB.batch(statements)}};
 const req=()=>new Request('http://127.0.0.1:8787/api/v1/accounts',{headers:{Authorization:'Bearer test-only'}});
 const ok=await handle(req(),{...env,DB:readDB});assert.equal(ok.status,200);assert.equal(batches,2);
 const data=await ok.json() as {accounts:Summary[]};assert.equal(data.accounts[0].metrics.gold.latest?.value,42);
 const brokenDB={...readDB,async batch(){throw Error('private D1 details')}};
 const error=await handle(req(),{...env,DB:brokenDB});assert.equal(error.status,500);assert.equal(error.headers.get('X-Tracker-Diagnostic'),'accounts-latest');assert.doesNotMatch(await error.text(),/private D1 details/);
});

test('finances balance is rounded consistently from its exact Portuguese decimal tooltip only in an open own panel',()=>{
 assert.equal(wholeGold('1.234.567,49'),1234567);assert.equal(wholeGold('1.234.567,50'),1234568);assert.equal(wholeGold('0,00'),0);assert.equal(wholeGold('1 234'),1234);
 for(const invalid of ['1,23M','1.23','-1,00','123,5','9007199254740991,50'])assert.throws(()=>wholeGold(invalid));
 const el=(textContent='',hidden=false,children:Record<string,unknown[]>={})=>({textContent,closest:()=>hidden?{}:null,getClientRects:()=>hidden?[]:[1],querySelectorAll:(selector:string)=>children[selector]??[]});
 const name=el('Atena');
 const balanceLabel=el('Quantidade de ouro');
 const balance=el('1,23M',false,{':scope > div.tooltip':[el('1.234.567,75',true)]});
 const income=el('',false,{'td.sigma':[el('Rendimento de ouro')],'td.nowrap.res':[el('9.999',false,{':scope > div.tooltip':[el('9.999,00')]})]});
 const row=el('',false,{'td.sigma':[balanceLabel],'td.nowrap.res':[balance]});
 const panel=el('',false,{'table.table01.border.left tr':[row,income]});
 let panels:unknown[]=[panel];
 const doc={querySelectorAll:(selector:string)=>selector==='#GF_toolbar li.avatarName > a.noViewParameters'?[name]:selector==='#finances_c #finances'?panels:[],defaultView:{getComputedStyle:()=>({visibility:'visible'})}} as unknown as Document;
 assert.equal(goldDetailsVisible(doc),true);assert.equal(readOwnAccount(doc).scores.gold,1234568);
 panels=[el('',true,{'table.table01.border.left tr':[row,income]})];assert.equal(goldDetailsVisible(doc),false);assert.equal(readOwnAccount(doc).scores.gold,undefined);
 panels=[panel,panel];assert.equal(readOwnAccount(doc).scores.gold,undefined);
 panels=[el('',false,{'table.table01.border.left tr':[row,row]})];assert.equal(readOwnAccount(doc).scores.gold,undefined);
 panels=[el('',false,{'table.table01.border.left tr':[income]})];assert.equal(readOwnAccount(doc).scores.gold,undefined);
 panels=[el('',false,{'table.table01.border.left tr':[el('',false,{'td.sigma':[balanceLabel],'td.nowrap.res':[el('1,23M',true,{':scope > div.tooltip':[el('1.234.567,75')]})]})]})];assert.equal(readOwnAccount(doc).scores.gold,undefined);
});
