import { describe, expect, it } from 'vitest';
import { existsSync, mkdtempSync, copyFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { scanFonts } from '../vite-plugins/localFonts';

const dejavu = '/usr/share/fonts/truetype/dejavu';

describe('local fonts folder', () => {
  it.runIf(existsSync(dejavu))('reads family, weight and style from the font files', () => {
    const dir = mkdtempSync(join(tmpdir(), 'fonts-'));
    copyFileSync(join(dejavu, 'DejaVuSerif.ttf'), join(dir, 'a.ttf'));
    copyFileSync(join(dejavu, 'DejaVuSerif-Bold.ttf'), join(dir, 'b.ttf'));
    writeFileSync(join(dir, 'notes.txt'), 'ignored');
    const fams = scanFonts(dir);
    expect(fams.map((f) => f.family)).toEqual(['DejaVu Serif']);
    expect(fams[0].faces.map((f) => [f.file, f.weight, f.style, f.format])).toEqual([
      ['a.ttf', 400, 'normal', 'truetype'],
      ['b.ttf', 700, 'normal', 'truetype'],
    ]);
  });
  it('falls back to the file name for fonts it cannot read', () => {
    const dir = mkdtempSync(join(tmpdir(), 'fonts-'));
    writeFileSync(join(dir, 'OpenSans-BoldItalic.woff2'), 'x');
    expect(scanFonts(dir)).toEqual([{ family: 'Open Sans', faces: [{ file: 'OpenSans-BoldItalic.woff2', url: './local-fonts/OpenSans-BoldItalic.woff2', weight: 700, style: 'italic', format: 'woff2' }] }]);
  });
  it('returns nothing when the folder is missing', () => {
    expect(scanFonts('/nonexistent/fonts')).toEqual([]);
  });
});
