const ModelGranny1 = (() => {
  const FIRST = 0xca5e0000, TEXTS = 0x200, END = 0xffff;

  const isGranny1 = bytes => bytes.length > 0x9c && new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(0x40, true) === FIRST;

  function read(bytes) {
    if (!isGranny1(bytes)) throw new Error('This is not a Granny file.');
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), u32 = at => view.getUint32(at, true), latin = new TextDecoder('windows-1252');
    const parts = Array.from({ length: u32(0x44) }, (_, i) => ({ type: u32(0x60 + i * 20), start: u32(0x68 + i * 20) })), found = {};
    parts.forEach(({ type, start }, index) => {
      const end = index + 1 < parts.length ? parts[index + 1].start : bytes.length, count = u32(start);
      const entries = Array.from({ length: count }, (_, i) => ({ type: u32(start + 16 + i * 12) & 0xffff, at: start + u32(start + 20 + i * 12), below: u32(start + 24 + i * 12) }));
      let next = 0;
      const take = () => {
        const place = next++, { type: kind, at, below } = entries[place], node = { type: kind, data: null, items: [] };
        node.data = bytes.slice(at, Math.max(at, entries[place + 1]?.at ?? end));
        while (next <= place + below) node.items.push(take());
        return node;
      };
      found[type & 0xffff] = [];
      while (next < count && entries[next].type !== END) found[type & 0xffff].push(take());
    });
    const texts = found[0x103].find(node => node.type === TEXTS), size = new DataView(texts.data.buffer).getUint32(4, true);
    return { magic: bytes.slice(0, 0x40), about: found[0x102], main: found[0x103], texts: latin.decode(texts.data.subarray(8, 8 + size)).split('\0') };
  }

  const numbers = data => Array.from({ length: data.length >> 2 }, (_, i) => new DataView(data.buffer, data.byteOffset + i * 4, 4).getInt32(0, true));
  const floats = data => new Float32Array(data.slice().buffer, 0, data.length >> 2);

  function all(items, type, out = []) {
    for (const node of items) {
      if (node.type === type) out.push(node);
      else all(node.items, type, out);
    }
    return out;
  }

  const one = (items, type) => all(items, type)[0] ?? null;

  let table = null;

  function check(bytes) {
    table ??= Uint32Array.from({ length: 256 }, (_, i) => Array.from({ length: 8 }).reduce(value => value & 1 ? 0xedb88320 ^ value >>> 1 : value >>> 1, i));
    let value = 0xffffffff;
    for (const byte of bytes) value = table[(value ^ byte) & 255] ^ value >>> 8;
    return (value ^ 0xffffffff) >>> 0;
  }

  function join(list) {
    const out = new Uint8Array(list.reduce((sum, item) => sum + item.length, 0));
    let at = 0;
    for (const item of list) {
      out.set(item, at);
      at += item.length;
    }
    return out;
  }

  const bytesOf = values => new Uint8Array((values instanceof Float32Array ? values : Int32Array.from(values)).slice().buffer);
  const pad = data => data.length % 4 ? join([data, new Uint8Array(4 - data.length % 4)]) : data;

  function part(nodes) {
    const entries = [], pieces = [], size = node => node.items.reduce((sum, item) => sum + 1 + size(item), 0);
    let at = 0;
    const add = node => {
      const data = pad(node.data ?? new Uint8Array());
      entries.push([FIRST | node.type, at, size(node)]);
      pieces.push(data);
      at += data.length;
      node.items.forEach(add);
    };
    nodes.forEach(add);
    entries.push([FIRST | END, at, 0]);
    const start = 16 + entries.length * 12;
    return join([bytesOf([entries.length, 0, 0x9c, 0]), bytesOf(entries.flatMap(([type, from, below]) => [type, from + start, below])), ...pieces]);
  }

  function textTable(texts) {
    const letters = ModelGranny2.encodeText(texts.map(text => `${text}\0`).join(''));
    return { type: TEXTS, data: join([bytesOf([texts.length, letters.length]), letters]), items: [] };
  }

  function write({ magic, about, main, texts }) {
    const parts = [part(about), part([textTable(texts), ...main.filter(node => node.type !== TEXTS)]), part([])];
    let start = 0x9c;
    const list = bytesOf(parts.flatMap((data, i) => {
      const from = start;
      start += data.length;
      return [FIRST | [0x102, 0x103, 0x101][i], 0, from, check(data), 0];
    }));
    return join([magic, bytesOf([FIRST, 3, check(list), 0, start - 0x40, 0, 0, 0]), list, ...parts]);
  }

  return { version: 50, isGranny1, read, write, join, bytesOf, textTable, numbers, floats, all, one };
})();
