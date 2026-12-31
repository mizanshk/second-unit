// The engine: draws any moment of a shot into a canvas. A flat plate in 3D is filmed through a thin lens by
// averaging many pinhole renders in linear light, each from its own point on the aperture and time in the shutter.
// Units are millimetres, and the world is the page's: the plate lies at z = 0 facing +Z, however it leans in the room.
// Nothing here reads the clock or Math.random().
//
// Two ways to draw: draw(frame) renders one finished frame (the renderer uses it; its output never varies), and
// begin(moment) / step(n) / present() build the same picture up a few samples at a time (the studio uses these).
// Frames are counted through the whole film. Everything else asks about a moment: a scene and the seconds within it
// (scenes.js). A picture, its blur and its shutter belong to one scene, so nothing runs over a cut.
import * as THREE from "three";
import { angleOf, seen as inSight } from "./angle.js";
import { createBackground } from "./background.js";
import { cursor, cursorAt, cursorMask, cursorSize, mouseOf, SQUARE_BY, wayOf } from "./cursor.js";
import { fillTexture, readFrame } from "./frames.js";
import { poseOn, tracksOf } from "./path.js";
import { scenesOf } from "./scenes.js";
import { light, lightOf, lightSize, shadow } from "./surface.js";

const SENSOR_W = 36, NEAR = 1, FAR = 20000, GOLDEN = Math.PI * (3 - Math.sqrt(5));
const SHARP_W = SENSOR_W / 1200;   // the widest blur circle that still looks sharp, on the sensor
const PROXIES_KEPT = 32;   // of all pages together, about 28 MB each on the GPU; full plates are about 250 MB, so only one of those
const LEAD = 10;   // frames of the next scene that are fetched while this one has a second to go
const linear = (hex) => { const c = new THREE.Color(hex); return new THREE.Vector3(c.r, c.g, c.b); };   // Color converts sRGB to linear
const getJson = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(`${r.status} ${u}`); return r.json(); };

// ---------- shaders ----------
const worldVert = /* glsl */ `
  out vec3 vWorld;
  void main() { vWorld = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0); }`;

// Shared by plate and shadow, so both compute the identical plate coverage for a given ray.
const plateCommon = /* glsl */ `
  precision highp float;
  in vec3 vWorld;
  out vec4 outColor;
  uniform vec2 uPage;        // page size, px
  uniform float uMmPerPx, uCorner, uWeight;
  uniform vec3 uEye, uFwd;   // this sample’s camera
  uniform float uFocusDist, uCocScale;   // uCocScale * |z - F| / z = width to prefilter, in output px
  uniform float uMipScale;
  uniform bool uLeans;
  ${light}

  vec2 toPage(vec2 mm) { return vec2(mm.x, -mm.y) / uMmPerPx + 0.5 * uPage; }

  // Filter width in output px. In focus it is the (sharpened) pixel. Out of focus it grows to the gap between
  // neighbouring lens samples in the blur disc, so the samples join into a smooth blur, not separate copies.
  float footprint(vec3 p) {
    float z = dot(p - uEye, uFwd);
    return max(uMipScale, uCocScale * abs(z - uFocusDist) / z);
  }
  float roundedBox(vec2 p, vec2 halfSize, float r) {
    vec2 q = abs(p) - halfSize + r;
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
  }
  float coverage(vec2 pg, float foot) {
    float d = roundedBox(pg - 0.5 * uPage, 0.5 * uPage, uCorner);
    // Low over a page that lies back a pixel is many times as long on it as it is wide, so there it is measured across the edge.
    float pxPerPixel = uLeans ? max(length(vec2(dFdx(d), dFdy(d))), 1e-6) : length(vec2(length(dFdx(pg)), length(dFdy(pg)))) * 0.70710678;
    return clamp(0.5 - d / (pxPerPixel * max(foot, 1.0)), 0.0, 1.0);
  }`;

const plateFrag = plateCommon + cursor + /* glsl */ `
  uniform sampler2D uMap;
  void main() {
    vec2 pg = toPage(vWorld.xy);
    float foot = footprint(vWorld);
    float a = coverage(pg, foot);
    vec2 uv = pg / uPage;
    vec3 c = textureGrad(uMap, uv, dFdx(uv) * foot, dFdy(uv) * foot).rgb;
    if (uCursor.z > 0.0) c = withCursor(c, pg, foot);
    if (uFalloff > 0.0) c *= lit(vWorld.xy);
    outColor = vec4(c * a, a) * uWeight;
  }`;

const shadowCommon = plateCommon + shadow;
const shadowFrag = shadowCommon + /* glsl */ `
  void main() {
    // Where this same ray crosses the plate’s plane: the plate hides the shadow there, exactly.
    vec3 hit = uEye + (vWorld - uEye) * (uEye.z / (uEye.z - vWorld.z));
    float hidden = coverage(toPage(hit.xy), footprint(hit));
    float a = uOpacity * blurredBox(toPage(vWorld.xy) - 0.5 * uPage - uOffset, 0.5 * uPage, uCorner, uSigma);
    a *= 1.0 - hidden;
    outColor = vec4(uColor * a, a) * uWeight;
    if (uFalloff > 0.0) outColor.rgb *= lit(vWorld.xy);
  }`;

