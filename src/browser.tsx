import {useI18n} from '@/i18n'
import {useState} from 'react'
import {ExternalLink,Link2} from 'lucide-react'
import {toast} from 'sonner'
import {Button} from '@/components/ui/button'
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription,DialogFooter} from '@/components/ui/dialog'
import {Field,FieldLabel} from '@/components/ui/field'
import {Input} from '@/components/ui/input'
import {call,reason,running,type Profile} from './api'

export function BrowserPair({profile,profiles,select}:{profile:Profile,profiles:Profile[],select:(id:string)=>void}){
 const {t,translateError}=useI18n()
 const [open,show]=useState(false),[address,change]=useState(''),[busy,work]=useState(false)
 const target=profiles.find(p=>p.id===profile.browser)
 const enabled=target&&running(profile)&&running(target)
 const close=()=>{show(false);change('')}
 async function submit(){
  work(true)
  try{
   await call('open_link',{id:profile.id,run:profile.run,url:address})
   close()
   toast.success(t('browser.accepted'))
  }catch(e){toast.error(translateError(reason(e)))}finally{work(false)}
 }
 return <div className="flex flex-col gap-2 text-xs">
 <span className="text-muted-foreground">{t('browser.pairing')}</span>
 {target&&target.id!==profile.id&&<button type="button" className="flex items-center gap-2 text-start text-sm hover:underline" onClick={()=>select(target.id)}><Link2 className="size-4"/>Chrome · {target.name} · {t(`common.${target.status}`)}</button>}
 {profile.linkError&&<span role="status">{translateError(profile.linkError)}</span>}
 {!target?<span className="text-muted-foreground">{t('browser.match')}</span>:<>
 <Button size="sm" variant="outline" disabled={!enabled} onClick={()=>show(true)}><ExternalLink data-icon="inline-start"/>{t('browser.open')}</Button>
 {!enabled&&<span className="text-muted-foreground">{t('browser.start')}</span>}
 <Dialog open={open} onOpenChange={v=>v?show(true):close()}><DialogContent>
 <DialogHeader><DialogTitle>{t('browser.newTab')}</DialogTitle><DialogDescription>Chrome · {target.name}. {t('browser.privacy')}</DialogDescription></DialogHeader>
 <form className="flex flex-col gap-5" onSubmit={e=>{e.preventDefault();if(enabled&&!busy)submit()}}>
 <Field><FieldLabel htmlFor="address">{t('browser.address')}</FieldLabel><Input id="address" placeholder="https://" required type="url" dir="ltr" autoComplete="off" spellCheck={false} value={address} onChange={e=>change(e.target.value)}/></Field>
 <DialogFooter><Button type="button" variant="outline" onClick={close}>{t('common.cancel')}</Button><Button disabled={busy||!enabled||!address} type="submit">{t('browser.openTab')}</Button></DialogFooter>
 </form></DialogContent></Dialog>
 </>}
 </div>
}
