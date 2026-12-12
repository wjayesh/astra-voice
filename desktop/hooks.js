const [astraOpen, setAstraOpen] = p.useState(null)
const astraStart = p.useCallback(() => {
  // Allocate playback during the user's actual click, before lazy loading.
  const audio=new AudioContext()
  audio.resume().catch(()=>{})
  setAstraOpen(audio)
}, [])
const astraEnd = p.useCallback(() => setAstraOpen(null), [])
const astraOriginal = (0,lt.x)(f)
const astraSelected = voiceChoice(astraOriginal, te, tt, e6, t6, astraStart)
