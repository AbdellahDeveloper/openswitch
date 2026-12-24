import {useEffect,useState} from 'react'
import {ArrowLeft,ArrowRight,AppWindow,Check,Globe,KeyRound,Play,Save,ShieldCheck,SlidersHorizontal} from 'lucide-react'
import {Button} from '@/components/ui/button'
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription,DialogFooter} from '@/components/ui/dialog'
import {FieldGroup} from '@/components/ui/field'
import {Alert,AlertDescription} from '@/components/ui/alert'
import {Spinner} from '@/components/ui/spinner'
import {ScrollArea} from '@/components/ui/scroll-area'
import {Badge} from '@/components/ui/badge'
import {Tabs,TabsList,TabsTrigger,TabsContent} from '@/components/ui/tabs'
import {useI18n} from './i18n'
import {AppIcon} from './app-icon'
import {appName,call,reason,shrinkHash,type Profile,type Installation} from './api'
import {RouteFields} from './routes'
import {ApplicationFields,DetailFields,EnvironmentField,useProfileDraft} from './profile-fields'

type Props={installed:Installation[],close:()=>void,saved:(id:string,launch?:boolean)=>void}
const steps=['editor.application','editor.details','common.network','editor.review'] as const

export function CreateProfile({initial,installed,close,saved}:Props & {initial?:Installation}){
 const {t,translateError}=useI18n()
 const draft=useProfileDraft({installed,initial})
 const {app,path,name,hash,setHash,route,setRoute,launchArgs,env,error,setError,busy,setBusy}=draft
 const [step,setStep]=useState(0)
 async function advance(){
   setError('')
   setBusy(true)
   try{
     if(step===0)setHash(await call<string>('inspect',{path}))
     if(step===1&&!draft.validName)throw Error(t('editor.invalidName'))
     if(step===3){
       saved(await draft.save())
       return
     }
     setStep(step+1)
   }catch(e){setError(reason(e))}finally{setBusy(false)}
 }
 return <Dialog open onOpenChange={v=>{if(!v&&!busy)close()}}>
   <DialogContent className="sm:max-w-[540px] max-h-[92vh] grid-rows-[auto_auto_minmax(0,1fr)_auto]">
     <DialogHeader>
       <DialogTitle>{t('editor.new')}</DialogTitle>
       <DialogDescription>{t('editor.step',{step:step+1,total:steps.length,section:t(steps[step])})}</DialogDescription>
     </DialogHeader>
     <div className="grid grid-cols-4 gap-1">{steps.map((s,i)=><div key={s} className={i<=step?'h-1 rounded bg-primary':'h-1 rounded bg-muted'}/>)}</div>
     <ScrollArea key={step} className="min-h-0 -mx-3" aria-label={t('editor.fields')}>
       <div className="flex flex-col gap-4 px-3 py-1">
         {step===0&&<ApplicationFields draft={draft}/>}
         {step===1&&<FieldGroup><DetailFields draft={draft}/><EnvironmentField draft={draft}/></FieldGroup>}
         {step===2&&<RouteFields route={route} set={setRoute}/>}
         {step===3&&<div className="flex flex-col gap-4 text-sm">
           <div className="flex gap-2 items-center"><AppIcon app={app} className="size-6"/><Badge variant="secondary">{appName[app]}</Badge><b>{name}</b></div>
           <p dir="ltr" className="break-all">{path}</p>
           <div className="flex gap-2 items-center"><ShieldCheck className="size-4"/><code title={hash}>{shrinkHash(hash)}</code></div>
           <p><bdi>{route.kind==='Proxy'?route.endpoint:route.kind==='System'?t('common.system'):'VLESS'}</bdi> · {t('editor.summary',{arguments:launchArgs.length,variables:env.split('\n').filter(v=>v.includes('=')).length})}</p>
           <p className="text-muted-foreground">{t('editor.signIn')}</p>
         </div>}
         {error&&<Alert><AlertDescription>{translateError(error)}</AlertDescription></Alert>}
       </div>
     </ScrollArea>
     <DialogFooter>
       <Button variant="ghost" disabled={busy} onClick={close}>{t('common.cancel')}</Button>
       {step>0&&<Button disabled={busy} variant="outline" onClick={()=>{setError('');setStep(step-1)}}><ArrowLeft data-icon="inline-start"/>{t('editor.back')}</Button>}
       <Button disabled={busy||!path.trim()} onClick={advance}>
         {busy&&<Spinner data-icon="inline-start"/>}{step===3?t('editor.create'):t('editor.continue')}
         {step===3?<Check data-icon="inline-end"/>:<ArrowRight data-icon="inline-end"/>}
       </Button>
     </DialogFooter>
   </DialogContent>
 </Dialog>
}

const sections=[
 ['details','editor.details',SlidersHorizontal],
 ['application','editor.application',AppWindow],
 ['environment','editor.environment',KeyRound],
 ['network','common.network',Globe],
] as const

