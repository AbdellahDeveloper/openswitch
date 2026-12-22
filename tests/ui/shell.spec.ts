import {expect,test,type Page} from '@playwright/test'
async function desktop(page:Page,locked=false){
 await page.addInitScript(locked=>{
 let profiles:any[]=[],readings=0,custom:string|undefined
 Object.assign(window,{isTauri:true,__TAURI_INTERNALS__:{metadata:{currentWindow:{label:'main'}},
 transformCallback:()=>1,invoke:async(cmd:string,data:any)=>{
 if(cmd==='desktop_info')return {version:'0.1.0',cpu:'x86_64',storage:'<b>test</b>'}
 if(cmd==='plugin:window|toggle_maximize')(window as any).maximized=!(window as any).maximized
 if(cmd==='plugin:window|is_maximized')return !!(window as any).maximized
 if(cmd==='plugin:window|minimize')(window as any).minimized=true
 if(cmd!=='api')return 1
 const {action,input}=data
 if(action==='hide')(window as any).hiddenToTray=true
 if(action==='open_repository'){(window as any).repository=input;return}
 if(action==='connections')return {items:[],custom}
 if(action==='pick')return 'D:\\Network\\xray.exe'
 if(action==='xray'){custom=input.path;return}
 if(action==='list'&&locked&&!(window as any).released)throw 'Another copy of OpenSwitch is using these profiles. Open it from the system tray.'
 if(action==='list')return {profiles,revision:1}
 if(action==='discover')return [{app:'Chrome',path:'D:\\Foo\\Chrome.exe'},{app:'Codex',path:'D:\\Foo\\ChatGPT.exe'}]
 if(action==='usage_review')return {hash:'D'.repeat(64),path:'D:\\Foo\\resources\\codex.exe'}
 if(action==='usage_read')return {windows:[{bucket:'codex',secondary:false,used:readings++%2?4:40,minutes:300}]}
 if(action==='inspect')return 'C'.repeat(64)
 if(action==='environment')return ''
 if(action==='save'){const id=input.id??'abc';profiles=[{...input,id,browser:input.app==='Chrome'?id:null,revision:1,path:'D:\\test',created:1,status:'Stopped'}];return id}
 if(action==='launch'||action==='stop'){profiles[0].status=action==='launch'?'Running':'Stopped';profiles[0].run=action==='launch'?'r1':undefined}
 if(action==='delete'){if(input.erase)throw new Error('unexpected data wipe');profiles=[]}
 if(action==='history')return [{id:'abc',action:'created',at:123456}]
 }
 }})
 },locked)
 await page.goto('/')
}
test('declines access without desktop IPC',async({page})=>{
 await page.goto('/')
 await expect(page.getByRole('alert')).toContainText('Windows app')
 await page.getByRole('button',{name:'Retry'}).click()
 await expect(page.getByRole('alert')).toBeVisible()
})
test('renders desktop metadata without injecting markup',async({page})=>{
 await desktop(page)
 await page.getByRole('button',{name:'Settings',exact:true}).click()
 await expect(page.getByText('<b>test</b>')).toHaveCount(0)
 await page.getByRole('button',{name:'About us'}).click()
 await expect(page.getByRole('dialog')).toContainText('Abdellah El Idrissi')
 await expect(page.getByRole('dialog')).toContainText('Version 0.1.0')
 await expect(page.getByText('<b>test</b>')).toBeVisible()
 await page.screenshot({path:'.local/about.png',animations:'disabled'})
 await page.keyboard.press('Escape')
 await page.getByRole('button',{name:/GitHub Repository/}).click()
 await expect.poll(()=>page.evaluate(()=>(window as any).repository)).toEqual({})
 await expect(page.locator('b')).toHaveCount(0)
})
test('create, filter, launch, stop and remove while retaining files',async({page})=>{
 await desktop(page)
 const button=(name:string)=>page.getByRole('button',{name,exact:true})
 await expect(page.getByText('Create your first profile')).toBeVisible()
 await page.screenshot({path:'.local/empty.png'})
 await button('New profile').click()
 await button('Continue').click()
 await page.getByLabel('Profile name').fill('Studio')
 await page.getByLabel('Environment variables').fill('TOKEN=sentinel')
 await button('Continue').click()
 await button('Continue').click()
 await expect(page.getByRole('dialog')).not.toContainText('sentinel')
 await button('Create profile').click()
 await expect(button('Start')).toBeEnabled()
 const inspector=page.getByRole('region',{name:'Selected profile'})
 const toggle=button('Additional info')
 await expect(toggle).toHaveAttribute('aria-expanded','false')
 await expect(inspector.getByText('Application file')).not.toBeVisible()
 expect((await inspector.boundingBox())!.width).toBeGreaterThan(350)
 await expect(inspector.locator('img[data-app="Chrome"]')).toBeVisible()
 await page.screenshot({path:'.local/profiles.png',animations:'disabled'})
 await toggle.click()
 await expect(toggle).toHaveAttribute('aria-expanded','true')
 await expect(button('Check external IP')).toBeVisible()
 await expect(inspector.getByText('Data folder')).toBeVisible()
 await toggle.click()
 await page.getByLabel('Search profiles').fill('no match')
 await button('Clear filters').click()
 await button('Start').click()
 await expect(button('Stop')).toBeVisible()
 await expect(button('Edit')).toBeDisabled()
 await button('Open link in Chrome').click()
 await page.getByLabel('Web address').fill('https://example.test/test')
 await button('Open tab').click()
 await expect(page.getByRole('dialog')).toHaveCount(0)
 await button('Stop').click()
 await page.getByRole('dialog').getByRole('button',{name:'Stop'}).click()
 await expect(button('Start')).toBeVisible()
 await button('Actions for Studio').first().click()
 await page.getByRole('menuitem',{name:'Delete profile'}).click()
 await expect(page.getByRole('checkbox')).not.toBeChecked()
 await page.getByRole('dialog').getByRole('button',{name:'Delete'}).click()
 await expect(page.getByText('Create your first profile')).toBeVisible()
})
test('six adapters and narrow screens',async({page})=>{
 await page.setViewportSize({width:890,height:620})
 await desktop(page)
 await page.getByRole('button',{name:'Applications',exact:true}).click()
 await expect(page.getByRole('button',{name:'Add profile'})).toHaveCount(6)
 await expect(page.getByText('Google Chrome')).toBeVisible()
 const logos=page.locator('img[data-app]')
 await expect(logos).toHaveCount(6)
 await expect.poll(()=>logos.evaluateAll(nodes=>nodes.filter(img=>(img as HTMLImageElement).naturalWidth>=64).length)).toBe(6)
 await page.screenshot({path:'.local/applications.png',animations:'disabled'})
 expect(await page.evaluate(()=>document.body.scrollWidth)).toBe(890)
})
test('review proxy address, persist selection and refresh the approved file',async({page})=>{
 await desktop(page)
 const button=(name:string)=>page.getByRole('button',{name,exact:true})
 await button('New profile').click()
 await button('Continue').click()
 await button('Continue').click()
 await page.getByLabel('Network route').click()
 await page.getByRole('option',{name:/SOCKS5/}).click()
 await page.getByLabel('Proxy address').fill('socks5://localhost:1080')
 await button('Continue').click()
 await expect(page.getByRole('dialog')).toContainText('socks5://localhost:1080')
 await button('Create profile').click()
 await expect(page.getByText('Proxy',{exact:true})).toBeVisible()
 await button('Refresh').click()
 await expect(button('Start')).toBeEnabled()
})
test('approve the helper, show remaining limits, report a reset and disable monitoring',async({page})=>{
 await desktop(page)
 const button=(name:string)=>page.getByRole('button',{name,exact:true})
 await button('New profile').click()
 await page.getByLabel('Application',{exact:true}).click()
 await page.getByRole('option',{name:'Codex',exact:true}).click()
 await button('Continue').click()
 await button('Continue').click()
 await button('Continue').click()
 await button('Create profile').click()
 await button('Start').click()
 await button('Monitor usage').click()
 await expect(page.getByRole('dialog')).toContainText('codex.exe')
 await button('Approve helper').click()
 await expect(page.getByText('60%',{exact:true})).toBeVisible()
 await button('Check usage').click()
 await expect(page.getByText('96%',{exact:true})).toBeVisible()
 await button('Dismiss').click()
 await button('Disable').click()
 await expect(button('Monitor usage')).toBeVisible()
 await button('Settings').click()
 await page.getByLabel('Do not disturb').check()
 await expect(page.getByLabel('Do not disturb')).toBeChecked()
 await button('Profiles').click()
 await button('Monitor usage').click()
 await button('Approve helper').click()
 await expect(page.getByText('60%',{exact:true})).toBeVisible()
 await button('Check usage').click()
 await expect(page.getByText('96%',{exact:true})).toBeVisible()
 await expect(button('Dismiss')).toHaveCount(0)
 await page.reload()
 await button('Settings').click()
 await expect(page.getByLabel('Do not disturb')).toBeChecked()
})

