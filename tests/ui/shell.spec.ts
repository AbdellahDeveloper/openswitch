import {expect,test} from '@playwright/test'
test('declines access without desktop IPC',async({page})=>{
 await page.goto('/')
 await expect(page.getByRole('alert')).toContainText('Windows app')
 await page.getByRole('button',{name:'Retry'}).click()
 await expect(page.getByRole('alert')).toBeVisible()
})
test('renders desktop metadata without injecting markup',async({page})=>{
 await page.addInitScript(()=>Object.assign(window,{isTauri:true,__TAURI_INTERNALS__:{invoke:async()=>({version:'0.1.0',cpu:'x86_64',storage:'<b>test</b>'})}}))
 await page.goto('/')
 await expect(page.getByText('<b>test</b>')).toBeVisible()
 await expect(page.locator('b')).toHaveCount(0)
 await page.screenshot({path:'.local/shell.png'})
})
