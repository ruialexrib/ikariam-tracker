import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
const html=await readFile(new URL('../tests/fixtures/local-account.html',import.meta.url));
createServer((req,res)=>{if(req.method!=='GET'||req.url!=='/fixtures/local-account.html'){res.writeHead(404);res.end();return}res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'"});res.end(html)}).listen(8790,'127.0.0.1',()=>console.log('Página fictícia: http://127.0.0.1:8790/fixtures/local-account.html'));
