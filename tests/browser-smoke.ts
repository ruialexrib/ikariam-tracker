import {createServer} from 'node:http';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {handle} from '../apps/api/src/core.ts';
import {localDatabase} from './sqlite-adapter.ts';
const modulePath=process.env.PLAYWRIGHT_MODULE;
const executablePath=process.env.CHROMIUM_PATH;
if(!modulePath||!executablePath)throw Error('Define PLAYWRIGHT_MODULE e CHROMIUM_PATH');
const playwright=await import(pathToFileURL(modulePath).href);
const env={DB:localDatabase(),DEV_TOKEN:'browser-test-only'};
const server=createServer(async(req,res)=>{try{const chunks:Buffer[]=[];for await(const chunk of req)chunks.push(chunk);const request=new Request('http://127.0.0.1:8787'+req.url,{method:req.method,headers:req.headers as HeadersInit,...(req.method==='POST'?{body:Buffer.concat(chunks)}:{})});const r=await handle(request,env);r.headers.forEach((v,k)=>res.setHeader(k,v));res.writeHead(r.status);res.end(Buffer.from(await r.arrayBuffer()));}catch{res.writeHead(500);res.end()}});
await new Promise<void>((resolve,reject)=>{server.once('error',reject);server.listen(8787,'127.0.0.1',()=>resolve())});
const profile=await mkdtemp(join(tmpdir(),'ikariam-browser-'));
let context:any;
try{
 const extension=resolve('apps/extension/dist/chrome');
 context=await playwright.chromium.launchPersistentContext(profile,{executablePath,headless:true,args:['--disable-extensions-except='+extension,'--load-extension='+extension]});
 const worker=context.serviceWorkers()[0]??await context.waitForEvent('serviceworker',{timeout:15000});
 const extensionId=new URL(worker.url()).host;
 const page=await context.newPage();page.on('pageerror',(e:Error)=>console.log('Erro do formulário: '+e.message));await page.goto('chrome-extension://'+extensionId+'/popup.html');
 await page.locator('#configuration').getByText('Credencial por configurar').waitFor({timeout:5000}).catch(()=>{});await page.locator('#endpoint').fill('http://127.0.0.1:8787');
 await page.locator('#token').fill('browser-test-only');await page.locator('#settings button').click();await page.getByText('Credencial configurada',{exact:true}).waitFor({timeout:5000});
 await page.locator('#settingsButton').click();assert.equal(await page.locator('#homeView').isVisible(),true);assert.equal(await page.locator('#settingsView').isVisible(),false);assert.equal(await page.locator('#manualPanel').count(),0);
 await page.locator('#settingsButton').click();await page.locator('#advancedPanel > summary').click();assert.equal(await page.locator('#form').count(),0);
 const refused=await page.evaluate(async()=>await (globalThis as any).chrome.runtime.sendMessage({type:'enqueue',observation:{}}));
 assert.equal(refused.ok,false);const edited=await page.evaluate(async()=>await (globalThis as any).chrome.runtime.sendMessage({type:'edit',observation:{}}));assert.equal(edited.ok,false);
 const r=await fetch('http://127.0.0.1:8787/api/v1/accounts',{headers:{Authorization:'Bearer browser-test-only'}});const data=await r.json();assert.equal(data.accounts.length,0);console.log('Teste de extensão Chromium: configuração, popup compacto e remoção do registo manual OK.');
}finally{await context?.close();server.close();await rm(profile,{recursive:true,force:true})}

