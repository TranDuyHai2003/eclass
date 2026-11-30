---
name: farm-ghibli-look
description: Art bible for the Làng Bến Mây farm realm (components/world/scene/farm, lib/world/farm, scripts/farm-*.py, public/world/farm). Load before building or reviewing ANY visual of the farm map — models, sky, light, grass, trees, water, colors, post-processing, VFX — so every agent hits the same Ghibli-countryside × Rune Factory: Guardians of Azuma look within phone budgets. Farm map only.
---

# Làng Bến Mây — art bible

**Target:** anime countryside in the spirit of Ghibli films. The mood is gentle, nostalgic and warm, with harmonious colors. 3D forms follow the clean anime look of *Rune Factory: Guardians of Azuma*.

**IP rule:** learn principles only. Never use Ghibli or Rune Factory characters, creatures, logos, named buildings or iconic designs (no Totoro-like creature, no catbus). Every design must be original. Read `docs/ai-reviews/farm-map/PLAN.md` §7 and `LORE.md` first.

**Camera:**
- Default is third-person (eye-level beauty matters).
- Optional top-down planning mode for laying out the farm (readability matters).
- Judge every change in both views, in game, at morning and golden hour. Blender renders are not the judge.

## 1. Palette (sRGB hex; convert to linear in code)

| Role | Morning | Golden hour | Notes |
|---|---|---|---|
| Sky zenith → horizon | `#3E8FD6` → `#BFE3F5` | `#5B86C9` → `#F7D9A6` | gradient in a shader, never a stretched panorama |
| Cloud body / shadow belly / rim | `#FFFFFF` / `#B9C3E3` / `#FFF1C9` | `#FFF4E2` / `#C7A9C9` / `#FFC870` | belly is cool lilac, never grey |
| Grass light → dark (3–4 tones) | `#A9D86E` `#7FBF4F` `#5E9E45` `#3F7A3F` | warmer by +8° hue toward yellow | mix olive `#8FA34A` and cyan-green `#5FA88A` for variety |
| Soil / tilled furrow | `#9A6A45` / `#7A5236` | slightly redder | wet soil = darker and less saturated |
| Wood (honey) / dark beams | `#C8955B` / `#6B4A33` | | |
| Roof tile (indigo) | `#4E6A9E` with ridge `#3A4F7A` | | soft, not navy |
| Plaster / paper | `#F3EBDD` | | |
| Flowers | white `#FFFDF4`, butter `#F7DE7A`, blush `#F6B8C8`, sky `#A8D4F2` | | small specks only; keep saturation < 0.6 |
| Shadow tint | `#6E74B8` multiplied at 25–35% | `#7A6AA8` | shadows are cool blue-violet, NEVER black |
| Distant layers | lerp to horizon color by distance (aerial perspective) | | far hills are paler and bluer |

**Rules:**
- **Values:** near is darkest and highest-contrast; mid is medium; far is pale. Keep a clear 3-plane read.
- **Saturation:** cap about 0.65 for large areas. Saturated accents go only on small objects (flowers, lanterns, crops when ripe).
- **Temperature:** light is warm and shadow is cool. Golden hour shifts everything warm, but the shadows stay lilac.
- **Banned:** neon, pure black, pure white large areas (except clouds), heavy grey fog, desaturated "realistic" grading.

## 2. Light

- **Main light:** directional sun, warm (`#FFF1D6` morning / `#FFD29A` golden).
- **Fill:** hemisphere light, sky color above and grass bounce `#8FBF6A` below.
- **Toon ramp:** 3 bands with soft edges (`smoothstep` width about 0.08) plus a light-wrap of about 0.15 so terminators are soft, not hard cel.
- **Rim:** view-dependent rim on characters and canopy edges, warm, 0.2–0.35.
- **Shadows:** soft, low-resolution, stable; cache when the camera is still (see factory `__factoryShadow` pattern). Mix in a contact-darkening vertex AO baked in Blender (COLOR_0) so objects sit on the ground even without real shadows on low tier.
- **Bloom:** subtle, threshold high. Only on sun, lanterns and water glints.

### 2b. Each material answers light differently (ChatGPT research §3.1)

Do NOT put one 2-band toon shader on everything:

| Material | Light response |
|---|---|
| Characters (VRM) | 2–3 crisp cel bands |
| Grass | root→tip gradient, soft diffuse |
| Tree canopy | 2 broad soft shadow masses |
| Rock | 3 diffuse tones plus painted variation |
| Building | mostly smooth diffuse, selective cel |
| Ground | baked gradients, subtle light |
| Water | fresnel, painted bands, graphic highlights |
| Clouds | painted shading, directional relight |

The landscape stays soft and illustrative while characters stay crisp. Use cool→warm diffuse (Gooch 1998) instead of darkening toward black.

**Fog:** analytic distance + height fog. Fog color = sky horizon color in linear space, otherwise the horizon detaches.

| Mood | density σ (m⁻¹) | height falloff (m⁻¹) |
|---|---|---|
| Clear summer | 0.0015–0.003 | 0.015 |
| Humid afternoon | 0.003–0.006 | 0.020 |
| Morning mist | 0.006–0.015 | 0.040 |
| Rain | 0.008–0.020 | 0.015 |

