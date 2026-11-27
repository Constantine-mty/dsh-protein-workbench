// The panel itself: rail of structures, the 3D stage, the interaction tools and
// the information tabs.

const PANEL_ID = 'protein-workbench';
const STORE_PREFIX = 'dsh-protein-workbench:view4:';
const SETTINGS_KEY = 'dsh-protein-workbench:settings2';
const INTERFACE_CUTOFF = 4.0;

const REPRESENTATIONS = ['cartoon', 'trace', 'ball', 'spacefill'];
const COLOR_MODES = ['chain', 'ss', 'element', 'index', 'b'];
const REPRESENTATION_LABELS = {
  cartoon: 'reprCartoon', trace: 'reprTrace', ball: 'reprBall', spacefill: 'reprSpace',
};
const COLOR_LABELS = {
  ss: 'colorSS', chain: 'colorChain', element: 'colorElement', index: 'colorIndex', b: 'colorB',
};

let localCounter = 0;

/** Pick the active language out of a `{ zh, en }` data label. */
/** Clicking the selected residue again clears it; anything else selects. */
function toggleResidueSelection(current, picked) {
  return current === picked ? -1 : picked;
}

function localized(value) {
  if (!value) return '';
  if (typeof value === 'string') return value;
  return value[localeId] || value.en || '';
}

function formatResolution(value) {
  return Number.isFinite(value) ? value.toFixed(2) + ' Å' : '—';
}

function readViewState(key) {
  try {
    const raw = window.localStorage.getItem(STORE_PREFIX + key);
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch (error) {
    return null;
  }
}

function writeViewState(key, value) {
  try {
    window.localStorage.setItem(STORE_PREFIX + key, JSON.stringify(value));
  } catch (error) {
    /* a full or disabled store only costs the restore */
  }
}

function readSettings() {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(SETTINGS_KEY) || '{}');
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (error) {
    return {};
  }
}

function writeSettings(value) {
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(value));
  } catch (error) {
    /* a disabled store only costs the preference */
  }
}

function downloadImage(url, name) {
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
}

function Glyph({ size = 18 }) {
  return h('svg', {
    width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
    stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round',
    'aria-hidden': true, focusable: 'false',
  },
    h('path', { d: 'M4.5 18.5 9 7.5l4 10 6-12.5' }),
    h('path', { d: 'M6 15.4 9 15.4M10.6 10.6 13.4 10.6M15.4 5.6 18.4 5.6' }),
    h('circle', { cx: 9, cy: 7.5, r: 1.4, fill: 'currentColor', stroke: 'none' }),
    h('circle', { cx: 13, cy: 17.5, r: 1.4, fill: 'currentColor', stroke: 'none' }),
    h('circle', { cx: 19, cy: 5, r: 1.4, fill: 'currentColor', stroke: 'none' }),
  );
}

function useLocaleRevision() {
  const [, bump] = React.useReducer((value) => value + 1, 0);
  React.useEffect(() => {
    if (!localeEvents || typeof localeEvents.subscribe !== 'function') return undefined;
    return localeEvents.subscribe(() => bump());
  }, []);
  return bump;
}

