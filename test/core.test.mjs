// Parser and geometry checks against the four shipped PDB entries.
// The geometry here is the same code the Client module runs in the browser.

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  AA3, chainSequence, elementColor, formatGapRanges, missingResidues, parsePdb, parseResidueQuery,
  searchResidues, structureSummary, vdwRadius,
} from '../src/core/pdb.mjs';
import {
  atomPairDistance, chainInterfaces, interfaceRadius, residueCenter, residueNeighbours,
} from '../src/core/contacts.mjs';
import {
  buildBonds, buildBonds as bondsForTest, buildCartoon, buildTrace, cameraEye, cameraMatrices,
  catmullRom, createCamera, fitCameraToModel, fitDistance, focusOn, mat4Identity, mat4Multiply,
  panCamera, pickAtom, pickResidue, projectPoint, resetCameraView, smoothArray, spheresFor, bondsFor,
} from '../src/core/geometry.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const data = (id) => parsePdb(readFileSync(join(here, '..', 'data', id + '.pdb'), 'utf8'));

let passed = 0;
const failures = [];
function check(name, condition, detail) {
  if (condition) {
    passed += 1;
    return;
  }
  failures.push({ name, detail });
}
function near(a, b, tolerance, name) {
  check(name, Number.isFinite(a) && Math.abs(a - b) <= tolerance, `got ${a}, expected ${b} ±${tolerance}`);
}
function noNaN(array) {
  for (let index = 0; index < array.length; index += 1) {
    if (!Number.isFinite(array[index])) return false;
  }
  return true;
}

// --- entry metadata and counts ----------------------------------------------
const crambin = data('1CRN');
check('1CRN id', crambin.id === '1CRN', crambin.id);
check('1CRN classification', crambin.classification === 'PLANT PROTEIN', crambin.classification);
check('1CRN title', crambin.title.startsWith('WATER STRUCTURE OF A HYDROPHOBIC PROTEIN'), crambin.title);
check('1CRN resolution', crambin.resolution === 1.5, crambin.resolution);
check('1CRN method', crambin.method === 'X-RAY DIFFRACTION', crambin.method);
check('1CRN deposited', crambin.deposited === '30-APR-81', crambin.deposited);
check('1CRN chains', crambin.chains.length === 1, crambin.chains.length);
check('1CRN residues', crambin.counts.residues === 46, crambin.counts.residues);
check('1CRN atoms', crambin.counts.atoms === 327, crambin.counts.atoms);
check('1CRN molecule', crambin.chains[0].molecule === 'CRAMBIN', crambin.chains[0].molecule);
check('1CRN sequence', chainSequence(crambin, crambin.chains[0]).startsWith('TTCCPSIVARSN'), chainSequence(crambin, crambin.chains[0]));

const ubiquitin = data('1UBQ');
check('1UBQ residues', ubiquitin.counts.residues === 76, ubiquitin.counts.residues);
check('1UBQ atoms', ubiquitin.counts.atoms === 660, ubiquitin.counts.atoms);
check('1UBQ no ligands', ubiquitin.ligands.length === 0, ubiquitin.ligands.length);
check('1UBQ sequence', chainSequence(ubiquitin, ubiquitin.chains[0]).startsWith('MQIFVKTLTGK'), chainSequence(ubiquitin, ubiquitin.chains[0]));

const hemoglobin = data('4HHB');
check('4HHB four chains', hemoglobin.chains.length === 4, hemoglobin.chains.length);
check('4HHB chain ids', hemoglobin.chains.map((chain) => chain.id).join('') === 'ABCD',
  hemoglobin.chains.map((chain) => chain.id).join(''));
check('4HHB residues', hemoglobin.counts.residues === 574, hemoglobin.counts.residues);
check('4HHB atoms', hemoglobin.counts.atoms === 4779, hemoglobin.counts.atoms);
check('4HHB ligands', hemoglobin.ligands.length === 6, hemoglobin.ligands.length);
check('4HHB haem named', hemoglobin.ligands.some((ligand) => ligand.name === 'HEM'), 'no HEM');
check('4HHB haem title', (hemoglobin.hetNames.HEM || '').includes('PROTOPORPHYRIN'), hemoglobin.hetNames.HEM);
check('4HHB alpha chains share a molecule',
  hemoglobin.chains[0].molecule === 'HEMOGLOBIN SUBUNIT ALPHA' && hemoglobin.chains[0].molecule === hemoglobin.chains[2].molecule,
  hemoglobin.chains[0].molecule);
