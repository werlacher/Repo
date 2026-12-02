import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { redo, setState, undo, useApp } from '../store';
import { closeDocument, exportPdf, exportPng, exportSvg, importImageFiles, importVisio, newDiagram, openFile, openRecent, pickFiles, saveFile } from '../lib/io';
import { clearRecent, listRecent, recentSnapshot, subscribeRecent } from '../lib/recent';
import { Icon, IconButton } from './ui';
import type { Tool } from '../model/types';

type MenuItem = { label: string; hint?: string; onClick?: () => void; disabled?: boolean; title?: string; items?: MenuItem[] } | 'sep';

function MenuItems({ items, close }: { items: MenuItem[]; close: () => void }) {
  const [sub, setSub] = useState<number | null>(null);
  return (
    <>
      {items.map((it, i) =>
        it === 'sep' ? (
          <div key={i} className="menu-sep" />
        ) : it.items ? (
          <div key={i} className="submenu" onPointerEnter={() => setSub(i)} onPointerLeave={() => setSub(null)}>
            <button type="button" className={sub === i ? 'open' : ''} onClick={() => setSub(sub === i ? null : i)} aria-haspopup="menu" aria-expanded={sub === i}>
              <span>{it.label}</span>
              <span className="submenu-arrow">›</span>
            </button>
            {sub === i && (
              <div className="popover menu-list submenu-list" role="menu">
                <MenuItems items={it.items} close={close} />
              </div>
            )}
          </div>
        ) : (
          <button type="button" key={i} disabled={it.disabled} title={it.title} onClick={() => { close(); it.onClick?.(); }}>
            <span className="menu-label">{it.label}</span>
            {it.hint && <kbd>{it.hint}</kbd>}
          </button>
        ),
      )}
    </>
  );
}

function Menu({ label, icon, items, onOpen }: { label: string; icon?: string; items: MenuItem[]; onOpen?: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [open]);
  return (
    <div className="menu" ref={ref}>
      <button type="button" className={`menu-btn${open ? ' open' : ''}`} onClick={() => { if (!open) onOpen?.(); setOpen((o) => !o); }}>
        {icon && <Icon name={icon} size={16} />}
        {label}
      </button>
      {open && (
        <div className="popover menu-list">
          <MenuItems items={items} close={() => setOpen(false)} />
        </div>
      )}
    </div>
  );
}

