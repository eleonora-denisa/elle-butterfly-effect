import type { Chapter, Experience, Quality } from '../app/experience';
import type { Sound } from '../audio/sound';
import { finalLine, prettyDate, type Gift } from '../share/gift';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

/**
 * Everything on top of the canvas: captions, the phrase overlay, controls and the finale.
 * All dynamic text goes through textContent.
 */
export class UI {
  private caption = $('caption');
  private captionLine = this.caption.querySelector('.caption-line') as HTMLElement;
  private phrase = $('phrase');
  private toastEl = $('toast');
  private finaleFor = $('finale-for');
  private finaleLine = $('finale-line');
  private finaleNote = $('finale-note');
  private soundBtn = $<HTMLButtonElement>('sound');
  private qualityBtn = $<HTMLButtonElement>('quality');
  private heartbeatBtn = $<HTMLButtonElement>('heartbeat');
  private timers = new Map<string, number>();
  gift: Gift | null = null;
  qualityMode: 'auto' | Quality = 'auto';
  private phraseHideAt = 0;

  constructor(private exp: Experience, private sound: Sound) {
    exp.on('chapter', (c) => this.onChapter(c));
    exp.on('phrase', (text, x, y, source) => this.showPhrase(text, x, y, source));
    exp.on('bodyHover', (over) => {
      document.body.classList.toggle('over-body', over);
      if (over) this.showPhrase('touch to let them fly', -1, -1, 'hover', true);
      else if (this.phrase.dataset.kind === 'hint') this.showPhrase(null, 0, 0, 'hover');
    });
    exp.on('heartbeat', (on) => {
      this.heartbeatBtn.setAttribute('aria-pressed', String(on));
      document.body.classList.toggle('is-heartbeat', on);
    });
    exp.on('secret', () => this.toast('psst. you found the secret: it was love all along ♡', 5200));
    exp.on('quality', (q) => this.setQualityLabel(this.qualityMode === 'auto' ? `auto · ${q}` : q));
    exp.on('ripple', () => sound.chime());
    exp.on('release', () => sound.release());
    exp.on('beat', () => sound.beat());
    this.setQualityLabel(`auto · ${exp.quality}`);
    this.onChapter(exp.chapter);
    window.setInterval(() => {
      if (this.phraseHideAt && performance.now() > this.phraseHideAt) {
        this.phraseHideAt = 0;
        this.phrase.classList.remove('is-on');
      }
    }, 120);
  }

  private later(key: string, ms: number, fn: () => void): void {
    window.clearTimeout(this.timers.get(key));
    this.timers.set(key, window.setTimeout(fn, ms));
  }
  private cancel(key: string): void {
    window.clearTimeout(this.timers.get(key));
  }

  setCaption(text: string | null, kicker = ''): void {
    document.body.classList.toggle('caption-on', !!text);
    if (!text) {
      this.caption.classList.remove('is-on');
      return;
    }
    this.captionLine.textContent = text;
    this.caption.dataset.kicker = kicker;
    this.caption.classList.remove('is-on');
    void this.caption.offsetWidth;
    this.caption.classList.add('is-on');
  }

  private onChapter(c: Chapter): void {
    const b = document.body;
    b.dataset.chapter = c;
    b.classList.toggle('is-intro', c === 'intro');
    if (c !== 'heart') b.classList.remove('show-finale');
    if (c !== 'explore') b.classList.remove('show-actions');
    switch (c) {
      case 'intro':
        this.cancel('finale');
        this.later('cap', 700, () => this.setCaption('it started with a feeling i couldn’t explain.', this.gift ? `for ${this.gift.to}` : ''));
        break;
      case 'assemble':
        this.cancel('cap');
        this.setCaption(null);
        break;
      case 'explore':
        this.sound.shimmer();
        if (this.exp.v.dissolve < 0.01 && this.exp.chapterTime < 0.1 && !b.classList.contains('was-explored')) {
          this.setCaption('every little thing became a reason.');
          this.later('cap', 4200, () => this.setCaption(null));
        }
        b.classList.add('was-explored');
        this.later('hint', 16000, () => b.classList.add('hint-done'));
        this.later('actions', 900, () => b.classList.add('show-actions'));
        break;
      case 'release':
        this.setCaption(null);
        this.showPhrase(null, 0, 0, 'hover');
        break;
      case 'swarm':
        break;
      case 'heart':
        this.renderFinale();
        this.later('finale', this.exp.reduced ? 1800 : 2800, () => b.classList.add('show-finale'));
        break;
      case 'return':
      case 'fadeout':
        this.setCaption(null);
        this.cancel('finale');
        break;
    }
  }

  renderFinale(): void {
    const g = this.gift;
    this.finaleLine.textContent = finalLine(g);
    const bits: string[] = [];
    if (g) {
      bits.push(`for ${g.to}`);
      if (g.from) bits.push(`from ${g.from}`);
      if (g.date) bits.push(prettyDate(g.date));
    }
    this.finaleFor.textContent = bits.join(' · ');
    this.finaleNote.textContent = g?.msg ? `“${g.msg}”` : '';
    this.finaleNote.hidden = !g?.msg;
    this.finaleFor.hidden = !g;
  }

  showPhrase(text: string | null, x: number, y: number, source: 'hover' | 'tap' | 'key', hint = false): void {
    const el = this.phrase;
    if (!text) {
      if (source === 'hover') el.classList.remove('is-on');
      return;
    }
    el.textContent = text;
    el.dataset.kind = hint ? 'hint' : 'phrase';
    const w = window.innerWidth, h = window.innerHeight;
    const touch = source === 'tap';
    if (x < 0) {
      el.style.removeProperty('--x');
      el.style.removeProperty('--y');
      el.classList.add('is-centered');
    } else {
      el.classList.remove('is-centered');
      const px = Math.min(Math.max(x, 120), w - 120);
      const py = Math.min(Math.max(y - (touch ? 70 : 34), 70), h - 90);
      el.style.setProperty('--x', `${px}px`);
      el.style.setProperty('--y', `${py}px`);
    }
    el.classList.add('is-on');
    if (!hint) this.later('hint', 2500, () => document.body.classList.add('hint-done'));
    this.phraseHideAt = source === 'hover' ? 0 : performance.now() + 2600;
  }

  toast(text: string, ms = 2400): void {
    this.toastEl.textContent = text;
    this.toastEl.classList.add('is-on');
    this.later('toast', ms, () => this.toastEl.classList.remove('is-on'));
  }

  setSound(on: boolean): void {
    this.soundBtn.setAttribute('aria-pressed', String(on));
    (this.soundBtn.querySelector('b') as HTMLElement).textContent = on ? 'on' : 'off';
  }

  setQualityLabel(label: string): void {
    (this.qualityBtn.querySelector('b') as HTMLElement).textContent = label;
  }
}
