import {mount} from '../public/app.js'
import {MicVAD,utils} from '@ricky0123/vad-web'
import layout from '../public/index.html'
import css from '../public/style.css'

export function mountVoice(container,leave,initialAudio) {
  const root = container.shadowRoot || container.attachShadow({mode:'open'})
  const surface = document.createElement('div')
  surface.className = 'desktop'
  const style = document.createElement('style')
  style.textContent = ':host{display:block;height:100%;container-type:size}' + css.replace(':root:has(.desktop)', '.desktop').replaceAll(':root','.desktop').replaceAll('body','.desktop')
  // Only markup bundled with this app is used as a template.
  surface.innerHTML=layout.split('<body>')[1].split('</body>')[0]
  root.replaceChildren(style,surface)
  const stop=mount({root, surface, vad:{MicVAD,utils}, desktop:window.astraVoice, leave, initialAudio, ...studioInput(root,leave)})
  return ()=>{ stop(); root.replaceChildren() }
}
function studioInput(){return {}}
