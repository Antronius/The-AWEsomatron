// Reads and changes the details of a game that are in its EXE: the title of the window, the messages, the icon, the version details of
// Windows and the texts in string tables. It does not touch the DOM. Every function gives a new EXE and leaves the old one as it was.
const InfoProgram = (() => {
  // Texts that do not fit in their old place go to the section ".info". It starts with MARK and how much is used, and every text has the
  // size of its place in front of it. RESERVE is the room in memory that a section gets to grow, also when others come behind it.
  const SECTION = '.info', MARK = 0x4f464e49, FIRST = 16, RESERVE = 0x100000, SMALLEST = 256;
  const ICON = 3, STRINGS = 6, GROUP = 14, VERSION = 16, ENGLISH = 1033;

  const viewOf = bytes => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const up = (value, step) => Math.ceil(value / step) * step;
  const latin = new TextDecoder('windows-1252'), wide = new TextDecoder('utf-16le');
  const LETTERS = Array.from({ length: 256 }, (_, code) => latin.decode(Uint8Array.of(code)));

  function encode(text) {
    return Uint8Array.from(text, letter => {
      const code = LETTERS.indexOf(letter);
      if (code < 1) throw new Error(`The game cannot show this letter: ${letter}`);
      return code;
    });
  }

  // The parts of the file

  function headers(bytes) {
    const view = viewOf(bytes), pe = bytes.length > 64 && bytes[0] === 0x4d && bytes[1] === 0x5a ? view.getUint32(0x3c, true) : 0;
    if (!pe || pe + 248 > bytes.length || view.getUint32(pe, true) !== 0x4550) throw new Error('This is not a Windows program.');
    if (view.getUint16(pe + 24, true) !== 0x10b) throw new Error('Only 32-bit programs can be changed, as all of the games are.');
    const first = pe + 24 + view.getUint16(pe + 20, true), count = view.getUint16(pe + 6, true);
    if (first + count * 40 > bytes.length) throw new Error('This program is cut off.');
    const sections = Array.from({ length: count }, (_, i) => {
      const place = first + i * 40, [size, address, raw, start] = [8, 12, 16, 20].map(offset => view.getUint32(place + offset, true));
      return { place, name: latin.decode(bytes.subarray(place, place + 8)).replace(/\0+$/, ''), size, address, raw, start, flags: view.getUint32(place + 36, true) };
    });
    return { view, pe, sections, next: first + count * 40, base: view.getUint32(pe + 52, true), memoryStep: view.getUint32(pe + 56, true), fileStep: view.getUint32(pe + 60, true), resources: view.getUint32(pe + 136, true) };
  }

  const holds = (section, address) => address >= section.address && address < section.address + section.raw;
  function placeOf({ sections }, address) {
    const section = sections.find(section => holds(section, address));
    return section ? address - section.address + section.start : -1;
  }
  function addressOf({ sections, base }, place) {
    const section = sections.find(({ start, raw }) => place >= start && place < start + raw);
    return section ? place - section.start + section.address + base : 0;
  }

  // Makes a section larger. Gives null when the section behind it is in the way.
  function grow(bytes, address, needed) {
    const head = headers(bytes), section = head.sections.find(section => section.address === address), raw = up(needed, head.fileStep), isLast = head.sections.every(other => other.address <= address);
    const room = isLast ? Math.max(up(needed, head.memoryStep), RESERVE) : up(Math.max(section.size, section.raw), head.memoryStep);
    if (needed > room) return null;
    const end = section.start + section.raw, extra = Math.max(0, raw - section.raw), next = new Uint8Array(Math.max(bytes.length, end) + extra), view = viewOf(next);
    next.set(bytes.subarray(0, end));
    next.set(bytes.subarray(end), end + extra);
    for (const { place, start } of head.sections) if (start >= end && start) view.setUint32(place + 20, start + extra, true);
    view.setUint32(section.place + 16, section.raw + extra, true);
    view.setUint32(section.place + 8, isLast && extra ? room : Math.max(section.size, needed), true);
    if (isLast) view.setUint32(head.pe + 80, address + up(view.getUint32(section.place + 8, true), head.memoryStep), true);
    return next;
  }

  function addSection(bytes, name, needed, flags) {
    const head = headers(bytes), last = head.sections.reduce((a, b) => b.address > a.address ? b : a);
    if (bytes.subarray(head.next, head.next + 40).some(Boolean) || head.next + 40 > Math.min(...head.sections.map(({ start }) => start).filter(Boolean))) throw new Error('This EXE has no room for more data.');
    // The section of the OPK Editor has to be able to grow later.
    const size = last.name === '.awe' ? up(last.raw, head.memoryStep) + RESERVE : Math.max(last.size, last.raw), address = last.address + up(size, head.memoryStep);
    const start = up(bytes.length, head.fileStep), raw = up(needed, head.fileStep), next = new Uint8Array(start + raw), view = viewOf(next);
    next.set(bytes);
    if (last.name === '.awe') view.setUint32(last.place + 8, size, true);
    next.set(encode(name), head.next);
    [[8, RESERVE], [12, address], [16, raw], [20, start], [36, flags]].forEach(([offset, value]) => view.setUint32(head.next + offset, value, true));
    view.setUint16(head.pe + 6, head.sections.length + 1, true);
    view.setUint32(head.pe + 80, address + RESERVE, true);
    view.setUint32(head.pe + 84, Math.max(view.getUint32(head.pe + 84, true), up(head.next + 40, head.fileStep)), true);
    return { bytes: next, address };
  }

  // Resources: a tree of types, names and languages. An item has an "id", which is a number or a text, and "items" or "data".

  function readTree(bytes) {
    const head = headers(bytes), { view } = head, root = head.resources ? placeOf(head, head.resources) : -1;
    if (root < 0) return { items: [] };
    const walk = (place, depth) => {
      if (depth > 3 || place + 16 > bytes.length) throw new Error('The resources of this EXE cannot be read.');
      const count = view.getUint16(place + 12, true) + view.getUint16(place + 14, true);
      return { head: bytes.slice(place, place + 12), items: Array.from({ length: count }, (_, i) => {
        const name = view.getUint32(place + 16 + i * 8, true), to = view.getUint32(place + 20 + i * 8, true), text = root + (name & 0x7fffffff);
        const id = name >>> 31 ? wide.decode(bytes.subarray(text + 2, text + 2 + view.getUint16(text, true) * 2)) : name;
        if (to >>> 31) return { id, ...walk(root + (to & 0x7fffffff), depth + 1) };
        const start = placeOf(head, view.getUint32(root + to, true));
        if (start < 0) throw new Error('The resources of this EXE cannot be read.');
        return { id, data: bytes.slice(start, start + view.getUint32(root + to + 4, true)), page: view.getUint32(root + to + 8, true) };
      }) };
    };
    return walk(root, 0);
  }

  function buildTree(tree, address) {
    const folders = [tree], leaves = [], places = new Map(), names = new Map();
    for (const folder of folders) for (const item of folder.items) (item.items ? folders : leaves).push(item);
    let size = 0;
    for (const folder of folders) {
      places.set(folder, size);
      size += 16 + folder.items.length * 8;
    }
    for (const { items } of folders) for (const { id } of items) if (typeof id === 'string' && !names.has(id)) {
      names.set(id, size);
      size += 2 + id.length * 2;
    }
    size = up(size, 4);
    for (const leaf of leaves) {
      places.set(leaf, size);
      size += 16;
    }
    const starts = leaves.map(({ data }) => {
      const start = up(size, 8);
      size = start + data.length;
      return start;
    });
    const out = new Uint8Array(size), view = viewOf(out);
    for (const folder of folders) {
      const place = places.get(folder), named = folder.items.filter(({ id }) => typeof id === 'string').length;
      if (folder.head) out.set(folder.head, place);
      view.setUint16(place + 12, named, true);
      view.setUint16(place + 14, folder.items.length - named, true);
      folder.items.forEach((item, i) => {
        view.setUint32(place + 16 + i * 8, typeof item.id === 'string' ? names.get(item.id) + 0x80000000 : item.id, true);
        view.setUint32(place + 20 + i * 8, places.get(item) + (item.items ? 0x80000000 : 0), true);
      });
    }
    for (const [text, place] of names) {
      view.setUint16(place, text.length, true);
      [...Array(text.length).keys()].forEach(i => view.setUint16(place + 2 + i * 2, text.charCodeAt(i), true));
    }
    leaves.forEach((leaf, i) => {
      [address + starts[i], leaf.data.length, leaf.page ?? 0, 0].forEach((value, k) => view.setUint32(places.get(leaf) + k * 4, value, true));
      out.set(leaf.data, starts[i]);
    });
    return out;
  }

  function writeTree(source, tree) {
    const needed = buildTree(tree, 0).length, old = headers(source), home = old.sections.find(({ address }) => address === old.resources && old.resources);
    let bytes = home ? needed <= home.raw ? source.slice() : grow(source, home.address, needed) : null, address = home?.address;
    if (!bytes) ({ bytes, address } = addSection(source, home ? '.rsrc2' : '.rsrc', needed, 0x40000040));
    const head = headers(bytes), section = head.sections.find(section => section.address === address);
    bytes.fill(0, section.start, section.start + section.raw);
    bytes.set(buildTree(tree, address), section.start);
    if (section.size < needed) head.view.setUint32(section.place + 8, needed, true);
    head.view.setUint32(head.pe + 136, address, true);
    head.view.setUint32(head.pe + 140, needed, true);
    return finish(bytes);
  }

  // What is true for a whole file: a signature is not valid any more, and a checksum is counted again when there is one.
  function finish(bytes) {
    const { view, pe } = headers(bytes);
    view.setUint32(pe + 152, 0, true);
    view.setUint32(pe + 156, 0, true);
    if (!view.getUint32(pe + 88, true)) return bytes;
    view.setUint32(pe + 88, 0, true);
    let sum = 0;
    for (let i = 0; i < bytes.length; i += 2) {
      sum += bytes[i] | (bytes[i + 1] ?? 0) << 8;
      sum = (sum & 0xffff) + (sum >>> 16);
    }
    view.setUint32(pe + 88, sum + bytes.length, true);
    return bytes;
  }

  const order = (a, b) => typeof a.id === typeof b.id ? typeof a.id === 'string' ? a.id < b.id ? -1 : 1 : a.id - b.id : typeof a.id === 'string' ? -1 : 1;
  const itemsOf = (tree, type) => tree.items.find(({ id }) => id === type)?.items ?? [];
  // Gives a tree with other items of one type. A type without items is left out.
  const withItems = (tree, type, items) => ({ ...tree, items: [...tree.items.filter(({ id }) => id !== type), ...items.length ? [{ ...tree.items.find(({ id }) => id === type), id: type, items: [...items].sort(order) }] : []].sort(order) });

  // The icon. Windows shows the first one of an EXE. An image has "width", "height", "bits" and "data", which is a PNG or a bitmap.

  const isPNG = data => data[0] === 0x89 && data[1] === 0x50 && data[2] === 0x4e && data[3] === 0x47;

  function readIcon(tree) {
    const data = itemsOf(tree, GROUP)[0]?.items[0]?.data;
    if (!data) return [];
    const view = viewOf(data), icons = itemsOf(tree, ICON);
    return Array.from({ length: view.getUint16(4, true) }, (_, i) => {
      const at = 6 + i * 14, icon = icons.find(({ id }) => id === view.getUint16(at + 12, true));
      return icon && { width: data[at] || 256, height: data[at + 1] || 256, bits: view.getUint16(at + 6, true), data: icon.items[0].data };
    }).filter(Boolean);
  }

  const entry = (view, at, { width, height, bits, data }) => {
    view.setUint8(at, width & 255);
    view.setUint8(at + 1, height & 255);
    view.setUint8(at + 2, bits < 8 ? 1 << bits : 0);
    view.setUint16(at + 4, 1, true);
    view.setUint16(at + 6, bits, true);
    view.setUint32(at + 8, data.length, true);
  };

  function writeIcon(source, images) {
    const tree = readTree(source), groups = itemsOf(tree, GROUP), group = groups[0] ?? { id: 1, items: [{ id: ENGLISH }] }, language = group.items[0].id;
    const idsOf = ({ items }) => items.flatMap(({ data }) => data ? Array.from({ length: viewOf(data).getUint16(4, true) }, (_, i) => viewOf(data).getUint16(18 + i * 14, true)) : []);
    const others = new Set(groups.slice(1).flatMap(idsOf)), own = new Set(idsOf(group).filter(id => !others.has(id))), kept = itemsOf(tree, ICON).filter(({ id }) => !own.has(id)), taken = new Set(kept.map(({ id }) => id));
    const data = new Uint8Array(6 + images.length * 14), view = viewOf(data), icons = [];
    view.setUint16(2, 1, true);
    view.setUint16(4, images.length, true);
    let id = 1;
    images.forEach((image, i) => {
      while (taken.has(id)) id++;
      taken.add(id);
      entry(view, 6 + i * 14, image);
      view.setUint16(18 + i * 14, id, true);
      icons.push({ id, items: [{ id: language, data: image.data }] });
    });
    const next = images.length ? [{ ...group, items: [{ ...group.items[0], data }] }] : [];
    return writeTree(source, withItems(withItems(tree, ICON, [...kept, ...icons]), GROUP, [...next, ...groups.slice(1)]));
  }

  // The pixels of a bitmap in an icon. Gives null for a PNG, which only the browser can read.
  function decodeImage({ data }) {
    if (isPNG(data)) return null;
    const view = viewOf(data), header = view.getUint32(0, true), width = view.getInt32(4, true), height = Math.abs(view.getInt32(8, true)) >> 1, bits = view.getUint16(14, true);
    if (header < 40 || ![1, 4, 8, 24, 32].includes(bits) || view.getUint32(16, true) || width < 1 || height < 1 || width > 1024 || height > 1024) throw new Error('This kind of icon cannot be read.');
    const colours = bits > 8 ? 0 : view.getUint32(32, true) || 1 << bits, start = header + colours * 4, line = up(width * bits, 32) / 8, maskLine = up(width, 32) / 8, mask = start + line * height;
    if (mask > data.length) throw new Error('This icon is cut off.');
    const out = new Uint8ClampedArray(width * height * 4);
    let hasAlpha = false;
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const from = start + (height - 1 - y) * line, to = (y * width + x) * 4, number = bits > 8 ? 0 : data[from + (x * bits >> 3)] >> 8 - bits - x * bits % 8 & (1 << bits) - 1, colour = bits > 8 ? from + x * bits / 8 : header + number * 4;
      out.set([data[colour + 2], data[colour + 1], data[colour], bits === 32 ? data[colour + 3] : 255], to);
      if (bits === 32 && data[colour + 3]) hasAlpha = true;
    }
    if (bits < 32 || !hasAlpha) for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) out[(y * width + x) * 4 + 3] = (data[mask + (height - 1 - y) * maskLine + (x >> 3)] ?? 0) >> 7 - x % 8 & 1 ? 0 : 255;
    return { width, height, data: out };
  }

  function encodeImage({ width, height, data }) {
    const line = width * 4, maskLine = up(width, 32) / 8, out = new Uint8Array(40 + (line + maskLine) * height), view = viewOf(out), mask = 40 + line * height;
    [[0, 40], [4, width], [8, height * 2], [20, (line + maskLine) * height]].forEach(([at, value]) => view.setUint32(at, value, true));
    view.setUint16(12, 1, true);
    view.setUint16(14, 32, true);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const from = (y * width + x) * 4, row = height - 1 - y, alpha = data[from + 3];
      if (alpha) out.set([data[from + 2], data[from + 1], data[from], alpha], 40 + row * line + x * 4);
      else out[mask + row * maskLine + (x >> 3)] |= 128 >> x % 8;
    }
    return { width, height, bits: 32, data: out };
  }

  function readICO(bytes) {
    const view = viewOf(bytes);
    if (bytes.length < 22 || view.getUint32(0, true) !== 0x10000) throw new Error('This is not an ICO file.');
    return Array.from({ length: view.getUint16(4, true) }, (_, i) => {
      const at = 6 + i * 16, start = view.getUint32(at + 12, true), data = bytes.slice(start, start + view.getUint32(at + 8, true));
      if (data.length < 40) throw new Error('This ICO file is cut off.');
      const bits = isPNG(data) ? 32 : viewOf(data).getUint16(14, true);
      return { width: bytes[at] || 256, height: bytes[at + 1] || 256, bits, data };
    });
  }

  function writeICO(images) {
    const out = new Uint8Array(6 + images.length * 16 + images.reduce((sum, { data }) => sum + data.length, 0)), view = viewOf(out);
    view.setUint16(2, 1, true);
    view.setUint16(4, images.length, true);
    let start = 6 + images.length * 16;
    images.forEach((image, i) => {
      entry(view, 6 + i * 16, image);
      view.setUint32(18 + i * 16, start, true);
      out.set(image.data, start);
      start += image.data.length;
    });
    return out;
  }

  // The version details that Windows shows. They are blocks with a name, a value and more blocks in them.

  function readBlock(data, at = 0) {
    const view = viewOf(data), length = view.getUint16(at, true), size = view.getUint16(at + 2, true), isText = view.getUint16(at + 4, true) === 1, end = Math.min(at + length, data.length);
    let p = at + 6, key = '';
    for (; p + 1 < end && view.getUint16(p, true); p += 2) key += String.fromCharCode(view.getUint16(p, true));
    p = up(p + 2, 4);
    const value = data.slice(p, Math.min(end, p + (isText ? size * 2 : size))), blocks = [];
    for (p = up(p + value.length, 4); p + 6 <= end; p = up(p + view.getUint16(p, true), 4)) {
      if (!view.getUint16(p, true)) break;
      blocks.push(readBlock(data, p));
    }
    return { key, isText, value, blocks };
  }

  function buildBlock({ key, isText, value, blocks }) {
    const parts = [], start = up(6 + key.length * 2 + 2, 4);
    let size = start + value.length;
    for (const block of blocks) {
      const data = buildBlock(block);
      size = up(size, 4);
      parts.push([size, data]);
      size += data.length;
    }
    const out = new Uint8Array(size), view = viewOf(out);
    [size, isText ? value.length / 2 : value.length, Number(isText)].forEach((number, i) => view.setUint16(i * 2, number, true));
    [...key].forEach((letter, i) => view.setUint16(6 + i * 2, letter.charCodeAt(0), true));
    out.set(value, start);
    for (const [at, data] of parts) out.set(data, at);
    return out;
  }

  const wideText = text => {
    const out = new Uint8Array(text.length * 2 + 2);
    for (let i = 0; i < text.length; i++) viewOf(out).setUint16(i * 2, text.charCodeAt(i), true);
    return out;
  };
  const DETAILS = [
    ['FileDescription', 'Name in Windows'], ['ProductName', 'Product'], ['CompanyName', 'Company'], ['LegalCopyright', 'Copyright'], ['FileVersion', 'File version'], ['ProductVersion', 'Product version'],
    ['Comments', 'Comments'], ['InternalName', 'Internal name'], ['OriginalFilename', 'Original file name'], ['LegalTrademarks', 'Trademarks']
  ];
  const versionOf = tree => {
    const data = itemsOf(tree, VERSION)[0]?.items[0]?.data;
    return data ? readBlock(data) : null;
  };
  const tablesOf = block => block?.blocks.find(({ key }) => key === 'StringFileInfo')?.blocks ?? [];

  function readVersion(tree) {
    const found = {};
    for (const { key, value } of tablesOf(versionOf(tree))[0]?.blocks ?? []) found[key] = wide.decode(value).replace(/\0[\s\S]*$/, '');
    return found;
  }

  function writeVersion(source, changes) {
    const tree = readTree(source), old = versionOf(tree), values = { ...readVersion(tree), ...changes }, items = itemsOf(tree, VERSION);
    if (!Object.values(values).some(Boolean)) return writeTree(source, withItems(tree, VERSION, []));
    const fixed = old?.value.length >= 52 ? old.value.slice() : new Uint8Array(52), view = viewOf(fixed);
    if (!(old?.value.length >= 52)) [0xfeef04bd, 0x10000, 0, 0, 0, 0, 0x3f, 0, 4, 1].forEach((number, i) => view.setUint32(i * 4, number, true));
    // Windows also keeps both versions as four numbers.
    for (const [name, at] of [['FileVersion', 8], ['ProductVersion', 16]]) {
      if (!(name in changes)) continue;
      const numbers = (values[name].match(/\d+/g) ?? []).slice(0, 4).map(number => Math.min(65535, Number(number)));
      [2, 0, 6, 4].forEach((offset, i) => view.setUint16(at + offset, numbers[i] ?? 0, true));
    }
    const change = table => {
      const blocks = table.blocks.filter(({ key }) => changes[key] !== '').map(block => changes[block.key] === undefined ? block : { ...block, isText: true, value: wideText(changes[block.key]) });
      for (const [key, text] of Object.entries(changes)) if (text && !blocks.some(block => block.key === key)) blocks.push({ key, isText: true, value: wideText(text), blocks: [] });
      return { ...table, blocks };
    };
    const none = new Uint8Array(0), tables = tablesOf(old).length ? tablesOf(old) : [{ key: '040904B0', isText: true, value: none, blocks: [] }];
    const others = old?.blocks.filter(({ key }) => key !== 'StringFileInfo') ?? [], languages = { key: 'VarFileInfo', isText: true, value: none, blocks: [{ key: 'Translation', isText: false, value: Uint8Array.of(9, 4, 0xb0, 4), blocks: [] }] };
    const data = buildBlock({ key: 'VS_VERSION_INFO', isText: false, value: fixed, blocks: [{ key: 'StringFileInfo', isText: true, value: none, blocks: tables.map(change) }, ...others.length ? others : [languages]] });
    const item = items[0] ?? { id: 1, items: [{ id: ENGLISH }] };
    return writeTree(source, withItems(tree, VERSION, [{ ...item, items: [{ ...item.items[0], data }] }, ...items.slice(1)]));
  }

  // String tables: every block has 16 texts, which start with their length. Only Operation Krabby Patty uses them.

  function readStrings(tree) {
    return itemsOf(tree, STRINGS).flatMap(({ id, items }) => {
      const { data } = items[0], view = viewOf(data), found = [];
      for (let i = 0, at = 0; i < 16 && at + 2 <= data.length; i++) {
        const length = view.getUint16(at, true);
        if (length) found.push({ id: (id - 1) * 16 + i, text: wide.decode(data.subarray(at + 2, at + 2 + length * 2)) });
        at += 2 + length * 2;
      }
      return found;
    });
  }

  function writeString(source, id, text) {
    // The game asks Windows for these in its own letters, so others would become question marks.
    encode(text);
    const tree = readTree(source), block = (id >> 4) + 1, texts = new Map(readStrings(tree).map(item => [item.id, item.text])).set(id, text);
    const list = Array.from({ length: 16 }, (_, i) => texts.get((block - 1) * 16 + i) ?? ''), data = new Uint8Array(list.reduce((sum, text) => sum + 2 + text.length * 2, 0)), view = viewOf(data);
    let at = 0;
    for (const text of list) {
      view.setUint16(at, text.length, true);
      data.set(wideText(text).subarray(0, -2), at + 2);
      at += 2 + text.length * 2;
    }
    return writeTree(source, withItems(tree, STRINGS, itemsOf(tree, STRINGS).map(item => item.id === block ? { ...item, items: [{ ...item.items[0], data }, ...item.items.slice(1)] } : item)));
  }

  // Texts in the code. They are found by how the code uses them, so another version of a game works too. "places" are where the address of
  // a text is in the file.

  function textAt(bytes, head, address, most = 2000) {
    const start = placeOf(head, address - head.base), end = start < 0 ? -1 : bytes.indexOf(0, start);
    return end < 0 || end - start > most ? null : latin.decode(bytes.subarray(start, end));
  }

  const textIn = (bytes, place) => textAt(bytes, headers(bytes), viewOf(bytes).getUint32(place, true));

  // The addresses where the game finds the functions of Windows.
  function importsOf(bytes, head) {
    const { view } = head, found = new Map(), first = placeOf(head, view.getUint32(head.pe + 128, true));
    for (let at = first; at > 0 && at + 20 <= bytes.length && view.getUint32(at + 12, true); at += 20) {
      const list = view.getUint32(at + 16, true), names = placeOf(head, view.getUint32(at, true) || list);
      for (let i = 0; names > 0 && view.getUint32(names + i * 4, true); i++) {
        const name = view.getUint32(names + i * 4, true);
        if (!(name >>> 31)) found.set(textAt(bytes, head, name + 2 + head.base), list + i * 4 + head.base);
      }
    }
    return found;
  }

  function placesWith(bytes, view, address) {
    const found = [], low = address & 255;
    for (let p = bytes.indexOf(low); p >= 0 && p + 4 <= bytes.length; p = bytes.indexOf(low, p + 1)) if (view.getUint32(p, true) === address) found.push(p);
    return found;
  }

  const isRegister = byte => byte >= 0x50 && byte <= 0x57;
  // How long the "push" in front of a place is, when it pushes a small number or a register.
  const shortPush = (bytes, end) => bytes[end - 2] === 0x6a ? 2 : isRegister(bytes[end - 1]) ? 1 : 0;
  // "push esp ..., the title, call": how the games before September 2004 give the title to the window of OMT.
  const OMT_TITLE = [0x6a, 1, 0x8d, 0x44, 0x24, 0x13, 0x83, 0xec, 0x10, 0xc6, 0x44, 0x24, 0x34, 0, 0x8b, 0xcc, 0x89, 0x64, 0x24, 0x28, 0x50, 0x68];

  function readTexts(bytes) {
    const head = headers(bytes), { view } = head, imports = importsOf(bytes, head), code = head.sections.filter(({ flags }) => flags & 0x20000000), text = place => textAt(bytes, head, view.getUint32(place, true));
    const calls = name => {
      const address = imports.get(name);
      return address ? placesWith(bytes, view, address).filter(p => bytes[p - 2] === 0xff && bytes[p - 1] === 0x15).map(p => p - 2) : [];
    };
    const pushed = place => bytes[place] === 0x68 && text(place + 1) ? place + 1 : 0;
    let title = 0, name = [], file = false;

    for (const call of calls('CreateWindowExA')) {
      const at = call - shortPush(bytes, call);
      if (pushed(at - 5) && pushed(at - 10)) title = at - 9;
    }
    for (const { start, raw } of code) for (let p = bytes.indexOf(0x6a, start); !title && p >= 0 && p < start + raw; p = bytes.indexOf(0x6a, p + 1)) if (OMT_TITLE.every((byte, i) => bytes[p + i] === byte) && text(p + OMT_TITLE.length)) title = p + OMT_TITLE.length;

    // With this name the game finds out that it is already running.
    for (const call of calls('CreateFileMappingA')) {
      let at = call;
      for (const byte of [0xff, 0, 2, 0, 0x20]) {
        const size = shortPush(bytes, at);
        if (!size || byte && (size < 2 || bytes[at - 1] !== byte)) at = 0;
        at -= size;
      }
      if (at <= 0) continue;
      if (pushed(at - 5)) name = [at - 4];
      else if (isRegister(bytes[at - 1])) for (const from of [at - 6, at - 9]) {
        // In the movie game and Lights, Camera, Pants! the title, this name and the place in the registry are behind each other.
        const place = bytes[from] === 0xa1 ? placeOf(head, view.getUint32(from + 1, true) - head.base) : -1;
        if (place < 4 || !text(place) || !text(place - 4) || !/^software\\/i.test(text(place + 4) ?? '')) continue;
        name = [place];
        title ||= place - 4;
      }
    }
    for (const call of calls('CreateMutexA')) if (pushed(call - 9)) name = [call - 8];

    const messages = [];
    for (const call of calls('MessageBoxA')) {
      const at = call - shortPush(bytes, call);
      if (at === call) continue;
      if (pushed(at - 5)) messages.push({ text: at - 4, caption: pushed(at - 10) });
      // "push caption, lea ecx, push ecx": the text comes from somewhere else.
      else if (isRegister(bytes[at - 1]) && bytes[at - 7] === 0x8d && pushed(at - 12)) messages.push({ text: 0, caption: at - 11 });
    }
    // Nighty Nightmare and Avatar look for a window of the same class, which has the same text as the title.
    const captions = new Set(messages.map(({ caption }) => caption));
    for (const call of calls('FindWindowA')) if (pushed(call - 5)) name = placesWith(bytes, view, view.getUint32(call - 4, true)).filter(place => place !== title && !captions.has(place));

    const registry = [], start = encode('oftware\\');
    for (let p = bytes.indexOf(0x73 - 0x20); p >= 0; p = bytes.indexOf(0x53, p + 1)) {
      if (!start.every((byte, i) => bytes[p + 1 + i] === byte) || /^software\\microsoft/i.test(latin.decode(bytes.subarray(p, p + 18)))) continue;
      const address = addressOf(head, p);
      if (address) registry.push(...placesWith(bytes, view, address));
    }
    const whole = latin.decode(bytes), files = [...new Set([...whole.matchAll(/(?:elements\\)?text\\(?:errors|interface)(?=\.\w{3}\0)/gi)].map(([path]) => path.toLowerCase().replaceAll('\\', '/')))];
    if (!title) file = files.some(path => path.endsWith('interface')) && whole.includes('CarsClass');

    const field = places => places.length ? { places, text: text(places[0]) } : null;
    const titles = new Map();
    for (const { caption } of messages) if (caption) titles.set(text(caption), [...titles.get(text(caption)) ?? [], caption]);
    return { title: title ? field([title]) : null, titleInFile: file, name: field(name), registry: field(registry), messages: messages.filter(({ text }) => text).map(({ text }) => field([text])), captions: [...titles.values()].map(field), files, usesStrings: calls('LoadStringA').length > 0 };
  }

  function writeText(source, places, text) {
    const code = encode(text);
    let bytes = source.slice();
    for (const target of new Set(places.map(place => viewOf(source).getUint32(place, true)))) {
      let head = headers(bytes), { view } = head;
      const own = places.filter(place => view.getUint32(place, true) === target), added = () => headers(bytes).sections.find(({ name, start }) => name === SECTION && viewOf(bytes).getUint32(start, true) === MARK), start = placeOf(head, target - head.base);
      if (start < 0) throw new Error('This text was not found in the EXE.');
      const end = bytes.indexOf(0, start), old = added(), inside = old && start >= old.start && start < old.start + old.raw;
      const room = inside ? view.getUint32(start - 4, true) : bytes.subarray(end, up(end + 1, 4)).some(Boolean) ? end - start + 1 : up(end + 1, 4) - start;
      if (code.length < room && placesWith(bytes, view, target).every(place => own.includes(place))) {
        bytes.fill(0, start, start + room);
        bytes.set(code, start);
        continue;
      }
      const size = Math.max(SMALLEST, up(code.length + 1, 4));
      if (!old) {
        ({ bytes } = addSection(bytes, SECTION, FIRST + 4 + size, 0xc0000040));
        const { start } = headers(bytes).sections.at(-1);
        viewOf(bytes).setUint32(start, MARK, true);
        viewOf(bytes).setUint32(start + 4, FIRST, true);
      }
      const used = viewOf(bytes).getUint32(added().start + 4, true);
      if (used + 4 + size > added().raw) bytes = grow(bytes, added().address, used + 4 + size);
      if (!bytes) throw new Error('This EXE has no room for more texts.');
      head = headers(bytes);
      const home = added();
      head.view.setUint32(home.start + 4, used + 4 + size, true);
      head.view.setUint32(home.start + used, size, true);
      bytes.set(code, home.start + used + 4);
      // The places are in front of the new section, so they did not move.
      own.forEach(place => head.view.setUint32(place, home.address + used + 4 + head.base, true));
    }
    return finish(bytes);
  }

  // Cars has its title in a text file: "title", a tab and the text. Packed files are a number of lines with their lengths, changed with 0x30.
  function unpack(bytes) {
    const view = viewOf(bytes), lines = [];
    for (let i = 0, at = 2; i < view.getUint16(0, true); i++) {
      const length = view.getUint16(at, true);
      lines.push(latin.decode(bytes.subarray(at + 2, at + 2 + length).map(byte => byte ^ 0x30)));
      at += 2 + length;
    }
    return lines;
  }
  const TITLE = /^(title\t+)([^\t\r\n]+)/;
  const linesOf = (bytes, packed) => packed ? unpack(bytes) : latin.decode(bytes).split(/(?<=\n)/);
  const readTitle = (bytes, packed) => linesOf(bytes, packed).map(line => line.match(TITLE)?.[2]).find(Boolean) ?? null;
  function writeTitle(bytes, packed, text) {
    const lines = linesOf(bytes, packed).map(line => line.replace(TITLE, (_, start) => start + text));
    const code = line => Uint8Array.from(line, letter => LETTERS.indexOf(letter));
    encode(text);
    if (!packed) return code(lines.join(''));
    return Uint8Array.from([lines.length & 255, lines.length >> 8, ...lines.flatMap(line => [line.length & 255, line.length >> 8, ...code(line).map(byte => byte ^ 0x30)])]);
  }

  // An ICO file has nothing but an icon.
  const readIconFile = bytes => ({ title: null, titleInFile: false, name: null, registry: null, messages: [], captions: [], files: [], strings: [], version: {}, icon: readICO(bytes) });

  function read(bytes) {
    const tree = readTree(bytes), texts = readTexts(bytes);
    return { ...texts, icon: readIcon(tree), version: readVersion(tree), strings: texts.usesStrings ? readStrings(tree) : [], made: new Date(headers(bytes).view.getUint32(headers(bytes).pe + 8, true) * 1000) };
  }

  return { read, readIconFile, textIn, writeText, writeIcon, writeVersion, writeString, readTitle, writeTitle, isPNG, decodeImage, encodeImage, readICO, writeICO, DETAILS, headers, readTree, placeOf, addressOf, addSection, grow, finish, textAt, unpack };
})();
