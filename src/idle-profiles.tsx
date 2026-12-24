import {Play,ShieldCheck,UserRound} from 'lucide-react'
import {Empty,EmptyContent,EmptyHeader,EmptyMedia,EmptyTitle} from '@/components/ui/empty'
import {Button} from '@/components/ui/button'
import {AppIcon} from './app-icon'
import {appName,type Profile} from './api'
import {useI18n} from './i18n'

type Props={recent?:Profile,review:boolean,disabled:boolean,open:(profile:Profile)=>void}
export function IdleProfiles({recent,review,disabled,open}:Props){
 const {t}=useI18n()
 return <Empty className="gap-4 md:py-6">
   <EmptyHeader>
     <EmptyMedia aria-hidden="true">
       <svg viewBox="0 0 168 96" width="168" height="96" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
         {[-1,1].map(side=>
           <g key={side} transform={`translate(${84+side*43} 59) rotate(${side*14})`} className="text-muted-foreground">
             <rect x="-25" y="-25" width="50" height="50" rx="12" className="fill-muted stroke-border"/>
             <UserRound x="-12" y="-12" size={24} strokeWidth={1.5}/>
           </g>
         )}
         <rect x="52" y="21" width="64" height="64" rx="16" className="fill-background stroke-input" strokeWidth="1.5"/>
         <g strokeWidth="2">
           <circle cx="84" cy="47" r="11"/>
           <path d="M77.5 47q2 2.5 4 0m5 0q2 2.5 4 0" strokeWidth="1.5"/>
           <path d="M67 71c1-6 7-9 17-9s16 3 17 9"/>
           <path d="M111 13h6l-6 6h6m6-16h9l-9 9h9"/>
         </g>
         <path d="M35 12q0 6 6 6-6 0-6 6 0-6-6-6 6 0 6-6Z" className="fill-muted-foreground stroke-none"/>
         <circle cx="9" cy="32" r="1.5" className="fill-muted-foreground stroke-none"/>
         <circle cx="161" cy="46" r="2" className="fill-muted-foreground stroke-none"/>
       </svg>
     </EmptyMedia>
     <EmptyTitle>{t('workspace.noneRunning')}</EmptyTitle>
   </EmptyHeader>
   {recent&&<EmptyContent>
     <Button variant="outline" className="h-auto w-full gap-3 px-4 py-3" disabled={disabled} onClick={()=>open(recent)}>
       <AppIcon app={recent.app} className="size-8"/>
       <span className="flex min-w-0 flex-1 flex-col items-start gap-0.5 text-start">
         <span className="text-xs font-normal whitespace-normal text-muted-foreground">{t('workspace.lastOpened')} · {appName[recent.app]}</span>
         <bdi className="max-w-full truncate" title={recent.name}>{recent.name}</bdi>
       </span>
       {review?<ShieldCheck/>:<Play/>}
       {review?t('workspace.review'):t('common.start')}
     </Button>
   </EmptyContent>}
 </Empty>
}
