const LIGHT = `
uniform vec3 uSun, uSunCol, uSkyCol, uGroundCol, uFog, uEye; uniform mat4 uShadowM; uniform sampler2DShadow uShadow; uniform float uNight, uSnow, uWet, uTime;
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float shade(vec3 w, vec3 n){
  vec4 q=uShadowM*vec4(w+n*0.9,1.); vec3 c=q.xyz*.5+.5; if(c.z>1.) return 1.;
  float s=0.; for(int i=-1;i<=1;i++) for(int j=-1;j<=1;j++) s+=texture(uShadow, vec3(c.xy+vec2(i,j)/4096.*1.3, c.z-.0009)); return s/9.;
}
vec3 lit(vec3 alb, vec3 n, vec3 w, float ao){
  float s=max(dot(n,uSun),0.); if(s>0.) s*=shade(w,n);
  vec3 amb=mix(uGroundCol,uSkyCol,n.y*.5+.5);
  return alb*(uSunCol*s+amb*ao);
}
vec3 haze(vec3 c, vec3 w){ float d=length(w-uEye); return mix(c,uFog,1.-exp(-pow(d*.00022,2.))); }`;

export const DEPTH_VS = 'in vec3 p; uniform mat4 uVP; void main(){ gl_Position=uVP*vec4(p,1.); }';
export const DEPTH_FS = 'void main(){}';
export const TREE_DEPTH_VS = 'in vec3 p; in vec4 at; uniform mat4 uVP; void main(){ gl_Position=uVP*vec4(p*vec3(at.z,at.z*1.25,at.z)+vec3(at.x,at.z*1.3,at.y),1.); }';

// Husen: en ljus arkitektmodell om dagen, tända fönster på natten, skyltfönster i verksamhetens färg
export const HOUSE_VS = `in vec3 p; in vec3 n; in vec2 uv; in vec3 b; uniform mat4 uVP; uniform sampler2D uGlow; out vec3 w, vn, vb; out vec2 vuv; flat out vec4 glow;
void main(){ w=p; vn=n; vuv=uv; vb=b; int i=int(b.x+.5); glow=texelFetch(uGlow, ivec2(i%256,i/256),0); gl_Position=uVP*vec4(p,1.); }`;
export const HOUSE_FS = `${LIGHT}
in vec3 w, vn, vb; in vec2 vuv; flat in vec4 glow; uniform float uHour, uRim; out vec4 o;
void main(){
  vec3 n=normalize(vn); float id=vb.x, kind=vb.y, h=vb.z;
  if(length(w.xz)>uRim) discard;
  float tone=.9+.2*hash(vec2(id,3.1)); vec3 alb=(kind<.5?vec3(.50,.465,.42):kind<1.5?vec3(.52,.53,.55):vec3(.42,.43,.45))*tone; vec3 em=vec3(0.);
  float ao=mix(.42,1.,smoothstep(0.,16.,w.y));
  if(n.y>.5){ alb*=.92; alb=mix(alb,vec3(.86,.89,.95),uSnow*.9); ao=.95; }
  else {
    vec2 c=vec2(vuv.x/3.1,(vuv.y-.3)/3.05), f=fract(c), q=floor(c); float aa=max(fwidth(c.x),fwidth(c.y));
    float m=smoothstep(.2-aa,.2+aa,f.x)*smoothstep(.8+aa,.8-aa,f.x)*smoothstep(.27-aa,.27+aa,f.y)*smoothstep(.8+aa,.8-aa,f.y); m=mix(m,.3,smoothstep(.35,1.1,aa)); m*=step(vuv.y,h-.7);
    float r=hash(q+id*.37), hr=mod(uHour+24.,24.);
    float eve=smoothstep(15.5,19.,hr+r*1.5)*smoothstep(24.6,21.6,hr+hash(q*1.7+id)*2.6), morn=smoothstep(5.4,6.8,hr+r)*smoothstep(9.2,7.6,hr+r);
    float p=kind<.5?.62*max(eve,morn*.6)+.02:.42*smoothstep(6.5,8.5,hr)*smoothstep(20.,16.8,hr)+.04;
    float on=step(hash(q*3.3+id*1.13),p); on=mix(on,p,smoothstep(.5,1.4,aa));
    alb=mix(alb,vec3(.16,.19,.24),m*.75);
    vec3 warm=mix(vec3(1.,.63,.28),vec3(1.,.82,.58),hash(q+id)); if(kind>.5) warm=vec3(.9,.93,1.);
    em+=warm*on*m*(kind<.5?1.15:.55)*uNight;
    float shop=smoothstep(4.6,3.4,vuv.y); em+=glow.rgb*glow.a*shop*(.55+.45*smoothstep(.06,.12,fract(vuv.x/4.4))) *mix(.35,2.1,uNight);
  }
  vec3 c=lit(alb,n,w,ao)+em; float edge=smoothstep(uRim-90.,uRim,length(w.xz)); c*=1.-.5*edge;
  o=vec4(haze(c,w),1.);
}`;

