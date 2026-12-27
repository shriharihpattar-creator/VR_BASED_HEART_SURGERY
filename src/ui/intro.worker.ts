// Draws the opening on its own thread, so it stays smooth while the page behind it loads: the project's own 3D heart
// (Z-Anatomy, models/opening_heart.bin) as a physically based surface (GGX highlights, Fresnel, roughness, a wet clear
// coat, studio reflections, light scattered under the skin, relief from fine noise), lit by a moving light. On a strong
// beat, blood cells leave its surface and settle into the letters of the name; when the page opens they return to it.
const COMMON = `#version 300 es
precision highp float; uniform vec2 view, center; uniform float t, size, yaw, beat; const float PI = 3.14159265;
mat3 turn(){ float c = cos(yaw), s = sin(yaw); mat3 Y = mat3(c,0.,-s, 0.,1.,0., s,0.,c); float a = .12; mat3 X = mat3(1.,0.,0., 0.,cos(a),sin(a), 0.,-sin(a),cos(a)); float r = -.1; mat3 Z = mat3(cos(r),sin(r),0., -sin(r),cos(r),0., 0.,0.,1.); return Z*X*Y; }
vec4 place(vec3 q){ vec2 px = center + vec2(q.x, -q.y) * size / (1. - q.z*.32); return vec4(px.x/view.x*2.-1., 1.-px.y/view.y*2., -q.z*.6, 1.); }
`;
const HV = `${COMMON}in vec3 p, n; in vec2 k; in float ao; out vec3 N, O, Q; out vec3 K; flat out float ty;
void main(){ vec3 o = p - .5; ty = floor(k.x + .5); float mus = ty < 1.5 || ty > 9.5 ? 1. : ty < 3.5 ? .5 : .15;
  o *= 1. - beat*.05*mus; o += n*beat*.006; mat3 R = turn(); O = o; Q = R*o; N = R*n; K = vec3(k.y/255., ao, 0.); gl_Position = place(Q); if (ty > 9.5) gl_Position.z -= .014; }`;
