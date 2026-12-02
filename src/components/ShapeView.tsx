import { memo } from 'react';
import { SHAPES, fileBand, laneGeom, scalePath, shapePath } from '../model/shapes';
import type { Dash, Rect, Shape, ShapeStyle } from '../model/types';
import { fontString, wrapText } from '../lib/textLayout';

export function dashArray(dash: Dash, w: number): string | undefined {
  if (dash === 'dashed') return `${w * 4} ${w * 3}`;
  if (dash === 'dotted') return `${w} ${w * 2}`;
  return undefined;
}

interface Props {
  shape: Shape;
  interactive?: boolean;
  hideText?: boolean;
  /** swimlane only: with hideText, the lane whose name is being edited (null = the title) */
  hideLane?: number | null;
}

export const ShapeView = memo(function ShapeView({ shape, interactive, hideText, hideLane }: Props) {
  const { w, h, style: st } = shape;
  const transform = `translate(${shape.x} ${shape.y})${shape.rotation ? ` rotate(${shape.rotation} ${w / 2} ${h / 2})` : ''}`;
  const def = SHAPES[shape.type];
  const roleProps = interactive ? { 'data-role': 'shape', 'data-id': shape.id } : {};

  let body;
  if (shape.type === 'icon' && shape.icon) {
    const ic = shape.icon;
    const color = st.stroke === 'none' ? '#334155' : st.stroke;
    body = (
      <>
        {interactive && <rect width={w} height={h} fill="transparent" pointerEvents="all" />}
        {st.fill !== 'none' && <rect width={w} height={h} rx={6} fill={st.fill} />}
        <svg
          width={w}
          height={h}
          viewBox={`${ic.vbX} ${ic.vbY} ${ic.vbW} ${ic.vbH}`}
          color={color}
          style={{ color }}
          overflow="visible"
          pointerEvents="none"
          dangerouslySetInnerHTML={{ __html: ic.body }}
        />
      </>
    );
  } else if (shape.type === 'image' && shape.image) {
    body = (
      <>
        {st.fill !== 'none' && <rect width={w} height={h} fill={st.fill} />}
        <image href={shape.image.href} width={w} height={h} preserveAspectRatio="xMidYMid meet" pointerEvents={interactive ? 'all' : 'none'} />
        {st.stroke !== 'none' && <rect width={w} height={h} fill="none" stroke={st.stroke} strokeWidth={st.strokeWidth} />}
      </>
    );
  } else if (shape.type === 'custom' && shape.geometry?.length) {
    const dash = dashArray(st.dash, st.strokeWidth);
    body = (
      <>
        {interactive && <rect width={w} height={h} fill="transparent" pointerEvents="all" />}
        {shape.geometry.map((g, i) => (
          <path
            key={i}
            d={scalePath(g.d, w, h)}
            fill={g.noFill ? 'none' : st.fill}
            stroke={st.stroke}
            strokeWidth={st.strokeWidth}
            strokeDasharray={dash}
            strokeLinejoin="round"
            pointerEvents="none"
          />
        ))}
      </>
    );
  } else if (shape.type === 'fileDoc') {
    const band = fileBand(w, h);
    const dash = dashArray(st.dash, st.strokeWidth);
    body = (
      <>
        <path d={shapePath(shape.type, w, h)} fill={st.fill} stroke={st.stroke} strokeWidth={st.strokeWidth} strokeDasharray={dash} strokeLinejoin="round" pointerEvents={interactive ? 'all' : undefined} />
        <path d={def.extra!(w, h)} fill="none" stroke={st.stroke} strokeWidth={st.strokeWidth} strokeLinejoin="round" />
        <rect x={band.x} y={band.y} width={band.w} height={band.h} fill={st.stroke === 'none' ? '#2563eb' : st.stroke} pointerEvents="none" />
      </>
    );
  } else if (def.open) {
    const dash = dashArray(st.dash, st.strokeWidth);
    body = (
      <>
        <rect width={w} height={h} fill={st.fill === 'none' ? 'transparent' : st.fill} pointerEvents={interactive ? 'all' : 'none'} />
        <path d={shapePath(shape.type, w, h)} fill="none" stroke={st.stroke} strokeWidth={st.strokeWidth} strokeDasharray={dash} strokeLinecap="round" strokeLinejoin="round" pointerEvents="none" />
      </>
    );
  } else if (shape.type === 'swimlane') {
    body = <Swimlane shape={shape} interactive={interactive} hideLane={hideText ? hideLane ?? null : undefined} />;
  } else {
    const extra = def.extra?.(w, h);
    const dash = dashArray(st.dash, st.strokeWidth);
    body = (
      <>
        <path
          d={shapePath(shape.type, w, h)}
          fill={st.fill}
          stroke={st.stroke}
          strokeWidth={st.strokeWidth}
          strokeDasharray={dash}
          strokeLinejoin="round"
          pointerEvents={interactive ? 'all' : undefined}
        />
        {extra && (
          <path d={extra} fill="none" stroke={st.stroke} strokeWidth={st.strokeWidth} strokeDasharray={dash} />
        )}
      </>
    );
  }

  return (
    <g transform={transform} opacity={st.opacity < 1 ? st.opacity : undefined} {...roleProps}>
      {body}
      {shape.text && !(hideText && (shape.type !== 'swimlane' || hideLane == null)) && <ShapeText shape={shape} />}
    </g>
  );
});

