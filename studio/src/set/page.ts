// The filmed page, the surface behind it and their floor, drawn with WebGL: flat sheets, the farther ones first, so there is
// no depth buffer and no 3D library. The film's own canvas has its own context, and textures can't be shared, so the frames
// and the picture behind the page are loaded again here.
import { lies } from "../../../engine/background.js";
import type { Rig, Shot, Vec } from "../../../engine/film.js";
import { fillTexture, readFrame } from "../../../engine/frames.js";
import { backdrop, light, lightOf, shadow } from "../../../engine/surface.js";
import { FILES } from "../store";
import { dot, go, smooth, type Look } from "./space";

const KEPT = 32;    // half-size frames, about 7 MB each on the GPU; only one frame is held at the proxies' full size
const AT_ONCE = 4;  // frames on their way; any more would only wait in line
const FAR = 0.6;    // how far the surface goes, as a share of the floor
const LARGEST = 2048;   // px: the picture behind the page

const vert = /* glsl */ `#version 300 es
  in vec2 at;
  uniform vec3 uMid, uAcross, uAlong;   // the sheet: its middle and half its sides
  uniform vec3 uEye, uRight, uUp, uBack;
  uniform vec2 uLens;
  out vec3 P;
  void main() {
    P = uMid + at.x * uAcross + at.y * uAlong;
    vec3 d = P - uEye;
    float z = -dot(d, uBack);
    gl_Position = vec4(dot(d, uRight) * uLens.x, dot(d, uUp) * uLens.y, z - 2.0, z);   // cut 1 mm in front of the viewer
  }`;
const head = /* glsl */ `#version 300 es
  precision highp float;
  in vec3 P;
  out vec4 outColor;
  uniform float uShow, uDpr;
  uniform vec3 uCamEye, uCamRight, uCamUp, uCamBack;   // the film camera
  uniform vec2 uCamHalf;
  vec3 film(vec3 p) { vec3 d = p - uCamEye; float z = -dot(d, uCamBack); return vec3(dot(d, uCamRight) / uCamHalf.x / z, dot(d, uCamUp) / uCamHalf.y / z, z); }   // -1..1 in its picture, and the depth
  float within(vec2 f) { vec2 q = (1.0 - abs(f)) / fwidth(f); return clamp(min(q.x, q.y) + 0.5, 0.0, 1.0); }
  vec3 encode(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, 1e-6), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
  uniform vec3 uTop, uOut;   // up along the page, and the way it faces
  uniform vec2 uPage;
  uniform float uMmPerPx, uCorner;
  vec3 inPage(vec3 p) { return vec3(p.x, dot(p, uTop), dot(p, uOut)); }   // mm, with the page at z = 0
  vec2 toPage(vec2 mm) { return vec2(mm.x, -mm.y) / uMmPerPx + 0.5 * uPage; }
  uniform float uSurface, uFar, uSeen;   // the surface behind the page: its z, how far it goes, and how much of it there is to see from here
  float solid(vec2 mm) { return uSeen * (1.0 - smoothstep(0.2, 1.0, length(mm) / uFar)); }
${light}
`;
const floorFrag = head + /* glsl */ `
  uniform vec3 uEye;
  uniform vec2 uCentre;
  uniform float uReach;
  float lines(vec2 p, float cell) {
    vec2 g = p / cell, w = fwidth(g), d = abs(fract(g - 0.5) - 0.5) / max(w, 1e-6);
    vec2 a = clamp(uDpr * 0.5 + 0.5 - d, 0.0, 1.0) * (1.0 - smoothstep(0.12, 0.45, w));   // too close together to tell apart: gone, not grey
    return max(a.x, a.y);
  }
  void main() {
    float away = 1.0 - smoothstep(0.0, 1.0, length(P.xz - uCentre) / uReach);
    float a = max(lines(P.xz, 100.0) * 0.055, lines(P.xz, 500.0) * 0.11) * away * away;
    vec3 eye = inPage(uEye), p = inPage(P);
    a *= 1.0 - solid(mix(eye, p, (eye.z - uSurface) / (eye.z - p.z)).xy) * smoothstep(1.5, 4.0, uSurface - p.z);   // the surface stands in front of it
    outColor = vec4(a * uShow);
  }`;
