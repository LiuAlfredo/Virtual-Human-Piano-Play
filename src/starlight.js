import * as T from 'three'
import {FINGER_BONES} from '../vendor/etude/rig'
import {contactPoint} from '../vendor/etude/ik'

const vec=()=>new T.Vector3()
const random=i=>Math.abs(Math.sin(i*78.233+91.4)*12345.678)%1

// Each stream runs along the live forearm, wrist, metacarpal and finger bones.
// Give it a volume: the cloud spreads out at the wrist, then fits inside the fingertips.
function constellation(scene,rig,hue){
  const count=3300
  const geom=new T.BufferGeometry()
  const positions=new T.BufferAttribute(new Float32Array(count*3),3)
  const intensity=new T.BufferAttribute(new Float32Array(count),1)
  const seeds=new T.BufferAttribute(Float32Array.from({length:count},(_,i)=>random(i+2)),1)
  geom.setAttribute('position',positions)
  geom.setAttribute('intensity',intensity)
  geom.setAttribute('seed',seeds)
  const dust=new T.Points(geom,new T.ShaderMaterial({
    transparent:true,depthWrite:false,depthTest:false,blending:T.AdditiveBlending,
    uniforms:{hue:{value:hue},time:{value:0}},
    vertexShader:`
      uniform float time;
      attribute float intensity,seed;
      varying float glow,star;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*p;
        float twinkle=pow(.5+.5*sin(seed*834.+time*(2.+seed*4.)),5.);
        star=smoothstep(.976,1.,seed)*twinkle;
        glow=intensity*(.16+twinkle*.62+.2*seed);
        gl_PointSize=clamp((1.9+seed*3.1+star*23.)*960./-p.z,1.,68.);
      }`,
    fragmentShader:`
      varying float glow,star;
      uniform vec3 hue;
      void main(){
        vec2 st=abs(gl_PointCoord-.5)*2.;
        float d=length(st);
        float rays=pow(max(0.,1.-min(st.x,st.y)*14.),4.)*pow(max(0.,1.-d),2.);
        float g=exp(-6.*d*d)+star*(3.*rays+.65*exp(-4.*d));
        gl_FragColor=vec4(mix(hue,vec3(1.),.13+.67*star),glow*g);
        #include <colorspace_fragment>
      }`
  }))
  dust.frustumCulled=false
  dust.renderOrder=14
  scene.add(dust)
  const paths=Object.entries(FINGER_BONES).map(([f,names])=>({
    f:Number(f),bones:['forearm','wrist',...names].map(k=>rig.bones.get(k)),
    path:Array.from({length:6},vec),radius:[52,26,f==='1'?13:9,6,4.5,1.5]
  }))
  const keys=[0,.45,.70,.83,.92,1]
  const p=vec(),dx=vec(),dy=vec(),axis=vec(),up=new T.Vector3(0,1,0)
  const stars=Array.from({length:count},(_,i)=>({
    phase:random(i+31),speed:.14+random(i+33)*.25,r:Math.sqrt(random(i+51)),angle:random(i+74)*Math.PI*2
  }))
  return t=>{
    dust.material.uniforms.time.value=t
    for(const {bones,path,f} of paths){
      bones.forEach((b,j)=>b.getWorldPosition(path[j]))
      path[0].lerp(path[1],.29)
      contactPoint(rig,f,path[5])
      path[5].lerp(path[4],.23)
    }
    stars.forEach(({phase,speed,r,angle},i)=>{
      const {path,radius}=paths[i%5]
      const u=(phase+t*speed)%1
      const k=u<.45?0:u<.7?1:u<.83?2:u<.92?3:4
      const s=(u-keys[k])/(keys[k+1]-keys[k])
      p.lerpVectors(path[k],path[k+1],s)
      axis.subVectors(path[k+1],path[k]).normalize()
      dx.crossVectors(axis,up).normalize()
      dy.crossVectors(axis,dx)
      const a=angle+6*u+t*.48
      const spread=T.MathUtils.lerp(radius[k],radius[k+1],s)*r
      p.addScaledVector(dx,Math.sin(a)*spread).addScaledVector(dy,Math.cos(a)*spread*(k<2?.55:.95))
      positions.setXYZ(i,p.x,p.y,p.z)
      intensity.setX(i,Math.min(1,u*4,(1-u)*8)*(k<2?.92:.49))
    })
    positions.needsUpdate=intensity.needsUpdate=true
  }
}

