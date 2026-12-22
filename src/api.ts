import {invoke} from '@tauri-apps/api/core'
export const apps=['Codex','Claude','Chrome','ZCode','KimiCode','Antigravity'] as const
export type Kind=typeof apps[number]
export const appName:Record<Kind,string>={Codex:'Codex',Claude:'Claude',Chrome:'Google Chrome',ZCode:'ZCode',KimiCode:'Kimi Code',Antigravity:'Google Antigravity'}
export type Installation={app:Kind,path:string}
export type Route={kind:'System'}|{kind:'Proxy',endpoint:string}|{kind:'Vless',connection:string}
export type Profile={id:string,revision:number,name:string,app:Kind,executable:string,hash:string,path:string,run?:string,browser?:string,linkError?:string,missing:boolean,arguments:string[],color:string,created:number,route:Route,status:'Stopped'|'Running'|'Restored'|'Unknown'}
export type SystemInfo={version:string;cpu:string;storage:string}
export type Snapshot={profiles:Profile[],revision:number}
export type Activity={id:string,at:number,action:string}
export const call=<T=void>(action:string,input:unknown={})=>invoke<T>('api',{action,input})
export const running=(p:Profile)=>['Running','Restored'].includes(p.status)
export const filterProfiles=(ps:Profile[],query:string,filter:string)=>{
 const q=query.trim().toLocaleLowerCase()
 return ps.filter(p=>(filter==='all'||(filter==='running'?running(p):p.status===filter))&&[p.name,appName[p.app],p.app].some(x=>x.toLocaleLowerCase().includes(q)))
 .sort((a,b)=>apps.indexOf(a.app)-apps.indexOf(b.app)||a.created-b.created)
}
export const fileName=(s:string)=>s.split(/[\\/]/).at(-1)
export const shrinkHash=(s:string)=>s.slice(0,10)+'…'+s.slice(-8)
export const reason=(e:unknown)=>e instanceof Error?e.message:String(e)
