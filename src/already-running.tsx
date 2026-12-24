import {useEffect, useState} from 'react'
import {X} from 'lucide-react'
import {Button} from '@/components/ui/button'
import {Spinner} from '@/components/ui/spinner'
import {call, reason} from './api'
import {useI18n} from './i18n'

export type BusyWorkspace = {busy:true, owner:string|null}

export function AlreadyRunning({owner}:BusyWorkspace) {
  const {t,translateError} = useI18n()
  const [waiting,setWaiting] = useState(false)
  const [error,setError] = useState('')

  function close() {
    call('close_window').catch(e => setError(reason(e)))
  }
  useEffect(() => {
    function escape(e:KeyboardEvent) {
      if (e.key === 'Escape') close()
    }
    window.addEventListener('keydown',escape)
    return () => window.removeEventListener('keydown',escape)
  }, [])

  useEffect(() => {
    if (!waiting) return
    const timer = setTimeout(() => {
      setWaiting(false)
      setError(t('errors.storeBusy'))
    }, 15000)
    return () => clearTimeout(timer)
  }, [waiting,t])

  async function quitOther() {
    setError('')
    setWaiting(true)
    try {
      if (await call<boolean>('quit_other',{owner})) return
      setError(t('errors.storeBusy'))
    } catch (e) {
      setError(reason(e))
    }
    setWaiting(false)
  }

  return <main className="flex h-screen flex-col border bg-background" aria-labelledby="running-title">
    <header className="flex shrink-0 justify-end p-2" data-tauri-drag-region>
      <Button size="icon-sm" variant="ghost" aria-label={t('common.close')} onClick={close}><X/></Button>
    </header>
    <section className="flex min-h-0 flex-1 flex-col items-center overflow-auto px-7 pb-2 text-center">
      <img src="/mark.svg" alt="" draggable={false} className="size-12 shrink-0 rounded-xl border"/>
      <h1 className="mt-4 text-xl font-semibold tracking-tight" id="running-title">{t('workspace.alreadyRunning')}</h1>
      {error
        ? <p role="alert" className="mt-2 text-sm text-muted-foreground">{translateError(error)}</p>
        : <p className="mt-2 max-w-sm text-sm text-muted-foreground">{t('workspace.otherWarning')}</p>}
    </section>
    <footer className="flex shrink-0 items-center justify-end gap-2 border-t bg-muted/40 px-5 py-4">
      <Button variant="outline" disabled={waiting} className="h-auto min-h-9 shrink whitespace-normal" onClick={quitOther}>
        {waiting && <Spinner/>}{waiting ? t('workspace.working') : t('workspace.quitOther')}
      </Button>
      <Button className="h-auto min-h-9 shrink whitespace-normal" onClick={close}>{t('workspace.closeThis')}</Button>
    </footer>
  </main>
}
