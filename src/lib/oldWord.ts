// Reads the text and tables of an old Word file (.doc, Word 97–2003). No layout, just what the timetable reader needs.

const CP1252: Record<number, string> = { 0x85: '…', 0x91: '‘', 0x92: '’', 0x93: '“', 0x94: '”', 0x95: '•', 0x96: '–', 0x97: '—' };

/** The document's text as Word stores it: "\r" ends a paragraph and "\x07" ends a table cell or row. */
export async function docText(buf: ArrayBuffer): Promise<string> {
  const CFB = await import('cfb');
  const file = CFB.read(new Uint8Array(buf), { type: 'array' });
  const stream = (name: string) => {
    const e = CFB.find(file, name);
    if (!e) throw new Error("This .doc file can't be read. Open it in Word and save it as .docx.");
    return Uint8Array.from(e.content as ArrayLike<number>);
  };
  const doc = stream('WordDocument');
  const d = new DataView(doc.buffer);
  if (d.getUint16(0, true) !== 0xa5ec) throw new Error("This .doc file is too old to read. Open it in Word and save it as .docx.");
  const table = stream(d.getUint16(0x0a, true) & 0x0200 ? '1Table' : '0Table');
  const t = new DataView(table.buffer);
  const length = d.getInt32(0x4c, true);
  // The piece table says where each run of text sits in the file.
  let p = d.getUint32(0x01a2, true);
  while (table[p] === 1) p += 3 + t.getUint16(p + 1, true);
  if (table[p] !== 2) throw new Error("This .doc file can't be read. Open it in Word and save it as .docx.");
  const n = (t.getUint32(p + 1, true) - 4) / 12;
  p += 5;
  let out = '';
  for (let i = 0; i < n; i++) {
    const chars = t.getUint32(p + (i + 1) * 4, true) - t.getUint32(p + i * 4, true);
    const fc = t.getUint32(p + (n + 1) * 4 + i * 8 + 2, true);
    const narrow = (fc & 0x40000000) !== 0;
    const at = narrow ? (fc & 0x3fffffff) / 2 : fc;
    for (let k = 0; k < chars; k++) {
      const code = narrow ? doc[at + k] : d.getUint16(at + k * 2, true);
      out += (narrow && CP1252[code]) || String.fromCharCode(code);
    }
  }
  return out.slice(0, length);
}

/** Splits that text into tables and the text around them. A row ends with one extra cell mark. */
export function docTables(raw: string): { grids: string[][][]; text: string } {
  const clean = (s: string) => s.replace(/\x13[^\x14\x15]*\x14?|\x15/g, '').replace(/[\r\x0b]/g, '\n').replace(/[\x00-\x09\x0c-\x1f]/g, ' ').trim();
  const parts = raw.split('\x07');
  const grids: string[][][] = [];
  let text = '';
  let i = 0;
  while (i < parts.length) {
    // What comes before a table shares a part with the table's first cell.
    const cut = parts[i].lastIndexOf('\r') + 1;
    text += clean(parts[i].slice(0, cut)) + '\n';
    if (i === parts.length - 1) {
      text += clean(parts[i].slice(cut));
      break;
    }
    // The heading row has no blanks, so its first empty part is the end of the row.
    const heading = [parts[i].slice(cut)];
    let j = i + 1;
    while (j < parts.length - 1 && parts[j] !== '') heading.push(parts[j++]);
    const grid = [heading.map(clean)];
    j++;
    while (j + heading.length < parts.length && parts[j + heading.length] === '') {
      grid.push(parts.slice(j, j + heading.length).map(clean));
      j += heading.length + 1;
    }
    grids.push(grid);
    i = j;
  }
  return { grids, text };
}
