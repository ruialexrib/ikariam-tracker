import type {Scores} from '../../../packages/shared/src/index.ts';

/** Seletor confirmado no DOM da página de cidade fornecida pelo utilizador, 28/12/2026.
 * Este seletor lê exclusivamente o nome visível na barra da conta.
 */
export function readOwnName(root:Document):string{
 const elements=root.querySelectorAll('#GF_toolbar li.avatarName > a.noViewParameters');
 if(elements.length!==1)throw Error('Identificação da conta ausente ou ambígua');
 const el=elements[0];
 if(el.closest('[hidden],[aria-hidden="true"]')||el.getClientRects().length===0||root.defaultView?.getComputedStyle(el).visibility!=='visible')throw Error('Identificação da conta não visível');
 const name=el.textContent?.trim();if(!name||name.length>100||/[\x00-\x1f\x7f]/.test(name))throw Error('Nome da conta inválido');
 return name;
}

export type OwnScores=Scores;
export type OwnReading={displayName:string;playerId?:string;scores:OwnScores};
function unique(root:ParentNode,selector:string):Element{
 const nodes=root.querySelectorAll(selector);if(nodes.length!==1)throw Error('Pontuação própria ausente ou ambígua');return nodes[0];
}
function visible(root:Document,el:Element):boolean{
 return !el.closest('[hidden],[aria-hidden="true"]')&&el.getClientRects().length>0&&root.defaultView?.getComputedStyle(el).visibility==='visible';
}
export function exactPoints(input:string):number{
 const s=input.trim();if(!/^(?:\d+|\d{1,3}(?:\.\d{3})+|\d{1,3}(?:[ \u00a0\u202f]\d{3})+)$/.test(s))throw Error('Pontuação não exata');
 const n=Number(s.replace(/[. \u00a0\u202f]/g,''));if(!Number.isSafeInteger(n))throw Error('Pontuação fora do intervalo');return n;
}
// The own finances view exposes a detailed balance attached to the visible
// "Quantidade de ouro" cell. It includes cents, unlike the stored whole units.
export function wholeGold(input:string):number{
 const parts=input.trim().split(',');
 if(parts.length>2||(parts.length===2&&!/^\d{2}$/.test(parts[1])))throw Error('Valor de ouro não exato');
 const whole=exactPoints(parts[0]);
 const value=whole+(parts.length===2&&Number(parts[1])>=50?1:0);
 if(!Number.isSafeInteger(value))throw Error('Ouro fora do intervalo');
 return value;
}
function financePanel(root:Document):Element|undefined{
 const panels=root.querySelectorAll('#finances_c #finances');
 return panels.length===1&&visible(root,panels[0])?panels[0]:undefined;
}
export function goldDetailsVisible(root:Document):boolean{return financePanel(root)!==undefined}
export function readFinanceGold(root:Document):number|undefined{
 const panel=financePanel(root);if(!panel)return undefined;
 const rows=[...panel.querySelectorAll('table.table01.border.left tr')].filter(row=>{
  const labels=row.querySelectorAll('td.sigma');
  return labels.length===1&&visible(root,row)&&visible(root,labels[0])&&labels[0].textContent?.trim()==='Quantidade de ouro';
 });
 if(rows.length!==1)return undefined;
 const cells=rows[0].querySelectorAll('td.nowrap.res');
 if(cells.length!==1||!visible(root,cells[0]))return undefined;
 // Like a score title, this is the exact tooltip text attached to the visible
 // own balance, already in the DOM of the user-opened finances panel.
 const details=cells[0].querySelectorAll(':scope > div.tooltip');
 if(details.length!==1)return undefined;
 try{return wholeGold(details[0].textContent??'')}catch{return undefined}
}
// Confirmed against the user's own city page on 2026-12-29. Only the global
// account header is read; the available ship counts are deliberately ignored.
function readResources(root:Document):OwnScores{
 const scores:OwnScores={};
 const fields=[
  ['trade_ships','#globalResources li.transporters #js_GlobalMenu_maxTransporters'],
  ['freighters','#globalResources li.freighters #js_GlobalMenu_maxFreighters'],
  ['ambrosia','#GF_toolbar #headlineAmbrosia'],
  ['gold','#globalResources li.gold #js_GlobalMenu_gold']
 ] as const;
 for(const [metric,selector] of fields){
  const nodes=root.querySelectorAll(selector);
  if(nodes.length!==1||!visible(root,nodes[0]))continue;
  try{scores[metric]=exactPoints(nodes[0].textContent??'')}catch{/* missing or abbreviated values are not measurements */}
 }
 // The header can abbreviate gold; the exact tooltip is read only when visible.
 const exact=root.querySelectorAll('#globalResources li.gold #js_GlobalMenu_gold_tooltip #js_GlobalMenu_gold_Total');
 if(exact.length===1&&visible(root,exact[0]))try{scores.gold=exactPoints(exact[0].textContent??'')}catch{/* no exact value */}
 const finance=readFinanceGold(root);if(finance!==undefined)scores.gold=finance;
 return scores;
}
export function readOwnAccount(root:Document):OwnReading{
 const displayName=readOwnName(root);const scores:OwnScores=readResources(root);
 const panels=root.querySelectorAll('#highscore');if(!panels.length)return {displayName,scores};
 if(panels.length!==1)throw Error('Classificação ambígua');
 const panel=panels[0];if(!visible(root,panel))return {displayName,scores};
 const select=unique(panel,'select#js_highscoreType') as HTMLSelectElement;
 const row=unique(panel,'table.highscore tr.own');
 const name=unique(row,'td.name span.avatarName');
 const link=unique(row,'td.name a');
 if(!visible(root,row)||!visible(root,name)||name.textContent?.trim()!==displayName)throw Error('A classificação não corresponde à conta própria');
 // Only the stable avatarId from the own player's profile link; never retain its URL.
 const href=link.getAttribute('href')??'';
 if(!/^\?/.test(href))throw Error('Identificação própria indisponível');
 const ids=[...href.matchAll(/(?:[?&])avatarId=(\d{1,64})(?=&|$)/g)];
 if(ids.length!==1)throw Error('Identificação própria ambígua');
 const playerId=ids[0][1];
 const metric=({score:'total',army_score_main:'generals',research_score_main:'scientists'} as const)[select.value as 'score'|'army_score_main'|'research_score_main'];
 if(metric){
  const cell=unique(row,'td.score');if(!visible(root,cell))throw Error('Pontuação não visível');
  // Supplied DOM displays a rounded abbreviation (e.g. 12,34M); the title contains the exact integer.
  scores[metric]=exactPoints(cell.getAttribute('title')?.trim()||cell.textContent||'');
  if(metric==='total'){
   // An absent or temporarily hidden rank must not discard a valid total.
   const ranks=row.querySelectorAll('td.place');
   if(ranks.length===1&&visible(root,ranks[0]))try{const n=exactPoints(ranks[0].textContent??'');if(n>=1)scores.rank=n}catch{/* no exact rank available */}
  }
 }
 return {displayName,playerId,scores};
}

export type ClassificationState={category:string;row:Element|null;cell:Element|null;value:string};
export function classificationState(root:Document,reading:OwnReading):ClassificationState{
 // A classification snapshot is only read after the own row has been validated.
 if(!reading.playerId)return {category:'',row:null,cell:null,value:''};
 const category=(root.querySelector('#highscore select#js_highscoreType') as HTMLSelectElement|null)?.value??'';
 const row=root.querySelector('#highscore table.highscore tr.own');
 const cell=row?.querySelector('td.score')??null;
 return {category,row,cell,value:cell?.getAttribute('title')?.trim()||cell?.textContent?.trim()||''};
}
export function categoryIsCurrent(previous:ClassificationState|null,next:ClassificationState):boolean{
 if(!previous||!next.row||!previous.row||next.category===previous.category)return true;
 // Some views update the existing row/cell instead of replacing it. An exact
 // score change or a replacement of the row/cell indicates fresh content.
 return previous.row!==next.row||previous.cell!==next.cell||previous.value!==next.value;
}