export const GROUND_VS = 'in vec3 p; in vec3 col; in float k; uniform mat4 uVP; out vec3 w,c; out float vk; void main(){ w=p; c=col; vk=k; gl_Position=uVP*vec4(p,1.); }';
// k: 0 rattens yta, 1 gata, 2 grönt, 3 vatten, 4 torg, 5 rattens räfflade sida
export const GROUND_FS = `${LIGHT}
in vec3 w,c; in float vk; uniform float uRim; out vec4 o;
void main(){
  float r=length(w.xz); vec3 n=vec3(0.,1.,0.), alb=c; float ao=.9;
  if(vk>4.5){ float a=atan(w.z,w.x); float g=sin(a*190.); n=normalize(vec3(cos(a),.12,sin(a))+vec3(-sin(a),0.,cos(a))*cos(a*190.)*.9); alb=vec3(.055)+.035*g; vec3 v=normalize(uEye-w); float sp=pow(max(dot(reflect(-uSun,n),v),0.),18.); vec3 col=alb*(uSunCol*max(dot(n,uSun),0.)+uSkyCol*.8)+uSunCol*sp*.12+uSkyCol*pow(1.-max(dot(n,v),0.),4.)*.25; o=vec4(haze(col*smoothstep(-60.,0.,w.y)+col*.35,w),1.); return; }
  if(vk>.5 && r>uRim) discard;
  if(vk<.5){ if(r<uRim){ float q=abs(fract(r/100.+.5)-.5)*100.; alb+=.02*smoothstep(1.2,.0,q); } else { alb=vec3(.10,.10,.108); float br=.5+.5*sin(r*3.1); alb+=.012*br; } }
  float snow=uSnow*(vk<.5?.55:vk<1.5?.25:vk<2.5?.9:vk<3.5?.12:.35); alb=mix(alb,vec3(.62,.66,.74),snow*step(r,uRim));
  alb*=1.-.45*uWet;
  vec3 col=lit(alb,n,w,ao); vec3 v=normalize(uEye-w);
  if(vk>2.5&&vk<3.5){ vec2 e=w.xz, g=vec2(0.); float a=.035, f=.021; for(int i=0;i<6;i++){ float t=float(i)*2.4+.7; vec2 d=vec2(cos(t),sin(t)); g+=d*cos(dot(e,d)*f+uTime*(.5+float(i)*.23)+float(i)*1.7)*a; e+=g*22.; f*=1.83; a*=.86; } g*=mix(1.,.35,smoothstep(500.,1900.,length(uEye-w))); vec3 q=normalize(vec3(g.x,1.,g.y)); col+=uSkyCol*.5*pow(1.-max(dot(q,v),0.),3.)+uSunCol*pow(max(dot(reflect(-uSun,q),v),0.),120.)*1.5; }
  if(uWet>0.) col+=(uSkyCol*.35+uSunCol*.12)*uWet*pow(1.-max(dot(n,v),0.),4.);
  if(r>uRim&&vk<.5){ float sp=pow(max(dot(reflect(-uSun,n),v),0.),30.); col+=uSunCol*sp*.18+uSkyCol*.12*pow(1.-v.y,3.); }
  o=vec4(haze(col,w),1.);
}`;

