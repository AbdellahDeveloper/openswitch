import assert from 'node:assert/strict'
import {existsSync, readFileSync, readdirSync, statSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {dirname,resolve,relative} from 'node:path'
import {languages,read,json,escape,repo as defaultRepo} from './guides.mjs'

const site=resolve('.local/site')
const sitemap=read(site+'/sitemap.xml')
const urls=[...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map(m=>m[1])
const base=urls[0]
const publicSite='https://abdellahdeveloper.github.io/openswitch/'
const repo=process.env.GITHUB_REPOSITORY?'https://github.com/'+process.env.GITHUB_REPOSITORY:defaultRepo
assert.equal(base,(process.env.SITE_URL || publicSite).replace(/\/+$/,'')+'/')
assert.equal(urls.length,languages.length+1)
assert.ok(read(site+'/robots.txt').includes(base+'sitemap.xml'))
const known = new Set(readdirSync(site,{recursive:true}).map(f=>resolve(site,f)))
const titles=new Set()
const descriptions=new Set()
const share=readFileSync(site+'/media/share.png')
assert.deepEqual([share.readUInt32BE(16),share.readUInt32BE(20)],[1200,630])
const digest=file=>createHash('sha256').update(readFileSync(file)).digest('hex')
for(const [source,asset] of [
  ['docs/showcase/Introducing-OpenSwitch.mp4','introducing-openswitch.mp4'],
  ['docs/site/media/trailer-poster.jpg','trailer-poster.jpg'],
  ['docs/site/media/tour.mp4','tour.mp4'],['docs/site/media/tour.webm','tour.webm']
]) assert.equal(digest(site+'/media/'+asset),digest(source),asset)
const vtt=read(site+'/media/introducing-openswitch.vtt')
assert.match(vtt,/^WEBVTT\n\n/)
assert.equal(vtt.match(/ --> /g)?.length,23)
assert.match(vtt,/\[Descending tones\]/)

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
  const schemas=[...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)]
  assert.equal(schemas.length,1)
  const data=JSON.parse(schemas[0][1])
  assert.equal(data.url,base+route)
  assert.ok(data.description)
  assert.ok(!descriptions.has(data.description),'Duplicate description '+route)
  descriptions.add(data.description)
  const description=escape(data.description)
  assert.ok(html.includes(`<meta name="description" content="${description}">`))
  for(const attr of ['property="og:','name="twitter:']){
    for(const [key,value] of Object.entries({title,description,image:base+'media/share.png'}))
      assert.ok(html.includes(`<meta ${attr}${key}" content="${value}">`),route+' '+attr+key)
  }
  assert.ok(html.includes(`property="og:url" content="${data.url}"`))
  assert.ok(html.includes('name="twitter:card" content="summary_large_image"'))
  assert.ok(html.includes('name="robots" content="index,follow,'))
  if(lang){
    for (const {code} of languages) assert.ok(html.includes(`hreflang="${code}" href="${base}guide/${code}/"`))
    assert.ok(html.includes(`hreflang="x-default" href="${base}guide/en/"`))
  }else{
    assert.equal(data['@type'],'SoftwareApplication')
    assert.equal(data.name,'OpenSwitch')
    assert.equal(data.softwareVersion,json('package.json').version)
    assert.equal(data.operatingSystem,'Windows x64')
    assert.equal(data.license,base+'LICENSE.txt')
    assert.match(read(site+'/LICENSE.txt'),/^MIT License/)
    assert.equal(data.sameAs,repo)
    assert.equal(data.downloadUrl,repo+'/releases')
    assert.equal(data.video.length,2)
    assert.equal(data.video[0].name,'Introducing OpenSwitch')
    assert.equal(data.video[0].uploadDate,process.env.TRAILER_UPLOAD_DATE || undefined)
    for(const [i,id,duration,poster,source] of [
      [0,'trailer','PT1M','trailer-poster.jpg','introducing-openswitch.mp4'],
      [1,'tour','PT44S','poster.webp','tour.mp4']
    ]){
      const video=data.video[i]
      assert.equal(video['@type'],'VideoObject')
      assert.ok(video.description)
      assert.equal(video.url,base+'#'+id)
      assert.equal(video.duration,duration)
      assert.equal(video.contentUrl,base+'media/'+source)
      assert.equal(video.thumbnailUrl,base+'media/'+poster)
      assert.ok(html.includes(`poster="media/${poster}"`))
      assert.ok(html.includes(`<source src="media/${source}"`))
    }
    assert.ok(html.includes('src="media/introducing-openswitch.vtt"'))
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
  if(file==='README.md'){
    const intro=md.split('## Install')[0]
    assert.ok(intro.includes(`](docs/site/media/trailer-poster.jpg)](${publicSite}#trailer)`))
    for(const target of ['#trailer','#tour','media/introducing-openswitch.mp4'])
      assert.ok(intro.includes(`(${publicSite}${target})`),target)
    assert.ok(md.includes('](docs/site/media/profiles.png)'))
  }
  for(const [,markdown,html] of md.matchAll(/\]\(([^)]+)\)|(?:src|href)="([^"]+)"/g)){
    const link=markdown??html
    if(link.startsWith('https://') || link.startsWith('#'))continue
    assert.ok(existsSync(resolve(dirname(file),link.split('#')[0])),file+' '+link)
  }
}
for(const path of known) if(statSync(path).isFile()) {
  assert.match(path,/\.(html|css|js|xml|txt|woff2|png|svg|webp|jpg|vtt|mp4|webm)$/i)
  assert.doesNotMatch(relative(site,path),/director|showcase|launch_plan|youtube|audition/i)
}
console.log(`Checked ${titles.size} pages, metadata, language links, both videos, captions, sitemap and README paths.`)
