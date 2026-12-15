# Kame House — Turtle Island

An interactive Three.js diorama of **Kame House** from Dragon Ball Z: Master Roshi's pink seaside hideout on a tiny tropical island, surrounded by a living, reflective ocean.

**Live demo:** https://jominki354.github.io/omang/

![Three.js](https://img.shields.io/badge/Three.js-r187-black) ![Vite](https://img.shields.io/badge/Vite-8-646CFF)

## Highlights

- **Realistic ocean** — custom planar-reflection water shader (real mirror-pass reflection of the house, palms, sky and clouds) with domain-warped normal layers, Fresnel blending, HDR sun/moon glitter, a turquoise shallow lagoon, and animated shoreline foam that breathes with the swell.
- **Hand-built Kame House** — pink clapboard siding, crimson shingle roof, painted "KAME HOUSE" gable sign, porches with railings and lantern, blue paneled door with porthole, bay window, dormer with round window, brick chimney, kitchen wing, flower boxes, potted plants, downspout, rain barrel and a wind-blown turtle flag. Every surface and texture is procedural — no external 3D models.
- **A lived-in island** — curved coconut palms with feathered fronds, boulders, grass tufts, wildflowers, shrubs, a stepping-stone trail, mailbox, beach umbrella, loungers, coconut drink, cooler, surf towel, a clothesline with fluttering laundry, a weathered pier with lantern, and a bobbing rowboat moored on sagging lines.
- **Alive** — a sea turtle circles the lagoon, gulls wheel overhead, clouds drift, the flag ripples, clothes flutter, and the boat rocks on the swell.
- **Three moods** — smooth transitions between **Day**, **Golden hour** and **Moonlight** with changing sky, fog, sun/moon lighting, water colour, PBR environment maps, lit windows and lanterns, and stars.
- **Kamehameha** — press `K` to charge and fire a bloom-lit energy beam across the bay, complete with shock rings, particles, camera shake, sea spill light and a synthesized blast.
- **Procedural ocean sound** — toggle the Web Audio surf and breeze with the speaker button (`M`), no audio files needed.
- **Responsive, polished UI** — five cinematic camera views, time-of-day switch, keyboard shortcuts, loading screen and a mobile layout.

## Run

```bash
npm install
npm run dev
```

Open the printed URL (default `http://127.0.0.1:5173`).

Production build:

```bash
npm run build
npm run preview
```

## Controls

| Action | Input |
| --- | --- |
| Orbit | Drag on the scene |
| Zoom | Scroll / pinch |
| Camera views | Bottom dock buttons or `1`–`5` |
| Time of day | Top-right switch or `T` |
| Kamehameha | Blue button or `K` |
| Ocean sound | Speaker button or `M` |
| Reset view | Click the Kame House logo |

## Project structure

```text
kame-house/
├─ index.html              UI shell, loader, controls
├─ public/
│  ├─ favicon.svg
│  └─ textures/waternormals.jpg
├─ src/
│  ├─ main.js              Bootstrap, composer, camera views, UI wiring, loop
│  ├─ ocean.js             Planar-reflection ocean shader + reflection pass
│  ├─ sky.js               Sky dome shader, stars, clouds, lights, modes, PMREM envs
│  ├─ textures.js          Procedural canvas textures (siding, roof, sign, fronds…)
│  ├─ terrain.js           Island heightfield, vertex-coloured ground, rocks, flora
│  ├─ house.js             Kame House architecture and props
│  ├─ palms.js             Procedural coconut palms
│  ├─ props.js             Dock, rowboat, beach set, clothesline, turtle, gulls
│  ├─ kamehameha.js        Energy beam VFX and timeline
│  ├─ audio.js             Procedural Web Audio surf + blast
│  ├─ utils.js             Island shape, noise, math helpers
│  └─ style.css            UI design system
└─ vite.config.js
```

## Notes

- WebGL 2 is required. Rendering uses a multisampled half-float `EffectComposer` with `UnrealBloomPass` and ACES tone mapping.
- Device pixel ratio is capped at 1.5 for smooth performance on high-DPI screens.
- All textures except the water normal map are generated at runtime in canvas. Fonts are loaded from Google Fonts with system fallbacks.
