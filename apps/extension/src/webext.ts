import type {OpenTab} from './game-tabs.ts';
export type Sender={id?:string;url?:string;frameId?:number};
type Listener=(message:unknown,sender:Sender,reply:(value:unknown)=>void)=>boolean|void;
type ScriptRegistration={id:string;matches?:string[];js?:string[];runAt?:'document_idle';allFrames?:boolean;persistAcrossSessions?:boolean};
type ExtensionAPI={tabs?:{query(options:{url:string[]}):Promise<OpenTab[]>};permissions?:{request(options:{origins:string[]}):Promise<boolean>;contains(options:{origins:string[]}):Promise<boolean>;remove(options:{origins:string[]}):Promise<boolean>};scripting?:{executeScript(options:{target:{tabId:number};files:string[]}):Promise<unknown>;getRegisteredContentScripts():Promise<ScriptRegistration[]>;registerContentScripts(scripts:ScriptRegistration[]):Promise<void>;unregisterContentScripts(filter:{ids:string[]}):Promise<void>};runtime:{id:string;getManifest():{version:string};getURL(path:string):string;sendMessage(message:unknown):Promise<unknown>;onMessage:{addListener(listener:Listener):void};onStartup:{addListener(listener:()=>void):void};onInstalled:{addListener(listener:()=>void):void}};storage:{local:{get(key:string):Promise<Record<string,unknown>>;set(value:Record<string,unknown>):Promise<void>}};alarms:{create(name:string,options:{periodInMinutes:number}):void;onAlarm:{addListener(listener:(alarm:{name:string})=>void):void}}};
const globals=globalThis as unknown as {browser?:ExtensionAPI;chrome:ExtensionAPI};
export const ext=globals.browser??globals.chrome;

