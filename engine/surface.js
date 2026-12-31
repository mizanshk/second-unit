// What the light and the page's shadow come to, on the page and on the surface behind it. The picture through the lens and
// the one from outside, in the studio's 3D view, both work it out from here, so that they agree.
const REACH = 8;   // at a falloff of 1 a quarter of the light is left an eighth of the page's width away from the middle of its light

export const SIZES = [60, 3000];   // px: how far across the light can be
// How far across it is, in px of the page: at a falloff of 1 a quarter of it is left at that edge, and more at a lower one.
export const lightSize = ({ light, plate: { page } }) => light?.size ?? page[0] / 4;
// falloff: per mm. deep: how much of the light can go, so that a little falloff takes only a little from what is endlessly far.
export function lightOf(shot) {
  const { look: { falloff = 0 }, plate: { page, widthMm } } = shot;
  return { falloff: falloff * REACH / widthMm * (page[0] / 4 / lightSize(shot)), deep: 1 - (1 - falloff) ** 8 };
}

// The light stands over one point of the page. What lies farther from there gets less of it, down to nothing.
export const light = /* glsl */ `
  uniform vec2 uLight;       // mm
  uniform float uFalloff;    // 0: the same light everywhere
  uniform float uDeep;
  float lit(vec2 mm) { vec2 d = (mm - uLight) * uFalloff; float k = 1.0 + dot(d, d); return 1.0 - uDeep * (1.0 - 1.0 / (k * k)); }`;

// uPage, uMmPerPx and uCorner are the page's.
export const shadow = /* glsl */ `
  uniform vec2 uOffset;
  uniform float uSigma, uOpacity;
  uniform vec3 uColor;
  float erfApprox(float x) {   // Abramowitz and Stegun 7.1.27
    float s = sign(x), a = abs(x);
    float t = 1.0 + (0.278393 + (0.230389 + (0.000972 + 0.078108 * a) * a) * a) * a;
    t *= t; return s - s / (t * t);
  }
  // A rounded rectangle convolved with a gaussian: exact across x, 12 steps over +-3 sigma down y.
  float blurredBox(vec2 p, vec2 h, float r, float sigma) {
    float sum = 0.0, norm = 0.0, k = 0.70710678 / sigma;
    for (int i = 0; i < 12; i++) {
      float o = (float(i) + 0.5) / 12.0 * 6.0 - 3.0;
      float w = exp(-0.5 * o * o), y = p.y + o * sigma;
      norm += w;
      // soft row edge, half a step wide, so the steps do not show as bands
      float inside = clamp((h.y - abs(y)) / (0.5 * sigma) + 0.5, 0.0, 1.0);
      float dy = max(min(abs(y), h.y) - (h.y - r), 0.0);
      float hx = h.x - r + sqrt(max(r * r - dy * dy, 0.0));
      sum += w * inside * 0.5 * (erfApprox((p.x + hx) * k) - erfApprox((p.x - hx) * k));
    }
    return sum / norm;
  }`;

// For a picture as the surface. The farther it lies behind the page, the lower and softer the shadow on it: the light has a
// size of its own. Farther from straight ahead than FLAT the picture goes on as fast as it was going there, at the distance
// it had there: `past` is how much farther a ray goes, and `curved` where on the picture it then ends.
export const backdrop = /* glsl */ `
  const float FLAT = radians(65.0);
  float shade(vec2 pg, float behind) {
    float away = behind / uMmPerPx, soft = length(vec2(uSigma, 0.5 * away));
    return uOpacity * blurredBox(pg - 0.5 * uPage - uOffset * (1.0 + behind / 30.0), 0.5 * uPage, uCorner, soft);
  }
  float past(vec3 way) { return max(0.0, acos(-way.z) - FLAT); }
  vec2 curved(vec2 eye, vec3 way, float high, float past) { return eye + normalize(way.xy) * high * (tan(FLAT) + past / (cos(FLAT) * cos(FLAT))); }`;
