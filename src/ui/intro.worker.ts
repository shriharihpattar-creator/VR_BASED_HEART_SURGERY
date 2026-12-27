// Draws the opening's glass heart on its own thread, so it stays smooth while the page behind it loads. The picture is
// lit as a physically based surface (GGX highlights, Fresnel, roughness, a clear coat, studio reflections) from a map of
// its relief: a light travels over it and it turns a little.
const VS = `#version 300 es
in vec2 p; out vec2 u; void main(){ u = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }`;
const FS = `#version 300 es
precision highp float; in vec2 u; out vec4 o; uniform sampler2D A, S; uniform float t, px;
const float PI = 3.14159265;
float D(float nh, float a){ float a2 = a*a, d = nh*nh*(a2-1.)+1.; return a2/(PI*d*d); }
float V(float nl, float nv, float a){ float k = a*.5; return .25/((nl*(1.-k)+k)*(nv*(1.-k)+k)); }
// a dark studio: a tall softbox left, a strip right, a faint red floor
vec3 studio(vec3 r, float ro){ float b = .04 + ro*.35; float box1 = smoothstep(.34+b, .34-b, abs(r.x+.62)) * smoothstep(-.35-b, .25, r.y);
  float box2 = smoothstep(.1+b, .1-b, abs(r.x-.78)); return vec3(1.,.96,.92)*box1*1.5 + vec3(1.,.72,.62)*box2*1.1 + vec3(.5,.05,.07)*smoothstep(.1,-.9,r.y) + .035; }
vec4 heart(vec2 q, vec3 L, vec2 tilt, float power){
  q = (q - .5) * 1.04 + .5;                                         // a margin round the picture
  if (q.x < 0. || q.x > 1. || q.y < 0. || q.y > 1.) return vec4(0.);
  float he = texture(S, q).b; vec2 q2 = clamp(q - tilt * (he - .45), vec2(.002), vec2(.998));  // the relief shifts as it turns
  vec4 c = texture(A, q2); vec3 s = texture(S, q2).rgb; if (c.a < .004) return vec4(0.);
  vec3 b = pow(c.rgb, vec3(2.2)); vec2 nn = s.rg*2.-1.004; nn.y = -nn.y; vec3 N = normalize(vec3(nn + tilt*vec2(3.,-3.), max(.18, sqrt(max(0., 1.-dot(nn,nn))))));
  float lum = dot(b, vec3(.3,.59,.11)), metal = .62, ro = mix(.26, .17, smoothstep(.0,.25,lum)); float a = ro*ro;
  vec3 W = vec3(0,0,1), P = vec3((q-.5)*2., he*.5), l = L - P; float dist = length(l); l /= dist; vec3 H = normalize(l + W);
  float nl = max(dot(N,l),0.), nv = max(dot(N,W),.05), nh = max(dot(N,H),0.), vh = max(dot(W,H),0.); vec3 F0 = mix(vec3(.045), b*1.6, metal), F = F0 + (1.-F0)*pow(1.-vh,5.);
  float att = power * 3.1 / (dist*dist+.35); vec3 lc = vec3(1.,.95,.9);
  vec3 Fv = F0 + (max(vec3(1.-ro), F0)-F0)*pow(1.-nv,5.);
  vec3 col = b * (1.-metal*.5) * (.42*min(power,1.) + nl*att*lc*.62) + D(nh,a)*V(nl,nv,a)*F*nl*att*lc;
  vec3 R = reflect(-W, N); col += studio(R, ro)*Fv*min(power,1.)*.75;
  float cc = .04 + .96*pow(1.-nv,5.); col += studio(R,.04)*cc*.55*min(power,1.) + D(nh,.012)*V(nl,nv,.05)*.05*nl*att;             // the wet coat
  col += vec3(1.,.09,.12)*pow(1.-nv,2.6)*.55*min(power,1.);                                                                        // red rim
  return vec4(col, c.a);
}
void main(){
  float up = smoothstep(.0, 1.5, t);
  float sw = t*1.15 - 1.9; vec3 L = vec3(sin(sw)*1.35, .55 + .35*cos(sw*.8), 1.15); vec2 tilt = vec2(sin(t*.9-.6), .5*sin(t*.7))*.028;
  vec4 a = heart(u, L, tilt, up); float al = a.a; vec3 c = a.rgb*a.a;
  c = c*(2.51*c+.03)/(c*(2.43*c+.59)+.14); c = pow(clamp(c,0.,1.), vec3(1./2.2)); al *= smoothstep(0.,.35,t); o = vec4(min(c, vec3(1.))*smoothstep(0.,.35,t), al);
}`;
interface Start { canvas: OffscreenCanvas; size: number; urls: [string, string]; still: boolean }
const ctx = self as unknown as { postMessage(m: string): void; onmessage: ((e: MessageEvent<Start | 'stop'>) => void) | null; close(): void; requestAnimationFrame?: (f: (t: number) => void) => number };
let run = true;
async function start(d: Start) {
  const gl = d.canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'low-power' }); if (!gl) throw new Error('no webgl2');
  const pics = await Promise.all(d.urls.map(async (u) => createImageBitmap(await (await fetch(u)).blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none', imageOrientation: 'flipY' })));
  d.canvas.width = d.canvas.height = d.size;
  const pr = gl.createProgram()!; for (const [ty, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]] as const) { const s = gl.createShader(ty)!; gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader'); gl.attachShader(pr, s); }
  gl.linkProgram(pr); gl.useProgram(pr); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(gl.getAttribLocation(pr, 'p')); gl.vertexAttribPointer(gl.getAttribLocation(pr, 'p'), 2, gl.FLOAT, false, 0, 0);
  pics.forEach((im, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, w, gl.CLAMP_TO_EDGE); gl.uniform1i(gl.getUniformLocation(pr, i ? 'S' : 'A'), i); im.close(); });
  gl.viewport(0, 0, d.size, d.size); const T = gl.getUniformLocation(pr, 't'); let t0 = -1;
  const next = (f: (t: number) => void) => (ctx.requestAnimationFrame ? ctx.requestAnimationFrame(f) : void setTimeout(() => f(performance.now()), 16));
  const draw = (now: number) => {
    if (!run) { gl.getExtension('WEBGL_lose_context')?.loseContext(); ctx.close(); return; }
    if (t0 < 0) { t0 = now; ctx.postMessage('ready'); }
    gl.uniform1f(T, d.still ? 3.2 : (now - t0) / 1000); gl.drawArrays(gl.TRIANGLES, 0, 3); if (!d.still) next(draw);
  };
  next(draw);
}
ctx.onmessage = (e) => { if (e.data === 'stop') { run = false; return; } start(e.data).catch((x) => { console.warn('opening:', String(x)); ctx.postMessage('failed'); }); };
export {};
