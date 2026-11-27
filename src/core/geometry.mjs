// Geometry for the protein workbench: vector math, camera matrices, the
// cartoon ribbon, the backbone trace, bond detection and picking.
//
// Pure JavaScript, no DOM: the tests import this module and the build script
// inlines it into the Client module, so the shipped geometry is the tested one.

import { covalentRadius, vdwRadius } from './pdb.mjs';

// --- small vector helpers ----------------------------------------------------
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const length = (a) => Math.sqrt(dot(a, a));
export function normalize(a) {
  const len = length(a);
  if (!Number.isFinite(len) || len < 1e-9) return [0, 0, 0];
  return [a[0] / len, a[1] / len, a[2] / len];
}

// --- 4x4 matrices, column-major to match WebGL uniforms ----------------------
export function mat4Identity() {
  return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
}

export function mat4Multiply(a, b) {
  const out = new Float32Array(16);
  for (let column = 0; column < 4; column += 1) {
    for (let row = 0; row < 4; row += 1) {
      out[column * 4 + row] =
        a[row] * b[column * 4] +
        a[4 + row] * b[column * 4 + 1] +
        a[8 + row] * b[column * 4 + 2] +
        a[12 + row] * b[column * 4 + 3];
    }
  }
  return out;
}

export function mat4Perspective(fovY, aspect, near, far) {
  const f = 1 / Math.tan(fovY / 2);
  const out = new Float32Array(16);
  out[0] = f / aspect;
  out[5] = f;
  out[10] = (far + near) / (near - far);
  out[11] = -1;
  out[14] = (2 * far * near) / (near - far);
  return out;
}

export function mat4LookAt(eye, target, up) {
  const z = normalize(sub(eye, target));
  let x = cross(up, z);
  if (length(x) < 1e-6) x = cross([0, 0, 1], z);
  x = normalize(x);
  const y = cross(z, x);
  const out = new Float32Array(16);
  out[0] = x[0]; out[4] = x[1]; out[8] = x[2]; out[12] = -dot(x, eye);
  out[1] = y[0]; out[5] = y[1]; out[9] = y[2]; out[13] = -dot(y, eye);
  out[2] = z[0]; out[6] = z[1]; out[10] = z[2]; out[14] = -dot(z, eye);
  out[3] = 0; out[7] = 0; out[11] = 0; out[15] = 1;
  return out;
}

/**
 * Frame the whole model: centre the projected bounding box and pull the camera
 * in until the box fills `margin` of the limiting viewport dimension. A plain
 * bounding-sphere fit leaves large complexes small and off-centre, which is why
 * this projects the actual atoms and iterates a few times.
 */
export function fitCameraToModel(camera, model, aspect, options) {
  const margin = Math.max(0.5, Math.min(0.98, (options && options.margin) || 0.88));
  const points = [];
  for (const atom of model.atoms) {
    if (atom.isWater) continue;
    points.push([atom.x, atom.y, atom.z]);
  }
  if (!points.length) return camera;
  camera.target = [model.center[0], model.center[1], model.center[2]];
  camera.distance = fitDistance(model.radius, camera.fov, aspect);
  const tanV = Math.tan(camera.fov / 2);
  const tanH = tanV * Math.max(aspect, 0.2);
  for (let iteration = 0; iteration < 4; iteration += 1) {
    const { view, eye } = cameraMatrices(camera, aspect);
    const forward = normalize(sub(camera.target, eye));
    let right = cross(forward, [0, 1, 0]);
    if (length(right) < 1e-6) right = cross(forward, [0, 0, 1]);
    right = normalize(right);
    const up = cross(right, forward);
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    let minZ = Infinity, maxZ = -Infinity;
    for (const point of points) {
      const vx = view[0] * point[0] + view[4] * point[1] + view[8] * point[2] + view[12];
      const vy = view[1] * point[0] + view[5] * point[1] + view[9] * point[2] + view[13];
      const vz = view[2] * point[0] + view[6] * point[1] + view[10] * point[2] + view[14];
      if (vx < minX) minX = vx;
      if (vx > maxX) maxX = vx;
      if (vy < minY) minY = vy;
      if (vy > maxY) maxY = vy;
      if (vz < minZ) minZ = vz;
      if (vz > maxZ) maxZ = vz;
    }
    if (!Number.isFinite(minX) || !Number.isFinite(minY)) return camera;
    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;
    const centerZ = (minZ + maxZ) / 2;
    const halfWidth = Math.max(0.5, (maxX - minX) / 2);
    const halfHeight = Math.max(0.5, (maxY - minY) / 2);
    const halfDepth = Math.max(0.5, (maxZ - minZ) / 2);
    camera.target = add(
      add(camera.target, add(scale(right, centerX), scale(up, centerY))),
      scale(forward, -(camera.distance + centerZ)),
    );
    const distanceForWidth = halfWidth / (tanH * margin);
    const distanceForHeight = halfHeight / (tanV * margin);
    camera.distance = Math.min(
      camera.maxDistance,
      Math.max(camera.minDistance, Math.max(distanceForWidth, distanceForHeight) + halfDepth * 0.5),
    );
  }
  return camera;
}

