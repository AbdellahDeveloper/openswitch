import {chromium} from '@playwright/test'
import {preview} from 'vite'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {languages} from '../guides.mjs'

// The webview is the production frontend. Only the desktop IPC is replaced.
const folder='.local/tour/'
mkdirSync(folder,{recursive:true})
const server=await preview({preview:{host:'127.0.0.1',port:4195,strictPort:true}})
const browser=await chromium.launch({channel:'chrome'})
const running=new Set()
const page=await browser.newPage({viewport:{width:1180,height:760},deviceScaleFactor:1.5})
page.setDefaultTimeout(12000)
await page.exposeFunction('demoLaunch',name=>running.add(name).size)
await page.exposeFunction('demoStop',name=>running.delete(name))
await page.addInitScript(()=>{
  const apps=['Codex','Claude','Chrome','ZCode','KimiCode','Antigravity']
  const names=['Codex\\ChatGPT','Claude\\Claude','Google\\Chrome\\Application\\chrome','ZCode\\ZCode','Kimi Code\\Kimi Code','Antigravity\\Antigravity']
  const installed=apps.map((app,i)=>({app,path:'C:\\Program Files\\'+names[i]+'.exe'}))
  const hash='7F6B84C345CD906AF2B12E85A589314878B0A9E61DA59C43F641027EA86B53DC'
  const profiles=['Personal','Research'].map((name,i)=>({
    id:String(i),name,app:'Codex',status:'Stopped',arguments:[],revision:1,created:i,
    color:['#6b97fa','#32cba2'][i],hash,executable:installed[0].path,
    path:'C:\\Demo\\'+name,route:{kind:'System'}
  }))
  let revision=1
  Object.assign(window,{isTauri:true,__TAURI_INTERNALS__:{
    metadata:{currentWindow:{label:'main'}},transformCallback:()=>1,
    invoke:async(cmd,data)=>{
      if(cmd==='desktop_info')return {version:'0.1.0',cpu:'x86_64',storage:'C:\\Demo'}
      if(cmd!=='api')return 1
      const {action,input}=data
      const profile=profiles.find(p=>p.id===input.id)
      switch(action){
        case 'list': return {profiles:structuredClone(profiles),revision}
        case 'discover': return installed
        case 'history':return []
        case 'connections':return {items:[]}
        case 'inspect':return hash
        case 'environment':return ''
        case 'save':
          if(profile)Object.assign(profile,input,{revision:++revision})
          else profiles.push({...input,id:'2',created:2,path:'C:\\Demo\\Work',revision:++revision,status:'Stopped'})
          return '2'
        case 'launch':
          await window.demoLaunch(profile.name)
          Object.assign(profile,{run:'run'+ ++revision,status:'Running'})
          return
        case 'stop':
          await window.demoStop(profile.name)
          Object.assign(profile,{run:undefined,status:'Stopped'})
          revision++
          return
      }
    }
  }})
})
const button=name=>page.getByRole('button',{name,exact:true}).first()
const input=page.locator('#name')
const frames=[]
async function shot(t,loc,kind='click'){
  const id=frames.length
  if(loc) await loc.hover()
  const box=loc&&await loc.boundingBox()
  const pointer=box?[box.x+box.width*.54,box.y+box.height*.53]:null
  const path=folder+id+'.png'
  await page.screenshot({path,animations:'disabled',caret:'hide'})
  frames.push({t,id,pointer,kind})
  if(loc&&kind==='click')await loc.click()
  if(id%10===0)console.log(t,id)
}
async function type(t,name){
  await input.fill('')
  for(let i=0;i<name.length;i++){
    await input.pressSequentially(name[i])
    await shot(t+i*.087)
  }
}
try{
  await page.goto(server.resolvedUrls.local[0])
  await button('Applications').click()
  await page.getByText('Detected',{exact:true}).first().waitFor()
  await page.evaluate(()=>document.fonts.ready)
  await page.addStyleTag({content:'[data-sonner-toaster]{display:none!important}'})
  await shot(0)
  await shot(2.7,page.getByRole('button',{name:'Add profile'}).first())
  await shot(2.73)
  await shot(4.05,button('Continue'))
  await shot(4.09)
  await page.locator('input[type=color]').fill('#ff804b')
  await shot(4.6,input,'hover')
  await type(4.75,'Work')
  await shot(6.15,button('Continue'))
  await shot(6.19)
  await shot(7.28,button('Continue'))
  await shot(7.32)
  await shot(8.65,button('Create profile'))
  await page.locator('#profiles-Codex').getByText('Work',{exact:true}).waitFor()
  const row=page.locator('#profiles-Codex>div').nth(2)
  const action=(r,name)=>r.getByRole('button',{name,exact:true})
  await action(row,'Start').hover()
  await shot(8.69)
  await shot(10.03,action(row,'Start'))
  await action(row,'Stop').waitFor()
  await shot(10.14)
  await shot(13.22,action(row,'Stop'))
  await shot(13.26)
  await shot(14.04,page.getByRole('dialog').getByRole('button',{name:'Stop',exact:true}))
  await button('Edit').hover()
  await shot(14.08)
  await shot(14.85,button('Edit'))
  await input.waitFor()
  await shot(14.89)
  await shot(15.45,input)
  await type(15.55,'Studio')
  await shot(16.95,button('Save & Launch'))
  await action(row,'Stop').waitFor()
  await shot(17.05)
  for(const i of [0,1]) {
    const r=page.locator('#profiles-Codex>div').nth(i)
    await shot(18.4+i*.95,action(r,'Start'))
    await action(r,'Stop').waitFor()
    await shot(18.5+i*.95)
  }
  if(running.size!==3)throw Error('Missing profile')
  await page.getByText('3 running',{exact:true}).waitFor()
  await shot(23.9,button('Settings'))
  await shot(23.94)
  await shot(25.05,page.locator('#language'))
  await page.getByRole('dialog').waitFor()
  await shot(25.1)
  const search=page.getByRole('searchbox')
  await shot(25.48,search)
  for(const [i,letter] of [...'Japanese'].entries()){
    await search.pressSequentially(letter)
    await shot(25.6+i*.095)
  }
  const option=code=>page.locator('button[aria-pressed] bdi[lang="'+code+'"]')
  await shot(26.78,option('ja'))
  for(const [i,code] of ['ja','fr','ar','de'].entries()){
    if(i){
      await page.locator('#language').evaluate(el=>el.click())
      await option(code).evaluate(el=>el.click())
    }
    await page.locator('html[lang="'+code+'"]').waitFor()
    await page.getByRole('dialog').waitFor({state:'hidden'})
    await shot(26.84+i*1.04)
  }
  for(let i=0;i<languages.length;i++){
    const {code}=languages[(i+1)%languages.length]
    await page.locator('#language').evaluate(el=>el.click())
    await option(code).evaluate(el=>el.click())
    await page.locator('html[lang="'+code+'"]').waitFor()
    await page.getByRole('dialog').waitFor({state:'hidden'})
    await shot(31+Math.floor(i*90/languages.length)/30)
  }
  await shot(34.34,button('Overview'))
  await page.getByText('Running profiles',{exact:true}).waitFor()
  await shot(34.38)
  writeFileSync(folder+'timeline.json',JSON.stringify(frames,null,2))
} catch(e){
  console.error((await page.locator('body').innerText()).slice(-900))
  throw e
} finally {
  await browser.close()
  server.httpServer.close()
}
