import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {stripTypeScriptTypes} from 'node:module';
const root=new URL('../',import.meta.url);
const shared=await readFile(new URL('packages/shared/src/index.ts',root),'utf8');
const core=(await readFile(new URL('apps/api/src/core.ts',root),'utf8')).replace(/^import .*\r?\n/,'');
const output=stripTypeScriptTypes((shared+'\n'+core).replace(/^export /gm,'')+'\nexport default {fetch: handle};',{mode:'transform'});
const dir=new URL('apps/api/dist/cloud/',root);await mkdir(dir,{recursive:true});await writeFile(new URL('worker.js',dir),output);
console.log('Worker autónomo preparado para instalação manual no painel Cloudflare, sem publicar.');

