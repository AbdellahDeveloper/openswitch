import {ThemeProvider,useTheme} from 'next-themes'
import {Switch} from '@/components/ui/switch'
import {Field,FieldLabel} from '@/components/ui/field'
import {createRoot} from 'react-dom/client'
import {useEffect,useRef,useState} from 'react'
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
import {Activity as Pulse,ChevronDown,ArrowUpRight,Boxes,ChevronRight,ChevronsUpDown,Copy,FileCog,Folder,Globe,History,Layers,LayoutDashboard,ListFilter,CodeXml,Heart,Info,Moon,MoreHorizontal,PanelLeft,Pencil,Play,Plus,RotateCw,Search,Settings,ShieldCheck,Square,Trash2,UserRound} from 'lucide-react'
import {DropdownMenu,DropdownMenuTrigger,DropdownMenuGroup,DropdownMenuContent,DropdownMenuItem,DropdownMenuSeparator} from '@/components/ui/dropdown-menu'
import {apps,appName,call,filterProfiles,reason,running,shrinkHash,type SystemInfo,type Profile,type Snapshot,type Installation,type Activity} from './api'
import {RouteStatus,ConnectionsCard,useHealth} from './routes'
import {useUsage,Usage,UsageSettings} from './usage'
import {BrowserPair} from './browser'
import {WindowControls} from './window-controls'
import {AppIcon} from './app-icon'
import {Editor} from './editor'
import {cn} from '@/lib/utils'
import './styles.css'

