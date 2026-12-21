import {test,expect} from 'bun:test'
import {filterProfiles,type Profile} from '../../src/api'
const rows=[{name:'Work',app:'Chrome',status:'Restored'},{name:'Personal',app:'Codex',status:'Stopped'}] as Profile[]
test('matches case-insensitive labels and running state',()=>{
 expect(filterProfiles(rows,'gooGle','running')).toHaveLength(1)
 expect(filterProfiles(rows,'PERSONAL','running')).toHaveLength(0)
 expect(filterProfiles(rows,'','all')[0].app).toBe('Codex')
 expect(rows[0].app).toBe('Chrome')
})
