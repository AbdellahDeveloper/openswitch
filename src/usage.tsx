import {useEffect,useRef,useState} from 'react'
import {Alert,AlertTitle,AlertDescription} from '@/components/ui/alert'
import {Badge} from '@/components/ui/badge'
import {Button} from '@/components/ui/button'
import {Card,CardHeader,CardContent,CardTitle,CardDescription} from '@/components/ui/card'
import {Checkbox} from '@/components/ui/checkbox'
import {Dialog,DialogHeader,DialogContent,DialogTitle,DialogDescription,DialogFooter} from '@/components/ui/dialog'
import {Field,FieldLabel,FieldGroup} from '@/components/ui/field'
import {Select,SelectContent,SelectGroup,SelectItem,SelectTrigger,SelectValue} from '@/components/ui/select'
import {toast} from 'sonner'
import {call,reason,running,type Profile} from './api'
import {resets,label,type Mode,type Display,type Snapshot} from './readings'
type Approval={path:string,hash:string}
type State={hash:string,busy:boolean,error?:string,data?:Snapshot,checked:number}
const key='openswitch.tray.'
export function useUsage(profiles:Profile[]){
 const [mode,period]=useState<Mode>(()=>(localStorage.getItem(key+'mode')||'both') as Mode)
 const [display,names]=useState<Display>(()=>(localStorage.getItem(key+'names')||'full') as Display)
 const [dnd,mute]=useState(()=>localStorage.getItem(key+'dnd')==='true')
 const [sound,audio]=useState(()=>localStorage.getItem(key+'sound')==='true')
 const [banner,announce]=useState('')
 const [states,update]=useState<Record<string,State>>({})
 const requests=useRef(new Map<string,State>()),chime=useRef<AudioContext|null>(null)
 const render=()=>update(Object.fromEntries(requests.current))
 const silence=()=>{chime.current?.close().catch(()=>{});chime.current=null}
 const dismiss=()=>{announce('');silence();toast.dismiss('usage-reset')}
 const settings=useRef({sound,dnd})
 useEffect(()=>{
 settings.current={dnd,sound}
 if(dnd)dismiss()
 if(!sound)silence()
 for(const [name,value] of Object.entries({mode,names:display,sound,dnd}))localStorage.setItem(key+name,String(value))
 },[dnd,sound,display,mode])
 function ring(){
   if(!settings.current.sound)return
   try{
    silence()
    const ctx=new AudioContext();chime.current=ctx
    for(const [i,tone] of [660,880].entries()){
     const start=ctx.currentTime+i*.13,osc=ctx.createOscillator(),gain=ctx.createGain()
     osc.frequency.value=tone;gain.gain.setValueAtTime(.055,start)
     gain.gain.exponentialRampToValueAtTime(.0001,start+.32)
     osc.connect(gain).connect(ctx.destination);osc.start(start);osc.stop(start+.34)
    }
    setTimeout(()=>{if(chime.current===ctx)silence()},1200)
   }catch{}
 }
 function disable(run:string){requests.current.delete(run);render()}
 async function read(p:Profile,approval?:Approval){
   if(!p.run||!running(p))return
   const run=p.run,old=requests.current.get(run)
   if(old?.busy||(!old&&!approval))return
   const item:State={hash:approval?.hash??old!.hash,busy:true,checked:Date.now()}
   requests.current.set(run,item);render()
   try{
    const data=await call<Snapshot>('usage_read',{id:p.id,run,hash:item.hash})
    if(requests.current.get(run)!==item)return
    const changed=resets(old?.data?.windows??[],data.windows)
    if(changed.length&&!settings.current.dnd){
      const message=p.name+' · '+[...new Set(changed.map(x=>x.bucket))].join(', ')+' allowance reset'
      announce(message);toast.success(message,{id:'usage-reset'});ring()
    }
    item.data=data
   }catch(e){item.error=reason(e)}
   finally{item.busy=false;render()}
 }
 const signature=profiles.map(p=>[p.id,p.run,p.status].join()).join('|')
 useEffect(()=>{
   const active=profiles.filter(p=>p.run&&running(p))
   const runs=new Set(active.map(p=>p.run))
   for(const run of requests.current.keys())if(!runs.has(run))disable(run)
   const tick=setInterval(()=>{
    for(const p of active){
     const item=requests.current.get(p.run!)
     if(item&&!item.busy&&Date.now()-item.checked>=60000)void read(p)
    }
   },5000)
   return ()=>clearInterval(tick)
 },[signature])
 const rows=profiles.filter(p=>running(p)&&p.run&&states[p.run]).map(p=>({id:p.id,label:label(p.name,mode,display,states[p.run!].data?.windows??[])}))
 const text=JSON.stringify(rows)
 useEffect(()=>{call('tray_readings',{rows}).catch(e=>toast.error(reason(e)))},[text])
 return {states,read,disable,mode,period,display,names,dnd,mute,sound,audio,notice:banner&&<Alert><AlertTitle>{banner}</AlertTitle><AlertDescription><Button size="sm" variant="link" onClick={dismiss}>Dismiss</Button></AlertDescription></Alert>}
}
type Monitor=ReturnType<typeof useUsage>
function helpToast(message:string){
 const show=()=>toast.info(message,{id:'alert-help',duration:4500})
 const hide=()=>toast.dismiss('alert-help')
 return {onMouseEnter:show,onMouseLeave:hide,onFocus:show,onBlur:hide}
}
export function UsageSettings({m}:{m:Monitor}){
 return <Card><CardHeader><CardTitle>Usage and alerts</CardTitle><CardDescription>Choose what appears in the tray for monitored profiles.</CardDescription></CardHeader>
 <CardContent><FieldGroup className="gap-5"><div className="grid grid-cols-2 gap-4">
 <Field><FieldLabel>Tray periods</FieldLabel><Select value={m.mode} onValueChange={v=>m.period(v as Mode)}><SelectTrigger className="w-full" aria-label="Tray periods"><SelectValue/></SelectTrigger><SelectContent><SelectGroup>
 <SelectItem value="both">Both periods</SelectItem><SelectItem value="five">Five hours</SelectItem><SelectItem value="week">Week</SelectItem>
 </SelectGroup></SelectContent></Select></Field>
 <Field><FieldLabel>Profile names</FieldLabel><Select value={m.display} onValueChange={v=>m.names(v as Display)}><SelectTrigger className="w-full" aria-label="Profile names"><SelectValue/></SelectTrigger><SelectContent><SelectGroup>
 <SelectItem value="full">Full label</SelectItem><SelectItem value="two">Two characters</SelectItem><SelectItem value="one">One character</SelectItem><SelectItem value="hidden">Hide names</SelectItem>
 </SelectGroup></SelectContent></Select></Field>
 </div>
 <Field orientation="horizontal" {...helpToast('Mute reset alerts during a meeting. Usage still updates.')}><Checkbox id="quiet" checked={m.dnd} onCheckedChange={v=>m.mute(v===true)}/><FieldLabel htmlFor="quiet">Do not disturb</FieldLabel></Field>
 <Field orientation="horizontal" {...helpToast('Hear a chime when your 5-hour allowance resets.')}><Checkbox id="chime" checked={m.sound} onCheckedChange={v=>m.audio(v===true)}/><FieldLabel htmlFor="chime">Play a sound on allowance reset</FieldLabel></Field>
 </FieldGroup></CardContent></Card>
}
export function Usage({p,m}:{p:Profile,m:Monitor}){
 const [choice,choose]=useState<Approval>(),[busy,work]=useState(false)
 if(p.app==='Claude'&&running(p))return <p className="text-xs text-muted-foreground">Claude usage unavailable. No authorized provider connected.</p>
 if(p.app!=='Codex'||!running(p)||!p.run)return null
 const state=m.states[p.run],context=state?.data?.context
 return <div className="flex flex-col gap-2 text-xs">
 <span className="text-muted-foreground">Usage · remaining</span>
 {state?<>{state.error&&<p role="alert">{state.error}</p>}
 {state.data?.windows.map(w=><div key={[w.bucket,w.secondary,w.minutes].join('/')} className="flex flex-col gap-1">
 <div className="flex items-center justify-between"><span>{w.bucket} · {w.minutes===300?'5h':w.minutes===10080?'7d':w.minutes?w.minutes+' min':w.secondary?'Secondary':'Primary'}</span><Badge variant="outline">{100-w.used}%</Badge></div>
 {w.resetsAt&&<span className="text-muted-foreground">Resets {new Date(w.resetsAt*1000).toLocaleString()}</span>}</div>)}
 {context&&<p>Context {context.tokens.toLocaleString()} {context.limit?' / '+context.limit.toLocaleString():''} tokens</p>}
 <div className="flex gap-2"><Button size="sm" variant="outline" disabled={state.busy} onClick={()=>m.read(p)}>{state.busy?'Reading…':'Check usage'}</Button><Button size="sm" variant="ghost" onClick={()=>m.disable(p.run!)}>Disable</Button></div></>:<Button size="sm" variant="outline" disabled={busy} onClick={async()=>{work(true);try{choose(await call<Approval>('usage_review',{id:p.id,run:p.run}))}catch(e){toast.error(reason(e))}finally{work(false)}}}>Monitor usage</Button>}
 <Dialog open={!!choice} onOpenChange={v=>{if(!v)choose(undefined)}}><DialogContent><DialogHeader><DialogTitle>Monitor this run?</DialogTitle><DialogDescription>Approve the Codex helper to request account limits once per minute while this profile runs. Sign in inside Codex first. Readings stay in memory.</DialogDescription></DialogHeader>
 <div className="break-all text-sm">{choice?.path}</div><code className="break-all text-xs">{choice?.hash}</code>
 <DialogFooter><Button variant="outline" onClick={()=>choose(undefined)}>Cancel</Button><Button onClick={()=>{m.read(p,choice);choose(undefined)}}>Approve helper</Button></DialogFooter>
 </DialogContent></Dialog>
 </div>
}
