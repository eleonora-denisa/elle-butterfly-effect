import './styles.css';
import { Experience, type Quality } from './app/experience';
import { Sound } from './audio/sound';
import { UI } from './ui/ui';
import { GiftPanel } from './ui/giftPanel';
import { bindInput } from './ui/input';
import { finalLine, giftFromHash, personalPhrases, type Gift } from './share/gift';

const params = new URLSearchParams(location.search);
const canvas = document.getElementById('stage') as HTMLCanvasElement;
const reducedQuery = matchMedia('(prefers-reduced-motion: reduce)');
const capture = params.has('capture');

function hasWebGL2(): boolean {
  if (params.has('nowebgl')) return false;
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return !!gl;
  } catch {
    return false;
  }
}

function showFallback(gift: Gift | null, reason: string): void {
  document.body.classList.add('is-fallback');
  document.body.classList.remove('is-intro');
  const fb = document.getElementById('fallback')!;
  fb.hidden = false;
  document.getElementById('fallback-msg')!.textContent = finalLine(gift);
  canvas.hidden = true;
  console.info(`[butterflies] still fallback: ${reason}`);
}

function initialQuality(): Quality {
  const q = params.get('quality');
  if (q === 'high' || q === 'medium' || q === 'low') return q;
  const coarse = matchMedia('(pointer: coarse)').matches;
  const cores = navigator.hardwareConcurrency || 4;
  const small = Math.min(screen.width, screen.height) < 500;
  if (coarse || small) return cores >= 6 ? 'medium' : 'low';
  return cores >= 6 ? 'high' : 'medium';
}

async function boot(): Promise<void> {
  let gift = giftFromHash(location.hash);
  if (!hasWebGL2()) return showFallback(gift, 'WebGL 2 unavailable');

  // the atlas is drawn with the brand fonts, so wait for them (but never forever)
  await Promise.race([
    Promise.all([
      document.fonts.load('italic 40px "Instrument Serif"'),
      document.fonts.load('500 29px "JetBrains Mono"'),
      document.fonts.load('400 16px "JetBrains Mono"'),
      document.fonts.load('400 40px "Instrument Serif"'),
    ]),
    new Promise((r) => setTimeout(r, 2500)),
  ]);

  let exp: Experience;
  try {
    exp = new Experience(canvas, {
      quality: initialQuality(),
      autoQuality: !params.has('quality') && !capture,
      reduced: reducedQuery.matches || params.has('reduced'),
      manual: capture,
      preserveDrawingBuffer: capture,
    });
  } catch (err) {
    return showFallback(gift, `renderer failed: ${(err as Error).message}`);
  }
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    exp.stop();
    showFallback(gift, 'WebGL context lost');
  });

  const sound = new Sound();
  const ui = new UI(exp, sound);
  const w = window as unknown as Record<string, unknown>;
  w.__exp = exp;
  w.__butterfly = () => exp.info();

  const applyGift = (g: Gift | null) => {
    gift = g;
    ui.gift = g;
    exp.setPersonal(personalPhrases(g), g?.mood ?? null);
    ui.renderFinale();
    document.body.classList.toggle('has-gift', !!g);
  };
  const panel = new GiftPanel(
    (g) => {
      applyGift(g);
      exp.replay();
    },
    () => applyGift(null),
    (t) => ui.toast(t),
  );
  if (gift) {
    applyGift(gift);
    panel.fill(gift);
  }
  window.addEventListener('hashchange', () => {
    const g = giftFromHash(location.hash);
    if (JSON.stringify(g) !== JSON.stringify(gift)) {
      applyGift(g);
      panel.fill(g);
      exp.replay();
    }
  });

  // controls
  const toggleSound = async () => {
    await sound.setEnabled(!sound.enabled);
    ui.setSound(sound.enabled);
  };
  document.getElementById('sound')!.addEventListener('click', () => void toggleSound());
  document.getElementById('replay')!.addEventListener('click', () => exp.replay());
  document.getElementById('restart')!.addEventListener('click', () => exp.replay());
  document.getElementById('again')!.addEventListener('click', () => exp.reform());
  document.getElementById('release')!.addEventListener('click', () => exp.release());
  document.getElementById('heartbeat')!.addEventListener('click', () => exp.toggleHeartbeat());
  document.getElementById('skip')!.addEventListener('click', () => exp.skipIntro());
  document.getElementById('touch')!.addEventListener('click', () => exp.begin());
  document.getElementById('stage-focus')!.addEventListener('click', () => {
    if (exp.chapter === 'intro') exp.begin();
    else if (exp.chapter === 'explore') exp.discover();
  });
  const order: ('auto' | Quality)[] = ['auto', 'high', 'medium', 'low'];
  document.getElementById('quality')!.addEventListener('click', () => {
    ui.qualityMode = order[(order.indexOf(ui.qualityMode) + 1) % order.length];
    exp.opts.autoQuality = ui.qualityMode === 'auto';
    exp.applyQuality(ui.qualityMode === 'auto' ? initialQuality() : ui.qualityMode);
  });

  const togglePresent = () => {
    const on = document.body.classList.toggle('present');
    exp.autoOrbit = 0;
    if (on) ui.toast('presentation mode · P to exit · 1 replay · 2 butterfly · 3 let go · 4 heartbeat', 4200);
  };
  if (params.has('present')) togglePresent();

  bindInput(exp, canvas, {
    onFirstInteraction: () => document.body.classList.add('touched'),
    onSecret: () => exp.secret(),
    toggleSound: () => void toggleSound(),
    togglePresent,
    isDialogOpen: () => panel.isOpen,
  });

  reducedQuery.addEventListener('change', () => location.reload());
  const onResize = () => exp.resize();
  window.addEventListener('resize', onResize);
  window.visualViewport?.addEventListener('resize', onResize);
  document.addEventListener('visibilitychange', () => (document.hidden ? exp.stop() : exp.start()));
  window.addEventListener('pagehide', () => {
    sound.dispose();
  });

  document.body.classList.add('is-ready');
  if (capture) {
    const { installCapture } = await import('./capture/capture');
    installCapture(exp, ui, applyGift, panel);
  } else {
    exp.start();
  }
  if (params.has('skip')) exp.skipIntro();
}

void boot();