const STYLES = `
  .pw-root, .pw-root *, .pw-root *::before, .pw-root *::after { box-sizing: border-box; }
  .pw-root { position: relative; display: flex; flex-direction: column; height: 100%; min-height: 0;
    color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-base);
    font-size: 13px; line-height: 1.5; }
  .pw-root :focus-visible { outline: 2px solid var(--dsw-alias-label-primary); outline-offset: 2px; }
  .pw-head { display: flex; align-items: center; gap: 12px; flex: 0 0 auto;
    padding: calc(10px + var(--dsh-frame-top-clearance, 0px)) 16px 10px; }
  .pw-head-title { display: flex; align-items: baseline; gap: 9px; min-width: 0; }
  .pw-head-title h1 { margin: 0; font-size: 18px; font-weight: 600; letter-spacing: .01em; white-space: nowrap; }
  .pw-tagline { font-size: 12px; color: var(--dsw-alias-label-secondary); white-space: nowrap; }
  .pw-head-actions { display: flex; flex-wrap: wrap; gap: 6px; margin-left: auto; justify-content: flex-end; }
  .pw-btn { font: inherit; font-size: 12px; line-height: 1; padding: 7px 10px; border-radius: 7px;
    border: 1px solid var(--dsw-alias-border-l2);
    background: var(--dsw-alias-card-fill, var(--dsw-alias-bg-layer-1));
    color: var(--dsw-alias-label-primary); cursor: pointer; white-space: nowrap; }
  .pw-btn:hover { background: var(--dsw-alias-interactive-bg-hover); }
  .pw-btn[disabled] { opacity: .45; cursor: default; }
  .pw-btn-accent { border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-brand-primary); background: transparent; }
  .pw-btn-accent:hover { background: var(--dsw-alias-interactive-bg-hover); }
  .pw-grid { flex: 1 1 auto; min-height: 0; display: grid; gap: 10px;
    grid-template-columns: 226px minmax(0, 1fr) 336px; grid-template-rows: minmax(0, 1fr);
    padding: 0 14px 14px; }
  .pw-rail, .pw-info, .pw-stage { min-height: 0; min-width: 0; }
  .pw-rail { display: flex; flex-direction: column; gap: 8px; overflow: hidden; }
  .pw-rail-head { display: flex; align-items: center; gap: 6px; padding: 2px 4px 0; }
  .pw-rail-head h2 { margin: 0; font-size: 12px; font-weight: 600; letter-spacing: .04em;
    text-transform: uppercase; color: var(--dsw-alias-label-secondary); }
  .pw-count { margin-left: auto; font-size: 11px; color: var(--dsw-alias-label-secondary);
    font-variant-numeric: tabular-nums; }
  .pw-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 2px;
    overflow: auto; min-height: 0; }
  .pw-item { display: grid; grid-template-columns: 44px minmax(0, 1fr); gap: 9px; align-items: center;
    width: 100%; padding: 7px 8px; border-radius: 8px; border: 1px solid transparent;
    background: transparent; color: inherit; text-align: left; cursor: pointer; font: inherit; }
  .pw-item:hover { background: var(--dsw-alias-interactive-bg-hover); }
  .pw-item[aria-current="true"] { background: var(--dsw-alias-interactive-bg-hover);
    border-color: var(--dsw-alias-border-l2);
    box-shadow: inset 2px 0 0 var(--dsw-alias-brand-primary); }
  .pw-item-id { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px;
    font-weight: 600; letter-spacing: .02em; text-align: center; padding: 5px 0; border-radius: 6px;
    background: var(--dsw-alias-card-fill, var(--dsw-alias-bg-layer-2)); color: var(--dsw-alias-label-secondary); }
  .pw-item[aria-current="true"] .pw-item-id { color: var(--dsw-alias-label-primary);
    box-shadow: inset 0 0 0 1px var(--dsw-alias-brand-primary); }
  .pw-item-text { min-width: 0; display: flex; flex-direction: column; gap: 1px; }
  .pw-item-name { font-size: 12.5px; font-weight: 500; white-space: nowrap; overflow: hidden;
    text-overflow: ellipsis; }
  .pw-item-meta { font-size: 10.5px; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums;
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .pw-rail-foot { margin-top: auto; display: flex; flex-direction: column; gap: 6px; padding-top: 8px;
    border-top: 1px solid var(--dsw-alias-border-l2); }
  .pw-note { margin: 0; font-size: 10.5px; line-height: 1.6; color: var(--dsw-alias-label-secondary); }
  .pw-stage { display: flex; flex-direction: column; min-height: 300px; }
  .pw-chainbar { display: flex; align-items: center; flex-wrap: wrap; gap: 5px; padding: 0 2px 6px; }
  .pw-chainbar-label { font-size: 10px; letter-spacing: .06em; text-transform: uppercase;
    color: var(--dsw-alias-label-secondary); margin-right: 2px; }
  .pw-chain-chip { display: inline-flex; align-items: center; gap: 5px; font: inherit; font-size: 11px;
    font-weight: 500; padding: 2px 8px 2px 6px; border-radius: 999px; cursor: pointer;
    border: 1px solid var(--dsw-alias-border-l2);
    background: var(--dsw-alias-card-fill, var(--dsw-alias-bg-layer-1));
    color: var(--dsw-alias-label-primary); font-variant-numeric: tabular-nums; }
  .pw-chain-chip:hover { background: var(--dsw-alias-interactive-bg-hover); }
  .pw-chain-chip[aria-pressed="false"] { opacity: .45; text-decoration: line-through; }
  .pw-chain-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--pw-chain, #888); flex: 0 0 auto;
    box-shadow: inset 0 0 0 1px var(--dsw-alias-border-l2); }
  .pw-chainbar-hint { margin-left: auto; font-size: 10.5px; color: var(--dsw-alias-label-secondary);
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
  .pw-pair-chip { margin-left: auto; display: inline-flex; align-items: center; gap: 6px; font: inherit;
    font-size: 10.5px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; padding: 3px 8px;
    border-radius: 999px; cursor: pointer; border: 1px solid var(--dsw-alias-brand-primary);
    background: transparent; color: var(--dsw-alias-brand-primary); }
  .pw-pair-chip:hover { background: var(--dsw-alias-interactive-bg-hover); }
  .pw-canvas-wrap { position: relative; flex: 1 1 auto; min-height: 0; border-radius: 10px;
    overflow: hidden; border: 1px solid var(--dsw-alias-border-l2);
    background: var(--dsw-alias-bg-document-preview, var(--dsw-alias-bg-layer-1)); }
  .pw-canvas { display: block; width: 100%; height: 100%; touch-action: none; cursor: grab; }
  .pw-canvas:active { cursor: grabbing; }
  .pw-canvas.pw-measuring { cursor: crosshair; }
  .pw-canvas.pw-hovering { cursor: pointer; }
  .pw-hover-label { position: absolute; pointer-events: none; transform: translate(12px, -28px); z-index: 3;
    padding: 4px 7px; border-radius: 6px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 10.5px; line-height: 1.2; white-space: nowrap; color: var(--dsw-alias-label-primary);
    background: var(--dsw-alias-bg-overlay, var(--dsw-alias-bg-layer-2, #171a20));
    border: 1px solid var(--dsw-alias-border-l2); }
  .pw-canvas:focus-visible { outline-offset: -3px; }
  .pw-annot { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
  .pw-overlay { position: absolute; display: flex; align-items: center; gap: 7px; padding: 5px 8px;
    border-radius: 8px; border: 1px solid var(--dsw-alias-border-l1);
    background: var(--dsw-alias-bg-overlay, var(--dsw-alias-bg-layer-2, rgba(20, 22, 28, .92)));
    background: color-mix(in srgb, var(--dsw-alias-bg-overlay, var(--dsw-alias-bg-layer-2, #171a20)) 86%, transparent);
    backdrop-filter: blur(6px); max-width: calc(100% - 16px); }
  .pw-overlay-top { top: 8px; left: 8px; flex-direction: column; align-items: flex-start; gap: 2px; }
  .pw-overlay-title { display: flex; align-items: center; gap: 7px; min-width: 0; }
  .pw-overlay-hint { font-size: 10px; color: var(--dsw-alias-label-secondary); }
  .pw-overlay-legend { margin-top: 1px; }
  .pw-id-chip { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; font-weight: 600;
    letter-spacing: .03em; }
  .pw-overlay-name { font-size: 11.5px; color: var(--dsw-alias-label-secondary); max-width: 220px;
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .pw-toolbar { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; margin-top: 6px; padding: 6px;
    border-radius: 9px; border: 1px solid var(--dsw-alias-border-l1);
    background: var(--dsw-alias-card-fill, var(--dsw-alias-bg-layer-1)); }
  .pw-seg { display: inline-flex; padding: 2px; gap: 2px; border-radius: 7px;
    background: var(--dsw-alias-interactive-bg-hover); }
  .pw-seg button { font: inherit; font-size: 11.5px; padding: 4px 8px; border: 0; border-radius: 5px;
    background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; white-space: nowrap; }
  .pw-seg button:hover { color: var(--dsw-alias-label-primary); }
  .pw-seg button[aria-pressed="true"] { background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary);
    box-shadow: 0 0 0 1px var(--dsw-alias-border-l2); }
  .pw-toggle { font: inherit; font-size: 11.5px; padding: 5px 9px; border-radius: 6px; cursor: pointer;
    border: 1px solid var(--dsw-alias-border-l2);
    background: var(--dsw-alias-card-fill, var(--dsw-alias-bg-layer-1));
    color: var(--dsw-alias-label-secondary); white-space: nowrap; }
  .pw-toggle:hover { color: var(--dsw-alias-label-primary); }
  .pw-toggle[aria-pressed="true"] { color: var(--dsw-alias-label-primary); border-color: var(--dsw-alias-brand-primary); }
  .pw-control { display: inline-flex; align-items: center; gap: 5px; font-size: 11.5px;
    color: var(--dsw-alias-label-secondary); }
  .pw-select { font: inherit; font-size: 11.5px; padding: 4px 6px; border-radius: 6px; max-width: 158px;
    border: 1px solid var(--dsw-alias-border-l2);
    background: var(--dsw-alias-card-fill, var(--dsw-alias-bg-layer-1));
    color: var(--dsw-alias-label-primary); }
  .pw-legend { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; }
  .pw-legend-item { display: inline-flex; align-items: center; gap: 4px; font-size: 10.5px;
    color: var(--dsw-alias-label-secondary); white-space: nowrap; }
  .pw-dot { width: 8px; height: 8px; border-radius: 50%; flex: 0 0 auto;
    box-shadow: inset 0 0 0 1px var(--dsw-alias-border-l2); }
  .pw-measure { display: inline-flex; align-items: center; gap: 5px; font-size: 11px;
    font-variant-numeric: tabular-nums; color: var(--dsw-alias-label-primary);
    padding: 3px 6px; border-radius: 6px; background: var(--dsw-alias-interactive-bg-hover); }
  .pw-banner { margin-top: 6px; padding: 6px 9px; border-radius: 8px;
    border: 1px solid var(--dsw-alias-border-l2); font-size: 11px;
    color: var(--dsw-alias-state-warn-primary);
    background: var(--dsw-alias-card-fill, var(--dsw-alias-bg-layer-1)); }
  .pw-state { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center;
    justify-content: center; gap: 8px; padding: 24px; text-align: center;
    background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-secondary); font-size: 12.5px; }
  .pw-state strong { color: var(--dsw-alias-label-primary); font-weight: 600; }
  .pw-info { display: flex; flex-direction: column; gap: 8px; overflow: hidden; }
  .pw-tabs { display: flex; gap: 2px; border-bottom: 1px solid var(--dsw-alias-border-l1); flex: 0 0 auto;
    overflow-x: auto; scrollbar-width: none; }
  .pw-tabs::-webkit-scrollbar { display: none; }
  .pw-tab { font: inherit; font-size: 12px; font-weight: 500; padding: 7px 10px 8px; margin-bottom: -1px;
    border: 0; border-bottom: 2px solid transparent; background: none; color: var(--dsw-alias-label-secondary);
    cursor: pointer; border-radius: 6px 6px 0 0; }
  .pw-tab:hover { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-interactive-bg-hover); }
  .pw-tab[aria-selected="true"] { color: var(--dsw-alias-label-primary);
    border-bottom-color: var(--dsw-alias-label-primary); }
  .pw-info-body { flex: 1 1 auto; min-height: 0; overflow: auto; padding: 2px 2px 12px; }
  .pw-empty { margin: 12px 2px; font-size: 12px; line-height: 1.65; color: var(--dsw-alias-label-secondary); }
  .pw-facts { display: grid; grid-template-columns: 74px minmax(0, 1fr); gap: 6px 10px; margin: 10px 0 0; }
  .pw-facts dt { font-size: 11px; color: var(--dsw-alias-label-secondary); padding-top: 1px; }
  .pw-facts dd { margin: 0; font-size: 12px; overflow-wrap: anywhere; }
  .pw-stats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; margin: 12px 0 0; }
  .pw-stat { padding: 7px 8px; border-radius: 8px; border: 1px solid var(--dsw-alias-border-l2);
    background: var(--dsw-alias-card-fill, var(--dsw-alias-bg-layer-1)); min-width: 0; }
  .pw-stat dt { margin: 0; font-size: 10px; color: var(--dsw-alias-label-secondary);
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .pw-stat dd { margin: 1px 0 0; font-size: 13px; font-weight: 600; font-variant-numeric: tabular-nums; }
  .pw-section { margin: 16px 0 0; font-size: 10.5px; font-weight: 600; color: var(--dsw-alias-label-secondary);
    letter-spacing: .06em; text-transform: uppercase; display: flex; align-items: center; gap: 6px; }
  .pw-table { width: 100%; margin-top: 6px; border-collapse: collapse; font-size: 11.5px; }
  .pw-table th, .pw-table td { padding: 5px 6px; text-align: left; border-bottom: 1px solid var(--dsw-alias-border-l1);
    vertical-align: top; }
  .pw-table th { font-weight: 600; font-size: 10.5px; color: var(--dsw-alias-label-secondary);
    border-bottom-color: var(--dsw-alias-border-l2); }
  .pw-table tr:last-child td { border-bottom: 0; }
  .pw-table td.num { text-align: right; font-variant-numeric: tabular-nums; }
  .pw-table td.mono, .pw-facts dd.mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
  .pw-muted { color: var(--dsw-alias-label-secondary); }
  .pw-ligand { display: flex; flex-direction: column; gap: 1px; padding: 5px 0;
    border-bottom: 1px solid var(--dsw-alias-border-l1); }
  .pw-ligand:last-child { border-bottom: 0; }
  .pw-ligand-name { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11.5px;
    font-weight: 600; display: flex; gap: 6px; align-items: baseline; }
  .pw-ligand-desc { font-size: 10.5px; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
  .pw-chain-head { display: flex; align-items: baseline; gap: 6px; margin: 14px 0 4px; flex-wrap: wrap; }
  .pw-chain-id { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; font-weight: 600;
    padding: 2px 5px; border-radius: 4px; background: var(--dsw-alias-card-fill, var(--dsw-alias-bg-layer-2)); }
  .pw-chain-meta { font-size: 10.5px; color: var(--dsw-alias-label-secondary); }
  .pw-seq { margin: 0; padding: 0; font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 11px; line-height: 1.8; letter-spacing: .5px; overflow-x: auto; }
  .pw-seq-row { display: flex; gap: 6px; align-items: baseline; }
  .pw-seq-pos { flex: 0 0 auto; width: 28px; text-align: right; font-size: 9.5px; letter-spacing: 0;
    color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; }
  .pw-seq-letters { display: flex; flex-wrap: nowrap; }
  .pw-res { font: inherit; font-family: inherit; padding: 0 1px; border: 0; background: none; cursor: pointer;
    border-radius: 2px; letter-spacing: inherit; color: var(--dsw-alias-label-primary);
    color: color-mix(in srgb, var(--pw-ss, currentColor) 55%, var(--dsw-alias-label-primary)); }
  .pw-res:hover { background: var(--dsw-alias-interactive-bg-hover); }
  .pw-res[aria-selected="true"] { box-shadow: inset 0 0 0 1.5px var(--dsw-alias-brand-primary);
    border-radius: 3px; }
  .pw-residue-card { margin-top: 8px; padding: 10px 11px; border-radius: 9px;
    border: 1px solid var(--dsw-alias-border-l2);
    background: var(--dsw-alias-card-fill, var(--dsw-alias-bg-layer-1)); }
  .pw-residue-title { display: flex; align-items: baseline; gap: 7px; flex-wrap: wrap; }
  .pw-residue-title strong { font-size: 14px; font-weight: 600; }
  .pw-chip { display: inline-flex; align-items: center; gap: 4px; padding: 2px 6px; border-radius: 999px;
    font-size: 10.5px; border: 1px solid var(--dsw-alias-border-l2);
    color: var(--dsw-alias-label-secondary); white-space: nowrap; }
  .pw-residue-actions { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
  .pw-residue-actions .pw-btn { flex: 1 1 0; min-width: 64px; text-align: center; }
  .pw-search { display: flex; gap: 6px; margin: 8px 0 6px; }
  .pw-input { flex: 1 1 auto; min-width: 0; font: inherit; font-size: 12px; padding: 6px 8px; border-radius: 7px;
    border: 1px solid var(--dsw-alias-border-l2);
    background: var(--dsw-alias-card-fill, var(--dsw-alias-bg-layer-1));
    color: var(--dsw-alias-label-primary); }
  .pw-input::placeholder { color: var(--dsw-alias-label-secondary); opacity: .8; }
  .pw-field-note { margin: 0 0 4px; font-size: 10.5px; color: var(--dsw-alias-label-secondary); }
  .pw-field-note.is-error { color: var(--dsw-alias-state-warn-primary); }
  .pw-neighbours { list-style: none; margin: 4px 0 0; padding: 0; display: grid; gap: 1px; }
  .pw-neighbour { display: flex; align-items: baseline; gap: 6px; width: 100%; text-align: left; font: inherit;
    font-size: 11.5px; padding: 4px 5px; border: 0; border-radius: 5px; background: none;
    color: var(--dsw-alias-label-primary); cursor: pointer; }
  .pw-neighbour:hover { background: var(--dsw-alias-interactive-bg-hover); }
  .pw-neighbour-distance { margin-left: auto; font-variant-numeric: tabular-nums;
    color: var(--dsw-alias-label-secondary); font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 10.5px; }
  .pw-interface-list { display: grid; gap: 6px; margin-top: 6px; }
  .pw-interface-row { display: flex; align-items: center; gap: 6px; padding: 6px 7px; border-radius: 8px;
    border: 1px solid var(--dsw-alias-border-l1);
    background: var(--dsw-alias-card-fill, var(--dsw-alias-bg-layer-1)); }
  .pw-interface-row[aria-current="true"] { border-color: var(--dsw-alias-brand-primary);
    background: var(--dsw-alias-interactive-bg-hover); }
  .pw-interface-main { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 2px;
    align-items: flex-start; font: inherit; border: 0; background: none; color: inherit; cursor: pointer;
    text-align: left; padding: 0; }
  .pw-pair { display: inline-flex; align-items: center; gap: 4px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 12px; font-weight: 600; }
  .pw-pair-dot { width: 8px; height: 8px; border-radius: 50%; }
  .pw-pair-sep { color: var(--dsw-alias-label-secondary); font-weight: 400; }
  .pw-interface-meta { font-size: 10.5px; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; }
  .pw-interface-actions { display: flex; gap: 4px; flex: 0 0 auto; }
  .pw-mini { font: inherit; font-size: 11px; padding: 4px 7px; border-radius: 6px; cursor: pointer;
    border: 1px solid var(--dsw-alias-border-l2); background: transparent;
    color: var(--dsw-alias-label-secondary); white-space: nowrap; min-height: 22px; }
  .pw-mini[disabled] { opacity: .45; cursor: default; }
  .pw-mini:hover { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-interactive-bg-hover); }
  .pw-toast { position: absolute; left: 50%; bottom: 18px; transform: translateX(-50%); z-index: 40;
    padding: 8px 12px; border-radius: 8px; font-size: 12px; border: 1px solid var(--dsw-alias-border-l2);
    background: var(--dsw-alias-bg-overlay); color: var(--dsw-alias-label-primary); }
  @media (max-width: 1180px) {
    .pw-grid { grid-template-columns: 200px minmax(0, 1fr) 296px; }
    .pw-overlay-name { max-width: 150px; }
  }
  @media (max-width: 1000px) {
    .pw-control > span { display: none; }
    .pw-overlay-name { max-width: 110px; }
  }
  @media (max-width: 900px) {
    .pw-grid { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(360px, 56vh) auto;
      overflow: auto; }
    .pw-rail { flex-direction: row; flex-wrap: wrap; align-items: center; }
    .pw-rail-head { padding: 0; }
    .pw-list { flex-direction: row; overflow-x: auto; }
    .pw-item { width: auto; min-width: 148px; }
    .pw-rail-foot { margin: 0; border-top: 0; padding: 0; flex-direction: row; align-items: center; gap: 8px; }
    .pw-info { max-height: 340px; }
    .pw-canvas-wrap { min-height: 320px; }
  }
`;