export const TREE_VS = 'in vec3 p; in vec4 at; uniform mat4 uVP; out vec3 w,n; out float s; void main(){ n=normalize(p); s=at.w; w=p*vec3(at.z,at.z*1.25,at.z)+vec3(at.x,at.z*1.3,at.y); gl_Position=uVP*vec4(w,1.); }';
export const TREE_FS = `${LIGHT}
in vec3 w,n; in float s; uniform vec3 uLeafA,uLeafB; uniform float uRim; out vec4 o;
void main(){ if(length(w.xz)>uRim) discard; vec3 m=normalize(n); vec3 a=mix(uLeafA,uLeafB,s); a=mix(a,vec3(.8,.84,.9),uSnow*smoothstep(.1,.8,m.y)); o=vec4(haze(lit(a,m,w,mix(.4,1.,m.y*.5+.5)),w),1.); }`;

// Gatornas flöde: varje kant i gångnätet lyser efter hur många som går där den timmen
export const FLOW_VS = `in vec3 p; in vec3 e; uniform mat4 uVP; uniform sampler2D uFlow; uniform float uHour,uGain; out float v,side,along; out vec3 w;
float at(int h){ int i=int(e.x+.5); return texelFetch(uFlow, ivec2(i%1024,(i/1024)*24+(h%24)),0).r; }
void main(){ float h=mod(uHour+23.5,24.); int a=int(h); v=mix(at(a),at(a+1),fract(h))*uGain; side=e.y; along=e.z; float g=min(1.,sqrt(v)); w=p+vec3(0.); vec4 c=uVP*vec4(p,1.); gl_Position=v<.004?vec4(2.,2.,2.,1.):c; v=g; }`;
export const FLOW_FS = `in float v,side,along; in vec3 w; uniform float uRim,uNight; out vec4 o;
void main(){ if(length(w.xz)>uRim) discard; float a=pow(max(0.,1.-abs(side)),1.6); vec3 c=mix(vec3(1.,.36,.08),vec3(1.,.82,.45),v); float k=v*v*a*mix(.55,.85,uNight); o=vec4(c*k,k*.35); }`;

export const DOT_VS = 'in vec4 p; in vec4 c; uniform mat4 uVP; uniform float uPx; out vec4 vc; void main(){ gl_Position=uVP*vec4(p.xyz,1.); gl_PointSize=clamp(p.w*uPx/gl_Position.w,1.6,46.); vc=c; }';
export const DOT_FS = `in vec4 vc; uniform float uNight; out vec4 o; void main(){ vec2 q=gl_PointCoord*2.-1.; float d=dot(q,q); if(d>1.) discard; float core=smoothstep(.42,.12,d), halo=pow(max(0.,1.-d),2.2); float a=vc.a; o=vec4(vc.rgb*(core*mix(1.7,2.3,uNight)+halo*.55)*a, clamp(core*.95+halo*.25,0.,1.)*a); }`;

// Kablarna: gummi som hänger, med pulser av signalen inuti
export const CABLE_VS = 'in vec3 p; in vec3 n; in vec4 d; uniform mat4 uVP; uniform float uThin; out vec3 w,vn; out vec4 vd; void main(){ w=p-n*uThin*(d.z>.5?.35:.8); vn=n; vd=d; gl_Position=uVP*vec4(p,1.); }';
export const CABLE_FS = `${LIGHT}
in vec3 w,vn; in vec4 vd; uniform vec4 uCol[64]; out vec4 o;
void main(){ vec3 n=normalize(vn), v=normalize(uEye-w); int i=int(vd.y+.5); vec4 q=uCol[i]; float metal=vd.z;
  vec3 alb=metal>.5?vec3(.62):q.rgb*.62; vec3 c=lit(alb,n,w,.9)+alb*.05; c+=(uSunCol*.5+uSkyCol*.6)*pow(max(dot(reflect(-v,n),normalize(uSun+vec3(0.,.6,0.))),0.),metal>.5?24.:42.)*(metal>.5?.8:.4); c+=uSkyCol*.35*pow(1.-max(dot(n,v),0.),3.);
  if(metal<.5){ float k=floor(q.a), a=fract(q.a); float pulse; if(k<.5){ float s=fract(vd.x/70.-uTime*.55); pulse=smoothstep(.80,.93,s)*smoothstep(1.,.95,s)*(.25+3.*a); } else if(k<1.5) pulse=a*1.1; else pulse=a*(.6+.4*sin(vd.x*.09-uTime*3.)); c+=q.rgb*pulse*1.7+q.rgb*.06; }
  o=vec4(haze(c,w),1.); }`;

