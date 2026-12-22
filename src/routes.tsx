import {useEffect,useState} from 'react'
import {Badge} from '@/components/ui/badge'
import {Card,CardContent,CardHeader,CardTitle,CardDescription,CardFooter} from '@/components/ui/card'
import {Input} from '@/components/ui/input'
import {Button} from '@/components/ui/button'
import {Field,FieldLabel,FieldGroup,FieldDescription} from '@/components/ui/field'
import {Dialog,DialogContent,DialogTitle,DialogDescription,DialogHeader,DialogFooter} from '@/components/ui/dialog'
import {Select,SelectContent,SelectGroup,SelectItem,SelectTrigger,SelectValue} from '@/components/ui/select'
import {toast} from 'sonner'
import {Separator} from '@/components/ui/separator'
import {Tooltip,TooltipContent,TooltipTrigger} from '@/components/ui/tooltip'
import {Network,Plus,Copy,Trash2,Pencil,CircleHelp,FolderOpen,Server,Globe} from 'lucide-react'
import {call,reason,shrinkHash,running,type Profile,type Route} from './api'
type Connection={name:string,id:string}
type Connections={items:Connection[],custom?:string}
export function RouteFields({route,set}:{route:Route,set:(v:Route)=>void}){
 const [list,update]=useState<Connection[]>([])
 useEffect(()=>{call<Connections>('connections').then(x=>update(x?.items??[])).catch(e=>toast.error(reason(e)))},[])
 return <FieldGroup><Field><FieldLabel>Network route</FieldLabel>
 <Select value={route.kind} onValueChange={v=>set(v==='System'?{kind:v}:v==='Proxy'?{kind:v,endpoint:''}:{kind:'Vless',connection:list[0]?.id??''})}>
 <SelectTrigger aria-label="Network route" className="w-full"><SelectValue/></SelectTrigger><SelectContent><SelectGroup>
 <SelectItem value="System">System default</SelectItem><SelectItem value="Proxy">HTTP, HTTPS or SOCKS5 proxy</SelectItem><SelectItem value="Vless" disabled={!list.length}>VLESS connection</SelectItem>
 </SelectGroup></SelectContent></Select>
 <FieldDescription>{route.kind==='System'?'Uses normal Windows network settings. Save VLESS connections in Settings.':'OpenSwitch checks api.ipify.org before launch. A failed check stops the launch. Apps may ignore proxy settings.'}</FieldDescription></Field>
 {route.kind==='Proxy'&&<Field><FieldLabel htmlFor="endpoint">Proxy address</FieldLabel><Input id="endpoint" value={route.endpoint} placeholder="http://host:port" onChange={e=>set({...route,endpoint:e.target.value})}/><FieldDescription>Without a username or password.</FieldDescription></Field>}
 {route.kind==='Vless'&&<Field><FieldLabel>Connection</FieldLabel><Select value={route.connection} onValueChange={connection=>set({kind:'Vless',connection})}><SelectTrigger className="w-full"><SelectValue/></SelectTrigger><SelectContent><SelectGroup>{list.map(x=><SelectItem key={x.id} value={x.id}>{x.name}</SelectItem>)}</SelectGroup></SelectContent></Select><FieldDescription>Xray listens on loopback without authentication. Health checks make recurring external requests while the profile runs.</FieldDescription></Field>}
 </FieldGroup>
}
function Help({name,children}:{name:string,children:string}){
 const [open,setOpen]=useState(false)
 return <Tooltip open={open} onOpenChange={setOpen}>
  <TooltipTrigger asChild>
   <Button variant="ghost" size="icon-sm" aria-label={'What is '+name+'?'} onClick={()=>setOpen(true)}><CircleHelp/></Button>
  </TooltipTrigger>
  <TooltipContent sideOffset={5} className="max-w-64">{children}</TooltipContent>
 </Tooltip>
}
export function ConnectionsCard(){
 const [data,update]=useState<Connections>({items:[]}),[draft,edit]=useState<Connection>(),[link,setLink]=useState('')
 const [pending,working]=useState(false),[results,result]=useState<Record<string,string>>({})
 const [choice,choose]=useState<{path:string,hash:string}>()
 const [removing,remove]=useState<Connection>()
 async function load(){const v=await call<Connections>('connections');if(v)update(v)}
 useEffect(()=>{load().catch(e=>toast.error(reason(e)))},[])
 async function task(f:()=>Promise<void>){
 working(true);try{await f()}catch(e){toast.error(reason(e))}finally{working(false)}
 }
 async function change(command:string,input:unknown){await call(command,input);edit(undefined);remove(undefined);choose(undefined);setLink('');result({});await load()}
 return <Card>
 <CardHeader>
  <CardTitle>Proxy connections</CardTitle>
  <CardDescription>Stop running profiles before changing connections or the proxy engine.</CardDescription>
 </CardHeader>
 <CardContent className="flex flex-col gap-4">
 <div className="flex flex-wrap items-center justify-between gap-3">
  <div className="flex items-center gap-3">
   <Server className="size-4 text-muted-foreground"/>
   <div>
    <div className="flex items-center gap-1 text-sm font-medium">VLESS connections<Help name="VLESS">VLESS is a proxy protocol. Paste a provider’s vless:// link, then select it in a profile.</Help></div>
    <p className="text-xs text-muted-foreground">{data.items.length} of 50 saved</p>
   </div>
  </div>
  <Button variant="outline" size="sm" disabled={pending||data.items.length>=50} onClick={()=>{setLink('');edit({id:'',name:''})}}>
   <Plus data-icon="inline-start"/>Add connection
  </Button>
 </div>
 {data.items.map(x=><div key={x.id} className="flex items-center gap-2">
 <div className="flex-1 min-w-0 truncate text-sm font-medium">{x.name} <span className="text-muted-foreground">{results[x.id]}</span></div>
 <Button size="sm" variant="outline" disabled={pending} onClick={()=>task(async()=>{result(r=>({...r,[x.id]:'Checking…'}));try{const ip=await call<string>('test_connection',x);result(r=>({...r,[x.id]:ip}))}catch(e){result(r=>({...r,[x.id]:'Failed'}));throw e}})}>Test</Button>
 <Button size="icon-sm" variant="ghost" aria-label="Copy secret link to clipboard" disabled={pending} onClick={()=>task(async()=>{await navigator.clipboard.writeText(await call<string>('read_connection',x));toast.success('Secret link copied to clipboard')})}><Copy/></Button>
 <Button size="icon-sm" variant="ghost" aria-label="Edit connection" disabled={pending} onClick={()=>task(async()=>{setLink(await call<string>('read_connection',x));edit(x)})}><Pencil/></Button>
 <Button size="icon-sm" variant="ghost" aria-label="Delete connection" disabled={pending} onClick={()=>remove(x)}><Trash2/></Button></div>)}
 <Separator/>
 <div className="flex flex-wrap items-center justify-between gap-3">
  <div className="flex min-w-0 flex-1 items-center gap-3">
   <Network className="size-4 shrink-0 text-muted-foreground"/>
   <div className="min-w-0">
    <div className="flex items-center gap-1 text-sm font-medium">Xray Core<Help name="Xray">Xray runs locally and sends a profile’s traffic through its VLESS server. The bundled version is ready to use.</Help></div>
    {data.custom?<p className="break-all text-xs text-muted-foreground">{data.custom}</p>:<p className="text-xs text-muted-foreground">Bundled version 26.3.27</p>}
   </div>
  </div>
  <div className="flex flex-wrap gap-2">
   {data.custom&&<Button size="sm" variant="ghost" disabled={pending} onClick={()=>task(()=>change('xray',{}))}>Use bundled version</Button>}
   <Button variant="outline" size="sm" aria-label="Choose Xray executable" disabled={pending} onClick={()=>task(async()=>{const path=await call<string|null>('pick');if(path)choose({path,hash:await call<string>('inspect',{path})})})}>
    <FolderOpen data-icon="inline-start"/>Choose executable
   </Button>
  </div>
 </div>
 </CardContent>
 <CardFooter className="border-t">
  <p className="flex items-center gap-2 text-xs text-muted-foreground"><Globe className="size-3.5 shrink-0"/>Route tests contact api.ipify.org to check the external IP address.</p>
 </CardFooter>
 {draft&&<Dialog open onOpenChange={()=>{edit(undefined);setLink('')}}><DialogContent><DialogHeader><DialogTitle>VLESS connection</DialogTitle><DialogDescription>The link is encrypted for your Windows user.</DialogDescription></DialogHeader><FieldGroup>
 <Field><FieldLabel htmlFor="connection">Name</FieldLabel><Input id="connection" value={draft.name} onChange={e=>edit({...draft,name:e.target.value})}/></Field>
 <Field><FieldLabel htmlFor="uri">Secret link</FieldLabel><Input type="password" autoComplete="off" id="uri" value={link} onChange={e=>setLink(e.target.value)} placeholder="vless://…"/></Field>
 </FieldGroup><DialogFooter><Button disabled={pending||!draft.name.trim()||!link} onClick={()=>task(()=>change('connection',{...draft,id:draft.id||null,link}))}>Save connection</Button></DialogFooter></DialogContent></Dialog>}
 {(choice||removing)&&<Dialog open onOpenChange={()=>{choose(undefined);remove(undefined)}}><DialogContent><DialogHeader><DialogTitle>{choice?'Trust this Xray executable?':'Remove connection?'}</DialogTitle><DialogDescription className="break-all">{choice?choice.path+' · '+shrinkHash(choice.hash):removing?.name}</DialogDescription></DialogHeader><DialogFooter><Button disabled={pending} onClick={()=>task(()=>choice?change('xray',choice):change('remove_connection',removing))}>{choice?'Approve executable':'Delete'}</Button></DialogFooter></DialogContent></Dialog>}
 </Card>
}
type Health={run:string,state:string,ip?:string,observed?:boolean,time:number}
export function useHealth(profiles:Profile[]){
 const [all,set]=useState<Record<string,Health>>({})
 const active=profiles.filter(p=>running(p)&&p.route.kind==='Vless')
 const key=active.map(x=>x.run).join()
 useEffect(()=>{
 let cancelled=false,first=0;const pending=new Set<string>(),reported=new Set<string>()
 const tick=()=>{
 if(!active.length)return
 for(let n=0;n<Math.min(active.length,8);n++){
 const x=active[first++%active.length]
 if(pending.has(x.id))continue
 pending.add(x.id)
 call<Health>('health',{id:x.id}).then(h=>{
 if(cancelled||h.run!==x.run)return
 if(h.state==='Available')reported.delete(x.id)
 else if(!reported.has(x.id)){reported.add(x.id);toast.error(x.name+' · '+h.state)}
 set(old=>({...old,[x.id]:{...h,time:performance.now(),observed:h.state!=='Restart required'&&(h.observed||old[x.id]?.run===h.run&&old[x.id]?.observed)}}))
 }).catch(()=>{}).finally(()=>pending.delete(x.id))
 }}
 tick();const timer=setInterval(tick,5000)
 return ()=>{cancelled=true;clearInterval(timer)}
 },[key])
 return all
}
export function RouteStatus({p,health}:{p:Profile,health?:Health}){
 const [ip,set]=useState(''),[pending,work]=useState(false)
 return <div className="flex flex-col gap-2 text-xs">
 {running(p)&&p.route.kind==='Vless'&&<>{health&&health.run===p.run&&performance.now()-health.time<=15000?<><Badge variant="outline">{health.state} {health.ip}</Badge><span>{health.observed?'At least one app connection observed':'No verified app connection'}</span></>:<span>Checking listener…</span>}</>}
 <Button variant="outline" disabled={pending} size="sm" onClick={async()=>{set('');work(true);try{set(await call<string>('test_route',{id:p.id}))}catch(e){toast.error(reason(e))}finally{work(false)}}}><Network data-icon="inline-start"/>{pending?'Checking…':'Check external IP'}</Button>
 <span className="text-muted-foreground">Manager probe via api.ipify.org {ip}</span>
 </div>
}
