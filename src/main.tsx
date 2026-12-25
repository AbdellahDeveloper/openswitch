import {LanguageProvider, useI18n} from './i18n'
import {LanguagePicker} from './language-picker'
import {ThemeProvider,useTheme} from 'next-themes'
import {Switch} from '@/components/ui/switch'
import {Field,FieldLabel} from '@/components/ui/field'
import {createRoot} from 'react-dom/client'
import {Fragment,useEffect,useEffectEvent,useRef,useState} from 'react'
import {invoke,isTauri} from '@tauri-apps/api/core'
import {listen} from '@tauri-apps/api/event'
import {TooltipProvider,Tooltip,TooltipContent,TooltipTrigger} from '@/components/ui/tooltip'
import {Toaster} from '@/components/ui/sonner'
import {toast} from 'sonner'
import {Card,CardHeader,CardTitle,CardDescription,CardContent,CardFooter} from '@/components/ui/card'
import {Badge} from '@/components/ui/badge'
import {Button} from '@/components/ui/button'
import {Spinner} from '@/components/ui/spinner'
import {Input} from '@/components/ui/input'
import {Checkbox} from '@/components/ui/checkbox'
import {Dialog,DialogContent,DialogTitle,DialogDescription,DialogFooter,DialogHeader} from '@/components/ui/dialog'
import {Alert,AlertTitle,AlertDescription} from '@/components/ui/alert'
import {Empty,EmptyHeader,EmptyTitle,EmptyDescription,EmptyContent} from '@/components/ui/empty'
import {Select,SelectTrigger,SelectValue,SelectContent,SelectGroup,SelectItem} from '@/components/ui/select'
import {Separator} from '@/components/ui/separator'
import {Activity as Pulse,ChevronDown,ChevronUp,ArrowUpRight,Boxes,ChevronRight,ChevronsUpDown,Copy,FileCog,Folder,Globe,History,Layers,LayoutDashboard,ListFilter,CodeXml,Info,Moon,MoreHorizontal,PanelLeft,Pencil,Play,Plus,RotateCw,Search,Settings,Square,Trash2,X} from 'lucide-react'
import {DropdownMenu,DropdownMenuTrigger,DropdownMenuGroup,DropdownMenuContent,DropdownMenuItem,DropdownMenuSeparator} from '@/components/ui/dropdown-menu'
import {apps,appName,call,filterProfiles,reason,running,shrinkHash,type SystemInfo,type Profile,type Snapshot,type Installation,type Activity} from './api'
import {RouteStatus,ConnectionsCard,useHealth} from './routes'
import {useUsage,Usage,UsageSettings} from './usage'
import {BrowserPair} from './browser'
import {ScrollArea} from '@/components/ui/scroll-area'
import {WindowControls} from './window-controls'
import {AlreadyRunning,type BusyWorkspace} from './already-running'
import {AppIcon} from './app-icon'
import {IdleProfiles} from './idle-profiles'
import {CreateProfile,EditProfile} from './editor'
import {cn} from '@/lib/utils'
import './styles.css'

