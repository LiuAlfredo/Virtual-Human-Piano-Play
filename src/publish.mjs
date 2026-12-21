export const qualityPresets={
  quick:{label:'快速分享',long:1920,short:1080,fps:30,preset:'veryfast',crf:18},
  standard:{label:'标准发布',long:1920,short:1080,fps:60,preset:'fast',crf:18},
  high:{label:'高清发布',long:2560,short:1440,fps:60,preset:'fast',crf:17},
  original:{label:'原画',long:2560,short:1440,fps:60,preset:'fast',crf:15},
  ultra:{label:'4K',long:3840,short:2160,fps:60,preset:'fast',crf:16}
}
const trialPreset={long:1280,short:720,fps:24,preset:'veryfast',crf:19}
export const platforms=['douyin','tiktok']
const duration=20
export const appearances={
  camera:{classic:'经典',cinema:'电影环绕',macro:'指尖微距',rise:'梦幻升空',hands:'双手追踪',rhythm:'节奏推进',top:'固定俯视',smart:'智能'},
  scene:{classic:'经典舞台',lake:'月光湖面',galaxy:'星空银河',garden:'樱花庭院'},
  hand:{crystal:'水晶',soft:'柔光',skin:'写实肤色',metal:'机械金属',stars:'星空粒子',silhouette:'剪影'},
  mode:{natural:'自然',original:'原谱',flourish:'华丽'},
  motion:{classic:'经典',expressive:'自然换位'},
  tone:{hall:'音乐厅',upright:'温暖立式',felt:'毛毡',crystal:'水晶',cinematic:'电影',vintage:'复古'},
  titleStyle:{classic:'经典',clean:'简洁',brush:'毛笔',off:'关闭片头'}
}
const defaults={camera:'classic',scene:'classic',hand:'crystal',mode:'natural',motion:'classic',tone:'hall',titleStyle:'classic'}

function appearance(options){
  const result={}
  for(const [key,value] of Object.entries(defaults)){
    const selected=options[key]??value
    if(!Object.hasOwn(appearances[key],selected))throw Error('演奏或视觉选项无效')
    result[key]=selected
  }
  const {intensity=1,titleStart=0,titleEnd=2.85,coverTimes={}}=options
  if(!Number.isFinite(intensity)||intensity<0||intensity>1||!Number.isFinite(titleStart)||!Number.isFinite(titleEnd)||titleStart<0||titleEnd>600||titleEnd<titleStart)
    throw Error('特效强度或片头时间无效')
  result.coverTimes={}
  for(const platform of platforms){
    const t=coverTimes?.[platform]??null
    if(t!==null&&(!Number.isFinite(t)||t<0||t>600))throw Error('封面时间无效')
    result.coverTimes[platform]=t
  }
  return {...result,intensity,titleStart,titleEnd}
}

// Shared by the studio, the renderer and the preview. Titles never become paths.
export function settings(song,options,themes){
  const {format='landscape',platform='douyin',theme='original',loop=false,start=null,zh=song.zh,en=song.en,
    quality='original',tracks,length=20,encoder='software',snapshot}=options
  const previewPlatform=platform==='both'?(options.previewPlatform??'douyin'):platform
  if(!['portrait','landscape'].includes(format)||![...platforms,'both'].includes(platform)||
    !platforms.includes(previewPlatform)||!Object.hasOwn(qualityPresets,quality)||
    !themes.some(t=>t.id===theme)||typeof loop!=='boolean')throw Error('画幅、平台、主题、画质或循环选项无效')
  if(start!==null&&(!Number.isFinite(start)||start<0||start>86400))throw Error('选段起点无效')
  if(![15,20,30,60,'full'].includes(length)||!['software','auto'].includes(encoder))throw Error('时长或编码选项无效')
  if(tracks!==undefined&&(!Array.isArray(tracks)||!tracks.length||tracks.length>256||tracks.some(t=>!Number.isInteger(t)||t<0||t>65534)))throw Error('音轨选项无效')
  if([zh,en].some(s=>typeof s!=='string'||s!==''&&!s.trim()||s.length>128||/[\u0000-\u001f]/.test(s))||!zh&&!en)throw Error('请至少保留一个标题，单个标题最多 128 个字符')
  return {format,platform,theme,loop,start:length==='full'?null:start,zh:zh.trim(),en:en.trim(),quality,previewPlatform,length,encoder,...appearance(options),
    ...(snapshot===undefined?{}:{snapshot}),
    ...(tracks===undefined?{}:{tracks:[...new Set(tracks)].sort((a,b)=>a-b)})}
}

export function presetStyle(options){
  const {zh,en,start,tracks,length,snapshot,seconds,...style}=options
  return style
}

export function edition(song,style,options){
  const {format='landscape',platform='douyin',theme='original',loop=false,start=null,zh=song.zh,en=song.en,
    quality='original',tracks,length=20,encoder='software'}=options
  const identity={format,platform,theme,loop,start,zh,en,quality,length,encoder,...appearance(options),...(tracks?.length?{tracks:[...new Set(tracks)].sort((a,b)=>a-b)}:{})}
  return JSON.stringify([4,song.id,song.contentId??null,style,identity])
}

export function dimensions(format,small=false,quality='original'){
  const {long,short}=small?trialPreset:qualityPresets[quality]
  return format==='portrait'?[short,long]:[long,short]
}

export function videoSpec(options,kind='render'){
  const small=kind!=='render'
  const [width,height]=dimensions(options.format,small,options.quality)
  const {fps,crf,preset}=small?trialPreset:qualityPresets[options.quality??'original']
  const full=options.seconds??(typeof options.length==='number'?options.length:duration)
  const seconds=kind==='trial'?Math.min(3,full):full
  const frameRate=kind==='preview'?30:fps
  return {width,height,fps:frameRate,crf,preset,seconds,frames:kind==='cover'?0:frameRate*seconds}
}
