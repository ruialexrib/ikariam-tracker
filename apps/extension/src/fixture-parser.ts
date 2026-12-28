import {metrics,parsePoints,validateObservation,type Observation,type Scores} from '../../../packages/shared/src/index.ts';

/** Adaptador exclusivamente para páginas fictícias, não para o Ikariam real. */
export function readFixture(root:Document,observedAt=new Date().toISOString()):Observation {
 const matches=root.querySelectorAll('[data-tracker-fixture="own-account"]');
 if(matches.length!==1)throw Error('Contexto da conta fictícia ausente ou ambíguo');
 const accountRoot=matches[0];
 function field(name:string,required=true):string|undefined {
  const elements=accountRoot.querySelectorAll('[data-tracker-field="'+name+'"]');
  if(elements.length===0&&!required)return undefined;
  if(elements.length!==1)throw Error('Campo fictício ausente ou ambíguo: '+name);
  const el=elements[0];
  if(el.closest('[hidden],[aria-hidden="true"]')||el.getClientRects().length===0||root.defaultView?.getComputedStyle(el).visibility!=='visible')throw Error('Campo fictício oculto: '+name);
  const value=el.textContent?.trim();if(!value)throw Error('Campo fictício vazio: '+name);
  return value;
 }
 const account={community:field('community'),server_id:field('server_id'),player_id:field('player_id'),display_name:field('display_name')};
 if(account.community!=='pt'||!account.server_id?.startsWith('fixture-'))throw Error('Só são aceites contas de demonstração');
 const scores:Scores={};for(const m of metrics){const value=field(m,false);if(value!==undefined){const points=parsePoints(value);if(points===undefined)throw Error('Pontuação fictícia inválida');scores[m]=points}}
 return validateObservation({event_id:crypto.randomUUID(),account,kind:'account_seen',source:'passive',observed_at:observedAt,scores});
}
export function fixtureFingerprint(o:Observation):string{return JSON.stringify([o.account.community,o.account.server_id,o.account.player_id,o.account.display_name,o.scores])}
