// クイズ番組のスタジオ風の背景（2026-12-06、5文字完成クイズと同じもの）。WebGL で描く。番組のセットそのものは写さない
// 奥に青いガラスのパネルの壁、両わきに銀色の柱、上に梁、つやのある床。スポットライトがゆっくり動く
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
  // 奥の壁：青いガラスのパネル
  float n=asp<1.?3.6/asp:5.;
  vec2 g=vec2(q.x*n,(q.y-floorY)*n*1.15+.5);
  vec2 c=fract(g)-.5, id=floor(g);
  float edge=max(abs(c.x),abs(c.y));
  float frame=smoothstep(.43,.46,edge);
  vec3 glass=mix(uTint*.55,uTint*1.25,clamp(q.y,0.,1.));
  float wave=.5+.5*sin(id.x*.9+id.y*1.3+uT*1.1);
  glass+=uTint*wave*.28;
  float sh=c.x+c.y*.7+.25; glass+=vec3(.7)*smoothstep(-.02,.06,sh)*smoothstep(.16,.06,sh)*.22;
  glass+=vec3(.9,.95,1.)*pow(max(0.,1.-length(c*vec2(1.,1.6))*2.2),3.)*.08*(1.+wave);
  vec3 metal=vec3(.8,.84,.9)*(.8+.2*sin(q.y*70.));
  vec3 col=mix(glass,metal,frame);
  // 両わきの銀色の柱
  float side=abs(p.x)/(asp*.5);
  float pil=smoothstep(.83,.85,side);
  float rib=.78+.22*sin(p.x*90.)+.1*step(.5,fract(q.y*6.));
  col=mix(col,vec3(.86,.89,.94)*rib,pil);
  col*=1.-.35*smoothstep(.85,.83,side)*smoothstep(.75,.83,side);
  // 上の梁
  float top=smoothstep(.885,.895,uv.y);
  col=mix(col,vec3(.5,.55,.64)*(.75+.25*step(.5,fract(p.x*10.)))*(1.-.4*smoothstep(.96,1.,uv.y)),top);
  // スポットライト（上から4本）
  for(int i=0;i<4;i++){
    float fi=float(i); vec2 o=vec2((fi-1.5)*.32*max(asp,.8),1.08);
    float a=.32*sin(uT*.45+fi*1.9); vec2 d=p-o;
    float ang=atan(d.x,-d.y)-a;
    float cone=smoothstep(.13,.0,abs(ang))*smoothstep(1.5,.15,length(d));
    col+=vec3(.95,.97,1.)*cone*.16;
  }
  // 床：壁がうつる白っぽいつやのある床
  if(fl){ col=col*.42+vec3(.82,.86,.95)*.28*(1.-uv.y/floorY); col+=vec3(1.)*.06*sin(p.x*3.+uT*.3); }
  float rim=smoothstep(.006,0.,abs(uv.y-floorY)); col+=vec3(.9,.95,1.)*rim*.35;
  // 場面ごとの色
  if(uMode>.5&&uMode<1.5) col=mix(col,col*vec3(1.5,.45,.45),uK*(.45+.45*sin(uT*9.)));
  if(uMode>1.5&&uMode<2.5){ col+=vec3(1.,.78,.3)*uK*.3; col+=vec3(1.,.9,.6)*step(.996,h(floor(gl_FragCoord.xy/4.)+floor(uT*12.)))*uK; }
  if(uMode>2.5) col=mix(col,vec3(.55,.04,.07)*(.4+dot(col,vec3(.3,.59,.11))*1.6),uK*.75);
  float v=smoothstep(1.25,.35,length((uv-.5)*vec2(1.15,1.))); col*=.6+.4*v;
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
