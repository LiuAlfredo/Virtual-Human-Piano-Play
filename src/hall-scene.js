import * as T from 'three'
import {orbit} from './orbit'
import {hallLightPattern} from './ambience'

const center=613
const floor=-275
const stageBack=-545
const stageDepth=1110
const point=(angle,x,z)=>[center+Math.sin(angle)*x,stageBack-Math.cos(angle)*z]
const basic=color=>new T.MeshBasicMaterial({color})
const standard=(color,roughness=.65,metalness=0)=>new T.MeshStandardMaterial({color,roughness,metalness})

function timber(){
  const canvas=document.createElement('canvas')
  canvas.width=512
  canvas.height=512
  const ctx=canvas.getContext('2d')
  let seed=413
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296
  for(let board=0;board<16;board++){
    const x=32*board
    const tone=46+Math.floor(random()*17)
    ctx.fillStyle='rgb('+tone+','+(tone+4)+','+(tone+10)+')'
    ctx.fillRect(x,0,32,512)
    ctx.fillStyle='#171c26'
    ctx.fillRect(x,0,1,512)
    ctx.fillRect(x,(94*board)%508,32,1)
    for(let line=0;line<41;line++){
      const start=x+random()*32
      const y=random()*512
      ctx.strokeStyle=random()>.38?'#b7aeb51a':'#0b0b1326'
      ctx.beginPath()
      ctx.moveTo(start,y)
      ctx.bezierCurveTo(start+.9,y+42,start-1.2,y+64,start,y+160+random()*250)
      ctx.stroke()
    }
  }
  const map=new T.CanvasTexture(canvas)
  map.colorSpace=T.SRGBColorSpace
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.repeat.set(3,2.8)
  map.anisotropy=4
  return map
}

