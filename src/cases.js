import * as T from 'three'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'

const v=(...a)=>new T.Vector3(...a)
const metal=(color,roughness=.23,metalness=.78)=>new T.MeshStandardMaterial({color,roughness,metalness})
const led=(color,intensity)=>new T.MeshStandardMaterial({color,emissive:color,emissiveIntensity:intensity,metalness:.3,roughness:.24})
const mid=613.23

export function buildCase(scene,model,hues,landscape){
  const group=new T.Group()
  group.position.x=mid
  scene.add(group)
  const foot=landscape==='classic'?-275:landscape==='garden'?-322:-638
  const legHeight=-foot-86
  const space=model==='orbit'
  const glass=model==='aurora', pearl=model==='selene'
  const black=metal(0x080c17,.21,.44)
  const shell=space?new T.MeshPhysicalMaterial({color:0x030514,metalness:.45,roughness:.13,clearcoat:1,clearcoatRoughness:.08}):pearl?new T.MeshPhysicalMaterial({color:0xf7e7db,clearcoat:1,roughness:.24,metalness:.12,iridescence:.3}):
    glass?new T.MeshPhysicalMaterial({color:0x135977,clearcoat:1,roughness:.15,metalness:.4,transparent:true,opacity:.59,depthWrite:false,side:T.DoubleSide}):black
  const gold=metal(space?0x64749a:pearl?0xf9b483:glass?0xa5efff:0xffbd60,.22,.82)
  const trim=led(space?0x539bff:glass?0x49e9ff:pearl?0xffb877:0xe39135,space?1.55:glass?1.35:.35)
  if(hues.id){
    gold.color.set(hues.right).lerp(new T.Color(0xfff9ef),.28)
    trim.color.set(hues.left)
    trim.emissive.copy(trim.color)
    shell.color.lerp(trim.color,space?.017:glass?.34:.07)
  }
  const night=metal(glass?0x041a2f:0x110d19,.29,.33)
  const velvet=metal(space?0x1b1231:glass?0x056077:pearl?0x9b4b52:0x6d1017,.8,0)
  function put(g,m,x=0,y=0,z=0){
    const o=new T.Mesh(g,m)
    o.position.set(x,y,z)
    o.receiveShadow=true
    group.add(o)
    return o
  }
  function box(w,h,d,x,y,z,m,r=1){
    return put(new RoundedBoxGeometry(w,h,d,2,r),m,x,y,z)
  }
  // Swept brass inlay, curved bridges and illuminated glass ribs.
  function arc(pts,r,m){
    const path=new T.CatmullRomCurve3(pts.map(p=>v(...p)))
    return put(new T.TubeGeometry(path,Math.max(10,pts.length*6),r,8,false),m)
  }
  function rods(lines,r,m){
    const g=new T.CylinderGeometry(r,r,1,8)
    const mesh=new T.InstancedMesh(g,m,lines.length)
    const aux=new T.Object3D()
    const up=v(0,1,0)
    lines.forEach(([a,b],i)=>{
      const diff=b.clone().sub(a)
      aux.position.lerpVectors(a,b,.5)
      aux.scale.y=diff.length()
      aux.quaternion.setFromUnitVectors(up,diff.normalize())
      aux.updateMatrix()
      mesh.setMatrixAt(i,aux.matrix)
    })
    group.add(mesh)
  }
  // Curved cheek blocks, key slip, layers of moulding and felt.
  box(1318,44,214,0,-55,-76,shell,8)
  box(1302,11,220,0,-82,-72,night,4)
  box(1310,5,224,0,-77,-73,gold,2)
  box(1302,14,12,0,-27,5,black,3)
  box(1290,5,15,0,-26,12,shell,2)
  box(1290,1.3,3,0,-24,18,trim,.5)
  box(1290,15,8,0,0,-152,velvet)
  box(1328,24,20,0,1,-166,shell,3)
  box(1310,1.7,1.7,0,12,-157,trim,.7)
  for(const dir of [-1,1]){
    box(49,89,229,dir*639,-14,-73,shell,10)
    box(4,90,210,dir*650,-14,-75,gold,2)
    for(const x of [622,659])arc([[dir*x,30,-176],[dir*x,30,-12],[dir*x,24,33],[dir*x,-48,41]],1.1,trim)
  }
  for(let j=0;j<3;j++)box(1290,1.2,2,0,-46-j*4,31,gold,.5)
  if(space){
    // Continuous bent rim, a recessed body and a lacquered lid with a polished bevel.
    const outline=new T.Shape()
    outline.moveTo(-658,172)
    outline.lineTo(-658,1050)
    outline.bezierCurveTo(-658,1500,-258,1480,-99,1150)
    outline.bezierCurveTo(154,629,658,882,658,409)
    outline.lineTo(658,172)
    outline.closePath()
    const rim=outline.getPoints(56).slice(0,-1).map(p=>[p.x,0,-p.y])
    const slab=(y,depth,m)=>{
      const g=new T.ExtrudeGeometry(outline,{depth,curveSegments:56,bevelSegments:4,bevelThickness:4,bevelSize:4})
      const board=put(g,m,0,y)
      board.rotation.x=-Math.PI/2
      board.castShadow=landscape!==undefined
    }
    slab(-91,68,shell)
    slab(-14,14,shell)
    for(const [y,r,m] of [[5,1.6,gold],[-15,1,trim],[-82,2,gold]])
      arc(rim.map(([x,,z])=>[x,y,z]),r,m)
    arc(rim.map(([x,,z])=>[x*.986,4.3,z+7]),.85,trim)
    for(const dir of [-1,1]){
      const x=dir*606
      put(new T.CylinderGeometry(29,18,legHeight,24),shell,x,foot+legHeight/2,-104).castShadow=landscape==='classic'
      put(new T.CylinderGeometry(30,30,8,24),gold,x,-105,-104)
      arc([[dir*2,-57,32],[dir*142,-56,32],[dir*461,-44,32],[dir*629,-50,32]],1.05,trim)
    }
    return {white:0x526682,black:0x040614,shell}
  }else if(model==='lyra'){
    // Open grand. Soundboard, curved treble rim, wound bass strings, hitch pins and cast braces.
    box(1295,30,1020,0,-37,-686,metal(0x171017,.56,.3),9)
    const rim=[[-663,8,-153],[-663,8,-900],[-623,8,-1250],[-460,8,-1390],[-216,8,-1330],[112,8,-880],[529,8,-612],[660,8,-435],[663,8,-153]]
    arc(rim,23,black)
    arc(rim.map(([x,y,z])=>[x,y+23,z]),1.8,gold)
    const strings=[],pins=[],bass=[]
    for(let i=0;i<86;i++){
      const x=(i-42.5)*13.9
      const z=-204-((i*7)%3)*7-10*Math.cos(x*.018)
      for(let k=0;k<(i<22?2:3);k++){
        const xx=x+(k-1)*3.9
        const top=v(xx,-5,z-k*4)
        pins.push([top.clone().add(v(0,-12,0)),top.clone().add(v(0,6,0))])
        const dist=i<22?960:760-i*3
        ;(i<22?bass:strings).push([top,v(xx+(i<22?.37:-.18)*dist,-5,z-dist)])
      }
    }
    rods(pins,1.96,gold)
    rods(strings,.35,metal(0xb48e5a,.34,.67))
    rods(bass,.86,metal(0xad5825,.35))
    box(1280,7,15,0,-4,-188,gold,2)
    box(1260,5,10,0,1,-254,gold,2)
    for(const x of [-490,-240,60,317,530]){
      const brace=[[x,0,-185],[x-11,8,-262],[x-57,10,-425],[x-136,3,-675]]
      arc(brace,9,metal(0xa06027,.31))
      arc(brace.map(([x,y,z])=>[x,y+8,z]),2,gold)
      put(new T.CylinderGeometry(12,14,5,32),gold,x,10,-198)
      put(new T.CylinderGeometry(5,5,6,6),black,x,11,-198)
    }
    for(let j=0;j<2;j++)arc([[-630,-1,-285-j*13],[-280,1,-310-j*13],[170,0,-480-j*13],[550,0,-510-j*13]],4,gold)
    for(const side of [-1,1])for(let k=0;k<4;k++){
      arc([[side*14,-45,31],[side*75,-34-k*5,31],[side*310,-65+k*6,31],[side*631,-52,31]],.8,gold)
    }
  }else if(glass){
    const violet=led(0x786bff,1.4),ice=led(0x38ceff,.77)
    box(1310,22,870,0,-68,-610,night,10)
    const stages=[]
    for(let i=-52;i<=52;i++){
      const x=i*12, w=Math.abs(i)/52
      const d=55+230*w+100*Math.sin(w*4.2)**2
      stages.push([v(x,-30,-184),v(x*1.14,5+w*45,-184-d)])
    }
    rods(stages,3.2,shell)
    rods(stages.filter((_,i)=>i%3===0),.61,ice)
    for(const dir of [-1,1]){
      for(let j=0;j<7;j++){
        const pts=[[dir*5,3,-180],[dir*116,7,-191-j*9],[dir*260,4+j*3,-282-j*22],[dir*436,16+j*6,-260-j*30],[dir*640,39+j*6,-313-j*48],[dir*731,135,-533-j*35]]
        arc(pts,5.6,shell)
        arc(pts.map(([x,y,z])=>[x,y+5.5,z]),j%3===0?1.3:.62,j%2?ice:violet)
      }
      for(let j=0;j<4;j++){
        const pts=[[dir*8,-38,31],[dir*80,-51-j*6,33],[dir*305,-24-j*6,36],[dir*630,-65-j*9,40]]
        arc(pts,3,shell)
        arc(pts,1,j%2?ice:violet)
      }
    }
    for(let i=0;i<3;i++)put(new T.TorusGeometry(24+9*i,1.2,8,72),i%2?violet:ice,0,12,-230).rotation.x=-1.2
    put(new T.OctahedronGeometry(17),ice,0,17,-230)
  }else{
    // Porcelain Art Deco fan: scalloped ribs, concentric enamel arcs and central cabochon.
    const enamel=metal(0x183548,.32,.42)
    box(1316,32,940,0,-30,-645,enamel,15)
    for(const dir of [-1,1]){
      for(let j=0;j<14;j++){
        const a=(j+1)*.103
        const x=dir*450*Math.sin(a),z=-190-346*Math.cos(a)
        arc([[dir*22,2,-186],[x*.35,1,-186+(z+186)*.32],[x*.81,8,-186+(z+186)*.81],[x,11,z]],j%3===0?3:1.3,gold)
      }
      for(let j=0;j<5;j++){
        const pts=[[dir*28,4,-182],[dir*112,4,-212-j*15],[dir*257,16,-225-j*15],[dir*425,11,-205-j*16],[dir*587,23,-256-j*21],[dir*640,28,-400-j*25]]
        arc(pts,7,shell)
        arc(pts.map(([x,y,z])=>[x,y+6,z]),1.6,gold)
      }
      for(let j=0;j<8;j++)arc([[dir*4,-58,32],[dir*76,-40-j*4,32],[dir*252,-65+j*4,32],[dir*640,-54,32]],.82,gold)
    }
    for(let i=0;i<3;i++)put(new T.TorusGeometry(21+i*6,1.6,8,64),gold,0,16,-206).rotation.x=-1.23
    put(new T.SphereGeometry(18,40,24),shell,0,15,-206)
    for(let i=-30;i<=30;i++)if(Math.abs(i)>2)put(new T.SphereGeometry(2.4,12,8),gold,i*20,13,-170)
  }
  // Fade the mechanisms into the stage, leaving the strike line in full light.
  const materials=new Set(group.children.map(o=>o.material))
  for(const mat of materials){
    mat.onBeforeCompile=shader=>{
      shader.vertexShader='varying float distanceBack;\n'+shader.vertexShader.replace('#include <project_vertex>',`
        #include <project_vertex>
        vec4 pos=vec4(transformed,1.);
        #ifdef USE_INSTANCING
          pos=instanceMatrix*pos;
        #endif
        distanceBack=-(modelMatrix*pos).z;`)
      shader.fragmentShader='varying float distanceBack;\n'+shader.fragmentShader.replace('#include <colorspace_fragment>',`
        #include <colorspace_fragment>
        float mist=smoothstep(150.,265.,distanceBack)*${model==='lyra'?'.53':'.23'}+smoothstep(200.,650.,distanceBack)*.56;
        gl_FragColor.rgb=mix(gl_FragColor.rgb,vec3(.016,.038,.074),min(.96,mist));`)
    }
  }
  if(landscape==='classic'){
    for(const [x,z] of [[-572,-120],[585,-120],[-320,-805]]){
      const leg=put(new T.CylinderGeometry(24,17,legHeight,16),shell,x,foot+legHeight/2,z)
      leg.castShadow=true
      put(new T.CylinderGeometry(28,26,11,16),gold,x,foot+8,z)
    }
  }
  return {white:pearl?0xf7e8d5:glass?0xa4d9eb:0xc4c9d2,black:pearl?0x291922:glass?0x072636:0x090e16}
}
