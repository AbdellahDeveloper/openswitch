import {test,expect} from 'bun:test'
import {resets,compact,label,type Reading} from '../../src/readings'
const sample=(used:number):Reading=>({bucket:'codex',secondary:false,minutes:300,used,resetsAt:null})
test('reset transitions stay within a single window',()=>{
 for(const [before,after,expected] of [[40,4,1],[40,5,0],[4,3,1],[4,4,0],[2,4,0]])expect(resets([sample(before)],[sample(after)])).toHaveLength(expected)
 expect(resets([],[sample(1)])).toHaveLength(0)
 expect(resets([sample(90)],[{...sample(2),minutes:10080}])).toHaveLength(0)
})
test('tray display groups text elements and reports remaining allowance',()=>{
 const rows=[{...sample(10),secondary:true},sample(20)]
 expect(compact(rows,300)?.used).toBe(20)
 expect(label('👩‍💻User','both','one',rows)).toBe('👩‍💻 · 5h 80% · 7d —')
 expect(label('Secret','week','hidden',rows)).toBe('7d —')
})
