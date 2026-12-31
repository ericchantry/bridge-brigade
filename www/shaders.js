/* GPU code. The ray tracer lives in TRACE: every character near the squad is described by a few
   capsules, filed in a grid over the road (uGrid). From each road pixel a ray is walked through the
   grid towards the sun, towards an explosion, or along the mirror direction in a puddle. */
(function () {
  'use strict';
  const GX = 12, GZ = 64, SLOTS = 7, Z0 = 54, BOSS = 20, GATES = 6;

  const SKY = `
uniform vec3 uSun, uSunCol, uZen, uHor, uSeaCol; uniform float uScroll, uTime, uFog, uPlace, uAmb, uNight;
vec3 skyCol(vec3 d){
  float y=max(d.y,0.); vec3 c=mix(uHor,uZen,1.-pow(1.-y,3.2));
  float s=max(dot(d,uSun),0.); c+=uSunCol*(pow(s,6.)*.035+pow(s,60.)*.12);
  return d.y<0.?mix(uHor,uSeaCol,smoothstep(0.,-.12,d.y)):c;
}
vec3 fogIt(vec3 c,vec3 ro,vec3 p){ vec3 v=p-ro; float d=length(v); float f=1.-exp(-pow(d*uFog,2.2)); return mix(c,skyCol(normalize(vec3(v.x,abs(v.y)*.15+.02*d,v.z))),clamp(f,0.,1.)); }
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vnoise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=0.,w=.5; for(int i=0;i<5;i++){ a+=w*vnoise(p); p=mat2(1.6,1.2,-1.2,1.6)*p; w*=.5; } return a; }
`;

  // Sun rays against the bridge itself: towers, main cables, hangers, cross beams and railing.
  const BRIDGE = `
float cableY(float z){ float u=fract((30.+uScroll-z)/56.); return 2.4+14.6*(2.*u-1.)*(2.*u-1.); }
float towerDz(float z){ return abs(mod(z-30.-uScroll+28.,56.)-28.); }
float bridgeVis(vec3 p,vec3 rd){
  float v=1., sx=rd.x>0.?1.:-1.;
  float t=(sx*6.7-p.x)/rd.x;
  if(t>0.){ vec3 q=p+rd*t; float w=.02+t*.011, cy=cableY(q.z);
    if(q.y>-3.&&q.y<18.5){
      v*=smoothstep(-w,w,abs(q.y-cy)-.17);
      if(q.y<cy){ float h=abs(fract((30.+uScroll-q.z)/4.+.5)-.5)*4.; v*=1.-(1.-smoothstep(0.,w+.05,h))*min(1.,.05/w); }
      v*=smoothstep(.72-w,.72+w,towerDz(q.z));
    } }
  t=(sx*5.62-p.x)/rd.x;
  if(t>0.){ vec3 q=p+rd*t; if(q.y<1.5&&q.y>0.){ float w=.012+t*.01; float r=min(abs(q.y-.86),abs(q.y-1.32))-.045; v*=.12+.88*smoothstep(-w,w,r); float h=abs(fract((uScroll-q.z)/2.)-.5)*2.; v*=.12+.88*smoothstep(.06-w,.06+w,h); } }
  for(int i=0;i<2;i++){ float y=i==0?12.5:17.; t=(y-p.y)/rd.y; vec3 q=p+rd*t; if(abs(q.x)<7.) v*=smoothstep(.5-t*.011,.55+t*.011,towerDz(q.z)); }
  return v;
}
`;

  const TRACE = `
uniform highp sampler2D uGrid; uniform vec4 uBossA[${BOSS}], uBossB[${BOSS}]; uniform int uBossN; uniform vec3 uBossCol;
uniform vec4 uGate[${GATES}]; uniform vec4 uGateCol[${GATES}]; uniform int uGateN;
vec4 ent(ivec2 c,int i,int k){ return texelFetch(uGrid,ivec2(c.x*${SLOTS}+i,c.y*2+k),0); }
float capSh(vec3 ro,vec3 rd,vec3 a,vec3 b,float r,float k){           // soft shadow of one capsule
  vec3 ba=b-a,oa=ro-a; float oad=dot(oa,rd),dba=dot(rd,ba),bb=dot(ba,ba),ob=dot(oa,ba);
  vec2 th=vec2(-oad*bb+dba*ob,ob-oad*dba)/max(bb-dba*dba,1e-4); th.x=max(th.x,1e-4); th.y=clamp(th.y,0.,1.);
  float d=length(a+ba*th.y-ro-rd*th.x)-r; float s=clamp(k*d/th.x+.5,0.,1.); return s*s*(3.-2.*s);
}
float capHit(vec3 ro,vec3 rd,vec3 a,vec3 b,float r){                   // ray against one capsule
  vec3 ba=b-a,oa=ro-a; float bb=dot(ba,ba),bd=dot(ba,rd),bo=dot(ba,oa),ro2=dot(rd,oa),oo=dot(oa,oa);
  float A=bb-bd*bd,B=bb*ro2-bo*bd,C=bb*oo-bo*bo-r*r*bb,h=B*B-A*C;
  if(h>=0.){ float t=(-B-sqrt(h))/A,y=bo+t*bd; if(y>0.&&y<bb) return t; vec3 oc=y<=0.?oa:ro-b; B=dot(rd,oc); C=dot(oc,oc)-r*r; h=B*B-C; if(h>0.) return -B-sqrt(h); }
  return -1.;
}
void parts(int kind,vec4 m,int i,out vec3 a,out vec3 b,out float r){
  if(kind<4){ float f=m.y;
    if(i==0){ a=vec3(0,.76,0); b=vec3(0,1.17,0); r=.27; }
    else if(i==1){ a=vec3(0,1.46,0); b=vec3(0,1.53,0); r=.29; }
    else if(i==4){ a=vec3(.05*f,1.05,.15*f); b=vec3(.05*f,1.05,-.95*f); r=.075; }
    else { float s=i==2?1.:-1.; a=vec3(.13*s,.62,0); b=vec3(.13*s,.12+abs(m.x)*.14,-m.x*s*f*.46); r=.115; } }
  else if(kind==5){ float s=float(i)-1.; a=vec3(i==1?0.:.56*s,i==1?1.5:.36,0); b=a+vec3(0,.42,0); r=i>2?0.:.52; if(i>2){a=vec3(0,.5,0);b=a+vec3(0,.1,0);} }
  else if(kind==6){ a=vec3(-.45,.68,0); b=vec3(.45,.68,0); r=i==0?.68:0.; }
  else { a=vec3(-.22,.5,0); b=vec3(.22,.5,0); r=i==0?.42:0.; }
}
#define DDA vec2 g=vec2(p.x+${GX / 2}.,p.z+${Z0}.),ir=1./(abs(rd.xz)+1e-5); ivec2 c=ivec2(floor(g)),st=ivec2(rd.x>0.?1:-1,rd.z>0.?1:-1); vec2 fr=fract(g),tm=vec2(rd.x>0.?1.-fr.x:fr.x,rd.z>0.?1.-fr.y:fr.y)*ir;
float crowdVis(vec3 p,vec3 rd,float maxT,float k){
  float v=1.; DDA
  for(int s=0;s<STEPS;s++){
    if(c.x<0||c.x>${GX - 1}||c.y<0||c.y>${GZ - 1}) break;
    for(int j=0;j<${SLOTS};j++){
      vec4 e=ent(c,j,0); if(e.z<=0.) break;
      vec3 o=(p-vec3(e.x,e.w,e.y))/e.z; vec2 n=normalize(rd.xz); if(abs(o.x*n.y-o.z*n.x)>.85) continue;
      vec4 m=ent(c,j,1); int kind=int(m.z+.5);
      for(int i=0;i<PARTS;i++){ vec3 a,b; float r; parts(kind,m,i,a,b,r); if(r>0.) v=min(v,capSh(o,rd,a,b,r,k)); }
    }
    float t=min(tm.x,tm.y); if(v<.02||t>maxT||p.y+rd.y*t>3.4) break;
    if(tm.x<tm.y){ tm.x+=ir.x; c.x+=st.x; } else { tm.y+=ir.y; c.y+=st.y; }
  }
  for(int i=0;i<uBossN;i++) v=min(v,capSh(p,rd,uBossA[i].xyz,uBossB[i].xyz,uBossA[i].w,k));
  return v;
}
vec3 gateLight(vec3 p,vec3 rd){                                          // sun through coloured glass
  vec3 v=vec3(1);
  for(int i=0;i<uGateN;i++){ vec4 q=uGate[i]; float t=(q.z-p.z)/rd.z; if(t<0.) continue; vec3 h=p+rd*t; float w=.02+t*.012;
    float in1=smoothstep(q.x-w,q.x+w,h.x)*(1.-smoothstep(q.y-w,q.y+w,h.x))*(1.-smoothstep(1.98-w,1.98+w,h.y));
    float e=min(min(h.x-q.x,q.y-h.x),min(abs(h.y-1.92),9.)); float bar=(1.-smoothstep(.11-w,.11+w,e));
    v*=mix(vec3(1),mix(uGateCol[i].rgb,vec3(.04),bar),in1*(.75+.25*bar)); }
  return v;
}
float nearAO(vec3 p){                                                    // how much sky nearby bodies block
  ivec2 c=ivec2(floor(vec2(p.x+${GX / 2}.,p.z+${Z0}.))); if(c.x<0||c.x>${GX - 1}||c.y<0||c.y>${GZ - 1}) return 1.;
  float a=1.; for(int j=0;j<${SLOTS};j++){ vec4 e=ent(c,j,0); if(e.z<=0.) break; float d=length(p.xz-e.xy)/e.z; a*=1.-.62*(1.-smoothstep(.05,.62,d))*exp(-max(0.,e.w)*2.); } return a;
}
vec3 kindCol(int kind,int i){
  if(kind==0) return i==1?vec3(.02,.24,.8):i==0?vec3(.05,.22,.62):i==4?vec3(.05,.06,.09):vec3(.02,.16,.6);
  if(kind==1) return i==1?vec3(.72,.012,.02):i==0?vec3(.2,.02,.03):i==4?vec3(.7,.4,.25):vec3(.62,.012,.02);
  if(kind==2||kind==6) return vec3(.9,.5,.05);
  if(kind==4) return vec3(.8,.16,.03);
  if(kind==5) return vec3(.42,.2,.08);
  return vec3(.5);
}
#ifdef REFLECT
vec3 mirror(vec3 p,vec3 rd){
  float best=1e9; vec3 N=vec3(0,1,0),alb=vec3(0); DDA
  for(int s=0;s<STEPS;s++){
    if(c.x<0||c.x>${GX - 1}||c.y<0||c.y>${GZ - 1}) break;
    for(int j=0;j<${SLOTS};j++){
      vec4 e=ent(c,j,0); if(e.z<=0.) break;
      vec3 o=(p-vec3(e.x,e.w,e.y))/e.z; vec2 n=normalize(rd.xz); if(abs(o.x*n.y-o.z*n.x)>.62) continue;
      vec4 m=ent(c,j,1); int kind=int(m.z+.5);
      for(int i=0;i<PARTS;i++){ vec3 a,b; float r; parts(kind,m,i,a,b,r); if(r<=0.) continue; float t=capHit(o,rd,a,b,r); if(t>0.&&t*e.z<best){ best=t*e.z; vec3 h=o+rd*t,ab=b-a; N=(h-a-ab*clamp(dot(h-a,ab)/dot(ab,ab),0.,1.))/r; alb=kindCol(kind,i); } }
    }
    float t=min(tm.x,tm.y); if(best<t||p.y+rd.y*t>3.4) break;
    if(tm.x<tm.y){ tm.x+=ir.x; c.x+=st.x; } else { tm.y+=ir.y; c.y+=st.y; }
  }
  for(int i=0;i<uBossN;i++){ vec3 a=uBossA[i].xyz,b=uBossB[i].xyz; float t=capHit(p,rd,a,b,uBossA[i].w); if(t>0.&&t<best){ best=t; vec3 h=p+rd*t,ab=b-a; N=(h-a-ab*clamp(dot(h-a,ab)/dot(ab,ab),0.,1.))/uBossA[i].w; alb=uBossCol; } }
  vec3 col=skyCol(rd);
  float sx=rd.x>0.?1.:-1.,t=(sx*6.25-p.x)/rd.x; vec3 q=p+rd*t; if(t<best&&towerDz(q.z)<.7&&q.y<18.) { best=t; alb=vec3(.62,.12,.05); N=vec3(-sx,0,0); }
  t=(sx*6.7-p.x)/rd.x; q=p+rd*t; if(t<best&&abs(q.y-cableY(q.z))<.2){ best=t; alb=vec3(.62,.12,.05); N=vec3(-sx*.6,.8,0); }
  if(best<1e8) col=alb*(uSunCol*max(dot(N,uSun),0.)*.9+mix(vec3(.25,.24,.23),uZen*1.1+.35,N.y*.5+.5));
  for(int i=0;i<uGateN;i++){ vec4 g4=uGate[i]; float tt=(g4.z-p.z)/rd.z; if(tt>0.&&tt<best){ vec3 h=p+rd*tt; if(h.x>g4.x&&h.x<g4.y&&h.y<2.) col=mix(col,uGateCol[i].rgb*1.5,.6); } }
  return col;
}
#endif
`;

  const ROAD_V = `varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`;
  const ROAD_F = SKY + BRIDGE + TRACE + `
varying vec3 vW; uniform sampler2D uTex, uNrm; uniform vec4 uLamp; uniform vec3 uLampCol; uniform vec4 uMuzzle; uniform float uWet; uniform vec4 uHole[4]; uniform int uHoleN; uniform vec4 uHex;
void main(){
  vec2 hw=vec2(vW.x,vW.z-uScroll); float rim=0.;                          // broken edges where the road fell away
  if(uHoleN>0){ float he=(vnoise(hw*1.3)-.5)*1.1+(vnoise(hw*4.)-.5)*.45;
    for(int i=0;i<uHoleN;i++){ vec4 h=uHole[i]; float q=min(h.x<-5.?h.y-vW.x:vW.x-h.x,min(vW.z-h.z,h.w-vW.z)*.8)+he*.7; if(q>0.) discard; rim=max(rim,smoothstep(-.55,0.,q)); } }
  vec3 V=normalize(cameraPosition-vW); float dist=length(cameraPosition-vW);
  vec2 w=vec2(vW.x,vW.z-uScroll), uv=w/7.;
  vec3 alb=texture2D(uTex,uv).rgb; vec3 nr=texture2D(uNrm,uv).rgb;
  float mac=fbm(w*.11+7.), mid=fbm(w*.55);                                 // big stains hide the tiling
  vec3 alb2=texture2D(uTex,uv.yx*.43+.31).rgb; alb=mix(alb,alb2,.35); alb*=alb*mix(.95,1.55,mac)*1.6; float rough=clamp(nr.b*.95,.3,1.);
  vec2 n2=nr.xy*2.-1.;
  float grime=smoothstep(.45,.75,mid); alb*=mix(1.,.8,grime);
  float ax=abs(vW.x), wear=smoothstep(.25,.62,nr.b*.55+mid*.75);             // worn paint
  float line=smoothstep(.09,.075,abs(ax-4.72))+smoothstep(.085,.07,ax)*step(fract(w.y/6.),.5);
  alb=mix(alb,vec3(.74,.73,.68),clamp(line,0.,1.)*wear*.85);
  float jz=abs(fract(w.y/14.)-.5)*14.; float joint=smoothstep(6.93,6.96,jz); alb*=1.-.75*joint;
  float tyre=smoothstep(.55,0.,abs(ax-2.3))*.22; alb*=1.-tyre*(.5+mid);
  float pud=fbm(w*.23+vec2(3.1,9.)); float wet=smoothstep(.565,.63,pud+tyre*.12-.05*(nr.b-.5))*uWet, damp=smoothstep(.46,.61,pud)*uWet;
  alb*=mix(1.,.5,damp); rough=mix(rough,.34,damp*.7); rough=mix(rough,.045,wet);
  float rip=(1.-smoothstep(14.,46.,dist));
  vec2 rp=vec2(vnoise(w*5.+uTime*1.3)-.5,vnoise(w*5.+9.-uTime*1.1)-.5)*.022*rip;
  n2=mix(n2*1.15*rip,rp,wet);
  vec3 glow=vec3(0);
  if(uPlace>.5&&uPlace<1.5){ float sn=smoothstep(.44,.62,fbm(w*.4+2.)*.75+(ax-2.2)*.12+.1*(nr.b-.6)); alb=mix(alb,vec3(.8,.86,.95),sn); rough=mix(rough,.85,sn); wet*=1.-sn; n2=mix(n2,(vec2(vnoise(w*6.),vnoise(w*6.+5.))-.5)*.5,sn); }
  else if(uPlace>1.5&&uPlace<2.5){ alb*=vec3(.62,.55,.53); float ck=smoothstep(.03,.0,abs(fbm(w*.55+3.)-.5))*smoothstep(.44,.6,mid); glow=vec3(5.,.95,.08)*ck*(.7+.3*sin(uTime*2.+w.y)); alb*=1.-ck*.8; }
  else if(uPlace>2.5){ alb*=.62; glow=(ax>4.?vec3(2.4,.12,1.5):vec3(.08,1.3,2.))*clamp(line,0.,1.)*.75; }
  if(uHex.z>0.){ float r=length(vW.xz-vec2(uHex.x,0.)), in1=uHex.y-r;                  // the Blast leaves the road cracked and burning
    if(in1>-1.5){ float tr=in1>0.?exp(-in1*.16):exp(in1*3.); float ck=pow(1.-abs(2.*vnoise(w*1.9+3.*mid)-1.),7.)*.55+.8*pow(1.-abs(2.*fbm(w*2.2)-1.),11.);
      glow+=(mix(vec3(1.2,.1,2.4),vec3(.15,2.8,.5),smoothstep(.35,.65,mid))*ck*1.7+vec3(.1,.55,.2)*exp(-abs(in1)*.9))*tr*uHex.z; alb*=1.-.55*tr*uHex.z; } }
  alb*=1.-.8*rim; wet*=1.-rim;
  vec3 N=normalize(vec3(n2.x,1.,n2.y));
  float ndl=max(dot(N,uSun),0.), ndv=max(dot(N,V),.02);
  vec3 vis=vec3(bridgeVis(vW,uSun));
  if(vis.x>.02) vis*=crowdVis(vW,uSun,9.,9.);
  vis*=gateLight(vW,uSun);
  float ao=nearAO(vW)*mix(.55,1.,smoothstep(5.25,4.3,ax));
  vec3 col=alb*uSunCol*ndl*vis;
  col+=alb*mix(uHor,uZen,.45)*1.05*ao*uAmb+glow;
  vec3 H=normalize(V+uSun); float a=rough*rough,a2=a*a,nh=max(dot(N,H),0.),dd=nh*nh*(a2-1.)+1.;
  float F0=mix(.035,.06,wet), F=F0+(1.-F0)*pow(1.-ndv,5.);
  float spec=a2/(3.14*dd*dd)*.25/max(ndl+ndv-ndl*ndv,.12)*(F0+(1.-F0)*pow(1.-max(dot(H,V),0.),5.)); col+=uSunCol*vis*min(spec,40.)*ndl;
  vec3 R=reflect(-V,N); R.y=max(R.y,.02); R=normalize(R);
  float gloss=1.-smoothstep(.05,.62,rough);
#ifdef REFLECT
  vec3 env=wet>.03?mirror(vW+vec3(0,.01,0),R):skyCol(R);
#else
  vec3 env=skyCol(R);
#endif
  col=mix(col,env,clamp(F*mix(.35,1.9,wet)*max(gloss,.22),0.,.92)*mix(ao,1.,wet));
  if(uLamp.w>0.){ vec3 L=uLamp.xyz-vW; float d=length(L); L/=d; float at=uLamp.w/(1.+d*d*.22);
    if(at>.02){ float lv=1.;
#ifdef LAMP
      lv=crowdVis(vW,L,d,5.);
#endif
      col+=(alb+.03*wet)*uLampCol*at*max(dot(N,L),0.)*lv; } }
  if(uMuzzle.w>0.){ vec2 m=(vW.xz-uMuzzle.xz)/vec2(uMuzzle.y,1.4); col+=alb*vec3(1.6,.95,.4)*uMuzzle.w*exp(-dot(m,m)); }
  gl_FragColor=vec4(fogIt(col,cameraPosition,vW),1.);
}`;

  const SEA_F = SKY + `
varying vec3 vW; uniform sampler2D uWave;
vec3 wv(vec2 p){ return texture2D(uWave,p).rgb; }
void main(){
  vec3 V=normalize(cameraPosition-vW); float dist=length(cameraPosition-vW); vec2 w=vec2(vW.x,vW.z-uScroll);
  vec3 a=wv(w/64.+uTime*vec2(.004,.011)),b=wv(w.yx/23.+uTime*vec2(-.012,.017)),c=wv(w/8.1+uTime*vec2(.03,.022));
  float far=smoothstep(30.,170.,dist);
  vec2 n=(a.xy-.5)*1.5+(b.xy-.5)*1.1+(c.xy-.5)*.75*(1.-far); n*=mix(.72,.3,far); vec3 N=normalize(vec3(n.x,1.,n.y));
  float h=a.b*.6+b.b*.4; float ndv=max(dot(N,V),.03),F=.02+.98*pow(1.-ndv,5.);
  if(uPlace>.5){                                                          // the other places: ice field, lava, city streets
    float t0=6.2/uSun.y, sh0=smoothstep(5.6,6.6,abs(vW.x+uSun.x*t0)); vec3 c0;
    if(uPlace<1.5){ float f=fbm(w*.045), k=smoothstep(.02,.0,abs(fbm(w*.09+4.)-.5)); vec2 g=(vec2(fbm(w*.05+.6),fbm(w*.05+vec2(0.,.6)))-f)*3.; float nl=clamp(dot(normalize(vec3(-g.x,1.,-g.y)),uSun),0.,1.); vec3 al=mix(vec3(.42,.63,.78),vec3(.88,.92,.97),smoothstep(.38,.6,f)); al*=1.-k*.55; c0=al*(uSunCol*nl*(.25+.75*sh0)*.75+uHor*.7*uAmb); }
    else if(uPlace<2.5){ vec2 q=w*.055+vec2(uTime*.012,uTime*.03); float f=fbm(q+fbm(q*2.1+uTime*.02)*1.3); float hot=smoothstep(.5,.4,f), vein=smoothstep(.05,.0,abs(f-.55)); c0=vec3(.035,.022,.02)*(1.+2.*vnoise(w*.9))+vec3(4.2,.62,.04)*hot*(.6+.7*vnoise(w*.3+uTime*.2))+vec3(5.,1.4,.15)*vein*.8; }
    else { vec2 b=abs(fract(w/14.)-.5)*14.; float st=min(b.x,b.y); float road=smoothstep(1.5,1.2,st); vec2 cell=floor(w/14.); float car=step(.82,fract((b.x<b.y?w.y:w.x)*.13+uTime*(hash(cell+(b.x<b.y?0.:9.))-.5)*1.6))*smoothstep(.75,.45,abs(st-.6)); c0=vec3(.008,.01,.02)+road*vec3(.03,.028,.05)+car*(hash(cell)>.5?vec3(2.4,1.7,.8):vec3(2.2,.15,.08))+smoothstep(.16,.04,st)*vec3(.5,.22,.06); c0+=vec3(.25,.04,.35)*fbm(w*.03)*.12; }
    gl_FragColor=vec4(fogIt(c0,cameraPosition,vW),1.); return; }
  float t=(6.2)/uSun.y; vec2 dk=vW.xz+uSun.xz*t; float sh=smoothstep(5.6,6.6,abs(dk.x));                 // the deck's shadow on the water
  vec3 deep=uSeaCol*.32, turq=uSeaCol*vec3(1.25,1.5,1.35);
  vec3 col=mix(deep,turq,smoothstep(.38,.74,h)*.8+.1)*(.45+.75*sh);
  col+=uSeaCol*vec3(.9,1.4,1.2)*pow(max(dot(V,-normalize(uSun*vec3(1,.2,1))),0.),3.)*smoothstep(.45,.8,h)*.5*sh;
  vec3 R=reflect(-V,N); R.y=abs(R.y)+.01; R=normalize(R); vec3 env=skyCol(R);
  float sx=vW.x>0.?1.:-1.; float tt=(sx*6.7-vW.x)/R.x; if(tt>0.){ vec3 q=vW+R*tt; float dz=abs(mod(q.z-30.-uScroll+28.,56.)-28.); if(q.y<18.&&(dz<.8||abs(q.y+.6)<1.4)) env=mix(env,dz<.8?vec3(.4,.09,.04):vec3(.12),.8); }
  col=mix(col,env,F);
  float g=max(dot(R,uSun),0.); col+=uSunCol*(pow(g,900.)*26.+pow(g,120.)*.9)*sh;
  float foam=smoothstep(.66,.86,h+.1*(c.b-.5))*(1.-far*.6); col=mix(col,vec3(.9,.95,1.)*(.55+.5*sh),foam*.55);
  float leg=length(vec2(abs(vW.x)-6.7,abs(mod(vW.z-30.-uScroll+28.,56.)-28.))); col=mix(col,vec3(.9)*(.5+.5*sh),smoothstep(2.6,.8,leg+c.b*1.2)*.8);
  gl_FragColor=vec4(fogIt(col,cameraPosition,vW),1.);
}`;

  const SKY_F = SKY + `
varying vec3 vW; uniform float uDisk;
void main(){
  vec3 d=normalize(vW-cameraPosition); vec3 c=skyCol(d);
  if(d.y>.015){ vec2 p=d.xz/(d.y+.14)*1.15+vec2(uTime*.006,uScroll*.0006); float n=fbm(p*1.4), m=fbm(p*1.4+uSun.xz*.22);
    float k=smoothstep(.5,.76,n)*smoothstep(.015,.16,d.y); float li=clamp(.62+(n-m)*3.2,0.,1.4);
    c=mix(c,mix(uHor*.72+uZen*.2,uHor*.3+uSunCol*.32,li),k*.92); }
  if(uNight>.5&&d.y>.02){ vec2 q=d.xz/(d.y+.3)*70.; vec2 i=floor(q); float h=hash(i); c+=vec3(.8,.9,1.)*step(.965,h)*smoothstep(.45,.1,length(fract(q)-.5))*(.6+.4*sin(uTime*3.+h*90.))*smoothstep(.02,.2,d.y); }
  float s=dot(d,uSun); c+=uSunCol*smoothstep(uNight>.5?.9985:.9994,uNight>.5?.9988:.9997,s)*uDisk;
  gl_FragColor=vec4(c,1.);
}`;

  // Glass walls: blue lets shots through, so it is thin and rippling; red is thick and solid.
  const GLASS_V = `varying vec2 vU; varying vec3 vW,vN; void main(){ vU=uv; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vN=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*w; }`;
  const GLASS_F = SKY + `
varying vec2 vU; varying vec3 vW,vN; uniform vec3 uCol; uniform float uHit,uOpen,uWide;
void main(){
  vec3 V=normalize(cameraPosition-vW); vec2 p=vec2(vU.x*uWide,vU.y*1.8);
  float e=min(min(vU.x*uWide,(1.-vU.x)*uWide),min(vU.y,1.-vU.y)*1.8); float rim=exp(-e*7.);
  vec3 N=normalize(vN+vec3(vnoise(p*3.+uTime*.6)-.5,vnoise(p*3.+7.)-.5,0.)*.22); if(dot(N,V)<0.) N=-N;
  float F=.05+.95*pow(1.-max(dot(N,V),0.),4.); vec3 R=reflect(-V,N); vec3 env=skyCol(vec3(R.x,abs(R.y),R.z));
  float s; vec3 c;
  if(uOpen>.5){ float wv=sin(p.y*9.-uTime*4.+vnoise(p*2.4+uTime)*5.)*.5+.5; s=.24+.12*wv; c=uCol*(.42+.42*wv); }
  else { vec2 q=vec2(p.x*1.5+step(1.,mod(p.y*3.,2.))*.5,p.y*3.); vec2 f=abs(fract(q)-.5); float m=smoothstep(.44,.5,max(f.x,f.y)); s=.8+.15*m; c=uCol*(.4+.25*hash(floor(q)))*(1.-.5*m); }
  c+=uCol*rim*1.3+env*F*.3; c+=(uCol*.7+.12)*uHit*(uOpen>.5?.3:1.);
  gl_FragColor=vec4(fogIt(c,cameraPosition,vW),clamp(s+rim*.6+F*.2+uHit*.1,0.,1.));
}`;

  /* The Blast: a wall of living magic. Dark inside, veined with green and violet, tendrils along the
     top, and eyes that open as it passes. uR is how far it has travelled, uA how solid it still is. */
  const HEX_V = `varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`;
  const SS = `
float ss(float a,float b,float x){ float t=clamp((x-a)/(b-a),0.,1.); return t*t*(3.-2.*t); }          // like smoothstep, but safe when a > b
float fb3(vec2 p){ float a=0.,w=.55; for(int i=0;i<3;i++){ a+=w*vnoise(p); p=mat2(1.6,1.2,-1.2,1.6)*p; w*=.5; } return a; }
`;
  const HEX_F = SKY + SS + `
varying vec2 vU; uniform float uR,uA,uSeed;
void main(){
  float arc=(vU.x-.5)*3.1416*uR+uSeed*17., v=vU.y, t=uTime;
  float warp=fb3(vec2(arc*.35,v*1.6-t*1.1)+uSeed);
  float ten=pow(vnoise(vec2(arc*.85+warp*1.3,t*.9+uSeed)),1.6), thin=pow(vnoise(vec2(arc*2.6-warp*2.,t*1.7)),3.);
  float H=.3+.5*ten+.28*thin, body=ss(H,H-.22,v+(warp-.5)*.42); if(body*uA<.01) discard;
  float n=fb3(vec2(arc*.6+warp*2.2,v*2.8-t*2.4)), vein=pow(1.-abs(2.*n-1.),9.), fine=pow(1.-abs(2.*fb3(vec2(arc*1.7-t*.5,v*5.-t*3.1+warp*3.))-1.),12.);
  vec3 green=vec3(.22,2.9,.55), violet=vec3(1.25,.12,2.7), c=vec3(.018,.006,.035)+mix(violet,green,ss(.3,.7,warp+.25*(1.-v)))*(vein*1.5+fine*.9);
  float edge=ss(H-.02,H-.2,v+(warp-.5)*.42); c+=mix(green,violet,ten)*(1.-edge)*1.1;                       // burning rim
  c+=vec3(.5,3.6,1.1)*exp(-v*11.)*(.7+.6*vnoise(vec2(arc*3.,t*9.)));                                              // where it meets the road
  float id=floor(arc/3.1), h=hash(vec2(id,uSeed*7.+3.)); vec2 e=vec2(fract(arc/3.1)-.5,(v-(.16+.2*h))*1.75);          // eyes
  float open=ss(.1,.7,sin(t*2.6+h*30.)*.5+.75)*step(.3,h), sz=.1+.08*h, q=length(vec2(e.x/sz*.62,e.y/(sz*.62*open+.001)));
  if(open>.05&&q<1.35){ float iris=ss(.62,.5,length(e)/sz*1.05), slit=ss(.16,.05,abs(e.x)/sz)*ss(.62,.4,abs(e.y)/sz); vec3 ey=mix(vec3(.9,1.15,.55),vec3(2.6,2.2,.12),iris); ey=mix(ey,vec3(.02,0.,.03),slit); c=mix(c,ey,ss(1.,.86,q)); c+=vec3(.6,2.4,.3)*ss(1.35,1.,q)*.35*ss(.9,1.,q); }
  float ends=ss(0.,.09,vU.x)*ss(1.,.91,vU.x);
  gl_FragColor=vec4(c,clamp(body*(.72+vein+fine),0.,.96)*uA*ends);
}`;
  // The summoning circle that opens under the squad.
  const RUNE_F = SKY + SS + `
varying vec2 vU; uniform float uA,uK;
float ln(float d,float w){ return ss(w,w*.25,abs(d))+.35*exp(-abs(d)*34.); }
void main(){
  vec2 p=(vU-.5)*2.; float r=length(p); if(r>1.) discard; float a=atan(p.y,p.x), t=uTime;
  float g=ln(r-.94,.012)+ln(r-.77,.009)+ln(r-.38,.009);
  float s=(a+t*.9)/6.2832*18., id=floor(s); vec2 q=vec2(fract(s)-.5,(r-.855)/.07); float h=hash(vec2(id,4.));                     // glyphs
  if(abs(q.y)<1.) for(int i=0;i<3;i++){ float hh=hash(vec2(id,float(i)*3.7)); vec2 u=q-vec2((hh-.5)*.4,(fract(hh*9.)-.5)*1.1); g+=(fract(hh*31.)>.5?ss(.07,.02,abs(u.x))*step(abs(u.y),.55):ss(.2,.06,abs(u.y))*step(abs(u.x),.24))*.8; }
  float b=a-t*.6; for(int i=0;i<7;i++){ float a0=float(i)*.8976+0., a1=a0+.8976*3.; vec2 A=vec2(cos(a0),sin(a0))*.77,B=vec2(cos(a1),sin(a1))*.77, P=vec2(cos(b),sin(b))*r, ab=B-A; float k=clamp(dot(P-A,ab)/dot(ab,ab),0.,1.); g+=ln(length(P-A-ab*k),.008)*.75; }
  g+=ss(.38,0.,r)*.25*(.5+.5*sin(r*60.-t*14.));
  float sweep=ss(uK*1.25,uK*1.25-.3,r);
  gl_FragColor=vec4(mix(vec3(.2,3.2,.6),vec3(1.5,.2,3.2),ss(.3,.95,r+.15*sin(a*7.+t*3.)))*g,clamp(g,0.,1.)*uA*sweep);
}`;

  const QUAD_V = `varying vec2 vU; void main(){ vU=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }`;
  const BRIGHT_F = `varying vec2 vU; uniform sampler2D tA; uniform vec2 uPx;
void main(){ vec3 c=vec3(0); for(int i=0;i<4;i++){ vec2 o=vec2(i%2==0?-1.:1.,i<2?-1.:1.)*uPx; vec3 s=min(texture2D(tA,vU+o).rgb,vec3(24.)); float l=max(s.r,max(s.g,s.b)); c+=s*smoothstep(1.7,3.6,l); } gl_FragColor=vec4(c*.25,1.); }`;
  const BLUR_F = `varying vec2 vU; uniform sampler2D tA; uniform vec2 uPx;
void main(){ vec3 c=texture2D(tA,vU).rgb*.227; vec2 a=uPx*1.385,b=uPx*3.231; c+=(texture2D(tA,vU+a).rgb+texture2D(tA,vU-a).rgb)*.316+(texture2D(tA,vU+b).rgb+texture2D(tA,vU-b).rgb)*.0703; gl_FragColor=vec4(c,1.); }`;
  const FINAL_F = `varying vec2 vU; uniform sampler2D tA,tB,tC; uniform float uBloom,uExp; uniform vec3 uTint;
vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
void main(){ vec3 c=texture2D(tA,vU).rgb; if(uBloom>0.) c+=(texture2D(tB,vU).rgb*.55+texture2D(tC,vU).rgb*.6)*uBloom;
  c*=uExp*uTint; float l=dot(c,vec3(.2126,.7152,.0722)); c=max(mix(vec3(l),c,1.14),0.); c=aces(c);
  vec2 q=vU-.5; c*=1.-dot(q,q)*.38; c=mix(c*12.92,1.055*pow(max(c,vec3(1e-5)),vec3(1./2.4))-.055,step(.0031308,c));
  c+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)/255.; gl_FragColor=vec4(c,1.); }`;

  window.GLSL = { HEX_V, HEX_F, RUNE_F, GX, GZ, SLOTS, Z0, BOSS, GATES, SKY, BRIDGE, ROAD_V, ROAD_F, SEA_F, SKY_F, GLASS_V, GLASS_F, QUAD_V, BRIGHT_F, BLUR_F, FINAL_F };
})();
