import type { Experience } from '../app/experience';

export interface InputHooks {
  onFirstInteraction: () => void;
  onSecret: () => void;
  toggleSound: () => void;
  togglePresent: () => void;
  isDialogOpen: () => boolean;
}

/**
 * Pointer, touch and keyboard. A press that doesn't move is a tap; a press that moves turns the
 * butterfly; two fingers pinch to zoom; the wheel zooms towards the cursor.
 */
export function bindInput(exp: Experience, canvas: HTMLCanvasElement, hooks: InputHooks): void {
  const pointers = new Map<number, { x: number; y: number; sx: number; sy: number; t: number }>();
  let moved = false;
  let pinchStart = 0;
  let longPress = 0;
  let first = true;
  const firstTouch = () => {
    if (first) {
      first = false;
      hooks.onFirstInteraction();
    }
  };

  canvas.addEventListener('pointerdown', (e) => {
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      /* the pointer can already be gone (very fast taps); capture is only a nicety */
    }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now() });
    exp.setPointer(e.clientX, e.clientY, true);
    moved = false;
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinchStart = Math.hypot(a.x - b.x, a.y - b.y);
    }
    window.clearTimeout(longPress);
    if (e.pointerType === 'touch' && pointers.size === 1) {
      longPress = window.setTimeout(() => {
        if (!moved && pointers.size === 1) hooks.onSecret();
      }, 1400);
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId);
    if (e.pointerType !== 'touch' || p) exp.setPointer(e.clientX, e.clientY, true);
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    if (Math.hypot(e.clientX - p.sx, e.clientY - p.sy) > 8) moved = true;
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinchStart > 0 && d > 0) exp.zoomBy(pinchStart / d, true);
      pinchStart = d;
      moved = true;
    } else if (moved && exp.chapter !== 'intro') {
      exp.dragBy(dx, dy);
    }
  });

  const end = (e: PointerEvent) => {
    const p = pointers.get(e.pointerId);
    pointers.delete(e.pointerId);
    window.clearTimeout(longPress);
    exp.endDrag();
    if (pointers.size < 2) pinchStart = 0;
    if (!p) return;
    if (!moved && e.type === 'pointerup' && performance.now() - p.t < 700) {
      firstTouch();
      exp.tap(e.clientX, e.clientY, e.pointerType === 'touch');
    }
    if (e.pointerType === 'touch' && pointers.size === 0) exp.pointerLeave();
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('pointerleave', (e) => {
    if (e.pointerType !== 'touch') exp.pointerLeave();
  });

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    exp.setPointer(e.clientX, e.clientY, true);
    exp.zoomBy(Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * 0.004), true);
  }, { passive: false });

  // keyboard
  let typed = '';
  window.addEventListener('keydown', (e) => {
    if (hooks.isDialogOpen()) return;
    const target = e.target as HTMLElement;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key;
    if (k.length === 1 && /[a-z]/i.test(k)) {
      typed = (typed + k.toLowerCase()).slice(-8);
      if (typed.endsWith('love')) {
        typed = '';
        hooks.onSecret();
        return;
      }
    }
    const onButton = target && target.tagName === 'BUTTON' && target.id !== 'stage-focus';
    switch (k) {
      case 'Escape':
        if (exp.chapter === 'intro') exp.skipIntro();
        else exp.resetView();
        break;
      case ' ':
        if (onButton) return;
        e.preventDefault();
        firstTouch();
        if (exp.chapter === 'intro') exp.begin();
        else if (exp.chapter === 'explore') exp.release();
        else if (exp.chapter === 'heart') exp.reform();
        break;
      case 'Enter':
        if (target?.id === 'stage-focus') {
          e.preventDefault();
          firstTouch();
          if (exp.chapter === 'intro') exp.begin();
          else if (exp.chapter === 'explore') exp.discover();
        }
        break;
      case 'h':
      case 'H':
        exp.toggleHeartbeat();
        break;
      case 'r':
      case 'R':
        exp.replay();
        break;
      case 'm':
      case 'M':
        hooks.toggleSound();
        break;
      case 'p':
      case 'P':
        hooks.togglePresent();
        break;
      case 'ArrowLeft':
        e.preventDefault();
        exp.rotateBy(-0.12, 0);
        break;
      case 'ArrowRight':
        e.preventDefault();
        exp.rotateBy(0.12, 0);
        break;
      case 'ArrowUp':
        e.preventDefault();
        exp.rotateBy(0, -0.1);
        break;
      case 'ArrowDown':
        e.preventDefault();
        exp.rotateBy(0, 0.1);
        break;
      case '+':
      case '=':
        exp.zoomBy(0.8, false);
        break;
      case '-':
      case '_':
        exp.zoomBy(1.25, false);
        break;
      // presentation mode (filming): 1 replay · 2 formed now · 3 release · 4 heartbeat
      case '1':
        if (document.body.classList.contains('present')) {
          if (exp.chapter === 'intro') exp.begin();
          else exp.replay();
        }
        break;
      case '2':
        if (document.body.classList.contains('present')) {
          if (exp.chapter === 'intro') exp.skipIntro();
          else if (exp.chapter === 'heart' || exp.chapter === 'swarm') exp.reform(2);
        }
        break;
      case '3':
        if (document.body.classList.contains('present')) exp.release();
        break;
      case '4':
        if (document.body.classList.contains('present')) exp.toggleHeartbeat();
        break;
    }
  });
}
