import * as T from 'three'

const TAU=2*Math.PI
const random=i=>{
  const n=Math.sin(i*45.127+1.9)*41728.19
  return n-Math.floor(n)
}

// The cross-section of the galactic disk, expressed in world directions.
const pole=new T.Vector3(.56,-.58,.59).normalize()
const along=new T.Vector3(1,0,-1)
along.addScaledVector(pole,-along.dot(pole)).normalize()
const across=new T.Vector3().crossVectors(pole,along).normalize()
const mid=new T.Vector3(.03,-.72,-.69).normalize()
const core=Math.atan2(mid.dot(across),mid.dot(along))

const cloudNoise=/* glsl */`
  uniform sampler2D grain;
  float clouds(vec2 uv){
    mat2 rot=mat2(.86,.5,-.5,.86);
    float v=texture2D(grain,uv).r*.55;
    uv=rot*uv*2.07+.147;
    v+=texture2D(grain,uv).r*.26;
    uv=rot*uv*2.01+.317;
    v+=texture2D(grain,uv).r*.13;
    return v+texture2D(grain,uv*2.53+.529).r*.06;
  }
`
// Sample the same small value-noise texture from distant and near clouds.
function grainTexture(){
  const size=64,data=new Uint8Array(size*size)
  for(let i=0;i<data.length;i++)data[i]=Math.round(random(i+118)*255)
  const texture=new T.DataTexture(data,size,size,T.RedFormat)
  texture.wrapS=texture.wrapT=T.RepeatWrapping
  texture.minFilter=texture.magFilter=T.LinearFilter
  texture.needsUpdate=true
  return texture
}

function sky(scene,uniforms){
  const material=new T.ShaderMaterial({
    uniforms:{...uniforms,pole:{value:pole},along:{value:along},across:{value:across},core:{value:core}},
    side:T.BackSide,depthTest:false,depthWrite:false,
    vertexShader:/* glsl */`
      varying vec3 ray;
      void main(){
        vec4 world=modelMatrix*vec4(position,1.);
        ray=world.xyz-cameraPosition;
        gl_Position=projectionMatrix*viewMatrix*world;
        gl_Position.z=gl_Position.w*.99999;
      }`,
    fragmentShader:cloudNoise+/* glsl */`
      varying vec3 ray;
      uniform vec3 pole,along,across;
      uniform float core,energy;
      uniform vec2 drift;
      void main(){
        vec3 dir=normalize(ray);
        float longitude=atan(dot(dir,across),dot(dir,along));
        float b=dot(dir,pole);
        float offset=longitude-core;
        float arc=.5+.5*cos(offset+.15);
        float broad=clouds(vec2(longitude*.071,b*.11)+.37);
        float bend=.105*sin(longitude*2.1)+.06*(broad-.5);
        vec2 st=vec2(longitude*.14,(b+bend)*.29);
        float matter=clouds(st+drift);
        float soot=clouds(st*2.85+vec2(.57,.71));
        float lane=b+bend+.035*sin(longitude*9.+broad*5.);
        float haze=exp(-3.1*abs(lane))*(.19+.81*arc);
        float width=lane*(.93-.22*arc);
        float band=exp(-32.*width*width);
        float rim=exp(-10.*abs(lane-.16-.06*sin(longitude*3.)));
        float rift=smoothstep(.34,.72,soot)*exp(-abs(lane+.018)*12.);
        float silver=band*(.09+matter*.91)*(1.-rift*.86);
        float warm=pow(arc,10.)*smoothstep(.38,.69,soot)*silver;
        vec3 rgb=vec3(.0034,.0061,.018);
        rgb+=haze*(.14+.92*pow(broad,1.7))*vec3(.052,.068,.158);
        rgb+=silver*vec3(.092,.111,.162);
        rgb+=rim*(.08+.69*matter)*vec3(.019,.096,.133);
        rgb+=warm*vec3(.204,.122,.069);
        rgb+=band*rift*vec3(.015,.004,.031);
        rgb+=energy*rim*vec3(.019,.039,.057);
        gl_FragColor=vec4(rgb,1.);
      }`
  })
  const dome=new T.Mesh(new T.SphereGeometry(4800,36,24),material)
  dome.position.set(612,0,-70)
  dome.frustumCulled=false
  dome.renderOrder=-30
  scene.add(dome)
}