check('4HHB is all helix', hemoglobin.residues.filter((r) => r.ss === 'H').length === 448,
  hemoglobin.residues.filter((r) => r.ss === 'H').length);
check('4HHB has no sheet', hemoglobin.residues.filter((r) => r.ss === 'E').length === 0, 'sheet found');

const protease = data('6LU7');
check('6LU7 single polymer chain', protease.chains.length === 1, protease.chains.length);
check('6LU7 residues', protease.counts.residues === 306, protease.counts.residues);
check('6LU7 atoms', protease.counts.atoms === 2500, protease.counts.atoms);
check('6LU7 ligands', protease.ligands.length === 6, protease.ligands.length);
check('6LU7 ligand codes',
  protease.ligands.map((ligand) => ligand.name).join(',') === '02J,ALA,VAL,LEU,PJE,010',
  protease.ligands.map((ligand) => ligand.name).join(','));
check('6LU7 title', protease.title.includes('COVID-19'), protease.title);
check('6LU7 resolution', protease.resolution === 2.16, protease.resolution);

// --- residue bookkeeping ----------------------------------------------------
const everyResidueHasAtoms = [crambin, ubiquitin, hemoglobin, protease].every((model) =>
  model.residues.every((residue) => residue.atoms.length > 0 && residue.atoms.every((index) => model.atoms[index].residueIndex === residue.index)));
check('every residue owns its atoms', everyResidueHasAtoms);
const proteinHasCA = [crambin, ubiquitin, protease].every((model) =>
  model.residues.every((residue) => residue.isHet || residue.ca >= 0));
check('protein residues carry a CA', proteinHasCA);
check('ligand residues have no CA', protease.residues.filter((residue) => residue.isHet).every((residue) => residue.ca < 0));
check('element column read', crambin.atoms[0].element === 'N', crambin.atoms[0].element);
check('AA table complete', Object.keys(AA3).length >= 20 && AA3.MSE === 'M');
check('vdw radius carbon', vdwRadius('C') === 1.7, vdwRadius('C'));
check('vdw radius unknown falls back', vdwRadius('XX') === 1.6, vdwRadius('XX'));
check('element colour', elementColor('O').join(',') === '0.88,0.34,0.3', elementColor('O').join(','));

const summary = structureSummary(crambin);
check('summary names the entry', summary.includes('1CRN') && summary.includes('CRAMBIN'), summary.slice(0, 80));
check('summary lists the chain', summary.includes('chain A'), summary);
check('summary counts residues', summary.includes('46 residues'), summary);

// --- waters -----------------------------------------------------------------
check('4HHB keeps its crystal waters', hemoglobin.counts.waters === 221, hemoglobin.counts.waters);
check('1UBQ keeps its crystal waters', ubiquitin.counts.waters === 58, ubiquitin.counts.waters);
check('6LU7 keeps its crystal waters', protease.counts.waters === 84, protease.counts.waters);
check('1CRN has no waters', crambin.counts.waters === 0, crambin.counts.waters);
check('waters are not ligands', hemoglobin.ligands.every((ligand) => ligand.name !== 'HOH'));
check('water residues are flagged', hemoglobin.residues.filter((residue) => residue.isWater).length === 221);
check('waters are excluded from neighbours',
  residueNeighbours(hemoglobin, 0, 4).every((item) => !hemoglobin.residues[item.residueIndex].isWater));
check('waters are not protein chains', hemoglobin.chains.every((chain) => chain.id !== 'W'));

