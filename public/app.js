import {maxSamples} from './wave.js'
import { animate } from './orb.js'
export function mount({root=document, surface=document.body, vad=globalThis.vad,
  desktop, leave:back, initialAudio, capture=options=>navigator.mediaDevices.getUserMedia(options)}={}) {
const $ = selector => root.querySelector(selector)
const listeners = new AbortController()
const {signal} = listeners
let session
const embedded=Boolean(back)
const base = new URL('./',import.meta.url).href
// Main-frame bridge only exists inside the desktop target. There is no local
// TCP port in that build. The original browser version remains independent.
function connect() {
  if (!embedded) return new WebSocket('ws://'+location.host+'/call')
  const id=crypto.randomUUID(), native=desktop
  if (!native) throw new Error('The Codex voice bridge did not load.')
  const channel = {
    send(data) { native.send(id, data==='interrupt' ? data : new Uint8Array(data)) },
    close() { native.close(id) }
  }
  native.open(id, packet => channel.onmessage?.({data:JSON.stringify(packet)}))
  return channel
}
const tooLong = 'This recording is too long. Start a new call and use shorter turns.'
const idle = 'Speak naturally. You can interrupt at any time.'
const seconds = ms => (ms/1000).toFixed(2)+' s'
function show(title, detail) {
  $('h1').textContent = title
  $('#hint').textContent = detail
}
function status(s) {
  if (s !== session) return
  const mic = s.ready && !s.muted
  surface.classList.toggle('live',mic)
  $('#privacy').textContent = mic ? 'Microphone on' : s.muted ? 'Microphone muted' : 'Microphone off'
  $('#hold').hidden = !mic
  $('#hold').disabled = Boolean(s.talking)
  $('#hold').classList.toggle('recording', Boolean(s.manual))
  $('#mute').hidden = !s.ready
  $('#mute').textContent = s.muted ? 'Unmute' : 'Mute'
  $('#stop').hidden = !s.reply
  if (s.reply) {
    const text = s.reply.text
    show(s.reply.playing ? 'Speaking' : 'Thinking…', text.length > 200 ? '…'+text.slice(-198) : text || 'You can keep talking.')
  } else if (s.muted) show('Muted','Unmute when you’re ready.')
  else if (s.manual) show('Recording…','Release to send the whole recording.')
  else if (s.talking) show('I’m listening…','Pause to send your turn.')
  else if (s.ready) show('Listening', s.warning || (s.last ? 'Last reply started in '+s.last+'.' : idle))
}
function finish(s,reason) {
  if (!s || s !== session) return
  session = null
  s.socket.close()
  s.stream?.getTracks().forEach(t=>t.stop())
  s.vad?.destroy().catch(console.error)
  s.ctx.close()
  surface.classList.remove('live')
  $('#privacy').textContent = 'Microphone off'
  $('#turns').replaceChildren()
  $('#start').hidden = false
  for (const name of ['end','stop','mute','hold']) $('#'+name).hidden = true
  show(reason ? 'Call stopped' : 'Ready when you are.',reason || idle)
}
function interrupt(s) {
  const reply = s.reply
  if (!reply) return
  s.reply = null
  for (const source of reply.sources) source.stop()
  s.socket.send('interrupt')
  reply.label.textContent += ' · INTERRUPTED'
  status(s)
}
function beginHold() {
  const s = session
  if (!s?.ready || s.talking || s.muted || s.manual) return
  s.manual = []
  interrupt(s)
  status(s)
}
function releaseHold(send) {
  const s = session
  if (!s?.manual) return
  const frames = s.manual
  s.manual = null
  if (!send || !frames.length) return status(s)
  const audio = new Float32Array(frames.length*frames[0].length)
  frames.forEach((frame,i)=>audio.set(frame,i*frame.length))
  s.lastSpeech = performance.now()
  submit(s,audio)
}
const hold = $('#hold')
hold.onpointerdown = e => {
  if (!e.isPrimary || e.button !== 0) return
  hold.setPointerCapture(e.pointerId)
  beginHold()
}
hold.onpointerup = e => { if (e.isPrimary) releaseHold(true) }
hold.onpointercancel = hold.onblur = () => releaseHold(false)
hold.onkeydown = e => { if (e.key === ' ') { e.preventDefault(); beginHold() } }
hold.onkeyup = e => { if (e.key === ' ') releaseHold(true) }
window.addEventListener('blur',()=>releaseHold(false),{signal})

function submit(s,audio) {
  if (s !== session || s.muted) return
  if (audio.length>maxSamples) return finish(s,tooLong)
  s.talking = false
  s.warning = null
  const entry = document.createElement('article')
  entry.innerHTML = '<small></small><div></div><p></p>'
  $('#turns').prepend(entry)
  const id = ++s.count
  const r = s.reply = {
    id, label:entry.firstChild, metrics:entry.children[1], words:entry.lastChild,
    text:'', start:s.lastSpeech, sources:new Set(), next:0, queue:Promise.resolve()
  }
  r.label.textContent = 'TURN '+id+' · '+seconds(audio.length/16)+' AUDIO'
  r.metrics.textContent = 'Sent '+seconds(performance.now()-r.start)
  s.socket.send(vad.utils.encodeWAV(audio,1,16000,1,16))
  status(s)
}
function complete(s,r) {
  if (s.reply === r && r.done && !r.sources.size) {
    s.reply = null
    status(s)
  }
}
async function play(s,r,base64) {
  if (s !== session || s.reply !== r) return
  const bytes = Uint8Array.from(atob(base64),c=>c.charCodeAt(0))
  const samples = new Int16Array(bytes.buffer)
  const buffer = s.ctx.createBuffer(1,samples.length,24000)
  const channel = buffer.getChannelData(0)
  for (let i=0; i<samples.length; ++i) channel[i] = samples[i] / 32768
  const src = s.ctx.createBufferSource()
  src.buffer = buffer
  src.connect(s.output)
  r.sources.add(src)
  src.onended = () => {
    r.sources.delete(src)
    complete(s,r)
  }
  const at = Math.max(s.ctx.currentTime+(r.playing ? 0 : .075),r.next)
  src.start(at)
  r.next = at+buffer.duration
  if (!r.playing) {
    r.playing = true
    s.last = seconds(performance.now()-r.start + 1000*(at-s.ctx.currentTime))
    r.metrics.textContent += ' · Playback '+s.last
    status(s)
  }
}
function receive(s,msg) {
  if (session !== s) return
  if (msg.ended) return leave()
  if (msg.error) return finish(s,msg.error)
  if (msg.ready) return listen(s).catch(e=>finish(s,e.message))
  const r = s.reply
  if (r?.id !== msg.id) return
  if (msg.text) {
    if (!r.text) r.metrics.textContent += ' · Text '+seconds(performance.now()-r.start)
    r.text += msg.text
    r.words.textContent = r.text
    status(s)
  }
  if (msg.voiceError) {
    s.warning = msg.voiceError
    r.metrics.textContent += ' · Voice unavailable'
  }
  if (msg.pcm) r.queue = r.queue.then(()=>play(s,r,msg.pcm)).catch(e=>{
    if (s.reply===r) finish(s,'Could not play reply. '+e.message)
  })
  if (msg.done) r.queue.then(()=>{ r.done=true; complete(s,r) })
}

async function listen(s) {
  show('Starting the mic…','Allow microphone access to speak.')
  const getStream = async () => {
    const stream = await capture({audio:{
      channelCount:1,echoCancellation:true,noiseSuppression:false,autoGainControl:false
    }})
    if (s !== session) {
      stream.getTracks().forEach(t=>t.stop())
      throw new Error('Call ended.')
    }
    s.stream = stream
    stream.getAudioTracks()[0].onended = () => finish(s,'The microphone disconnected.')
    return stream
  }
  s.vad = await vad.MicVAD.new({
    model:'v6',baseAssetPath:base,onnxWASMBasePath:base,
    audioContext:s.ctx, getStream, resumeStream:getStream,
    ortConfig: ort => { ort.env.wasm.numThreads = 1 },
    positiveSpeechThreshold:.5, negativeSpeechThreshold:.3,
    preSpeechPadMs:384, minSpeechMs:128, redemptionMs:544,
    onFrameProcessed: (prob,frame) => {
      if (s!==session || s.muted) return
      if (s.recorded) s.recorded+=frame.length
      if (s.recorded>maxSamples || (s.manual && (s.manual.length+1)*frame.length>maxSamples))
        return finish(s,tooLong)
      if (s.manual) s.manual.push(frame)
      if (prob.isSpeech >= .5) s.lastSpeech = performance.now()
      s.input = Math.min(1,Math.sqrt(frame.reduce((a,x)=>a+x*x,0)/frame.length)*7)
    },
    // Ignore any auto-detected segment that overlaps a manual recording,
    // including its trailing silence after the button has been released.
    onSpeechStart: () => {
      s.overlap = Boolean(s.manual)
      s.recorded = 512+384*16  // One V6 frame and pre-speech padding.
    },
    onVADMisfire: () => { s.recorded=0 },
    onSpeechRealStart: () => {
      if (session !== s || s.muted || s.manual || s.overlap) return
      s.talking = true
      interrupt(s)
      status(s)
    },
    onSpeechEnd: audio => {
      s.recorded=0
      if (!s.manual && !s.overlap) submit(s,audio)
    }
  })
  if (session !== s) return s.vad.destroy()
  s.ready = true
  status(s)
}
$('#start').onclick = () => {
  if (session) return
  let socket
  try { socket=connect() }
  catch(e) { show('Call stopped',e.message); return }
  const ctx = initialAudio || new AudioContext()
  initialAudio=null
  const s = session = {ctx,socket,count:0,output:ctx.createAnalyser(),input:0}
  s.output.fftSize = 256
  s.output.connect(ctx.destination)
  ctx.resume().catch(e=>finish(s,e.message))
  $('#start').hidden = true
  $('#end').hidden = false
  show('Connecting…','Opening a private Codex thread.')
  socket.onclose = () => finish(s,'Disconnected. Start a new conversation to retry.')
  socket.onmessage = e => receive(s,JSON.parse(e.data))
}
$('#mute').onclick = async () => {
  const s = session
  $('#mute').disabled = true
  try {
    if (s.muted) {
      await s.vad.start()
      s.muted = false
    } else {
      releaseHold(false)
      s.muted = true
      s.talking = false
      s.recorded=0
      s.input = 0
      await s.vad.pause()
    }
    status(s)
  } catch(e) { finish(s,e.message) }
  finally { $('#mute').disabled = false }
}
$('#stop').onclick = () => interrupt(session)
function leave() {
  if (session) finish(session)
  if (embedded) back()
}
$('#end').onclick = $('#back').onclick = leave
$('#history').onclick = () => $('dialog').showModal()
$('#close').onclick = () => $('dialog').close()
const shutdown = () => { if (session) finish(session) }
window.addEventListener('pagehide',shutdown,{signal})
if (embedded) {
  $('#back').hidden=false
  $('#about').hidden=false
  $('a').hidden=true
  $('#about').onclick=()=>$('#learn').showModal()
  $('#dismiss').onclick=()=>$('#learn').close()
  if(!desktop) throw new Error('The Codex voice bridge did not load.')
  $('#start').onclick()
}
const waveform = new Float32Array(256)
const stopAnimation=animate($('canvas'),()=>{
  if (!session) return {amplitude:0}
  session.output.getFloatTimeDomainData(waveform)
  return {amplitude:Math.max(session.input, Math.min(1,Math.max(...waveform)*2)),
    thinking:session.reply && !session.reply.playing}
})
return ()=>{listeners.abort(); shutdown(); stopAnimation()}
}