const HF = `${COMMON}in vec3 N, O, Q; in vec3 K; flat in float ty; out vec4 o; uniform float power, flash;
float h3(vec3 p){ p = fract(p*vec3(.1031,.11369,.13787)); p += dot(p, p.yzx+19.19); return fract((p.x+p.y)*p.z); }
float ns(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z); }
float D(float nh, float a){ float a2 = a*a, d = nh*nh*(a2-1.)+1.; return a2/(PI*d*d); }
float V(float nl, float nv, float a){ float k = a*.5; return .25/((nl*(1.-k)+k)*(nv*(1.-k)+k)); }
vec3 studio(vec3 r, float ro){ float b = .03 + ro*.45; float a = smoothstep(.3+b,.3-b,abs(r.x+.58))*smoothstep(-.3-b,.35,r.y); float c = smoothstep(.1+b,.1-b,abs(r.x-.8))*smoothstep(-.8,.1,r.y);
  float top = smoothstep(.75-b,.75+b,r.y); return vec3(1.,.96,.92)*(a*1.5+top*1.1) + vec3(1.,.66,.56)*c*1.3 + vec3(.35,.03,.05)*smoothstep(.1,-.9,r.y) + .03; }
void main(){
  float grain = ns(O*vec3(34.,20.,34.)), big = ns(O*9.+3.), fine = ns(O*110.); vec3 b; float ro, coat = .85, bump = .0035;
  float fat = (1.-smoothstep(.03,.30,K.x + (big-.42)*.34 + (grain-.5)*.12)) * step(ty,3.5);
  if (ty < 1.5) { b = mix(vec3(.070,.003,.005), vec3(.235,.011,.011), grain*.6+big*.4); ro = .36; }
  else if (ty < 3.5) { b = mix(vec3(.075,.005,.010), vec3(.20,.016,.019), grain*.5+big*.5); ro = .38; bump = .0045; }
  else if (ty < 9.5) { b = mix(vec3(.17,.011,.011), vec3(.34,.045,.034), big*.6+fine*.4); ro = .34; bump = .002; }
  else if (ty < 10.5) { b = vec3(.46,.008,.010); ro = .2; bump = .001; } else { b = vec3(.075,.006,.030); ro = .22; bump = .001; }
  b = mix(b, mix(vec3(.34,.105,.04), vec3(.52,.25,.115), grain), fat*.6); ro = mix(ro,.33,fat);
  b *= mix(.22, 1., K.y*K.y);
  // relief: the slope of the noise in the heart's own space, turned with it
  float e = .004; vec3 q1 = O*vec3(46.,26.,46.), q2 = O*110.; vec3 gr = vec3(ns(q1+vec3(e*46.,0,0)), ns(q1+vec3(0,e*26.,0)), ns(q1+vec3(0,0,e*46.))) - ns(q1);
  gr += .45*(vec3(ns(q2+vec3(e*110.,0,0)), ns(q2+vec3(0,e*110.,0)), ns(q2+vec3(0,0,e*110.))) - fine); vec3 n = normalize(N); gr = turn()*gr*bump*250.; n = normalize(n - (gr - n*dot(gr,n)));
  vec3 W = normalize(vec3(-Q.xy*.32, 1.)), Lp = vec3(sin(t*1.05-1.8)*1.25, .75, 1.15); float nv = max(dot(n,W),.04), g = max(dot(normalize(N),W),.04);
  vec3 c = vec3(0.); float a = ro*ro; vec3 F0 = vec3(.045);
  for (int i = 0; i < 2; i++) { vec3 L = i == 0 ? Lp - Q : vec3(-.9,1.4,.6) - Q; float d2 = dot(L,L); L /= sqrt(d2); vec3 H = normalize(L+W); float nl = max(dot(n,L),0.), nh = max(dot(n,H),0.), vh = max(dot(W,H),0.);
    vec3 F = F0 + (1.-F0)*pow(1.-vh,5.), lc = (i == 0 ? vec3(1.,.95,.9)*4.4 : vec3(.85,.9,1.)*1.2)/(d2+.4); float w = max((dot(n,L)+.35)/1.35,0.);
    c += lc*(b*(1.-F)*(nl*.75 + vec3(1.,.18,.12)*(w-nl)*.45) + .5*D(nh,a)*V(nl,nv,a)*F*nl + coat*D(max(dot(normalize(mix(n,normalize(N),.6)),H),0.),.02)*.09*nl); }
  vec3 R = reflect(-W,n), R2 = reflect(-W, normalize(mix(n,normalize(N),.55))); vec3 Fv = F0 + (max(vec3(1.-ro),F0)-F0)*pow(1.-nv,5.);
  c += b*(.16+.12*n.y) + studio(R,ro)*Fv*.45*K.y + studio(R2,.06)*(.04+.96*pow(1.-g,5.))*coat*.55*K.y;          // sky light, reflections, the wet coat
  c += vec3(1.,.07,.09)*pow(1.-g,2.4)*(.5+.5*beat) + vec3(1.,.12,.08)*flash*(.25+pow(1.-g,1.5));
  c *= power*.88; c = c*(2.51*c+.03)/(c*(2.43*c+.59)+.14); o = vec4(pow(clamp(c,0.,1.), vec3(1./2.2)), 1.);
}`;
const PV = `${COMMON}in vec3 s, sn; in vec2 g; in vec3 r; out vec4 C; uniform float go, back, dpr;
void main(){
  float d = g.x/view.x, p = clamp((go - d*.75 - r.x*.4)/1.15, 0., 1.), q = clamp((back - r.y*.25)/.85, 0., 1.); float e = p*p*(3.-2.*p); e = mix(e, 1.-pow(1.-p,3.), .5); float f = q*q*(3.-2.*q); e *= 1.-f;
  mat3 R = turn(); vec4 A = place(R*(s-.5)); vec2 a = vec2((A.x+1.)*.5*view.x, (1.-A.y)*.5*view.y), out2 = (R*sn).xy*vec2(1.,-1.); float arc = sin(PI*e);
  vec2 z = mix(a, g, e) + arc*(out2*size*(.18+.3*r.z) + size*.09*vec2(sin(r.x*40.+e*6.), cos(r.y*40.+e*5.)));
  float born = smoothstep(0.,.06,p), set = smoothstep(.9,1.,p)*(1.-smoothstep(0.,.12,q)); float fade = 1.-smoothstep(1.95,2.6,go)*(1.-step(.001,back)); fade *= 1.-smoothstep(.75,1.,q);
  gl_Position = vec4(z.x/view.x*2.-1., 1.-z.y/view.y*2., -.9, 1.); gl_PointSize = dpr*mix(mix(2.6, 6.5, r.z*r.z)*(.6+.7*arc), 2.1, set);
  C = vec4(mix(vec3(1.,.10,.10)*(.6+.8*r.y), vec3(1.,.93,.92), smoothstep(.72,1.,e)), born*fade*mix(.85,.6,set)); }`;
