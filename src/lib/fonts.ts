import localFamilies from 'virtual:local-fonts';
import type { LocalFontFace, LocalFontFamily } from '../../vite-plugins/localFonts';
import { FONTS } from '../model/defaults';
import { clearMeasureCache } from './textLayout';

/** Fonts the user copied into the project's fonts/ folder. */
export const LOCAL_FONTS: LocalFontFamily[] = localFamilies;

/** CSS font-family value for a local font, with a fallback while it loads. */
export const localFontValue = (family: string) => `"${family}", Arial, sans-serif`;

/** First family named in a CSS font-family list, without quotes. */
export const primaryFamily = (value: string) => value.split(',')[0].trim().replace(/^["']|["']$/g, '');

/** Options for the Font picker: the built-in fonts, then the user's own. */
export function fontOptions(current?: string): { value: string; label: string }[] {
  const opts = [
    ...FONTS.map((f) => ({ value: f.value, label: f.label })),
    ...LOCAL_FONTS.map((f) => ({ value: localFontValue(f.family), label: f.family })),
  ];
  if (current && !opts.some((o) => o.value === current)) opts.push({ value: current, label: `${primaryFamily(current)} (not in fonts folder)` });
  return opts;
}

/** Registers every local font with the page. Calls `onReady` once they've loaded, so text can be re-measured. */
export async function loadLocalFonts(onReady: () => void) {
  if (!LOCAL_FONTS.length || typeof FontFace === 'undefined') return;
  const loads: Promise<unknown>[] = [];
  for (const fam of LOCAL_FONTS) {
    for (const f of fam.faces) {
      const face = new FontFace(fam.family, `url("${f.url}") format("${f.format}")`, { weight: String(f.weight), style: f.style });
      document.fonts.add(face);
      loads.push(face.load().catch((e) => console.warn(`Could not load font ${f.file}:`, e)));
    }
  }
  await Promise.all(loads);
  clearMeasureCache();
  onReady();
}

/** Local font families used by these font-family values. */
export function usedLocalFonts(values: Iterable<string>): LocalFontFamily[] {
  const wanted = new Set([...values].map(primaryFamily));
  return LOCAL_FONTS.filter((f) => wanted.has(f.family));
}

const bytesCache = new Map<string, Promise<ArrayBuffer>>();

export function fontBytes(face: LocalFontFace): Promise<ArrayBuffer> {
  let p = bytesCache.get(face.url);
  if (!p) {
    p = fetch(face.url).then((r) => {
      if (!r.ok) throw new Error(`Could not read font ${face.file}`);
      return r.arrayBuffer();
    });
    p.catch(() => bytesCache.delete(face.url));
    bytesCache.set(face.url, p);
  }
  return p;
}

export function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** @font-face rules with the font files inlined, so an exported SVG (or PNG) shows the right fonts anywhere. */
export async function embeddedFontCss(families: LocalFontFamily[]): Promise<string> {
  const rules: string[] = [];
  for (const fam of families) {
    for (const f of fam.faces) {
      const data = toBase64(await fontBytes(f));
      rules.push(`@font-face{font-family:"${fam.family}";font-weight:${f.weight};font-style:${f.style};src:url(data:font/${f.format === 'truetype' ? 'ttf' : f.format === 'opentype' ? 'otf' : f.format};base64,${data}) format("${f.format}");}`);
    }
  }
  return rules.join('\n');
}
