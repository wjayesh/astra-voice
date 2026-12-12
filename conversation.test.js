import test from 'node:test'
import assert from 'node:assert/strict'
import { setImmediate as tick } from 'node:timers/promises'
import { Conversation } from './conversation.js'

function setup(synthesize = async (phrase,signal,emit) => emit(Buffer.from(phrase))) {
  const inputs=[], messages=[], errors=[], interrupts=[]
  const call = new Conversation({
    threadId:'thread',
    async speak(wav, interrupted) {
      inputs.push({wav,interrupted})
      return String(inputs.length)
    },
    async interrupt(id) { interrupts.push(id) },
    close() {}
  }, synthesize, m=>messages.push(m), e=>errors.push(e.message))
  const delta = (turnId,delta) => call.event('item/agentMessage/delta',{threadId:'thread',turnId,delta})
  const end = (id,status='completed') => call.event('turn/completed',{threadId:'thread',turn:{id,status}})
  return {call,inputs,messages,errors,interrupts,delta,end}
}

test('streams a phrase before completion and keeps normal follow-ups distinct from interruptions',async ()=>{
  const {call,inputs,messages,delta,end,errors}=setup()
  call.submit('a')
  await tick()
  delta('1','Good')
  delta('1',' morning.')
  await tick()
  assert.deepEqual(messages.at(-1),{id:1,pcm:Buffer.from('Good morning.').toString('base64')})
  delta('1','Any plans?')
  end('1')
  await tick()
  assert.deepEqual(messages.at(-1),{id:1,done:true})
  call.submit('b')
  await tick()
  assert.deepEqual(inputs,[{wav:'a',interrupted:false},{wav:'b',interrupted:false}])
  assert.deepEqual(errors,[])
  call.close()
})

test('barge-in waits for cancellation and drops stale text and in-flight audio',async ()=>{
  const audio=Promise.withResolvers()
  const {call,inputs,messages,interrupts,delta,end}=setup(async (text,signal,emit)=>emit(await audio.promise))
  call.submit('a')
  await tick()
  delta('1','First.')
  await tick()
  call.cancel()
  call.submit('b')
  await tick()
  assert.deepEqual(interrupts,['1'])
  assert.equal(inputs.length,1)
  end('1','interrupted')
  await tick()
  delta('1','Late')
  audio.resolve(Buffer.from('late'))
  await tick()
  assert.deepEqual(messages,[{id:1,text:'First.'}])
  assert.deepEqual(inputs.at(-1),{wav:'b',interrupted:true})
  call.close()
})

test('interrupting playback after generation signals the unheard reply without cancelling a finished turn',async ()=>{
  const {call,inputs,interrupts,delta,end}=setup()
  call.submit('a')
  await tick()
  delta('1','Answer.')
  end('1')
  await tick()
  call.cancel()
  call.submit('b')
  await tick()
  assert.deepEqual(interrupts,[])
  assert.equal(inputs[1].interrupted,true)
  call.close()
})

test('a failed turn cannot become a successful empty reply',async ()=>{
  const {call,errors,messages,end}=setup()
  call.submit('a')
  await tick()
  end('1','failed')
  assert.equal(errors.length,1)
  assert.equal(messages.length,0)
  call.close()
})
