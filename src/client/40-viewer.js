// The canvas view: a WebGL2 renderer for ribbons, spheres, sticks and the
// interface focus, plus a Canvas2D schematic when WebGL2 is unavailable.
//
// Two visual styles:
//   paper   – the Institute for Protein Design / RFdiffusion figure look: warm
//             light canvas, pastel chain colours (IPD's paper_* palette as used
//             in RosettaCommons/atomworks), matte shading.
//   classic – the app-theme canvas with the colour-blind-safe Okabe–Ito chains.
// UI chrome always follows the host theme tokens; only the data colours are fixed.

const MESH_VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec3 aColor;
uniform mat4 uView;
uniform mat4 uProjection;
out vec3 vNormal;
out vec3 vColor;
out vec3 vViewPos;
void main() {
  vec4 viewPosition = uView * vec4(aPosition, 1.0);
  vViewPos = viewPosition.xyz;
  vNormal = mat3(uView) * aNormal;
  vColor = aColor;
  gl_Position = uProjection * viewPosition;
}`;

const SPHERE_VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec3 aCenter;
layout(location = 2) in float aRadius;
layout(location = 3) in vec3 aColor;
uniform mat4 uView;
uniform mat4 uProjection;
out vec3 vCenterView;
out float vRadius;
out vec2 vCorner;
out vec3 vColor;
out vec3 vRay;
void main() {
  vec4 centerView = uView * vec4(aCenter, 1.0);
  vCenterView = centerView.xyz;
  vRadius = aRadius;
  vCorner = aCorner;
  vColor = aColor;
  vec4 clip = uProjection * vec4(centerView.xyz + vec3(aCorner * aRadius * 1.32, 0.0), 1.0);
  vec2 ndc = clip.xy / max(0.0001, clip.w);
  // Exact eye ray for this pixel, instead of a ray through the centre plane.
  vRay = vec3(ndc.x * (-centerView.z) / uProjection[0][0],
              ndc.y * (-centerView.z) / uProjection[1][1],
              centerView.z);
  gl_Position = clip;
}`;

// Shared lighting: a key light, a hemispheric fill, silhouette darkening and a
// soft specular. This is what separates a "figure" look from flat polygons.
const LIGHTING_GLSL = `
uniform vec3 uLight;
uniform vec3 uSky;
uniform vec3 uGround;
uniform float uSpecular;
uniform float uRim;
uniform float uSilhouette;
uniform vec3 uFogColor;
uniform float uFogNear;
uniform float uFogFar;
uniform float uFogStrength;

vec3 shadeSurface(vec3 base, vec3 normal, vec3 viewPos) {
  vec3 viewDir = normalize(-viewPos);
  vec3 ambient = mix(uGround, uSky, normal.y * 0.5 + 0.5);
  float diffuse = max((dot(normal, uLight) + 0.22) / 1.22, 0.0);
  vec3 color = base * (0.13 + ambient * 0.30 + diffuse * 0.60);
  float facing = abs(dot(normal, viewDir));
  color *= mix(uSilhouette, 1.0, facing);
  vec3 halfDir = normalize(uLight + viewDir);
  color += vec3(pow(max(dot(normal, halfDir), 0.0), 42.0) * uSpecular);
  color += vec3(uRim * pow(1.0 - facing, 3.0));
  return color;
}

vec3 applyFog(vec3 color, float distanceToEye) {
  float fog = smoothstep(uFogNear, uFogFar, distanceToEye);
  return mix(color, uFogColor, fog * uFogStrength);
}
`;

const FRAGMENT_HEADER = `#version 300 es
precision highp float;`;

const MESH_FRAGMENT = FRAGMENT_HEADER + `
in vec3 vNormal;
in vec3 vColor;
in vec3 vViewPos;
${LIGHTING_GLSL}
out vec4 outColor;
void main() {
  vec3 normal = normalize(vNormal);
  if (!gl_FrontFacing) normal = -normal;
  vec3 color = shadeSurface(vColor, normal, vViewPos);
  outColor = vec4(applyFog(color, length(vViewPos)), 1.0);
}`;

const SPHERE_FRAGMENT = FRAGMENT_HEADER + `
in vec3 vCenterView;
in float vRadius;
in vec2 vCorner;
in vec3 vColor;
in vec3 vRay;
uniform mat4 uProjection;
${LIGHTING_GLSL}
out vec4 outColor;
void main() {
  vec3 direction = normalize(vRay);
  float b = dot(direction, vCenterView);
  float c = dot(vCenterView, vCenterView) - vRadius * vRadius;
  float h = b * b - c;
  if (h < 0.0) discard;
  float t = b - sqrt(h);
  if (t < 0.0) discard;
  vec3 hit = direction * t;
  vec3 normal = normalize(hit - vCenterView);
  vec3 color = shadeSurface(vColor, normal, hit);
  outColor = vec4(applyFog(color, length(hit)), 1.0);
  vec4 clip = uProjection * vec4(hit, 1.0);
  gl_FragDepth = clamp(clip.z / clip.w * 0.5 + 0.5, 0.0, 1.0);
}`;

