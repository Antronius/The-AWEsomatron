const ModelGranny2 = (() => {
  const MAGIC = [0xcab067b8, 0x0fb16df8, 0x7e8c7284, 0x1e00195e], NEWER = [0xc06cde29, 0x2b53a4ba, 0xa5b7f525, 0xeee266f6];
  const NAMES = ['end', 'inline', 'reference', 'array', 'pointers', 'variant', 'unused', 'variantArray', 'string', 'transform', 'float', 'i8', 'u8', 'bi8', 'nu8', 'i16', 'u16', 'bi16', 'nu16', 'i32', 'u32', 'half', 'empty'];
  const SIZES = { reference: 4, array: 8, pointers: 8, variant: 8, variantArray: 12, string: 4, transform: 68, float: 4, i8: 1, u8: 1, bi8: 1, nu8: 1, i16: 2, u16: 2, bi16: 2, nu16: 2, i32: 4, u32: 4, half: 2, empty: 4 };
  const POINTERS = new Set(['reference', 'array', 'pointers', 'variant', 'variantArray', 'string', 'empty']);
  const GET = {
    float: (v, a) => v.getFloat32(a, true), i8: (v, a) => v.getInt8(a), u8: (v, a) => v.getUint8(a), bi8: (v, a) => v.getInt8(a) / 127, nu8: (v, a) => v.getUint8(a) / 255, i16: (v, a) => v.getInt16(a, true), u16: (v, a) => v.getUint16(a, true),
    bi16: (v, a) => v.getInt16(a, true) / 32767, nu16: (v, a) => v.getUint16(a, true) / 65535, i32: (v, a) => v.getInt32(a, true), u32: (v, a) => v.getUint32(a, true), half: (v, a) => halfOf(v.getUint16(a, true))
  };
  const SET = {
    float: (v, a, x) => v.setFloat32(a, x, true), i8: (v, a, x) => v.setInt8(a, x), u8: (v, a, x) => v.setUint8(a, x), bi8: (v, a, x) => v.setInt8(a, Math.round(x * 127)), nu8: (v, a, x) => v.setUint8(a, Math.round(x * 255)), i16: (v, a, x) => v.setInt16(a, x, true),
    u16: (v, a, x) => v.setUint16(a, x, true), bi16: (v, a, x) => v.setInt16(a, Math.round(x * 32767), true), nu16: (v, a, x) => v.setUint16(a, Math.round(x * 65535), true), i32: (v, a, x) => v.setInt32(a, x, true), u32: (v, a, x) => v.setUint32(a, x, true), half: (v, a, x) => v.setUint16(a, toHalf(x), true)
  };

  function halfOf(bits) {
    const sign = bits & 0x8000 ? -1 : 1, power = bits >> 10 & 31, part = bits & 1023;
    return sign * (power ? 2 ** (power - 15) * (1 + part / 1024) : part * 2 ** -24);
  }

  function toHalf(value) {
    const sign = value < 0 ? 0x8000 : 0, size = Math.abs(value);
    if (size < 2 ** -14) return sign | Math.round(size * 2 ** 24);
    const power = Math.min(15, Math.floor(Math.log2(size))), part = Math.min(1023, Math.round((size / 2 ** power - 1) * 1024));
    return sign | power + 15 << 10 | part;
  }

  const sizes = new Map(), plain = new Map();

  function sizeOf(type) {
    if (!sizes.has(type)) sizes.set(type, type.reduce((sum, member) => sum + (member.type === 'inline' ? sizeOf(member.of) : SIZES[member.type]) * (member.width || 1), 0));
    return sizes.get(type);
  }

  function isPlain(type) {
    if (!plain.has(type)) plain.set(type, type.every(member => member.type === 'inline' ? isPlain(member.of) : !POINTERS.has(member.type)));
    return plain.get(type);
  }

  const isGranny2 = bytes => {
    if (bytes.length < 88) return false;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    return [MAGIC, NEWER].some(magic => magic.every((value, i) => view.getUint32(i * 4, true) === value));
  };

  function read(bytes) {
    if (!isGranny2(bytes)) throw new Error('This is not a Granny 2 file for the PC games.');
    const file = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), u32 = at => file.getUint32(at, true), list = 32 + u32(44);
    if (u32(36) > bytes.length) throw new Error('The file ends too early.');
    if (list + u32(48) * 44 > bytes.length) throw new Error('This file is damaged.');
    const sections = Array.from({ length: u32(48) }, (_, i) => {
      const [type, start, size, full, , first, second, links, count] = Array.from({ length: 9 }, (_, k) => u32(list + i * 44 + k * 4)), packed = bytes.subarray(start, start + size);
      if (start + size > bytes.length || links + count * 12 > bytes.length || full > 0x20000000) throw new Error('This file is damaged.');
      const data = !full && !size ? new Uint8Array() : type ? ModelOodle.unpack(type, packed, [first, second], full) : packed.slice(), targets = new Map();
      for (let k = 0; k < count; k++) targets.set(u32(links + k * 12), { section: u32(links + k * 12 + 4), at: u32(links + k * 12 + 8) });
      return { data, targets, view: new DataView(data.buffer, data.byteOffset, data.byteLength) };
    });
    const types = new Map(), objects = new Map(), latin = new TextDecoder('windows-1252');
    const target = (place, add = 0) => sections[place.section].targets.get(place.at + add) ?? null;
    const word = (place, add = 0) => sections[place.section].view.getUint32(place.at + add, true);

    function text(place) {
      if (!place) return null;
      const { data } = sections[place.section];
      let end = place.at;
      while (data[end]) end++;
      return latin.decode(data.subarray(place.at, end));
    }

    function typeAt(place) {
      if (!place) return null;
      const key = `${place.section} ${place.at}`;
      if (types.has(key)) return types.get(key);
      const type = [];
      types.set(key, type);
      for (let at = place.at; ; at += 32) {
        const here = { section: place.section, at }, kind = word(here);
        if (!kind) return type;
        if (!NAMES[kind]) throw new Error('This file has a kind of data that cannot be read.');
        type.push({ type: NAMES[kind], name: text(target(here, 4)), of: typeAt(target(here, 8)), width: word(here, 12), extra: [16, 20, 24].map(add => word(here, add)) });
      }
    }

    function objectAt(place, type) {
      const key = `${place.section} ${place.at}`, known = objects.get(key)?.find(entry => entry.type === type);
      if (known) return known.object;
      const object = {};
      if (!objects.has(key)) objects.set(key, []);
      objects.get(key).push({ type, object });
      fill(object, place, type);
      return object;
    }

    function rowsAt(place, count, type) {
      if (!place || !count) return isPlain(type ?? []) ? { type, count: 0, bytes: new Uint8Array() } : [];
      const size = sizeOf(type), { data } = sections[place.section];
      if (count > data.length || place.at + size * count > data.length) throw new Error('This file is damaged.');
      if (isPlain(type)) return { type, count, bytes: data.slice(place.at, place.at + size * count) };
      return Array.from({ length: count }, (_, i) => objectAt({ section: place.section, at: place.at + i * size }, type));
    }

    function pointersAt(place, count) {
      if (!place) return 0;
      if (place.at + count * 4 > sections[place.section].data.length) throw new Error('This file is damaged.');
      return count;
    }

    function valueAt(place, { type, of }) {
      const { view } = sections[place.section], { at } = place;
      switch (type) {
        case 'inline': return objectAt(place, of);
        case 'reference': return target(place) && objectAt(target(place), of);
        case 'array': return rowsAt(target(place, 4), word(place), of);
        case 'pointers': return Array.from({ length: pointersAt(target(place, 4), word(place)) }, (_, i) => {
          const to = target(target(place, 4), i * 4);
          return to && objectAt(to, of);
        });
        case 'variant': return target(place) && target(place, 4) ? { type: typeAt(target(place)), value: objectAt(target(place, 4), typeAt(target(place))) } : null;
        case 'variantArray': return target(place) ? { type: typeAt(target(place)), rows: rowsAt(target(place, 8), word(place, 4), typeAt(target(place))) } : null;
        case 'string': return text(target(place));
        case 'transform': {
          const floats = Array.from({ length: 16 }, (_, i) => view.getFloat32(at + 4 + i * 4, true));
          return { flags: word(place), position: floats.slice(0, 3), rotation: floats.slice(3, 7), scale: floats.slice(7) };
        }
        case 'empty': return null;
        default: return GET[type](view, at);
      }
    }

    function fill(object, place, type) {
      let { at } = place;
      for (const member of type) {
        const size = member.type === 'inline' ? sizeOf(member.of) : SIZES[member.type], read = i => valueAt({ section: place.section, at: at + i * size }, member);
        object[member.name] = member.width ? Array.from({ length: member.width }, (_, i) => read(i)) : read(0);
        at += size * (member.width || 1);
      }
    }

    const type = typeAt({ section: u32(52), at: u32(56) });
    return { type, root: objectAt({ section: u32(60), at: u32(64) }, type), tag: u32(68) };
  }

  let table = null;
  function checksum(bytes) {
    table ??= Array.from({ length: 256 }, (_, i) => {
      for (let k = 0; k < 8; k++) i = i & 1 ? 0xedb88320 ^ i >>> 1 : i >>> 1;
      return i >>> 0;
    });
    let sum = 0xffffffff;
    for (const byte of bytes) sum = table[(sum ^ byte) & 255] ^ sum >>> 8;
    return (sum ^ 0xffffffff) >>> 0;
  }

  const encodeText = text => Uint8Array.from([...text], letter => {
    const code = letter.charCodeAt(0);
    if (code < 128 || code > 159 && code < 256) return code;
    const known = Array.from({ length: 32 }, (_, i) => new TextDecoder('windows-1252').decode(Uint8Array.of(128 + i))).indexOf(letter);
    return known < 0 ? 95 : 128 + known;
  });

  class Section {
    constructor() {
      this.data = new Uint8Array(4096);
      this.view = new DataView(this.data.buffer);
      this.size = 0;
      this.links = [];
    }

    room(count, step = 4) {
      const at = Math.ceil(this.size / step) * step;
      this.size = at + count;
      if (this.size > this.data.length) {
        const bigger = new Uint8Array(this.size * 2);
        bigger.set(this.data);
        this.data = bigger;
        this.view = new DataView(bigger.buffer);
      }
      return at;
    }
  }

  function write({ type: rootType, root, tag }) {
    const sections = Array.from({ length: 8 }, () => new Section()), types = new Map(), objects = new Map(), strings = new Map(), blocks = new Map(), jobs = [];
    const link = (from, at, to) => { if (to) sections[from].links.push([at, to.section, to.at]); };

    function put(section, bytes, step) {
      const at = sections[section].room(bytes.length, step);
      sections[section].data.set(bytes, at);
      return { section, at };
    }

    function text(section, value) {
      if (value === null || value === undefined) return null;
      const key = `${section} ${value}`;
      if (!strings.has(key)) strings.set(key, put(section, Uint8Array.of(...encodeText(value), 0), 1));
      return strings.get(key);
    }

    function typePlace(type) {
      if (!type) return null;
      if (types.has(type)) return types.get(type);
      const place = { section: 6, at: sections[6].room((type.length + 1) * 32) };
      types.set(type, place);
      type.forEach((member, i) => {
        const at = place.at + i * 32, values = [NAMES.indexOf(member.type), 0, 0, member.width, ...member.extra];
        values.forEach((value, k) => sections[6].view.setUint32(at + k * 4, value, true));
        link(6, at + 4, text(6, member.name));
        link(6, at + 8, typePlace(member.of));
      });
      return place;
    }

    function rows(value, type) {
      const block = value?.bytes ? value : null, count = block ? block.count : value?.length ?? 0;
      if (!count) return null;
      if (blocks.has(value)) return blocks.get(value);
      let place;
      if (block) {
        const big = type.some(({ name }) => name === 'Position') || type.length === 1 && ['Int16', 'Int32', 'UInt8'].includes(type[0].name) && block.bytes.length > 256;
        place = put(big ? 3 : 0, block.bytes, big ? 32 : 4);
      } else {
        const size = sizeOf(type);
        place = { section: 0, at: sections[0].room(size * count) };
        value.forEach((object, i) => remember(object, type, { section: 0, at: place.at + i * size }));
      }
      blocks.set(value, place);
      return place;
    }

    function remember(object, type, place) {
      if (!objects.has(object)) objects.set(object, []);
      objects.get(object).push({ type, place });
      jobs.push([object, type, place]);
    }

    function objectPlace(object, type) {
      if (!object) return null;
      const known = objects.get(object)?.find(entry => entry.type === type);
      if (known) return known.place;
      const place = { section: 0, at: sections[0].room(sizeOf(type)) };
      remember(object, type, place);
      return place;
    }

    function store(value, member, { section, at }) {
      const number = (add, x) => sections[section].view.setUint32(at + add, x, true), count = list => list?.count ?? list?.length ?? 0;
      switch (member.type) {
        case 'inline': return save(value, member.of, { section, at });
        case 'reference': return link(section, at, objectPlace(value, member.of));
        case 'array': {
          const place = rows(value, member.of);
          number(0, count(value));
          return link(section, at + 4, place);
        }
        case 'pointers': {
          if (!value?.length) return undefined;
          const place = { section: 0, at: sections[0].room(value.length * 4) };
          value.forEach((object, i) => link(0, place.at + i * 4, objectPlace(object, member.of)));
          number(0, value.length);
          return link(section, at + 4, place);
        }
        case 'variant': {
          if (!value) return undefined;
          const place = objectPlace(value.value, value.type);
          link(section, at, typePlace(value.type));
          return link(section, at + 4, place);
        }
        case 'variantArray': {
          if (!value) return undefined;
          const place = rows(value.rows, value.type);
          link(section, at, typePlace(value.type));
          number(4, count(value.rows));
          return link(section, at + 8, place);
        }
        case 'string': return link(section, at, text(section, value));
        case 'transform': {
          number(0, value.flags);
          return [...value.position, ...value.rotation, ...value.scale].forEach((x, i) => sections[section].view.setFloat32(at + 4 + i * 4, x, true));
        }
        case 'empty': return undefined;
        default: return SET[member.type](sections[section].view, at, value);
      }
    }

    function save(object, type, place) {
      let { at } = place;
      for (const member of type) {
        const size = member.type === 'inline' ? sizeOf(member.of) : SIZES[member.type], value = object[member.name];
        for (let i = 0; i < (member.width || 1); i++) store(member.width ? value[i] : value, member, { section: place.section, at: at + i * size });
        at += size * (member.width || 1);
      }
    }

    const start = objectPlace(root, rootType);
    for (let i = 0; i < jobs.length; i++) save(...jobs[i]);
    const kind = typePlace(rootType), head = 32 + 56 + 8 * 44;
    let end = head;
    const places = sections.map(section => {
      const at = end;
      section.room(0, 4);
      end = at + section.size;
      return at;
    });
    const linkPlaces = sections.map(({ links }) => {
      const at = end;
      end += links.length * 12;
      return at;
    });
    const bytes = new Uint8Array(end), view = new DataView(bytes.buffer), set = (at, ...values) => values.forEach((value, i) => view.setUint32(at + i * 4, value, true));
    set(0, ...MAGIC, head, 0, 0, 0, 6, end, 0, 56, 8, kind.section, kind.at, start.section, start.at, tag);
    sections.forEach(({ data, size, links }, i) => {
      set(88 + i * 44, 0, places[i], size, size, i === 3 ? 32 : 4, 0, 0, linkPlaces[i], links.length, linkPlaces[i], 0);
      bytes.set(data.subarray(0, size), places[i]);
      links.forEach((entry, k) => set(linkPlaces[i] + k * 12, ...entry));
    });
    set(40, checksum(bytes.subarray(88)));
    return bytes;
  }

  function columns({ type, count, bytes }) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), size = sizeOf(type), found = {};
    let start = 0;
    for (const member of type) {
      const width = member.width || 1, step = SIZES[member.type], values = new Float64Array(count * width);
      for (let i = 0; i < count; i++) {
        for (let k = 0; k < width; k++) values[i * width + k] = GET[member.type](view, i * size + start + k * step);
      }
      found[member.name] = { width, values };
      start += width * step;
    }
    return found;
  }

  function block(type, count, columnsOf) {
    const size = sizeOf(type), bytes = new Uint8Array(size * count), view = new DataView(bytes.buffer);
    let start = 0;
    for (const member of type) {
      const width = member.width || 1, step = SIZES[member.type], values = columnsOf[member.name];
      for (let i = 0; i < count * width; i++) SET[member.type](view, Math.floor(i / width) * size + start + i % width * step, values?.[i] ?? 0);
      start += width * step;
    }
    return { type, count, bytes };
  }

  return { version: 50, isGranny2, read, write, columns, block, sizeOf, encodeText, checksum };
})();
