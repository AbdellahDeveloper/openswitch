import {useEffect,useRef,useState} from 'react'
import {FileUp,FolderOpen} from 'lucide-react'
import {Button} from '@/components/ui/button'
import {Input} from '@/components/ui/input'
import {Textarea} from '@/components/ui/textarea'
import {Checkbox} from '@/components/ui/checkbox'
import {cn} from '@/lib/utils'
import {FieldGroup,Field,FieldLabel,FieldDescription} from '@/components/ui/field'
import {Select,SelectContent,SelectItem,SelectGroup,SelectTrigger,SelectValue} from '@/components/ui/select'
import {useI18n} from './i18n'
import {AppIcon} from './app-icon'
import {apps,appName,call,reason,type Kind,type Profile,type Installation,type Route} from './api'

export function useProfileDraft({installed,initial,profile}:{installed:Installation[],initial?:Installation,profile?:Profile}){
 const {t}=useI18n()
 const first=initial??installed[0]
 const [app,selectApp]=useState<Kind>(profile?.app??first?.app??'Chrome')
 const [path,setPath]=useState(profile?.executable??first?.path??'')
 const [hash,setHash]=useState(profile?.hash??'')
 const [name,setName]=useState(profile?.name??t('editor.defaultName'))
 const [color,setColor]=useState(profile?.color??'#171717')
 const [args,setArgs]=useState(profile?.arguments.join('\n')??'')
 const [env,setEnv]=useState('')
 const [locked,setLocked]=useState(false),[replace,setReplace]=useState(false),[ready,setReady]=useState(!profile)
 const [route,setRoute]=useState<Route>(profile?.route??{kind:'System'})
 const [error,setError]=useState('')
 const [busy,setBusy]=useState(false)
 const choices=installed.filter(item=>item.app===app)
 useEffect(()=>{
   if(!profile)return
   let live=true
   call<string>('environment',{id:profile.id})
     .then(v=>{if(live)setEnv(v)})
     .catch(()=>{if(live)setLocked(true)})
     .finally(()=>{if(live)setReady(true)})
   return ()=>{live=false}
 },[profile?.id])

 function choose(value:string){
   setPath(value)
   setHash(value===profile?.executable?profile.hash:'')
   setError('')
 }
 function setApp(value:Kind){
   selectApp(value)
   choose(installed.find(item=>item.app===value)?.path??'')
 }
 const validName=!!name.trim()&&name.trim().length<=60&&!/[\x00-\x1F]/.test(name)
 const launchArgs=args.split(/\r?\n/).filter(Boolean)
 function save(){
   return call<string>('save',{
     id:profile?.id??null,revision:profile?.revision??0,app,name,color,executable:path,hash,
     arguments:launchArgs,environment:env,replaceUnreadable:replace,route
   })
 }
 return {profile,app,setApp,path,choose,choices,hash,setHash,name,setName,color,setColor,args,setArgs,
   env,setEnv,locked,ready,replace,setReplace,route,setRoute,error,setError,busy,setBusy,validName,launchArgs,save}
}

type FieldsProps={draft:ReturnType<typeof useProfileDraft>}

