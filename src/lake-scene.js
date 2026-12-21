import * as T from 'three'
import {Reflector} from 'three/addons/objects/Reflector.js'

const reflectionLayer=4
const moon=new T.Vector3(-260,300,-2890)
const color=hex=>new T.Color(hex)
const fract=x=>x-Math.floor(x)
const rand=i=>fract(Math.sin(i*56.71+17.63)*32281.516)
const lab=`
  float hash(vec2 p){return fract(sin(dot(p,vec2(53.271,91.819)))*31871.74);}
  float noise(vec2 p){
    vec2 s=floor(p),f=fract(p);
    f=f*f*(3.-2.*f);
    return mix(mix(hash(s),hash(s+vec2(1.,0.)),f.x),
      mix(hash(s+vec2(0.,1.)),hash(s+1.),f.x),f.y);
  }`
const worldVertex=/* glsl */`
  varying vec3 world;
  void main(){
    world=(modelMatrix*vec4(position,1.)).xyz;
    vec4 clip=projectionMatrix*viewMatrix*vec4(world,1.);
    gl_Position=clip.xyww;
  }`
const output=/* glsl */`
  #include <tonemapping_fragment>
  #include <colorspace_fragment>`

function mountain(color,waterY,z,crest,seed){
  const positions=[],indices=[]
  const count=145
  for(let i=0;i<count;i++){
    const x=-5220+i*74
    const ratio=i*.565
    const ridge=Math.pow(Math.abs(Math.sin(ratio*.195+seed)),1.35)
    const crag=Math.sin(ratio*.56+seed*2)*.11+Math.sin(ratio*1.37+seed)*.04
    const profile=.17+.31*ridge+crag+rand(i+seed*79)*.043
    const height=crest*profile
    const edge=z+Math.sin(ratio*.16+seed)*155
    positions.push(x,waterY-50,edge+270,x,waterY+height,edge,x,waterY-35,edge-450)
    if(i){
      const k=i*3,p=k-3
      indices.push(p,k,p+1,k,k+1,p+1,p+1,k+1,p+2,k+1,k+2,p+2)
    }
  }
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  geometry.setIndex(indices)
  const material=new T.MeshBasicMaterial({color,side:T.DoubleSide})
  material.onBeforeCompile=shader=>{
    shader.uniforms.shoreHeight={value:waterY}
    shader.vertexShader='varying vec3 terrainPoint;\n'+shader.vertexShader.replace('#include <project_vertex>',
      '#include <project_vertex>\nterrainPoint=(modelMatrix*vec4(transformed,1.)).xyz;')
    shader.fragmentShader=lab+'\nvarying vec3 terrainPoint;\nuniform float shoreHeight;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      float grain=noise(terrainPoint.xy*vec2(.009,.022)+terrainPoint.z*.003);
      float stratum=noise(terrainPoint.xz*.004+terrainPoint.y*.009);
      vec3 face=normalize(cross(dFdx(terrainPoint),dFdy(terrainPoint)));
      float slope=abs(dot(face,vec3(.48,.80,.36)));
      diffuseColor.rgb*=.72+grain*.17+stratum*.12+slope*.16;
      float fog=(1.-smoothstep(8.,117.,terrainPoint.y-shoreHeight))*.42;
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.078,.11,.165),fog);
    `)
  }
  return new T.Mesh(geometry,material)
}

function instances(geometry,material,rows){
  const mesh=new T.InstancedMesh(geometry,material,rows.length)
  const pose=new T.Object3D()
  rows.forEach(([x,y,z,w,h,d,angle,shade],i)=>{
    pose.position.set(x,y,z)
    pose.scale.set(w,h,d)
    pose.rotation.y=angle
    pose.updateMatrix()
    mesh.setMatrixAt(i,pose.matrix)
    if(shade)mesh.setColorAt(i,shade)
  })
  return mesh
}

function buildPier(add,y){
  const deck=new T.MeshStandardMaterial({color:0x444652,roughness:.57,metalness:.13})
  deck.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 pierWorld;\n'+shader.vertexShader.replace('#include <project_vertex>',
      '#include <project_vertex>\npierWorld=(modelMatrix*vec4(transformed,1.)).xyz;')
    shader.fragmentShader=lab+'\nvarying vec3 pierWorld;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      float board=floor(pierWorld.x/48.);
      float joint=abs(fract(pierWorld.x/48.)-.5);
      vec2 uv=pierWorld.xz*vec2(.39,.011);
      float grain=noise(uv+vec2(noise(uv*.18)*2.,0.));
      float damp=noise(pierWorld.xz*.008);
      float endgrain=1.-smoothstep(.2,.8,abs(mod(pierWorld.z+79.*board,370.)-1.));
      diffuseColor.rgb*=.65+grain*.42+hash(vec2(board,38.))*.25+damp*.22;
      diffuseColor.rgb*=1.-.6*smoothstep(.466,.495,joint)-.26*endgrain;
      diffuseColor.rgb+=vec3(.006,.008,.014)*damp;
    `)
  }
  const edge=new T.MeshStandardMaterial({color:0x586474,roughness:.61,metalness:.08})
  const wood=new T.MeshStandardMaterial({color:0x292e3a,roughness:.85})
  const cube=new T.BoxGeometry(1,1,1)
  const plank=new T.Mesh(cube,deck)
  plank.scale.set(1400,22,1140)
  plank.position.set(613,y-11,-604)
  plank.receiveShadow=true
  add(plank)
  add(instances(cube,edge,[[-89,y+3,-604,6,8,1140,0],[1315,y+3,-604,6,8,1140,0],
    [613,y+3,-34,1401,8,8,0],[613,y+3,-1174,1401,8,8,0]]))
  add(instances(cube,wood,[[-59,y-32,-57,29,54,32,0],[1286,y-32,-57,29,54,32,0],
    [-59,y-32,-1149,29,54,32,0],[1286,y-32,-1149,29,54,32,0]]))
  const bolts=[]
  for(let i=0;i<34;i++)for(const z of [-44,-1156]){
    bolts.push([-72+i*41,y+.9,z,1,1,1,0])
  }
  add(instances(new T.CylinderGeometry(2,2,1.3,7),
    new T.MeshStandardMaterial({color:0x8094a2,metalness:.87,roughness:.5}),bolts))
}