export function EditProfile({profile,review,installed,close,saved}:Props & {profile:Profile,review:boolean}){
 const {t,translateError}=useI18n()
 const draft=useProfileDraft({installed,profile})
 const {path,hash,setHash,route,setRoute,ready,locked,replace,busy,setBusy,error,setError}=draft
 const [tab,setTab]=useState(review?'application':'details')
 const [inspection,setInspection]=useState<{path:string,digest:string}>()
 const [saving,setSaving]=useState<'save'|'launch'>()
 const found=inspection?.path===path?inspection.digest:undefined
 const needsApproval=!!found&&found!==hash
 const blocked=!ready||busy||(tab==='environment'&&locked&&!replace)||(tab==='application'&&needsApproval)

 useEffect(()=>{
   if(locked)setTab('environment')
 },[locked])
 useEffect(()=>{
   if(tab!=='application'||!path.trim()||busy||found)return
   let live=true
   const timer=setTimeout(()=>{
     call<string>('inspect',{path}).then(digest=>{if(live)setInspection({path,digest})})
       .catch(e=>{if(live)setError(reason(e))})
   },250)
   return ()=>{live=false;clearTimeout(timer)}
 },[path,tab,busy,found])

 async function checkApplication(){
   // Check again even if the application tab was never opened.
   try{
     if(!path.trim())throw Error(t('errors.applicationPathMissing'))
     const digest=await call<string>('inspect',{path})
     if(digest===hash)return true
     setInspection({path,digest})
   }catch(e){
     setInspection(undefined)
     setError(reason(e))
   }
   setTab('application')
   return false
 }

 async function update(launch:boolean){
   if(blocked)return
   setError('')
   if(locked&&!replace){
     setTab('environment')
     setError(t('errors.confirmReplacementOfInaccessibleValues'))
     return
   }
   if(!draft.validName){
     setTab('details')
     setError(t('editor.invalidName'))
     return
   }
   setBusy(true)
   setSaving(launch?'launch':'save')
   try{
     if(await checkApplication())saved(await draft.save(),launch)
   }catch(e){
     setError(reason(e))
   }finally{
     setBusy(false)
     setSaving(undefined)
   }
 }

 return <Dialog open onOpenChange={open=>{if(!open&&!busy)close()}}>
   <DialogContent className="h-[min(540px,92vh)] grid-cols-1 grid-rows-[auto_minmax(0,1fr)_auto] gap-0 overflow-hidden p-0 sm:max-w-[780px]">
     <DialogHeader className="flex-row items-center gap-3 border-b px-6 py-4 pe-12">
       <AppIcon app={profile.app} className="size-9"/>
       <div className="flex min-w-0 flex-col gap-1">
         <DialogTitle>{t('editor.edit')}</DialogTitle>
         <DialogDescription className="truncate" title={profile.name}>{appName[profile.app]} · <bdi>{profile.name}</bdi></DialogDescription>
       </div>
     </DialogHeader>
     <Tabs orientation="vertical" value={tab} onValueChange={value=>{setTab(value);setError('')}} className="min-h-0 gap-0">
       <div className="w-56 shrink-0 overflow-y-auto border-e bg-sidebar p-3">
         <TabsList aria-label={t('editor.fields')} className="w-full gap-1 bg-transparent p-0">
           {sections.map(([value,label,Icon])=>
             <TabsTrigger key={value} value={value} disabled={busy} className="h-auto flex-none gap-2 px-3 py-2.5 text-start whitespace-normal wrap-anywhere">
               <Icon/>{t(label)}
             </TabsTrigger>
           )}
         </TabsList>
       </div>
       <div className="flex min-w-0 flex-1 flex-col">
         <ScrollArea key={tab} className="min-h-0 flex-1" aria-label={t('editor.fields')}>
           <fieldset className="min-w-0 p-6" disabled={busy}>
             <TabsContent value="details"><FieldGroup><DetailFields draft={draft}/></FieldGroup></TabsContent>
             <TabsContent value="application">
               <ApplicationFields draft={draft}/>
               {found&&<div className="mt-4 flex flex-col items-start gap-2">
                 <code className="break-all text-xs">SHA-256 · {found}</code>
                 {needsApproval&&<>
                   <p className="text-sm">{t('editor.approval')}</p>
                   <Button variant="outline" onClick={()=>{setHash(found);setError('')}}><ShieldCheck data-icon="inline-start"/>{t('editor.useVersion')}</Button>
                 </>}
               </div>}
             </TabsContent>
             <TabsContent value="environment"><EnvironmentField draft={draft}/></TabsContent>
             <TabsContent value="network"><RouteFields route={route} set={setRoute}/></TabsContent>
           </fieldset>
         </ScrollArea>
         {error&&<Alert className="mx-6 mb-4 max-h-28 w-auto overflow-auto"><AlertDescription>{translateError(error)}</AlertDescription></Alert>}
       </div>
     </Tabs>
     <DialogFooter className="flex-wrap border-t px-6 py-4">
       <Button variant="ghost" className="sm:me-auto" disabled={busy} onClick={close}>{t('common.cancel')}</Button>
       <Button variant="outline" disabled={blocked} onClick={()=>update(false)}>
         {saving==='save'?<Spinner data-icon="inline-start"/>:<Save data-icon="inline-start"/>}{t('editor.save')}
       </Button>
       <Button disabled={blocked} onClick={()=>update(true)}>
         {saving==='launch'?<Spinner data-icon="inline-start"/>:<Play data-icon="inline-start"/>}{t('editor.saveLaunch')}
       </Button>
     </DialogFooter>
   </DialogContent>
 </Dialog>
}
