// Shared helpers: locale lookup, palettes, colour tokens and data decoding.

let localeId = 'en';

function normalizeLocale(raw) {
  const value = String(raw || '').toLowerCase();
  if (value.startsWith('zh')) return 'zh';
  if (value.startsWith('en')) return 'en';
  return localeId;
}

function setLocale(raw) {
  localeId = normalizeLocale(raw);
}

/** Translate one key; unknown keys degrade to the English string, then the key. */
function t(key, vars) {
  const dict = DICT[localeId] || DICT.en;
  let value = dict[key];
  if (value === undefined) value = DICT.en[key];
  if (value === undefined) value = key;
  if (vars) {
    for (const name of Object.keys(vars)) {
      value = value.split('{' + name + '}').join(String(vars[name]));
    }
  }
  return value;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function formatNumber(value, digits = 0) {
  if (!Number.isFinite(value)) return '—';
  return value.toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

function formatAngle(value) {
  return Number.isFinite(value) ? value.toFixed(1) + '°' : '—';
}

/** Parse `#rgb`, `#rrggbb`, `rgb()/rgba()` into 0..1 floats. */
function parseColor(raw) {
  if (!raw) return null;
  const text = raw.trim();
  if (text.startsWith('#')) {
    const hex = text.slice(1);
    if (hex.length === 3) {
      return [0, 1, 2].map((index) => Number.parseInt(hex[index] + hex[index], 16) / 255);
    }
    if (hex.length === 6 || hex.length === 8) {
      return [0, 1, 2].map((index) => Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16) / 255);
    }
    return null;
  }
  const match = text.match(/^rgba?\(([^)]+)\)$/i);
  if (match) {
    const parts = match[1].split(/[\s,/]+/).filter(Boolean);
    if (parts.length >= 3) {
      const channels = parts.slice(0, 3).map((part) => {
        const number = Number.parseFloat(part);
        return Number.isFinite(number) ? number / 255 : 0;
      });
      return channels;
    }
  }
  return null;
}

/**
 * Resolve one `--dsw-alias-*` token into RGB.
 *
 * DSH declares these tokens on `body` (light) and `body[data-ds-dark-theme]`
 * (dark), not on `:root`, so the lookup starts at the host element: custom
 * properties are inherited, and their computed value already substitutes the
 * `var()` chains the theme uses.
 */
function resolveToken(host, token, fallback) {
  if (!host || !host.ownerDocument || typeof getComputedStyle !== 'function') return fallback;
  const declared = getComputedStyle(host).getPropertyValue(token);
  const parsed = parseColor(declared);
  if (parsed) return parsed;
  const parent = host.parentElement;
  if (!parent) return fallback;
  const probe = host.ownerDocument.createElement('span');
  probe.setAttribute('aria-hidden', 'true');
  probe.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;opacity:0;pointer-events:none';
  probe.style.color = 'var(' + token + ')';
  parent.appendChild(probe);
  const computed = getComputedStyle(probe).color;
  probe.remove();
  return parseColor(computed) || fallback;
}

const DEFAULT_ACCENT = [0.30, 0.62, 1.0];

function isDarkTheme(host) {
  const background = resolveToken(host, '--dsw-alias-bg-base', null);
  if (background) {
    const luminance = 0.2126 * background[0] + 0.7152 * background[1] + 0.0722 * background[2];
    return luminance < 0.45;
  }
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  }
  return true;
}

function themeColors(host) {
  const dark = isDarkTheme(host);
  // The canvas draws on the document-preview surface: a step away from the
  // panel background, which keeps the viewport visible in the light theme.
  const background = resolveToken(
    host,
    '--dsw-alias-bg-document-preview',
    resolveToken(host, '--dsw-alias-bg-base', dark ? [0.055, 0.06, 0.075] : [0.9, 0.91, 0.93]),
  );
  const accent = resolveToken(host, '--dsw-alias-brand-primary', DEFAULT_ACCENT);
  const label = resolveToken(host, '--dsw-alias-label-primary', dark ? [0.93, 0.94, 0.95] : [0.12, 0.13, 0.15]);
  const overlay = resolveToken(host, '--dsw-alias-bg-overlay', dark ? [0.1, 0.11, 0.13] : [0.95, 0.96, 0.97]);
  return { background, accent, label, overlay, dark };
}

function mixColor(a, b, tValue) {
  const amount = clamp(tValue, 0, 1);
  return [
    a[0] + (b[0] - a[0]) * amount,
    a[1] + (b[1] - a[1]) * amount,
    a[2] + (b[2] - a[2]) * amount,
  ];
}

function cssRgb(color, alpha) {
  const channels = color.map((value) => Math.round(clamp(value, 0, 1) * 255));
  if (alpha === undefined) return 'rgb(' + channels.join(', ') + ')';
  return 'rgba(' + channels.join(', ') + ', ' + alpha + ')';
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (error) {
    /* fall through to the selection path */
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.top = '-1000px';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch (error) {
    return false;
  }
}

const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function base64ToBytes(text) {
  const clean = String(text).replace(/[^A-Za-z0-9+/=]/g, '');
  const padding = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  const length = (clean.length / 4) * 3 - padding;
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (let index = 0; index < clean.length; index += 4) {
    const a = BASE64_ALPHABET.indexOf(clean[index]);
    const b = BASE64_ALPHABET.indexOf(clean[index + 1]);
    const c = BASE64_ALPHABET.indexOf(clean[index + 2]);
    const d = BASE64_ALPHABET.indexOf(clean[index + 3]);
    bytes[offset++] = (a << 2) | (b >> 4);
    if (offset < length) bytes[offset++] = ((b & 15) << 4) | (c >> 2);
    if (offset < length) bytes[offset++] = ((c & 3) << 6) | d;
  }
  return bytes;
}

/** Inflate one embedded structure: base64 → gzip → UTF-8 text. */
async function decodeEmbedded(base64) {
  const bytes = base64ToBytes(base64);
  if (typeof DecompressionStream !== 'function') {
    throw new Error('decompression-unavailable');
  }
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).text();
}

const modelCache = new Map();

/** Decode, parse and cache one structure for the rest of the session. */
async function loadStructure(entry) {
  if (modelCache.has(entry.id)) return modelCache.get(entry.id);
  const text = entry.text !== undefined ? entry.text : await decodeEmbedded(entry.gz);
  const model = parsePdb(text);
  if (!model.atoms.length) throw new Error('no-atoms');
  modelCache.set(entry.id, model);
  return model;
}