function Stat({ label, value }) {
  return h('div', { className: 'pw-stat' }, h('dt', null, label), h('dd', null, value));
}

function Fact({ id, label, children, mono }) {
  return h(React.Fragment, { key: id },
    h('dt', null, label),
    h('dd', { className: mono ? 'mono' : undefined }, children),
  );
}

function missingSummary(missing) {
  const parts = (missing || [])
    .filter((item) => item.missing > 0 || item.gaps.length > 0)
    .map((item) => item.chain + ' ' + t('missingSummary', { n: item.missing })
      + (item.gaps.length ? ' (' + formatGapRanges(item.gaps) + ')' : ''));
  return parts.length ? parts.join(' · ') : t('missingNone');
}

function OverviewTab({ model, missing }) {
  const missingRows = missing || [];
  const helix = model.residues.filter((residue) => !residue.isHet && residue.ss === 'H').length;
  const sheet = model.residues.filter((residue) => !residue.isHet && residue.ss === 'E').length;
  return h('div', null,
    h('dl', { className: 'pw-facts' },
      Fact({ id: 'title', label: t('fieldTitle'), children: model.title || '—' }),
      Fact({ id: 'id', label: t('fieldId'), mono: true, children: model.id || '—' }),
      Fact({ id: 'method', label: t('fieldMethod'), children: model.method || '—' }),
      Fact({ id: 'resolution', label: t('fieldResolution'), children: formatResolution(model.resolution) }),
      Fact({ id: 'deposited', label: t('fieldDeposited'), children: model.deposited || '—' }),
    ),
    h('dl', { className: 'pw-stats' },
      h(Stat, { label: t('fieldChains'), value: formatNumber(model.counts.chains) }),
      h(Stat, { label: t('fieldResidues'), value: formatNumber(model.counts.residues) }),
      h(Stat, { label: t('fieldAtoms'), value: formatNumber(model.counts.atoms) }),
      h(Stat, { label: t('fieldLigands'), value: formatNumber(model.counts.ligands) }),
      h(Stat, { label: t('ssHelix'), value: formatNumber(helix) }),
      h(Stat, { label: t('ssSheet'), value: formatNumber(sheet) }),
    ),
    model.counts.altLoc > 0
      ? h('p', { className: 'pw-note' }, t('altLocNote', { n: model.counts.altLoc }))
      : null,
    model.counts.waters > 0
      ? h('p', { className: 'pw-note' }, t('waterNote', { n: model.counts.waters }))
      : null,
    h('h3', { className: 'pw-section' }, t('missingTitle')),
    h('p', { className: 'pw-note' }, missingSummary(missingRows)),
    h('h3', { className: 'pw-section' }, t('fieldStructure')),
    h('table', { className: 'pw-table' },
      h('thead', null,
        h('tr', null,
          h('th', null, t('chainColumn')),
          h('th', null, t('moleculeColumn')),
          h('th', { className: 'num' }, t('countColumn')),
          h('th', { className: 'num' }, t('ssColumn')),
        ),
      ),
      h('tbody', null,
        model.chains.map((chain) => {
          const chainHelix = chain.residues.filter((id) => model.residues[id].ss === 'H').length;
          const chainSheet = chain.residues.filter((id) => model.residues[id].ss === 'E').length;
          return h('tr', { key: 'chain-' + chain.id },
            h('td', { className: 'mono' }, chain.id),
            h('td', null, chain.molecule || '—'),
            h('td', { className: 'num' }, formatNumber(chain.residues.length)),
            h('td', { className: 'num' }, chainHelix + ' / ' + chainSheet),
          );
        }),
      ),
    ),
    h('h3', { className: 'pw-section' }, t('ligandsTitle')),
    model.ligands.length === 0
      ? h('p', { className: 'pw-note' }, t('noLigands'))
      : h('div', null,
        model.ligands.map((ligand) => h('div', { key: 'lig-' + ligand.index, className: 'pw-ligand' },
          h('div', { className: 'pw-ligand-name' },
            h('span', null, ligand.name),
            h('span', { className: 'pw-muted' }, ligand.chain + ' ' + ligand.resSeq),
            h('span', { className: 'pw-muted' }, ligand.atoms + ' ' + t('fieldAtoms')),
          ),
          ligand.title ? h('div', { className: 'pw-ligand-desc' }, ligand.title) : null,
        )),
        h('p', { className: 'pw-note' }, t('ligandNote')),
      ),
  );
}

function SequenceTab({ model, selected, onSelect, missing, style }) {
  const order = [];
  for (const residue of model.residues) {
    if (!residue.isHet) order.push(residue.index);
  }
  const missingByChain = new Map((missing || []).map((item) => [item.chain, item]));
  const rowsFor = (chain) => {
    const rows = [];
    for (let start = 0; start < chain.residues.length; start += 32) {
      rows.push(chain.residues.slice(start, start + 32));
    }
    return rows;
  };
  const selectedPosition = order.indexOf(selected);
  const move = (delta) => {
    const next = selectedPosition < 0 ? 0 : Math.min(order.length - 1, Math.max(0, selectedPosition + delta));
    if (order[next] !== undefined) onSelect(order[next]);
  };
  return h('div', null,
    h('p', { className: 'pw-note' }, t('sequenceHint')),
    model.chains.length === 0 ? h('p', { className: 'pw-empty' }, t('sequenceEmpty')) : null,
    model.chains.map((chain) => {
      const helix = chain.residues.filter((id) => model.residues[id].ss === 'H').length;
      const sheet = chain.residues.filter((id) => model.residues[id].ss === 'E').length;
      const gapInfo = missingByChain.get(chain.id);
      return h('div', { key: 'seq-' + chain.id },
        h('div', { className: 'pw-chain-head' },
          h('span', { className: 'pw-chain-id' }, chain.id),
          h('span', { className: 'pw-chain-meta' },
            (chain.molecule || '—') + ' · ' + chain.residues.length + ' ' + t('fieldResidues') +
              ' · ' + helix + 'H / ' + sheet + 'E' +
              (gapInfo && gapInfo.missing > 0 ? ' · ' + t('sequenceMissing', { n: gapInfo.missing }) : '') +
              (gapInfo && gapInfo.gaps.length ? ' · ' + formatGapRanges(gapInfo.gaps) : '')),
        ),
        h('div', {
          className: 'pw-seq',
          role: 'listbox',
          'aria-label': t('tabSequence') + ' ' + chain.id,
          onKeyDown: (event) => {
            if (event.key === 'ArrowRight') { event.preventDefault(); move(1); }
            if (event.key === 'ArrowLeft') { event.preventDefault(); move(-1); }
            if (event.key === 'Home') { event.preventDefault(); move(-100000); }
            if (event.key === 'End') { event.preventDefault(); move(100000); }
          },
        },
        rowsFor(chain).map((row, rowIndex) => h('div', { className: 'pw-seq-row', key: 'row-' + rowIndex },
          h('span', { className: 'pw-seq-pos' }, String(model.residues[row[0]].resSeq)),
          h('span', { className: 'pw-seq-letters' },
            row.map((id) => {
              const residue = model.residues[id];
              const isSelected = id === selected;
              return h('button', {
                key: 'res-' + id,
                type: 'button',
                role: 'option',
                'aria-selected': isSelected ? 'true' : 'false',
                tabIndex: isSelected || (selectedPosition < 0 && id === order[0]) ? 0 : -1,
                className: 'pw-res',
                title: residue.chain + ' ' + residue.resSeq + ' ' + residue.name,
                'aria-label': residue.chain + ' ' + residue.resSeq + ' ' + residue.name,
                style: { '--pw-ss': cssRgb(ssColor(style, residue.ss)) },
                onClick: () => onSelect(id),
              }, residue.one);
            }),
          ),
        )),
        ),
      );
    }),
  );
}

