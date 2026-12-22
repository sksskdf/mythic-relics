import * as THREE from 'three'
/** 먹선 그림체: 두세 단으로 끊기는 색 면, 한 덩어리 그림자, 색 테두리 빛 → 굵기가 달라지는 먹선 → 색 보정 */
export const KIND = { env: 0, foe: 1, hero: 2, ground: 3, wave: 4, shot: 5, leaf: 6 }
const NOISE = `float h2(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h2(i), h2(i+vec2(1,0)), f.x), mix(h2(i+vec2(0,1)), h2(i+vec2(1,1)), f.x), f.y); }
float fb(vec2 p){ return n2(p)*.55 + n2(p*2.1+7.3)*.28 + n2(p*4.3+1.7)*.17; }
vec3 vor(vec2 p){ vec2 n = floor(p), f = fract(p); float d1 = 9., d2 = 9.; vec2 id = vec2(0.); for (int j=-1;j<=1;j++) for (int i=-1;i<=1;i++){ vec2 g = vec2(i,j), o = vec2(h2(n+g), h2(n+g+31.7))*.72+.14; float d = length(g+o-f); if (d<d1){ d2=d1; d1=d; id=n+g; } else if (d<d2) d2=d; } return vec3(d2-d1, h2(id), h2(id+9.1)); }`
export const MAXP = 24
export class Ink {
  r: THREE.WebGLRenderer; mat: THREE.ShaderMaterial; depthMat: THREE.ShaderMaterial; gb: THREE.WebGLRenderTarget; comp: THREE.WebGLRenderTarget; sh: THREE.WebGLRenderTarget; bl: THREE.WebGLRenderTarget[] = []; bt: THREE.WebGLRenderTarget[] = []
  key = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 140); q = new THREE.Scene(); qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); quad: THREE.Mesh; m: Record<string, THREE.ShaderMaterial> = {}
  constructor(public w: number, public h: number, public ss: number, public line: number, public near: number, public far: number) {
    const r = (this.r = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' })); r.setPixelRatio(1); r.setSize(w, h, false); r.outputColorSpace = THREE.LinearSRGBColorSpace; document.body.append(r.domElement)
    const W = w * ss, H = h * ss, N = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false }, L = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, depthBuffer: false, type: THREE.HalfFloatType }
    this.gb = new THREE.WebGLRenderTarget(W, H, { ...N, count: 2, type: THREE.HalfFloatType, depthTexture: new THREE.DepthTexture(W, H, THREE.UnsignedIntType) })
    this.comp = new THREE.WebGLRenderTarget(W, H, L); this.sh = new THREE.WebGLRenderTarget(8192, 8192, { ...N, depthTexture: new THREE.DepthTexture(8192, 8192, THREE.UnsignedIntType) })
    for (let i = 0; i < 4; i++) { const k = 4 << i; this.bl.push(new THREE.WebGLRenderTarget(W / k | 0, H / k | 0, L)); this.bt.push(new THREE.WebGLRenderTarget(W / k | 0, H / k | 0, L)) }
    this.depthMat = new THREE.ShaderMaterial({ side: THREE.DoubleSide, colorWrite: false, vertexShader: 'attribute vec4 aPar; attribute vec4 iA; void main(){ vec4 p = instanceMatrix * vec4(position,1.); gl_Position = projectionMatrix * viewMatrix * p; if (aPar.z > .85 || iA.w > .5) gl_Position = vec4(9.); }', fragmentShader: 'void main(){ gl_FragColor = vec4(1.); }' })
    this.mat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, side: THREE.DoubleSide, uniforms: { uKey: { value: new THREE.Vector3() }, uSM: { value: this.sh.depthTexture }, uSMat: { value: new THREE.Matrix4() }, uP: { value: Array.from({ length: MAXP }, () => new THREE.Vector4()) }, uPC: { value: Array.from({ length: MAXP }, () => new THREE.Vector3()) }, uN: { value: 0 }, uView: { value: new THREE.Vector3() }, uRim: { value: new THREE.Vector3() }, uPx: { value: 1 }, uFocus: { value: new THREE.Vector3() }, uFlat: { value: 0 } },
      vertexShader: `in vec3 aCol; in vec4 aPar; in vec4 iA; out vec3 vN, vW, vC, vO; out vec4 vP; flat out vec4 vI;
        void main(){ vec4 p = instanceMatrix * vec4(position, 1.); vW = p.xyz; vO = position; vN = normalize(mat3(instanceMatrix) * normal); vC = aCol; vP = aPar; vI = iA; gl_Position = projectionMatrix * viewMatrix * p; }`,
      fragmentShader: `precision highp float; in vec3 vN, vW, vC, vO; in vec4 vP; flat in vec4 vI; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
        uniform vec3 uKey, uView, uRim, uFocus; uniform sampler2D uSM; uniform mat4 uSMat; uniform vec4 uP[${MAXP}]; uniform vec3 uPC[${MAXP}]; uniform int uN; uniform float uPx, uFlat; ${NOISE}
        float hs(float t){ float w = max(fwidth(t), .002); return smoothstep(-w, w, t); }
        float shadow(vec3 p){ vec4 q = uSMat * vec4(p,1.); vec3 c = q.xyz/q.w*.5+.5; if (c.x<0.||c.y<0.||c.x>1.||c.y>1.) return 1.; float s=0.; for(int i=0;i<4;i++){ vec2 o = vec2(i&1, i>>1)-.5; s += step(c.z-.0006, texture(uSM, c.xy+o/8192.).r); } return s/4.; }
        void main(){
          int kind = int(vI.y + .5); vec3 N = normalize(vN); if (dot(N, uView) < 0. && kind != 6) N = -N; float line = vP.w, glow = vP.z, part = vP.x;
          vec3 base = vC; float pat = 0.; vec2 br = vec2(dot(vW, vec3(.707,0.,.707)), vW.y*1.2 - dot(vW, vec3(-.707,0.,.707))*.6);
          float dry = fb(br * vec2(3.2, 9.)) - .5; if (kind == 2) dry *= .35; // 마른 붓 결
          if (kind == 3) { // 땅: vC.r 길, vC.g 숲 안쪽, vC.b 벼랑
            float road = vC.r, deep = vC.g; float sl = 1. - N.y; vec2 g = vW.xz;
            float a = fb(g*.42+3.), b = fb(g*1.35+11.), c = fb(g*vec2(4.5,1.6)+vec2(g.y,g.x)*2.);
            vec3 grass = mix(vec3(.040,.040,.125), vec3(.050,.052,.150), hs(a-.47)); grass = mix(grass, vec3(.062,.070,.180), hs(b*.7+a*.45-.70)); grass = mix(grass, vec3(.029,.026,.092), hs(.34-b)*.8);
            grass = mix(grass, vec3(.012,.012,.050), hs(deep+b*.8-1.1)*.9);
            float e = road + (b-.5)*.55 + (c-.5)*.2; vec3 v = vor(g*1.55 + (a-.5)*1.2);
            vec3 st = mix(vec3(.088,.078,.190), vec3(.112,.096,.222), step(.5, v.y)); st = mix(st, vec3(.145,.125,.262), step(.82, v.z)); st *= 1. - .22*hs(b-.56);
            float gap = 1. - hs(v.x - .085 - (c-.5)*.09); float lost = hs(fb(g*.9+40.) - .60 + (1.-smoothstep(.55,1.,e))*.22);
            vec3 dirt = mix(vec3(.066,.053,.140), vec3(.084,.066,.165), hs(b-.5)); vec3 rd = mix(mix(st, vec3(.020,.018,.055), gap), dirt, lost);
            base = mix(grass, dirt*.92, hs(e-.40)); base = mix(base, rd, hs(e-.55));
            float edge = hs(e-.40) * (1.-hs(e-.44)); base = mix(base, vec3(.012,.018,.05), edge*.8);
            if (sl > .30) { vec2 u = vec2(dot(vW, vec3(.707,0.,.707))*1.3 + vW.z*.6, vW.y); vec3 w = vor(vec2(u.x*1.5, u.y*2.1) + (a-.5)); float cr = 1.-hs(w.x-.07-(b-.5)*.08); base = mix(vec3(.090,.074,.190), vec3(.130,.104,.240), step(.5,w.y)); base = mix(base, vec3(.180,.145,.300), step(.8,w.z)); base = mix(base, vec3(.012,.010,.035), cr); line = 1.; }
            else { // 짧은 붓 자국
              float s = n2(vec2(dot(g,vec2(.707,.707))*2.2, dot(g,vec2(-.707,.707))*13.) + a*4.); float sk = hs(s-.80) * hs(b-.45); base = mix(base, base*(e>.4?.62:1.55), sk*.7); line = .0; }
          }
          float nl = dot(N, uKey), k = hs(nl - .10 + dry*.30), sh = kind == 4 ? 1. : shadow(vW + N*.035 + uKey*.02);
          if (kind == 3 || kind == 0 || kind == 6) { vec2 g2 = vW.xz; float dh = length(g2 - uFocus.xz); sh *= 1. - hs(fb(g2*.24+5.)*1.25 + (fb(g2*1.3)-.5)*.30 + min(dh,15.)*.034 - .98); } // 화면 밖 나무의 그림자: 가장자리일수록 큰 먹 덩어리
          float rk0 = 0.; if (kind == 1) sh = max(sh, .15); if (kind == 2) { sh = max(sh, .62); k = max(k, .30); }
          vec3 dark = base*vec3(.150,.140,.300) + vec3(.002,.002,.011); bool face = vP.y < -1.5; if (kind == 2) dark = base*vec3(.58,.53,.62); if (kind == 1) dark = base*vec3(.170,.140,.270) + vec3(.003,.002,.012);
          bool hair = vP.y < -.5 && !face; if (hair) { sh = 1.; dark = base*vec3(.42,.36,.46); } if (face) { sh = 1.; k = 1.; } vec3 lit = base * vec3(.98,1.0,1.08); lit = mix(lit, base*1.42 + .012, hs(nl - .80 + dry*.25) * (kind == 3 || kind == 2 ? 0. : 1.));
          vec3 col = mix(dark, lit, min(k, sh)); 
          col *= mix(1., .42, hs(-nl - .52 + dry*.2) * (kind == 3 || face ? 0. : kind == 2 ? .4 : 1.)); // 빛 반대쪽 깊은 먹 면
          vec3 H = normalize(uKey + uView);
          if (vP.y > .01) { float th = mix(.985,.905,vP.y), sp = hs(dot(N,H) + dry*.03 - th) * (1.-hs(dot(N, normalize(H + vec3(.10,-.26,.10))) - th - .004)); col = mix(col, vec3(.95,.98,1.)*mix(vec3(1.), base*1.5+.35, .5), sp*sh); float band = dot(N, normalize(vec3(.5,-.35,.75))); col = mix(col, base*.75+vec3(.03,.10,.12), hs(band-.72)*.5*vP.y); }
          for (int i = 0; i < uN; i++) { vec3 d = uP[i].xyz - vW; float l = length(d), a = 1. - l/uP[i].w; if (a <= 0.) continue; float nd = dot(N, d/l); float s = a*(.38 + .62*nd) + dry*.10*(1.-a); s += (n2(br*vec2(5.,14.))-.5)*.16; float s0 = hs(s-.09), s1 = hs(s-.24), s2 = hs(s-.46); if (kind == 2 && vP.y < .2) { s0 = 0.; s1 = 0.; s2 = 0.; } vec3 pc = uPC[i]; col += (base*1.25 + .018)*pc*(s0*.20 + s1*.34 + s2*.70); if (kind != 3) { float f = 1.-abs(dot(N,uView)); col += pc*.30*hs(f*.9 + nd*.5 + a*.45 - 1.12); } }
          if (kind != 3 && kind != 4) { float f = 1. - abs(dot(N, uView)); float s = f + dot(N, uRim)*.55; float rk = hs(s - (kind == 6 ? 1.16 : hair ? 1.02 : face ? 1.08 : kind == 2 ? .92 : .98)); vec3 rc = kind == 1 ? vec3(1.0,.46,.16) : hair ? vec3(.33,.135,.075) : kind == 2 ? vec3(1.0,.93,.70) : vec3(.13,.22,.60); col = mix(col, rc, rk*(kind == 0 || kind == 6 ? .55 : .92)); }
          col *= vI.z; if (kind == 2) col = min(col, vec3(.93));
          if (kind == 1) { col *= 1. - .62*hs(.30 - vO.y - N.y*.22 + dry*.25); if (vI.w > .1) { col = mix(col, mix(vec3(.30,.75,.70), vec3(.80,.86,.74), min(k, sh))*vec3(.92), .12*vI.w*4.); rk0 = 1.; } }
          if (glow > 0.) col = mix(col, vC*(1.+glow*1.2), min(1., glow));
          if (kind == 4) { // 빛 물결: vP.y 안쪽→앞날, vC 는 (가로, 세로, 씨)
            float u = vC.r, v = vC.g, sd = vC.b*37.; float st = fb(vec2(u*15.+sd, v*.9+sd)), s2 = n2(vec2(u*52.+sd, v*1.1)), ed = pow(abs(u-.5)*2.,2.); float tail = v*1.05 + (st-.5)*.95 + (s2-.5)*.42 - ed*.30 - .06; bool echo = abs(v - .20 - (st-.5)*.04) < .030*(1.-ed*1.3) || abs(v - .04) < .016*(1.-ed*1.8); if (tail < .42 && !echo) discard;
            vec3 a = vec3(.006,.085,.125), b = vec3(.014,.270,.290), c = vec3(.050,.600,.540), w = vec3(.70,1.10,1.02); col = mix(a, b, hs(tail-.46)); col = mix(col, c, hs(tail-.66+(s2-.5)*.10)); col = mix(col, w, hs(min(tail, v+.03)-.90+(s2-.5)*.10)); if (tail < .42) col = b*1.5; line = .8; part = 99.; }
          vec3 far = vec3(.010,.022,.065); float dq = clamp((-dot(vW-uFocus, vec3(-.707,0.,.707))-9.)/12., 0., 1.); if (glow < .5 && kind != 4 && kind != 1) col = mix(col, far, floor(dq*5.)/5.*.62);
          if (uFlat > .5) { col = kind == 1 || kind == 2 ? vec3(0.) : vec3(.5); line = 0.; }
          vec3 VN = normalize(mat3(viewMatrix)*N); o0 = vec4(col, line); o1 = vec4(VN.xy, vI.x, part); }` })
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.q.add(this.quad)
    const mk = (fs: string, u: Record<string, unknown>) => new THREE.ShaderMaterial({ vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy,0.,1.); }', fragmentShader: 'varying vec2 vUv;\n' + fs, uniforms: Object.fromEntries(Object.entries(u).map(([k, v]) => [k, { value: v }])), depthTest: false, depthWrite: false })
    this.m.ink = mk(`uniform sampler2D tC, tG, tD; uniform vec2 size; uniform float W, range; ${NOISE}
      void main(){ vec2 p = floor(gl_FragCoord.xy)+.5; vec4 c = texture2D(tC, p/size), g = texture2D(tG, p/size); float d = texture2D(tD, p/size).r*range; float ink = 0., wv = 0.;
        float nz = n2(p/(W*9.)), n3 = n2(p/(W*3.)+50.); vec2 sideDir = normalize(vec2(.62,-.78));
        for (int i = 0; i < 20; i++) { float a = 6.28318*float(i)/20.; vec2 dir = vec2(cos(a), sin(a)); float vary = mix(.50, 1.45, .5 - .5*dot(dir, sideDir)) * (.62 + .76*nz);
          for (int j = 1; j <= 6; j++) { float l = W*1.9*float(j)/6.; vec2 q = (p + dir*l)/size; vec4 gq = texture2D(tG, q); float dq = texture2D(tD, q).r*range; vec4 cq = texture2D(tC, q);
            if (cq.a > .01 && dq < d - .03 && (abs(gq.b-g.b) > .0004 || dq < d - .55)) { float al = W*vary*cq.a; ink = max(ink, 1.-smoothstep(al-1., al+.6, l)); } } }
        // 안쪽 선: 부분이 갈리는 자리와 꺾인 자리는 가늘게, 붓이 들린 듯 군데군데 끊긴다
        float th = max(1., W*.30*(.65+.7*n3)); float inn = 0.; vec3 n0 = vec3(g.rg, sqrt(max(0.,1.-dot(g.rg,g.rg))));
        for (int i = 0; i < 8; i++) { float a = .7854*float(i); vec2 q = (p + vec2(cos(a), sin(a))*th)/size; vec4 gq = texture2D(tG, q); if (abs(gq.b-g.b) > .0004) continue; float dq = texture2D(tD, q).r*range; vec3 n1 = vec3(gq.rg, sqrt(max(0.,1.-dot(gq.rg,gq.rg)))); float on = 0.;
          if (abs(gq.a-g.a) > .5 && dq <= d+.004) on = 1.; if (d - dq > .10) on = 1.; if (dot(n0,n1) < .45 && dq <= d+.01) on = max(on, step(.30, n3)); inn = max(inn, on); }
        if (g.a > 98.5) inn = 0.; ink = max(ink, inn*step(.05, c.a)*min(1., c.a*1.6)); float lum = max(c.r, max(c.g, c.b));
        vec3 ic = vec3(.0032,.0026,.0085); gl_FragColor = vec4(mix(c.rgb, ic, ink), 1.); }`, { tC: this.gb.textures[0], tG: this.gb.textures[1], tD: this.gb.depthTexture, size: new THREE.Vector2(W, H), W: line * ss, range: far - near })
    this.m.bright = mk('uniform sampler2D t; void main(){ vec3 c = texture2D(t, vUv).rgb; float l = max(c.r,max(c.g,c.b)); gl_FragColor = vec4(c*smoothstep(.85,1.5,l),1.); }', { t: null })
    this.m.blur = mk('uniform sampler2D t; uniform vec2 d; void main(){ vec3 c = texture2D(t,vUv).rgb*.227; c += (texture2D(t,vUv+d*1.385).rgb+texture2D(t,vUv-d*1.385).rgb)*.316; c += (texture2D(t,vUv+d*3.231).rgb+texture2D(t,vUv-d*3.231).rgb)*.0703; gl_FragColor = vec4(c,1.); }', { t: null, d: new THREE.Vector2() })
    this.m.final = mk(`uniform sampler2D t, b0, b1, b2, b3; uniform vec2 size, hero; uniform float ss, asp, vh; ${NOISE}
      vec3 srgb(vec3 c){ return mix(c*12.92, 1.055*pow(max(c,vec3(.0031)),vec3(1./2.4))-.055, step(.0031308,c)); }
      vec3 grade(vec3 c, vec2 uv){ float dl = length((uv-hero)*vec2(asp,1.))*vh/15.; c *= mix(1.34,.60,smoothstep(.10,.95,dl)); vec2 v = uv-.5; c *= 1.-dot(v,v)*.7; float l = max(c.r,max(c.g,c.b)); c *= l > .8 ? (.8+(1.-exp(-(l-.8)*1.6))*.2)/l : 1.; c = srgb(c); float y = dot(c,vec3(.3,.59,.11)); c = mix(vec3(y),c,1.12); return c; }
      void main(){ vec3 s = vec3(0.); int n = int(ss); vec3 bl = texture2D(b0,vUv).rgb*.16+texture2D(b1,vUv).rgb*.16+texture2D(b2,vUv).rgb*.14+texture2D(b3,vUv).rgb*.12;
        for (int j=0;j<3;j++) for (int i=0;i<3;i++) { if (i>=n||j>=n) continue; vec2 q = (floor(gl_FragCoord.xy)*ss+vec2(i,j)+.5)/size; s += grade(texture2D(t,q).rgb+bl, vUv); }
        s /= ss*ss; s += (h2(gl_FragCoord.xy)-.5)*.012; gl_FragColor = vec4(s,1.); }`, { t: this.comp.texture, b0: this.bl[0]!.texture, b1: this.bl[1]!.texture, b2: this.bl[2]!.texture, b3: this.bl[3]!.texture, size: new THREE.Vector2(W, H), hero: new THREE.Vector2(.5, .5), ss, asp: w / h, vh: 15 })
  }
  private pass(m: THREE.ShaderMaterial, t: THREE.WebGLRenderTarget | null) { this.quad.material = m; this.r.setRenderTarget(t); this.r.render(this.q, this.qc) }
  setKey(dir: THREE.Vector3, focus: THREE.Vector3, half: number) { const k = this.key; k.left = k.bottom = -half; k.right = k.top = half; k.updateProjectionMatrix(); k.position.copy(focus).addScaledVector(dir, 70); k.lookAt(focus); k.updateMatrixWorld(); this.mat.uniforms.uKey!.value.copy(dir); this.mat.uniforms.uSMat!.value.multiplyMatrices(k.projectionMatrix, k.matrixWorldInverse) }
  light(p: THREE.Vector3, r: number, c: number, k: number) { const u = this.mat.uniforms, n = u.uN!.value as number; if (n >= MAXP) return; u.uP!.value[n].set(p.x, p.y, p.z, r); const q = new THREE.Color(c).multiplyScalar(k); u.uPC!.value[n].set(q.r, q.g, q.b); u.uN!.value = n + 1 }
  render(s: THREE.Scene, c: THREE.Camera) { const r = this.r
    s.overrideMaterial = this.depthMat; r.setRenderTarget(this.sh); r.clear(); r.render(s, this.key); s.overrideMaterial = null
    r.setRenderTarget(this.gb); r.setClearColor(0x03040c, 0); r.clear(); r.render(s, c); this.pass(this.m.ink!, this.comp)
    let src = this.comp.texture; const B = this.m.blur!, F = this.m.bright!; for (let i = 0; i < 4; i++) { const a = this.bl[i]!, b = this.bt[i]!; if (!i) { F.uniforms.t!.value = src; this.pass(F, a) } else { B.uniforms.t!.value = src; B.uniforms.d!.value.set(0, 0); this.pass(B, a) } for (let n = 0; n < 2; n++) { B.uniforms.t!.value = a.texture; B.uniforms.d!.value.set(1 / a.width, 0); this.pass(B, b); B.uniforms.t!.value = b.texture; B.uniforms.d!.value.set(0, 1 / a.height); this.pass(B, a) } src = a.texture }
    this.pass(this.m.final!, null) }
}