export function ApplicationFields({draft}:FieldsProps){
 const {t}=useI18n()
 const {profile,app,setApp,choose,path,choices,busy,setBusy,setError}=draft
 async function browse(){
   setBusy(true)
   try{
     const file=await call<string|null>('pick')
     if(file)choose(file)
   }catch(e){setError(reason(e))}finally{setBusy(false)}
 }
 return <FieldGroup>
   <Field>
     <FieldLabel>{t('editor.application')}</FieldLabel>
     <Select value={app} disabled={!!profile||busy} onValueChange={v=>setApp(v as Kind)}>
       <SelectTrigger className="w-full" aria-label={t('editor.application')}><SelectValue/></SelectTrigger>
       <SelectContent><SelectGroup>{apps.map(a=><SelectItem key={a} value={a}>
         <span className="flex items-center gap-2"><AppIcon app={a}/>{appName[a]}</span>
       </SelectItem>)}</SelectGroup></SelectContent>
     </Select>
   </Field>
   {choices.length>1&&<Field>
     <FieldLabel>{t('editor.installations')}</FieldLabel>
     <Select value={path} disabled={busy} onValueChange={choose}>
       <SelectTrigger className="w-full" aria-label={t('editor.installations')}><SelectValue placeholder={t('editor.choose')}/></SelectTrigger>
       <SelectContent><SelectGroup>{choices.map(c=><SelectItem key={c.path} value={c.path}>{c.path}</SelectItem>)}</SelectGroup></SelectContent>
     </Select>
   </Field>}
   <Field>
     <FieldLabel htmlFor="exe">{t('editor.executable')}</FieldLabel>
     <div className="flex gap-2">
       <Input disabled={busy} dir="ltr" id="exe" placeholder={t('editor.path')} value={path} onChange={e=>choose(e.target.value)}/>
       <Button variant="outline" disabled={busy} onClick={browse}><FolderOpen data-icon="inline-start"/>{t('editor.browse')}</Button>
     </div>
     <FieldDescription>{t('editor.trust')}</FieldDescription>
   </Field>
 </FieldGroup>
}

export function DetailFields({draft}:FieldsProps){
 const {t}=useI18n()
 const {profile,name,setName,color,setColor,args,setArgs}=draft
 return <>
   <Field>
     <FieldLabel htmlFor="name">{t('editor.name')}</FieldLabel>
     <div className="flex gap-2">
       <Input className="w-12 p-1" type="color" aria-label={t('editor.color')} value={color} onChange={e=>setColor(e.target.value)}/>
       <Input id="name" autoFocus={!profile} maxLength={60} value={name} onChange={e=>setName(e.target.value)}/>
     </div>
   </Field>
   <Field>
     <FieldLabel htmlFor="args">{t('editor.arguments')}</FieldLabel>
     <Textarea dir="ltr" id="args" className={profile?'min-h-32':undefined} placeholder={t('editor.argumentHint')} value={args} onChange={e=>setArgs(e.target.value)}/>
     <FieldDescription>{t('editor.argumentWarning')}</FieldDescription>
   </Field>
 </>
}

export function EnvironmentField({draft}:FieldsProps){
 const {t}=useI18n()
 const {profile,env,setEnv,locked,ready,replace,setReplace,setError,setBusy}=draft
 const [reveal,setReveal]=useState(false)
 const file=useRef<HTMLInputElement>(null)
 async function importFile(f:File){
   if(f.size>262144)return setError(t('editor.fileLimit'))
   setBusy(true)
   try{
     setEnv(await f.text())
     setError('')
   }catch(e){setError(reason(e))}finally{setBusy(false)}
 }
 return <Field>
   <FieldLabel htmlFor="env">{t('editor.environment')}</FieldLabel>
   {locked&&<label className="flex gap-2 text-sm"><Checkbox checked={replace} onCheckedChange={v=>setReplace(v===true)}/>{t('editor.replace')}</label>}
   <Textarea dir="ltr" id="env" spellCheck={false} autoComplete="off"
     className={cn('font-mono',profile&&'min-h-52',!reveal&&'[-webkit-text-security:disc]')} placeholder="KEY=VALUE" disabled={!ready} value={env} onChange={e=>setEnv(e.target.value)}/>
   <div className="flex flex-wrap gap-2">
     <Button variant="outline" size="sm" onClick={()=>setReveal(!reveal)}>{reveal?t('editor.hide'):t('editor.reveal')}</Button>
     <Button size="sm" variant="outline" disabled={!ready} onClick={()=>file.current?.click()}><FileUp data-icon="inline-start"/>{t('editor.import')}</Button>
   </div>
   <input ref={file} type="file" hidden onChange={e=>{
     const f=e.target.files?.[0]
     if(f)void importFile(f)
     e.target.value=''
   }}/>
 </Field>
}
