---
name: farm-ghibli-look
description: "Design, implement, or review the Làng Bến Mây farm map's original anime countryside visuals in Three.js r187 and WebGL2. Use for farm terrain, models, crops, vegetation, sky, lighting, water, grading, VFX, and in-game look-dev on phones and iGPU laptops."
---

# Làng Bến Mây art bible

Read §7 of [PLAN.md](../../../docs/ai-reviews/farm-map/PLAN.md), [LORE.md](../../../docs/ai-reviews/farm-map/LORE.md), and the relevant recipes in [RESEARCH_FARM_ART_CHATGPT.md](../../../docs/ai-reviews/farm-map/RESEARCH_FARM_ART_CHATGPT.md) before changing the look. Scope this skill to the farm scene, farm kit, and farm assets.

**Visual target.** Ghibli countryside gives us quiet color masses, humid depth, and wind you can see. *Rune Factory: Guardians of Azuma* gives us clean 3D anime silhouettes, readable crops, and distinct seasons. Study the countryside frames in Kazuo Oga's Ghibli background work for how paths, lit slopes, and tree masses guide the eye. Study *Ni no Kuni* for crisp character shapes against softer scenery, and *Azuma* for readable village forms and seasonal identity. Use these as visual references for the Bến Mây shader starting points below.

**Original IP only.** Use composition, color, materials, and motion principles. Create original characters, creatures, buildings, graphics, logos, and landmarks. Bến Mây's mountain terraces descend to Bến Nước and the sea of clouds. Cổng Mây frames the approach, bamboo and pine mark Rừng Lặng, and the original Bánh Xe Mùa links wind, water, and the stalled seasons. Its rotor state follows the story.

**Camera.** Default to third-person at player eye level. Planning mode is an oblique view from above, with 90° yaw steps. Keep tile edges, selection outlines, wet/dry soil, and crop silhouettes readable at phone size in both views. Judge the map in-game in morning and golden light.

## 1. Palette in OKLCH

Hex is the sRGB authoring input. OKLCH shows the same swatch (L on 0–1, C as chroma, h in degrees). Author edits in OKLCH, reduce C to fit the sRGB gamut, and export hex. Convert hex once with §3's color rules. These are input swatches, so the graded screenshot is evaluated separately.

| Role | sRGB | L | C | h° |
|---|---|---:|---:|---:|
| Morning sky zenith | `#3E8FD6` | 0.633 | 0.133 | 248 |
| Morning sky middle | `#82C1E3` | 0.781 | 0.081 | 233 |
| Morning sky horizon | `#BFE3F5` | 0.896 | 0.045 | 230 |
| Morning sunward haze | `#F5E5CD` | 0.928 | 0.036 | 78 |
| Golden sky zenith | `#5B86C9` | 0.618 | 0.113 | 259 |
| Golden sky middle | `#B5BFD9` | 0.805 | 0.038 | 269 |
| Golden sky horizon | `#F7D9A6` | 0.898 | 0.074 | 81 |
| Golden sunward haze | `#F8C79E` | 0.863 | 0.078 | 61 |
| Morning cloud body | `#FFFFFF` | 1.000 | 0.000 | — |
| Morning cloud belly | `#B9C3E3` | 0.820 | 0.046 | 272 |
| Morning cloud rim | `#FFF1C9` | 0.959 | 0.054 | 91 |
| Golden cloud body | `#FFF4E2` | 0.971 | 0.026 | 80 |
| Golden cloud belly | `#C7A9C9` | 0.771 | 0.056 | 324 |
| Golden cloud rim | `#FFC870` | 0.864 | 0.123 | 78 |
| Morning sun | `#FFF1D6` | 0.962 | 0.038 | 84 |
| Golden sun | `#FFD29A` | 0.890 | 0.088 | 72 |
| Grass bounce | `#8FBF6A` | 0.751 | 0.125 | 133 |
| Grass light | `#A9D86E` | 0.826 | 0.144 | 129 |
| Grass mid-light | `#7FBF4F` | 0.737 | 0.159 | 134 |
| Grass mid-dark | `#5E9E45` | 0.636 | 0.139 | 138 |
| Grass dark | `#3F7A3F` | 0.524 | 0.109 | 144 |
| Grass olive | `#8FA34A` | 0.681 | 0.118 | 120 |
| Grass cyan-green | `#5FA88A` | 0.675 | 0.087 | 166 |
| Dry soil | `#9A6A45` | 0.566 | 0.081 | 58 |
| Dry furrow | `#7A5236` | 0.476 | 0.068 | 55 |
| Wet soil | `#6E5040` | 0.459 | 0.048 | 49 |
| Wet furrow | `#563E33` | 0.387 | 0.038 | 46 |
| Honey wood | `#C8955B` | 0.706 | 0.097 | 69 |
| Dark beam | `#6B4A33` | 0.440 | 0.057 | 56 |
| Indigo tile | `#4E6A9E` | 0.526 | 0.089 | 262 |
| Indigo ridge | `#3A4F7A` | 0.431 | 0.076 | 264 |
| Plaster | `#F3EBDD` | 0.943 | 0.021 | 82 |
| Paper | `#FBF5E6` | 0.971 | 0.021 | 89 |
| Stone | `#A9A69E` | 0.725 | 0.012 | 90 |
| White flower | `#FFFDF4` | 0.993 | 0.012 | 96 |
| Butter flower | `#F7DE7A` | 0.901 | 0.124 | 96 |
| Blush flower | `#F6B8C8` | 0.844 | 0.074 | 2 |
| Sky flower | `#A8D4F2` | 0.849 | 0.062 | 238 |
| Morning lilac shadow tint | `#6E74B8` | 0.583 | 0.104 | 279 |
| Golden lilac shadow tint | `#7A6AA8` | 0.565 | 0.095 | 295 |
| Shallow water | `#8FD6C8` | 0.825 | 0.074 | 181 |
| Deep water | `#3F8FA8` | 0.611 | 0.086 | 221 |
| Foam | `#E8F4DE` | 0.952 | 0.032 | 131 |
| Lantern paper glow | `#FFCF8A` | 0.881 | 0.102 | 76 |
| Wilted crop | `#A99A4A` | 0.683 | 0.103 | 99 |
| Dead crop | `#6A503B` | 0.453 | 0.048 | 60 |