const STICK_VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec3 aStart;
layout(location = 2) in vec3 aEnd;
layout(location = 3) in float aRadius;
layout(location = 4) in vec3 aColorStart;
layout(location = 5) in vec3 aColorEnd;
uniform mat4 uView;
uniform mat4 uProjection;
uniform vec2 uViewport;
out vec3 vStartView;
out vec3 vEndView;
out float vRadius;
out vec3 vColorA;
out vec3 vColorB;
out vec2 vCorner;
out vec3 vRay;
void main() {
  vec4 startView = uView * vec4(aStart, 1.0);
  vec4 endView = uView * vec4(aEnd, 1.0);
  vStartView = startView.xyz;
  vEndView = endView.xyz;
  vRadius = aRadius;
  vColorA = aColorStart;
  vColorB = aColorEnd;
  vCorner = aCorner;

  vec4 clipA = uProjection * startView;
  vec4 clipB = uProjection * endView;
  vec2 ndcA = clipA.xy / max(0.0001, clipA.w);
  vec2 ndcB = clipB.xy / max(0.0001, clipB.w);
  vec2 dirPixels = (ndcB - ndcA) * uViewport;
  float lengthPixels = length(dirPixels);
  vec2 dir = lengthPixels > 0.0001 ? dirPixels / lengthPixels : vec2(1.0, 0.0);
  vec2 perpendicular = vec2(-dir.y, dir.x);

  float t = aCorner.x;
  vec4 base = mix(clipA, clipB, t);
  float radiusPixels = aRadius * uProjection[1][1] * uViewport.y / (2.0 * max(0.001, base.w));
  vec2 offsetNdc = perpendicular * aCorner.y * (2.0 * radiusPixels) / uViewport;
  vec2 ndc = base.xy / max(0.0001, base.w) + offsetNdc;
  gl_Position = vec4(ndc * base.w, base.z, base.w);
  vRay = vec3(ndc.x * base.w / uProjection[0][0], ndc.y * base.w / uProjection[1][1], -base.w);
}`;

const STICK_FRAGMENT = FRAGMENT_HEADER + `
in vec3 vStartView;
in vec3 vEndView;
in float vRadius;
in vec3 vColorA;
in vec3 vColorB;
in vec2 vCorner;
in vec3 vRay;
uniform mat4 uProjection;
${LIGHTING_GLSL}
out vec4 outColor;
void main() {
  vec3 axis = vEndView - vStartView;
  float lengthAxis = length(axis);
  if (lengthAxis < 0.0001) discard;
  vec3 axisDir = axis / lengthAxis;
  vec3 rayDir = normalize(vRay);
  vec3 originToStart = -vStartView;
  float dotRayAxis = dot(rayDir, axisDir);
  float a = max(0.0001, 1.0 - dotRayAxis * dotRayAxis);
  float b = 2.0 * (dot(rayDir, originToStart) - dotRayAxis * dot(originToStart, axisDir));
  float c = dot(originToStart, originToStart) - dot(originToStart, axisDir) * dot(originToStart, axisDir) - vRadius * vRadius;
  float discriminant = b * b - 4.0 * a * c;
  if (discriminant < 0.0) discard;
  float t = (-b - sqrt(discriminant)) / (2.0 * a);
  if (t < 0.0) discard;
  vec3 hit = rayDir * t;
  float along = dot(hit - vStartView, axisDir);
  if (along < 0.0 || along > lengthAxis) discard;
  vec3 centerLine = vStartView + axisDir * along;
  vec3 normal = normalize(hit - centerLine);
  vec3 color = shadeSurface(mix(vColorA, vColorB, along / lengthAxis), normal, hit);
  outColor = vec4(applyFog(color, length(hit)), 1.0);
  vec4 clip = uProjection * vec4(hit, 1.0);
  gl_FragDepth = clamp(clip.z / clip.w * 0.5 + 0.5, 0.0, 1.0);
}`;

const BACKDROP_VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aCorner;
out vec2 vUv;
void main() {
  vUv = aCorner * 0.5 + 0.5;
  gl_Position = vec4(aCorner, 0.0, 1.0);
}`;

const BACKDROP_FRAGMENT = FRAGMENT_HEADER + `
in vec2 vUv;
uniform vec3 uInner;
uniform vec3 uOuter;
uniform float uAspect;
uniform vec2 uShadowCenter;
uniform float uShadowRadius;
uniform float uShadowStrength;
out vec4 outColor;
void main() {
  vec2 point = (vUv - 0.5) * vec2(uAspect, 1.0);
  float radius = clamp(length(point) / 0.78, 0.0, 1.0);
  vec3 color = mix(uInner, uOuter, smoothstep(0.0, 1.0, radius));
  // Soft contact shadow behind the model: pale paper palettes need an edge.
  vec2 offset = (vUv - uShadowCenter) * vec2(uAspect, 1.0);
  float shadow = smoothstep(uShadowRadius * 1.45, uShadowRadius * 0.25, length(offset));
  color *= 1.0 - shadow * uShadowStrength;
  outColor = vec4(color, 1.0);
}`;

// --- palettes ----------------------------------------------------------------
// Okabe–Ito (2008): colour-vision-deficiency safe, standard in scientific figures.
const OKABE_ITO = [
  [0.0, 0.447, 0.698],
  [0.835, 0.369, 0.0],
  [0.0, 0.620, 0.451],
  [0.8, 0.475, 0.655],
  [0.337, 0.706, 0.914],
  [0.902, 0.624, 0.0],
];

// IPD "paper" palette, as shipped in RosettaCommons/atomworks
// (IPD_PYMOL_COLORS): the colours used in Baker-lab figure rendering.
// Ordered so the first chains alternate light and mid tones; every entry is one
// of the paper_* colours from IPD_PYMOL_COLORS.
const IPD_PAPER = [
  [0.31, 0.725, 0.686], // #4FB9AF paper_teal
  [0.835, 0.604, 0.71], // #D59AB5 paper_purple
  [0.584, 0.588, 0.776],// #9596C6 paper_lightblue
  [1.0, 0.675, 0.718],  // #FFACB7 paper_pink
  [1.0, 0.776, 0.698],  // #FFC6B2 paper_melon
  [1.0, 0.878, 0.675],  // #FFE0AC paper_navaho
  [0.4, 0.525, 0.773],  // #6686C5 paper_blue
  [0.294, 0.373, 0.667],// #4B5FAA paper_darkblue
];

const SS_MODERN = {
  H: [0.82, 0.33, 0.44],
  E: [0.8, 0.56, 0.22],
  C: [0.44, 0.49, 0.55],
};

// Colours sampled from the Baker-lab RFdiffusion3 figure: the paper palette
// as actually rendered there (teal / rose / blue / navy / mauve / pale).
const MODERN_COLORS = [
  [0.314, 0.722, 0.682], // #50B8AE
  [0.988, 0.675, 0.714], // #FCACB6
  [0.4, 0.525, 0.769],   // #6686C4
  [0.282, 0.329, 0.533], // #485488
  [0.784, 0.643, 0.722], // #C8A4B8
  [0.553, 0.792, 0.773], // #8DCAC5
  [0.604, 0.62, 0.741],  // #9A9EBD
  [0.871, 0.647, 0.71],  // #DEA5B5
];

const SS_CLASSIC = {
  H: [0.82, 0.29, 0.36],
  E: [0.85, 0.64, 0.25],
  C: [0.52, 0.57, 0.63],
};

const SS_PAPER = {
  H: [0.85, 0.42, 0.52],
  E: [0.84, 0.6, 0.3],
  C: [0.58, 0.62, 0.68],
};

// CPK / Jmol element colours.
const CPK_COLORS = {
  C: [0.565, 0.565, 0.565],
  N: [0.188, 0.314, 0.973],
  O: [1.0, 0.051, 0.051],
  S: [1.0, 1.0, 0.188],
  P: [1.0, 0.502, 0.0],
  FE: [0.878, 0.4, 0.2],
  H: [0.94, 0.95, 0.96],
  ZN: [0.49, 0.502, 0.69],
  MG: [0.541, 1.0, 0.0],
  CL: [0.122, 0.941, 0.122],
  CA: [0.239, 1.0, 0.0],
  NA: [0.671, 0.361, 0.949],
  K: [0.561, 0.251, 0.831],
  I: [0.58, 0.0, 0.58],
  BR: [0.651, 0.161, 0.161],
  F: [0.565, 0.878, 0.314],
};