// Plattan under ratten med timmarna graverade, och lysdioderna runt om
export const PLATE_VS = 'in vec2 p; uniform mat4 uVP; uniform float uY,uSize; out vec3 w; out vec2 uv; void main(){ w=vec3(p.x*uSize,uY,p.y*uSize); uv=p*.5+.5; gl_Position=uVP*vec4(w,1.); }';
export const PLATE_FS = `${LIGHT}
in vec3 w; in vec2 uv; uniform sampler2D uInk; uniform float uRim; out vec4 o;
void main(){ vec4 ink=texture(uInk,uv); float r=length(w.xz); vec3 alb=vec3(.046,.047,.052)+.007*sin(w.x*2.1)*sin(w.x*.37); float occ=mix(.25,1.,smoothstep(uRim+20.,uRim+150.,r));
  vec3 c=(alb*(uSunCol*max(uSun.y,0.)*.8+uSkyCol))*occ; vec3 v=normalize(uEye-w); c+=uSkyCol*.10*pow(1.-max(v.y,0.),4.); c+=ink.rgb*ink.a*(uSkyCol*.55+uSunCol*.22+vec3(.16)); c=mix(c,uFog,smoothstep(1300.,2300.,r)); o=vec4(c,1.); }`;
export const LED_VS = `in vec2 p; in vec4 d; uniform mat4 uVP; uniform float uY,uR; out vec3 c; out vec2 q; out float hot;
void main(){ float a=d.x, r=uR+p.y*d.y, hw=.0165*r*.5; vec2 dir=vec2(sin(a),-cos(a)), t=vec2(dir.y,-dir.x); vec2 x=dir*r+t*p.x*hw*.72; c=mix(vec3(1.,.34,.10),vec3(1.,.78,.34),d.z); hot=d.w; q=p; gl_Position=uVP*vec4(x.x,uY,x.y,1.); }`;
export const LED_FS = 'in vec3 c; in vec2 q; in float hot; out vec4 o; void main(){ float seg=smoothstep(.0,.0,q.y); vec3 col=mix(c*.55,vec3(1.,.96,.88)*2.6,hot); o=vec4(col*seg+col*(1.-seg),.9); }';

export const QUAD_VS = 'out vec2 uv; void main(){ vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2); uv=p; gl_Position=vec4(p*2.-1.,0.,1.); }';
export const DOWN_FS = 'in vec2 uv; uniform sampler2D uTex; uniform vec2 uStep; uniform float uFirst; out vec4 o; void main(){ vec3 s=vec3(0.); float t=0.; for(int i=-1;i<=1;i++) for(int j=-1;j<=1;j++){ vec3 c=max(texture(uTex,uv+vec2(i,j)*uStep).rgb,0.); float w=(i==0?2.:1.)*(j==0?2.:1.); if(uFirst>.5){ c=min(c,vec3(12.)); float l=max(c.r,max(c.g,c.b)); c*=smoothstep(.75,1.6,l); w/=1.+l*.35; } s+=c*w; t+=w; } o=vec4(s/t,1.); }';
export const UP_FS = 'in vec2 uv; uniform sampler2D uTex; uniform vec2 uStep; uniform float uAmt; out vec4 o; void main(){ vec3 s=vec3(0.); for(int i=-1;i<=1;i++) for(int j=-1;j<=1;j++) s+=texture(uTex,uv+vec2(i,j)*uStep).rgb*(i==0?2.:1.)*(j==0?2.:1.); o=vec4(s/16.*uAmt,1.); }';
export const FINAL_FS = `in vec2 uv; uniform sampler2D uTex,uBloom; uniform float uTime,uAsp,uExp; out vec4 o;
vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
void main(){ vec3 c=texture(uTex,uv).rgb+texture(uBloom,uv).rgb*.85; vec2 q=uv-.5; c*=1.-dot(q,q)*.75; c=aces(c*uExp); c=pow(c,vec3(1./2.2)); float g=fract(sin(dot(gl_FragCoord.xy+fract(uTime)*61.,vec2(12.9898,78.233)))*43758.5453); o=vec4(c+(g-.5)*.018,1.); }`;
