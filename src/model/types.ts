export interface Point {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type ShapeType =
  | 'rectangle'
  | 'rounded'
  | 'ellipse'
  | 'diamond'
  | 'triangle'
  | 'parallelogram'
  | 'trapezoid'
  | 'hexagon'
  | 'terminator'
  | 'cylinder'
  | 'document'
  | 'predefined'
  | 'manualInput'
  | 'delay'
  | 'note'
  | 'star'
  | 'text'
  | 'callout'
  | 'calloutRound'
  | 'calloutOval'
  | 'thought'
  | 'cloud'
  | 'arrowRight'
  | 'arrowLeft'
  | 'arrowUp'
  | 'arrowDown'
  | 'arrowDouble'
  | 'pentagon'
  | 'octagon'
  | 'cross'
  | 'chevron'
  | 'container'
  | 'swimlane'
  | 'bracketLeft'
  | 'bracketRight'
  | 'braceLeft'
  | 'braceRight'
  | 'braceTop'
  | 'braceBottom'
  | 'parenLeft'
  | 'parenRight'
  | 'annotation'
  | 'numberBadge'
  | 'fileDoc'
  | 'custom'
  | 'icon'
  | 'image';

export type TextAlign = 'left' | 'center' | 'right';
export type VAlign = 'top' | 'middle' | 'bottom';
export type Dash = 'solid' | 'dashed' | 'dotted';

export interface ShapeStyle {
  /** CSS color or 'none' */
  fill: string;
  /** CSS color or 'none' */
  stroke: string;
  strokeWidth: number;
  dash: Dash;
  opacity: number;
  fontFamily: string;
  fontSize: number;
  textColor: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  align: TextAlign;
  vAlign: VAlign;
}

/** Fields every element has. */
export interface ElementBase {
  /** Elements sharing a groupId are selected, moved and resized together. */
  groupId?: string;
  /** Locked elements can be selected but not moved, resized, rotated, edited or deleted. */
  locked?: boolean;
}

export interface Shape extends ElementBase {
  kind: 'shape';
  id: string;
  type: ShapeType;
  x: number;
  y: number;
  w: number;
  h: number;
  /** degrees, clockwise, around the shape center */
  rotation: number;
  text: string;
  style: ShapeStyle;
  /** For type 'icon': an inline SVG icon (from a bundled icon set). */
  icon?: IconData;
  /** For type 'image': an imported picture or SVG, stored as a data URL. */
  image?: ImageData;
  /**
   * For type 'custom' (e.g. imported from Visio): the outline as path data in
   * coordinates normalized to the box (0..1), using only M, L, C and Z, so it
   * stretches with the shape. `noFill` parts are drawn as lines only.
   */
  geometry?: { d: string; noFill?: boolean }[];
  /** For type 'swimlane': the lanes under the title band. */
  lanes?: Lanes;
}

export interface Lanes {
  /** 'vertical' = side-by-side columns, 'horizontal' = stacked rows */
  dir: 'vertical' | 'horizontal';
  titles: string[];
}

export interface IconData {
  /** Iconify-style id, e.g. "lucide:house" */
  id: string;
  /** Inner SVG markup */
  body: string;
  vbX: number;
  vbY: number;
  vbW: number;
  vbH: number;
  /** true when the icon uses currentColor and can be recolored */
  mono: boolean;
}

export interface ImageData {
  href: string;
  name: string;
}

export type Side = 'top' | 'right' | 'bottom' | 'left';

/**
 * A connector end. When `shapeId` points at an existing shape the end is
 * glued to it (at a fixed side, or 'auto' = whichever side faces the other
 * end). Otherwise the end is a free point at (x, y).
 */
export interface Endpoint {
  shapeId?: string;
  anchor?: Side | 'auto';
  x: number;
  y: number;
}

export type ArrowHead = 'none' | 'arrow' | 'open' | 'diamond' | 'circle';
export type Routing = 'straight' | 'orthogonal' | 'curved';

export interface ConnectorStyle {
  stroke: string;
  strokeWidth: number;
  dash: Dash;
  startArrow: ArrowHead;
  endArrow: ArrowHead;
  routing: Routing;
  fontFamily: string;
  fontSize: number;
  textColor: string;
}

export interface Connector extends ElementBase {
  kind: 'connector';
  id: string;
  from: Endpoint;
  to: Endpoint;
  /**
   * Manual bend points (world coords). For straight/curved lines the line
   * passes through them; for elbow lines they are the frozen corner points.
   * Absent = automatic routing.
   */
  waypoints?: Point[];
  label: string;
  style: ConnectorStyle;
}

export type DiagramElement = Shape | Connector;

export interface Page {
  id: string;
  name: string;
  /** Paint order: later elements are drawn on top. */
  elements: DiagramElement[];
}

export interface DiagramDoc {
  /** File format id. Kept from the app's first name so older files still open. */
  app: 'flowboard';
  version: 1;
  title: string;
  background: string;
  pages: Page[];
}

export type Tool = 'select' | 'hand' | 'connector' | 'text' | ShapeType;
