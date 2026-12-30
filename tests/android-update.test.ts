import test from 'node:test';
import assert from 'node:assert/strict';
import {handle,type Env} from '../apps/api/src/core.ts';

const env:Env={DB:{} as Env['DB'],ANDROID_TOKEN:'reader',DASHBOARD_TOKEN:'dashboard',EXTENSION_TOKEN:'writer',GITHUB_RELEASES_TOKEN:'repo-test'};
const request=(path='',token='reader',bindings=env)=>handle(new Request('https://tracker.example.invalid/api/v1/android/update'+path,{headers:{Authorization:'Bearer '+token}}),bindings);
const release=(version:string,id:number)=>({
 tag_name:'android-v'+version,draft:false,prerelease:false,
 assets:[{id,name:'IkariamTracker-'+version+'-cloud.apk',state:'uploaded',size:3,digest:'sha256:'+'a'.repeat(64)}]
});

test('Only Android can check and download, even without a repository token',async t=>{
 const fetchMock=t.mock.method(globalThis,'fetch',async()=>{throw Error('Unauthorized upstream request')});
 for(const bindings of [env,{...env,GITHUB_RELEASES_TOKEN:undefined}])for(const route of ['', '/1']){
  for(const token of ['dashboard','writer'])assert.equal((await request(route,token,bindings)).status,403);
  assert.equal((await request(route,'unknown',bindings)).status,401);
 }
 assert.equal(fetchMock.mock.callCount(),0);
});

test('Discover and download the public Android release with no GitHub token',async t=>{
 const bindings={...env,GITHUB_RELEASES_TOKEN:undefined};
 const releases=[release('0.2.4',4),release('0.2.5',5)];
 let destination='https://release-assets.githubusercontent.com/download';
 const calls:string[]=[];
 t.mock.method(globalThis,'fetch',async(url:string,init:RequestInit)=>{
  assert.equal(init.redirect,'manual');
  assert.equal(new Headers(init.headers).get('Authorization'),null);
  calls.push(url);
  if(url==='https://api.github.com/repos/ruialexrib/ikariam-tracker/releases?per_page=100')return Response.json(releases);
  if(url==='https://github.com/ruialexrib/ikariam-tracker/releases/download/android-v0.2.5/IkariamTracker-0.2.5-cloud.apk')
   return new Response(null,{status:302,headers:{Location:destination}});
  assert.equal(url,destination);
  return new Response('apk');
 });
 const response=await request('','reader',bindings);
 assert.equal(response.status,200);
 assert.deepEqual(await response.json(),{tag:'android-v0.2.5',name:'IkariamTracker-0.2.5-cloud.apk',id:5,size:3,digest:'sha256:'+'a'.repeat(64)});
 assert.equal((await request('/4','reader',bindings)).status,404);
 const apk=await request('/5','reader',bindings);
 assert.equal(await apk.text(),'apk');
 assert.equal(apk.headers.get('Content-Type'),'application/vnd.android.package-archive');
 assert.ok(calls.includes(destination));
 destination='https://release-assets.githubusercontent.com.example.invalid/download';
 assert.equal((await request('/5','reader',bindings)).status,502);
 assert.ok(!calls.includes(destination));
});

test('Choose the newest eligible Android APK and keep repository credentials on GitHub',async t=>{
 const releases=[
  {...release('2.0.0',6),draft:true},{...release('1.0.0',5),prerelease:true},
  {...release('3.0.0',4),tag_name:'extensions-v3.0.0'},
  release('0.2.9',3),release('0.2.10',2),release('0.2.8',1)
 ];
 let location='https://release-assets.githubusercontent.com/download';
 let downloads=0;
 t.mock.method(globalThis,'fetch',async(url:string,init:RequestInit)=>{
  assert.equal(init.redirect,'manual');
  const auth=new Headers(init.headers).get('Authorization');
  if(url===location){
   assert.equal(auth,null);
   return new Response('apk',{headers:{'X-Private':'hidden'}});
  }
  assert.equal(auth,'Bearer repo-test');
  assert.equal(new URL(url).hostname,'api.github.com');
  if(url.endsWith('?per_page=100'))return Response.json(releases);
  assert.ok(url.endsWith('/assets/2'));downloads++;
  return new Response(null,{status:302,headers:{Location:location}});
 });
 const selected=await (await request()).json();
 assert.equal(selected.tag,'android-v0.2.10');
 assert.equal((await request('/3')).status,404);
 assert.equal(downloads,0);
 const apk=await request('/2');
 assert.equal(await apk.text(),'apk');
 assert.equal(apk.headers.get('X-Private'),null);
 location='https://release-assets.githubusercontent.com.example.invalid/file';
 assert.equal((await request('/2')).status,502);
 releases.splice(3);
 const invalid=release('9.9.9',9);
 invalid.assets[0].digest='';
 releases.push(invalid);
 assert.equal((await request()).status,204);
});

test('Upstream errors never disclose repository details',async t=>{
 t.mock.method(globalThis,'fetch',async()=>new Response('private failure',{status:403}));
 const result=await request();
 assert.equal(result.status,502);
 assert.doesNotMatch(await result.text(),/private failure/);
});

test('GitHub rate limits and connection failures have safe diagnostic codes',async t=>{
 let upstream=new Response('private failure',{status:403,headers:{'X-RateLimit-Remaining':'0'}});
 let networkFailure=false;
 t.mock.method(globalThis,'fetch',async()=>{if(networkFailure)throw Error('private upstream details');return upstream;});
 let r=await request();assert.equal(r.status,502);assert.equal(r.headers.get('X-Tracker-Diagnostic'),'github-rate-limit');assert.doesNotMatch(await r.text(),/private/);
 upstream=new Response('private failure',{status:404});r=await request();assert.equal(r.status,502);assert.equal(r.headers.get('X-Tracker-Diagnostic'),'github-status-404');
 networkFailure=true;r=await request();assert.equal(r.status,502);assert.equal(r.headers.get('X-Tracker-Diagnostic'),'github-network');assert.doesNotMatch(await r.text(),/private/);
});