## 3. Sky and clouds (shader)

**Cloud impostors:**
- Painted cloud cards relit by the sun. Atlas channels: R = painted occlusion, G = thickness, B = interior highlight, A = silhouette.
- Starting parameters:

  | Parameter | Range |
  |---|---|
  | Low clouds | 250–650 m up, 120–450 m wide, 60–250 m tall |
  | Distant layer | 600–1 500 m |
  | Layout | 6–12 clusters × 1–3 cards |
  | Drift | 0.5–3 m/s |
  | UV distortion | 0.005–0.025 |
  | Shape evolution | 30–180 s |

- Card budget: phone 8–24, laptop 16–36.


- Use a gradient dome plus 2–3 layers of **billboard cumulus**: textured cloud cards made procedurally (fbm noise clipped by a puff mask). This is cheap and looks painterly.
- Each card is lit by a ramp: sun-facing rim (`#FFF1C9`), white body, lilac belly. Cards drift very slowly (≤ 0.3 m/s at 300 m).
- Don't use raymarched volumetrics on phones. A "high" tier can add 1 low-step raymarch layer only if `__perf` stays in budget.
- Add a horizon haze band (warm) and sun glow.
- Read `components/world/fx/sceneLook.ts` / `SceneAtmos.tsx` first and reuse the existing atmosphere/LUT plumbing.

## 4. Grass, flowers, trees

**Grass:**
- Instanced blades or clumps (a 3–5-triangle blade or cross-quad clumps), color from a world-space noise across the 3–4 grass tones plus a per-instance tint.
- Wind is a vertex shader: `sway = sin(dot(worldXZ, windDir) * k - t * w) * gust(noise)` × tipHeight², so wind travels across the field in **waves** (Ghibli signature).
- LOD: density drops with distance. Beyond about 25 m, use a painted grass texture/shader on the ground. Budget (instances): phone 20–40k, laptop 40–90k, high 90–180k (see §8b).

**Flowers:** sparse instanced quads/meshes in clusters (Poisson), 2–3 colors per patch, never uniform.

**Trees:**
- Mesh-clump canopies: 3–6 soft lumps with jagged-but-rounded silhouettes, NOT spheres.
- Normals are pulled toward the canopy center so the whole crown shades as one soft mass.
- Lighter top and rim, darker underside. Vertex alpha drives wind sway, giving gentle canopy breathing.

**Bamboo:** jointed culms leaning slightly, with thin pointed leaves clustered at the tips. Sparse and airy.

## 5. Water (creeks, ponds, terraced channels)

- Flat plane with a toon water shader: depth tint (shallow cyan-green `#8FD6C8` → deep `#3F8FA8`), animated soft caustic/noise ripples, a foam line at shore and obstacles, sun glints (bloom), and a slight sky reflection by fresnel.
- Channel flow direction follows the terraces (flow UV scrolling).
- No real reflections or refraction on phones.

## 6. Models (Blender on server 99, `scripts/farm-*.py`)

- **Shapes:**
  - chunky, readable silhouettes, slightly exaggerated proportions (thick roofs, rounded beams), bevels for rim catch;
  - aim for 1 material plus vertex colors (palette × baked AO) and `glow_*` for lanterns;
  - follow the conventions in `scripts/farm-kit.py` and `scripts/hub-factory-gate.py`.
- **Eastern countryside, original:** curved tiled roofs, wooden engawa porches, paper doors, stone bases, straw/thatch barns, Eastern-style water wheels and windmills (no Dutch windmills), terraces, stone lanterns, rope fences.
- **Detail that reads at distance with few triangles:** tile rows with end caps, beam joints, moss at wall feet, roof-edge highlights.
- **Crops:** 5 growth stages, plus wilted (yellow-olive, drooping) and dead (dry brown, collapsed). Every stage is recognisable from the planning camera.
- **Budgets:**

  | Item | Triangles |
  |---|---|
  | House | ≤ 6k |
  | Prop | ≤ 800 |
  | Crop stage | ≤ 300 |
  | Tree LOD0 | ≤ 2.5k, plus LOD1 |

  Compress everything with meshopt `--lit`, and stay ≤ 120 draw calls on desktop mid and ≤ 80 on phone.

## 7. Post-processing and grading

- Order: tone map (ACES-like, gentle), then the per-season **LUT** (Xuân/Hạ/Thu/Đông; reuse the `factoryLut.ts` approach), then a light vignette.
- An optional painterly pass (Kuwahara-lite, 4 samples) is **high tier only** and must be measured. Off on phones.
- Seasons swap palettes via uniforms and LUT, not new textures.

## 8. Motion and VFX (calm)

- **Ambient:**
  - drifting petals or dandelion seeds (very slow, few);
  - fireflies at dusk;
  - butterflies near flowers;
  - bamboo rustle;
  - water glints;
  - cloud drift;
  - grass waves.
