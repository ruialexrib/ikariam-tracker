import {API,apiEndpoint,validateObservation} from '../../../packages/shared/src/index.ts';
import {Queue,type State} from './queue.ts';
import {gameHost,gameProfile,type GameProfile} from './game-profile.ts';
import {ext} from './webext.ts';
import {attachOpenGameTabs} from './game-tabs.ts';
import {installGameAction,type DeclarativeContent} from './game-tabs.ts';
const store={async load(){return (await ext.storage.local.get('state')).state as State??{token:'',entries:[],lastSync:null}},async save(state:State){await ext.storage.local.set({state})}};
const queue=new Queue(store);
const FIXTURE_BUILD=false;
const rules=(ext as typeof ext & {declarativeContent?:DeclarativeContent}).declarativeContent;
if(!FIXTURE_BUILD&&rules)ext.runtime.onInstalled.addListener(()=>installGameAction(rules));
let registration:Promise<void>=Promise.resolve();
async function reconcileGameScripts(attach:boolean){
 if(FIXTURE_BUILD||!ext.scripting||!ext.permissions)return;
 const s=await store.load();const target=new Map<string,string>();
 if(s.gameEnabled)for(const p of s.gameProfiles??[]){const origin='https://'+p.host+'/*';if(await ext.permissions.contains({origins:[origin]}))target.set('ikariam-own-'+p.host.split('.')[0],origin)}
 const current=(await ext.scripting.getRegisteredContentScripts()).filter(v=>v.id.startsWith('ikariam-own-'));
 const remove=current.filter(v=>!target.has(v.id)||v.matches?.[0]!==target.get(v.id));
 if(remove.length)await ext.scripting.unregisterContentScripts({ids:remove.map(v=>v.id)});
 const kept=new Set(current.filter(v=>!remove.includes(v)).map(v=>v.id));
 for(const [id,origin] of target)if(!kept.has(id))await ext.scripting.registerContentScripts([{id,matches:[origin],js:['game-content.js'],runAt:'document_idle',allFrames:false,persistAcrossSessions:true}]);
 if(attach&&ext.tabs&&typeof ext.scripting.executeScript==='function'){const tabs=ext.tabs;const scripting=ext.scripting;await attachOpenGameTabs(target.values(),{query:options=>tabs.query(options),execute:options=>scripting.executeScript(options)});}
}
function syncGameScripts(attach=false){registration=registration.catch(()=>{}).then(()=>reconcileGameScripts(attach));return registration}
function schedule(attach=false){ext.alarms.create('sync',{periodInMinutes:1});void queue.flush();void syncGameScripts(attach).catch(()=>{})}
ext.runtime.onStartup.addListener(()=>schedule(true));ext.runtime.onInstalled.addListener(()=>schedule(true));
ext.alarms.onAlarm.addListener(a=>{if(a.name==='sync')void queue.flush()});
ext.runtime.onMessage.addListener((message,sender,reply)=>{
 if(sender.id!==ext.runtime.id)return;
 const fixtureSender=FIXTURE_BUILD&&sender.frameId===0&&sender.url==='http://127.0.0.1:8790/fixtures/local-account.html';
 let host:string|null=null;
 if(!FIXTURE_BUILD&&sender.frameId===0&&sender.url){try{const u=new URL(sender.url);if(u.protocol==='https:')host=gameHost(u.hostname).host}catch{/* not the game */}}
 const isPopup=sender.url===ext.runtime.getURL('popup.html');
 if(!fixtureSender&&!host&&!isPopup)return;
 void(async()=>{if(!message||typeof message!=='object')throw Error('Mensagem inválida');const m=message as Record<string,unknown>;
 if(fixtureSender){if(m.type!=='fixture-observation')throw Error('Mensagem fictícia inválida');const r=await queue.enqueueFixture(validateObservation(m.observation));if(r.accepted)void queue.flush();return r}
 if(host&&!isPopup){
  if(!await ext.permissions?.contains({origins:['https://'+host+'/*']}))throw Error('Domínio não autorizado');
  if(m.type==='own-game-ready'){const s=await store.load();return {enabled:!!s.token&&!!s.gameEnabled&&!!s.gameProfiles?.some(p=>p.host===host)}}
  if(m.type==='own-game-unavailable'){await queue.gameUnavailable(host);return {}}
  if(m.type!=='own-game-observation'||typeof m.displayName!=='string'||(m.playerId!==undefined&&typeof m.playerId!=='string')||Object.keys(m).some(k=>!['type','displayName','scores','playerId'].includes(k)))throw Error('Mensagem DOM inválida');
  const r=await queue.enqueueGame(host,m.displayName,m.scores,m.playerId as string|undefined);if(r.accepted)void queue.flush();return r
 }
 switch(m.type){
 case 'state':{const s=await store.load();return {configured:!!s.token,fixtureEnabled:FIXTURE_BUILD&&!!s.fixtureEnabled,fixtureBuild:FIXTURE_BUILD,endpoint:s.endpoint??API,entries:s.entries,lastSync:s.lastSync,gameEnabled:!FIXTURE_BUILD&&!!s.gameEnabled,gameProfiles:FIXTURE_BUILD?[]:s.gameProfiles??[],gameStatus:s.gameStatus??''}}
 case 'configure':if(typeof m.token!=='string'||m.token.length<1||m.token.length>512)throw Error('Credencial inválida');{const endpoint=apiEndpoint(m.endpoint);if(FIXTURE_BUILD&&endpoint!==API)throw Error('A extensão de teste só comunica com a API local');await queue.configure(m.token,endpoint);void queue.flush();if(!FIXTURE_BUILD)void syncGameScripts(true).catch(()=>{});return {}}
 case 'fixture-toggle':if(!FIXTURE_BUILD||typeof m.enabled!=='boolean')throw Error('Recolha fictícia não disponível');await queue.configureFixture(m.enabled);return {};
 case 'game-profile-add':{if(FIXTURE_BUILD)throw Error('Perfil real indisponível neste pacote de teste');const p=gameProfile(m.profile);if(!await ext.permissions?.contains({origins:['https://'+p.host+'/*']}))throw Error('É necessário conceder acesso ao domínio exato');await queue.addGameProfile(p);await syncGameScripts(true);return {}}
 case 'game-profile-remove':{if(FIXTURE_BUILD||typeof m.host!=='string'||typeof m.playerId!=='string')throw Error('Perfil inválido');await queue.removeGameProfile(m.host,m.playerId);await syncGameScripts();const s=await store.load();if(!s.gameProfiles?.some((p:GameProfile)=>p.host===m.host))await ext.permissions?.remove({origins:['https://'+gameHost(m.host).host+'/*']});return {}}
 case 'game-toggle':if(FIXTURE_BUILD||typeof m.enabled!=='boolean')throw Error('Recolha real indisponível neste pacote de teste');await queue.configureGame(m.enabled);await syncGameScripts(m.enabled);return {};
 case 'sync':await queue.flush();return {};
 case 'accounts':{const s=await store.load();const r=await fetch((s.endpoint??API)+'/accounts',{headers:{Authorization:'Bearer '+s.token},redirect:'error',signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('Não foi possível consultar contas ('+r.status+')');return r.json()}
 default:throw Error('Mensagem inválida')
 }} )().then(data=>reply({ok:true,data}),e=>reply({ok:false,error:e instanceof Error?e.message:'Erro'}));return true;
});
schedule();
