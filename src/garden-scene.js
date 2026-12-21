import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'

const tau=2*Math.PI
const v=(x,y,z)=>new T.Vector3(x,y,z)
const ground=-322
const waterLevel=-341

function seeded(seed){
  return ()=>{
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    return seed/4294967296
  }
}

function wetSlate(){
  const mat=new T.MeshStandardMaterial({color:0x6e8095,roughness:.52,metalness:.12})
  mat.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader.replace(
      '#include <common>','#include <common>\nvarying vec3 stone;'
    ).replace('#include <begin_vertex>',`#include <begin_vertex>
      vec4 point=vec4(position,1.);
      #ifdef USE_INSTANCING
        point=instanceMatrix*point;
      #endif
      stone=(modelMatrix*point).xyz;`)
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
      varying vec3 stone;
      float stoneHash(vec2 p){return fract(sin(dot(p,vec2(113.3,43.1)))*42758.5453);}
      float stoneNoise(vec2 p){
        vec2 i=floor(p),j=fract(p),e=j*j*(3.-2.*j);
        return mix(mix(stoneHash(i),stoneHash(i+vec2(1,0)),e.x),
          mix(stoneHash(i+vec2(0,1)),stoneHash(i+1.),e.x),e.y);
      }`
    ).replace('#include <color_fragment>',`#include <color_fragment>
      float veins=stoneNoise(stone.xz*.028+sin(stone.y*.08));
      float chips=stoneNoise(stone.xz*.37);
      float moss=smoothstep(.64,.89,stoneNoise(stone.xz*.013))*smoothstep(.58,.93,veins);
      diffuseColor.rgb*=.68+.26*chips+.37*veins;
      diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.66,1.25,.61),moss*.8);`
    ).replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
      roughnessFactor*=mix(.59,1.32,stoneNoise(stone.xz*.012));`)
  }
  return mat
}