function ResidueTab({ model, selected, onSelect, onFocus, onAskSite }) {
  const [query, setQuery] = React.useState('');
  const [searchNote, setSearchNote] = React.useState(null);
  const neighbours = React.useMemo(
    () => (selected >= 0 ? residueNeighbours(model, selected, INTERFACE_CUTOFF) : []),
    [model, selected],
  );
  const submit = (event) => {
    event.preventDefault();
    const matches = searchResidues(model, query);
    if (!matches.length) {
      setSearchNote({ text: t('searchEmpty'), tone: 'error' });
      return;
    }
    onSelect(matches[0]);
    setSearchNote(matches.length > 1 ? { text: t('searchMany', { n: matches.length }), tone: 'info' } : null);
  };
  const residue = selected >= 0 ? model.residues[selected] : null;
  const order = [];
  for (const item of model.residues) {
    if (!item.isHet) order.push(item.index);
  }
  const position = residue ? order.indexOf(selected) : -1;
  const step = (delta) => {
    const next = Math.min(order.length - 1, Math.max(0, position + delta));
    if (position >= 0 && order[next] !== undefined) onSelect(order[next]);
  };
  return h('div', null,
    h('form', { className: 'pw-search', onSubmit: submit },
      h('input', {
        className: 'pw-input',
        type: 'search',
        value: query,
        placeholder: t('searchPlaceholder'),
        'aria-label': t('searchLabel'),
        onChange: (event) => { setQuery(event.target.value); setSearchNote(null); },
      }),
      h('button', { type: 'submit', className: 'pw-btn' }, t('searchLabel')),
    ),
    searchNote
      ? h('p', { className: 'pw-field-note' + (searchNote.tone === 'error' ? ' is-error' : '') }, searchNote.text)
      : null,
    residue
      ? h('div', null,
        h('div', { className: 'pw-residue-card' },
          h('div', { className: 'pw-residue-title' },
            h('strong', null, residue.name + ' ' + residue.resSeq),
            h('span', { className: 'pw-chip' }, t('chainColumn') + ' ' + residue.chain),
            h('span', { className: 'pw-chip' },
              residue.ss === 'H' ? t('ssHelix') : residue.ss === 'E' ? t('ssSheet') : t('ssCoil')),
            h('span', { className: 'pw-chip' }, formatNumber(residue.bAvg, 1) + ' B'),
            h('span', { className: 'pw-chip' }, residue.atoms.length + ' ' + t('fieldAtoms')),
          ),
          h('div', { className: 'pw-residue-actions' },
            h('button', { type: 'button', className: 'pw-btn', disabled: position <= 0, onClick: () => step(-1) },
              t('prevResidue')),
            h('button', { type: 'button', className: 'pw-btn', onClick: () => onFocus(selected) },
              t('focus')),
            h('button', {
              type: 'button', className: 'pw-btn', disabled: position < 0 || position >= order.length - 1,
              onClick: () => step(1),
            }, t('nextResidue')),
            h('button', {
              type: 'button', className: 'pw-btn pw-btn-accent',
              onClick: () => onAskSite(selected),
            }, t('askSite')),
          ),
        ),
        h('h3', { className: 'pw-section' }, t('neighbours')),
        neighbours.length === 0
          ? h('p', { className: 'pw-note' }, t('neighboursNone'))
          : h('ul', { className: 'pw-neighbours' },
            neighbours.slice(0, 12).map((item) => {
              const near = model.residues[item.residueIndex];
              return h('li', { key: 'near-' + item.residueIndex },
                h('button', {
                  type: 'button', className: 'pw-neighbour',
                  onClick: () => onSelect(item.residueIndex),
                },
                h('span', { className: 'pw-chain-id' }, near.chain),
                h('span', null, near.name + ' ' + near.resSeq),
                near.isHet ? h('span', { className: 'pw-chip' }, t('ligandsTitle')) : null,
                h('span', { className: 'pw-neighbour-distance' }, item.distance.toFixed(1) + ' Å'),
                ),
              );
            }),
          ),
        h('h3', { className: 'pw-section' }, t('residueAtoms')),
        h('table', { className: 'pw-table' },
          h('thead', null,
            h('tr', null,
              h('th', null, t('columnAtom')),
              h('th', null, t('columnElement')),
              h('th', null, t('columnPosition')),
              h('th', { className: 'num' }, t('columnB')),
            ),
          ),
          h('tbody', null,
            residue.atoms.map((atomIndex) => {
              const atom = model.atoms[atomIndex];
              return h('tr', { key: 'atom-' + atomIndex },
                h('td', { className: 'mono' }, atom.name),
                h('td', null, atom.element),
                h('td', { className: 'mono' }, atom.x.toFixed(1) + ' ' + atom.y.toFixed(1) + ' ' + atom.z.toFixed(1)),
                h('td', { className: 'num' }, atom.bFactor.toFixed(1)),
              );
            }),
          ),
        ),
      )
      : h('p', { className: 'pw-empty' }, t('residueEmpty')),
  );
}

function InterfaceTab({ model, pairs, activeKey, onFocus, onIsolate, style, loading }) {
  if (loading) return h('p', { className: 'pw-empty' }, t('interfaceLoading'));
  if (!pairs.length) return h('p', { className: 'pw-empty' }, t('interfaceNone'));
  const chainIndex = new Map(model.chains.map((chain, index) => [chain.id, index]));
  const dot = (chainId) => cssRgb(chainColor(style, chainIndex.get(chainId) || 0));
  return h('div', null,
    h('p', { className: 'pw-note' }, t('interfaceHint')),
    h('div', { className: 'pw-interface-list' },
      pairs.map((pair) => {
        const active = pair.key === activeKey;
        return h('div', { key: pair.key, className: 'pw-interface-row', 'aria-current': active ? 'true' : 'false' },
          h('button', {
            type: 'button', className: 'pw-interface-main',
            onClick: () => onFocus(pair),
          },
          h('span', { className: 'pw-pair' },
            h('span', { className: 'pw-pair-dot', style: { background: dot(pair.a) } }),
            pair.a,
            h('span', { className: 'pw-pair-sep' }, '–'),
            h('span', { className: 'pw-pair-dot', style: { background: dot(pair.b) } }),
            pair.b,
          ),
          h('span', { className: 'pw-interface-meta' },
            pair.residuesA.length + ' + ' + pair.residuesB.length + ' ' + t('interfaceResidues') +
              ' · ' + t('interfaceMin') + ' ' + pair.minDistance.toFixed(2) + ' Å'),
          ),
          h('div', { className: 'pw-interface-actions' },
            h('button', { type: 'button', className: 'pw-mini', onClick: () => onFocus(pair) }, t('focus')),
            h('button', { type: 'button', className: 'pw-mini', onClick: () => onIsolate(pair) }, t('isolate')),
          ),
        );
      }),
    ),
  );
}

function ChainBar({ model, hiddenChains, onToggle, onAll, activePair, onClearPair, style }) {
  const chainIndex = new Map(model.chains.map((chain, index) => [chain.id, index]));
  const visibleCount = model.chains.filter((chain) => !hiddenChains.has(chain.id)).length;
  return h('div', { className: 'pw-chainbar' },
    h('span', { className: 'pw-chainbar-label' }, t('chainLabel')),
    model.chains.map((chain) => {
      const hidden = hiddenChains.has(chain.id);
      return h('button', {
        key: chain.id,
        type: 'button',
        className: 'pw-chain-chip',
        'aria-pressed': hidden ? 'false' : 'true',
        'aria-label': hidden ? t('chainShow', { id: chain.id }) : t('chainHide', { id: chain.id }),
        title: chain.molecule || chain.id,
        disabled: !hidden && visibleCount <= 1,
        style: { '--pw-chain': cssRgb(chainColor(style, chainIndex.get(chain.id) || 0)) },
        onClick: () => onToggle(chain.id),
      }, h('span', { className: 'pw-chain-dot' }), chain.id);
    }),
    hiddenChains.size > 0 ? h('button', { type: 'button', className: 'pw-mini', onClick: onAll }, t('showAll')) : null,
    activePair
      ? h('button', {
        type: 'button', className: 'pw-pair-chip', onClick: onClearPair,
        'aria-label': t('clear') + ' ' + t('selectedPair', { a: activePair.a, b: activePair.b }),
      }, t('selectedPair', { a: activePair.a, b: activePair.b }), h('span', { 'aria-hidden': true }, '×'))
      : null,
  );
}

function Legend({ model, colorMode, focusActive, representation, style, showWaters }) {
  const entries = legendEntries(model, colorMode, focusActive, representation, style, showWaters);
  return h('div', { className: 'pw-legend', role: 'group', 'aria-label': t('legendTitle') },
    entries.map((entryItem) => h('span', { key: entryItem.key, className: 'pw-legend-item' },
      h('span', { className: 'pw-dot', style: { background: cssRgb(entryItem.color) } }),
      entryItem.label,
    )),
  );
}

