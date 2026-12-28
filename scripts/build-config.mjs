import {readFile} from 'node:fs/promises';
const root=new URL('../',import.meta.url);
export function normalizeCloudUrl(input){
 if(typeof input!=='string'||!input.trim())return '';
 const raw=input.trim();
 if(!/^https:\/\/[a-zA-Z0-9](?:[a-zA-Z0-9.-]*[a-zA-Z0-9])?(?:\/api\/v1)?\/?$/.test(raw))throw Error('Use an HTTPS Worker address without credentials, port, queries or fragments.');
 const u=new URL(raw);
 if(u.hostname==='gameforge.com'||u.hostname.endsWith('.gameforge.com'))throw Error('The game server is not an allowed API destination.');
 return u.origin+'/api/v1';
}
export async function cloudBuildUrl(){
 if(process.env.TRACKER_LOCAL_ONLY==='1')return '';
 if(process.env.TRACKER_API_URL)return normalizeCloudUrl(process.env.TRACKER_API_URL);
 // Read ONLY the URL key; never put the credentials in generated artifacts.
 for(const file of ['secrets/cloud.env','secrets/local.env']){
  const content=await readFile(new URL(file,root),'utf8').catch(e=>{if(e.code==='ENOENT')return '';throw e});
  const match=content.match(/^TRACKER_API_URL=(.+)$/m);
  if(match)return normalizeCloudUrl(match[1].trim().replace(/^["']|["']$/g,''));
 }
 return '';
}
