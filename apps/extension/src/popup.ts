import {API,CLOUD_API,formatDate,formatNumber,metricLabels,metrics,type Account,type Summary} from '../../../packages/shared/src/index.ts';
import {ext} from './webext.ts';
import type {State} from './queue.ts';
import {gameHost,gameProfile,type GameProfile} from './game-profile.ts';
const el=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
const input=(id:string)=>el<HTMLInputElement>(id);
const status=el<HTMLElement>('status');
el('extensionVersion').textContent='Versão '+ext.runtime.getManifest().version;
let accounts:Summary[]=[];let initialized=false;let changingGame=false;
async function message<T>(type:string,extra:Record<string,unknown>={}):Promise<T>{const r=await ext.runtime.sendMessage({type,...extra}) as {ok:boolean;data:T;error?:string};if(!r.ok)throw Error(r.error);return r.data}
async function refreshAccounts(){try{const r=await message<{accounts:Summary[]}>('accounts');accounts=r.accounts;if(lastState)renderOverview(lastState)}catch{/* estado local continua disponível */}}
type PopupState=Omit<State,'token'>&{configured:boolean;fixtureBuild:boolean;gameProfiles:GameProfile[];gameEnabled:boolean;gameStatus:string};
let settingsOpen=false;let profileSignature='';let lastState:PopupState|undefined;
function showSettings(show:boolean,focus?:'config'|'profiles'|'advanced'){
 settingsOpen=show;el('homeView').hidden=show;el('settingsView').hidden=!show;
 const button=el<HTMLButtonElement>('settingsButton');button.textContent=show?'Voltar':'Definições';button.setAttribute('aria-expanded',String(show));
 if(focus){el<HTMLDetailsElement>(focus+'Panel').open=true}
}
el('settingsButton').onclick=()=>showSettings(!settingsOpen);
el('addProfile').onclick=()=>showSettings(true,'profiles');
el('syncDetails').onclick=()=>showSettings(true,'advanced');
function sameAccount(a:Account,b:Account){return a.community===b.community&&a.server_id===b.server_id&&a.player_id===b.player_id}
function pill(label:string,state:string){const node=document.createElement('span');node.className='state-pill';node.dataset.state=state;node.textContent=label;return node}
function accountInfo(name:string,subtitle:string){const info=document.createElement('div');info.className='account-info';const title=document.createElement('strong');title.textContent=name;const sub=document.createElement('small');sub.textContent=subtitle;info.append(title,sub);return info}
function renderOverview(s:PopupState){
 const list=el('accountOverview');list.replaceChildren();
 const profiles=s.gameProfiles??[];const errors=s.entries.filter(e=>e.status==='error').length;const pending=s.entries.filter(e=>e.status==='pending').length;
 const sync=el('syncState');sync.dataset.state=errors?'error':pending?'pending':s.lastSync?'synced':'none';
 sync.textContent=errors?errors+' com erro':pending?pending+' pendente'+(pending===1?'':'s'):s.lastSync?'Sincronizado':'Sem registos';
 el('syncDate').textContent=formatDate(s.lastSync);
 el('syncDetails').hidden=!errors&&!pending;
 el('accountsPanel').hidden=s.fixtureBuild;
 el('noProfiles').hidden=profiles.length>0;
 for(const p of profiles){
  const entries=s.entries.filter(e=>sameAccount(e.observation.account,p.account));
  const remote=accounts.find(a=>sameAccount(a,p.account));
  const failed=entries.some(e=>e.status==='error'),waiting=entries.some(e=>e.status==='pending'),synced=entries.some(e=>e.status==='synced')||!!remote?.last_sync;
  const row=document.createElement('li');
  const info=accountInfo(p.account.display_name,p.host.split('.')[0]);
  let latest=Date.parse(remote?.last_sync??'');
  for(const entry of entries){
   if(entry.status!=='synced'||!entry.receivedAt)continue;
   const received=Date.parse(entry.receivedAt);
   if(Number.isFinite(received)&&(!Number.isFinite(latest)||received>latest))latest=received;
  }
  const date=document.createElement('small');
  date.textContent=Number.isFinite(latest)?'Última sincronização: '+formatDate(new Date(latest).toISOString()):'Sem sincronização registada';
  info.append(date);
  row.append(info,pill(failed?'Erro':waiting?'Pendente':synced?'Sincronizado':'À espera',failed?'error':waiting?'pending':synced?'synced':'none'));list.append(row);
 }
}
function renderProfiles(s:PopupState){
 const profiles=s.gameProfiles??[];const signature=JSON.stringify(profiles);
 if(signature===profileSignature)return;
 profileSignature=signature;const list=el('gameProfiles');list.replaceChildren();
 for(const p of profiles){const li=document.createElement('li');li.append(accountInfo(p.account.display_name,p.host.split('.')[0]));
  const remove=document.createElement('button');remove.type='button';remove.textContent='Remover';remove.setAttribute('aria-label','Remover '+p.account.display_name+' de '+p.host);
  remove.onclick=async()=>{try{await message('game-profile-remove',{host:p.host,playerId:p.account.player_id});await refresh()}catch(e){status.textContent=String(e)}};
  li.append(remove);list.append(li)
 }
}
function renderEntries(s:PopupState){
 const list=el('entries');list.replaceChildren();
 if(!s.entries.length){const empty=document.createElement('li');empty.textContent='Sem registos locais.';list.append(empty);return}
 // Keep the latest 20, and all outstanding errors or pending events.
 const recent=[...s.entries].reverse();const displayed=recent.filter((e,i)=>i<20||e.status!=='synced');
 for(const e of displayed){const row=document.createElement('li');row.textContent=e.observation.account.display_name+' · '+({pending:'Pendente',synced:'Sincronizado',error:'Erro'}[e.status])+(e.message?' · '+e.message:'');const values=e.observation.scores??{};const detail=document.createElement('small');detail.className='metric-detail';detail.textContent=metrics.filter(m=>values[m]!==undefined).map(m=>metricLabels[m]+': '+formatNumber(values[m]!)).join(' · ')||'Acesso sem medições';row.append(detail);list.append(row)}
}
async function refresh(){try{
 const s=await message<PopupState>('state');lastState=s;
 if(!initialized){input('endpoint').value=s.configured?(s.endpoint??API):(s.fixtureBuild?API:(CLOUD_API||API));initialized=true;if(!s.configured)showSettings(true,'config')}
 el('fixturePanel').hidden=!s.fixtureBuild;el('gamePanel').hidden=s.fixtureBuild;el('profilesPanel').hidden=s.fixtureBuild;el('localDashboard').hidden=s.endpoint!==API;
 if(!changingGame)input('gameEnabled').checked=!!s.gameEnabled;
 el('collectionDot').classList.toggle('active',!!s.gameEnabled);
 el('collectionState').textContent=s.gameEnabled?'Recolha ativa':'Recolha suspensa';
 const detail=!s.configured?'Falta configurar a credencial.':!(s.gameProfiles?.length)?'Adiciona uma conta para começar.':!s.gameEnabled?'':(s.gameStatus==='Medições próprias guardadas na fila'||s.gameStatus==='Pontuação própria guardada na fila')||s.gameStatus.startsWith('Conta própria observada')?'':s.gameStatus;
 el('gameStatus').textContent=detail;el('gameStatus').hidden=!detail;
 input('fixtureEnabled').checked=!!s.fixtureEnabled;el('fixtureStatus').textContent=s.fixtureEnabled?'Recolha fictícia ativa':'Recolha fictícia suspensa';
 el('configuration').textContent=s.configured?'Credencial configurada':'Credencial por configurar';
 renderOverview(s);renderProfiles(s);renderEntries(s)
 }catch(e){status.textContent=String(e)}}
