import { unzipSync, strFromU8 } from 'fflate';
import { defaultConnectorStyle, defaultShapeStyle, newId } from '../model/defaults';
import type { ArrowHead, Connector, DiagramDoc, DiagramElement, Endpoint, Page, Shape, ShapeStyle, ShapeType } from '../model/types';

/**
 * Reads a Visio .vsdx file (a ZIP of XML parts) into an Esquisso document.
 *
 * Covered: every page; shapes with their position, size, rotation, outline
 * (as custom geometry, or a native shape when the Visio master is a known
 * flowchart shape), fill, line, text and font size/color/bold/italic; groups
 * (their parts become an Esquisso group); lines and connectors, glued to the
 * shapes they connect, with arrowheads; embedded PNG/JPG/GIF/SVG images.
 * Approximate or skipped: gradients, shadows, themes without a stored color,
 * text position inside a shape, layers, and Visio's own swimlane behavior.
 */

const PX = 96; // Visio stores lengths in inches

type El = Element;

/** Child elements named `tag` (childNodes rather than children, so it also works with non-browser XML parsers). */
const kids = (el: El | null | undefined, tag: string): El[] =>
  el ? (Array.from(el.childNodes).filter((c) => c.nodeType === 1 && (c as El).localName === tag) as El[]) : [];
const kid = (el: El | null | undefined, tag: string): El | undefined => kids(el, tag)[0];

/** A Visio shape sheet with master inheritance: cells, sections and text fall back to the master's shape. */
interface Sheet {
  el: El;
  master?: Sheet;
}

function cellEl(sh: Sheet | undefined, name: string): El | undefined {
  for (let s = sh; s; s = s.master) {
    const c = kids(s.el, 'Cell').find((c) => c.getAttribute('N') === name);
    if (c) return c;
  }
  return undefined;
}

function cellV(sh: Sheet | undefined, name: string): string | undefined {
  return cellEl(sh, name)?.getAttribute('V') ?? undefined;
}

function num(sh: Sheet | undefined, name: string, def = 0): number {
  const v = parseFloat(cellV(sh, name) ?? '');
  return Number.isFinite(v) ? v : def;
}

function sections(sh: Sheet | undefined, name: string): El[] {
  for (let s = sh; s; s = s.master) {
    const found = kids(s.el, 'Section').filter((x) => x.getAttribute('N') === name);
    if (found.length) return found;
  }
  return [];
}

function firstRowCell(sh: Sheet | undefined, section: string, cell: string): string | undefined {
  for (let s = sh; s; s = s.master) {
    const sec = kids(s.el, 'Section').find((x) => x.getAttribute('N') === section);
    const row = kid(sec, 'Row');
    const c = kids(row, 'Cell').find((c) => c.getAttribute('N') === cell);
    if (c?.getAttribute('V') != null) return c.getAttribute('V')!;
  }
  return undefined;
}

function textOf(sh: Sheet | undefined): string {
  for (let s = sh; s; s = s.master) {
    const t = kid(s.el, 'Text');
    if (t) return (t.textContent ?? '').replace(/\r\n?/g, '\n').replace(/\u2028/g, '\n').trim();
  }
  return '';
}

/** Visio colors are "#rrggbb", or an index into the 24 standard colors. */
const STD_COLORS = ['#000000', '#ffffff', '#ff0000', '#00ff00', '#0000ff', '#ffff00', '#ff00ff', '#00ffff', '#800000', '#008000', '#000080',
  '#808000', '#800080', '#008080', '#c0c0c0', '#e6e6e6', '#cdcdcd', '#b3b3b3', '#9a9a9a', '#808080', '#666666', '#4d4d4d', '#333333', '#1a1a1a'];
