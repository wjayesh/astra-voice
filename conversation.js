// The browser numbers recordings in send order. The server tags every reply
// so buffered audio from an interrupted turn can never restart playback.
export class Conversation {
  number = 0
  interrupted = false
  constructor(astra, synthesize, send, fail) {
    Object.assign(this,{astra,synthesize,send,fail})
  }

  submit(wav) {
    const id = ++this.number
    const previous = this.current
    if (previous && !previous.sent && !previous.cancelled) this.cancel()
    const turn = this.current = {
      id, controller:new AbortController(), buffer:'', speech:Promise.resolve(),
      ...Promise.withResolvers()
    }
    const interrupted = this.interrupted
    this.interrupted = false
    turn.start = (async () => {
      // A new turn/start during generation could steer the previous turn.
      await previous?.promise
      if (turn.cancelled) return turn.resolve()
      this.active = turn
      turn.timer = setTimeout(() => this.fail(new Error('Astra timed out. Please reconnect.')), 90000)
      turn.modelId = await this.astra.speak(wav, interrupted)
    })()
    turn.start.catch(this.fail)
  }

  cancel() {
    const t = this.current
    if (!t || t.cancelled) return
    t.cancelled = true
    this.interrupted = true
    t.controller.abort()
    t.start.then(async () => {
      if (this.active === t) await this.astra.interrupt(t.modelId)
    }).catch(error => { if (this.active === t) this.fail(error) })
  }

  event(method, p) {
    const t = this.active
    if (!t || p.threadId !== this.astra.threadId) return
    if (method === 'turn/started') t.modelId = p.turn.id
    if (method === 'item/agentMessage/delta' && p.turnId === t.modelId && !t.cancelled) {
      t.hasText = true
      this.send({id:t.id, text:p.delta})
      t.buffer += p.delta
      this.flush(t,false)
    }
    if (method !== 'turn/completed' || p.turn.id !== t.modelId) return
    this.active = null
    clearTimeout(t.timer)
    t.resolve()
    if (t.cancelled) return
    if (p.turn.status !== 'completed' || !t.hasText)
      return this.fail(new Error(p.turn.error?.message || 'No spoken reply received. Please reconnect.'))
    this.flush(t,true)
    t.speech.then(() => {
      t.sent = true
      if (!t.cancelled) this.send({id:t.id,done:true})
    }).catch(this.fail)
  }

  flush(t, final) {
    // Wait for a phrase boundary so the voice doesn't read token fragments.
    if (!final && !/(?:[!?。！？]|(?<!\d)\.)(?:["”’])?\s*$/.test(t.buffer)
        && !(t.buffer.length > 90 && /[,;:]\s*$/.test(t.buffer))) return
    const phrase = t.buffer.trim()
    if (!phrase) return
    t.buffer = ''
    t.speech = t.speech.then(async () => {
      if (t.cancelled || t.speechFailed) return
      await this.synthesize(phrase,t.controller.signal,pcm => {
        if (!t.cancelled) this.send({id:t.id,pcm:pcm.toString('base64')})
      },t.lastPhrase)
      t.lastPhrase = phrase
    }).catch(error => {
      if (t.cancelled) return
      t.speechFailed = true
      this.send({id:t.id,voiceError:error.message})
    })
  }

  close() {
    clearTimeout(this.active?.timer)
    if (this.current) {
      this.current.cancelled = true
      this.current.controller.abort()
    }
    this.astra.close()
  }
}
