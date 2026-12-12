import {test} from 'node:test'
import assert from 'node:assert/strict'
import {encodeWAV} from '@ricky0123/vad-web/dist/utils.js'
import {validWave,maxSamples,maxWaveBytes} from './public/wave.js'

test('Both transports accept the actual Silero WAV encoder output and reject mismatches',()=>{
  const wave=Buffer.from(encodeWAV(new Float32Array(512),1,16000,1,16))
  assert.ok(validWave(wave))
  assert.ok(validWave(new Uint8Array(wave)))
  for(const offset of [0,4,8,12,16,20,22,24,28,32,34,36,40]){
    const broken=Buffer.from(wave)
    broken[offset]++
    assert.equal(validWave(broken),false)
  }
  for (const bad of [null,'',[],new Uint8Array(0),wave.subarray(1),wave.subarray(0,44)])assert.equal(validWave(bad),false)
  assert.equal(44+2*maxSamples,maxWaveBytes)
  assert.equal(validWave(new Uint8Array(maxWaveBytes+2)),false)
})
