// A picture behind the page: a flat surface parallel to it that goes on without end, mirrored at its edges or, where the
// whole picture is to be seen, in the background's edge colour. Every sample
// of the lens sees it along its own rays, so it blurs and shifts as any surface does, and the page's shadow falls on it.
// Far out, where it would be seen almost edge on and then not at all, a mirrored one curves toward the camera like a
// studio's backdrop.
import * as THREE from "three";
import { backdrop } from "./surface.js";

const WIDEST = 5 / 3, SENSOR_W = 36, KEPT = 4;   // pages: the widest view a camera is given in the studio; pictures on the GPU, for shots that are looked at side by side
export const PLACED = { distance: 300, brightness: 1, zoom: 1 };   // mm behind the page, as it is, and all of it that fits: how a picture comes in

// The part of a picture that fills the view, as shares of the picture: how wide and tall it is, and how far its middle
// lies from the picture's. It never reaches past an edge. view and picture: width / height.
export function cropOf({ zoom = 1, offset = [0, 0] }, view, picture) {
  const part = [Math.min(1, view / picture) / zoom, Math.min(1, picture / view) / zoom];
  return { part, middle: offset.map((v, i) => { const most = (1 - part[i]) / 2; return Math.min(most, Math.max(-most, v)); }) };
}

// Where a picture lies, in mm and in shares of it from its middle: just large enough for the widest view from straight ahead,
// so moving it back changes the blur, not what it shows. shape: its width / height.
export function lies({ field, plate: { widthMm }, lens, size }, shape) {
  const { distance = PLACED.distance, brightness = PLACED.brightness } = field;
  const wide = widthMm * WIDEST + distance * SENSOR_W / lens.focal, view = size[0] / size[1], whole = field.fit === "whole";
  const { part, middle } = cropOf(field, view, shape), w = whole ? wide * Math.min(1, shape / view) : wide / part[0];
  return { mm: [w, w / shape], middle: whole ? [0, 0] : middle, whole, behind: distance, bright: brightness ** 2.2 };
}

const vert = /* glsl */ `
  out vec3 vWorld;   // here: the direction of this pixel’s ray
  void main() {
    gl_Position = vec4(position.xy, 0.0, 1.0);
    vWorld = transpose(mat3(viewMatrix)) * vec3((position.xy + projectionMatrix[2].xy) / vec2(projectionMatrix[0].x, projectionMatrix[1].y), -1.0);
  }`;
const frag = backdrop + /* glsl */ `
  uniform sampler2D uBack;
  uniform vec2 uBackMm, uMiddle;
  uniform vec3 uAround;
  uniform bool uWhole;
  uniform float uBehind, uBright;
  void main() {
    // Where the ray meets the flat surface. One that never comes down to it is taken to do so very far out.
    vec3 ray = vWorld / min(vWorld.z, -1e-6), hit = uEye - ray * uEye.z, p = uEye - ray * (uEye.z + uBehind), way = normalize(vWorld);
    float high = uEye.z + uBehind, far = uWhole ? 0.0 : past(way);   // one that is seen whole ends before that matters, and stays flat
    vec2 on = far > 0.0 ? curved(uEye.xy, way, high, far) : p.xy;
    vec2 pg = toPage(hit.xy), uv = vec2(on.x, -on.y) / uBackMm + 0.5 + uMiddle;
    float foot = footprint(far > 0.0 ? uEye + way * high / cos(FLAT) : p), hidden = coverage(pg, footprint(hit)) * step(max(abs(pg.x / uPage.x - 0.5), abs(pg.y / uPage.y - 0.5)), 0.6);   // the page hides it there, exactly
    vec4 c = textureGrad(uBack, uv, dFdx(uv) * foot, dFdy(uv) * foot);
    c.rgb *= c.a * uBright;
    if (uWhole && max(abs(uv.x - 0.5), abs(uv.y - 0.5)) > 0.5) c = vec4(uAround, 1.0);
    outColor = mix(c, vec4(uColor, 1.0), shade(toPage(p.xy), uBehind)) * (1.0 - hidden) * uWeight;
    if (uFalloff > 0.0) outColor.rgb *= lit(p.xy);
  }`;

