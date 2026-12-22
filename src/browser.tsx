import {useState} from 'react'
import {ExternalLink,Link2} from 'lucide-react'
import {toast} from 'sonner'
import {Button} from '@/components/ui/button'
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription,DialogFooter} from '@/components/ui/dialog'
import {Field,FieldLabel} from '@/components/ui/field'
import {Input} from '@/components/ui/input'
import {call,reason,running,type Profile} from './api'

export function BrowserPair({profile,profiles,select}:{profile:Profile,profiles:Profile[],select:(id:string)=>void}){
 const [open,show]=useState(false),[address,change]=useState(''),[busy,work]=useState(false)
 const target=profiles.find(p=>p.id===profile.browser)
 const enabled=target&&running(profile)&&running(target)
 const close=()=>{show(false);change('')}
 async function submit(){
  work(true)
  try{
   await call('open_link',{id:profile.id,run:profile.run,url:address})
   close()
   toast.success('Chrome accepted the link')
  }catch(e){toast.error(reason(e))}finally{work(false)}
 }
 return <div className="flex flex-col gap-2 text-xs">
 <span className="text-muted-foreground">Browser pairing</span>
 {target&&target.id!==profile.id&&<button type="button" className="flex items-center gap-2 text-left text-sm hover:underline" onClick={()=>select(target.id)}><Link2 className="size-4"/>Chrome · {target.name} · {target.status}</button>}
 {profile.linkError&&<span role="status">{profile.linkError}</span>}
 {!target?<span className="text-muted-foreground">Match a Chrome profile by name and network route.</span>:<>
 <Button size="sm" variant="outline" disabled={!enabled} onClick={()=>show(true)}><ExternalLink data-icon="inline-start"/>Open link in Chrome</Button>
 {!enabled&&<span className="text-muted-foreground">Start the linked profiles to open a tab.</span>}
 <Dialog open={open} onOpenChange={v=>v?show(true):close()}><DialogContent>
 <DialogHeader><DialogTitle>Open a new tab</DialogTitle><DialogDescription>Chrome · {target.name}. OpenSwitch does not save the address. Chrome may record it in history.</DialogDescription></DialogHeader>
 <form className="flex flex-col gap-5" onSubmit={e=>{e.preventDefault();if(enabled&&!busy)submit()}}>
 <Field><FieldLabel htmlFor="address">Web address</FieldLabel><Input id="address" placeholder="https://" required type="url" autoComplete="off" spellCheck={false} value={address} onChange={e=>change(e.target.value)}/></Field>
 <DialogFooter><Button type="button" variant="outline" onClick={close}>Cancel</Button><Button disabled={busy||!enabled||!address} type="submit">Open tab</Button></DialogFooter>
 </form></DialogContent></Dialog>
 </>}
 </div>
}