/** Hover cursor ring: a warm accent that reads on both white and dark canvases. */
const HOVER_RING = [1.0, 0.42, 0.24];
const INTERFACE_MARKER_DARK = [1.0, 0.76, 0.22];
const INTERFACE_MARKER_LIGHT = [0.72, 0.4, 0.02];
const INTERFACE_MARKER_LEGEND = [0.86, 0.56, 0.1];
const PAPER_BACKGROUND = [0.949, 0.937, 0.914];
const MODERN_BACKGROUND = [0.985, 0.985, 0.988];

// One spec per style: data colours stay fixed, the canvas and lighting follow it.
const STYLE_SPECS = {
  modern: { background: MODERN_BACKGROUND, chain: MODERN_COLORS, ss: SS_MODERN, water: [0.55, 0.72, 0.82] },
  paper: { background: PAPER_BACKGROUND, chain: IPD_PAPER, ss: SS_PAPER, water: [0.55, 0.72, 0.84] },
  classic: { background: null, chain: OKABE_ITO, ss: SS_CLASSIC, water: [0.86, 0.3, 0.3] },
};

function normalizeStyle(style) {
  return STYLE_SPECS[style] ? style : 'modern';
}

function luminance(color) {
  return 0.2126 * color[0] + 0.7152 * color[1] + 0.0722 * color[2];
}

/** Selection fallback when the theme has no brand colour. */
const ACCENT = [0.3, 0.62, 1.0];

function chainColor(style, index) {
  const spec = STYLE_SPECS[normalizeStyle(style)];
  return spec.chain[index % spec.chain.length];
}

function ssColor(style, ss) {
  const spec = STYLE_SPECS[normalizeStyle(style)];
  return spec.ss[ss] || spec.ss.C;
}

function waterColor(style) {
  return STYLE_SPECS[normalizeStyle(style)].water;
}

/** Canvas colour: Classic follows the host theme, the figure styles are fixed. */
function sceneBackground(style, theme) {
  const spec = STYLE_SPECS[normalizeStyle(style)];
  return spec.background || (theme && theme.background) || MODERN_BACKGROUND;
}

/** Canvas colour for the CSS wrapper; null means "follow the host theme". */
function styleCanvasBackground(style) {
  return STYLE_SPECS[normalizeStyle(style)].background;
}

/** Hover highlight: lighten on a dark canvas, deepen on a light one. */
function hoverTint(base, background) {
  return luminance(background) > 0.55
    ? mix(base, [0.1, 0.11, 0.14], 0.42)
    : mix(base, [1, 1, 1], 0.5);
}

/** Selection pearl: a neutral grey sphere that still reads with 3D shading. */
function selectionColor(background) {
  return luminance(background) > 0.55 ? [0.52, 0.55, 0.6] : [0.76, 0.79, 0.83];
}

function cpkColor(element) {
  return CPK_COLORS[element] || CPK_COLORS.C;
}

function interfaceMarkerColor(theme) {
  return theme.dark ? INTERFACE_MARKER_DARK : INTERFACE_MARKER_LIGHT;
}

function mix(a, b, amount) {
  return [
    a[0] + (b[0] - a[0]) * amount,
    a[1] + (b[1] - a[1]) * amount,
    a[2] + (b[2] - a[2]) * amount,
  ];
}

// --- shader helpers ----------------------------------------------------------
function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader) || 'shader compile failed';
    gl.deleteShader(shader);
    throw new Error('shader: ' + log);
  }
  return shader;
}

function createProgram(gl, vertexSource, fragmentSource) {
  const vertex = compileShader(gl, gl.VERTEX_SHADER, vertexSource);
  const fragment = compileShader(gl, gl.FRAGMENT_SHADER, fragmentSource);
  const program = gl.createProgram();
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(program) || 'program link failed';
    gl.deleteProgram(program);
    throw new Error('program: ' + log);
  }
  return {
    program,
    uniforms: {
      view: gl.getUniformLocation(program, 'uView'),
      projection: gl.getUniformLocation(program, 'uProjection'),
      viewport: gl.getUniformLocation(program, 'uViewport'),
      light: gl.getUniformLocation(program, 'uLight'),
      sky: gl.getUniformLocation(program, 'uSky'),
      ground: gl.getUniformLocation(program, 'uGround'),
      specular: gl.getUniformLocation(program, 'uSpecular'),
      rim: gl.getUniformLocation(program, 'uRim'),
      silhouette: gl.getUniformLocation(program, 'uSilhouette'),
      fogColor: gl.getUniformLocation(program, 'uFogColor'),
      fogNear: gl.getUniformLocation(program, 'uFogNear'),
      fogFar: gl.getUniformLocation(program, 'uFogFar'),
      fogStrength: gl.getUniformLocation(program, 'uFogStrength'),
      inner: gl.getUniformLocation(program, 'uInner'),
      outer: gl.getUniformLocation(program, 'uOuter'),
      aspect: gl.getUniformLocation(program, 'uAspect'),
      shadowCenter: gl.getUniformLocation(program, 'uShadowCenter'),
      shadowRadius: gl.getUniformLocation(program, 'uShadowRadius'),
      shadowStrength: gl.getUniformLocation(program, 'uShadowStrength'),
    },
  };
}

// --- colouring ---------------------------------------------------------------
function createColorContext(model) {
  const chainIndex = new Map();
  model.chains.forEach((chain, index) => chainIndex.set(chain.id, index));
  let bMin = Infinity;
  let bMax = -Infinity;
  for (const residue of model.residues) {
    if (residue.isHet) continue;
    if (!Number.isFinite(residue.bAvg)) continue;
    bMin = Math.min(bMin, residue.bAvg);
    bMax = Math.max(bMax, residue.bAvg);
  }
  if (!Number.isFinite(bMin)) { bMin = 0; bMax = 1; }
  return { model, chainIndex, bMin, bMax };
}

function heatColor(value) {
  const amount = Math.min(1, Math.max(0, value));
  const low = [0.18, 0.42, 0.86];
  const mid = [0.45, 0.82, 0.5];
  const high = [0.9, 0.25, 0.2];
  return amount < 0.5 ? mix(low, mid, amount * 2) : mix(mid, high, (amount - 0.5) * 2);
}

