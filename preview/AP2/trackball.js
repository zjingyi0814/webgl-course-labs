import * as T from './vendor/three.module.min.js';

export function trackball(canvas, start, turn) {
  let anchor, pointer;
  const project = e => {
    const r = canvas.getBoundingClientRect(), size = Math.min(r.width, r.height);
    const x = (2 * (e.clientX - r.left) - r.width) / size;
    const y = (r.height - 2 * (e.clientY - r.top)) / size;
    return new T.Vector3(x, y, Math.sqrt(Math.max(0, 1 - x*x - y*y))).normalize();
  };
  canvas.addEventListener('pointerdown', e => {
    if (e.button !== 0 || pointer !== undefined) return;
    start();
    pointer = e.pointerId;
    anchor = project(e);
    canvas.setPointerCapture(pointer);
  });
  canvas.addEventListener('pointermove', e => {
    if (e.pointerId !== pointer) return;
    const next = project(e);
    turn(new T.Quaternion().setFromUnitVectors(next, anchor));
    anchor = next;
  });
  canvas.addEventListener('lostpointercapture', () => { pointer = undefined; });
}