const PF = `#version 300 es
precision mediump float; in vec4 C; out vec4 o; void main(){ vec2 d = gl_PointCoord*2.-1.; float r = dot(d,d); if (r > 1.) discard; float k = (1.-r)*(1.-r)*.55 + smoothstep(.45,.2,r)*.6; o = vec4(C.rgb*C.a*k, C.a*k*.6); }`;

export interface OpeningStart { canvas: OffscreenCanvas; w: number; h: number; dpr: number; url: string; letters: Float32Array; still: boolean }
const ctx = self as unknown as { postMessage(m: string): void; onmessage: ((e: MessageEvent<OpeningStart | 'out' | 'stop'>) => void) | null; close(): void; requestAnimationFrame?: (f: (t: number) => void) => number };
let run = true, outAt = 0;
const ease = (x: number) => { const v = Math.min(1, Math.max(0, x)); return v * v * v * (v * (v * 6 - 15) + 10); };
/** One heartbeat: the squeeze, and the smaller second movement. */
const pulse = (x: number) => { const p = ((x % 0.95) + 0.95) % 0.95; return Math.exp(-(((p - 0.13) / 0.07) ** 2)) + 0.4 * Math.exp(-(((p - 0.34) / 0.08) ** 2)); };
/** The strong beat that lets the blood cells go (seconds). */
const GO = 1.75;

