const OMTSceneText = (() => {
  const KEY = 0x30;
  let talks = new Map(), comments = new Map(), help = new Map();

  const latin = bytes => Array.from(bytes, code => String.fromCharCode(code)).join('');
  const readable = text => new TextDecoder('windows-1252').decode(Uint8Array.from(text, letter => letter.charCodeAt(0) & 255));
  const isPacked = path => /\.(sb[23]|sd2)$/i.test(path);
  const cells = line => line.replace(/[\r\0]/g, '').split(/[\t\n]+/).filter(Boolean);

  function decode(bytes, path) {
    if (!isPacked(path)) return latin(bytes).match(/[^\n]*\n|[^\n]+$/g) ?? [];
    const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), lines = [];
    if (bytes.length < 2) throw new Error('The file is empty or damaged.');
    let at = 2;
    for (let i = 0; i < data.getUint16(0, true); i++) {
      if (at + 2 > bytes.length || at + 2 + data.getUint16(at, true) > bytes.length) throw new Error('The file ends too early.');
      const size = data.getUint16(at, true);
      lines.push(latin(bytes.subarray(at + 2, at + 2 + size).map(value => value ^ KEY)));
      at += 2 + size;
    }
    return lines;
  }

  function readTalk(lines) {
    const found = new Map();
    lines.map(cells).filter(row => row.length > 6).forEach(row => {
      const id = row.slice(1, 4).join('').toUpperCase();
      if (/^[A-Z]{3}$/.test(id) && !found.has(id)) found.set(id, readable(row[6]));
    });
    return found;
  }

  function readComments(lines) {
    const found = new Map();
    for (const line of lines.slice(1)) {
      const [id = '', text = ''] = cells(line);
      if (id.slice(1, 4) === '000') break;
      if (id && text) found.set(id.toLowerCase(), readable(text));
    }
    return found;
  }

  async function setFiles(files, read) {
    talks = new Map();
    comments = new Map();
    help = new Map();
    const sorted = [...files].sort((a, b) => isPacked(b.path) - isPacked(a.path)), names = new Set();
    for (const { path, handle } of sorted) {
      const name = path.split('/').pop().replace(/\.[^.]+$/, '').toLowerCase();
      if (names.has(name)) continue;
      try {
        const lines = decode(await read(handle), path);
        if (name === 'comments') comments = readComments(lines);
        else if (name === 'help') help = readComments(lines);
        else if (/\.sb3$/i.test(path) && lines.every(line => !line.includes('\t'))) {
          talks.set(name, new Map(lines.map((line, index) => [String(index), readable(line.replace(/[\r\n\0]+$/g, ''))])));
        } else talks.set(name, readTalk(lines));
        names.add(name);
      } catch {
        continue;
      }
    }
  }

  const linesOf = (kind, room) => kind === 'comment' ? new Map([...help, ...comments]) : talks.get(room?.toLowerCase()) ?? new Map();

  function find(kind, id, room) {
    const lines = linesOf(kind, room);
    return kind === 'comment' ? lines.get(id.toLowerCase()) ?? null : lines.get(id.toUpperCase()) ?? null;
  }

  function quote(kind, id, room, size = 200) {
    const text = find(kind, id, room);
    return text ? `"${text.length > size ? `${text.slice(0, size)}...` : text}"` : '';
  }

  const missing = (kind, id, room) => (kind === 'comment' ? comments.size > 0 && help.size > 0 : linesOf(kind, room).size > 0) && !find(kind, id, room);

  const table = (bytes, path) => decode(bytes, path).map(cells);

  const line = (room, index) => talks.get(room?.toLowerCase())?.get(String(index)) ?? '';
  return { setFiles, table, line, list: (kind, room) => [...linesOf(kind, room).keys()], quote, missing };
})();