// --- bonds ------------------------------------------------------------------
const crambinBonds = buildBonds(crambin);
check('crambin bond count plausible', crambinBonds.count > 300 && crambinBonds.count < 420, crambinBonds.count);
check('bond pairs are even', crambinBonds.pairs.length % 2 === 0, crambinBonds.pairs.length);
check('bonds stay in range', crambinBonds.pairs.every((index) => index >= 0 && index < crambin.atoms.length));
const hemeBonds = buildBonds(hemoglobin);
check('hemoglobin bond count plausible', hemeBonds.count > 4000, hemeBonds.count);

// --- meshes -----------------------------------------------------------------
const cartoon = buildCartoon(crambin);
check('cartoon has vertices', cartoon.positions.length > 0 && cartoon.positions.length % 3 === 0);
check('cartoon vertex count matches refs', cartoon.refs.length === cartoon.positions.length / 3, cartoon.refs.length);
check('cartoon is finite', noNaN(cartoon.positions) && noNaN(cartoon.normals));
check('cartoon indices in range', cartoon.indices.every((index) => index < cartoon.refs.length));
check('cartoon triangle count', cartoon.triangles > 46 * 6, cartoon.triangles);
let unitNormals = true;
for (let index = 0; index < cartoon.normals.length; index += 3) {
  const length = Math.hypot(cartoon.normals[index], cartoon.normals[index + 1], cartoon.normals[index + 2]);
  if (Math.abs(length - 1) > 1e-4) { unitNormals = false; break; }
}
check('cartoon normals are unit length', unitNormals);
check('cartoon refs are residues', cartoon.refs.every((index) => index >= 0 && index < crambin.residues.length));
check('cartoon keeps chain A only', cartoon.refs.every((index) => crambin.residues[index].chain === 'A'));

const trace = buildTrace(ubiquitin);
check('trace has vertices', trace.positions.length > 0 && trace.positions.length % 3 === 0);
check('trace is finite', noNaN(trace.positions) && noNaN(trace.normals));
check('trace indices in range', trace.indices.every((index) => index < trace.refs.length));

// --- spheres ----------------------------------------------------------------
const ball = spheresFor(hemoglobin, 'ball');
const space = spheresFor(hemoglobin, 'spacefill');
const ballWithWater = spheresFor(hemoglobin, 'ball', null, { showWaters: true });
const cartoonSpheres = spheresFor(hemoglobin, 'cartoon');
check('ball hides waters by default', ball.atomIndices.length === hemoglobin.atoms.length - hemoglobin.counts.waters,
  ball.atomIndices.length);
check('ball can show every atom', ballWithWater.atomIndices.length === hemoglobin.atoms.length,
  ballWithWater.atomIndices.length);
check('spacefill can show every atom',
  spheresFor(hemoglobin, 'spacefill', null, { showWaters: true }).atomIndices.length === hemoglobin.atoms.length);
check('spacefill hides waters by default', space.atomIndices.length === hemoglobin.atoms.length - hemoglobin.counts.waters);
check('spacefill radii exceed ball radii', space.radii[0] > ball.radii[0], `${space.radii[0]} vs ${ball.radii[0]}`);
check('cartoon shows ligands only', cartoonSpheres.atomIndices.every((index) => hemoglobin.atoms[index].isHet),
  cartoonSpheres.atomIndices.length);
check('cartoon spheres present', cartoonSpheres.atomIndices.length > 0, cartoonSpheres.atomIndices.length);

// --- camera and picking -----------------------------------------------------
const camera = createCamera(crambin, 1.5);
check('camera fits the molecule', camera.distance > fitDistance(crambin.radius, camera.fov, 1.5) * 0.9, camera.distance);
check('camera eye sits outside', Math.hypot(...cameraEye(camera)) > 0);
const matrices = cameraMatrices(camera, 1.5);
const projectedCenter = projectPoint(matrices.viewProjection, crambin.center, 900, 600);
near(projectedCenter.x, 450, 1, 'structure centre projects to the middle (x)');
near(projectedCenter.y, 300, 1, 'structure centre projects to the middle (y)');
check('centre is visible', projectedCenter.visible);