function color(v: string | undefined): string | undefined {
  if (!v) return undefined;
  if (/^#[0-9a-f]{6}$/i.test(v)) return v.toLowerCase();
  const i = parseInt(v, 10);
  return Number.isInteger(i) && STD_COLORS[i] ? STD_COLORS[i] : undefined;
}

// ---------------------------------------------------------------------------
// Geometry: Visio rows -> path data normalized to the shape box (y flipped)

function geometryOf(sh: Sheet, W: number, H: number): { d: string; noFill?: boolean }[] {
  const out: { d: string; noFill?: boolean }[] = [];
  const nx = (x: number) => (W ? x / W : 0);
  const ny = (y: number) => (H ? 1 - y / H : 0);
  const f = (n: number) => String(Math.round(n * 10000) / 10000);
  for (const sec of sections(sh, 'Geometry')) {
    const cell = (row: El, n: string, d = 0) => {
      const v = parseFloat(kids(row, 'Cell').find((c) => c.getAttribute('N') === n)?.getAttribute('V') ?? '');
      return Number.isFinite(v) ? v : d;
    };
    const secCell = (n: string) => kids(sec, 'Cell').find((c) => c.getAttribute('N') === n)?.getAttribute('V');
    if (secCell('NoShow') === '1') continue;
    const noFill = secCell('NoFill') === '1';
    let d = '';
    let cx = 0, cy = 0, sx = 0, sy = 0;
    const move = (x: number, y: number) => { d += `M${f(nx(x))} ${f(ny(y))} `; cx = sx = x; cy = sy = y; };
    const line = (x: number, y: number) => { d += `L${f(nx(x))} ${f(ny(y))} `; cx = x; cy = y; };
    const cubic = (x1: number, y1: number, x2: number, y2: number, x: number, y: number) => {
      d += `C${f(nx(x1))} ${f(ny(y1))} ${f(nx(x2))} ${f(ny(y2))} ${f(nx(x))} ${f(ny(y))} `; cx = x; cy = y;
    };
    /** Circular arc from the current point to (x, y) through the point at bulge distance `a`, as short cubic pieces. */
    const arcThrough = (mx: number, my: number, x: number, y: number) => {
      // circle through (cx,cy), (mx,my), (x,y)
      const ax = cx, ay = cy;
      const dd = 2 * (ax * (my - y) + mx * (y - ay) + x * (ay - my));
      if (Math.abs(dd) < 1e-9) return line(x, y);
      const ux = ((ax * ax + ay * ay) * (my - y) + (mx * mx + my * my) * (y - ay) + (x * x + y * y) * (ay - my)) / dd;
      const uy = ((ax * ax + ay * ay) * (x - mx) + (mx * mx + my * my) * (ax - x) + (x * x + y * y) * (mx - ax)) / dd;
      const r = Math.hypot(ax - ux, ay - uy);
      const a0 = Math.atan2(ay - uy, ax - ux), am = Math.atan2(my - uy, mx - ux), a1 = Math.atan2(y - uy, x - ux);
      const norm = (a: number) => ((a % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
      let sweep = norm(a1 - a0);
      if (norm(am - a0) > sweep) sweep -= 2 * Math.PI; // the mid point decides the direction
      ellipseArc(ux, uy, r, r, 0, a0, sweep);
    };
    /** Arc of an ellipse (center, radii, rotation) from angle a0 by `sweep`, as cubic pieces. */
    const ellipseArc = (ux: number, uy: number, rx: number, ry: number, rot: number, a0: number, sweep: number) => {
      const n = Math.max(1, Math.ceil(Math.abs(sweep) / (Math.PI / 2)));
      const step = sweep / n;
      const k = (4 / 3) * Math.tan(step / 4);
      const cos = Math.cos(rot), sin = Math.sin(rot);
      const pt = (a: number) => ({ x: ux + rx * Math.cos(a) * cos - ry * Math.sin(a) * sin, y: uy + rx * Math.cos(a) * sin + ry * Math.sin(a) * cos });
      const dv = (a: number) => ({ x: -rx * Math.sin(a) * cos - ry * Math.cos(a) * sin, y: -rx * Math.sin(a) * sin + ry * Math.cos(a) * cos });
      for (let i = 0; i < n; i++) {
        const b0 = a0 + i * step, b1 = b0 + step;
        const p0 = pt(b0), p1 = pt(b1), d0 = dv(b0), d1 = dv(b1);
        cubic(p0.x + k * d0.x, p0.y + k * d0.y, p1.x - k * d1.x, p1.y - k * d1.y, p1.x, p1.y);
      }
    };
    const rows = kids(sec, 'Row').filter((r) => r.getAttribute('Del') !== '1');
    for (const row of rows) {
      const T = row.getAttribute('T');
      const X = cell(row, 'X'), Y = cell(row, 'Y');
      switch (T) {
        case 'MoveTo': move(X, Y); break;
        case 'RelMoveTo': move(X * W, Y * H); break;
        case 'LineTo': line(X, Y); break;
        case 'RelLineTo': line(X * W, Y * H); break;
        case 'ArcTo': {
          const A = cell(row, 'A');
          if (Math.abs(A) < 1e-9) { line(X, Y); break; }
          // mid point of the chord pushed out by the bulge A
          const mx = (cx + X) / 2, my = (cy + Y) / 2;
          const len = Math.hypot(X - cx, Y - cy) || 1;
          const px = -(Y - cy) / len, py = (X - cx) / len;
          arcThrough(mx - px * A, my - py * A, X, Y);
          break;
        }
        case 'EllipticalArcTo': arcThrough(cell(row, 'A'), cell(row, 'B'), X, Y); break;
        case 'RelEllipticalArcTo': arcThrough(cell(row, 'A') * W, cell(row, 'B') * H, X * W, Y * H); break;
        case 'Ellipse': {
          // center X,Y; A,B = a point on the major axis; C,D = a point on the minor axis
          const rx = Math.hypot(cell(row, 'A') - X, cell(row, 'B') - Y);
          const ry = Math.hypot(cell(row, 'C') - X, cell(row, 'D') - Y);
          const rot = Math.atan2(cell(row, 'B') - Y, cell(row, 'A') - X);
          const p = { x: X + rx * Math.cos(rot), y: Y + rx * Math.sin(rot) };
          move(p.x, p.y);
          ellipseArc(X, Y, rx, ry, rot, 0, 2 * Math.PI);
          d += 'Z ';
          break;
        }
        case 'RelCubBezTo':
          cubic(cell(row, 'A') * W, cell(row, 'B') * H, cell(row, 'C') * W, cell(row, 'D') * H, X * W, Y * H);
          break;
        case 'RelQuadBezTo': {
          const qx = cell(row, 'A') * W, qy = cell(row, 'B') * H, ex = X * W, ey = Y * H;
          cubic(cx + (2 / 3) * (qx - cx), cy + (2 / 3) * (qy - cy), ex + (2 / 3) * (qx - ex), ey + (2 / 3) * (qy - ey), ex, ey);
          break;
        }
        case 'NURBSTo': case 'PolylineTo': case 'SplineStart': case 'SplineKnot':
          // approximated by a straight segment to the end point
          line(X, Y);
          break;
        default:
          break;
      }
    }
    // close filled outlines that end where they started
    if (d && !noFill && Math.hypot(cx - sx, cy - sy) < 1e-6) d += 'Z';
    if (d.trim()) out.push({ d: d.trim(), noFill });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Master names Visio uses for common flowchart shapes -> native Esquisso shapes

const NATIVE: [RegExp, ShapeType][] = [
  [/^(process|rectangle|square|box)\b/i, 'rectangle'],
  [/^rounded (rectangle|process)/i, 'rounded'],
  [/^(decision|diamond)\b/i, 'diamond'],
  [/^(start\/end|terminator)\b/i, 'terminator'],
  [/^(circle|ellipse|on-page reference)\b/i, 'ellipse'],
  [/^(data|parallelogram)\b/i, 'parallelogram'],
  [/^(document)\b/i, 'document'],
  [/^(database|stored data|direct data)\b/i, 'cylinder'],
  [/^(predefined process|subprocess)\b/i, 'predefined'],
  [/^(manual input)\b/i, 'manualInput'],
  [/^(manual operation)\b/i, 'trapezoid'],
  [/^(preparation|hexagon)\b/i, 'hexagon'],
  [/^(delay)\b/i, 'delay'],
  [/^(triangle)\b/i, 'triangle'],
];

// ---------------------------------------------------------------------------

interface Zip { [path: string]: Uint8Array }

function readXml(zip: Zip, path: string): Document | null {
  const data = zip[path];
  if (!data) return null;
  return new DOMParser().parseFromString(strFromU8(data), 'application/xml');
}

/** Relationship id -> target path (resolved against the part's folder). */
function rels(zip: Zip, partPath: string): Map<string, string> {
  const dir = partPath.slice(0, partPath.lastIndexOf('/') + 1);
  const name = partPath.slice(partPath.lastIndexOf('/') + 1);
  const doc = readXml(zip, `${dir}_rels/${name}.rels`);
  const map = new Map<string, string>();
  if (!doc) return map;
  for (const r of Array.from(doc.getElementsByTagName('Relationship'))) {
    map.set(r.getAttribute('Id')!, resolvePath(dir, r.getAttribute('Target')!));
  }
  return map;
}

function resolvePath(dir: string, target: string): string {
  if (target.startsWith('/')) return target.slice(1);
  const parts = (dir + target).split('/');
  const out: string[] = [];
  for (const p of parts) {
    if (p === '..') out.pop();
    else if (p !== '.') out.push(p);
  }
  return out.join('/');
}

const relId = (el: El) => el.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') ?? el.getAttribute('r:id');

interface Master { name: string; shapes: Map<string, El>; top?: El }

function loadMasters(zip: Zip): Map<string, Master> {
  const masters = new Map<string, Master>();
  const path = 'visio/masters/masters.xml';
  const doc = readXml(zip, path);
  if (!doc) return masters;
  const r = rels(zip, path);
  for (const m of kids(doc.documentElement, 'Master')) {
    const rel = kid(m, 'Rel');
    const target = rel ? r.get(relId(rel) ?? '') : undefined;
    const mdoc = target ? readXml(zip, target) : null;
    const shapes = new Map<string, El>();
    let top: El | undefined;
    if (mdoc) {
      const all = Array.from(mdoc.getElementsByTagName('Shape'));
      for (const s of all) shapes.set(s.getAttribute('ID')!, s);
      top = kids(kid(mdoc.documentElement, 'Shapes'), 'Shape')[0];
    }
    masters.set(m.getAttribute('ID')!, { name: m.getAttribute('NameU') || m.getAttribute('Name') || '', shapes, top });
  }
  return masters;
}

const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', svg: 'image/svg+xml' };

function dataUrl(bytes: Uint8Array, mime: string): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${mime};base64,${btoa(s)}`;
}

export function vsdxToDoc(buffer: ArrayBuffer, title: string): DiagramDoc {
  let zip: Zip;
  try {
    zip = unzipSync(new Uint8Array(buffer));
  } catch {
    throw new Error('This is not a .vsdx file (older .vsd files must be saved as .vsdx in Visio first).');
  }
  const pagesPath = 'visio/pages/pages.xml';
  const pagesDoc = readXml(zip, pagesPath);
  if (!pagesDoc) throw new Error('No pages found in this Visio file.');
  const pageRels = rels(zip, pagesPath);
  const masters = loadMasters(zip);
  const pages: Page[] = [];

  for (const p of kids(pagesDoc.documentElement, 'Page')) {
    if (p.getAttribute('Background') === '1') continue;
    const rel = kid(p, 'Rel');
    const target = rel ? pageRels.get(relId(rel) ?? '') : undefined;
    const doc = target ? readXml(zip, target) : null;
    if (!doc || !target) continue;
    const pageSheet: Sheet = { el: kid(p, 'PageSheet') ?? doc.documentElement };
    const pageH = num(pageSheet, 'PageHeight', 8.5);
    const mediaRels = rels(zip, target);
    const elements: DiagramElement[] = [];
    const byVisioId = new Map<string, string>(); // top-level Visio shape id -> our id
    const connectorIds = new Map<string, Connector>();

    /** Builds the inherited sheet for a shape inside a master instance. */
    const sheetFor = (el: El, master?: Master): Sheet => {
      const mid = el.getAttribute('Master');
      const m = mid ? masters.get(mid) : master;
      let ms: El | undefined;
      if (mid) ms = m?.top;
      else if (m && el.getAttribute('MasterShape')) ms = m.shapes.get(el.getAttribute('MasterShape')!);
      return { el, master: ms ? { el: ms } : undefined };
    };

    /**
     * Adds a shape (and its children) in page coordinates. `ox`, `oy` are the
     * parent's local origin on the page, in inches (y up).
     */
    const addShape = (el: El, ox: number, oy: number, master: Master | undefined, groupId: string | undefined, topId: string | undefined) => {
      const mid = el.getAttribute('Master');
      const m = mid ? masters.get(mid) : master;
      const sh = sheetFor(el, master);
      const type = el.getAttribute('Type') ?? 'Shape';
      const visioId = el.getAttribute('ID')!;

      const isLine = cellEl(sh, 'BeginX') && cellEl(sh, 'EndX');
      if (isLine) {
        const bx = ox + num(sh, 'BeginX'), by = oy + num(sh, 'BeginY');
        const ex = ox + num(sh, 'EndX'), ey = oy + num(sh, 'EndY');
        const lineColor = color(cellV(sh, 'LineColor')) ?? '#334155';
        const arrow = (v: string | undefined): ArrowHead => (v && v !== '0' ? 'arrow' : 'none');
        const routeStyle = num(sh, 'ShapeRouteStyle', 0);
        const isDynamic = /connector/i.test(m?.name ?? '') || cellEl(sh, 'ConLineRouteExt') != null;
        const conn: Connector = {
          kind: 'connector',
          id: newId('c'),
          from: { x: bx * PX, y: (pageH - by) * PX },
          to: { x: ex * PX, y: (pageH - ey) * PX },
          label: textOf(sh),
          style: {
            ...defaultConnectorStyle(),
            stroke: num(sh, 'LinePattern', 1) === 0 ? 'transparent' : lineColor,
            strokeWidth: Math.max(0.5, num(sh, 'LineWeight', 0.01) * PX),
            dash: dashOf(num(sh, 'LinePattern', 1)),
            startArrow: arrow(cellV(sh, 'BeginArrow')),
            endArrow: arrow(cellV(sh, 'EndArrow')),
            routing: isDynamic && routeStyle !== 2 && routeStyle !== 16 ? 'orthogonal' : 'straight',
          },
        };
        if (groupId) conn.groupId = groupId;
        elements.push(conn);
        connectorIds.set(visioId, conn);
        return;
      }

      const W = num(sh, 'Width'), H = num(sh, 'Height');
      const pinX = num(sh, 'PinX'), pinY = num(sh, 'PinY');
      const locX = num(sh, 'LocPinX', W / 2), locY = num(sh, 'LocPinY', H / 2);
      // shape's local origin (bottom-left) on the page
      const lx = ox + pinX - locX, ly = oy + pinY - locY;
      const children = kids(kid(el, 'Shapes'), 'Shape');
      const geometry = geometryOf(sh, W, H);
      const text = textOf(sh);
      const myGroup = type === 'Group' && children.length ? groupId ?? newId('g') : groupId;

      let added: Shape | null = null;
      if (type === 'Foreign') {
        const fd = kid(el, 'ForeignData');
        const r = kid(fd, 'Rel');
        const path = r ? mediaRels.get(relId(r) ?? '') : undefined;
        const ext = path?.split('.').pop()?.toLowerCase() ?? '';
        if (path && zip[path] && MIME[ext]) {
          added = baseShape('image', lx, ly, W, H, pageH, sh);
          added.image = { href: dataUrl(zip[path], MIME[ext]), name: path.split('/').pop()! };
          added.style = { ...added.style, fill: 'none', stroke: 'none' };
        }
      } else if (geometry.length || text) {
        const name = m?.name ?? '';
        const native = !kid(el, 'Shapes') && NATIVE.find(([re]) => re.test(name))?.[1];
        const shapeType: ShapeType = native || (geometry.length ? 'custom' : 'text');
        added = baseShape(shapeType, lx, ly, W, H, pageH, sh);
        if (shapeType === 'custom') added.geometry = geometry;
        added.text = text;
      }
      if (added) {
        if (myGroup) added.groupId = myGroup;
        elements.push(added);
        if (!topId) byVisioId.set(visioId, added.id);
      }
      if (topId === undefined && !added && children.length) byVisioId.set(visioId, '');
      for (const c of children) addShape(c, lx, ly, m, myGroup, topId ?? visioId);
      if (!topId && !added && children.length) {
        // a group without its own outline: glue to its first child shape
        const first = elements.find((e) => e.kind === 'shape' && e.groupId === myGroup);
        if (first) byVisioId.set(visioId, first.id);
      }
    };

    for (const s of kids(kid(doc.documentElement, 'Shapes'), 'Shape')) addShape(s, 0, 0, undefined, undefined, undefined);

    // glue connectors to the shapes they connect
    for (const c of kids(kid(doc.documentElement, 'Connects'), 'Connect')) {
      const conn = connectorIds.get(c.getAttribute('FromSheet') ?? '');
      const to = byVisioId.get(c.getAttribute('ToSheet') ?? '');
      if (!conn || !to) continue;
      const fromCell = c.getAttribute('FromCell');
      const glue = (ep: Endpoint): Endpoint => ({ ...ep, shapeId: to, anchor: 'auto' });
      if (fromCell === 'BeginX') conn.from = glue(conn.from);
      else if (fromCell === 'EndX') conn.to = glue(conn.to);
    }

    pages.push({ id: newId('p'), name: p.getAttribute('Name') || p.getAttribute('NameU') || `Page ${pages.length + 1}`, elements: backFirst(elements) });
  }
  if (!pages.length) throw new Error('No pages found in this Visio file.');
  return { app: 'flowboard', version: 1, title, background: '#ffffff', pages };
}

/** Large shapes that contain others (Visio containers, swimlanes) go behind them. */
function backFirst(els: DiagramElement[]): DiagramElement[] {
  const shapes = els.filter((e): e is Shape => e.kind === 'shape');
  const contains = (a: Shape, b: Shape) => a !== b && b.x >= a.x - 0.5 && b.y >= a.y - 0.5 && b.x + b.w <= a.x + a.w + 0.5 && b.y + b.h <= a.y + a.h + 0.5;
  const isBack = (s: Shape) => !s.groupId && shapes.some((o) => !o.groupId && contains(s, o));
  const back = els.filter((e) => e.kind === 'shape' && isBack(e));
  return [...back, ...els.filter((e) => !back.includes(e))];
}

function dashOf(p: number): ShapeStyle['dash'] {
  if (p === 2 || p === 9 || p === 10) return 'dashed';
  if (p >= 3) return 'dotted';
  return 'solid';
}

function baseShape(type: ShapeType, lx: number, ly: number, W: number, H: number, pageH: number, sh: Sheet): Shape {
  const style: ShapeStyle = { ...defaultShapeStyle() };
  const fillPattern = num(sh, 'FillPattern', 1);
  style.fill = fillPattern === 0 ? 'none' : color(cellV(sh, 'FillForegnd')) ?? '#ffffff';
  const linePattern = num(sh, 'LinePattern', 1);
  style.stroke = linePattern === 0 ? 'none' : color(cellV(sh, 'LineColor')) ?? '#000000';
  style.strokeWidth = Math.max(0.5, Math.round(num(sh, 'LineWeight', 0.01) * PX * 4) / 4);
  style.dash = dashOf(linePattern);
  const size = parseFloat(firstRowCell(sh, 'Character', 'Size') ?? '');
  style.fontSize = Number.isFinite(size) && size > 0 ? Math.round(size * PX * 2) / 2 : 12;
  style.textColor = color(firstRowCell(sh, 'Character', 'Color')) ?? '#000000';
  const cs = parseInt(firstRowCell(sh, 'Character', 'Style') ?? '0', 10) || 0;
  style.bold = (cs & 1) === 1;
  style.italic = (cs & 2) === 2;
  style.underline = (cs & 4) === 4;
  const hAlign = parseInt(firstRowCell(sh, 'Paragraph', 'HorzAlign') ?? '1', 10);
  style.align = hAlign === 0 ? 'left' : hAlign === 2 ? 'right' : 'center';
  const vAlign = num(sh, 'VerticalAlign', 1);
  style.vAlign = vAlign === 0 ? 'top' : vAlign === 2 ? 'bottom' : 'middle';
  const angle = num(sh, 'Angle', 0);
  const w = Math.max(1, W * PX), h = Math.max(1, H * PX);
  // Visio rotates around the pin; for a centered pin (the usual case) that is the center
  return {
    kind: 'shape',
    id: newId('s'),
    type,
    x: Math.round(lx * PX * 100) / 100,
    y: Math.round((pageH - ly - H) * PX * 100) / 100,
    w,
    h,
    rotation: angle ? Math.round(((-angle * 180) / Math.PI + 360) % 360 * 100) / 100 : 0,
    text: '',
    style,
  };
}
