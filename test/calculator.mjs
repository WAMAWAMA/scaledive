import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import assert from 'node:assert/strict'
if(process.argv[2]!=='--approved')throw Error('Requires explicit consent for live screen sharing and UAC.')
const server=spawn(process.execPath,[process.argv[3]||'plugins/scaledive/server.mjs'],{stdio:['pipe','pipe','inherit']})
const messages=createInterface({input:server.stdout})[Symbol.asyncIterator]()
let seq=0
async function call(name,args={}){
  server.stdin.write(JSON.stringify({jsonrpc:'2.0',id:++seq,method:'tools/call',params:{name,arguments:args}})+'\n')
  const {result}=JSON.parse((await messages.next()).value)
  if(result.isError)throw Error(result.content[0].text)
  const data=JSON.parse(result.content[0].text)
  console.log(data)
  return data
}
try{
  let data=await call('skydive_start',{goal:'在 Windows 计算器计算 17×23',scope:'只操作计算器和回执框',accept:'读取计算器实际显示的数值',mode:'session',channel:'window'})
  while(data.status==='waiting')data=await call('skydive_wait',{id:data.id})
  assert.equal(data.status,'reported')
  assert.match(data.result,/391/)
}finally{
  await call('skydive_status')
  server.stdin.end()
}