async function start(d: OpeningStart) {
  const gl = d.canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: true, powerPreference: 'high-performance' }); if (!gl) throw new Error('no webgl2');
  const res = await fetch(d.url, { priority: 'high' } as RequestInit); if (!res.ok || !res.body) throw new Error(`heart ${res.status}`);
  const buf = await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(), [nv, ni] = new Uint32Array(buf, 0, 2);
  d.canvas.width = Math.round(d.w * d.dpr); d.canvas.height = Math.round(d.h * d.dpr);
  const prog = (vs: string, fs: string) => { const p = gl.createProgram()!; for (const [ty, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) { const s = gl.createShader(ty)!; gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader'); gl.attachShader(p, s); } gl.linkProgram(p); return p; };
  const heart = prog(HV, HF), cells = prog(PV, PF);
  const ST = 12, body = 8, vb = gl.createBuffer(); const va = gl.createVertexArray(); gl.bindVertexArray(va); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(buf, body, nv * ST), gl.STATIC_DRAW);
  const at = (p: WebGLProgram, n: string, c: number, ty: number, norm: boolean, st: number, off: number) => { const l = gl.getAttribLocation(p, n); if (l < 0) return; gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, c, ty, norm, st, off); };
  at(heart, 'p', 3, gl.UNSIGNED_SHORT, true, ST, 0); at(heart, 'k', 2, gl.UNSIGNED_BYTE, false, ST, 6); at(heart, 'n', 3, gl.BYTE, true, ST, 8); at(heart, 'ao', 1, gl.UNSIGNED_BYTE, true, ST, 11);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint8Array(buf, body + nv * ST, ni * 2), gl.STATIC_DRAW);
  // the blood cells: each starts at a point of the heart's surface and has a place in a letter
  const n = d.still ? 0 : d.letters.length / 2, P = new Float32Array(n * 11), pos = new Uint16Array(buf.slice(body, body + nv * ST)), nor = new Int8Array(pos.buffer);
  for (let i = 0; i < n; i++) { const v = Math.floor(Math.random() * nv), o = i * 11; for (let k = 0; k < 3; k++) { P[o + k] = pos[v * 6 + k] / 65535; P[o + 3 + k] = nor[v * 12 + 8 + k] / 127; P[o + 8 + k] = Math.random(); } P[o + 6] = d.letters[i * 2]; P[o + 7] = d.letters[i * 2 + 1]; }
  const vc = gl.createVertexArray(); gl.bindVertexArray(vc); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, P, gl.STATIC_DRAW);
  at(cells, 's', 3, gl.FLOAT, false, 44, 0); at(cells, 'sn', 3, gl.FLOAT, false, 44, 12); at(cells, 'g', 2, gl.FLOAT, false, 44, 24); at(cells, 'r', 3, gl.FLOAT, false, 44, 32);
  const U = (p: WebGLProgram) => { const c = new Map<string, WebGLUniformLocation | null>(); return (k: string, ...v: number[]) => { if (!c.has(k)) c.set(k, gl.getUniformLocation(p, k)); const l = c.get(k)!; if (v.length === 2) gl.uniform2f(l, v[0], v[1]); else gl.uniform1f(l, v[0]); }; };
  const uh = U(heart), uc = U(cells), narrow = d.w < 900, S0 = Math.min(d.h * 0.62, d.w * 0.92);
  gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.clearColor(0, 0, 0, 0); gl.viewport(0, 0, d.canvas.width, d.canvas.height);
  const next = (f: (t: number) => void) => (ctx.requestAnimationFrame ? ctx.requestAnimationFrame(f) : void setTimeout(() => f(performance.now()), 16));
  let t0 = -1;
  const draw = () => {
    if (!run) { gl.getExtension('WEBGL_lose_context')?.loseContext(); ctx.close(); return; }
    const now = performance.now(); if (t0 < 0) { t0 = now; ctx.postMessage('ready'); }
    const t = d.still ? 4 : (now - t0) / 1000, back = outAt ? (now - outAt) / 1000 : 0, m = ease(back / 1.2), big = d.still ? 0 : Math.exp(-(((t - GO) / 0.13) ** 2));
    const beat = d.still ? 0 : Math.min(1.7, pulse(t - GO + 0.13) * 0.75 + big * 0.9), yaw = -1.5 * (1 - ease(t / 2.4)) - 0.05 + 0.16 * Math.sin((t - 2.4) * 0.6) * ease((t - 1.8) / 1.5);
    // to the live heart's place (app/LandingCamera.tsx: ACTS)
    const cx = d.w * (0.5 + (narrow ? 0 : -0.235) * m), cy = d.h * (0.4 + (narrow ? -0.1 : 0.115) * m), size = S0 * (1 + (narrow ? -0.08 : -0.14) * m) * (0.9 + 0.1 * ease(t / 2));
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    for (const [p, u] of [[heart, uh], [cells, uc]] as const) { gl.useProgram(p); u('view', d.w, d.h); u('center', cx, cy); u('t', t); u('size', size); u('yaw', yaw); u('beat', beat); }
    gl.useProgram(heart); uh('power', ease(t / 1.5)); uh('flash', Math.max(big * 0.55, 0.5 * Math.exp(-(((back - 0.85) / 0.2) ** 2)) * (outAt ? 1 : 0)));
    gl.disable(gl.BLEND); gl.depthMask(true); gl.bindVertexArray(va); gl.drawElements(gl.TRIANGLES, ni, gl.UNSIGNED_SHORT, 0);
    if (n && t > GO && (t < GO + 2.7 || outAt) && back < 1.2) { gl.useProgram(cells); uc('go', outAt ? Math.max(t - GO, 2.3) : t - GO); uc('back', back); uc('dpr', d.dpr); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.bindVertexArray(vc); gl.drawArrays(gl.POINTS, 0, n); }
    if (!d.still || outAt) next(draw);
  };
  next(draw);
}
ctx.onmessage = (e) => {
  if (e.data === 'stop') { run = false; return; }
  if (e.data === 'out') { outAt = performance.now(); return; }
  start(e.data).catch((x) => { console.warn('opening:', String(x)); ctx.postMessage('failed'); });
};
export {};