const routes={Overview:LayoutDashboard,Profiles:Layers,Applications:Boxes,Activity:History,Settings:Settings}
const eventNames=['created','updated','started','stopped','removed'] as const
type Page=keyof typeof routes
type Confirmation={kind:'Delete'|'Stop'|'Quit',p?:Profile}
function ProfileColor({color}:{color:string}){
 return <span aria-hidden="true" data-slot="profile-color" style={{backgroundColor:color}} className="size-2.5 shrink-0 rounded-full outline outline-foreground/30"/>
}
function Appearance(){
 const {t}=useI18n()
 const {theme,setTheme}=useTheme()
 return <Card>
 <CardHeader>
  <CardTitle>{t('settings.appearance')}</CardTitle>
  <CardDescription>{t('settings.appearanceHint')}</CardDescription>
 </CardHeader>
 <CardContent className="flex flex-col gap-4">
  <LanguagePicker/>
  <Field orientation="horizontal">
   <FieldLabel htmlFor="dark-mode" className="flex-1"><Moon/>{t('settings.dark')}</FieldLabel>
   <Switch id="dark-mode" checked={theme==='dark'} onCheckedChange={on=>setTheme(on?'dark':'light')}/>
  </Field>
 </CardContent></Card>
}
function About({info}:{info:SystemInfo}){
 const {t,translateError}=useI18n()
 const [open,setOpen]=useState(false)
 return <footer className="flex flex-col items-start gap-1">
   <Button size="sm" variant="link" onClick={()=>setOpen(true)}><Info data-icon="inline-start"/>{t('settings.about')}</Button>
   <Button size="sm" variant="link" onClick={()=>call('open_repository').catch(e=>toast.error(translateError(reason(e))))}>
    <CodeXml data-icon="inline-start"/>{t('settings.repository')}<ArrowUpRight data-icon="inline-end"/>
   </Button>
   <Dialog open={open} onOpenChange={setOpen}>
    <DialogContent className="sm:max-w-md">
     <DialogHeader>
      <div className="mb-3 flex items-center gap-3">
       <img src="/mark.svg" alt="" className="size-12 rounded-xl border"/>
       <div className="flex flex-col items-start gap-1.5">
        <DialogTitle className="text-[22px] font-[750] tracking-[-0.045em]">OpenSwitch</DialogTitle>
        <Badge variant="secondary">{t('settings.version',{version:info.version})}</Badge>
       </div>
      </div>
      <DialogDescription>{t('settings.description')}</DialogDescription>
     </DialogHeader>
     <div className="flex items-center gap-1.5 text-sm">{t('settings.credits',{heart:'♥',author:'Abdellah El Idrissi'})}</div>
     <Separator/>
     <dl className="flex flex-col gap-2 text-xs">
      <div className="flex justify-between gap-4"><dt className="shrink-0 text-muted-foreground">{t('settings.storage')}</dt><dd dir="ltr" className="min-w-0 break-all text-end">{info.storage}</dd></div>
     </dl>
    </DialogContent>
   </Dialog>
 </footer>
}
function Desktop({info}:{info:SystemInfo}){
 const {t,translateError,language}=useI18n()
 const [page,navigate]=useState<Page>('Profiles'),[collapsed,collapse]=useState(false)
 const [profiles,setProfiles]=useState<Profile[]>([]),[installed,setInstalled]=useState<Installation[]>([])
 const [history,setHistory]=useState<Activity[]>([]),[query,search]=useState(''),[filter,setFilter]=useState('all')
 const [profileError,setProfileError]=useState('')
 const [error,fail]=useState(''),[busy,work]=useState(''),[ready,setReady]=useState(false)
 const [expanded,expand]=useState('')
 const [collapsedGroups,setCollapsedGroups]=useState<Profile['app'][]>([])
 const [chosen,select]=useState<string|null>(''),[editing,editor]=useState<{existing?:Profile,initial?:Installation}>()
 const selectedRow=useRef<HTMLButtonElement>(null)
 const [confirm,ask]=useState<Confirmation>(),[erase,setErase]=useState(false)
 const [hashes,approve]=useState<Record<string,string>>({})
 const monitor=useUsage(profiles)
 const health=useHealth(profiles)
 const [scan,rescan]=useState(0)
 const token=useRef(0)
 const rows=filterProfiles(profiles,query,filter)
 const p=chosen===null?undefined:rows.find(x=>x.id===chosen)??rows.find(x=>!collapsedGroups.includes(x.app))
 // A profile opened from the tray, Overview or the editor may be in a folded group.
 useEffect(()=>{
   if(p&&collapsedGroups.includes(p.app))setCollapsedGroups(groups=>groups.filter(app=>app!==p.app))
 },[p?.app,collapsedGroups])
 function toggleGroup(app:Profile['app']){
   if(p?.app===app){
     select(null)
     expand('')
   }
   setCollapsedGroups(groups=>groups.includes(app)?groups.filter(a=>a!==app):[...groups,app])
 }
 function closeProfile(){
   selectedRow.current?.focus({preventScroll:true})
   select(null)
   expand('')
 }
 const active=profiles.filter(running)
 const feedback=(e:unknown)=>{fail(reason(e));toast.error(translateError(reason(e)))}
 async function load(){
 const seq=++token.current
 try{const s=await call<Snapshot>('list')
 if(seq===token.current){setProfiles(s.profiles);setReady(true);setProfileError('')}}catch(e){if(seq===token.current)setProfileError(reason(e))}
 }
 async function refresh(){
 fail('');await load()
 try{setInstalled(await call<Installation[]>('discover'))}catch(e){feedback(e)}
 }
 const trayAction=useEffectEvent((action:string)=>{
   if(action==='mute'){monitor.mute(value=>!value);return}
   if(action==='open')return
   // A tray shortcut must not replace an unsaved draft or a pending confirmation.
   if(editing||confirm||busy){
     if(action.startsWith('start-'))void call('show').catch(feedback)
     return
   }
   if(action==='quit'){ask({kind:'Quit'});return}
   if(action==='settings'){navigate('Settings');search('');return}
   if(action==='profiles'||action==='new'){
     navigate('Profiles');search('');setFilter('all')
     if(action==='new'&&ready)editor({})
     return
   }
   const match=/^(start|stop|profile)-(.+)$/.exec(action)
   if(!match)return
   const x=profiles.find(profile=>profile.id===match[2])
   if(!x){void load();return}
   if(match[1]==='start'&&x.status==='Stopped'){
     if(!needsReview(x)){void perform('launch',x);return}
     void call('show').catch(feedback)
     editor({existing:x})
   }
   selectProfile(x.id)
   if(match[1]==='stop'&&running(x))ask({kind:'Stop',p:x})
 })
 const poll=useEffectEvent(()=>{
   if(document.visibilityState==='visible'||active.length)void load()
 })
 useEffect(()=>{
 refresh()
 const loop=setInterval(poll,2500)
 const stop=listen<string>('tray-action',e=>trayAction(e.payload)).catch(()=>()=>{})
 return ()=>{clearInterval(loop);stop.then(f=>f())}
 },[])
 const idle=page==='Overview'&&ready&&!active.length&&profiles.length>0
 useEffect(()=>{
   if(page!=='Activity'&&!idle)return
   let live=true
   setHistory([])
   call<Activity[]>('history').then(events=>{if(live)setHistory(events)})
     .catch(e=>{if(live&&page==='Activity')feedback(e)})
   return ()=>{live=false}
 },[page,idle])
 // Activity is newest first. Removed profiles cannot be reopened.
 const lastStart=idle?history.find(event=>event.action==='started'&&profiles.some(x=>x.id===event.id)):undefined
 const recent=lastStart&&profiles.find(x=>x.id===lastStart.id)
 const toInspect=page==='Profiles'?profiles:recent?[recent]:[]
 const fingerprint=toInspect.map(x=>x.hash+x.executable).join('|')
 useEffect(()=>{
 let live=true
 if(toInspect.length){
 const paths=[...new Set(toInspect.map(x=>x.executable))]
 ;(async()=>{for(const path of paths){if(!live)return
 const v=await call<string>('inspect',{path}).catch(()=>'unavailable')
 if(live)approve(h=>({...h,[path]:v}))
 }})()
 }
 return ()=>{live=false}
 },[page,fingerprint,scan])
 const status=(x:Profile)=>x.missing?'Missing':!hashes[x.executable]?'Checking':hashes[x.executable]==='unavailable'?'Unavailable':hashes[x.executable]===x.hash?'Approved':'Changed'
 const needsReview=(x:Profile)=>['Changed','Missing','Unavailable'].includes(status(x))
 const selectProfile=(id:string)=>{select(id);search('');setFilter('all');navigate('Profiles')}
 function profileSaved(id:string,launch=false){
   editor(undefined)
   selectProfile(id)
   approve({})
   rescan(v=>v+1)
   toast.success(t('workspace.saved'))
   if(launch)void perform('launch',{id})
   else void load()
 }
 async function perform(action:string,x?:{id:string,revision?:number},clean=false){
 if(busy)return
 work(action);fail('')
 try{await call(action,{id:x?.id,revision:x?.revision,erase:clean});if(action!=='quit')await load();if(['stop','delete','launch'].includes(action))toast.success(action==='stop'?t('workspace.profileStopped'):action==='delete'?t('workspace.profileRemoved'):t('workspace.profileStarted'))}
 catch(e){
   if(action==='launch'&&x){
     void call('show').catch(feedback)
     selectProfile(x.id)
     rescan(v=>v+1)
   }
   feedback(e);await load()
 }finally{work('')}
 }
 function run(x:Profile){
 const live=running(x)
 if(x.status==='Stopped'&&needsReview(x))return <Button size="sm" variant="outline" disabled={!!busy} onClick={()=>editor({existing:x})}>{t('workspace.review')}</Button>
 return <Button size="sm" variant={live?'outline':'default'} disabled={!!busy||x.status==='Unknown'||(!live&&status(x)!=='Approved')} onClick={()=>live?ask({kind:'Stop',p:x}):perform('launch',x)}>
 {busy==='launch'&&p?.id===x.id?<Spinner data-icon="inline-start"/>:live?<Square data-icon="inline-start"/>:<Play data-icon="inline-start"/>}{live?t('common.stop'):t('common.start')}</Button>
 }
 function rowMenu(x:Profile){
 return <DropdownMenu><DropdownMenuTrigger asChild><Button size="icon-sm" variant="ghost" aria-label={t('workspace.actions',{name:x.name})}><MoreHorizontal/></Button></DropdownMenuTrigger>
 <DropdownMenuContent align="end"><DropdownMenuGroup>
 <DropdownMenuItem disabled={!!busy||x.status!=='Stopped'} onSelect={()=>editor({existing:x})}><Pencil/>{t('editor.edit')}</DropdownMenuItem>
 <DropdownMenuItem onSelect={()=>perform('folder',x)}><Folder/>{t('workspace.openFolder')}</DropdownMenuItem>
 <DropdownMenuItem onSelect={()=>navigator.clipboard.writeText(x.path).then(()=>toast.success(t('workspace.pathCopied'))).catch(feedback)}><Copy/>{t('workspace.copyPath')}</DropdownMenuItem>
 {['Codex','Claude'].includes(x.app)&&<DropdownMenuItem onSelect={()=>perform('config',x)}><FileCog/>{t('workspace.configuration')}</DropdownMenuItem>}
 </DropdownMenuGroup><DropdownMenuSeparator/><DropdownMenuGroup>
 <DropdownMenuItem onSelect={()=>{setErase(false);ask({kind:'Delete',p:x})}}><Trash2/>{t('workspace.delete')}</DropdownMenuItem>
 </DropdownMenuGroup></DropdownMenuContent></DropdownMenu>
 }
 const newButton=<Button size="sm" disabled={!!busy||!ready} onClick={()=>editor({})}><Plus data-icon="inline-start"/>{t('editor.new')}</Button>
 const metrics=[['Profiles',profiles.length,Layers],['Running',active.length,Pulse],['Applications',new Set(installed.map(x=>x.app)).size,Boxes]] as const
 const metadata=(label:string,value:string)=><div className="flex min-w-0 flex-col gap-1"><div className="text-xs text-muted-foreground">{label}</div><div dir="ltr" className="break-all text-sm">{value}</div></div>
 return <div className="flex h-screen overflow-hidden">
 <aside className={cn('flex shrink-0 flex-col gap-4 border-e bg-muted/45 px-3 py-4',collapsed?'w-16':'w-52')}>
 <div data-tauri-drag-region="deep" className="flex h-10 select-none items-center gap-2.5 px-1">
   <img draggable={false} src="/mark.svg" className="size-8 shrink-0" alt={collapsed?'OpenSwitch':''}/>
   {!collapsed&&<div dir="ltr" className="flex flex-col gap-0.5 whitespace-nowrap">
     <span className="text-[22px] leading-none font-[750] tracking-[-0.045em]">OpenSwitch</span>
     <span className="text-[10px] leading-3 font-medium tracking-[0.02em] text-muted-foreground">By Abdellah EL IDRISSI</span>
   </div>}
 </div>
 <div className="flex flex-col gap-1 pt-3">{!collapsed&&<p className="px-3 pb-2 text-xs font-medium text-muted-foreground">{t('workspace.workspace')}</p>}
 {(Object.keys(routes) as Page[]).map(k=>{
 const Icon=routes[k], title=t(`workspace.${k}`)
 return <Fragment key={k}>
   {k==='Settings'&&<Separator className="my-1.5"/>}
   <Button title={title} aria-label={title} variant={page===k?'secondary':'ghost'} className={cn('justify-start',collapsed&&'justify-center')} size={collapsed?'icon':'sm'} onClick={()=>{navigate(k);search('')}}><Icon data-icon="inline-start"/>{!collapsed&&title}{!collapsed&&k==='Profiles'&&<span className="ms-auto text-muted-foreground tabular-nums">{profiles.length}</span>}</Button>
 </Fragment>
 })}
 </div>
 {!collapsed&&<div className="mt-auto"><Separator/><DropdownMenu><DropdownMenuTrigger asChild><Button variant="ghost" className="h-14 w-full justify-start px-1.5" aria-label={t('workspace.menu')}><span className="flex flex-col items-start text-xs">{t('workspace.local')}<span className="font-normal text-muted-foreground">{t('workspace.runningCount',{count:active.length})}</span></span><ChevronsUpDown className="ms-auto"/></Button></DropdownMenuTrigger><DropdownMenuContent><DropdownMenuGroup><DropdownMenuItem onSelect={()=>perform('hide')}>{t('workspace.hide')}</DropdownMenuItem><DropdownMenuItem onSelect={()=>ask({kind:'Quit'})}>{t('workspace.quit')}</DropdownMenuItem></DropdownMenuGroup></DropdownMenuContent></DropdownMenu></div>}
 </aside>
 <main className="flex min-w-0 flex-1 flex-col">
 <header data-tauri-drag-region="deep" className="flex h-14 shrink-0 select-none items-center gap-3 border-b ps-5 pe-3 text-sm"><Button size="icon-sm" aria-label={t('workspace.toggleSidebar')} variant="ghost" onClick={()=>collapse(!collapsed)}><PanelLeft/></Button><Separator orientation="vertical" className="max-h-4"/><button type="button" className="text-muted-foreground hover:text-foreground hover:underline underline-offset-4" onClick={()=>{navigate('Overview');search('')}}>{t('workspace.workspace')}</button><ChevronRight className="size-3.5 text-muted-foreground"/>{t(`workspace.${page}`)}<WindowControls/></header>
 <ScrollArea key={page} className="min-h-0 min-w-0 flex-1" aria-label={t('workspace.content',{page:t(`workspace.${page}`)})}>
 <div className={cn("mx-auto flex w-full flex-col gap-6 p-7 xl:p-9",page!=='Settings'&&"max-w-[1400px]")}>
 <div className="flex items-center justify-between gap-3"><div><h1 className="text-2xl font-semibold tracking-tight">{t(`workspace.${page}`)}</h1><p className="mt-1 text-sm text-muted-foreground">{t(`workspace.${page}Description`)}</p></div>
 <div className="flex gap-2">{['Profiles','Applications'].includes(page)&&<Tooltip><TooltipTrigger asChild><Button size="icon-sm" aria-label={t('common.refresh')} variant="outline" onClick={()=>{approve({});rescan(v=>v+1);refresh();navigate(page)}}><RotateCw/></Button></TooltipTrigger><TooltipContent>{t('workspace.refreshHint')}</TooltipContent></Tooltip>}{['Profiles','Applications','Overview'].includes(page)&&newButton}</div></div>
 {(profileError||error)&&<Alert><AlertTitle>{profileError?t('workspace.loadError'):t('workspace.actionError')}</AlertTitle><AlertDescription>{translateError(profileError||error)}<Button size="sm" variant="link" onClick={refresh}>{t('common.retry')}</Button></AlertDescription></Alert>}
 {monitor.notice}
 {busy&&<p role="status" className="flex items-center gap-2 text-sm"><Spinner/>{t('workspace.working')}</p>}
 {page==='Profiles'&&(ready||!profileError)&&<>
 <div className="flex items-center gap-3"><div className="relative flex-1"><Search className="absolute start-3 top-2.5 size-4 text-muted-foreground"/><Input className="ps-9" aria-label={t('workspace.search')} placeholder={t('workspace.searchHint')} value={query} onChange={e=>search(e.target.value)}/></div>
 <Select value={filter} onValueChange={setFilter}><SelectTrigger aria-label={t('workspace.filter')}><ListFilter/><SelectValue/></SelectTrigger><SelectContent><SelectGroup>{(['all','running','Stopped','Unknown'] as const).map(v=><SelectItem key={v} value={v}>{v==='all'?t('workspace.all'):v==='running'?t('common.Running'):t(`common.${v}`)}</SelectItem>)}</SelectGroup></SelectContent></Select></div>
 {!ready&&!error?<Spinner/>:!rows.length?<Empty className="min-h-[365px]"><EmptyHeader>
 <div className="relative mb-4 mt-1 flex h-16 w-32 items-center justify-center">{[Boxes,Layers,Globe].map((I,i)=><div key={i} className={cn('absolute flex size-14 items-center justify-center rounded-xl border bg-background',i===0&&'-translate-x-9 -rotate-12',i===1&&'z-10 -translate-y-2',i===2&&'translate-x-9 rotate-12')}><I className="size-6" strokeWidth={1.5}/></div>)}</div>
 <EmptyTitle>{profiles.length?t('workspace.noMatches'):t('workspace.first')}</EmptyTitle><EmptyDescription>{profiles.length?t('workspace.tryAgain'):t('workspace.firstHint')}</EmptyDescription></EmptyHeader>
 <EmptyContent>{profiles.length?<Button variant="outline" onClick={()=>{search('');setFilter('all')}}>{t('workspace.clear')}</Button>:<Button variant="outline" onClick={()=>navigate('Applications')}>{t('workspace.viewApps')}<ArrowUpRight data-icon="inline-end"/></Button>}</EmptyContent></Empty>:
 <div className={cn("grid grid-cols-1 items-start gap-4",p&&"grid-cols-2 min-[1000px]:grid-cols-[minmax(0,1fr)_minmax(352px,41%)] min-[1000px]:gap-5")}>
 <div className="flex min-w-0 flex-col gap-6">{apps.map(a=>{
 const group=rows.filter(r=>r.app===a)
 if(!group.length)return null
 const folded=collapsedGroups.includes(a)
 const Arrow=folded?ChevronDown:ChevronUp
 return <div key={a} className="flex flex-col gap-2">
 <button type="button" aria-expanded={!folded} aria-controls={`profiles-${a}`} onClick={()=>toggleGroup(a)}
  className="flex items-center gap-2 rounded-md py-1 pe-3 text-sm font-medium hover:bg-muted/50">
  {appName[a]}<Badge variant="secondary">{group.length}</Badge>
  <Arrow className="ms-auto size-4 text-muted-foreground"/>
 </button>
 <div hidden={folded} id={`profiles-${a}`} className="divide-y overflow-hidden rounded-xl border">{group.map(x=>{
 const selected=p?.id===x.id
 return <div key={x.id} className={cn('flex items-center gap-2 px-3',selected?'bg-muted/75':'hover:bg-muted/40')}>
 <button type="button" ref={selected?selectedRow:undefined} aria-current={selected} aria-controls={selected?'profile-details':undefined}
  className="flex min-w-0 flex-1 items-center gap-2 py-3.5 text-start" onClick={()=>select(x.id)}>
  <AppIcon app={x.app} className="size-7"/>
  <span className="flex min-w-0 flex-1 flex-col">
   <span className="flex min-w-0 items-center gap-2">
    <ProfileColor color={x.color}/>
    <span className="truncate text-sm font-medium" title={x.name}>{x.name}</span>
   </span>
   <span className="text-xs text-muted-foreground">{t(`common.${x.status}`)} · {x.route.kind==='Vless'?'VLESS':x.route.kind==='System'?t('common.system'):t('common.proxy')}</span>
   {needsReview(x)&&<span className="text-xs font-medium text-amber-700 dark:text-amber-400">{t('workspace.applicationFile')} · {t(`common.${status(x)}`)}</span>}
  </span>
 </button>
 {run(x)}{rowMenu(x)}</div>})}</div></div>
 })}</div>
 {p&&<ScrollArea id="profile-details" key={p.id} aria-label={t('workspace.selected')} style={{position:'sticky'}}
  className="top-4 min-w-0 rounded-xl border [&>[data-slot=scroll-area-viewport]]:max-h-[calc(100dvh-5.5rem)]">
 <Card className="gap-5 border-0 max-[1000px]:py-4">
  <CardHeader className="max-[1000px]:px-4">
   <div className="flex min-w-0 items-center gap-2">
    <AppIcon app={p.app} className="size-10"/>
    <div className="flex min-w-0 flex-1 flex-col gap-1">
     <div className="flex min-w-0 items-center gap-2">
      <ProfileColor color={p.color}/>
      <CardTitle className="truncate py-0.5" title={p.name}>{p.name}</CardTitle>
     </div>
     <CardDescription>{appName[p.app]}</CardDescription>
    </div>
    <Badge variant={running(p)?'default':'secondary'}>{t(`common.${p.status}`)}</Badge>
    <Button size="icon-sm" variant="ghost" aria-label={t('common.close')} title={t('common.close')} onClick={closeProfile}><X/></Button>
   </div>
  </CardHeader>
  <CardContent className="flex flex-col gap-4 max-[1000px]:px-4">
   <div className="flex items-center justify-between gap-3 text-sm">
    <span className="text-muted-foreground">{t('common.network')}</span>
    <span>{p.route.kind==='Vless'?'VLESS':p.route.kind==='System'?t('common.systemDefault'):t('common.proxy')}</span>
   </div>
   {needsReview(p)&&<Alert><AlertDescription>{status(p)==='Changed'?t('workspace.changed'):t('workspace.missing')}</AlertDescription></Alert>}
   <Usage key={'usage-'+p.id+(p.run??'')} p={p} m={monitor}/>
   {running(p)&&p.browser&&<BrowserPair key={p.id+p.run} profile={p} profiles={profiles} select={selectProfile}/>}
   <div className="flex items-center gap-2">
    <Button className="flex-1" variant="outline" size="sm" disabled={!!busy||p.status!=='Stopped'} onClick={()=>editor({existing:p})}><Pencil data-icon="inline-start"/>{t('common.edit')}</Button>
    <Button className="flex-1" size="sm" variant="outline" onClick={()=>perform('folder',p)}><Folder data-icon="inline-start"/>{t('common.folder')}</Button>
    {rowMenu(p)}
   </div>
  </CardContent>
  <CardFooter className="flex-col items-stretch gap-4 border-t max-[1000px]:px-4">
   <Button size="sm" variant="ghost" className="justify-between" aria-expanded={expanded===p.id} aria-controls="profile-info" onClick={()=>expand(expanded===p.id?'':p.id)}>
    {t('workspace.more')}<ChevronDown data-icon="inline-end" className={cn('transition-transform',expanded===p.id&&'rotate-180')}/>
   </Button>
   <div id="profile-info" hidden={expanded!==p.id}>
    <div className="flex min-w-0 flex-col gap-4">
     <RouteStatus key={p.id+p.revision+(p.run??'')} p={p} health={health[p.id]}/>
     {(!running(p)||!p.browser)&&<BrowserPair key={p.id+p.run} profile={p} profiles={profiles} select={selectProfile}/>}
     <Separator/>
     {metadata(t('workspace.applicationFile'),p.executable)}
     {metadata('SHA-256 · '+t(`common.${status(p)}`),shrinkHash(p.hash))}
     {metadata(t('workspace.dataFolder'),p.path)}
    </div>
   </div>
  </CardFooter>
 </Card>
 </ScrollArea>}
 </div>}
 </>}
 {page==='Overview'&&<><div className="grid grid-cols-3 gap-4">{metrics.map(([label,value,I])=><Card key={label}><CardHeader><CardDescription className="flex justify-between">{label==='Running'?t('common.Running'):t(`workspace.${label}`)}<I className="size-4"/></CardDescription><CardTitle className="text-3xl tabular-nums">{value}</CardTitle></CardHeader></Card>)}</div><h2 className="font-medium">{t('workspace.runningProfiles')}</h2>{!active.length?<IdleProfiles
   recent={recent} review={!!recent&&needsReview(recent)}
   disabled={!!busy||!recent||recent.status!=='Stopped'||status(recent)==='Checking'}
   open={x=>needsReview(x)?editor({existing:x}):perform('launch',x)}
 />:active.map(x=><Button key={x.id} variant="outline" className="justify-between" onClick={()=>selectProfile(x.id)}><span className="flex items-center gap-2"><AppIcon app={x.app}/>{x.name} · {appName[x.app]}</span><ChevronRight data-icon="inline-end"/></Button>)}</>}
 {page==='Applications'&&<div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{apps.map(a=>{
 const found=installed.filter(i=>i.app===a)
 const count=profiles.filter(p=>p.app===a).length
 return <Card key={a}><CardHeader><div className="mb-2 flex justify-between"><AppIcon app={a} className="size-9"/><Badge variant={found.length?'secondary':'outline'}>{found.length?t('workspace.detected'):t('workspace.manual')}</Badge></div><CardTitle>{appName[a]}</CardTitle></CardHeader>
 <CardContent className="flex flex-1 flex-col gap-2 text-xs text-muted-foreground">{found.map(({path})=><p dir="ltr" key={path} className="break-all">{path}</p>)}{!found.length&&t('workspace.browseHint')}</CardContent>
 <CardFooter className="justify-between gap-2"><Button variant="outline" size="sm" onClick={()=>editor({initial:found[0]??{app:a,path:''}})}><Plus data-icon="inline-start"/>{t('workspace.add')}</Button>
 {count>0&&<Badge variant="secondary" className="tabular-nums"><span className="sr-only">{t('workspace.Profiles')} </span>{count}</Badge>}
 </CardFooter></Card>
 })}</div>}
 {page==='Activity'&&<><Input placeholder={t('workspace.filterActivity')} value={query} onChange={e=>search(e.target.value)}/><div className="divide-y rounded-xl border">{!history.length&&<Empty>{t('workspace.noActivity')}</Empty>}{history.map((v,i)=>{const label=(profiles.find(x=>x.id===v.id)?.name??v.id.slice(0,8))+' · '+(eventNames.find(event=>event===v.action)?t(`workspace.${v.action as typeof eventNames[number]}`):v.action);return label.toLowerCase().includes(query.toLowerCase())?<div className="flex justify-between gap-4 px-5 py-3 text-sm" key={i}>{label}<span className="text-muted-foreground">{new Date(v.at*1000).toLocaleString(language.code)}</span></div>:null})}</div></>}
 {page==='Settings'&&<div className="flex w-full flex-col gap-4"><Appearance/><UsageSettings m={monitor}/><ConnectionsCard/><About info={info}/></div>}
 </div></ScrollArea></main>
 {editing&&(editing.existing
   ? <EditProfile profile={editing.existing} review={needsReview(editing.existing)} installed={installed} close={()=>editor(undefined)} saved={profileSaved}/>
   : <CreateProfile initial={editing.initial} installed={installed} close={()=>editor(undefined)} saved={profileSaved}/>)}
 {confirm&&<Dialog open onOpenChange={()=>ask(undefined)}><DialogContent><DialogHeader><DialogTitle>{confirm.kind==='Quit'?t('workspace.confirmQuit'):t(`workspace.confirm${confirm.kind}`,{name:confirm.p!.name})}</DialogTitle><DialogDescription>{confirm.kind==='Quit'?t('workspace.quitWarning'):confirm.kind==='Delete'?t('workspace.deleteWarning'):t('workspace.stopWarning')}</DialogDescription></DialogHeader>
 {confirm.kind==='Delete'&&<label className="flex items-center gap-2 text-sm"><Checkbox checked={erase} onCheckedChange={v=>setErase(v===true)}/>{t('workspace.erase')}</label>}
 <DialogFooter><Button variant="outline" onClick={()=>ask(undefined)}>{t('common.cancel')}</Button><Button onClick={()=>{ask(undefined);perform(confirm.kind.toLowerCase(),confirm.p,erase)}}>{confirm.kind==='Quit'?t('common.quit'):confirm.kind==='Delete'?t('common.delete'):t('common.stop')}</Button></DialogFooter></DialogContent></Dialog>}
 </div>
}
function App(){
 const {t,translateError}=useI18n()
 const [info,setInfo]=useState<SystemInfo|BusyWorkspace>(),[error,setError]=useState('')
 useEffect(()=>{if(!isTauri()){setError(t('workspace.desktopOnly'));return}
 let active=true,timer:ReturnType<typeof setTimeout>
 async function check(){
   try{
     const result=await invoke<SystemInfo|BusyWorkspace>('desktop_info')
     if(!active||!result)return
     setInfo(result)
     if('busy' in result)timer=setTimeout(check,1000)
   }catch(e){if(active){setInfo(undefined);setError(reason(e))}}
 }
 check()
 return ()=>{active=false;clearTimeout(timer)}
 },[])
 if(info&&'busy' in info)return <AlreadyRunning key={info.owner} {...info}/>
 if(info)return <Desktop info={info}/>
 return <main className="grid min-h-screen place-items-center bg-muted/40 p-6" data-tauri-drag-region>
 {error?<Card className="min-w-0">
   <CardHeader><CardTitle>{isTauri()?t('workspace.loadError'):'OpenSwitch'}</CardTitle>
     <CardDescription role="alert" className="wrap-anywhere">{translateError(error)}</CardDescription>
   </CardHeader>
   <CardFooter className="gap-2">
     <Button variant="outline" onClick={()=>location.reload()}><RotateCw data-icon="inline-start"/>{t('common.retry')}</Button>
     {isTauri()&&<Button onClick={()=>call('close_window').catch(e=>setError(reason(e)))}>{t('common.close')}</Button>}
   </CardFooter>
 </Card>:<Spinner/>}
 </main>
}
createRoot(document.getElementById('root')!).render(<ThemeProvider attribute="class" defaultTheme="dark" enableSystem={false} storageKey="openswitch.theme"><LanguageProvider><TooltipProvider><App/><Toaster/></TooltipProvider></LanguageProvider></ThemeProvider>)
