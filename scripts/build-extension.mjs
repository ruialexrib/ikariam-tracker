import {mkdir,readFile,writeFile,copyFile} from 'node:fs/promises';
import {stripTypeScriptTypes} from 'node:module';
import {cloudBuildUrl} from './build-config.mjs';
const root=new URL('../',import.meta.url);
const cloudApi=await cloudBuildUrl();
const cloudOrigin=cloudApi?new URL(cloudApi).origin:'';
const files=['packages/shared/src/index.ts','apps/extension/src/queue.ts','apps/extension/src/game-profile.ts','apps/extension/src/game-tabs.ts','apps/extension/src/webext.ts','apps/extension/src/background.ts','apps/extension/src/popup.ts'];
const gameFiles=['apps/extension/src/webext.ts','apps/extension/src/game-reader.ts','apps/extension/src/game-content.ts'];
const fixtureFiles=['packages/shared/src/index.ts','apps/extension/src/webext.ts','apps/extension/src/fixture-parser.ts','apps/extension/src/fixture-content.ts'];
const compile=(ts)=>stripTypeScriptTypes(ts,{mode:'transform'}).replace(/(from\s+['"][^'"]+)\.ts(['"])/g,'$1.js$2');
for(const target of ['chrome','firefox'])for(const fixture of [false,true]){
 const name=target+(fixture?'-fixture':'');
 const dest=new URL('apps/extension/dist/'+name+'/',root);await mkdir(dest,{recursive:true});
 for(const file of files){const out=new URL(file.replace(/\.ts$/,'.js'),dest);await mkdir(new URL('./',out),{recursive:true});let ts=await readFile(new URL(file,root),'utf8');if(file==='packages/shared/src/index.ts')ts=ts.replace('https://tracker.example.invalid/api/v1',fixture?'':cloudApi);if(fixture&&file.endsWith('/background.ts'))ts=ts.replace('const FIXTURE_BUILD=false','const FIXTURE_BUILD=true');await writeFile(out,compile(ts))}
 await copyFile(new URL('apps/extension/popup.html',root),new URL('popup.html',dest));await copyFile(new URL('packages/shared/theme.css',root),new URL('theme.css',dest));await copyFile(new URL('apps/extension/popup.css',root),new URL('popup.css',dest));
 if(fixture){
  const source=(await Promise.all(fixtureFiles.map(f=>readFile(new URL(f,root),'utf8')))).map(s=>s.replace(/^import .*\r?\n/gm,'').replace(/^export /gm,'')).join('\n');
  await writeFile(new URL('fixture-content.js',dest),'(()=>{\n'+compile(source)+'\n})();');
 }
 if(!fixture){
  const source=(await Promise.all(gameFiles.map(f=>readFile(new URL(f,root),'utf8')))).map(s=>s.replace(/^import .*\r?\n/gm,'').replace(/^export /gm,'')).join('\n');
  await writeFile(new URL('game-content.js',dest),'(()=>{\n'+compile(source)+'\n})();');
 }
 const background=target==='chrome'?{service_worker:'apps/extension/src/background.js',type:'module'}:{scripts:['apps/extension/src/background.js'],type:'module'};
 const popup={default_popup:'popup.html'};
 const action=fixture?{action:popup}:target==='firefox'
  ?{page_action:{...popup,show_matches:['https://*.ikariam.gameforge.com/*']}}
  :{action:{...popup,default_state:'disabled'}};
 const manifest={manifest_version:3,name:fixture?'Ikariam Tracker (teste DOM local)':'Ikariam Tracker',version:'0.2.9',description:fixture?'Recolha de páginas fictícias locais':'Histórico privado das contas',permissions:fixture?['storage','alarms']:['storage','alarms','scripting',...(target==='chrome'?['declarativeContent']:[])],...(!fixture?{optional_host_permissions:['https://*.ikariam.gameforge.com/*']}:{}),host_permissions:fixture?['http://127.0.0.1:8787/*','http://127.0.0.1:8790/*']:['http://127.0.0.1:8787/*',...(cloudOrigin?[cloudOrigin+'/*']:[])],...action,background,...(fixture?{content_scripts:[{matches:['http://127.0.0.1:8790/fixtures/local-account.html'],js:['fixture-content.js'],run_at:'document_idle',all_frames:false}]}:{}),...(target==='firefox'?{browser_specific_settings:{gecko:{id:fixture?'tracker-fixture@example.invalid':'tracker-local@example.invalid',strict_min_version:'128.0'}}}:{})};
 await writeFile(new URL('manifest.json',dest),JSON.stringify(manifest,null,2));console.log('Pacote '+name+' criado');
}