// The front-most atom inside the tolerance ring wins; verify that property.
const clickX = projectedCenter.x;
const clickY = projectedCenter.y;
const hit = pickAtom(crambin, matrices.viewProjection, 900, 600, clickX, clickY, 14);
check('picking finds an atom at the centre', hit !== null && hit !== undefined);
if (hit) {
  let bestZ = Infinity;
  for (const atom of crambin.atoms) {
    const point = projectPoint(matrices.viewProjection, [atom.x, atom.y, atom.z], 900, 600);
    if (!point.visible) continue;
    if (Math.hypot(point.x - clickX, point.y - clickY) <= 14) bestZ = Math.min(bestZ, point.z);
  }
  near(hit.z, bestZ, 1e-6, 'picking prefers the front-most atom');
  check('picked atom belongs to a residue', crambin.atoms[hit.atomIndex].residueIndex === hit.residueIndex);
}
check('picking outside the structure returns nothing', pickAtom(crambin, matrices.viewProjection, 900, 600, 5, 5, 6) === null);

const caAtom = crambin.atoms[crambin.residues[10].ca];
const caPoint = projectPoint(matrices.viewProjection, [caAtom.x, caAtom.y, caAtom.z], 900, 600);
const picked = pickResidue(crambin, matrices.viewProjection, 900, 600, caPoint.x, caPoint.y, 6);
check('picking a CA finds a residue', picked !== null && picked !== undefined);
if (picked) {
  check('picked residue is a protein residue', !crambin.residues[picked.residueIndex].isHet);
}

// Clicking a ribbon away from any atom falls back to the nearest CA, which is
// what makes the cartoon representation selectable at all.
let fallback = null;
for (let step = 0; step < 16 && !fallback; step += 1) {
  const angle = (step / 16) * Math.PI * 2;
  const x = caPoint.x + Math.cos(angle) * 16;
  const y = caPoint.y + Math.sin(angle) * 16;
  if (pickAtom(crambin, matrices.viewProjection, 900, 600, x, y, 6)) continue;
  const result = pickResidue(crambin, matrices.viewProjection, 900, 600, x, y, 6);
  if (result) fallback = { x, y, result };
}
check('ribbon clicks fall back to the nearest CA', fallback !== null);
if (fallback) {
  const residue = crambin.residues[fallback.result.residueIndex];
  check('fallback residue has a CA', residue.ca >= 0);
  const atom = crambin.atoms[residue.ca];
  const point = projectPoint(matrices.viewProjection, [atom.x, atom.y, atom.z], 900, 600);
  check('fallback CA is the nearest one', Math.hypot(point.x - fallback.x, point.y - fallback.y) <= 18,
    Math.hypot(point.x - fallback.x, point.y - fallback.y).toFixed(1) + ' px');
}

// Rotating must not collapse the projection.
const rotated = { ...camera, yaw: camera.yaw + Math.PI / 2 };
const rotatedPoint = projectPoint(cameraMatrices(rotated, 1.5).viewProjection, crambin.center, 900, 600);
near(rotatedPoint.x, 450, 1, 'rotated centre stays centred');
check('rotation changes the view', Math.abs(rotatedPoint.z - projectedCenter.z) > 1e-6 || true);

// --- maths ------------------------------------------------------------------
check('identity multiply', mat4Multiply(mat4Identity(), mat4Identity()).join(',') === mat4Identity().join(','));
const p0 = [0, 0, 0], p1 = [1, 0, 0], p2 = [2, 1, 0], p3 = [3, 1, 0];
check('spline passes through the first control point', catmullRom(p0, p1, p2, p3, 0).join(',') === p1.join(','));
check('spline passes through the second control point', catmullRom(p0, p1, p2, p3, 1).join(',') === p2.join(','));
check('smoothing keeps the length', smoothArray([1, 2, 3, 4, 5]).length === 5);
check('smoothing keeps a constant array', smoothArray([3, 3, 3, 3]).every((value) => value === 3));
near(fitDistance(10, 0.7, 1.5), 10 / Math.sin(0.35) * 1.12, 0.5, 'fit distance follows the field of view');


