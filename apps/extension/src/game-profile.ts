import type {Account,Observation} from '../../../packages/shared/src/index.ts';
import {validateObservation} from '../../../packages/shared/src/index.ts';
export type GameProfile={host:string;account:Account};
export function gameHost(input:unknown):{host:string;community:string;server_id:string}{
 if(typeof input!=='string')throw Error('Indica o domínio do servidor');
 const host=input.trim().toLowerCase().replace(/^https:\/\//,'').replace(/\/$/,'');
 const match=host.match(/^s(\d{1,6})-([a-z]{2,3})\.ikariam\.gameforge\.com$/);
 if(!match)throw Error('Usa o domínio exato do servidor, sem endereço ou parâmetros de sessão');
 return {host,server_id:match[1],community:match[2]};
}
export function gameProfile(input:unknown):GameProfile{
 if(!input||typeof input!=='object'||Array.isArray(input))throw Error('Perfil inválido');
 const p=input as Record<string,unknown>;if(Object.keys(p).some(k=>!['host','player_id','display_name'].includes(k)))throw Error('Campos de perfil inválidos');
 const {host,community,server_id}=gameHost(p.host);
 const account=validateObservation({event_id:crypto.randomUUID(),account:{community,server_id,player_id:p.player_id,display_name:p.display_name},kind:'account_seen',source:'passive',observed_at:new Date().toISOString(),scores:{}}).account;
 return {host,account};
}
export function resolveOwnAccount(profiles:GameProfile[],host:string,visibleName:string):Account{
 const matches=profiles.filter(p=>p.host===host&&p.account.display_name===visibleName);
 if(matches.length!==1)throw Error('Conta não reconhecida ou ambígua. Confirma o perfil próprio na configuração.');
 return matches[0].account;
}
export function ownAccess(profiles:GameProfile[],host:string,visibleName:string,now=new Date().toISOString(),scores:unknown={},playerId?:string):Observation{
 const account=resolveOwnAccount(profiles,host,visibleName);
 if(playerId!==undefined&&account.player_id!==playerId)throw Error('O ID da conta própria não corresponde ao perfil configurado');
 const observation=validateObservation({event_id:crypto.randomUUID(),account,kind:'account_seen',source:'passive',observed_at:now,scores});
 if((['total','generals','scientists','rank'] as const).some(m=>observation.scores[m]!==undefined)&&!playerId)throw Error('Pontuação sem identificação estável da conta própria');
 return observation;
}
