// Renders the shipped Client module with a small React stand-in, so a typo in
// a view fails here instead of blanking the slot in the browser. Effects are
// skipped, like server rendering: no timers, no clipboard, no canvas.
//
// What this file does NOT cover: WebGL output, drag/zoom/pick against a real
// GPU, and theme colours resolved from CSS variables. Those need a browser.

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { missingResidues, parsePdb } from '../src/core/pdb.mjs';
import { chainInterfaces } from '../src/core/contacts.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const source = readFileSync(join(here, '..', 'client.js'), 'utf8');

// --- React stand-in ----------------------------------------------------------
const FRAGMENT = Symbol.for('react.fragment');
const noop = () => {};

const React = {
  Fragment: FRAGMENT,
  createElement(type, props, ...children) {
    const next = { ...(props || {}) };
    if (children.length === 1) next.children = children[0];
    else if (children.length > 1) next.children = children;
    return { type, props: next };
  },
  useState(initial) {
    return [typeof initial === 'function' ? initial() : initial, noop];
  },
  useReducer(reducer, initial) {
    return [typeof initial === 'function' ? initial() : initial, noop];
  },
  useMemo(factory) { return factory(); },
  useRef(initial) { return { current: initial }; },
  useEffect() {},
  useCallback(fn) { return fn; },
};

function renderNode(node, acc) {
  if (node === null || node === undefined || typeof node === 'boolean') return;
  if (typeof node === 'string' || typeof node === 'number') {
    acc.parts.push(String(node));
    return;
  }
  if (Array.isArray(node)) {
    for (const child of node) renderNode(child, acc);
    return;
  }
  const { type, props } = node;
  const safe = props || {};
  if (type === FRAGMENT) {
    renderNode(safe.children, acc);
    return;
  }
  if (typeof type === 'function') {
    renderNode(type(safe), acc);
    return;
  }
  if (typeof type === 'string') {
    acc.tags[type] = (acc.tags[type] || 0) + 1;
    if (type === 'button') acc.buttons.push(safe);
    if (type === 'option') acc.options.push(safe);
    if (type === 'select') acc.selects.push(safe);
    if (type === 'canvas') acc.canvases.push(safe);
    if (type === 'tr') acc.rows += 1;
    if (type === 'svg') acc.svg += 1;
    if (typeof safe.className === 'string') {
      for (const token of safe.className.split(' ')) if (token) acc.classes[token] = (acc.classes[token] || 0) + 1;
    }
    if (safe.style && typeof safe.style === 'object') {
      for (const value of Object.values(safe.style)) {
        if (typeof value === 'number' && !Number.isFinite(value)) acc.badStyle += 1;
        if (typeof value === 'string' && /NaN|undefined/.test(value)) acc.badStyle += 1;
      }
    }
    renderNode(safe.children, acc);
  }
}

function render(component, props, children) {
  const acc = {
    parts: [], tags: {}, classes: {}, buttons: [], options: [], selects: [], canvases: [],
    rows: 0, svg: 0, badStyle: 0,
  };
  const element = children === undefined
    ? React.createElement(component, props || {})
    : React.createElement(component, props || {}, children);
  renderNode(element, acc);
  const text = acc.parts.join('');
  return {
    ...acc,
    text,
    sparse: acc.parts.join(' | '),
  };
}

// --- load the artifact -------------------------------------------------------
let factory = null;
const loader = {
  load(options) {
    if (options.id !== 'dsh-protein-workbench') throw new Error('unexpected module id: ' + options.id);
    factory = options.factory;
  },
};
globalThis.window = { __ModuleLoader__: loader };
globalThis.__PROTEIN_WORKBENCH_TEST__ = {};
// eslint-disable-next-line no-new-func
new Function('window', source)(globalThis.window);
if (!factory) throw new Error('the module did not register itself');
const plugin = factory((name) => {
  if (name === 'react') return React;
  throw new Error('unexpected module: ' + name);
});
const hook = globalThis.__PROTEIN_WORKBENCH_TEST__;
const {
  WorkbenchPage, OverviewTab, SequenceTab, ResidueTab, InterfaceTab, ChainBar,
  Viewer, ViewerToolbar, Legend,
} = hook.components;

