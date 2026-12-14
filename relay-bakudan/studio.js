// クイズ番組のスタジオ風の背景（2026-12-06、5文字完成クイズと同じもの）。WebGL で描く。番組のセットそのものは写さない
// 奥に青いガラスのパネルの壁、両わきに銀色の柱、上に梁、つやのある床（スポットライトは12/07にやめた）
// 12/14 雰囲気を上げた（Ryotaさん「いまの絵をもう少し雰囲気よく」）：奥から光る壁・ぼけた明かり・柱の光の帯・梁のランプ・床の光だまり。動きは増やさず、前よりゆっくり
// Studio.init(canvas) → { set(mode) }。mode：0 ふだん・1 残りわずか（赤く点滅）・2 正解（金の光）・3 ミス（赤く暗く）
window.Studio = (function () {
  const VS = "attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}";
  const FS = `precision mediump float;
uniform vec2 uR; uniform float uT; uniform float uMode; uniform float uK; uniform vec3 uTint;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
void main(){
  vec2 uv=gl_FragCoord.xy/uR; float asp=uR.x/uR.y;
  vec2 p=vec2((uv.x-.5)*asp,uv.y);
  float floorY=.24; bool fl=uv.y<floorY;
  vec2 q=p; if(fl) q.y=floorY+(floorY-uv.y)*1.8;
  // 奥の壁：青いガラスのパネル。12/14 雰囲気を上げた：真ん中の奥から光る・まわりは深く暗い・パネルの息づかいはゆっくり
  float n=asp<1.?3.6/asp:5.;
  vec2 g=vec2(q.x*n,(q.y-floorY)*n*1.15+.5);
  vec2 c=fract(g)-.5, id=floor(g);
  float edge=max(abs(c.x),abs(c.y));
  float frame=smoothstep(.43,.46,edge);
  float bk=exp(-pow(q.x/(asp*.4),2.))*smoothstep(floorY-.05,floorY+.45,q.y)*(1.-.45*smoothstep(.55,1.,q.y));
  vec3 glass=mix(uTint*.28,uTint*1.2,.3+.7*bk);
  float wave=.5+.5*sin(id.x*.9+id.y*1.3+uT*.35);
  float inner=pow(max(0.,1.-length(c*vec2(1.,1.25))*1.9),1.6);
  glass+=uTint*inner*(.22+.22*wave)*(.45+bk);
  float sh=c.x+c.y*.7+.25; glass+=vec3(.7,.8,1.)*smoothstep(-.02,.06,sh)*smoothstep(.16,.06,sh)*.12;
  vec3 metal=vec3(.5,.56,.68)*(.75+.25*sin(q.y*70.))*(.55+.7*bk);
  vec3 col=mix(glass,metal,frame);
  // ぼけた小さな明かり（動かない。ゆっくり明るさが変わるだけ）
  if(!fl){
    vec2 bg=p*7.+vec2(0.,3.); vec2 bc=fract(bg)-.5; vec2 bid=floor(bg);
    float br=h(bid); vec2 off=vec2(h(bid+3.1),h(bid+7.7))-.5;
    float bo=smoothstep(.24,.06,length(bc-off*.55))*step(.74,br)*(.55+.45*sin(uT*.5+br*40.));
    col+=mix(vec3(1.,.82,.5),uTint*2.2,step(.87,br))*bo*.2;
  }
  // 両わきの銀色の柱と、縦の光の帯
  float side=abs(p.x)/(asp*.5);
  float pil=smoothstep(.83,.85,side);
  float rib=.78+.22*sin(p.x*90.)+.1*step(.5,fract(q.y*6.));
  col=mix(col,vec3(.6,.64,.72)*rib*(.5+.5*smoothstep(floorY,.9,q.y)),pil);
  float led=smoothstep(.012,0.,abs(side-.868))*(1.-step(uv.y,floorY))*(1.-step(.885,uv.y));
  col+=(uTint*1.4+vec3(.35,.45,.6))*led*.7;
  col*=1.-.45*smoothstep(.85,.83,side)*smoothstep(.72,.83,side);
  // 上の梁と小さなランプ
  float top=smoothstep(.885,.895,uv.y);
  col=mix(col,vec3(.3,.34,.42)*(.75+.25*step(.5,fract(p.x*10.)))*(1.-.5*smoothstep(.96,1.,uv.y)),top);
  float lamp=smoothstep(.32,.0,length(vec2(fract(p.x*5.)-.5,(uv.y-.905)*9.)))*top;
  col+=vec3(1.,.9,.7)*lamp*.4;
  // 梁から壁へ落ちる、動かない暖かい光
  float cx=fract(p.x*1.25+.5)-.5;
  float cone=smoothstep(.05+.22*(.885-uv.y),0.,abs(cx))*smoothstep(floorY,.885,uv.y)*(1.-top)*(1.-pil);
  col+=vec3(1.,.84,.6)*cone*.13;
  // 床：暗くつやのある床に壁がうつり、真ん中に光だまり
  if(fl){
    float d=1.-uv.y/floorY;
    col=col*(.48-.3*d)+vec3(.03,.045,.08);
    col+=vec3(.5,.62,.9)*exp(-pow(p.x/(asp*.33),2.))*(1.-.7*d)*.13;
    col+=vec3(1.)*.02*sin(p.x*3.+uT*.2);
  }
  float rim=smoothstep(.006,0.,abs(uv.y-floorY)); col+=vec3(.7,.85,1.)*rim*.25;
  col+=uTint*.16*bk*(fl?.3:1.);
  // 場面ごとの色
  if(uMode>.5&&uMode<1.5) col=mix(col,col*vec3(1.5,.45,.45),uK*(.45+.45*sin(uT*9.)));
  if(uMode>1.5&&uMode<2.5){ col+=vec3(1.,.78,.3)*uK*.3; col+=vec3(1.,.9,.6)*step(.996,h(floor(gl_FragCoord.xy/4.)+floor(uT*12.)))*uK; }
  if(uMode>2.5) col=mix(col,vec3(.55,.04,.07)*(.4+dot(col,vec3(.3,.59,.11))*1.6),uK*.75);
  float v=smoothstep(1.2,.25,length((uv-vec2(.5,.55))*vec2(1.1,1.))); col*=.42+.58*v;
  col=col/(1.+col*.2)*1.12;
  gl_FragColor=vec4(col,1.);
}`;

  function init(canvas, opts) {
    let gl;
    try { gl = canvas.getContext("webgl", { antialias: false }); } catch (e) { gl = null; }
    if (!gl) return null;
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; };
    const pr = gl.createProgram();
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return null;
    gl.useProgram(pr);
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(pr, "p"); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const U = {}; ["uR", "uT", "uMode", "uK", "uTint"].forEach((k) => (U[k] = gl.getUniformLocation(pr, k)));
    const tint = (opts && opts.tint) || [0.16, 0.36, 0.78];
    gl.uniform3f(U.uTint, tint[0], tint[1], tint[2]);
    let mode = 0, k = 0, last = 0, scale = 0.5, slow = 0;
    const visible = (opts && opts.visible) || (() => true);
    function frame(now) {
      requestAnimationFrame(frame);
      const on = visible();
      canvas.style.display = on ? "block" : "none";
      if (!on || document.hidden || now - last < 33) return;
      const dt = now - last; last = now;
      if (dt > 80) { if (++slow > 8 && scale > 0.25) { scale -= 0.05; slow = 0; } } else slow = 0;
      const w = Math.max(2, Math.round(canvas.clientWidth * scale)), hh = Math.max(2, Math.round(canvas.clientHeight * scale));
      if (canvas.width !== w || canvas.height !== hh) { canvas.width = w; canvas.height = hh; }
      k = Math.min(1, k + dt / 300);
      gl.viewport(0, 0, w, hh);
      gl.uniform2f(U.uR, w, hh); gl.uniform1f(U.uT, now / 1000); gl.uniform1f(U.uMode, mode); gl.uniform1f(U.uK, k);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    requestAnimationFrame(frame);
    return { set(m) { if (m !== mode) { mode = m; k = 0; } } };
  }
  return { init };
})();
