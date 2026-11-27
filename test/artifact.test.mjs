// Artifact checks: the shipped file, its embedded structures, the manifest and
// the display metadata. This is what Plugin Manager sees and what the browser
// downloads, so it is verified separately from the components.

import { existsSync, readFileSync, statSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { parsePdb } from '../src/core/pdb.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const read = (relative) => readFileSync(join(root, relative), 'utf8');

let passed = 0;
const failures = [];
function check(name, condition, detail) {
  if (condition) { passed += 1; return; }
  failures.push({ name, detail });
}

// --- load the shipped module -------------------------------------------------
const source = read('client.js');
let factory = null;
const loader = {
  load(options) {
    if (options.id !== 'dsh-protein-workbench') throw new Error('unexpected id ' + options.id);
    factory = options.factory;
  },
};
globalThis.window = { __ModuleLoader__: loader };
globalThis.__PROTEIN_WORKBENCH_TEST__ = {};
// eslint-disable-next-line no-new-func
new Function('window', source)(globalThis.window);
check('module registers one factory', typeof factory === 'function');
const plugin = factory((name) => {
  if (name === 'react') return { createElement() {}, Fragment: Symbol('f') };
  throw new Error('unexpected module ' + name);
});
const hook = globalThis.__PROTEIN_WORKBENCH_TEST__;

check('module has no bare imports', !/(^|\n)\s*import\s[^\n]*\bfrom\b/.test(source));
check('module only requires react', (source.match(/require\('([^']+)'\)/g) || []).every((hit) => hit === "require('react')"));
check('module is a single file', statSync(join(root, 'client.js')).size > 0);
check('module stays under 1.5 MiB', statSync(join(root, 'client.js')).size < 1.5 * 1024 * 1024,
  (statSync(join(root, 'client.js')).size / 1024).toFixed(0) + ' KiB');
check('module exposes apply', typeof plugin.apply === 'function');
check('module declares its services', plugin.inject.join(',') === 'slots,locale');

// --- embedded structures -----------------------------------------------------
const structures = hook.structures;
check('six structures embedded', structures.length === 6, structures.length);
check('structures keep their order',
  structures.map((entry) => entry.id).join(',') === '1CRN,1UBQ,4HHB,6LU7,1YCR,1BMF',
  structures.map((entry) => entry.id).join(','));
check('every structure is gzip+base64', structures.every((entry) => /^[A-Za-z0-9+/=]+$/.test(entry.gz)));

function inflate(entry) {
  const bytes = Buffer.from(entry.gz, 'base64');
  check(entry.id + ' uses the gzip magic bytes', bytes[0] === 0x1f && bytes[1] === 0x8b, bytes.slice(0, 2).toString('hex'));
  return gunzipSync(bytes).toString('utf8');
}

const expected = {
  '1CRN': { title: 'WATER STRUCTURE', chains: 1, residues: 46, atoms: 327, ligands: 0, waters: 0, resolution: 1.5 },
  '1UBQ': { title: 'STRUCTURE OF UBIQUITIN', chains: 1, residues: 76, atoms: 660, ligands: 0, waters: 58, resolution: 1.8 },
  '4HHB': { title: 'THE CRYSTAL STRUCTURE OF HUMAN DEOXYHAEMOGLOBIN', chains: 4, residues: 574, atoms: 4779, ligands: 6, waters: 221, resolution: 1.74 },
  '6LU7': { title: 'THE CRYSTAL STRUCTURE OF COVID-19 MAIN PROTEASE', chains: 1, residues: 306, atoms: 2500, ligands: 6, waters: 84, resolution: 2.16 },
  '1YCR': { title: 'MDM2 BOUND TO THE TRANSACTIVATION DOMAIN OF P53', chains: 2, residues: 98, atoms: 818, ligands: 0, waters: 0, resolution: 2.6 },
  '1BMF': { title: 'BOVINE MITOCHONDRIAL F1-ATPASE', chains: 7, residues: 2987, atoms: 23481, ligands: 10, waters: 603, resolution: 2.85 },
};

for (const entry of structures) {
  const text = inflate(entry);
  check(entry.id + ' is PDB text', text.startsWith('HEADER'));
  const model = parsePdb(text);
  const want = expected[entry.id];
  check(entry.id + ' parses', model.atoms.length > 0);
  check(entry.id + ' title', model.title.startsWith(want.title), model.title.slice(0, 60));
  check(entry.id + ' chains', model.counts.chains === want.chains, model.counts.chains);
  check(entry.id + ' residues', model.counts.residues === want.residues, model.counts.residues);
  check(entry.id + ' atoms', model.counts.atoms === want.atoms, model.counts.atoms);
  check(entry.id + ' ligands', model.counts.ligands === want.ligands, model.counts.ligands);
  check(entry.id + ' resolution', Math.abs(model.resolution - want.resolution) < 1e-9, model.resolution);
  check(entry.id + ' keeps its crystallographic waters', model.counts.waters === want.waters, model.counts.waters);
  check(entry.id + ' manifest matches the file',
    entry.chains === model.counts.chains && entry.residues === model.counts.residues && entry.atoms === model.counts.atoms);
  check(entry.id + ' has a localized name',
    Boolean(entry.name && entry.name.en && entry.name.zh), JSON.stringify(entry.name));
  check(entry.id + ' has a localized note', Boolean(entry.note && entry.note.en && entry.note.zh));
  check(entry.id + ' names its method', entry.method === 'X-RAY DIFFRACTION', entry.method);
  check(entry.id + ' names its deposition date', /^\d{2}-[A-Z]{3}-\d{2}$/.test(entry.deposited), entry.deposited);
}

// The browser path inflates through DecompressionStream; verify that exact API
// still produces the same text this test just checked.
const first = structures[0];
const browserText = await new Response(
  new Blob([Buffer.from(first.gz, 'base64')]).stream().pipeThrough(new DecompressionStream('gzip')),
).text();
check('DecompressionStream path matches zlib', browserText === gunzipSync(Buffer.from(first.gz, 'base64')).toString('utf8'));
check('decoded text parses again', parsePdb(browserText).counts.residues === 46);

// --- dictionaries ------------------------------------------------------------
const dictionary = hook.dictionary;
check('both locales ship', Boolean(dictionary.zh && dictionary.en));
const usedKeys = new Set([...source.matchAll(/\bt\('([a-zA-Z0-9_]+)'/g)].map((match) => match[1]));
const missing = [...usedKeys].filter((key) => dictionary.en[key] === undefined || dictionary.zh[key] === undefined);
check('every used label exists in both locales', missing.length === 0, missing.join(','));
check('no dictionary entry is empty', Object.values(dictionary).every((dict) =>
  Object.values(dict).every((value) => typeof value === 'string' && value.length > 0)));
check('English dictionary is sentence case for buttons',
  dictionary.en.importButton === 'Import PDB file' && dictionary.en.copySummary === 'Copy summary',
  dictionary.en.importButton + ' / ' + dictionary.en.copySummary);

// --- package manifest --------------------------------------------------------
const manifest = JSON.parse(read('package.json'));
check('package name', manifest.name === 'dsh-protein-workbench', manifest.name);
check('bundle patch declared', manifest.dsh && manifest.dsh.bundle && manifest.dsh.bundle.patch === './cordis.patch.yml');
check('client half declared', manifest.dsh.client.platform === 'web' && manifest.dsh.client.immediately === true);
check('client export', manifest.exports['./client'] === './client.js');
check('locale export', manifest.exports['./locale/*.json'] === './locale/*.json');
check('icon export', manifest.exports['./icon'] === './icon.svg');
check('files list ships the runtime', ['index.js', 'client.js', 'cordis.patch.yml', 'locale/*.json', 'docs', 'icon.svg']
  .every((entry) => manifest.files.includes(entry)), manifest.files.join(','));

const patch = read('cordis.patch.yml');
check('patch inserts one row', /- id: protein-workbench/.test(patch) && /name: dsh-protein-workbench/.test(patch));

// --- display metadata --------------------------------------------------------
for (const locale of ['zh', 'en']) {
  const meta = JSON.parse(read('locale/' + locale + '.json')).meta;
  check(locale + ' meta title', typeof meta.title === 'string' && meta.title.length > 2, meta.title);
  check(locale + ' meta description explains usage',
    /Protein workbench|蛋白质工作台/.test(meta.description) && meta.description.length > 160,
    meta.description.length);
  check(locale + ' detail document declared', typeof meta.detail === 'string' && meta.detail.endsWith('.md'), meta.detail);
  check(locale + ' detail document exists', existsSync(join(root, meta.detail)), meta.detail);
  const detail = read(meta.detail);
  const images = detail.split('\n').filter((line) => line.trim().startsWith('!['));
  check(locale + ' detail is one image line', images.length === 1 && detail.trim() === images[0], detail.trim());
  check(locale + ' detail image exists', existsSync(join(root, dirname(meta.detail), 'preview.svg')));
  check(locale + ' detail alt text', /!\[[^\]]{10,}\]\(preview\.svg\)/.test(detail), detail.trim().slice(0, 40));
}

const icon = read('icon.svg');
check('icon is svg', icon.startsWith('<svg') && icon.includes('viewBox'));
check('icon within the size limit', Buffer.byteLength(icon) < 256 * 1024, Buffer.byteLength(icon));
const preview = read('docs/preview.svg');
check('preview declares its size', /width="640" height="300"/.test(preview));
check('preview has no text or scripts', !/<text|<script|<foreignObject/.test(preview));

// --- report ------------------------------------------------------------------
if (failures.length) {
  for (const failure of failures) {
    console.error('FAIL ' + failure.name + (failure.detail !== undefined ? ' — ' + failure.detail : ''));
  }
  console.error(`${passed} passed, ${failures.length} failed`);
  process.exit(1);
}
console.log(`artifact: ${passed} checks passed`);