/** Distance that fits a sphere of `radius` in a perspective camera. */
export function fitDistance(radius, fovY, aspect) {
  const vFov = fovY;
  const hFov = 2 * Math.atan(Math.tan(vFov / 2) * Math.max(aspect, 0.2));
  const limiting = Math.min(vFov, hFov);
  return (radius / Math.sin(limiting / 2)) * 1.12;
}

export function createCamera(model, aspect) {
  const fov = (40 * Math.PI) / 180;
  return {
    yaw: -0.6,
    pitch: 0.32,
    fov,
    aspect: aspect || 1.6,
    target: [model.center[0], model.center[1], model.center[2]],
    radius: model.radius,
    distance: fitDistance(model.radius, fov, aspect || 1.6),
    minDistance: Math.max(2.5, model.radius * 0.35),
    maxDistance: Math.max(60, model.radius * 12),
  };
}

export function cameraEye(camera) {
  const cosPitch = Math.cos(camera.pitch);
  return [
    camera.target[0] + camera.distance * cosPitch * Math.sin(camera.yaw),
    camera.target[1] + camera.distance * Math.sin(camera.pitch),
    camera.target[2] + camera.distance * cosPitch * Math.cos(camera.yaw),
  ];
}

export function cameraMatrices(camera, aspect) {
  camera.aspect = aspect;
  const eye = cameraEye(camera);
  const view = mat4LookAt(eye, camera.target, [0, 1, 0]);
  const radius = camera.radius || 20;
  const near = Math.max(0.25, camera.distance * 0.06);
  const far = camera.distance + radius * 3 + 20;
  const projection = mat4Perspective(camera.fov, Math.max(aspect, 0.2), near, far);
  return { view, projection, viewProjection: mat4Multiply(projection, view), eye };
}

/** Move the camera target in the screen plane, for drag-to-pan. */
export function panCamera(camera, dx, dy, height) {
  const eye = cameraEye(camera);
  const forward = normalize(sub(camera.target, eye));
  let right = cross(forward, [0, 1, 0]);
  if (length(right) < 1e-6) right = [1, 0, 0];
  right = normalize(right);
  const up = cross(right, forward);
  const worldPerPixel = (2 * Math.tan(camera.fov / 2) * camera.distance) / Math.max(1, height);
  camera.target = add(camera.target, add(scale(right, -dx * worldPerPixel), scale(up, dy * worldPerPixel)));
  return camera;
}

/** Aim the camera at one point and pull it close enough to fill the view. */
export function focusOn(camera, point, radius = 10) {
  camera.target = [point[0], point[1], point[2]];
  camera.distance = Math.min(
    camera.maxDistance,
    Math.max(camera.minDistance, fitDistance(radius, camera.fov, camera.aspect || 1.6)),
  );
  return camera;
}

/** Back to the whole structure: centred, default orientation. */
export function resetCameraView(camera, model) {
  camera.target = [model.center[0], model.center[1], model.center[2]];
  camera.yaw = -0.6;
  camera.pitch = 0.32;
  camera.distance = fitDistance(model.radius, camera.fov, camera.aspect || 1.6);
  return camera;
}