**Daylight value structure.** Check large groups in grayscale at thumbnail size. These are starting OKLCH L ranges for broad patches in the screenshot, excluding small highlights and deep contact creases.

| Plane | Value and edge structure |
|---|---|
| Near | L 0.35–0.75. Deepest grounding and widest value span. Keep the path, playable tiles, character, and tool targets sharp. |
| Mid | L 0.50–0.80. Group house, terraces, and groves into large masses. Use one strong landmark silhouette and simplify fine detail. |
| Far | L 0.68–0.90. Bring hills toward the local horizon hue, cooler in clear air and gently peach-hazed sunward at sunset. Compress local contrast and C, keeping ridge silhouettes just distinct enough to count layers. |

Start grass around C 0.07–0.15, with the brightest green tips near 0.16. Keep broad landscape surfaces around ≤0.65 HSV saturation in sRGB, including after grading. Treat the morning zenith swatch as an overhead endpoint and keep lower sky colors softer. Flowers stay below 0.60 HSV saturation. Reserve the strongest accents for small flowers, ripe produce, and lanterns. For golden light, start by rotating grass h about −8° toward yellow and soil a few degrees toward red in OKLCH. Keep the cast-shadow tint lilac.

## 2. Shape and composition

| Do | Don't |
|---|---|
| Paint olive on dry slopes, cool green near water, and dark grass at roots. Grade blade density toward paths and plot edges. | Flat single-tone grass, evenly distributed flowers, or a carpet of identical blades. |
| Build crowns from 3–6 readable irregular lobes, with small silhouette breaks and gaps where branches meet. Give pine tiers and bamboo airy tips. | Spheres for canopies, identical rounded blobs, or crisp bands across every leaf. |
| Use blue-violet fill under eaves, cool green under foliage, and small grounded contact shadows. | Black shadows, ink around every grass blade, or doubled AO. |
| Give Bánh Xe Mùa a braced timber frame, stone feet, a curved tiled cap, and an original woven-bamboo rotor. Route channels down the terraces. | Dutch windmill towers and sail silhouettes, or recognizable landmarks from the reference games. |
| Shape terrace steps and banks first. Use a worn path, moss at wall feet, rope fences, planted edges, and small clusters around work areas. Leave quiet space around tile targets. | An empty ground plane with props on top, or dense decoration that hides routes and tiles. |
| Spend contrast at the farmhouse, bridge, and crops. Keep plaster cream, soil warm, and flowers in open clusters of 2–3 colors. | Harsh saturation, neon greens, grey blanket fog, or bloom on ordinary white surfaces. |

**Asset contract.** Blender on server 99 is the procedural kit workflow. Follow `scripts/farm-kit.py` when available and `scripts/hub-factory-gate.py` for the shared export conventions. Use a ground-center origin and Blender −Y front (Three.js +Z). One plot is 1 m. Use `fk_*` for kit nodes and `cr_<crop>_<1..5|wilt|dead>` for crops. Preserve the crop height offset from the kit manifest. Give healthy, wilted (yellow-olive and drooped), and dead (brown and collapsed) crops distinct silhouettes and values. Read them at the phone's planning zoom.

**Painted textures, not flat color alone (user rule, 30/11).** Flat vertex color by itself reads cheap. Give hero and close-range surfaces painted, tileable anime-style textures generated with Codex. Run `codex exec --skip-git-repo-check --sandbox workspace-write -C <out dir> "<brief>" < /dev/null`, adding `-i ref.png` for a reference. Good candidates are wood grain, plaster, roof tiles, mossy stone, soil furrows, bark, bamboo skin, straw rope, lantern paper, leaf/petal cards with alpha, cloud atlases and carved signs. Keep sources in `blender-src/`. Multiply the texture over palette × AO, and pack textures into shared 1024–2048 atlases so draw calls don't grow. Ship WebP/KTX2 via `worldAsset()` and the CDN. Textures are painted, never photographic, and stay inside the §1 palette.

Use one white `fk_paint` material with linear `COLOR_0.rgb` = palette × baked AO (× the atlas texture where one exists), and `glow_*` for lantern parts. Kit `COLOR_0.a` is wind weight. Read it in vertex deformation and keep opaque output alpha at 1. Use bevels, roof end caps, beam joints, and moss where they survive the play camera. Export GLB with meshopt `--lit` and check the triangle count in the exported manifest.

| Production mesh | Triangle cap |
|---|---:|
| House | 6,000 |
| Prop | 800 |
| Crop stage | 300 |
| Tree LOD0 | 2,500, with an authored LOD1 |

