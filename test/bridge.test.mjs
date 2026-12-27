import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {spawnSync} from 'node:child_process'
import {Bridge,instruction,parseReceipt,pack} from '../plugins/scaledive/bridge.mjs'
function setup(t){
  const dir=fs.mkdtempSync(join(tmpdir(),'scaledive-'))
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
  const adapter={info:()=>null,launch(job,notify){this.job=job;this.notify=notify;return ()=>{this.closed=true}},end(){this.ended=true}}
  return {b:new Bridge(dir,adapter),adapter,dir}
}
test('adapts target, limits and acceptance criteria',()=>{
  const text=instruction({goal:'检查另存为菜单',scope:'只用画图',accept:'列出可选格式'},'123')
  assert.match(text,/只用画图.*列出可选格式/)
  assert.doesNotMatch(text,/计算器|17×23/)
})
test('reject unsafe input and invalid ids',t=>{
  const {b}=setup(t)
  for(const goal of ['','a\nb','Bearer abc123','abc https://example.test/?key=abcd','x'.repeat(1201)])
    assert.throws(()=>b.start({goal}))
  assert.throws(()=>b.read('../other'))
  assert.throws(()=>b.start({goal:'a',mode:'invalid'}))
  assert.throws(()=>b.start({goal:'a',timeout:6000}))
})
test('ignore premature receipt and release lock on completion',async t=>{
  const {b,adapter,dir}=setup(t)
  const {id}=b.start({goal:'查看本地窗口',channel:'window'})
  assert.throws(()=>new Bridge(dir,adapter).start({goal:'第二个任务'}))
  adapter.notify('receipt','OK|过早|忽略')
  assert.equal(b.read(id).status,'waiting')
  const done=b.wait(id,1)
  adapter.notify('sent')
  adapter.notify('receipt','OK|读取标题|画图')
  const data=await done
  assert.equal(data.status,'reported')
  assert.equal(data.verified,false)
  assert.ok(data.sentAt && adapter.closed)
  assert.doesNotMatch(fs.readFileSync(data.file,'utf8'),/查看本地窗口/)
  assert.ok(fs.statSync(data.file).size<=2048)
  assert.equal(new Bridge(dir,adapter).read(id).result,'画图')
})
test('bounded and redacted receipts',()=>{
  assert.equal(parseReceipt('STOP｜打开窗口｜要求登录').status,'blocked')
  assert.throws(()=>parseReceipt('OK|xx|'))
  assert.doesNotMatch(parseReceipt('OK|读网页|token=abc123').result,/abc123/)
  assert.ok(Buffer.byteLength(pack({steps:'测'.repeat(1400),result:'文'.repeat(2000)}))<=2048)
})
for (const state of ['cancelled','timeout','window_closed','launch_failed','dispatch_failed','invalid_receipt']){
  test(state+' stays terminal',t=>{
    const {b,adapter}=setup(t)
    const {id}=b.start({goal:'浏览菜单',channel:'window'})
    if(state==='cancelled')b.cancel(id)
    else if(state==='invalid_receipt'){adapter.notify('sent');adapter.notify('receipt','bad')}
    else adapter.notify(state,13)
    adapter.notify('sent')
    adapter.notify('receipt','OK|late|late')
    assert.equal(b.read(id).status,state)
    assert.equal(b.active,null)
    b.end()
    assert.ok(adapter.ended)
  })
}
test('scaledive marketplace, package, skill and server use the same identity',()=>{
 const pkg=new URL('../plugins/scaledive/',import.meta.url)
 const read=path=>fs.readFileSync(new URL(path,pkg),'utf8')
 const market=JSON.parse(read('../../.agents/plugins/marketplace.json'))
 const manifest=JSON.parse(read('.codex-plugin/plugin.json'))
 assert.equal(market.name,'scaledive-local')
 assert.equal(market.plugins[0].name,'scaledive')
 assert.equal(market.plugins[0].source.path,'./plugins/scaledive')
 assert.equal(manifest.name,'scaledive')
 assert.equal(manifest.license,'0BSD')
 assert.equal(read('LICENSE'),read('../../LICENSE'))
 assert.match(read('skills/scaledive/SKILL.md'),/^license: 0BSD\r?$/m)
 assert.equal(manifest.interface.displayName,'scaledive')
 for(const key of ['logo','composerIcon'])assert.ok(fs.existsSync(new URL(manifest.interface[key],pkg)))
 assert.match(read('skills/scaledive/SKILL.md'),/^name: scaledive\r?$/m)
 const servers=JSON.parse(read(manifest.mcpServers)).mcpServers
 assert.deepEqual(Object.keys(servers),['scaledive'])
 assert.equal(servers.scaledive.tools.skydive_start.approval_mode,'prompt')
})
test('MCP discovery, validation, cleanup',()=>{
 const calls=[['initialize',{protocolVersion:'2025-11-25'}],['tools/list'],['tools/call',{name:'skydive_start',arguments:{goal:''}}],['ping']]
 const input=calls.map(([method,params],id)=>JSON.stringify({id,method,params,jsonrpc:'2.0'})).join('\n')+'\n'
 const p=spawnSync(process.execPath,['plugins/scaledive/server.mjs'],{input,encoding:'utf8'})
 assert.equal(p.status,0,p.stderr)
 const out=p.stdout.trim().split('\n').map(s=>JSON.parse(s)).sort((a,b)=>a.id-b.id)
 assert.equal(out[0].result.serverInfo.name,'scaledive')
 assert.equal(out[1].result.tools.length,8)
 assert.ok(out[1].result.tools.some(t=>t.name==='skydive_reply'))
 assert.equal(out[2].result.isError,true)
 assert.deepEqual(out[3].result,{})
})