export function starlight(scene,rig,space){
  const left=rig.side==='left'
  const hue=new T.Color(left?(space?0x11e4ff:0x25d6ff):space?0xd663ec:0xff9936)
  const deep=new T.Color(left?0x2c34c7:space?0x4b27f2:0xb72262)
  const tips=Array.from({length:5},()=>new T.Vector4())
  const surface=rig.mesh.geometry.clone()
  // Narrow and taper the arm into a plume. Preserve all playing surfaces.
  const pos=surface.attributes.position
  for(let j=0;j<pos.count;j++){
    const z=pos.getZ(j)
    const taper=T.MathUtils.smoothstep(z,.02,.19)
    pos.setX(j,pos.getX(j)*(1-.28*taper))
    pos.setY(j,pos.getY(j)*(1-.17*taper))
  }
  surface.computeVertexNormals()
  rig.depthMesh.geometry=rig.mesh.geometry=surface
  rig.depthMesh.visible=true
  rig.mesh.renderOrder=11
  rig.mesh.material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    uniforms:{space:{value:space},hue:{value:hue},deep:{value:deep},time:{value:0},tips:{value:tips}},
    vertexShader:`
      #include <common>
      #include <skinning_pars_vertex>
      varying vec3 V,N,P,W;
      void main(){
        #include <beginnormal_vertex>
        #include <skinbase_vertex>
        #include <skinnormal_vertex>
        #include <begin_vertex>
        #include <skinning_vertex>
        vec4 m=modelViewMatrix*vec4(transformed,1.);
        V=-m.xyz; N=normalMatrix*objectNormal; P=position*1000.;
        W=(modelMatrix*vec4(transformed,1.)).xyz;
        gl_Position=projectionMatrix*m;
      }`,
    fragmentShader:`
      uniform vec3 hue,deep;uniform bool space;
      uniform vec4 tips[5];
      uniform float time;
      varying vec3 V,N,P,W;
      float hash(vec3 p){
        p=fract(p*vec3(.1031,.11369,.13787));
        p+=dot(p,p.yzx+19.19);
        return fract((p.x+p.y)*p.z);
      }
      float noise(vec3 p){
        vec3 i=floor(p), f=fract(p);
        f=f*f*(3.-2.*f);
        return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),
          mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
          mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),
          mix(hash(i+vec3(0,1,1)),hash(i+1.),f.x),f.y),f.z);
      }
      void main(){
        vec3 n=normalize(N),v=normalize(V),r=reflect(-v,n);
        float rim=pow(1.-abs(dot(n,v)),2.3);
        vec3 s=P*vec3(.037,.041,.016)+vec3(.14*time,0.,time*.63);
        float nebula=noise(s+noise(s*1.83))*.62+noise(s*2.4)*.26+noise(s*5.6)*.12;
        float milk=pow(smoothstep(.42,.89,nebula),2.);
        float fade=1.-smoothstep(28.,168.,P.z+50.*(noise(s*3.)-.5));
        float spec=pow(max(0.,1.-abs(r.y-.47)),29.)+.62*pow(max(0.,1.-abs(r.x+.75)),39.);
        if(space)spec=.19*pow(max(0.,dot(r,normalize(vec3(.3,.48,.8)))),7.);
        float play=0.;
        for(int i=0;i<5;i++){
          vec3 d=W-tips[i].xyz;
          play+=tips[i].w*exp(-dot(d,d)/231.);
        }
        vec3 ink=mix(deep,hue,smoothstep(.26,.75,nebula));
        float ndl=.5+.5*dot(n,normalize(vec3(-.5,1.,.38)));
        vec3 light=ink*(.067+.22*ndl*ndl+milk*.83)+hue*(rim*2.+play*1.17)
          +vec3(.92,1.,1.)*(spec*.41+rim*.74+milk*.2+play*.52);
        if(space)light=mix(light,light*hue,.35)+ink*milk*.34;
        gl_FragColor=vec4(light,fade*min(.99,.66+rim+.26*spec+.23*milk+.18*play));
        #include <colorspace_fragment>
      }`
  })
  scene.add(rig.root)
  const stars=constellation(scene,rig,hue)
  const pt=vec()
  return (t,track,down)=>{
    stars(t+(left?0:1.63))
    rig.mesh.material.uniforms.time.value=t
    tips.forEach((v,j)=>{
      const c=track.byFinger[j+1].find(c=>c.start<=t*1000&&t*1000<=c.up)
      contactPoint(rig,j+1,pt)
      v.set(pt.x,pt.y,pt.z,c?down.get(c.pitch)??0:0)
    })
  }
}





