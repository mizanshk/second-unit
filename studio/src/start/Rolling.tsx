// The camera on the page that waits for a film. While the page is being filmed its reels turn, and its display counts the time.
import { useEffect, useRef } from "react";
import { useTheme } from "../appearance";
import workDark from "../assets/props/work-dark.webp";
import workLight from "../assets/props/work-light.webp";
import reelsDark from "../assets/props/reels-dark.webp";
import reelsLight from "../assets/props/reels-light.webp";

const W = 1200, H = 940, REELS = { x: 472, y: 12, w: 480, h: 316, across: 9, count: 72 }, EDGE = 4;   // px in the picture; one turn, in so many pictures; what the one beside it on the sheet can shine into
const TURN = 3, SOFT = 0.25;   // seconds a turn takes, and to get going or come to rest
const DIGITS = "0E11131519110E 040C040404040E 0E11010204081F 1F02040201110E 02060A121F0202 1F101E0101110E 0608101E11110E 1F010204080808 0E11110E11110E 0E11110F01020C 000C0C000C0C00".split(" ").map((d) => d.match(/../g)!.map((row) => parseInt(row, 16)));   // 5 × 7 dots, a row at a time; the last is the colon
const DOT = 11.2, ACROSS = 744, DOWN = 288;   // of the display, seen from the front
const DISPLAY = [0.172328, -0.029488, -0.003833, 0.235868, 754.25, 398.32] as const, ROUND = [744, 368, 148, 108] as const;   // how it lies in the picture, and what is around it there
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const load = async (src: string) => { const i = new Image(); i.src = src; await i.decode(); return i; };

export function Rolling({ runs }: { runs: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null), light = useTheme() === "light", going = useRef(runs), now = useRef({ turned: 0, speed: 0, since: 0 }), wake = useRef(() => {});
  useEffect(() => {
    going.current = runs;
    now.current.since = runs ? Date.now() : 0;
    wake.current();
  }, [runs]);
  useEffect(() => {
    let over = false, frame = 0, was = 0, shown = -1, said = "";
    const c = canvas.current!.getContext("2d")!, is = now.current;
    Promise.all([light ? workLight : workDark, light ? reelsLight : reelsDark].map(load)).then(([camera, reels]) => {
      if (over) return;
      c.clearRect(0, 0, W, H); c.drawImage(camera, 0, 0);
      const draw = () => {
        const n = Math.floor(is.turned * REELS.count) % REELS.count, s = is.since ? Math.floor((Date.now() - is.since) / 1000) : 0, time = `${String(Math.floor(s / 60) % 100).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
        if (n !== shown) {
          const { x, y, w, h, across } = REELS, at = [x + EDGE, y + EDGE, w - 2 * EDGE, h - 2 * EDGE] as const; shown = n;
          c.clearRect(...at); c.drawImage(reels, n % across * w + EDGE, Math.floor(n / across) * h + EDGE, at[2], at[3], ...at);
        }
        if (time !== said) { said = time; display(c, camera, time); }
      };
      const go = (t: number) => {
        const dt = was ? Math.min(0.05, (t - was) / 1000) : 0, goal = Number(going.current && !calm.matches);
        was = t; is.speed += (goal - is.speed) * (1 - Math.exp(-dt / SOFT)); is.turned += is.speed * dt / TURN;
        draw();
        frame = going.current || is.speed > 0.01 ? requestAnimationFrame(go) : 0;
      };
      wake.current = () => { if (!frame) { was = 0; frame = requestAnimationFrame(go); } };
      draw(); wake.current();
    }, () => {});   // without its picture the page still says all there is to say
    return () => { over = true; cancelAnimationFrame(frame); wake.current = () => {}; };
  }, [light]);
  return <i className="prop" data-of="work" aria-hidden="true"><canvas ref={canvas} width={W} height={H} /></i>;
}

function display(c: CanvasRenderingContext2D, camera: HTMLImageElement, time: string) {
  c.save(); c.setTransform(...DISPLAY);
  c.beginPath(); c.rect(0, 0, ACROSS, DOWN); c.clip();
  c.resetTransform(); c.clearRect(...ROUND); c.drawImage(camera, ...ROUND, ...ROUND);
  c.setTransform(...DISPLAY); c.fillStyle = "#ff7a3a"; c.shadowColor = "rgb(255 122 58 / 0.7)"; c.shadowBlur = 5;
  [...time].forEach((sign, i) => DIGITS[sign === ":" ? 10 : Number(sign)].forEach((dots, row) => { for (let k = 0; k < 5; k++) if (dots >> (4 - k) & 1) c.fillRect((3 + i * 12 + k * 2) * DOT, (5 + row * 2) * DOT, DOT * 2 - 1, DOT * 2 - 1); }));
  c.restore();
}