import {threadFolder} from '../plugins/scaledive/file-return.mjs'
test('file only completes after matching marker and stable contents',async t=>{
 const {b,adapter,dir}=setup(t)
 const {id}=b.start({goal:'核实菜单项目',channel:'file'})
 t.after(()=>b.end())
 const path=join(dir,'SD-'+id+'.txt')
 assert.ok(adapter.job.text.includes(path))
 assert.equal(adapter.job.direct,true)
 adapter.notify('sent')
 adapter.notify('receipt','OK|不应|接受')
 fs.writeFileSync(path,'OK|查看菜单|可用\r\nEND wrong')
 assert.equal((await b.wait(id,1)).status,'waiting')
 fs.writeFileSync(path,'\ufeffOK|查看菜单|已启用\r\nEND '+id+'\r\n')
 const rec=await b.wait(id,3)
 assert.equal(rec.result,'已启用')
 assert.equal(rec.source,'task_file')
 assert.equal(fs.existsSync(path),true)
 assert.ok(fs.statSync(rec.file).size<2048)
})
test('file receipt keeps timings and caveats after the header, only once stable',async t=>{
 const {b,adapter,dir}=setup(t)
 t.mock.timers.enable({apis:['setTimeout','setInterval']})
 t.after(()=>b.end())
 const {id,receiptFile}=b.start({goal:'连续测试并记录每次耗时'})
 adapter.notify('sent')
 const header='OK|连续三次打开记事本|均未见授权提示'
 const times='耗时约为第1次2.5秒，第2次2.1秒，第3次2.3秒'
 const note='同一会话，未分别重启'
 fs.writeFileSync(receiptFile,[header,times].join('\r\n'))
 t.mock.timers.tick(1050)
 assert.equal(b.read(id).status,'waiting')
 const raw=[header,times,'',note,'END'].join('\r\n')
 fs.writeFileSync(receiptFile,raw)
 t.mock.timers.tick(350)
 assert.equal(b.read(id).status,'waiting')
 t.mock.timers.tick(350)
 const rec=await b.wait(id,0)
 assert.equal(rec.status,'reported')
 assert.equal(rec.steps,'连续三次打开记事本')
 assert.equal(rec.result,['均未见授权提示',times,note].join('\n'))
 assert.equal(rec.verified,false)
 assert.equal(fs.readFileSync(receiptFile,'utf8'),raw)
 assert.equal(fs.existsSync(join(dir,'active.lock')),false)
})
test('UTF-16LE file notes are redacted and cannot override STOP',t=>{
 const {b,adapter}=setup(t)
 t.mock.timers.enable({apis:['setTimeout','setInterval']})
 t.after(()=>b.end())
 const {id,receiptFile}=b.start({goal:'测试'})
 adapter.notify('sent')
 fs.writeFileSync(receiptFile,'\ufeffSTOP｜已打开｜等待确认\n用时 3 秒\ntoken=abc123\nEND '+id,'utf16le')
 t.mock.timers.tick(700)
 const rec=b.read(id)
 assert.equal(rec.status,'blocked')
 assert.equal(rec.result,'等待确认\n用时 3 秒\n[已隐藏]')
 assert.doesNotMatch(fs.readFileSync(rec.file,'utf8'),/abc123/)
})
test('a credential split across receipt lines stays out of MCP and JSON',t=>{
 const {b,adapter}=setup(t)
 t.mock.timers.enable({apis:['setTimeout','setInterval']})
 t.after(()=>b.end())
 for(const body of ['OK|检查|正常\ntoken:', 'STOP｜检查｜密码：', 'STOP|检查|等待\nBearer', 'OK|检查|正常\nAPI_KEY=']){
  const {id,receiptFile}=b.start({goal:'测试'})
  adapter.notify('sent')
  const raw=body+'\r\nTEST_ONLY_CANARY\r\n耗时 2 秒\r\nEND'
  fs.writeFileSync(receiptFile,raw)
  t.mock.timers.tick(700)
  const rec=b.read(id)
  assert.equal(rec.status,body.startsWith('OK')?'reported':'blocked')
  assert.match(rec.result,/\[已隐藏\]\n耗时 2 秒$/)
  assert.doesNotMatch(JSON.stringify(rec),/TEST_ONLY_CANARY/)
  assert.doesNotMatch(fs.readFileSync(rec.file,'utf8'),/TEST_ONLY_CANARY/)
  assert.equal(fs.readFileSync(receiptFile,'utf8'),raw)
 }
})
test('complete malformed receipts fail promptly without reinterpreting notes as a header',t=>{
 const {b,adapter}=setup(t)
 t.mock.timers.enable({apis:['setTimeout','setInterval']})
 t.after(()=>b.end())
 for(const body of ['','说明\nOK|a|b','OK|a|\nb','OK|a|b\nSTOP｜x｜y','STOP|a|b\nEND\nmore']){
  const {id,receiptFile}=b.start({goal:'测试'})
  adapter.notify('sent')
  fs.writeFileSync(receiptFile,body+'\nEND')
  t.mock.timers.tick(700)
  assert.equal(b.read(id).status,'invalid_receipt',body)
 }
})
test('file notes respect the raw byte limit and the packed record limit',t=>{
 const {b,adapter}=setup(t)
 t.mock.timers.enable({apis:['setTimeout','setInterval']})
 t.after(()=>b.end())
 const {id,receiptFile}=b.start({goal:'测试'})
 adapter.notify('sent')
 const body='OK|a|b\n'.padEnd(1048572,'x')
 fs.writeFileSync(receiptFile,body+'x\nEND')
 t.mock.timers.tick(350)
 assert.equal(b.read(id).status,'waiting')
 fs.writeFileSync(receiptFile,body+'\nEND')
 t.mock.timers.tick(700)
 const rec=b.read(id)
 assert.equal(rec.status,'reported')
 assert.equal(rec.truncated,undefined)
 assert.equal(rec.result,body.slice(5))
 assert.ok(fs.statSync(rec.file).size<=4194304)
 assert.equal(fs.statSync(receiptFile).size,1048576)
})
test('detailed handoff survives the file, status record and later reads, even when blocked',async t=>{
 const {b,adapter,dir}=setup(t)
 t.mock.timers.enable({apis:['setTimeout','setInterval']})
 t.after(()=>b.end())
 for(const status of ['OK','STOP']){
  const {id,receiptFile}=b.start({goal:'核对周报'})
  adapter.notify('sent')
  const details=['已核对两项','【过程】打开周报，查看项目记录','【结果】李明，12月24日，完成率50%',...Array(130).fill('核对原文与计划中的交付日期。'),'【异常】样章未附链接','【经验与记忆】先看周报日期，再对照个人计划','【待办】确认验收记录']
  const raw=status+'|查阅周报|'+details.join('\n')+'\nEND'
  assert.ok(Buffer.byteLength(raw)>2048)
  fs.writeFileSync(receiptFile,raw)
  t.mock.timers.tick(700)
  const rec=await b.wait(id,0)
  assert.equal(rec.status,status==='OK'?'reported':'blocked')
  assert.equal(rec.detailWarning,undefined)
  assert.equal(rec.result,details.join('\n'))
  assert.equal(new Bridge(dir,adapter).read(id).result,rec.result)
  assert.equal(rec.verified,false)
 }
})
test('generic report-only acknowledgement carries a warning, no automatic resend',t=>{
 const {b,adapter}=setup(t)
 const {id}=b.start({goal:'汇报进度'})
 adapter.notify('sent')
 adapter.notify('file','OK|查看文档|已汇总重点、节点及待核实事项')
 assert.match(b.read(id).detailWarning,/缺少具体事实/)
 assert.equal(b.active,null)
})
import {pageLog} from '../plugins/scaledive/bridge.mjs'
test('journal wakes waiting Codex, answers twice and ends only at a stable final marker',async t=>{
 const {b,adapter}=setup(t)
 t.mock.timers.enable({apis:['setTimeout','setInterval']})
 t.after(()=>b.end())
 const {id,receiptFile}=b.start({goal:'整理记录'})
 adapter.notify('sent')
 const append=line=>{fs.appendFileSync(receiptFile,line);t.mock.timers.tick(700)}
 const pending=b.wait(id,45)
 append('PROGRESS\n查到两项\ntoken:\nTEST_ONLY_CANARY\nASK|1|是否按日期')
 const progress=await pending
 assert.equal(progress.status,'waiting')
 assert.doesNotMatch(progress.progress,/CANARY|ASK/)
 assert.equal(progress.question,undefined)
 const waiting=b.wait(id,45)
 append('整理？\n')
 assert.equal((await waiting).question.text,'是否按日期整理？')
 t.mock.timers.tick(1400)
 assert.throws(()=>b.reply('000000000000',1,'否'))
 assert.throws(()=>b.reply(id,2,'否'))
 assert.throws(()=>b.reply(id,1,'token=1234'))
 adapter.notify('prompt',31)
 assert.throws(()=>b.reply(id,1,'否'))
 adapter.notify('prompt',0)
 const out=b.reply(id,1,'按日期整理')
 const chat=b.read(id).transcriptFile
 assert.equal(chat,receiptFile.replace(/\.txt$/,'.chat.txt'))
 const live=fs.readFileSync(chat,'utf8')
 assert.match(live,/🔴 skydive .*ASK\|1\|是否按日期整理？\n🔵 codex .*答复 1｜按日期整理/)
 assert.doesNotMatch(live,/TEST_ONLY_CANARY/)
 assert.equal(fs.readFileSync(out.replyFile,'utf8'),'按日期整理\nEND\n')
 assert.throws(()=>b.reply(id,1,'不可覆盖'))
 append('按日期完成\nASK|2|重复项怎么处理？\n')
 assert.equal(b.read(id).question.number,2)
 b.reply(id,2,'注明重复项')
 append('经验：日期先核对\nOK|整理|已列出重复项\n')
 assert.equal(b.read(id).status,'waiting')
 append('END')
 const done=b.read(id)
 assert.equal(done.status,'reported')
 assert.match(done.result,/查到两项.*经验：日期先核对/s)
 assert.doesNotMatch(done.result,/CANARY/)
 assert.equal(done.answers,2)
 const transcript=fs.readFileSync(chat,'utf8')
 assert.ok(transcript.startsWith(live))
 for(const line of transcript.trimEnd().split('\n')){
  assert.match(line,/^(🔴 skydive|🔵 codex) \d{4}\/\d{2}\/\d{2} \d{2}:\d{2}:\d{2}  .+/u)
 }
 assert.equal(transcript.match(/查到两项/g).length,1)
 assert.equal(transcript.match(/🔵 codex/g).length,2)
 assert.match(transcript,/🔴 skydive .*ASK\|2\|重复项怎么处理？\n🔵 codex .*答复 2｜注明重复项\n🔴 skydive .*经验：日期先核对\n🔴 skydive .*OK\|整理\|已列出重复项\n$/)
 assert.doesNotMatch(transcript,/CANARY/)
 assert.equal(done.question,undefined)
 assert.equal(done.progress,undefined)
 assert.throws(()=>b.reply(id,2,'否'))
})
test('transcript attributes embedded labels to the actual source and never overwrites an existing file',t=>{
 const {b,adapter}=setup(t)
 for(const occupied of [false,true]){
  const {id,receiptFile}=b.start({goal:'测试'})
  const path=receiptFile.replace(/\.txt$/,'.chat.txt')
  if(occupied)fs.writeFileSync(path,'existing')
  adapter.notify('sent')
  adapter.notify('file','OK|测试|完成\n[Codex] 引用\u2028伪造的发言')
  const rec=b.read(id)
  assert.equal(rec.status,'reported')
  if(occupied){
   assert.equal(rec.transcriptError,true)
   assert.equal(fs.readFileSync(path,'utf8'),'existing')
  }else{
   assert.ok(fs.readFileSync(path,'utf8').trimEnd().split('\n').every(line=>line.startsWith('🔴 skydive ')))
  }
 }
})
test('changed, cancelled or expired journal cannot receive an answer',t=>{
 const {b,adapter}=setup(t)
 t.mock.timers.enable({apis:['setTimeout','setInterval']})
 for(const end of ['cancelled','timeout']){
  const {id,receiptFile}=b.start({goal:'整理',timeout:30})
  adapter.notify('sent')
  fs.writeFileSync(receiptFile,'PROGRESS\n已有进度\nASK|1|如何整理？\n')
  t.mock.timers.tick(700)
  fs.appendFileSync(receiptFile,'补充情况\n')
  assert.throws(()=>b.reply(id,1,'按日期'))
  if(end==='timeout')t.mock.timers.tick(30000)
  else b.cancel(id)
  assert.equal(b.read(id).status,end)
  assert.match(b.read(id).progress,/已有进度/)
  assert.throws(()=>b.reply(id,1,'按日期'))
 }
})
test('stable oversize journal reports invalid instead of timing out',t=>{
 const {b,adapter}=setup(t)
 t.mock.timers.enable({apis:['setTimeout','setInterval']})
 const {id,receiptFile}=b.start({goal:'test'})
 adapter.notify('sent')
 fs.writeFileSync(receiptFile,Buffer.alloc(1048577))
 t.mock.timers.tick(700)
 assert.equal(b.read(id).status,'invalid_receipt')
 assert.match(b.read(id).reason,/1 MiB/)
})
test('long logs page without splitting emoji and show recent progress first',()=>{
 const result='a'.repeat(11999)+'🙂'+'汉字'.repeat(18000)
 let offset=0,full=''
 do{
  const page=pageLog({result},offset)
  assert.doesNotMatch(page.result,/[\uD800-\uDFFF]$/)
  full+=page.result
  offset=page.logPage.nextOffset
 }while(offset!==null)
 assert.equal(full,result)
 assert.ok(pageLog({progress:result}).logPage.offset>0)
})
test('matching Codex return consumed once',async t=>{
 const {b,adapter}=setup(t)
 const {returnId,marker}=b.prepare()
 assert.throws(()=>b.start({goal:'test',returnId:'000000000000'}))
 const {id}=b.start({goal:'检查',returnId})
 assert.ok(adapter.job.text.includes(marker))
 const line='[SD-'+id+'] OK|查验|完成'
 assert.throws(()=>b.receive(line))
 adapter.notify('sent')
 assert.equal((await b.wait(id,1,true)).delivery,'sent')
 assert.throws(()=>b.receive('[SD-invalid] OK|读|错'))
 assert.equal(b.receive(line).source,'codex_message')
 assert.throws(()=>b.receive(line))
 assert.throws(()=>b.start({goal:'检查',returnId}))
})
test('resolve exact thread below date directories only',t=>{
 const {dir}=setup(t)
 const id='018cc251-f400-7000-8000-000000000001'
 const path=join(dir,'visualizations','2024','01','01',id)
 fs.mkdirSync(path,{recursive:true})
 assert.equal(threadFolder(id,dir),path)
 assert.throws(()=>threadFolder('../bad',dir))
})

