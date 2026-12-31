// Safari tells of a pinch on a trackpad in events of its own. Every other browser sends a wheel with ctrlKey, so that is what
// they are passed on as. Where nothing in the studio takes it, the browser does with it what it always does.
let was = 1;
const passOn = (event: Event) => {
  const e = event as Event & { scale: number; clientX: number; clientY: number; shiftKey: boolean }, { scale, clientX, clientY, shiftKey } = e;
  if (e.type === "gesturestart") was = scale;
  const wheel = new WheelEvent("wheel", { bubbles: true, cancelable: true, clientX, clientY, shiftKey, ctrlKey: true, deltaY: -100 * Math.log(scale / was) });
  was = scale;
  if (!e.target!.dispatchEvent(wheel)) e.preventDefault();
};
if (!navigator.maxTouchPoints) for (const type of ["gesturestart", "gesturechange"]) addEventListener(type, passOn, { passive: false });
