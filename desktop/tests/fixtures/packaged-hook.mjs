// Test packager only. Include a hidden input driver before archiving and signing.
// The normal packager has no switch to add test code.
import {registerHooks} from 'node:module'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
const bundle=new URL('../../development-bundle.mjs',import.meta.url)
const driver=fileURLToPath(new URL('./packaged-driver.cjs',import.meta.url))
assert.match(process.argv[2],/^\/private\/tmp\/d21-crew-[\w-]+$/)
assert.equal(process.env.CREW_BRIDGE,process.argv[2]+'/crew_bridge.node')
assert.equal(process.argv[7],process.argv[2]+'/fixture')
registerHooks({load(url,context,next){
  if(url!==bundle.href)return next(url,context)
  return {format:'module',shortCircuit:true,source:`
    import {prepareBundle as prepare} from ${JSON.stringify(bundle.href+'?original')}
    import fs from 'node:fs'
    export async function prepareBundle(options){
      const {stage}=options
      fs.copyFileSync(${JSON.stringify(driver)},stage+'/driver.cjs',fs.constants.COPYFILE_EXCL)
      const main=stage+'/main.cjs'
      fs.writeFileSync(main, "require('./driver.cjs')\\n"+fs.readFileSync(main,'utf8'))
      return prepare({...options,silent:true})
    }`}
}})
