// Inter-chain interfaces and per-residue neighbourhoods.
//
// Both answer "what is close to what": interfaces compare two chains, a
// neighbourhood compares one residue with everything around it. A uniform grid
// keeps both linear-ish in the number of atoms instead of quadratic.

import { length, sub } from './geometry.mjs';

const DEFAULT_CUTOFF = 4.0;

function cellIndex(value, cell) {
  return Math.floor(value / cell);
}

function cellKey(x, y, z) {
  return x + '|' + y + '|' + z;
}

function gridAdd(grid, x, y, z, item, cell) {
  const key = cellKey(cellIndex(x, cell), cellIndex(y, cell), cellIndex(z, cell));
  const bucket = grid.get(key);
  if (bucket) bucket.push(item);
  else grid.set(key, [item]);
}

/** Every non-water atom of one chain, indexed by grid cell. */
function buildChainGrid(model, chain, cell) {
  const grid = new Map();
  for (const residueIndex of chain.residues) {
    const residue = model.residues[residueIndex];
    if (residue.isHet) continue;
    for (const atomIndex of residue.atoms) {
      const atom = model.atoms[atomIndex];
      gridAdd(grid, atom.x, atom.y, atom.z, { atomIndex, residueIndex }, cell);
    }
  }
  return grid;
}

function forEachNeighbour(grid, x, y, z, cell, visit) {
  const cx = cellIndex(x, cell);
  const cy = cellIndex(y, cell);
  const cz = cellIndex(z, cell);
  for (let dx = -1; dx <= 1; dx += 1) {
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dz = -1; dz <= 1; dz += 1) {
        const bucket = grid.get(cellKey(cx + dx, cy + dy, cz + dz));
        if (bucket) visit(bucket);
      }
    }
  }
}

/**
 * Chain pairs that touch within `cutoff` Angstrom.
 * `residues` lists every interface residue of the pair, which is what the view
 * highlights; `centroid` is where the camera should look.
 */
export function chainInterfaces(model, cutoff = DEFAULT_CUTOFF) {
  const cell = Math.max(2, cutoff);
  const cutoff2 = cutoff * cutoff;
  const grids = new Map();
  for (const chain of model.chains) grids.set(chain.id, buildChainGrid(model, chain, cell));

  const pairs = [];
  for (let left = 0; left < model.chains.length; left += 1) {
    for (let right = left + 1; right < model.chains.length; right += 1) {
      const a = model.chains[left];
      const b = model.chains[right];
      const gridA = grids.get(a.id);
      const gridB = grids.get(b.id);
      const residuesA = new Set();
      const residuesB = new Set();
      let minDistance2 = Infinity;
      let contacts = 0;
      const center = [0, 0, 0];
      for (const bucket of gridA.values()) {
        for (const itemA of bucket) {
          const atomA = model.atoms[itemA.atomIndex];
          forEachNeighbour(gridB, atomA.x, atomA.y, atomA.z, cell, (neighbours) => {
            for (const itemB of neighbours) {
              const atomB = model.atoms[itemB.atomIndex];
              const dx = atomA.x - atomB.x;
              const dy = atomA.y - atomB.y;
              const dz = atomA.z - atomB.z;
              const distance2 = dx * dx + dy * dy + dz * dz;
              if (distance2 > cutoff2) continue;
              contacts += 1;
              residuesA.add(itemA.residueIndex);
              residuesB.add(itemB.residueIndex);
              if (distance2 < minDistance2) minDistance2 = distance2;
              center[0] += (atomA.x + atomB.x) / 2;
              center[1] += (atomA.y + atomB.y) / 2;
              center[2] += (atomA.z + atomB.z) / 2;
            }
          });
        }
      }
      if (contacts === 0) continue;
      pairs.push({
        a: a.id,
        b: b.id,
        key: a.id + '|' + b.id,
        contacts,
        residuesA: [...residuesA],
        residuesB: [...residuesB],
        residues: [...residuesA, ...residuesB],
        minDistance: Math.sqrt(minDistance2),
        centroid: [center[0] / contacts, center[1] / contacts, center[2] / contacts],
      });
    }
  }
  pairs.sort((left, right) => right.residues.length - left.residues.length);
  return pairs;
}

/** Radius around an interface that comfortably covers its residues. */
export function interfaceRadius(model, pair) {
  if (!pair) return 12;
  let maxDistance = 8;
  for (const residueIndex of pair.residues) {
    const residue = model.residues[residueIndex];
    for (const atomIndex of residue.atoms) {
      const atom = model.atoms[atomIndex];
      const distance = length(sub([atom.x, atom.y, atom.z], pair.centroid));
      if (distance > maxDistance) maxDistance = distance;
    }
  }
  return maxDistance + 2;
}

/** Center of one residue: its CA when there is one, otherwise its centroid. */
export function residueCenter(model, residueIndex) {
  const residue = model.residues[residueIndex];
  if (!residue) return model.center.slice();
  if (residue.ca >= 0) {
    const atom = model.atoms[residue.ca];
    return [atom.x, atom.y, atom.z];
  }
  const center = [0, 0, 0];
  for (const atomIndex of residue.atoms) {
    const atom = model.atoms[atomIndex];
    center[0] += atom.x;
    center[1] += atom.y;
    center[2] += atom.z;
  }
  const count = Math.max(1, residue.atoms.length);
  return [center[0] / count, center[1] / count, center[2] / count];
}

/**
 * Residues within `radius` of one residue, nearest first: protein residues,
 * ligands and ions alike, with the shortest atom-to-atom distance.
 */
export function residueNeighbours(model, residueIndex, radius = DEFAULT_CUTOFF) {
  const target = model.residues[residueIndex];
  if (!target) return [];
  const cell = Math.max(2, radius);
  const radius2 = radius * radius;
  const grid = new Map();
  for (const residue of model.residues) {
    if (residue.index === residueIndex || residue.isWater) continue;
    for (const atomIndex of residue.atoms) {
      const atom = model.atoms[atomIndex];
      gridAdd(grid, atom.x, atom.y, atom.z, { atomIndex, residueIndex: residue.index }, cell);
    }
  }
  const closest = new Map();
  for (const atomIndex of target.atoms) {
    const atom = model.atoms[atomIndex];
    forEachNeighbour(grid, atom.x, atom.y, atom.z, cell, (neighbours) => {
      for (const item of neighbours) {
        const other = model.atoms[item.atomIndex];
        const dx = atom.x - other.x;
        const dy = atom.y - other.y;
        const dz = atom.z - other.z;
        const distance2 = dx * dx + dy * dy + dz * dz;
        if (distance2 > radius2) continue;
        const current = closest.get(item.residueIndex);
        if (current === undefined || distance2 < current) closest.set(item.residueIndex, distance2);
      }
    });
  }
  return [...closest.entries()]
    .map(([index, distance2]) => ({ residueIndex: index, distance: Math.sqrt(distance2) }))
    .sort((left, right) => left.distance - right.distance);
}

/** Every atom of a chain pair within `radius` of the other chain. */
export function atomPairDistance(model, atomA, atomB) {
  const a = model.atoms[atomA];
  const b = model.atoms[atomB];
  if (!a || !b) return null;
  return length(sub([a.x, a.y, a.z], [b.x, b.y, b.z]));
}