/** Project a world point into screen pixels; `visible` is false behind the eye. */
export function projectPoint(viewProjection, point, width, height) {
  const x = point[0], y = point[1], z = point[2];
  const clipX = viewProjection[0] * x + viewProjection[4] * y + viewProjection[8] * z + viewProjection[12];
  const clipY = viewProjection[1] * x + viewProjection[5] * y + viewProjection[9] * z + viewProjection[13];
  const clipZ = viewProjection[2] * x + viewProjection[6] * y + viewProjection[10] * z + viewProjection[14];
  const clipW = viewProjection[3] * x + viewProjection[7] * y + viewProjection[11] * z + viewProjection[15];
  if (!(clipW > 1e-6)) return { x: 0, y: 0, z: 1, visible: false };
  const ndcX = clipX / clipW;
  const ndcY = clipY / clipW;
  const ndcZ = clipZ / clipW;
  return {
    x: (ndcX * 0.5 + 0.5) * width,
    y: (1 - (ndcY * 0.5 + 0.5)) * height,
    z: ndcZ,
    visible: ndcZ > -1 && ndcZ < 1,
  };
}

/** Front-most atom within `maxPixels` of the click, if any. */
export function pickAtom(model, viewProjection, width, height, x, y, maxPixels = 14, visibleChains, hiddenResidues) {
  let best = null;
  const limit = maxPixels * maxPixels;
  for (let index = 0; index < model.atoms.length; index += 1) {
    const atom = model.atoms[index];
    if (visibleChains && !visibleChains.has(atom.chain)) continue;
    if (hiddenResidues && hiddenResidues.has(atom.residueIndex)) continue;
    const point = projectPoint(viewProjection, [atom.x, atom.y, atom.z], width, height);
    if (!point.visible) continue;
    const dx = point.x - x;
    const dy = point.y - y;
    const distance = dx * dx + dy * dy;
    if (distance > limit) continue;
    if (!best || point.z < best.z) best = { atomIndex: index, residueIndex: atom.residueIndex, z: point.z, distance };
  }
  return best;
}

/** Residue underlined by the click, falling back to the nearest CA of a click
 *  that landed on a ribbon but not on an atom. */
export function pickResidue(model, viewProjection, width, height, x, y, maxPixels = 14, visibleChains, hiddenResidues) {
  const atom = pickAtom(model, viewProjection, width, height, x, y, maxPixels, visibleChains, hiddenResidues);
  if (atom) return { residueIndex: atom.residueIndex, atomIndex: atom.atomIndex };
  let best = null;
  const limit = (maxPixels + 10) * (maxPixels + 10);
  for (const residue of model.residues) {
    if (residue.ca < 0) continue;
    if (hiddenResidues && hiddenResidues.has(residue.index)) continue;
    if (visibleChains && !visibleChains.has(residue.chain)) continue;
    const a = model.atoms[residue.ca];
    const point = projectPoint(viewProjection, [a.x, a.y, a.z], width, height);
    if (!point.visible) continue;
    const dx = point.x - x;
    const dy = point.y - y;
    const distance = dx * dx + dy * dy;
    if (distance > limit) continue;
    if (!best || point.z < best.z) best = { residueIndex: residue.index, atomIndex: residue.ca, z: point.z, distance };
  }
  return best;
}

// --- spline and mesh building ------------------------------------------------
export function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  const out = [0, 0, 0];
  for (let axis = 0; axis < 3; axis += 1) {
    out[axis] =
      0.5 *
      (2 * p1[axis] +
        (-p0[axis] + p2[axis]) * t +
        (2 * p0[axis] - 5 * p1[axis] + 4 * p2[axis] - p3[axis]) * t2 +
        (-p0[axis] + 3 * p1[axis] - 3 * p2[axis] + p3[axis]) * t3);
  }
  return out;
}

/** Smooth a numeric array with a [1,2,1]/4 kernel, returning a new array. */
export function smoothArray(values, passes = 2) {
  let current = values.slice();
  for (let pass = 0; pass < passes; pass += 1) {
    const next = current.slice();
    for (let index = 1; index < current.length - 1; index += 1) {
      next[index] = (current[index - 1] + 2 * current[index] + current[index + 1]) / 4;
    }
    current = next;
  }
  return current;
}

const SUBDIVISIONS = 5;
const WIDTH = { H: 2.25, E: 2.05, C: 0.55 };
const THICKNESS = { H: 0.34, E: 0.32, C: 0.4 };

