import { useEffect, useMemo, useState, type DragEvent } from 'react';
import { addShapeAt, freeSpotNearCenter, useApp } from '../store';
import { LIBRARY, SHAPES, shapePath } from '../model/shapes';
import type { IconData, ShapeStyle, ShapeType } from '../model/types';
import { LIBRARY_MIME, importImageFiles, pickFiles, type LibraryDragPayload } from '../lib/io';
import { ICON_SETS, iconKeywords, iconNames, loadSet, searchIcons, toIconData, type IconifyJSON } from '../lib/icons';
import { Icon } from './ui';

const SHORTCUT: Partial<Record<ShapeType, string>> = { rectangle: 'R', ellipse: 'O', diamond: 'D', note: 'N' };

function startDrag(e: DragEvent, payload: LibraryDragPayload) {
  e.dataTransfer.setData(LIBRARY_MIME, JSON.stringify(payload));
  e.dataTransfer.effectAllowed = 'copy';
}

function ShapePreview({ type }: { type: ShapeType }) {
  const def = SHAPES[type];
  const k = Math.min(34 / def.defaultSize.w, 26 / def.defaultSize.h);
  const w = def.defaultSize.w * k;
  const h = def.defaultSize.h * k;
  if (type === 'text') {
    return (
      <svg width="40" height="30" viewBox="0 0 40 30"><text x="20" y="20" textAnchor="middle" fontSize="15" fontFamily="Georgia, serif" fill="currentColor">Aa</text></svg>
    );
  }
  const extra = def.extra?.(w, h);
  return (
    <svg width="40" height="30" viewBox={`-3 -2 40 30`}>
      <g transform={`translate(${(34 - w) / 2} ${(26 - h) / 2})`}>
        <path d={shapePath(type, w, h)} fill={def.style?.fill ?? '#ffffff'} stroke={def.style?.stroke && def.style.stroke !== 'none' ? def.style.stroke : '#475569'} strokeWidth={1.2} strokeLinejoin="round" />
        {extra && <path d={extra} fill="none" stroke={def.style?.stroke ?? '#475569'} strokeWidth={1.2} />}
      </g>
    </svg>
  );
}

function ShapesPanel({ onSearchIcons }: { onSearchIcons: (q: string) => void }) {
  const tool = useApp((s) => s.tool);
  const [filter, setFilter] = useState('');
  const q = filter.trim().toLowerCase();
  const noShapes = !!q && !fileTypesMatch(q) && !'numbers numeros números'.includes(q) && !/^\d+$/.test(q) && LIBRARY.every((cat) => !cat.items.some((i) => i.label.toLowerCase().includes(q)));
  return (
    <div className="panel-scroll">
      <div className="search-box">
        <Icon name="search" size={15} />
        <input
          placeholder="Search shapes and icons"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && noShapes && onSearchIcons(filter)}
        />
      </div>
      {q && (
        <button type="button" className={`wide-btn${noShapes ? ' primary' : ''}`} onClick={() => onSearchIcons(filter)}>
          <Icon name="search" size={15} /> {noShapes ? `No shapes match. Search icons and flags for “${filter.trim()}”` : `Also search icons for “${filter.trim()}”`}
        </button>
      )}
      {LIBRARY.map((cat) => {
        const items = cat.items.filter((i) => !q || i.label.toLowerCase().includes(q));
        if (!items.length) return null;
        return (
          <section key={cat.name} className="lib-section">
            <h3>{cat.name}</h3>
            <div className="shape-grid">
              {items.map((it) => (
                <button
                  type="button"
                  key={cat.name + it.label}
                  className={`shape-tile${tool === it.type ? ' active' : ''}`}
                  title={`${it.label}${SHORTCUT[it.type] ? ` (${SHORTCUT[it.type]})` : ''}. Click to add, or drag onto the canvas`}
                  draggable
                  onDragStart={(e) => startDrag(e, { type: it.type })}
                  onClick={() => addShapeAt(it.type, freeSpotNearCenter())}
                >
                  <ShapePreview type={it.type} />
                  <span>{it.label}</span>
                </button>
              ))}
            </div>
          </section>
        );
      })}
      {fileTypesMatch(q) && <FileTypesSection q={q} />}
      {(!q || 'numbers numeros números'.includes(q) || /^\d+$/.test(q)) && <NumbersSection />}
      <section className="lib-section">
        <h3>Your images</h3>
        <button type="button" className="wide-btn" onClick={async () => importImageFiles(await pickFiles('image/*,.svg'))}>
          <Icon name="image" size={16} /> Import image or SVG…
        </button>
        <p className="muted small">Tip: drop PNG/SVG files (for example from the official AWS, Azure or Google Cloud icon packs) straight onto the canvas.</p>
      </section>
    </div>
  );
}