function ViewerToolbar({
  model, representation, colorMode, spin, measure, measureMode, style, showWaters,
  onRepresentation, onColorMode, onSpin, onReset, onFit, onMeasureToggle, onMeasureClear, onStyle, onWaters,
}) {
  const distance = measure && measure.a != null && measure.b != null
    ? atomPairDistance(model, measure.a, measure.b)
    : null;
  return h('div', { className: 'pw-toolbar' },
    h('div', { className: 'pw-seg', role: 'group', 'aria-label': t('displayLabel') },
      REPRESENTATIONS.map((id) => h('button', {
        key: id,
        type: 'button',
        'aria-pressed': representation === id ? 'true' : 'false',
        onClick: () => onRepresentation(id),
      }, t(REPRESENTATION_LABELS[id]))),
    ),
    h('label', { className: 'pw-control' },
      h('span', null, t('colorLabel')),
      h('select', {
        className: 'pw-select',
        value: colorMode,
        'aria-label': t('colorLabel'),
        onChange: (event) => onColorMode(event.target.value),
      },
      COLOR_MODES.map((id) => h('option', { key: id, value: id }, t(COLOR_LABELS[id]))),
      ),
    ),
    h('label', { className: 'pw-control' },
      h('span', null, t('styleLabel')),
      h('select', {
        className: 'pw-select',
        value: style,
        'aria-label': t('styleLabel'),
        onChange: (event) => onStyle(event.target.value),
      },
      h('option', { value: 'modern' }, t('styleModern')),
      h('option', { value: 'paper' }, t('stylePaper')),
      h('option', { value: 'classic' }, t('styleClassic')),
      ),
    ),
    h('button', {
      type: 'button', className: 'pw-toggle', 'aria-pressed': showWaters ? 'true' : 'false',
      title: t('waterHint'), onClick: () => onWaters(!showWaters),
    }, t('water')),
    h('button', {
      type: 'button', className: 'pw-toggle', 'aria-pressed': spin ? 'true' : 'false',
      onClick: () => onSpin(!spin),
    }, t('spin')),
    h('button', { type: 'button', className: 'pw-toggle', onClick: onFit, title: t('fitHint') }, t('fit')),
    h('button', { type: 'button', className: 'pw-toggle', onClick: onReset }, t('reset')),
    h('button', {
      type: 'button', className: 'pw-toggle', 'aria-pressed': measureMode ? 'true' : 'false',
      title: t('measureHint'), onClick: onMeasureToggle,
    }, measureMode ? t('measureActive') : t('measure')),
    distance != null ? h('span', { className: 'pw-measure', 'aria-live': 'polite' },
      h('span', null, t('distance')), h('b', null, distance.toFixed(2) + ' Å'),
      h('button', { type: 'button', className: 'pw-mini', onClick: onMeasureClear }, t('clear')),
    ) : null,
  );
}