const waterShader={
  name:'MoonlitLake',
  uniforms:{
    tDiffuse:{value:null},color:{value:null},textureMatrix:{value:null},
    clock:{value:0},swell:{value:0},glints:{value:0},flow:{value:0},strike:{value:new T.Vector4()},
    moon:{value:moon},reflectionTexel:{value:new T.Vector2()}
  },
  vertexShader:/* glsl */`
    uniform mat4 textureMatrix;
    varying vec4 mirrorUV;
    varying vec3 world;
    void main(){
      mirrorUV=textureMatrix*vec4(position,1.);
      world=(modelMatrix*vec4(position,1.)).xyz;
      gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
    }`,
  fragmentShader:/* glsl */`
    uniform sampler2D tDiffuse;
    uniform vec3 color,moon;
    uniform vec2 reflectionTexel;
    uniform vec4 strike;
    uniform float clock,swell,glints,flow;
    varying vec4 mirrorUV;
    varying vec3 world;
    ${lab}
    void main(){
      vec2 p=world.xz;
      vec3 towardEye=normalize(cameraPosition-world);
      vec3 moonRay=normalize(moon-world);
      float v=.013*p.x+.068*p.y+clock*2.;
      float w=-.021*p.x+.092*p.y-clock*3.;
      float u=.028*p.x+.047*p.y+clock;
      vec2 waves=vec2(cos(v)*.021-cos(w)*.019+cos(u)*.026,
        cos(v)*.105+cos(w)*.077+cos(u)*.055);
      float radius=length(p-strike.xy);
      float wake=radius-strike.z*280.;
      float envelope=exp(-abs(wake)*.057)*strike.w;
      waves+=envelope*sin(wake*.11)*.075*(p-strike.xy)/max(radius,1.);
      vec3 normal=normalize(vec3(waves.x,1.,waves.y));
      vec2 coord=mirrorUV.xy/mirrorUV.w+waves*.047;
      vec2 blur=reflectionTexel*vec2(1.4,2.2);
      vec3 mirror=(texture2D(tDiffuse,coord).rgb*2.
        +texture2D(tDiffuse,coord+blur).rgb+texture2D(tDiffuse,coord-blur).rgb)*.25;
      float margin=smoothstep(0.,.05,min(min(coord.x,coord.y),min(1.-coord.x,1.-coord.y)));
      float fresnel=.18+.62*pow(1.-max(0.,dot(normal,towardEye)),3.);
      float body=noise(p*vec2(.013,.035)+vec2(sin(clock)*.51,cos(clock)*.34));
      vec3 blue=color*(.63+body*.36)+vec3(.008,.015,.027)*(sin(v)*.17+sin(w)*.14+.46);
      vec3 h=normalize(towardEye+moonRay);
      float spec=pow(max(0.,dot(h,normal)),86.);
      float path=(p.x-(.44*p.y+437.+52.*sin(.004*p.y)))/(354.+68.*noise(p*.004));
      float corridor=exp(-path*path);
      float r=.49+.51*sin(v*.72+1.4*sin(u));
      float detail=.55*noise(p*vec2(.034,.12))+.45*noise(p*vec2(.012,.053));
      float distanceFade=1.-smoothstep(3200.,6000.,distance(cameraPosition,world));
      float spark=smoothstep(.55,.91,r*detail+.24*r);
      float silver=(spec*.14+corridor*((.143+.034*swell)*spark+.017*body))*distanceFade;
      float platform=smoothstep(0.,295.,length(max(abs(p-vec2(613.,-604.))-vec2(700.,570.),0.)));
      float wakeLight=max(0.,cos(u-.013*p.y))*flow*.011;
      float sheen=smoothstep(.22,.75,detail)*(.003+.006*sin(v)*sin(v)+glints*.014*spark+wakeLight);
      vec3 result=mix(blue,mirror,fresnel*margin)+vec3(.53,.72,.94)*(silver+sheen+envelope*.012);
      result*=.79+.21*platform;
      gl_FragColor=vec4(result,1.);
      ${output}
    }`
}

