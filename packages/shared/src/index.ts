export const metrics = ['total','generals','scientists','rank','gold','trade_ships','freighters','ambrosia'] as const;
export type Metric = typeof metrics[number];
export type Scores = Partial<Record<Metric, number>>;
export type Account = {community:string; server_id:string; player_id:string; display_name:string};
export type Kind = 'login_confirmed'|'account_seen'|'score_only';
export type Observation = {event_id:string; account:Account; kind:Kind; source:'manual'|'passive'; observed_at:string; scores:Scores};
export type Measurement = {value:number; observed_at:string};
export type Summary = Account & {id:string; last_observation:string|null; last_access:string|null; last_login:string|null; last_sync:string|null; metrics:Record<Metric,{latest:Measurement|null; reference:Measurement|null; delta:number|null}>};
export type HistoryRow = {event_id:string; kind:Kind; source:string; observed_at:string; received_at:string} & Record<Metric,number|null>;
export type HistoryPage = {items:HistoryRow[]; next_cursor:string|null};
export const API = 'http://127.0.0.1:8787/api/v1';
export const CLOUD_API = 'https://tracker.example.invalid/api/v1';
export function apiEndpoint(value:unknown):string {if(typeof value!=='string')throw Error('Endereço inválido');const v=value.trim().replace(/\/+$/,'');const normalized=v.endsWith('/api/v1')?v:v+'/api/v1';if(normalized!==API&&normalized!==CLOUD_API)throw Error('Endereço da API não autorizado');return normalized}
export const metricLabels:Record<Metric,string> = {total:'Total',generals:'Generais',scientists:'Cientistas',rank:'Posição',gold:'Ouro',trade_ships:'Navios mercantes (total)',freighters:'Cargueiros (total)',ambrosia:'Ambrósia'};
export const kindLabels:Record<Kind,string> = {login_confirmed:'Início de sessão confirmado',account_seen:'Conta observada',score_only:'Apenas pontuação'};
export function formatDate(value:string|null):string {return value ? new Intl.DateTimeFormat('pt-PT',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Lisbon'}).format(new Date(value)):'Desconhecido'}
export function formatNumber(value:number):string {return new Intl.NumberFormat('pt-PT').format(value)}
function record(input:unknown, allowed:readonly string[]):Record<string,unknown> {
 if (!input || typeof input!=='object' || Array.isArray(input) || Object.keys(input).some(k=>!allowed.includes(k))) throw Error('Campos inválidos');
 return input as Record<string,unknown>;
}
function identifier(input:unknown):string {if(typeof input!=='string'||!/^[a-zA-Z0-9_-]{1,64}$/.test(input))throw Error('Identificador inválido');return input}
export function utc(input:unknown):string {
 if(typeof input!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(input)||!Number.isFinite(Date.parse(input))||new Date(input).toISOString()!==input) throw Error('Data UTC inválida');
 return input;
}
export function validateObservation(input:unknown, now=Date.now()):Observation {
 const o=record(input,['event_id','account','kind','source','observed_at','scores']);
 const a=record(o.account,['community','server_id','player_id','display_name']);
 const display_name=a.display_name;
 if(typeof display_name!=='string'||display_name.trim()!==display_name||display_name.length<1||display_name.length>100||/[\x00-\x1f\x7f]/.test(display_name))throw Error('Nome inválido');
 if(typeof o.event_id!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(o.event_id))throw Error('Identificador do evento inválido');
 if(o.kind!=='login_confirmed'&&o.kind!=='account_seen'&&o.kind!=='score_only')throw Error('Tipo de observação inválido');
 if(o.source!=='manual'&&o.source!=='passive')throw Error('Origem inválida');
 const observed_at=utc(o.observed_at);
 if(Date.parse(observed_at)>now+60000||Date.parse(observed_at)<Date.UTC(2008,0,1))throw Error('Data fora do intervalo permitido');
 const raw=record(o.scores??{},metrics); const scores:Scores={};
 for(const k of metrics){const v=raw[k];if(v===undefined)continue;if(typeof v!=='number'||!Number.isSafeInteger(v)||v<(k==='rank'?1:0))throw Error('Valor inválido: '+metricLabels[k]);scores[k]=v}
 if(o.kind==='score_only'&&!Object.keys(scores).length)throw Error('Introduz pelo menos uma medição');
 return {event_id:o.event_id,account:{community:identifier(a.community),server_id:identifier(a.server_id),player_id:identifier(a.player_id),display_name},kind:o.kind,source:o.source,observed_at,scores};
}
export function parsePoints(text:string):number|undefined {
 const s=text.trim();if(!s)return undefined;
 if(!/^(?:\d+|\d{1,3}(?:[ \u00a0\u202f]\d{3})+)$/.test(s))throw Error('Usa algarismos ou grupos de três separados por espaços (1 234 567).');
 const value=Number(s.replace(/[ \u00a0\u202f]/g,''));if(!Number.isSafeInteger(value))throw Error('Número demasiado elevado');return value;
}
export interface ObservationSink { enqueue(observation:Observation):Promise<void> }

