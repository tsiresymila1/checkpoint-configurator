import {test} from 'node:test'
import assert from 'node:assert/strict'
import {generatePassword} from '../src/lib/password-generator.ts'

test('Generated passwords meet length and character requirements without whitespace',()=>{
  const samples=new Set()
  for(let i=0;i<100;i++){
    const value=generatePassword()
    assert.equal(value.length,20)
    for(const pattern of [/[A-Z]/,/[a-z]/,/[2-9]/,/[!@#$%*\-_+?]/])assert.match(value,pattern)
    assert(!/\s/.test(value))
    samples.add(value)
  }
  assert.equal(samples.size,100)
})
test('Unsupported lengths are rejected and supported bounds work',()=>{
  for(const length of [0,11,129,12.5,NaN])assert.throws(()=>generatePassword(length),RangeError)
  for(const length of [12,128])assert.equal(generatePassword(length).length,length)
})
