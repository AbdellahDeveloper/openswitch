import {useI18n} from '@/i18n'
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
 const {t,translateError}=useI18n()
 const [list,update]=useState<Connection[]>([])
 useEffect(()=>{call<Connections>('connections').then(x=>update(x?.items??[])).catch(e=>toast.error(translateError(reason(e))))},[])
 return <FieldGroup><Field><FieldLabel>{t('network.route')}</FieldLabel>
 <Select value={route.kind} onValueChange={v=>set(v==='System'?{kind:v}:v==='Proxy'?{kind:v,endpoint:''}:{kind:'Vless',connection:list[0]?.id??''})}>
 <SelectTrigger aria-label={t('network.route')} className="w-full"><SelectValue/></SelectTrigger><SelectContent><SelectGroup>
 <SelectItem value="System">{t('common.systemDefault')}</SelectItem><SelectItem value="Proxy">{t('network.proxyType')}</SelectItem><SelectItem value="Vless" disabled={!list.length}>{t('network.vless')}</SelectItem>
 </SelectGroup></SelectContent></Select>
 <FieldDescription>{route.kind==='System'?t('network.systemHint'):t('network.checkWarning')}</FieldDescription></Field>
 {route.kind==='Proxy'&&<Field><FieldLabel htmlFor="endpoint">{t('network.address')}</FieldLabel><Input dir="ltr" id="endpoint" value={route.endpoint} placeholder="http://host:port" onChange={e=>set({...route,endpoint:e.target.value})}/><FieldDescription>{t('network.noCredentials')}</FieldDescription></Field>}
 {route.kind==='Vless'&&<Field><FieldLabel>{t('network.connection')}</FieldLabel><Select value={route.connection} onValueChange={connection=>set({kind:'Vless',connection})}><SelectTrigger className="w-full"><SelectValue/></SelectTrigger><SelectContent><SelectGroup>{list.map(x=><SelectItem key={x.id} value={x.id}>{x.name}</SelectItem>)}</SelectGroup></SelectContent></Select><FieldDescription>{t('network.xrayWarning')}</FieldDescription></Field>}
 </FieldGroup>
}
function Help({name,children}:{name:string,children:string}){
 const {t}=useI18n()
 const [open,setOpen]=useState(false)
 return <Tooltip open={open} onOpenChange={setOpen}>
  <TooltipTrigger asChild>
   <Button variant="ghost" size="icon-sm" aria-label={t('network.help',{name})} onClick={()=>setOpen(true)}><CircleHelp/></Button>
  </TooltipTrigger>
  <TooltipContent sideOffset={5} className="max-w-64">{children}</TooltipContent>
 </Tooltip>
}
export function ConnectionsCard(){
 const {t,translateError}=useI18n()
 const [data,update]=useState<Connections>({items:[]}),[draft,edit]=useState<Connection>(),[link,setLink]=useState('')
 const [pending,working]=useState(false),[results,result]=useState<Record<string,string>>({})
 const [choice,choose]=useState<{path:string,hash:string}>()
 const [removing,remove]=useState<Connection>()
 async function load(){const v=await call<Connections>('connections');if(v)update(v)}
 useEffect(()=>{load().catch(e=>toast.error(translateError(reason(e))))},[])
 async function task(f:()=>Promise<void>){
 working(true);try{await f()}catch(e){toast.error(translateError(reason(e)))}finally{working(false)}
 }
 async function change(command:string,input:unknown){await call(command,input);edit(undefined);remove(undefined);choose(undefined);setLink('');result({});await load()}
 return <Card>
 <CardHeader>
  <CardTitle>{t('network.connections')}</CardTitle>
  <CardDescription>{t('network.stopHint')}</CardDescription>
 </CardHeader>
 <CardContent className="flex flex-col gap-4">
 <div className="flex flex-wrap items-center justify-between gap-3">
  <div className="flex items-center gap-3">
   <Server className="size-4 text-muted-foreground"/>
   <div>
    <div className="flex items-center gap-1 text-sm font-medium">{t('network.vlessList')}<Help name="VLESS">{t('network.vlessHelp')}</Help></div>
    <p className="text-xs text-muted-foreground">{t('network.saved',{count:data.items.length,limit:50})}</p>
   </div>
  </div>
  <Button variant="outline" size="sm" disabled={pending||data.items.length>=50} onClick={()=>{setLink('');edit({id:'',name:''})}}>
   <Plus data-icon="inline-start"/>{t('network.add')}
  </Button>
 </div>
 {data.items.map(x=><div key={x.id} className="flex items-center gap-2">
 <div className="flex-1 min-w-0 truncate text-sm font-medium">{x.name} <span className="text-muted-foreground">{results[x.id]==='Failed'?t('network.failed'):results[x.id]==='Checking…'?t('network.checking'):results[x.id]}</span></div>
 <Button size="sm" variant="outline" disabled={pending} onClick={()=>task(async()=>{result(r=>({...r,[x.id]:'Checking…'}));try{const ip=await call<string>('test_connection',x);result(r=>({...r,[x.id]:ip}))}catch(e){result(r=>({...r,[x.id]:'Failed'}));throw e}})}>{t('network.test')}</Button>
 <Button size="icon-sm" variant="ghost" aria-label={t('network.copy')} disabled={pending} onClick={()=>task(async()=>{await navigator.clipboard.writeText(await call<string>('read_connection',x));toast.success(t('network.copied'))})}><Copy/></Button>
 <Button size="icon-sm" variant="ghost" aria-label={t('network.edit')} disabled={pending} onClick={()=>task(async()=>{setLink(await call<string>('read_connection',x));edit(x)})}><Pencil/></Button>
 <Button size="icon-sm" variant="ghost" aria-label={t('network.delete')} disabled={pending} onClick={()=>remove(x)}><Trash2/></Button></div>)}
 <Separator/>
 <div className="flex flex-wrap items-center justify-between gap-3">
  <div className="flex min-w-0 flex-1 items-center gap-3">
   <Network className="size-4 shrink-0 text-muted-foreground"/>
   <div className="min-w-0">
    <div className="flex items-center gap-1 text-sm font-medium">Xray Core<Help name="Xray">{t('network.xrayHelp')}</Help></div>
    {data.custom?<p className="break-all text-xs text-muted-foreground" dir="ltr">{data.custom}</p>:<p className="text-xs text-muted-foreground">{t('network.bundled',{version:'26.3.27'})}</p>}
   </div>
  </div>
  <div className="flex flex-wrap gap-2">
   {data.custom&&<Button size="sm" variant="ghost" disabled={pending} onClick={()=>task(()=>change('xray',{}))}>{t('network.useBundled')}</Button>}
   <Button variant="outline" size="sm" aria-label={t('network.chooseXray')} disabled={pending} onClick={()=>task(async()=>{const path=await call<string|null>('pick');if(path)choose({path,hash:await call<string>('inspect',{path})})})}>
    <FolderOpen data-icon="inline-start"/>{t('network.choose')}
   </Button>
  </div>
 </div>
 </CardContent>
 <CardFooter className="border-t">
  <p className="flex items-center gap-2 text-xs text-muted-foreground"><Globe className="size-3.5 shrink-0"/>{t('network.tests')}</p>
 </CardFooter>
 {draft&&<Dialog open onOpenChange={()=>{edit(undefined);setLink('')}}><DialogContent><DialogHeader><DialogTitle>{t('network.vless')}</DialogTitle><DialogDescription>{t('network.encryption')}</DialogDescription></DialogHeader><FieldGroup>
 <Field><FieldLabel htmlFor="connection">{t('network.name')}</FieldLabel><Input id="connection" value={draft.name} onChange={e=>edit({...draft,name:e.target.value})}/></Field>
 <Field><FieldLabel htmlFor="uri">{t('network.secret')}</FieldLabel><Input type="password" autoComplete="off" dir="ltr" id="uri" value={link} onChange={e=>setLink(e.target.value)} placeholder="vless://…"/></Field>
 </FieldGroup><DialogFooter><Button disabled={pending||!draft.name.trim()||!link} onClick={()=>task(()=>change('connection',{...draft,id:draft.id||null,link}))}>{t('network.save')}</Button></DialogFooter></DialogContent></Dialog>}
 {(choice||removing)&&<Dialog open onOpenChange={()=>{choose(undefined);remove(undefined)}}><DialogContent><DialogHeader><DialogTitle>{choice?t('network.trust'):t('network.remove')}</DialogTitle><DialogDescription className="break-all">{choice?choice.path+' · '+shrinkHash(choice.hash):removing?.name}</DialogDescription></DialogHeader><DialogFooter><Button disabled={pending} onClick={()=>task(()=>choice?change('xray',choice):change('remove_connection',removing))}>{choice?t('network.approve'):t('common.delete')}</Button></DialogFooter></DialogContent></Dialog>}
 </Card>
}
type Health={run:string,state:'Available'|'Unavailable'|'Restart required',ip?:string,observed?:boolean,time:number}
export function useHealth(profiles:Profile[]){
 const {t}=useI18n()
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
 else if(!reported.has(x.id)){reported.add(x.id);toast.error(x.name+' · '+(h.state==='Restart required'?t('common.restartRequired'):t('common.Unavailable')))}
 set(old=>({...old,[x.id]:{...h,time:performance.now(),observed:h.state!=='Restart required'&&(h.observed||old[x.id]?.run===h.run&&old[x.id]?.observed)}}))
 }).catch(()=>{}).finally(()=>pending.delete(x.id))
 }}
 tick();const timer=setInterval(tick,5000)
 return ()=>{cancelled=true;clearInterval(timer)}
 },[key,t])
 return all
}
export function RouteStatus({p,health}:{p:Profile,health?:Health}){
 const {t,translateError}=useI18n()
 const [ip,set]=useState(''),[pending,work]=useState(false)
 return <div className="flex flex-col gap-2 text-xs">
 {running(p)&&p.route.kind==='Vless'&&<>{health&&health.run===p.run&&performance.now()-health.time<=15000?<><Badge variant="outline">{health.state==='Restart required'?t('common.restartRequired'):t(`common.${health.state}`)} {health.ip}</Badge><span>{health.observed?t('network.observed'):t('network.notObserved')}</span></>:<span>{t('network.listener')}</span>}</>}
 <Button variant="outline" disabled={pending} size="sm" onClick={async()=>{set('');work(true);try{set(await call<string>('test_route',{id:p.id}))}catch(e){toast.error(translateError(reason(e)))}finally{work(false)}}}><Network data-icon="inline-start"/>{pending?t('network.checking'):t('network.externalIp')}</Button>
 <span className="text-muted-foreground">{t('network.probe')} {ip}</span>
 </div>
}