// Preview only: dims the page where it no longer looks sharp, so what is in focus stays lit.
const sharpFrag = plateCommon + /* glsl */ `
  uniform float uBlur;   // uBlur * |z - F| / z = diameter of the blur circle; up to 1 it still looks sharp
  void main() {
    float z = dot(vWorld - uEye, uFwd), blur = uBlur * abs(z - uFocusDist) / z;
    outColor = vec4(0.0, 0.0, 0.0, 0.62 * coverage(toPage(vWorld.xy), 1.0) * smoothstep(1.0, 3.0, blur));
  }`;

const finalFrag = /* glsl */ `
  precision highp float;
  precision highp int;
  uniform sampler2D uAcc;
  uniform vec2 uSize;
  uniform vec3 uCenter, uEdge;
  uniform float uVignette, uGrain, uScale;   // uScale: 1 / the samples in uAcc, or 1 when they are already weighted
  uniform uint uFrame;
  uniform vec3 uEye;
  uniform mat3 uRays;        // from a place in the picture, -1 to 1 both ways, to the ray through it
  uniform float uGround;     // z of the ground, mm
  ${light}
  out vec4 outColor;
  uint mixBits(uint v) { v = v * 747796405u + 2891336453u; uint w = ((v >> ((v >> 28u) + 4u)) ^ v) * 277803737u; return (w >> 22u) ^ w; }
  float unit(uint h) { return float(h >> 8u) / 16777216.0; }
  vec3 encode(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, 1e-6), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
  float bayer(uvec2 p) {   // 8x8 ordered matrix, 0..1
    uint x = p.x ^ p.y, y = p.y, v = 0u;
    for (uint i = 0u; i < 3u; i++) v |= (((x >> i) & 1u) << (5u - 2u * i)) | (((y >> i) & 1u) << (4u - 2u * i));
    return (float(v) + 0.5) / 64.0;
  }
  void main() {
    vec4 film = texelFetch(uAcc, ivec2(gl_FragCoord.xy), 0) * uScale;
    float r = length(gl_FragCoord.xy - 0.5 * uSize) / length(0.5 * uSize);   // 0 centre, 1 corner
    vec3 field = mix(uCenter, uEdge, smoothstep(0.0, 1.0, r));
    if (uFalloff > 0.0) {   // what is seen past the page is the ground it lies on; over the horizon only the light that can’t go is left
      vec3 ray = uRays * vec3(gl_FragCoord.xy / uSize * 2.0 - 1.0, 1.0);
      field *= ray.z < -1e-5 ? lit(uEye.xy + ray.xy * (uGround - uEye.z) / ray.z) : 1.0 - uDeep;
    }
    vec3 c = film.rgb + field * (1.0 - film.a);
    c *= 1.0 - uVignette * r * r;
    c = encode(clamp(c, 0.0, 1.0));
    uvec2 p = uvec2(gl_FragCoord.xy);
    uint h = mixBits(p.x + mixBits(p.y + mixBits(uFrame)));
    c += (unit(h) + unit(mixBits(h)) - 1.0) * uGrain;                        // triangular noise, +-uGrain
    outColor = vec4(floor(c * 255.0 + bayer(p)) / 255.0, 1.0);   // ordered dither to 8 bits
  }`;