function dustLayer(scene,uniforms,layer,portrait){
  const mesh=new T.PlaneGeometry(portrait?3300:4000,3850,28,24)
  mesh.rotateX(-Math.PI/2)
  const p=mesh.attributes.position
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),z=p.getZ(i)
    p.setY(i,Math.sin(x*.003+z*.0021+layer)*28+Math.cos(z*.0038-layer)*19)
  }
  const material=new T.ShaderMaterial({
    uniforms:{...uniforms,layer:{value:layer},warmth:{value:portrait?.8:1.05}},
    transparent:true,depthWrite:false,side:T.DoubleSide,
    vertexShader:/* glsl */`
      varying vec2 st;
      void main(){
        st=uv;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:cloudNoise+/* glsl */`
      varying vec2 st;
      uniform float layer,warmth,energy,flow;
      uniform vec2 drift;
      float tinyStars(vec2 p){
        vec2 id=floor(p);
        float seed=texture2D(grain,(id+.5)/64.).r;
        vec2 pos=vec2(fract(seed*3.19),fract(seed*11.72))*.68+.16;
        vec2 off=fract(p)-pos;
        return smoothstep(.57,.95,seed)*exp(-dot(off,off)*mix(260.,58.,seed));
      }
      void main(){
        vec2 p=(st-.5)*2.;
        float taper=(1.-smoothstep(.7,1.,abs(p.x)))*(1.-smoothstep(.68,1.,abs(p.y)));
        if(taper<.005)discard;
        float spine=p.y+.42+p.x*.60+.105*sin(p.x*5.1-layer);
        vec2 uv=vec2(p.x*.18,(p.y-p.x*.23)*.15)+.13*layer;
        float bulky=clouds(uv-drift*.64);
        float gauze=clouds(uv*2.4+vec2(.17,.81)-drift);
        float wisps=clouds(uv*4.1+gauze*.057);
        float fog=smoothstep(.25,.78,.67*bulky+.33*gauze);
        float grainShadows=.24+.76*smoothstep(.28,.64,wisps);
        // The luminous branch separates along the same dust lane as its darker filaments.
        float branch=exp(-abs(spine+.12*(gauze-.5))*4.1);
        float fringe=exp(-6.3*abs(spine-.24-.075*sin(p.x*8.)));
        float spray=fog*branch*grainShadows;
        float ridge=pow(smoothstep(.50,.84,bulky+.18*wisps),2.)*fringe;
        float channel=spine+.028*sin(13.*p.x+.7*layer)+.106*(gauze-.5);
        float core=exp(-abs(channel)*9.)*(.18+.82*fog);
        float filaments=exp(-abs(channel-.052-.04*sin(p.x*11.))*17.)*(.23+.77*wisps);
        float cluster=exp(-5.2*length(vec2((p.x+.15)*.76,channel*1.9)));
        vec2 disk=vec2((p.x+.12)*1.19,(p.y+.47+.46*p.x)*2.12);
        float radius=max(.002,length(disk));
        float arc=atan(disk.y,disk.x)-1.67*log(radius+.032)+.18*layer;
        float arms=exp(-abs(sin(arc+.21*(gauze-.5)))*6.8)*exp(-radius*1.85);
        float starlight=arms*smoothstep(.27,.64,.79*bulky+.21*gauze);
        float nucleus=exp(-9.8*radius);
        vec3 plum=vec3(.037,.016,.080), blue=vec3(.017,.058,.120);
        vec3 rgb=mix(plum,blue,smoothstep(-.42,.56,p.x+.27*bulky));
        rgb*=.47+.36*gauze+.24*energy;
        rgb+=spray*vec3(.064,.108,.177);
        rgb+=ridge*mix(vec3(.037,.144,.186),vec3(.184,.122,.157)*warmth,
          smoothstep(.19,.7,gauze));
        rgb+=core*vec3(.124,.140,.183)+filaments*vec3(.046,.109,.145);
        rgb+=cluster*core*vec3(.164,.083,.032);
        float points=tinyStars(p*vec2(71.,112.)+layer*23.)+tinyStars(p*127.+layer*17.)*.52;
        rgb+=points*(branch*.20+core*.44+starlight*.88)*vec3(.34,.43,.58);
        rgb+=starlight*mix(vec3(.113,.099,.240),vec3(.154,.194,.284),wisps);
        rgb+=nucleus*vec3(.232,.159,.117);
        float train=.5+.5*sin(15.*p.x+6.*gauze-flow);
        float rift=branch*smoothstep(.45,.76,wisps)*exp(-abs(spine+.08)*8.);
        rgb*=1.-.47*rift;
        rgb+=energy*ridge*train*vec3(.014,.037,.052);
        float fade=.83*taper*(.23*branch+.30*spray+.18*core+.11*fringe+.62*starlight+.39*nucleus);
        gl_FragColor=vec4(rgb,fade);
      }`
  })
  const cloud=new T.Mesh(mesh,material)
  cloud.position.set(612,layer===0?-495:-240,layer===0?-545:-190)
  cloud.renderOrder=layer===0?1:2
  scene.add(cloud)
}

function stars(scene,uniforms,width,height,layer,portrait){
  const n=layer===0?2350:layer===1?760:26
  const positions=new Float32Array(n*3),seeds=new Float32Array(n)
  const dir=new T.Vector3()
  for(let i=0;i<n;i++){
    const seed=i*5+layer*619
    if(layer===2){
      positions.set([(random(seed)-.5)*2250+610,-272+random(seed+1)*460,-920+1450*random(seed+2)],i*3)
    }else if(layer===1){
      const x=(random(seed)-.5)*1.76
      const scatter=(random(seed+1)-.5)*(i%7===0?.98:.31)
      const z=-.42-.6*x-.105*Math.sin(x*5.1-1)+scatter
      positions.set([612+x*(portrait?1650:2000),-320+random(seed+2)*131,-190-z*1925],i*3)
    }else{
      const a=random(seed+1)*TAU
      const b=(random(seed+2)*2-1)*(i%4===0?1:.28*(.35+random(seed+4)))
      const r=Math.sqrt(1-b*b)
      dir.copy(pole).multiplyScalar(b).addScaledVector(along,Math.cos(a)*r).addScaledVector(across,Math.sin(a)*r)
      positions.set([dir.x*3900,dir.y*3900,dir.z*3900],i*3)
    }
    seeds[i]=random(seed+3)
  }
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.BufferAttribute(positions,3))
  geometry.setAttribute('seed',new T.BufferAttribute(seeds,1))
  const material=new T.ShaderMaterial({
    uniforms:{...uniforms,pixels:{value:Math.min(width,height)/1080},layer:{value:layer}},
    transparent:true,depthWrite:false,
    vertexShader:/* glsl */`
      uniform float pixels,layer,shine,flow;
      uniform vec2 drift;
      attribute float seed;
      varying float brightness,glint,c;
      void main(){
        vec3 pos=position;
        if(layer>1.5)pos+=vec3(drift.x*10600.,sin(seed*30.+flow)*32.,drift.y*6800.);
        vec4 v=layer>.5?modelViewMatrix*vec4(pos,1.):vec4(mat3(viewMatrix)*pos,1.);
        gl_Position=projectionMatrix*v;
        if(layer<.5)gl_Position.z=gl_Position.w*.9998;
        glint=smoothstep(.969,1.,seed);
        c=fract(seed*8.71);
        float twinkle=.89+.11*cos(seed*161.+flow);
        brightness=(.26+seed*.42+glint*.32)*(1.+shine*.28*glint)*twinkle;
        float s=(2.1+seed*4.4+glint*11.8)*pixels;
        if(layer>.5&&layer<1.5){s*=clamp(1180./max(170.,-v.z),.53,1.28);brightness*=.78;}
        if(layer>1.5){s=(6.+seed*15.)*pixels*900./max(240.,-v.z);brightness*=.27;}
        gl_PointSize=max(1.,s);
      }`,
    fragmentShader:/* glsl */`
      uniform float layer;
      varying float brightness,glint,c;
      void main(){
        vec2 st=(gl_PointCoord-.5)*2.;
        float d=length(st);
        float core=exp(-(layer>1.5?3.8:6.4)*d*d);
        float glow=glint*.39*exp(-2.7*d*d);
        float disc=(core+glow)*(1.-smoothstep(.72,1.,d));
        vec3 cold=vec3(.30,.49,.78),warm=vec3(.79,.49,.25);
        vec3 rgb=mix(cold,warm,smoothstep(.7,.98,c));
        rgb=mix(rgb,vec3(.78,.81,.79),glint*.56);
        gl_FragColor=vec4(rgb,brightness*disc);
      }`
  })
  const points=new T.Points(geometry,material)
  points.frustumCulled=false
  points.renderOrder=layer===0?0:3+layer
  scene.add(points)
}

export function galaxyScene(scene,{renderer,portrait,seconds,loop,intensity}){
  const uniforms={
    grain:{value:grainTexture()},drift:{value:new T.Vector2()},energy:{value:0},
    shine:{value:0},flow:{value:0}
  }
  sky(scene,uniforms)
  const {width,height}=renderer.domElement
  stars(scene,uniforms,width,height,0,portrait)
  dustLayer(scene,uniforms,0,portrait)
  dustLayer(scene,uniforms,1,portrait)
  stars(scene,uniforms,width,height,1,portrait)
  if(intensity>0)stars(scene,uniforms,width,height,2,portrait)
  const rim=new T.DirectionalLight(0xa2c3ff,.3)
  rim.position.set(-440,280,-1360)
  rim.target.position.set(650,0,-130)
  scene.add(rim,rim.target)
  return (t,{low,high,chord,run,swell})=>{
    const phase=loop?TAU*t/seconds:t*.29
    uniforms.drift.value.set(Math.sin(phase)*.011,Math.cos(phase)*.009)
    uniforms.flow.value=phase
    uniforms.energy.value=Math.min(1,.68*swell+.14*low+.12*chord+.15*run)*intensity
    uniforms.shine.value=high*intensity
    rim.intensity=.3+uniforms.energy.value*.065
  }
}
