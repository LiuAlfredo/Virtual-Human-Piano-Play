import * as T from 'three'
import {hallScene} from './hall-scene'
import {galaxyScene} from './galaxy-scene'
import {lakeScene} from './lake-scene'
import {gardenScene} from './garden-scene'

const sets={classic:hallScene,galaxy:galaxyScene,lake:lakeScene,garden:gardenScene}
const sources={
  classic:{key:[1355,595,-455],color:0xffcfa6,fill:0x729ed9,other:[-240,690,-610],ambient:0x152437},
  galaxy:{key:[-440,280,-1360],color:0xa0c4ff,fill:0x8e83d6,other:[1860,450,-520],ambient:0x232844},
  lake:{key:[-260,300,-2890],color:0xb2d5ff,fill:0x685da3,other:[1600,320,-880],ambient:0x192641},
  garden:{key:[-445,650,-720],color:0xffc79d,fill:0x818dca,other:[1660,410,-1460],ambient:0x2c2947}
}

export function environment(scene,id,options){
  return sets[id](scene,options)
}

export function environmentLight(renderer,id,hues){
  const {key,other,color,fill,ambient}=sources[id]
  const main=new T.Color(color)
  const rim=new T.Color(fill)
  if(id==='classic'&&hues.id){
    main.lerp(new T.Color(hues.right),.52)
    rim.lerp(new T.Color(hues.left),.52)
  }
  const probe=new T.Scene()
  probe.background=new T.Color(ambient)
  const target=new T.Vector3(613,15,-300)
  const cards=[
    [key,main,id==='lake'?360:920,id==='lake'?270:160,3.25],
    [other,rim,1050,180,2.6],
    [[350,590,805],main.clone().lerp(new T.Color(0xf8f2e9),.72),1320,530,1.75]
  ]
  for(const [position,tint,width,height,intensity] of cards){
    const card=new T.Mesh(new T.PlaneGeometry(width,height),new T.MeshBasicMaterial({
      color:tint.clone().multiplyScalar(intensity),side:T.DoubleSide
    }))
    card.position.set(...position)
    card.lookAt(target)
    probe.add(card)
  }
  const pm=new T.PMREMGenerator(renderer)
  const map=pm.fromScene(probe,.034,10,5000,{size:128,position:target}).texture
  pm.dispose()
  for(const card of probe.children){
    card.geometry.dispose()
    card.material.dispose()
  }
  return {map,key,other,main,rim}
}
