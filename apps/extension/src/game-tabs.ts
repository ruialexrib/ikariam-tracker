/** Attach only to already open, explicitly permitted game pages. Never navigate or reload. */
export type OpenTab={id?:number;url?:string;discarded?:boolean;status?:string};
export interface TabReader{
 query(options:{url:string[]}):Promise<OpenTab[]>;
 execute(options:{target:{tabId:number};files:string[]}):Promise<unknown>;
}
export async function attachOpenGameTabs(origins:Iterable<string>,api:TabReader):Promise<number>{
 const allowed=new Set(origins);if(!allowed.size)return 0;
 const tabs=await api.query({url:[...allowed]});
 const eligible=tabs.filter(tab=>{
  if(typeof tab.id!=='number'||tab.discarded||tab.status==='loading'||!tab.url)return false;
  try{const u=new URL(tab.url);return u.protocol==='https:'&&allowed.has(u.origin+'/*')}catch{return false}
 });
 const ids=[...new Set(eligible.map(tab=>tab.id!))];
 const results=await Promise.allSettled(ids.map(tabId=>api.execute({target:{tabId},files:['game-content.js']})));
 return results.filter(r=>r.status==='fulfilled').length;
}

type PageUrl={schemes:string[];hostEquals?:string;hostSuffix?:string};
export interface DeclarativeContent{
 PageStateMatcher:new(options:{pageUrl:PageUrl})=>unknown;
 ShowAction:new()=>unknown;
 onPageChanged:{
  removeRules(ids:string[],done:()=>void):void;
  addRules(rules:{id:string;conditions:unknown[];actions:unknown[]}[]):void;
 };
}

// Chrome persists declarative rules across service worker restarts.
export function installGameAction(api:DeclarativeContent){
 const id='ikariam-popup';
 const domain='ikariam.gameforge.com';
 api.onPageChanged.removeRules([id],()=>api.onPageChanged.addRules([{
  id,
  conditions:[
   new api.PageStateMatcher({pageUrl:{schemes:['https'],hostEquals:domain}}),
   new api.PageStateMatcher({pageUrl:{schemes:['https'],hostSuffix:'.'+domain}})
  ],
  actions:[new api.ShowAction()]
 }]));
}