const BADGE_BLACK: Partial<ShapeStyle> = { fill: '#0f172a', stroke: '#0f172a', textColor: '#ffffff' };
const NUMBERS = Array.from({ length: 20 }, (_, i) => String(i + 1));
const DIGITS = Array.from({ length: 10 }, (_, i) => String(i));
const ICON_NUMBER_SIZE = { w: 40, h: 40 };

/** Circled-number markers: our own 1-20 in white and black, plus the 0-9 circles from Bootstrap Icons and Tabler. */
function NumbersSection() {
  const [sets, setSets] = useState<{ bi?: IconifyJSON; tabler?: IconifyJSON }>({});
  useEffect(() => {
    let alive = true;
    Promise.all([loadSet('bi'), loadSet('tabler')])
      .then(([bi, tabler]) => alive && setSets({ bi, tabler }))
      .catch(() => {});
    return () => { alive = false; };
  }, []);
  const badge = (n: string, black: boolean) => {
    const payload: LibraryDragPayload = { type: 'numberBadge', text: n, style: black ? BADGE_BLACK : undefined };
    return (
      <button
        type="button"
        key={(black ? 'b' : 'w') + n}
        className="icon-tile number-tile"
        title={`Number ${n} (${black ? 'black' : 'white'}). Click to add, or drag onto the canvas`}
        draggable
        onDragStart={(e) => startDrag(e, payload)}
        onClick={() => addShapeAt('numberBadge', freeSpotNearCenter(), payload)}
      >
        <svg width="26" height="26" viewBox="0 0 26 26">
          <circle cx="13" cy="13" r="11.5" fill={black ? '#0f172a' : '#ffffff'} stroke="#0f172a" strokeWidth="1.5" />
          <text x="13" y="13" dy="0.35em" textAnchor="middle" fontSize={n.length > 1 ? 10.5 : 12} fontWeight="bold" fontFamily="Arial, sans-serif" fill={black ? '#ffffff' : '#0f172a'}>{n}</text>
        </svg>
      </button>
    );
  };
  const iconTiles = (set: IconifyJSON | undefined, names: string[]) =>
    set ? names.filter((n) => set.icons[n]).map((n) => {
      const icon = toIconData(set, n);
      return (
        <button
          type="button"
          key={icon.id}
          className="icon-tile number-tile"
          title={`${icon.id}. Click to add, or drag onto the canvas`}
          draggable
          onDragStart={(e) => startDrag(e, { type: 'icon', icon, size: ICON_NUMBER_SIZE })}
          onClick={() => addShapeAt('icon', freeSpotNearCenter(), { icon, size: ICON_NUMBER_SIZE })}
        >
          <IconPreview icon={icon} />
        </button>
      );
    }) : <p className="muted small">Loading…</p>;
  return (
    <section className="lib-section">
      <h3>Numbers</h3>
      <p className="muted small">White, 1–20</p>
      <div className="icon-grid">{NUMBERS.map((n) => badge(n, false))}</div>
      <p className="muted small">Black, 1–20</p>
      <div className="icon-grid">{NUMBERS.map((n) => badge(n, true))}</div>
      <p className="muted small">Bootstrap Icons, 0–9 (MIT)</p>
      <div className="icon-grid">{iconTiles(sets.bi, [...DIGITS.map((d) => `${d}-circle`), ...DIGITS.map((d) => `${d}-circle-fill`)])}</div>
      <p className="muted small">Tabler Icons, 0–9 (MIT)</p>
      <div className="icon-grid">{iconTiles(sets.tabler, [...DIGITS.map((d) => `circle-number-${d}`), ...DIGITS.map((d) => `circle-number-${d}-filled`)])}</div>
    </section>
  );
}

/** Message formats with no icon of their own: a page with an editable label, colored per format. */
const MESSAGE_FORMATS: { label: string; color: string }[] = [
  { label: 'EDI', color: '#2563eb' },
  { label: 'X12', color: '#0f766e' },
  { label: 'EDIFACT', color: '#7c3aed' },
  { label: 'IDoc', color: '#c2410c' },
  { label: 'HL7', color: '#be123c' },
  { label: 'SWIFT', color: '#0369a1' },
  { label: 'AS2', color: '#4d7c0f' },
  { label: 'XSD', color: '#a16207' },
  { label: 'FLAT', color: '#475569' },
  { label: 'FILE', color: '#334155' },
];

const BI_FILETYPES = ['pdf', 'xml', 'json', 'csv', 'txt', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'html', 'css', 'js', 'jsx', 'tsx', 'sql',
  'yml', 'md', 'mdx', 'svg', 'png', 'jpg', 'gif', 'bmp', 'tiff', 'heic', 'raw', 'psd', 'ai', 'exe', 'sh', 'py', 'java', 'cs', 'php', 'rb', 'sass',
  'scss', 'key', 'mp3', 'mp4', 'mov', 'wav', 'aac', 'm4p', 'otf', 'ttf', 'woff'].map((n) => `filetype-${n}`);
