import {existsSync,mkdirSync,readFileSync,renameSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {createHash,randomUUID} from 'node:crypto'

export function openWorkspace(output){
  const root=join(output,'.prism')
  const file=join(root,'workspace.json')
  const scores=join(root,'midi')
  const copies=join(root,'library-midi')
  mkdirSync(scores,{recursive:true})
  const state=existsSync(file)?JSON.parse(readFileSync(file,'utf8')):{version:1,library:{},queue:[],presets:[],paused:false}
  if(state.version!==1)throw Error('作品工作区版本不受支持')
  function persist(){
    const temporary=file+'.tmp'
    writeFileSync(temporary,JSON.stringify(state,null,2))
    renameSync(temporary,file)
  }
  const midiPath=(id,folder=scores)=>{
    if(!/^[a-f\d]{64}$/.test(id))throw Error('MIDI 标识无效')
    return join(folder,id+'.mid')
  }
  function remember(contentId,bytes,folder=scores){
    const path=midiPath(contentId,folder)
    if(!existsSync(path))writeFileSync(path,bytes,{flag:'wx'})
  }
  function get(contentId,reference){
    const bytes=readFileSync(reference||midiPath(contentId))
    if(bytes.length>2*1024*1024||createHash('sha256').update(bytes).digest('hex')!==contentId)throw Error('曲谱源文件与项目记录不符')
    return bytes
  }
  function getLibrary(entry){
    const {contentId}=entry.song
    const copy=midiPath(contentId,copies)
    return get(contentId,entry.reference??(existsSync(copy)?copy:undefined))
  }
  function track(song,{reference,bytes}={}){
    if(bytes&&!reference){
      mkdirSync(copies,{recursive:true})
      remember(song.contentId,bytes,copies)
    }
    state.library[song.id]={song,lastUsed:Date.now(),favorite:state.library[song.id]?.favorite??false,...(reference?{reference}:{})}
    persist()
  }
  function queue(song,style,options,bytes){
    if(bytes)remember(song.contentId,bytes)
    const item={id:randomUUID(),song,style,options,status:'waiting',created:Date.now()}
    state.queue.push(item)
    persist()
    return item.id
  }
  return {state,persist,remember,get,getLibrary,track,queue}
}
