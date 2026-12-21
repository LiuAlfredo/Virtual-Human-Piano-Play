import {test} from 'node:test'
import assert from 'node:assert/strict'
import midi from '@tonejs/midi'
import iconv from 'iconv-lite'
import {readFileSync} from 'node:fs'
import {search,download} from '../src/online.mjs'
import {arrange} from '../src/arrange.mjs'

const fixture=readFileSync('library/bach.mid')
test('中文搜索保留 GBK 编码，只获取所选单曲的公开试听 MIDI',async t=>{
  const calls=[]
  t.mock.method(globalThis,'fetch',async url=>{
    calls.push(url)
    if(url.includes('/Search?'))return new Response(iconv.encode("<a href=thread-456-1-1.html>晴天&#32;-&#32;钢琴</a>",'gbk'))
    if(url.includes('thread-456'))return new Response('<a data-d="2026-3" data-f="TEST">test.mid</a>')
    return new Response(fixture)
  })
  const [song]=await search('cloud','晴天')
  assert.equal(calls.length,1)
  assert.match(calls[0],/%c7%e7%cc%ec/i)
  assert.equal(song.id,'cloud456')
  assert.equal(song.en,'Sunny Day')
  assert.deepEqual(await download(song),fixture)
  assert.equal(calls.at(-1),'https://www.midiclouds.com/DemoFile/2026-3/TEST.mid')
})

test('外文别名、模糊误匹配、超短文件及下载域名限制',async t=>{
  t.mock.method(globalThis,'fetch',async url=>{
    if(url.includes('bitmidi')){
      assert.ok(url.includes('q=Laputa'))
      return Response.json({result:{results:[{id:78,name:'Laputa Theme Song.mid',slug:'laputa'}]}})
    }
    if(url.includes('tracks?'))return Response.json([
      {id:19,title:'Qing si niao',durationSec:53},
      {id:20,title:'Qing Tian',duration:'0:01'},
      {id:21,title:'Qing Tian',durationSec:25}
    ])
    return Response.json({midiPath:'https://example.com/a.mid'})
  })
  assert.equal((await search('bit','天空之城'))[0].zh,'天空之城')
  const rows=await search('ham','晴天')
  assert.deepEqual(rows.map(r=>r.id),['ham21'])
  await assert.rejects(download(rows[0]),/暂无公开 MIDI/)
})
test('曲谱选段、单声部补低音、重击释放及时间范围',()=>{
  const mono=new midi.Midi()
  const track=mono.addTrack()
  for(let i=0;i<90;i++)track.addNote({midi:60+i%8,time:i*.4,duration:.48,velocity:.7})
  for(const bytes of [fixture,mono.toArray()]){
    const notes=arrange(bytes)
    assert.ok(notes.at(-1).onMs>16000)
    for(const side of ['left','right'])assert.ok(notes.some(n=>n.side===side))
    const endByKey=new Map()
    for(const n of notes){
      assert.ok(n.onMs>=(endByKey.get(n.pitch)??0)&&n.onMs<n.offMs&&n.offMs<20000)
      assert.ok(n.pitch>=21&&n.pitch<=108)
      endByKey.set(n.pitch,n.offMs)
    }
    if(bytes!==fixture)assert.ok(notes.some(n=>n.added&&n.side==='left'))
  }
  assert.throws(()=>arrange(new midi.Midi().toArray()),/有效旋律不足/)
})
