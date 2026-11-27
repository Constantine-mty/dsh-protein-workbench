// PDB parsing and structure bookkeeping.
//
// Pure JavaScript: no DOM, no network, no React. The build script inlines this
// file into the Client module, and the tests import it directly, so the code
// exercised by the tests is byte-for-byte the code inside the shipped plugin.

/** Three-letter code to one-letter code for the standard residues plus the
 *  common modified ones PDB entries still use (MSE, SEC, PYL). */
export const AA3 = {
  ALA: 'A', ARG: 'R', ASN: 'N', ASP: 'D', CYS: 'C', GLN: 'Q', GLU: 'E', GLY: 'G',
  HIS: 'H', ILE: 'I', LEU: 'L', LYS: 'K', MET: 'M', PHE: 'F', PRO: 'P', SER: 'S',
  THR: 'T', TRP: 'W', TYR: 'Y', VAL: 'V',
  MSE: 'M', SEC: 'U', PYL: 'O', ASX: 'B', GLX: 'Z', UNK: 'X',
  HID: 'H', HIE: 'H', HIP: 'H', HSD: 'H', HSE: 'H', HSP: 'H', CYX: 'C', CYM: 'C',
};

/** Atoms kept out of every view because they only add clutter. */
const WATER = new Set(['HOH', 'DOD', 'WAT', 'H2O']);

/** van der Waals radii in Angstrom, used by the space-filling view. */
export const VDW = {
  H: 1.2, C: 1.7, N: 1.55, O: 1.52, S: 1.8, P: 1.8, FE: 1.9, ZN: 1.39,
  MG: 1.73, CA: 1.95, NA: 2.27, K: 2.75, CL: 1.75, BR: 1.85, I: 1.98,
};

/** Covalent radii in Angstrom, used to decide whether two atoms are bonded. */
export const COVALENT = {
  H: 0.31, C: 0.76, N: 0.71, O: 0.66, S: 1.05, P: 1.07, FE: 1.32, ZN: 1.22,
  MG: 1.41, CA: 1.76, NA: 1.66, K: 2.03, CL: 1.02, BR: 1.2, I: 1.39, F: 0.57,
};

const ELEMENT_COLORS = {
  C: [0.58, 0.62, 0.68], N: [0.33, 0.52, 0.92], O: [0.88, 0.34, 0.30],
  S: [0.85, 0.71, 0.25], P: [0.88, 0.56, 0.25], FE: [0.78, 0.40, 0.22],
  H: [0.86, 0.89, 0.93], ZN: [0.55, 0.55, 0.68], MG: [0.36, 0.72, 0.48],
  CL: [0.36, 0.78, 0.44], CA: [0.45, 0.62, 0.45], NA: [0.58, 0.42, 0.86],
};

/** Colour an atom by element; unknown elements fall back to carbon grey. */
export function elementColor(element) {
  return ELEMENT_COLORS[element] || ELEMENT_COLORS.C;
}

export function vdwRadius(element) {
  return VDW[element] || 1.6;
}

export function covalentRadius(element) {
  return COVALENT[element] || 0.77;
}

/** Split fixed columns without ever reading past the end of the line. */
function col(line, start, end) {
  return line.slice(start, end).trim();
}

function num(line, start, end) {
  const value = Number.parseFloat(line.slice(start, end));
  return Number.isFinite(value) ? value : 0;
}

/** Derive an element symbol when columns 77-78 are empty (older entries). */
function elementOf(name, explicit) {
  if (explicit) {
    const upper = explicit.toUpperCase();
    return upper === 'D' ? 'H' : upper;
  }
  const stripped = name.replace(/[^A-Za-z]/g, '');
  if (!stripped) return 'C';
  const two = stripped.slice(0, 2).toUpperCase();
  if (VDW[two] || COVALENT[two]) return two;
  return stripped[0].toUpperCase();
}