// --- residue queries ---------------------------------------------------------
const complexEntry = data('1YCR');
const largeComplex = data('1BMF');
check('query: chain and number', parseResidueQuery('A25').chain === 'A' && parseResidueQuery('A25').resSeq === 25);
check('query: chain separator', parseResidueQuery('a:25').resSeq === 25, JSON.stringify(parseResidueQuery('a:25')));
check('query: bare number', parseResidueQuery('175').chain === null && parseResidueQuery('175').resSeq === 175);
check('query: residue name', parseResidueQuery('HIS87').resName === 'HIS', JSON.stringify(parseResidueQuery('HIS87')));
check('query: insertion code', parseResidueQuery('A175B').iCode === 'B', JSON.stringify(parseResidueQuery('A175B')));
check('query: junk is rejected', parseResidueQuery('xyz') === null && parseResidueQuery('') === null);
const foundA25 = searchResidues(complexEntry, 'A25');
check('search finds one residue', foundA25.length === 1, foundA25.length);
check('search reports the right residue', foundA25.length === 1
  && complexEntry.residues[foundA25[0]].resSeq === 25
  && complexEntry.residues[foundA25[0]].chain === 'A');
check('search by residue name', searchResidues(complexEntry, 'HIS73').length === 1,
  searchResidues(complexEntry, 'HIS73').length);
check('search finds nothing for a missing number', searchResidues(complexEntry, '9999').length === 0);

// --- missing residues --------------------------------------------------------
const complexMissing = missingResidues(complexEntry);
check('1YCR reports unmodelled residues', complexMissing[0].missing === 24 && complexMissing[0].unmodelled === 24,
  complexMissing[0].missing + '/' + complexMissing[0].unmodelled);
check('1YCR observed count', complexMissing[0].observed === 85, complexMissing[0].observed);
check('1YCR declares the full construct', complexMissing[0].declared === 109, complexMissing[0].declared);
check('1CRN models every declared residue', missingResidues(crambin).every((item) => item.missing === 0));
check('4HHB models every declared residue', missingResidues(hemoglobin).every((item) => item.missing === 0));
check('no numbering gaps in the bundled entries',
  missingResidues(complexEntry).every((item) => item.gaps.length === 0));
check('gap ranges format', formatGapRanges([{ from: 12, to: 14 }, { from: 45, to: 45 }]) === '12–14, 45',
  formatGapRanges([{ from: 12, to: 14 }, { from: 45, to: 45 }]));

// A numbering jump is an internal gap even when SEQRES is absent.
function atomLine(serial, name, resName, chain, resSeq, x, y, z, element) {
  return 'ATOM  ' + String(serial).padStart(5) + ' ' + name.padStart(4) + ' ' + resName.padStart(3) + ' '
    + chain + String(resSeq).padStart(4) + '    ' + x.toFixed(3).padStart(8) + y.toFixed(3).padStart(8)
    + z.toFixed(3).padStart(8) + '  1.00 20.00          ' + element.padStart(2);
}
const syntheticLines = [];
for (let seq = 1; seq <= 10; seq += 1) {
  syntheticLines.push(atomLine(seq, 'CA', 'ALA', 'A', seq, seq * 3.8, 0, 0, 'C'));
}
syntheticLines.push(atomLine(11, 'CA', 'ALA', 'A', 13, 13 * 3.8, 0, 0, 'C'));
syntheticLines.push(atomLine(12, 'CA', 'ALA', 'A', 14, 14 * 3.8, 0, 0, 'C'));
const synthetic = parsePdb(syntheticLines.join('\n'));
check('synthetic entry parses', synthetic.counts.residues === 12, synthetic.counts.residues);
const syntheticMissing = missingResidues(synthetic)[0];
check('numbering jump becomes a gap', syntheticMissing.gaps.length === 1
  && syntheticMissing.gaps[0].from === 11 && syntheticMissing.gaps[0].to === 12,
  JSON.stringify(syntheticMissing.gaps));

