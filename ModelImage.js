const ModelImage = (() => {
  const text = bytes => String.fromCharCode(...bytes), codes = string => Array.from(string, letter => letter.charCodeAt(0) & 255), be = (value, size) => Array.from({ length: size }, (_, i) => value >>> 8 * (size - 1 - i) & 255);
  const viewOf = bytes => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), stem = name => name.split(/[\\/]/).pop().replace(/\.[^.]*$/, '');
  const LOOK = [0, 1, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 255, 255, 255, 255, 255, 255, 121, 121, 121, 121, 109, 109, 133, 133, 133, 133, 121, 121, 0, 1, 0, 1, 0, 1, 0, 1, ...codes('Canv')];

  function decodeTGA(bytes) {
    const view = viewOf(bytes), type = bytes[2], bits = bytes[16], flags = bytes[17], width = view.getUint16(12, true), height = view.getUint16(14, true), size = Math.ceil(bits / 8), start = 18 + bytes[0], mapSize = Math.ceil(bytes[7] / 8);
    if (![1, 2, 3, 9, 10, 11].includes(type) || !width || !height) throw new Error('This TGA picture cannot be read.');
    const colour = (at, depth) => {
      if (depth === 8) return [bytes[at], bytes[at], bytes[at], 255];
      if (depth < 24) return [10, 5, 0].map(shift => (view.getUint16(at, true) >> shift & 31) * 255 / 31).concat(255);
      return [bytes[at + 2], bytes[at + 1], bytes[at], depth === 32 ? bytes[at + 3] : 255];
    };
    const pixel = at => (type & 7) === 1 ? colour(start + ((size === 2 ? view.getUint16(at, true) : bytes[at]) - view.getUint16(3, true)) * mapSize, bytes[7]) : colour(at, bits);
    const data = new Uint8ClampedArray(width * height * 4);
    let at = start + (bytes[1] ? view.getUint16(5, true) * mapSize : 0), same = 0, raw = 0, value;
    for (let i = 0; i < width * height; i++) {
      if (type > 8 && !same && !raw) {
        const head = bytes[at++];
        if (head & 128) {
          same = (head & 127) + 1;
          value = pixel(at);
          at += size;
        } else raw = head + 1;
      }
      if (same) same--;
      else {
        value = pixel(at);
        at += size;
        if (raw) raw--;
      }
      const x = i % width, y = Math.floor(i / width);
      data.set(value, 4 * ((flags & 32 ? y : height - 1 - y) * width + (flags & 16 ? width - 1 - x : x)));
    }
    return { width, height, data };
  }

  async function readPNG(bytes) {
    const view = viewOf(bytes), width = view.getUint32(16), height = view.getUint32(20), line = width * 4, parts = [];
    for (let at = 8; at + 12 <= bytes.length;) {
      const size = view.getUint32(at);
      if (text(bytes.subarray(at + 4, at + 8)) === 'IDAT') parts.push(bytes.slice(at + 8, at + 8 + size));
      at += size + 12;
    }
    const raw = new Uint8Array(await new Response(new Blob(parts).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer()), data = new Uint8ClampedArray(line * height);
    if (raw.length < (line + 1) * height) throw new Error('This PNG picture is damaged.');
    for (let y = 0; y < height; y++) {
      const kind = raw[y * (line + 1)], from = y * (line + 1) + 1, to = y * line;
      for (let x = 0; x < line; x++) {
        const left = x > 3 ? data[to + x - 4] : 0, up = y ? data[to + x - line] : 0, corner = x > 3 && y ? data[to + x - line - 4] : 0, guess = left + up - corner;
        const [a, b, c] = [left, up, corner].map(value => Math.abs(guess - value)), add = [0, left, up, left + up >> 1, a <= b && a <= c ? left : b <= c ? up : corner][kind];
        data[to + x] = raw[from + x] + add & 255;
      }
    }
    return { width, height, data };
  }

  async function decode(bytes) {
    const known = bytes[0] === 0x89 || bytes[0] === 0xff && bytes[1] === 0xd8 || bytes[0] === 0x42 && bytes[1] === 0x4d || String.fromCharCode(...bytes.subarray(0, 4), ...bytes.subarray(8, 12)) === 'RIFFWEBP';
    if (!known) return decodeTGA(bytes);
    if (bytes[0] === 0x89 && bytes[24] === 8 && bytes[25] === 6 && !bytes[28]) return readPNG(bytes);
    const bitmap = await createImageBitmap(new Blob([bytes]), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }), canvas = new OffscreenCanvas(bitmap.width, bitmap.height), context = canvas.getContext('2d', { willReadFrequently: true });
    context.drawImage(bitmap, 0, 0);
    return { width: bitmap.width, height: bitmap.height, data: context.getImageData(0, 0, bitmap.width, bitmap.height).data };
  }

  async function toPNG({ width, height, data }) {
    const line = width * 4, raw = new Uint8Array((line + 1) * height);
    for (let y = 0; y < height; y++) {
      const at = y * (line + 1);
      raw[at] = 1;
      for (let x = 0; x < line; x++) raw[at + 1 + x] = data[y * line + x] - (x < 4 ? 0 : data[y * line + x - 4]);
    }
    const part = (type, content) => {
      const body = Uint8Array.from([...codes(type), ...content]);
      return [...be(content.length, 4), ...body, ...be(ModelGranny2.checksum(body), 4)];
    };
    const packed = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
    return Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, ...part('IHDR', [...be(width, 4), ...be(height, 4), 8, 6, 0, 0, 0]), ...part('IDAT', packed), ...part('IEND', [])]);
  }

  function readCanvas(bytes) {
    const view = viewOf(bytes);
    if (!['OmCv', 'OmMC'].includes(text(bytes.subarray(0, 4))) || text(bytes.subarray(8, 12)) !== 'OmGW') throw new Error('This OMT picture cannot be read.');
    const width = view.getUint16(12), height = view.getUint16(14), depth = view.getUint16(16), unit = [1, 2, 4][bytes[18]], line = view.getUint16(20), data = new Uint8ClampedArray(width * height * 4);
    let at = 24, key = null, colours = null;
    if (view.getInt16(22)) {
      if (bytes[19]) key = view.getUint32(at);
      at += bytes[19] ? 4 : 6;
    }
    at += 2;
    if (view.getInt16(at - 2)) {
      const wide = text(bytes.subarray(at, at + 4)) === 'OPa2';
      at += 4;
      if (wide && !bytes[at]) at++;
      const count = view.getUint32(at);
      at += 4;
      colours = Array.from({ length: count }, (_, i) => [bytes[at + i * 6], bytes[at + i * 6 + 2], bytes[at + i * 6 + 4]]);
      at += count * 6 + (wide ? 4096 : 0);
    }
    at += 4;
    for (let y = 0; y < height; y++) {
      const end = at + 2 + view.getUint16(at), row = new Uint8Array(line), cells = viewOf(row);
      let from = at + 2, to = 0;
      while (from < end && to < line) {
        const control = bytes[from] << 24 >> 24;
        from += unit;
        if (control === -128 && unit === 1) continue;
        for (let i = 0; i <= Math.abs(control) && to < line; i++, to += unit) {
          const source = control >= 0 ? from + i * unit : from;
          row.set(bytes.subarray(source, source + unit), to);
        }
        from += control >= 0 ? (control + 1) * unit : unit;
      }
      at = end;
      for (let x = 0; x < width; x++) {
        const value = depth === 32 ? cells.getUint32(x * 4) : depth === 16 ? cells.getUint16(x * 2) : depth === 8 ? row[x] : row[x >> 1] >> (x % 2 ? 0 : 4) & 15, grey = depth === 8 ? value : value * 17;
        const colour = depth === 32 ? [value >> 16 & 255, value >> 8 & 255, value & 255] : depth === 16 ? [10, 5, 0].map(shift => (value >> shift & 31) << 3 | (value >> shift & 31) >> 2) : colours?.[value] ?? [grey, grey, grey];
        data.set([...colour, value === key ? 0 : 255], 4 * (y * width + x));
      }
    }
    return { width, height, data };
  }

  function writeCanvas({ width, height, data }) {
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 ||
        width * 4 > 65535 || height > 65535 || data.length !== width * height * 4) {
      throw new Error('This picture is too large for the OMT canvas format.');
    }
    const clear = data.some((value, i) => i % 4 === 3 && value < 128), rows = [];
    let key = 0xff00ff;
    if (clear) {
      const used = new Uint8Array(1 << 24);
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] >= 128) used[data[i] << 16 | data[i + 1] << 8 | data[i + 2]] = 1;
      }
      if (used[key]) {
        key = used.indexOf(0);
        if (key < 0) throw new Error('This picture uses every RGB colour and also needs transparency. The OMT colour key cannot represent both.');
      }
    }
    for (let y = 0; y < height; y++) {
      const cells = Array.from({ length: width }, (_, x) => {
        const i = 4 * (y * width + x);
        return clear && data[i + 3] < 128 ? key : data[i] << 16 | data[i + 1] << 8 | data[i + 2];
      }), row = [], control = value => row.push(value & 255, value >> 8 & 255, value >> 16 & 255, value >> 24 & 255);
      for (let x = 0; x < width;) {
        let count = 1;
        while (count < 128 && x + count < width && cells[x + count] === cells[x]) count++;
        if (count > 2) {
          control(1 - count);
          row.push(...be(cells[x], 4));
        } else {
          count = 1;
          while (count < 128 && x + count < width && !(cells[x + count] === cells[x + count + 1] && cells[x + count] === cells[x + count + 2])) count++;
          control(count - 1);
          for (let i = 0; i < count; i++) row.push(...be(cells[x + i], 4));
        }
        x += count;
      }
      if (row.length > 65535) throw new Error('A picture row is too wide for the OMT canvas format.');
      rows.push(Uint8Array.from([...be(row.length, 2), ...row]));
    }
    const size = rows.reduce((sum, row) => sum + row.length, 0);
    return ModelGranny1.join([Uint8Array.from([...codes('OmCv'), 0, 0, 0x10, 0x0c, ...codes('OmGW'), ...be(width, 2), ...be(height, 2), 0, 32, 2, 1, ...be(width * 4, 2), ...(clear ? [0, 1, ...be(key, 4)] : [0, 0]), 0, 0, ...be(size, 4)]), ...rows]);
  }

  function readOMT(bytes) {
    const view = viewOf(bytes);
    if (text(bytes.subarray(0, 4)) !== '0MF2') throw new Error('This is not an OMT file.');
    let at = view.getUint32(4);
    const next = () => view.getUint32((at += 4) - 4);
    const groups = Array.from({ length: next() }, () => ({
      type: text(bytes.subarray(at, at += 4)), entries: Array.from({ length: next() }, () => {
        const id = next(), offset = next(), length = next(), size = bytes[at++], name = text(bytes.subarray(at, at += size));
        return { id, name, offset, data: bytes.slice(offset, offset + length) };
      })
    }));
    return groups.filter(group => group.type !== '0HDR');
  }

  function writeOMT(groups) {
    const kept = groups.filter(group => group.entries.length), entries = kept.flatMap(group => group.entries).sort((a, b) => a.offset - b.offset), places = new Map();
    let offset = 8;
    for (const entry of entries) {
      places.set(entry, offset);
      offset += entry.data.length;
    }
    const size = 8 + 8 + 13 + kept.reduce((sum, group) => sum + 8 + group.entries.reduce((total, entry) => total + 13 + entry.name.length, 0), 0);
    const list = kept.flatMap(group => [...codes(group.type), ...be(group.entries.length, 4), ...group.entries.flatMap(entry => [...be(entry.id, 4), ...be(places.get(entry), 4), ...be(entry.data.length, 4), entry.name.length, ...codes(entry.name)])]);
    return ModelGranny1.join([Uint8Array.from([...codes('0MF2'), ...be(offset, 4)]), ...entries.map(entry => entry.data), Uint8Array.from([...be(kept.length + 1, 4), ...list, ...codes('0HDR'), ...be(1, 4), ...codes('0HID'), ...be(offset, 4), ...be(size, 4), 0, 0, 0, 0, 0])]);
  }

  function flagsIn(data) {
    const view = viewOf(data), flags = new Map();
    for (let i = 0, at = 6; i < view.getUint32(2); i++) {
      const type = text(data.subarray(at, at + 4)), count = view.getUint32(at + 8);
      at += 12;
      for (let k = 0; k < count; k++, at += 9) flags.set(`${type} ${view.getUint32(at)}`, [...data.subarray(at + 4, at + 9)]);
    }
    return flags;
  }

  function registry(groups, flags) {
    const listed = groups.filter(group => group.type !== 'mCTy');
    return Uint8Array.from([0, 5, ...be(listed.length, 4), ...listed.flatMap(group => [...codes(group.type), 0, 1, 0, 0, ...be(group.entries.length, 4), ...group.entries.flatMap(entry => [...be(entry.id, 4), ...(flags.get(`${group.type} ${entry.id}`) ?? [0, 0, group.type === '3DMa' ? 1 : 0, 0, 0])])])]);
  }

  const pictureId = data => viewOf(data).getUint32(46);
  const isLinked = data => data.length >= 50 && text(data.subarray(42, 46)) === 'Canv';

  function texturesOf(groups) {
    const list = type => groups.find(group => group.type === type)?.entries ?? [];
    return list('3DMa').map(({ name, data }) => ({ name, canvas: text(data.subarray(42, 46)) === 'Canv' ? list('Canv').find(entry => entry.id === pictureId(data)) : list('Canv').find(entry => entry.name === name) })).filter(({ canvas }) => canvas);
  }

  function materialsOf(groups) {
    const entries = groups.find(group => group.type === '3DMa')?.entries ?? [];
    return entries.flatMap(({ name, data }) => {
      if (data.length < 18) return [];
      const view = viewOf(data), version = view.getUint16(0), kind = view.getUint16(2);
      if (version !== 1 || ![0, 2].includes(kind)) return [];
      const transparency = view.getFloat32(4);
      if (!Number.isFinite(transparency) || transparency < 0 || transparency > 1) return [];
      return [{ name, transparency }];
    });
  }

  const plainOf = groups => {
    const known = new Set(texturesOf(groups).map(({ name }) => name));
    return (groups.find(({ type }) => type === '3DMa')?.entries ?? []).map(({ name }) => name).filter(name => !known.has(name));
  };

  // A picture that shares its canvas with other names gets one of its own, so that only it changes. "exact" pictures are new when only the capitals are different, and "like" is the picture whose material a new one copies.
  function buildOMT(textures, old) {
    const groups = old ? readOMT(old) : [], known = texturesOf(groups), group = type => {
      if (!groups.some(item => item.type === type)) groups.push({ type, entries: [] });
      return groups.find(item => item.type === type).entries;
    }, freeId = list => list.reduce((most, entry) => Math.max(most, entry.id + 1), 0);
    let added = !old;
    for (const texture of textures) {
      const name = stem(texture.name), found = known.find(item => item.name === name) ?? (texture.exact ? null : known.find(item => item.name.toLowerCase() === name.toLowerCase())), data = writeCanvas({ width: texture.width, height: texture.height, data: texture.read() });
      const shared = found && known.some(item => item !== found && item.canvas === found.canvas), look = found && group('3DMa').find(entry => entry.name === found.name && isLinked(entry.data));
      if (found && !(shared && look)) {
        found.canvas.data = data;
        continue;
      }
      const canvases = group('Canv'), looks = group('3DMa'), id = freeId(canvases);
      canvases.push({ id, name, offset: 1e12 + id, data });
      if (look) {
        look.data = look.data.slice();
        look.data.set(be(id, 4), 46);
        found.canvas = canvases.at(-1);
      } else {
        const like = texture.like && looks.find(entry => entry.name === texture.like && isLinked(entry.data)), made = like ? like.data.slice() : Uint8Array.from([...LOOK, ...be(id, 4), 0, 3]);
        made.set(be(id, 4), 46);
        looks.push({ id: freeId(looks), name, offset: 1e9 + id, data: made });
      }
      added = true;
    }
    if (added) register(groups);
    return writeOMT(groups);
  }

  function register(groups) {
    if (!groups.some(({ type }) => type === 'mCTy')) groups.push({ type: 'mCTy', entries: [] });
    const { entries } = groups.find(({ type }) => type === 'mCTy'), [first] = entries, data = registry(groups, first ? flagsIn(first.data) : new Map());
    if (first) first.data = data;
    else entries.push({ id: 0xfffff752, name: '', offset: 0, data });
  }

  // The file without a picture. Its canvas stays when another name uses it too.
  function withoutPicture(old, name) {
    const groups = readOMT(old), known = texturesOf(groups), gone = known.find(item => item.name === name);
    if (!gone) throw new Error(`There is no picture called ${name} in the file.`);
    const drop = (type, test) => {
      const group = groups.find(item => item.type === type);
      group.entries = group.entries.filter(entry => !test(entry));
    };
    drop('3DMa', entry => entry.name === name);
    if (!known.some(item => item.name !== name && item.canvas === gone.canvas)) drop('Canv', entry => entry === gone.canvas);
    const kept = groups.filter(({ entries }) => entries.length);
    register(kept);
    return writeOMT(kept);
  }

  function resize({ width, height, data }, wide, high) {
    const out = new Uint8ClampedArray(wide * high * 4), across = width / wide, down = height / high;
    for (let y = 0; y < high; y++) {
      for (let x = 0; x < wide; x++) {
        const left = Math.floor(x * across), top = Math.floor(y * down), right = Math.max(left + 1, Math.ceil((x + 1) * across)), bottom = Math.max(top + 1, Math.ceil((y + 1) * down)), sum = [0, 0, 0, 0];
        let count = 0;
        for (let v = top; v < Math.min(bottom, height); v++) for (let u = left; u < Math.min(right, width); u++, count++) for (let k = 0; k < 4; k++) sum[k] += data[(v * width + u) * 4 + k];
        out.set(sum.map(value => value / count), (y * wide + x) * 4);
      }
    }
    return { width: wide, height: high, data: out };
  }

  return { version: 56, stem, decode, decodeTGA, toPNG, readCanvas, writeCanvas, readOMT, writeOMT, texturesOf, materialsOf, plainOf, buildOMT, withoutPicture, resize };
})();
