import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, extname } from 'node:path';
import type { Plugin } from 'vite';

/**
 * Makes the font files in ./fonts usable in the app.
 *
 * Exposes `virtual:local-fonts` (the families found, read from each font's own
 * name table) and serves the files at ./local-fonts/<file> in dev and in builds.
 * Adding or removing a font while `npm start` runs reloads the page.
 */

export interface LocalFontFace {
  file: string;
  url: string;
  weight: number;
  style: 'normal' | 'italic';
  format: 'truetype' | 'opentype' | 'woff' | 'woff2';
}

export interface LocalFontFamily {
  family: string;
  faces: LocalFontFace[];
}

const FORMATS: Record<string, LocalFontFace['format']> = {
  '.ttf': 'truetype',
  '.otf': 'opentype',
  '.woff': 'woff',
  '.woff2': 'woff2',
};

const VIRTUAL = 'virtual:local-fonts';
const RESOLVED = '\0' + VIRTUAL;
const URL_DIR = 'local-fonts';

/** Family, weight and italic of a TrueType/OpenType font, or null if it can't be read. */
export function readFontInfo(buf: Buffer): { family: string; weight: number; italic: boolean } | null {
  try {
    const tag = buf.toString('latin1', 0, 4);
    if (tag !== '\0\x01\0\0' && tag !== 'OTTO' && tag !== 'true') return null;
    const numTables = buf.readUInt16BE(4);
    const tables = new Map<string, number>();
    for (let i = 0; i < numTables; i++) {
      const rec = 12 + i * 16;
      tables.set(buf.toString('latin1', rec, rec + 4), buf.readUInt32BE(rec + 8));
    }
    const nameOff = tables.get('name');
    if (nameOff === undefined) return null;
    const count = buf.readUInt16BE(nameOff + 2);
    const strings = nameOff + buf.readUInt16BE(nameOff + 4);
    const names = new Map<number, string>();
    const rank = new Map<number, number>();
    for (let i = 0; i < count; i++) {
      const r = nameOff + 6 + i * 12;
      const platform = buf.readUInt16BE(r);
      const encoding = buf.readUInt16BE(r + 2);
      const lang = buf.readUInt16BE(r + 4);
      const id = buf.readUInt16BE(r + 6);
      const len = buf.readUInt16BE(r + 8);
      const off = strings + buf.readUInt16BE(r + 10);
      if (id !== 1 && id !== 16) continue;
      let text: string | null = null;
      let score = 0;
      if (platform === 3 && (encoding === 1 || encoding === 0)) {
        // UTF-16BE; prefer US English
        const chars: string[] = [];
        for (let j = 0; j + 1 < len; j += 2) chars.push(String.fromCharCode(buf.readUInt16BE(off + j)));
        text = chars.join('');
        score = lang === 0x409 ? 3 : 2;
      } else if (platform === 1 && encoding === 0) {
        text = buf.toString('latin1', off, off + len);
        score = 1;
      }
      if (text && score > (rank.get(id) ?? 0)) {
        names.set(id, text.trim());
        rank.set(id, score);
      }
    }
    // the "typographic" family (16) groups Light/Semibold/... under one name
    const family = names.get(16) || names.get(1);
    if (!family) return null;
    let weight = 400;
    let italic = false;
    const os2 = tables.get('OS/2');
    if (os2 !== undefined) {
      weight = buf.readUInt16BE(os2 + 4) || 400;
      italic = (buf.readUInt16BE(os2 + 62) & 1) === 1;
    }
    return { family, weight, italic };
  } catch {
    return null;
  }
}

/** Guess from a file name like "Roboto-BoldItalic.woff2" when the font itself can't be read. */
function guessFromName(file: string): { family: string; weight: number; italic: boolean } {
  const base = file.replace(/\.[^.]+$/, '');
  const [fam, style = ''] = base.split('-');
  const s = style.toLowerCase();
  const weight = /black|heavy/.test(s) ? 900 : /extrabold/.test(s) ? 800 : /semibold|demibold/.test(s) ? 600
    : /bold/.test(s) ? 700 : /medium/.test(s) ? 500 : /extralight/.test(s) ? 200 : /light/.test(s) ? 300 : /thin/.test(s) ? 100 : 400;
  return { family: fam.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ').trim() || base, weight, italic: /italic|oblique/.test(s) };
}

export function scanFonts(dir: string): LocalFontFamily[] {
  if (!existsSync(dir)) return [];
  const byFamily = new Map<string, LocalFontFace[]>();
  for (const file of readdirSync(dir).sort()) {
    const format = FORMATS[extname(file).toLowerCase()];
    if (!format) continue;
    const info = (format === 'truetype' || format === 'opentype' ? readFontInfo(readFileSync(join(dir, file))) : null) ?? guessFromName(file);
    const faces = byFamily.get(info.family) ?? [];
    faces.push({ file, url: `./${URL_DIR}/${encodeURIComponent(file)}`, weight: info.weight, style: info.italic ? 'italic' : 'normal', format });
    byFamily.set(info.family, faces);
  }
  return [...byFamily].map(([family, faces]) => ({ family, faces })).sort((a, b) => a.family.localeCompare(b.family));
}

export function localFonts(dir: string): Plugin {
  return {
    name: 'local-fonts',
    resolveId: (id) => (id === VIRTUAL ? RESOLVED : null),
    load(id) {
      if (id !== RESOLVED) return null;
      return `export default ${JSON.stringify(scanFonts(dir))};`;
    },
    configureServer(server) {
      server.watcher.add(dir);
      const refresh = (path: string) => {
        if (!path.startsWith(dir)) return;
        const mod = server.moduleGraph.getModuleById(RESOLVED);
        if (mod) server.moduleGraph.invalidateModule(mod);
        server.ws.send({ type: 'full-reload' });
      };
      server.watcher.on('add', refresh);
      server.watcher.on('unlink', refresh);
      server.middlewares.use(`/${URL_DIR}/`, (req, res, next) => {
        const name = decodeURIComponent((req.url ?? '').split('?')[0].replace(/^\//, ''));
        const ext = extname(name).toLowerCase();
        if (!FORMATS[ext] || name.includes('/') || name.includes('\\') || !existsSync(join(dir, name))) return next();
        res.setHeader('Content-Type', `font/${ext.slice(1)}`);
        res.end(readFileSync(join(dir, name)));
      });
    },
    generateBundle() {
      for (const fam of scanFonts(dir)) {
        for (const f of fam.faces) this.emitFile({ type: 'asset', fileName: `${URL_DIR}/${f.file}`, source: readFileSync(join(dir, f.file)) });
      }
    },
  };
}
