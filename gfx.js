// The graphics test. It runs only when he starts it. The caller saves the
// phase before each part, so if the page freezes or dies there, that is what
// the next start reports.

const VS = '#version 300 es\nin vec2 p;out vec2 v;void main(){v=p;gl_Position=vec4(p,0.,1.);}';
// A small but real shader. The seed changes the text so no saved copy is used.
const FS = (seed) => `#version 300 es
precision highp float;in vec2 v;out vec4 o;uniform float t;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7+${seed})))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<4;i++){s+=a*n(p);p=p*2.03+vec2(1.7,9.2);a*=.5;}return s;}
void main(){float r=length(v);float a=atan(v.y,v.x);float f=fbm(v*3.+vec2(t,-t));float ring=smoothstep(.09,.0,abs(r-.62-.12*f+.02*sin(a*5.+t)));
vec3 c=mix(vec3(1.,.72,.35),vec3(.45,.8,1.),.5+.5*sin(a+t));o=vec4(c*ring*(.5+f),1.);}`;

const frame = () => new Promise((ok) => { const t = setTimeout(ok, 400); requestAnimationFrame((x) => { clearTimeout(t); ok(x); }); });

function open(canvas) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false });
  if (!gl) return null;
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const name = String((info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) || gl.getParameter(gl.RENDERER) || '');
  return { gl, name: name.slice(0, 60), parallel: !!gl.getExtension('KHR_parallel_shader_compile'), software: /swiftshader|llvmpipe|software/i.test(name) };
}

// save(patch) must resolve once the patch is stored.
export async function runGfx(canvas, save) {
  await save({ st: 'open' });
  const g = open(canvas);
  if (!g) { await save({ st: 'failed', why: 'No WebGL2', webgl: false }); return; }
  const { gl } = g;
  try {
    let frames = 0, t0 = performance.now();                        // the display's own pace, with nothing drawn
    while (performance.now() - t0 < 700) { await frame(); frames++; }
    const plain = Math.round(frames * 1000 / (performance.now() - t0));
    await save({ st: 'compile', webgl: true, parallel: g.parallel, software: g.software, name: g.name, plain });
    await frame();
    const c0 = performance.now();
    const prog = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS(Math.random().toFixed(6))]]) {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(prog, s);
    }
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.isContextLost() ? 'Graphics stopped' : 'Shader refused');
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const ut = gl.getUniformLocation(prog, 't'), px = new Uint8Array(4);
    const draw = (t) => { gl.viewport(0, 0, canvas.width, canvas.height); gl.uniform1f(ut, t); gl.drawArrays(gl.TRIANGLES, 0, 3); };
    draw(0); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);   // the first real use is part of the cost
    const compile = Math.max(1, Math.round(performance.now() - c0));
    await save({ st: 'draw', compile });
    let worst = 0, last = performance.now(); frames = 0; t0 = last;
    while (performance.now() - t0 < 2000) {
      if (document.hidden) throw new Error('Interrupted');
      draw((performance.now() - t0) / 1000); await frame();
      const now = performance.now(); worst = Math.max(worst, now - last); last = now; frames++;
    }
    const fps = Math.round(frames * 1000 / (performance.now() - t0));
    const d0 = performance.now();
    for (let i = 0; i < 10; i++) { draw(i); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); }
    if (gl.isContextLost()) throw new Error('Graphics stopped');
    await save({ st: 'done', fps, worst: Math.round(worst), draw: Math.round((performance.now() - d0) / 10 * 10) / 10 });
  } catch (e) {
    await save({ st: 'failed', why: String(e.message || 'Failed').slice(0, 40) });
  } finally { gl.getExtension('WEBGL_lose_context')?.loseContext(); }
}
