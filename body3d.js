// Drehbares Anatomie-Modell. Reines WebGL2, keine Bibliothek.
const STRIDE = 16, SCALE = 18;
const VS = `#version 300 es
layout(location=0) in vec3 pos; layout(location=1) in vec2 fibre; layout(location=2) in vec3 nor; layout(location=4) in float occ; layout(location=3) in uint part;
uniform mat4 proj; uniform mat3 rot; uniform vec3 shift; uniform float side; uniform sampler2D palette;
out vec3 vN, vP; out vec2 vF; out float vA; flat out vec4 vC;
void main() {
  vec3 p = pos / ${SCALE}.0, n = nor; p.x *= side; n.x *= side;
  vN = rot * n; vP = rot * p + shift; vF = fibre / 60.0; vA = occ;
  vC = texelFetch(palette, ivec2(int(part), 0), 0);
  gl_Position = proj * vec4(vP, 1.0);
}`;
const FS = `#version 300 es
precision highp float;
in vec3 vN, vP; in vec2 vF; in float vA; flat in vec4 vC; out vec4 color;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y); }
void main() {
  // Alpha der Palette: 1 = Muskel mit Fasern, 0.5 = Knochen, 0.75 = hervorgehoben
  float muscle = step(0.6, vC.a), glow = step(0.7, vC.a) * step(vC.a, 0.8);
  vec3 base = vC.rgb * vC.rgb;
  float detail = 1.0 - smoothstep(0.25, 0.9, length(fwidth(vF)));
  float h = (noise(vF * 0.62) * 0.62 + noise(vF * 1.5 + 7.0) * 0.38) * muscle;
  vec3 dx = dFdx(vP), dy = dFdy(vP), n = normalize(vN);
  vec3 r1 = cross(dy, n), r2 = cross(n, dx); float det = dot(dx, r1);
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
  n = normalize(abs(det) * n - g * 1.5 * detail);
  vec3 v = normalize(-vP);
  float ao = pow(vA, 1.25);
  vec3 key = normalize(vec3(-0.55, 0.62, 0.72)), rim = normalize(vec3(0.85, 0.25, -0.45)), fill = normalize(vec3(0.7, -0.1, 0.6));
  float k = max((dot(n, key) + 0.25) / 1.25, 0.0);
  vec3 c = base * (vec3(1.62, 1.50, 1.40) * k * k * mix(0.2, 1.0, ao) + vec3(0.20, 0.16, 0.13) * ao + vec3(0.36, 0.25, 0.17) * max(dot(n, fill), 0.0) * ao);
  c *= mix(1.0, 0.72 + 0.5 * h, muscle * mix(0.4, 1.0, detail));
  c += base * vec3(0.5, 0.18, 0.2) * (1.0 - ao) * 0.35;
  vec3 hv = normalize(key + v);
  c += vec3(1.0, 0.95, 0.9) * pow(max(dot(n, hv), 0.0), 38.0) * mix(0.16, 0.30, muscle) * ao;
  float fr = pow(1.0 - max(dot(n, v), 0.0), 3.0);
  c += (vec3(0.62, 0.34, 0.16) * max(dot(n, rim), 0.0) * 0.55 + vec3(0.42, 0.27, 0.15) * fr * 0.7) * ao;
  c += base * glow * 0.35;
  c = c / (1.0 + 0.22 * c);
  color = vec4(pow(clamp(c, 0.0, 1.0), vec3(0.4545)), 1.0);
}`;

// Das Modell kennt sieben Gruppen. Schultern, Arme, Waden und seitlicher Rumpf stecken einzeln benannt unter „muscle“.
const GROUPS = [[/deltoid/, 'shoulders'], [/triceps brachii|anconeus/, 'triceps'], [/biceps brachii|brachialis|coracobrachialis/, 'biceps'], [/gastrocnemius|soleus/, 'calves'], [/oblique/, 'core']];
const regroup = (part) => (part.group === 'muscle' ? { ...part, group: GROUPS.find(([re]) => re.test(part.name))?.[1] ?? 'muscle' } : part);

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

export async function loadModel(base = '') {
  const [bin, parts] = await Promise.all([fetch(`${base}body.bin`).then((r) => { if (!r.ok) throw Error('Modell fehlt'); return r.arrayBuffer(); }),
    fetch(`${base}body.json`).then((r) => { if (!r.ok) throw Error('Modell fehlt'); return r.json(); })]);
  return { bin, parts: parts.map(regroup) };
}

// paint(part) liefert [Farbe, Art]; Art: 'bone', 'muscle' oder 'glow'
export function createBody(canvas, { bin, parts }) {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: false });
  if (!gl) return null;
  const shader = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const program = gl.createProgram();
  gl.attachShader(program, shader(gl.VERTEX_SHADER, VS)); gl.attachShader(program, shader(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error([...gl.getAttachedShaders(program)].map((s) => gl.getShaderInfoLog(s)).join('') || 'Shader');
  gl.useProgram(program);
  const count = parts.reduce((sum, p) => sum + p.count, 0), vertexBytes = bin.byteLength - count * 4;
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(bin, 0, vertexBytes), gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint8Array(bin, vertexBytes), gl.STATIC_DRAW);
  [0, 1, 2, 3, 4].forEach((i) => gl.enableVertexAttribArray(i));
  gl.vertexAttribPointer(0, 3, gl.SHORT, false, STRIDE, 0); gl.vertexAttribPointer(1, 2, gl.SHORT, false, STRIDE, 6);
  gl.vertexAttribPointer(2, 3, gl.BYTE, true, STRIDE, 10); gl.vertexAttribPointer(4, 1, gl.UNSIGNED_BYTE, true, STRIDE, 13);
  gl.vertexAttribIPointer(3, 1, gl.UNSIGNED_SHORT, STRIDE, 14);
  const mirrored = parts.reduce((sum, p) => sum + (p.mirror ? p.count : 0), 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
  gl.enable(gl.DEPTH_TEST);
  const u = Object.fromEntries(['proj', 'rot', 'shift', 'side'].map((n) => [n, gl.getUniformLocation(program, n)]));
  return {
    parts,
    paint(fn) {
      const px = new Uint8Array(parts.length * 4);
      parts.forEach((p, i) => { const [c, kind] = fn(p); px.set([...hex(c), { bone: 128, muscle: 255, glow: 191 }[kind]], i * 4); });
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, parts.length, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
    },
    // center: Höhe der Bildmitte in mm ab Modellmitte, height: sichtbare Höhe in mm
    draw({ yaw = 0, pitch = 0, center = 0, height = 1760, x = 0 }) {
      const { width: w, height: hpx } = canvas, a = w / hpx, dist = 4200, f = dist / (height / 2), near = 2500, far = 6000;
      gl.viewport(0, 0, w, hpx); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniformMatrix4fv(u.proj, false, [f / a, 0, 0, 0, 0, f, 0, 0, 0, 0, -(far + near) / (far - near), -1, 0, 0, -2 * far * near / (far - near), 0]);
      const c = Math.cos(yaw), s = Math.sin(yaw), d = Math.cos(pitch), e = Math.sin(pitch);
      gl.uniformMatrix3fv(u.rot, false, [c, s * e, -s * d, 0, d, e, s, -c * e, c * d]);
      gl.uniform3f(u.shift, x, -center, -dist);
      gl.uniform1f(u.side, 1); gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, 0);
      gl.uniform1f(u.side, -1); gl.drawElements(gl.TRIANGLES, mirrored, gl.UNSIGNED_INT, 0);
    },
  };
}
