import { DOMParser } from '@xmldom/xmldom';
import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { vsdxToDoc } from '../src/lib/visio';
import type { Connector, Shape } from '../src/model/types';

(globalThis as any).DOMParser = DOMParser;

const NS = 'xmlns="http://schemas.microsoft.com/office/visio/2012/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const cell = (n: string, v: string | number) => `<Cell N="${n}" V="${v}"/>`;
const rel = (id: string, target: string) => `<Relationship Id="${id}" Type="x" Target="${target}"/>`;
const relsXml = (...r: string[]) => `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${r.join('')}</Relationships>`;

const rectGeom = `<Section N="Geometry" IX="0">
  <Row T="MoveTo" IX="1">${cell('X', 0)}${cell('Y', 0)}</Row>
  <Row T="LineTo" IX="2"><Cell N="X" V="2" F="Width*1"/>${cell('Y', 0)}</Row>
  <Row T="LineTo" IX="3"><Cell N="X" V="2"/><Cell N="Y" V="1"/></Row>
  <Row T="LineTo" IX="4">${cell('X', 0)}${cell('Y', 1)}</Row>
  <Row T="LineTo" IX="5">${cell('X', 0)}${cell('Y', 0)}</Row>
</Section>`;

function buildVsdx(): ArrayBuffer {
  const page = `<?xml version="1.0"?><PageContents ${NS}><Shapes>
    <Shape ID="1" Type="Shape" Master="2">
      ${cell('PinX', 2)}${cell('PinY', 9)}${cell('Width', 2)}${cell('Height', 1)}${cell('LocPinX', 1)}${cell('LocPinY', 0.5)}
      ${cell('FillForegnd', '#FFCC00')}
      <Text>Receive order</Text>
    </Shape>
    <Shape ID="2" Type="Shape">
      ${cell('PinX', 6)}${cell('PinY', 9)}${cell('Width', 2)}${cell('Height', 1)}${cell('LocPinX', 1)}${cell('LocPinY', 0.5)}
      ${cell('LineColor', '#0000FF')}
      ${rectGeom}
      <Text>Ship</Text>
    </Shape>
    <Shape ID="4" Type="Shape" Master="3">
      ${cell('PinX', 2)}${cell('PinY', 5)}${cell('Width', 1)}${cell('Height', 1)}${cell('LocPinX', 0.5)}${cell('LocPinY', 0.5)}
      <Section N="Geometry" IX="0"><Row IX="3"><Cell N="X" V="0.5"/></Row></Section>
      <Text>Label beside</Text>
    </Shape>
    <Shape ID="3" Type="Shape">
      ${cell('BeginX', 3)}${cell('BeginY', 9)}${cell('EndX', 5)}${cell('EndY', 9)}${cell('EndArrow', 13)}
      ${cell('PinX', 4)}${cell('PinY', 9)}${cell('Width', 2)}${cell('Height', 0)}
    </Shape>
  </Shapes>
  <Connects>
    <Connect FromSheet="3" FromCell="BeginX" ToSheet="1" ToCell="PinX"/>
    <Connect FromSheet="3" FromCell="EndX" ToSheet="2" ToCell="PinX"/>
  </Connects></PageContents>`;
  const pages = `<?xml version="1.0"?><Pages ${NS}>
    <Page ID="0" NameU="Flow" Name="Flow"><PageSheet>${cell('PageWidth', 11)}${cell('PageHeight', 10)}</PageSheet><Rel r:id="rId1"/></Page>
    <Page ID="4" NameU="Bg" Background="1"><Rel r:id="rId2"/></Page>
  </Pages>`;
  const masters = `<?xml version="1.0"?><Masters ${NS}><Master ID="2" NameU="Process"><Rel r:id="rId1"/></Master><Master ID="3" NameU="Event"><Rel r:id="rId2"/></Master></Masters>`;
  const master2 = `<?xml version="1.0"?><MasterContents ${NS}><Shapes><Shape ID="5" Type="Shape">${cell('Width', 1)}${cell('Height', 1)}${cell('TxtPinX', 2)}${cell('TxtPinY', 0.5)}${cell('TxtWidth', 2)}${cell('TxtHeight', 1)}${rectGeom}</Shape></Shapes></MasterContents>`;
  const master = `<?xml version="1.0"?><MasterContents ${NS}><Shapes><Shape ID="5" Type="Shape">${cell('Width', 1)}${cell('Height', 0.75)}${rectGeom}</Shape></Shapes></MasterContents>`;
  const files: Record<string, Uint8Array> = {
    'visio/pages/pages.xml': strToU8(pages),
    'visio/pages/_rels/pages.xml.rels': strToU8(relsXml(rel('rId1', 'page1.xml'), rel('rId2', 'page2.xml'))),
    'visio/pages/page1.xml': strToU8(page),
    'visio/pages/page2.xml': strToU8(`<?xml version="1.0"?><PageContents ${NS}><Shapes/></PageContents>`),
    'visio/masters/masters.xml': strToU8(masters),
    'visio/masters/_rels/masters.xml.rels': strToU8(relsXml(rel('rId1', 'master1.xml'), rel('rId2', 'master2.xml'))),
    'visio/masters/master2.xml': strToU8(master2),
    'visio/masters/master1.xml': strToU8(master),
  };
  const z = zipSync(files);
  return z.buffer.slice(z.byteOffset, z.byteOffset + z.byteLength) as ArrayBuffer;
}