function rainbowColor(value) {
  const hue = Math.min(1, Math.max(0, value)) * 300;
  const h = hue / 60;
  const x = 1 - Math.abs((h % 2) - 1);
  const table = [
    [1, x, 0], [x, 1, 0], [0, 1, x], [0, x, 1], [x, 0, 1], [1, 0, x],
  ];
  return table[Math.min(5, Math.max(0, Math.floor(h)))] || table[5];
}

function baseResidueColor(residue, mode, context, style) {
  if (mode === 'chain') {
    return chainColor(style, context.chainIndex.get(residue.chain) || 0);
  }
  if (mode === 'element') {
    // Ribbon vertices sit on the CA, so element colouring there is carbon.
    const index = residue.ca >= 0 ? residue.ca : residue.atoms[0];
    const atom = context.model.atoms[index];
    return atom ? cpkColor(atom.element) : ssColor(style, 'C');
  }
  if (mode === 'index') {
    return rainbowColor(residue.index / Math.max(1, context.model.residues.length - 1));
  }
  if (mode === 'b') {
    const span = context.bMax - context.bMin;
    return heatColor(span > 1e-6 ? (residue.bAvg - context.bMin) / span : 0.5);
  }
  if (residue.isWater) return waterColor(style);
  return ssColor(style, residue.ss);
}

/** Background-focus muting and the hover highlight, in one place. */
function finishColor(base, residue, theme) {
  let color = base;
  if (residue && theme.focus && !theme.focus.has(residue.index)) {
    color = mix(color, theme.background, 0.68);
  }
  if (residue && theme.hover === residue.index) {
    color = hoverTint(color, theme.background);
  }
  return color;
}

function residueColor(residue, mode, context, theme) {
  return finishColor(baseResidueColor(residue, mode, context, theme.style), residue, theme);
}

function atomColor(atom, mode, context, theme) {
  const residue = context.model.residues[atom.residueIndex];
  // Waters and ligands keep their chemistry (CPK) in every colour mode, the way
  // a structure figure does.
  let base;
  if (residue && (residue.isWater || residue.isHet)) {
    base = residue.isWater ? waterColor(theme.style) : cpkColor(atom.element);
  } else if (mode === 'element') {
    base = cpkColor(atom.element);
  } else {
    base = residue ? baseResidueColor(residue, mode, context, theme.style) : cpkColor(atom.element);
  }
  return finishColor(base, residue, theme);
}

/**
 * Push the full view state into a renderer. Kept as one function because a
 * missing call here (style, waters) silently leaves the previous look.
 */
function applyRendererState(renderer, state) {
  if (!renderer) return;
  renderer.setRepresentation(state.representation);
  renderer.setColorMode(state.colorMode);
  renderer.setSelection(state.selected);
  renderer.setHiddenChains(state.hiddenChains);
  renderer.setHighlight(state.highlight);
  renderer.setMeasure(state.measure);
  renderer.setStyle(state.style);
  renderer.setWaters(state.showWaters);
}

