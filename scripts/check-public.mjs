import {readdir,readFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {join,relative} from 'node:path';

const root=fileURLToPath(new URL('../',import.meta.url));
const git=(args,input)=>spawnSync('git',args,{cwd:root,input,encoding:'utf8',maxBuffer:32*1024*1024,windowsHide:true});
const isPrivate=name=>{
 const p=name.replaceAll('\\','/'), parts=p.split('/'), base=parts.at(-1);
 return parts.some(x=>['secrets','imports','exports','backups','node_modules','dist','build','.wrangler','.skill-checkout','.git'].includes(x))
 || (base!=='.env.example'&&(/(?:^\.env(?:\..+)?$|^\.dev\.vars(?:\..+)?$|^\.npmrc$|\.env$)/i.test(base)))
 || /\.(?:local\.toml|pem|key|p12|pfx|keystore|jks|apk|aab|idsig|sqlite[^/]*|db(?:-wal|-shm)?|har|zip|log)$/i.test(base);
};
const known=new Set();
const signingPassword=(await readFile(join(root,'secrets/android-signing/release.pass'),'utf8').catch(()=> '')).trim();
if(signingPassword.length>=8)known.add(signingPassword);
for(const name of ['secrets/cloud.env','secrets/local.env']){
 const content=await readFile(join(root,name),'utf8').catch(()=> '');
 for(const line of content.split(/\r?\n/)){
  const match=line.match(/^\s*(TRACKER_API_URL|[A-Z_]*TOKEN|[A-Z_]*SECRET)=(.*)$/);
  if(!match)continue;
  const val=match[2].trim().replace(/^["']|["']$/g,'');
  if(match[1]==='TRACKER_API_URL'){try{known.add(new URL(val).origin)}catch{}}
  else if(val.length>=8&&!/^replace[-_ ]?me$/i.test(val))known.add(val);
 }
}
const cloud=await readFile(join(root,'secrets/wrangler.cloud.toml'),'utf8').catch(()=> '');
const db=cloud.match(/database_id\s*=\s*"([^"]+)"/)?.[1];if(db)known.add(db);
const generic=[/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,/\bgh[pousr]_[A-Za-z0-9]{30,}\b/,/\bgithub_pat_[A-Za-z0-9_]{40,}\b/,/\bAKIA[0-9A-Z]{16}\b/];
function leaks(content){const b=Buffer.isBuffer(content)?content:Buffer.from(content);return [...known].some(value=>b.includes(Buffer.from(value)))||generic.some(re=>re.test(b.toString('utf8')))}
// The patterns in this source are regex syntax, not usable credentials.
async function walk(dir=root){
 const files=[];
 for(const entry of await readdir(dir,{withFileTypes:true})){
  const full=join(dir,entry.name),rel=relative(root,full).replaceAll('\\','/');
  if(isPrivate(rel))continue;
  if(entry.isDirectory())files.push(...await walk(full));else if(entry.isFile())files.push(rel);
 }
 return files;
}
const status=git(['rev-parse','--is-inside-work-tree']);
const gitAvailable=status.status===0&&status.stdout.trim()==='true';
let files=[],tracked=[];
if(gitAvailable){
 const all=git(['ls-files','--cached','--others','--exclude-standard','-z']);
 const index=git(['ls-files','--cached','-z']);
 if(all.status!==0||index.status!==0)throw Error('Could not inspect Git files.');
 files=[...new Set(all.stdout.split('\0').filter(Boolean))];tracked=index.stdout.split('\0').filter(Boolean);
}else files=await walk();
const findings=[];
for(const name of files){
 if(isPrivate(name)){findings.push(name+' (private path is a publication candidate)');continue}
 const data=await readFile(join(root,name)).catch(()=>null);
 if(data&&leaks(data))findings.push(name+' (sensitive value or credential pattern)');
}
let historyChecked=false;
if(gitAvailable){
 const privatePaths=['secrets/cloud.env','secrets/local.env','secrets/imports/conta.html','secrets/android-signing/debug.jks','secrets/android-signing/release.p12','secrets/android-signing/release.pass','android/build/test.apk','apps/api/.dev.vars','apps/api/dist/worker.js','apps/api/wrangler.cloud.local.toml'];
 const ignored=git(['check-ignore','--no-index','-z','--stdin'],privatePaths.join('\0')+'\0');
 if(ignored.status!==0||ignored.stdout.split('\0').filter(Boolean).length!==privatePaths.length)findings.push('One or more required private/generated paths are not ignored.');
 for(const name of tracked){
  if(isPrivate(name))continue;
  const staged=git(['show',':'+name]);if(staged.status===0&&leaks(staged.stdout))findings.push(name+' (sensitive material in Git index)');
 }
 const commits=git(['rev-list','--all']);
 if(commits.status===0){
  historyChecked=true;
  const paths=git(['log','--all','--name-only','--format=']);
  if(paths.status!==0)historyChecked=false;
  else if(paths.stdout.split(/\r?\n/).some(p=>p&&isPrivate(p)))findings.push('Git history contains private or generated paths.');
  const needles=[...known].filter(v=>!v.includes('\n')&&!v.includes('\r'));
  if(needles.length){
   // Values are sent to git grep via stdin, not command-line arguments or stdout.
   for(const sha of commits.stdout.trim().split(/\s+/).filter(Boolean)){
    const check=git(['grep','-I','-l','-F','-f','-',sha,'--'],needles.join('\n')+'\n');
    if(check.status===0){findings.push('A previous Git commit contains a currently configured private value.');break}
    if(check.status!==1){historyChecked=false;break}
   }
  }
 }
}
console.log('Publication candidates checked: '+files.length);
for(const message of [...new Set(findings)])console.error('BLOCK: '+message);
if(!gitAvailable||!historyChecked)console.warn('WARNING: Git index/history unavailable or incomplete. Check the real repository before publishing.');
if(findings.length)process.exitCode=1;else if(!gitAvailable||!historyChecked)process.exitCode=2;else console.log('Targeted preflight passed. This is not a full security audit.');
