import { createServer } from 'node:http'
import { validWave, maxWaveBytes } from './public/wave.js'
import { elevenLabs } from './speech.js'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, extname } from 'node:path'
import { WebSocketServer } from 'ws'
import { Astra } from './astra.js'
import { Conversation } from './conversation.js'

const host = '127.0.0.1'
const port = Number(process.env.PORT || 4317)
let origin
const assets = new Map()
function expose(root, names) {
  for (const name of names) assets.set('/'+name,new URL(root+name,import.meta.url))
}
expose('./public/', ['index.html','inside.html','browser.js','app.js','wave.js','orb.js','style.css'])
expose('./node_modules/@ricky0123/vad-web/dist/', ['bundle.min.js','vad.worklet.bundle.min.js','silero_vad_v6.onnx'])
expose('./node_modules/onnxruntime-web/dist/', ['ort.wasm.min.js','ort-wasm-simd-threaded.mjs','ort-wasm-simd-threaded.wasm'])
const types = {'.js':'text/javascript','.mjs':'text/javascript','.wasm':'application/wasm','.css':'text/css','.html':'text/html; charset=utf-8'}
const validHost = req => 'http://'+req.headers.host === origin
const server = createServer(async (req,res) => {
  const path = req.url === '/' ? '/index.html' : req.url
  if (!validHost(req) || !assets.has(path)) return res.writeHead(404).end()
  try {
    const data = await readFile(assets.get(path))
    res.writeHead(200, {
      'Content-Type':types[extname(path)] || 'application/octet-stream',
      'X-Frame-Options':'DENY', 'Cross-Origin-Resource-Policy':'same-origin',
      'Content-Security-Policy':"default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; connect-src 'self' ws://"+req.headers.host+"; worker-src 'self' blob:; frame-ancestors 'none'"
    }).end(data)
  } catch { res.writeHead(500).end() }
})

const synthesize = elevenLabs()

const sockets = new WebSocketServer({noServer:true,maxPayload:maxWaveBytes})
server.on('upgrade',(req,socket,head) => {
  if (!validHost(req) || req.headers.origin !== origin || req.url !== '/call')
    return socket.destroy()
  sockets.handleUpgrade(req,socket,head,ws => sockets.emit('connection',ws))
})
sockets.on('connection',async ws => {
  let call, dir, ready = false
  const send = data => { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(data)) }
  const fail = e => {
    send({error:e.message.slice(0,300)})
    ws.close()
  }
  ws.on('error', () => ws.terminate())
  ws.on('close', () => {
    call?.close()
    if (dir) rm(dir,{recursive:true,force:true}).catch(() => console.warn('Could not remove temporary session directory.'))
  })
  ws.on('message',(data,binary) => {
    if (!ready) return ws.close(1008)
    if (!binary && data.toString() === 'interrupt') return call.cancel()
    if (!binary || !validWave(data))
      return ws.close(1003)
    call.submit(data)
  })
  try {
    dir = await mkdtemp(join(tmpdir(),'astra-call-'))
    if (ws.readyState !== ws.OPEN) return await rm(dir,{recursive:true,force:true})
    const astra = new Astra(dir,(m,p) => call.event(m,p),fail)
    call = new Conversation(astra,synthesize,send,fail)
    await astra.start()
    ready = true
    send({ready})
  } catch(e) { fail(e) }
})
server.listen(port,host,() => {
  origin = 'http://'+host+':'+server.address().port
  console.log('Astra Voice  '+origin)
})