/** "today 14:05", "yesterday", "3 Dec" */
function when(t: number) {
  const d = new Date(t);
  const today = new Date();
  const days = Math.floor((new Date(today.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 86400000);
  if (days === 0) return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (days === 1) return 'yesterday';
  return d.toLocaleDateString([], { day: 'numeric', month: 'short' });
}

const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl+';

const TOOLS: { tool: Tool; icon: string; title: string }[] = [
  { tool: 'select', icon: 'select', title: 'Select (V)' },
  { tool: 'hand', icon: 'hand', title: 'Pan (H, or hold Space)' },
  { tool: 'text', icon: 'text', title: 'Text (T)' },
  { tool: 'connector', icon: 'connector', title: 'Line / connector (L)' },
];

export function TopBar({ onHelp }: { onHelp: () => void }) {
  const title = useApp((s) => s.doc.title);
  const dirty = useApp((s) => s.dirty);
  const fileName = useApp((s) => s.fileName);
  const canUndo = useApp((s) => s.past.length > 0);
  const canRedo = useApp((s) => s.future.length > 0);
  const tool = useApp((s) => s.tool);
  const settings = useApp((s) => s.settings);
  const hasSelection = useApp((s) => s.selection.length > 0);
  const recent = useSyncExternalStore(subscribeRecent, recentSnapshot);
  const recentItems: MenuItem[] = recent.length
    ? [
        ...recent.map((r) => ({ label: r.name.replace(/\.esquisso\.json$|\.flowboard\.json$|\.json$/i, ''), hint: when(r.openedAt), title: r.handle ? r.name : `${r.name} (copy kept in this browser)`, onClick: () => openRecent(r) })),
        'sep' as const,
        { label: 'Clear recent list', onClick: () => clearRecent() },
      ]
    : [{ label: 'No recent diagrams', disabled: true }];

  return (
    <header className="topbar">
      <div className="brand" title="Esquisso">
        <img src="./logo.svg" width={28} height={28} alt="Esquisso" />
      </div>
      <div className="title-block">
        <input
          className="doc-title"
          value={title}
          onChange={(e) => setState((s) => ({ doc: { ...s.doc, title: e.target.value }, dirty: true }))}
          spellCheck={false}
          aria-label="Diagram title"
        />
        <span className="file-status">{fileName ?? 'Not saved to a file yet'}{dirty ? ' · edited' : ''}</span>
      </div>
      <nav className="menus">
        <Menu
          label="File"
          onOpen={() => void listRecent()}
          items={[
            { label: 'New diagram', onClick: newDiagram },
            { label: 'Open…', hint: `${mod}O`, onClick: openFile },
            { label: 'Recent', items: recentItems },
            { label: 'Close', onClick: closeDocument },
            'sep',
            { label: 'Save', hint: `${mod}S`, onClick: () => saveFile(false) },
            { label: 'Save as…', hint: `${mod}⇧S`, onClick: () => saveFile(true) },
            'sep',
            { label: 'Import Visio (.vsdx)…', onClick: () => importVisio() },
            { label: 'Import image or SVG…', onClick: async () => importImageFiles(await pickFiles('image/*,.svg')) },
          ]}
        />
        <Menu
          label="Export"
          items={[
            { label: 'PNG image', onClick: () => exportPng(false) },
            { label: 'PNG, transparent background', onClick: () => exportPng(true) },
            { label: 'SVG vector', onClick: () => exportSvg() },
            { label: 'PDF document', onClick: () => exportPdf() },
            ...(hasSelection ? (['sep', { label: 'Selection as PNG', onClick: () => exportPng(false, 2, true) }, { label: 'Selection as SVG', onClick: () => exportSvg(true) }, { label: 'Selection as PDF', onClick: () => exportPdf(true) }] as const) : []),
          ]}
        />
      </nav>
      <div className="toolbar-group">
        <IconButton icon="undo" title={`Undo (${mod}Z)`} onClick={undo} disabled={!canUndo} />
        <IconButton icon="redo" title={`Redo (${mod}⇧Z)`} onClick={redo} disabled={!canRedo} />
      </div>
      <div className="toolbar-group">
        {TOOLS.map((t) => (
          <IconButton key={t.tool} icon={t.icon} title={t.title} active={tool === t.tool} onClick={() => setState({ tool: t.tool })} />
        ))}
      </div>
      <div className="toolbar-group">
        <IconButton icon="grid" title="Show grid" active={settings.showGrid} onClick={() => setState((s) => ({ settings: { ...s.settings, showGrid: !s.settings.showGrid } }))} />
        <IconButton icon="magnet" title="Snap to grid" active={settings.snapToGrid} onClick={() => setState((s) => ({ settings: { ...s.settings, snapToGrid: !s.settings.snapToGrid } }))} />
      </div>
      <div className="spacer" />
      <IconButton
        icon={settings.theme === 'dark' ? 'moon' : settings.theme === 'light' ? 'sun' : 'monitor'}
        title={`Theme: ${settings.theme === 'system' ? 'follow system' : settings.theme} (click to change)`}
        onClick={() => setState((s) => ({
          settings: { ...s.settings, theme: s.settings.theme === 'system' ? 'light' : s.settings.theme === 'light' ? 'dark' : 'system' },
        }))}
      />
      <IconButton icon="help" title="Keyboard shortcuts (?)" onClick={onHelp} />
      <button type="button" className="primary-btn" onClick={() => saveFile(false)} title={`Save (${mod}S)`}>
        <Icon name="save" size={16} /> Save
      </button>
    </header>
  );
}
