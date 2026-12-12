import test from 'node:test'
import assert from 'node:assert/strict'
import {elevenLabs,streamPCM} from './speech.js'
const signal=()=>new AbortController().signal

test('An odd network split still yields aligned 24 kHz samples with a short first chunk',async()=>{
  const raw=Buffer.alloc(32566)
  for(let i=0;i<raw.length;i++) raw[i]=i%256
  const packets=[]
  await streamPCM([raw.subarray(0,5759),raw.subarray(5759,15671),raw.subarray(15671)],x=>packets.push(x),signal())
  assert.deepEqual(packets.map(x=>x.length),[5760,9600,9600,7606])
  assert.deepEqual(Buffer.concat(packets),raw)
})
test('Malformed streams and aborted replies cannot produce late audio',async()=>{
  for(const invalid of [[],[Buffer.alloc(0)],[Buffer.alloc(31)]]){
    await assert.rejects(streamPCM(invalid,assert.fail,signal()),/Invalid speech/)
  }
  const controller=new AbortController()
  const packets=[]
  await assert.rejects(streamPCM([Buffer.alloc(5760),Buffer.alloc(9600)],x=>{
    packets.push(x);controller.abort()
  },controller.signal),{name:'AbortError'})
  assert.equal(packets.length,1)
})
test('The speech request only contains reply words and bounded voice continuity',async()=>{
  const chunks=[]
  const speak=elevenLabs({getKey:async()=> 'test-only',request:async (url,options)=>{
    assert.equal(new URL(url).host,'api.elevenlabs.io')
    assert.equal(options.redirect,'error')
    assert.equal(options.headers['xi-api-key'],'test-only')
    const p=JSON.parse(options.body)
    assert.deepEqual(Object.keys(p).sort(),['model_id','previous_text','text','voice_settings'])
    assert.equal(p.text,'Another sentence.')
    assert.equal(p.previous_text,'x'.repeat(400))
    assert.equal(p.model_id,'eleven_v4_turbo')
    return {ok:true,body:[Buffer.alloc(104)]}
  }})
  await speak('Another sentence.',signal(),chunk=>chunks.push(chunk),'old words '+'x'.repeat(400))
  assert.equal(chunks.length,1)
})
test('No provider response or credentials are reflected into UI errors',async()=>{
  for (const status of [401,403,429,500,0]){
    const speak=elevenLabs({getKey:async()=> 'test-only',request:async()=>{
      if (status===0) throw Error('test-only')
      return {ok:false,status,body:{cancel(){throw Error('test-only')}}}
    }})
    await assert.rejects(speak('Hi.',signal(),assert.fail),e=>/ElevenLabs/.test(e.message)&&!e.message.includes('test-only'))
  }
})
