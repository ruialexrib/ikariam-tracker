import {readOwnAccount,classificationState,categoryIsCurrent,type ClassificationState} from './game-reader.ts';
import {ext} from './webext.ts';
// Only the extension's dynamically registered, explicitly permitted origins execute this script.
type ReaderGlobal=typeof globalThis & {__ikariamTrackerObserve?:()=>void};
const readerGlobal=globalThis as ReaderGlobal;
function installReader(){
if(readerGlobal.__ikariamTrackerObserve){readerGlobal.__ikariamTrackerObserve();return}
let lastName='';let lastClassification:ClassificationState|null=null;let lastAttempt=0;let unavailable=false;let active=false;let timer:ReturnType<typeof setTimeout>|undefined;
async function observe(){
 if(active||document.visibilityState!=='visible')return;
 active=true;
 try{
  // Check opt-in and exact permitted host before reading any game DOM.
  const permission=await ext.runtime.sendMessage({type:'own-game-ready'}) as {ok?:boolean;data?:{enabled?:boolean}};
  if(!permission?.ok||!permission.data?.enabled){lastName='';lastAttempt=0;lastClassification=null;return}
  if(document.visibilityState!=='visible')return;
  const reading=readOwnAccount(document);
  const classification=classificationState(document,reading);
  // A changed category alone does not establish that the displayed score is fresh.
  if(!categoryIsCurrent(lastClassification,classification))return;
  lastClassification=classification;unavailable=false;
  const signature=JSON.stringify(reading);
  const now=Date.now();if(signature===lastName&&now-lastAttempt<60000)return;
  lastName=signature;lastAttempt=now;
  // Only verified own identity and contract metrics are transmitted, not DOM/URLs.
  await ext.runtime.sendMessage({type:'own-game-observation',...reading});
 }catch{if(lastName){lastName='';lastAttempt=0}if(!unavailable){unavailable=true;try{await ext.runtime.sendMessage({type:'own-game-unavailable'})}catch{/* extension was unloaded */}}}
 finally{active=false}
}
function changed(){if(timer!==undefined)clearTimeout(timer);timer=setTimeout(()=>void observe(),500)}
const observer=new MutationObserver(changed);observer.observe(document.documentElement,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['hidden','aria-hidden','class','title','selected']});
readerGlobal.__ikariamTrackerObserve=()=>{lastAttempt=0;void observe()};
document.addEventListener('change',event=>{if((event.target as Element|null)?.id==='js_highscoreType')changed()});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void observe()});
void observe();
const interval=setInterval(()=>void observe(),60000);
addEventListener('pagehide',event=>{if((event as PageTransitionEvent).persisted)return;observer.disconnect();clearInterval(interval);if(timer!==undefined)clearTimeout(timer);delete readerGlobal.__ikariamTrackerObserve});
}
installReader();
