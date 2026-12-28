# Peel Issue — Project Agent Rules & Skill Routing

> Stylized 2.5D HTML5 Canvas mobile-first web game (`#appbuildersphgamejam2026`).
> **Core rule:** Build on top of the existing skills below instead of reinventing viewport, gesture, motion, or audio primitives. Do **not** force SaaS/dashboard design systems (`house-design-system`, `clean-minimal-beige-light-mode`, `apple-web-restraint`, `shadcn` card layouts) onto this tactile kitchen game.

## Skill Routing

| Task / Concern | Skill Path | How to Use |
| :--- | :--- | :--- |
| **Mobile & FB In-App Browser Baseline** | `~/.gemini/config/skills/_on-demand/mobile-native/SKILL.md` | Build on top of its baseline: `viewport-fit=cover`, `100dvh`, `env(safe-area-inset-*)`, `overscroll-behavior: none`, `-webkit-tap-highlight-color: transparent`, `touch-action: manipulation` on buttons, `touch-action: none` on `<canvas>`, and `(hover: hover) and (pointer: fine)` gating. |
| **Drag Gestures & Spring Physics** | `~/.gemini/config/skills/_on-demand/gestures/SKILL.md` & `~/.gemini/config/skills/_on-demand/apple-design/SKILL.md` *(standalone Fluid Web Physics only — NOT the Apple restraint hub)* | Reuse its 1:1 `setPointerCapture` drag tracking, velocity handoff, and damped spring math for egg squash-and-stretch, sticky shard resistance lag, and membrane tension. |
| **HUD Micro-Interactions & Polish** | `~/.gemini/config/skills/emil-design-eng/SKILL.md` | Apply post-build to HUD buttons (`:active` press scale), mode pill transitions, and Disaster Card reveal motion. |
| **Roast Verdicts, UI Copy & Jam Post** | `~/.gemini/config/skills/humanizer/SKILL.md` & `~/.gemini/config/skills/_on-demand/taste-copywriting/SKILL.md` | Run on all player-facing verdict copy, button labels, OG metadata, `README.md`, and Facebook post text. |
| **Foley & Sound Effects (Project-Local)** | `.agents/skills/lumina-sfx/` *(installed locally)* | Search, layer, and export the 7 game foley cues (`shell_tap`, `shell_crack`, `peel_clean`, `white_rip`, `hot_sizzle`, `plate_plop`, `crunch_fail`) to `public/sfx/`. |

## Visual & Architecture Guardrails

- **Art Direction:** Tactile Illustrated Kitchen — bold warm espresso ink outlines (`#2B211A`), glossy cel-shaded egg white (`#FFFDF7`), rich yolk (`#FFB82E` → `#E87A14`), speckled shell (`#E6C9A8`), on a matte dark-warm countertop (`#2B221D` → `#3A2E27`).
- **Engine Isolation:** Keep all 60 FPS canvas rendering, Voronoi geometry (`d3-delaunay`), offscreen egg-white mask carving, and ballistic shell pile physics inside `src/engine/` with zero React state updates per frame.
- **Disaster Card Export:** Pure Canvas 2D compositor (`src/engine/cardComposer.ts`, 1080×1350 Tapsilog Plate + Carinderia Ticket) rendered to a visible `<img>` (long-press save) + Web Share API + `<a download>` + Copy Roast fallback for Facebook's in-app browser.
