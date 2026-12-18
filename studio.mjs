import {createServer} from 'node:http'
import {createReadStream,readFileSync,readdirSync,statSync,mkdirSync} from 'node:fs'
import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import {library} from './src/music.mjs'
import {models} from './src/models.mjs'
import {sources,search} from './src/online.mjs'

const output=process.env.PRISM_EXPORTS||'exports'
mkdirSync(output,{recursive:true})
const html=readFileSync('studio.html')
const results=new Map()
let job=null
function render(song,style){
  const {id,source}=song
  const child=spawn(process.execPath,['render.mjs',source?'--online':id,style],{windowsHide:true})
  job={id,song,style,frame:0,state:'working',stage:source?'正在取谱':'编排双手指法'}
  if(process.env.PRISM_EXPORTS)console.log('PRISM_BUSY')
  child.stdin.on('error',console.error)
  child.stdin.end(source?JSON.stringify(song):'')
  const timer=setTimeout(()=>{job.error='取谱或编排超时';child.kill()},90000)
  const lines=createInterface({input:child.stdout})
  lines.on('line',line=>{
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
  child.on('error',console.error)
  child.on('close',code=>{
    clearTimeout(timer)
    job.state=code===0&&job.file?'done':'error'
    if(job.state==='done')job.frame=1200
    if(process.env.PRISM_EXPORTS)console.log('PRISM_IDLE')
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
  if(req.headers.host!==server.address().address+':'+server.address().port)return fail(403)
  const path=req.url.slice(1)
  if(req.method==='POST'){
    if(req.headers.origin!=='http://'+req.headers.host)return fail(403)
    const [,id,style]=path.split('/')
    const song=library.find(s=>s.id===id)||results.get(id)
    if(path!=='render/'+id+'/'+style||!song||!models.some(m=>m.id===style))return fail(404)
    if(job?.state==='working')return fail(409)
    render(song,style)
    return res.writeHead(202).end()
  }
  if(path==='')return res.writeHead(200,{'Content-Type':'text/html;charset=utf-8'}).end(html)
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
    const files=readdirSync(output).filter(f=>/^[a-z]+\d*-[a-z]+-\d+\.mp4$/.test(f)).sort().reverse()
    return res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify({songs:library,job,models,files,sources}))
  }
  if(/^[a-z]+-[a-z]+\.jpg$/.test(path)&&readdirSync('assets/covers').includes(path)){
    return res.writeHead(200,{'Content-Type':'image/jpeg'}).end(readFileSync('assets/covers/'+path))
  }
  if(/^[a-z]+\d*-[a-z]+-\d+\.mp4$/.test(path)&&readdirSync(output).includes(path)){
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