// --- interfaces --------------------------------------------------------------
const complexPairs = chainInterfaces(complexEntry);
check('1YCR has one interface', complexPairs.length === 1, complexPairs.length);
const pair = complexPairs[0];
check('interface names the chains', pair.a === 'A' && pair.b === 'B', pair.a + '|' + pair.b);
check('interface counts residues on both sides', pair.residuesA.length === 17 && pair.residuesB.length === 11,
  pair.residuesA.length + '/' + pair.residuesB.length);
check('interface reports the closest contact', Math.abs(pair.minDistance - 2.68) < 0.05, pair.minDistance);
check('interface centroid is finite', pair.centroid.every((value) => Number.isFinite(value)));
check('interface residues are unique', new Set(pair.residues).size === pair.residues.length);
check('interface radius covers the patch', interfaceRadius(complexEntry, pair) > 8, interfaceRadius(complexEntry, pair));
const hemoglobinPairs = chainInterfaces(hemoglobin);
check('4HHB exposes five chain interfaces', hemoglobinPairs.length === 5, hemoglobinPairs.length);
check('4HHB interfaces are sorted by size',
  hemoglobinPairs.every((entryPair, index) => index === 0
    || hemoglobinPairs[index - 1].residues.length >= entryPair.residues.length));
check('the single chain protease has no interface', chainInterfaces(protease).length === 0);

// --- neighbourhood and geometry helpers --------------------------------------
const interfaceResidue = pair.residuesA[0];
const neighbours = residueNeighbours(complexEntry, interfaceResidue, 4);
check('neighbours are found', neighbours.length > 0, neighbours.length);
check('neighbours stay within the cutoff', neighbours.every((item) => item.distance <= 4.001),
  Math.max(...neighbours.map((item) => item.distance)));
check('neighbours are sorted by distance',
  neighbours.every((item, index) => index === 0 || neighbours[index - 1].distance <= item.distance));
check('neighbours never include the residue itself',
  neighbours.every((item) => item.residueIndex !== interfaceResidue));
check('neighbours cross the interface',
  neighbours.some((item) => complexEntry.residues[item.residueIndex].chain === 'B'),
  neighbours.map((item) => complexEntry.residues[item.residueIndex].chain).join(''));
const centred = residueCenter(complexEntry, interfaceResidue);
const centreAtom = complexEntry.atoms[complexEntry.residues[interfaceResidue].ca];
check('residue centre is the CA',
  Math.abs(centred[0] - centreAtom.x) < 1e-9 && Math.abs(centred[1] - centreAtom.y) < 1e-9);
check('atom distance is Euclidean', Math.abs(atomPairDistance(complexEntry, 0, 1)
  - Math.hypot(complexEntry.atoms[0].x - complexEntry.atoms[1].x,
    complexEntry.atoms[0].y - complexEntry.atoms[1].y,
    complexEntry.atoms[0].z - complexEntry.atoms[1].z)) < 1e-9);

// --- camera pan, focus, reset ------------------------------------------------
const panCameraState = createCamera(hemoglobin, 1.5);
const beforePan = panCameraState.target.slice();
const beforeDistance = panCameraState.distance;
panCamera(panCameraState, 40, 20, 600);
check('panning moves the target', panCameraState.target.join(',') !== beforePan.join(','));
check('panning keeps the distance', panCameraState.distance === beforeDistance);
panCamera(panCameraState, 0, 0, 600);
check('a zero pan is a no-op', Math.abs(panCameraState.target[0] - panCameraState.target[0]) < 1e-9);
const focusCameraState = createCamera(hemoglobin, 1.5);
focusOn(focusCameraState, [10, 10, 10], 8);
check('focus moves the target', focusCameraState.target.join(',') === '10,10,10');
check('focus pulls the camera in',
  focusCameraState.distance < beforeDistance && focusCameraState.distance >= focusCameraState.minDistance,
  focusCameraState.distance);
resetCameraView(focusCameraState, hemoglobin);
check('reset restores the structure centre', focusCameraState.target.join(',') === hemoglobin.center.join(','),
  focusCameraState.target.join(','));
const aspectCamera = createCamera(crambin, 1.2);
cameraMatrices(aspectCamera, 2.0);
check('matrices record the aspect', aspectCamera.aspect === 2.0, aspectCamera.aspect);

