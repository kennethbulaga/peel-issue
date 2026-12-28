# Peel Issue

A boiled egg peeling simulator where nothing survives. Built for the App Builders PH Holiday Game Jam (`#appbuildersphgamejam2026`).

## How it plays

- **Hold to crack:** Press and hold the egg to crack it in the green sweet spot. Too soft barely dents it; too hard pancakes it at 0%.
- **Peel slowly:** Drag Voronoi shell shards outward with your thumb or mouse. Pulling too fast or at a bad angle rips chunks of egg white off with the shell and drops them into the pile below.
- **Watch the clock & hazards:** You have 35 seconds on Hard Mode. Holding a shard too long burns your finger, drying membrane raises adhesion over time, and if the kitchen fly (*langaw*) lands on your egg it's instant game over—swat it before it touches down.
- **Serve & share:** Peel all main shell shards (and watch out for tiny micro-specks!) then hit **Serve Egg** to plate your surviving egg on garlic rice and generate a `1080×1350` Disaster Card PNG for comments.

## Tech stack

- React 19, TypeScript, Vite 8, Tailwind CSS v4
- Pure HTML5 Canvas 2D renderer and physics engine (`src/engine/`)
- `d3-delaunay` Voronoi shell fracture with offscreen egg-white mask carving
- Web Audio API sound effects (`public/sfx/`)

## Local development

```bash
pnpm install
pnpm dev
```

Run checks:

```bash
pnpm build
pnpm lint
node --test tests/milestone*.test.ts
```
