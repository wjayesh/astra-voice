// A React child of the current composer. The modal uses the document's top
// layer so the title bar, fullscreen state and previous thread stay intact.
function AstraConversation({done,audio}) {
  const element = p.useRef(null)
  p.useLayoutEffect(() => {
    const dialog = element.current
    const container = dialog.querySelector('[data-astra-root]')
    let stopped = false, cleanup
    const cancel = e => { e.preventDefault(); done() }
    dialog.addEventListener('cancel',cancel)
    dialog.showModal()
    import('app://-/astra/desktop.js').then(module=>{
      if (!stopped) {
        cleanup=module.mountVoice(container,done,audio)
        dialog.querySelector('[data-waiting]').hidden = true
      }
    }).catch(error=>{
      if (!stopped) {
        console.warn('Astra Voice view failed',error.message)
        dialog.querySelector('[data-waiting] span').textContent='Could not open Astra Voice.'
      }
    })
    return () => {
      stopped=true
      dialog.removeEventListener('cancel',cancel)
      cleanup?.()
      if (!cleanup && audio?.state!=='closed') audio?.close?.()
      dialog.close()
    }
  }, [done,audio])
  return (0,o.jsxs)('dialog',{
    ref:element,'aria-label':'Astra Voice','data-astra-call':'',
    style:{position:'fixed',inset:0,width:'100%',height:'100%',maxWidth:'none',maxHeight:'none',
      padding:0,border:0,margin:0,background:'var(--color-token-bg-primary,#faf9f5)',overflow:'auto'},
    children:[
      (0,o.jsxs)('div',{'data-waiting':'',style:{textAlign:'center',paddingTop:'42vh'},children:[
        (0,o.jsx)('span',{children:'Opening Astra Voice…'}),
        (0,o.jsx)('button',{onClick:done,style:{display:'block',margin:'16px auto'},children:'Back to Codex'})
      ]}),
      (0,o.jsx)('div',{'data-astra-root':'',style:{height:'100%'}})
    ]
  })
}