const routes={Overview:LayoutDashboard,Profiles:Layers,Applications:Boxes,Compatibility:ShieldCheck,Activity:History,Settings:Settings}
type Page=keyof typeof routes
type Confirmation={kind:'Delete'|'Stop'|'Quit',p?:Profile}
function Appearance(){
 const {theme,setTheme}=useTheme()
 return <Card><CardContent>
  <Field orientation="horizontal">
   <FieldLabel htmlFor="dark-mode" className="flex-1"><Moon/>Dark mode</FieldLabel>
   <Switch id="dark-mode" checked={theme==='dark'} onCheckedChange={on=>setTheme(on?'dark':'light')}/>
  </Field>
 </CardContent></Card>
}
function About({info}:{info:SystemInfo}){
 const [open,setOpen]=useState(false)
 return <footer className="flex flex-wrap items-center gap-1">
   <Button size="sm" variant="link" onClick={()=>setOpen(true)}><Info data-icon="inline-start"/>About us</Button>
   <Separator orientation="vertical" className="max-h-4"/>
   <Button size="sm" variant="link" onClick={()=>call('open_repository').catch(e=>toast.error(reason(e)))}>
    <CodeXml data-icon="inline-start"/>GitHub Repository (Open Source!)<ArrowUpRight data-icon="inline-end"/>
   </Button>
   <Dialog open={open} onOpenChange={setOpen}>
    <DialogContent className="sm:max-w-md">
     <DialogHeader>
      <div className="mb-3 flex items-center gap-3">
       <img src="/mark.svg" alt="" className="size-12 rounded-xl border"/>
       <div className="flex flex-col items-start gap-1.5">
        <DialogTitle>OpenSwitch</DialogTitle>
        <Badge variant="secondary">Version {info.version}</Badge>
       </div>
      </div>
      <DialogDescription>Run multiple accounts side by side on Windows. Each profile has its own files, settings and network preferences.</DialogDescription>
     </DialogHeader>
     <div className="flex items-center gap-1.5 text-sm">Built with <Heart aria-label="love" className="size-4 fill-current"/> by <strong className="font-medium">Abdellah El Idrissi</strong></div>
     <Separator/>
     <dl className="flex flex-col gap-2 text-xs">
      <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Architecture</dt><dd>{info.cpu}</dd></div>
      <div className="flex justify-between gap-4"><dt className="shrink-0 text-muted-foreground">Local storage</dt><dd className="min-w-0 break-all text-right">{info.storage}</dd></div>
     </dl>
    </DialogContent>
   </Dialog>
 </footer>
}
function Desktop({info}:{info:SystemInfo}){
 const [page,navigate]=useState<Page>('Profiles'),[collapsed,collapse]=useState(false)
 const [profiles,setProfiles]=useState<Profile[]>([]),[installed,setInstalled]=useState<Installation[]>([])
 const [history,setHistory]=useState<Activity[]>([]),[query,search]=useState(''),[filter,setFilter]=useState('all')
 const [profileError,setProfileError]=useState('')
 const [error,fail]=useState(''),[busy,work]=useState(''),[ready,setReady]=useState(false)
 const [expanded,expand]=useState('')
 const [chosen,select]=useState(''),[editing,editor]=useState<{existing?:Profile,initial?:Installation}>()
 const [confirm,ask]=useState<Confirmation>(),[erase,setErase]=useState(false)
 const [hashes,approve]=useState<Record<string,string>>({})
 const monitor=useUsage(profiles)
 const health=useHealth(profiles)
 const [scan,rescan]=useState(0)
 const token=useRef(0)
 const rows=filterProfiles(profiles,query,filter)
 const p=rows.find(x=>x.id===chosen)??rows[0]
 const active=profiles.filter(running)
 const feedback=(e:unknown)=>{fail(reason(e));toast.error(reason(e))}
 async function load(){
 const seq=++token.current
 try{const s=await call<Snapshot>('list')
 if(seq===token.current){setProfiles(s.profiles);setReady(true);setProfileError('')}}catch(e){if(seq===token.current)setProfileError(reason(e))}
 }
 async function refresh(){
 fail('');await load()
 try{setInstalled(await call<Installation[]>('discover'))}catch(e){feedback(e)}
 }
 useEffect(()=>{
 refresh()
 const loop=setInterval(()=>{if(document.visibilityState==='visible')load()},2500)
 const stop=listen<string>('tray-action',e=>{if(e.payload==='quit')ask({kind:'Quit'});if(e.payload==='profiles')navigate('Profiles');if(e.payload==='usage-settings')navigate('Settings');if(e.payload.startsWith('profile-'))selectProfile(e.payload.slice(8));if(e.payload.startsWith('period-'))monitor.period(e.payload.slice(7) as 'five'|'week'|'both')}).catch(()=>()=>{})
 return ()=>{clearInterval(loop);stop.then(f=>f())}
 },[])
 const fingerprint=profiles.map(x=>x.hash+x.executable).join('|')
 useEffect(()=>{
 let live=true
 if(page==='Activity')call<Activity[]>('history').then(v=>live&&setHistory(v)).catch(feedback)
 if(page==='Compatibility'||page==='Profiles'){
 const paths=[...new Set(profiles.map(x=>x.executable))]
 ;(async()=>{for(const path of paths){if(!live)return
 const v=await call<string>('inspect',{path}).catch(()=>'unavailable')
 if(live)approve(h=>({...h,[path]:v}))
 }})()
 }
 return ()=>{live=false}
 },[page,fingerprint,scan])
 const status=(x:Profile)=>x.missing?'Missing':!hashes[x.executable]?'Checking':hashes[x.executable]==='unavailable'?'Unavailable':hashes[x.executable]===x.hash?'Approved':'Changed'
 const selectProfile=(id:string)=>{select(id);search('');setFilter('all');navigate('Profiles')}
 async function perform(action:string,x?:Profile,clean=false){
 if(busy)return
 work(action);fail('')
 try{await call(action,{id:x?.id,revision:x?.revision,erase:clean});if(action!=='quit')await load();if(['stop','delete','launch'].includes(action))toast.success(action==='stop'?'Profile stopped':action==='delete'?'Profile removed':'Profile started')}
 catch(e){feedback(e);await load()}finally{work('')}
 }
 function run(x:Profile){
 const live=running(x)
 return <Button size="sm" variant={live?'outline':'default'} disabled={!!busy||x.status==='Unknown'||(!live&&status(x)!=='Approved')} onClick={()=>live?ask({kind:'Stop',p:x}):perform('launch',x)}>
 {busy==='launch'&&p?.id===x.id?<Spinner data-icon="inline-start"/>:live?<Square data-icon="inline-start"/>:<Play data-icon="inline-start"/>}{live?'Stop':'Start'}</Button>
 }
 function rowMenu(x:Profile){
 return <DropdownMenu><DropdownMenuTrigger asChild><Button size="icon-sm" variant="ghost" aria-label={'Actions for '+x.name}><MoreHorizontal/></Button></DropdownMenuTrigger>
 <DropdownMenuContent align="end"><DropdownMenuGroup>
 <DropdownMenuItem disabled={x.status!=='Stopped'} onSelect={()=>editor({existing:x})}><Pencil/>Edit profile</DropdownMenuItem>
 <DropdownMenuItem onSelect={()=>perform('folder',x)}><Folder/>Open folder</DropdownMenuItem>
 <DropdownMenuItem onSelect={()=>navigator.clipboard.writeText(x.path).then(()=>toast.success('Path copied')).catch(feedback)}><Copy/>Copy path</DropdownMenuItem>
 {['Codex','Claude'].includes(x.app)&&<DropdownMenuItem onSelect={()=>perform('config',x)}><FileCog/>Open configuration</DropdownMenuItem>}
 </DropdownMenuGroup><DropdownMenuSeparator/><DropdownMenuGroup>
 <DropdownMenuItem onSelect={()=>{setErase(false);ask({kind:'Delete',p:x})}}><Trash2/>Delete profile</DropdownMenuItem>
 </DropdownMenuGroup></DropdownMenuContent></DropdownMenu>
 }
 const newButton=<Button size="sm" disabled={!!busy||!ready} onClick={()=>editor({})}><Plus data-icon="inline-start"/>New profile</Button>
 const metrics=[['Profiles',profiles.length,Layers],['Running',active.length,Pulse],['Applications',new Set(installed.map(x=>x.app)).size,Boxes]] as const
 const metadata=(label:string,value:string)=><div className="flex min-w-0 flex-col gap-1"><div className="text-xs text-muted-foreground">{label}</div><div className="break-all text-sm">{value}</div></div>
 return <div className="flex h-screen overflow-hidden">
 <aside className={cn('flex shrink-0 flex-col gap-4 border-r bg-muted/45 px-3 py-4',collapsed?'w-16':'w-52')}>
 <div data-tauri-drag-region="deep" className="flex h-10 select-none items-center gap-2.5 px-1"><img draggable={false} src="/mark.svg" className="size-8" alt="OpenSwitch"/>{!collapsed&&<span className="font-semibold tracking-tight text-lg">OpenSwitch</span>}</div>
 <div className="flex flex-col gap-1 pt-3">{!collapsed&&<p className="px-3 pb-2 text-xs font-medium text-muted-foreground">Workspace</p>}
 {(Object.keys(routes) as Page[]).map(k=>{
 const Icon=routes[k]
 return <Button title={k} aria-label={k} key={k} variant={page===k?'secondary':'ghost'} className={cn('justify-start',collapsed&&'justify-center',k==='Settings'&&'mt-4')} size={collapsed?'icon':'sm'} onClick={()=>{navigate(k);search('')}}><Icon data-icon="inline-start"/>{!collapsed&&k}{!collapsed&&k==='Profiles'&&<span className="ml-auto text-muted-foreground tabular-nums">{profiles.length}</span>}</Button>
 })}
 </div>
 <div className="mt-auto"><Separator/><DropdownMenu><DropdownMenuTrigger asChild><Button variant="ghost" className="h-14 w-full justify-start px-1.5" aria-label="Workspace menu"><span className="flex size-8 shrink-0 items-center justify-center rounded-full border bg-background"><UserRound/></span>{!collapsed&&<><span className="flex flex-col items-start text-xs">Local workspace<span className="font-normal text-muted-foreground">{active.length} running</span></span><ChevronsUpDown className="ml-auto"/></>}</Button></DropdownMenuTrigger><DropdownMenuContent><DropdownMenuGroup><DropdownMenuItem onSelect={()=>perform('hide')}>Hide to tray</DropdownMenuItem><DropdownMenuItem onSelect={()=>ask({kind:'Quit'})}>Quit OpenSwitch</DropdownMenuItem></DropdownMenuGroup></DropdownMenuContent></DropdownMenu></div>
 </aside>
 <main className="flex min-w-0 flex-1 flex-col">
 <header data-tauri-drag-region="deep" className="flex h-14 shrink-0 select-none items-center gap-3 border-b pl-5 pr-3 text-sm"><Button size="icon-sm" aria-label="Toggle sidebar" variant="ghost" onClick={()=>collapse(!collapsed)}><PanelLeft/></Button><Separator orientation="vertical" className="max-h-4"/><button type="button" className="text-muted-foreground hover:text-foreground hover:underline underline-offset-4" onClick={()=>{navigate('Overview');search('')}}>Workspace</button><ChevronRight className="size-3.5 text-muted-foreground"/>{page}<WindowControls/></header>
 <div key={page} className="min-h-0 flex-1 overflow-y-auto"><div className="mx-auto flex max-w-[1400px] flex-col gap-6 p-7 xl:p-9">
 <div className="flex items-center justify-between gap-3"><div><h1 className="text-2xl font-semibold tracking-tight">{page}</h1><p className="mt-1 text-sm text-muted-foreground">{{Profiles:'Manage independent spaces for your desktop apps.',Overview:'A snapshot of this workspace.',Applications:'Detected installations and saved executables.',Compatibility:'Check approved files before launching.',Activity:'Recent events on this PC.',Settings:'Appearance, notifications and network preferences.'}[page]}</p></div>
 <div className="flex gap-2">{['Profiles','Applications'].includes(page)&&<Tooltip><TooltipTrigger asChild><Button size="icon-sm" aria-label="Refresh" variant="outline" onClick={()=>{approve({});rescan(v=>v+1);refresh();navigate(page)}}><RotateCw/></Button></TooltipTrigger><TooltipContent>Refresh applications and profiles</TooltipContent></Tooltip>}{['Profiles','Applications','Overview'].includes(page)&&newButton}</div></div>
 {(profileError||error)&&<Alert><AlertTitle>{profileError?'Cannot open profiles':'Action unavailable'}</AlertTitle><AlertDescription>{profileError||error}<Button size="sm" variant="link" onClick={refresh}>Retry</Button></AlertDescription></Alert>}
 {monitor.notice}
 {busy&&<p role="status" className="flex items-center gap-2 text-sm"><Spinner/>Working on {busy}…</p>}
 {page==='Profiles'&&(ready||!profileError)&&<>
 <div className="flex items-center gap-3"><div className="relative flex-1"><Search className="absolute left-3 top-2.5 size-4 text-muted-foreground"/><Input className="pl-9" aria-label="Search profiles" placeholder="Search profiles or applications…" value={query} onChange={e=>search(e.target.value)}/></div>
 <Select value={filter} onValueChange={setFilter}><SelectTrigger aria-label="Filter by status"><ListFilter/><SelectValue/></SelectTrigger><SelectContent><SelectGroup>{['all','running','Stopped','Unknown'].map(v=><SelectItem key={v} value={v}>{v==='all'?'All statuses':v==='running'?'Running':v}</SelectItem>)}</SelectGroup></SelectContent></Select></div>
 {!ready&&!error?<Spinner/>:!p?<Empty className="min-h-[365px] border border-dashed"><EmptyHeader>
 <div className="relative mb-4 mt-1 flex h-16 w-32 items-center justify-center">{[Boxes,Layers,Globe].map((I,i)=><div key={i} className={cn('absolute flex size-14 items-center justify-center rounded-xl border bg-background',i===0&&'-translate-x-9 -rotate-12',i===1&&'z-10 -translate-y-2',i===2&&'translate-x-9 rotate-12')}><I className="size-6" strokeWidth={1.5}/></div>)}</div>
 <EmptyTitle>{profiles.length?'No matching profiles':'Create your first profile'}</EmptyTitle><EmptyDescription>{profiles.length?'Try a different application, name or status.':'Keep separate sign-ins, settings and files for each account. Start with an app installed on this PC.'}</EmptyDescription></EmptyHeader>
 <EmptyContent>{profiles.length?<Button variant="outline" onClick={()=>{search('');setFilter('all')}}>Clear filters</Button>:<Button variant="outline" onClick={()=>navigate('Applications')}>View applications<ArrowUpRight data-icon="inline-end"/></Button>}</EmptyContent></Empty>:
 <div className="grid items-start gap-5 min-[1000px]:grid-cols-[minmax(0,1fr)_minmax(352px,41%)]">
 <div className="flex min-w-0 flex-col gap-6">{apps.map(a=>{
 const group=rows.filter(r=>r.app===a);return !group.length?null:<div key={a} className="flex flex-col gap-2"><div className="flex items-center gap-2 text-sm font-medium">{appName[a]}<Badge variant="secondary">{group.length}</Badge></div>
 <div className="divide-y overflow-hidden rounded-xl border">{group.map(x=><div key={x.id} onClick={()=>select(x.id)} className={cn('flex items-center gap-3 px-3 py-3.5',p.id===x.id?'bg-muted/75':'hover:bg-muted/40')}>
 <button type="button" className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={()=>select(x.id)}><AppIcon app={x.app} className="size-7"/><span className="flex min-w-0 flex-col"><span className="truncate text-sm font-medium">{x.name}</span><span className="text-xs text-muted-foreground">{x.status} · {x.route.kind}</span></span></button>
 {run(x)}{rowMenu(x)}</div>)}</div></div>
 })}</div>
 <Card key={p.id} className="min-w-0 gap-5" aria-label="Selected profile" role="region">
  <CardHeader>
   <div className="flex min-w-0 items-center gap-3">
    <AppIcon app={p.app} className="size-10"/>
    <div className="flex min-w-0 flex-1 flex-col gap-1">
     <div className="flex min-w-0 items-center gap-2">
      <CardTitle className="truncate py-0.5" title={p.name}>{p.name}</CardTitle>
      <span style={{backgroundColor:p.color}} className="size-2 shrink-0 rounded-full outline outline-foreground/30"/>
     </div>
     <CardDescription>{appName[p.app]}</CardDescription>
    </div>
    <Badge variant={running(p)?'default':'secondary'}>{p.status}</Badge>
   </div>
  </CardHeader>
  <CardContent className="flex flex-col gap-4">
   <div className="flex items-center justify-between gap-3 text-sm">
    <span className="text-muted-foreground">Network</span>
    <span>{p.route.kind==='Vless'?'VLESS':p.route.kind==='System'?'System default':'Proxy'}</span>
   </div>
   {['Changed','Missing','Unavailable'].includes(status(p))&&<Alert><AlertDescription>{status(p)==='Changed'?'The file changed. Review it in Edit profile.':'The application file is unavailable. Review its location in Edit profile.'}</AlertDescription></Alert>}
   <Usage key={p.id+(p.run??'')} p={p} m={monitor}/>
   {running(p)&&p.browser&&<BrowserPair key={p.id+p.run} profile={p} profiles={profiles} select={selectProfile}/>}
   <div className="flex items-center gap-2">
    <Button className="flex-1" variant="outline" size="sm" disabled={p.status!=='Stopped'} onClick={()=>editor({existing:p})}><Pencil data-icon="inline-start"/>Edit</Button>
    <Button className="flex-1" size="sm" variant="outline" onClick={()=>perform('folder',p)}><Folder data-icon="inline-start"/>Folder</Button>
    {rowMenu(p)}
   </div>
  </CardContent>
  <CardFooter className="flex-col items-stretch gap-4 border-t">
   <Button size="sm" variant="ghost" className="justify-between" aria-expanded={expanded===p.id} aria-controls="profile-info" onClick={()=>expand(expanded===p.id?'':p.id)}>
    Additional info<ChevronDown data-icon="inline-end" className={cn('transition-transform',expanded===p.id&&'rotate-180')}/>
   </Button>
   <div id="profile-info" hidden={expanded!==p.id}>
    <div className="flex min-w-0 flex-col gap-4">
     <RouteStatus key={p.id+p.revision+(p.run??'')} p={p} health={health[p.id]}/>
     {(!running(p)||!p.browser)&&<BrowserPair key={p.id+p.run} profile={p} profiles={profiles} select={selectProfile}/>}
     <Separator/>
     {metadata('Application file',p.executable)}
     {metadata('SHA-256 · '+status(p),shrinkHash(p.hash))}
     {metadata('Data folder',p.path)}
    </div>
   </div>
  </CardFooter>
 </Card>
 </div>}
 </>}
 {page==='Overview'&&<><div className="grid grid-cols-3 gap-4">{metrics.map(([label,value,I])=><Card key={label}><CardHeader><CardDescription className="flex justify-between">{label}<I className="size-4"/></CardDescription><CardTitle className="text-3xl tabular-nums">{value}</CardTitle></CardHeader></Card>)}</div><h2 className="font-medium">Running profiles</h2>{!active.length?<Empty className="border">No profiles are running</Empty>:active.map(x=><Button key={x.id} variant="outline" className="justify-between" onClick={()=>selectProfile(x.id)}><span className="flex items-center gap-2"><AppIcon app={x.app}/>{x.name} · {appName[x.app]}</span><ChevronRight data-icon="inline-end"/></Button>)}</>}
 {page==='Applications'&&<div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{apps.map(a=>{
 const found=installed.filter(i=>i.app===a), related=profiles.filter(p=>p.app===a)
 const paths=[...new Set([...found.map(v=>v.path),...related.map(v=>v.executable)])]
 return <Card key={a}><CardHeader><div className="mb-2 flex justify-between"><AppIcon app={a} className="size-9"/><Badge variant={found.length?'secondary':'outline'}>{found.length?'Detected':'Manual setup'}</Badge></div><CardTitle>{appName[a]}</CardTitle><CardDescription>{related.length} profiles</CardDescription></CardHeader>
 <CardContent className="flex flex-1 flex-col gap-2 text-xs text-muted-foreground">{paths.map(path=><p key={path} className="break-all">{path}</p>)}{!paths.length&&'Browse to an installation to get started.'}{related.map(x=><Button key={x.id} variant="link" size="sm" className="justify-start px-0" onClick={()=>selectProfile(x.id)}>{x.name}<ChevronRight data-icon="inline-end"/></Button>)}</CardContent>
 <CardFooter><Button variant="outline" size="sm" onClick={()=>editor({initial:found[0]??{app:a,path:''}})}><Plus data-icon="inline-start"/>Add profile</Button></CardFooter></Card>
 })}</div>}
 {page==='Compatibility'&&<div className="flex flex-col divide-y rounded-xl border">{!profiles.length&&<Empty>No saved executables</Empty>}{profiles.map(x=><div className="flex items-center gap-3 p-4" key={x.id}><AppIcon app={x.app} className="size-6"/><div className="min-w-0 flex-1">{metadata(x.name+' · '+appName[x.app],x.executable)}</div><Badge variant="outline">{status(x)}</Badge><Button size="sm" variant="outline" disabled={x.status!=='Stopped'} onClick={()=>editor({existing:x})}>Review</Button></div>)}</div>}
 {page==='Activity'&&<><Input placeholder="Filter by name or event…" value={query} onChange={e=>search(e.target.value)}/><div className="divide-y rounded-xl border">{!history.length&&<Empty>No activity yet</Empty>}{history.map((v,i)=>{const label=(profiles.find(x=>x.id===v.id)?.name??v.id.slice(0,8))+' · '+v.action;return label.toLowerCase().includes(query.toLowerCase())?<div className="flex justify-between gap-4 px-5 py-3 text-sm" key={i}>{label}<span className="text-muted-foreground">{new Date(v.at*1000).toLocaleString()}</span></div>:null})}</div></>}
 {page==='Settings'&&<div className="flex w-full max-w-4xl flex-col gap-4"><Appearance/><UsageSettings m={monitor}/><ConnectionsCard/><About info={info}/></div>}
 </div></div></main>
 {editing&&<Editor {...editing} installed={installed} close={()=>editor(undefined)} saved={id=>{editor(undefined);selectProfile(id);approve({});rescan(v=>v+1);load();toast.success('Profile saved')}}/>}
 {confirm&&<Dialog open onOpenChange={()=>ask(undefined)}><DialogContent><DialogHeader><DialogTitle>{confirm.kind} {confirm.p?.name??'OpenSwitch'}?</DialogTitle><DialogDescription>{confirm.kind==='Quit'?'All managed profiles will be stopped.':confirm.kind==='Delete'?'The profile will be removed. Its data folder is kept by default.':'This will stop the profile and its child processes.'} Save any unsaved work first.</DialogDescription></DialogHeader>
 {confirm.kind==='Delete'&&<label className="flex items-center gap-2 text-sm"><Checkbox checked={erase} onCheckedChange={v=>setErase(v===true)}/>Permanently delete the data folder</label>}
 <DialogFooter><Button variant="outline" onClick={()=>ask(undefined)}>Cancel</Button><Button onClick={()=>{ask(undefined);perform(confirm.kind.toLowerCase(),confirm.p,erase)}}>{confirm.kind}</Button></DialogFooter></DialogContent></Dialog>}
 </div>
}
function App(){
 const [info,setInfo]=useState<SystemInfo>(),[error,setError]=useState('')
 useEffect(()=>{if(!isTauri()){setError('Open the Windows app to access local profiles.');return}
 invoke<SystemInfo>('desktop_info').then(setInfo).catch(e=>setError(reason(e)))},[])
 if(info)return <Desktop info={info}/>
 return <main className="grid min-h-screen place-items-center bg-muted/40 p-6">{error?<Card><CardHeader><CardTitle>OpenSwitch</CardTitle><CardDescription role="alert">{error}</CardDescription></CardHeader><CardFooter><Button variant="outline" onClick={()=>location.reload()}><RotateCw data-icon="inline-start"/>Retry</Button></CardFooter></Card>:<Spinner/>}</main>
}
createRoot(document.getElementById('root')!).render(<ThemeProvider attribute="class" defaultTheme="dark" enableSystem={false} storageKey="openswitch.theme"><TooltipProvider><App/><Toaster/></TooltipProvider></ThemeProvider>)
