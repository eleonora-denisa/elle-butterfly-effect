import { LIMITS, cleanMessage, cleanName, giftUrl, sanitize, type Gift } from '../share/gift';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

/**
 * "make someone feel butterflies": a small form that turns a name, an optional sender, a short
 * message, a date and a mood into a link. The link carries everything in its #fragment.
 */
export class GiftPanel {
  private dialog = $<HTMLDialogElement>('gift');
  private to = $<HTMLInputElement>('g-to');
  private from = $<HTMLInputElement>('g-from');
  private msg = $<HTMLTextAreaElement>('g-msg');
  private date = $<HTMLInputElement>('g-date');
  private count = $('g-count');
  private error = $('gift-error');
  private link = $<HTMLInputElement>('g-link');
  private shareBtn = $<HTMLButtonElement>('g-share');
  private opener: HTMLElement | null = null;

  constructor(
    private onPreview: (g: Gift) => void,
    private onReset: () => void,
    private toast: (t: string) => void,
  ) {
    $('gift-open').addEventListener('click', (e) => this.open(e.currentTarget as HTMLElement));
    $('gift-close').addEventListener('click', () => this.close());
    this.dialog.addEventListener('click', (e) => {
      if (e.target === this.dialog) this.close();
    });
    this.dialog.addEventListener('close', () => {
      document.body.classList.remove('gift-open');
      this.opener?.focus();
    });
    this.msg.addEventListener('input', () => this.update());
    for (const el of [this.to, this.from, this.date]) el.addEventListener('input', () => this.update());
    this.dialog.querySelectorAll('input[name="mood"]').forEach((r) => r.addEventListener('change', () => this.update()));
    $('g-preview').addEventListener('click', () => this.preview());
    $('g-copy').addEventListener('click', () => void this.copy());
    this.shareBtn.hidden = typeof navigator.share !== 'function';
    this.shareBtn.addEventListener('click', () => void this.share());
    $('g-reset').addEventListener('click', () => this.reset());
    this.link.addEventListener('focus', () => this.link.select());
    this.update();
  }

  get isOpen(): boolean {
    return this.dialog.open;
  }

  open(opener?: HTMLElement): void {
    this.opener = opener ?? null;
    if (!this.dialog.open) this.dialog.showModal();
    document.body.classList.add('gift-open');
    this.to.focus();
  }

  close(): void {
    if (this.dialog.open) this.dialog.close();
  }

  fill(g: Gift | null): void {
    this.to.value = g?.to ?? '';
    this.from.value = g?.from ?? '';
    this.msg.value = g?.msg ?? '';
    this.date.value = g?.date ?? '';
    const mood = g?.mood ?? 'still';
    (this.dialog.querySelector(`input[name="mood"][value="${mood}"]`) as HTMLInputElement).checked = true;
    this.update();
  }

  private read(): Gift | null {
    const mood = (this.dialog.querySelector('input[name="mood"]:checked') as HTMLInputElement | null)?.value;
    return sanitize({ to: this.to.value, from: this.from.value, msg: this.msg.value, date: this.date.value, mood });
  }

  private update(): void {
    this.count.textContent = `${Array.from(this.msg.value).length} / ${LIMITS.msg}`;
    const g = this.read();
    this.link.value = g ? giftUrl(g) : '';
    this.error.textContent = '';
  }

  /** Validate and explain what was changed, so nobody is surprised by a silently edited name. */
  private validated(): Gift | null {
    const g = this.read();
    if (!this.to.value.trim()) {
      this.error.textContent = 'add their first name first ♡';
      this.to.focus();
      return null;
    }
    if (!g) {
      this.error.textContent = 'names can use letters, spaces, hyphens and apostrophes.';
      this.to.focus();
      return null;
    }
    const changed = cleanName(this.to.value) !== this.to.value.trim() || cleanName(this.from.value) !== this.from.value.trim() ||
      cleanMessage(this.msg.value) !== this.msg.value.trim();
    if (changed) this.error.textContent = 'a few characters that can’t travel in a link were removed.';
    this.to.value = g.to;
    this.from.value = g.from;
    this.msg.value = g.msg;
    this.update();
    if (changed) this.error.textContent = 'a few characters that can’t travel in a link were removed.';
    return g;
  }

  private preview(): void {
    const g = this.validated();
    if (!g) return;
    history.replaceState(null, '', giftUrl(g));
    this.close();
    this.onPreview(g);
  }

  private async copy(): Promise<void> {
    const g = this.validated();
    if (!g) return;
    const url = giftUrl(g);
    let ok = false;
    try {
      await navigator.clipboard.writeText(url);
      ok = true;
    } catch {
      this.link.focus();
      this.link.select();
      try {
        ok = document.execCommand('copy');
      } catch {
        /* the link stays selected for a manual copy */
      }
    }
    this.toast(ok ? 'link copied ♡ only people with the link can see it' : 'select the link below and copy it');
  }

  private async share(): Promise<void> {
    const g = this.validated();
    if (!g) return;
    try {
      await navigator.share({ title: 'you give me butterflies', text: `for ${g.to} ♡`, url: giftUrl(g) });
    } catch {
      /* the visitor closed the share sheet */
    }
  }

  private reset(): void {
    this.fill(null);
    history.replaceState(null, '', location.pathname + location.search);
    this.onReset();
    this.toast('personal butterfly cleared');
  }
}