F0.1 brought the kit inside budget: `fk_house` 5,948 tris, every crop stage ≤ 300 (single-sided crop leaves drawn with a double-sided bed material, 20-face fruit), and authored tree LOD1 (`fk_tree_*_l1`, 876 tris) for hill trees. Each face also carries a surface kind in TEXCOORD_0.x ((kind + 0.5) / 16) that the game uses for painted detail textures (`farmDetail.ts`).

## 3. Three.js r187 pipeline

- Share one farm preset for season, time, weather, and wind. Feed sky, clouds, sun/hemisphere, fog, water, vegetation, and grade from it. Give the farm one sun and one sky when wiring it into `WorldClient`.
- Use Linear-sRGB for shading and blending. With standard Three.js color management, `new THREE.Color("#…")` decodes hex. Set color textures to `SRGBColorSpace` and packed masks, depth, normals, and LUTs to `NoColorSpace`. Use highp for world position, depth, fog, and wave phases.
- Render forward into the composer. Reuse `sceneLook.ts` and the existing `SceneAtmos.tsx` effect for depth fog and HDR grade. Keep the chain `linear scene → SceneAtmos (fog, then grade) → optional HDR bloom → Neutral tone map → sRGB output`. Keep the existing optional vignette mild and grade with one look. Preserve the same fog and palette on the low composer path.
- Use `sceneLook` for the farm base look and `setAtmosOverride` for farm-specific runtime updates. Set `day` off for the farm preset path so the existing `DAY` branch leaves the matched fog colors intact. Clear the override on exit. Reuse `factoryLut.ts`'s encoding and texture layout. Build farm-specific curves and material palettes.
- Snippets are ShaderMaterial or Effect building blocks. With `glslVersion: THREE.GLSL3`, declare matching `in`/`out` varyings and an explicit fragment output. In composer materials write scene-linear color, leaving display conversion to the final output. Custom shaders receive shadows through r187 chunks and uniforms or a built-in material patch. For `onBeforeCompile` variants, use distinct `customProgramCacheKey` values for distinct shader code.
- Reuse `glbToon.ts`'s shared materials and `glow_*` treatment. Use the selective material responses in §6. The stock `toonize` conversion applies its shared two-band gradient to every ordinary submaterial. Keep the VRM/MToon character path and pick the farm response per mesh group.

## 4. Sky and relit cloud impostors

Share this linear sky base with fog and water. `uSunDir` is the normalized world-space direction **toward** the sun. `uHorizon`, `uSunHorizon`, `uMidSky` and `uZenith` are linear RGB from the preset. `uSunColor` is the linear sun tint and `uSunVis` is the day/weather sun strength, from 0 to 1. `ray` is normalized and points from the viewer into the sky.

```glsl
vec3 horizon(vec3 ray) {
    float sunward = pow(max(dot(ray, uSunDir), 0.0), uSunPow);
    return mix(uHorizon, uSunHorizon, sunward);
}
vec3 skyBase(vec3 ray) {
    float h = clamp(ray.y, 0.0, 1.0);
    vec3 low = mix(horizon(ray), uMidSky, smoothstep(0.0, 0.36, h));
    return mix(low, uZenith, smoothstep(0.25, 1.0, h));
}
// Sky draw only. Water calls skyBase and adds its own glint.
float mu = max(dot(ray, uSunDir), 0.0);
float disk = smoothstep(cos(0.011), cos(0.008), mu);
vec3 sky = skyBase(ray) + uSunColor * uSunVis * (2.0 * disk + 0.12 * pow(mu, 64.0));
```

Start `uSunPow` at 5–8. Use a camera-centered sky dome drawn at far depth (set `gl_Position.z = gl_Position.w` for conventional depth) with `depthWrite: false`. Keep it out of the geometry depth used for fog. Place cards inside the active camera's far range (the shared camera starts at 1,000 m), or draw distant cards in a background layer with its own projection range and world-relative positions. When looking down from Cổng Mây or the terraces, use a separate broad sea-of-clouds layer below the village.

Paint 8–12 original cumulus silhouettes in a padded 1024² data atlas (2048² optional). Use broad lobes, flatter bases, asymmetry, and deliberate gaps between clusters. Pack R = painted occlusion (1 dark), G = thickness (1 thick), B = interior highlight (1 bright), A = silhouette opacity. Use mips with enough padding for the chosen UV offset and sample inside tile gutters. Limit stacked overlap, fit card geometry to the silhouette, and use fixed or yaw-only billboards. With standard alpha blending, draw back-to-front with `depthTest: true` and `depthWrite: false`. Batch only when depth order and pixel cost stay acceptable.

```glsl
vec4 cloud(vec2 uvLocal, vec3 right, vec3 up, vec3 forward, vec3 ray) {
    float phase = 6.283185 * uCloudTime / uCloudPeriod;
    vec2 warp = uCloudWarp * sin(vec2(uvLocal.y, uvLocal.x) * 4.0 + vec2(phase, -phase));
    vec2 atlasUV = uTileOrigin + (uvLocal + warp) * uTileSize;
    vec4 m = texture(uCloudData, atlasUV);
    vec3 n = normalize(vec3((uvLocal.x - 0.5) * 1.4, (uvLocal.y - 0.5) * 1.1, 1.0));
    vec3 N = normalize(right * n.x + up * n.y + forward * n.z);
    float ndl = dot(N, uSunDir);
    float paint = clamp(1.0 - m.r + 0.20 * m.b, 0.0, 1.0);
    float lit = mix(paint, 0.5 + 0.5 * ndl, uCloudRelight * uSunVis);
    vec3 rgb = mix(uCloudBelly, uCloudBody, smoothstep(0.25, 0.72, lit));
    float edge = (1.0 - m.g) * (1.0 - m.g);
    float facing = max(smoothstep(0.0, 0.75, ndl), 0.65 * pow(max(dot(ray, uSunDir), 0.0), 8.0));
    rgb = mix(rgb, uCloudRim, edge * facing * uRimGain * uSunVis);
    return vec4(rgb, m.a);
}
```

