import {createPackageFromStreams, getRawHeader,listPackage,statFile} from '@electron/asar'
import {build,transformSync} from 'esbuild'
import {createHash} from 'node:crypto'
import {join} from 'node:path'
import {readFileSync,writeFileSync,} from 'node:fs'
import {Readable} from 'node:stream'
import {Script} from 'node:vm'
import assert from 'node:assert/strict'

const [original, target, flavor] = process.argv.slice(2)
assert(original && target && original !== target)
const studio = flavor === 'studio'
assert(studio || flavor === 'personal')
const read = path => readFileSync(path,'utf8')
const hash = data => createHash('sha256').update(data).digest('hex')
const edits={}
const sourceHash = {
  app:'7466037b355c57dc07919e77727ed501fb4b65e7e261b02ac52002ac7e689e19',
  webview:'a744d9f51080c6eadbdedccd03a430df0be6eaa3e3cd762eb20a7406de5627bf'
}
function once(code,needle,replacement) {
  assert.equal(code.split(needle).length,2,'Expected a single composer landmark')
  return code.replace(needle,()=>replacement)
}
const composer='webview/assets/async/586229.00229fa9db.js'
function changeComposer(code) {
  // Both native start controls share nl. Dictation and submission are separate.
  assert.equal(code.split('onClick:nl.toggle').length,3)
  assert(code.includes('modelSlug:eG') && code.includes('te=void 0===eG?null:eG'))
  const component=read('desktop/route.js').replace('export function','function')+'\n'+read('desktop/composer.js')
  let hooks=read('desktop/hooks.js')
  if(studio) {
    hooks=once(hooks,'const audio=new AudioContext()\n  audio.resume().catch(()=>{})','const audio=true')
    hooks+='\n'+read('desktop/studio/render.js')+'\n'
  }
  code=once(code,'function lF(e){',component+'\nfunction lF(e){')
  code=once(code,'let nl=(0,lt.x)(f),nr=t6.visiblePhase,',hooks+'\nlet nl=astraSelected,nr=t6.visiblePhase,')
  code=once(code,':eo=er[347],eo}function lO(e)',':eo=er[347],(0,o.jsxs)(o.Fragment,{children:[eo,astraOpen?(0,o.jsx)(AstraConversation,{done:astraEnd,audio:astraOpen}):null]})}function lO(e)')
  transformSync(code,{format:"esm"})
  return code
}
const native=(await build({
  entryPoints:['desktop/native.js'], bundle:true, platform:'node',target:'node22',
  format:'cjs',external:['electron'],define:{__ASTRA_STUDIO__:String(studio)},write:false
})).outputFiles[0].text
const main='.vite/build/early-bootstrap.js', preload='.vite/build/preload.js'
function file(name,b,mode=0o644,unpacked=false) {
  return {type:'file',path:name,unpacked,stat:{size:b.length,mode},
    streamGenerator:()=>Readable.from([b])}
}
for(const kind of ['app','webview']) {
  const src=join(original,kind+'.asar'), dst=join(target,kind+'.asar')
  const meta=getRawHeader(src)
  assert.equal(hash(meta.headerString),sourceHash[kind],'Unrecognized source build')
  const contents=readFileSync(src), start=8+meta.headerSize
  const streams=[], changed=new Set()
  for(const path of listPackage(src)) {
    const name=path.slice(1)
    const info=statFile(src,name,false)
    assert(!info.link)
    if(info.files) {
      streams.push({path:name,type:'directory',unpacked:Boolean(info.unpacked)})
      continue
    }
    const offset=start+Number(info.offset)
    let bytes=info.unpacked ? readFileSync(join(src+'.unpacked',name)) : contents.subarray(offset,offset+info.size)
    if(kind==='app' && name===main) {
      bytes=Buffer.from('require("./astra-native.cjs");\n'+bytes)
      changed.add(name)
    } else if(kind==='app' && name===preload) {
      bytes=Buffer.from(bytes+'\n'+read('desktop/preload.cjs'))
      changed.add(name)
    } else if(kind==='webview' && name===composer) {
      bytes=Buffer.from(changeComposer(bytes.toString()))
      changed.add(name)
    }
    streams.push(file(name,bytes,info.executable?0o755:0o644,!!info.unpacked))
  }
  if(kind==='app') {
    assert.equal(changed.size,2)
    let entry=native
    if(studio) {
      entry=once(entry,'owner.send(channel, id, packet);','if (packet.pcm) recordSpeech(packet.pcm); owner.send(channel, id, packet);')
      entry+='\n'+read('desktop/studio/observe.cjs')
    }
    new Script(entry)
    streams.push(file('.vite/build/astra-native.cjs',Buffer.from(entry)))
  } else {
    assert.equal(changed.size,1)
    streams.push({path:'webview/astra',type:'directory',unpacked:false})
    const add=(name,data)=>streams.push(file('webview/astra/'+name,data))
    const copy=(dir,names)=>{for(const k of names)add(k,readFileSync(join(dir,k)))}
    let view=read('desktop/view.js')
    if(studio) {
      assert(process.env.ASTRA_FIXTURE,'Supply a generated WAV file to the recording build')
      const fixture=once(read('desktop/studio/fixture.js'),'__FIXTURE__',readFileSync(process.env.ASTRA_FIXTURE).toString('base64'))
      view=once(view,'function studioInput(){return {}}',fixture)
    }
    const script=await build({stdin:{contents:view,resolveDir:join(process.cwd(),'desktop')},
      bundle:true,format:'esm',target:'chrome140',platform:'browser',minify:false,
      loader:{'.css':'text','.html':'text'},write:false})
    const js=script.outputFiles[0].text
    add('desktop.js',Buffer.from(js))
    copy('node_modules/@ricky0123/vad-web/dist',['bundle.min.js.LICENSE.txt','silero_vad_v6.onnx','vad.worklet.bundle.min.js'])
    copy('node_modules/onnxruntime-web/dist',['ort-wasm-simd-threaded.mjs','ort-wasm-simd-threaded.wasm'])
  }
  await createPackageFromStreams(dst,streams)
  const archive=getRawHeader(dst)
  assert.equal(listPackage(dst).length,streams.length)
  for(const {path,type,unpacked,stat} of streams){
    const info=statFile(dst,path,false)
    if(type==='file') {
      assert.equal(info.size,stat.size)
      assert.equal(Boolean(info.unpacked),unpacked)
      if(!unpacked)assert(info.integrity?.hash)
    }
  }
  edits['Resources/'+kind+'.asar']={algorithm:'SHA256',hash:hash(archive.headerString)}
  console.log('Packaged',kind,streams.length,'entries, verified native edits',...changed)
}
writeFileSync(join(target,'../integrity.json'),JSON.stringify(edits))