// --- WebGL renderer ----------------------------------------------------------
function createGlRenderer(canvas, model, camera) {
  const gl = canvas.getContext('webgl2', {
    antialias: true,
    alpha: false,
    depth: true,
    premultipliedAlpha: false,
    preserveDrawingBuffer: true,
  });
  if (!gl) throw new Error('webgl2-unavailable');

  const meshProgram = createProgram(gl, MESH_VERTEX, MESH_FRAGMENT);
  const sphereProgram = createProgram(gl, SPHERE_VERTEX, SPHERE_FRAGMENT);
  const stickProgram = createProgram(gl, STICK_VERTEX, STICK_FRAGMENT);
  const backdropProgram = createProgram(gl, BACKDROP_VERTEX, BACKDROP_FRAGMENT);
  const colorContext = createColorContext(model);

  let representation = 'cartoon';
  let colorMode = 'ss';
  let style = 'modern';
  let showWaters = false;
  let selection = -1;
  let hiddenChains = new Set();
  let focus = null;
  let focusMarkers = [];
  let measureAtoms = [];
  let hoverResidue = -1;
  let theme = {
    background: MODERN_BACKGROUND, accent: ACCENT, dark: false, style: 'modern', focus: null, hover: -1,
  };
  let dirty = true;
  let disposed = false;
  let sphereInstanceCount = 0;
  let stickInstanceCount = 0;

  const geometryCache = new Map();
  const meshBuffers = new Map();
  const stickBuffers = new Map();
  let currentMesh = null;
  let currentSticks = null;

  function themeFor() {
    const background = sceneBackground(style, theme);
    return { ...theme, background, light: luminance(background) > 0.55, style, hover: hoverResidue };
  }

  // --- shared quads ----------------------------------------------------------
  const quadBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

  const stickCornerBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, stickCornerBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, -1, 1, -1, 0, 1, 1, 1]), gl.STATIC_DRAW);

  const sphereInstanceBuffer = gl.createBuffer();
  const sphereVao = gl.createVertexArray();
  gl.bindVertexArray(sphereVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, sphereInstanceBuffer);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 28, 0);
  gl.vertexAttribDivisor(1, 1);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 28, 12);
  gl.vertexAttribDivisor(2, 1);
  gl.enableVertexAttribArray(3);
  gl.vertexAttribPointer(3, 3, gl.FLOAT, false, 28, 16);
  gl.vertexAttribDivisor(3, 1);
  gl.bindVertexArray(null);

  const stickInstanceBuffer = gl.createBuffer();
  const stickVao = gl.createVertexArray();
  gl.bindVertexArray(stickVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, stickCornerBuffer);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, stickInstanceBuffer);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 52, 0);
  gl.vertexAttribDivisor(1, 1);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 52, 12);
  gl.vertexAttribDivisor(2, 1);
  gl.enableVertexAttribArray(3);
  gl.vertexAttribPointer(3, 1, gl.FLOAT, false, 52, 24);
  gl.vertexAttribDivisor(3, 1);
  gl.enableVertexAttribArray(4);
  gl.vertexAttribPointer(4, 3, gl.FLOAT, false, 52, 28);
  gl.vertexAttribDivisor(4, 1);
  gl.enableVertexAttribArray(5);
  gl.vertexAttribPointer(5, 3, gl.FLOAT, false, 52, 40);
  gl.vertexAttribDivisor(5, 1);
  gl.bindVertexArray(null);

  const backdropBuffer = gl.createBuffer();
  const backdropVao = gl.createVertexArray();
  gl.bindVertexArray(backdropVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, backdropBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  function visibleSet() {
    if (hiddenChains.size === 0) return null;
    const visible = new Set();
    for (const chain of model.chains) if (!hiddenChains.has(chain.id)) visible.add(chain.id);
    return visible;
  }

  function cacheKey() {
    return representation + '|' + (showWaters ? 'w' : '-') + '|' + [...hiddenChains].sort().join(',');
  }

  function geometryFor(key) {
    if (geometryCache.has(key)) return geometryCache.get(key);
    const visible = visibleSet();
    let geometry = null;
    if (representation === 'cartoon') geometry = buildCartoon(model, visible);
    else if (representation === 'trace') geometry = buildTrace(model, 0.34, visible);
    geometryCache.set(key, geometry);
    return geometry;
  }

  function uploadMesh(geometry) {
    const colorTheme = themeFor();
    const colors = new Float32Array(geometry.refs.length * 3);
    for (let index = 0; index < geometry.refs.length; index += 1) {
      const residue = model.residues[geometry.refs[index]];
      const color = residue ? residueColor(residue, colorMode, colorContext, colorTheme) : ssColor(style, 'C');
      colors[index * 3] = color[0];
      colors[index * 3 + 1] = color[1];
      colors[index * 3 + 2] = color[2];
    }
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const positionBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, geometry.positions, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    const normalBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, normalBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, geometry.normals, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
    const colorBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, colorBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, colors, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 0, 0);
    const indexBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, geometry.indices, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, buffers: [positionBuffer, normalBuffer, colorBuffer, indexBuffer], count: geometry.indices.length };
  }

  function rebuildSpheres() {
    const colorTheme = themeFor();
    const data = spheresFor(model, representation, visibleSet(), { showWaters });
    const total = data.atomIndices.length;
    const markers = [];
    for (const atomIndex of focusMarkers) {
      if (hiddenChains.has(model.atoms[atomIndex].chain)) continue;
      markers.push(atomIndex);
    }
    const measureMarkers = [];
    for (const atomIndex of measureAtoms) {
      if (!Number.isInteger(atomIndex)) continue;
      if (hiddenChains.has(model.atoms[atomIndex].chain)) continue;
      measureMarkers.push(atomIndex);
    }
    const hasSelectionMarker = selection >= 0 && selection < model.residues.length
      && model.residues[selection].ca >= 0
      && !hiddenChains.has(model.residues[selection].chain);
    const sceneBackgroundColor = sceneBackground(style, theme);
    const pearl = selectionColor(sceneBackgroundColor);
    const extra = markers.length + measureMarkers.length + (hasSelectionMarker ? 1 : 0);
    const values = new Float32Array((total + extra) * 7);
    for (let index = 0; index < total; index += 1) {
      const atom = model.atoms[data.atomIndices[index]];
      let radius = data.radii[index];
      let color = atomColor(atom, colorMode, colorContext, colorTheme);
      if (selection === atom.residueIndex) {
        color = pearl;
        radius *= 1.1;
      }
      values[index * 7] = atom.x;
      values[index * 7 + 1] = atom.y;
      values[index * 7 + 2] = atom.z;
      values[index * 7 + 3] = radius;
      values[index * 7 + 4] = color[0];
      values[index * 7 + 5] = color[1];
      values[index * 7 + 6] = color[2];
    }
    const markerColor = interfaceMarkerColor({ dark: luminance(sceneBackgroundColor) <= 0.55 });
    let offset = total * 7;
    for (const atomIndex of markers) {
      const atom = model.atoms[atomIndex];
      values[offset] = atom.x;
      values[offset + 1] = atom.y;
      values[offset + 2] = atom.z;
      values[offset + 3] = Math.max(0.85, model.radius * 0.03);
      values[offset + 4] = markerColor[0];
      values[offset + 5] = markerColor[1];
      values[offset + 6] = markerColor[2];
      offset += 7;
    }
    for (const atomIndex of measureMarkers) {
      const atom = model.atoms[atomIndex];
      values[offset] = atom.x;
      values[offset + 1] = atom.y;
      values[offset + 2] = atom.z;
      values[offset + 3] = Math.max(0.5, model.radius * 0.016);
      values[offset + 4] = theme.accent[0];
      values[offset + 5] = theme.accent[1];
      values[offset + 6] = theme.accent[2];
      offset += 7;
    }
    if (hasSelectionMarker) {
      const atom = model.atoms[model.residues[selection].ca];
      values[offset] = atom.x;
      values[offset + 1] = atom.y;
      values[offset + 2] = atom.z;
      values[offset + 3] = Math.max(1.0, model.radius * 0.042);
      values[offset + 4] = pearl[0];
      values[offset + 5] = pearl[1];
      values[offset + 6] = pearl[2];
    }
    sphereInstanceCount = total + extra;
    gl.bindBuffer(gl.ARRAY_BUFFER, sphereInstanceBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, values, gl.DYNAMIC_DRAW);
  }

  function rebuildSticks() {
    const key = cacheKey();
    const colorTheme = themeFor();
    const data = bondsFor(model, representation, visibleSet());
    const bondCount = data.pairs.length / 2;
    const radius = representation === 'ball' ? 0.15 : 0.17;
    const instances = new Float32Array(bondCount * 13);
    for (let bond = 0; bond < bondCount; bond += 1) {
      const a = model.atoms[data.pairs[bond * 2]];
      const b = model.atoms[data.pairs[bond * 2 + 1]];
      const colorA = atomColor(a, colorMode, colorContext, colorTheme);
      const colorB = atomColor(b, colorMode, colorContext, colorTheme);
      const base = bond * 13;
      instances[base] = a.x;
      instances[base + 1] = a.y;
      instances[base + 2] = a.z;
      instances[base + 3] = b.x;
      instances[base + 4] = b.y;
      instances[base + 5] = b.z;
      instances[base + 6] = radius;
      instances[base + 7] = colorA[0];
      instances[base + 8] = colorA[1];
      instances[base + 9] = colorA[2];
      instances[base + 10] = colorB[0];
      instances[base + 11] = colorB[1];
      instances[base + 12] = colorB[2];
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, stickInstanceBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, instances, gl.DYNAMIC_DRAW);
    stickInstanceCount = bondCount;
    currentSticks = { key };
  }

  function rebuild() {
    dirty = false;
    const key = cacheKey();
    const geometry = geometryFor(key);
    if (geometry) {
      if (!meshBuffers.has(key)) meshBuffers.set(key, { key });
      const entry = meshBuffers.get(key);
      if (entry.uploaded) {
        gl.deleteVertexArray(entry.uploaded.vao);
        for (const buffer of entry.uploaded.buffers) gl.deleteBuffer(buffer);
      }
      entry.uploaded = uploadMesh(geometry);
      currentMesh = entry.uploaded;
    } else {
      currentMesh = null;
    }
    rebuildSpheres();
    rebuildSticks();
  }

  function lightingFor() {
    if (style === 'modern') {
      return {
        sky: [1.0, 1.0, 1.0], ground: [0.6, 0.61, 0.63],
        specular: 0.06, rim: 0.0, fog: 0.04, silhouette: 0.7,
      };
    }
    if (style === 'paper') {
      return {
        sky: [1.0, 0.99, 0.95], ground: [0.56, 0.56, 0.58],
        specular: 0.10, rim: 0.0, fog: 0.10, silhouette: 0.62,
      };
    }
    return theme.dark
      ? {
        sky: [0.32, 0.4, 0.55], ground: [0.04, 0.04, 0.05],
        specular: 0.24, rim: 0.1, fog: 0.5, silhouette: 0.74,
      }
      : {
        sky: [0.85, 0.88, 0.95], ground: [0.35, 0.36, 0.4],
        specular: 0.16, rim: 0.05, fog: 0.28, silhouette: 0.7,
      };
  }

  function applyCommon(program, matrices) {
    const lighting = lightingFor();
    const background = sceneBackground(style, theme);
    gl.useProgram(program.program);
    gl.uniformMatrix4fv(program.uniforms.view, false, matrices.view);
    gl.uniformMatrix4fv(program.uniforms.projection, false, matrices.projection);
    gl.uniform2f(program.uniforms.viewport, canvas.width, canvas.height);
    gl.uniform3f(program.uniforms.light, 0.379, 0.498, 0.817);
    gl.uniform3f(program.uniforms.sky, lighting.sky[0], lighting.sky[1], lighting.sky[2]);
    gl.uniform3f(program.uniforms.ground, lighting.ground[0], lighting.ground[1], lighting.ground[2]);
    gl.uniform1f(program.uniforms.specular, lighting.specular);
    gl.uniform1f(program.uniforms.rim, lighting.rim);
    gl.uniform1f(program.uniforms.silhouette, lighting.silhouette);
    gl.uniform3f(program.uniforms.fogColor, background[0], background[1], background[2]);
    gl.uniform1f(program.uniforms.fogNear, Math.max(1, camera.distance * 0.6));
    gl.uniform1f(program.uniforms.fogFar, camera.distance * 1.9 + model.radius);
    gl.uniform1f(program.uniforms.fogStrength, lighting.fog);
  }

  function drawBackdrop(aspect, matrices) {
    const background = sceneBackground(style, theme);
    const light = luminance(background) > 0.55;
    let inner;
    let outer;
    let shadowStrength;
    if (style === 'modern') {
      inner = [1.0, 1.0, 1.0];
      outer = [0.952, 0.954, 0.96];
      shadowStrength = 0.12;
    } else if (style === 'paper') {
      inner = [0.975, 0.968, 0.952];
      outer = [0.875, 0.862, 0.838];
      shadowStrength = 0.16;
    } else {
      inner = mix(background, [1, 1, 1], light ? 0.4 : 0);
      inner = light ? inner : mix(background, [0.35, 0.5, 0.75], 0.12);
      outer = mix(background, [0, 0, 0], light ? 0.12 : 0.35);
      shadowStrength = light ? 0.07 : 0.12;
    }
    const projected = projectPoint(matrices.viewProjection, camera.target, canvas.width, canvas.height);
    const center = projected.visible ? [projected.x / canvas.width, 1 - projected.y / canvas.height] : [0.5, 0.5];
    const radius = (model.radius * matrices.projection[5]) / (2 * Math.max(0.1, camera.distance));
    gl.useProgram(backdropProgram.program);
    gl.uniform3f(backdropProgram.uniforms.inner, inner[0], inner[1], inner[2]);
    gl.uniform3f(backdropProgram.uniforms.outer, outer[0], outer[1], outer[2]);
    gl.uniform1f(backdropProgram.uniforms.aspect, aspect);
    gl.uniform2f(backdropProgram.uniforms.shadowCenter, center[0] - 0.02, center[1] - 0.03);
    gl.uniform1f(backdropProgram.uniforms.shadowRadius, Math.max(0.08, radius));
    gl.uniform1f(backdropProgram.uniforms.shadowStrength, shadowStrength);
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.bindVertexArray(backdropVao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.depthMask(true);
    gl.enable(gl.DEPTH_TEST);
  }

  function draw() {
    if (disposed) return;
    if (dirty) rebuild();
    const width = canvas.width;
    const height = canvas.height;
    if (width === 0 || height === 0) return;
    gl.viewport(0, 0, width, height);
    const background = sceneBackground(style, theme);
    gl.clearColor(background[0], background[1], background[2], 1);
    gl.clearDepth(1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);

    const aspect = width / Math.max(1, height);
    const matrices = cameraMatrices(camera, aspect);
    drawBackdrop(aspect, matrices);

    if (currentMesh) {
      applyCommon(meshProgram, matrices);
      gl.bindVertexArray(currentMesh.vao);
      gl.drawElements(gl.TRIANGLES, currentMesh.count, gl.UNSIGNED_INT, 0);
    }
    if (stickInstanceCount > 0) {
      applyCommon(stickProgram, matrices);
      gl.bindVertexArray(stickVao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, stickInstanceCount);
    }
    if (sphereInstanceCount > 0) {
      applyCommon(sphereProgram, matrices);
      gl.bindVertexArray(sphereVao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, sphereInstanceCount);
    }
    gl.bindVertexArray(null);
  }

  function sameSet(a, b) {
    if (a === null && b === null) return true;
    if (a === null || b === null) return false;
    return a.size === b.size && [...b].every((value) => a.has(value));
  }

  return {
    setRepresentation(next) {
      if (representation === next) return;
      representation = next;
      dirty = true;
    },
    setColorMode(next) {
      if (colorMode === next) return;
      colorMode = next;
      dirty = true;
    },
    setStyle(next) {
      if (style === next) return;
      style = next;
      dirty = true;
    },
    setWaters(next) {
      const value = Boolean(next);
      if (showWaters === value) return;
      showWaters = value;
      dirty = true;
    },
    setSelection(next) {
      if (selection === next) return;
      selection = next;
      dirty = true;
    },
    setHiddenChains(next) {
      const value = next instanceof Set ? next : new Set(next || []);
      if (value.size === hiddenChains.size && [...value].every((id) => hiddenChains.has(id))) return;
      hiddenChains = value;
      dirty = true;
    },
    setHighlight(next) {
      const residues = next && next.residues instanceof Set ? next.residues : null;
      const markers = next && Array.isArray(next.markers) ? next.markers : [];
      if (sameSet(focus, residues) && markers.length === focusMarkers.length) return;
      focus = residues;
      focusMarkers = markers;
      dirty = true;
    },
    setHover(next) {
      const value = Number.isInteger(next) ? next : -1;
      if (value === hoverResidue) return;
      hoverResidue = value;
      dirty = true;
    },
    setMeasure(next) {
      const atoms = next && next.a != null ? [next.a, next.b] : [];
      const same = atoms.length === measureAtoms.length && atoms.every((value, index) => value === measureAtoms[index]);
      if (same) return;
      measureAtoms = atoms;
      dirty = true;
    },
    setTheme(next) {
      theme = next;
      dirty = true;
    },
    resize() {
      // 1.5x floor: shader impostors have hard discard edges that MSAA cannot
      // smooth, so a higher render ratio is the cheapest anti-aliasing.
      const ratio = Math.min(2, Math.max(1.5, window.devicePixelRatio || 1));
      const width = Math.max(1, Math.round(canvas.clientWidth * ratio));
      const height = Math.max(1, Math.round(canvas.clientHeight * ratio));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
        dirty = true;
      }
      draw();
    },
    render: draw,
    pick(x, y) {
      const aspect = canvas.clientWidth / Math.max(1, canvas.clientHeight);
      const matrices = cameraMatrices(camera, aspect);
      const hiddenResidues = new Set();
      if (!showWaters) {
        model.residues.forEach((residue) => { if (residue.isWater) hiddenResidues.add(residue.index); });
      }
      return pickResidue(
        model, matrices.viewProjection, canvas.clientWidth, canvas.clientHeight, x, y, 14,
        visibleSet(), hiddenResidues,
      );
    },
    exportImage() {
      draw();
      return canvas.toDataURL('image/png');
    },
    dispose() {
      disposed = true;
      geometryCache.clear();
      for (const entry of meshBuffers.values()) {
        if (!entry.uploaded) continue;
        gl.deleteVertexArray(entry.uploaded.vao);
        for (const buffer of entry.uploaded.buffers) gl.deleteBuffer(buffer);
      }
      meshBuffers.clear();
      gl.deleteVertexArray(sphereVao);
      gl.deleteBuffer(sphereInstanceBuffer);
      gl.deleteVertexArray(stickVao);
      gl.deleteBuffer(stickInstanceBuffer);
      gl.deleteBuffer(quadBuffer);
      gl.deleteBuffer(stickCornerBuffer);
      gl.deleteVertexArray(backdropVao);
      gl.deleteBuffer(backdropBuffer);
      gl.deleteProgram(meshProgram.program);
      gl.deleteProgram(sphereProgram.program);
      gl.deleteProgram(stickProgram.program);
      gl.deleteProgram(backdropProgram.program);
      const lose = gl.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext();
    },
  };
}

