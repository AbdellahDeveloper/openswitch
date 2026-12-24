/// <reference types="vite/client" />
import {createContext, useContext, useLayoutEffect, useMemo, useRef, useState, type ReactNode} from 'react'
import {Direction} from 'radix-ui'
import languages from './locales/languages.json'
import common from './locales/en/common.json'
import workspace from './locales/en/workspace.json'
import settings from './locales/en/settings.json'
import editor from './locales/en/editor.json'
import browser from './locales/en/browser.json'
import network from './locales/en/network.json'
import usage from './locales/en/usage.json'
import errors from './locales/en/errors.json'

const english = {common, workspace, settings, editor, browser, network, usage, errors}
type Section = keyof typeof english
type Key = {[S in Section]: `${S}.${keyof typeof english[S] & string}`}[Section]
type Catalog = Partial<Record<Section, Record<string, string>>>
type Params = Record<string, string | number>
type Language = typeof languages[number]
const storageKey = 'openswitch.language'
const files = import.meta.glob<Record<string, string>>(['./locales/*/*.json', '!./locales/en/*.json'], {import:'default'})
const sections = Object.keys(english) as Section[]

async function loadCatalog(code: string): Promise<Catalog> {
  if (code === 'en') return english
  const entries = await Promise.all(sections.map(async section => {
    const load = files[`./locales/${code}/${section}.json`]
    return [section, await load?.()]
  }))
  return Object.fromEntries(entries)
}

function translator(catalog: Catalog) {
  const fallback: Catalog = english
  function t(key: Key, params: Params = {}) {
    const [group, id] = key.split('.')
    const section = group as Section
    const value = catalog[section]?.[id]
    const message = value?.trim() ? value : fallback[section]![id]
    return message.replace(/\{(\w+)\}/g, (token, name) => Object.hasOwn(params, name) ? String(params[name]) : token)
  }

  // Native errors can contain OS details. Translate only recognized messages.
  function translateError(message: string) {
    if (message === 'Restart required') return t('common.restartRequired')
    if (message === 'Profile stopped') return t('workspace.profileStopped')
    if (message === 'Stopped') return t('common.Stopped')
    const id = errorKeys.get(message)
    if (id) return t(`errors.${id}`)
    for (const {key, pattern} of variableErrors) {
      const match = pattern.exec(message)
      if (match?.groups) return t(`errors.${key}`, match.groups)
    }
    return message
  }
  return {t, translateError}
}

const errorKeys = new Map((Object.keys(errors) as (keyof typeof errors)[]).map(k => [errors[k], k]))
const variableErrors = [
  {key:'invalidKeyOnLine', pattern:/^Invalid, reserved or duplicate key on line (?<line>\d+)$/},
  {key:'expectedKEYVALUEOnLine', pattern:/^Expected KEY=VALUE on line (?<line>\d+)$/},
  {key:'chromeHandoffFailed', pattern:/^Chrome handoff failed \(code (?<code>[^)]+)\)$/},
  {key:'cleanupFailed', pattern:/^Record removed\. Data cleanup failed: (?<error>.+)$/s},
  {key:'cannotOpenTheProfilesFolder', pattern:/^Cannot open the profiles folder (?<path>.+)\. Check that you have write access\. \((?<error>.+)\)$/s},
] as const

type LanguageContext = ReturnType<typeof translator> & {
  language: Language
  dir: 'ltr' | 'rtl'
  selectLanguage: (language: Language) => Promise<void>
}
const Context = createContext<LanguageContext | null>(null)
export function useI18n() {
  const value = useContext(Context)
  if (!value) throw new Error('Missing language provider')
  return value
}

export function LanguageProvider({children}: {children: ReactNode}) {
  const [current, setCurrent] = useState({language:languages.find(l => l.code === 'en')!, catalog:english as Catalog})
  const {language, catalog} = current
  const messages = useMemo(() => translator(catalog), [catalog])
  const dir = language.dir === 'rtl' ? 'rtl' : 'ltr'
  const request = useRef(0)
  async function selectLanguage(next: Language) {
    const id = ++request.current
    const catalog = await loadCatalog(next.code)
    if (id !== request.current) return
    localStorage.setItem(storageKey, next.code)
    setCurrent({language:next, catalog})
  }
  useLayoutEffect(() => {
    const saved = languages.find(l => l.code === localStorage.getItem(storageKey))
    if (saved && saved.code !== 'en') void selectLanguage(saved).catch(() => localStorage.removeItem(storageKey))
  }, [])
  useLayoutEffect(() => {
    const root = document.documentElement
    root.lang = language.code
    root.dir = dir
    root.style.setProperty('--ui-font', `"${language.font}"`)
  }, [language, dir])
  return <Context.Provider value={{...messages, language, dir, selectLanguage}}>
    <Direction.Provider dir={dir}>{children}</Direction.Provider>
  </Context.Provider>
}
