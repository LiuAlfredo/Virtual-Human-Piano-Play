import {createServer} from 'node:http'
import {createReadStream,readFileSync,readdirSync,statSync,mkdirSync} from 'node:fs'
import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import {library,score,performance as perform} from './src/music.mjs'
import {models} from './src/models.mjs'
import {themes} from './src/themes.mjs'
import {settings} from './src/publish.mjs'
import {samplesFor} from './src/samples.mjs'
import {sources,search,download} from './src/online.mjs'
import {arrange,inspectMidi} from './src/arrange.mjs'

const output=process.env.PRISM_EXPORTS||'exports'
mkdirSync(output,{recursive:true})
const html=readFileSync('studio.html')
const results=new Map(),scores=new Map()
const movieName=/^[a-z]+\d*-[a-z]+-(?:(?:portrait|landscape)-(?:douyin|tiktok)-[a-z]+-(?:loop|once)-(?:auto|\d+)-(?:title\d+-)?)?\d+\.mp4$/
let job=null,cover

async function prepare(song){
  if(!song.source)return {duration:20,maxStart:score(song.id).at(-1).onMs/1000,autoStart:0}
  // Reuse the downloaded score between listening, moving the slider and export.
  if(!scores.has(song.id)){
    const bytes=await download(song)
    scores.set(song.id,{bytes,...inspectMidi(bytes)})
    if(scores.size>5)scores.delete(scores.keys().next().value)
  }
  return scores.get(song.id)
}
const arrangeSong=(song,bytes,start)=>perform(song.source?arrange(bytes,start):score(song.id,start))
const reason=e=>e.name==='TimeoutError'||e.message==='fetch failed'?'取谱超时或网络异常':e.message.slice(0,120).replace(/[\r\n]/g,' ')

