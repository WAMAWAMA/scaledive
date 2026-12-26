import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import {fileURLToPath} from 'node:url'
import {setTimeout as delay} from 'node:timers/promises'

function run(name,args=[],resident=false){
  const p=spawn(fileURLToPath(new URL(name+'.exe',import.meta.url)),args,
    resident?{detached:true,windowsHide:true,stdio:'ignore'}:{stdio:['pipe','pipe','ignore']})
  p.stdin?.on('error',()=>{})
  if(resident)p.unref()
  return p
}
function request(text,deadline,pid){
  return [Buffer.from(text).toString('base64'),(BigInt(deadline)+62135596800000n)*10000n,pid].join(' ')+'\n'
}
function command(action,payload=''){
  return new Promise(resolve=>{
    const p=run('Receipt',[action])
    p.on('error',()=>resolve(19))
    p.on('close',code=>resolve(code??16))
    p.stdin.end(payload)
  })
}
function focus(action){
  return new Promise(resolve=>{
    const p=run('Focus',action?[action]:[])
    const timer=setTimeout(()=>p.kill(),action?4000:10500)
    p.stdin.end()
    p.once('error',()=>resolve(18))
    p.once('close',code=>{clearTimeout(timer);resolve(code??(action?18:13))})
  })
}
const methods=['ready','visible_window','application','activated_window','shortcut']
export function promptInfo(signal){
  if(signal===35 || signal===36)return {
    code:33,issue:'input_not_detected',stopAvailable:signal===36,
    reason:signal===36?'Skydive 未检测到键盘或鼠标输入，仍有停止按钮。请核对旧任务，避免重复执行。':
      'Skydive 未检测到键盘或鼠标输入，未识别到唯一的停止按钮。'
  }
  if([31,32,33].includes(signal))return {code:signal}
}
export function describeProbe(signal){
  const prompt=promptInfo(signal)
  const interfaceState=({0:'no_prompt_detected',20:'busy',31:'usage_prompt',32:'continue',33:'retry',34:'unreadable'})[prompt?.code??signal]??'unknown'
  return prompt?{interfaceState,prompt:{...prompt,action:'await_user'}}:{interfaceState}
}
// Read only. After an observed blockage require two clear probes before returning ready.
export async function waitForClear(probe,seconds,sleep=delay){
  if(!Number.isInteger(seconds)||seconds<0||seconds>45)throw Error('等待秒数应在 0–45 之间')
  const until=Date.now()+seconds*1000
  let state=await probe()
  if(!seconds || !['retry','busy'].includes(state.interfaceState))return state
  let clear=false
  while(Date.now()<until){
    await sleep(Math.min(1500,Math.max(0,until-Date.now())))
    const next=await probe()
    if(next.interfaceState==='no_prompt_detected'){
      if(clear)return next
      clear=true
    }else{
      if(next.interfaceState!=='busy' && (next.interfaceState!=='retry' || state.interfaceState!=='retry'))return next
      state=next
      clear=false
    }
  }
  return clear?{...state,clearPending:true}:state
}
// Recovery is strictly before submission. Never use a missing receipt to justify a retry.
export async function withFocus(acquire,submit,active,notify){
  for(let attempt=1;attempt<=2;attempt++){
    if(!active())return 11
    const code=await acquire()
    if(!active())return 11
    notify('focus',{attempt,method:methods[code]??'unavailable'})
    if(methods[code])return submit()
    if(code!==13)return code
  }
  return 13
}
// Only retry a preflight or an explicit failure that preceded writing the draft.
// The native worker already waits for stable keys/focus after editing.
export async function guardedDispatch(probe,acquire,submit,active,notify,sleep=delay){
  let retries=0,reopen=false
  for(;;){
    if(!active())return 11
    let code=await probe('before')
    if(!active())return 11
    let handed=false
    if(code===0)code=await withFocus(()=>{
      const action=reopen?'reopen':undefined
      reopen=false
      return acquire(action)
    },async()=>{
      const check=await probe('before')
      if(!active())return 11
      if(check!==0)return check
      handed=true
      return submit()
    },active,notify)
    if(!active() || retries>=2 || !(code===12 || code===13 || (!handed && code===25)))return code
    reopen=code===12
    notify('retry',{attempt:++retries,code})
    await sleep(retries*1200)
  }
}
export class Windows {
  info(){return this.connected?{resident:true}:null}
  async status(){
    const code=await command('status')
    this.connected=code===0
    return {resident:this.connected,code}
  }
  async inspectStatus(seconds=0){
    return waitForClear(async()=>{
      const s=await this.status()
      if(s.resident)Object.assign(s,describeProbe(await command('probe')))
      return s
    },seconds)
  }
  async end(){
    const code=await command('stop')
    this.connected=false
    return {closed:code===0||code===21,code,skydiveStopped:'unknown'}
  }
  async connect(mode,active){
    const status=await this.status()
    if(status.resident || status.code!==21 || mode!=='session' || !active())return status.code
    const tray=run('Receipt',['session'],true)
    let error=false
    tray.on('error',()=>{error=true})
    while(active()){
      await delay(250)
      if(error || (tray.exitCode!==null && tray.exitCode!==22))return 19
      const result=await this.status()
      if(result.resident)return 0
      if(result.code!==21)return result.code
    }
    return 11
  }
  launch({id,timeout,mode,text,direct,resume},notify){
    const form=run('Receipt',[id,direct?'headless':String(timeout)])
    const limit=Date.now()+timeout*1000
    let open=true,sent=false,normal,timer
    const inspect=async action=>{
      if(!this.connected)return focus(action)
      const code=await command('probe')
      if(code!==0 && code!==34)return code
      return action==='before'?focus(action):code
    }
    const active=()=>open && Date.now()<limit && form.exitCode===null
    const watch=async()=>{
      if(!active() || !sent)return
      const code=await inspect('probe')
      if(!active())return
      const prompt=promptInfo(code)
      notify('prompt',prompt || [0,20].includes(code)?code:34)
      if(active())timer=setTimeout(watch,prompt?1500:6000)
    }
    const deliver=code=>{
      if(!open)return
      if(code!==0)notify('dispatch_failed',code)
      else{sent=true;notify('sent');if(active())timer=setTimeout(watch,2500)}
    }
    form.on('error',()=>notify('launch_failed'))
    form.on('close',()=>notify('window_closed'))
    const dispatch=async()=>{
      const payload=(resume?'resume:':'')+request(text,limit,form.pid)
      const code=await this.connect(mode,active)
      if(!active())return
      if(code===0){
        notify('resident')
        const reply=await guardedDispatch(inspect,focus,()=>command('submit',payload),active,notify)
        if(reply===21)this.connected=false
        deliver(reply)
      }else if(code===21 && mode==='auto'){
        const acquired=await guardedDispatch(focus,focus,()=>0,active,notify)
        if(acquired!==0 || !active()){deliver(acquired||11);return}
        normal=run('Dispatch')
        normal.on('error',()=>deliver(19))
        normal.on('close',code=>deliver(code??16))
        createInterface({input:normal.stdout}).on('line',line=>{
          if(active()&&line==='open'){
            const launcher=run('Receipt',['open'])
            launcher.on('error',()=>deliver(19))
            launcher.stdin.end()
          }
        })
        normal.stdin.end(payload)
      }else deliver(code)
    }
    createInterface({input:form.stdout}).on('line',line=>{
      if(!open)return
      if(line==='ready')dispatch().catch(()=>deliver(16))
      else if(line.startsWith('receipt ') && sent)notify('receipt',Buffer.from(line.slice(8),'base64').toString('utf8'))
      else if(['cancelled','timeout'].includes(line))notify(line)
    })
    return ()=>{
      open=false
      clearTimeout(timer)
      form.stdin.end()
      if(normal && normal.exitCode===null)normal.kill()
    }
  }
}
