# Technical art bible: a real-time anime countryside (ChatGPT, 30/11/2026)

> Nguồn: cuộc trò chuyện ChatGPT "WebGL Anime Farming Bible" (người dùng chia sẻ công khai), giải mã từ trang chia sẻ; bỏ khối minh hoạ tương tác và ký hiệu trích dẫn nội bộ. Bản tóm tắt áp dụng: `.claude/skills/farm-ghibli-look/SKILL.md`.

**Target:** An original 3D farming and countryside game combining the painterly atmosphere of Studio Ghibli's rural environments with the clean, readable anime rendering of *Rune Factory: Guardians of Azuma*.

**Platform:** Three.js r187, WebGL2, React Three Fiber, integrated-GPU laptops and mid-range smartphones.

**Rendering philosophy:** Artist-directed environmental rendering, rather than physically based rendering with a cartoon filter applied afterward.

The distinction is important. A convincing anime countryside is not simply a photorealistic landscape with cel shading. Its visual qualities emerge from the interaction of silhouette design, deliberately constructed color relationships, simplified illumination, atmospheric depth, environmental animation, and selective detail.

The most useful production reference for your project is arguably *Genshin Impact*. Its GDC 2021 presentation, **Crafting an Anime Style Open World**, discusses an environment pipeline in which artists retain substantial control over grass coloration, tree shading, cloud silhouettes, lighting and time-of-day appearance. <Cite refs={["turn654253search0","turn624528search21"]}/>

For your hardware targets, I would combine that philosophy with simplified versions of the vegetation techniques from *Ghost of Tsushima*, the environmental readability of *Breath of the Wild*, and the art direction of *Ni no Kuni*.

## 0. Establishing the visual target

<grid columns={2} gap={3}>
  <grid-item>
    <AsyncImage query="My Neighbor Totoro Studio Ghibli countryside rice fields summer cumulus clouds landscape film still" aspectRatio="16:9"/>
    **My Neighbor Totoro**

    <caption>Organic vegetation, humid summer atmosphere, expansive skies and restrained greens.</caption>
  </grid-item>
  <grid-item>
    <AsyncImage query="Studio Ghibli Only Yesterday rural countryside fields mountains watercolor background art" aspectRatio="16:9"/>
    **Only Yesterday**

    <caption>Earthy agricultural colors, natural variation and nostalgic rural scenery.</caption>
  </grid-item>
  <grid-item>
    <AsyncImage query="Rune Factory Guardians of Azuma spring village countryside landscape gameplay graphics" aspectRatio="16:9"/>
    **Rune Factory: Guardians of Azuma**

    <caption>Clean anime geometry, readable architecture, colorful vegetation and distinct seasonal identity.</caption>
  </grid-item>
  <grid-item>
    <AsyncImage query="Ni no Kuni Wrath of the White Witch green countryside overworld hills landscape gameplay" aspectRatio="16:9"/>
    **Ni no Kuni**

    <caption>Integration of animated characters, illustrative environments and simplified lighting.</caption>
  </grid-item>
  <grid-item>
    <AsyncImage query="Genshin Impact Mondstadt Windrise grass trees blue sky white clouds landscape gameplay" aspectRatio="16:9"/>
    **Genshin Impact**

    <caption>Artist-controlled real-time environmental rendering and coherent time-of-day colors.</caption>
  </grid-item>
  <grid-item>
    <AsyncImage query="Zelda Breath of the Wild Hateno village grass hills blue sky landscape gameplay" aspectRatio="16:9"/>
    **Breath of the Wild**

    <caption>Readable terrain, strong silhouettes, atmospheric separation and systemic environmental motion.</caption>
  </grid-item>
</grid>

### 0.1. What actually creates the countryside aesthetic?

| Visual property | Conventional 3D rendering | Desired rendering |
|---|---|---|
| Grass | Individual detailed blades | Coherent masses of color and motion |
| Trees | Physically accurate leaf lighting | Sculpted light and shadow masses |
| Clouds | Physically simulated scattering | Carefully designed billowing silhouettes |
| Ground | High-frequency photographic textures | Large painterly color patches |
| Shadows | Neutral darkening | Blue, violet or cool green coloration |
| Water | Realistic reflective surface | Graphic ripples, painted reflections |
| Mountains | Detailed geometry and materials | Layered atmospheric silhouettes |
| Lighting | Physical energy accuracy | Composition and color harmony |
| Detail | Distributed uniformly | Concentrated around points of interest |

A useful overarching rule is to spend GPU resources on **what changes the perceptual character of the scene**, rather than on physical phenomena that the player will barely notice.

For instance, a meadow with four carefully selected shades of green and coherent traveling wind waves can look more convincing in this art style than a photorealistic meadow with expensive materials and independent blade animations.

### 0.2. Recommended rendering architecture

