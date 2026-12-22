import { useEffect, useState } from 'react'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { Copy, Minus, Square, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { call, reason } from './api'

function report(error: unknown) {
  toast.error(reason(error))
}

export function WindowControls() {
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
  }, [])

  async function toggle() {
    const current = getCurrentWindow()
    await current.toggleMaximize()
    setMaximized(await current.isMaximized())
  }

  const label = maximized ? 'Restore window' : 'Maximize window'
  return (
    <div className="ml-auto flex items-center gap-1" data-tauri-drag-region="false">
      <Button size="icon-sm" variant="ghost" aria-label="Minimize window" title="Minimize"
        onClick={() => getCurrentWindow().minimize().catch(report)}>
        <Minus/>
      </Button>
      <Button size="icon-sm" variant="ghost" aria-label={label} title={label}
        onClick={() => toggle().catch(report)}>
        {maximized ? <Copy/> : <Square/>}
      </Button>
      <Button size="icon-sm" variant="ghost" aria-label="Close to tray" title="Close to tray"
        onClick={() => call('hide').catch(report)}>
        <X/>
      </Button>
    </div>
  )
}