/** Join wrapped multi-line record content into one normalised string. */
function joinRecords(lines, prefix) {
  return lines
    .filter((line) => line.startsWith(prefix))
    .map((line) => line.slice(10, 80))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Molecule definitions from COMPND: one entry per MOL_ID. */
export function parseMolecules(lines) {
  const text = lines
    .filter((line) => line.startsWith('COMPND'))
    .map((line) => line.slice(10, 80))
    .join(' ')
    .replace(/\s+/g, ' ');
  const blocks = text.split(/MOL_ID:\s*\d+\s*;/).slice(1);
  const molecules = [];
  for (const block of blocks) {
    const fields = {};
    for (const part of block.split(';')) {
      const match = part.match(/^\s*([A-Z_]+):\s*(.*)$/);
      if (!match) continue;
      const key = match[1];
      const value = match[2].trim();
      if (!value) continue;
      fields[key] = fields[key] ? fields[key] + ' ' + value : value;
    }
    if (!fields.MOLECULE) continue;
    molecules.push({
      molecule: fields.MOLECULE,
      chains: (fields.CHAIN || '').split(',').map((id) => id.trim()).filter(Boolean),
      synonym: fields.SYNONYM || '',
      fragment: fields.FRAGMENT || '',
      ec: fields.EC || '',
    });
  }
  return molecules;
}

/** HETNAM names keyed by residue code. */
export function parseHetNames(lines) {
  const names = {};
  for (const line of lines) {
    if (!line.startsWith('HETNAM')) continue;
    const code = col(line, 11, 14);
    if (!code) continue;
    const text = col(line, 15, 70);
    if (!text) continue;
    names[code] = names[code] ? names[code] + ' ' + text : text;
  }
  return names;
}

function parseSeqres(lines) {
  const seqres = {};
  for (const line of lines) {
    if (!line.startsWith('SEQRES')) continue;
    const chain = line[11];
    if (!chain || chain === ' ') continue;
    // Residue names start at column 20 and are single-space separated; the
    // thirteenth name ends without a trailing space, so split rather than slice
    // fixed four-character columns.
    const codes = line.slice(19).trim().split(/\s+/).filter((code) => /^[A-Z][A-Z0-9]{2}$/.test(code));
    if (!seqres[chain]) seqres[chain] = [];
    for (const code of codes) seqres[chain].push(code);
  }
  return seqres;
}

function parseSecondary(lines) {
  const helices = [];
  const sheets = [];
  for (const line of lines) {
    if (line.startsWith('HELIX')) {
      helices.push({ chain: line[19] || '', start: num(line, 21, 25), end: num(line, 33, 37) });
    } else if (line.startsWith('SHEET')) {
      sheets.push({ chain: line[21] || '', start: num(line, 22, 26), end: num(line, 33, 37) });
    }
  }
  return { helices, sheets };
}

/**
 * Parse one PDB entry into a compact model.
 * Only the first MODEL of a multi-model entry is read.
 */
export function parsePdb(text) {
  const lines = String(text).split(/\r?\n/);
  const model = {
    id: '',
    classification: '',
    title: '',
    method: '',
    resolution: null,
    deposited: '',
    keywords: '',
    molecules: [],
    hetNames: {},
    seqres: {},
    helices: [],
    sheets: [],
    atoms: [],
    residues: [],
    chains: [],
    ligands: [],
    counts: { atoms: 0, residues: 0, chains: 0, ligands: 0, waters: 0, altLoc: 0 },
    center: [0, 0, 0],
    radius: 10,
    warnings: [],
  };

  const header = lines.find((line) => line.startsWith('HEADER'));
  if (header) {
    model.classification = col(header, 10, 50);
    model.deposited = col(header, 50, 59);
    model.id = col(header, 62, 66) || '';
  }
  model.title = joinRecords(lines, 'TITLE');
  const expdta = lines.find((line) => line.startsWith('EXPDTA'));
  if (expdta) model.method = col(expdta, 10, 80);
  for (const line of lines) {
    if (!line.startsWith('REMARK   2')) continue;
    const match = line.match(/RESOLUTION\.\s+([\d.]+)\s+ANGSTROM/i);
    if (match) { model.resolution = Number.parseFloat(match[1]); break; }
  }
  if (model.resolution === null) {
    for (const line of lines) {
      const match = line.match(/RESOLUTION RANGE HIGH \(ANGSTROMS\)\s*:\s*([\d.]+)/i);
      if (match) { model.resolution = Number.parseFloat(match[1]); break; }
    }
  }
  model.molecules = parseMolecules(lines);
  model.hetNames = parseHetNames(lines);
  model.seqres = parseSeqres(lines);
  const secondary = parseSecondary(lines);
  model.helices = secondary.helices;
  model.sheets = secondary.sheets;

  // --- atoms -----------------------------------------------------------------
  const seenAltLoc = new Map();
  const hetBonds = new Map();
  for (const line of lines) {
    const record = line.slice(0, 6);
    if (record === 'MODEL ') {
      if (model.atoms.length > 0) break;
      continue;
    }
    if (record === 'ENDMDL' && model.atoms.length > 0) break;
    if (record === 'CONECT') {
      const from = Number.parseInt(col(line, 6, 11), 10);
      const targets = [];
      for (let offset = 11; offset + 5 <= line.length; offset += 5) {
        const value = Number.parseInt(col(line, offset, offset + 5), 10);
        if (Number.isFinite(value)) targets.push(value);
      }
      if (Number.isFinite(from) && targets.length) hetBonds.set(from, targets);
      continue;
    }
    if (record !== 'ATOM  ' && record !== 'HETATM') continue;

    const isHet = record === 'HETATM';
    const resName = col(line, 17, 20);
    if (!resName) continue;
    const isWater = WATER.has(resName);
    const atomName = col(line, 12, 16);
    const altLoc = line[16] || ' ';
    const chain = line[21] || ' ';
    const resSeq = Number.parseInt(col(line, 22, 26), 10);
    const iCode = (line[26] || ' ').trim();
    const key = chain + ':' + resSeq + ':' + iCode;
    const element = elementOf(atomName, col(line, 76, 78));
    const isAmino = !isHet && (AA3[resName] !== undefined || atomName === 'CA');

    if (altLoc !== ' ' && altLoc !== 'A') {
      const existing = seenAltLoc.get(key);
      if (existing) { model.counts.altLoc += 1; continue; }
      seenAltLoc.set(key, altLoc);
    }

    model.atoms.push({
      serial: Number.parseInt(col(line, 6, 11), 10) || 0,
      name: atomName,
      element,
      altLoc,
      resName,
      chain,
      resSeq: Number.isFinite(resSeq) ? resSeq : 0,
      iCode,
      key,
      x: num(line, 30, 38),
      y: num(line, 38, 46),
      z: num(line, 46, 54),
      occupancy: num(line, 54, 60),
      bFactor: num(line, 60, 66),
      isHet,
      isWater,
      isAmino,
    });
  }
  if (model.atoms.length === 0) return model;

  // --- residues, chains ------------------------------------------------------
  const residueByKey = new Map();
  for (let index = 0; index < model.atoms.length; index += 1) {
    const atom = model.atoms[index];
    atom.index = index;
    let residue = residueByKey.get(atom.key);
    if (!residue) {
      residue = {
        index: model.residues.length,
        key: atom.key,
        chain: atom.chain,
        resSeq: atom.resSeq,
        iCode: atom.iCode,
        name: atom.resName,
        one: AA3[atom.resName] || 'X',
        isHet: atom.isHet,
        isWater: atom.isWater,
        atoms: [],
        ca: -1,
        bSum: 0,
        ss: 'C',
        segment: 0,
      };
      residueByKey.set(atom.key, residue);
      model.residues.push(residue);
    }
    atom.residueIndex = residue.index;
    residue.atoms.push(index);
    residue.bSum += atom.bFactor;
    if (atom.name === 'CA' && residue.ca < 0 && !residue.isHet) residue.ca = index;
  }

  for (const residue of model.residues) {
    residue.bAvg = residue.atoms.length ? residue.bSum / residue.atoms.length : 0;
    delete residue.bSum;
    if (residue.ca < 0) {
      const first = residue.atoms[0];
      if (!residue.isHet) residue.ca = first;
    }
  }

  // Secondary structure from HELIX/SHEET, matched by chain and residue number.
  const ssOf = (chain, resSeq) => {
    for (const helix of model.helices) {
      if (helix.chain === chain && resSeq >= helix.start && resSeq <= helix.end) return 'H';
    }
    for (const sheet of model.sheets) {
      if (sheet.chain === chain && resSeq >= sheet.start && resSeq <= sheet.end) return 'E';
    }
    return 'C';
  };
  for (const residue of model.residues) {
    if (!residue.isHet) residue.ss = ssOf(residue.chain, residue.resSeq);
  }

  // Some entries record a peptide-like inhibitor as ATOM lines with ordinary
  // residue names (6LU7 chain C is one, complete with a 3-residue SEQRES). A
  // chain far too short to be a real polymer joins the ligand list instead of
  // the sequence, so the viewer never draws it as a second protein chain.
  const MIN_POLYMER = 10;
  const proteinChains = new Set();
  for (const residue of model.residues) {
    if (residue.isHet) continue;
    if (!proteinChains.has(residue.chain)) proteinChains.add(residue.chain);
  }
  const chainSizes = new Map();
  for (const residue of model.residues) {
    if (residue.isHet) continue;
    chainSizes.set(residue.chain, (chainSizes.get(residue.chain) || 0) + 1);
  }
  for (const chainId of proteinChains) {
    const size = chainSizes.get(chainId) || 0;
    const declared = (model.seqres[chainId] || []).length;
    if (size >= MIN_POLYMER || declared >= MIN_POLYMER) continue;
    proteinChains.delete(chainId);
    for (const residue of model.residues) {
      if (residue.chain === chainId && !residue.isHet) {
        residue.isHet = true;
        residue.ca = -1;
      }
    }
  }

  // Chain grouping: protein residues only; ligands are listed separately.
  const chainMap = new Map();
  for (const residue of model.residues) {
    if (residue.isHet || !proteinChains.has(residue.chain)) continue;
    if (!chainMap.has(residue.chain)) {
      const chain = {
        id: residue.chain,
        residues: [],
        segments: [],
        molecule: '',
        seqres: model.seqres[residue.chain] || [],
      };
      chainMap.set(residue.chain, chain);
      model.chains.push(chain);
    }
    chainMap.get(residue.chain).residues.push(residue.index);
  }

  for (const molecule of model.molecules) {
    for (const chainId of molecule.chains) {
      const chain = chainMap.get(chainId);
      if (chain && !chain.molecule) chain.molecule = molecule.molecule;
    }
  }

  // Split each chain where the backbone is interrupted: a numbering gap, a
  // missing residue, or a CA-to-CA distance that no peptide bond could span.
  let segmentId = 0;
  for (const chain of model.chains) {
    const ids = chain.residues;
    let current = [];
    let previous = null;
    for (const id of ids) {
      const residue = model.residues[id];
      let broken = false;
      if (previous) {
        if (residue.resSeq !== previous.resSeq + 1) broken = true;
        else if (residue.ca >= 0 && previous.ca >= 0) {
          const a = model.atoms[previous.ca];
          const b = model.atoms[residue.ca];
          const dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z;
          if (dx * dx + dy * dy + dz * dz > 4.6 * 4.6) broken = true;
        }
      }
      if (broken && current.length) {
        chain.segments.push(current);
        current = [];
      }
      residue.segment = segmentId;
      current.push(id);
      previous = residue;
    }
    if (current.length) {
      chain.segments.push(current);
      segmentId += 1;
    }
  }

  // Ligands (non-water HETATM groups) with their display names.
  for (const residue of model.residues) {
    if (!residue.isHet || residue.isWater) continue;
    model.ligands.push({
      name: residue.name,
      title: model.hetNames[residue.name] || '',
      chain: residue.chain,
      resSeq: residue.resSeq,
      index: residue.index,
      atoms: residue.atoms.length,
    });
  }

  // Bonds declared by CONECT, used for ligand internal bonds.
  if (hetBonds.size > 0) {
    const serialToIndex = new Map();
    model.atoms.forEach((atom, index) => serialToIndex.set(atom.serial, index));
    const pairs = [];
    for (const [from, targets] of hetBonds) {
      const a = serialToIndex.get(from);
      if (a === undefined) continue;
      for (const targetSerial of targets) {
        const b = serialToIndex.get(targetSerial);
        if (b === undefined || b <= a) continue;
        pairs.push(a, b);
      }
    }
    model.declaredBonds = pairs;
  }

  // --- bounds ----------------------------------------------------------------
  // Centre on the CA trace (visually stable), but size the bounding sphere from
  // every atom: side chains stick out beyond the CA and would be clipped.
  const traceAtoms = model.residues
    .filter((residue) => !residue.isHet && residue.ca >= 0)
    .map((residue) => model.atoms[residue.ca]);
  const basis = traceAtoms.length >= 3 ? traceAtoms : model.atoms;
  let cx = 0, cy = 0, cz = 0;
  for (const atom of basis) { cx += atom.x; cy += atom.y; cz += atom.z; }
  cx /= basis.length; cy /= basis.length; cz /= basis.length;
  let maxDistance = 0;
  for (const atom of model.atoms) {
    if (atom.isWater) continue;
    const dx = atom.x - cx, dy = atom.y - cy, dz = atom.z - cz;
    maxDistance = Math.max(maxDistance, Math.sqrt(dx * dx + dy * dy + dz * dz));
  }
  model.center = [cx, cy, cz];
  model.radius = Math.max(4, maxDistance + 2);

  model.counts.atoms = model.atoms.length;
  model.counts.residues = model.residues.filter((residue) => !residue.isHet).length;
  model.counts.chains = model.chains.length;
  model.counts.ligands = model.ligands.length;
  model.counts.waters = model.residues.filter((residue) => residue.isWater).length;
  if (!model.id) {
    model.warnings.push('missing-header');
  }
  return model;
}

/** Observed one-letter sequence of one chain, in residue order. */
export function chainSequence(model, chain) {
  return chain.residues.map((index) => model.residues[index].one).join('');
}

/** Compact textual summary used by the copy and ask-agent actions. */
export function structureSummary(model) {
  const lines = [];
  lines.push(model.id + ' — ' + model.title);
  lines.push(
    (model.method || 'unknown method') +
      (model.resolution ? ' · ' + model.resolution.toFixed(2) + ' Å' : '') +
      (model.deposited ? ' · deposited ' + model.deposited : ''),
  );
  lines.push(
    model.counts.chains + ' chain(s) · ' + model.counts.residues + ' residues · ' +
      model.counts.atoms + ' atoms · ' + model.counts.ligands + ' ligand group(s)',
  );
  for (const chain of model.chains) {
    const helix = chain.residues.filter((index) => model.residues[index].ss === 'H').length;
    const sheet = chain.residues.filter((index) => model.residues[index].ss === 'E').length;
    lines.push(
      'chain ' + chain.id + (chain.molecule ? ' (' + chain.molecule + ')' : '') + ': ' +
        chain.residues.length + ' residues, ' + helix + ' helix / ' + sheet + ' sheet; ' +
        chainSequence(model, chain),
    );
  }
  if (model.ligands.length) {
    const seen = new Map();
    for (const ligand of model.ligands) {
      const label = ligand.name + (ligand.title ? ' (' + ligand.title + ')' : '');
      seen.set(label, (seen.get(label) || 0) + 1);
    }
    lines.push('ligands: ' + [...seen].map(([label, count]) => label + (count > 1 ? ' ×' + count : '')).join('; '));
  }
  return lines.join('\n');
}

// --- locating residues ------------------------------------------------------

/**
 * Parse a residue query the way people type them: `A175`, `A:175`, `175`,
 * `A175B` (insertion code), `HIS87` or `H87`. Author numbering, as in the file.
 */
export function parseResidueQuery(text) {
  const raw = String(text == null ? '' : text).trim().toUpperCase().replace(/\s+/g, '');
  if (!raw) return null;
  let match = raw.match(/^([A-Z]{3})[:\-]?(\d+)([A-Z])?$/);
  if (match && AA3[match[1]]) {
    return { chain: null, resName: match[1], resSeq: Number(match[2]), iCode: match[3] || '' };
  }
  match = raw.match(/^([A-Z])[:\-]?(\d+)([A-Z])?$/);
  if (match) {
    return { chain: match[1], resName: null, resSeq: Number(match[2]), iCode: match[3] || '' };
  }
  match = raw.match(/^(\d+)([A-Z])?$/);
  if (match) {
    return { chain: null, resName: null, resSeq: Number(match[1]), iCode: match[2] || '' };
  }
  return null;
}

/** Residue indices matching one parsed (or raw) query, chain order preserved. */
export function searchResidues(model, query) {
  const parsed = typeof query === 'string' ? parseResidueQuery(query) : query;
  if (!parsed) return [];
  return model.residues
    .filter((residue) =>
      (parsed.chain === null || residue.chain === parsed.chain) &&
      (parsed.resName === null || residue.name === parsed.resName) &&
      residue.resSeq === parsed.resSeq &&
      (parsed.iCode === '' || residue.iCode === parsed.iCode))
    .map((residue) => residue.index);
}

// --- missing residues -------------------------------------------------------

/**
 * Residues the file declares but does not model. Internal gaps come from
 * numbering jumps; the rest (compared with SEQRES) is reported as terminal or
 * otherwise unmodelled density.
 */
export function missingResidues(model) {
  const report = [];
  for (const chain of model.chains) {
    const ids = chain.residues
      .slice()
      .sort((left, right) => model.residues[left].resSeq - model.residues[right].resSeq);
    const gaps = [];
    for (let index = 1; index < ids.length; index += 1) {
      const previous = model.residues[ids[index - 1]];
      const next = model.residues[ids[index]];
      if (next.resSeq - previous.resSeq > 1) {
        gaps.push({ from: previous.resSeq + 1, to: next.resSeq - 1 });
      }
    }
    const internal = gaps.reduce((total, gap) => total + (gap.to - gap.from + 1), 0);
    const declared = (chain.seqres || []).length;
    const observed = ids.length;
    const missing = Math.max(0, declared - observed);
    report.push({
      chain: chain.id,
      declared,
      observed,
      gaps,
      first: ids.length ? model.residues[ids[0]].resSeq : null,
      last: ids.length ? model.residues[ids[ids.length - 1]].resSeq : null,
      missing,
      unmodelled: Math.max(0, missing - internal),
    });
  }
  return report;
}

/** Text such as `12–14, 45` for one chain's numbering gaps. */
export function formatGapRanges(gaps) {
  return gaps.map((gap) => (gap.from === gap.to ? String(gap.from) : gap.from + '–' + gap.to)).join(', ');
}
