// Plugin wiring: one left-rail entry, one main panel, one set of dictionaries.

let pluginCtx = null;
let layoutHandle = null;
let localeEvents = null;

function syncLanguage() {
  try {
    const snapshot = pluginCtx && pluginCtx.locale ? pluginCtx.locale.getLocale() : null;
    // LocaleSnapshot is { active, locales, revision }.
    const raw = snapshot && (snapshot.active || snapshot.locale || snapshot.id);
    setLocale(raw || 'en');
  } catch (error) {
    setLocale('en');
  }
}

function apply(ctx) {
  pluginCtx = ctx;
  localeEvents = ctx.locale;

  ctx.effect(() => {
    const offDictionary = ctx.locale.register(NS, DICT);
    syncLanguage();
    const offSubscribe = ctx.locale.subscribe(() => syncLanguage());
    return () => {
      if (typeof offSubscribe === 'function') offSubscribe();
      if (typeof offDictionary === 'function') offDictionary();
    };
  }, 'protein-workbench: dictionaries');

  ctx.effect(() => {
    if (typeof document === 'undefined' || !document.head) return undefined;
    const style = document.createElement('style');
    style.textContent = STYLES;
    document.head.appendChild(style);
    return () => style.remove();
  }, 'protein-workbench: styles');

  ctx.inject(['layout'], (layoutCtx) => {
    layoutHandle = layoutCtx.layout;
    layoutCtx.effect(() => () => { layoutHandle = null; }, 'protein-workbench: layout handle');
  });

  const offPage = ctx.slots.register({ name: 'main', key: PANEL_ID, locale: NS }, WorkbenchPage);
  const offRow = ctx.slots.register({
    name: 'sidebar.panellist', id: PANEL_ID, order: 13, label: () => t('title'), locale: NS,
  }, Glyph);

  // Leaving the panel selected after an unload would show an empty main area.
  ctx.effect(() => () => {
    if (layoutHandle && layoutHandle.panelInfo
        && layoutHandle.panelInfo.getSnapshot().activePanelId === PANEL_ID) {
      layoutHandle.selectPanel(null);
    }
    if (typeof offPage === 'function') offPage();
    if (typeof offRow === 'function') offRow();
  }, 'protein-workbench: panel and rail entry');
}

// Render tests drive the components without a browser; the hook is inert
// unless the test harness sets the flag before loading this module.
if (globalThis.__PROTEIN_WORKBENCH_TEST__) {
  globalThis.__PROTEIN_WORKBENCH_TEST__.components = {
    WorkbenchPage, OverviewTab, SequenceTab, ResidueTab, InterfaceTab, ChainBar,
    Viewer, ViewerToolbar, Legend,
  };
  globalThis.__PROTEIN_WORKBENCH_TEST__.styles = STYLES;
  globalThis.__PROTEIN_WORKBENCH_TEST__.dictionary = DICT;
  globalThis.__PROTEIN_WORKBENCH_TEST__.structures = STRUCTURES;
  globalThis.__PROTEIN_WORKBENCH_TEST__.setLocale = setLocale;
  globalThis.__PROTEIN_WORKBENCH_TEST__.palettes = { chainColor, ssColor, waterColor };
  globalThis.__PROTEIN_WORKBENCH_TEST__.applyRendererState = applyRendererState;
  globalThis.__PROTEIN_WORKBENCH_TEST__.toggleResidueSelection = toggleResidueSelection;
}