Pass unwarped card-local `uvLocal` in 0–1 with +Y up and an orthonormal world basis. `uTileOrigin` and `uTileSize` map the unpadded tile into atlas UVs. Reserve transparent gutters beyond it for `uCloudWarp` and the mip footprint. `uCloudTime` is seconds and `uCloudPeriod` is positive. For hero clouds, replace the proxy `n` with a decoded tangent-space normal sampled at `atlasUV` in a second data atlas. Start `uCloudRelight` at 0.30–0.45 and `uRimGain` at 0.2–0.45. The rim can be warmer and lower in L than the lit body at golden hour. Distant cards can take some `horizon(ray)` tint in their shader since they leave depth clear.

| Control | Starting range |
|---|---|
| Low cumulus, relative to the village | 250–650 m altitude, 120–450 m wide, 60–250 m high |
| Distant layer | 600–1,500 m altitude, subject to sky draw range |
| Composition | 6–12 clusters × 1–3 cards within the visible card budget |
| Motion | 0.5–3 m/s across layers. Use the lower end for near cards and check angular drift at eye level. |
| Shape variation | UV offset 0.005–0.025 in tile space, evolution period 30–180 s |

## 5. Ground, grass ribbons, and shared wind

Paint the terrain first. Put broad color variation at 10–30 m, meadow/humidity patches at 2–8 m, and brush or moss marks at 0.3–2 m near the player. Use world XZ, terrain vertex colors and/or a biome map. Grass and grass-covered ground sample the same field. Mask the field out of path centers, crop beds, under buildings, and open water. Cluster flowers and taller grass at fences and moist banks.

Use opaque tapered ribbons with 3–5 triangles near and 1–3 mid. Stand them upright with a stable random yaw, height 0.10–0.45 m, and base width 0.012–0.055 m. In `InstancedBufferGeometry` use `aOffset: vec3` for the chunk-local root and `aParams: vec4` for yaw, height, width, seed. Instance and frustum-cull batches over roughly 8–12 m cells, consolidate compatible cells as needed to meet draw caps, and include all instance roots and maximum sway in CPU bounds. Update shared uniforms outside React reconciliation.

```glsl
// uWindDir is normalized on CPU. uWindStrength is 0–1.2, uWindTime is seconds.
float windField(vec2 p) {
    vec2 side = vec2(-uWindDir.y, uWindDir.x);
    float a = dot(p, uWindDir), b = dot(p, side);
    return 0.55 + 0.30 * sin(6.283185 * (a / 14.0 - 0.35 * uWindTime))
                + 0.15 * sin(6.283185 * (a / 5.5 + b / 9.0 - 0.62 * uWindTime));
}
// Vertex recipe for translation-only chunks. position.y is normalized blade height.
float h = clamp(position.y, 0.0, 1.0);
vec3 root = (modelMatrix * vec4(aOffset, 1.0)).xyz;
float gust = windField(root.xz);
float yaw = aParams.x, H = aParams.y;
vec3 p = position * vec3(aParams.z, H, aParams.z);
p.xz = mat2(cos(yaw), sin(yaw), -sin(yaw), cos(yaw)) * p.xz;
float flutter = 0.02 * sin(4.0 * uWindTime + 6.283185 * aParams.w);
float bend = uWindStrength * (0.35 * gust + flutter);
p.xz += uWindDir * (bend * h * h * H);
p.y -= 0.30 * H * bend * bend * h * h;
gl_Position = projectionMatrix * modelViewMatrix * vec4(aOffset + p, 1.0);
```

Run the same field at the stem or crown anchor for wheat, rice, bamboo, and canopies. The primary gust travels ~4.9 m/s. Vary wavelength around 10–20 m and frequency around 0.2–0.4 Hz if the shot needs a slower sweep. Keep bend rooted at h=0. Use smaller crown motion (0.03–0.10 m at full weight) and correlate light petal drift with wind direction.

```glsl
// Sample at the root and pass color/gust to the fragment. uNoise is a tiling data texture.
float n = texture(uNoise, root.xz / 18.0).r;
vec3 meadow = mix(uGrassDark, uGrassMidDark, smoothstep(0.10, 0.48, n));
meadow = mix(meadow, uGrassMidLight, smoothstep(0.40, 0.85, n));
meadow = mix(meadow, mix(uGrassOlive, uGrassCyan, wet01), 0.25);
vec3 rootColor = meadow * (0.83 + 0.08 * aParams.w);
vec3 tipColor = mix(meadow, uGrassLight, 0.55) * (0.96 + 0.08 * gust);
// Fragment using interpolated h/rootColor/tipColor. Bias diffuse normals toward world up.
vec3 grass = mix(rootColor, tipColor, smoothstep(0.08, 0.95, h));
```

`wet01` is the authored dry-to-moist biome mask. For distant terrain use the same `meadow` calculation at world XZ and bias it toward the average lit ribbon color. Use grass LOD in world distance with a 3–5 m overlap and stable seeded ranks. Shrink the outgoing subset or use stable dithered clipping rather than blended grass. Test the cutoff while walking.