/** Canvas2D schematic used when WebGL2 is unavailable. */
function createCanvasRenderer(canvas, model, camera) {
  const context = canvas.getContext('2d');
  if (!context) throw new Error('canvas2d-unavailable');
  const colorContext = createColorContext(model);
  let representation = 'cartoon';
  let colorMode = 'ss';
  let style = 'modern';
  let showWaters = false;
  let selection = -1;
  let hiddenChains = new Set();
  let focus = null;
  let focusMarkers = [];
  let measureAtoms = [];
  let hoverResidue = -1;
  let theme = { background: MODERN_BACKGROUND, accent: ACCENT, dark: false, style: 'modern', focus: null, hover: -1 };
  let disposed = false;

  function visibleSet() {
    if (hiddenChains.size === 0) return null;
    const visible = new Set();
    for (const chain of model.chains) if (!hiddenChains.has(chain.id)) visible.add(chain.id);
    return visible;
  }

  function draw() {
    if (disposed) return;
    const width = canvas.width;
    const height = canvas.height;
    if (!width || !height) return;
    const background = sceneBackground(style, theme);
    const colorTheme = {
      ...theme, background, light: luminance(background) > 0.55, style, hover: hoverResidue,
    };
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = cssRgb(background);
    context.fillRect(0, 0, width, height);
    const aspect = width / Math.max(1, height);
    const matrices = cameraMatrices(camera, aspect);
    const scale = height / (2 * Math.tan(camera.fov / 2));
    const ligandOnly = representation === 'cartoon' || representation === 'trace';
    const visible = visibleSet();

    const items = [];
    if (ligandOnly) {
      for (const chain of model.chains) {
        if (visible && !visible.has(chain.id)) continue;
        for (const segment of chain.segments) {
          const points = [];
          for (const id of segment) {
            const residue = model.residues[id];
            if (residue.ca < 0) continue;
            const atom = model.atoms[residue.ca];
            const isSelected = selection === residue.index;
            points.push({
              point: projectPoint(matrices.viewProjection, [atom.x, atom.y, atom.z], width, height),
              color: isSelected ? theme.accent : residueColor(residue, colorMode, colorContext, colorTheme),
              width: isSelected ? 8 : residue.ss === 'H' ? 5 : residue.ss === 'E' ? 4 : 1.8,
            });
          }
          if (points.length > 1) items.push({ kind: 'path', points });
        }
      }
    }

    for (const residue of model.residues) {
      if (ligandOnly && !residue.isHet) continue;
      if (residue.isWater && !showWaters) continue;
      if (visible && !visible.has(residue.chain)) continue;
      const residueTint = residueColor(residue, colorMode, colorContext, colorTheme);
      for (const atomIndex of residue.atoms) {
        const atom = model.atoms[atomIndex];
        const projected = projectPoint(matrices.viewProjection, [atom.x, atom.y, atom.z], width, height);
        if (!projected.visible) continue;
        const worldRadius = residue.isWater
          ? 0.42
          : representation === 'spacefill'
            ? vdwRadius(atom.element) * 0.95
            : representation === 'ball'
              ? Math.max(0.3, covalentRadius(atom.element) * 0.52)
              : 0.5;
        const isSelected = selection === residue.index;
        items.push({
          kind: 'atom',
          x: projected.x,
          y: projected.y,
          z: projected.z,
          radius: Math.max(0.6, (worldRadius * scale) / Math.max(2, camera.distance)),
          color: isSelected ? selectionColor(background) : atomColor(atom, colorMode, colorContext, colorTheme),
          alpha: representation === 'spacefill' ? 0.95 : 0.92,
        });
      }
    }

    for (const atomIndex of focusMarkers) {
      const atom = model.atoms[atomIndex];
      if (hiddenChains.has(atom.chain)) continue;
      const projected = projectPoint(matrices.viewProjection, [atom.x, atom.y, atom.z], width, height);
      if (!projected.visible) continue;
      items.push({
        kind: 'atom',
        x: projected.x,
        y: projected.y,
        z: projected.z - 1e-4,
        radius: 4,
        color: interfaceMarkerColor({ dark: luminance(background) <= 0.55 }),
        alpha: 1,
      });
    }
    for (const atomIndex of measureAtoms) {
      if (!Number.isInteger(atomIndex)) continue;
      const atom = model.atoms[atomIndex];
      if (hiddenChains.has(atom.chain)) continue;
      const projected = projectPoint(matrices.viewProjection, [atom.x, atom.y, atom.z], width, height);
      if (!projected.visible) continue;
      items.push({
        kind: 'atom',
        x: projected.x,
        y: projected.y,
        z: projected.z - 2e-4,
        radius: 3,
        color: theme.accent,
        alpha: 1,
      });
    }

    // Painter's algorithm: larger NDC depth is farther, so it is drawn first.
    items.sort((a, b) => (b.kind === 'path' ? (b.points[0] ? b.points[0].point.z : 0) : b.z) -
      (a.kind === 'path' ? (a.points[0] ? a.points[0].point.z : 0) : a.z));

    for (const item of items) {
      if (item.kind === 'path') {
        context.lineCap = 'round';
        context.lineJoin = 'round';
        for (let index = 0; index + 1 < item.points.length; index += 1) {
          const a = item.points[index];
          const b = item.points[index + 1];
          if (!a.point.visible || !b.point.visible) continue;
          context.strokeStyle = cssRgb(a.color);
          context.globalAlpha = 0.9;
          context.lineWidth = a.width;
          context.beginPath();
          context.moveTo(a.point.x, a.point.y);
          context.lineTo(b.point.x, b.point.y);
          context.stroke();
        }
        context.globalAlpha = 1;
      } else {
        context.globalAlpha = item.alpha;
        context.fillStyle = cssRgb(item.color);
        context.beginPath();
        context.arc(item.x, item.y, item.radius, 0, Math.PI * 2);
        context.fill();
      }
    }
    context.globalAlpha = 1;
  }

  return {
    setHover(next) { if (hoverResidue !== next) { hoverResidue = next; draw(); } },
    setRepresentation(next) { if (representation !== next) { representation = next; draw(); } },
    setColorMode(next) { if (colorMode !== next) { colorMode = next; draw(); } },
    setStyle(next) { if (style !== next) { style = next; draw(); } },
    setWaters(next) { if (showWaters !== Boolean(next)) { showWaters = Boolean(next); draw(); } },
    setSelection(next) { if (selection !== next) { selection = next; draw(); } },
    setHiddenChains(next) {
      hiddenChains = next instanceof Set ? next : new Set(next || []);
      draw();
    },
    setHighlight(next) {
      focus = next && next.residues instanceof Set ? next.residues : null;
      focusMarkers = next && Array.isArray(next.markers) ? next.markers : [];
      draw();
    },
    setMeasure(next) {
      measureAtoms = next && next.a != null ? [next.a, next.b] : [];
      draw();
    },
    setTheme(next) { theme = next; draw(); },
    resize() {
      const ratio = Math.min(2, Math.max(1.5, window.devicePixelRatio || 1));
      const width = Math.max(1, Math.round(canvas.clientWidth * ratio));
      const height = Math.max(1, Math.round(canvas.clientHeight * ratio));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      draw();
    },
    render: draw,
    pick(x, y) {
      const aspect = canvas.clientWidth / Math.max(1, canvas.clientHeight);
      const matrices = cameraMatrices(camera, aspect);
      const hiddenResidues = new Set();
      if (!showWaters) {
        model.residues.forEach((residue) => { if (residue.isWater) hiddenResidues.add(residue.index); });
      }
      return pickResidue(
        model, matrices.viewProjection, canvas.clientWidth, canvas.clientHeight, x, y, 14,
        visibleSet(), hiddenResidues,
      );
    },
    exportImage() {
      draw();
      return canvas.toDataURL('image/png');
    },
    dispose() { disposed = true; },
  };
}

