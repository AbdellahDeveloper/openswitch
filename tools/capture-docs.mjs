import { mkdir } from 'node:fs/promises'
import { chromium } from '@playwright/test'
import { preview } from 'vite'

// Capture the production UI. All desktop requests stay in this disposable browser context.
const media = 'docs/site/media'
await mkdir(media, {recursive:true})
await mkdir('.local/docs-frames', {recursive:true})
const server = await preview({preview:{host:'127.0.0.1', port:4195, strictPort:true}})
const browser = await chromium.launch({channel:'msedge'})
try {
  const page = await browser.newPage({viewport:{width:1180,height:810},deviceScaleFactor:1.5})
  page.setDefaultTimeout(10000)
  await page.addInitScript(() => {
    localStorage.setItem('openswitch.theme','dark')
    const paths = {
      Codex:'Codex\\ChatGPT.exe', Claude:'Claude\\Claude.exe', Chrome:'Google\\Chrome\\Application\\chrome.exe',
      ZCode:'ZCode\\ZCode.exe', KimiCode:'Kimi Code\\Kimi Code.exe', Antigravity:'Antigravity\\Antigravity.exe',
    }
    const hash = '7F6B84C345CD906AF2B12E85A589314878B0A9E61DA59C43F641027EA86B53DC'
    const installed = Object.entries(paths).map(([app,file])=>({app,path:'C:\\Program Files\\'+file}))
    const profiles = [
      ['Codex','Work','#4475ed',true], ['Codex','Personal','#ea783a',true],
      ['Claude','Studio','#a06ada',true], ['Claude','Research','#0e9b82',false],
      ['Chrome','Work','#4475ed',true], ['Chrome','Personal','#ea783a',false],
    ].map(([app,name,color,active],i)=>({
      id:String(i),revision:1,created:i,app,name,color,hash,executable:installed.find(x=>x.app===app).path,
      status:active?'Running':'Stopped',run:active?'run'+i:undefined,route:{kind:'System'},arguments:[],
      path:'C:\\Users\\Demo\\AppData\\Local\\OpenSwitch\\Windows\\Profiles\\'+i,
      browser:app==='Claude'?undefined:String(4+i%2)
    }))
    Object.assign(window,{isTauri:true,__TAURI_INTERNALS__:{
      metadata:{currentWindow:{label:'main'}},transformCallback:()=>1,
      invoke:async(cmd,data)=>{
        if(cmd==='desktop_info')return {version:'0.1.0',cpu:'x86_64',storage:'C:\\Users\\Demo\\AppData\\Local\\OpenSwitch\\Windows'}
        if(cmd!=='api')return 1
        switch(data.action) {
          case 'list': return {profiles:structuredClone(profiles),revision:profiles.length}
          case 'save':
            profiles.push({...data.input,id:'demo',revision:1,created:6,status:'Stopped',path:'C:\\Demo\\Freelance'})
            return 'demo'
          case 'launch':
            Object.assign(profiles.find(p=>p.id===data.input.id),{run:'demo-run',status:'Running'})
            return
          case 'history': return []
          case 'connections': return {items:[]}
          case 'discover': return installed
          case 'inspect': return hash
          case 'usage_review': return {hash,path:'C:\\Program Files\\Codex\\resources\\codex.exe'}
          case 'usage_read': return {windows:[{bucket:'codex',secondary:false,used:18,minutes:300},{bucket:'codex',secondary:true,used:37,minutes:10080}]}
        }
      }
    }})
  })
  const click = name=>page.getByRole('button',{name,exact:true}).first().click()
  const frame = async (number,button)=>{
    if(button) await page.getByRole('button',{name:button,exact:true}).first().hover()
    await page.screenshot({path:'.local/docs-frames/'+number+'.png',animations:'disabled',scale:'css'})
  }
  const shot = async name=>{
    await page.mouse.move(1,1)
    await page.evaluate(()=>document.fonts.ready)
    await page.screenshot({path:media+'/'+name+'.png',animations:'disabled'})
  }
  await page.goto(server.resolvedUrls.local[0])
  await page.getByText('Work',{exact:true}).first().click()
  await click('Monitor usage')
  await click('Approve helper')
  await page.getByText(/82%/).first().waitFor()
  await shot('profiles')
  await click('Applications')
  await page.getByText('Detected',{exact:true}).first().waitFor()
  await shot('apps')
  await frame(1,'Add profile')
  await click('Add profile')
  await frame(2,'Continue')
  await click('Continue')
  await page.getByLabel('Profile name',{exact:true}).fill('Freelance')
  await shot('create')
  await frame(3,'Continue')
  await click('Continue')
  await frame(4,'Continue')
  await click('Continue')
  await frame(5,'Create profile')
  await click('Create profile')
  await frame(6,'Start')
  await click('Start')
  await page.getByText('Profile started',{exact:true}).first().waitFor()
  await frame(7)
  await page.reload()
  await page.getByText('Work',{exact:true}).first().click()
  await click('Open link in Chrome')
  await page.getByLabel('Web address').fill('https://github.com/AbdellahDeveloper/openswitch')
  await shot('chrome')
  await page.keyboard.press('Escape')
  await click('Settings')
  await page.getByRole('switch',{name:'Dark mode',checked:true}).waitFor()
  await shot('settings')
} finally {
  await browser.close()
  server.httpServer.close()
}
