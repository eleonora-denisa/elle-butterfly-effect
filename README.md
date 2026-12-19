<div align="center">

<img src="docs/desktop.jpg" width="100%" alt="A luminous pink 3D butterfly on a near-black plum background. Its wings are engraved with thousands of tiny glowing words, in contour lines like jewellery.">

# you give me butterflies

**A 3D butterfly made of 12,000 rendered romantic words.**<br>
Touch it and it becomes hundreds of tiny butterflies, which gather into a beating heart.

*an interactive experience by **elle.exe**: some feelings can only be coded.*

### [▶ open the butterfly (live)](https://eleonora-denisa.github.io/elle-butterfly-effect/)

<sub>desktop and mobile · sound optional · no sign-up, nothing stored</sub>

</div>

---

## About

You Give Me Butterflies (technical name **The Butterfly Effect**) is project **no. 002** of
[elle.exe](https://github.com/eleonora-denisa), an independent creative technology brand by Denisa
Eleonora Lupu. It turns the feeling of falling for someone into an interactive piece: thousands of
small, specific phrases, like *the way you say my name*, *your hand finding mine* and *still choosing
you*, fly out of the dark and engrave themselves into a butterfly.

There are no images or 3D models: the butterfly, its veins, the eyespots, the swarm and the heart are
all generated in code, and every glint on the wings is a real word drawn on the GPU.

<table>
<tr>
<td width="50%"><img src="docs/close-up.jpg" alt="Close-up of a wing: the glowing lines are readable phrases such as 'your laugh' and 'in every universe'."></td>
<td width="50%"><img src="docs/swarm.jpg" alt="The butterfly breaking apart into hundreds of tiny pink butterflies."></td>
</tr>
<tr>
<td><img src="docs/heart.jpg" alt="The tiny butterflies gathered into a beating 3D heart, with the line 'and after all this time, you still give me butterflies.'"></td>
<td><img src="docs/gift.jpg" alt="The 'make someone feel butterflies' panel with fields for a name, a message, a date and a mood."></td>
</tr>
</table>

## The journey

| chapter | what happens |
|---|---|
| **i. the first feeling** | Darkness and a single small pink butterfly. *it started with a feeling i couldn't explain.* Touch it, or skip. |
| **ii. falling for you** | Seven spiralling streams of words curve in from the dark and assemble the butterfly, ending in a pulse of light. *every little thing became a reason.* |
| **iii. every little reason** | Explore: the wings flap, words lift and glow near your cursor or finger, a tap reads a phrase and sends a ripple, drag turns, scroll or pinch zooms until the words are readable. |
| **iv. the butterfly effect** | Touch the body (or press *let them fly*): the words detach wing by wing and become 300 tiny animated butterflies that fly through the space and swirl around your cursor. |
| **v. it was always you** | The swarm gathers into a 3D heart that beats, with the light pulsing in time. *and after all this time, you still give me butterflies.* Replay without reloading. |

### Interactions

| try | what it does |
|---|---|
| move the cursor / finger | the butterfly turns toward you; nearby words lift and brighten; a pearl stardust trail follows |
| tap or click a wing | a ripple runs through the words and the phrase under your finger appears |
| hover the body | *touch to let them fly* |
| **heartbeat** button / `H` | the wings and the light beat like a heart |
| **let them fly** / `Space` / tap the body | the release |
| drag, arrow keys | turn the butterfly |
| scroll, pinch, `+` / `−` | read up close (`Esc` resets) |
| `R` / replay | the whole story again, without reloading |
| `M` | sound on/off (off by default; everything is synthesised live with Web Audio) |
| `P` | presentation mode for filming: only the art; `1` replay · `2` butterfly · `3` let go · `4` heartbeat |
| *(secret)* | type `love` (or long-press on touch) |

## make someone feel butterflies

The ♡ button opens a small panel: **their name**, your name (optional), a short message, an optional
date and a mood (*first butterflies, falling in love, still choosing you, missing you, forever*).
The mood changes which phrases fill the wings and the tint, and the name and message are written
into the butterfly itself, then revealed in the finale: *"alex, in every universe."*

- The link stores everything **in the URL fragment** (`#to=…&msg=…`). Fragments are never sent to a
  server, and nothing is uploaded or saved anywhere. That also means **anyone who has the link can
  read the message**, and the panel says so.
- Input is sanitised: control, zero-width and bidi-override characters are stripped, angle brackets
  are removed, lengths are capped (name 24, message 90), and dates and moods are validated. Text is
  rendered only with `textContent`; a meta Content-Security-Policy blocks inline scripts.
- Copy link (with a clipboard fallback), native share where available, preview without reload, and reset.

## How the 12,000 words work

The count is real and verifiable: open the console on the live page and run `__butterfly()`.

```
instances: 12000          ← InstancedBufferGeometry.instanceCount
instanceAttributeCount: 12000
stats.byRegion: upper wings 3,162 + 3,162 · lower wings 2,485 + 2,485 · body 486 · antennae 220
```

About **170 unique phrases** are repeated across those 12,000 instances. It's *12,000 rendered word
instances*, not 12,000 different phrases.

1. **Text atlas.** Every phrase is drawn once with Canvas 2D (Instrument Serif italic for phrases,
   JetBrains Mono for short words) into a 2048 px wide, shelf-packed, mipmapped texture. Personal
   names and messages are appended at runtime.
2. **Procedural wings.** Forewing and hindwing outlines are Catmull-Rom curves. The interior is
   filled with *contour lines of text*: the outline is scaled around a point inside each wing and
   words are laid tangent to each ring, so the wing reads as engraved metal. Veins are left as dark
   channels with fine vein text, and the margins, eyespot rings, body lanes and antennae are separate
   layers. The wings are curved in z so the butterfly holds up from an angle.
3. **One draw call.** All 12,000 words are a single `InstancedBufferGeometry` quad with a GLSL 3
   `RawShaderMaterial`. Per instance: home position, region, atlas rectangle, size, angle, seed,
   swarm slot and colour.
4. **The GPU does the motion.** The vertex shader flaps each wing around the body axis (fore and
   hind independently, with flex toward the tip), lifts words near the pointer, runs ripples, flies
   the assembly spirals, follows the mini butterflies during the dissolve (read with `texelFetch` from
   a float `DataTexture`) and places words on the heart. Iridescence, sheen and a fake depth of
   field (mip bias) happen in the fragment shader.
5. **The swarm.** Up to 300 mini butterflies are instanced quads whose wings are drawn as shapes in
   the fragment shader, flapping at their own rate. A small deterministic CPU simulation (flow field,
   per-butterfly anchors, cursor swirl, spring arrival onto farthest-point-sampled heart perches)
   moves them, and the words follow them through the texture.
6. **Post.** `UnrealBloomPass` with ACES tone mapping, softened up close and in the crowded swarm so
   the words stay readable.

## Stack

- [Vite](https://vite.dev) + TypeScript, no framework
- [three.js](https://threejs.org) (r187), custom GLSL 3 shaders, `EffectComposer` + `UnrealBloomPass`
- Web Audio API (all sound synthesised, no audio files)
- Fonts: Instrument Serif and JetBrains Mono (OFL) via Fontsource
- Playwright for end-to-end tests, ESLint, GitHub Actions to GitHub Pages

```
src/
  butterfly/  phrases.ts · atlas.ts · geometry.ts (procedural wings) · words.ts (instanced shader)
  swarm/      swarm.ts (simulation) · minis.ts (mini butterfly shader)
  fx/         backdrop + bloom · stardust trail · secret constellation
  app/        experience.ts (chapters, camera, input → shader) · tweens.ts
  share/      gift.ts (fragment links, sanitising)
  ui/         ui.ts · giftPanel.ts · input.ts
  audio/      sound.ts
  capture/    deterministic capture mode for the social videos (?capture)
scripts/      render-video.mjs (frame-by-frame → FFmpeg) · capture-screens.mjs
tests/        Playwright specs
```

## Run it

```bash
git clone https://github.com/eleonora-denisa/elle-butterfly-effect.git
cd elle-butterfly-effect
npm install
npm run dev          # http://localhost:5174
```

| command | |
|---|---|
| `npm run build` | typecheck + production build into `dist/` (relative paths, works in any sub-folder) |
| `npm run preview` | serve the build on http://127.0.0.1:4174 |
| `npm run lint` / `npm run typecheck` | ESLint / `tsc --noEmit` |
| `npm test` | Playwright: desktop, mobile touch, 5 viewports, reduced motion, sharing, fallback |
| `npm run capture` | real screenshots for this README, the OG image and the fallback still (needs `npm run preview`) |
| `npm run render` | frame-by-frame 1080×1920 / 60 fps videos with FFmpeg (needs `npm run preview` and `ffmpeg` with libx264; set `FFMPEG=` if it isn't on `PATH`) |

URL options: `?quality=high|medium|low` · `?reduced` · `?skip` · `?present` · `?nowebgl` (forces
the still fallback) · `?capture` (video mode).

## Accessibility

- Every control is a real `<button>` with a visible focus ring. The canvas has a focusable stand-in
  with an ARIA description of the keys. Phrases are announced through a polite live region.
- Everything works by keyboard (see the table above), by mouse, and by touch alone: no hover needed.
- `prefers-reduced-motion`: a shorter, calmer assembly, no camera sway, a gentler flap, a slower
  swarm and no flashes. Everything stays available.
- Sound is off until you turn it on.
- The gift dialog is a native `<dialog>` with labels, character counters and clear errors.

## Performance

- 12,000 words + up to 300 mini butterflies + dust + trail: **6 draw calls per frame without bloom**,
  19 with the bloom chain (measured with `renderer.info`).
- The device pixel ratio is capped (2 / 1.5 / 1 by tier).
- Quality tiers keep **all 12,000 words** in every tier and change only DPR, bloom, mini butterfly
  count (300 / 200 / 120) and dust (1,400 / 900 / 500). *Auto* steps down if the frame rate stays
  under 42 fps for 2.5 s.
- Rendering pauses when the tab is hidden. WebGL context loss is handled.

Measured on 2026-12-20 with headless Chromium on a Mac (Apple GPU through Metal), averaging real
`requestAnimationFrame` intervals over 4 s per state:

| quality | viewport | butterfly | swarm | heart | frame time p95 |
|---|---|---|---|---|---|
| high (DPR 2, bloom, 300 minis) | 1440×900 @2x | 60 fps | 60 fps | 60 fps | 16.8 ms |
| high (DPR 1) | 1920×1080 | 60 fps | 60 fps | 60 fps | 16.7 ms |
| medium (DPR 1.5, 200 minis) | 390×844 @3x | 60 fps | 60 fps | 60 fps | 16.8 ms |
| low (DPR 1, no bloom, 120 minis) | 390×844 @3x | 60 fps | 60 fps | 60 fps | 16.8 ms |
| low on **SwiftShader** (CPU only, no GPU) | 390×844 | 7 fps | 7 fps | 8 fps | 150 ms |

60 fps is the display's cap, not the ceiling. The SwiftShader row is a worst case (software
rendering with no GPU at all); real phones have GPUs, but I haven't measured physical phones yet.

## Limitations (honest)

- Needs **WebGL 2**. Without it you get a clearly labelled still image, not the 3D piece.
- Tested in Chromium (desktop, and mobile emulation with touch) through Playwright, and visually in
  screenshots. **Not tested on physical phones, Safari or Firefox** by me yet.
- The words are bitmap text from a mipmapped atlas: very close up they soften instead of staying
  vector-sharp.
- Personal links are readable by anyone who has them, by design. Don't put secrets in them.
- Names and messages use a Latin-script font. Other scripts fall back to system fonts in the atlas.

## Credits & licence

Concept, design and code: **Denisa Eleonora Lupu / elle.exe**, built with an AI coding assistant
as a teammate.

- Code: [MIT](LICENSE).
- The elle.exe logo and the renders in `docs/` and `public/`: all rights reserved, see
  [ASSETS-LICENSE.md](ASSETS-LICENSE.md).
- Fonts: Instrument Serif and JetBrains Mono, SIL Open Font License 1.1.

<div align="center"><sub>crafted by elle.exe ♡ · <a href="https://www.tiktok.com/@elle.exe12">@elle.exe12</a> · pretty things. powerful code.</sub></div>
