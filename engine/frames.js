// The frames of a plate on their way from the disk to the graphics card, for the engine and for the studio's set view.
const worker = new Worker(new URL("./frames.worker.js", import.meta.url), { type: "module" }), waiting = new Map();
let asked = 0;
worker.onmessage = ({ data: { id, error, ...frame } }) => { const [ok, no] = waiting.get(id); waiting.delete(id); if (error) no(new Error(error)); else ok(frame); };

// The frame as plain bytes: { width, height, bytes }. width: to have it smaller.
export const readFrame = (url, width) => new Promise((ok, no) => { waiting.set(++asked, [ok, no]); worker.postMessage({ id: asked, url: new URL(url, location.href).href, width }); });

// Into the texture that is bound, once. Bytes go over five times as fast as a decoded picture, and all at once ten times
// as fast as into storage set aside before (texStorage2D).
export function fillTexture(gl, { width, height, bytes }) {
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, bytes);   // SRGB8_ALPHA8: decoded to linear before filtering and mipmapping
  bytes.buffer.transfer(0);   // let go of now: the browser would keep hundreds of megabytes until it next tidies up
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const sharp = gl.getExtension("EXT_texture_filter_anisotropic");
  if (sharp) gl.texParameteri(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 16);
}
