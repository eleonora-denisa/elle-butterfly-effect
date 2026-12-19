#!/usr/bin/env node
/**
 * Frame-by-frame renderer for the social videos.
 *
 *   npm run preview                       # serve the production build first
 *   node scripts/render-video.mjs [shot…] [--out dir] [--fps 60] [--dpr 2] [--frames 0,120,300]
 *
 * For every frame the page advances its simulation by exactly 1/fps (capture mode, ?capture),
 * then the page is screenshotted twice, clean and with the edited typography, and both
 * streams are piped straight into FFmpeg (H.264, yuv420p, faststart). Nothing is real-time,
 * so there are no dropped or duplicated frames.
 *
 * Needs FFmpeg with libx264: set FFMPEG=/path/to/ffmpeg if it isn't on PATH.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { chromium } from '@playwright/test';

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  if (i < 0) return def;
  const v = args[i + 1];
  args.splice(i, 2);
  return v;
};
const out = resolve(opt('out', 'recordings'));
const fps = Number(opt('fps', '60'));
const dpr = Number(opt('dpr', '2'));
const url = opt('url', 'http://127.0.0.1:4174/');
const framesOpt = opt('frames', '');
const only = opt('pass', 'both'); // clean | edited | both
const localFfmpeg = join(homedir(), '.local/bin/ffmpeg');
const FFMPEG = process.env.FFMPEG ?? (existsSync(localFfmpeg) ? localFfmpeg : 'ffmpeg');
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ args: ['--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: dpr });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(`${url}?capture&quality=high`);
await page.waitForFunction(() => window.__capture, null, { timeout: 30000 });
const shots = args.length ? args : await page.evaluate(() => window.__capture.list());

function encoder(file) {
  const ff = spawn(FFMPEG, [
    '-y', '-loglevel', 'error',
    '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(fps), '-i', '-',
    '-vf', 'scale=1080:1920:flags=lanczos,format=yuv420p',
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '15', '-profile:v', 'high', '-level:v', '4.2',
    '-pix_fmt', 'yuv420p', '-r', String(fps), '-fps_mode', 'cfr', '-movflags', '+faststart', '-an',
    file,
  ], { stdio: ['pipe', 'inherit', 'inherit'] });
  const done = new Promise((res, rej) => ff.on('close', (c) => (c === 0 ? res() : rej(new Error(`ffmpeg exited ${c}`)))));
  return {
    write: (buf) => new Promise((res) => (ff.stdin.write(buf) ? res() : ff.stdin.once('drain', res))),
    end: () => { ff.stdin.end(); return done; },
  };
}

const shoot = (edited) =>
  page.evaluate((e) => window.__capture.setEdited(e), edited).then(() =>
    page.screenshot({ type: 'jpeg', quality: 95, scale: 'css', animations: 'disabled', caret: 'hide' }));

for (const name of shots) {
  const meta = await page.evaluate(([n, f]) => window.__capture.load(n, { fps: f }), [name, fps]);
  const total = Math.round(meta.duration * fps);
  const started = Date.now();
  if (framesOpt) {
    const list = framesOpt === 'cover' ? [Math.round(meta.cover * fps)] : framesOpt.split(',').map(Number);
    for (const f of list) {
      await page.evaluate((i) => window.__capture.frame(i), f);
      writeFileSync(join(out, `${name}-f${String(f).padStart(4, '0')}-clean.jpg`), await shoot(false));
      writeFileSync(join(out, `${name}-f${String(f).padStart(4, '0')}-edited.jpg`), await shoot(true));
    }
    console.log(`${name}: wrote ${list.length} preview frame(s)`);
    continue;
  }
  const clean = only !== 'edited' ? encoder(join(out, `${name}-clean.mp4`)) : null;
  const edited = only !== 'clean' ? encoder(join(out, `${name}-edited.mp4`)) : null;
  for (let i = 0; i < total; i++) {
    await page.evaluate((f) => window.__capture.frame(f), i);
    if (clean) await clean.write(await shoot(false));
    if (edited) await edited.write(await shoot(true));
    if (i === Math.round(meta.cover * fps)) {
      writeFileSync(join(out, `${name}-cover-frame-clean.jpg`), await shoot(false));
    }
    if (i % 60 === 0) process.stdout.write(`\r${name}: ${i}/${total} frames · ${((Date.now() - started) / 1000).toFixed(0)} s`);
  }
  await Promise.all([clean?.end(), edited?.end()]);
  console.log(`\r${name}: ${total} frames at ${fps} fps in ${((Date.now() - started) / 1000).toFixed(0)} s`);
}

const info = await page.evaluate(() => window.__capture.info());
console.log(`instances: ${info.instances}, quality: ${info.quality}`);
if (errors.length) console.log('page errors:\n' + errors.join('\n'));
await browser.close();
