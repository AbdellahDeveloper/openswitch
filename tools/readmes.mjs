import {readmes,languages} from './guides.mjs'
const check = process.argv.includes('--check')
readmes(check)
console.log((check?'Checked ':'Generated ')+languages.length+' localized READMEs.')