const TABLER_FILETYPES = ['pdf', 'xml', 'csv', 'txt', 'doc', 'docx', 'xls', 'ppt', 'html', 'css', 'js', 'jsx', 'ts', 'tsx', 'sql', 'php', 'rs',
  'vue', 'svg', 'png', 'jpg', 'bmp', 'zip'].map((n) => `file-type-${n}`);
const MIT_FILETYPES = ['pdf', 'xml', 'json', 'yaml', 'toml', 'document', 'word', 'powerpoint', 'table', 'markdown', 'html', 'svg', 'image',
  'video', 'audio', 'zip', 'email', 'http', 'database', 'log', 'console', 'settings', 'lock', 'key', 'certificate', 'font', 'javascript',
  'python', 'java'];
const FILE_ICON_SIZE = { w: 48, h: 48 };
const FILE_WORDS = 'file types ficheiros arquivos files formatos formats';

/** Does a Shapes search match anything in the File types section? */
function fileTypesMatch(q: string) {
  return !q || FILE_WORDS.includes(q) || [...MESSAGE_FORMATS.map((f) => f.label.toLowerCase()), ...BI_FILETYPES, ...TABLER_FILETYPES, ...MIT_FILETYPES].some((n) => n.includes(q));
}

function IconTile({ icon, size }: { icon: IconData; size: { w: number; h: number } }) {
  return (
    <button
      type="button"
      className="icon-tile"
      title={`${icon.id}. Click to add, or drag onto the canvas`}
      draggable
      onDragStart={(e) => startDrag(e, { type: 'icon', icon, size })}
      onClick={() => addShapeAt('icon', freeSpotNearCenter(), { icon, size })}
    >
      <IconPreview icon={icon} />
    </button>
  );
}

/** File and message format icons from three MIT sets, plus editable-label pages for formats no set covers. */
function FileTypesSection({ q }: { q: string }) {
  const [sets, setSets] = useState<Record<string, IconifyJSON>>({});
  useEffect(() => {
    let alive = true;
    Promise.all(['bi', 'tabler', 'material-icon-theme'].map((p) => loadSet(p).then((s) => [p, s] as const)))
      .then((pairs) => alive && setSets(Object.fromEntries(pairs)))
      .catch(() => {});
    return () => { alive = false; };
  }, []);
  const all = !q || FILE_WORDS.includes(q);
  const pick = (names: string[]) => (all ? names : names.filter((n) => n.includes(q)));
  const group = (title: string, prefix: string, names: string[]) => {
    const shown = pick(names);
    if (!shown.length) return null;
    const set = sets[prefix];
    return (
      <>
        <p className="muted small">{title}</p>
        {set ? (
          <div className="icon-grid">{shown.filter((n) => set.icons[n]).map((n) => <IconTile key={n} icon={toIconData(set, n)} size={FILE_ICON_SIZE} />)}</div>
        ) : <p className="muted small">Loading…</p>}
      </>
    );
  };
  const formats = all ? MESSAGE_FORMATS : MESSAGE_FORMATS.filter((f) => f.label.toLowerCase().includes(q));
  return (
    <section className="lib-section">
      <h3>File types</h3>
      {formats.length > 0 && (
        <>
          <p className="muted small">Message formats (double-click to change the label)</p>
          <div className="icon-grid">
            {formats.map((f) => {
              const payload: LibraryDragPayload = { type: 'fileDoc', text: f.label, style: { stroke: f.color } };
              return (
                <button
                  type="button"
                  key={f.label}
                  className="icon-tile"
                  title={`${f.label} file. Click to add, or drag onto the canvas`}
                  draggable
                  onDragStart={(e) => startDrag(e, payload)}
                  onClick={() => addShapeAt('fileDoc', freeSpotNearCenter(), payload)}
                >
                  <svg width="28" height="30" viewBox="0 0 28 30">
                    <path d="M2 1h17l7 7v21H2z" fill="#fff" stroke={f.color} strokeWidth="1.3" strokeLinejoin="round" />
                    <path d="M19 1v7h7" fill="none" stroke={f.color} strokeWidth="1.3" />
                    <rect x="2" y="15" width="24" height="9" fill={f.color} />
                    <text x="14" y="19.5" dy="0.35em" textAnchor="middle" fontSize={f.label.length > 4 ? 5 : 6.5} fontWeight="bold" fontFamily="Arial, sans-serif" fill="#fff">{f.label}</text>
                  </svg>
                </button>
              );
            })}
          </div>
        </>
      )}
      {group('Bootstrap Icons (MIT)', 'bi', BI_FILETYPES)}
      {group('Tabler Icons (MIT)', 'tabler', TABLER_FILETYPES)}
      {group('Material Icon Theme, in color (MIT)', 'material-icon-theme', MIT_FILETYPES)}
    </section>
  );
}