| Distance | Phone blades/m² | iGPU blades/m² |
|---|---:|---:|
| 0–10 m | 35–70 | 60–120 |
| 10–20 m | 12–25 | 25–60 |
| 20–25 m | 2–6, then terrain | 6–15 |
| Beyond 25 m | Painted terrain | Painted terrain by default. Thin to 1–4 by 40 m if geometry extends out, with terrain only by 70 m. |

Use the lower end where crops, trees, and buildings compete for triangles. For example, 40k five-triangle blades already use 200k triangles before the rest of the scene. In planning view, thin blades by projected size and keep short growth on margins so plot status stays clear.

## 6. Light, canopy normals, and shadows

Use one warm directional sun and hemisphere fill. For stock materials, start `DirectionalLight.intensity` at 1.5–2.5 and `HemisphereLight.intensity` at 0.7–1.1, then balance against exposed plaster and lilac shade. The hemisphere uses muted sky color above and `#8FBF6A` bounce below. For custom illustrative materials use the authored shade/lit endpoints below. Treat `sunVis` as direct-light visibility (0–1) from the shadow map where available.

| Surface | Light response and starting values |
|---|---|
| Character (VRM/MToon) | 2–3 clean bands. For a custom ramp on wrapped diffuse, try thresholds 0.38 and 0.70, widths 0.03–0.06. Keep face/skin readable and place warm rim mainly on hair or shoulders. |
| Building / props | Mostly smooth diffuse with wrap 0.10–0.18. Reserve broad soft bands for roof edges or trim. Keep small contact shadows at joints/eaves. |
| Rock | Three muted painted tones with thresholds 0.35 and 0.68, widths 0.08–0.14. Put moss on upward-facing or moist surfaces. |
| Terrain / grass | Baked or biome gradients dominate. Grass uses root-to-tip color and soft diffuse with wrap 0.20–0.35 and shading normals biased up. |
| Canopy | Two large masses with wrapped diffuse and soft thresholds. Keep a lighter crown and cooler underside. |
| Clouds / water | Clouds use painted relight in §4. Water uses the directional highlights and sky in §8. |

Bake canopy normal transfer offline, preserving the irregular silhouette. Use one shared proxy for tightly overlapping lobes, or blend neighboring lobe proxies for widely spread crowns. For each corner, in Blender object space, use the gradient of an ellipsoid, then export the resulting custom split normals. The outward vector is `P - center`. Keep original trunk and branch normals. Start with the prototype's 0.65 blend, raising it toward 0.85 for leaf cards.

```text
proxy = normalize((P - center) / (radii * radii))
normalOut = normalize(mix(normalOriginal, proxy, transferWeight))
```

```glsl
// N, L, V are normalized world vectors. V points toward the viewer.
float wrapped = clamp((dot(N, L) + uWrap) / (1.0 + uWrap), 0.0, 1.0);
float w = max(uBandWidth, 1.5 * fwidth(wrapped));
float mass = smoothstep(uBandCenter - 0.5*w, uBandCenter + 0.5*w, wrapped);
vec3 cool = albedo * mix(vec3(1.0), uLilacTint, uLilacMix) * uShadeLevel;
vec3 warm = albedo * uSunColor * uLitLevel;
vec3 col = mix(cool, warm, mass * sunVis);
float rim = pow(1.0 - clamp(dot(N,V), 0.0, 1.0), 3.0);
col += uSunColor * rim * smoothstep(-0.2, 0.65, dot(N,L)) * uRimStrength * sunVis;
```

For canopy start `uWrap` 0.30–0.40, `uBandCenter` 0.47, `uBandWidth` 0.20–0.30. For a general soft toon edge start at width 0.08. For lilac start `uLilacMix` 0.25–0.35, `uShadeLevel` 0.75–0.95, and `uLitLevel` 1.0–1.2. `albedo` includes authored vertex palette × AO once. Use material-specific cool endpoints if the tint muddies foliage or skin. For smooth surfaces use `wrapped` in place of `mass`. Lower or lift the authored shade endpoint to match the hemisphere, as the endpoints already supply indirect light. Start `uRimStrength` at 0.05–0.15 for foliage and 0.08–0.20 for hair. Use 0.20–0.35 selectively for a hero rim in golden backlight.

Use a compact player-centered PCF shadow map. Start with a 40 m footprint, 1024², and normalBias around 0.01–0.025 m. Snap to light-space texels, then check contact at both camera angles. Follow the `__factoryShadow` cache pattern and refresh on sun, caster, or shadow-region changes. Casters that sway need compatible depth deformation or a static simplified proxy. Phone grass casts no individual shadows. Baked contact AO and soft blobs supply grounding. Use additional AO only where it leaves baked corners readable.

## 7. Height fog matched to the horizon

Set `SceneLook.fog.away/sunward` from the same `uHorizon/uSunHorizon` inputs as the sky and keep `sunPow` equal. At anchor times pass the same hex strings to both. During transitions lerp the same linear colors for sky and fog, updating both from the farm preset. `density` is `uDens` (m⁻¹ at `y0`), `height` is H (m), and the shader uses `uInvH = 1 / H`. Start `uStart` at 8–20 m, `uY0` at creek/terrace datum and `uMax` at 0.75–0.90. Tune with a near crop row and multiple far ridges in frame. For mist over planning tiles use a soft yard cap if required.

| Condition | Density σ (m⁻¹) | H (m) |
|---|---:|---:|
| Clear summer | 0.0015–0.003 | 67 |
| Humid afternoon | 0.003–0.006 | 50 |
| Morning mist | 0.006–0.015 | 25 |
| Rain | 0.008–0.020 | 67 |