/** Legend entries for the active colour mode, plus the interface/water marks. */
function legendEntries(model, colorMode, focusActive, representation, style, showWaters) {
  const entries = [];
  const ribbon = representation === 'cartoon' || representation === 'trace';
  const activeStyle = normalizeStyle(style);
  if (colorMode === 'chain') {
    for (let index = 0; index < model.chains.length; index += 1) {
      const chain = model.chains[index];
      entries.push({ key: 'chain-' + chain.id, label: chain.id, color: chainColor(activeStyle, index) });
    }
  } else if (colorMode === 'element') {
    if (ribbon) {
      entries.push({ key: 'el-C', label: 'C', color: cpkColor('C') });
    } else {
      const seen = new Set();
      for (const atom of model.atoms) {
        if (seen.has(atom.element) || entries.length >= 6) continue;
        seen.add(atom.element);
        entries.push({ key: 'el-' + atom.element, label: atom.element, color: cpkColor(atom.element) });
      }
    }
  } else if (colorMode === 'b') {
    let min = Infinity;
    let max = -Infinity;
    for (const residue of model.residues) {
      if (residue.isHet) continue;
      min = Math.min(min, residue.bAvg);
      max = Math.max(max, residue.bAvg);
    }
    if (!Number.isFinite(min)) { min = 0; max = 1; }
    entries.push({ key: 'b-low', label: min.toFixed(0), color: heatColor(0) });
    entries.push({ key: 'b-mid', label: ((min + max) / 2).toFixed(0), color: heatColor(0.5) });
    entries.push({ key: 'b-high', label: max.toFixed(0), color: heatColor(1) });
  } else if (colorMode === 'index') {
    entries.push({ key: 'i-start', label: 'N', color: rainbowColor(0) });
    entries.push({ key: 'i-mid', label: '·', color: rainbowColor(0.5) });
    entries.push({ key: 'i-end', label: 'C', color: rainbowColor(1) });
  } else {
    entries.push({ key: 'ss-h', label: t('ssHelix'), color: ssColor(activeStyle, 'H') });
    entries.push({ key: 'ss-e', label: t('ssSheet'), color: ssColor(activeStyle, 'E') });
    entries.push({ key: 'ss-c', label: t('ssCoil'), color: ssColor(activeStyle, 'C') });
  }
  if (focusActive) entries.push({ key: 'interface', label: t('interfaceShort'), color: INTERFACE_MARKER_LEGEND });
  if (showWaters) entries.push({ key: 'water', label: t('waterLegend'), color: waterColor(activeStyle) });
  return entries;
}