test('dark by default, opaque alert hints, remembered theme and workspace shortcut',async({page})=>{
 await desktop(page)
 const button=(name:string)=>page.getByRole('button',{name,exact:true})
 await expect(page.getByText('This PC',{exact:true})).toHaveCount(0)
 await expect(page.locator('html')).toHaveClass(/dark/)
 await button('Settings').click()
 await expect(page.getByText('System tray',{exact:true})).toHaveCount(0)
 const theme=page.getByRole('switch',{name:'Dark mode'})
 await expect(theme).toBeChecked()
 const hint=async(text:string,copy:string)=>{
   await page.getByText(text,{exact:true}).hover()
   const toast=page.locator('[data-sonner-toast]').filter({hasText:copy})
   await expect(toast).toBeVisible()
   const color=await page.locator('body').evaluate(e=>getComputedStyle(e).backgroundColor)
   expect(color).not.toBe('rgba(0, 0, 0, 0)')
   await expect(toast).toHaveCSS('background-color',color)
   await page.getByRole('heading',{name:'Settings'}).hover()
   await expect(toast).toHaveCount(0)
 }
 await hint('Do not disturb','during a meeting')
 await theme.click()
 await expect(page.locator('html')).toHaveClass(/light/)
 await hint('Play a sound on allowance reset','5-hour allowance')
 await page.reload()
 await expect(page.locator('html')).toHaveClass(/light/)
 await button('Workspace').click()
 await expect(page.getByRole('heading',{name:'Overview'})).toBeVisible()
 await button('Workspace menu').click()
 await expect(page.getByRole('menuitem',{name:'Hide to tray'})).toBeVisible()
})