// ---------- samples ----------
const radical = (i, base) => { let f = 1, r = 0; while (i > 0) { f /= base; r += f * (i % base); i = Math.floor(i / base); } return r; };
const hash01 = (n) => { let h = Math.imul(n + 0x9e3779b9 | 0, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; return (h >>> 0) / 4294967296; };

// Where the i-th sample sits on the aperture (0 centre, 1 rim), and how much wider than average its neighbours are
// spaced. apodize 0 is a uniform disc; toward 1 the density falls off as a gaussian, e^-4 at the rim, so blur melts
// at its edge instead of drawing a hard ring. Weights stay equal; only the positions move.
function aperturePoint(i, samples, apodize) {
  const u = (i + 0.5) / samples, k = 4 * apodize;
  if (k < 1e-6) return { radius: Math.sqrt(u), spacing: 1 };
  const cut = 1 - Math.exp(-k), r2 = -Math.log(1 - u * cut) / k;
  return { radius: Math.sqrt(r2), spacing: Math.sqrt(cut / (k * Math.exp(-k * r2))) };
}

// Any prefix of 0..N-1 taken in steps of about N / golden ratio covers the aperture and the shutter evenly.
function goldenStride(n) {
  const gcd = (a, b) => (b ? gcd(b, a % b) : a);
  let k = Math.max(1, Math.round(n * 0.6180339887));
  while (gcd(k, n) !== 1) k++;
  return k;
}

// The set of samples of frame n. A large one is turned by chance from frame to frame. So few that every one of them can be
// seen lie alike in all frames, or the blur would shake. They lean a little to one side of the aperture, which `lean`
// takes back: what is out of focus would stand beside its place.
const FEW = 32;
function setOf(total, n, apodize = 0) {
  const set = { total, stride: goldenStride(total), spin: 2 * Math.PI * hash01(n), lean: [0, 0] };
  if (total > FEW) return set;
  for (let i = 0; i < total; i++) {
    const { radius } = aperturePoint(i, total, apodize);
    set.lean[0] += radius * Math.cos(i * GOLDEN) / total; set.lean[1] += radius * Math.sin(i * GOLDEN) / total;
  }
  return { ...set, spin: 0 };
}

export function createFilm(canvas, { onPlate = () => {}, onBackground = () => {} } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: false, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: true, powerPreference: "high-performance" });
  const gl = renderer.getContext();
  renderer.setPixelRatio(1);
  renderer.autoClear = false;
  const float32 = !!(gl.getExtension("EXT_color_buffer_float") && gl.getExtension("EXT_float_blend") && gl.getExtension("OES_texture_float_linear"));

  // ---------- scene ----------
  const shared = { uPage: { value: new THREE.Vector2() }, uMmPerPx: { value: 1 }, uCorner: { value: 0 }, uWeight: { value: 1 },
    uEye: { value: new THREE.Vector3() }, uFwd: { value: new THREE.Vector3() }, uFocusDist: { value: 1 }, uCocScale: { value: 0 }, uMipScale: { value: 1 },
    uLeans: { value: false }, uLight: { value: new THREE.Vector2() }, uFalloff: { value: 0 }, uDeep: { value: 0 } };
  const additive = { glslVersion: THREE.GLSL3, vertexShader: worldVert, depthTest: false, depthWrite: false, transparent: true, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor };
  function mask() {
    const tex = new THREE.CanvasTexture(cursorMask());
    return Object.assign(tex, { flipY: false, colorSpace: THREE.NoColorSpace, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 16 });
  }
  const plateMat = new THREE.ShaderMaterial({ ...additive, fragmentShader: plateFrag, uniforms: { ...shared, uMap: { value: null }, uMask: { value: mask() }, uCursor: { value: new THREE.Vector3() } } });
  const shadowMat = new THREE.ShaderMaterial({ ...additive, fragmentShader: shadowFrag, uniforms: { ...shared, uOffset: { value: new THREE.Vector2() }, uSigma: { value: 1 }, uOpacity: { value: 0 }, uColor: { value: new THREE.Vector3() } } });
  const finalMat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false,
    vertexShader: "void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }", fragmentShader: finalFrag,
    uniforms: { uAcc: { value: null }, uSize: { value: new THREE.Vector2() }, uCenter: { value: new THREE.Vector3() }, uEdge: { value: new THREE.Vector3() }, uVignette: { value: 0 }, uGrain: { value: 0 }, uFrame: { value: 0 }, uScale: { value: 1 },
      uEye: shared.uEye, uLight: shared.uLight, uFalloff: shared.uFalloff, uDeep: shared.uDeep, uRays: { value: new THREE.Matrix3() }, uGround: { value: 0 } } });
  const sharpMat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: worldVert, fragmentShader: sharpFrag, depthTest: false, depthWrite: false, transparent: true, side: THREE.DoubleSide,
    uniforms: { ...shared, uBlur: { value: 0 } } });
  const quad = (mat, size = 1) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), mat); m.frustumCulled = false; return m; };
  const plateMesh = quad(plateMat), shadowMesh = quad(shadowMat), finalMesh = quad(finalMat, 2), sharpMesh = quad(sharpMat);
  const back = createBackground(renderer, { additive, uniforms: shadowMat.uniforms, common: shadowCommon, linear }, onBackground);
  const world = new THREE.Scene(); world.add(back.mesh, shadowMesh, plateMesh);
  const sharpScene = new THREE.Scene(); sharpScene.add(sharpMesh);
  const finalScene = new THREE.Scene(); finalScene.add(finalMesh);
  const camera = new THREE.Camera();
  camera.matrixAutoUpdate = camera.matrixWorldAutoUpdate = false;

  // ---------- shot ----------
  let scenes = [], pages = new Map();   // each scene: { i, shot, page, start, frames, tracks }, start: its first frame in the film; pages: what is known of each, by its folder
  let on = null;    // the scene that is being drawn
  let base, target, W, H, plates = "full", uploads = 0, epoch = 0, asked = 0;
  const cache = { full: new Map(), proxy: new Map(), still: new Map() }, loading = new Map();
  let fences = [];
  let run = null;   // the progressive accumulation: { scene, time, frame, count }

  // The scene of a moment, and the seconds within it. One that is not there is the last.
  function find(moment) {
    const { scene = 0, time } = typeof moment === "number" ? { time: moment } : moment;
    return [scenes[Math.min(scene, scenes.length - 1)], time];
  }
  function point(ref, { scale }, { boxes }) {
    if (Array.isArray(ref)) return ref;
    const b = boxes[ref];
    if (!b) throw new Error(`no mark named "${ref}" (have: ${Object.keys(boxes).join(", ")})`);
    return [(b.x + b.w / 2) / scale, (b.y + b.h / 2) / scale];
  }

  const dirsOf = (shot) => [...new Set(scenesOf(shot).map((scene) => scene.plate.dir))];
  const readPages = (from, dirs) => Promise.all(dirs.map(async (dir) => {
    const [filmed, sources] = await Promise.all([getJson(`${from}${dir}/events.json`), getJson(`${from}${dir}/frames.json`)]);
    return [dir, { dir, sources, mouse: mouseOf(filmed), boxes: Object.fromEntries(filmed.events.filter((e) => e.do === "mark" && e.box).map((e) => [e.name, e.box])) }];
  }));

  // size: the output size in px, when it is not the shot's own.
  async function load(next, { baseUrl = "", plates: kind = "full", size = next.size } = {}) {
    const mine = ++epoch, read = await readPages(baseUrl, dirsOf(next));
    if (mine !== epoch) return;
    for (const kept of Object.values(cache)) { for (const tex of kept.values()) tex.dispose(); kept.clear(); }
    loading.clear();
    plateMat.uniforms.uMap.value = null;
    base = baseUrl; plates = kind; pages = new Map(read); run = null;
    apply(next);
    setSize(...size);
    // The shaders get ready while the first plate is on its way. Each is made for the kind of surface it draws on.
    renderer.setRenderTarget(target); renderer.compile(world, camera);
    renderer.setRenderTarget(null); renderer.compile(finalScene, camera);
  }

  // A changed shot, at once. Only a page that is new to it has to be looked at first, and then this returns its promise.
  function setShot(next) {
    const mine = ++asked, era = epoch, fresh = dirsOf(next).filter((dir) => !pages.has(dir));
    if (!fresh.length) return apply(next);
    return readPages(base, fresh).then((read) => {
      if (mine !== asked || era !== epoch) return;
      for (const [dir, page] of read) pages.set(dir, page);
      apply(next);
    });
  }

  // Looks at pages ahead of need, so that a shot with them is there at once.
  async function learn(dirs) {
    const era = epoch, read = await readPages(base, dirs.filter((dir) => !pages.has(dir)));
    if (era === epoch) for (const [dir, page] of read) pages.set(dir, page);
  }

  function apply(next) {
    let start = 0;
    scenes = scenesOf(next).map((shot, i) => {
      const { plate } = shot, page = pages.get(plate.dir), frames = Math.round(shot.fps * shot.duration), scene = { i, shot, page, start, frames };
      scene.tracks = tracksOf(shot, (ref) => point(ref, plate, page));
      scene.way = shot.cursor?.hidden ? null : wayOf(page.mouse, shot.cursorKeys);
      start += frames;
      return scene;
    });
  }

  // From here on this scene is drawn: its page, the shadow, the light and what is behind it.
  function enter(scene) {
    if (on === scene) return;
    on = scene;
    const { shot } = scene, { page, widthMm, cornerPx, shadow } = shot.plate, mm = widthMm / page[0];
    shared.uPage.value.set(...page); shared.uMmPerPx.value = mm; shared.uCorner.value = cornerPx;
    shared.uLeans.value = angleOf(shot) < 90; [shared.uFalloff.value, shared.uDeep.value] = Object.values(lightOf(shot));
    const margin = shared.uLeans.value ? 3 : 1.2;   // so a filtered edge is never cut by the quad; low over the page the filter is long
    plateMesh.scale.set(page[0] * mm * margin, page[1] * mm * margin, 1);
    sharpMesh.scale.copy(plateMesh.scale);
    const pad = 2 * 3.5 * shadow.sigmaPx;
    shadowMesh.scale.set((page[0] + pad) * mm, (page[1] + pad) * mm, 1);
    shadowMesh.position.set(shadow.offsetPx[0] * mm, -shadow.offsetPx[1] * mm, shadow.zMm);
    const s = shadowMat.uniforms;
    s.uOffset.value.set(...shadow.offsetPx); s.uSigma.value = Math.max(shadow.sigmaPx, 0.01); s.uOpacity.value = shadow.opacity; s.uColor.value = linear(shadow.color);
    const f = finalMat.uniforms;
    f.uCenter.value = linear(shot.field.center); f.uEdge.value = linear(shot.field.edge);
    if (!shot.field.image) s.uColor.value.min(f.uCenter.value.clone().max(f.uEdge.value));   // a shadow is never lighter than the background at its lightest
    f.uVignette.value = shot.look.vignette; f.uGrain.value = shot.look.grain; f.uGround.value = shadow.zMm;
    back.set(shot, base);
  }

  const targetOf = (w, h, type = float32 ? THREE.FloatType : THREE.HalfFloatType) => new THREE.WebGLRenderTarget(w, h, { type, format: THREE.RGBAFormat,
    minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false, stencilBuffer: false, colorSpace: THREE.NoColorSpace });
  function setSize(w, h) {
    if (target && w === W && h === H) return;
    [W, H] = [w, h];
    renderer.setSize(W, H, false);
    target?.dispose();
    target = targetOf(W, H);
    finalMat.uniforms.uAcc.value = target.texture; finalMat.uniforms.uSize.value.set(W, H);
    run = null;
  }

  // light: where it stands, over the focus unless the scene puts it somewhere, and how far across it is.
  function stateOf({ i, tracks, shot }, t) {
    const s = poseOn(tracks, t, angleOf(shot));
    return { scene: i, ...s, light: { at: shot.light?.at ?? s.focus, size: lightSize(shot) } };
  }
  const stateAt = (moment) => stateOf(...find(moment));
  // The cursor on the page of a scene, or null where there is none.
  const pointerOf = ({ way, shot }, t) => way && cursorAt(way, t + (shot.plate.from ?? 0));

  // A pose from its values. Yaw goes round the room's upright axis, negative to the left, and pitch is the height over the
  // horizon, 90 straight above the point. Positive roll turns the camera clockwise, as whoever holds it sees it.
  const pose = (scene, t) => poseOf(scene, stateOf(scene, t));
  function poseOf({ shot }, s) {
    const { page, widthMm } = shot.plate, mm = widthMm / page[0], focal = shot.lens.focal;
    const toWorld = ([x, y]) => new THREE.Vector3((x - page[0] / 2) * mm, (page[1] / 2 - y) * mm, 0);
    const [yaw, pitch, lean] = [s.yaw, s.pitch, 90 - angleOf(shot)].map(THREE.MathUtils.degToRad);
    const inPage = (x, y, z) => new THREE.Vector3(x, y * Math.cos(lean) - z * Math.sin(lean), y * Math.sin(lean) + z * Math.cos(lean));   // from the room, in which the page leans back
    const back = inPage(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)), right = inPage(Math.cos(yaw), 0, -Math.sin(yaw));
    const up = back.clone().cross(right), focus = toWorld(s.focus);
    if (s.roll) { const by = -THREE.MathUtils.degToRad(s.roll); right.applyAxisAngle(back, by); up.applyAxisAngle(back, by); }
    const eye = toWorld(s.at).addScaledVector(back, focal * s.width * mm / SENSOR_W);
    let focusDist = eye.clone().sub(focus).dot(back), aperture = focal / (2 * s.fstop);
    if (lean) {   // low down the lens would reach into the page, and a point beside the camera is nearer than it can focus
      aperture = Math.min(aperture, 0.9 * eye.z / Math.max(Math.hypot(right.z, up.z), 1e-6));
      focusDist = Math.max(focusDist, focal);
    }
    return { eye, back, right, up, light: toWorld(s.light?.at ?? s.focus), focusDist, aperture };
  }

  // ---------- plates ----------
  const frameAt = ({ shot }, t) => Math.floor(t * shot.fps + 1e-6);   // within its scene
  // Frames with identical bytes share one texture. A scene can start later in what was filmed; one that is longer holds the last.
  const sourceOf = ({ page: { sources }, frames, shot }, n) => sources[Math.min(Math.max(Math.min(Math.max(n, 0), frames - 1) + Math.round((shot.plate.from ?? 0) * shot.fps), 0), sources.length - 1)];
  const idOf = (page, src) => `${page.dir}/${src}`;   // scenes of the same page share them

  function texture(page, src, kind, width) {
    const kept = cache[kind], own = idOf(page, src), hit = kept.get(own);
    if (hit) { kept.delete(own); kept.set(own, hit); return Promise.resolve(hit); }   // newest last
    const id = `${kind}/${own}`;
    if (!loading.has(id)) loading.set(id, upload(page, src, kind, width).finally(() => loading.delete(id)));
    return loading.get(id);
  }

  async function upload(page, src, kind, width) {
    const mine = epoch, url = `${base}${page.dir}/${kind === "full" ? "" : "proxy/"}f${String(src).padStart(5, "0")}.png`;
    const frame = await readFrame(url, width);
    if (mine !== epoch) throw new Error("the plate changed while loading");
    const kept = cache[kind], bound = plateMat.uniforms.uMap;
    let unbound = false;
    while (kept.size >= (kind === "proxy" ? PROXIES_KEPT : 1)) {   // before the upload, so two full plates are never on the GPU together
      const [old, gone] = kept.entries().next().value;
      kept.delete(old); gone.dispose();
      if (bound.value === gone) unbound = true;
    }
    const tex = new THREE.ExternalTexture(gl.createTexture());
    tex.userData = { page, src };
    tex.addEventListener("dispose", () => gl.deleteTexture(tex.sourceTexture));
    renderer.state.bindTexture(gl.TEXTURE_2D, tex.sourceTexture);
    fillTexture(gl, frame);
    kept.set(idOf(page, src), tex); uploads++;
    if (unbound) bound.value = run ? bestTexture(on, run.frame - on.start)[1] : tex;   // the picture goes on with what there is of its own page
    onPlate(src, kind);
    return tex;
  }

  // Get the plate for a moment onto the GPU ahead of need. For a still any that is there will do, else a small one of its
  // own, which takes the place of no other.
  function prepare(moment, kind = plates) {
    const [scene, time] = find(moment), src = sourceOf(scene, frameAt(scene, time)), id = idOf(scene.page, src);
    if (kind !== "still") return texture(scene.page, src, kind);
    return Promise.all([back.hold(scene.shot, base), cache.full.has(id) || cache.proxy.has(id) || texture(scene.page, src, kind, scene.shot.plate.page[0])]);
  }

  // Before a cut the next scene's first plates come one by one while this one plays on, so that nothing waits there. Those
  // that are here already count as just used. The last scene is followed by the first, as when the film plays over and over.
  function prepareCut({ i, shot, frames }, n) {
    const next = scenes[(i + 1) % scenes.length], gone = 1 - (frames - n) / shot.fps;   // of the last second, 0 to 1
    if (next.i === i || gone < 0) return;
    for (let k = 0; k <= Math.min(gone, 1) * LEAD; k++) texture(next.page, sourceOf(next, k), "proxy").catch(() => {});
  }

  // The best plate already here for a frame of a scene: its full plate, else its proxy, else the closest earlier proxy of that page.
  function bestTexture(scene, n) {
    const { page } = scene, src = sourceOf(scene, n), id = idOf(page, src), { full, proxy } = cache;
    if (full.has(id)) return ["full", full.get(id)];
    if (proxy.has(id)) { const tex = proxy.get(id); proxy.delete(id); proxy.set(id, tex); return ["proxy", tex]; }
    const near = [...proxy.values()].filter((tex) => tex.userData.page === page).sort((a, b) => a.userData.src - b.userData.src);
    return ["other", near.findLast((tex) => tex.userData.src <= src) ?? near[0] ?? null];
  }

  // ---------- drawing ----------
  // Add sample i of a set to the target. `shown` is how many samples the picture will hold when it is
  // next looked at: the fewer there are, the wider each one's filter, so that they still join into one smooth blur.
  function addSample(i, { total, spin, lean }, time, shown) {
    const { shot } = on, { focal, shutter, prefilter = 1, apodize = 0 } = shot.lens, open = shutter / 360 / shot.fps;
    const t = time + open * (radical(i, 2) + 0.5 / total), { eye, back, right, up, light, focusDist: F, aperture } = pose(on, t), pointer = pointerOf(on, t);
    const { radius, spacing } = aperturePoint(i, total, apodize);
    const r = aperture * radius, a = i * GOLDEN + spin;
    const lx = r * Math.cos(a) - aperture * lean[0], ly = r * Math.sin(a) - aperture * lean[1];
    eye.addScaledVector(right, lx).addScaledVector(up, ly);
    camera.matrixWorld.copy(basis.makeBasis(right, up, back)).setPosition(eye);
    camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
    // Off-axis frustum: the window at the focus distance stays put while the eye moves, plus a sub-pixel jitter.
    const hw = NEAR * SENSOR_W / 2 / focal, hh = hw * H / W;
    const sx = -lx * NEAR / F + (radical(i + 1, 3) - 0.5) * 2 * hw / W, sy = -ly * NEAR / F + (radical(i + 1, 5) - 0.5) * 2 * hh / H;
    camera.projectionMatrix.makePerspective(sx - hw, sx + hw, sy + hh, sy - hh, NEAR, FAR);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    shared.uEye.value.copy(eye); shared.uFwd.value.copy(back).negate(); shared.uFocusDist.value = F; shared.uLight.value.copy(light);
    // blur disc diameter in px is 2A * |z-F|/z * focal/F * W/36; its mean sample spacing is diameter * sqrt(pi/4N)
    shared.uCocScale.value = prefilter * spacing * 2 * aperture * focal / F * W / SENSOR_W * Math.sqrt(Math.PI / (4 * shown));
    if (pointer) plateMat.uniforms.uCursor.value.set(...pointer.at, SQUARE_BY * cursorSize(shot) * (1 - 0.14 * pointer.press)); else plateMat.uniforms.uCursor.value.z = 0;
    renderer.render(world, camera);
  }
  const basis = new THREE.Matrix4();

  function clear(weight) {
    shadowMesh.visible = !back.show();   // a picture behind the page has the shadow on itself
    shared.uWeight.value = weight;
    shared.uMipScale.value = 2 ** (on.shot.lens.mipBias ?? 0);
    renderer.setRenderTarget(target);
    renderer.setClearColor(0x000000, 0);
    renderer.clear(true, false, false);
  }

  function finish(frame, scale, time, onto = null) {
    const { eye, right, up, back, light } = poseAt(on, time), hw = SENSOR_W / 2 / on.shot.lens.focal;
    shared.uEye.value.copy(eye); shared.uLight.value.copy(light);
    finalMat.uniforms.uRays.value.setFromMatrix4(basis.makeBasis(right.multiplyScalar(hw), up.multiplyScalar(hw * H / W), back.negate()));
    renderer.setRenderTarget(onto);
    finalMat.uniforms.uFrame.value = frame;
    finalMat.uniforms.uScale.value = scale;
    renderer.render(finalScene, camera);
  }

  async function draw(n) {   // a frame of the film
    const scene = scenes.findLast((s) => s.start <= n), { samples, apodize } = scene.shot.lens, time = (n - scene.start) / scene.shot.fps;
    enter(scene);
    await back.ready();
    plateMat.uniforms.uMap.value = await texture(scene.page, sourceOf(scene, n - scene.start), plates);
    run = null;
    const set = setOf(samples, n, apodize);
    clear(1 / samples);
    for (let i = 0; i < samples; i++) {
      addSample(i, set, time, samples);
      if (i % 16 === 15) gl.flush();   // keep each GPU submission short
    }
    finish(n, 1, time);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));   // blocks until the GPU is done
    const err = gl.getError();
    if (err || gl.isContextLost()) throw new Error(`WebGL error ${err}, context lost: ${gl.isContextLost()}`);
  }

  // few: so many samples and no more, for a picture that others follow at once.
  // Start a picture of one moment (fractions of a frame are fine). Returns the plate it will show: "full", "proxy", or
  // "other" when neither has loaded yet (prepare() loads them, and onPlate says when one arrives).
  function begin(moment, few = 0) {
    const [scene, time] = find(moment), n = frameAt(scene, time), { samples, apodize } = scene.shot.lens;
    enter(scene);
    prepareCut(scene, n);
    const [kind, tex] = bestTexture(scene, n);
    plateMat.uniforms.uMap.value = tex;
    run = { scene: scene.i, time, frame: scene.start + n, count: 0, ...setOf(few || samples, scene.start + n, apodize) };
    clear(1);
    return kind;
  }

  // Add up to n samples; returns how many there are now. At the shot's own count the set is the one draw() uses.
  function step(n) {
    if (!run) return 0;
    const end = Math.min(run.count + n, run.total);
    if (plateMat.uniforms.uMap.value) {
      renderer.setRenderTarget(target);
      for (let j = run.count; j < end; j++) addSample((j * run.stride) % run.total, run, run.time, end);
    }
    if (!lost()) fences.push(gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0));
    return run.count = end;
  }

  // sharp: also dim what is out of focus.
  function present({ sharp = false } = {}) {
    if (!run?.count || !plateMat.uniforms.uMap.value) return;   // of a page that is not here yet there is nothing to show: the picture before it stays
    finish(run.frame, 1 / run.count, run.time);
    if (!sharp) return;
    const { focal } = on.shot.lens, { eye, back, right, up, focusDist: F, aperture } = poseAt(on, run.time), hw = NEAR * SENSOR_W / 2 / focal, hh = hw * H / W;
    camera.matrixWorld.copy(basis.makeBasis(right, up, back)).setPosition(eye);
    camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
    camera.projectionMatrix.makePerspective(-hw, hw, hh, -hh, NEAR, FAR);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    shared.uEye.value.copy(eye); shared.uFwd.value.copy(back).negate(); shared.uFocusDist.value = F;
    sharpMat.uniforms.uBlur.value = 2 * aperture * focal / F / SHARP_W;
    renderer.render(sharpScene, camera);
  }

  // A small picture of one moment, as bytes, its lowest row first. The one on the canvas, or on its way there, is left as
  // it is. prepare() it first, as a "still".
  let small = null;
  async function still(moment, w, h, samples) {
    if (lost()) throw new Error("the graphics are gone");
    const [scene, time] = find(moment), n = frameAt(scene, time), id = idOf(scene.page, sourceOf(scene, n)), { uMap } = plateMat.uniforms, { uAcc, uSize } = finalMat.uniforms, was = { on, W, H, target, map: uMap.value, back: back.stepAside() };
    const show = () => { uAcc.value = target.texture; uSize.value.set(W, H); };
    if (small?.sum.width !== w || small.sum.height !== h) { small?.sum.dispose(); small?.out.dispose(); small = { sum: targetOf(w, h), out: targetOf(w, h, THREE.UnsignedByteType) }; }
    enter(scene);
    uMap.value = Object.values(cache).map((kept) => kept.get(id)).find((tex) => tex) ?? null;
    [W, H, target] = [w, h, small.sum]; show();
    clear(1);
    const set = setOf(samples, scene.start + n, scene.shot.lens.apodize);
    for (let i = 0; i < samples; i++) addSample(i, set, time, samples);
    finish(scene.start + n, 1 / samples, time, small.out);
    ({ W, H, target } = was); show(); uMap.value = was.map;
    if (was.on) enter(was.on);
    was.back();
    if (was.on) shadowMesh.visible = !back.show();
    return renderer.readRenderTargetPixelsAsync(small.out, 0, 0, w, h, new Uint8Array(4 * w * h));
  }

  // The browser can take the graphics away. What is known of the shot is still there then, but nothing can be drawn: once
  // it has given them back, that takes another film on the same canvas.
  const lost = () => gl.isContextLost(), dispose = () => renderer.dispose();

  // How many step()s the GPU has yet to finish. Piling up more only makes the next change late.
  function pending() {
    if (lost()) fences = [];
    fences = fences.filter((f) => gl.getSyncParameter(f, gl.SYNC_STATUS) !== gl.SIGNALED || gl.deleteSync(f));
    return fences.length;
  }

  // ---------- between the page and the canvas ----------
  // Both use the centre of the aperture at mid-shutter, and the canvas's size on the page. Without a moment they mean the
  // one that is being drawn.
  const poseAt = (scene, time) => pose(scene, time + scene.shot.lens.shutter / 720 / scene.shot.fps);

  // A camera's view of a point in space, or null behind it; and the ray through a point of its picture. A picture is
  // measured in its own widths from its centre, up and to the right.
  function seen({ eye, back, right, up }, { focal }, point) {
    const d = point.clone().sub(eye), z = -d.dot(back), k = focal / SENSOR_W / z;
    return z > NEAR ? [d.dot(right) * k, d.dot(up) * k] : null;
  }
  function rayThrough({ back, right, up }, { focal }, x, y) {
    const k = SENSOR_W / focal;
    return back.clone().negate().addScaledVector(right, x * k).addScaledVector(up, y * k);
  }

  function project([px, py], moment = run ?? 0) {
    const [scene, time] = find(moment), { plate: { page, widthMm }, lens } = scene.shot, mm = widthMm / page[0], w = canvas.clientWidth;
    const at = seen(poseAt(scene, time), lens, new THREE.Vector3((px - page[0] / 2) * mm, (page[1] / 2 - py) * mm, 0));
    return at && [w / 2 + at[0] * w, canvas.clientHeight / 2 - at[1] * w];
  }

  // beyond: also where the page's plane goes on past the page's edges.
  function unproject([x, y], moment = run ?? 0, beyond = false) {
    const [scene, time] = find(moment), { plate: { page, widthMm }, lens } = scene.shot, mm = widthMm / page[0], view = poseAt(scene, time), { eye } = view, w = canvas.clientWidth;
    const ray = rayThrough(view, lens, (x - w / 2) / w, (canvas.clientHeight / 2 - y) / w);
    if (ray.z >= 0) return null;
    const hit = eye.addScaledVector(ray, -eye.z / ray.z), px = hit.x / mm + page[0] / 2, py = page[1] / 2 - hit.y / mm;
    return beyond || px >= 0 && py >= 0 && px <= page[0] && py <= page[1] ? [px, py] : null;
  }

  // The camera as someone standing next to it would see it, in mm: its place and axes, how far ahead it is sharp, and
  // the outline of what it frames on the plate's plane. At a moment (mid-shutter, as above), or for a pose of your own,
  // which is in the scene it names, else in the first.
  function rig(when) {
    const own = !!when.at, [scene, time] = find(own ? { scene: when.scene, time: 0 } : when), { shot } = scene, { focal } = shot.lens;
    const s = own ? { ...when, pitch: inSight(angleOf(shot), when.yaw, when.pitch) } : stateOf(scene, time + shot.lens.shutter / 720 / shot.fps);
    const { eye, back, right, up, focusDist, aperture } = poseOf(scene, s), hw = SENSOR_W / 2 / focal, hh = hw * shot.size[1] / shot.size[0];
    const rays = [[-hw, hh], [hw, hh], [hw, -hh], [-hw, -hh]].map(([x, y]) => back.clone().negate().addScaledVector(right, x).addScaledVector(up, y));
    const flat = -eye.z / FAR;   // a ray flatter than this meets the plane beyond what the lens draws: cut the frame there
    const seen = rays.flatMap((a, i) => {
      const b = rays[(i + 1) % 4], cut = () => a.clone().lerp(b, (flat - a.z) / (b.z - a.z));
      return a.z <= flat ? (b.z <= flat ? [a] : [a, cut()]) : b.z <= flat ? [cut()] : [];
    });
    return { pose: s, eye: eye.toArray(), right: right.toArray(), up: up.toArray(), back: back.toArray(), half: [hw, hh], focusDist,
      blur: 2 * aperture * focal / focusDist / SHARP_W,   // blur * |z - F| / z = diameter of the blur circle; up to 1 it still looks sharp
      corners: seen.map((ray) => eye.clone().addScaledVector(ray, -eye.z / ray.z).toArray()) };
  }

  function info() {
    const dbg = gl.getExtension("WEBGL_debug_renderer_info");
    const { shot } = scenes[0] ?? {};
    return { renderer: gl.getParameter(dbg ? dbg.UNMASKED_RENDERER_WEBGL : gl.RENDERER), size: [canvas.width, canvas.height], frames: scenes.reduce((sum, s) => sum + s.frames, 0), accumulation: float32 ? "RGBA32F" : "RGBA16F",
      fps: shot?.fps, samples: shot?.lens.samples, plates, anisotropy: renderer.capabilities.getMaxAnisotropy(), maxTexture: renderer.capabilities.maxTextureSize, uploads, liveTextures: cache.full.size + cache.proxy.size };
  }

  return { load, setShot, learn, setSize, draw, begin, step, present, still, pending, prepare, project, unproject, stateAt, pointerAt: (moment) => pointerOf(...find(moment)), rig, lookAgain: back.lookAgain, sourceAt: (moment) => { const [scene, time] = find(moment); return sourceOf(scene, frameAt(scene, time)); }, loading: () => loading.size, info, lost, dispose, canvas };
}