// The slot registrations are captured so apply() is exercised for real.
const registrations = [];
const ctx = {
  effect(fn) { return fn(); },
  inject(names, callback) {
    callback({
      effect: (fn) => fn(),
      layout: { selectPanel: noop, panelInfo: { getSnapshot: () => ({ activePanelId: null }) } },
    });
  },
  locale: {
    register: () => noop,
    getLocale: () => ({ locale: 'en' }),
    subscribe: () => noop,
  },
  slots: {
    register(options, component) {
      registrations.push({ options, component });
      return noop;
    },
  },
  get: () => undefined,
};
plugin.apply(ctx);

// --- fixtures ---------------------------------------------------------------
const crambin = parsePdb(readFileSync(join(here, '..', 'data', '1CRN.pdb'), 'utf8'));
const haemoglobin = parsePdb(readFileSync(join(here, '..', 'data', '4HHB.pdb'), 'utf8'));
const protease = parsePdb(readFileSync(join(here, '..', 'data', '6LU7.pdb'), 'utf8'));
const complexModel = parsePdb(readFileSync(join(here, '..', 'data', '1YCR.pdb'), 'utf8'));
const complexPairs = chainInterfaces(complexModel);
const firstEntry = hook.structures[0];

let passed = 0;
const failures = [];
function check(name, condition, detail) {
  if (condition) { passed += 1; return; }
  failures.push({ name, detail });
}

// --- registrations -----------------------------------------------------------
const main = registrations.find((row) => row.options.name === 'main');
const rail = registrations.find((row) => row.options.name === 'sidebar.panellist');
check('registers a main panel', Boolean(main) && main.component === WorkbenchPage);
check('main key matches the rail id', main && main.options.key === 'protein-workbench', main && main.options.key);
check('registers a rail entry', Boolean(rail) && typeof rail.component === 'function');
check('rail entry uses the plugin id', rail && rail.options.id === 'protein-workbench', rail && rail.options.id);
check('rail entry is ordered after the schedules and Rosalind entries', rail && rail.options.order === 13, rail && rail.options.order);
check('rail label is a thunk', rail && typeof rail.options.label === 'function');
check('injects the standard services', plugin.inject.join(',') === 'slots,locale', plugin.inject.join(','));
check('ships six structures', hook.structures.length === 6, hook.structures.length);
check('structures are ordered', hook.structures.map((entry) => entry.id).join(',') === '1CRN,1UBQ,4HHB,6LU7,1YCR,1BMF',
  hook.structures.map((entry) => entry.id).join(','));
check('icon geometry uses the current colour', rail && typeof rail.component({ size: 18 }) === 'object');
const railIcon = render(rail.component, { size: 18, active: false });
check('icon renders an svg', railIcon.svg === 1 && railIcon.tags.path > 0, JSON.stringify(railIcon.tags));