describe('Visio import', () => {
  const doc = vsdxToDoc(buildVsdx(), 'Order flow');

  it('reads foreground pages only', () => {
    expect(doc.title).toBe('Order flow');
    expect(doc.pages.map((p) => p.name)).toEqual(['Flow']);
  });

  it('maps a known master to a native shape, keeping position, size, text and fill', () => {
    const shapes = doc.pages[0].elements.filter((e): e is Shape => e.kind === 'shape');
    const proc = shapes.find((s) => s.text === 'Receive order')!;
    expect(proc.type).toBe('rectangle');
    expect(proc.x).toBeCloseTo(96);
    expect(proc.y).toBeCloseTo(0.5 * 96);
    expect(proc.w).toBeCloseTo(192);
    expect(proc.h).toBeCloseTo(96);
    expect(proc.style.fill.toLowerCase()).toBe('#ffcc00');
  });

  it('keeps other outlines as custom geometry', () => {
    const shapes = doc.pages[0].elements.filter((e): e is Shape => e.kind === 'shape');
    const ship = shapes.find((s) => s.text === 'Ship')!;
    expect(ship.type).toBe('custom');
    expect(ship.geometry?.[0].d).toMatch(/^M/);
    expect(ship.style.stroke.toLowerCase()).toBe('#0000ff');
  });

  it('merges overridden geometry rows with the master and puts an offset text block in its own text box', () => {
    const shapes = doc.pages[0].elements.filter((e): e is Shape => e.kind === 'shape');
    const ev = shapes.find((s) => s.type === 'custom' && s.y > 400)!;
    // all five master rows survive; only row 3's X changed
    expect(ev.geometry![0].d.split(/[MLZ]/).filter((x) => x.trim()).length).toBe(5);
    expect(ev.text).toBe('');
    const label = shapes.find((s) => s.text === 'Label beside')!;
    expect(label.type).toBe('text');
    expect(label.x).toBeCloseTo((2 - 0.5 + 2 - 1) * 96);
    expect(label.w).toBeCloseTo(2 * 96);
  });

  it('turns a glued line into a connector with an arrow', () => {
    const shapes = doc.pages[0].elements.filter((e): e is Shape => e.kind === 'shape');
    const conn = doc.pages[0].elements.find((e): e is Connector => e.kind === 'connector')!;
    expect(conn).toBeDefined();
    expect('shapeId' in conn.from && conn.from.shapeId).toBe(shapes.find((s) => s.text === 'Receive order')!.id);
    expect('shapeId' in conn.to && conn.to.shapeId).toBe(shapes.find((s) => s.text === 'Ship')!.id);
    expect(conn.style.endArrow).not.toBe('none');
  });

  it('rejects files that are not .vsdx', () => {
    expect(() => vsdxToDoc(new TextEncoder().encode('not a zip').buffer as ArrayBuffer, 'x')).toThrow(/not a \.vsdx/);
  });
});
