import {expect,test,type Page} from '@playwright/test'
async function desktop(page:Page){
 await page.addInitScript(()=>{
 let profiles:any[]=[],readings=0
 Object.assign(window,{isTauri:true,__TAURI_INTERNALS__:{
 transformCallback:()=>1,invoke:async(cmd:string,data:any)=>{
 if(cmd==='desktop_info')return {version:'0.1.0',cpu:'x86_64',storage:'<b>test</b>'}
 if(cmd!=='api')return 1
 const {action,input}=data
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
 })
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
 await expect(page.getByText('<b>test</b>')).toBeVisible()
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
 await page.screenshot({path:'.local/profiles.png'})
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
