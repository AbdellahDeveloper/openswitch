import {useI18n} from '@/i18n'
import { useEffect, useState } from 'react'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { Copy, Minus, Square, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { call, reason } from './api'


export function WindowControls() {
  const {t,translateError}=useI18n()
  const report = (error:unknown) => toast.error(translateError(reason(error)))
  const [maximized, setMaximized] = useState(false)
  useEffect(() => {
    let active = true
    const sync = () => {
      getCurrentWindow().isMaximized().then(value => {
        if (active) setMaximized(value)
      }).catch(report)
    }
    sync()
    window.addEventListener('resize', sync)
    return () => {
      active = false
      window.removeEventListener('resize', sync)
    }
  }, [translateError])

  async function toggle() {
    const current = getCurrentWindow()
    await current.toggleMaximize()
    setMaximized(await current.isMaximized())
  }

  const label = maximized ? t('common.restoreWindow') : t('common.maximizeWindow')
  return (
    <div className="ms-auto flex items-center gap-1" data-tauri-drag-region="false">
      <Button size="icon-sm" variant="ghost" aria-label={t('common.minimizeWindow')} title={t('common.minimize')}
        onClick={() => getCurrentWindow().minimize().catch(report)}>
        <Minus/>
      </Button>
      <Button size="icon-sm" variant="ghost" aria-label={label} title={label}
        onClick={() => toggle().catch(report)}>
        {maximized ? <Copy/> : <Square/>}
      </Button>
      <Button size="icon-sm" variant="ghost" aria-label={t('common.closeToTray')} title={t('common.closeToTray')}
        onClick={() => call('hide').catch(report)}>
        <X/>
      </Button>
    </div>
  )
}
