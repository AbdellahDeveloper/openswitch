import {readdirSync, readFileSync} from 'node:fs'
import {join} from 'node:path'
import languages from '../src/locales/languages.json'

const root = join(import.meta.dir, '../src/locales')
const complete = process.argv.includes('--complete')
const codes = languages.map(lang => lang.code)
const folders = readdirSync(root, {withFileTypes:true}).filter(item => item.isDirectory()).map(item => item.name)
const files = (code:string) => readdirSync(join(root, code)).filter(name => name.endsWith('.json'))
const read = (code:string, file:string):Record<string,string> =>
  JSON.parse(readFileSync(join(root, code, file), 'utf8'))
const tokens = (text:string) => (text.match(/\{[^{}]*\}/g) ?? []).sort().join()
function identical(a:string[], b:string[], path:string) {
  if (a.sort().join() !== b.sort().join()) throw Error(`Mismatched entries in ${path}`)
}
identical(folders, codes, 'languages.json')
const reference = new Map(files('en').map(file => [file, read('en', file)]))
let missing = 0
for (const code of codes) {
  identical(files(code), [...reference.keys()], code)
  for (const [file, source] of reference) {
    const values = read(code, file)
    identical(Object.keys(values), Object.keys(source), code+'/'+file)
    for (const [key, original] of Object.entries(source)) {
      const value = values[key]
      const path = `${code}/${file}#${key}`
      if (typeof value !== 'string') throw Error('Expected a string at '+path)
      if (!value.trim()) {
        if (code === 'en' || complete) throw Error('Missing translation at '+path)
        missing++
      } else if (tokens(value) !== tokens(original)) {
        throw Error('Placeholder mismatch at '+path)
      }
    }
  }
}
const total = [...reference.values()].reduce((sum, data) => sum + Object.keys(data).length, 0)
console.log(`Checked ${codes.length} locales × ${reference.size} files, ${total} keys per locale. ${missing} empty translations.`)
