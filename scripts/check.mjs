import {readdir,readFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
const roots=['apps/api/src','apps/extension/src','packages/shared/src','scripts','tests'];
let count=0;
for(const root of roots){for(const f of await readdir(root)){if(!/\.(ts|mjs)$/.test(f))continue;const path=root+'/'+f;const result=spawnSync(process.execPath,['--experimental-transform-types','--check',path],{encoding:'utf8'});if(result.status!==0)throw Error(result.stderr);count++}}
console.log(count+' ficheiros verificados sintaticamente (não substitui o TypeScript nem um linter completo).');
