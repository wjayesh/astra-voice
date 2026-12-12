// Electron Packager targets a file named "Electron Framework". Supply the
// framework of the development product under that build-time name, then sign
// the full product. Both ASAR archives stay integrity-checked.
import {MacApp} from '../node_modules/@electron/packager/dist/mac.js'
import {symlinkSync,rmSync,realpathSync,readFileSync,statSync} from 'node:fs'
import {join,basename,dirname} from 'node:path'
import {homedir} from 'node:os'
import assert from 'node:assert/strict'
const app=realpathSync(process.argv[2])
assert(['Codex Astra.app','Codex Astra Studio.app'].includes(basename(app)))
assert(app.startsWith(join(homedir(),'.agent-scratch/astra-voice/mac/native-')))
const product=realpathSync(join(app,'Contents/Frameworks/Codex Framework.framework/Codex Framework'))
assert(product.startsWith(app+'/Contents/Frameworks/'))
assert.equal(statSync(product).nlink,1)
const alias=join(dirname(app),'Electron Framework')
const info=JSON.parse(readFileSync(join(app,'Contents/integrity.json'),'utf8'))
assert.deepEqual(Object.keys(info).sort(),['Resources/app.asar','Resources/webview.asar'])
symlinkSync(product,alias)
try{
  const ok=await MacApp.prototype.setIntegrityDigest.call({
    opts:{electronVersion:'41.0.0'}, // ASAR digest v1 packaging protocol
    asarIntegrity:info,renamedAppPath:app,frameworkBundlePath:dirname(app)
  })
  assert(ok,'The selected framework does not implement this archive integrity format.')
}finally{rmSync(alias)}