function Viewer({
  model, entry, representation, colorMode, selected, hiddenChains, highlight, measure, measureMode, spin,
  focusActive, style, showWaters, onPick, onMeasureAtom, onEscape, apiRef, onCamera, children,
}) {
  const canvasRef = React.useRef(null);
  const annotRef = React.useRef(null);
  const rendererRef = React.useRef(null);
  const cameraRef = React.useRef(null);
  const themeRef = React.useRef(null);
  const dragRef = React.useRef(null);
  const rafRef = React.useRef(0);
  const measureRef = React.useRef(measure);
  measureRef.current = measure;
  const hiddenChainsRef = React.useRef(hiddenChains);
  hiddenChainsRef.current = hiddenChains;
  const fitRef = React.useRef({ aspect: 0, fitted: false, userAdjusted: false });
  const hoverRef = React.useRef(-1);
  const hoverClock = React.useRef(0);
  const [hover, setHover] = React.useState(null);
  const [note, setNote] = React.useState(null);
  const onCameraRef = React.useRef(onCamera);
  onCameraRef.current = onCamera;

  function drawAnnotations() {
    const canvas = canvasRef.current;
    const annot = annotRef.current;
    const camera = cameraRef.current;
    if (!canvas || !annot || !camera) return;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height || annot.width === 0) return;
    const ratio = annot.width / Math.max(1, width);
    const context = annot.getContext('2d');
    if (!context) return;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);
    const theme = themeRef.current;
    if (!theme) return;
    const matrices = cameraMatrices(camera, width / height);

    const active = measureRef.current;
    if (active && active.a != null && active.b != null) {
      const atomA = model.atoms[active.a];
      const atomB = model.atoms[active.b];
      if (atomA && atomB
        && !(hiddenChainsRef.current && (hiddenChainsRef.current.has(atomA.chain) || hiddenChainsRef.current.has(atomB.chain)))) {
        const pointA = projectPoint(matrices.viewProjection, [atomA.x, atomA.y, atomA.z], width, height);
        const pointB = projectPoint(matrices.viewProjection, [atomB.x, atomB.y, atomB.z], width, height);
        const distance = atomPairDistance(model, active.a, active.b);
        if (pointA.visible && pointB.visible && distance != null) {
          context.lineWidth = 1.5;
          context.strokeStyle = cssRgb(theme.accent);
          context.setLineDash([6, 5]);
          context.beginPath();
          context.moveTo(pointA.x, pointA.y);
          context.lineTo(pointB.x, pointB.y);
          context.stroke();
          context.setLineDash([]);
          context.fillStyle = cssRgb(theme.accent);
          for (const point of [pointA, pointB]) {
            context.beginPath();
            context.arc(point.x, point.y, 3, 0, Math.PI * 2);
            context.fill();
          }
          const label = distance.toFixed(2) + ' Å';
          context.font = '600 11px ui-monospace, SFMono-Regular, Menlo, monospace';
          const textWidth = context.measureText(label).width;
          const boxX = (pointA.x + pointB.x) / 2 - textWidth / 2 - 6;
          const boxY = (pointA.y + pointB.y) / 2 - 11;
          context.beginPath();
          if (context.roundRect) context.roundRect(boxX, boxY, textWidth + 12, 21, 6);
          else context.rect(boxX, boxY, textWidth + 12, 21);
          context.fillStyle = cssRgb(theme.overlay, 0.94);
          context.fill();
          context.strokeStyle = cssRgb(theme.accent, 0.6);
          context.lineWidth = 1;
          context.stroke();
          context.fillStyle = cssRgb(theme.label);
          context.fillText(label, boxX + 6, boxY + 15);
        }
      }
    }

    // Hover ring: a crisp 2D cursor around the residue under the mouse, drawn on
    // top so it reads even when the residue sits behind other geometry.
    const hovered = hoverRef.current;
    if (hovered >= 0 && model.residues[hovered]) {
      const residue = model.residues[hovered];
      const atomIndex = residue.ca >= 0 ? residue.ca : residue.atoms[0];
      const atom = model.atoms[atomIndex];
      const point = projectPoint(matrices.viewProjection, [atom.x, atom.y, atom.z], width, height);
      if (point.visible) {
        const canvasBackground = styleCanvasBackground(style) || theme.background;
        context.lineWidth = 5;
        context.strokeStyle = cssRgb(canvasBackground, 0.85);
        context.beginPath();
        context.arc(point.x, point.y, 13, 0, Math.PI * 2);
        context.stroke();
        context.lineWidth = 2;
        context.strokeStyle = cssRgb(HOVER_RING);
        context.beginPath();
        context.arc(point.x, point.y, 13, 0, Math.PI * 2);
        context.stroke();
        context.fillStyle = cssRgb(HOVER_RING);
        context.beginPath();
        context.arc(point.x, point.y, 1.8, 0, Math.PI * 2);
        context.fill();
      }
    }
  }

  function paint() {
    const renderer = rendererRef.current;
    if (!renderer) return;
    renderer.render();
    drawAnnotations();
    const camera = cameraRef.current;
    if (onCameraRef.current && camera) {
      onCameraRef.current({
        yaw: camera.yaw, pitch: camera.pitch, distance: camera.distance, target: camera.target.slice(),
      });
    }
  }

  function syncTheme() {
    const canvas = canvasRef.current;
    const renderer = rendererRef.current;
    if (!canvas || !renderer) return;
    themeRef.current = themeColors(canvas);
    renderer.setTheme(themeRef.current);
    paint();
  }

  /**
   * Frame the whole structure for the current panel aspect. Called on first
   * paint and again whenever the panel is resized before the user has zoomed or
   * panned, so a window resize never crops the model.
   */
  function fitCamera(keepOrientation) {
    const camera = cameraRef.current;
    const canvas = canvasRef.current;
    if (!camera || !canvas) return;
    if (!keepOrientation) {
      camera.yaw = -0.6;
      camera.pitch = 0.32;
    }
    const aspect = canvas.clientWidth / Math.max(1, canvas.clientHeight);
    // Project the atoms and fill ~88% of the limiting dimension; a sphere fit
    // would leave large complexes small and off-centre.
    fitCameraToModel(camera, model, aspect, { margin: 0.88 });
    fitRef.current = { aspect, fitted: true, userAdjusted: false };
  }

  function syncRenderer() {
    const renderer = rendererRef.current;
    if (!renderer) return;
    applyRendererState(renderer, {
      representation, colorMode, selected, hiddenChains, highlight, measure, style, showWaters,
    });
    paint();
  }

  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !model) return undefined;
    const aspect = canvas.clientWidth / Math.max(1, canvas.clientHeight);
    const camera = createCamera(model, aspect);
    cameraRef.current = camera;
    themeRef.current = themeColors(canvas);
    let renderer = null;
    let failure = null;
    try {
      renderer = createGlRenderer(canvas, model, camera);
    } catch (error) {
      const message = String((error && error.message) || error);
      if (message.indexOf('webgl2-unavailable') >= 0) {
        try {
          renderer = createCanvasRenderer(canvas, model, camera);
          failure = t('webglFallback');
        } catch (inner) {
          failure = t('webglError');
        }
      } else {
        failure = t('webglError');
      }
    }
    rendererRef.current = renderer;
    setNote(failure);
    if (renderer) {
      applyRendererState(renderer, {
        representation, colorMode, selected, hiddenChains, highlight,
        measure: measureRef.current, style, showWaters,
      });
      renderer.setTheme(themeRef.current);
      fitCamera(false);
      renderer.resize();
    }
    paint();

    if (apiRef) {
      apiRef.current = {
        focusResidue(index) {
          focusOn(camera, residueCenter(model, index), 9);
          fitRef.current.userAdjusted = true;
          paint();
        },
        focusInterface(pair) {
          if (!pair) return;
          focusOn(camera, pair.centroid, interfaceRadius(model, pair));
          fitRef.current.userAdjusted = true;
          paint();
        },
        reset() {
          fitCamera(false);
          paint();
        },
        fitView() {
          fitCamera(false);
          paint();
        },
        applyCamera(state) {
          if (!state) return;
          fitRef.current.userAdjusted = true;
          if (Number.isFinite(state.yaw)) camera.yaw = state.yaw;
          if (Number.isFinite(state.pitch)) camera.pitch = state.pitch;
          if (Number.isFinite(state.distance)) {
            camera.distance = Math.min(camera.maxDistance, Math.max(camera.minDistance, state.distance));
          }
          if (Array.isArray(state.target) && state.target.length === 3) {
            camera.target = state.target.map((value) => (Number.isFinite(value) ? value : 0));
          }
          paint();
        },
        getCamera() {
          return { yaw: camera.yaw, pitch: camera.pitch, distance: camera.distance, target: camera.target.slice() };
        },
        async exportPng() {
          if (!renderer) return null;
          paint();
          const out = document.createElement('canvas');
          out.width = canvas.width;
          out.height = canvas.height;
          const context = out.getContext('2d');
          if (!context) return null;
          context.drawImage(canvas, 0, 0);
          const annot = annotRef.current;
          if (annot && annot.width > 0) context.drawImage(annot, 0, 0, out.width, out.height);
          return out.toDataURL('image/png');
        },
      };
    }

    return () => {
      if (renderer) renderer.dispose();
      rendererRef.current = null;
      cameraRef.current = null;
      if (apiRef) apiRef.current = null;
    };
  }, [model]);

  React.useEffect(() => {
    syncRenderer();
  }, [model, representation, colorMode, selected, hiddenChains, highlight, measure, style, showWaters]);

  React.useEffect(() => {
    drawAnnotations();
  }, [measure, measureMode]);

  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    syncTheme();
    const media = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
    const onMedia = () => syncTheme();
    if (media && media.addEventListener) media.addEventListener('change', onMedia);
    const observer = typeof MutationObserver !== 'undefined'
      ? new MutationObserver(() => syncTheme())
      : null;
    if (observer) {
      // DSH puts the theme tokens on body and flips body[data-ds-dark-theme];
      // the platform attribute on html changes the title-bar clearance.
      observer.observe(document.documentElement, {
        attributes: true, attributeFilter: ['class', 'style', 'data-theme', 'data-platform'],
      });
      if (document.body) {
        observer.observe(document.body, {
          attributes: true, attributeFilter: ['class', 'style', 'data-ds-dark-theme'],
        });
      }
    }
    return () => {
      if (media && media.removeEventListener) media.removeEventListener('change', onMedia);
      if (observer) observer.disconnect();
    };
  }, [model]);

  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const resize = () => {
      const widthPx = canvas.clientWidth;
      const heightPx = canvas.clientHeight;
      if (widthPx > 8 && heightPx > 8) {
        const aspect = widthPx / Math.max(1, heightPx);
        const fit = fitRef.current;
        const changed = fit.aspect > 0 ? Math.abs(aspect / fit.aspect - 1) : 1;
        if (!fit.fitted || (!fit.userAdjusted && changed > 0.08)) fitCamera(fit.fitted);
      }
      const renderer = rendererRef.current;
      if (renderer) renderer.resize();
      const annot = annotRef.current;
      if (canvas && annot) {
        const ratio = Math.min(2, Math.max(1.5, window.devicePixelRatio || 1));
        const width = Math.max(1, Math.round(canvas.clientWidth * ratio));
        const height = Math.max(1, Math.round(canvas.clientHeight * ratio));
        if (annot.width !== width || annot.height !== height) {
          annot.width = width;
          annot.height = height;
        }
      }
      drawAnnotations();
    };
    resize();
    let observer = null;
    if (typeof ResizeObserver !== 'undefined' && canvas.parentElement) {
      observer = new ResizeObserver(resize);
      observer.observe(canvas.parentElement);
    } else {
      window.addEventListener('resize', resize);
    }
    return () => {
      if (observer) observer.disconnect();
      else window.removeEventListener('resize', resize);
    };
  }, [model]);

  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const onWheel = (event) => {
      event.preventDefault();
      const camera = cameraRef.current;
      const renderer = rendererRef.current;
      if (!camera || !renderer) return;
      camera.distance = clamp(camera.distance * Math.exp(event.deltaY * 0.0011), camera.minDistance, camera.maxDistance);
      fitRef.current.userAdjusted = true;
      paint();
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, [model]);

  React.useEffect(() => {
    if (!spin) return undefined;
    let alive = true;
    let last = 0;
    const step = (now) => {
      if (!alive) return;
      const camera = cameraRef.current;
      const renderer = rendererRef.current;
      if (camera && renderer) {
        if (!last) last = now;
        const delta = Math.min(64, now - last);
        last = now;
        camera.yaw += delta * 0.0009;
        paint();
      }
      rafRef.current = window.requestAnimationFrame(step);
    };
    rafRef.current = window.requestAnimationFrame(step);
    return () => {
      alive = false;
      window.cancelAnimationFrame(rafRef.current);
    };
  }, [spin, model]);

  const clearHover = () => {
    if (hoverRef.current === -1) return;
    hoverRef.current = -1;
    setHover(null);
    const renderer = rendererRef.current;
    if (renderer) renderer.setHover(-1);
    paint();
  };

  const onPointerDown = (event) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    clearHover();
    if (event.pointerType === 'mouse' && event.button > 2) return;
    const pan = event.button === 1 || event.button === 2 || event.shiftKey;
    dragRef.current = {
      x: event.clientX, y: event.clientY, moved: 0, id: event.pointerId, pan, button: event.button,
    };
    if (canvas.setPointerCapture) {
      try { canvas.setPointerCapture(event.pointerId); } catch (error) { /* ignore */ }
    }
  };

  const onPointerMove = (event) => {
    const drag = dragRef.current;
    const camera = cameraRef.current;
    const renderer = rendererRef.current;
    const canvas = canvasRef.current;
    if (!canvas || !renderer) return;
    if (drag) {
      if (!camera) return;
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      if (!dx && !dy) return;
      drag.x = event.clientX;
      drag.y = event.clientY;
      drag.moved += Math.abs(dx) + Math.abs(dy);
      if (drag.pan) {
        panCamera(camera, dx, dy, canvas.clientHeight);
        fitRef.current.userAdjusted = true;
      } else {
        camera.yaw -= dx * 0.0085;
        camera.pitch = clamp(camera.pitch + dy * 0.0085, -1.45, 1.45);
      }
      paint();
      return;
    }
    // Hover picking, throttled: highlight the residue under the cursor.
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now - hoverClock.current < 40) return;
    hoverClock.current = now;
    const rect = canvas.getBoundingClientRect();
    const hit = renderer.pick(event.clientX - rect.left, event.clientY - rect.top);
    const index = hit && Number.isInteger(hit.residueIndex) ? hit.residueIndex : -1;
    if (index === hoverRef.current) return;
    hoverRef.current = index;
    renderer.setHover(index);
    paint();
    if (index < 0) {
      setHover(null);
      return;
    }
    const residue = model.residues[index];
    setHover({
      index,
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
      label: residue.chain + ' ' + residue.resSeq + ' ' + residue.name,
    });
  };

  const onPointerUp = (event) => {
    const drag = dragRef.current;
    const canvas = canvasRef.current;
    dragRef.current = null;
    if (!drag) return;
    if (canvas && canvas.releasePointerCapture) {
      try { canvas.releasePointerCapture(drag.id); } catch (error) { /* ignore */ }
    }
    if (event.type === 'pointercancel') return;
    const renderer = rendererRef.current;
    // A pan, a non-primary button or a drag must never select.
    if (!renderer || drag.pan || drag.button !== 0 || drag.moved > 4) return;
    const rect = canvas.getBoundingClientRect();
    const hit = renderer.pick(event.clientX - rect.left, event.clientY - rect.top);
    if (!hit) return;
    if (measureMode) {
      if (typeof hit.atomIndex === 'number' && onMeasureAtom) onMeasureAtom(hit.atomIndex);
    } else if (typeof hit.residueIndex === 'number') {
      onPick(hit.residueIndex);
    }
  };

  const onKeyDown = (event) => {
    const camera = cameraRef.current;
    const renderer = rendererRef.current;
    const canvas = canvasRef.current;
    if (!camera || !renderer || !canvas) return;
    const step = 0.12;
    let handled = true;
    if (event.key === 'ArrowLeft') {
      if (event.shiftKey) panCamera(camera, 24, 0, canvas.clientHeight);
      else camera.yaw -= step;
    } else if (event.key === 'ArrowRight') {
      if (event.shiftKey) panCamera(camera, -24, 0, canvas.clientHeight);
      else camera.yaw += step;
    } else if (event.key === 'ArrowUp') {
      if (event.shiftKey) panCamera(camera, 0, 24, canvas.clientHeight);
      else camera.pitch = clamp(camera.pitch - step, -1.45, 1.45);
    } else if (event.key === 'ArrowDown') {
      if (event.shiftKey) panCamera(camera, 0, -24, canvas.clientHeight);
      else camera.pitch = clamp(camera.pitch + step, -1.45, 1.45);
    } else if (event.key === '+' || event.key === '=') {
      camera.distance = Math.max(camera.minDistance, camera.distance * 0.9);
      fitRef.current.userAdjusted = true;
    } else if (event.key === '-' || event.key === '_') {
      camera.distance = Math.min(camera.maxDistance, camera.distance * 1.1);
      fitRef.current.userAdjusted = true;
    } else if (event.key === 'r' || event.key === 'R') {
      fitCamera(false);
    } else if (event.key === 'Escape') {
      if (onEscape) onEscape();
      handled = false;
    } else {
      handled = false;
    }
    if (handled) {
      event.preventDefault();
      paint();
    }
  };

  const label = model.id + ' · ' + localized(entry && entry.name);

  return h(React.Fragment, null,
    h('div', {
      className: 'pw-canvas-wrap' + (style === 'paper' ? ' pw-paper' : ''),
      style: styleCanvasBackground(style) ? { background: cssRgb(styleCanvasBackground(style)) } : undefined,
    },
      h('canvas', {
        ref: canvasRef,
        className: 'pw-canvas' + (measureMode ? ' pw-measuring' : '') + (hover ? ' pw-hovering' : ''),
        tabIndex: 0,
        role: 'application',
        'aria-label': label + ' — ' + t('viewerHint') + '. ' + t('keyboardHint'),
        onPointerDown,
        onPointerMove,
        onPointerUp,
        onPointerCancel: onPointerUp,
        onPointerLeave: clearHover,
        onKeyDown,
        onDoubleClick: () => { if (apiRef && apiRef.current) apiRef.current.reset(); },
        onContextMenu: (event) => event.preventDefault(),
      }),
      h('canvas', { ref: annotRef, className: 'pw-annot', 'aria-hidden': true }),
      hover
        ? h('div', {
          className: 'pw-hover-label',
          style: { left: hover.x, top: hover.y },
          'aria-hidden': true,
        }, hover.label)
        : null,
      h('div', { className: 'pw-overlay pw-overlay-top' },
        h('span', { className: 'pw-overlay-title' },
          h('span', { className: 'pw-id-chip' }, model.id || (entry && entry.id) || 'PDB'),
          h('span', { className: 'pw-overlay-name' }, localized(entry && entry.name)),
        ),
        h('span', { className: 'pw-overlay-hint' }, t('viewerHint')),
        h('span', { className: 'pw-overlay-legend' },
          h(Legend, { model, colorMode, focusActive, representation, style, showWaters }),
        ),
      ),
    ),
    children,
    note ? h('div', { className: 'pw-banner', role: 'status' }, note) : null,
  );
}