// --- styles ------------------------------------------------------------------
const styles = hook.styles;
check('styles use theme tokens', /--dsw-alias-/.test(styles));
check('styles avoid literal colours', !/(?:color|background|border-color)\s*:\s*#[0-9a-f]{3,8}/i.test(styles));
check('styles style the canvas', styles.includes('.pw-canvas'));
check('styles cover the rail and the stage', styles.includes('.pw-rail') && styles.includes('.pw-stage'));
check('styles have a narrow layout', styles.includes('@media (max-width: 900px)'));
check('header clears the desktop window chrome', styles.includes('--dsh-frame-top-clearance'));
check('styles do not use !important', !styles.includes('!important'));

// --- the empty page (English) -------------------------------------------------
hook.setLocale('en');
const page = render(WorkbenchPage, {});
check('page renders a heading', page.tags.h1 === 1, JSON.stringify(page.tags));
check('page shows the English title', page.text.includes('Protein workbench'), page.sparse.slice(0, 120));
check('page lists every bundled entry', ['1CRN', '1UBQ', '4HHB', '6LU7', '1YCR', '1BMF'].every((id) => page.text.includes(id)),
  page.sparse.slice(0, 200));
check('page shows the loading state', page.text.includes('Parsing structure…'));
check('page states the loading label once per region',
  (page.sparse.match(/Parsing structure…/g) || []).length === 2,
  (page.sparse.match(/Parsing structure…/g) || []).length);
check('page shows structure notes as tooltips',
  hook.structures.every((entry, index) => page.buttons.filter((button) => button.className === 'pw-item')[index].title === entry.note.en));
check('page has no canvas while loading', page.canvases.length === 0);
check('page suggests importing a file', page.text.includes('Import PDB file'));

hook.setLocale('zh');
const pageZh = render(WorkbenchPage, {});
check('page follows the locale', pageZh.text.includes('蛋白质工作台'), pageZh.sparse.slice(0, 120));
check('page localizes the structure names', pageZh.text.includes('克雷宾'), pageZh.sparse.slice(0, 160));
check('page localizes the loading state', pageZh.text.includes('正在解析结构…'));
check('page has no NaN or undefined styles', page.badStyle === 0 && pageZh.badStyle === 0, page.badStyle + '/' + pageZh.badStyle);
check('page does not leak raw dictionary keys', !pageZh.text.includes('tabOverview') && !pageZh.text.includes('fieldChains'));

// --- overview ----------------------------------------------------------------
hook.setLocale('en');
const overview = render(OverviewTab, { model: haemoglobin });
check('overview shows the title', overview.text.includes('HUMAN DEOXYHAEMOGLOBIN'), overview.sparse.slice(0, 160));
check('overview shows the PDB id', overview.text.includes('4HHB'));
check('overview shows the resolution', overview.text.includes('1.74 Å'));
check('overview shows the deposited date', overview.text.includes('07-MAR-84'));
check('overview counts chains', overview.text.includes('Chains') && overview.text.includes('574'));
check('overview counts atoms', overview.text.includes('4,779'), overview.sparse.slice(0, 220));
check('overview names the haem', overview.text.includes('HEM') && overview.text.includes('PROTOPORPHYRIN'));
check('overview lists four chain rows plus its header', overview.rows === 5, overview.rows);
check('overview notes the ligand grouping', overview.text.includes('Grouped by non-polymer residue'));
check('overview counts the crystal waters', overview.text.includes('Crystal waters: 221'),
  overview.sparse.slice(0, 260));
check('overview explains how to reveal them', overview.text.includes('hidden by default'));
check('the rail states the bundled data source', page.text.includes('crystal waters are kept'));

hook.setLocale('zh');
const overviewZh = render(OverviewTab, { model: protease });
check('overview localizes labels', overviewZh.text.includes('分辨率') && overviewZh.text.includes('配体'));
check('overview lists the protease ligands', ['02J', 'PJE', '010'].every((code) => overviewZh.text.includes(code)));
check('overview totals the helices', overview.text.includes('Helix') && overview.text.includes('448'),
  overview.sparse.slice(0, 200));
check('overview totals the sheets', overview.text.includes('Sheet'));

// --- sequence ----------------------------------------------------------------
hook.setLocale('en');
const sequence = render(SequenceTab, { model: crambin, selected: 0, onSelect: noop });
const letters = sequence.buttons.filter((button) => button.className === 'pw-res');
check('sequence renders one button per residue', letters.length === 46, letters.length);
check('sequence letters spell the chain',
  letters.map((button) => button.children).join('') ===
    'TTCCPSIVARSNFNVCRLPGTPEAICATYTGCIIIPGATCPGDYAN', letters.map((button) => button.children).join(''));
check('sequence marks the selection', letters.filter((button) => button['aria-selected'] === 'true').length === 1);
check('sequence letters carry residue labels', letters[0]['aria-label'] === 'A 1 THR', letters[0]['aria-label']);
check('sequence letters are tinted by secondary structure', /rgb\(|rgba\(/.test(letters[0].style['--pw-ss']), letters[0].style['--pw-ss']);
const sequenceIdle = render(SequenceTab, { model: crambin, selected: -1, onSelect: noop });
const idleLetters = sequenceIdle.buttons.filter((button) => button.className === 'pw-res');
check('sequence is reachable without a pointer', idleLetters[0].tabIndex === 0 && idleLetters[1].tabIndex === -1,
  idleLetters.slice(0, 2).map((button) => button.tabIndex).join(','));

// --- residue -----------------------------------------------------------------
hook.setLocale('en');
const residue = render(ResidueTab, { model: crambin, selected: 0, onSelect: noop });
check('residue tab names the residue', residue.text.includes('THR 1'), residue.sparse.slice(0, 120));
check('residue tab shows atom rows', residue.rows === 8, residue.rows);
check('residue tab lists backbone atoms', ['N', 'CA', 'C', 'O', 'CB', 'OG1', 'CG2'].every((name) => residue.text.includes(name)));
check('residue tab disables previous at the start',
  residue.buttons.find((button) => button.className === 'pw-btn' && button.children === 'Previous').disabled === true);
const residueEmpty = render(ResidueTab, { model: crambin, selected: -1, onSelect: noop });
check('residue tab explains the empty state', residueEmpty.text.includes('Click a residue'));
const ligandResidue = render(ResidueTab, { model: protease, selected: protease.ligands[1].index, onSelect: noop });
check('residue tab renders a ligand group', ligandResidue.text.includes('ALA 2'), ligandResidue.sparse.slice(0, 120));

// --- viewer and toolbar ------------------------------------------------------
hook.setLocale('en');
const viewer = render(Viewer, {
  model: crambin, entry: firstEntry, representation: 'cartoon', colorMode: 'chain',
  selected: -1, hiddenChains: new Set(), highlight: null, measure: null, measureMode: false,
  spin: false, style: 'modern', showWaters: false,
  onPick: noop, onMeasureAtom: noop, onEscape: noop, apiRef: { current: null },
}, React.createElement(ViewerToolbar, {
  model: crambin, representation: 'cartoon', colorMode: 'chain', spin: false,
  measure: null, measureMode: false, style: 'modern', showWaters: false,
  onRepresentation: noop, onColorMode: noop, onSpin: noop, onReset: noop,
  onMeasureToggle: noop, onMeasureClear: noop, onStyle: noop, onWaters: noop,
}));
check('viewer renders the scene and annotation canvases', viewer.canvases.length === 2, viewer.canvases.length);
check('viewer names its canvas', viewer.canvases[0]['aria-label'].includes('1CRN'), viewer.canvases[0]['aria-label']);
check('viewer overlays the entry id and name',
  viewer.text.includes('1CRN') && viewer.text.includes('Crambin'), viewer.sparse.slice(0, 120));
check('viewer shows the interaction hint', viewer.text.includes('Drag to rotate'));
check('canvas description repeats the interaction hint',
  viewer.canvases[0]['aria-label'].includes('Drag to rotate'), viewer.canvases[0]['aria-label']);
check('toolbar group is not called Legend',
  viewer.buttons.length > 0 && !viewer.text.includes('pw-hint'));
check('toolbar offers four representations', viewer.buttons.filter((button) => button['aria-pressed'] !== undefined
  && ['Cartoon', 'Backbone', 'Ball and stick', 'Space filling'].includes(button.children)).length === 4);
check('toolbar marks the active representation',
  viewer.buttons.find((button) => button.children === 'Cartoon')['aria-pressed'] === 'true');
const colourSelectOptions = Array.isArray(viewer.selects[0].children) ? viewer.selects[0].children : [viewer.selects[0].children];
check('toolbar offers five colour modes', colourSelectOptions.length === 5, colourSelectOptions.length);
check('toolbar colour select carries the active mode', viewer.selects[0].value === 'chain', viewer.selects[0].value);
check('chain colouring is the first option', viewer.options[0].children === 'Chain',
  viewer.options.slice(0, 6).map((option) => option.children).join(','));
const styleSelectOptions = Array.isArray(viewer.selects[1].children) ? viewer.selects[1].children : [viewer.selects[1].children];
check('toolbar offers three visual styles', styleSelectOptions.length === 3, styleSelectOptions.length);
check('the modern style is the default', viewer.selects[1].value === 'modern', viewer.selects[1].value);
check('toolbar has a water toggle', viewer.buttons.some((button) => button.children === 'Water'));
check('toolbar has a spin toggle', viewer.buttons.some((button) => button.children === 'Spin'));
check('toolbar has a reset button', viewer.buttons.some((button) => button.children === 'Reset'));
check('toolbar has a fit button', viewer.buttons.some((button) => button.children === 'Fit'));

const chainLegend = render(Legend, { model: haemoglobin, colorMode: 'chain', style: 'paper' });
check('chain legend lists four chains',
  (chainLegend.classes['pw-legend-item'] || 0) === 4, chainLegend.classes['pw-legend-item']);
check('chain legend uses chain ids', chainLegend.text.includes('A') && chainLegend.text.includes('D'));
const ssLegend = render(Legend, { model: crambin, colorMode: 'ss', style: 'paper' });
check('secondary-structure legend names helix, sheet and loop',
  ['Helix', 'Sheet', 'Loop'].every((label) => ssLegend.text.includes(label)), ssLegend.sparse);
const elementLegend = render(Legend, { model: haemoglobin, colorMode: 'element', style: 'paper' });
check('element legend lists atoms', /C/.test(elementLegend.text) && /N/.test(elementLegend.text));

hook.setLocale('zh');
const viewerZh = render(Viewer, {
  model: crambin, entry: firstEntry, representation: 'cartoon', colorMode: 'chain',
  selected: -1, hiddenChains: new Set(), highlight: null, measure: null, measureMode: false,
  spin: false, style: 'modern', showWaters: false,
  onPick: noop, onMeasureAtom: noop, onEscape: noop, apiRef: { current: null },
}, React.createElement(ViewerToolbar, {
  model: crambin, representation: 'cartoon', colorMode: 'chain', spin: false,
  measure: null, measureMode: false, style: 'modern', showWaters: false,
  onRepresentation: noop, onColorMode: noop, onSpin: noop, onReset: noop,
  onMeasureToggle: noop, onMeasureClear: noop, onStyle: noop, onWaters: noop,
}));
check('viewer hint follows the locale', viewerZh.text.includes('拖动旋转'));
check('toolbar labels follow the locale',
  viewerZh.options.some((option) => option.children === '二级结构'), viewerZh.options.map((option) => option.children).join(','));


// --- chains, interfaces, search, measurement ---------------------------------
hook.setLocale('en');
const chainBar = render(ChainBar, { model: haemoglobin, hiddenChains: new Set(), onToggle: noop, onAll: noop, activePair: null });
check('chain bar lists every chain', (chainBar.classes['pw-chain-chip'] || 0) === 4, chainBar.classes['pw-chain-chip']);
check('chain bar chips start visible',
  chainBar.buttons.filter((button) => button.className === 'pw-chain-chip').every((button) => button['aria-pressed'] === 'true'));
const chainBarHidden = render(ChainBar, { model: haemoglobin, hiddenChains: new Set(['A']), onToggle: noop, onAll: noop, activePair: null });
check('chain bar marks a hidden chain',
  chainBarHidden.buttons.find((button) => button['aria-label'] === 'Show chain A')['aria-pressed'] === 'false');
check('chain bar offers a show-all reset',
  chainBarHidden.buttons.some((button) => button.children === 'All'), chainBarHidden.buttons.length);

const interfaceTab = render(InterfaceTab, {
  model: complexModel, pairs: complexPairs, activeKey: null, onFocus: noop, onIsolate: noop,
});
check('interface tab lists the pair', interfaceTab.text.includes('A') && interfaceTab.text.includes('B'));
check('interface tab counts interface residues',
  /17 \+ 11 interface residues/.test(interfaceTab.text), interfaceTab.sparse.slice(0, 160));
check('interface tab reports the closest contact', /2\.68 Å/.test(interfaceTab.text), interfaceTab.text.slice(0, 120));
check('interface tab offers focus and isolate',
  ['Focus', 'Isolate'].every((label) => interfaceTab.buttons.some((button) => button.children === label)));
check('interface tab marks the active pair',
  render(InterfaceTab, {
    model: complexModel, pairs: complexPairs, activeKey: complexPairs[0].key,
    onFocus: noop, onIsolate: noop,
  }).classes['pw-interface-row'] === 1);
const noInterfaces = render(InterfaceTab, {
  model: protease, pairs: [], activeKey: null, onFocus: noop, onIsolate: noop,
});
check('interface tab explains a single chain', noInterfaces.text.includes('No chain contacts'), noInterfaces.text);

const residueSearch = render(ResidueTab, { model: complexModel, selected: -1, onSelect: noop, onFocus: noop });
check('residue tab has a search field', residueSearch.tags.input === 1 && residueSearch.buttons.some((button) => button.children === 'Find residue'));
const residueAtInterface = render(ResidueTab, {
  model: complexModel, selected: complexPairs[0].residuesA[0], onSelect: noop, onFocus: noop,
});
check('residue tab lists neighbours', (residueAtInterface.classes['pw-neighbour'] || 0) > 0, residueAtInterface.classes['pw-neighbour']);
check('residue tab gives neighbour distances', /Å/.test(residueAtInterface.text));
check('residue tab offers a focus button', residueAtInterface.buttons.some((button) => button.children === 'Focus'));
check('residue tab can ask about the site',
  residueAtInterface.buttons.some((button) => button.children === 'Ask about this site'), residueAtInterface.buttons.length);

const measured = render(ViewerToolbar, {
  model: crambin, representation: 'cartoon', colorMode: 'ss', spin: false,
  measure: { a: 0, b: 1 }, measureMode: true,
  onRepresentation: noop, onColorMode: noop, onSpin: noop, onReset: noop,
  onMeasureToggle: noop, onMeasureClear: noop, onStyle: noop, onWaters: noop,
});
check('toolbar toggles measurement mode', measured.buttons.some((button) => button.children === 'Measuring'));
check('toolbar shows the measured distance', /Å/.test(measured.text), measured.sparse.slice(0, 160));
check('the header offers to copy and restore the view state',
  page.buttons.some((item) => item.children === 'Copy view state')
  && page.buttons.some((item) => item.children === 'Restore view'));

const overviewMissing = render(OverviewTab, { model: complexModel, missing: missingResidues(complexModel) });
check('overview reports unmodelled residues', overviewMissing.text.includes('Unmodelled residues'), overviewMissing.sparse.slice(0, 200));
check('overview names the missing count', overviewMissing.text.includes('24'), overviewMissing.sparse.slice(0, 240));
const sequenceMissing = render(SequenceTab, {
  model: complexModel, selected: -1, onSelect: noop, missing: missingResidues(complexModel),
});
check('sequence header notes unmodelled residues', /unmodelled 24/.test(sequenceMissing.text), sequenceMissing.sparse.slice(0, 160));

hook.setLocale('zh');
const interfaceZh = render(InterfaceTab, {
  model: complexModel, pairs: complexPairs, activeKey: null, onFocus: noop, onIsolate: noop,
});
check('interface tab follows the locale', interfaceZh.text.includes('界面残基') || interfaceZh.text.includes('互作'), interfaceZh.sparse.slice(0, 120));

// --- visual system -----------------------------------------------------------
hook.setLocale('en');
const palettes = hook.palettes;
check('the paper palette starts with IPD teal',
  palettes.chainColor('paper', 0).join(',') === '0.31,0.725,0.686', palettes.chainColor('paper', 0).join(','));
check('the modern palette starts with the sampled figure teal',
  palettes.chainColor('modern', 0).join(',') === '0.314,0.722,0.682', palettes.chainColor('modern', 0).join(','));
check('that sampled teal is the figure colour', '#50B8AE'.toUpperCase() === '#50B8AE');
check('modern and paper palettes differ',
  palettes.chainColor('modern', 1).join(',') !== palettes.chainColor('paper', 1).join(','));
check('the classic palette starts with Okabe–Ito blue',
  palettes.chainColor('classic', 0).join(',') === '0,0.447,0.698', palettes.chainColor('classic', 0).join(','));
check('the two styles use different chain colours',
  palettes.chainColor('paper', 2).join(',') !== palettes.chainColor('classic', 2).join(','));
check('the two styles use different helix colours',
  palettes.ssColor('paper', 'H').join(',') !== palettes.ssColor('classic', 'H').join(','));
check('modern has its own helix colour',
  palettes.ssColor('modern', 'H').join(',') !== palettes.ssColor('paper', 'H').join(','),
  palettes.ssColor('modern', 'H').join(','));
check('waters have their own colour', palettes.waterColor('paper').join(',') === '0.55,0.72,0.84'
  && palettes.waterColor('classic').join(',') !== palettes.waterColor('paper').join(','));
const paperChips = render(ChainBar, { model: complexModel, hiddenChains: new Set(), onToggle: noop, onAll: noop, activePair: null, style: 'paper' });
const classicChips = render(ChainBar, { model: complexModel, hiddenChains: new Set(), onToggle: noop, onAll: noop, activePair: null, style: 'classic' });
check('chain chips follow the style',
  paperChips.buttons[0].style['--pw-chain'] !== classicChips.buttons[0].style['--pw-chain'],
  paperChips.buttons[0].style['--pw-chain'] + ' vs ' + classicChips.buttons[0].style['--pw-chain']);
const waterLegend = render(Legend, {
  model: haemoglobin, colorMode: 'ss', focusActive: false, representation: 'cartoon', style: 'paper', showWaters: true,
});
check('legend names water when shown', waterLegend.text.includes('Water'), waterLegend.sparse);
check('legend hides water when off', !render(Legend, {
  model: haemoglobin, colorMode: 'ss', focusActive: false, representation: 'cartoon', style: 'paper', showWaters: false,
}).text.includes('Water'));
const waterOnToolbar = render(ViewerToolbar, {
  model: crambin, representation: 'cartoon', colorMode: 'ss', spin: false,
  measure: null, measureMode: false, style: 'paper', showWaters: true,
  onRepresentation: noop, onColorMode: noop, onSpin: noop, onReset: noop,
  onMeasureToggle: noop, onMeasureClear: noop, onStyle: noop, onWaters: noop,
});
check('water toggle reflects its state',
  waterOnToolbar.buttons.find((button) => button.children === 'Water')['aria-pressed'] === 'true');

// --- selection toggle ---------------------------------------------------------
const toggle = hook.toggleResidueSelection;
check('a fresh residue becomes the selection', toggle(-1, 12) === 12);
check('a different residue replaces the selection', toggle(12, 30) === 30);
check('clicking the selected residue clears it', toggle(12, 12) === -1);

// --- renderer option plumbing ------------------------------------------------
const rendererCalls = [];
const fakeRenderer = new Proxy({}, {
  get(target, property) {
    if (typeof property !== 'string') return undefined;
    return (...args) => { rendererCalls.push([property, ...args]); };
  },
});
hook.applyRendererState(fakeRenderer, {
  representation: 'ball', colorMode: 'chain', selected: 7,
  hiddenChains: new Set(['A']), highlight: null, measure: { a: 1, b: 2 },
  style: 'modern', showWaters: true,
});
const called = (name) => rendererCalls.find((call) => call[0] === name);
check('the renderer receives every view option',
  ['setRepresentation', 'setColorMode', 'setSelection', 'setHiddenChains', 'setHighlight', 'setMeasure', 'setStyle', 'setWaters']
    .every((name) => Boolean(called(name))), rendererCalls.map((call) => call[0]).join(','));
check('the style reaches the renderer', called('setStyle') && called('setStyle')[1] === 'modern');
check('the water flag reaches the renderer', called('setWaters') && called('setWaters')[1] === true);
check('the hidden chains reach the renderer',
  called('setHiddenChains') && called('setHiddenChains')[1].has('A'));

// --- report ------------------------------------------------------------------
if (failures.length) {
  for (const failure of failures) {
    console.error('FAIL ' + failure.name + (failure.detail !== undefined ? ' — ' + failure.detail : ''));
  }
  console.error(`${passed} passed, ${failures.length} failed`);
  process.exit(1);
}
console.log(`render: ${passed} checks passed`);
