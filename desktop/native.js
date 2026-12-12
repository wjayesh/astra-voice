// Loaded only by the new, locally built app's main process.
import {app, BrowserWindow, ipcMain, systemPreferences} from 'electron'
import {mkdtemp,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {Astra} from '../astra.js'
import {Conversation} from '../conversation.js'
import {validWave} from '../public/wave.js'
import {elevenLabs} from '../speech.js'

// Keep Chromium's lock, preferences and cookies separate from ChatGPT.app.
// The official Codex app-server still owns the user's Codex sign-in.
process.env.CODEX_ELECTRON_USER_DATA_PATH = join(app.getPath('appData'), 'Codex Astra')
// The vendor app owns updates to the shared Computer Use service. A local
// build must not try to replace a signed, running service on every launch.
process.env.CODEX_ELECTRON_SKIP_COMPUTER_USE_CANONICAL_REFRESH = '1'
const channel = 'local:astra-voice'
const exe = join(process.resourcesPath, 'codex-cli','CodexCLI.app','Contents','MacOS','codex')
let live
function clean(s) {
  if (live !== s) return
  live = null
  s.win.removeListener('close',s.windowClosed)
  s.call?.close()
  for (const [name,handler] of Object.entries(s.handlers)) s.owner.removeListener(name,handler)
  if (s.dir) rm(s.dir,{recursive:true,force:true}).catch(()=>{})
}
async function start(owner,id) {
  if (live) {
    owner.send(channel,id,{error:'Astra Voice is already open in another window.'})
    return
  }
  const win=BrowserWindow.fromWebContents(owner)
  if (!win?.isVisible()) return owner.send(channel,id,{ended:true})
  const s = live = {owner,id,win}
  const end = () => clean(s)
  s.handlers = {
    'destroyed':end, 'render-process-gone':end,
    'did-start-navigation':(_event,_url,inPlace,isMainFrame)=>{if(isMainFrame&&!inPlace) end()}
  }
  for(const [name,handler] of Object.entries(s.handlers)) owner.on(name,handler)
  const send = packet => {
    if (live!==s) return
    if (owner.isDestroyed()) return end()
    owner.send(channel,id,packet)
  }
  // Closing the last window may simply hide it. Stop capture even if the
  // document and its renderer remain alive in the Dock.
  s.windowClosed=()=>{try {send({ended:true})} finally {end()}}
  win.on('close',s.windowClosed)
  const fail = err => {
    send({error:(err.message||'Could not start Astra Voice.').slice(0,240)})
    end()
  }
  try {
    // Only ask for the device when a person opens the live call.
    // Studio uses an embedded sample and never opens an input device.
    if (!__ASTRA_STUDIO__) {
      const status=systemPreferences.getMediaAccessStatus('microphone')
      const granted=status==='granted' || (status==='not-determined' &&
        await systemPreferences.askForMediaAccess('microphone'))
      if (live!==s) return
      if (!granted) throw new Error('Allow Codex Astra in System Settings → Privacy & Security → Microphone, then try again.')
    }
    const dir = await mkdtemp(join(tmpdir(),'astra-call-'))
    if (live!==s) return await rm(dir,{recursive:true,force:true})
    s.dir = dir
    const astra = new Astra(dir,(m,p)=>s.call.event(m,p),fail,exe)
    s.call = new Conversation(astra,elevenLabs(),send,fail)
    await astra.start()
    if(live===s) { s.ready=true; send({ready:true}) }
  } catch (error) { fail(error) }
}

ipcMain.on(channel,(event,id,action,bytes)=>{
  const owner = event.sender
  if (!event.senderFrame || event.senderFrame!==owner.mainFrame ||
      !event.senderFrame.url.startsWith('app://-/') || !BrowserWindow.fromWebContents(owner) ||
      typeof id!=='string' || !/^[a-f0-9-]{36}$/.test(id)) return
  if (action==='open') return void start(owner,id)
  if (!live || owner!==live.owner || id!==live.id) return
  if (action==='close') return clean(live)
  if (!live.ready) return
  if (action==='interrupt') return live.call.cancel()
  if (action!=='speech') return
  if (!validWave(bytes)) {
    const s=live
    try { owner.send(channel,id,{error:'Invalid or oversized recording. Start a new call and try a shorter turn.'}) }
    finally { clean(s) }
    return
  }
  live.call.submit(Buffer.from(bytes.buffer,bytes.byteOffset,bytes.byteLength))
})
app.on('before-quit',()=>{if(live)clean(live)})
