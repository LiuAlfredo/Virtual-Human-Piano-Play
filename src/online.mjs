import iconv from 'iconv-lite'

const cloud='https://www.midiclouds.com'
const bit='https://bitmidi.com'
const ham='https://www.hamienet.com'
export const sources={cloud:'MIDI云',bit:'BitMidi',ham:'HamieNET'}

// Chinese queries also match the names used by international archives.
const aliases={
  天空之城:['Laputa','Castle in the Sky'],千与千寻:['Spirited Away'],永远同在:['Itsumo Nando Demo','Always With Me'],
  风之甬道:['The Path of the Wind'],菊次郎的夏天:['Kikujiro'],
  龙猫:['Totoro'],幽灵公主:['Mononoke'],哈尔的移动城堡:['Howl','Howl’s Moving Castle'],
  人生的旋转木马:['Merry Go Round of Life'],久石让:['Hisaishi'],宫崎骏:['Ghibli'],
  你的名字:['Kimi no Na wa','Your Name'],火影忍者:['Naruto'],海贼王:['One Piece'],名侦探柯南:['Detective Conan'],
  鬼灭之刃:['Demon Slayer'],进击的巨人:['Attack on Titan'],新世纪福音战士:['Evangelion'],犬夜叉:['Inuyasha'],
  灌篮高手:['Slam Dunk'],哆啦A梦:['Doraemon'],最终幻想:['Final Fantasy'],星球大战:['Star Wars'],
  加勒比海盗:['Pirates of the Caribbean'],哈利波特:['Harry Potter'],泰坦尼克号:['Titanic'],我心永恒:['My Heart Will Go On'],
  冰雪奇缘:['Frozen'],狮子王:['Lion King'],周杰伦:['Jay Chou'],晴天:['Qing Tian','Sunny Day'],
  七里香:['Qi Li Xiang','Common Jasmine Orange'],青花瓷:['Qing Hua Ci','Blue and White Porcelain'],
  夜曲:['Ye Qu','Nocturne'],月亮代表我的心:['Yue Liang Dai Biao Wo De Xin','The Moon Represents My Heart'],
  卡农:['Canon in D'],致爱丽丝:['Fur Elise','For Elise'],欢乐颂:['Ode to Joy'],梦中的婚礼:['Mariage d Amour'],十年:['Ten Years']
}
const compact=s=>s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')
const artists=new Set(['周杰伦','久石让','宫崎骏'])
function labels(title){
  const name=title.replace(/\s*[-_–（(【]\s*(钢琴|piano|原琴|简易|独奏).*$/i,'').replace(/\.mid$/i,'').trim()||title
  const known=Object.keys(aliases).find(k=>!artists.has(k)&&(name===k||name.startsWith(k+'_')||name.startsWith(k+'-')||name.endsWith(' '+k)||name.endsWith('-'+k)))
  if(known)return {zh:known,en:aliases[known].at(-1)}
  const norm=compact(name)
  const matched=Object.keys(aliases).find(k=>!artists.has(k)&&aliases[k].some(v=>compact(v)===norm))
  if(matched)return {zh:matched,en:aliases[matched].at(-1)}
  if(/laputa/i.test(name)&&/castle in the sky|theme song/i.test(name)){
    const part=name.split(/\s+-\s+/).at(-1)
    return {zh:'天空之城',en:/laputa|castle in the sky/i.test(part)?'Castle in the Sky':part}
  }
  return {zh:name,en:/[a-z]/i.test(name)&&!/[\u3400-\u9fff]/.test(name)?name:'Piano Solo'}
}
const clean=s=>String(s??'').replace(/&#(\d{1,6});/g,(_,n)=>String.fromCodePoint(+n))
  .replaceAll('&amp;','&').replace(/[\u0000-\u001f]/g,' ').replace(/\.midi?$/i,'').trim().slice(0,128)

async function get(url,limit=4*1024*1024,signal){
  const timeout=AbortSignal.timeout(11500)
  const response=await fetch(url,{redirect:'error',signal:signal?AbortSignal.any([signal,timeout]):timeout})
  if(!response.ok)throw Error('曲谱站返回 HTTP '+response.status)
  const chunks=[]
  let length=0
  for await(const block of response.body){
    if((length+=block.length)>limit)throw Error('文件过大')
    chunks.push(block)
  }
  return Buffer.concat(chunks)
}
const json=async (url,signal)=>JSON.parse(await get(url,undefined,signal))
const html=async (url,signal)=>iconv.decode(await get(url,1024*1024,signal),'gbk')
export function parseCloud(text){
  const rows=[...text.matchAll(/href=["']?thread-(\d+)-1-1\.html["']?>([^<]+)<\/a>/gi)]
  if(!rows.length&&!/没有找到|未找到/.test(text))throw Error('曲谱站暂时无法搜索')
  return rows.map(([,key,title])=>({key,title:clean(title),url:cloud+'/thread-'+key+'-1-1.html',info:'试听谱 · #'+key}))
}

export async function search(source,query){
  const alias=Object.keys(aliases).find(k=>k.toLowerCase()===query.toLowerCase())
  const term=alias?aliases[alias][0]:query
  const q=encodeURIComponent(term)
  let rows
  if(source==='cloud'){
    const gbk=Array.from(iconv.encode(query,'gbk'),n=>'%'+n.toString(16).padStart(2,'0')).join('')
    rows=parseCloud(await html(cloud+'/Search?menu=Result&Keywords='+gbk+'&Item=Topic&SortBy=Desc'))
  }else if(source==='bit'){
    const data=await json(bit+'/api/midi/search?q='+q)
    rows=data.result.results.map(r=>({key:r.id,title:clean(r.name),url:bit+'/'+encodeURIComponent(r.slug),info:'MIDI'}))
  }else if(source==='ham'){
    const data=await json(ham+'/api/tracks?limit=15&q='+q)
    rows=data.filter(r=>{
      const duration=r.durationSec??(r.duration?String(r.duration).split(':').reduce((s,t)=>s*60+Number(t),0):null)
      return duration==null||duration>=19
    }).map(r=>({
      key:r.id,title:clean(r.title),url:ham+'/track/'+r.id,info:[clean(r.artist),clean(r.duration)].filter(Boolean).join(' · ')||'MIDI'
    }))
  }else throw Error('未知来源')
  const seen=new Set()
  return rows.filter(r=>{
    if(!/^\d{1,16}$/.test(r.key)||!r.title||seen.has(r.key))return false
    // Some archives return a hit for any single word of a transliterated song title.
    if(source!=='cloud'&&!compact(r.title+' '+r.info).includes(compact(term)))return false
    seen.add(r.key)
    return true
  }).sort((a,b)=>Number(/钢琴|piano/i.test(b.title))-Number(/钢琴|piano/i.test(a.title))).slice(0,12)
    .map(({key,title,url,info})=>({id:source+key,source,title,url,...labels(title),author:sources[source],part:info}))
}

export async function download(song,signal){
  const {source,id}=song
  const key=id.slice(source.length)
  if(!/^\d{1,16}$/.test(key))throw Error('曲目编号无效')
  let url
  if(source==='bit')url=bit+'/uploads/'+key+'.mid'
  if(source==='cloud'){
    const post=await html(cloud+'/thread-'+key+'-1-1.html',signal)
    const files=[...post.matchAll(/data-d="(\d{4}-\d{1,2})"\s+data-f="(\w+)"[^>]*>(?:<img[^>]*>)?([^<]*)/gi)]
    if(!files.length)throw Error('该帖没有公开试听谱，可能需要登录或积分')
    if(files.length>1)throw Error('该帖是曲集，请选单曲版本')
    url=cloud+'/DemoFile/'+files[0][1]+'/'+files[0][2]+'.mid'
  }
  if(source==='ham'){
    const track=await json(ham+'/api/tracks/'+key,signal)
    const path=track.cleanMidiPath||track.midiPath
    if(!/^\/storage\/tracks\/midi(?:_cleaned)?\/\d+\/\d+\.mid(?:\?|$)/.test(path))throw Error('暂无公开 MIDI')
    url=ham+path
  }
  const bytes=await get(url,2*1024*1024,signal)
  if(bytes.toString('latin1',0,4)!=='MThd')throw Error('该版本没有公开 MIDI')
  return bytes
}
