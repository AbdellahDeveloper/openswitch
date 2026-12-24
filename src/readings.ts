export interface Reading {bucket:string;secondary:boolean;used:number;minutes:number|null;resetsAt:number|null}
export type Snapshot={windows:Reading[];context?:{tokens:number,limit?:number}}
export type Mode='five'|'week'|'both'
export type Display='full'|'two'|'one'|'hidden'
export function compact(rows:Reading[],minutes:number){
 const rank=(w:Reading)=>w.bucket==='codex'?0:w.bucket==='claude'?1:2
 return rows.filter(w=>w.minutes===minutes).sort((a,b)=>rank(a)-rank(b)||a.bucket.localeCompare(b.bucket)||Number(a.secondary)-Number(b.secondary))[0]
}
export function resets(old:Reading[],current:Reading[]){
 return current.filter(w=>w.used<5&&old.some(o=>o.bucket===w.bucket&&o.minutes===w.minutes&&o.secondary===w.secondary&&w.used<o.used))
}
const segmenter=new Intl.Segmenter(undefined,{granularity:'grapheme'})
export function trayName(name:string,display:Display){
 if(display==='hidden')return ''
 const parts=Array.from(segmenter.segment(name),v=>v.segment)
 const count={full:20,two:2,one:1,hidden:0}[display]
 return parts.slice(0,count).join('')+(count===20&&parts.length>count?'…':'')
}
export function label(name:string,mode:Mode,display:Display,rows:Reading[]){
 const prefix=trayName(name,display)
 const format=(min:number)=>{const r=compact(rows,min);return r?String(100-r.used)+'%':'—'}
 return [prefix,mode==='week'?'':'5h '+format(300),mode==='five'?'':'7d '+format(10080)].filter(Boolean).join(' · ')
}