export function hallScene(scene,{portrait,seconds,loop,intensity,hues,model}){
  const group=new T.Group()
  scene.add(group)
  scene.background=new T.Color(0x111a2a)
  scene.fog=new T.FogExp2(0x182237,.00023)
  const accent=new T.Color(hues.id?hues.left:0x5d92c4)
  const warm=new T.Color(hues.id?hues.right:0xffbe76)
  const fascia=standard(0x4c4a59,.53,.18)
  fascia.emissive.setHex(0x3a354a);fascia.emissiveIntensity=.29
  const wood=standard(0x674551,.74)
  wood.emissive.setHex(0x452b36);wood.emissiveIntensity=.33
  const rail=standard(0x927353,.34,.55)
  const lampColor=warm.clone().lerp(new T.Color(0xffebc7),.42)
  const amber=basic(lampColor.clone().multiplyScalar(1.35))
  const fabric=standard(0x573d54,.88)
  const floorMat=standard(0xadb7ca,.48,.22)
  floorMat.map=timber()
  scene.add(new T.HemisphereLight(accent.clone().lerp(new T.Color(0xa8bce6),.44),0x3f3543,.62))
  const bands={value:new T.Vector3()}
  const profile={value:new T.Vector4(...hallLightPattern(hues.id))}
  function mesh(geom,mat,x,y,z){
    const m=new T.Mesh(geom,mat)
    m.position.set(x,y,z)
    group.add(m)
    return m
  }
  function instances(material,rows){
    if(!rows.length)return
    const batch=new T.InstancedMesh(new T.BoxGeometry(),material,rows.length)
    const item=new T.Object3D()
    rows.forEach(([x,y,z,w,h,d,angle=0],i)=>{
      item.position.set(x,y,z)
      item.scale.set(w,h,d)
      item.rotation.y=angle
      item.updateMatrix()
      batch.setMatrixAt(i,item.matrix)
    })
    group.add(batch)
  }
  function fasciaArc(rx,rz,y,height,material,start=-Math.PI,end=Math.PI){
    const n=Math.ceil((end-start)*20)
    const vertices=[],indices=[]
    for(let j=0;j<=n;j++){
      const [x,z]=point(start+(end-start)*j/n,rx,rz)
      vertices.push(x,y,z,x,y+height,z)
      if(j<n){const i=j*2;indices.push(i,i+1,i+2,i+2,i+1,i+3)}
    }
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
    g.setIndex(indices)
    g.computeVertexNormals()
    material.side=T.DoubleSide
    mesh(g,material,0,0,0)
  }
  const deck=mesh(new T.CircleGeometry(1,128),floorMat,center,floor,stageBack)
  const radius=portrait?927:1030
  deck.rotation.x=-Math.PI/2
  deck.scale.set(radius,stageDepth,1)
  deck.receiveShadow=true
  floorMat.onBeforeCompile=shader=>{
    shader.uniforms.hallBands=bands
    shader.uniforms.hallProfile=profile
    shader.uniforms.hallAccent={value:accent}
    shader.uniforms.hallWarm={value:warm}
    shader.vertexShader='varying vec3 hallWorld;\n'+shader.vertexShader.replace('#include <project_vertex>',
      '#include <project_vertex>\nhallWorld=(modelMatrix*vec4(transformed,1.)).xyz;')
    shader.fragmentShader='varying vec3 hallWorld; uniform vec3 hallBands; uniform vec4 hallProfile; uniform vec3 hallAccent,hallWarm;\n'+
      shader.fragmentShader.replace('#include <opaque_fragment>',[
        'vec2 p=hallWorld.xz-vec2(613.,-545.);',
        'float r=length(p/vec2('+radius.toFixed(1)+',1110.));',
        'float curve=.5+.5*sin(19.*atan(p.x,p.y)+.36*cos(40.*r));',
        'float inlay=exp(-abs(r-.697)*476.)*smoothstep(-20.,500.,p.y)+exp(-abs(r-.736)*812.)*smoothstep(.16,.5,curve);',
        'vec2 under=(p-vec2(-21.,160.))/vec2(555.,830.);',
        'float contact=exp(-2.38*dot(under,under));',
        'float pool=exp(-.78*dot(p/vec2(730.,1170.),p/vec2(730.,1170.)));',
        'float waves=exp(-abs(r-.47-hallBands.x*.36)*49.)*hallBands.y;',
        'float lines=exp(-abs(p.x+.33*p.y+210.)/95.)*.037*exp(-abs(p.y)/1050.);',
        'float lightRipple=pow(.5+.5*sin(p.x*hallProfile.x+p.y*hallProfile.y+hallProfile.z*cos(p.y*.059+hallBands.z)),4.);',
        'float reflected=exp(-abs(p.x-.36*p.y-310.)/140.)*.020*exp(-abs(p.y+260.)/1060.);',
        'outgoingLight=outgoingLight*(1.-.51*contact)+pool*.092*hallAccent',
        '  +(lines+waves*.036+lightRipple*hallProfile.w*pool)*hallAccent+reflected*hallWarm+inlay*.225*hallWarm;',
        '#include <opaque_fragment>'
      ].join('\n'))
  }
  const base=mesh(new T.PlaneGeometry(11000,11000),standard(0x25293e,.91),center,floor-125,-450)
  base.rotation.x=-Math.PI/2
  base.receiveShadow=true
  fasciaArc(radius,stageDepth,floor-100,100,fascia)
  fasciaArc(radius+1,stageDepth+1,floor-23,5,rail)
  const panels=[],slats=[],supports=[],seats=[],trim=[],fixtures=[]
  const tierSpan=portrait?2.12:2.22
  for(const [level,rx,rz,y] of [[0,radius+206,1430,-245],[1,radius+382,1640,235]]){
    fasciaArc(rx,rz,y-126,126,fascia,-tierSpan,tierSpan)
    fasciaArc(rx-1,rz-1,y-18,7,rail,-tierSpan,tierSpan)
    fasciaArc(rx+9,rz+9,y+58,4,rail,-tierSpan,tierSpan)
    fasciaArc(rx+145,rz+147,y-95,10,wood,-tierSpan,tierSpan)
    for(let i=-19;i<=19;i++){
      const angle=i*.112
      const [x,z]=point(angle,rx,rz)
      supports.push([x,y+28,z,7,57,9,-angle])
      if(i%7!==0){
        const [bx,bz]=point(angle,rx+111,rz+100)
        seats.push([bx,y+27,bz,77,83,27,-angle],[bx,y-11,bz+22,70,21,62,-angle])
      }
      if(i%6===-2||i%6===3){
        const [lx,lz]=point(angle,rx+31,rz+30)
        fixtures.push([lx,y-76,lz+10,38,11,9,-angle])
        trim.push([lx,y-76,lz,58,23,12,-angle])
      }
      if(level===0){
        const [px,pz]=point(angle,rx+409,rz+373)
        panels.push([px,y+342,pz,220,884,40,-angle])
      }
    }
  }
  for(let i=-68;i<=68;i++){
    const a=i*.034
    const [x,z]=point(a,radius+681,2012)
    slats.push([x,-99+i%4*12,z,13,780+((i+68)%4)*16,12,-a])
    if(i%15===2||i%15===-7){
      const [xx,zz]=point(a,radius+669,1999)
      trim.push([xx,175,zz,54,300,25,-a])
      fixtures.push([xx,175,zz+18,15,234,18,-a])
    }
  }
  const floorTiles=[]
  // The stepped orchestra seats wrap around the camera-side apron.
  for(let row=0;row<4;row++){
    const rx=radius+155+row*137,rz=stageDepth+107+row*128
    const y=floor-68-row*8
    const left=2.37-.04*row,right=Math.PI*2-left
    fasciaArc(rx,rz,y-23,23,fascia,left,right)
    for(let n=0;n<23;n++){
      if(n>=10&&n<=12||n%7===3)continue
      const a=left+(right-left)*(n+.5)/23+Math.sin(row*1.6+n)*.012
      const [x,z]=point(a,rx+19,rz+19)
      floorTiles.push([x,y-8,z,87,22,122,-a])
      const [bx,bz]=point(a,rx+35,rz+51)
      seats.push([x,y+19,z,61,19,62,-a],[bx,y+51,bz,63,64,18,-a])
      if(n%6===1){
        const [lx,lz]=point(a,rx-20,rz-37)
        fixtures.push([lx,y+1,lz,25,5,13,-a])
      }
    }
  }
  for(const side of [-1,1]){
    for(let row=0;row<4;row++)for(let j=0;j<7;j++){
      const x=center+side*(radius+195+row*106),z=263+135*j-45*row
      floorTiles.push([x,floor-65+16*row,z,100,25,125,side*.16])
      seats.push([x,floor-19+16*row,z+18,69,72,19,side*.17])
      if((j+row)%5===1)fixtures.push([x-side*42,floor-51+16*row,z+50,6,5,31,side*.17])
    }
  }
  instances(wood,floorTiles)
  instances(fascia,panels)
  instances(wood,slats)
  instances(rail,supports)
  instances(fabric,seats)
  instances(rail,trim)
  instances(amber,fixtures)
  // The scalloped boxes rise over the piano lid, inside the wide portrait frame.
  const curves=new T.CatmullRomCurve3([
    [-94,10],[-94,136],[-86,173],[-56,219],[0,238],
    [56,219],[86,173],[94,136],[94,10]
  ].map(([x,y])=>new T.Vector3(x,y,0)))
  const opening=new T.Shape()
  opening.moveTo(-96,0)
  opening.lineTo(-96,147)
  opening.quadraticCurveTo(-96,226,0,241)
  opening.quadraticCurveTo(96,226,96,147)
  opening.lineTo(96,0)
  opening.closePath()
  const inset=new T.ShapeGeometry(opening,20)
  const molding=new T.TubeGeometry(curves,45,5.2,8)
  const glowRail=basic(lampColor.clone().multiplyScalar(.36))
  const chamber=standard(0x2a2438,.84)
  chamber.emissive.setHex(0x29263c)
  chamber.emissiveIntensity=.76
  const velvet=standard(0x50303d,.89)
  velvet.emissive.setHex(0x301821)
  velvet.emissiveIntensity=.65
  const chamberRows=[],trimRows=[],archRows=[],bays=[],bandsRows=[],backs=[],ribs=[]
  for(const [tier,base,z,interval] of [[0,89,-1190,221],[1,390,-1510,247]]){
    for(let i=-4;i<=4;i++){
      const x=center+(i+(tier?.23:0))*interval
      const depth=z+(i*i)*7
      const angle=-i*.087
      const half=i===-2||i===2?1.06:.96
      const plate=mesh(inset,chamber,x,base,depth-18)
      plate.rotation.y=angle
      plate.scale.x=half
      backs.push([x,base+135,depth-77,interval+5,287,89,angle])
      const frame=mesh(molding,glowRail,x,base,depth)
      frame.rotation.y=angle
      frame.scale.x=half
      const secondary=mesh(molding,rail,x,base-6,depth+8)
      secondary.rotation.y=angle
      secondary.scale.set(half*1.055,1.04,1)
      bays.push([x,base-21,depth+19,interval-7,41,68,angle])
      bandsRows.push([x,base-42,depth+49,interval-9,4.4,6,angle])
      chamberRows.push([x-46,base+72,depth-2,18,132,8,angle],[x+46,base+72,depth-2,18,132,8,angle])
      for(let j=-3;j<=3;j++)ribs.push([x+j*19,base+80+6*Math.abs(j),depth-12,3,134+5*j,7,angle])
      if((i+tier)%3!==0)trimRows.push([x+(i%2?8:-8),base+145+6*i,depth+7,8,30+5*(tier===0),10,angle])
      archRows.push([x+interval*.503,base+97,depth-12,23,259,34,angle])
    }
  }
  instances(fascia,backs)
  instances(velvet,ribs)
  instances(velvet,chamberRows)
  instances(fascia,bays)
  instances(wood,archRows)
  instances(glowRail,bandsRows)
  instances(amber,trimRows)
  fasciaArc(radius*.88,stageDepth*.87,floor+.5,2.3,glowRail,2.35,3.91)
  fasciaArc(radius*.86,stageDepth*.82,floor+.8,1.5,rail,1.9,4.25)
  const ceiling=mesh(new T.PlaneGeometry(4760,4750),standard(0x182438,.82),center,1100,-370)
  ceiling.rotation.x=Math.PI/2
  const lights=[]
  for(const [x,y,z,tx,tz,color] of [
    [-240,690,-610,60,-570,accent],[1355,595,-455,1120,-410,warm],
    [146,612,260,360,-110,warm],[1410,560,445,1030,180,accent]
  ]){
    const light=new T.SpotLight(color,1150000,2250,.53,.81,2)
    light.position.set(x,y,z)
    light.target.position.set(tx,floor,tz)
    scene.add(light,light.target)
    lights.push(light)
  }
  const ribbon=model==='orbit'?orbit(scene,loop,seconds,intensity,hues):null
  return (t,music)=>{
    bands.value.set(music.lowStrike?.age??0,(music.lowStrike?.strength??0)*intensity,loop?2*Math.PI*t/seconds:t*.43)
    amber.color.copy(lampColor).multiplyScalar(1.35+intensity*.13*music.chord)
    lights[0].intensity=910000+intensity*230000*music.swell
    lights[1].intensity=780000+intensity*175000*music.chord
    ribbon?.(t,music)
  }
}
