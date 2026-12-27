import fs from 'node:fs'
import {join} from 'node:path'
import {homedir,tmpdir} from 'node:os'

const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i
export function threadFolder(id=process.env.CODEX_THREAD_ID,home=process.env.CODEX_HOME||join(homedir(),'.codex')){
  if(!id)return null
  if(typeof id!=='string'||!uuid.test(id))throw Error('无效的会话编号')
  // The desktop app uses a UTC date derived from the v7 thread ID.
  // Check this exact path only; never enumerate other threads or user folders.
  if(id[14]==='7'){
    const date=new Date(parseInt(id.replaceAll('-','').slice(0,12),16))
    const components=['visualizations',...date.toISOString().slice(0,10).split('-'),id]
    let candidate=home
    for(const part of components){
      candidate=join(candidate,part)
      const stat=fs.lstatSync(candidate,{throwIfNoEntry:false})
      if(!stat) return join(tmpdir(),'scaledive',id)
      if(!stat.isDirectory()||stat.isSymbolicLink())throw Error('对话目录无效或包含链接')
    }
    return candidate
  }
  return join(tmpdir(),'scaledive',id)
}

export const maxLogBytes=1024*1024
// Read only the task-specific file. Leave the original log available to the user.
export function inbox(id,dir){
  if(!/^[0-9a-f]{12}$/.test(id)||!dir)throw Error('需要本次对话目录及任务编号')
  const file=join(dir,'SD-'+id+'.txt')
  if(fs.lstatSync(file,{throwIfNoEntry:false}))throw Error('发现同名文件，已阻止重复使用。')
  let timer,previous,published,publishedStamp,closed=false
  function stop(){
    closed=true
    clearInterval(timer)
  }
  function readComplete(recheck=false){
    const folder=fs.lstatSync(dir)
    if(folder.isSymbolicLink()||!folder.isDirectory())return
    const stat=fs.lstatSync(file,{throwIfNoEntry:false})
    if(!stat?.isFile()||stat.isSymbolicLink()||stat.nlink!==1||!stat.size)return
    const version=[stat.dev,stat.ino,stat.size,stat.mtimeMs,stat.ctimeMs].join(':')
    if(!recheck && version===published)return
    if(stat.size>maxLogBytes)return {oversize:true,version,stamp:version}
    const fd=fs.openSync(file,'r')
    try{
      const opened=fs.fstatSync(fd)
      if(stat.ino!==opened.ino||stat.dev!==opened.dev||!opened.isFile()||opened.nlink!==1)return
      const buf=Buffer.alloc(stat.size+1)
      const size=fs.readSync(fd,buf,0,buf.length,0)
      if(size!==stat.size || fs.fstatSync(fd).mtimeMs!==stat.mtimeMs)return
      const encoding=buf[0]===255 && buf[1]===254?'utf-16le':'utf-8'
      const text=new TextDecoder(encoding,{fatal:true}).decode(buf.subarray(0,size))
      const end=/(?:^|\n)[ \t]*END(?: ([a-f0-9]{12}))?\s*$/u.exec(text)
      if(!end || (end[1] && end[1]!==id)){
        // Publish only closed lines from explicitly journalled tasks.
        if(!/^PROGRESS\r?\n/.test(text))return
        const entries=text.slice(text.indexOf('\n')+1,text.lastIndexOf('\n')).trim()
        if(!entries)return
        return {progress:entries,version,stamp:version+text}
      }
      // A matching footer completes the file, even when its body is malformed.
      return {body:text.slice(0,end.index).trim().replace(/\r\n/g,'\n'),stamp:version+text}
    }finally{fs.closeSync(fd)}
  }
  function sample(accept,progress){
    if(closed)return
    let current
    try{current=readComplete()}catch{previous=undefined;return}
    const stable=current && current.stamp===previous
    previous=current?.stamp
    if(!stable)return
    if(current.progress){
      published=current.version
      publishedStamp=current.stamp
      progress(current.progress)
      return
    }
    stop()
    accept(current.body,current.oversize)
  }
  function reply(number,answer){
    if(closed || !Number.isInteger(number) || number<1 || number>8 ||
       !publishedStamp || readComplete(true)?.stamp!==publishedStamp)throw Error('日志已变动或任务已结束，请重新读取')
    const path=file+'.'+number+'.txt'
    fs.writeFileSync(path,answer+'\nEND\n',{flag:'wx',mode:0o600})
    return path
  }
  return {file,stop,reply,listen(accept,progress){timer=setInterval(()=>sample(accept,progress),350)}}
}