// additive, uniforms, common, linear: what it shares with the page and its shadow. onChange hears when a picture has arrived, or
// why it can't be shown, and which one there is to see.
export function createBackground(renderer, { additive, uniforms, common, linear }, onChange) {
  const own = { uBack: { value: null }, uBackMm: { value: new THREE.Vector2() }, uMiddle: { value: new THREE.Vector2() }, uAround: { value: new THREE.Vector3() }, uWhole: { value: false }, uBehind: { value: 0 }, uBright: { value: 1 } };
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ ...additive, vertexShader: vert, fragmentShader: common + frag, uniforms: { ...uniforms, ...own } }));
  mesh.frustumCulled = false; mesh.visible = false;
  let shot = null, name = null, url = null, shown = null, begun = null, failed = null, aside = false;   // shown: { url, name, tex, tag, w, h }; begun: the address that is waited for; aside: another shot is drawn in between
  const kept = new Map(), coming = new Map(), missing = new Set();   // by address. kept: the pictures used last, the newest at the end

  const addressOf = (name, base) => name && `${base}background/${encodeURIComponent(name)}`;

  function set(next, base) {
    shot = next; name = shot.field.image ?? null;
    const now = addressOf(name, base);
    if (now !== url) failed = null;
    url = now;
  }
  async function fetched(mine, called) {
    const res = await fetch(mine);
    if (!res.ok) throw new Error(`the image "${called}" is missing from the video’s background folder`);
    const bitmap = await createImageBitmap(await res.blob(), { premultiplyAlpha: "none" }).catch(() => { throw new Error(`the image "${called}" can’t be read`); });
    const tex = new THREE.Texture(bitmap);
    tex.colorSpace = THREE.SRGBColorSpace; tex.flipY = false; tex.generateMipmaps = true;
    tex.wrapS = tex.wrapT = THREE.MirroredRepeatWrapping;
    tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    tex.needsUpdate = true;
    renderer.initTexture(tex);
    kept.get(mine)?.tex.dispose(); kept.delete(mine); missing.delete(mine);
    kept.set(mine, { url: mine, name: called, tex, tag: res.headers.get("etag"), w: bitmap.width, h: bitmap.height });
    if (mine === url) shown = kept.get(mine);
    for (const [at, old] of kept) if (kept.size > KEPT && old !== shown) { old.tex.dispose(); kept.delete(at); }
    bitmap.close();
  }
  function get(at, called, again) {
    if (!at || (!again && kept.has(at))) return Promise.resolve();
    if (!coming.has(at)) coming.set(at, fetched(at, called).finally(() => coming.delete(at)));
    return coming.get(at);
  }
  // Resolves once the picture the shot asks for can be drawn.
  const ready = (again = false) => get(url, name, again);
  // The same for a shot that is drawn aside. Without its picture it is drawn as well.
  const hold = ({ field: { image } }, base, at = addressOf(image, base)) => (missing.has(at) ? Promise.resolve() : get(at, image).catch(() => { missing.add(at); }));
  function begin(again) { const mine = begun = url; ready(again).finally(() => { if (begun === mine) begun = null; }).then(() => onChange(null, shown?.name), (e) => { if (mine === url) { failed = mine; onChange(e.message, shown?.name); } }); }

  // Before a picture is drawn: true if this surface is in it. Until a new picture has arrived the one before it stays.
  function show() {
    const here = kept.get(url), picture = here ?? (aside ? null : shown);
    if (here) { kept.delete(url); kept.set(url, here); }
    if (!aside && url && shown?.url !== url) {
      if (here) { shown = here; queueMicrotask(() => onChange(null, shown?.name)); lookAgain(); } else if (begun !== url && failed !== url) begin();
    }
    mesh.visible = !!url && !!picture && (aside || failed !== url);
    if (!mesh.visible) return false;
    own.uBack.value = picture.tex;
    const { mm, middle, whole, behind, bright } = lies(shot, picture.w / picture.h);
    own.uBackMm.value.set(...mm); own.uWhole.value = whole; own.uMiddle.value.set(...middle); own.uAround.value = linear(shot.field.edge);
    own.uBehind.value = behind; own.uBright.value = bright;
    return true;
  }
  // Another shot is drawn in between, with the picture of its own that is here. What it returns puts everything back.
  function stepAside() { const was = [shot, name, url, failed]; aside = true; return () => { aside = false; [shot, name, url, failed] = was; }; }
  // The file may have been changed, or be back.
  async function lookAgain() {
    missing.clear();
    const mine = url, tag = mine && await fetch(mine, { method: "HEAD" }).then((r) => r.ok && r.headers.get("etag")).catch(() => null);
    if (tag && mine === url && !coming.has(mine) && (shown?.url !== mine || shown.tag !== tag)) { failed = null; begin(true); }
  }
  return { mesh, set, ready, hold, show, stepAside, lookAgain };
}
