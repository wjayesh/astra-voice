import {execFile} from 'node:child_process'
import {userInfo} from 'node:os'
import {promisify} from 'node:util'

const run = promisify(execFile)
const url = 'https://api.elevenlabs.io/v1/text-to-speech/cgSgspJ2msm6clMCkdW9/stream?output_format=pcm_24000'
const service = 'dev.wjayesh.astra-voice.elevenlabs'

export async function speechKey() {
  // Never inherit a speech credential into Codex or expose it to the renderer.
  try {
    const {stdout} = await run('/usr/bin/security', [
      'find-generic-password', '-a', userInfo().username, '-s', service, '-w'
    ], {timeout:8000, maxBuffer:4096})
    if (stdout.trim()) return stdout.trim()
  } catch {}
  throw new Error('Unlock or add the Astra Voice key in Keychain to hear ElevenLabs.')
}

// The provider sends little-endian 16-bit mono PCM. Network packets do not
// respect sample boundaries. Deliver the first 120 ms, then 200 ms at a time.
export async function streamPCM(body, emit, signal) {
  let tail = Buffer.alloc(0), bytes = 5760, received = 0
  for await (const part of body) {
    signal.throwIfAborted()
    received += part.length
    if (received > 32*1024*1024) throw new Error('Oversized speech stream')
    tail = Buffer.concat([tail,part])
    while (tail.length >= bytes) {
      emit(tail.subarray(0,bytes))
      tail = tail.subarray(bytes)
      bytes = 9600
    }
  }
  signal.throwIfAborted()
  if (!received || tail.length % 2) throw new Error('Invalid speech stream')
  if (tail.length) emit(tail)
}

export function elevenLabs({request=fetch, getKey=speechKey}={}) {
  return async function speak(text, signal, emit, previous='') {
    const key = await getKey()
    signal.throwIfAborted()
    const timeout = AbortSignal.any([signal,AbortSignal.timeout(30000)])
    let result
    try {
      result = await request(url,{
        method:'POST', redirect:'error', signal:timeout,
        headers:{'xi-api-key':key,'content-type':'application/json'},
        body:JSON.stringify({
          text, model_id:'eleven_v4_turbo',
          voice_settings:{stability:0.5,similarity_boost:0.78},
          ...(previous ? {previous_text:previous.slice(-400)} : {})
        })
      })
      if (result.ok) return await streamPCM(result.body,emit,timeout)
      await result.body?.cancel()
    } catch {
      signal.throwIfAborted()
    }
    // The provider's response body and request details stay out of the UI.
    if (result?.status===401 || result?.status===403)
      throw new Error('ElevenLabs could not authorize speech. Check the key and available credits.')
    if (result?.status===429) throw new Error('ElevenLabs is busy. Try the next turn in a moment.')
    throw new Error('ElevenLabs audio is unavailable. Astra’s reply is in Activity.')
  }
}
