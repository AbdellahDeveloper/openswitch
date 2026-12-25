import assert from 'node:assert/strict'
import {existsSync, readdirSync, statSync} from 'node:fs'
import {dirname,resolve,relative} from 'node:path'
import {languages,read} from './guides.mjs'

const site=resolve('.local/site')
const sitemap=read(site+'/sitemap.xml')
const urls=[...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map(m=>m[1])
const base=urls[0]
assert.equal(urls.length,languages.length+1)
assert.ok(read(site+'/robots.txt').includes(base+'sitemap.xml'))
const known = new Set(readdirSync(site,{recursive:true}).map(f=>resolve(site,f)))
const titles=new Set()

for(const lang of [null,...languages]){
  const route=lang?'guide/'+lang.code+'/':''
  const file=resolve(site,route,'index.html')
  const html=read(file)
  assert.ok(urls.includes(base+route))
  assert.ok(html.includes(`<link rel="canonical" href="${base}${route}">`),file)
  assert.ok(html.includes(`<html lang="${lang?.code??'en'}" dir="${lang?.dir??'ltr'}">`))
  assert.equal((html.match(/<h1>/g)??[]).length,1)
  assert.doesNotMatch(html,/\{\{|\bundefined\b/)
  const title=html.match(/<title>(.+?)<\/title>/)[1]
  assert.ok(!titles.has(title),'Duplicate title '+title)
  titles.add(title)
  const data=JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1])
  assert.equal(data.url,base+route)
  assert.ok(data.description)
  if(lang){
    for (const {code} of languages) assert.ok(html.includes(`hreflang="${code}" href="${base}guide/${code}/"`))
  }
  for (const [,link] of html.matchAll(/(?:src|href|poster)="([^"]+)"/g)){
    if(link.startsWith('https://'))continue
    const [target,id]=link.split('#')
    const path=target?resolve(dirname(file),target,target.endsWith('/')?'index.html':''):file
    assert.ok(known.has(path),`Missing ${link} in ${relative(site,file)}`)
    if(id) assert.ok(read(path).includes(`id="${id}"`),link)
  }
}
for(const file of ['README.md',...languages.map(l=>'docs/readme/README.'+l.code+'.md')]){
  const md=read(file)
  for(const [,markdown,html] of md.matchAll(/\]\(([^)]+)\)|(?:src|href)="([^"]+)"/g)){
    const link=markdown??html
    if(link.startsWith('https://') || link.startsWith('#'))continue
    assert.ok(existsSync(resolve(dirname(file),link.split('#')[0])),file+' '+link)
  }
}
for(const path of known) if(statSync(path).isFile()) {
  assert.match(path,/\.(html|css|js|xml|txt|woff2|png|svg|webp|mp4|webm)$/i)
}
console.log(`Checked ${titles.size} pages, language links, structured data, sitemap and README paths.`)
