import {useEffect,useRef,useState} from 'react'
import {ArrowLeft,ArrowRight,Check,FileUp,FolderOpen,ShieldCheck} from 'lucide-react'
import {Button} from '@/components/ui/button'
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription,DialogFooter} from '@/components/ui/dialog'
import {Input} from '@/components/ui/input'
import {Textarea} from '@/components/ui/textarea'
import {Checkbox} from '@/components/ui/checkbox'
import {FieldGroup,Field,FieldLabel,FieldDescription} from '@/components/ui/field'
import {Select,SelectContent,SelectItem,SelectGroup,SelectTrigger,SelectValue} from '@/components/ui/select'
import {Alert,AlertDescription} from '@/components/ui/alert'
import {Spinner} from '@/components/ui/spinner'
import {Badge} from '@/components/ui/badge'
import {apps,appName,call,reason,shrinkHash,type Kind,type Profile,type Installation} from './api'

const steps=['Application','Profile details','Network','Review']
type Props={existing?:Profile,initial?:Installation,installed:Installation[],close:()=>void,saved:(id:string)=>void}
export function Editor({existing:p,initial,installed,close,saved}:Props){
 const first=initial??installed[0]
 const [app,setApp]=useState<Kind>(p?.app??first?.app??'Chrome')
 const [path,setPath]=useState(p?.executable??first?.path??'')
 const [hash,setHash]=useState(p?.hash??''),[found,setFound]=useState('')
 const [step,setStep]=useState(0),[error,setError]=useState(''),[busy,setBusy]=useState(false)
 const [name,setName]=useState(p?.name??'Work'),[color,setColor]=useState(p?.color??'#171717')
 const [args,setArgs]=useState(p?.arguments.join('\n')??''),[env,setEnv]=useState('')
 const [locked,setLocked]=useState(false),[replace,setReplace]=useState(false),[ready,setReady]=useState(!p)
 const [reveal,setReveal]=useState(false)
 const file=useRef<HTMLInputElement>(null)
 const choices=installed.filter(item=>item.app===app)
 useEffect(()=>{if(p){let live=true;call<string>('environment',{id:p.id}).then(v=>{if(live)setEnv(v)}).catch(()=>{if(live)setLocked(true)}).finally(()=>{if(live)setReady(true)});return ()=>{live=false}}},[p?.id])
 function choose(v:string){setPath(v);setHash('');setFound('');setError('')}
 async function advance(){
 setError('');setBusy(true)
 try{
 if(step===0){
 const digest=await call<string>('inspect',{path})
 setFound(digest)
 if(p&&digest!==hash){setError('Review the selected executable and approve it to continue.');return}
 setHash(digest)
 }
 if(step===1&&(!name.trim()||name.trim().length>60||/[\x00-\x1F]/.test(name)))throw Error('Enter a profile name of 1 to 60 characters.')
 if(step===3){
 const id=await call<string>('save',{id:p?.id??null,revision:p?.revision??0,app,name,color,executable:path,hash,arguments:args.split(/\r?\n/).filter(Boolean),environment:env,replaceUnreadable:replace,route:p?.route??{kind:'System'}})
 saved(id);return
 }
 setStep(step+1)
 }catch(e){setError(reason(e))}finally{setBusy(false)}
 }
 return <Dialog open onOpenChange={v=>{if(!v&&!busy)close()}}><DialogContent className="sm:max-w-[540px] max-h-[92vh] overflow-y-auto">
 <DialogHeader><DialogTitle>{p?'Edit profile':'New profile'}</DialogTitle><DialogDescription>Step {step+1} of 4 · {steps[step]}</DialogDescription></DialogHeader>
 <div className="grid grid-cols-4 gap-1">{steps.map((s,i)=><div key={s} className={i<=step?'h-1 rounded bg-primary':'h-1 rounded bg-muted'}/>)}</div>
 {step===0&&<FieldGroup>
 <Field><FieldLabel>Application</FieldLabel>
 <Select value={app} disabled={!!p||busy} onValueChange={v=>{setApp(v as Kind);choose(installed.find(x=>x.app===v)?.path??'')}}><SelectTrigger className="w-full" aria-label="Application"><SelectValue/></SelectTrigger><SelectContent><SelectGroup>{apps.map(a=><SelectItem key={a} value={a}>{appName[a]}</SelectItem>)}</SelectGroup></SelectContent></Select></Field>
 {choices.length>1&&<Field><FieldLabel>Detected installations</FieldLabel><Select value={path} onValueChange={choose}><SelectTrigger className="w-full"><SelectValue placeholder="Choose installation"/></SelectTrigger><SelectContent><SelectGroup>{choices.map(c=><SelectItem key={c.path} value={c.path}>{c.path}</SelectItem>)}</SelectGroup></SelectContent></Select></Field>}
 <Field><FieldLabel htmlFor="exe">Executable</FieldLabel><div className="flex gap-2"><Input disabled={busy} id="exe" placeholder="Path to a Windows .exe" value={path} onChange={e=>choose(e.target.value)}/><Button variant="outline" disabled={busy} onClick={async()=>{try{const f=await call<string|null>('pick');if(f)choose(f)}catch(e){setError(reason(e))}}}><FolderOpen data-icon="inline-start"/>Browse</Button></div>
 <FieldDescription>Choose an installation you trust. OpenSwitch checks its SHA-256 before every launch.</FieldDescription></Field>
 {found&&<div className="flex flex-col gap-2"><code className="text-xs break-all">{found}</code>{found!==hash&&<Button variant="outline" onClick={()=>{setHash(found);setError('')}}>Use this version</Button>}</div>}
 </FieldGroup>}
 {step===1&&<FieldGroup>
 <Field><FieldLabel htmlFor="name">Profile name</FieldLabel><div className="flex gap-2"><Input className="w-12 p-1" type="color" aria-label="Profile color" value={color} onChange={e=>setColor(e.target.value)}/><Input id="name" autoFocus maxLength={60} value={name} onChange={e=>setName(e.target.value)}/></div></Field>
 <Field><FieldLabel htmlFor="args">Launch arguments</FieldLabel><Textarea id="args" placeholder="One argument per line" value={args} onChange={e=>setArgs(e.target.value)}/><FieldDescription>Arguments are stored as plain text. Keep secrets in environment variables.</FieldDescription></Field>
 <Field><FieldLabel htmlFor="env">Environment variables</FieldLabel>
 {locked&&<label className="flex gap-2 text-sm"><Checkbox checked={replace} onCheckedChange={v=>setReplace(v===true)}/>Replace unreadable values. Saving an empty field will erase them.</label>}
 <Textarea id="env" spellCheck={false} autoComplete="off" className={reveal?'font-mono':'font-mono [-webkit-text-security:disc]'} placeholder="KEY=VALUE" disabled={!ready} value={env} onChange={e=>setEnv(e.target.value)}/>
 <div className="flex gap-2"><Button variant="outline" size="sm" onClick={()=>setReveal(!reveal)}>{reveal?'Hide':'Reveal'} values</Button>
 <Button size="sm" variant="outline" onClick={()=>file.current?.click()}><FileUp data-icon="inline-start"/>Import .env</Button></div>
 <input ref={file} type="file" hidden onChange={async e=>{const f=e.target.files?.[0];if(!f)return;if(f.size>262144)return setError('File exceeds 256 KiB');setEnv(await f.text());setError('')}}/>
 </Field></FieldGroup>}
 {step===2&&<FieldGroup><Field><FieldLabel>Network route</FieldLabel><Select value="system"><SelectTrigger className="w-full"><SelectValue/></SelectTrigger><SelectContent><SelectGroup><SelectItem value="system">System default</SelectItem></SelectGroup></SelectContent></Select><FieldDescription>Uses the normal Windows network settings. Profile folders keep application data separate, but do not isolate system traffic.</FieldDescription></Field></FieldGroup>}
 {step===3&&<div className="flex flex-col gap-4 text-sm"><div className="flex gap-2 items-center"><Badge>{appName[app]}</Badge><b>{name}</b></div><p className="break-all">{path}</p><div className="flex gap-2 items-center"><ShieldCheck className="size-4"/><code title={hash}>{shrinkHash(hash)}</code></div><p>System default · {args.split('\n').filter(Boolean).length} arguments · {env.split('\n').filter(v=>v.includes('=')).length} variables</p><p className="text-muted-foreground">You’ll sign in inside the application after launching this profile.</p></div>}
 {error&&<Alert><AlertDescription>{error}</AlertDescription></Alert>}
 <DialogFooter><Button variant="ghost" disabled={busy} onClick={close}>Cancel</Button>{step>0&&<Button disabled={busy} variant="outline" onClick={()=>{setError('');setStep(step-1)}}><ArrowLeft data-icon="inline-start"/>Back</Button>}
 <Button disabled={busy||!path.trim()||!ready||(step>0&&locked&&!replace)} onClick={advance}>{busy&&<Spinner data-icon="inline-start"/>}{step===3?p?'Save changes':'Create profile':'Continue'}{step===3?<Check data-icon="inline-end"/>:<ArrowRight data-icon="inline-end"/>}</Button></DialogFooter>
 </DialogContent></Dialog>
}
