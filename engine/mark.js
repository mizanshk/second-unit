// Boxes of the page outlined in a picture of it, for whoever has to be shown which thing is meant. c: the picture, as a 2D
// canvas of any size; rig: the camera, as film.rig() gives it; plate: the one the page is on; boxes in page px.
const NEAR = 1;   // mm in front of the lens. What lies behind that is cut off
export function mark(c, { eye, right, up, back, half }, { page: [w, h], widthMm }, boxes) {
  const { width: W, height: H } = c.canvas, mm = widthMm / w, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const from = (x, y) => { const d = [(x - w / 2) * mm - eye[0], (h / 2 - y) * mm - eye[1], -eye[2]]; return [dot(d, right), dot(d, up), -dot(d, back)]; };   // to the right of the lens, above it, ahead of it
  for (const b of boxes) {
    const corners = [from(b.x, b.y), from(b.x + b.w, b.y), from(b.x + b.w, b.y + b.h), from(b.x, b.y + b.h)];
    const seen = corners.flatMap((p, i) => {
      const q = corners[(i + 1) % 4], k = (NEAR - p[2]) / (q[2] - p[2]), cut = p.map((v, n) => v + (q[n] - v) * k);
      return p[2] >= NEAR ? (q[2] >= NEAR ? [p] : [p, cut]) : q[2] >= NEAR ? [cut] : [];
    });
    if (!seen.length) continue;
    c.beginPath();
    for (const [x, y, z] of seen) c.lineTo((x / z / half[0] + 1) / 2 * W, (1 - y / z / half[1]) / 2 * H);
    c.closePath(); c.lineJoin = "round";
    for (const [colour, wide] of [["#fff", 5], ["#f0f", 2.5]]) { c.strokeStyle = colour; c.lineWidth = wide; c.stroke(); }   // a colour few pages have, to be told from what is on them
  }
}