el<HTMLFormElement>('settings').onsubmit=async ev=>{ev.preventDefault();const feedback=el('credentialStatus');feedback.hidden=false;feedback.textContent='A guardar credencial…';try{await message('configure',{token:input('token').value,endpoint:input('endpoint').value});input('token').value='';feedback.textContent='Credencial guardada. A verificar a ligação…';el('gameFeedback').hidden=true;await refresh();try{await message('accounts');feedback.textContent='Credencial guardada. Ligação à API confirmada.'}catch{feedback.textContent='Credencial guardada, mas a API não respondeu ou recusou a autenticação. Confirma o endereço e o token.'}await refreshAccounts()}catch(e){feedback.textContent=e instanceof Error?e.message:String(e)}};
el('sync').onclick=async()=>{try{await message('sync');await refreshAccounts();await refresh()}catch(e){status.textContent=String(e)}};
el<HTMLFormElement>('gameProfileForm').onsubmit=async ev=>{ev.preventDefault();try{const host=gameHost(input('gameHost').value).host;const profile={host,player_id:input('gamePlayer').value.trim(),display_name:input('gameName').value.trim()};gameProfile(profile);if(!ext.permissions)throw Error('Permissões opcionais indisponíveis');const granted=await ext.permissions.request({origins:['https://'+host+'/*']});if(!granted)throw Error('Acesso ao domínio não concedido');await message('game-profile-add',{profile});input('gamePlayer').value='';input('gameName').value='';status.textContent='Conta adicionada.';await refresh()}catch(e){status.textContent=e instanceof Error?e.message:String(e)}};
input('gameEnabled').onchange=async()=>{const checkbox=input('gameEnabled');const enabled=checkbox.checked;const feedback=el('gameFeedback');changingGame=true;checkbox.disabled=true;feedback.hidden=false;feedback.textContent=enabled?'A ativar a leitura passiva…':'A suspender a leitura…';try{await message('game-toggle',{enabled});feedback.hidden=true;feedback.textContent='';if(enabled)el<HTMLDetailsElement>('profilesPanel').open=false}catch(e){feedback.textContent=e instanceof Error?e.message:String(e);if(feedback.textContent.includes('credencial')){showSettings(true,'config');status.textContent=feedback.textContent}else if(feedback.textContent.includes('conta própria')){showSettings(true,'profiles');status.textContent=feedback.textContent}}finally{changingGame=false;checkbox.disabled=false;await refresh()}};
 input('fixtureEnabled').onchange=async()=>{try{await message('fixture-toggle',{enabled:input('fixtureEnabled').checked});await refresh()}catch(e){status.textContent=String(e);await refresh()}};
void refresh();void refreshAccounts();setInterval(()=>void refresh(),2000);setInterval(()=>{if(lastState?.configured)void refreshAccounts()},30000);


