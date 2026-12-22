import type {Kind} from './api'
import {cn} from '@/lib/utils'

export function AppIcon({app,className}:{app:Kind,className?:string}){
 return <img alt="" data-app={app} width={20} height={20} draggable={false}
  className={cn('size-5 shrink-0 object-contain',app==='KimiCode'&&'rounded-[22%]',className)}
  src={'/apps/'+app+'.png'}/>
}