function WorkbenchPage() {
  useLocaleRevision();
  const [imported, setImported] = React.useState([]);
  const list = React.useMemo(() => imported.concat(STRUCTURES), [imported]);
  const [activeId, setActiveId] = React.useState(STRUCTURES.length ? STRUCTURES[0].id : null);
  const [model, setModel] = React.useState(null);
  const [status, setStatus] = React.useState('loading');
  const [representation, setRepresentation] = React.useState('cartoon');
  const [colorMode, setColorMode] = React.useState('chain');
  const [selected, setSelected] = React.useState(-1);
  const [tab, setTab] = React.useState('overview');
  const [spin, setSpin] = React.useState(false);
  const [hiddenChains, setHiddenChains] = React.useState(() => new Set());
  const [activePairKey, setActivePairKey] = React.useState(null);
  const [measureMode, setMeasureMode] = React.useState(false);
  const [measure, setMeasure] = React.useState(null);
  const initialSettings = React.useMemo(() => readSettings(), []);
  const [style, setStyle] = React.useState(
    ['modern', 'paper', 'classic'].includes(initialSettings.style) ? initialSettings.style : 'modern',
  );
  const [showWaters, setShowWaters] = React.useState(initialSettings.showWaters === true);
  const [toast, setToast] = React.useState(null);
  const fileRef = React.useRef(null);
  const viewerApi = React.useRef(null);
  const tabRefs = React.useRef([]);
  const cameraSnapshot = React.useRef(null);

  const entry = list.find((item) => item.id === activeId) || list[0] || null;
  const [interfaces, setInterfaces] = React.useState([]);
  const [interfacesLoading, setInterfacesLoading] = React.useState(false);
  const interfacesModel = React.useRef(null);
  const missing = React.useMemo(() => (model ? missingResidues(model) : []), [model]);
  React.useEffect(() => {
    if (!model) {
      setInterfaces([]);
      setInterfacesLoading(false);
      interfacesModel.current = null;
      return undefined;
    }
    if (tab !== 'interfaces' || interfacesModel.current === model) return undefined;
    setInterfacesLoading(true);
    // Give the loading state a frame to paint before the grid scan runs.
    const timer = window.setTimeout(() => {
      const computed = chainInterfaces(model, INTERFACE_CUTOFF);
      interfacesModel.current = model;
      setInterfaces(computed);
      setInterfacesLoading(false);
    }, 16);
    return () => window.clearTimeout(timer);
  }, [model, tab]);

  const visibleInterfaces = React.useMemo(
    () => interfaces.filter((pair) => !hiddenChains.has(pair.a) && !hiddenChains.has(pair.b)),
    [interfaces, hiddenChains],
  );
  const activePair = visibleInterfaces.find((pair) => pair.key === activePairKey) || null;
  const highlight = React.useMemo(() => {
    if (!activePair || !model) return null;
    const residues = new Set(activePair.residues);
    const markers = [];
    for (const index of activePair.residues) {
      const residue = model.residues[index];
      if (residue.ca >= 0) markers.push(residue.ca);
    }
    return { residues, markers };
  }, [activePair, model]);

  React.useEffect(() => {
    let cancelled = false;
    if (!entry) {
      setStatus('error');
      return undefined;
    }
    setStatus('loading');
    setModel(null);
    setActivePairKey(null);
    setMeasure(null);
    setMeasureMode(false);
    loadStructure(entry)
      .then((parsed) => {
        if (cancelled) return;
        const stored = readViewState(entry.id);
        const restoredHidden = stored && Array.isArray(stored.hidden)
          ? stored.hidden.filter((id) => parsed.chains.some((chain) => chain.id === id))
          : [];
        const hiddenSet = new Set(restoredHidden.length >= parsed.chains.length ? [] : restoredHidden);
        let restoredSelected = stored && stored.selected >= 0 && stored.selected < parsed.residues.length
          ? stored.selected
          : -1;
        if (restoredSelected >= 0 && hiddenSet.has(parsed.residues[restoredSelected].chain)) restoredSelected = -1;
        setModel(parsed);
        setSelected(restoredSelected);
        setRepresentation(stored && REPRESENTATIONS.includes(stored.representation) ? stored.representation : 'cartoon');
        setColorMode(stored && COLOR_MODES.includes(stored.colorMode) ? stored.colorMode : 'chain');
        setHiddenChains(hiddenSet);
        setTab('overview');
        setStatus('ready');
      })
      .catch(() => {
        if (cancelled) return;
        setModel(null);
        setStatus('error');
      });
    return () => { cancelled = true; };
  }, [entry && entry.id, entry && entry.text]);

  React.useEffect(() => {
    if (!model || !entry) return;
    const stored = readViewState(entry.id);
    if (stored && stored.camera && viewerApi.current) viewerApi.current.applyCamera(stored.camera);
  }, [model, entry]);

  React.useEffect(() => {
    if (!model || !entry || entry.local) return undefined;
    const save = () => {
      writeViewState(entry.id, {
        representation, colorMode, selected, hidden: [...hiddenChains],
        style, showWaters, camera: cameraSnapshot.current,
      });
    };
    save();
    return save;
  }, [model, entry, representation, colorMode, selected, hiddenChains, style, showWaters]);

  React.useEffect(() => {
    writeSettings({ style, showWaters });
  }, [style, showWaters]);

  React.useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(null), 3400);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const showToast = (text) => setToast({ text, at: Date.now() });

  const handleCopy = async () => {
    if (!model) return;
    const ok = await copyText(structureSummary(model));
    showToast(ok ? t('copied') : t('copyFailed'));
  };

  const handleCopyState = async () => {
    if (!model) return;
    const camera = viewerApi.current && viewerApi.current.getCamera ? viewerApi.current.getCamera() : null;
    const state = {
      pdb: model.id, representation, colorMode, selected, hidden: [...hiddenChains],
      style, showWaters, camera,
    };
    const ok = await copyText(JSON.stringify(state));
    showToast(ok ? t('stateCopied') : t('copyFailed'));
  };

  const applyViewState = (state) => {
    if (!state || typeof state !== 'object') return false;
    if (REPRESENTATIONS.includes(state.representation)) setRepresentation(state.representation);
    if (COLOR_MODES.includes(state.colorMode)) setColorMode(state.colorMode);
    if (Array.isArray(state.hidden)) {
      const hidden = state.hidden.filter((id) => model.chains.some((chain) => chain.id === id));
      setHiddenChains(new Set(hidden.length >= model.chains.length ? [] : hidden));
    }
    if (Number.isInteger(state.selected) && state.selected >= 0 && state.selected < model.residues.length) {
      setSelected(state.selected);
    }
    if (state.style === 'modern' || state.style === 'paper' || state.style === 'classic') setStyle(state.style);
    if (typeof state.showWaters === 'boolean') setShowWaters(state.showWaters);
    if (state.camera && viewerApi.current) viewerApi.current.applyCamera(state.camera);
    return true;
  };

  const handleRestoreView = async () => {
    let state = null;
    try {
      const text = await navigator.clipboard.readText();
      const parsed = JSON.parse(text);
      if (parsed && typeof parsed === 'object' && (parsed.camera || parsed.representation)) state = parsed;
    } catch (error) {
      /* no clipboard permission, or the text is not a view state */
    }
    if (!state) state = readViewState(entry.id);
    if (!applyViewState(state)) {
      showToast(t('stateInvalid'));
      return;
    }
    showToast(t('stateApplied'));
  };

  const handleExport = async () => {
    const api = viewerApi.current;
    if (!api || !model) return;
    const url = await api.exportPng();
    if (!url) {
      showToast(t('exportFailed'));
      return;
    }
    downloadImage(url, (model.id || (entry && entry.id) || 'structure') + '.png');
    showToast(t('exported'));
  };

  // What the agent needs to "see" of the current workspace (PyMolAI-style
  // workspace awareness), written in the prompt language the agent reads.
  const workspaceLines = (focusResidue) => {
    const lines = [];
    if (focusResidue != null && model && model.residues[focusResidue]) {
      const residue = model.residues[focusResidue];
      lines.push(`selected residue: chain ${residue.chain} ${residue.name} ${residue.resSeq}`
        + ` (${residue.ss === 'H' ? 'helix' : residue.ss === 'E' ? 'sheet' : 'loop'}, mean B ${residue.bAvg.toFixed(1)})`);
      const neighbours = residueNeighbours(model, focusResidue, 4).slice(0, 8);
      if (neighbours.length) {
        lines.push('contacts within 4 A: ' + neighbours.map((item) => {
          const near = model.residues[item.residueIndex];
          return `${near.chain} ${near.name} ${near.resSeq} ${item.distance.toFixed(1)} A`;
        }).join('; '));
      }
    }
    if (activePair) {
      lines.push(`focused interface: chains ${activePair.a}-${activePair.b}`
        + ` (${activePair.residuesA.length}+${activePair.residuesB.length} interface residues,`
        + ` closest ${activePair.minDistance.toFixed(2)} A)`);
    }
    if (measure && measure.a != null && measure.b != null && model) {
      const distance = atomPairDistance(model, measure.a, measure.b);
      if (distance != null) lines.push(`measured distance: ${distance.toFixed(2)} A`);
    }
    if (hiddenChains.size) lines.push(`hidden chains: ${[...hiddenChains].join(', ')}`);
    lines.push(`display: ${style} style, ${colorMode} colouring, ${representation} representation,`
      + ` waters ${showWaters ? 'shown' : 'hidden'}`);
    return lines;
  };

  const openAgentDraft = async (prompt) => {
    const workspace = pluginCtx ? pluginCtx.get('uiWorkspace') : null;
    if (workspace && typeof workspace.startSession === 'function') {
      try {
        workspace.startSession(undefined, { prompt, whenDraftExists: 'append' });
        if (layoutHandle) layoutHandle.selectPanel('conversation');
        showToast(t('draftCreated'));
        return;
      } catch (error) {
        /* fall back to the clipboard */
      }
    }
    const ok = await copyText(prompt);
    showToast(ok ? t('copied') : t('copyFailed'));
  };

  const buildPrompt = (intro, focusResidue) => {
    const blocks = [intro, structureSummary(model)];
    const context = workspaceLines(focusResidue);
    if (context.length) blocks.push('Workspace state:\n' + context.join('\n'));
    return blocks.join('\n\n');
  };

  const handleAsk = async () => {
    if (!model) return;
    await openAgentDraft(buildPrompt(t('askIntro'), selected));
  };

  const handleAskSite = async (residueIndex) => {
    if (!model) return;
    await openAgentDraft(buildPrompt(t('askSiteIntro'), residueIndex));
  };

  const handleImport = async (event) => {
    const input = event.target;
    const file = input.files && input.files[0];
    input.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      if (!text.trim()) {
        showToast(t('importEmpty'));
        return;
      }
      const parsed = parsePdb(text);
      if (!parsed.atoms.length) {
        showToast(t('importError'));
        return;
      }
      localCounter += 1;
      const id = 'L' + localCounter;
      const fileLabel = file.name.replace(/\.[^.]+$/, '');
      const loaded = {
        id,
        title: parsed.title || file.name,
        name: { zh: fileLabel, en: fileLabel },
        method: parsed.method,
        resolution: parsed.resolution,
        deposited: parsed.deposited,
        chains: parsed.chains.length,
        residues: parsed.counts.residues,
        atoms: parsed.counts.atoms,
        ligands: parsed.counts.ligands,
        text,
        local: true,
      };
      modelCache.set(id, parsed);
      setImported((previous) => [loaded].concat(previous).slice(0, 4));
      setActiveId(id);
    } catch (error) {
      showToast(t('importError'));
    }
  };

  const handlePick = (residueIndex) => {
    setSelected((current) => toggleResidueSelection(current, residueIndex));
    setTab('residue');
  };

  const handleFocusPair = (pair) => {
    setActivePairKey(pair.key);
    setHiddenChains((previous) => {
      const next = new Set(previous);
      next.delete(pair.a);
      next.delete(pair.b);
      return next;
    });
    setTab('interfaces');
    if (viewerApi.current) viewerApi.current.focusInterface(pair);
  };

  const handleIsolate = (pair) => {
    const next = new Set();
    for (const chain of model.chains) {
      if (chain.id !== pair.a && chain.id !== pair.b) next.add(chain.id);
    }
    setHiddenChains(next);
    setActivePairKey(pair.key);
    setTab('interfaces');
    if (viewerApi.current) viewerApi.current.focusInterface(pair);
  };

  const handleToggleChain = (id) => {
    const visible = model.chains.filter((chain) => !hiddenChains.has(chain.id));
    if (!hiddenChains.has(id) && visible.length <= 1) return;
    setHiddenChains((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      if (next.size >= model.chains.length) return previous;
      return next;
    });
    if (!hiddenChains.has(id)) {
      if (measure) {
        const a = model.atoms[measure.a];
        const b = measure.b != null ? model.atoms[measure.b] : null;
        if ((a && a.chain === id) || (b && b.chain === id)) setMeasure(null);
      }
    }
    setActivePairKey((current) => {
      if (!current) return current;
      const [left, right] = current.split('|');
      return left === id || right === id ? null : current;
    });
    setSelected((current) => (current >= 0 && model.residues[current] && model.residues[current].chain === id
      ? -1
      : current));
  };

  const handleMeasureToggle = () => {
    setMeasureMode((previous) => {
      if (!previous) setMeasure(null);
      return !previous;
    });
  };

  const handleMeasureAtom = (atomIndex) => {
    setMeasure((previous) => {
      if (!previous || previous.a == null || previous.b != null) return { a: atomIndex, b: null };
      return { a: previous.a, b: atomIndex };
    });
  };

  const handleReset = () => {
    setSpin(false);
    setMeasureMode(false);
    setMeasure(null);
    setActivePairKey(null);
    setHiddenChains(new Set());
    if (viewerApi.current) viewerApi.current.reset();
  };

  const handleFocusResidue = (index) => {
    if (viewerApi.current) viewerApi.current.focusResidue(index);
  };

  const tabs = [
    { id: 'overview', label: t('tabOverview') },
    { id: 'sequence', label: t('tabSequence') },
    { id: 'residue', label: t('tabResidue') },
    { id: 'interfaces', label: t('tabInterfaces') },
  ];
  const tabBody = {
    overview: h(OverviewTab, { model, missing }),
    sequence: h(SequenceTab, { model, selected, onSelect: setSelected, missing, style }),
    residue: h(ResidueTab, {
      model, selected, onSelect: setSelected, onFocus: handleFocusResidue, onAskSite: handleAskSite,
    }),
    interfaces: h(InterfaceTab, {
      model, pairs: visibleInterfaces, activeKey: activePairKey, loading: interfacesLoading,
      onFocus: handleFocusPair, onIsolate: handleIsolate, style,
    }),
  };

  return h('div', { className: 'pw-root' },
    h('header', { className: 'pw-head' },
      h('div', { className: 'pw-head-title', 'data-window-drag': true },
        h('h1', null, t('title')),
        h('span', { className: 'pw-tagline' }, t('tagline')),
      ),
      h('div', { className: 'pw-head-actions' },
        h('button', { type: 'button', className: 'pw-btn', disabled: !model, onClick: handleRestoreView },
          t('restoreView')),
        h('button', { type: 'button', className: 'pw-btn', disabled: !model, onClick: handleCopyState },
          t('copyState')),
        h('button', { type: 'button', className: 'pw-btn', disabled: !model, onClick: handleCopy },
          t('copySummary')),
        h('button', { type: 'button', className: 'pw-btn', disabled: !model, onClick: handleExport },
          t('exportPng')),
        h('button', { type: 'button', className: 'pw-btn pw-btn-accent', disabled: !model, onClick: handleAsk },
          t('askAgent')),
      ),
    ),
    h('div', { className: 'pw-grid' },
      h('aside', { className: 'pw-rail' },
        h('div', { className: 'pw-rail-head' },
          h('h2', null, t('listTitle')),
          h('span', { className: 'pw-count' }, String(list.length)),
        ),
        h('ul', { className: 'pw-list' },
          list.map((item) => h('li', { key: item.id },
            h('button', {
              type: 'button',
              className: 'pw-item',
              title: item.note ? localized(item.note) : undefined,
              'aria-current': item.id === activeId ? 'true' : 'false',
              onClick: () => setActiveId(item.id),
            },
            h('span', { className: 'pw-item-id' }, item.id.toUpperCase()),
            h('span', { className: 'pw-item-text' },
              h('span', { className: 'pw-item-name' }, localized(item.name)),
              h('span', { className: 'pw-item-meta' },
                formatResolution(item.resolution) + ' · ' + item.chains + ' ' + t('chainColumn') +
                  ' · ' + formatNumber(item.residues) + ' ' + t('fieldResidues') +
                  (item.local ? ' · ' + t('localStructure') : '')),
            ),
            ),
          )),
        ),
        h('div', { className: 'pw-rail-foot' },
          h('button', {
            type: 'button', className: 'pw-btn',
            onClick: () => { if (fileRef.current) fileRef.current.click(); },
          }, t('importButton')),
          h('input', {
            ref: fileRef,
            type: 'file',
            accept: '.pdb,.ent,.txt',
            style: { display: 'none' },
            onChange: handleImport,
          }),
          h('p', { className: 'pw-note' }, t('importHint')),
          h('p', { className: 'pw-note' }, t('listNote')),
        ),
      ),
      h('section', { className: 'pw-stage' },
        model
          ? h(React.Fragment, null,
            h(ChainBar, {
              model, hiddenChains, activePair, style,
              onToggle: handleToggleChain,
              onAll: () => { setHiddenChains(new Set()); setActivePairKey(null); },
              onClearPair: () => setActivePairKey(null),
            }),
            h(Viewer, {
              key: model.id + ':' + (entry ? entry.id : ''),
              model,
              entry,
              representation,
              colorMode,
              selected,
              hiddenChains,
              highlight,
              measure,
              measureMode,
              spin,
              focusActive: Boolean(activePair),
              style,
              showWaters,
              onCamera: (state) => { cameraSnapshot.current = state; },
              onPick: handlePick,
              onMeasureAtom: handleMeasureAtom,
              onEscape: () => { setMeasureMode(false); setMeasure(null); },
              apiRef: viewerApi,
            }, h(ViewerToolbar, {
              model,
              representation,
              colorMode,
              spin,
              measure,
              measureMode,
              onRepresentation: setRepresentation,
              onColorMode: setColorMode,
              onSpin: setSpin,
              onReset: handleReset,
              onFit: () => { if (viewerApi.current) viewerApi.current.fitView(); },
              onMeasureToggle: handleMeasureToggle,
              onMeasureClear: () => setMeasure(null),
              style,
              showWaters,
              onStyle: setStyle,
              onWaters: setShowWaters,
            })),
          )
          : h('div', { className: 'pw-canvas-wrap' },
            h('div', { className: 'pw-state' },
              h('strong', null, status === 'error' ? t('loadError') : t('loading')),
              h('span', null, entry ? localized(entry.name) : ''),
            ),
          ),
      ),
      h('aside', { className: 'pw-info' },
        h('div', {
          className: 'pw-tabs',
          role: 'tablist',
          'aria-label': t('title'),
          onKeyDown: (event) => {
            const index = tabs.findIndex((item) => item.id === tab);
            let next = index;
            if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
            else if (event.key === 'ArrowLeft') next = (index + tabs.length - 1) % tabs.length;
            else if (event.key === 'Home') next = 0;
            else if (event.key === 'End') next = tabs.length - 1;
            else return;
            event.preventDefault();
            setTab(tabs[next].id);
            const button = tabRefs.current[next];
            if (button && typeof button.focus === 'function') button.focus();
          },
        },
        tabs.map((item, index) => h('button', {
          key: item.id,
          ref: (node) => { tabRefs.current[index] = node; },
          type: 'button',
          role: 'tab',
          id: 'pw-tab-' + item.id,
          'aria-selected': item.id === tab ? 'true' : 'false',
          'aria-controls': 'pw-panel-' + item.id,
          tabIndex: item.id === tab ? 0 : -1,
          className: 'pw-tab',
          onClick: () => setTab(item.id),
        }, item.label)),
        ),
        h('div', { className: 'pw-info-body' },
          model
            ? tabs.map((item) => h('div', {
              key: item.id,
              id: 'pw-panel-' + item.id,
              role: 'tabpanel',
              'aria-labelledby': 'pw-tab-' + item.id,
              hidden: item.id !== tab,
            }, tabBody[item.id]))
            : h('p', { className: 'pw-empty' }, status === 'error' ? t('loadError') : t('loading')),
        ),
      ),
    ),
    toast ? h('div', { className: 'pw-toast', role: 'status' }, toast.text) : null,
  );
}
