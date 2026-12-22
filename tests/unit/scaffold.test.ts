import {expect,test} from 'bun:test'
import {cn} from '../../src/lib/utils'
import config from '../../src-tauri/tauri.conf.json'
test('UI class composition preserves explicit spacing',()=>expect(cn('flex gap-3',false,'gap-4')).toBe('flex gap-4'))
test('desktop shell serves bundled assets only',()=>{
 expect(config.app.security.csp).toContain("default-src 'self'")
 expect(config.app.security.csp).not.toContain('unsafe-eval')
 expect(config.build.frontendDist).toBe('../dist')
})

test('the desktop frame does not draw a system shadow',()=>{
 const main=config.app.windows[0]
 expect(main.decorations).toBe(false)
 expect(main.shadow).toBe(false)
})