<box border radius="xl" padding={3} gap={2}>
  <svg viewBox="0 0 340 438" width="100%">
    {#each [{y:8,t:"World environment state",s:"Time · weather · season · wind"},{y:76,t:"Sky and painted clouds",s:"Gradient dome + cloud impostors"},{y:144,t:"Opaque environment",s:"Terrain · vegetation · buildings · characters"},{y:212,t:"Water and transparent effects",s:"Creeks · ponds · particles"},{y:280,t:"Linear scene render target",s:"RGBA16F where supported; RGBA8 fallback"},{y:348,t:"Final image processing",s:"Optional bloom → tone map → grade → output"}] as item,i}
      <rect x="12" y={item.y} width="316" height="52" rx="8" fill={i===0?"#669c761c":i===1?"#78b8db20":"#88888812"} stroke="currentColor" strokeOpacity=".22"/>
      <text x="170" y={item.y+20} fontSize="12" fontWeight="600" textAnchor="middle" fill="currentColor">{item.t}</text>
      <text x="170" y={item.y+37} fontSize="9.8" textAnchor="middle" fill="currentColor" opacity=".75">{item.s}</text>
      {#if i<5}<path d={`M170 ${item.y+52} v13 m-4 -4 4 4 4 -4`} fill="none" stroke="currentColor" opacity=".45"/>{/if}
    {/each}
    <path d="M170 400 v12 m-4 -4 4 4 4 -4" fill="none" stroke="currentColor" opacity=".45"/>
    <text x="170" y="430" fontSize="11" fontWeight="600" textAnchor="middle" fill="currentColor">sRGB display</text>
  </svg>
</box>

Use a forward renderer with:

- One primary directional sun or moon light.
- Artist-controlled hemispherical ambient illumination.
- Baked ambient occlusion and optional baked indirect illumination.
- Custom lightweight vegetation shaders.
- A gradient sky with cloud impostors.
- World-space analytical wind shared across vegetation and particles.
- Atmospheric fog integrated into individual materials.
- Optional half-resolution bloom.
- One final tone-mapping and color-grading pass.

Avoid making deferred rendering, volumetric lighting, screen-space global illumination, multiple real-time reflection passes, or expensive painterly filters foundational requirements.

Those techniques may be useful as optional quality enhancements, but they should not determine whether the environment looks good.

---

# 1. Painterly anime skies and large cumulus clouds

## 1.1. Choosing the cloud-rendering technique

The defining characteristic of many anime skies is not the complexity of their atmospheric simulation. It is the design of the cloud masses themselves.

Large cumulus clouds should resemble carefully composed objects in the landscape: broad illuminated surfaces, cool interior shadows, smaller lobes clustered around larger lobes, and relatively flat or diffuse bases.

<grid columns={2} gap={2}>
  <grid-item>
    <AsyncImage query="Ghibli anime painted towering cumulus cloud blue sky detailed white cloud blue grey shaded underside background art" aspectRatio="4:3"/>
    <caption>Painted cumulus: organized masses and deliberate shading.</caption>
  </grid-item>
  <grid-item>
    <AsyncImage query="Horizon Zero Dawn Nubis real time volumetric cumulus cloud rendering Guerrilla Games sky" aspectRatio="4:3"/>
    <caption>Volumetric clouds: depth and physically motivated light transport.</caption>
  </grid-item>
</grid>

There are five practical approaches.

| Technique | Relative GPU cost | Art control | Recommended usage |
|---|---|---|---|
| Painted skybox | Very low | Excellent | Static skies, distant scenery |
| Layered cloud billboards | Low–moderate | Excellent | Primary mobile implementation |
| Normal-mapped impostors | Low–moderate | Excellent | Dynamic time-of-day clouds |
| Procedural cloud meshes | Moderate | Good | Large clouds with camera parallax |
| Volumetric raymarching | High | Variable | Optional high-end mode |

### Relevant production research

**Genshin Impact — GDC 2021.** The public presentation describes artists creating cloud silhouettes and animation keyframes, followed by processing that allows clouds to evolve dynamically and respond to environmental conditions. This is particularly relevant because it starts with artistic shape design rather than relying entirely on procedural noise. <Cite refs={["turn654253search0","turn624528search21"]}/>

**Guerrilla Games — Nubis.** The SIGGRAPH 2015 and 2017 presentations describe production-oriented volumetric clouds, procedural density fields, different cloud types and regional art direction. The original prototype reportedly rendered in under 2 ms on PS4, but that result should not be treated as a browser or mobile performance expectation. <Cite refs={["turn654253search10","turn654253search33"]}/>

**Independent environment artists.** Published Ghibli-inspired environment breakdowns demonstrate much simpler techniques: painted cloud textures on curved planes, shader-driven distortion, and separate base and highlight alpha cards. These are substantially closer to your hardware requirements. <Cite refs={["turn290216search18","turn290216search20"]}/>

**Recommendation:** Use normal-mapped cloud impostors with painted interior shading, plus a separate high-altitude cloud layer.

## 1.2. Gradient sky shader

You do not need a full atmospheric scattering model for the baseline.

Use a sky dome with three or four independently adjustable colors:

- Horizon color.
- Middle sky color.
- Zenith color.
- Sunward horizon color.

All colors should be represented in linear-sRGB inside the shader.

```glsl
uniform vec3 uHorizon;
uniform vec3 uMidSky;
uniform vec3 uZenith;
uniform vec3 uSunHorizon;
uniform vec3 uSunDir;

vec3 evaluateSky(vec3 dir) {
    float h = clamp(dir.y, 0.0, 1.0);

    vec3 sky = mix(
        uHorizon,
        uMidSky,
        smoothstep(0.0, 0.35, h)
    );

    sky = mix(
        sky,
        uZenith,
        smoothstep(0.25, 1.0, h)
    );

    float sunFacing = max(dot(dir, uSunDir), 0.0);
    float horizonMask = exp(-h * 5.0);
    float glow = pow(sunFacing, 8.0) * horizonMask;

    sky = mix(sky, uSunHorizon, glow * 0.65);

    return sky;
}
```

Add a sun disk and a broad atmospheric glow independently:

```glsl
float mu = dot(dir, uSunDir);

float disk = smoothstep(
    cos(0.009),
    cos(0.006),
    mu
);

float halo = pow(max(mu, 0.0), 64.0);

sky += uSunColor * (disk * 2.0 + halo * 0.12);
```

The disk is deliberately slightly larger than the physical sun. This is an art-direction decision, not an atmospheric constant.

### Interactive time-of-day palette reference

The following palettes are original proposed starting points for your game, not colors extracted from Ghibli's production files.

{@body const skies=[{name:"Dawn",sky:["#718EB5","#B6C7D5","#F5D1B4"],cloud:["#FFF0D2","#E7B7B0","#9297B8"],sun:"#FFE1B0",grass:["#536B57","#84935C","#B2B77C"],fog:"#D9C5C3"},{name:"Summer noon",sky:["#4C98CE","#82C1E3","#D8E9E1"],cloud:["#FFF9EA","#DFE6E7","#A9BED2"],sun:"#FFF4D6",grass:["#3D6946","#77974A","#ACC16A"],fog:"#BCD7D8"},{name:"Golden hour",sky:["#758DBB","#E0B6A8","#F9D2A0"],cloud:["#FFF0BE","#E0AAA0","#9F8FAD"],sun:"#FFD39A",grass:["#556A46","#92924D","#C2AE67"],fog:"#DCC0AB"},{name:"Overcast",sky:["#899BAA","#ACBBC3","#D4DEDA"],cloud:["#E8EDE7","#C5D1D4","#98ACB9"],sun:"#DDE5DD",grass:["#42654F","#698A60","#93AD7D"],fog:"#C4D1CC"},{name:"Blue hour",sky:["#303D65","#566F9B","#A3A9C7"],cloud:["#BCC6E0","#8594B7","#63698D"],sun:"#E2DBFF",grass:["#304C4D","#4B6D62","#729184"],fog:"#858FAC"},{name:"Moonlight",sky:["#18243D","#283F62","#566E88"],cloud:["#8394B2","#566B91","#354665"],sun:"#C7DEFF",grass:["#243E3D","#385852","#56776C"],fog:"#455E77"}]}
{@body const [skyIndex,setSkyIndex]=DIL.useState("1")}
{@body const sk=skies[Number(skyIndex)]}
<card gap={3}>
  <segmented-control size="md" value={skyIndex} onChange={setSkyIndex} options={[{"label":"Dawn","value":"0"},{"label":"Noon","value":"1"},{"label":"Sunset","value":"2"}]}/>
  <segmented-control value={skyIndex} onChange={setSkyIndex} options={[{"label":"Overcast","value":"3"},{"label":"Blue hour","value":"4"},{"label":"Night","value":"5"}]}/>
  <svg viewBox="0 0 340 196" width="100%">
    <defs>
      <linearGradient id="cSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={sk.sky[0]}/><stop offset="60%" stopColor={sk.sky[1]}/><stop offset="100%" stopColor={sk.sky[2]}/></linearGradient>
      <linearGradient id="cCloud" x1="0" y1="0" x2=".2" y2="1"><stop offset="0%" stopColor={sk.cloud[0]}/><stop offset="58%" stopColor={sk.cloud[1]}/><stop offset="100%" stopColor={sk.cloud[2]}/></linearGradient>
    </defs>
    <rect width="340" height="196" fill="url(#cSky)" rx="6"/>
    <circle cx={Number(skyIndex)===1?277:265} cy={Number(skyIndex)===1?30:91} r="16" fill={sk.sun}/>
    <path d="M32 100 Q13 94 29 81 Q26 65 46 62 Q48 43 71 48 Q84 24 109 38 Q127 11 149 37 Q169 34 181 53 Q207 48 218 70 Q244 68 249 88 Q262 105 236 107 Z" fill="url(#cCloud)"/>
    <path d="M0 141 Q49 97 108 123 Q157 139 194 113 Q268 87 340 133 L340 196H0Z" fill={sk.fog}/>
    <path d="M0 151 Q92 128 171 147 Q254 113 340 140V196H0Z" fill={sk.grass[0]}/>
    <path d="M0 166 Q64 151 154 166 Q253 140 340 153V196H0Z" fill={sk.grass[1]}/>
    <path d="M0 182 Q92 150 171 176 Q253 160 340 170V196H0Z" fill={sk.grass[2]}/>
    <path d="M170 164 Q205 175 177 196 H225 Q231 176 184 164Z" fill={sk.cloud[1]} opacity=".8"/>
    {#each [13,25,42,54,88,103,135,261,276,291,312,327] as x,i}
      <path d={`M${x} 194 q-2 -7 -4 -10 M${x} 194 q1 -9 5 -13`} fill="none" stroke={sk.grass[0]} strokeWidth="1.2" opacity=".65"/>
    {/each}
  </svg>
  <title size="sm">{sk.name}</title>
  {#each [{name:"Sky",colors:sk.sky},{name:"Cloud",colors:sk.cloud},{name:"Vegetation",colors:sk.grass},{name:"Sun / haze",colors:[sk.sun,sk.fog]}] as group}
    <row align="center">
      <box width="78px"><caption>{group.name}</caption></box>
      {#each group.colors as c}
        <col flex={1} gap={1}>
          <box background={c} height="26px" radius="sm"/>
          <text size="xs" textAlign="center" color="secondary">{c}</text>
        </col>
      {/each}
    </row>
  {/each}
  <button variant="outline" size="sm" onClick={()=>GenUI.copy(JSON.stringify(sk,null,2))}><icon name="copy" size="xs"/> Copy palette JSON</button>
</card>

These palettes intentionally keep the sky, atmospheric haze, clouds and vegetation related to one another. Sunset does not simply apply an orange overlay to the entire daytime world.

## 1.3. Cloud impostors with dynamic lighting

Create an atlas containing 8–12 original cloud shapes.

Each cloud sprite stores:

| Channel | Data |
|---|---|
| R | Painted occlusion / interior shading |
| G | Thickness or optical depth |
| B | Interior highlight mask |
| A | Silhouette opacity |

A second optional texture stores a hand-painted or generated normal map.

The cloud's interior must contain coherent shading shapes. Do not expect the silhouette alpha channel alone to produce convincing cloud volume.

<box border radius="lg" padding={3} gap={2}>
  <svg viewBox="0 0 340 148" width="100%">
    {#each [0,1,2] as i}
      <rect x={i*113+4} y="7" width="106" height="105" fill={i===2?"#84AFCB":"#55585d"} rx="5"/>
      <path transform={`translate(${i*113+10},22) scale(.43)`} d="M10 164Q-7 135 22 121Q10 90 49 77Q40 43 80 45Q106 1 148 40Q188 18 207 64Q238 64 223 103Q260 120 233 164Z" fill={i===0?"#fff":i===1?"#c4c4c4":"#F6F4E7"}/>
      {#if i!==0}
        <path transform={`translate(${i*113+10},22) scale(.43)`} d="M10 164Q-7 135 22 121Q51 132 78 98Q109 135 142 110Q175 140 223 103Q260 120 233 164Z" fill={i===1?"#515151":"#9CB5D0"}/>
        <path transform={`translate(${i*113+10},22) scale(.43)`} d="M49 77Q40 43 80 45Q106 1 148 40Q188 18 207 64Q166 49 150 77Q106 35 88 84Z" fill={i===1?"#f3f3f3":"#FFFCF0"}/>
      {/if}
      <text x={i*113+57} y="128" textAnchor="middle" fontSize="10" fill="currentColor">{["Alpha silhouette","Painted shading","Lit result"][i]}</text>
    {/each}
  </svg>
  <caption>Conceptual cloud texture workflow: the shading structure is authored separately from the opacity.</caption>
</box>

### Fragment shader recipe

```glsl
uniform sampler2D uCloudData;
uniform sampler2D uCloudNormal;

uniform vec3 uCloudShadow;
uniform vec3 uCloudMiddle;
uniform vec3 uCloudLight;

uniform vec3 uSunDir;
uniform vec3 uSunTint;

// Cloud billboard basis, in world space.
varying vec3 vRight;
varying vec3 vUp;
varying vec3 vForward;
varying vec2 vUv;

vec4 shadeCloud() {
    vec4 data = texture2D(uCloudData, vUv);

    float alpha = data.a;
    float thickness = data.g;

    vec3 n = texture2D(uCloudNormal, vUv).xyz;
    n = n * 2.0 - 1.0;

    vec3 N = normalize(
        vRight * n.x +
        vUp * n.y +
        vForward * n.z
    );

    float light = dot(N, uSunDir) * 0.5 + 0.5;

    // Artist-painted occlusion has priority.
    light = mix(data.r, light, 0.45);

    vec3 color = mix(
        uCloudShadow,
        uCloudMiddle,
        smoothstep(0.22, 0.48, light)
    );

    color = mix(
        color,
        uCloudLight,
        smoothstep(0.58, 0.80, light)
    );

    // Stylized silver lining proxy:
    // thin areas facing the sun become brighter.
    float rim =
        pow(1.0 - thickness, 2.0) *
        smoothstep(0.1, 0.85, dot(N, uSunDir));

    color += uSunTint * rim * 0.25;

    return vec4(color, alpha);
}
```

This is a stylized approximation, not a physical multiple-scattering model.

For backlit clouds, optionally add a separate forward-scattering term derived from the angle between the viewing ray and sun direction, multiplied by the thin-edge mask.

### Cloud composition parameters

Assuming one game unit equals one meter:

| Property | Starting range |
|---|---:|
| Low cloud altitude | 250–650 m |
| Cloud width | 120–450 m |
| Cloud height | 60–250 m |
| Distant cloud altitude | 600–1,500 m |
| Cloud clusters visible | 6–12 |
| Cards per cluster | 1–3 |
| Drift speed | 0.5–3 m/s |
| Atlas resolution | 1024² or 2048² |
| UV distortion | 0.005–0.025 |
| Shape evolution period | 30–180 seconds |

These dimensions are scaled for game composition, not meteorological fidelity.

Practical implementation notes:

- Do not rotate every cloud to face the camera's full orientation; use fixed or yaw-only orientations where possible.
- Render distant clouds before nearer clouds, with `depthWrite: false`.
- Use tightly fitted geometry around the cloud silhouette to reduce transparent overdraw.
- Avoid stacking six or more large cards over the same screen region.
- Preserve opacity while transitioning between cloud animation frames; naive crossfading can make thick clouds become translucent.
- Use slowly evolving textures or morphing cloud meshes rather than rapidly scrolling noise.

## 1.4. Optional procedural raymarched clouds

If you eventually implement a desktop-quality volumetric mode, build density from low-frequency shape noise eroded by higher-frequency noise:

\[
\rho(\mathbf p)=
\max(0,S(\mathbf p)-T-E(\mathbf p)k)\,H(y)
\]

Where \(S\) defines the main cloud mass, \(E\) adds erosion, \(T\) controls coverage and \(H\) is the vertical density profile.

The basic integration uses Beer–Lambert attenuation:

\[
T_{\text{step}}=e^{-\sigma_t\rho\Delta s}
\]

```glsl
vec3 accumulated = vec3(0.0);
float transmittance = 1.0;

for (int i = 0; i < 24; ++i) {
    vec3 p = rayOrigin + rayDir * distanceAlongRay;

    float density = sampleCloudDensity(p);

    float stepT = exp(-density * extinction * stepSize);

    accumulated += transmittance *
        (1.0 - stepT) *
        evaluateCloudLight(p);

    transmittance *= stepT;

    if (transmittance < 0.02) break;

    distanceAlongRay += stepSize;
}

vec4 cloud = vec4(accumulated, 1.0 - transmittance);
```

`evaluateCloudLight()` and `sampleCloudDensity()` are implementation-dependent functions.

For a painterly appearance, quantize the illumination into broad soft bands, not the density itself. Quantizing density tends to create visible shells and internal discontinuities.

If you pursue this route:

- Render at half or quarter resolution.
- Restrict marching to ray segments that intersect the cloud volume.
- Start with 16–24 view samples.
- Use precomputed noise textures instead of many procedural noise octaves.
- Treat temporal reprojection as an additional engineering project, not a free optimization.

For your mobile baseline, I would omit raymarching entirely.

---

# 2. Lush grass fields and stylized trees

## 2.1. What makes an anime meadow convincing?

<AsyncImageGroup query={["Ghost of Tsushima lush grass field wind waves landscape","Zelda Breath of the Wild stylized green grass meadow individual blades","Genshin Impact Mondstadt grass meadow daylight landscape"]} aspectRatio="16:9" layout="bento"/>

The important observation is that a meadow is perceived at several spatial scales:

| Scale | Visual information |
|---|---|
| 0.05–0.3 m | Individual blades |
| 0.3–2 m | Tufts, flowers and clusters |
| 2–10 m | Changes in grass height and species |
| 5–30 m | Traveling wind waves |
| 20–100 m | Terrain color patches and ecological regions |

Many grass implementations concentrate entirely on the first scale. The result looks like millions of identical moving needles instead of a coherent landscape.

### Relevant production research

Sucker Punch's **Procedural Grass in Ghost of Tsushima**, GDC 2021, describes GPU-generated individual blades with procedural variation and animation over large fields. Its companion wind presentation and studio development blog cover coherent wind patterns, vegetation motion and environmental effects. <Cite refs={["turn624528search0","turn624528search4","turn624528search5"]}/>

Crytek's **Vegetation Procedural Animation and Shading in Crysis**, GPU Gems 3, describes separating broad vegetation bending from small-scale detail bending, a particularly efficient model for GPU-driven animation. 

For an actual browser implementation, Al-Ro's [Three.js instanced grass demonstration](https://al-ro.github.io/projects/grass/) is a useful starting point for understanding instanced buffer geometry and GPU animation. 

## 2.2. Grass geometry

Use actual narrow triangular or ribbon-shaped blades rather than transparent photographic grass textures wherever practical.

<box border radius="lg" padding={3} gap={2}>
  <svg viewBox="0 0 340 154" width="100%">
    {#each [0,1,2] as i}
      <rect x={i*113+5} y="5" width="104" height="121" rx="5" fill="#799b4f0d" stroke="currentColor" strokeOpacity=".1"/>
    {/each}
    <path d="M34 113 L57 18 L73 113Z" fill="#7eaa56" stroke="#4e713a"/>
    <path d="M147 113L147 90L154 62L168 39L189 18L172 49L163 75L164 99L174 113Z" fill="#7eaa56" stroke="#4e713a"/>
    <g stroke="#4e713a" strokeWidth=".8" fill="none"><path d="M147 90L164 99L154 62L163 75L168 39L172 49 M147 90L174 113 M154 62L164 99 M168 39L163 75"/></g>
    {#each [{x:255,t:13,tip:239},{x:264,t:32,tip:252},{x:276,t:14,tip:293},{x:283,t:40,tip:304},{x:292,t:55,tip:315},{x:253,t:53,tip:232}] as blade}
      <path d={`M${blade.x-3} 113 Q${blade.x-9} 71 ${blade.tip} ${blade.t} Q${blade.x+7} 73 ${blade.x+4} 113Z`} fill="#79a35b" stroke="#547747" strokeWidth=".6"/>
    {/each}
    <text x="57" y="141" fontSize="10" textAnchor="middle" fill="currentColor">1 triangle</text>
    <text x="170" y="141" fontSize="10" textAnchor="middle" fill="currentColor">Segmented blade</text>
    <text x="282" y="141" fontSize="10" textAnchor="middle" fill="currentColor">Grass tuft</text>
  </svg>
</box>

Recommended variants:

| LOD | Geometry |
|---|---|
| Near | 3–5 vertical segments per blade; 5–9 triangles |
| Middle | 1–2 segments; 1–3 triangles per blade |
| Far | Sparse blades, ground color and painted grass patches |
| Very far | Terrain only |

For farming areas, create distinct geometries for short grass, broadleaf plants, tall meadow grass, wheat, rice, flowers and weeds. Reusing one blade shape everywhere will make otherwise sophisticated environments look procedurally generic.

## 2.3. Instancing architecture for WebGL2

Unlike native console renderers, WebGL2 does not provide general-purpose compute shaders or standard GPU-driven indirect multi-draw pipelines.

Therefore, adapt the console techniques using:

```typescript
THREE.InstancedBufferGeometry
THREE.InstancedBufferAttribute
THREE.ShaderMaterial
```

Store only the instance information you need.

```typescript
type GrassInstance = {
    x: number;
    y: number;
    z: number;

    angle: number;
    height: number;
    width: number;
    seed: number;
};
```

The data can be packed into two attributes:

```typescript
geometry.setAttribute(
    'aOffset',
    new THREE.InstancedBufferAttribute(offsets, 3)
);

geometry.setAttribute(
    'aParams',
    new THREE.InstancedBufferAttribute(params, 4)
);

geometry.instanceCount = instanceCount;
```

This uses 28 bytes of uncompressed `Float32` instance data per blade, compared with 64 bytes for a complete 4×4 transformation matrix before adding variation parameters.

For very large grass fields, chunk-relative positions and quantized attributes can reduce this further.

### Chunking

Divide the terrain into grass cells of approximately 8×8 or 12×12 meters.

Each cell owns:

- Its deterministic instance buffer.
- A conservative bounding box or sphere.
- Current LOD.
- Terrain height data.
- Density and species distribution.
- A shared material.

Cull cells, not individual blades, on the CPU.

Make sure bounding volumes include the largest instance positions and wind displacements. A common failure with custom instancing is that Three.js calculates bounds from only the undeformed base geometry, causing grass to disappear unexpectedly.

For R3F, maintain chunk buffers and shader uniforms outside React's per-frame reconciliation. Do not create one JSX mesh component for every tuft.

## 2.4. Coherent wind waves

The correct wind model combines:

1. A global prevailing wind direction.
2. Large traveling gusts shared by many blades.
3. A secondary wave at a different spatial frequency.
4. Small individual flutter.
5. A height-dependent bend.

{@body const [wind,setWind]=DIL.useState(0.65)}
{@body const [phase,setPhase]=DIL.useState(1.2)}
<card gap={2}>
  <svg viewBox="0 0 340 172" width="100%">
    <rect x="0" y="0" width="340" height="172" rx="6" fill="#7fa56d14"/>
    {#each Array.from({length:7},(_,i)=>i) as r}
      {#each Array.from({length:17},(_,i)=>i) as c}
        {#if true}
          <path d={`M${8+c*19} ${64+r*16} Q${8+c*19+wind*(6+5*Math.sin(c*.58-r*.8-phase))*0.35} ${53+r*16} ${8+c*19+wind*(12+10*Math.sin(c*.58-r*.8-phase))} ${35+r*16}`} stroke={Math.sin(c*.58-r*.8-phase)>.2?"#9BB653":"#527E42"} strokeWidth={1+r*.12} fill="none" strokeLinecap="round"/>
        {/if}
      {/each}
    {/each}
    <path d="M18 20 H105 m-7 -5 7 5 -7 5" stroke="#7D9FBD" strokeWidth="2" fill="none"/>
    <text x="116" y="24" fill="currentColor" fontSize="10">Prevailing wind</text>
  </svg>
  <row align="center"><label>Wind strength</label><spacer/><text weight="medium" tabularNums>{wind.toFixed(2)}</text></row>
  <slider min={0} max={1.3} step={0.05} value={wind} onChange={setWind}/>
  <row align="center"><label>Traveling wave phase</label><spacer/><text weight="medium" tabularNums>{phase.toFixed(2)}</text></row>
  <slider min={0} max={6.3} step={0.1} value={phase} onChange={setPhase}/>
  <caption>Adjust the phase to see a gust propagate across neighboring blades. The entire field shares a spatially coherent wind function.</caption>
</card>

A lightweight analytical wind model:

```glsl
uniform float uTime;
uniform vec2 uWindDir;
uniform float uWindStrength;

const float TAU = 6.28318530718;

float windField(vec2 p, float t) {
    vec2 dir = normalize(uWindDir);
    vec2 side = vec2(-dir.y, dir.x);

    float along = dot(p, dir);
    float across = dot(p, side);

    float primary = sin(
        TAU * (along / 14.0 - t * 0.35)
    );

    float secondary = sin(
        TAU * (
            along / 5.5 +
            across / 9.0 -
            t * 0.62
        )
    );

    return 0.55 +
           primary * 0.30 +
           secondary * 0.15;
}
```

The first wave has a wavelength of 14 meters and a frequency of 0.35 Hz, yielding a propagation speed of 4.9 m/s along the prevailing direction.

### Grass vertex deformation

Assume the base geometry's vertical coordinates are normalized from 0 to 1 and horizontal coordinates describe the blade width.

```glsl
attribute vec3 aOffset;
attribute vec4 aParams;

// aParams = angle, height, width, seed

varying float vHeight;
varying float vSeed;
varying float vGust;

void main() {
    float angle = aParams.x;
    float height = aParams.y;
    float width = aParams.z;
    float seed = aParams.w;

    float h = clamp(position.y, 0.0, 1.0);

    vec3 p = position;
    p.x *= width;
    p.z *= width;
    p.y *= height;

    float s = sin(angle);
    float c = cos(angle);

    p.xz = mat2(c, -s, s, c) * p.xz;

    // Assumes chunk transforms are translation-only.
    vec3 rootWorld = (
        modelMatrix * vec4(aOffset, 1.0)
    ).xyz;

    float gust = windField(rootWorld.xz, uTime);

    float flutter = sin(
        uTime * 4.0 + seed * TAU
    ) * 0.025;

    float stiffness = h * h;

    float bend = uWindStrength *
        (gust * 0.35 + flutter);

    p.xz += normalize(uWindDir) *
        bend * stiffness * height;

    // Approximate vertical shortening as blades bend.
    p.y -= height * bend * bend * stiffness * 0.3;

    vHeight = h;
    vSeed = seed;
    vGust = gust;

    gl_Position = projectionMatrix *
        modelViewMatrix *
        vec4(aOffset + p, 1.0);
}
```

For tall crops, use a smoother arc deformation or rotation-based bending to preserve blade length more accurately.

A low-resolution tiled wind texture is another good option. It becomes especially useful when you need swirling local wind, gust fronts, or weather-dependent turbulence.

## 2.5. Grass shading: color is more important than physical normals

Real blade normals often create excessively busy lighting in stylized grass.

Instead, combine:

- Upward-biased shading normals.
- Darker roots.
- Lighter tips.
- Terrain-derived base color.
- Small seed-dependent color variation.
- A subtle wind-dependent change in brightness.

```glsl
uniform vec3 uGrassRoot;
uniform vec3 uGrassMiddle;
uniform vec3 uGrassTip;

vec3 grassColor(float h, float seed, float gust) {
    vec3 color = mix(
        uGrassRoot,
        uGrassMiddle,
        smoothstep(0.0, 0.6, h)
    );

    color = mix(
        color,
        uGrassTip,
        smoothstep(0.55, 1.0, h)
    );

    color *= mix(0.93, 1.07, seed);

    // Subtle variation across the gust front.
    color *= 0.96 + gust * 0.08 * h;

    return color;
}
```

The terrain and grass must sample compatible environmental colors. Otherwise, the LOD boundary will be visible as a dark or light ring around the player.

A good architecture is a shared low-resolution world-space biome color map:

```glsl
vec2 biomeUV = (
    worldPosition.xz - uBiomeOrigin
) / uBiomeExtent;

vec3 groundTint = texture2D(
    uBiomeColorMap,
    biomeUV
).rgb;
```

Mix this tint into both grass and terrain shaders.

This directly parallels the artist-controllable grass-to-ground coloration described in the *Genshin Impact* GDC coverage. 

## 2.6. Grass density and LOD

The following are proposed initial budgets rather than measured limits.

| Distance | Phone density | Laptop density |
|---|---:|---:|
| 0–10 m | 35–70 blades/m² | 60–120 blades/m² |
| 10–20 m | 12–25 blades/m² | 25–60 blades/m² |
| 20–40 m | 2–6 blades/m² | 6–15 blades/m² |
| 40–70 m | Terrain only | 1–4 blades/m² |
| Beyond 70 m | Terrain only | Terrain only |

For example, an area with a 10 m radius at 70 blades/m² contains approximately 22,000 blades before culling. That is already substantial when combined with buildings, crops, character models and trees.

Implementation recommendations:

- Begin with a hard visible-instance budget of 20,000–40,000 grass blades on phones.
- Increase density primarily around paths, fields and other camera-accessible areas.
- Use deterministic instance ranking so changes in density remove a stable subset.
- Use distance-based stochastic dithering or shrink fading within a transition zone.
- Do not use ordinary alpha blending for all grass LOD transitions.
- Disable individual grass shadow casting on mobile.

### Preventing visual repetition

Generate ecological regions, not uniform random distributions.

For instance:

- Grass is shorter around frequently walked paths.
- Tall grass clusters around fence posts.
- Broadleaf plants prefer moist stream banks.
- White flowers form loose patches.
- Grass near cultivated fields is less dense.
- Yellow-green grass occupies dry slopes.

A small amount of handcrafted environmental logic produces more convincing countryside than simply raising the instance count.

## 2.7. Stylized tree canopies

Trees are one of the most important components of the desired look.

<grid columns={2} gap={2}>
  <grid-item>
    <AsyncImage query="stylized foliage tree leaf cards transferred spherical normals technical art comparison anime tree canopy" aspectRatio="4:3"/>
    <caption>Leaf cards with modified normals.</caption>
  </grid-item>
  <grid-item>
    <AsyncImage query="stylized Ghibli anime game tree sculpted green foliage mesh canopy clumps tree 3D environment art" aspectRatio="4:3"/>
    <caption>Sculpted mesh clumps with broad tonal masses.</caption>
  </grid-item>
</grid>

A useful model is a tree composed of three layers:

**Structural layer:** trunk and major branches that establish the recognizable silhouette.

**Volume layer:** large canopy lobes that define light and shadow masses.

**Detail layer:** sparse leaves and small cards that break up the outer silhouette.

### Three canopy techniques

| Technique | Strength | Weakness |
|---|---|---|
| Alpha-masked leaf cards | Detailed silhouettes, low geometry count | Overdraw and noisy shading |
| Opaque mesh clumps | Predictable performance, clean tonal masses | Can look like plastic spheres |
| Hybrid canopy | Strong volume and natural silhouette | More asset preparation |

Use the hybrid approach for hero trees, and opaque mesh clumps for background trees.

Published Ghibli-inspired environment breakdowns specifically demonstrate custom foliage normals, which is a practical way to maintain coherent canopy shading. 

### Spherical normal transfer

Ordinary leaf card normals point in many unrelated directions. This causes the canopy to look fragmented.

Instead, transfer normals from a surrounding proxy volume.

<box border radius="lg" padding={3} gap={2}>
  <svg viewBox="0 0 340 142" width="100%">
    {#each [0,1] as k}
      <g transform={`translate(${k*170},0)`}>
        <circle cx="85" cy="62" r="48" fill="#76975022" stroke="#719052" strokeDasharray="3 3"/>
        {#each [{x:55,y:35,a:-25},{x:86,y:29,a:10},{x:111,y:42,a:40},{x:44,y:67,a:20},{x:78,y:65,a:70},{x:116,y:71,a:-30},{x:67,y:96,a:25},{x:102,y:99,a:-20}] as leaf,i}
          <rect x={leaf.x-10} y={leaf.y-5} width="20" height="10" rx="2" fill="#83a85b" stroke="#648545" transform={`rotate(${leaf.a} ${leaf.x} ${leaf.y})`}/>
          <path d={`M${leaf.x} ${leaf.y} l${k===0?Math.cos((leaf.a-90)*Math.PI/180)*18:(leaf.x-85)*.5} ${k===0?Math.sin((leaf.a-90)*Math.PI/180)*18:(leaf.y-62)*.5}`} stroke="#678bc1" strokeWidth="1.7"/>
        {/each}
        <text x="85" y="129" textAnchor="middle" fontSize="11" fill="currentColor">{k===0?"Original leaf normals":"Volume-based normals"}</text>
      </g>
    {/each}
  </svg>
</box>

For a spherical proxy:

```glsl
vec3 canopyNormal = normalize(
    vertexPosition - clumpCenter
);

vec3 N = normalize(
    mix(originalNormal, canopyNormal, 0.85)
);
```

For an ellipsoidal canopy, the gradient of its implicit surface provides the correct proxy normal:

```glsl
vec3 q = vertexPosition - clumpCenter;

vec3 canopyNormal = normalize(
    q / (clumpRadii * clumpRadii)
);
```

Do this offline in Blender when possible. It avoids additional vertex calculations and simplifies your shader.

Do not use a single sphere for an entire complex tree. Use multiple proxy lobes corresponding to major canopy clusters. Otherwise, interior branches and hanging foliage may be lit implausibly.

### Leaf lighting

Use a broad wrapped diffuse response:

```glsl
float wrapped = clamp(
    (dot(N, L) + 0.35) / 1.35,
    0.0,
    1.0
);

float lightBand = smoothstep(
    0.35,
    0.60,
    wrapped
);

vec3 color = mix(
    uLeafShadow,
    uLeafLight,
    lightBand
);
```

Add a small backlight term for stylized leaf translucency:

```glsl
float transmission =
    pow(max(dot(-N, L), 0.0), 2.0);

color += uLeafTransmission *
         transmission * 0.12;
```

This is enough to suggest sunlight penetrating thin foliage without implementing actual subsurface scattering.

### Tree wind animation

Separate the main bending of the tree from small branch and leaf movement.

```glsl
float trunkWeight = pow(height01, 2.0);

float sway = sin(
    uTime * 0.8 + treeSeed
) * 0.08;

float branchFlutter = sin(
    uTime * 2.7 + branchSeed
) * 0.035;

p.xz += uWindDir *
    (sway * trunkWeight +
     branchFlutter * leafWeight);
```

For important tree branches, use shared branch phase values. If every leaf moves independently, the result resembles vibration rather than wind.

### Proposed tree LODs

| LOD | Triangle budget per tree | Design |
|---|---:|---|
| Hero | 2,000–6,000 | Trunk, branches, clumps, silhouette leaves |
| Near | 800–2,000 | Simplified trunk and canopy |
| Middle | 200–800 | Opaque canopy masses |
| Far | 12–100 | Billboard or simplified mesh |

Favor irregular canopy shapes, species-specific branches and deliberate negative spaces between foliage lobes. These are much more visually valuable than extremely detailed leaves.

---

# 3. Soft anime lighting

## 3.1. Do not use the same shading model for everything

A common mistake in anime rendering is applying a two-band toon shader to every surface.

Characters, grass, rocks, trees, buildings and water require different representations of light.

| Material | Recommended lighting response |
|---|---|
| Characters | Two or three controlled cel bands |
| Grass | Root-to-tip gradient, soft diffuse |
| Tree canopy | Two broad shadow masses with soft transitions |
| Rock | Three diffuse tones with painted surface variation |
| Building | Mostly smooth diffuse with selective cel shading |
| Ground | Baked gradients, subtle lighting response |
| Water | Fresnel, painted color bands and graphic highlights |
| Clouds | Painted shading with directional relighting |

This difference creates a useful visual hierarchy: characters remain crisp and animated while the landscape retains a softer, illustrative appearance.

## 3.2. Cool-to-warm diffuse lighting

One foundational non-photorealistic rendering paper is:

**Amy Gooch et al., A Non-Photorealistic Lighting Model for Automatic Technical Illustration, SIGGRAPH 1998.**

The paper explores using cool-to-warm color relationships to communicate surface orientation, reserving extreme dark and light values for other visual information. Although its original application was technical illustration, the principle transfers well to stylized environmental rendering. 

For your game, I would use an artist-directed variation rather than reproducing the Gooch model exactly.

### Soft two-band toon lighting

{@body const [threshold,setThreshold]=DIL.useState(0.35)}
{@body const [softness,setSoftness]=DIL.useState(0.16)}
{@body const [cool,setCool]=DIL.useState(0.65)}
{@body const ramp=(x)=>{let q=Math.max(0,Math.min(1,(x-threshold+softness*.5)/Math.max(.001,softness)));return q*q*(3-2*q)}}
<card gap={3}>
  <svg viewBox="0 0 340 135" width="100%">
    <defs><clipPath id="sphereToon"><circle cx="74" cy="65" r="53"/></clipPath></defs>
    <g clipPath="url(#sphereToon)">
      {#each Array.from({length:36},(_,j)=>j) as j}
        {#each Array.from({length:36},(_,i)=>i) as i}
          {#if ((i-17.5)/18)**2+((j-17.5)/18)**2<=1}
            <rect x={21+i*2.95} y={12+j*2.95} width="3.1" height="3.1" fill={`rgb(${Math.round(65+cool*15+155*ramp(((17.5-i)/18)*.53+((17.5-j)/18)*.48+Math.sqrt(Math.max(0,1-((i-17.5)/18)**2-((j-17.5)/18)**2))*.70))},${Math.round(108-cool*17+111*ramp(((17.5-i)/18)*.53+((17.5-j)/18)*.48+Math.sqrt(Math.max(0,1-((i-17.5)/18)**2-((j-17.5)/18)**2))*.70))},${Math.round(65+cool*77+(53-cool*44)*ramp(((17.5-i)/18)*.53+((17.5-j)/18)*.48+Math.sqrt(Math.max(0,1-((i-17.5)/18)**2-((j-17.5)/18)**2))*.70))})`}/>
          {/if}
        {/each}
      {/each}
    </g>
    <path d="M161 107V18 M161 107H327" stroke="currentColor" strokeOpacity=".4" fill="none"/>
    {#each Array.from({length:4},(_,i)=>i) as i}
      <line x1="161" x2="327" y1={107-i*27} y2={107-i*27} stroke="currentColor" strokeOpacity=".07"/>
    {/each}
    <path d={Array.from({length:101},(_,i)=>`${i===0?"M":"L"}${161+166*i/100} ${101-76*ramp(i/100)}`).join(" ")} fill="none" stroke="#71994F" strokeWidth="2.5"/>
    <line x1={161+threshold*166} x2={161+threshold*166} y1="18" y2="107" stroke="#8a9db4" strokeDasharray="3 3"/>
    <text x="244" y="125" fontSize="10" textAnchor="middle" fill="currentColor">Diffuse input</text>
    <text x="74" y="130" fontSize="10" textAnchor="middle" fill="currentColor">Illustrative shading</text>
  </svg>
  <row align="center"><label>Shadow threshold</label><spacer/><text tabularNums>{threshold.toFixed(2)}</text></row>
  <slider min={0.05} max={0.85} step={0.01} value={threshold} onChange={setThreshold}/>
  <row align="center"><label>Transition softness</label><spacer/><text tabularNums>{softness.toFixed(2)}</text></row>
  <slider min={0.01} max={0.5} step={0.01} value={softness} onChange={setSoftness}/>
  <row align="center"><label>Cool shadow influence</label><spacer/><text tabularNums>{cool.toFixed(2)}</text></row>
  <slider min={0} max={1} step={0.05} value={cool} onChange={setCool}/>
</card>

```glsl
float softBand(float x, float threshold, float width) {
    return smoothstep(
        threshold - width * 0.5,
        threshold + width * 0.5,
        x
    );
}
```

Use an antialiased threshold:

```glsl
float ndl = dot(N, L);

float width = max(
    uBandSoftness,
    fwidth(ndl) * 1.5
);

float band = softBand(
    ndl,
    uShadowThreshold,
    width
);

// shadowVisibility = 0 in shadow, 1 in direct light.
band *= shadowVisibility;

vec3 color = mix(
    uMaterialShadowColor,
    uMaterialLitColor,
    band
);
```

The key here is that the shadow color is not necessarily the lit color multiplied by a gray scalar.

For example:

<grid columns={3} gap={2}>
  {#each [{name:"Grass",c:["#45664E","#789849","#ADC36B"]},{name:"Stone",c:["#777B93","#AAA9A4","#D5CEB3"]},{name:"White plaster",c:["#A1AEC5","#D9DDDC","#F6EAD0"]},{name:"Wood",c:["#685965","#AB8B6B","#D2AF80"]},{name:"Red roof",c:["#80596F","#B86D5B","#E09A77"]},{name:"Leaf",c:["#3D6657","#6C9552","#A2BB66"]}] as material}
    <grid-item>
      <box gap={1}>
        <row gap={0} clip radius="sm">{#each material.c as c}<box background={c} height="32px" flex={1}/>{/each}</row>
        <text size="sm" weight="medium">{material.name}</text>
        <caption>Shadow · middle · light</caption>
      </box>
    </grid-item>
  {/each}
</grid>

For some materials, a separately authored shadow color works better than a universal shadow multiplier. A green leaf, white wall and red roof do not necessarily require the same hue shift.

## 3.3. Hemisphere ambient light

Instead of approximating every surface with a flat ambient contribution, use a hemisphere model:

```glsl
float hemiWeight = N.y * 0.5 + 0.5;

vec3 ambient = mix(
    uGroundBounce,
    uSkyAmbient,
    hemiWeight
);
```

For a more flexible material model:

```glsl
vec3 indirect = albedo *
    ambient *
    uAmbientStrength;

vec3 direct = albedo *
    uSunColor *
    uDirectStrength *
    lightBand *
    shadowVisibility;

vec3 shaded = indirect + direct;
```

This additive formulation can be used as an alternative to the explicitly authored lit/shadow color interpolation.

Do not combine both at full intensity, or you will double-count ambient and direct illumination.

Starting ambient values in linear RGB:

| Environment | Sky ambient | Ground bounce |
|---|---|---|
| Sunny | `(0.38, 0.49, 0.65)` | `(0.23, 0.25, 0.14)` |
| Overcast | `(0.56, 0.62, 0.69)` | `(0.26, 0.31, 0.23)` |
| Sunset | `(0.32, 0.34, 0.48)` | `(0.29, 0.24, 0.13)` |
| Moonlight | `(0.13, 0.19, 0.32)` | `(0.06, 0.10, 0.13)` |

These are artistic illumination coefficients rather than measured radiometric values. Rebalance them against your exposure and tone-mapping curve.

## 3.4. Rim lighting

Avoid applying a bright white outline to every object.

Rim lighting should indicate a relationship to the light direction and atmospheric conditions.

```glsl
float fresnel = 1.0 - max(dot(N, V), 0.0);

float rim = pow(fresnel, 3.0);

float directional = smoothstep(
    -0.2, 0.65, dot(N, L)
);

vec3 rimLight =
    uRimColor *
    rim *
    directional *
    uRimStrength;
```

Recommended starting strengths:

| Material | Rim strength |
|---|---:|
| Grass | 0.02–0.08 |
| Foliage | 0.05–0.15 |
| Character hair | 0.08–0.20 |
| Buildings | 0–0.04 |
| Rocks | 0–0.05 |

Rim lighting should almost disappear on cloudy days.

If you use character shaders with dedicated anime hair and face shading, keep them separate from the environment's lighting system while sharing the same time-of-day color parameters.

## 3.5. Shadows

Use one shadow-casting directional light for the sun.

For your initial Three.js implementation:

```typescript
sun.castShadow = true;

sun.shadow.mapSize.set(1024, 1024);

sun.shadow.camera.left = -20;
sun.shadow.camera.right = 20;
sun.shadow.camera.top = 20;
sun.shadow.camera.bottom = -20;

sun.shadow.camera.near = 1;
sun.shadow.camera.far = 100;

sun.shadow.normalBias = 0.025;
```

The bias value depends on world scale and geometry; it is a starting point only.

A 1024² shadow map covering 40 meters yields approximately 3.9 cm per texel in the orthographic projection. Expanding that same map to cover an entire countryside greatly reduces local shadow quality.

Prefer:

- A compact, player-centered shadow region.
- One shadow cascade or map on phones.
- A larger or second shadow region on laptops if profiling allows.
- Baked shadows for distant static scenery.
- Simplified shadow-caster geometry for trees.
- Blob/contact shadows for small dynamic objects.

Snap the directional shadow camera's movement to its light-space texel grid to reduce shadow shimmering.

Important Three.js details:

- A custom `ShaderMaterial` does not automatically receive the full built-in lighting and shadow implementation merely because a directional light exists.
- Either incorporate the appropriate shader chunks and uniforms, implement custom shadow sampling, or extend a built-in material using `onBeforeCompile`.
- Animated alpha-tested foliage should use matching deformation and alpha clipping in its custom depth material if it casts shadows.

Otherwise, the visible tree can move in the wind while its shadow remains static or renders as rectangular leaf cards.

## 3.6. Ambient occlusion

Use baked or authored ambient occlusion as the baseline.

Good locations for AO:

- Under roof overhangs.
- At wall and ground intersections.
- Between tree canopy lobes.
- Around roots and rocks.
- Inside wooden structural joints.
- In the lower portions of dense vegetation.

If you already bake Blender Cycles indirect illumination into vertex colors or lightmaps, reuse that pipeline. Be careful not to multiply fully baked occlusion with an additional equally strong AO term.

```glsl
float ao = mix(1.0, bakedAO, 0.60);

vec3 result = directLight +
              indirectLight * ao;
```

Applying AO mainly to ambient illumination is generally preferable to darkening direct sunlight equally.

The desired outcome is subtle grounding, not conspicuous black creases.

Screen-space AO can be optional on laptops, but is not necessary on phones.

## 3.7. Aerial perspective and atmospheric fog

This technique has exceptionally high visual return relative to its computational cost.

<box border radius="lg" padding={3} gap={2}>
  <svg viewBox="0 0 340 154" width="100%">
    <rect width="340" height="154" rx="5" fill="#C6DEE6"/>
    <path d="M0 94 L44 43 75 69 131 24 183 70 239 29 285 67 340 35V154H0Z" fill="#A8C4D2"/>
    <path d="M0 114 L43 78 76 94 127 61 177 90 218 55 275 81 340 67V154H0Z" fill="#83ACB8"/>
    <path d="M0 123 Q45 76 103 104 Q154 138 214 89 Q283 71 340 104V154H0Z" fill="#628F91"/>
    <path d="M0 143 Q71 103 143 126 Q200 100 269 132 Q302 119 340 113V154H0Z" fill="#557E62"/>
    <path d="M0 154V132Q84 115 155 141 Q256 119 340 142V154Z" fill="#365C42"/>
    <g fontSize="9.5" fill="#304B52"><text x="137" y="21">Distant mountains</text><text x="220" y="81">Middle ground</text></g>
    <text x="9" y="149" fontSize="9.5" fill="#F1F4E7">Foreground</text>
  </svg>
  <caption>Distance progressively reduces contrast and moves environmental colors toward the atmospheric horizon color.</caption>
</box>

For a first implementation:

\[
T(d)=e^{-\sigma d}
\]

\[
C_{\mathrm{final}}=T(d)C_{\mathrm{surface}}+
(1-T(d))C_{\mathrm{fog}}
\]

```glsl
float distanceToCamera = length(
    worldPosition - cameraPosition
);

float fogAmount =
    1.0 - exp(-uFogDensity * distanceToCamera);

vec3 finalColor = mix(
    surfaceColor,
    uFogColor,
    fogAmount
);
```

For a farming game, height fog is particularly useful for morning mist above rivers, valleys and rice paddies.

### Analytical exponential height fog

Let atmospheric density be:

\[
\rho(y)=\rho_0 e^{-k(y-y_0)}
\]

Integrating along the segment from the camera to the surface gives the following implementation:

```glsl
float heightFog(
    vec3 camera,
    vec3 point,
    float density,
    float falloff,
    float baseHeight
) {
    float d = length(point - camera);

    float dy = point.y - camera.y;
    float a = falloff * dy;

    float originDensity = exp(
        clamp(
            -falloff * (camera.y - baseHeight),
            -15.0, 15.0
        )
    );

    float integralFactor;

    if (abs(a) < 0.001) {
        integralFactor = 1.0 - 0.5 * a;
    } else {
        integralFactor =
            (1.0 - exp(clamp(-a, -15.0, 15.0))) / a;
    }

    float opticalDepth = max(
        density * originDensity * d * integralFactor,
        0.0
    );

    return 1.0 - exp(-min(opticalDepth, 20.0));
}
```

Use sensible bounds on camera height and fog parameters; the exponential clamps are numerical safeguards, not part of the exact integral.

For cheaper low-tier materials, calculate fog per vertex and interpolate the result.

### Starting parameters

| Weather | Density \(\sigma\), m⁻¹ | Height falloff, m⁻¹ |
|---|---:|---:|
| Clear summer | 0.0015–0.003 | 0.015 |
| Humid afternoon | 0.003–0.006 | 0.020 |
| Morning mist | 0.006–0.015 | 0.040 |
| Rain | 0.008–0.020 | 0.015 |

For constant-density fog, a density of 0.003 produces approximately 45% fog blending at 200 meters.

Match the fog color to the sky's horizon color in linear space. Otherwise, the terrain horizon and sky may appear disconnected.

## 3.8. Bloom

Bloom is an accent, not the foundation of anime rendering.

Use it for:

- Sun disk.
- Bright clouds near the sun.
- Reflections on water.
- Fireflies.
- Lanterns.
- Bright magical effects.

Avoid making all ordinary white surfaces glow.

Starting HDR settings:

| Parameter | Value |
|---|---:|
| Luminance threshold | 1.0–1.3 |
| Soft knee | 0.25–0.5 |
| Strength | 0.08–0.20 |
| First bloom resolution | Half or quarter resolution |
| Blur levels | 3–4 |

A custom downsampled bloom chain can be substantially cheaper than a general-purpose full-featured post-processing stack.

On low-tier phones, replace bloom with localized emissive glow sprites and a procedural sun halo.

---

# 4. Hand-painted textures without large texture assets

## 4.1. The hand-painted look is a spatial organization problem

It is tempting to think that the defining characteristic of a painted environment is visible brush strokes.

In practice, the more important features are:

- Simplified color masses.
- Deliberate edge sharpness.
- Large-scale surface variation.
- Controlled distribution of small details.
- Color changes that communicate material and form.
- Areas where no detail is necessary.

An ordinary photorealistic texture with a painterly filter often retains the wrong underlying detail structure.

## 4.2. Vertex colors and procedural material gradients

Use Blender to paint or procedurally generate:

| Data | Purpose |
|---|---|
| Vertex RGB | Broad albedo variation |
| AO attribute | Baked local occlusion |
| Height mask | Dirt, moss or vertical gradients |
| Wind mask | Vegetation movement |
| Material mask | Selective procedural effects |

Do not overload the same channels with incompatible meanings. If vertex RGB contains actual albedo, keep arbitrary data masks in separate attributes or textures.

For example, a rock shader can combine slope, height and a low-frequency noise field:

```glsl
float moss = smoothstep(
    0.45, 0.78, worldNormal.y
);

float upper = smoothstep(
    uRockBottom,
    uRockTop,
    worldPosition.y
);

vec3 stone = mix(
    uRockBase,
    uRockLight,
    upper * 0.25
);

float patch = smoothstep(
    0.45, 0.60,
    texture2D(
        uMacroNoise,
        worldPosition.xz * 0.12
    ).r
);

stone = mix(
    stone,
    uMossColor,
    moss * patch * 0.65
);
```

This produces broadly arranged moss instead of uniform noisy green coloration.

### Suggested procedural variation scales

| Texture scale | Typical use |
|---|---|
| 10–30 m | Terrain color regions |
| 2–8 m | Meadows, soil patches |
| 0.3–2 m | Rock surfaces, moss |
| 0.05–0.3 m | Painted edges, weathering |
| Below 0.05 m | Select hero assets only |

Broad color transitions can be stored in vertex colors. Detailed brush shapes can be stored in small reusable texture atlases.

## 4.3. Gradient maps and palette strips

Gradient textures are extremely efficient for stylized rendering.

Instead of storing full RGB coloration in every texture, store a scalar that represents material tone and sample a shared gradient.

```glsl
float tone = texture2D(uToneMap, vUv).r;

vec3 painted = texture2D(
    uPaletteAtlas,
    vec2(tone, uMaterialPaletteRow)
).rgb;
```

Use a 256×16 or 256×32 texture containing different material ramps.

<box border radius="lg" padding={3} gap={2}>
  {#each [{n:"Summer grass",c:["#345944","#517C48","#7B9C50","#B1C67B"]},{n:"Forest floor",c:["#453E37","#68573E","#8B7B50","#BBA774"]},{n:"Weathered wood",c:["#594C50","#92745C","#BE9D76","#DFCAA2"]},{n:"River stone",c:["#586776","#7D8D91","#ADB3AA","#D9D7BD"]},{n:"Autumn foliage",c:["#77554C","#A06A43","#C68C48","#E6BC72"]}] as r}
    <row align="center">
      <box width="100px"><caption>{r.n}</caption></box>
      <svg viewBox="0 0 200 22" width="100%" height="22px">
        <defs><linearGradient id={`g${r.n.replaceAll(" ","")}`}>{#each r.c as c,i}<stop offset={`${100*i/(r.c.length-1)}%`} stopColor={c}/>{/each}</linearGradient></defs>
        <rect width="200" height="22" rx="3" fill={`url(#g${r.n.replaceAll(" ","")})`}/>
      </svg>
    </row>
  {/each}
</box>

Benefits include:

- Easy seasonal changes.
- Consistent material colors.
- Small texture memory footprint.
- Simple artist-facing controls.
- Ability to separate surface structure from final coloration.

For palette atlases, sample the center of the selected row, avoid unintended mipmap blending between rows, and apply the appropriate sRGB-to-linear conversion.

## 4.4. Painterly brush textures

Create one or two small atlases containing original:

- Dry-brush marks.
- Leaf-like stamps.
- Irregular paint patches.
- Soft-edged stains.
- Stone discolorations.
- Wood edge marks.

Use them selectively on world surfaces and decals.

The aim is not to introduce visible brush strokes everywhere. It is to produce recognizable variations in paint-like shapes.

On distant surfaces, fade out the brush texture gradually. Without distance fading, high-frequency stylized marks can shimmer as the camera moves.

### Asset memory strategy

| Texture | Recommended size |
|---|---:|
| Grass and leaf masks | 256²–512² |
| Shared environment brush atlas | 512²–1024² |
| Terrain biome color map | 256²–1024² per region |
| Building material atlas | 1024² |
| Cloud atlas | 1024²–2048² |
| Material palette | 256×16 |
| Reusable noise | 128²–256² |

Use KTX2/Basis Universal GPU-compressed textures where suitable, transcoded to supported device formats. Ordinary PNG/JPEG file size does not determine decoded GPU memory usage.

## 4.5. Kuwahara and painterly post-processing

The Kuwahara filter is an edge-preserving smoothing filter that can produce regions resembling painted color patches.

The anisotropic variant from Kyprianidis, Kang and Döllner is particularly relevant:

- [Image and Video Abstraction by Anisotropic Kuwahara Filtering](https://www.kyprianidis.com/p/pg2009/index.html), 2009.
- [Anisotropic Kuwahara Filtering on the GPU](https://www.kyprianidis.com/p/gpupro/), GPU Pro, 2010.

The anisotropic approach adapts its filtering to local image structure, allowing stronger abstraction along features while preserving important boundaries. <Cite refs={["turn695467search2","turn695467search0"]}/>

<AsyncImageGroup query={["anisotropic Kuwahara filter landscape original image painterly filtered comparison Kyprianidis","Kuwahara filter game environment painterly rendering comparison original filtered"]} aspectRatio="16:9"/>

The classical filter divides a neighborhood into four overlapping regions, computes the mean and variance of each, and chooses the mean of the region with the lowest variance.

\[
\boldsymbol\mu_k=\frac{1}{n}
\sum_{i\in R_k}\mathbf c_i
\]

\[
\sigma_k^2=\frac{1}{n}
\sum_{i\in R_k}\mathbf c_i^2-
\boldsymbol\mu_k^2
\]

A direct implementation with radius 3 processes four 4×4 regions, amounting to 64 texture fetches per pixel before accounting for reused samples.

{@body const [kuwRadius,setKuwRadius]=DIL.useState("3")}
{@body const [kuwRes,setKuwRes]=DIL.useState("1")}
{@body const kuwTaps=4*(Number(kuwRadius)+1)**2}
{@body const kuwPixels=1280*720*Number(kuwRes)**2}
<card gap={2}>
  <title size="md">Kuwahara cost estimator</title>
  <caption>Naive four-region implementation at a 1280×720 base resolution.</caption>
  <label>Filter radius</label>
  <segmented-control value={kuwRadius} onChange={setKuwRadius} options={[{"label":"1","value":"1"},{"label":"2","value":"2"},{"label":"3","value":"3"},{"label":"5","value":"5"}]}/>
  <label>Processing resolution</label>
  <segmented-control value={kuwRes} onChange={setKuwRes} options={[{"label":"Full","value":"1"},{"label":"Half","value":"0.5"},{"label":"Quarter","value":"0.25"}]}/>
  <grid columns={2}>
    <grid-item><caption>Samples per pixel</caption><title size="2xl" tabularNums>{kuwTaps}</title></grid-item>
    <grid-item><caption>Texture fetches / frame</caption><title size="2xl" tabularNums>{(kuwPixels*kuwTaps/1e6).toFixed(1)}M</title></grid-item>
  </grid>
  <caption>Fetch count is a workload estimate, not a prediction of GPU execution time. Caching, sample reuse and hardware throughput affect the actual cost.</caption>
</card>

There are also aesthetic problems:

- Thin grass blades can disappear.
- Character eyes and facial details can become distorted.
- UI text becomes illegible if processed.
- Temporal instability can occur at moving edges.
- Distant geometry may become excessively blurred.

### Recommendation for your game

| Platform | Painterly post-processing |
|---|---|
| Low-tier phone | Disabled |
| Mid-range phone | Disabled |
| Integrated-GPU laptop | Optional radius 1–2, reduced resolution |
| Higher-end desktop | Optional anisotropic filter |

If you implement one, apply it selectively to background scenery, exclude characters and UI, and blend the filtered result weakly with the original.

The underlying landscape should look painterly before the filter is enabled.

---

# 5. Anime water for creeks, ponds and rice paddies

## 5.1. Different bodies of water require different shaders

<grid columns={2} gap={2}>
  <grid-item>
    <AsyncImage query="anime Ghibli countryside clear shallow creek stream hand painted water stones ripples background" aspectRatio="4:3"/>
    <caption>Shallow creek: visible stones and directional ripples.</caption>
  </grid-item>
  <grid-item>
    <AsyncImage query="Ghibli anime countryside pond water lily reflections trees calm pond background painting" aspectRatio="4:3"/>
    <caption>Pond: reflections and slow surface disturbances.</caption>
  </grid-item>
  <grid-item>
    <AsyncImage query="anime Japanese countryside rice paddies reflecting sky water rice field landscape illustration" aspectRatio="4:3"/>
    <caption>Rice paddies: flat reflective water interrupted by plants.</caption>
  </grid-item>
  <grid-item>
    <AsyncImage query="Zelda Breath of the Wild stylized river water shoreline ripple foam lake gameplay" aspectRatio="4:3"/>
    <caption>Game water: readable shoreline transitions and controlled highlights.</caption>
  </grid-item>
</grid>

Use a shared water shader architecture with separate presets.

| Feature | Creek | Pond | Rice paddy |
|---|---|---|---|
| Flow | Directional | Near-static | None |
| Reflectivity | Moderate | High | High |
| Ripples | Elongated | Circular | Sparse |
| Foam | Rocks and shallow rapids | Rare | None |
| Transparency | High | Moderate | Variable |
| Surface distortion | Moderate | Low | Very low |

A generic ocean shader is not appropriate for all three.

## 5.2. Lightweight analytical wave normals

Small bodies of water often do not require visible geometric waves. Instead, animate normals.

For a sum of directional sine waves:

\[
H(\mathbf x,t)=
\sum_i A_i\sin(k_i\mathbf D_i\cdot\mathbf x-\omega_i t)
\]

The analytical derivatives give the normal:

\[
\mathbf N=
\operatorname{normalize}
\left(-\frac{\partial H}{\partial x},1,
-\frac{\partial H}{\partial z}\right)
\]

```glsl
vec2 waveGradient(
    vec2 p,
    vec2 dir,
    float wavelength,
    float amplitude,
    float speed,
    float t
) {
    dir = normalize(dir);

    float k = 6.2831853 / wavelength;

    float phase =
        k * (dot(dir, p) - speed * t);

    return dir * amplitude * k * cos(phase);
}

vec3 waterNormal(vec2 p, float t) {
    vec2 g = vec2(0.0);

    g += waveGradient(
        p, vec2(1.0, 0.2),
        1.7, 0.014, 0.35, t
    );

    g += waveGradient(
        p, vec2(-0.3, 1.0),
        0.8, 0.006, 0.18, t
    );

    g += waveGradient(
        p, vec2(0.7, -0.4),
        0.35, 0.0025, 0.12, t
    );

    return normalize(vec3(-g.x, 1.0, -g.y));
}
```

This avoids normal-map texture fetches and generates continuous motion.

For large screen coverage on phones, two scrolling normal textures may be faster than several trigonometric calculations per fragment. Benchmark both approaches on the actual devices.

## 5.3. Water depth and color

<box border radius="lg" padding={3} gap={2}>
  <svg viewBox="0 0 340 147" width="100%">
    <rect width="340" height="147" rx="5" fill="#AFC8BD22"/>
    <path d="M0 38 H340V147H0Z" fill="#89C5BE" opacity=".75"/>
    <path d="M0 19 Q42 36 87 67 Q156 98 220 119 L340 126V147H0Z" fill="#AF9D78"/>
    <path d="M0 38H340" stroke="#E8F4DE" strokeWidth="2"/>
    <path d="M111 38V80 M107 43L111 38 115 43 M107 75L111 80 115 75" stroke="#3D747D" fill="none"/>
    <path d="M255 38V120 M251 43L255 38 259 43 M251 115L255 120 259 115" stroke="#3D747D" fill="none"/>
    <text x="119" y="61" fontSize="10" fill="#315B63">Shallow</text>
    <text x="264" y="83" fontSize="10" fill="#315B63">Deep</text>
    <path d="M8 38 Q22 33 36 38T64 38" stroke="white" strokeWidth="2" fill="none"/>
    <text x="12" y="16" fontSize="10" fill="currentColor">Shore foam</text>
  </svg>
</box>

Use a depth or water thickness estimate to interpolate between shallow and deep colors:

```glsl
float absorption =
    1.0 - exp(-uAbsorption * waterDepth);

vec3 baseWater = mix(
    uShallowColor,
    uDeepColor,
    absorption
);
```

Suggested display-space colors:

| Preset | Shallow | Deep | Reflection |
|---|---|---|---|
| Summer creek | `#A5D8BE` | `#488F91` | `#C5E5E9` |
| Woodland pond | `#7AAE9B` | `#426C76` | `#ACCDD2` |
| Golden-hour pond | `#ABB69A` | `#6D827E` | `#E9C6A0` |
| Moonlit water | `#466D80` | `#263F60` | `#A6BFD9` |

### Option A: Baked water depth — mobile baseline

Store water thickness in vertex attributes or a small texture generated from the terrain heightfield:

```glsl
float waterDepth = max(
    waterSurfaceY - terrainHeight,
    0.0
);
```

This is especially suitable for static ponds and creeks because it requires no additional scene rendering.

It will not detect the changing positions of characters and movable objects. Handle their water interactions with separate ripple meshes or decals.

### Option B: Scene depth — higher quality

Render opaque geometry first into a target with a `DepthTexture`, then render water while sampling the opaque depth.

For conventional perspective depth:

```glsl
float linearDepth(float d, float near, float far) {
    float z = d * 2.0 - 1.0;

    return 2.0 * near * far /
        (far + near - z * (far - near));
}
```

```glsl
float sceneZ = linearDepth(
    texture2D(uSceneDepth, screenUV).r,
    uCameraNear,
    uCameraFar
);

float waterZ = linearDepth(
    gl_FragCoord.z,
    uCameraNear,
    uCameraFar
);

float thickness = max(sceneZ - waterZ, 0.0);
```

This is view-space depth separation rather than vertical water depth or exact ray path length. It is usually sufficient as a stylized approximation.

The formula assumes a standard perspective depth buffer. It must be changed for reverse depth, logarithmic depth or an orthographic camera.

**Critical WebGL constraint:** Do not sample a depth texture or color texture that is simultaneously attached to the framebuffer being rendered into. Use an opaque-only source target and a distinct destination for the water composite, or another properly separated render arrangement.

## 5.4. Reflections without a second scene render

For your baseline, reflect the procedural sky analytically:

```glsl
vec3 V = normalize(cameraPosition - worldPosition);

vec3 reflectedDir = reflect(-V, N);

vec3 reflection = evaluateSky(reflectedDir);

float fresnel = 0.025 +
    0.975 * pow(
        1.0 - max(dot(N, V), 0.0),
        5.0
    );

vec3 waterColor = mix(
    baseWater,
    reflection,
    fresnel * uReflectionStrength
);
```

This gives you the perceptually important sky reflection with very little additional rendering cost.

For reflected trees and buildings, consider:

| Technique | Cost | Suitability |
|---|---|---|
| Analytic sky reflection | Very low | All devices |
| Static environment cubemap | Low | All devices |
| Authored reflection texture | Low | Fixed ponds |
| Planar reflection, reduced resolution | Moderate–high | Optional laptop mode |
| Screen-space reflections | High and artifact-prone | Avoid initially |

A static environment cubemap can be blended toward your analytic sky color as time of day changes.

When the camera is close to a pond, use a few distorted reflection proxies for important trees rather than demanding accurate reflection of every object.

## 5.5. Graphic water highlights and shore foam

Roystan's widely used [Toon Water Shader tutorial](https://roystan.net/articles/toon-water/) provides a useful implementation reference for animated surface noise and depth-dependent foam. 

For narrow glints:

```glsl
vec3 H = normalize(V + uSunDir);

float spec = max(dot(N, H), 0.0);

float glint = smoothstep(
    0.94,
    0.985,
    spec
);

waterColor += uSunColor *
              glint *
              uGlintStrength;
```

For irregular shoreline foam:

```glsl
float noiseValue = texture2D(
    uNoise,
    worldPosition.xz * 2.0 +
    uFlowDir * uTime * 0.08
).r;

float foamWidth = 0.12 +
    noiseValue * 0.08;

float foam = 1.0 - smoothstep(
    foamWidth,
    foamWidth + 0.04,
    waterDepth
);

waterColor = mix(
    waterColor,
    uFoamColor,
    foam * 0.65
);
```

Only enable this in appropriate water types. A quiet pond should not have thick white foam around its entire perimeter.

For creeks, add flow-aligned white strokes using elongated noise UVs:

```glsl
vec2 flow = normalize(uFlowDir);
vec2 side = vec2(-flow.y, flow.x);

vec2 uv = vec2(
    dot(worldPosition.xz, side) * 2.4,
    dot(worldPosition.xz, flow) * 0.45
);

uv.y -= uTime * uFlowSpeed;

float streak = smoothstep(
    0.78, 0.86,
    texture2D(uNoise, uv).r
);
```

Keep streak opacity low. A few thin strokes often communicate moving water more effectively than a continuously turbulent surface.

## 5.6. Interactive ripples

For footsteps, fish and raindrops, use expanding procedural ring meshes.

```glsl
float radius = length(
    worldPosition.xz - rippleCenter
);

float wavefront = rippleAge * uRippleSpeed;

float ring = 1.0 - smoothstep(
    0.015,
    0.055,
    abs(radius - wavefront)
);

float fade = exp(-rippleAge * 1.8);

float ripple = ring * fade;
```

Maintain a small pool of 16–32 active ripples on phones. Avoid iterating over dozens of ripple centers in every water fragment.

Separate ripple geometry is efficient because the shader only processes the local affected area.

---

# 6. Color grading, LUTs and harmonious palette design

## 6.1. Study Ghibli as a background painting tradition, not a single color preset

The color palettes in *My Neighbor Totoro*, *Only Yesterday*, *Kiki's Delivery Service*, *Princess Mononoke* and *Howl's Moving Castle* differ considerably.

Kazuo Oga, who worked as art director or background artist on several of these films, is a particularly useful reference for countryside environments. His work emphasizes recognizable natural forms and highly organized painted detail. 

Useful primary visual references include Studio Ghibli's official image galleries:

- [My Neighbor Totoro](https://www.ghibli.jp/works/totoro/)
- [Only Yesterday](https://www.ghibli.jp/works/omoide/)
- [Kiki's Delivery Service](https://www.ghibli.jp/works/majo/)
- [Howl's Moving Castle](https://www.ghibli.jp/works/howl/)

Study their visual organization rather than copying particular backgrounds or assets into your game.

## 6.2. Value structure before saturation

A scene can have beautiful individual colors and still look unpleasant because its luminance structure is incoherent.

Divide the environment into several large value families:

<box border radius="lg" padding={3} gap={2}>
  <svg viewBox="0 0 340 164" width="100%">
    <g>
      <rect x="0" y="0" width="165" height="142" rx="4" fill="#81B8D8"/>
      <path d="M0 70 L40 34 71 65 126 28 165 57V142H0Z" fill="#AEC5C4"/>
      <path d="M0 96Q47 60 87 92T165 78V142H0Z" fill="#6F927C"/>
      <path d="M0 119Q51 91 104 116T165 103V142H0Z" fill="#91A858"/>
      <rect x="86" y="78" width="37" height="36" fill="#E6D7B2"/>
      <path d="M80 80L104 60 129 80Z" fill="#AA6754"/>
      <rect x="100" y="93" width="10" height="21" fill="#765D4A"/>
      <path d="M21 116V68" stroke="#785D49" strokeWidth="8"/>
      <circle cx="23" cy="61" r="25" fill="#42674B"/>
      <circle cx="8" cy="67" r="16" fill="#42674B"/>
      <path d="M101 114Q80 128 75 142H119Q112 127 106 114Z" fill="#CFBD91"/>
    </g>
    <g transform="translate(175,0)">
      <rect x="0" y="0" width="165" height="142" rx="4" fill="#B2B2B2"/>
      <path d="M0 70 L40 34 71 65 126 28 165 57V142H0Z" fill="#C0C0C0"/>
      <path d="M0 96Q47 60 87 92T165 78V142H0Z" fill="#898989"/>
      <path d="M0 119Q51 91 104 116T165 103V142H0Z" fill="#9E9E9E"/>
      <rect x="86" y="78" width="37" height="36" fill="#D9D9D9"/>
      <path d="M80 80L104 60 129 80Z" fill="#797979"/>
      <rect x="100" y="93" width="10" height="21" fill="#626262"/>
      <path d="M21 116V68" stroke="#626262" strokeWidth="8"/>
      <circle cx="23" cy="61" r="25" fill="#5A5A5A"/>
      <circle cx="8" cy="67" r="16" fill="#5A5A5A"/>
      <path d="M101 114Q80 128 75 142H119Q112 127 106 114Z" fill="#BFBFBF"/>
    </g>
    <text x="82" y="157" fontSize="11" textAnchor="middle" fill="currentColor">Color composition</text>
    <text x="257" y="157" fontSize="11" textAnchor="middle" fill="currentColor">Value study</text>
  </svg>
</box>

For clear daytime scenes, these OKLab lightness ranges are useful artistic starting points:

| Element | Approximate L range |
|---|---:|
| Cloud highlights | 0.92–0.99 |
| Horizon sky | 0.80–0.95 |
| Blue sky | 0.60–0.85 |
| Sunlit vegetation | 0.60–0.78 |
| Ordinary ground | 0.45–0.72 |
| Foliage shadow | 0.32–0.55 |
| Tree trunk | 0.28–0.55 |
| Deep local occlusion | 0.18–0.32 |

These are not universal rules. Night scenes, dense forests and rainy weather require different value structures.

The point is to avoid having every material compete for the same brightness.

## 6.3. Use OKLCH for palette authoring

RGB and HSV are useful implementation formats but imperfect tools for comparing perceived color differences.

OKLCH provides an approximate perceptual representation:

- `L`: lightness.
- `C`: chroma.
- `h`: hue angle.

The original technical reference is Björn Ottosson's [A perceptual color space for image processing](https://bottosson.github.io/posts/oklab/).

Recommended artist-facing chroma ranges:

| Surface | Typical OKLCH chroma |
|---|---:|
| White plaster, clouds | 0.005–0.045 |
| Stone | 0.015–0.065 |
| Soil and wood | 0.035–0.10 |
| Ordinary grass | 0.07–0.15 |
| Bright vegetation | 0.12–0.19 |
| Blue sky | 0.08–0.16 |
| Flowers and accent colors | 0.12–0.23 |

Not every combination of lightness, chroma and hue fits inside sRGB. Gamut-map the authored colors before exporting them to the game.

Do not perform OKLab conversions in every grass fragment. Use it in the offline palette-generation tools and precompute the resulting RGB values.

## 6.4. Seasonal palette design

A countryside game should use seasonal changes as a major source of visual variation.

<grid columns={2} gap={3}>
  {#each [{name:"Spring",c:["#C4DCE3","#A5C886","#77A36F","#D8C9A0","#DDA5AD"],desc:"Fresh light greens, soft pink accents."},{name:"Summer",c:["#67A8D3","#A8BC68","#527D50","#C9B17F","#F4E5C6"],desc:"Dense foliage, clear skies, warm soil."},{name:"Autumn",c:["#9DB4CB","#CCAA65","#AF7549","#785A48","#DCC6A7"],desc:"Ochre fields, muted blue skies, russet foliage."},{name:"Winter",c:["#91ADC7","#CBD9DC","#EEF0E8","#657C82","#987F6C"],desc:"Cool neutrals, bare wood, sparse warmth."}] as season}
    <grid-item>
      <box gap={1}>
        <row gap={0} radius="md" clip>
          {#each season.c as c}
            <box background={c} flex={1} height="50px"/>
          {/each}
        </row>
        **{season.name}**
        <caption>{season.desc}</caption>
      </box>
    </grid-item>
  {/each}
</grid>

Rather than merely replacing the grass color, change the entire environmental state:

| Property | Spring | Summer | Autumn | Winter |
|---|---|---|---|---|
| Grass height | Short–medium | Medium–tall | Uneven | Sparse |
| Sky | Soft blue | Saturated blue | Pale blue | Desaturated |
| Ground moisture | High | Variable | Lower | Frozen/wet |
| Flowers | Abundant | Selective | Sparse | Rare |
| Wind | Gentle | Broad waves | Stronger gusts | Dry/cold |
| Fog | Soft and humid | Heat haze | Morning mist | Cold haze |

The seasons should be recognizable through changes in geometry, motion, weather and ecological detail, even in a grayscale screenshot.

## 6.5. Time-of-day grading

The correct architecture is to separate:

**World illumination:** changes to sunlight, ambient light, fog, cloud shading and material responses.

**Final grading:** a relatively subtle transformation applied to the completed image.

Do not implement sunset by blending the entire screen toward orange.

A useful shared state:

```typescript
interface EnvironmentState {
    sunDirection: THREE.Vector3;
    sunColor: THREE.Color;

    skyZenith: THREE.Color;
    skyMiddle: THREE.Color;
    skyHorizon: THREE.Color;

    skyAmbient: THREE.Color;
    groundBounce: THREE.Color;

    cloudLight: THREE.Color;
    cloudMiddle: THREE.Color;
    cloudShadow: THREE.Color;

    fogColor: THREE.Color;
    fogDensity: number;
    fogHeightFalloff: number;

    windDirection: THREE.Vector2;
    windStrength: number;

    exposure: number;
    gradeStrength: number;
}
```

Interpolate between authored keyframes at appropriate times of day, and use smooth curves for sun intensity near sunrise and sunset.

The public Genshin presentation is relevant here because its dynamic lighting and environment appearance are coordinated with a day/night cycle while retaining artist control. <Cite refs={["turn654253search0","turn624528search21"]}/>

## 6.6. LUT-based color grading in WebGL2

Three-dimensional lookup tables are ideal for applying consistent cinematic transformations inexpensively.

The foundational production-oriented reference is [GPU Gems 2, Chapter 24: Using Lookup Tables to Accelerate Color Transformations](https://developer.nvidia.cn/gpugems/gpugems2/part-iii-high-quality-rendering/chapter-24-using-lookup-tables-accelerate-color). 

Use either:

- `THREE.Data3DTexture` with a GLSL ES 3.00 `sampler3D`.
- A 2D LUT atlas for easier pipeline compatibility.
- Three.js's built-in [LUTPass](https://threejs.org/docs/pages/LUTPass.html).

Memory requirements are tiny compared with environment textures.

| LUT resolution | RGBA8 memory |
|---|---:|
| 16³ | 16 KiB |
| 32³ | 128 KiB |
| 64³ | 1 MiB |

A 32³ LUT is usually sufficient for smooth color grading.

### GLSL 3D LUT sampling

```glsl
uniform highp sampler3D uLUT;

uniform float uLUTSize;
uniform float uGradeStrength;

vec3 applyLUT(vec3 color) {
    color = clamp(color, 0.0, 1.0);

    vec3 uvw =
        color * (uLUTSize - 1.0) / uLUTSize +
        0.5 / uLUTSize;

    vec3 graded = texture(uLUT, uvw).rgb;

    return mix(
        color,
        graded,
        uGradeStrength
    );
}
```

This assumes the LUT input and output are in the same defined color space.

If the LUT was authored in sRGB display space, the shader must perform the appropriate transfer-function conversion around it. Applying an sRGB-authored LUT directly to scene-linear HDR values will produce incorrect grading.

### Custom LUT generation

1. Generate an identity LUT.
2. Apply the desired grading in an image editor or custom offline tool.
3. Export the transformed LUT without resizing or introducing unintended color conversions.
4. Load it as numeric texture data.
5. Verify it against reference images.

Create separate LUTs for clear daytime, overcast, sunset and night. Interpolate the resulting colors or LUT data rather than switching abruptly.

## 6.7. Tone mapping and color-management pitfalls

Three.js explicitly distinguishes Linear-sRGB working space from sRGB display space. It also requires appropriate output transformation when using post-processing. <Cite refs={["turn695467search3","turn695467search7"]}/>

Your rendering pipeline should follow one of these arrangements:

**Linear-display LUT:**

```text
Linear HDR scene
    ↓
HDR bloom
    ↓
Tone mapping
    ↓
Linear-display LUT
    ↓
sRGB output encoding
```

**sRGB-authored LUT:**

```text
Linear HDR scene
    ↓
HDR bloom
    ↓
Tone mapping
    ↓
sRGB transfer encoding
    ↓
sRGB LUT
    ↓
Display
```

In the second arrangement, do not encode the result to sRGB again.

R3F and Three.js defaults can differ from a custom post-processing pipeline. Explicitly configure and test your color-management assumptions.

A minimal R3F configuration for a custom final pass might start with:

```tsx
<Canvas
    flat
    dpr={[1, 1.25]}
    gl={{
        antialias: false,
        powerPreference: 'high-performance'
    }}
>
    <CountrysideScene />
    <CustomRenderPipeline />
</Canvas>
```

The custom pipeline must take responsibility for tone mapping and final output encoding exactly once. A raw custom shader does not necessarily perform the same output transformations as Three.js's built-in materials.

### Which tone mapper?

| Curve | Characteristics |
|---|---|
| No tone mapping | Precise palette control, clips HDR |
| Reinhard | Cheap, potentially dull highlights |
| Neutral | Useful for preserving a clean material appearance |
| ACES-style | Cinematic highlight compression; can modify color relationships |
| Custom shoulder curve | Maximum artistic control |

For your visual target, compare a neutral tone mapper against a custom mild highlight shoulder. Do not assume that ACES is inherently preferable for anime rendering.

Test against skin tones, white clouds, green vegetation, red roofs and saturated flowers simultaneously.

---

# 7. What existing studios and games can teach you

There is an important evidence distinction: some games have detailed public graphics presentations, while others have interviews about artistic direction without disclosure of their internal shader algorithms.

The following separates verified production information from adaptation and visual analysis.

## 7.1. Genshin Impact — the strongest overall technical reference

<AsyncImageGroup query={["Genshin Impact Mondstadt green fields landscape trees blue sky clouds","Genshin Impact Liyue Qingce Village terraced rice fields landscape","Genshin Impact Inazuma countryside sunset environmental art"]} aspectRatio="16:9" layout="bento"/>

**Primary source:** [Genshin Impact: Crafting an Anime Style Open World — GDC 2021](https://gdcvault.com/play/1027539/-Genshin-Impact-Crafting-an)

**Video:** [Official GDC recording](https://www.youtube.com/watch?v=-JFyAdI_rO8)

**Japanese technical coverage:** [4Gamer's presentation report](https://www.4gamer.net/games/486/G048621/20210724002/)

Documented relevant practices include:

- Coordinated dynamic environment lighting.
- Integration of terrain color into grass appearance.
- Different vegetation and terrain treatments across regions.
- Artist control over cloud shape and evolution.
- Special tree shading designed to approximate anime tonal relationships.
- Artist-directed visual treatment alongside procedural systems. <Cite refs={["turn654253search0","turn624528search21"]}/>

### What to implement in your game

Create a biome authoring system that simultaneously defines:

```typescript
interface BiomePreset {
    terrainPalette: string[];
    grassPalette: string[];
    foliagePalette: string[];

    grassSpecies: string[];
    treeSpecies: string[];

    vegetationDensity: number;
    macroColorScale: number;

    windResponse: number;
    fogMultiplier: number;
}
```

The most important lesson is not one specific shader. It is that the artist controls the relationships between all the environmental systems.

A technically sophisticated grass shader cannot repair a mismatched terrain palette.

## 7.2. Ni no Kuni — translating traditional animation into 3D

<AsyncImageGroup query={["Ni no Kuni Wrath of the White Witch countryside overworld landscape","Ni no Kuni Wrath of the White Witch Ding Dong Dell village anime graphics"]} aspectRatio="16:9"/>

Level-5 collaborated with Studio Ghibli for *Ni no Kuni: Wrath of the White Witch*. Interviews describe Ghibli's involvement in animated sequences and supervision of real-time cutscenes, and Level-5's effort to reproduce an animated visual experience with cel-shaded 3D rendering. <Cite refs={["turn654253search37","turn654253search29"]}/>

References:

- [Level-5 president Akihiro Hino on Ni no Kuni and Studio Ghibli](https://gameinformer.com/b/features/archive/2012/10/19/extended-interview-level-5-president-akihiro-hino-talks-ni-no-kuni-and-studio-ghibli)
- [RPG Site developer interview](https://www.rpgsite.net/interview/3075-e3-2012-ni-no-kuni-wrath-of-the-white-witch-interview)
- [Academic analysis of Ni no Kuni's adaptation of Ghibli aesthetics](https://journal.animationstudies.org/article/id/116/)

I did not find a sufficiently detailed public Level-5 shader specification to establish its exact cel thresholds, shadow algorithms or environmental texture budgets.

### What to implement in your game

Use a visual separation between characters and background scenery:

| Characters | Background |
|---|---|
| Crisp cel boundaries | Softer tonal transitions |
| Deliberate silhouettes | More irregular natural shapes |
| Controlled facial shading | Broad environmental illumination |
| Selective outlines | Minimal or no outlines |
| Strong local readability | Atmospheric depth |

This division is central to achieving the appearance of animated characters inhabiting a painted world.

## 7.3. Zelda: Breath of the Wild and Tears of the Kingdom

<AsyncImageGroup query={["Zelda Breath of the Wild Kakariko Village countryside scenery","Zelda Breath of the Wild Hyrule field distant mountains atmospheric perspective","Zelda Tears of the Kingdom Hateno village countryside landscape"]} aspectRatio="16:9" layout="bento"/>

**Primary source:** [Change and Constant: Breaking Conventions with Breath of the Wild — GDC 2017](https://www.gdcvault.com/play/1024562/Change-and-Constant-Breaking-Conventions-with-The-Legend-of-Zelda-Breath-of-the-Wild)

Nintendo's public presentation discusses the relationship between artistic direction, playability and the conventions of the game's world. 

For *Tears of the Kingdom*, Nintendo European Research & Development also publicly documents a continuous-LOD rendering system for terrain elements, including caves and sky islands:

[Nintendo NERD — terrain rendering and WYSIWYG production tools](https://www.nerd.nintendo.com/2024/06/24/TOTK1.html). 

### Relevant principles

The following are my visual and design analysis, not a claim about Nintendo's private implementation:

- Use terrain and silhouettes to communicate navigable space.
- Reserve stronger contrast for important landmarks.
- Make distant hills readable through atmospheric separation.
- Integrate grass, weather, water and vegetation into a coherent environmental simulation.
- Avoid excessive texture frequency on ordinary walkable terrain.

For a farming game, the analogous landmarks are windmills, barns, large trees, village gates, rivers, bridges and distant mountain peaks.

The environment should guide the player even without UI markers.

## 7.4. Rune Factory: Guardians of Azuma

<AsyncImageGroup query={["Rune Factory Guardians of Azuma spring village farm landscape","Rune Factory Guardians of Azuma autumn village environment architecture","Rune Factory Guardians of Azuma summer village countryside graphics"]} aspectRatio="16:9" layout="bento"/>

Developer interviews discuss the Eastern-inspired setting, Japanese architectural references, and an effort to present a cleaner visual identity with more expressive 3D characters. <Cite refs={["turn624528search17","turn624528search9"]}/>

References:

- [Producer Hisashi Fujii interview — Gematsu](https://www.gematsu.com/2025/03/rune-factory-guardians-of-azuma-interview-with-producer-hisashi-fujii-setting-village-building-romance-and-more)
- [Producer interview — Nintendo Life](https://www.nintendolife.com/features/rune-factory-guardians-of-azuma-producer-reveals-his-favourite-bachelor-and-bachelorette)
- [RPG Site development interview](https://dev.rpgsite.net/interview/17024-rune-factory-guardians-azuma-interview-talking-new-twist-on-the-series-with-producer-hisashi-fuji)

I could not verify exact production implementations for its foliage shaders, color grading, lighting ramps or shadow-map configuration.

Nevertheless, its visual organization is useful for your game.

### What I would borrow from its appearance

- Clean roof shapes and recognizable architectural silhouettes.
- Relatively uncluttered surfaces.
- Strong seasonal color identities.
- Brightly readable plants and crops.
- Deliberately constructed paths and village layout.
- Clear character presentation against colorful backgrounds.

In particular, its clean architecture is a good counterweight to the more irregular natural vegetation associated with Ghibli countryside backgrounds.

## 7.5. Ghost of Tsushima — vegetation motion and environmental coherence

<AsyncImageGroup query={["Ghost of Tsushima pampas grass field blowing wind gameplay landscape","Ghost of Tsushima golden forest wind leaves environmental art"]} aspectRatio="16:9"/>

The game is not an anime farming reference, but it is one of the strongest publicly documented examples of environmental motion functioning as a coherent visual system.

Recommended sources:

- [Procedural Grass in Ghost of Tsushima — GDC 2021](https://gdcvault.com/play/1027033/)
- [Blowing from the West: Simulating Wind — GDC](https://www.gdcvault.com/play/1027350/Blowing-from-the-West-Simulating)
- [How stunning visual effects bring Ghost of Tsushima to life — developer blog](https://blog.playstation.com/2021/01/12/how-stunning-visual-effects-bring-ghost-of-tsushima-to-life/)
- [Real-Time Samurai Cinema — SIGGRAPH 2021](https://advances.realtimerendering.com/s2021/jpatry_advances2021/index.html)

### What to implement

Build a single environmental wind service:

```text
Wind field
 ├── Grass
 ├── Rice and wheat
 ├── Tree branches
 ├── Loose leaves
 ├── Hanging cloth
 ├── Chimney smoke
 ├── Wind chimes
 └── Water ripples
```

Wind direction and gust timing should be correlated across these systems.

That coherence is more convincing than individually sophisticated effects which behave independently.

## 7.6. Indie technical-art references

These are useful because their production constraints are closer to a small development team than those of large commercial studios.

| Reference | Main relevance |
|---|---|
| [Giant's End Village](https://80.lv/articles/giant-s-end-village-making-an-environment-in-the-ghibli-stlye) | Custom foliage normals, Ghibli-inspired environment composition |
| [Designing a Ghibli-Inspired Windmill](https://80.lv/articles/designing-a-ghibli-inspired-windmill-in-ue4) | Cloud cards, architectural materials and stylized lighting |
| [Creating a Stylized Ghibli-Inspired Truck](https://80.lv/articles/creating-a-stylized-ghibli-inspired-truck-in-maya-substance-3d-ue5) | Painted cloud planes, vegetation animation, vertex masks |
| [Quibli Anime Shaders and Tools](https://80.lv/articles/quibli-anime-shaders-and-tools) | Modular stylized material system |
| [Roystan's Grass Shader](https://roystan.net/articles/grass-shader/) | Grass geometry and procedural wind concepts |
| [Roystan's Toon Water](https://roystan.net/articles/toon-water/) | Animated noise and shoreline foam |
| [Al-Ro's Three.js Grass](https://al-ro.github.io/projects/grass/) | Directly relevant WebGL instancing implementation |

Although many of these tutorials use Unity or Unreal Engine, the underlying techniques are transferable to GLSL. Engine-specific tessellation, geometry shaders, compute shaders and virtual texture systems are the notable exceptions.

---

# 8. WebGL2 performance budgets and mobile pitfalls

## 8.1. Establish hardware targets before optimizing

An integrated-GPU laptop and a mid-range smartphone can have very different bottlenecks.

Phones frequently suffer from:

- Fragment processing and transparent overdraw.
- Memory bandwidth.
- Render target transfers.
- Thermal throttling.
- Browser process memory limits.

Laptops with integrated GPUs share many bandwidth limitations but may also have different driver overhead and power constraints.

Define three quality profiles initially.

| Setting | Mobile baseline | Laptop baseline | High quality |
|---|---:|---:|---:|
| Target frame rate | 30 FPS | 60 FPS | 60 FPS |
| Internal pixels | 0.65–1.0M | 1.0–2.1M | 2.1–3.7M |
| Draw calls, including passes | 60–120 | 100–200 | 200–350 |
| Visible main-pass triangles | 100–250k | 250–600k | 600k–1.2M |
| Grass instances | 20–40k | 40–90k | 90–180k |
| Shadow map | 1024² | 1024²–2048² | 2048²+ |
| Grass shadows | Off | Near-only optional | Optional |
| Cloud cards | 8–24 | 16–36 | 24–48 |
| SSAO | Off | Optional | Optional |
| Bloom | Sprites/off | Reduced-resolution | Multi-level |
| Water reflections | Analytic | Cubemap/analytic | Optional planar |
| Kuwahara | Off | Off by default | Optional |
| Tracked GPU-resource budget | 64–128 MiB | 128–256 MiB | 256–512 MiB |

These are **initial engineering budgets, not guaranteed device capabilities**. Profile a populated farm village, not an isolated grass demonstration.

## 8.2. Proposed GPU frame-time allocation

<box gap={3}>
  <title size="sm">Mobile — 30 FPS</title>
  <row align="baseline"><title size="2xl" tabularNums>25 ms</title><caption>target GPU work / 33.3 ms frame</caption></row>
  <row gap={0} height="18px" radius="sm" clip>
    {#each [{n:5,c:"#7591B2"},{n:4,c:"#78A37B"},{n:5,c:"#B5C278"},{n:3,c:"#B8A583"},{n:2,c:"#82B5BF"},{n:2,c:"#A58BB8"},{n:4,c:"#A4A4A4"},{n:8.3,c:"#88888822"}] as x}<box flex={x.n} background={x.c}/>{/each}
  </row>
  <title size="sm">Integrated-GPU laptop — 60 FPS</title>
  <row align="baseline"><title size="2xl" tabularNums>14 ms</title><caption>target GPU work / 16.7 ms frame</caption></row>
  <row gap={0} height="18px" radius="sm" clip>
    {#each [{n:2.5,c:"#7591B2"},{n:2,c:"#78A37B"},{n:3,c:"#B5C278"},{n:2,c:"#B8A583"},{n:1,c:"#82B5BF"},{n:1.5,c:"#A58BB8"},{n:2,c:"#A4A4A4"},{n:2.7,c:"#88888822"}] as x}<box flex={x.n} background={x.c}/>{/each}
  </row>
  <table>
    {#each [{n:"Opaque environment",m:5,l:2.5,c:"#7591B2"},{n:"Characters and props",m:4,l:2,c:"#78A37B"},{n:"Vegetation",m:5,l:3,c:"#B5C278"},{n:"Shadows",m:3,l:2,c:"#B8A583"},{n:"Sky and water",m:2,l:1,c:"#82B5BF"},{n:"Post-processing",m:2,l:1.5,c:"#A58BB8"},{n:"Other GPU work",m:4,l:2,c:"#A4A4A4"}] as x}
      <table-row>
        <table-cell><row align="center" gap={2}><box background={x.c} size="10px" radius="sm"/><text size="sm">{x.n}</text></row></table-cell>
        <table-cell align="end"><text tabularNums>{x.m} ms</text></table-cell>
        <table-cell align="end"><text tabularNums>{x.l} ms</text></table-cell>
      </table-row>
    {/each}
  </table>
  <caption>Suggested allocations, not benchmark results. CPU execution and GPU execution can overlap, but both must independently meet their frame deadlines.</caption>
</box>

## 8.3. Device pixel ratio is a major cost multiplier

A phone displaying a 390×844 CSS-pixel viewport at a native DPR of 3 renders:

\[
1170\times2532=2,962,440\text{ pixels}
\]

At DPR 1.5, it renders 740,610 pixels — one-quarter as many.

This affects:

- Every fullscreen post-processing pass.
- Transparent foliage overdraw.
- Water shaders.
- Shadow sampling in the main pass.
- Render-target memory and bandwidth.

{@body const [renderW,setRenderW]=DIL.useState("390")}
{@body const [renderH,setRenderH]=DIL.useState("844")}
{@body const [renderDPR,setRenderDPR]=DIL.useState(1.25)}
{@body const [renderFPS,setRenderFPS]=DIL.useState("30")}
{@body const [renderFormat,setRenderFormat]=DIL.useState("8")}
{@body const rw=Math.max(0,Math.min(8192,Math.floor(Number(renderW)*renderDPR)))}
{@body const rh=Math.max(0,Math.min(8192,Math.floor(Number(renderH)*renderDPR)))}
{@body const rp=rw*rh}
<card gap={3}>
  <title size="lg">Render-resolution and memory calculator</title>
  <grid columns={2}>
    <grid-item><label>Viewport width (CSS px)</label><input inputType="number" value={renderW} onChange={setRenderW}/></grid-item>
    <grid-item><label>Viewport height (CSS px)</label><input inputType="number" value={renderH} onChange={setRenderH}/></grid-item>
  </grid>
  <row align="center"><label>Device pixel ratio</label><spacer/><title size="md" tabularNums>{renderDPR.toFixed(2)}</title></row>
  <slider min={0.5} max={3} step={0.05} value={renderDPR} onChange={setRenderDPR} marks={[{"value":0.5,"label":"0.5"},{"value":1,"label":"1"},{"value":2,"label":"2"},{"value":3,"label":"3"}]}/>
  <label>Scene color buffer format</label>
  <segmented-control value={renderFormat} onChange={setRenderFormat} options={[{"label":"RGBA8","value":"4"},{"label":"RGBA16F","value":"8"}]}/>
  <label>Target frame rate</label>
  <segmented-control value={renderFPS} onChange={setRenderFPS} options={[{"label":"30 FPS","value":"30"},{"label":"60 FPS","value":"60"}]}/>
  <divider/>
  <grid columns={2} gap={3}>
    <grid-item><caption>Internal resolution</caption><title size="xl" tabularNums>{rw} × {rh}</title></grid-item>
    <grid-item><caption>Pixels per frame</caption><title size="xl" tabularNums>{(rp/1e6).toFixed(2)}M</title></grid-item>
    <grid-item><caption>One color target</caption><title size="xl" tabularNums>{(rp*Number(renderFormat)/1048576).toFixed(2)} MiB</title></grid-item>
    <grid-item><caption>Two color targets + 32-bit depth</caption><title size="xl" tabularNums>{(rp*(Number(renderFormat)*2+4)/1048576).toFixed(2)} MiB</title></grid-item>
    <grid-item span={2}><caption>Nominal color-buffer read + write traffic, one fullscreen pass</caption><title size="2xl" tabularNums>{(rp*Number(renderFormat)*2*Number(renderFPS)/1e9).toFixed(2)} GB/s</title></grid-item>
  </grid>
  <caption>Excludes MSAA, mipmaps, alignment, shadow maps, extra render targets, compression, tile-memory behavior and driver overhead. Bandwidth is a nominal calculation, not measured external memory traffic.</caption>
</card>

## 8.4. HDR render targets and compatibility

Three.js supports half-float render targets, but WebGL2 floating-point renderability depends on device capabilities. The relevant extension is `EXT_color_buffer_float`. <Cite refs={["turn695467search11","turn773758search7"]}/>

```typescript
function chooseColorBufferType(
    renderer: THREE.WebGLRenderer
) {
    const gl = renderer.getContext();

    const hasFloatColor =
        gl.getExtension('EXT_color_buffer_float') !== null;

    return hasFloatColor
        ? THREE.HalfFloatType
        : THREE.UnsignedByteType;
}
```

Treat the extension check as the first capability test. In production, also verify framebuffer completeness with the exact color, depth and multisampling configuration you intend to use.

```typescript
const target = new THREE.WebGLRenderTarget(
    width,
    height,
    {
        type: chooseColorBufferType(renderer),
        format: THREE.RGBAFormat,
        depthBuffer: true,
        stencilBuffer: false,
        samples: 0
    }
);

target.texture.colorSpace =
    THREE.LinearSRGBColorSpace;
```

For the RGBA8 fallback:

- Keep scene colors within the representable range.
- Disable or redesign effects that require HDR headroom.
- Avoid repeated nonlinear encoding and decoding.
- Watch for visible gradient banding.
- Consider small-amplitude final-stage dithering.

## 8.5. Avoid transparency overdraw

On mobile, a grass blade with one triangle can be more expensive than a somewhat larger opaque mesh if its transparent quad covers many pixels.

The problematic pattern is:

```text
Large tree leaf card
    × dozens of overlapping cards
    × many trees
    × high DPR
    × two-sided rendering
```

The geometry count may look acceptable while the fragment cost is excessive.

Recommended mitigations are tightly fitted geometry, opaque canopy clumps, alpha testing instead of blending where appropriate, aggressive foliage LOD, reduced DPR and limiting the number of transparent layers covering the same pixels.

Alpha testing still has a fragment cost and may interact poorly with some early-depth optimizations. It is not free.

Alpha-to-coverage can improve masked foliage edges when rendering to a multisampled target, but MSAA itself carries memory and resolve costs. Compare it with stochastic clipping and conventional antialiasing on representative phones.

## 8.6. Draw calls and React Three Fiber

Avoid a structure like this:

```tsx
{trees.map(tree => (
    <Tree key={tree.id} {...tree} />
))}

{grassBlades.map(blade => (
    <GrassBlade key={blade.id} {...blade} />
))}
```

Even if the rendering eventually becomes instanced, thousands of React components can introduce unnecessary CPU work and memory overhead.

Prefer systems:

```tsx
<WorldTerrain />
<GrassChunkSystem />
<TreeInstanceSystem />
<CropInstanceSystem />
<BuildingBatchSystem />
<WaterSystem />
<WeatherParticleSystem />
```

Use:

| Three.js class | Best use |
|---|---|
| `InstancedMesh` | Many objects sharing geometry and material |
| `InstancedBufferGeometry` | Custom grass, crop and foliage attributes |
| `BatchedMesh` | Multiple compatible geometries sharing a material |
| Merged `BufferGeometry` | Static props within spatial chunks |
| Ordinary `Mesh` | Hero assets and individual dynamic objects |

For frequently updated crop types, allocate buffers in advance and update only modified instance attributes.

## 8.7. Texture memory

An uncompressed 2048² RGBA8 texture consumes:

- 16 MiB without mipmaps.
- Approximately 21.3 MiB with a complete mip chain.

Ten such textures would exceed 200 MiB before accounting for geometry, shadows, framebuffers and other resources.

Prefer KTX2 and appropriately compressed formats for color textures. Preserve uncompressed or higher-quality formats only where scalar precision, alpha quality or gradient smoothness requires them.

Be especially careful with normal maps, cloud shading data and material masks: these represent numeric data and generally must not receive sRGB decoding.

## 8.8. Shader precision

Use `highp` for:

- World positions.
- Depth calculations.
- Shadow coordinates.
- Large-scale wind phase.
- Water animation with world coordinates.
- Fog calculations.

Use `mediump` selectively for bounded local quantities after testing on real mobile GPUs.

Large coordinates and ever-increasing time values can introduce visible precision problems. Use chunk-relative positions or a floating origin, and wrap periodic time functions in mathematically consistent ways.

MDN's [WebGL best practices](https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices) is a useful reference for mobile precision, memory allocation, framebuffer usage and avoiding synchronous API operations. 

## 8.9. Measure CPU and GPU separately

Three.js exposes scene-level rendering statistics:

```typescript
renderer.info.render.calls;
renderer.info.render.triangles;

renderer.info.memory.geometries;
renderer.info.memory.textures;
```

The memory fields are resource counts, not allocated memory in bytes. Maintain your own resource-byte estimates.

For multipass rendering, manage `renderer.info.autoReset` and reset statistics at the correct frame boundary so you count all relevant passes.

For GPU timing, use `EXT_disjoint_timer_query_webgl2` when available.

```typescript
const gl = renderer.getContext();

const ext = gl.getExtension(
    'EXT_disjoint_timer_query_webgl2'
);

const query = ext ? gl.createQuery() : null;

if (ext && query) {
    gl.beginQuery(ext.TIME_ELAPSED_EXT, query);

    renderScene();

    gl.endQuery(ext.TIME_ELAPSED_EXT);
}
```

Poll later frames:

```typescript
if (ext && query) {
    const available = gl.getQueryParameter(
        query,
        gl.QUERY_RESULT_AVAILABLE
    );

    const disjoint = gl.getParameter(
        ext.GPU_DISJOINT_EXT
    );

    if (available) {
        if (!disjoint) {
            const ns = gl.getQueryParameter(
                query,
                gl.QUERY_RESULT
            );

            const gpuMs = ns / 1e6;

            recordGPUTime(gpuMs);
        }

        gl.deleteQuery(query);
    }
}
```

Use a ring of pending queries in a production implementation rather than creating unbounded queries. Do not block waiting for results.

References:

- [MDN: EXT_disjoint_timer_query](https://developer.mozilla.org/en-US/docs/Web/API/EXT_disjoint_timer_query)
- [Khronos WebGL2 timer-query extension specification](https://registry.khronos.org/webgl/extensions/EXT_disjoint_timer_query_webgl2/)

These APIs measure GPU command execution without requiring the normal rendering pipeline to stall for immediate timing results. <Cite refs={["turn773758search6","turn773758search20"]}/>

## 8.10. Adaptive quality

Implement adaptive quality with hysteresis rather than continuously changing every setting.

A practical controller should:

- Track smoothed frame time and GPU time where available.
- Reduce quality after sustained overload.
- Increase quality only after a substantially longer stable period.
- Introduce a cooldown between adjustments.
- Distinguish CPU-bound from GPU-bound conditions.

Suggested order for GPU-bound degradation:

| Priority | Adjustment |
|---:|---|
| 1 | Disable optional painterly filter |
| 2 | Lower bloom resolution |
| 3 | Lower internal render resolution |
| 4 | Reduce distant grass density |
| 5 | Reduce shadow-map size or coverage |
| 6 | Simplify middle-distance trees |
| 7 | Disable planar reflections |
| 8 | Reduce near vegetation density |

Preserve the sky palette, fog, grass colors and general art direction across quality tiers. Lower quality should reduce fidelity, not fundamentally change the game's visual identity.

Test sustained gameplay for at least 15–20 minutes to reveal thermal problems. A phone that renders at 60 FPS immediately after startup may not maintain that performance.

---

# 9. Recommended production architecture

For your Three.js/R3F project, I would structure the rendering modules as follows.

```text
src/
  rendering/
    core/
      RenderPipeline.ts
      QualityManager.ts
      GPUProfiler.ts
      ResourceBudget.ts

    environment/
      EnvironmentState.ts
      TimeOfDay.ts
      WeatherSystem.ts
      SeasonSystem.ts
      WindField.ts

    sky/
      SkyDome.tsx
      CloudImpostorSystem.ts
      CloudAtlas.ts
      sky.glsl
      clouds.glsl

    terrain/
      TerrainChunkSystem.ts
      BiomeColorMap.ts
      TerrainMaterial.ts

    vegetation/
      GrassChunkSystem.ts
      CropInstanceSystem.ts
      TreeInstanceSystem.ts
      FoliageMaterial.ts
      VegetationLOD.ts

    lighting/
      AnimeLighting.ts
      ShadowSystem.ts
      AtmosphericFog.ts
      BakedLighting.ts

    water/
      WaterSystem.ts
      WaterMaterial.ts
      FlowMap.ts
      RipplePool.ts

    post/
      BloomPass.ts
      ColorGradePass.ts
      FinalOutputPass.ts

    shaders/
      common/
        color.glsl
        fog.glsl
        wind.glsl
        lighting.glsl
        noise.glsl
        palette.glsl

  art/
    palettes/
      spring.json
      summer.json
      autumn.json
      winter.json

    biomes/
      meadow.json
      rice_field.json
      woodland.json
      riverbank.json

    weather/
      clear.json
      overcast.json
      rain.json
      mist.json
```

Keep environment parameters centralized. You should be able to change the entire atmosphere of the world without separately editing every grass, water and cloud material.

For compatibility with the pinned Three.js r187 version, consult the [Three.js migration guide](https://github.com/mrdoob/three.js/wiki/Migration-Guide) before importing code from older rendering tutorials. Shader chunks and material interfaces can change between releases.

## 9.1. Build an internal technical-art editor

This is one of the highest-value investments you can make.

Create a debug panel containing:

<card gap={3}>
  <row align="center">
    <icon name="sliders-horizontal" color="secondary" size="lg"/>
    <title size="md">Environment editor specification</title>
    <spacer/>
    <caption>Proposed interface</caption>
  </row>
  {#each [{name:"Atmosphere",icon:"sun",fields:["Sun elevation and azimuth","Sky gradient","Fog density and color","Exposure"]},{name:"Vegetation",icon:"trees",fields:["Grass root/mid/tip colors","Density and LOD","Wind direction and wavelength","Canopy shadow softness"]},{name:"Clouds",icon:"cloud",fields:["Cloud coverage","Cloud tint and shadow","Altitude and drift","Silver-lining strength"]},{name:"Water",icon:"waves",fields:["Shallow/deep colors","Fresnel strength","Flow and ripples","Foam width"]},{name:"Color grading",icon:"palette",fields:["Seasonal LUT","Grade intensity","Tone mapper","Bloom intensity"]}] as group}
    <row align="start" gap={3}>
      <box background="surface-secondary" radius="md" padding={2}><icon name={group.icon} size="lg"/></box>
      <box flex={1} gap={1}>
        **{group.name}**
        <caption>{group.fields.join(" · ")}</caption>
      </box>
    </row>
  {/each}
  <divider/>
  <caption>Save and load complete environment presets as JSON. The editor should also display frame time, draw calls, visible instances and estimated GPU-resource usage.</caption>
</card>

Do not hardcode every artistic decision into GLSL. The shader defines how parameters affect the image; the environment editor lets you discover which parameters actually look good.

## 9.2. Build one representative vertical slice

Before creating a large world, build an approximately 100×100 meter test countryside containing:

- A farmhouse and wooden fence.
- A cultivated vegetable field.
- A rolling meadow.
- Three tree species.
- A narrow creek and small pond.
- A dirt path.
- Background mountains.
- One animated anime character.
- A few large cloud formations.
- Day/night and seasonal transitions.

This single environment should expose most of your rendering challenges.

Test screenshots at dawn, noon, sunset, overcast and night. Evaluate distant views, ground-level views, close-ups and movement.

---

# 10. Implementation priorities

The following order maximizes the improvement in visual quality while minimizing technical risk.

{@body const tasks=[{stage:"01",name:"Palette and atmosphere",items:["Shared environment state","Three-color sky shader","Time-of-day color presets","Distance and height fog","Correct linear color pipeline"]},{stage:"02",name:"Landscape foundations",items:["Terrain color map","Ground material gradients","Grass instancing","Coherent wind animation","Grass LOD and chunk culling"]},{stage:"03",name:"Vegetation and lighting",items:["Three tree species","Transferred canopy normals","Soft toon lighting","Baked ambient occlusion","Local sun shadows"]},{stage:"04",name:"Environmental character",items:["Painted cumulus cloud atlas","Dynamic cloud illumination","Creek and pond shaders","Water ripple pool","Seasonal vegetation presets"]},{stage:"05",name:"Production optimization",items:["Texture compression","GPU profiling","Adaptive resolution","Mobile quality profiles","Long-duration device testing"]}]}
{@body const [done,setDone]=DIL.useState({})}
<card gap={3}>
  <row align="center"><title size="md">Development checklist</title><spacer/><text color="secondary" tabularNums>{Object.values(done).filter(Boolean).length} / 25</text></row>
  <box background="surface-tertiary" height="6px" radius="full" clip><box background="#779B6A" height="6px" width={`${Object.values(done).filter(Boolean).length/25*100}%`} radius="full"/></box>
  {#each tasks as stage,i}
    <box gap={2}>
      <row align="center"><text color="secondary" size="sm" weight="medium">{stage.stage}</text> **{stage.name}**</row>
      {#each stage.items as item,j}
        <checkbox key={`${i}-${j}`} checked={!!done[`${i}-${j}`]} onChange={v=>setDone(prev=>({...prev,[`${i}-${j}`]:v}))} lineThrough={!!done[`${i}-${j}`]}>{item}</checkbox>
      {/each}
    </box>
    {#if i<tasks.length-1}<divider/>{/if}
  {/each}
  <button variant="outline" onClick={()=>GenUI.copy(tasks.map((s,i)=>s.name+"\
"+s.items.map((t,j)=>(done[`${i}-${j}`]?"[x] ":"[ ] ")+t).join("\
")).join("\
\
"))}><icon name="copy" size="sm"/> Copy checklist</button>
</card>

## 10.1. Estimated visual return versus implementation cost

<box border radius="lg" padding={3} gap={2}>
  <svg viewBox="0 0 340 300" width="100%">
    <rect x="43" y="15" width="285" height="245" rx="4" fill="#88888806"/>
    <rect x="43" y="15" width="142.5" height="122.5" fill="#659C7612"/>
    <path d="M43 15V260H328 M43 137.5H328 M185.5 15V260" stroke="currentColor" strokeOpacity=".2" strokeDasharray="4 4" fill="none"/>
    <g fill="currentColor" fontSize="9.5">
      <text x="185" y="287" textAnchor="middle">Implementation complexity →</text>
      <text transform="translate(12 138) rotate(-90)" textAnchor="middle">Visual contribution →</text>
      <text x="48" y="11" fontSize="9" opacity=".7">High return / low complexity</text>
    </g>
    {#each [{n:"Palette design",x:73,y:36,tx:83,ty:32},{n:"Fog",x:65,y:69,tx:76,ty:65},{n:"Sky gradient",x:65,y:96,tx:75,ty:93},{n:"Grass wind",x:139,y:64,tx:149,ty:60},{n:"Canopy normals",x:119,y:116,tx:129,ty:112},{n:"Cloud impostors",x:175,y:42,tx:184,ty:38},{n:"Soft shadows",x:192,y:88,tx:202,ty:85},{n:"Water shader",x:182,y:139,tx:192,ty:136},{n:"LUT grading",x:84,y:152,tx:94,ty:148},{n:"Bloom",x:112,y:184,tx:122,ty:180},{n:"Volumetric clouds",x:310,y:105,tx:319,ty:119,a:"end"},{n:"SSAO",x:238,y:185,tx:247,ty:181},{n:"Kuwahara",x:282,y:224,tx:291,ty:238,a:"end"}] as p}
      <circle cx={p.x} cy={p.y} r="4.2" fill={p.x<186&&p.y<138?"#6B9A65":"#8495A9"}/>
      <text x={p.tx} y={p.ty} fontSize="9" textAnchor={p.a||"start"} fill="currentColor">{p.n}</text>
    {/each}
  </svg>
  <caption>Qualitative assessment for this particular art direction and hardware target. It is not a measured industry dataset.</caption>
</box>

The largest early improvements will come from palette design, atmospheric perspective, sky composition, coherent vegetation motion and canopy shading.

Volumetric clouds, expensive post-processing and elaborate global illumination can be deferred until those foundations are working.

---

# 11. Consolidated research bibliography

## Studio presentations and production documentation

| Source | Year | Study for |
|---|---:|---|
| [miHoYo — Crafting an Anime Style Open World](https://gdcvault.com/play/1027539/-Genshin-Impact-Crafting-an) | 2021 | Anime environment production |
| [Sucker Punch — Procedural Grass in Ghost of Tsushima](https://gdcvault.com/play/1027033/) | 2021 | GPU grass geometry and animation |
| [Sucker Punch — Blowing from the West](https://www.gdcvault.com/play/1027350/Blowing-from-the-West-Simulating) | 2021 | Environmental wind simulation |
| [Sucker Punch — Real-Time Samurai Cinema](https://advances.realtimerendering.com/s2021/jpatry_advances2021/index.html) | 2021 | Stylized environmental rendering |
| [Guerrilla — Real-Time Volumetric Cloudscapes](https://www.guerrilla-games.com/read/the-real-time-volumetric-cloudscapes-of-horizon-zero-dawn) | 2015 | Cloud density and lighting |
| [Guerrilla — Nubis](https://www.guerrilla-games.com/read/nubis-authoring-real-time-volumetric-cloudscapes-with-the-decima-engine) | 2017 | Artist-directed cloud systems |
| [Nintendo — Change and Constant](https://www.gdcvault.com/play/1024562/Change-and-Constant-Breaking-Conventions-with-The-Legend-of-Zelda-Breath-of-the-Wild) | 2017 | Art direction and playability |
| [Nintendo NERD — TotK terrain rendering](https://www.nerd.nintendo.com/2024/06/24/TOTK1.html) | 2024 | Continuous LOD and terrain tools |

## Rendering papers and technical chapters

| Source | Subject |
|---|---|
| [Gooch et al. — A Non-Photorealistic Lighting Model](https://doi.org/10.1145/280814.280950) | Cool-to-warm NPR illumination |
| [Tiago Sousa — Vegetation Procedural Animation and Shading in Crysis](https://developer.nvidia.com/gpugems/gpugems3/part-iii-rendering/chapter-16-vegetation-procedural-animation-and-shading-crysis) | Vegetation bending and shading |
| [Kyprianidis et al. — Image and Video Abstraction by Anisotropic Kuwahara Filtering](https://www.kyprianidis.com/p/pg2009/index.html) | Painterly abstraction |
| [Anisotropic Kuwahara Filtering on the GPU](https://www.kyprianidis.com/p/gpupro/) | GPU implementation |
| [GPU Gems 2 — Using Lookup Tables to Accelerate Color Transformations](https://developer.nvidia.cn/gpugems/gpugems2/part-iii-high-quality-rendering/chapter-24-using-lookup-tables-accelerate-color) | LUT color grading |
| [GPU Gems 3 — The Importance of Being Linear](https://developer.nvidia.com/gpugems/gpugems3/part-iv-image-effects/chapter-24-importance-being-linear) | Color-space correctness |
| [Björn Ottosson — Oklab](https://bottosson.github.io/posts/oklab/) | Perceptual palette construction |

## WebGL and Three.js implementation references

| Source | Subject |
|---|---|
| [Three.js Color Management](https://threejs.org/manual/pages/color-management.html) | Linear-sRGB and display conversion |
| [Three.js WebGLRenderer](https://threejs.org/docs/pages/WebGLRenderer.html) | Rendering configuration |
| [Three.js OutputPass](https://threejs.org/docs/pages/OutputPass.html) | Tone mapping and output conversion |
| [Three.js LUTPass](https://threejs.org/docs/pages/LUTPass.html) | Color grading |
| [MDN WebGL Best Practices](https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices) | Browser GPU optimization |
| [EXT_color_buffer_float](https://developer.mozilla.org/en-US/docs/Web/API/EXT_color_buffer_float) | Floating-point render targets |
| [Khronos GPU timer queries](https://registry.khronos.org/webgl/extensions/EXT_disjoint_timer_query_webgl2/) | GPU profiling |
| [Al-Ro's Three.js Grass](https://al-ro.github.io/projects/grass/) | WebGL instanced vegetation |

---

# 12. Final recommended rendering stack

If I were implementing your game under these hardware constraints, this would be my default stack:

| Subsystem | Selected approach |
|---|---|
| Renderer | Three.js r187 WebGL2 forward renderer |
| Sky | Artist-controlled three-color gradient |
| Clouds | Painted, dynamically relit impostors |
| Grass | Instanced opaque ribbon blades |
| Wind | Shared spatial wave field |
| Trees | Mesh clumps with transferred canopy normals |
| Terrain | Vertex colors, biome maps, procedural gradients |
| Buildings | Hand-painted atlas, soft diffuse bands, baked AO |
| Characters | Dedicated anime cel shader |
| Indirect lighting | Hemisphere ambient + optional baked GI |
| Direct lighting | Single directional sun |
| Shadows | Compact player-centered directional shadow map |
| Atmosphere | Analytical distance and height fog |
| Water | Analytic waves, sky reflection, depth-based colors |
| Color grading | 32³ LUT, seasonal and time-of-day presets |
| Tone mapping | Neutral or custom mild shoulder |
| Bloom | Optional reduced-resolution pass |
| Textures | KTX2-compressed shared atlases |
| Antialiasing | Lightweight AA or tested MSAA configuration |
| Dynamic quality | GPU-time-driven resolution, LOD and density control |
| Painterly filter | Disabled by default |
| Volumetric rendering | Disabled by default |

This architecture does not require reproducing the full rendering complexity of Genshin Impact or modern console games.

It focuses instead on reproducing the perceptually important characteristics of their environments using techniques suitable for browser hardware.

**Research and implementation limitations:** I found strong public technical documentation for Genshin Impact, Ghost of Tsushima, Crytek's vegetation rendering and Guerrilla's cloud systems. The available Ni no Kuni and Rune Factory interviews are more informative about artistic direction than exact graphics implementation. I have therefore not attributed undocumented shader algorithms to those studios. The GLSL snippets, palette values, performance budgets and quality profiles in this bible are proposed implementations and starting parameters; they have not been compiled or benchmarked against your specific project or target phones.

The central principle is to make the countryside appear **painted, illuminated and alive**, rather than technologically elaborate. A carefully designed cloud silhouette, a field moving together in the wind, cool shadows beneath a tree and distant hills dissolving into summer haze will contribute more to the desired atmosphere than most expensive rendering features.

---