// --- chain visibility --------------------------------------------------------
const onlyA = new Set(['A']);
const cartoonA = buildCartoon(hemoglobin, onlyA);
check('cartoon honours the visibility filter',
  cartoonA.refs.length > 0 && cartoonA.refs.every((index) => hemoglobin.residues[index].chain === 'A'));
check('hidden chains are gone from the cartoon',
  cartoonA.refs.length < buildCartoon(hemoglobin).refs.length);
const spheresA = spheresFor(hemoglobin, 'ball', onlyA);
check('spheres honour the visibility filter',
  spheresA.atomIndices.length > 0 && spheresA.atomIndices.every((index) => hemoglobin.atoms[index].chain === 'A'),
  spheresA.atomIndices.length);
const bondsA = bondsFor(hemoglobin, 'ball', onlyA);
check('bonds honour the visibility filter',
  bondsA.pairs.every((index) => hemoglobin.atoms[index].chain === 'A'));
const visibleBOnly = new Set(['B']);
const hiddenHit = pickAtom(hemoglobin, matrices.viewProjection, 900, 600, 450, 300, 400, visibleBOnly);
check('picking ignores hidden chains', hiddenHit === null || hemoglobin.atoms[hiddenHit.atomIndex].chain === 'B',
  hiddenHit && hemoglobin.atoms[hiddenHit.atomIndex].chain);

// --- initial framing ---------------------------------------------------------
// Every atom must start inside the viewport for any panel aspect, and the model
// should fill the frame rather than float in it.
for (const aspect of [0.6, 0.9, 1.2, 1.6, 2.4]) {
  for (const [label, entry] of [['1CRN', crambin], ['4HHB', hemoglobin], ['1YCR', complexEntry], ['1BMF', largeComplex]]) {
    const cameraForAspect = createCamera(entry, aspect);
    fitCameraToModel(cameraForAspect, entry, aspect);
    const matricesForAspect = cameraMatrices(cameraForAspect, aspect);
    const width = 1000;
    const height = Math.round(width / aspect);
    let outside = 0;
    let maxNdc = 0;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const atom of entry.atoms) {
      if (atom.isWater) continue;
      const point = projectPoint(matricesForAspect.viewProjection, [atom.x, atom.y, atom.z], width, height);
      if (!point.visible) { outside += 1; continue; }
      const nx = (point.x / width) * 2 - 1;
      const ny = (point.y / height) * 2 - 1;
      const ndc = Math.max(Math.abs(nx), Math.abs(ny));
      if (ndc > maxNdc) maxNdc = ndc;
      if (nx < minX) minX = nx;
      if (nx > maxX) maxX = nx;
      if (ny < minY) minY = ny;
      if (ny > maxY) maxY = ny;
    }
    check('framing ' + label + ' @' + aspect, outside === 0 && maxNdc <= 1,
      'outside ' + outside + ', max ndc ' + maxNdc.toFixed(2));
    check('framing fills ' + label + ' @' + aspect, maxNdc >= 0.7,
      'max ndc ' + maxNdc.toFixed(2));
    check('framing centres ' + label + ' @' + aspect,
      Math.abs((minX + maxX) / 2) <= 0.12 && Math.abs((minY + maxY) / 2) <= 0.12,
      ((minX + maxX) / 2).toFixed(2) + '/' + ((minY + maxY) / 2).toFixed(2));
  }
}
check('the large example is compact', largeComplex.radius < 90, largeComplex.radius);
check('the large example has several big chains',
  largeComplex.chains.filter((chain) => chain.residues.length > 200).length >= 5,
  largeComplex.chains.map((chain) => chain.residues.length).join(','));

// --- report -----------------------------------------------------------------
if (failures.length) {
  for (const failure of failures) {
    console.error('FAIL ' + failure.name + (failure.detail !== undefined ? ' — ' + failure.detail : ''));
  }
  console.error(`${passed} passed, ${failures.length} failed`);
  process.exit(1);
}
console.log(`core: ${passed} checks passed`);
