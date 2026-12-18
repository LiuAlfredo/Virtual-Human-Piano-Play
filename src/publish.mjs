// Shared by the studio, the renderer and the preview. Titles never become paths.
export function settings(song,options,themes){
  const {format='landscape',platform='douyin',theme='original',loop=false,start=null,zh=song.zh,en=song.en}=options
  if(!['portrait','landscape'].includes(format)||!['douyin','tiktok'].includes(platform)||
    !themes.some(t=>t.id===theme)||typeof loop!=='boolean')throw Error('画幅、平台、主题或循环选项无效')
  if(start!==null&&(!Number.isFinite(start)||start<0||start>86400))throw Error('选段起点无效')
  if([zh,en].some(s=>typeof s!=='string'||!s.trim()||s.length>128||/[\u0000-\u001f]/.test(s)))throw Error('标题应为 1 至 128 个字符')
  return {format,platform,theme,loop,start,zh:zh.trim(),en:en.trim()}
}

export function edition(song,style,{format,platform,theme,loop,start,zh,en}){
  const parts=[song.id,style,format,platform,theme,loop?'loop':'once',start===null?'auto':Math.round(start*1000)]
  if(zh!==song.zh||en!==song.en){
    let id=0
    for(const c of zh+'\n'+en)id=(Math.imul(id,31)+c.codePointAt(0))>>>0
    parts.push('title'+id)
  }
  return parts.join('-')
}

export function dimensions(format,small=false){
  const long=small?1280:2560,short=small?720:1440
  return format==='portrait'?[short,long]:[long,short]
}