function tiledRoof(length,depth){
  const x=length/2,h=depth/2
  const profile=[[0,110],[h*.33,82],[h*.66,40],[h,15],[h+24,23]]
  const vertices=[],indices=[]
  for(const [z,y] of [...profile.slice(1).reverse().map(([z,y])=>[-z,y]),...profile]){
    for(const u of [-1,-.78,-.38,0,.38,.78,1]){
      const overhang=(Math.abs(z)/h)**2
      vertices.push(u*(x+24*overhang),y+14*overhang+Math.abs(u)**4*overhang*26,z)
    }
  }
  for(let row=0;row<8;row++)for(let col=0;col<6;col++){
    const j=row*7+col
    indices.push(j,j+7,j+1,j+7,j+8,j+1)
  }
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

function petalShape(){
  const vertices=[0,0,.13],indices=[]
  for(let ring=1;ring<=2;ring++){
    const factor=ring/2
    for(let i=0;i<20;i++){
      const a=i/20*tau
      const heart=i===5?.79:(i===4||i===6?.97:1)
      const x=.76*Math.cos(a)*(1+.22*Math.sin(a))*heart
      const y=Math.sin(a)*heart+.38
      vertices.push(x*factor,y*factor,(x*x*.18+y*y*.16)*factor*factor)
    }
  }
  for(let i=0;i<20;i++){
    const j=(i+1)%20
    indices.push(0,1+i,1+j,1+i,21+i,21+j,1+i,21+j,1+j)
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
  g.setIndex(indices)
  g.computeVertexNormals()
  return g
}

export function gardenScene(scene,{portrait,seconds,loop,intensity}){
  const random=seeded(721346)
  const noise=scale=>(random()-.5)*2*scale
  scene.background=new T.Color(0x555676)
  scene.fog=new T.FogExp2(0x555676,.00029)
  const obj=new T.Object3D()
  const box=new T.BoxGeometry(1,1,1)
  const rock=new T.DodecahedronGeometry(1,0)
  const paint=(color,roughness=.8,emissive=0)=>new T.MeshStandardMaterial({color,roughness,emissive})
  const wood=paint(0x6c3f3a,.78,0x150c12)
  const endWood=paint(0x9c6650,.74,0x1f1314)
  const roofTile=paint(0x33506d,.53,0x1d2942)
  roofTile.side=T.DoubleSide
  const cutStone=wetSlate()
  const moss=paint(0x495549,.96,0x101e18)
  const softPaper=paint(0xc78f65,.94,0x653523)
  const lightPaper=paint(0xffcd94,.94,0x9b5435)
  const batches=new Map()
  const add=(geometry,material,x,y,z,sx,sy,sz,ry=0,rz=0,color)=>{
    if(!batches.has(material))batches.set(material,new Map())
    const shapes=batches.get(material)
    if(!shapes.has(geometry))shapes.set(geometry,[])
    const rows=shapes.get(geometry)
    obj.position.set(x,y,z)
    obj.rotation.set(0,ry,rz)
    obj.scale.set(sx,sy,sz)
    obj.updateMatrix()
    rows.push([obj.matrix.clone(),color])
  }
  const sky=new T.Mesh(new T.SphereGeometry(3900,32,20),new T.ShaderMaterial({
    side:T.BackSide,
    vertexShader:'varying vec3 p; void main(){p=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:'varying vec3 p; void main(){float sky=smoothstep(-.13,.86,p.y);float dusk=pow(max(dot(normalize(p),normalize(vec3(-.64,.12,-.62))),0.),6.);gl_FragColor=vec4(mix(vec3(.117,.109,.169),vec3(.035,.055,.131),sky)+vec3(.122,.057,.063)*dusk,1.);}'
  }))
  sky.position.set(610,-24,-300)
  scene.add(sky)

  // Stepping stones join the lantern walk to the broad wet court beneath the piano.
  const stoneColors=[0xc0c2c6,0xabbac2,0xa5a8bc,0x93a6ae,0x98aba9].map(c=>new T.Color(c))
  for(let z=-1250;z<=98;z+=113){
    for(let x=-92;x<=1320;x+=128){
      if((x<80||x>1170)&&(z< -900||z>490)&&random()<.5)continue
      add(box,cutStone,x+noise(8)+(Math.round(z/113)%2)*45,ground-9,z+noise(7),
        120+noise(13),22+noise(7),104+noise(9),noise(.035),0,stoneColors[Math.floor(random()*stoneColors.length)])
    }
  }
  const apron=[[505,155,220,86],[647,247,257,103],[555,359,273,105],[711,474,278,105],[581,594,262,102],[704,715,246,104],
    [517,910,242,104],[362,1021,198,92],[880,651,125,88],[334,574,163,96],[241,725,122,91]]
  for(const [x,z,w,d] of apron){
    add(rock,cutStone,x,ground+2,z,w*.58,19,d*.68,noise(.19),0,stoneColors[Math.floor(random()*stoneColors.length)])
  }
  for(let i=0;i<64;i++){
    const side=i%2?-1:1
    const x=610+side*(850+random()*650),z=-1540+random()*2450
    add(rock,i%4===0?cutStone:moss,x,ground-15,z,30+random()*98,18+random()*52,28+random()*90,noise(Math.PI))
  }
  for(const [x,z] of [[-200,760],[-330,896],[1490,-36],[1520,-218],[1500,-408],[-188,-1270],[-300,-1410],[791,132],[370,270],[873,327]]){
    add(rock,cutStone,x,ground-6,z,100,22,70,noise(.4))
  }
  for(const [x,z,w,d] of [[75,190,75,48],[324,132,44,31],[943,145,39,40],[1133,230,66,36],[1113,354,40,35]])
    add(rock,moss,x,ground+8,z,w,25,d,noise(.9))
  function gallery(x,z,length,rotation){
    const cos=Math.cos(rotation),sin=Math.sin(rotation)
    const put=(g,m,lx,y,lz,sx=1,sy=1,sz=1)=>
      add(g,m,x+cos*lx+sin*lz,ground+y,z+cos*lz-sin*lx,sx,sy,sz,rotation)
    const bays=Math.round(length/181),bay=length/bays
    put(tiledRoof(length+56,354),roofTile,0,229,11)
    for(const side of [-1,1]){
      put(box,endWood,0,247,side*184+11,length+58,8,12)
      put(box,roofTile,0,280,side*127+11,length+57,4,6)
      put(box,roofTile,0,319,side*65+11,length+57,4,6)
      for(let j=-Math.floor(length/2/30);j<=Math.floor(length/2/30);j++)
        put(box,wood,j*30,241,side*180+11,10,20,33)
    }
    put(box,wood,0,14,0,length+34,18,260)
    put(box,endWood,0,184,102,length+32,20,29)
    put(box,wood,0,209,-1,length+32,17,262)
    put(box,roofTile,0,347,11,length+70,13,30)
    for(let i=0;i<=bays;i++){
      const lx=(i-bays/2)*bay
      put(box,endWood,lx,105,110,18,174,18)
      put(box,cutStone,lx,29,110,27,17,27)
      put(box,wood,lx,105,-118,22,177,22)
    }
    for(let i=0;i<bays;i++){
      const lx=(i-bays/2+.5)*bay
      put(box,i%3===1?softPaper:lightPaper,lx,112,-112,bay-22,132,6)
      for(let k=-1;k<=1;k++)put(box,wood,lx+k*bay/4,112,-105,4,132,7)
      put(box,wood,lx,104,-102,bay-18,5,7)
      put(box,wood,lx,142,-102,bay-18,4,7)
    }
  }
  gallery(portrait?616:515,portrait?-1225:-1450,portrait?1840:2200,0)
  gallery(portrait?1538:1620,-726,portrait?850:1140,-Math.PI/2)
  gallery(portrait?1135:1168,-965,portrait?440:540,.15)
  gallery(570,-2350,2320,0)
  for(let i=0;i<7;i++)add(rock,moss,-1550+i*708,ground+23,-2510-noise(190),460+noise(140),66+random()*165,280,noise(1))

  const lightPositions=[],lampLights=[]
  const warmLight=paint(0xffbf82,.82,0xaf6036)
  const darkHousing=paint(0x4a555f,.86,0x15141b)
  const cap=new T.CylinderGeometry(.12,.93,1,4)
  for(const [x,z] of [[203,201],[1023,248],[1321,-422],[-45,-772],[1296,-1058]]){
    add(box,cutStone,x,ground+8,z,95,17,95)
    add(box,darkHousing,x,ground+50,z,27,83,27)
    add(box,cutStone,x,ground+88,z,64,14,63)
    add(box,warmLight,x,ground+112,z,53,44,53)
    add(cap,darkHousing,x,ground+147,z,59,35,59,Math.PI/4)
    for(const dx of [-23,23])for(const dz of [-23,23])
      add(box,darkHousing,x+dx,ground+111,z+dz,5,46,5)
    lightPositions.push(v(x,ground+112,z))
    const lamp=new T.PointLight(0xffaf7a,55000,430,2)
    lamp.position.set(x,ground+120,z)
    scene.add(lamp)
    lampLights.push(lamp)
  }
  const ambient=new T.DirectionalLight(0xc2bbff,.46)
  ambient.position.set(-325,520,285)
  ambient.target.position.set(620,ground,-480)
  scene.add(ambient,ambient.target)

  // Project the actual lantern positions through a rippled water normal.
  const uniforms=T.UniformsUtils.merge([T.UniformsLib.fog,{
    clock:{value:0},lamps:{value:lightPositions},energy:{value:0}
  }])
  const pond=new T.Mesh(new T.PlaneGeometry(5650,4530),new T.ShaderMaterial({
    fog:true,uniforms,
    vertexShader:'varying vec3 world; \n#include <fog_pars_vertex>\n void main(){world=(modelMatrix*vec4(position,1.)).xyz; vec4 mvPosition=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*mvPosition;\n#include <fog_vertex>\n}',
    fragmentShader:`varying vec3 world;
      uniform float clock,energy;
      uniform vec3 lamps[5];
      #include <fog_pars_fragment>
      void main(){
        vec2 q=world.xz;
        float phaseA=q.x*.024+q.y*.017+clock*7.;
        float phaseB=q.y*.037-q.x*.012-clock*4.;
        vec3 normal=normalize(vec3(.055*cos(phaseA),1.,.075*sin(phaseB)));
        vec3 eye=normalize(cameraPosition-world);
        float rim=pow(1.-max(0.,dot(normal,eye)),3.);
        float ripples=.5+.5*sin(q.y*.084+sin(phaseA)*1.5);
        float edge=clamp(.68+.32*sin(q.x*.006+q.y*.003),.4,1.);
        vec3 reflected=reflect(-eye,normal);
        vec3 color=mix(vec3(.038,.068,.089),vec3(.174,.127,.211),rim*.67)
          +vec3(.024,.033,.049)*ripples*edge;
        for(int i=0;i<5;i++){
          vec3 ray=normalize(lamps[i]-world);
          float spot=exp(-15.0*(1.-max(0.,dot(ray,reflected))))
            *exp(-length(lamps[i].xz-q)*.0038);
          float spread=exp(-length(vec2((q.x-lamps[i].x)*2.5,q.y-lamps[i].z))*.012);
          color+=vec3(.49,.20,.074)*(spot*(.35+.65*ripples)*(.44+energy*.055)+.045*spread);
        }
        gl_FragColor=vec4(color,1.);
        #include <fog_fragment>
      }`
  }))
  pond.position.set(610,waterLevel,-475)
  pond.rotation.x=-Math.PI/2
  scene.add(pond)

  const bark=paint(0x513a43,.94,0x20151d)
  const flower=new T.MeshStandardMaterial({
    color:0xffffff,roughness:.85,side:T.DoubleSide,emissive:0x89425b,emissiveIntensity:.36
  })
  const petal=petalShape()
  const parts=[],buds=[]
  function branch(anchors,bottom,tip){
    const path=new T.CatmullRomCurve3(anchors)
    const intervals=anchors.length*3
    const basis=path.computeFrenetFrames(intervals,false)
    const coords=[],indices=[]
    for(let i=0;i<=intervals;i++){
      const u=i/intervals,p=path.getPointAt(u)
      const radius=T.MathUtils.lerp(bottom,tip,u)
      for(let j=0;j<7;j++){
        const a=j*tau/7
        const n=basis.normals[i],b=basis.binormals[i]
        coords.push(p.x+radius*(n.x*Math.cos(a)+b.x*Math.sin(a)),
          p.y+radius*(n.y*Math.cos(a)+b.y*Math.sin(a)),
          p.z+radius*(n.z*Math.cos(a)+b.z*Math.sin(a)))
        if(i<intervals){
          const k=i*7+j,l=i*7+(j+1)%7
          indices.push(k,k+7,l,l,k+7,l+7)
        }
      }
    }
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(coords,3))
    g.setIndex(indices)
    g.computeVertexNormals()
    parts.push(g)
    return path
  }
  function flowers(x,y,z,r,count){
    for(let i=0;i<count;i++)buds.push([x+noise(r),y+noise(r*.47),z+noise(r),.84+random()*.68])
  }
  function cherry(x,z,scale,turn){
    const p=(a,b,c)=>v(x+a*scale*turn,ground+b*scale,z+c*scale)
    const trunk=branch([p(0,0,0),p(-33,155,-30),p(-17,330,9),p(58,411,26),p(128,465,-4)],
      26*scale,4*scale)
    const branches=[
      [[-35,294,-1],[-114,344,-90],[-245,388,-126]],
      [[-15,332,10],[53,380,89],[188,441,170]],
      [[43,409,21],[176,462,48],[322,503,66]],
      [[56,413,19],[159,495,-15],[250,548,-74]],
      [[15,373,3],[60,436,-83],[137,465,-167]],
      [[-70,330,-42],[-149,400,40],[-173,445,157]],
      [[41,412,21],[9,486,-31],[18,548,-119]]
    ]
    branches.forEach((coords,index)=>{
      const path=branch(coords.map(a=>p(...a)),scale*(11+index%3*1.5),scale*1.8)
      for(let j=0;j<4;j++){
        const stem=path.getPointAt(.36+.173*j)
        const head=stem.clone().add(v(noise(66)*scale,(24+random()*62)*scale,noise(85)*scale))
        const mid=stem.clone().lerp(head,.5).add(v(noise(14),-9,noise(15)))
        branch([stem,mid,head],scale*3.1,scale*.48)
        flowers(head.x,head.y,head.z,scale*(21+random()*25),7+Math.floor(random()*9))
        flowers(mid.x,mid.y+8,mid.z,scale*19,5)
      }
    })
    const tip=trunk.getPointAt(1)
    flowers(tip.x,tip.y,tip.z,scale*36,18)
  }
  cherry(portrait?-165:-277,-455,1.13,1)
  cherry(portrait?1350:1460,-604,.94,-1)
  cherry(-370,-1035,.91,1)
  cherry(1530,-1360,1.04,-1)
  cherry(-259,523,.67,1)
  scene.add(new T.Mesh(mergeGeometries(parts),bark))
  for(const part of parts)part.dispose()
  const color=new T.Color(),spin=new T.Quaternion()
  const axis=v(0,0,1),pos=v(0,0,0)
  const clusters=new T.InstancedMesh(petal,flower,buds.length*5)
  for(let i=0;i<buds.length;i++){
    const [x,y,z,size]=buds[i]
    const rotate=new T.Quaternion().setFromEuler(new T.Euler(noise(1.7),noise(2.5),noise(Math.PI)))
    color.setHSL(.917+noise(.06),.43+random()*.19,.60+random()*.30)
    for(let j=0;j<5;j++){
      const a=j/5*tau
      pos.set(-Math.sin(a)*size*4.25,Math.cos(a)*size*4.25,0).applyQuaternion(rotate)
      obj.position.set(x+pos.x,y+pos.y,z+pos.z)
      obj.quaternion.copy(rotate).multiply(spin.setFromAxisAngle(axis,a))
      obj.scale.setScalar(size*(4.2+random()*2.2))
      obj.updateMatrix()
      clusters.setMatrixAt(i*5+j,obj.matrix)
      clusters.setColorAt(i*5+j,color)
    }
  }
  scene.add(clusters)

  const fallen=new T.InstancedMesh(petal,flower,156)
  for(let i=0;i<fallen.count;i++){
    const side=i%4!==0?-1:1
    obj.position.set(610+side*(263+random()*610),ground+6.2,i<80?95+random()*540:-1100+random()*1730)
    obj.rotation.set(-Math.PI/2,0,random()*tau)
    obj.scale.setScalar(2.7+random()*4)
    obj.updateMatrix()
    fallen.setMatrixAt(i,obj.matrix)
    fallen.setColorAt(i,color.setHSL(.90+random()*.08,.43,.57+random()*.18))
  }
  scene.add(fallen)
  for(const [material,shapes] of batches)for(const [geometry,rows] of shapes){
    const instances=new T.InstancedMesh(geometry,material,rows.length)
    for(let i=0;i<rows.length;i++){
      instances.setMatrixAt(i,rows[i][0])
      if(rows[i][1])instances.setColorAt(i,rows[i][1])
    }
    instances.receiveShadow=true
    scene.add(instances)
  }
  const airborne=new T.InstancedMesh(petal,flower,intensity?Math.round(62*intensity):0)
  airborne.frustumCulled=false
  scene.add(airborne)
  const flight=[]
  for(let i=0;i<airborne.count;i++){
    flight.push({stagger:random(),swirl:random()*tau,x:610+(i%3===0?1:-1)*(475+random()*344),
      z:-1270+random()*1890,size:3.5+random()*5.5,speed:1+i%3})
    airborne.setColorAt(i,color.setHSL(.89+random()*.10,.46,.65+random()*.18))
  }
  const clamp=T.MathUtils.clamp
  return (time,music)=>{
    const period=tau*time/(loop?seconds:16)
    const air=clamp(music.swell*.58+music.run*.43,0,1)*intensity
    uniforms.clock.value=period
    uniforms.energy.value=air
    lampLights[0].intensity=55000*(1+.095*intensity*music.chord)
    for(let i=0;i<flight.length;i++){
      const {stagger,swirl,x,z,size,speed}=flight[i]
      const phase=loop?time/seconds*speed:time/(11+speed*3)
      const u=(phase+stagger)%1,drift=period*speed+swirl
      const land=T.MathUtils.smootherstep(u,.04,.88)
      obj.position.set(x+82*Math.sin(u*3.7+swirl)+13*air*Math.sin(drift),
        ground+5+440*(1-land),z+88*Math.cos(u*3.5+swirl)+42*air*Math.sin(period+swirl))
      obj.rotation.set(drift,drift*2,drift+swirl)
      const alpha=Math.min(T.MathUtils.smoothstep(u,0,.10),1-T.MathUtils.smoothstep(u,.88,1))
      obj.scale.setScalar(size*alpha)
      obj.updateMatrix()
      airborne.setMatrixAt(i,obj.matrix)
    }
    airborne.instanceMatrix.needsUpdate=true
  }
}