`SceneAtmos` already integrates an exponential profile from perspective depth with clamped endpoints and applies `uStart` as a distance weight. Start there. If a view crosses `uY0` or long start offsets cause visible seams, use the exact clamped integral below (same uniforms). For an actual orthographic planning camera, reconstruct with inverse projection and camera world matrices. Use the pixel's transverse view-space offset at view z=0 as its ray origin and parallel camera-forward rays. Keep the existing perspective path for oblique perspective. With conventional WebGL depth, unproject `vec4(uv*2.0-1.0, depth*2.0-1.0, 1.0)` by the inverse projection, divide by w, then apply the camera world matrix to the hit.

```glsl
float expMean(float x) { return x < 1e-3 ? 1.0 - 0.5*x : (1.0 - exp(-x)) / x; }
float layerMean(float a, float b) {
    float lo = min(a,b), hi = max(a,b);
    if (hi <= 0.0) return 1.0;
    if (lo >= 0.0) return exp(-lo*uInvH) * expMean((hi-lo)*uInvH);
    return mix(expMean(hi*uInvH), 1.0, -lo/(hi-lo));
}
// ray points from origin ro to surface, d is traveled world distance.
float s = min(d, uStart);
float a = ro.y + ray.y*s - uY0, b = ro.y + ray.y*d - uY0;
float fog = min(uMax, 1.0 - exp(-uDens * (d-s) * layerMean(a,b)));
col = mix(col, horizon(ray), fog);
```

Treat this as scene fog on opaque depth, including the water surface. Keep sky depth clear and apply fog once. Test horizon alignment away from the sun, sunward, and at high camera altitude.

## 8. Toon water

Use planes fitted to banks, ponds, and individual terrace levels. Phone baseline is opaque shaded water with a baked vertical thickness `depthM = max(surfaceY - bedY, 0)` and baked shore/rock distance `shoreM` as attributes or a small bank texture. Fake visible bed color in shallows with painted tint or local props. Depth bands follow bed thickness, while foam width follows shore distance. For optional dynamic intersections, sample opaque depth from a separate source and reconstruct both positions in view space. Never sample an attached depth texture. Use a separate mask or small ripple meshes for moving obstacles on phones.

```glsl
// uFlowDir is a unit XZ vector, uWaterTime in seconds, uFlowSpeed in m/s.
vec2 p = worldPos.xz;
vec2 side = vec2(-uFlowDir.y, uFlowDir.x);
vec2 g = uFlowDir * 0.052 * cos(3.70 * (dot(p,uFlowDir) - uFlowSpeed*uWaterTime));
g += side * 0.047 * cos(7.85 * (dot(p,side) - 0.18*uFlowSpeed*uWaterTime));
vec3 N = normalize(vec3(-g.x, 1.0, -g.y));
vec3 V = normalize(cameraPosition - worldPos); // use -cameraForward for orthographic
float middle = smoothstep(0.10, 0.22, depthM);
float deep = smoothstep(0.40, 0.65, depthM);
vec3 col = mix(mix(uShallow, mix(uShallow,uDeep,0.5), middle), uDeep, deep);
float fres = 0.025 + 0.975 * pow(1.0 - clamp(dot(N,V),0.0,1.0), 5.0);
col = mix(col, skyBase(reflect(-V,N)), fres * uReflectGain);
float n = texture(uNoise, (p - uFlowDir*uFlowSpeed*uWaterTime) * 2.0).r;
float width = mix(0.05, 0.15, n);
float foam = (1.0 - smoothstep(width, width + 0.04, shoreM)) * uFoamGain;
col = mix(col, uFoamColor, foam * smoothstep(0.32, 0.60, n));
vec3 halfVec = V + uSunDir;
float spec = dot(N, halfVec * inversesqrt(max(dot(halfVec,halfVec), 1e-5)));
float glint = smoothstep(0.965, 0.994, spec) * smoothstep(0.70, 0.90, n);
col += uSunColor * glint * uGlintGain * uSunVis;
```

`uShallow` and `uDeep` start at the table colors. Scale depth thresholds down for shallow paddies. Start `uReflectGain` at 0.35–0.60 (creek) or 0.60–0.85 (still water), `uFlowSpeed` at 0.15–0.45 m/s downstream (creek) and 0–0.05 for still water. Set `uFoamGain` to 0.3–0.65 at creek rocks and rapid banks, 0–0.15 for sheltered ponds, and zero for paddies. Start `uGlintGain` at 0.2–0.8, with sparse stronger HDR flecks if bloom is enabled. Add stretched, flow-aligned strokes or weak caustic-like bed tint where depth allows. Keep phone reflection analytic and use a small 16–32 ripple pool for events. Freeze water time and suppress moving glints in reduced motion.

## 9. Seasons, time, and the 32³ LUT

| Season | Vegetation and ground | Sky and motion |
|---|---|---|
| Xuân | Short–medium fresh greens, moist soil, abundant pale blossoms | Soft blue, humid haze, gentle wind |
| Hạ | Medium–tall layered greens, selective flowers | Clearer blue, broad wind waves, summer haze |
| Thu | Uneven ochre grass, russet accents, sparse flowers | Pale blue, stronger gusts, valley mist |
| Đông | Sparse vegetation, exposed wood, cool wet/frozen ground | Low-chroma sky, blue haze, sparse dry wind |

