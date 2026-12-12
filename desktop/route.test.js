import test from 'node:test'
import assert from 'node:assert/strict'
import {voiceChoice} from './route.js'

const native=Object.freeze({label:'Voice',toggle:()=> 'default', isStartButtonVisible:true})
const open=()=> 'astra'
const idle={thread:{phase:'inactive'}}
const astra='gpt-6.3-astra'
test('Only the selected Astra Voice action changes and switching back restores the original',()=>{
  const choice=model=>voiceChoice(native,model,false,false,idle,open)
  const v=choice(astra)
  assert.equal(v.label,'Start Astra Voice')
  assert.equal(v.toggle,open)
  assert.equal(v.toggle(),'astra')
  assert.equal(v.isStartButtonVisible,true)
  for (const model of ['gpt-5.5','gpt-6.2-sol','GPT-6.3 Astra',astra+'-other',null,undefined]) {
    assert.equal(choice(model),native)
    assert.equal(choice(model).toggle(),'default')
  }
})
test('A pending change, active call, unavailable button or unsupported host keeps native state',()=>{
  for(const [button,pending,remote,state] of [
    [native,true,false,idle],[native,false,true,idle],
    [{...native,isStartButtonVisible:false},false,false,idle],
    [native,false,false,{...idle,isSubmitStarting:true}],
    ...['starting','active','stopping','unknown'].map(phase=>[native,false,false,{thread:{phase}}])
  ]) assert.equal(voiceChoice(button,astra,pending,remote,state,open),button)
})