/** Sample one chain segment: CA positions, then a Catmull-Rom spline. */
function segmentSamples(model, residueIds) {
  const control = [];
  for (const id of residueIds) {
    const residue = model.residues[id];
    if (residue.ca < 0) continue;
    const atom = model.atoms[residue.ca];
    control.push({ p: [atom.x, atom.y, atom.z], ref: id, ss: residue.ss });
  }
  if (control.length < 2) return null;
  const samples = [];
  const last = control.length - 1;
  for (let index = 0; index < last; index += 1) {
    const p0 = control[Math.max(0, index - 1)].p;
    const p1 = control[index].p;
    const p2 = control[index + 1].p;
    const p3 = control[Math.min(last, index + 2)].p;
    for (let step = 0; step < SUBDIVISIONS; step += 1) {
      samples.push({ p: catmullRom(p0, p1, p2, p3, step / SUBDIVISIONS), ref: control[index].ref, ss: control[index].ss });
    }
  }
  samples.push({ p: control[last].p, ref: control[last].ref, ss: control[last].ss });
  return samples;
}

/** Parallel-transport frames along a polyline: no twisting between residues. */
function frames(samples) {
  const count = samples.length;
  const tangents = new Array(count);
  for (let index = 0; index < count; index += 1) {
    const previous = samples[Math.max(0, index - 1)].p;
    const next = samples[Math.min(count - 1, index + 1)].p;
    let tangent = normalize(sub(next, previous));
    if (length(tangent) < 1e-6) tangent = index > 0 ? tangents[index - 1].slice() : [0, 0, 1];
    tangents[index] = tangent;
  }
  const normals = new Array(count);
  const firstTangent = tangents[0];
  const reference = Math.abs(firstTangent[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  normals[0] = normalize(cross(firstTangent, reference));
  for (let index = 1; index < count; index += 1) {
    const previous = normals[index - 1];
    const tangent = tangents[index];
    const normal = normalize(sub(previous, scale(tangent, dot(previous, tangent))));
    if (length(normal) < 1e-6) {
      const fallback = Math.abs(tangent[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
      normals[index] = normalize(cross(tangent, fallback));
    } else {
      normals[index] = normal;
    }
  }
  const binormals = tangents.map((tangent, index) => normalize(cross(tangent, normals[index])));
  return { tangents, normals, binormals };
}

/**
 * Flat cartoon ribbon: width follows secondary structure, thickness keeps the
 * band visible edge-on. Vertices carry a residue reference for colouring.
 */
export function buildCartoon(model, visibleChains) {
  const positions = [];
  const normals = [];
  const refs = [];
  const indices = [];

  for (const chain of model.chains) {
    if (visibleChains && !visibleChains.has(chain.id)) continue;
    for (const segment of chain.segments) {
      const samples = segmentSamples(model, segment);
      if (!samples) continue;
      // Helices and sheets read as flat bands, loops as round tubes; runs of
      // the same kind overlap by one sample so the joints are hidden.
      const runs = [];
      let current = null;
      for (let index = 0; index < samples.length; index += 1) {
        const sample = samples[index];
        const kind = sample.ss === 'C' ? 'tube' : 'band';
        if (!current || current.kind !== kind) {
          if (current) runs.push(current);
          current = { kind, from: index, to: index };
        } else {
          current.to = index;
        }
      }
      if (current) runs.push(current);
      for (const run of runs) {
        const from = Math.max(0, run.from - 1);
        const to = Math.min(samples.length - 1, run.to + 1);
        const slice = samples.slice(from, to + 1);
        if (slice.length < 2) continue;
        if (run.kind === 'band') {
          appendRibbonRun(model, slice, positions, normals, refs, indices);
        } else {
          appendTubeRun(model, slice, 0.32, positions, normals, refs, indices);
        }
      }
    }
  }
  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    refs: new Int32Array(refs),
    indices: new Uint32Array(indices),
    triangles: indices.length / 3,
  };
}

const BAND_SIDES = 10;

/** Flattened elliptical ribbon: smooth silhouette, sharp sheet/helix edges. */
function appendRibbonRun(model, samples, positions, normals, refs, indices) {
  const widths = smoothArray(samples.map((sample) => (sample.ss === 'E' ? 2.1 : 2.3)));
  const thickness = 0.28;
  const { normals: normalList, binormals } = frames(samples);
  const base = positions.length / 3;
  for (let index = 0; index < samples.length; index += 1) {
    const sample = samples[index];
    const normal = normalList[index];
    const binormal = binormals[index];
    const halfWidth = widths[index] / 2;
    const halfThickness = thickness / 2;
    for (let side = 0; side < BAND_SIDES; side += 1) {
      const angle = (side / BAND_SIDES) * Math.PI * 2;
      const across = Math.cos(angle);
      const up = Math.sin(angle);
      const vertex = add(add(sample.p, scale(normal, across * halfWidth)), scale(binormal, up * halfThickness));
      const outward = normalize(add(scale(normal, across / halfWidth), scale(binormal, up / halfThickness)));
      positions.push(vertex[0], vertex[1], vertex[2]);
      normals.push(outward[0], outward[1], outward[2]);
      refs.push(sample.ref);
    }
  }
  for (let index = 0; index < samples.length - 1; index += 1) {
    const ringA = base + index * BAND_SIDES;
    const ringB = base + (index + 1) * BAND_SIDES;
    for (let side = 0; side < BAND_SIDES; side += 1) {
      const next = (side + 1) % BAND_SIDES;
      indices.push(ringA + side, ringA + next, ringB + next, ringA + side, ringB + next, ringB + side);
    }
  }
}

const TUBE_SIDES = 8;

/** Round loop: circular cross-section along a parallel-transport frame. */
function appendTubeRun(model, samples, radius, positions, normals, refs, indices) {
  const { normals: normalList, binormals } = frames(samples);
  const base = positions.length / 3;
  for (let index = 0; index < samples.length; index += 1) {
    const sample = samples[index];
    for (let side = 0; side < TUBE_SIDES; side += 1) {
      const angle = (side / TUBE_SIDES) * Math.PI * 2;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const offset = add(scale(normalList[index], cos * radius), scale(binormals[index], sin * radius));
      const vertex = add(sample.p, offset);
      positions.push(vertex[0], vertex[1], vertex[2]);
      normals.push(offset[0] / radius, offset[1] / radius, offset[2] / radius);
      refs.push(sample.ref);
    }
  }
  for (let index = 0; index < samples.length - 1; index += 1) {
    const ringA = base + index * TUBE_SIDES;
    const ringB = base + (index + 1) * TUBE_SIDES;
    for (let side = 0; side < TUBE_SIDES; side += 1) {
      const next = (side + 1) % TUBE_SIDES;
      indices.push(ringA + side, ringA + next, ringB + next, ringA + side, ringB + next, ringB + side);
    }
  }
}

/** Round tube along the CA trace, for the backbone representation. */
export function buildTrace(model, radius = 0.34, visibleChains) {
  const positions = [];
  const normals = [];
  const refs = [];
  const indices = [];
  const sides = 7;

  for (const chain of model.chains) {
    if (visibleChains && !visibleChains.has(chain.id)) continue;
    for (const segment of chain.segments) {
      const samples = segmentSamples(model, segment);
      if (!samples) continue;
      const { normals: normalList, binormals } = frames(samples);
      const base = positions.length / 3;
      for (let index = 0; index < samples.length; index += 1) {
        const sample = samples[index];
        for (let side = 0; side < sides; side += 1) {
          const angle = (side / sides) * Math.PI * 2;
          const offset = add(
            scale(normalList[index], Math.cos(angle) * radius),
            scale(binormals[index], Math.sin(angle) * radius),
          );
          const vertex = add(sample.p, offset);
          positions.push(vertex[0], vertex[1], vertex[2]);
          normals.push(offset[0] / radius, offset[1] / radius, offset[2] / radius);
          refs.push(sample.ref);
        }
      }
      for (let index = 0; index < samples.length - 1; index += 1) {
        const ringA = base + index * sides;
        const ringB = base + (index + 1) * sides;
        for (let side = 0; side < sides; side += 1) {
          const next = (side + 1) % sides;
          indices.push(ringA + side, ringA + next, ringB + next, ringA + side, ringB + next, ringB + side);
        }
      }
    }
  }
  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    refs: new Int32Array(refs),
    indices: new Uint32Array(indices),
    triangles: indices.length / 3,
  };
}

/** Bond pairs: intra-residue by covalent radius, peptide bonds, declared CONECT. */
export function buildBonds(model) {
  const pairs = [];
  const seen = new Set();
  const addPair = (a, b) => {
    if (a === b) return;
    const key = a < b ? a * 131072 + b : b * 131072 + a;
    if (seen.has(key)) return;
    seen.add(key);
    pairs.push(a, b);
  };

  for (const residue of model.residues) {
    const atoms = residue.atoms;
    for (let i = 0; i < atoms.length; i += 1) {
      const a = model.atoms[atoms[i]];
      for (let j = i + 1; j < atoms.length; j += 1) {
        const b = model.atoms[atoms[j]];
        const limit = (covalentRadius(a.element) + covalentRadius(b.element)) * 1.25 + 0.2;
        const dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z;
        if (dx * dx + dy * dy + dz * dz <= limit * limit) addPair(atoms[i], atoms[j]);
      }
    }
  }

  for (const chain of model.chains) {
    for (const segment of chain.segments) {
      for (let index = 0; index + 1 < segment.length; index += 1) {
        const left = model.residues[segment[index]];
        const right = model.residues[segment[index + 1]];
        let carbon = -1;
        let nitrogen = -1;
        for (const atomIndex of left.atoms) if (model.atoms[atomIndex].name === 'C') carbon = atomIndex;
        for (const atomIndex of right.atoms) if (model.atoms[atomIndex].name === 'N') nitrogen = atomIndex;
        if (carbon < 0 || nitrogen < 0) continue;
        const a = model.atoms[carbon];
        const b = model.atoms[nitrogen];
        const dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z;
        if (dx * dx + dy * dy + dz * dz <= 1.8 * 1.8) addPair(carbon, nitrogen);
      }
    }
  }

  if (model.declaredBonds) {
    for (let index = 0; index < model.declaredBonds.length; index += 2) {
      addPair(model.declaredBonds[index], model.declaredBonds[index + 1]);
    }
  }

  return { pairs: new Int32Array(pairs), count: pairs.length / 2 };
}

/**
 * Atom spheres for one representation.
 *  - cartoon / trace: only ligand atoms, so the polymer stays readable
 *  - ball-and-stick: every atom, small spheres
 *  - spacefill: every atom at van der Waals size
 */
export function spheresFor(model, representation, visibleChains, options) {
  const showWaters = Boolean(options && options.showWaters);
  const indices = [];
  const radii = [];
  const ball = representation === 'ball';
  const space = representation === 'spacefill';
  const ligandOnly = representation === 'cartoon' || representation === 'trace';
  for (const residue of model.residues) {
    if (ligandOnly && !residue.isHet) continue;
    if (residue.isWater && !showWaters) continue;
    if (visibleChains && !visibleChains.has(residue.chain)) continue;
    for (const atomIndex of residue.atoms) {
      const atom = model.atoms[atomIndex];
      let radius;
      if (residue.isWater) radius = 0.34;
      else if (space) radius = vdwRadius(atom.element) * 0.95;
      else if (ball) radius = Math.max(0.2, covalentRadius(atom.element) * 0.42);
      else radius = Math.max(0.26, Math.min(0.5, covalentRadius(atom.element) * 0.46));
      indices.push(atomIndex);
      radii.push(radius);
    }
  }
  return { atomIndices: Int32Array.from(indices), radii: Float32Array.from(radii) };
}

/** Bond segments to draw, restricted to atoms that are visible right now. */
export function bondsFor(model, representation, visibleChains) {
  if (representation === 'spacefill') return { pairs: new Int32Array(0), count: 0 };
  const ligandOnly = representation === 'cartoon' || representation === 'trace';
  const visible = new Uint8Array(model.atoms.length);
  for (const residue of model.residues) {
    if (ligandOnly && !residue.isHet) continue;
    if (visibleChains && !visibleChains.has(residue.chain)) continue;
    for (const atomIndex of residue.atoms) visible[atomIndex] = 1;
  }
  const all = buildBonds(model);
  const kept = [];
  for (let index = 0; index < all.pairs.length; index += 2) {
    const a = all.pairs[index];
    const b = all.pairs[index + 1];
    if (visible[a] && visible[b]) kept.push(a, b);
  }
  return { pairs: Int32Array.from(kept), count: kept.length / 2 };
}

/** World-space bounding sphere after a chain filter (used by the tests). */
export function boundsOf(points) {
  if (!points.length) return { center: [0, 0, 0], radius: 1 };
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (const point of points) {
    minX = Math.min(minX, point[0]); maxX = Math.max(maxX, point[0]);
    minY = Math.min(minY, point[1]); maxY = Math.max(maxY, point[1]);
    minZ = Math.min(minZ, point[2]); maxZ = Math.max(maxZ, point[2]);
  }
  const center = [(minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2];
  let radius = 0;
  for (const point of points) radius = Math.max(radius, length(sub(point, center)));
  return { center, radius };
}