test('network help, connection entry and review before changing engines',async({page})=>{
 await desktop(page)
 const button=(name:string)=>page.getByRole('button',{name,exact:true})
 await button('Settings').click()
 await page.screenshot({path:'.local/settings.png',animations:'disabled'})
 await button('What is VLESS?').hover()
 await expect(page.getByRole('tooltip')).toContainText('vless://')
 await button('What is Xray?').focus()
 await expect(page.getByRole('tooltip',{name:/Xray runs/})).toContainText('runs locally')
 await expect(page.getByRole('tooltip',{name:/VLESS is/})).toHaveCount(0)
 await page.keyboard.press('Escape')
 await button('Add connection').click()
 await expect(page.getByLabel('Secret link')).toHaveAttribute('type','password')
 await page.keyboard.press('Escape')
 await button('Choose Xray executable').click()
 await expect(page.getByRole('dialog')).toContainText('xray.exe')
 await button('Approve executable').click()
 await expect(page.getByText('D:\\Network\\xray.exe')).toBeVisible()
 await button('Use bundled version').click()
 await expect(page.getByText('Bundled version 26.3.27')).toBeVisible()
})

test('long Windows paths wrap in expanded details at compact and desktop widths',async({page})=>{
 await page.addInitScript(()=>{
   localStorage.setItem('openswitch.theme','light')
   const paths=['D:\\Apps\\OpenAI.Codex_'+'a'.repeat(140)+'\\ChatGPT.exe','D:\\Apps\\Claude.exe']
   const profiles=['Codex','Claude'].map((app,index)=>({
     name:index?'Private':'Work',app,id:String(index),status:'Stopped',hash:'F'.repeat(64),
     executable:paths[index],route:{kind:'System'},path:'D:\\Profiles\\'+'b'.repeat(160),color:'#171717'
   }))
   Object.assign(window,{isTauri:true,__TAURI_INTERNALS__:{metadata:{currentWindow:{label:'main'}},transformCallback:()=>1,
    invoke:async(cmd:string,data:any)=>{
     if(cmd==='desktop_info')return {version:'0.1.0',cpu:'x86_64',storage:'D:\\Profiles'}
     if(cmd!=='api')return 1
     if(data.action==='list')return {profiles}
     if(data.action==='discover')return []
     if(data.action==='inspect')return 'F'.repeat(64)
    }
   }})
 })
 await page.goto('/')
 const panel=page.getByRole('region',{name:'Selected profile'})
 await expect(panel.getByText('Work',{exact:true})).toBeVisible()
 const more=panel.getByRole('button',{name:'Additional info'})
 await more.click()
 await expect(panel.getByText('Application file')).toBeVisible()
 for(const width of [890,1000,1230]){
   await page.setViewportSize({width,height:810})
   await expect.poll(()=>panel.evaluate(e=>e.scrollWidth-e.clientWidth)).toBe(0)
 }
 await more.click()
 await page.screenshot({path:'.local/profile-light.png',animations:'disabled'})
 await page.getByText('Private',{exact:true}).click()
 await expect(panel.getByText('Private')).toBeVisible()
 await expect(more).toHaveAttribute('aria-expanded','false')
})