- Every ambient effect turns off with reduced motion, and nothing flashes more than 3 times per second.
- **Feedback:** soft "pop" squash on harvest, warm sparkle on water, dust puff on tilling. Short, soft, never loud.

## 8b. Seasons and budgets (ChatGPT research §6.4, §8, §12)

| | Spring | Summer | Autumn | Winter |
|---|---|---|---|---|
| Grass | short–medium | medium–tall | uneven | sparse |
| Sky | soft blue | saturated blue | pale blue | desaturated |
| Flowers | abundant | selective | sparse | rare |
| Wind | gentle | broad waves | stronger gusts | dry / cold |
| Fog | soft, humid | heat haze | morning mist | cold haze |

Author palettes in **OKLCH** (perceptual lightness). Set the value structure first, then saturation.

| Budget | Phone (30 fps) | Laptop iGPU (60 fps) | High |
|---|---|---|---|
| Internal pixels | 0.65–1.0 M | 1.0–2.1 M | 2.1–3.7 M |
| Draw calls (all passes) | 60–120 (our cap 80) | 100–200 (our cap 120) | 200–350 |
| Visible triangles | 100–250 k | 250–600 k | 0.6–1.2 M |
| Grass instances | 20–40 k | 40–90 k | 90–180 k |
| Shadow map | 1024² | 1024–2048² | 2048²+ |
| Grass shadows / SSAO / Kuwahara | off | near-only optional / optional / off | optional |
| GPU memory tracked | 64–128 MiB | 128–256 MiB | 256–512 MiB |

**Dynamic quality:** when GPU time goes over budget, degrade in this order:
1. painterly filter off
2. lower bloom resolution
3. lower internal resolution
4. less distant grass
5. smaller shadow map
6. simpler mid-distance trees
7. planar reflections off
8. less near grass

**Default stack:**
- WebGL2 forward, 3-color gradient sky, relit painted cloud impostors.
- Instanced opaque ribbon grass with a shared wave wind field.
- Mesh-clump trees with transferred canopy normals.
- Terrain from vertex color + biome maps.
- Hemisphere ambient + 1 sun, compact player-centered shadow map.
- Analytic fog, analytic water.
- 32³ LUT (season × time of day), mild tone map.
- Painterly filter and volumetrics off by default.

## 9. Review checklist (score each 0–2 from an in-game screenshot; ship ≥ 16/20)

1. Sky has big cumulus with lilac belly and warm rim.
2. Shadows are blue-violet, never black.
3. Three readable depth planes, with far hills pale and blue.
4. Grass moves in visible wind waves.
5. Greens are varied (3–4 tones, olive and cyan-green mixed).
6. Large-area saturation stays ≤ 0.65; accents are small.
7. Roofs and wood read as Eastern countryside and are original.
8. Tree canopies are soft masses, not spheres.
9. Crops show stage, wilted and dead clearly from the planning camera.
10. Phone: farm tiles readable, ≤ 80 draw calls, p95 within budget, reduced motion respected.

## 10. References to study (principles, not assets)

- Ghibli background art (e.g. Kazuo Oga's countryside backgrounds): cloud shapes, green variety, light through foliage.
- *Ni no Kuni* (Level-5 with Studio Ghibli): Ghibli feel translated to real-time 3D.
- GDC talks on *Guilty Gear Xrd* (anime 3D), *Zelda: Breath of the Wild* (stylized open-world light and grass), and Genshin Impact rendering talks (anime lighting and sky).
- Inigo Quilez articles (noise, fbm, clouds), *The Book of Shaders*, Maxime Heckel's blog (painterly and Kuwahara filters), Acerola videos (stylized grass and water).
- Our own pipeline: `docs/ai-reviews/factory-map/RESEARCH_RENDER_CODEX.md`, `components/world/fx/SceneAtmos.tsx`, `components/world/factory/factoryLut.ts`, `components/world/fx/glbToon.ts`.
- **Full research (recipes, GLSL, parameters):** `docs/ai-reviews/farm-map/RESEARCH_FARM_ART_CHATGPT.md`, from the ChatGPT conversation "WebGL Anime Farming Bible", 30/11. Read the relevant section before implementing a subsystem.
- **Key talks / papers cited there:**
  - miHoYo "Genshin Impact: Crafting an Anime Style Open World" (GDC 2021, gdcvault.com/play/1027539): the strongest anime-environment reference.
  - Sucker Punch "Procedural Grass in Ghost of Tsushima" (GDC 2021, gdcvault.com/play/1027033) and "Blowing from the West: Simulating Wind" (gdcvault.com/play/1027350).
  - "Real-Time Samurai Cinema" (SIGGRAPH 2021 Advances).
  - Guerrilla "Nubis" clouds (SIGGRAPH 2015 / 2017).
  - Nintendo "Change and Constant: Breaking Conventions with Breath of the Wild" (GDC 2017).
  - Gooch et al., "A Non-Photorealistic Lighting Model" (SIGGRAPH 1998).
  - Level-5 / Akihiro Hino interview on Ni no Kuni and Ghibli (Game Informer, 2012).
  - RPG Site interview with Rune Factory: Guardians of Azuma producer Hisashi Fujii.