Key each season at morning, noon, golden hour, and blue hour/night. Start review times at 08:00, 12:00, 17:30, and 19:30 in scene time. Use scene-clock equivalents if day lengths differ. Interpolate sun heading, sky/fog colors, light/fill, and material uniforms with eased transitions. Golden warms direct light and keeps lilac fill. Blue hour drops sun intensity and shifts ambient sky/fog cooler, letting lanterns lead. Drive weather separately through fog and light. Reuse textures and vary palette, species/density presets, and grading.

**Bake.** Use `factoryLut.ts`'s log2 HDR domain [−10,+5], R-fast indexing `4*((b*32 + g)*32 + r)`, and one texture per season × time key. At lattice point `t = [r,g,b]/31` decode `rgb = exp2(-10 + 15*t)`, apply artist grade to linear RGB, and store `clamp((log2(max(rgbGraded, exp2(-10))) + 10)/15, 0, 1)` plus alpha 1. Start from mild parameter grade (contrast 0–0.06, vibrance 0–0.10, saturation 0.90–1.02, colored lift around 0.002–0.008). Use small hue-band adjustments on grasses and soils, taper them near neutrals, and preserve skin and gameplay marker hues. Protect HDR glints, white plaster, and cloud body from clipping.

```glsl
// SceneAtmos already exposes uLut and uLutLog = vec2(-10, 5).
vec3 sampleFarmLut(highp sampler3D lut, vec3 rgb) {
    float stops = uLutLog.y - uLutLog.x;
    vec3 t = clamp((log2(max(rgb, vec3(1e-6))) - uLutLog.x) / stops, 0.0, 1.0);
    vec3 enc = texture(lut, (31.0*t + 0.5) / 32.0).rgb;
    return exp2(uLutLog.x + enc * stops);
}
```

Use a `Data3DTexture` with RGBA half floats (Uint16Array from `DataUtils.toHalfFloat`), linear min/mag, clamp all axes, no mips, unpackAlignment 1, and `NoColorSpace`. A 32³ RGBA16F table uses 256 KiB. Keep the active pair resident and dispose evicted textures. Within the existing effect on mid/high, use one lookup at an anchor and blend two decoded outputs with eased `uLutMix` during transitions. Extend the existing uniform path only for the second texture. Phone uses interpolated `SceneLook.grade` uniforms by default, or the same LUT path if profiled to fit. The LUT replaces the parameter grade when active. Compare a neutral ramp, crop markers, and HDR samples across both paths.

Keep screen-space AO off on phones and optional elsewhere. Keep laptop grass shadows limited to nearby clumps when they fit the budget. Bloom starts at threshold 1.0–1.3 and small strength (about 0.08–0.20 in a normalized bloom mix). Check that only the sun, lanterns, and small water glints contribute. Phone uses local glow or reduced bloom if it fits. Keep painterly filtering and volumetrics off by default. Treat any high-tier Kuwahara experiment as a measured, weak background effect. Start at four taps and mask out characters and UI.

## 10. Budgets and adaptive quality

| Metric | Phone (30 fps) | iGPU laptop (60 fps) | High (60 fps) |
|---|---:|---:|---:|
| Internal pixels | 0.65–1.0 M | 1.0–2.1 M | 2.1–3.7 M |
| Draw calls, all passes | ≤80 | ≤120 | 200–350 |
| Visible main-pass triangles | 100–250k | 250–600k | 0.6–1.2M |
| Visible grass instances | 20–40k | 40–90k | 90–180k |
| Visible sky cloud cards | 8–24 | 16–36 | 24–48 |
| Shadow map | 1024² | 1024²–2048² | 2048²+ |
| Tracked GPU resources | 64–128 MiB | 128–256 MiB | 256–512 MiB |
| GPU p95 target | ≤25 ms | ≤14 ms | ≤14 ms |
| Frame time target | 33.3 ms | 16.7 ms | 16.7 ms |

Treat the ranges as planning envelopes. Draw caps count shadows, water, and postprocessing. Set DPR from internal pixel count (`CSS width × height × DPR²`), cull chunks, instance repeats, and use GPU-compressed shared KTX2 atlases. With HDR targets verify framebuffer completeness on phones. Use the composer's LDR-compatible fallback with bounded colors and local glows if needed.

**Adaptive ladder.** Use the existing `WorldClient` `PerformanceMonitor`, `renderDpr` and `qualityStep`, with the current ~9 s load grace, ≥5 s sustained decline, and ≥15 s recovery. Keep one controller. For tuning, use 2 s windows and GPU p95 when available (25/14 ms budget). Use paced frame gaps and CPU p95 when GPU timings are unavailable. Keep recovery at least 20% below the GPU limit when measured, promote one step at a time, and keep the user tier as the ceiling.

```text
// Feed the existing controller. Reset duration on neutral windows and after changes.
budgetGPU = phone ? 25 : 14
budgetFrame = 1000 / targetFPS
slow = gpuP95 > budgetGPU OR cpuP95 > budgetFrame OR sustainedMissedFrames
headroom = (gpuP95 unavailable OR gpuP95 < 0.8 * budgetGPU)
           AND cpuP95 < 0.8 * budgetFrame AND stableTargetFPS
if autoQ and sceneReadyFor(9s):
    if slowFor(5s): applyNextCheaperStep()
    if headroomFor(15s): undoOneStepUpToUserTier()
```

Use valid GPU samples for the GPU comparison. Derive missed frames against the selected frame cap and discard load or background-tab samples.

