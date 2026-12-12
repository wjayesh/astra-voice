;(() => {
  if (window!==window.top || window.location.protocol!=='app:' || window.location.hostname!=='-') return
  const {contextBridge, ipcRenderer} = require('electron')
  const channel = 'local:astra-voice'
  let current
  function close(id){
    if(!current || current.id!==id) return
    ipcRenderer.removeListener(channel,current.receive)
    ipcRenderer.send(channel,id,'close')
    current=null
  }
  contextBridge.exposeInMainWorld('astraVoice',{
    open(id, receive) {
      if (current) close(current.id)
      const listener=(_event,call,packet)=>{if (call===id) receive(packet)}
      current={id,receive:listener}
      ipcRenderer.on(channel,listener)
      ipcRenderer.send(channel,id,'open')
    },
    send(id, wav) {
      if (!current || id!==current.id) return
      if (wav==='interrupt') ipcRenderer.send(channel,id,'interrupt')
      else if(wav instanceof Uint8Array) ipcRenderer.send(channel,id,'speech',wav)
    },
    close
  })
  window.addEventListener('pagehide',()=>{ if(current)close(current.id) })
})()
