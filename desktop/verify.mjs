// Offline verification for a personal app after packaging or installation.
import {extractFile,getRawHeader} from '@electron/asar'
import {execFileSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {build} from 'esbuild'
import {createHash} from 'node:crypto'
import {homedir} from 'node:os'
import {dirname,join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'

const root=dirname(dirname(fileURLToPath(import.meta.url)))
const app=resolve(process.argv[2] || join(homedir(),'Applications/Codex Astra.app'))
const mac=(...args)=>execFileSync(args[0],args.slice(1),{encoding:'utf8'})
const file=path=>readFileSync(join(root,path),'utf8')
const digest=data=>createHash('sha256').update(data).digest('hex')
const info=JSON.parse(mac('/usr/bin/plutil','-convert','json','-o','-',join(app,'Contents/Info.plist')))
assert.equal(info.CFBundleIdentifier,'dev.wjayesh.codex-astra')
assert.equal(info.CFBundleVersion,'38863')
mac('/usr/bin/codesign','--verify','--deep','--strict',app)
const resources=join(app,'Contents/Resources')
for(const name of ['app.asar','webview.asar']){
  const hash=digest(getRawHeader(join(resources,name)).headerString)
  assert.equal(info.ElectronAsarIntegrity['Resources/'+name].hash,hash)
}
console.log('Verified local signature, build ID and both ASAR headers')
const extract=(name,path)=>extractFile(join(resources,name+'.asar'),path).toString('utf8')
const main=extract('app','.vite/build/astra-native.cjs')
const preload=extract('app','.vite/build/preload.js')
const view=extract('webview','webview/astra/desktop.js')
const composer=extract('webview','webview/assets/async/586229.00229fa9db.js')
const compile=async options=>(await build({absWorkingDir:root,bundle:true,write:false,...options})).outputFiles[0].text
const native=await compile({entryPoints:['desktop/native.js'],platform:'node',target:'node22',
  format:'cjs',external:['electron'],define:{__ASTRA_STUDIO__:'false'}})
const renderer=await compile({stdin:{contents:file('desktop/view.js'),resolveDir:join(root,'desktop')},
   format:'esm',target:'chrome140',platform:'browser',minify:false,loader:{'.css':'text','.html':'text'}})
assert.equal(digest(main),digest(native),'Native session code differs from the project')
assert.equal(digest(view),digest(renderer),'In-window voice view differs from the project')
assert(preload.endsWith(file('desktop/preload.cjs')))
for(const path of ['desktop/route.js','desktop/hooks.js','desktop/composer.js']){
  assert(composer.includes(file(path).replace('export function','function')),path+' mismatch')
}
assert.equal(composer.split('onClick:nl.toggle').length-1,2)
assert(composer.includes('let nl=astraSelected,nr=t6.visiblePhase'))
assert(main.includes('askForMediaAccess') && view.includes('getUserMedia'))
for(const content of [main,view,composer]){
  for(const text of ['astra-demo:','ASTRA_FIXTURE','recordSpeech(','ASTRA_TEST_CLOSE','capturePage(rect)','__FIXTURE__'])
    assert(!content.includes(text),'Studio-only marker in the personal target')
}
console.log('Verified composer, two Voice controls, preload, hardware audio path and matching local source')
console.log('No studio recording or test input in the personal target')