1. Drop optional painterly/volumetric effects and extra AO, then lower or disable bloom.
2. For fill pressure use the existing dynamic resolution range 1.0→0.65 in 0.05 steps. The world may already be scaling continuously before a discrete downgrade.
3. Lower distant grass density and shadow resolution/caster range, then simplify mid-distance trees. Turn off optional planar water reflections if enabled. Use profiler evidence to move a costly pass earlier.
4. Thin near grass last, keeping the shared ground color. For CPU pressure or draw-cap misses, prioritize batching, culling and reducing submitted casters/materials. Preserve crop outlines, fog agreement and the same material palette at every tier.

**Motion and feedback.** Keep petals, bamboo, butterflies, dusk fireflies, clouds, and grass slow and sparse. Reduced motion freezes ambient shader time at a fixed phase, zeros flutter/sway as needed, and stops ambient particles. Use a short soft harvest pop, watering sparkle, or tilling puff. Cap flashes at three per second.

## 11. Look-dev and release review

1. Build one roughly 100 × 100 m slice before asset production. Include one farmhouse, a terrace with wet/dry tiles and five crop stages plus wilt/dead, a path and fence, one irregular broadleaf tree and a bamboo stand, a creek/pond edge, distant ridges, and one animated character.
2. Save four in-game poses. A = eye-level terrace approach with roof, clouds and three depth planes. B = eye-level under foliage near water, moving into backlight. C = planning view at phone zoom showing crop and tile states, then rotate 90°. D = high point looking along the horizon from an away-sun and a sunward heading. Capture A–D in morning and golden light. Repeat A/C at noon and B/D at blue hour or mist if those presets changed.
3. Capture before/after with matching pose, viewport, DPR, quality, exposure, season, weather, and animation seed/time. Compare a grayscale thumbnail for planes, then native-size crop/grass edges. Use `window.__lookOff` for a same-frame comparison of `SceneAtmos` fog plus grade. Use 8–12 s clips to check wind, LOD, water, and reduced motion.
4. On a representative phone and iGPU laptop, replay the same route and look up/down in both cameras. After warm-up run `await window.__perf(10000)` in dev. Record GPU p95/sample count, CPU p95, frame-gap p95, draws, triangles, and tier. The existing probe averages draw counts, so also inspect the worst views frame-by-frame for the cap. Treat missing/disjoint GPU timings as unavailable. Repeat after 15–20 min on the phone to expose thermal drops.
5. Score each item once from the capture set. Give 0 for absent or failing, 1 for inconsistent, 2 for clear in the relevant views, times, and tiers. Ship at **≥16/20** with the IP rule, gameplay readability, phone hard caps and reduced motion verified.

| # | Check |
|---:|---|
| 1 | Big irregular cumulus, lilac belly, sunward rim, clear horizon match. |
| 2 | Warm lit faces and blue-violet cast shadows with detail under eaves. |
| 3 | Three legible planes in grayscale with paler, cooler far hills in clear light. |
| 4 | Traveling waves in the grass clip, smooth cutoffs, calm reduced-motion state. |
| 5 | Three to four greens with olive and cyan patches and a matched terrain-to-grass transition. |
| 6 | Broad saturation around ≤0.65 HSV, small bright accents and restrained glints. |
| 7 | Original Eastern-countryside roofs, timber, and windmill read in silhouette. |
| 8 | Canopies read as soft light/shadow masses with irregular edges and clear species. |
| 9 | Five crop stages, wilt, dead, and wet/dry soil are distinct in planning mode. |
| 10 | Phone tiles remain readable, all-pass draws ≤80, p95 meets target, reduced motion works. |

## Sources

- Art-directed anime environments. [miHoYo, Crafting an Anime Style Open World (GDC 2021)](https://www.gdcvault.com/play/1027539), [presentation slides](https://media.gdcvault.com/GDC%2B2021/2021GDC%2B_%2BHaoyu%2BCai%2B_%2Bpresentation%2Bfile.pdf).
- Billboard clouds and directional scattering as a relight reference. [Mark Harris, Real-Time Cloud Rendering](https://markmark.net/clouds/index.html).
- Blade variation, shared wind and biome masks. [Sucker Punch, Procedural Grass in Ghost of Tsushima](https://www.gdcvault.com/play/1027033/contactUs), [Blowing from the West](https://www.gdcvault.com/play/1027350/Blowing-from-the-West-Simulating), [Sucker Punch VFX breakdown](https://blog.playstation.com/?p=345372).
- Countryside composition and atmosphere. [Studio Ghibli, My Neighbor Totoro](https://www.ghibli.jp/works/totoro/), [Only Yesterday](https://www.ghibli.jp/works/omoide/).
- Character/background separation and seasonal village silhouettes. [Bandai Namco, Ni no Kuni footage](https://www.youtube.com/watch?v=k7DtVSqFeDw), [Marvelous, Guardians of Azuma](https://marvelous-usa.com/games/rune-factory-guardians-of-azuma/).
- Cool-to-warm diffuse. [Gooch et al., A Non-Photorealistic Lighting Model](https://users.cs.northwestern.edu/~ago820/SIG98/abstract.html).
- Stylized water depth and foam. [Roystan, Toon Water](https://roystan.net/articles/toon-water/).
- sRGB swatch conversion to OKLCH. [Björn Ottosson, Oklab](https://bottosson.github.io/posts/oklab/).
- Renderer color and LUT texture contracts. [Three.js color management](https://threejs.org/manual/pages/color-management.html), [ShaderMaterial](https://threejs.org/docs/pages/ShaderMaterial.html), [Data3DTexture](https://threejs.org/docs/pages/Data3DTexture.html).
- Asynchronous GPU timing. [Khronos, WebGL2 timer queries](https://registry.khronos.org/webgl/extensions/EXT_disjoint_timer_query_webgl2/).
