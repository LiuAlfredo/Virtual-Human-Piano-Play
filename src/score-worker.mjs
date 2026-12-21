import {readFileSync} from 'node:fs'
import {parentPort,workerData} from 'node:worker_threads'
import {arrangeMidi,midiInfo,readMidi,selectMidi,suggestions} from './arrange.mjs'
import {performance} from './music.mjs'
import {player} from './player.js'

let rig,kernel
async function audit(notes,seconds){
  rig??=Uint8Array.from(readFileSync('assets/hand.glb')).buffer
  kernel??=readFileSync('vendor/etude/kernel.wasm')
  const motion=await player(notes,rig,kernel,false,false,seconds,()=>parentPort?.postMessage({progress:true}))
  const rows=motion.audit(),expected=new Map(notes.map(n=>[n.id,n]))
  const bad=[]
  for(const row of rows){
    const n=expected.get(row.id)
    if(!n||row.pitch!==n.pitch||row.ms!==n.onMs||!row.onKey||!(row.errorMm<3))bad.push(row.id)
    expected.delete(row.id)
  }
  bad.push(...expected.keys())
  let conflicts=0
  for(const {track} of motion.parts)for(const list of Object.values(track.byFinger)){
    for(let i=1;i<list.length;i++){
      if(list[i].on<list[i-1].off){
        conflicts++
        bad.push(list[i].id)
      }
    }
  }
  return {bad,conflicts,maxErrorMm:Math.max(0,...rows.map(r=>r.errorMm)),contacts:motion.contacts}
}

export async function validateMidi(data,start,mode){
  let report
  const excluded=[]
  for(let variant=0;variant<4;variant++){
    const take=arrangeMidi(data,start,{mode,variant,excluded})
    const notes=performance(take.notes,take.seconds)
    let result
    try{result=await audit(notes,take.seconds)}catch(error){
      if(!error.message.includes('指法分配不完整'))throw error
      continue
    }
    report=result
    if(!result.bad.length){
      Object.assign(take.report,{maxErrorMm:result.maxErrorMm,conflicts:result.conflicts})
      return {...take,notes:notes.map(n=>({...n,keyOffMs:result.contacts.get(n.id).off}))}
    }
    if(variant===2){
      for(const id of result.bad){
        const failed=notes.find(n=>n.id===id)
        if(!failed||failed.added)continue
        const chord=notes.filter(n=>!n.added&&n.sourceTick===failed.sourceTick).sort((a,b)=>a.pitch-b.pitch)
        if(chord[0]!==failed&&chord.at(-1)!==failed)excluded.push({pitch:failed.pitch,tick:failed.sourceTick})
      }
      if(!excluded.length)break
    }
  }
  const detail=report?'（偏差 '+report.maxErrorMm+' mm，冲突 '+report.conflicts+'）':''
  throw Error('双手触键检查失败'+detail+'，请调整起点或减少音轨')
}

async function solve({bytes,tracks,start,mode,range,length}){
  const data=selectMidi(readMidi(bytes),tracks,length)
  if(!range&&start!==null)return validateMidi(data,start,mode)
  const candidates=[],attempted=new Map()
  let primary
  let error='有效旋律不足 12 秒或所选起点包含长休止'
  for(const list of suggestions(data)){
    for(const candidate of list){
      if(candidates.some(c=>Math.abs(c.start-candidate.start)<4))continue
      if(attempted.has(candidate.start))continue
      if(attempted.size>=8)break
      try{
        const take=await validateMidi(data,candidate.start,mode)
        attempted.set(candidate.start,true)
        primary??=take
        candidates.push(candidate)
        if(!range)return primary
        break
      }catch(e){
        attempted.set(candidate.start,false)
        error=e.message
      }
    }
  }
  const failure='可用谱长 '+data.duration.toFixed(2)+' 秒。'+error+'。请选择其他音轨或尝试手动起点。'
  if(!range)throw Error(failure)
  return {primary,info:{...midiInfo(data),autoStart:primary?.start??null,actualFirstNote:primary?.firstNote,
    candidates,recommendationError:primary?undefined:failure}}
}

if(parentPort){
  try{parentPort.postMessage({data:await solve(workerData)})}
  catch(error){parentPort.postMessage({error:error.message??String(error)})}
}
