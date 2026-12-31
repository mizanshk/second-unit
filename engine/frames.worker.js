// Reads a frame of a plate and unpacks it to plain bytes, away from the page: there, each step would hold everything up.
const ROWS = 512;   // unpacked at a time, so that a full plate is in memory twice at most, not three times
onmessage = async ({ data: { id, url, width: resizeWidth } }) => {
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${res.status} ${new URL(url).pathname}`);
    const picture = await createImageBitmap(await res.blob(), { colorSpaceConversion: "none", premultiplyAlpha: "none", ...(resizeWidth && { resizeWidth, resizeQuality: "high" }) });
    const { width, height } = picture, bytes = new Uint8Array(4 * width * height), c = new OffscreenCanvas(width, ROWS).getContext("2d", { alpha: false, willReadFrequently: true });
    for (let y = 0; y < height; y += ROWS) { c.drawImage(picture, 0, -y); bytes.set(c.getImageData(0, 0, width, Math.min(ROWS, height - y)).data, 4 * width * y); }
    picture.close();
    postMessage({ id, width, height, bytes }, [bytes.buffer]);
  } catch (e) { postMessage({ id, error: e.message }); }
};
