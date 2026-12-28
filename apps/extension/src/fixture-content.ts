import {readFixture,fixtureFingerprint} from './fixture-parser.ts';
import {ext} from './webext.ts';

const fixtureUrl=new URL(location.href);
if(fixtureUrl.origin==='http://127.0.0.1:8790' && fixtureUrl.pathname.startsWith('/fixtures/') && !fixtureUrl.search && !fixtureUrl.hash){
 let last='';let timer:ReturnType<typeof setTimeout>|undefined;let active=false;
 const report=(message:string)=>{const marker=document.querySelector('[data-tracker-status]');if(marker&&marker.textContent!==message)marker.textContent=message};
 async function observe(){
  if(active)return;active=true;
  try{
   const observation=readFixture(document);const fingerprint=fixtureFingerprint(observation);
   const result=await ext.runtime.sendMessage({type:'fixture-observation',observation}) as {ok:boolean;data?:{accepted:boolean;message:string};error?:string};
   if(result.ok&&result.data){last=result.data.accepted?fingerprint:last;report(result.data.message)}
   else report(result.error??'Recolha fictícia interrompida')
  }catch(e){if(last)last='';report(e instanceof Error?e.message:'Contexto ambíguo')}
  finally{active=false}
 }
 function changed(){if(timer!==undefined)clearTimeout(timer);timer=setTimeout(()=>void observe(),250)}
 const observer=new MutationObserver(records=>{if(records.some(r=>!(r.target instanceof Element?r.target:r.target.parentElement)?.closest('[data-tracker-status]')))changed()});
 observer.observe(document.documentElement,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['hidden','aria-hidden','data-tracker-field','data-tracker-fixture']});
 void observe();
 addEventListener('pagehide',()=>{observer.disconnect();if(timer!==undefined)clearTimeout(timer)},{once:true});
 setInterval(()=>{if(document.visibilityState==='visible')void observe()},60000);
}