// What the lens sees past the page, with the page's shadow and the light on it, as in the film's own shaders.
const surfaceFrag = head + shadow + backdrop + /* glsl */ `
  uniform vec3 uCenter, uEdge;
  uniform float uVignette, uFloor, uBright;
  uniform bool uPictured, uWhole;
  uniform sampler2D uMap;
  uniform vec2 uBackMm, uMiddle;
  void main() {
    vec3 p = inPage(P), eye = inPage(uCamEye), f = film(P);
    vec2 pg = toPage(p.xy);
    float r = f.z > 0.0 ? min(1.0, length(f.xy * uCamHalf) / length(uCamHalf)) : 1.0, dark;   // 0 in the middle of the picture, 1 in its corners and past them
    vec3 c = mix(uCenter, uEdge, smoothstep(0.0, 1.0, r));
    if (uPictured) {
      vec3 way = normalize(p - eye);
      float far = uWhole ? 0.0 : past(way);
      vec2 on = far > 0.0 ? curved(eye.xy, way, eye.z - uSurface, far) : p.xy, uv = vec2(on.x, -on.y) / uBackMm + 0.5 + uMiddle;
      vec4 t = texture(uMap, uv);
      c = uWhole && max(abs(uv.x - 0.5), abs(uv.y - 0.5)) > 0.5 ? uEdge : t.rgb * t.a * uBright;
      dark = shade(pg, -uSurface);
    } else dark = uOpacity * blurredBox(pg - 0.5 * uPage - uOffset, 0.5 * uPage, uCorner, uSigma);
    c = mix(c, uColor, dark) * lit(p.xy) * (1.0 - uVignette * r * r);
    c = encode(clamp(c, 0.0, 1.0));
    c /= 1.0 + 1.9 * max(c.r, max(c.g, c.b)) * (f.z > 0.0 ? 1.0 - within(f.xy) : 1.0);   // what the lens leaves out steps back here too: light colours by as much as the page, dark ones hardly
    float a = solid(p.xy) * clamp((P.y - uFloor) / max(fwidth(P.y), 1e-3) + 0.5, 0.0, 1.0);   // down to the floor
    outColor = vec4(c, 1.0) * a * uShow;
  }`;
const pageFrag = head + /* glsl */ `
  uniform sampler2D uMap;
  uniform float uBlur, uFocus;
  uniform bool uBehind, uLoaded;
  uniform vec3 uAccent;
  void main() {
    vec2 mm = inPage(P).xy, pg = toPage(mm), q = abs(pg - 0.5 * uPage) - 0.5 * uPage + uCorner;
    float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - uCorner, px = length(vec2(length(dFdx(pg)), length(dFdy(pg)))) * 0.70710678;
    float a = clamp(0.5 - d / px, 0.0, 1.0);
    vec3 c = vec3(0.075), f = film(P);
    if (!uBehind) {
      float framed = within(f.xy);
      if (uLoaded) c = encode(texture(uMap, pg / uPage, -0.5).rgb * max(lit(mm), 0.2 * (1.0 - framed)));   // outside the frame never so dark that nothing can be found there
      c *= mix(0.3, 0.86, framed);   // what the lens leaves out steps back
      // The slice that looks sharp: the same limit as when P dims the rest in the lens view.
      float b = uBlur * abs(f.z - uFocus) / f.z, edge = 1.0 - smoothstep(0.35, 1.0, abs(b - 1.0) / max(fwidth(b), 1e-6) / uDpr);
      c = mix(c, uAccent, max(0.34 * (1.0 - smoothstep(0.2, 1.0, b)), 0.5 * edge));
    }
    c += 0.12 * (1.0 - smoothstep(0.5, 1.0, abs(d / px + uDpr * 0.5) / uDpr));   // a hairline round the edge, so a dark page still stands out
    outColor = vec4(c, 1.0) * a * uShow;
  }`;
// The picture through the lens, laid on the page's plane where the lens sees it. From the lens it looks like the
// lens view itself, which is how the one view turns into the other.
const lensFrag = head + /* glsl */ `
  uniform sampler2D uMap;
  void main() { vec2 f = film(P).xy; outColor = vec4(texture(uMap, f * 0.5 + 0.5).rgb, 1.0) * within(f) * uShow; }`;