async function render(song,style,options,preview){
  job={id:song.id,song,style,options,preview,frame:0,state:'working',stage:song.source?'正在取谱':'编排双手指法'}
  if(process.env.PRISM_EXPORTS)console.log('PRISM_BUSY')
  try{
    const {bytes}=await prepare(song)
    const notes=arrangeSong(song,bytes,options.start)
    job.stage=preview?'绘制封面':'正在准备画面和声音'
    await encode({song,style,options,preview,notes})
    job.state='done'
    if(!preview)job.frame=1200
  }catch(e){
    job.state='error'
    job.error=job.error||reason(e)
  }finally{
    if(process.env.PRISM_EXPORTS)console.log('PRISM_IDLE')
  }
}
function encode(input){
  const child=spawn(process.execPath,['render.mjs','--studio',input.style],{windowsHide:true})
  child.stdin.on('error',console.error)
  child.stdin.end(JSON.stringify(input))
  const timer=setTimeout(()=>{job.error='取谱或编排超时';child.kill()},90000)
  const lines=createInterface({input:child.stdout})
  lines.on('line',line=>{
    if(line.startsWith('COVER ')){
      cover=Buffer.from(line.slice(6),'base64')
      job.cover='preview-'+Date.now()+'.jpg'
      return
    }
    console.log(line)
    if(line.startsWith('STAGE '))job.stage=line.slice(6)
    if(line.startsWith('FAIL '))job.error=line.slice(5)
    if(line.startsWith('FRAME ')){
      clearTimeout(timer)
      job.stage='正在渲染'
      job.frame=Number(line.slice(6))
    }
    if(line.startsWith('DONE ')) job.file=line.slice(5)
  })
  child.stderr.on('data',data=>process.stderr.write(data))
  return new Promise((resolve,reject)=>{
    child.on('error',e=>{clearTimeout(timer);reject(e)})
    child.on('close',code=>{
      clearTimeout(timer)
      if(code===0&&(input.preview?job.cover:job.file))resolve()
      else reject(Error('渲染失败，请检查本机浏览器和显卡'))
    })
  })
}
function sendMovie(req,res,file){
  const path=output+'/'+file
  const size=statSync(path).size
  const range=req.headers.range?.match(/^bytes=(\d+)-(\d*)$/)
  const start=range?Number(range[1]):0
  const end=range?.[2]?Math.min(size-1,Number(range[2])):size-1
  if(start>end){res.writeHead(416,{'Content-Range':'bytes */'+size}).end();return}
  res.setHeader('Content-Type','video/mp4')
  res.setHeader('Accept-Ranges','bytes')
  if(range)res.setHeader('Content-Range','bytes '+start+'-'+end+'/'+size)
  res.writeHead(range?206:200,{'Content-Length':end-start+1})
  const stream=createReadStream(path,{start,end})
  res.on('close',()=>stream.destroy())
  stream.on('error',()=>res.destroy())
  stream.pipe(res)
}
const server=createServer(async(req,res)=>{
  const fail=code=>res.writeHead(code).end()
  const json=value=>res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(value))
  if(req.headers.host!==server.address().address+':'+server.address().port)return fail(403)
  const path=req.url.slice(1)
  if(req.method==='POST'){
    if(req.headers.origin!=='http://'+req.headers.host)return fail(403)
    const [action,id,style]=path.split('/')
    const song=library.find(s=>s.id===id)||results.get(id)
    if(!['range','listen','render','cover'].includes(action)||path!==action+'/'+id+'/'+style||!song||!models.some(m=>m.id===style))return fail(404)
    try{
      let body=''
      req.setEncoding('utf8')
      for await(const data of req){
        body+=data
        if(body.length>4096)return fail(413)
      }
      const options=settings(song,JSON.parse(body||'{}'),themes)
      if(action==='range'||action==='listen'){
        const {bytes,...info}=await prepare(song)
        if(action==='range')return json(info)
        const notes=arrangeSong(song,bytes,options.start)
        return json({notes,samples:samplesFor(notes),loop:options.loop})
      }
      if(job?.state==='working')return fail(409)
      render(song,style,options,action==='cover')
      return res.writeHead(202).end()
    }catch(e){return res.writeHead(400,{'Content-Type':'text/plain;charset=utf-8'}).end(reason(e))}
  }
  if(path==='')return res.writeHead(200,{'Content-Type':'text/html;charset=utf-8'}).end(html)
  if(path==='audio.js'||path==='publish.mjs')return res.writeHead(200,{'Content-Type':'text/javascript'}).end(readFileSync('src/'+path))
  if(path.startsWith('search?')){
    if(req.headers['x-prism']!=='search')return fail(403)
    const params=new URLSearchParams(path.slice(7))
    const source=params.get('source'),q=params.get('q')?.trim()
    if(!Object.hasOwn(sources,source)||!q||q.length>80)return fail(400)
    try{
      const rows=await search(source,q)
      for(const row of rows){
        results.delete(row.id)
        results.set(row.id,row)
        if(results.size>800)results.delete(results.keys().next().value)
      }
      return res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(rows))
    }catch(e){console.error(source,e.message);return fail(502)}
  }
  if(path==='status'){
    const files=readdirSync(output).filter(f=>movieName.test(f)).sort().reverse()
    return json({songs:library,job,models,files,sources,themes})
  }
  if(path===job?.cover&&cover)return res.writeHead(200,{'Content-Type':'image/jpeg'}).end(cover)
  if(/-(douyin|tiktok)\.jpg$/.test(path)&&movieName.test(path.replace(/-(douyin|tiktok)\.jpg$/,'.mp4'))){
    let bytes
    try{bytes=readFileSync(output+'/'+path)}catch{return fail(404)}
    return res.writeHead(200,{'Content-Type':'image/jpeg'}).end(bytes)
  }
  if(themes.some(t=>path==='themes/'+t.id+'.jpg')){
    if(!readdirSync('assets/themes').includes(path.slice(7)))return fail(404)
    return res.writeHead(200,{'Content-Type':'image/jpeg'}).end(readFileSync('assets/'+path))
  }
  if(/^[a-z]+-[a-z]+\.jpg$/.test(path)&&readdirSync('assets/covers').includes(path)){
    return res.writeHead(200,{'Content-Type':'image/jpeg'}).end(readFileSync('assets/covers/'+path))
  }
  if(movieName.test(path)&&readdirSync(output).includes(path)){
    try{return sendMovie(req,res,path)}catch{return fail(404)}
  }
  return fail(404)
})
server.listen(0,'127.0.0.1',()=>{
  const url='http://127.0.0.1:'+server.address().port+'/'
  if(process.env.PRISM_EXPORTS)console.log('PRISM_URL '+url)
  else console.log('钢琴影室已启动  '+url+'   关闭此窗口可停止服务')
  if(!process.argv.includes('--no-open'))spawn('explorer.exe',[url],{windowsHide:true})
})