export function lakeScene(scene,{camera,portrait,seconds,loop,intensity,model}){
  const deckY=model==='orbit'?-635:-257
  const waterY=deckY-52
  const add=(...objects)=>{
    for(const object of objects)object.layers.enable(reflectionLayer)
    scene.add(...objects)
  }
  scene.background=color(0x172842)
  scene.fog=new T.FogExp2(0x526384,.00024)

  const skyUniforms={moon:{value:moon},clock:{value:0}}
  const sky=new T.Mesh(new T.SphereGeometry(5230,36,20),new T.ShaderMaterial({
    uniforms:skyUniforms,depthWrite:false,depthTest:false,side:T.BackSide,vertexShader:worldVertex,
    fragmentShader:/* glsl */`
      uniform vec3 moon;
      uniform float clock;
      varying vec3 world;
      ${lab}
      void main(){
        vec3 d=normalize(world-vec3(613.,0.,-560.));
        float altitude=d.y;
        vec3 bg=mix(vec3(.084,.133,.220),vec3(.012,.031,.073),smoothstep(-.13,.86,altitude));
        vec2 p=d.xz*6.+vec2(d.y*2.,d.y*12.);
        float curl=noise(p*1.2+vec2(.22*cos(clock),.16*sin(clock)));
        float cloud=noise(p*1.9+curl*.65)*.68+noise(p*4.1)*.32;
        float cloudHeight=(d.y-.285)*3.2;
        float haze=smoothstep(.49,.73,cloud)*exp(-cloudHeight*cloudHeight);
        bg+=haze*vec3(.058,.076,.108);
        vec3 ray=normalize(world-cameraPosition);
        vec3 moonRay=normalize(moon-cameraPosition);
        float dd=length(ray-moonRay);
        float radius=90./distance(moon,cameraPosition);
        float disc=1.-smoothstep(radius*.93,radius,dd);
        vec2 lunar=vec2(ray.x-moonRay.x,ray.y-moonRay.y)/radius;
        float maria=noise(lunar*2.8)*.28+noise(lunar*7.7)*.11;
        bg+=vec3(.31,.44,.73)*exp(-dd*10.)*.54;
        bg=mix(bg,vec3(.96,1.04,1.15)*(1.-maria)*(1.-haze*.57),disc);
        gl_FragColor=vec4(bg,1.);
        ${output}
      }`
  }))
  sky.position.set(613,0,-560)
  sky.frustumCulled=false
  sky.renderOrder=-20
  add(sky)
  add(mountain(0x8295b4,waterY,-3710,920,4),mountain(0x4b5f7f,waterY,-3120,720,2),
    mountain(0x263f58,waterY,-2510,515,6),mountain(0x1a3044,waterY,-1890,234,11))
  const reeds=[],rocks=[],stems=[]
  const rockShape=new T.IcosahedronGeometry(1,1)
  const trees=[]
  for(let i=0;i<86;i++){
    const x=-2750+i*80+38*rand(i+2)
    const z=-1810+Math.sin(i*.166+1.1)*104-192*rand(i+10)
    const h=87+121*rand(i+296)
    trees.push([x,waterY+h*.43,z,h*.28,h,h*.28,rand(i+42)*6,
      color(rand(i+310)>.65?0x5c746e:0x344b56)])
  }
  add(instances(new T.ConeGeometry(1,1,5),new T.MeshBasicMaterial({color:0x8293a1}),
    trees.flatMap(([x,y,z,w,h,d,r,c])=>[[x,y,z,w,h,d,r,c],[x+4,y+h*.23,z+2,w*.69,h*.78,d*.69,r+.7,c]])))
  const nearShore=portrait?[[-358,720],[1453,684],[-350,-796],[1543,-870]]:
    [[-477,439],[1514,283],[-418,-755],[1475,-830]]
  for(let i=0;i<56;i++){
    const [cx,cz]=nearShore[i%nearShore.length]
    const x=cx+(rand(i+300)-.5)*275,z=cz+(rand(i+450)-.5)*170
    const h=9+61*rand(i+220)**2
    rocks.push([x,waterY-11+h*.26,z,15+35*rand(i+107),h,24+35*rand(i+60),6*rand(i+81),
      color(rand(i+120)>.6?0x64817d:0x526a81)])
    for(let j=0;j<3;j++){
      const h=21+29*rand(i*3+j+416)
      const xp=x-21+44*rand(i*3+j+11),zp=z-22+45*rand(i*3+j+500)
      const ry=rand(i*3+j+163)*6
      reeds.push([xp,waterY+.45*h,zp,1,h,1,ry])
      if(i%4===0)stems.push([xp,waterY+h*.92,zp,2.6,9,2.6,ry])
    }
  }
  add(instances(rockShape,new T.MeshStandardMaterial({color:0xb3c0c7,roughness:.84,emissive:0x253947,emissiveIntensity:.28}),rocks))
  const reedBlade=new T.BufferGeometry()
  reedBlade.setAttribute('position',new T.Float32BufferAttribute([-.9,-.5,0,1,-.5,0,1.8,0,.7,
    -.9,-.5,0,1.8,0,.7,0,0,.7,0,0,.7,1.8,0,.7,6,.5,1.2],3))
  reedBlade.computeVertexNormals()
  add(instances(reedBlade,new T.MeshBasicMaterial({color:0x4f6351,side:T.DoubleSide}),reeds))
  add(instances(new T.SphereGeometry(1,6,4),new T.MeshBasicMaterial({color:0x7f7464}),stems))
  buildPier(add,deckY)
  if(model!=='orbit'){
    const foot=new T.CylinderGeometry(14,11,1,9)
    const material=new T.MeshStandardMaterial({color:0x131927,metalness:.24,roughness:.43})
    const h=-deckY-64
    add(instances(foot,material,[[46,deckY+h*.5,-102,1,h,1,0],
      [1190,deckY+h*.5,-101,1,h,1,0],[286,deckY+h*.5,-1015,1,h,1,0]]))
  }
  const lanterns=[[-575,waterY+39,-1380,19,14,12,0],[1820,waterY+41,-1360,16,13,12,0]]
  add(instances(new T.BoxGeometry(1,1,1),new T.MeshBasicMaterial({color:0xffb97b}),lanterns))
  add(instances(new T.CylinderGeometry(13,19,1,6),new T.MeshStandardMaterial({color:0x332b2b,roughness:.78}),
    lanterns.map(([x,y,z])=>[x,y-25,z,1,39,1,.4])))
  const size=portrait?[416,640]:[640,416]
  const water=new Reflector(new T.PlaneGeometry(12000,11500),{
    color:0x354965,textureWidth:size[0],textureHeight:size[1],clipBias:.0005,multisample:0,shader:waterShader
  })
  water.rotation.x=-Math.PI/2
  water.position.set(613,waterY,-600)
  water.getReflectionCamera(camera).layers.set(reflectionLayer)
  water.material.uniforms.reflectionTexel.value.set(1/size[0],1/size[1])
  const reflect=water.onBeforeRender
  water.onBeforeRender=function(renderer,world,view){
    const previous=renderer.getRenderTarget()
    const xr=renderer.xr.enabled
    const shadows=renderer.shadowMap.autoUpdate
    try{reflect.call(this,renderer,world,view)}
    finally{
      this.visible=true
      renderer.xr.enabled=xr
      renderer.shadowMap.autoUpdate=shadows
      if(renderer.getRenderTarget()!==previous)renderer.setRenderTarget(previous)
    }
  }
  scene.add(water)
  const bounce=new T.PointLight(0xb2cbee,105000,1750,2)
  bounce.position.set(440,355,454)
  add(bounce)
  const uniforms=water.material.uniforms
  const rate=loop?2*Math.PI*Math.max(1,Math.round(.26*seconds))/seconds:1.63
  return (t,music)=>{
    uniforms.clock.value=t*rate
    skyUniforms.clock.value=t*rate
    uniforms.swell.value=music.swell*intensity
    uniforms.glints.value=music.high*intensity
    uniforms.flow.value=music.run*intensity
    bounce.intensity=105000*(1+.085*music.chord*intensity)
    const strike=music.lowStrike
    const strength=intensity&&strike?T.MathUtils.smoothstep(strike.age,0,.13)*Math.max(0,1-strike.age*.91)*strike.strength:0
    uniforms.strike.value.set(269,41,strike?.age??0,strength)
  }
}