function IconPreview({ icon }: { icon: IconData }) {
  return (
    <svg width="28" height="28" viewBox={`${icon.vbX} ${icon.vbY} ${icon.vbW} ${icon.vbH}`} color="currentColor" dangerouslySetInnerHTML={{ __html: icon.body }} />
  );
}

function IconsPanel({ initial }: { initial: { prefix: string; query: string } | null }) {
  const [prefix, setPrefix] = useState(initial?.prefix ?? ICON_SETS[0].prefix);
  const [query, setQuery] = useState(initial?.query ?? '');
  const [set, setSet] = useState<IconifyJSON | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setSet(null);
    setError(null);
    loadSet(prefix).then((s) => alive && setSet(s)).catch((e) => alive && setError(String(e?.message ?? e)));
    return () => { alive = false; };
  }, [prefix]);

  const names = useMemo(() => (set ? iconNames(set) : []), [set]);
  const results = useMemo(() => searchIcons(names, query, 240, (n) => iconKeywords(prefix, n)), [names, query, prefix]);
  const info = ICON_SETS.find((s) => s.prefix === prefix)!;

  return (
    <div className="panel-scroll">
      <label className="field">
        <span className="field-label">Icon set</span>
        <select value={prefix} onChange={(e) => setPrefix(e.target.value)}>
          {ICON_SETS.map((s) => (
            <option key={s.prefix} value={s.prefix}>{s.name}</option>
          ))}
        </select>
      </label>
      <div className="search-box">
        <Icon name="search" size={15} />
        <input placeholder={`Search ${names.length ? names.length.toLocaleString() + ' ' : ''}icons`} value={query} onChange={(e) => setQuery(e.target.value)} autoFocus />
      </div>
      {error && <p className="muted small">Could not load this set: {error}</p>}
      {!set && !error && <p className="muted small">Loading icons…</p>}
      {set && (
        <>
          <div className="icon-grid">
            {results.map((n) => {
              const icon = toIconData(set, n);
              return (
                <button
                  type="button"
                  key={n}
                  className="icon-tile"
                  title={`${n}. Click to add, or drag onto the canvas`}
                  draggable
                  onDragStart={(e) => startDrag(e, { type: 'icon', icon })}
                  onClick={() => addShapeAt('icon', freeSpotNearCenter(), { icon })}
                >
                  <IconPreview icon={icon} />
                </button>
              );
            })}
          </div>
          {results.length === 0 && (
            <div className="muted small">
              <p>No icons match “{query}” in {info.name}. Try another set:</p>
              <div className="row wrap">
                {ICON_SETS.filter((s) => s.prefix !== prefix).map((s) => (
                  <button type="button" key={s.prefix} className="chip" onClick={() => setPrefix(s.prefix)}>{s.name}</button>
                ))}
              </div>
            </div>
          )}
          {results.length >= 240 && <p className="muted small">Showing the first 240 matches. Refine your search to see more.</p>}
        </>
      )}
      <p className="muted small license-note">
        {info.name} · {info.author} · <a href={info.licenseUrl} target="_blank" rel="noreferrer">{info.license} license</a>
      </p>
    </div>
  );
}

export function Sidebar() {
  const [tab, setTab] = useState<'shapes' | 'icons'>('shapes');
  const [iconSearch, setIconSearch] = useState<{ prefix: string; query: string } | null>(null);

  // From the Shapes search: open Icons on the set most likely to have it (country names go to flags).
  const searchIconsFor = async (raw: string) => {
    const query = raw.trim();
    let prefix = 'tabler';
    try {
      const flags = await loadSet('flag');
      if (searchIcons(iconNames(flags), query, 1, (n) => iconKeywords('flag', n)).length) prefix = 'flag';
    } catch {
      /* fall back to Tabler */
    }
    setIconSearch({ prefix, query });
    setTab('icons');
  };

  return (
    <aside className="sidebar left">
      <div className="tabs">
        <button type="button" className={tab === 'shapes' ? 'active' : ''} onClick={() => setTab('shapes')}>Shapes</button>
        <button type="button" className={tab === 'icons' ? 'active' : ''} onClick={() => setTab('icons')}>Icons</button>
      </div>
      {tab === 'shapes' ? <ShapesPanel onSearchIcons={searchIconsFor} /> : <IconsPanel key={JSON.stringify(iconSearch)} initial={iconSearch} />}
    </aside>
  );
}
