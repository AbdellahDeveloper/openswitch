import {createRoot} from 'react-dom/client'
import {useEffect,useState} from 'react'
import {invoke,isTauri} from '@tauri-apps/api/core'
import {TooltipProvider} from '@/components/ui/tooltip'
import {Card,CardHeader,CardTitle,CardDescription,CardContent,CardFooter} from '@/components/ui/card'
import {Badge} from '@/components/ui/badge'
import {Button} from '@/components/ui/button'
import {Spinner} from '@/components/ui/spinner'
import {RotateCw} from 'lucide-react'
import './styles.css'

export type SystemInfo={version:string;cpu:string;storage:string}

export function About({info}:{info:SystemInfo}){
 return <Card className="w-full max-w-lg">
   <CardHeader>
    <div className="flex items-center gap-3 mb-3"><img src="/mark.svg" alt="" className="size-10"/><CardTitle>OpenSwitch</CardTitle><Badge variant="secondary">{info.version}</Badge></div>
    <CardDescription>Desktop application profiles for Windows</CardDescription>
   </CardHeader>
   <CardContent><dl className="grid grid-cols-[auto_1fr] gap-4 text-sm">
     <dt className="text-muted-foreground">Architecture</dt><dd>{info.cpu}</dd>
     <dt className="text-muted-foreground">Local storage</dt><dd className="break-all">{info.storage}</dd>
   </dl></CardContent>
   <CardFooter><Badge variant="outline">Tauri · Rust</Badge></CardFooter>
 </Card>
}
function App(){
 const [info,setInfo]=useState<SystemInfo>()
 const [error,setError]=useState('')
 useEffect(()=>{ if(!isTauri()){setError('Open the Windows app to access local profiles.');return}
 invoke<SystemInfo>('desktop_info').then(setInfo).catch(e=>setError(String(e))) },[])
 return <main className="grid min-h-screen place-items-center bg-muted/40 p-6">
 {error?<Card><CardHeader><CardTitle>OpenSwitch</CardTitle><CardDescription role="alert">{error}</CardDescription></CardHeader>
 <CardFooter><Button variant="outline" onClick={()=>location.reload()}><RotateCw data-icon="inline-start"/>Retry</Button></CardFooter></Card>:info?<About info={info}/>:<Spinner/>}
 </main>
}
createRoot(document.getElementById('root')!).render(<TooltipProvider><App/></TooltipProvider>)