test('disconnect clears pending task but keeps resident authorization',t=>{
  const {b,adapter}=setup(t)
  const {id}=b.start({goal:'核对列表'})
  b.disconnect()
  assert.equal(b.read(id).status,'cancelled')
  assert.equal(adapter.ended,undefined)
  b.end()
  assert.equal(adapter.ended,true)
})

test('explicit verbatim sends the original words exactly, without identifiers or return instructions',async t=>{
 const {b,adapter}=setup(t)
 const goal='  帮我整理艾吉体系25和26号的报告，用skydive  '
 const {id}=b.start({goal,channel:'verbatim'})
 assert.equal(adapter.job.text,goal)
 assert.ok(adapter.job.direct)
 const awaited=b.wait(id,1)
 adapter.notify('sent')
 const rec=await awaited
 assert.equal(rec.status,'submitted')
 assert.equal(rec.channel,'verbatim')
 assert.equal(rec.verified,false)
 assert.doesNotMatch(fs.readFileSync(rec.file,'utf8'),/艾吉/)
 assert.throws(()=>b.start({goal,scope:'新增限制'}))
})

test('default preserves every character, adds just one sentence and waits for the matching file',async t=>{
  const {b,adapter,dir}=setup(t)
  t.after(()=>b.end())
  const goal='  计算 37×19！  '
  const {id,receiptFile}=b.start({goal})
  assert.equal(receiptFile,join(dir,'SD-'+id+'.txt'))
  assert.ok(adapter.job.text.startsWith(goal+' 请自主判断何时向「'+receiptFile+'」'))
  assert.match(adapter.job.text,/PROGRESS.*ASK\|序号\|问题.*1 MiB/)
  assert.match(adapter.job.text,/【过程】.*【结果】.*【异常】.*【经验与记忆】.*【待办】.*不记录密码.*“END”。$/)
  adapter.notify('sent')
  fs.writeFileSync(join(dir,'SD-000000000000.txt'),'OK|wrong|wrong\nEND')
  fs.writeFileSync(receiptFile,'OK|算乘法|70')
  assert.equal((await b.wait(id,1)).status,'waiting')
  fs.appendFileSync(receiptFile,'3\r\nEND\r\n')
  const rec=await b.wait(id,3)
  assert.equal(rec.status,'reported')
  assert.equal(rec.result,'703')
  assert.equal(rec.source,'task_file')
  assert.equal(rec.verified,false)
  assert.equal(fs.readFileSync(receiptFile,'utf8'),'OK|算乘法|703\r\nEND\r\n')
})
test('blocked report is not a successful task',async t=>{
  const {b,adapter}=setup(t)
  t.after(()=>b.end())
  const {id,receiptFile}=b.start({goal:'任务'})
  adapter.notify('sent')
  fs.writeFileSync(receiptFile,'\ufeffSTOP｜已打开｜权限不足\r\nEND','utf16le')
  const rec=await b.wait(id,2)
  assert.equal(rec.status,'blocked')
  assert.equal(rec.result,'权限不足')
})
test('missing log times out without using another file or calling the desktop again',async t=>{
  const {b,adapter,dir}=setup(t)
  t.mock.timers.enable({apis:['setTimeout','setInterval']})
  const {id}=b.start({goal:'测试',timeout:30})
  adapter.notify('sent')
  fs.writeFileSync(join(dir,'unrelated.txt'),'OK|a|b\nEND')
  t.mock.timers.tick(30001)
  assert.equal(b.read(id).status,'timeout')
  assert.equal(b.active,null)
  assert.ok(adapter.closed)
})
test('thread path is resolved without directory enumeration',t=>{
  const {dir}=setup(t)
  t.mock.method(fs,'readdirSync',()=>{throw Error('unexpected directory scan')})
  const id='018cc251-f400-7000-8000-000000000001'
  const path=join(dir,'visualizations','2024','01','01',id)
  fs.mkdirSync(path,{recursive:true})
  assert.equal(threadFolder(id,dir),path)
  assert.equal(fs.readdirSync.mock.callCount(),0)
})
import {withFocus,guardedDispatch,describeProbe,waitForClear} from '../plugins/scaledive/windows.mjs'
test('input detection failures preserve retry semantics and distinguish an available Stop',t=>{
 const {b,adapter}=setup(t)
 for(const code of [33,35,36]){
  const state=describeProbe(code)
  assert.equal(state.interfaceState,'retry')
  assert.equal(state.prompt.code,33)
  assert.equal(state.prompt.action,'await_user')
  const {id}=b.start({goal:'check'})
  adapter.notify('dispatch_failed',code)
  const rec=b.read(id)
  assert.equal(rec.code,33)
  assert.equal(rec.status,'dispatch_failed')
  assert.equal(rec.issue,code===33?undefined:'input_not_detected')
  assert.equal(rec.stopAvailable,code===33?undefined:code===36)
  assert.equal(rec.sentAt,undefined)
 }
})
test('read-only readiness waits out transient busy states and stops on other prompts',async()=>{
 const sequence=async (...codes)=>waitForClear(async()=>describeProbe(codes.shift()??assert.fail('extra probe')),10,async()=>{})
 assert.equal((await sequence(36,0,20,0,0)).interfaceState,'no_prompt_detected')
 for(const code of [31,32,34,18])assert.deepEqual(await sequence(33,0,code),describeProbe(code))
 assert.equal((await sequence(20,36)).prompt.code,33)
 await assert.rejects(waitForClear(()=>assert.fail(),46))
})
test('a cleared input prompt wakes the original waiter and never completes or resends the job',async t=>{
 const {b,adapter}=setup(t)
 t.after(()=>b.end())
 const {id}=b.start({goal:'check'})
 adapter.notify('sent')
 adapter.notify('prompt',36)
 assert.equal(b.read(id).prompt.stopAvailable,true)
 const pending=b.wait(id,2)
 adapter.notify('prompt',34)
 assert.equal(b.read(id).prompt.issue,'input_not_detected')
 adapter.notify('prompt',0)
 const cleared=await pending
 assert.equal(cleared.prompt,undefined)
 assert.ok(cleared.promptClearedAt)
 assert.equal(cleared.status,'waiting')
 assert.equal(cleared.delivery,'sent')
 adapter.notify('file','OK|a|b')
 assert.equal(b.read(id).status,'reported')
})
test('held keys before editing and missing editor both recover without duplicate delivery',async()=>{
 let checks=[25,0,0,0,0],codes=[12,0],events=[]
 const r=await guardedDispatch(()=>checks.shift(),()=>1,()=>codes.shift(),()=>true,(k,v)=>{if(k==='retry')events.push(v.code)},async()=>{})
 assert.equal(r,0)
 assert.deepEqual(events,[25,12])
 assert.equal(codes.length,0)
})
test('quota, confirmation, retry buttons and busy app block input before or after focus',async()=>{
 for(const code of [20,31,32,33,35,36,18])for(const checks of [[code],[0,code]]){
  assert.equal(await guardedDispatch(()=>checks.shift(),()=>1,()=>assert.fail(),()=>true,()=>{},async()=>{}),code)
 }
})
test('only a missing editor requests a fresh composer on next acquisition',async()=>{
 const actions=[],codes=[12,13,0]
 assert.equal(await guardedDispatch(()=>0,action=>{actions.push(action);return 1},()=>codes.shift(),()=>true,()=>{},async()=>{}),0)
 assert.deepEqual(actions,[undefined,'reopen',undefined])
})
test('a successful or uncertain send, draft failure and held key after typing never auto-resubmit',async()=>{
 for(const code of [0,14,15,16,17,18,20,23,24,25,26]){
  let calls=0
  assert.equal(await guardedDispatch(()=>0,()=>1,()=>{calls++;return code},()=>true,()=>{},async()=>{}),code)
  assert.equal(calls,1)
 }
})
test('access denial explains session consent without assuming authorization',t=>{
 const {b,adapter}=setup(t)
 const {id}=b.start({goal:'测试'})
 adapter.notify('dispatch_failed',17)
 const rec=b.read(id)
 assert.equal(rec.mode,'auto')
 assert.match(rec.reason,/权限不足.*明确授权.*mode=session.*UAC/)
 assert.equal(rec.sentAt,undefined)
 assert.throws(()=>b.start({goal:'测试',resumeId:id}))
})
test('preflight has a bounded retry budget and cancellation wins',async()=>{
 let checks=0,open=true
 assert.equal(await guardedDispatch(()=>{checks++;return 25},()=>1,()=>assert.fail(),()=>true,()=>{},async()=>{}),25)
 assert.equal(checks,3)
 assert.equal(await guardedDispatch(()=>25,()=>1,()=>assert.fail(),()=>open,()=>{},async()=>{open=false}),11)
})
test('a prompt wakes the caller without losing the task, while only the log can report completion',async t=>{
 const {b,adapter}=setup(t)
 const {id}=b.start({goal:'测试'})
 adapter.notify('sent')
 const pending=b.wait(id,3)
 adapter.notify('prompt',31)
 const alert=await pending
 assert.equal(alert.prompt.code,31)
 assert.equal(alert.status,'waiting')
 adapter.notify('prompt',0)
 assert.equal(b.read(id).prompt,undefined)
 adapter.notify('prompt',32)
 adapter.notify('file','OK|写入|完成')
 assert.equal(b.read(id).prompt,undefined)
 assert.equal(b.read(id).status,'reported')
})
test('focus retries only before submit, never on unclear or failed delivery',async()=>{
 for(const delivery of [0,12,13,14,15,16,18,20]){
  let submissions=0
  const events=[],codes=[13,4]
  const result=await withFocus(()=>codes.shift(),()=>{submissions++;return delivery},()=>true,(key,v)=>events.push(v))
  assert.equal(result,delivery)
  assert.equal(submissions,1)
  assert.deepEqual(events,[{attempt:1,method:'unavailable'},{attempt:2,method:'shortcut'}])
 }
})
test('no focus or cancellation cannot dispatch input',async()=>{
 let count=0
 const unexpected=()=>assert.fail('unexpected submit')
 assert.equal(await withFocus(()=>{count++;return 13},unexpected,()=>true,()=>{}),13)
 assert.equal(count,2)
 let open=true
 assert.equal(await withFocus(()=>{open=false;return 1},unexpected,()=>open,()=>{}),11)
 assert.equal(await withFocus(()=>18,unexpected,()=>true,()=>{}),18)
})
test('resume reuses the exact file and text only for a known pre-enter failure',t=>{
 const {b,adapter}=setup(t)
 const goal='来一个做ppt的测试'
 const {id}=b.start({goal})
 const text=adapter.job.text
 adapter.notify('dispatch_failed',15)
 const rec=b.start({goal,resumeId:id})
 assert.equal(rec.id,id)
 assert.ok(adapter.job.resume)
 assert.equal(adapter.job.text,text)
 adapter.notify('dispatch_failed',23)
 assert.throws(()=>b.start({goal,resumeId:id}))
})
test('an unavailable foreground during recovery preserves the same draft and deadline',t=>{
 const {b,adapter}=setup(t)
 const goal='来一个做ppt的测试'
 const {id}=b.start({goal})
 adapter.notify('dispatch_failed',15)
 const original=b.read(id)
 assert.throws(()=>b.start({goal:'其他内容',resumeId:id}))
 b.start({goal,resumeId:id})
 adapter.notify('focus',{attempt:2,method:'unavailable'})
 adapter.notify('dispatch_failed',13)
 assert.equal(b.read(id).draftSince,original.draftSince)
 assert.throws(()=>b.start({goal:'其他内容',resumeId:id}))
 b.start({goal,resumeId:id})
 adapter.notify('focus',{attempt:1,method:'ready'})
 adapter.notify('dispatch_failed',13)
 assert.throws(()=>b.start({goal,resumeId:id}))
})
test('never resume an uncertain delivery or a completed task',t=>{
 const {b,adapter}=setup(t)
 for(const code of [16,20,14,24]){
  const {id}=b.start({goal:'测试'})
  adapter.notify('dispatch_failed',code)
  assert.throws(()=>b.start({goal:'测试',resumeId:id}))
 }
 const {id}=b.start({goal:'测试'})
 adapter.notify('sent')
 adapter.notify('timeout')
 assert.throws(()=>b.start({goal:'测试',resumeId:id}))
})
