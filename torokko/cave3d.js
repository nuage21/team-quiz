// 洞窟の背景を3Dで描く（WebGL）。使えない端末では null を返し、平面の絵のままにする。
// 岩肌・砂利・レール・枕木・柱・たいまつを、光と影を計算して描く。
window.Cave3D = (function () {
  const FRAG = `
precision highp float;
uniform vec2 uR; uniform float uT;
uniform vec3 uPos; uniform vec3 uAng;
// uGlow=トンネルの奥の光の強さ（左・右）。uBar=1 の側は、光の先が崖になり下に溶岩がある（まちがい）
uniform vec2 uGlow; uniform vec2 uBar;
// 分かれ道の場所（前後のずれ）。走っている間は遠くに置き、決めたあとで前方に出す
uniform float uFz;

float h1(vec3 p){ p=fract(p*0.3183099+0.1); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float noise(vec3 x){ vec3 i=floor(x); vec3 f=fract(x); f=f*f*(3.0-2.0*f);
  return mix(mix(mix(h1(i),h1(i+vec3(1,0,0)),f.x),mix(h1(i+vec3(0,1,0)),h1(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h1(i+vec3(0,0,1)),h1(i+vec3(1,0,1)),f.x),mix(h1(i+vec3(0,1,1)),h1(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm3(vec3 p){ float s=0.5*noise(p); p=p*2.03+vec3(1.7,9.2,3.1); s+=0.25*noise(p); p=p*2.01+vec3(4.1,2.3,7.7); s+=0.125*noise(p); return s/0.875; }
float fbm5(vec3 p){ float a=0.5,s=0.0; for(int i=0;i<5;i++){ s+=a*noise(p); p=p*2.02+vec3(1.7,9.2,3.1); a*=0.5; } return s; }
float smin(float a,float b,float k){ float h=clamp(0.5+0.5*(b-a)/k,0.0,1.0); return mix(b,a,h)-k*h*(1.0-h); }
float box(vec3 p, vec3 b){ vec3 q=abs(p)-b; return length(max(q,0.0))+min(max(q.x,max(q.y,q.z)),0.0); }

// 坑道の木の枠（左右の柱2本と上の梁）。q.x=横 q.y=高さ q.z=枠の中心からの前後
float frame(vec3 q, float hw, float h){
  float post=box(vec3(abs(q.x)-hw,q.y-h*0.5,q.z),vec3(0.13,h*0.5,0.13));
  float beam=box(vec3(q.x,q.y-h-0.12,q.z),vec3(hw+0.25,0.14,0.15));
  return min(post,beam);
}
const vec2 SL=vec2(-2.05,9.2); const vec2 DL=vec2(-0.26,0.9656);
const vec2 SR=vec2( 2.05,9.2); const vec2 DR=vec2( 0.26,0.9656);
const vec3 FL=vec3(-3.3,2.62,8.95); const vec3 FR=vec3(3.3,2.62,8.95);

float tunnel(vec3 p, vec2 s, vec2 d){ vec2 q=p.xz-s; float al=dot(q,d); float pe=q.x*d.y-q.y*d.x;
  return max(length(vec2(pe,(p.y-1.1)*0.75))-1.5,-al); }

// 線路1本ぶん（2本のレールと枕木）。a→b の区間
vec2 track(vec3 p, vec2 a, vec2 b, float inner, float tc){
  vec2 ba=b-a; float L=length(ba); vec2 dn=ba/L; vec2 q=p.xz-a;
  float t=dot(q,dn); float s=q.x*dn.y-q.y*dn.x; float e=max(max(-t,t-L),0.0);
  vec2 rq=abs(vec2(abs(s)-0.5,p.y-0.1))-vec2(0.03,0.065);
  float rail=max(length(max(rq,0.0))+min(max(rq.x,rq.y),0.0),e);
  if(inner*s>0.0) rail=max(rail,tc-t);
  float u=mod(t,0.62)-0.31;
  float sl=max(box(vec3(u,p.y-0.035,s),vec3(0.1,0.04,0.78)),e);
  return rail<sl ? vec2(rail,3.0) : vec2(sl,4.0);
}

// 溶岩の表面の高さ：ゆっくりうねる大きな起伏と、ぷくっとふくらむ泡
float lavaH(vec3 w){
  float b=noise(vec3(w.x*0.9,uT*0.35,w.z*0.9));
  return (fbm3(vec3(w.x*0.32,uT*0.12,w.z*0.32))-0.5)*2.4+0.7*smoothstep(0.55,0.85,b);
}
vec2 map(vec3 p){
  // w=本当の位置（岩の模様に使う）。p=分かれ道を基準にした位置
  vec3 w=p; p.z-=uFz;
  // 岩：大きな空洞と、奥の2つのトンネルをくり抜く
  float m=max(length(vec2(p.x*0.8,p.y-1.1))-3.1,p.z-10.0);
  m=max(m,-16.0-w.z);
  float cav=smin(m,min(tunnel(p,SL,DL),tunnel(p,SR,DR)),0.5);
  // まちがいの側：トンネルの 21 先で床が切れて崖になり、下に溶岩の大きな空洞がある
  float cliff=-1e5, lava=1e5, tEnd0=1e4, tEnd1=1e4;
  for(int i=0;i<2;i++){
    float on=i==0?uBar.x:uBar.y;
    if(on>0.5){
      vec2 s=i==0?SL:SR; vec2 d=i==0?DL:DR; vec2 q=p.xz-s; float al=dot(q,d); float pe=q.x*d.y-q.y*d.x;
      if(abs(pe)<14.0) cav=max(cav,al-23.0);
      cav=min(cav,(length(vec3(pe/13.0,(p.y+2.0)/9.0,(al-34.0)/13.0))-1.0)*9.0);
      if(abs(pe)<13.0) cliff=al-21.0;
      lava=(p.y+6.0-lavaH(w))*0.55;
      if(i==0) tEnd0=21.0; else tEnd1=21.0;
    }
  }
  float rg=1.0-abs(2.0*noise(w*vec3(2.2,1.4,2.2))-1.0);
  float rock=-cav+(fbm3(w*1.1)-0.5)*0.9+rg*rg*0.18+(noise(w*5.0)-0.5)*0.08;
  vec2 r=vec2(rock*0.7,1.0);
  float fl=p.y+(noise(w*9.0)-0.5)*0.03;
  fl=max(fl,cliff);
  if(fl<r.x) r=vec2(fl,2.0);
  if(lava<r.x) r=vec2(lava,8.0);
  if(p.y<0.4){
    vec2 a=track(p,vec2(0.0,-20.0-uFz),vec2(0.0,4.0),0.0,0.0); if(a.x<r.x) r=a;
    a=track(p,vec2(0.0,4.0),SL,1.0,1.15); if(a.x<r.x) r=a;
    a=track(p,vec2(0.0,4.0),SR,-1.0,1.15); if(a.x<r.x) r=a;
    a=track(p,SL,SL+DL*tEnd0,0.0,0.0); if(a.x<r.x) r=a;
    a=track(p,SR,SR+DR*tEnd1,0.0,0.0); if(a.x<r.x) r=a;
  }
  // 石の柱（溝つき）とたいまつ
  if(p.z>8.0 && p.z<11.0){
    for(int i=0;i<3;i++){
      float cx=i==0?-3.3:(i==1?0.0:3.3); float cz=i==1?9.55:9.35;
      vec3 q=p-vec3(cx,0.0,cz);
      float col=box(q-vec3(0.0,1.7,0.0),vec3(0.24,1.7,0.24))+(noise(p*6.0)-0.5)*0.015;
      if(col<r.x) r=vec2(col,7.0);
    }
    float bm=box(vec3(abs(p.x)-1.65,p.y-3.28,p.z-9.45),vec3(1.95,0.2,0.22))+(noise(p*6.0)-0.5)*0.015;
    if(bm<r.x) r=vec2(bm,7.0);
    for(int i=0;i<2;i++){
      vec3 f=i==0?FL:FR; vec3 q=p-f+vec3(0.0,0.42,0.0);
      float st=max(length(q.xz)-0.045,abs(q.y)-0.3);
      float cup=max(length(q.xz-vec2(0.0,0.0))-0.11,abs(q.y-0.32)-0.07);
      st=min(st,cup);
      if(st<r.x) r=vec2(st,4.0);
    }

  }
  // 手前のまっすぐな道の木の枠
  // 枠の位置は本当の位置で決め、分かれ道の手前（7より前）にあるものだけ置く
  float fzc=mod(w.z+1.0,2.6)-1.3;
  if(p.z-fzc<7.0 && w.z>-16.0){
    float fw=frame(vec3(p.x,p.y,fzc),2.55,3.2);
    if(fw<r.x) r=vec2(fw,7.0);
  }
  // 奥の2つのトンネルの中の木の枠
  if(p.z>9.0){
    for(int i=0;i<2;i++){
      vec2 s=i==0?SL:SR; vec2 d=i==0?DL:DR; vec2 q=p.xz-s;
      float al=dot(q,d); float pe=q.x*d.y-q.y*d.x;
      if(al>0.3 && al<(i==0?tEnd0:tEnd1)-1.0){
        float fw=frame(vec3(pe,p.y,mod(al-0.6,2.2)-1.1),1.02,2.45);
        if(fw<r.x) r=vec2(fw,7.0);
      }
    }
  }
  return r;
}

// いちばん近いランタンの位置（坑道の枠に、左右かわりばんこにつるす）
vec3 lantern(vec3 p){
  if(p.z<8.0){
    float k=floor((p.z+uFz-0.3)/5.2+0.5); float side=mod(k,2.0)<0.5?1.0:-1.0;
    return vec3(side*2.2,2.75,0.3+k*5.2-0.2-uFz);
  }
  vec2 s=p.x<0.0?SL:SR; vec2 d=p.x<0.0?DL:DR; vec2 q=p.xz-s;
  float al=dot(q,d); float k=max(0.0,floor((al-1.7)/4.4+0.5)); float side=mod(k,2.0)<0.5?1.0:-1.0;
  float a2=1.7+k*4.4-0.2; vec2 xz=s+d*a2+vec2(d.y,-d.x)*side*0.78;
  return vec3(xz.x,2.2,xz.y);
}

vec3 calcN(vec3 p){ vec3 n=vec3(0.0);
  for(int i=0;i<4;i++){ vec3 e=0.5773*(2.0*vec3(float(((i+3)/2)-((i+3)/4)*2),float((i/2)-(i/4)*2),float(i-(i/2)*2))-1.0);
    n+=e*map(p+0.0025*e).x; }
  return normalize(n); }

float shadow(vec3 ro, vec3 rd, float maxt){ float res=1.0,t=0.06;
  for(int i=0;i<18;i++){ float h=map(ro+rd*t).x; res=min(res,9.0*h/t); t+=clamp(h,0.04,0.5); if(res<0.02||t>maxt) break; }
  return clamp(res,0.0,1.0); }

float ao(vec3 p, vec3 n){ float o=0.0,s=1.0; for(int i=1;i<=4;i++){ float h=0.07*float(i); o+=(h-map(p+n*h).x)*s; s*=0.7; } return clamp(1.0-2.2*o,0.0,1.0); }

vec3 flick(vec3 f, float k){ return f+vec3(0.0,0.03*sin(uT*9.0+k),0.0); }
float fpow(float k){ return 1.0+0.18*sin(uT*13.0+k)+0.12*sin(uT*23.0+k*2.0)+0.1*(noise(vec3(uT*6.0,k,0.0))-0.5); }

vec3 light(vec3 p, vec3 n, vec3 rd, vec3 lp, vec3 lc, float spec, float shin){
  vec3 l=lp-p; float d=length(l); l/=d;
  float df=max(dot(n,l),0.0); if(df<=0.0) return vec3(0.0);
  float sh=shadow(p+n*0.02,l,d-0.15);
  float att=1.0/(1.0+0.35*d*d);
  float sp=pow(max(dot(reflect(-l,n),-rd),0.0),shin)*spec;
  return lc*(df+sp)*sh*att;
}

void main(){
  vec2 uv=(gl_FragCoord.xy-0.5*uR)/min(uR.y,uR.x*1.3);
  float cy=cos(uAng.x),sy=sin(uAng.x),cp=cos(uAng.y),sp=sin(uAng.y),cr=cos(uAng.z),sr=sin(uAng.z);
  vec3 fw=vec3(sy*cp,sp,cy*cp);
  vec3 rt=normalize(vec3(cy,0.0,-sy)); vec3 up=cross(fw,rt);
  vec3 rt2=rt*cr+up*sr; vec3 up2=up*cr-rt*sr;
  vec3 ro=uPos; vec3 rd=normalize(uv.x*rt2+uv.y*up2+1.25*fw);

  float t=0.05; vec2 h=vec2(0.0); bool hit=false;
  for(int i=0;i<130;i++){ h=map(ro+rd*t); if(abs(h.x)<0.0015*t){ hit=true; break; } t+=h.x*0.7; if(t>45.0) break; }

  vec3 col=vec3(0.0);
  float fa=fpow(1.0), fb=fpow(4.0);
  vec3 tc=vec3(1.0,0.55,0.22)*5.0;
  vec3 gl=vec3(1.0,0.78,0.35);
  vec3 FZ=vec3(0.0,0.0,uFz);
  vec3 gpL=vec3(SL.x+DL.x*13.0,1.0,SL.y+DL.y*13.0)+FZ;
  vec3 gpR=vec3(SR.x+DR.x*13.0,1.0,SR.y+DR.y*13.0)+FZ;
  float lvOn=max(uBar.x,uBar.y); vec2 lvS=uBar.x>0.5?SL:SR, lvD=uBar.x>0.5?DL:DR; vec3 lvP=vec3(lvS.x+lvD.x*30.0,-3.5,lvS.y+lvD.y*30.0)+FZ;
  if(hit){
    vec3 p=ro+rd*t; vec3 n=calcN(p);
    float m=h.y; vec3 alb; float spec=0.05, shin=8.0;
    if(m<1.5){
      float f=fbm5(p*1.7);
      alb=mix(vec3(0.20,0.15,0.11),vec3(0.52,0.42,0.31),f*f*1.3);
      alb*=0.75+0.35*smoothstep(0.3,0.7,noise(vec3(p.x*0.6,p.y*7.0+f*4.0,p.z*0.6)));
      alb=mix(alb,vec3(0.12,0.14,0.13),smoothstep(0.62,0.8,noise(p*3.0))*0.6);
      n=normalize(n+(vec3(noise(p*11.0),noise(p*11.0+3.1),noise(p*11.0+7.3))-0.5)*0.55+(vec3(noise(p*31.0),noise(p*31.0+2.0),noise(p*31.0+5.0))-0.5)*0.35);
      spec=0.12; shin=14.0;
    } else if(m<2.5){
      float g=noise(p*30.0), g2=noise(p*7.0);
      alb=mix(vec3(0.14,0.11,0.09),vec3(0.36,0.31,0.26),g)*(0.7+0.5*g2);
      n=normalize(n+(vec3(noise(p*40.0),0.0,noise(p*40.0+5.0))-0.5)*0.8);
      spec=0.08; shin=20.0;
    } else if(m<3.5){
      float rust=smoothstep(0.35,0.75,fbm3(p*vec3(8.0,30.0,8.0)));
      alb=mix(vec3(0.30,0.30,0.32),vec3(0.36,0.17,0.07),rust);
      if(n.y>0.8){ alb=vec3(0.62,0.62,0.65); spec=2.5; shin=70.0; } else { spec=0.6; shin=30.0; }
    } else if(m<4.5){
      float gr=sin((p.z+p.y*0.5+noise(p*vec3(1.5,8.0,8.0))*0.25)*140.0)*0.5+0.5;
      alb=mix(vec3(0.13,0.08,0.05),vec3(0.24,0.16,0.09),gr*0.6+0.4*noise(p*vec3(2.0,20.0,20.0)))*(0.7+0.5*noise(p*3.0));
      spec=0.1; shin=10.0;
    } else if(m<5.5){
      float f=fbm5(p*3.0);
      alb=mix(vec3(0.45,0.37,0.27),vec3(0.66,0.56,0.42),f);
      alb*=(0.75+0.25*noise(p*vec3(2.0,20.0,2.0)))*mix(0.45,1.0,smoothstep(0.0,1.4,p.y))*0.8;
      spec=0.1; shin=12.0;
    } else if(m>6.5){
      // 坑道の木の枠：古い木の柱。縦と横の木目をまぜ、黒ずみを足す
      float gv=noise(p*vec3(5.0,1.2,5.0)*vec3(6.0,1.0,6.0)), gh=noise(p*vec3(1.2,5.0,1.2)*vec3(1.0,6.0,1.0));
      float gr=mix(gv,gh,0.5)*0.7+0.3*noise(p*vec3(40.0,8.0,40.0));
      alb=mix(vec3(0.17,0.10,0.05),vec3(0.46,0.31,0.17),gr)*(0.65+0.45*noise(p*2.5));
      alb=mix(alb,vec3(0.07,0.05,0.04),smoothstep(0.6,0.85,noise(p*vec3(3.0,9.0,3.0)))*0.5);
      n=normalize(n+(vec3(noise(p*25.0),noise(p*25.0+3.0),noise(p*25.0+6.0))-0.5)*0.25);
      spec=0.08; shin=10.0;
    } else {
      float gr=noise(p*vec3(3.0,30.0,30.0))*0.6+noise(p*vec3(1.0,60.0,60.0))*0.4;
      alb=mix(vec3(0.14,0.08,0.04),vec3(0.30,0.19,0.10),gr)*(0.6+0.6*noise(p*4.0));
      spec=0.1; shin=10.0;
    }
    float o=ao(p,n);
    vec3 li=vec3(0.07,0.058,0.045)*o;
    for(int k=0;k<5;k++){
      vec3 lp2; vec3 lc;
      if(k==4){ lp2=lvP; lc=vec3(1.0,0.18,0.02)*9.0*lvOn*(0.9+0.1*sin(uT*3.0)); }
      else if(k==0){ lp2=flick(FL,1.0)+vec3(0.0,0.0,-0.25)+FZ; lc=tc*fa; }
      else if(k==1){ lp2=flick(FR,4.0)+vec3(0.0,0.0,-0.25)+FZ; lc=tc*fb; }
      else if(k==2){ lp2=gpL; lc=gl*14.0*uGlow.x; }
      else if(k==3){ lp2=gpR; lc=gl*14.0*uGlow.y; }
      if(lc.x>0.01) li+=light(p,n,rd,lp2,lc,spec,shin);
    }
    // ランタンの光（影は計算しない。近い1つだけ）
    { vec3 lp3=lantern(p-FZ)+FZ; vec3 l3=lp3-p; float d3=length(l3); l3/=d3;
      li+=vec3(1.0,0.6,0.28)*2.4*(0.92+0.08*sin(uT*7.0+lp3.z))*max(dot(n,l3),0.0)/(1.0+1.1*d3*d3)*o; }
    // トロッコの前照灯
    vec3 lp=ro+vec3(0.0,-0.25,0.0); vec3 l=lp-p; float d=length(l); l/=d;
    float cone=smoothstep(0.8,0.95,dot(-l,fw));
    li+=vec3(1.0,0.85,0.65)*1.6*cone*max(dot(n,l),0.0)/(1.0+0.08*d*d)*o;
    li+=vec3(1.0,0.85,0.65)*1.6*cone*pow(max(dot(reflect(-l,n),-rd),0.0),shin)*spec/(1.0+0.08*d*d);
    col=alb*li;
    // 溶岩：自分で光る。流れる模様と、黒く固まりかけたところ
    if(m>7.5){
      float f=fbm3(vec3(p.x*0.5,p.z*0.5,uT*0.2)); float n1=noise(vec3(p.x*0.9+uT*0.15,uT*0.2,p.z*0.9));
      float vein=smoothstep(0.09,0.0,abs(n1-0.5));
      col=mix(vec3(0.28,0.025,0.0),vec3(0.9,0.16,0.0),smoothstep(0.35,0.75,f))+vec3(1.0,0.5,0.06)*vein*1.6;
      // 起伏が見えるように、上からの光で陰をつけ、低いところ（谷）ほど明るく光らせる
      float lh=lavaH(p); col*=(0.35+0.85*max(dot(n,normalize(vec3(0.25,1.0,-0.35))),0.0))*(1.25-0.3*smoothstep(-0.8,1.2,lh));
    }
    col=mix(col,vec3(0.006,0.004,0.003),1.0-exp(-0.012*t*t*0.12));
  }
  // たいまつの炎と光のにじみ
  for(int i=0;i<2;i++){
    vec3 f=(i==0?flick(FL,1.0):flick(FR,4.0))+FZ; float fp=(i==0?fa:fb)*smoothstep(44.0,26.0,length(f-ro));
    float t0=dot(f-ro,rd);
    if(fp>0.0 && t0>0.0 && (!hit || t0<t+0.3)){
      vec3 q=ro+rd*t0-f; float wob=noise(vec3(q.x*8.0,q.y*6.0-uT*7.0,float(i)*3.0));
      float hy=clamp(q.y+0.08,0.0,0.5); float w=mix(0.11,0.0,smoothstep(0.0,0.42,hy))*(0.8+0.5*wob);
      float dd=length(vec2(length(q.xz)/max(w,0.001),(q.y+0.06)*6.0*step(q.y,-0.08)+0.0))-1.0;
      float fl=smoothstep(0.3,-0.4,dd)*step(-0.14,q.y)*step(q.y,0.42);
      float core=fl*smoothstep(0.25,0.0,hy);
      col+=vec3(1.0,0.32,0.04)*fl*0.7*fp+vec3(1.0,0.7,0.25)*core*0.6;
      col+=vec3(1.0,0.45,0.12)*0.004/(0.03+dot(q,q))*fp;
    }
  }
  // ランタンの光の玉（手前の道はカメラの近くに6つ、左右のトンネルに4つずつ）。遠いものは暗がりに消す
  float kc=floor((ro.z-0.3)/5.2);
  for(int i=0;i<14;i++){
    vec3 f;
    if(i<6){ float k=kc+float(i)-1.0; float side=mod(k,2.0)<0.5?1.0:-1.0; f=vec3(side*2.2,2.75,0.3+k*5.2-0.2); if(f.z-uFz>8.0) continue; f-=FZ; }
    else { int j=i-6; vec2 s=j<4?SL:SR; vec2 d=j<4?DL:DR; float alC=dot(ro.xz-FZ.xz-s,d);
      float k=max(0.0,floor((alC-1.7)/4.4))+float(j<4?j:j-4); float side=mod(k,2.0)<0.5?1.0:-1.0;
      if((j<4?uBar.x:uBar.y)>0.5 && 1.7+k*4.4>20.0) continue;
      vec2 xz=s+d*(1.7+k*4.4-0.2)+vec2(d.y,-d.x)*side*0.78; f=vec3(xz.x,2.2,xz.y); }
    f+=FZ;
    float t0=dot(f-ro,rd); float fv=smoothstep(34.0,20.0,length(f-ro));
    if(fv>0.0 && t0>0.0 && (!hit || t0<t+0.2)){ vec3 q=ro+rd*t0-f; float e=dot(q,q);
      col+=vec3(1.0,0.62,0.26)*(0.0016/(0.0025+e)+0.012/(0.06+e*6.0))*(0.92+0.08*sin(uT*7.0+f.z))*fv; }
  }
  // 正解のトンネルの金色の光
  for(int i=0;i<2;i++){
    float g=i==0?uGlow.x:uGlow.y;
    if(g>0.01){ vec3 f=i==0?gpL:gpR; float t0=dot(f-ro,rd); if(t0>0.0){ vec3 q=ro+rd*t0-f;
      col+=gl*g*(0.45/(0.05+dot(q,q)))*0.35; } }
  }
  col*=1.3;
  { float lum=dot(col,vec3(0.3,0.59,0.11)); col=mix(col,lum*vec3(1.12,0.94,0.72),0.35*(1.0-0.85*lvOn)); }
  col=(col*(2.51*col+0.03))/(col*(2.43*col+0.59)+0.14);
  col=pow(clamp(col,0.0,1.0),vec3(0.4545));
  vec2 q=gl_FragCoord.xy/uR; col*=0.35+0.65*pow(16.0*q.x*q.y*(1.0-q.x)*(1.0-q.y),0.22);
  col+=(h1(vec3(gl_FragCoord.xy,floor(uT*24.0)))-0.5)*0.035;
  gl_FragColor=vec4(col,1.0);
}`;

  // ゴールの神殿（扉・金貨の山・宝箱）
  const TFRAG = `precision highp float;
uniform vec2 uR; uniform float uT;
uniform vec3 uPos; uniform vec3 uAng;

float h1(vec3 p){ p=fract(p*0.3183099+0.1); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float noise(vec3 x){ vec3 i=floor(x); vec3 f=fract(x); f=f*f*(3.0-2.0*f);
  return mix(mix(mix(h1(i),h1(i+vec3(1,0,0)),f.x),mix(h1(i+vec3(0,1,0)),h1(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h1(i+vec3(0,0,1)),h1(i+vec3(1,0,1)),f.x),mix(h1(i+vec3(0,1,1)),h1(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm3(vec3 p){ float s=0.5*noise(p); p=p*2.03+vec3(1.7,9.2,3.1); s+=0.25*noise(p); p=p*2.01+vec3(4.1,2.3,7.7); s+=0.125*noise(p); return s/0.875; }
float fbm5(vec3 p){ float a=0.5,s=0.0; for(int i=0;i<5;i++){ s+=a*noise(p); p=p*2.02+vec3(1.7,9.2,3.1); a*=0.5; } return s; }
float smin(float a,float b,float k){ float h=clamp(0.5+0.5*(b-a)/k,0.0,1.0); return mix(b,a,h)-k*h*(1.0-h); }
float box(vec3 p, vec3 b){ vec3 q=abs(p)-b; return length(max(q,0.0))+min(max(q.x,max(q.y,q.z)),0.0); }

uniform float uDoor;

const vec3 C1=vec3(-3.3,1.55,9.0); const vec3 C2=vec3(3.1,2.15,13.0); const vec3 C3=vec3(-1.2,1.55,19.5);
const vec3 ML=vec3(0.0,7.2,13.0);

float hash2(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float heap(vec2 q){
  float a=q.x+3.3, b=q.y-9.0, c=q.x-3.1, d=q.y-13.0, e=q.x+1.2, f=q.y-19.5, g=q.x+5.0, h=q.y-15.5, i=q.x-5.2, j=q.y-6.5;
  float y=1.55*exp(-(a*a+b*b)/5.0)+2.15*exp(-(c*c+d*d)/7.0)+1.55*exp(-(e*e+f*f)/9.0)+0.9*exp(-(g*g+h*h)/4.0)+0.8*exp(-(i*i+j*j)/3.0);
  y+=0.28*smoothstep(2.0,7.0,q.y)*(0.6+0.4*sin(q.x*1.3));
  return y+(noise(vec3(q*3.0,0.0))-0.5)*0.12;
}
vec2 rot(vec2 v,float a){ float c=cos(a),s=sin(a); return vec2(c*v.x-s*v.y,s*v.x+c*v.y); }

// 宝箱：本体・ふた（開いている）・金の帯・中の金貨
vec2 chest(vec3 p, vec3 c, float yaw, vec2 r){
  vec3 q=p-c; q.xz=rot(q.xz,yaw);
  float body=box(q-vec3(0.0,0.32,0.0),vec3(0.6,0.32,0.4));
  float inner=box(q-vec3(0.0,0.62,0.0),vec3(0.54,0.2,0.34));
  body=max(body,-inner);
  vec3 l=q-vec3(0.0,0.64,-0.4); l.yz=rot(l.yz,-1.15);
  float lid=box(l-vec3(0.0,0.06,0.4),vec3(0.6,0.07,0.4));
  float band=min(box(q-vec3(0.3,0.32,0.0),vec3(0.07,0.335,0.415)),box(q-vec3(-0.3,0.32,0.0),vec3(0.07,0.335,0.415)));
  band=min(band,box(q-vec3(0.0,0.6,0.0),vec3(0.615,0.045,0.415)));
  vec3 lb=l-vec3(0.0,0.06,0.4); band=min(band,box(vec3(abs(lb.x)-0.3,lb.y,lb.z),vec3(0.07,0.085,0.41)));
  band=max(band,-inner);
  float fill=max((length((q-vec3(0.0,0.58,0.0))/vec3(0.56,0.3,0.36))-1.0)*0.28,-(q.y-0.45));
  float w=min(body,lid);
  if(w<r.x) r=vec2(w,3.0);
  if(band<r.x) r=vec2(band,7.0);
  if(fill<r.x) r=vec2(fill,2.0);
  return r;
}

vec2 map(vec3 p){
  // 前室（暗い通路）と、奥の広間
  float hall=box(p-vec3(0.0,4.5,15.0),vec3(7.5,4.5,15.0));
  float ante=box(p-vec3(0.0,2.5,-5.75),vec3(2.5,2.5,6.25));
  float wall=-min(hall,ante)+(noise(p*3.0)-0.5)*0.05;
  vec2 r=vec2(wall,1.0);
  // 入口の金の枠
  float fr=max(box(p-vec3(0.0,2.6,0.0),vec3(3.0,2.8,0.35)),-box(p-vec3(0.0,2.5,0.0),vec3(2.5,2.5,1.0)));
  if(fr<r.x) r=vec2(fr,7.0);
  // 扉（奥へ開く）
  float ang=uDoor*1.55;
  vec3 dl=p-vec3(-2.5,2.5,0.2); dl.xz=rot(dl.xz,ang); float d1=box(dl-vec3(1.25,0.0,0.0),vec3(1.24,2.48,0.12));
  vec3 dr=p-vec3(2.5,2.5,0.2); dr.xz=rot(dr.xz,-ang); float d2=box(dr-vec3(-1.25,0.0,0.0),vec3(1.24,2.48,0.12));
  float dd=min(d1,d2); if(dd<r.x) r=vec2(dd,4.0);
  if(p.z>0.3){
    // 金貨の山
    float g=(p.y-heap(p.xz))*0.6; if(g<r.x) r=vec2(g,2.0);
    // 柱
    vec3 q=p; q.x=abs(q.x)-5.4; q.z=mod(q.z-1.0,6.0)-3.0;
    if(p.z<26.0){ float an=atan(q.z,q.x); float col=length(q.xz)-0.55-0.018*cos(an*10.0);
      col=min(col,box(q-vec3(0.0,8.5,0.0),vec3(0.8,0.3,0.8))); col=min(col,box(q-vec3(0.0,0.2,0.0),vec3(0.8,0.2,0.8)));
      if(col<r.x) r=vec2(col,5.0); }
    if(p.y<3.5){
      r=chest(p,C1,0.5,r); r=chest(p,C2,-0.6,r); r=chest(p,C3,0.2,r);
      // 宝石
      vec3 g1=p-vec3(-2.0,heap(vec2(-2.0,8.0))+0.08,8.0); vec3 g2=p-vec3(2.0,heap(vec2(2.0,11.0))+0.08,11.0); vec3 g3=p-vec3(0.6,heap(vec2(0.6,16.0))+0.08,16.0);
      float gem=min(min(length(g1)-0.17,length(g2)-0.15),length(g3)-0.2);
      if(gem<r.x) r=vec2(gem,6.0);
    }
  }
  return r;
}

vec3 calcN(vec3 p){ vec3 n=vec3(0.0);
  for(int i=0;i<4;i++){ vec3 e=0.5773*(2.0*vec3(float(((i+3)/2)-((i+3)/4)*2),float((i/2)-(i/4)*2),float(i-(i/2)*2))-1.0);
    n+=e*map(p+0.0025*e).x; }
  return normalize(n); }
float shadow(vec3 ro, vec3 rd, float maxt){ float res=1.0,t=0.08;
  for(int i=0;i<20;i++){ float h=map(ro+rd*t).x; res=min(res,8.0*h/t); t+=clamp(h,0.05,0.8); if(res<0.02||t>maxt) break; }
  return clamp(res,0.0,1.0); }

vec3 env(vec3 r){ return mix(vec3(0.10,0.06,0.02),vec3(1.2,0.85,0.45),smoothstep(-0.3,0.9,r.y)); }

void main(){
  vec2 uv=(gl_FragCoord.xy-0.5*uR)/min(uR.y,uR.x*1.3);
  float cy=cos(uAng.x),sy=sin(uAng.x),cp=cos(uAng.y),sp=sin(uAng.y),cr=cos(uAng.z),sr=sin(uAng.z);
  vec3 fw=vec3(sy*cp,sp,cy*cp); vec3 rt=normalize(vec3(cy,0.0,-sy)); vec3 up=cross(fw,rt);
  vec3 rt2=rt*cr+up*sr; vec3 up2=up*cr-rt*sr;
  vec3 ro=uPos; vec3 rd=normalize(uv.x*rt2+uv.y*up2+1.25*fw);
  float t=0.05; vec2 h=vec2(0.0); bool hit=false;
  for(int i=0;i<120;i++){ h=map(ro+rd*t); if(abs(h.x)<0.0015*t){ hit=true; break; } t+=h.x*0.75; if(t>60.0) break; }
  vec3 col=vec3(0.0);
  if(hit){
    vec3 p=ro+rd*t; vec3 n=calcN(p); float m=h.y;
    vec3 alb=vec3(0.5); float metal=0.0, rough=0.5;
    if(m<1.5){ // 石の壁と床
      float f=fbm5(p*1.5); alb=mix(vec3(0.12,0.09,0.06),vec3(0.32,0.25,0.17),f);
      if(n.y>0.8){ vec2 tl=abs(fract(p.xz*0.5)-0.5); alb*=0.6+0.4*smoothstep(0.0,0.03,min(tl.x,tl.y)); }
      if(abs(n.z)>0.8 && p.z>-0.5){ vec2 tl=abs(fract(vec2(p.x*0.5+step(0.5,fract(p.y*0.5))*0.5,p.y)*vec2(1.0,2.0))-0.5); alb*=0.65+0.35*smoothstep(0.0,0.04,min(tl.x,tl.y)); }
      n=normalize(n+(vec3(noise(p*14.0),noise(p*14.0+3.0),noise(p*14.0+6.0))-0.5)*0.3);
    } else if(m<2.5){ // 金貨：1枚ずつ向きが違うので、きらきら光る
      vec2 g=p.xz*3.6+vec2(p.y*1.7,0.0); vec2 ip=floor(g); float best=9.0; vec2 bc=vec2(0.0);
      for(int j=-1;j<=1;j++) for(int k=-1;k<=1;k++){ vec2 c=ip+vec2(float(j),float(k)); vec2 o=c+vec2(hash2(c),hash2(c+7.7))*0.8+0.1; float dd=length(g-o); if(dd<best){ best=dd; bc=c; } }
      float rim=smoothstep(0.34,0.40,best); float ring=smoothstep(0.03,0.0,abs(best-0.27));
      n=normalize(n+vec3(hash2(bc+1.3)-0.5,0.0,hash2(bc+4.1)-0.5)*1.1*(1.0-rim));
      alb=mix(vec3(1.0,0.72,0.26),vec3(0.18,0.09,0.01),rim)*(1.0-0.35*ring)*(0.8+0.4*hash2(bc+9.1)); metal=1.0; rough=mix(0.18,0.6,rim);
    } else if(m<3.5){ // 宝箱の木
      float gr=noise(p*vec3(30.0,3.0,30.0))*0.6+noise(p*vec3(60.0,1.0,60.0))*0.4;
      alb=mix(vec3(0.09,0.04,0.02),vec3(0.22,0.1,0.04),gr); rough=0.6;
    } else if(m<4.5){ // 扉：金色の浮き彫り
      vec2 dq=vec2(abs(p.x)-1.25,p.y-2.6); float rr=length(dq);
      float ring=smoothstep(0.06,0.0,abs(fract(rr*2.2)-0.5)-0.38)*step(rr,0.95);
      float edge=step(1.08,abs(dq.x))+step(2.3,abs(dq.y));
      float sun=smoothstep(0.25,0.2,rr)+step(rr,0.95)*step(0.3,rr)*step(0.92,cos(atan(dq.y,dq.x)*12.0))*0.8;
      alb=mix(vec3(0.32,0.2,0.07),vec3(1.0,0.76,0.32),clamp(ring+edge+sun,0.0,1.0)); metal=0.9; rough=mix(0.55,0.25,clamp(ring+edge+sun,0.0,1.0));
    } else if(m<5.5){ // 柱
      float f=fbm5(p*vec3(3.0,1.0,3.0)); alb=mix(vec3(0.1,0.08,0.055),vec3(0.19,0.15,0.1),f)*mix(0.5,1.0,smoothstep(0.0,2.0,p.y));
    } else if(m<6.5){ // 宝石
      alb=p.x<-1.0?vec3(0.95,0.03,0.08):(p.x>1.3?vec3(0.03,0.85,0.3):vec3(0.1,0.35,1.0)); metal=0.6; rough=0.05;
      n=normalize(n+(vec3(hash2(floor(n.xy*4.0)),hash2(floor(n.yz*4.0)+3.0),hash2(floor(n.zx*4.0)+5.0))-0.5)*0.5);
    } else { // 金の枠・帯
      alb=vec3(1.0,0.76,0.32); metal=1.0; rough=0.3;
    }
    vec3 v=-rd; vec3 li=vec3(0.0);
    // 広間の上からの光（影あり）と、たいまつ・かがり火
    for(int k=0;k<4;k++){
      vec3 lp; vec3 lc;
      if(k==0){ lp=ML; lc=vec3(1.0,0.82,0.55)*38.0*(0.15+0.85*uDoor); }
      else if(k==1){ lp=vec3(-5.0,3.2,7.0); lc=vec3(1.0,0.55,0.2)*6.0*(1.0+0.1*sin(uT*11.0)); }
      else if(k==2){ lp=vec3(5.0,3.2,19.0); lc=vec3(1.0,0.55,0.2)*6.0*(1.0+0.1*sin(uT*13.0)); }
      else { lp=vec3(0.0,3.2,-1.2); lc=vec3(1.0,0.6,0.25)*3.5*(1.0+0.08*sin(uT*12.0)); }
      vec3 l=lp-p; float d=length(l); l/=d; float att=1.0/(1.0+0.25*d*d);
      float df=max(dot(n,l),0.0); if(df<=0.0) continue;
      float sh=k==0?shadow(p+n*0.02,l,d-0.3):1.0;
      vec3 hv=normalize(l+v); float sp=pow(max(dot(n,hv),0.0),mix(200.0,10.0,rough));
      vec3 dif=alb*(1.0-metal)*df; vec3 spc=mix(vec3(0.04),alb,metal)*sp*(mix(8.0,1.0,rough));
      li+=(dif+spc*df)*lc*att*sh;
    }
    vec3 rr=reflect(rd,n); float fre=pow(1.0-max(dot(n,v),0.0),3.0);
    li+=mix(vec3(0.04),alb,metal)*env(rr)*(0.25+0.75*fre)*(metal>0.5?0.7:0.03)*(0.2+0.8*uDoor);
    li+=alb*vec3(0.025,0.018,0.012);
    col=li;
    col=mix(col,vec3(0.06,0.035,0.012)*uDoor,1.0-exp(-0.0008*t*t));
  }
  // 光のもや（扉が開くと広間から光があふれる）
  float tmax=hit?t:40.0; float fog=0.0;
  for(int i=0;i<10;i++){ float s=(float(i)+0.5)/10.0*min(tmax,30.0); vec3 q=ro+rd*s; if(q.z>0.0){ vec3 dl=q-ML; fog+=1.0/(1.0+0.05*dot(dl,dl)); } }
  col+=vec3(1.0,0.7,0.35)*fog*0.012*min(tmax,30.0)/10.0*uDoor;
  for(int i=0;i<4;i++){ vec3 f=i==3?vec3(2.2,3.0,-0.6):i==0?vec3(-5.0,3.2,7.0):(i==1?vec3(5.0,3.2,19.0):vec3(-2.2,3.0,-0.6)); float t0=dot(f-ro,rd); if(t0>0.0&&(!hit||t0<t+0.5)){ vec3 q=ro+rd*t0-f; col+=vec3(1.0,0.5,0.15)*0.004/(0.01+dot(q,q)); } }
  col*=1.2;
  col=(col*(2.51*col+0.03))/(col*(2.43*col+0.59)+0.14);
  col=pow(clamp(col,0.0,1.0),vec3(0.4545));
  vec2 q=gl_FragCoord.xy/uR; col*=0.35+0.65*pow(16.0*q.x*q.y*(1.0-q.x)*(1.0-q.y),0.22);
  col+=(h1(vec3(gl_FragCoord.xy,floor(uT*24.0)))-0.5)*0.03;
  gl_FragColor=vec4(col,1.0);
}
`;

  function init(canvas) {
    let gl;
    try { gl = canvas.getContext("webgl", { antialias: false, preserveDrawingBuffer: true }); } catch (e) { gl = null; }
    if (!gl) return null;
    // 準備（コンパイル）は裏で進める。結果をすぐ問い合わせると、終わるまで画面が止まるため
    const par = gl.getExtension("KHR_parallel_shader_compile");
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const vs = sh(gl.VERTEX_SHADER, "attribute vec2 a;void main(){gl_Position=vec4(a,0.0,1.0);}");
    const NAMES = ["uR", "uT", "uPos", "uAng", "uGlow", "uBar", "uDoor", "uFz"];
    function build(src) {
      const fs = sh(gl.FRAGMENT_SHADER, src);
      const pr = gl.createProgram(); gl.attachShader(pr, vs); gl.attachShader(pr, fs); gl.bindAttribLocation(pr, 0, "a"); gl.linkProgram(pr);
      const P = { pr, U: {} };
      P.ready = new Promise((resolve) => {
        const check = () => {
          if (par && !gl.getProgramParameter(pr, par.COMPLETION_STATUS_KHR)) return setTimeout(check, 100);
          if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) { console.warn(gl.getShaderInfoLog(fs)); return resolve(false); }
          NAMES.forEach((n) => (P.U[n] = gl.getUniformLocation(pr, n)));
          // 小さく1枚描いて、残りの準備も済ませておく
          gl.useProgram(pr); gl.viewport(0, 0, 4, 4); gl.uniform2f(P.U.uR, 4, 4); gl.drawArrays(gl.TRIANGLES, 0, 3);
          if (cur) gl.useProgram(cur.pr);
          resolve(true);
        };
        setTimeout(check, par ? 100 : 50);
      });
      return P;
    }
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    let cur = null, door = 0;
    const caveP = build(FRAG);
    let treasureP = null;
    const ready = caveP.ready.then((ok) => {
      if (!ok) return false;
      cur = caveP; gl.useProgram(cur.pr); api.ok = true;
      requestAnimationFrame(frame);
      // 神殿の絵は、少し間をおいてから裏で用意する
      setTimeout(() => { treasureP = build(TFRAG); treasureP.ready.then((t) => { api.treasureOk = t; }); }, 1500);
      return true;
    });
    let U = {};

    const HOME = { x: 0, y: 1.55, z: -5.0, yaw: 0, pitch: -0.03, roll: 0 };
    const cam = Object.assign({}, HOME);
    const glow = [0, 0], bar = [0, 0];
    let anim = null, scale = 0.55, slowFrames = 0, last = 0;
    const SL = [-2.05, 9.2], DL = [-0.26, 0.9656], SR = [2.05, 9.2], DR = [0.26, 0.9656];
    // トロッコの速さはいつも同じ V（加速も減速もしない）。走っている間（cruise）は、向いている方へ進み続ける。
    // 分かれ道は uFz で前後にずらす。問題の間は遠く（FAR）に置いて見せず、決めたらカメラの AHEAD 先に置き直す。
    // LIGHT=トンネルの中で光に突っ込む所、EDGE=まちがいの側で崖になる所（どちらもトンネルの入口からの長さ）
    const V = 8, FAR = 1040, AHEAD = 18, LIGHT = 11, EDGE = 21, FALL = 1.1;
    let fz = 0, cruise = false;

    function resize() {
      const w = canvas.clientWidth, h = canvas.clientHeight;
      const W = Math.max(2, Math.round(w * scale)), Hh = Math.max(2, Math.round(h * scale));
      if (canvas.width !== W || canvas.height !== Hh) { canvas.width = W; canvas.height = Hh; }
    }
    // 点の列をなぞって動く。even のときは同じ速さ V で進む（時間は道のりで決まる）
    function path(points, ms, fn, even) {
      let cum = null;
      if (even) {
        cum = [0];
        for (let k = 1; k < points.length; k++) { const A = points[k - 1], B = points[k]; cum.push(cum[k - 1] + Math.hypot(B.x - A.x, B.y - A.y, B.z - A.z)); }
        ms = (cum[cum.length - 1] / V) * 1000;
      }
      return new Promise((res) => { anim = { points, ms, cum, start: performance.now(), fn: fn || ((t) => t), res }; });
    }
    function step(now) {
      if (!anim) return;
      const a = anim, k = Math.max(0, Math.min(1, (now - a.start) / a.ms)), n = a.points.length - 1;
      let i = 0, u;
      if (a.cum) {
        const d = k * a.cum[n];
        while (i < n - 1 && a.cum[i + 1] < d) i++;
        const L = a.cum[i + 1] - a.cum[i]; u = L > 0 ? (d - a.cum[i]) / L : 1;
      } else { const f = a.fn(k) * n; i = Math.min(n - 1, Math.floor(f)); u = f - i; }
      const A = a.points[i], B = a.points[i + 1];
      for (const key in B) cam[key] = A[key] + (B[key] - A[key]) * u;
      if (k >= 1) { anim = null; a.res(); }
    }
    const at = (o) => Object.assign({}, cam, o);
    function tunnelPt(side, d, y) { const S = side ? SR : SL, D = side ? DR : DL; return { x: S[0] + D[0] * d, z: S[1] + D[1] * d + fz, y: y ?? 1.35 }; }
    const yawOf = (side) => { const d = side ? DR : DL; return Math.atan2(d[0], d[1]); };

    function frame(now) {
      requestAnimationFrame(frame);
      if (document.hidden || !canvas.offsetWidth) return;
      if (now - last < 30) return;
      const dt = now - last; last = now;
      step(now);
      if (!anim && cruise) { const d = (Math.min(dt, 100) / 1000) * V; cam.x += Math.sin(cam.yaw) * d; cam.z += Math.cos(cam.yaw) * d; }
      // 重い端末では描く細かさを落とす
      if (dt > 70) { if (++slowFrames > 8 && scale > 0.3) { scale = Math.max(0.3, scale - 0.07); slowFrames = 0; } } else slowFrames = 0;
      resize();
      gl.viewport(0, 0, canvas.width, canvas.height);
      U = cur.U;
      // 走っている間のゆれ（上下・左右・かたむき）。カメラの位置そのものは変えない
      const run = !!anim || cruise;
      const bob = run ? 0.012 * Math.sin(now / 60) : 0.006 * Math.sin(now / 900), sw = run ? 0.035 * Math.sin(now / 1300) : 0;
      gl.uniform2f(U.uR, canvas.width, canvas.height);
      gl.uniform1f(U.uT, now / 1000);
      gl.uniform3f(U.uPos, cam.x + Math.cos(cam.yaw) * sw, cam.y + bob, cam.z - Math.sin(cam.yaw) * sw);
      gl.uniform3f(U.uAng, cam.yaw + (run ? 0.012 * Math.sin(now / 1900) : 0), cam.pitch, cam.roll + (run ? 0.01 * Math.sin(now / 700) : 0));
      gl.uniform2f(U.uGlow, glow[0], glow[1]);
      gl.uniform2f(U.uBar, bar[0], bar[1]);
      gl.uniform1f(U.uDoor, door);
      gl.uniform1f(U.uFz, fz);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    const fading = [0, 0];
    function fade(side, to, ms, delay) {
      const id = ++fading[side];
      setTimeout(() => {
        if (id !== fading[side]) return;
        const from = glow[side], s = performance.now();
        const tick = () => { if (id !== fading[side]) return; const k = Math.min(1, (performance.now() - s) / ms); glow[side] = from + (to - from) * k; if (k < 1) requestAnimationFrame(tick); };
        tick();
      }, delay || 0);
    }

    const api = {
      ok: false, ready,
      treasureOk: false,
      // 決めてから光に突っ込むまでの時間（ミリ秒）。曲がり始めは CURVE ミリ秒後。index.html の音と進行もこれに合わせる
      LIGHT_MS: 4808, CURVE_MS: 2125, EDGE_MS: Math.round(((EDGE - LIGHT) / V) * 1000), FALL_MS: FALL * 1000,
      reset() { anim = null; cruise = false; fz = FAR; Object.assign(cam, HOME); fading[0]++; fading[1]++; glow[0] = glow[1] = 0; bar[0] = bar[1] = 0; door = 0; cur = caveP; gl.useProgram(cur.pr); },
      // 全問正解：神殿の扉が開き、金貨の山の上へ進む
      treasure() {
        if (!api.treasureOk) return false;
        cur = treasureP; gl.useProgram(cur.pr); door = 0; cruise = false;
        Object.assign(cam, { x: 0, y: 1.8, z: -7.5, yaw: 0, pitch: 0.02, roll: 0 });
        const s0 = performance.now();
        const tick = () => { const k = Math.min(1, Math.max(0, (performance.now() - s0 - 500) / 2300)); door = k * k * (3 - 2 * k); if (k < 1 && cur === treasureP) requestAnimationFrame(tick); };
        tick();
        path([at({}), at({ z: -6.5 }), { x: 0, y: 2.2, z: -1.0, yaw: 0, pitch: 0.0, roll: 0 }, { x: 0, y: 2.8, z: 2.5, yaw: 0.04, pitch: -0.1, roll: 0 }, { x: 0.2, y: 3.0, z: 4.5, yaw: -0.04, pitch: -0.14, roll: 0 }], 7000, (t) => 1 - Math.pow(1 - t, 2));
        return true;
      },
      // 問題が出ている間：まっすぐの坑道を同じ速さで走り続ける（分かれ道はまだ見えない）
      run() { anim = null; cruise = true; },
      // 決めたあと：暗がりから分かれ道が見えてきて、選んだ側へ曲がり、トンネルの奥の光に突っ込む。
      // 速さはずっと同じ。正解でもまちがいでも同じ動き
      approach(side) {
        const s = side ? 1 : -1, yaw = yawOf(side);
        cruise = false; anim = null;
        Object.assign(cam, { x: 0, y: HOME.y, yaw: 0, pitch: HOME.pitch, roll: 0 });
        fz = cam.z + AHEAD;
        const pts = api.points(side);
        const p = path(pts, 0, null, true);
        fade(side, 1, 900, api.LIGHT_MS - 1900); fade(side, 4, 700, api.LIGHT_MS - 900);
        return p;
      },
      points(side) {
        const s = side ? 1 : -1, yaw = yawOf(side);
        return [at({}), { x: 0, y: HOME.y, z: fz - 1.0, yaw: 0, pitch: HOME.pitch, roll: 0 }, { x: s * 0.2, y: HOME.y, z: fz + 1.2, yaw: s * 0.12, pitch: -0.04, roll: s * 0.03 },
          { x: s * 0.6, y: 1.5, z: fz + 4.6, yaw: s * 0.32, pitch: -0.03, roll: s * 0.06 },
          { ...tunnelPt(side, -1.6), yaw: yaw + s * 0.12, pitch: 0, roll: s * 0.06 },
          { ...tunnelPt(side, 1.2), yaw, pitch: -0.02, roll: 0 }, { ...tunnelPt(side, LIGHT), yaw, pitch: 0, roll: 0 }];
      },
      // 光の中をぬけたところで、結果を見せる。正解：道が続いていて、そのまま走る。まちがい：道が崖で切れていて、溶岩へ落ちる
      reveal(side, ok) {
        const s = side ? 1 : -1, yaw = yawOf(side);
        fade(side, 0, 500);
        if (ok) { anim = null; cruise = true; return Promise.resolve(); }
        bar[side] = 1;
        return path([at({}), { ...tunnelPt(side, EDGE), yaw, pitch: -0.16, roll: 0 }], 0, null, true).then(() => {
          const pts = [];
          for (let k = 0; k <= 10; k++) {
            const t = (k / 10) * FALL;
            pts.push({ ...tunnelPt(side, EDGE + V * t, 1.35 - 0.5 * 8.2 * t * t), yaw, pitch: -0.16 - 0.7 * (t / FALL), roll: s * 0.12 * (t / FALL) });
          }
          return path(pts, FALL * 1000);
        });
      },
      // 試験用：今のカメラ
      _cam: cam,
      get _fz() { return fz; },
    };
    return api;
  }
  return { init };
})();
