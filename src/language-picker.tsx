import {useState,type CSSProperties} from 'react'
import {Check, ChevronsUpDown, Languages} from 'lucide-react'
import {Button} from './components/ui/button'
import {Dialog, DialogContent, DialogHeader, DialogTitle} from './components/ui/dialog'
import {Field, FieldLabel} from './components/ui/field'
import {Input} from './components/ui/input'
import {ScrollArea} from './components/ui/scroll-area'
import {useI18n} from './i18n'
import languages from './locales/languages.json'

const english = new Intl.DisplayNames('en', {type:'language'})
export function LanguagePicker() {
  const {language, selectLanguage, t} = useI18n()
  const [open, setOpen] = useState(false)
  const [query, search] = useState('')
  const [failed, setFailed] = useState(false)
  const names = new Intl.DisplayNames(language.code, {type:'language'})
  const matches = languages.filter(({code, name}) =>
    [code, name, english.of(code), names.of(code)].some(value =>
      value?.toLowerCase().includes(query.trim().toLowerCase())))
  return <Field orientation="horizontal">
    <FieldLabel htmlFor="language" className="flex-1"><Languages/>{t('common.language')}</FieldLabel>
    <Button id="language" variant="outline" onClick={() => {search(''); setFailed(false); setOpen(true)}}>
      <bdi lang={language.code}>{language.name}</bdi><ChevronsUpDown/>
    </Button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-sm" aria-describedby={undefined}>
        <DialogHeader><DialogTitle>{t('common.chooseLanguage')}</DialogTitle></DialogHeader>
        <Input autoFocus type="search" value={query} onChange={e => search(e.target.value)}
          aria-label={t('common.searchLanguage')} placeholder={t('common.searchLanguage')}/>
        {failed && <p role="alert">{t('common.languageError')}</p>}
        <ScrollArea className="h-[min(48vh,22rem)]" aria-label={t('common.language')} key={query}>
          <div className="flex flex-col gap-1 px-1">
            {!matches.length && <p className="p-2 text-sm">{t('common.noLanguage')}</p>}
            {matches.map(item => <Button key={item.code} variant="ghost" className="justify-start"
              aria-pressed={language.code === item.code}
              onClick={async () => {
                try { await selectLanguage(item); setOpen(false) }
                catch { setFailed(true) }
              }}>
              <bdi lang={item.code} className="font-sans" style={{'--ui-font':`"${item.font}"`} as CSSProperties}>{item.name}</bdi>
              {language.code === item.code && <Check/>}
              <bdi className="ms-auto text-xs text-muted-foreground">{item.code}</bdi>
            </Button>)}
          </div>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  </Field>
}
