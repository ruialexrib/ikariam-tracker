import {readFile} from 'node:fs/promises';
const envText=await readFile(new URL('../secrets/local.env',import.meta.url),'utf8').catch(()=> '');
const token=process.env.DEV_TOKEN??envText.match(/^DEV_TOKEN=(.+)$/m)?.[1]?.trim();
if(!token)throw Error('Define DEV_TOKEN em secrets/local.env ou no ambiente');
const accounts=JSON.parse(await readFile(new URL('../tests/fixtures/demo.json',import.meta.url),'utf8'));
const base='http://127.0.0.1:8787/api/v1';
const headers={Authorization:'Bearer '+token,'Content-Type':'application/json'};
const dates=['2025-01-01T10:00:00.000Z','2025-01-02T10:00:00.000Z'];
for(let i=0;i<accounts.length;i++)for(let j=0;j<2;j++){const event_id='00000000-0000-4000-8000-0000000000'+(i*2+j+1).toString().padStart(2,'0');const r=await fetch(base+'/observations',{method:'POST',headers,body:JSON.stringify({event_id,account:accounts[i],kind:'account_seen',source:'manual',observed_at:dates[j],scores:{total:1000+j*250+i*500,...(j===0?{generals:0}:{})}})});if(![200,201].includes(r.status))throw Error('Falha ao criar dados fictícios: '+r.status);console.log('Evento fictício '+event_id+' ('+r.status+')')}
const r=await fetch(base+'/accounts',{headers});if(!r.ok)throw Error('Falha na consulta: '+r.status);
const data=await r.json();for(const a of data.accounts.filter(a=>a.server_id.startsWith('demo-'))){if(a.metrics.total.delta!==250||a.last_login!==null)throw Error('Resumo inesperado');const history=await fetch(base+'/accounts/'+a.id+'/history?limit=1',{headers});if(!history.ok||!(await history.json()).next_cursor)throw Error('Histórico inválido');console.log(a.display_name+' / '+a.server_id+': evolução +250, histórico paginado')}