const PAD = 6;

/** Title band, lane name cells and lane dividers of a swimlane shape. */
function Swimlane({ shape, interactive, hideLane }: { shape: Shape; interactive?: boolean; hideLane?: number | null }) {
  const { w, h, style: st } = shape;
  const g = laneGeom(shape);
  const dash = dashArray(st.dash, st.strokeWidth);
  const line = { stroke: st.stroke, strokeWidth: st.strokeWidth, strokeDasharray: dash, fill: 'none' };
  const vertical = (shape.lanes?.dir ?? 'vertical') === 'vertical';
  const headFill = st.stroke === 'none' ? 'rgba(100,116,139,0.12)' : st.stroke;
  const titles = shape.lanes?.titles ?? [];
  return (
    <>
      <rect width={w} height={h} fill={st.fill} pointerEvents={interactive ? 'all' : undefined} />
      <rect width={w} height={g.title.h} fill={headFill} opacity={0.16} pointerEvents="none" />
      {g.heads.map((r, i) => (
        <rect key={i} x={r.x} y={r.y} width={r.w} height={r.h} fill={headFill} opacity={0.08} pointerEvents="none" />
      ))}
      <path
        d={[
          `M0 ${g.title.h} H${w}`,
          ...g.lanes.slice(1).map((r) => (vertical ? `M${r.x} ${r.y} V${h}` : `M0 ${r.y} H${w}`)),
          ...g.heads.map((r) => (vertical ? `M${r.x} ${r.y + r.h} H${r.x + r.w}` : `M${r.x + r.w} ${r.y} V${r.y + r.h}`)),
        ].join(' ')}
        {...line}
        pointerEvents="none"
      />
      <rect width={w} height={h} {...line} strokeLinejoin="round" pointerEvents="none" />
      {g.heads.map((r, i) =>
        i === hideLane ? null : (
          <g key={i}>
            {interactive && <rect x={r.x} y={r.y} width={r.w} height={r.h} fill="transparent" data-lane={i} />}
            {titles[i] && <LabelText text={titles[i]} box={r} st={{ ...st, align: 'center', vAlign: 'middle', fontSize: Math.max(10, st.fontSize - 2) }} />}
          </g>
        ),
      )}
    </>
  );
}

function ShapeText({ shape }: { shape: Shape }) {
  const { w, h, style: st } = shape;
  const tb = SHAPES[shape.type].textBox?.(w, h) ?? { x: 0, y: 0, w, h };
  return <LabelText text={shape.text} box={tb} st={st} />;
}

function LabelText({ text, box: tb, st }: { text: string; box: Rect; st: ShapeStyle }) {
  const font = fontString(st.fontSize, st.fontFamily, st.bold, st.italic);
  const lines = wrapText(text, tb.w - PAD * 2, font);
  const lh = st.fontSize * 1.25;
  const total = lines.length * lh;
  let top: number;
  if (st.vAlign === 'top') top = tb.y + PAD;
  else if (st.vAlign === 'bottom') top = tb.y + tb.h - PAD - total;
  else top = tb.y + (tb.h - total) / 2;
  const x = st.align === 'left' ? tb.x + PAD : st.align === 'right' ? tb.x + tb.w - PAD : tb.x + tb.w / 2;
  const anchor = st.align === 'left' ? 'start' : st.align === 'right' ? 'end' : 'middle';
  return (
    <text
      fill={st.textColor}
      fontFamily={st.fontFamily}
      fontSize={st.fontSize}
      fontWeight={st.bold ? 'bold' : undefined}
      fontStyle={st.italic ? 'italic' : undefined}
      textDecoration={st.underline ? 'underline' : undefined}
      textAnchor={anchor}
      pointerEvents="none"
      style={{ userSelect: 'none', whiteSpace: 'pre' }}
    >
      {lines.map((ln, i) => (
        <tspan key={i} x={x} y={top + i * lh + lh / 2} dy="0.35em">
          {ln || ' '}
        </tspan>
      ))}
    </text>
  );
}