test('a busy store does not look empty and the warning clears on recovery',async({page})=>{
 await desktop(page,true)
 await expect(page.getByRole('alert')).toContainText('system tray')
 await expect(page.getByText('Create your first profile')).toHaveCount(0)
 await expect(page.getByRole('button',{name:'New profile'})).toBeDisabled()
 await page.evaluate(()=>{(window as any).released=true})
 await expect(page.getByText('Create your first profile')).toBeVisible({timeout:8000})
 await expect(page.getByText('Cannot open profiles')).toHaveCount(0)
 await expect(page.getByRole('button',{name:'New profile'})).toBeEnabled()
})

test('window controls, keyboard outlines and flat surfaces in both themes',async({page})=>{
 await desktop(page)
 const button=(name:string)=>page.getByRole('button',{name,exact:true})
 const flat=async()=>{
   const shadows=await page.evaluate(()=>{
     const hits:string[]=[]
     for(const el of document.querySelectorAll('*')){
       for(const part of [null,'::before','::after']){
         const style=getComputedStyle(el,part)
         if(style.boxShadow!=='none'||style.textShadow!=='none'||style.filter.includes('drop-shadow('))
           hits.push(el.outerHTML.slice(0,140))
       }
     }
     return hits.slice(0,5)
   })
   expect(shadows).toEqual([])
 }
 await expect(page.locator('header')).toHaveAttribute('data-tauri-drag-region','deep')
 await page.keyboard.press('Tab')
 await expect(page.locator(':focus')).toHaveCSS('outline-style','solid')
 await flat()
 await button('Minimize window').click()
 await expect.poll(()=>page.evaluate(()=>(window as any).minimized)).toBe(true)
 await button('Maximize window').click()
 await button('Restore window').click()
 await button('Close to tray').click()
 await expect.poll(()=>page.evaluate(()=>(window as any).hiddenToTray)).toBe(true)
 await button('New profile').click()
 await page.getByLabel('Application',{exact:true}).click()
 await expect(page.getByRole('listbox')).toBeVisible()
 await flat()
 await page.keyboard.press('Escape')
 await expect(page.getByRole('listbox')).toHaveCount(0)
 await page.getByRole('dialog').getByRole('button',{name:'Close',exact:true}).click()
 await expect(page.getByRole('dialog')).toHaveCount(0)
 await button('Settings').click()
 for(const mode of ['dark','light']){
   await expect(page.locator('html')).toHaveClass(new RegExp(mode))
   await page.getByText('Do not disturb',{exact:true}).hover()
   await expect(page.locator('[data-sonner-toast]').first()).toBeVisible()
   await flat()
   await button('About us').click()
   await expect(page.getByRole('dialog')).toBeVisible()
   await flat()
   await page.keyboard.press('Escape')
   if(mode==='dark')await page.getByRole('switch',{name:'Dark mode'}).click()
 }
 await button('Workspace menu').click()
 await expect(page.getByRole('menu')).toBeVisible()
 await flat()
})
