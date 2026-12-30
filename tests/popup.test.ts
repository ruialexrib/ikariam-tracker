import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {installGameAction} from '../apps/extension/src/game-tabs.ts';
test('Chrome limits the popup to HTTPS on the exact Ikariam domain or a subdomain',()=>{
 class Matcher{
  constructor(public options:{pageUrl:{schemes:string[];hostEquals?:string;hostSuffix?:string}}){}
 }
 let conditions:unknown[]=[];
 installGameAction({PageStateMatcher:Matcher,ShowAction:class {},onPageChanged:{
  removeRules(ids,done){assert.deepEqual(ids,['ikariam-popup']);done()},
  addRules(rules){conditions=rules[0].conditions;assert.equal(rules[0].actions.length,1)}
 }});
 const matches=(url:string)=>{
  const {protocol,hostname}=new URL(url);
  return conditions.some(m=>{
   assert.ok(m instanceof Matcher);
   const f=m.options.pageUrl;
   return f.schemes.includes(protocol.slice(0,-1))&&(f.hostEquals===hostname||!!f.hostSuffix&&hostname.endsWith(f.hostSuffix));
  });
 };
 for(const url of ['https://ikariam.gameforge.com','https://s123-pt.ikariam.gameforge.com/'])assert.ok(matches(url));
 for(const url of ['http://s123-pt.ikariam.gameforge.com','https://fakeikariam.gameforge.com','https://ikariam.gameforge.com.example.org','https://example.org/ikariam.gameforge.com'])assert.ok(!matches(url));
});
import {CLOUD_API,formatDate} from '../packages/shared/src/index.ts';
class FakeElement{
 hidden=false;open=false;checked=false;disabled=false;value='';textContent='';className='';classList={toggle(){}};
 dataset:Record<string,string>={};children:FakeElement[]=[];attributes:Record<string,string>={};
 onclick?:()=>void;
 replaceChildren(...children:FakeElement[]){this.children=children}
 append(...children:FakeElement[]){this.children.push(...children)}
 add(child:FakeElement){this.children.push(child)}
 setAttribute(name:string,value:string){this.attributes[name]=value}
}
test('popup compacto mantém definições e registos fora do ecrã principal',async()=>{
 const html=readFileSync(new URL('../apps/extension/popup.html',import.meta.url),'utf8');
 const ids=[...html.matchAll(/<[^>]+\bid="([^"]+)"[^>]*>/g)];
 const items=new Map(ids.map(m=>{const el=new FakeElement();el.hidden=/\bhidden\b/.test(m[0]);return [m[1],el] as const}));
 assert.equal(items.size,ids.length,'identificadores únicos');
 const get=(id:string)=>{const el=items.get(id);assert.ok(el,'elemento em falta: '+id);return el};
 const account={community:'pt',server_id:'123',player_id:'42',display_name:'Atena'};
 const state={configured:true,fixtureBuild:false,gameEnabled:true,gameProfiles:[{host:'s123-pt.ikariam.gameforge.com',account}],gameStatus:'Pontuação própria guardada na fila',lastSync:'2025-01-02T10:00:00.000Z',endpoint:CLOUD_API,entries:[{status:'synced',observation:{account,source:'passive'}}]};
 const second={...account,server_id:'124'},third={...account,player_id:'77',display_name:'Hera'};
 state.gameProfiles.push({host:'s124-pt.ikariam.gameforge.com',account:second},{host:state.gameProfiles[0].host,account:third});
 const local='2025-07-02T10:00:00.000Z',remote='2025-07-03T11:00:00.000Z';
 const receipt=(receivedAt:string,status='synced')=>({receivedAt,status,observation:{account,source:'passive'}});
 state.entries.push(receipt(local),receipt(state.lastSync),receipt(remote,'pending'));
 const previous=new Map<string,PropertyDescriptor|undefined>();
 const globals=globalThis as unknown as Record<string,unknown>;
 const assign=(key:string,value:unknown)=>{previous.set(key,Object.getOwnPropertyDescriptor(globalThis,key));globals[key]=value};
 assign('document',{getElementById:get,createElement:()=>new FakeElement()});
 assign('Option',FakeElement);
 assign('chrome',{runtime:{getManifest:()=>({version:'9.8.7'}),async sendMessage(m:{type:string}){return {ok:true,data:m.type==='state'?state:{accounts:[{...second,last_sync:remote},{...account,last_sync:state.lastSync}]}}}}});
 assign('setInterval',()=>0);
 try{
  await import('../apps/extension/src/popup.ts');
  await new Promise<void>(resolve=>setImmediate(resolve));
  assert.equal(get('homeView').hidden,false);assert.equal(get('settingsView').hidden,true);
  assert.equal(get('extensionVersion').textContent,'Versão 9.8.7');assert.equal(get('extensionVersion').hidden,false);
  assert.equal(get('collectionState').textContent,'Recolha ativa');assert.equal(get('syncState').textContent,'1 pendente');
  const rows=get('accountOverview').children;
  assert.equal(rows.length,3);
  assert.deepEqual(rows.map(row=>row.children[0].children[2].textContent),[
   'Última sincronização: '+formatDate(local),'Última sincronização: '+formatDate(remote),'Sem sincronização registada'
  ]);
  assert.equal(rows[0].children[1].textContent,'Pendente');
  assert.equal(get('accountOverview').children[0].children[0].children[0].textContent,'Atena');
  assert.equal(get('advancedPanel').open,false);assert.equal(items.has('manualPanel'),false);assert.equal(items.has('form'),false);assert.doesNotMatch(html,/Registo manual/i);
  get('settingsButton').onclick?.();assert.equal(get('homeView').hidden,true);assert.equal(get('settingsView').hidden,false);
  get('settingsButton').onclick?.();assert.equal(get('homeView').hidden,false);
  get('addProfile').onclick?.();assert.equal(get('profilesPanel').open,true);assert.equal(get('settingsView').hidden,false);
 }finally{for(const [key,descriptor] of previous){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globals[key]}}
});


test('a extensão não aceita novas observações manuais por mensagem interna',()=>{
 const background=readFileSync(new URL('../apps/extension/src/background.ts',import.meta.url),'utf8');
 assert.doesNotMatch(background,/case ['"](?:enqueue|edit)['"]/);
});
