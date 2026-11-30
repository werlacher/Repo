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
  const noShapes = !!q && !'numbers numeros números'.includes(q) && !/^\d+$/.test(q) && LIBRARY.every((cat) => !cat.items.some((i) => i.label.toLowerCase().includes(q)));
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