export type Scene = {
  look: Look; dpr: number; shot: Shot; rig: Rig; frame: number; wantFull: boolean; accent: Vec;
  up: Vec; out: Vec; floor: number; centre: [number, number]; reach: number;   // up, out: along the page, and the way it faces
  surface: number; // mm: where it lies, in front of the page and so below 0
  picture: string | null;   // what is on it, if not the shot's colours, and another word for it whenever the file has changed
  show: number;    // 0..1: the floor, the surface and the page
  lens: number;    // 0..1: the picture through the lens, over them
};
const linear = (hex: string) => [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
type Kept = { tex: WebGLTexture; dir: string; frame: number };   // dir: the plate it is a frame of

export function createPage(canvas: HTMLCanvasElement, arrived: () => void) {
  const gl = canvas.getContext("webgl2", { alpha: true, antialias: false, depth: false, stencil: false, powerPreference: "high-performance" });
  if (!gl) throw new Error("WebGL 2 is not available");
  const small = new Map<string, Kept>(), loading = new Set<string>();   // newest last
  let round = 0, full: Kept | null = null, lens: WebGLTexture | null = null, wanted = { id: "", full: false }, floor: Program, surface: Program, page: Program, through: Program;
  let back: { is: string; tex: WebGLTexture; shape: number } | null = null, coming = "";   // the picture behind the page, and the one on its way

  type Program = { use: () => void; at: (name: string) => WebGLUniformLocation | null };
  function program(fragment: string): Program {
    const p = gl!.createProgram();
    for (const [type, source] of [[gl!.VERTEX_SHADER, vert], [gl!.FRAGMENT_SHADER, fragment]] as const) {
      const s = gl!.createShader(type)!;
      gl!.shaderSource(s, source); gl!.compileShader(s); gl!.attachShader(p, s);
      if (!gl!.getShaderParameter(s, gl!.COMPILE_STATUS) && !gl!.isContextLost()) throw new Error(gl!.getShaderInfoLog(s) ?? "a shader did not compile");
    }
    gl!.bindAttribLocation(p, 0, "at"); gl!.linkProgram(p);
    const places = new Map<string, WebGLUniformLocation | null>();
    return { use: () => gl!.useProgram(p), at: (name) => { if (!places.has(name)) places.set(name, gl!.getUniformLocation(p, name)); return places.get(name)!; } };
  }
  function build() {
    floor = program(floorFrag); surface = program(surfaceFrag); page = program(pageFrag); through = program(lensFrag);
    gl!.bindBuffer(gl!.ARRAY_BUFFER, gl!.createBuffer());
    gl!.bufferData(gl!.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl!.STATIC_DRAW);
    gl!.enableVertexAttribArray(0); gl!.vertexAttribPointer(0, 2, gl!.FLOAT, false, 0, 0);
    gl!.enable(gl!.BLEND); gl!.blendFunc(gl!.ONE, gl!.ONE_MINUS_SRC_ALPHA);
  }
  build();
  canvas.addEventListener("webglcontextlost", (e) => e.preventDefault());
  canvas.addEventListener("webglcontextrestored", () => { small.clear(); loading.clear(); full = lens = back = null; coming = ""; build(); arrived(); });

  // ---------- frames ----------
  const idOf = (dir: string, frame: number) => `${dir}/${frame}`, isFull = (id: string) => !!full && idOf(full.dir, full.frame) === id;
  async function load(dir: string, frame: number, asFull: boolean, width: number) {
    const own = idOf(dir, frame), id = `${own}/${asFull}`;
    if (loading.has(id) || isFull(own) || (!asFull && small.has(own)) || loading.size >= AT_ONCE) return;
    loading.add(id);
    try {
      const read = await readFrame(`${FILES}${dir}/proxy/f${String(frame).padStart(5, "0")}.png`, asFull ? undefined : width);
      if (asFull && (!wanted.full || isFull(wanted.id))) return;   // it plays by now, or a later one got here first
      const tex = gl!.createTexture()!, kept = { tex, dir, frame };
      gl!.bindTexture(gl!.TEXTURE_2D, tex);
      fillTexture(gl!, read);
      if (asFull) { if (full) gl!.deleteTexture(full.tex); full = kept; }
      else {
        small.set(own, kept);
        for (const [old, k] of small) { if (small.size <= KEPT) break; gl!.deleteTexture(k.tex); small.delete(old); }
      }
      if (own === wanted.id || (!isFull(wanted.id) && (wanted.full || !small.has(wanted.id)))) arrived();   // it can change what is on screen, and what is still wanted can be asked for again
    } catch (e) { console.error(e); }
    finally { loading.delete(id); }
  }
  async function loadBack(name: string, is: string) {
    if (back?.is === is || coming === is) return;
    coming = is;
    try {
      const whole = await createImageBitmap(await (await fetch(`${FILES}background/${encodeURIComponent(name)}`)).blob(), { premultiplyAlpha: "none" }), { width, height } = whole, k = Math.min(1, LARGEST / Math.max(width, height));
      const small = await createImageBitmap(whole, { premultiplyAlpha: "none", resizeWidth: Math.round(width * k), resizeHeight: Math.round(height * k), resizeQuality: "high" });
      if (coming !== is) return;   // another one was asked for meanwhile
      if (back) gl!.deleteTexture(back.tex);
      back = { is, tex: gl!.createTexture()!, shape: width / height };
      gl!.bindTexture(gl!.TEXTURE_2D, back.tex);
      gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.SRGB8_ALPHA8, gl!.RGBA, gl!.UNSIGNED_BYTE, small); gl!.generateMipmap(gl!.TEXTURE_2D);
      gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_S, gl!.MIRRORED_REPEAT); gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_T, gl!.MIRRORED_REPEAT);
      arrived();
    } catch (e) { console.error(e); }
    finally { if (coming === is) coming = ""; }
  }
  // The frame itself if it is here, else the nearest one before it.
  function best(dir: string, frame: number): Kept | null {
    const own = idOf(dir, frame);
    if (isFull(own)) return full;
    const hit = small.get(own);
    if (hit) { small.delete(own); small.set(own, hit); return hit; }
    const all = [...small.values(), ...(full ? [full] : [])].filter((k) => k.dir === dir).sort((a, b) => a.frame - b.frame);
    return all.findLast((k) => k.frame <= frame) ?? all[0] ?? null;
  }

  // ---------- drawing ----------
  function give(p: Program, values: Record<string, number | readonly number[]>) {
    for (const [name, v] of Object.entries(values)) {
      const at = p.at(name);
      if (typeof v === "number") gl!.uniform1f(at, v); else if (v.length === 2) gl!.uniform2fv(at, v); else gl!.uniform3fv(at, v);
    }
  }
  function sheet(p: Program, s: Scene, middle: Vec, across: Vec, along: Vec, show: number) {
    const { look: l, rig: r, shot: { plate: { page, widthMm, cornerPx } } } = s, { falloff, deep } = lightOf(s.shot), mm = widthMm / page[0], [x, y] = r.pose.light!.at, eye = dot(l.eye, s.out) - s.surface;
    p.use();
    give(p, { uMid: middle, uAcross: across, uAlong: along, uEye: l.eye, uRight: l.right, uUp: l.up, uBack: l.back, uLens: [l.focal * 2 / l.w, l.focal * 2 / l.h],
      uCamEye: r.eye, uCamRight: r.right, uCamUp: r.up, uCamBack: r.back, uCamHalf: r.half, uShow: show, uDpr: s.dpr,
      uTop: s.up, uOut: s.out, uPage: page, uMmPerPx: mm, uCorner: cornerPx, uSurface: s.surface, uFar: s.reach * FAR, uSeen: smooth(0.02, 0.12, eye / Math.hypot(...l.eye)),   // edge on it goes, and from behind the page would be behind it
      uLight: [(x - page[0] / 2) * mm, (page[1] / 2 - y) * mm], uFalloff: falloff, uDeep: deep });
  }
  const fill = () => gl!.drawArrays(gl!.TRIANGLE_STRIP, 0, 4);

  function draw(s: Scene) {
    if (gl!.isContextLost()) return;
    const { dir, page: size, widthMm, shadow } = s.shot.plate, { field, look } = s.shot, [w, h] = size.map((v) => v * widthMm / size[0] / 2), up = (by: number): Vec => go([0, 0, 0], s.up, by);
    wanted = { id: idOf(dir, s.frame), full: s.wantFull };
    load(dir, s.frame, s.wantFull, size[0]);
    if (s.picture) loadBack(field.image!, s.picture);
    gl!.viewport(0, 0, canvas.width, canvas.height);
    gl!.clearColor(0, 0, 0, 0); gl!.clear(gl!.COLOR_BUFFER_BIT);
    if (s.show > 0) {
      const far = s.reach * FAR, colours = [field.center, field.edge, shadow.color].map(linear), [centre, edge, dark] = colours, pictured = s.picture ? back : null;
      sheet(surface, s, go([0, 0, 0], s.out, s.surface), [far, 0, 0], up(far), s.show);
      give(surface, { uFloor: s.floor, uCenter: centre, uEdge: edge, uVignette: look.vignette, uOffset: shadow.offsetPx, uSigma: Math.max(shadow.sigmaPx, 0.01), uOpacity: shadow.opacity,
        uColor: s.picture ? dark : dark.map((v, i) => Math.min(v, Math.max(centre[i], edge[i]))), uPictured: pictured ? 1 : 0 });   // never lighter than the background at its lightest
      if (pictured) { const { mm, middle, whole, bright } = lies(s.shot, pictured.shape); give(surface, { uBackMm: mm, uMiddle: middle, uWhole: whole ? 1 : 0, uBright: bright }); }
      gl!.bindTexture(gl!.TEXTURE_2D, pictured?.tex ?? null);
      fill();
      sheet(floor, s, [s.centre[0], s.floor, s.centre[1]], [s.reach, 0, 0], [0, 0, s.reach], s.show);
      give(floor, { uCentre: s.centre, uReach: s.reach });
      gl!.blendFuncSeparate(gl!.ONE_MINUS_DST_COLOR, gl!.ONE_MINUS_SRC_COLOR, gl!.ONE, gl!.ONE_MINUS_SRC_ALPHA);   // light lines on a dark surface, dark ones on a light one
      fill();
      gl!.blendFunc(gl!.ONE, gl!.ONE_MINUS_SRC_ALPHA);
      const kept = best(dir, s.frame);
      sheet(page, s, [0, 0, 0], [w * 1.1, 0, 0], up(h * 1.1), s.show);   // a margin, so the soft edge is never cut
      gl!.bindTexture(gl!.TEXTURE_2D, kept?.tex ?? null);
      give(page, { uBlur: s.rig.blur, uFocus: s.rig.focusDist, uAccent: s.accent, uBehind: dot(s.look.eye, s.out) < 0 ? 1 : 0, uLoaded: kept ? 1 : 0 });
      fill();
    }
    if (s.lens > 0 && lens) {
      const xs = s.rig.corners.map((c) => c[0]), ys = s.rig.corners.map((c) => dot(c, s.up)), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      sheet(through, s, go([(x0 + x1) / 2, 0, 0], s.up, (y0 + y1) / 2), [(x1 - x0) / 2 + 2, 0, 0], up((y1 - y0) / 2 + 2), s.lens);
      gl!.bindTexture(gl!.TEXTURE_2D, lens);
      fill();
    }
  }

  // Get every frame ready, one at a time, so that playing starts smoothly.
  async function warm(dir: string, frames: number[], width: number) {
    const mine = ++round;
    for (const frame of frames.slice(0, KEPT)) { if (mine !== round) return; await load(dir, frame, false, width); }
  }

  return {
    draw, warm,
    // Get a frame ready ahead of need, at the small size.
    ahead: (dir: string, frame: number, width: number) => load(dir, frame, false, width),
    // Take a copy of the picture through the lens as it is now.
    takeLens(from: HTMLCanvasElement) {
      lens ??= gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, lens);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, from);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    },
    // Out of sight: let go of everything but the frame it will open with.
    rest() {
      round++;
      const keep = full ?? [...small.values()].at(-1);
      for (const [own, k] of small) if (k !== keep) { gl.deleteTexture(k.tex); small.delete(own); }
      if (lens) { gl.deleteTexture(lens); lens = null; }
      if (back) { gl.deleteTexture(back.tex); back = null; }
    },
    // The page was filmed again: the frames held are of the page as it was.
    forget() { round++; for (const k of [...small.values(), ...(full ? [full] : [])]) gl.deleteTexture(k.tex); small.clear(); full = null; },
    held: () => small.size + (full ? 1 : 0) + (lens ? 1 : 0),
  };
}
