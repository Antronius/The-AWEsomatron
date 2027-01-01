// Reads and writes font files with outlines: TrueType (TTF) and the older Type 1 (PFB, with the widths in a PFM next to it). Does not touch the DOM.
// A font is { kind, bytes, name, em, ascent, descent, cubic, glyphs }, where glyphs has a glyph for every character from CHARS that is in the file.
// A glyph is { advance, contours }. A contour is a closed list of { x, y, on }. Between two points on the line there are none or one that bend it (TTF), or none or two (Type 1).
// Glyphs are never changed in place: "build" writes those that are another object than before, and leaves the rest of the file as it is.
const FontFile = (() => {
  // The games draw no other characters with these fonts (4078DD in sb4.exe).
  const CHARS = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i));
  const latin = bytes => { let text = ''; for (let i = 0; i < bytes.length; i += 4096) text += String.fromCharCode(...bytes.subarray(i, i + 4096)); return text; };
  const bytesOf = text => Uint8Array.from(text, letter => letter.charCodeAt(0));
  const viewOf = b => new DataView(b.buffer, b.byteOffset, b.byteLength);
  const same = (a, b) => a.x === b.x && a.y === b.y;

  function read(bytes) {
    if (bytes[0] === 0x80 && bytes[1] === 1) return readType1(bytes);
    const tag = latin(bytes.subarray(0, 4));
    if (tag === 'OTTO') throw new Error('This font has the outlines of OpenType (CFF), which the games and this editor cannot use. Use a TrueType font (TTF).');
    if (tag === 'ttcf') throw new Error('This file has several fonts in it. Use a TTF with one font.');
    if (tag !== '\0\x01\0\0' && tag !== 'true') throw new Error('This is not a TTF or PFB font.');
    return readTrueType(bytes);
  }

  // TrueType
  function tablesOf(bytes) {
    const v = viewOf(bytes), tables = new Map();
    for (let i = 0; i < v.getUint16(4); i++) {
      const at = 12 + i * 16, offset = v.getUint32(at + 8), length = v.getUint32(at + 12);
      if (offset + length > bytes.length) throw new Error('This font file is not complete.');
      tables.set(latin(bytes.subarray(at, at + 4)), bytes.subarray(offset, offset + length));
    }
    for (const tag of ['head', 'hhea', 'hmtx', 'maxp', 'cmap', 'loca', 'glyf']) if (!tables.has(tag)) throw new Error(`This font has no ${tag} table, so it cannot be used.`);
    return tables;
  }

  // The number of the glyph for every character, and whether it is a symbol font.
  function readMap(cmap) {
    const v = viewOf(cmap), found = [];
    for (let i = 0; i < v.getUint16(2); i++) found.push({ platform: v.getUint16(4 + i * 8), encoding: v.getUint16(6 + i * 8), at: v.getUint32(8 + i * 8) });
    const rank = ({ platform, encoding }) => platform === 3 && encoding === 1 ? 0 : platform === 0 ? 1 : platform === 3 && encoding === 0 ? 2 : platform === 1 ? 3 : 4;
    for (const { platform, encoding, at } of found.sort((a, b) => rank(a) - rank(b))) {
      const map = new Map(), format = v.getUint16(at), add = (code, glyph) => { if (glyph) map.set(code, glyph); };
      if (format === 0) for (let i = 0; i < 256; i++) add(i, cmap[at + 6 + i]);
      else if (format === 6) for (let i = 0; i < v.getUint16(at + 8); i++) add(v.getUint16(at + 6) + i, v.getUint16(at + 10 + i * 2));
      else if (format === 12) for (let i = 0; i < v.getUint32(at + 12); i++) {
        const part = at + 16 + i * 12, from = v.getUint32(part), to = Math.min(v.getUint32(part + 4), 0xffff);
        for (let code = from; code <= to; code++) add(code, v.getUint32(part + 8) + code - from);
      } else if (format === 4) {
        const size = v.getUint16(at + 6);
        for (let i = 0; i < size; i += 2) {
          const end = v.getUint16(at + 14 + i), start = v.getUint16(at + 16 + size + i), delta = v.getUint16(at + 16 + size * 2 + i), place = at + 16 + size * 3 + i, range = v.getUint16(place);
          for (let code = start; code <= end && code < 0xffff; code++) {
            const where = place + range + (code - start) * 2, glyph = range ? where + 1 < cmap.length ? v.getUint16(where) : 0 : code;
            if (glyph || !range) add(code, glyph + delta & 0xffff);
          }
        }
      } else continue;
      return { map, isSymbol: platform === 3 && encoding === 0 };
    }
    throw new Error('The characters of this font are stored in a way that the editor cannot read.');
  }

  const glyphOf = ({ map, isSymbol }, char) => map.get(char.charCodeAt(0)) ?? (isSymbol ? map.get(0xf000 + char.charCodeAt(0)) : undefined);

  // TrueType leaves out a point on the line that is in the middle of two others. They are all there while editing.
  function whole(points) {
    const out = [], middle = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, on: true });
    points.forEach((point, i) => {
      const last = points.at(i - 1);
      if (!point.on && !last.on) out.push(middle(last, point));
      out.push(point);
    });
    const first = out.findIndex(({ on }) => on);
    return first < 0 ? [] : [...out.slice(first), ...out.slice(0, first)];
  }

  function readOutline(info, number, depth = 0) {
    const { glyf, places } = info, b = glyf.subarray(places[number], places[number + 1]);
    if (b.length < 10 || depth > 6) return [];
    const v = viewOf(b), count = v.getInt16(0);
    if (count >= 0) {
      const ends = Array.from({ length: count }, (_, i) => v.getUint16(10 + i * 2)), total = count ? ends.at(-1) + 1 : 0, flags = [];
      let at = 10 + count * 2;
      at += 2 + v.getUint16(at);
      while (flags.length < total) {
        const flag = b[at++];
        for (let times = flag & 8 ? b[at++] + 1 : 1; times > 0; times--) flags.push(flag);
      }
      const values = (short, keep) => {
        let now = 0;
        return flags.map(flag => {
          if (flag & short) now += flag & keep ? b[at++] : -b[at++];
          else if (!(flag & keep)) {
            now += v.getInt16(at);
            at += 2;
          }
          return now;
        });
      };
      const xs = values(2, 16), ys = values(4, 32);
      return ends.map((end, i) => whole(flags.slice(i ? ends[i - 1] + 1 : 0, end + 1).map((flag, k) => {
        const n = (i ? ends[i - 1] + 1 : 0) + k;
        return { x: xs[n], y: ys[n], on: Boolean(flag & 1) };
      }))).filter(contour => contour.length > 1);
    }
    // A glyph made of other ones, such as i with its dot.
    const out = [];
    for (let at = 10, more = true; more;) {
      const flags = v.getUint16(at), part = v.getUint16(at + 2), isWide = flags & 1, scale = [1, 0, 0, 1], small = p => v.getInt16(p) / 16384;
      let x = 0, y = 0;
      at += 4;
      if (flags & 2) [x, y] = isWide ? [v.getInt16(at), v.getInt16(at + 2)] : [v.getInt8(at), v.getInt8(at + 1)];
      at += isWide ? 4 : 2;
      if (flags & 8) {
        scale[0] = scale[3] = small(at);
        at += 2;
      } else if (flags & 64) {
        [scale[0], scale[3]] = [small(at), small(at + 2)];
        at += 4;
      } else if (flags & 128) {
        [0, 1, 2, 3].forEach(i => { scale[i] = small(at + i * 2); });
        at += 8;
      }
      for (const contour of readOutline(info, part, depth + 1)) out.push(contour.map(point => ({ x: point.x * scale[0] + point.y * scale[2] + x, y: point.x * scale[1] + point.y * scale[3] + y, on: point.on })));
      more = Boolean(flags & 32);
    }
    return out;
  }

  function parts(tables) {
    const head = viewOf(tables.get('head')), loca = viewOf(tables.get('loca')), count = viewOf(tables.get('maxp')).getUint16(4), isLong = head.getInt16(50) === 1, hmtx = viewOf(tables.get('hmtx')), wide = viewOf(tables.get('hhea')).getUint16(34);
    const places = Array.from({ length: count + 1 }, (_, i) => isLong ? loca.getUint32(i * 4) : loca.getUint16(i * 2) * 2);
    return { glyf: tables.get('glyf'), places, count, advance: i => hmtx.getUint16(Math.min(i, wide - 1) * 4), side: i => i < wide ? hmtx.getInt16(i * 4 + 2) : hmtx.getInt16(wide * 4 + (i - wide) * 2) };
  }

  // The name that the games ask Windows for.
  function nameOf(table) {
    if (!table) return '';
    const v = viewOf(table), start = v.getUint16(4), names = [];
    for (let i = 0; i < v.getUint16(2); i++) {
      const at = 6 + i * 12, [platform, , language, id, length, offset] = [0, 2, 4, 6, 8, 10].map(k => v.getUint16(at + k)), raw = table.subarray(start + offset, start + offset + length);
      if (id === 1) names.push([platform === 3 ? language === 0x409 ? 0 : 1 : 2, platform === 1 ? latin(raw) : latin(raw.filter((_, k) => k % 2))]);
    }
    return names.sort((a, b) => a[0] - b[0])[0]?.[1] ?? '';
  }

  function readTrueType(bytes) {
    const tables = tablesOf(bytes), info = parts(tables), map = readMap(tables.get('cmap')), hhea = viewOf(tables.get('hhea')), os2 = tables.get('OS/2'), glyphs = new Map();
    for (const char of CHARS) {
      const number = glyphOf(map, char);
      if (number !== undefined && number < info.count) glyphs.set(char, { advance: info.advance(number), contours: readOutline(info, number) });
    }
    const windows = os2?.length >= 78 ? viewOf(os2) : null;
    return { kind: 'ttf', bytes, name: nameOf(tables.get('name')), em: viewOf(tables.get('head')).getUint16(18), ascent: windows?.getUint16(74) || hhea.getInt16(4), descent: windows?.getUint16(76) || -hhea.getInt16(6), cubic: false, glyphs };
  }

  const boxOf = contours => {
    const points = contours.flat();
    if (!points.length) return null;
    return points.reduce((box, { x, y }) => [Math.min(box[0], x), Math.min(box[1], y), Math.max(box[2], x), Math.max(box[3], y)], [Infinity, Infinity, -Infinity, -Infinity]);
  };

  const push16 = (out, ...values) => values.forEach(value => out.push(value >> 8 & 255, value & 255));

  function writeOutline(contours) {
    const kept = contours.map(contour => {
      const points = contour.map(({ x, y, on }) => ({ x: Math.round(x), y: Math.round(y), on }));
      return points.filter((point, i) => {
        const before = contour.at(i - 1), after = contour[(i + 1) % contour.length];
        return !(contour[i].on && !before.on && !after.on && contour.length > 3 && Math.abs((Math.round(before.x) + Math.round(after.x)) / 2 - contour[i].x) <= 0.5 && Math.abs((Math.round(before.y) + Math.round(after.y)) / 2 - contour[i].y) <= 0.5);
      });
    }).filter(points => points.length > 1);
    if (!kept.length) return { bytes: new Uint8Array(), box: null, points: 0, contours: 0 };
    const box = boxOf(kept), out = [], points = kept.flat(), xs = [], ys = [];
    push16(out, kept.length, ...box);
    let end = -1;
    for (const contour of kept) push16(out, end += contour.length);
    push16(out, 0);
    let last = { x: 0, y: 0 };
    for (const point of points) {
      const dx = point.x - last.x, dy = point.y - last.y;
      let flag = point.on ? 1 : 0;
      const put = (value, list, short, keep) => {
        if (!value) flag |= keep;
        else if (Math.abs(value) < 256) {
          flag |= short | (value > 0 ? keep : 0);
          list.push(Math.abs(value));
        } else push16(list, value);
      };
      put(dx, xs, 2, 16);
      put(dy, ys, 4, 32);
      out.push(flag);
      last = point;
    }
    return { bytes: Uint8Array.from([...out, ...xs, ...ys]), box, points: points.length, contours: kept.length };
  }

  function writeMap({ map, isSymbol }) {
    const runs = [];
    for (const [code, glyph] of [...map].filter(([code]) => code < 0xffff).sort((a, b) => a[0] - b[0])) {
      const last = runs.at(-1);
      if (last && code === last.end + 1 && glyph === last.glyph + code - last.start) last.end = code;
      else runs.push({ start: code, end: code, glyph });
    }
    runs.push({ start: 0xffff, end: 0xffff, glyph: 0 });
    const count = runs.length, power = 2 ** Math.floor(Math.log2(count)), wide = [], mac = [0, 0, 1, 6, 0, 0];
    push16(wide, 4, 16 + count * 8, 0, count * 2, power * 2, Math.log2(power), (count - power) * 2, ...runs.map(run => run.end), 0, ...runs.map(run => run.start), ...runs.map(run => run.glyph - run.start + (run.start === 0xffff ? 0x10000 : 0)), ...runs.map(() => 0));
    for (let code = 0; code < 256; code++) {
      const glyph = code < 127 ? map.get(code) ?? map.get(0xf000 + code) ?? 0 : 0;
      mac.push(glyph < 256 ? glyph : 0);
    }
    const out = [];
    push16(out, 0, 2, 1, 0, 0, 20, 3, isSymbol ? 0 : 1, 0, 20 + mac.length);
    return Uint8Array.from([...out, ...mac, ...wide]);
  }

  const sumOf = bytes => {
    let sum = 0;
    for (let i = 0; i < bytes.length; i += 4) sum = sum + ((bytes[i] << 24 | (bytes[i + 1] ?? 0) << 16 | (bytes[i + 2] ?? 0) << 8 | (bytes[i + 3] ?? 0)) >>> 0) >>> 0;
    return sum;
  };

  function buildTrueType(font, glyphs) {
    const changed = CHARS.filter(char => glyphs.get(char) && glyphs.get(char) !== font.glyphs.get(char));
    if (!changed.length) return font.bytes;
    const tables = tablesOf(font.bytes), info = parts(tables), map = readMap(tables.get('cmap')), users = new Map(), outlines = Array.from({ length: info.count }, (_, i) => info.glyf.subarray(info.places[i], info.places[i + 1])), advances = outlines.map((_, i) => info.advance(i)), sides = outlines.map((_, i) => info.side(i)), boxes = [];
    for (const number of map.map.values()) users.set(number, (users.get(number) ?? 0) + 1);
    let isNewMap = false, most = [0, 0];
    for (const char of changed) {
      const { advance, contours } = glyphs.get(char), made = writeOutline(contours);
      let number = glyphOf(map, char);
      // Some fonts use the same picture for several characters, and only this one should change.
      if (number === undefined || number === 0 || users.get(number) > 1) {
        if (number) users.set(number, users.get(number) - 1);
        number = outlines.length;
        map.map.set(map.isSymbol ? 0xf000 + char.charCodeAt(0) : char.charCodeAt(0), number);
        if (map.isSymbol) map.map.delete(char.charCodeAt(0));
        isNewMap = true;
      }
      outlines[number] = made.bytes;
      advances[number] = Math.max(0, Math.min(65535, Math.round(advance)));
      sides[number] = made.box?.[0] ?? 0;
      if (made.box) boxes.push(made.box);
      most = [Math.max(most[0], made.points), Math.max(most[1], made.contours)];
    }
    const count = outlines.length, copy = tag => tables.get(tag).slice(), head = copy('head'), hhea = copy('hhea'), maxp = copy('maxp'), loca = new Uint8Array(count * 4 + 4), hmtx = new Uint8Array(count * 4), total = outlines.reduce((sum, { length }) => sum + (length + 3 & ~3), 0), glyf = new Uint8Array(total);
    let at = 0;
    outlines.forEach((bytes, i) => {
      viewOf(loca).setUint32(i * 4, at);
      glyf.set(bytes, at);
      at += bytes.length + 3 & ~3;
      viewOf(hmtx).setUint16(i * 4, advances[i]);
      viewOf(hmtx).setInt16(i * 4 + 2, sides[i]);
    });
    viewOf(loca).setUint32(count * 4, at);
    const h = viewOf(head), m = viewOf(maxp), w = viewOf(hhea);
    h.setInt16(50, 1);
    for (const box of boxes) box.forEach((value, i) => h.setInt16(36 + i * 2, i < 2 ? Math.min(h.getInt16(36 + i * 2), value) : Math.max(h.getInt16(36 + i * 2), value)));
    m.setUint16(4, count);
    if (maxp.length >= 10) [6, 8].forEach((place, i) => m.setUint16(place, Math.max(m.getUint16(place), most[i])));
    w.setUint16(34, count);
    w.setUint16(10, advances.reduce((a, b) => Math.max(a, b), 0));
    for (const [tag, bytes] of [['head', head], ['hhea', hhea], ['maxp', maxp], ['loca', loca], ['hmtx', hmtx], ['glyf', glyf]]) tables.set(tag, bytes);
    if (isNewMap) {
      tables.set('cmap', writeMap(map));
      // This table would need a name for every new glyph. The short form has none.
      if (tables.has('post')) {
        const post = tables.get('post').slice(0, 32);
        viewOf(post).setUint32(0, 0x30000);
        tables.set('post', post);
      }
      if (tables.get('OS/2')?.length >= 68) {
        const os2 = copy('OS/2'), o = viewOf(os2), codes = changed.map(char => char.charCodeAt(0) + (map.isSymbol ? 0xf000 : 0));
        o.setUint16(64, Math.min(o.getUint16(64), ...codes));
        o.setUint16(66, Math.max(o.getUint16(66), ...codes));
        tables.set('OS/2', os2);
      }
    }
    // These hold the old widths for some sizes, and a signature that is not right any more.
    ['hdmx', 'LTSH', 'DSIG'].forEach(tag => tables.delete(tag));
    return joinTables(tables);
  }

  // Another TTF that Windows knows by the name of the old one. Its weight has to stay too, because Windows would make a thin font bold by itself.
  function withNameOf(bytes, old) {
    if (bytes[0] === 0x80) throw new Error('A PFB cannot be used in the place of a TTF. Use a TTF.');
    read(bytes);
    const tables = tablesOf(bytes), before = tablesOf(old), from = before.get('OS/2'), to = tables.get('OS/2')?.slice(), head = tables.get('head').slice();
    if (before.has('name')) tables.set('name', before.get('name'));
    viewOf(head).setUint16(44, viewOf(before.get('head')).getUint16(44));
    tables.set('head', head);
    if (from?.length >= 64 && to?.length >= 64) {
      for (const place of [4, 62]) viewOf(to).setUint16(place, viewOf(from).getUint16(place));
      tables.set('OS/2', to);
    }
    tables.delete('DSIG');
    return joinTables(tables);
  }

  function joinTables(tables) {
    const list = [...tables].sort((a, b) => a[0] < b[0] ? -1 : 1), power = 2 ** Math.floor(Math.log2(list.length)), out = new Uint8Array(12 + list.length * 16 + list.reduce((sum, [, { length }]) => sum + (length + 3 & ~3), 0)), v = viewOf(out);
    v.setUint32(0, 0x10000);
    [list.length, power * 16, Math.log2(power), (list.length - power) * 16].forEach((value, i) => v.setUint16(4 + i * 2, value));
    let at = 12 + list.length * 16, headAt = 0;
    list.forEach(([tag, bytes], i) => {
      if (tag === 'head') {
        bytes = bytes.slice();
        viewOf(bytes).setUint32(8, 0);
        headAt = at;
      }
      out.set(bytesOf(tag), 12 + i * 16);
      [sumOf(bytes), at, bytes.length].forEach((value, k) => v.setUint32(16 + i * 16 + k * 4, value));
      out.set(bytes, at);
      at += bytes.length + 3 & ~3;
    });
    v.setUint32(headAt + 8, 0xb1b0afba - sumOf(out));
    return out;
  }

  // Type 1. The second part of the file is encrypted, and every glyph in it is a small program that is encrypted again.
  const NAMES = 'space exclam quotedbl numbersign dollar percent ampersand quotesingle parenleft parenright asterisk plus comma hyphen period slash zero one two three four five six seven eight nine colon semicolon less equal greater question at A B C D E F G H I J K L M N O P Q R S T U V W X Y Z bracketleft backslash bracketright asciicircum underscore grave a b c d e f g h i j k l m n o p q r s t u v w x y z braceleft bar braceright asciitilde'.split(' ');
  const OTHER = { quotesingle: 'quoteright', grave: 'quoteleft' };

  function decrypt(bytes, key) {
    return bytes.map(value => {
      const plain = value ^ key >> 8;
      key = (value + key) * 52845 + 22719 & 0xffff;
      return plain;
    });
  }

  function encrypt(bytes, key) {
    return bytes.map(plain => {
      const value = plain ^ key >> 8;
      key = (value + key) * 52845 + 22719 & 0xffff;
      return value;
    });
  }

  function segmentsOf(bytes) {
    const v = viewOf(bytes), list = [];
    for (let at = 0; at + 6 <= bytes.length && bytes[at] === 0x80 && bytes[at + 1] !== 3;) {
      const length = v.getUint32(at + 2, true);
      list.push({ type: bytes[at + 1], bytes: bytes.subarray(at + 6, at + 6 + length) });
      at += 6 + length;
    }
    if (!list.some(({ type }) => type === 2)) throw new Error('This PFB font is not complete.');
    return list;
  }

  const joined = parts => {
    const out = new Uint8Array(parts.reduce((sum, { length }) => sum + length, 0));
    let at = 0;
    for (const part of parts) {
      out.set(part, at);
      at += part.length;
    }
    return out;
  };

  function programs(bytes) {
    const segments = segmentsOf(bytes), plain = decrypt(joined(segments.filter(({ type }) => type === 2).map(part => part.bytes)), 55665), text = latin(plain), skip = Number(/\/lenIV\s+(\d+)/.exec(text)?.[1] ?? 4), from = text.indexOf('/CharStrings'), subrs = [], glyphs = new Map();
    if (from < 0) throw new Error('This PFB font has no letters that the editor can read.');
    const walk = (test, start, end, use) => {
      test.lastIndex = start;
      for (let match; (match = test.exec(text)) && match.index < end;) {
        const at = test.lastIndex, length = Number(match[2]);
        use(match[1], { start: match.index, at, length, code: decrypt(plain.subarray(at, at + length), 4330).subarray(skip) });
        test.lastIndex = at + length;
      }
    };
    walk(/dup\s+(\d+)\s+(\d+)\s+(?:RD|-\|) /g, 0, from, (number, item) => { subrs[number] = item.code; });
    walk(/\/([\w.]+)\s+(\d+)\s+(?:RD|-\|) /g, from, text.length, (name, item) => glyphs.set(name, item));
    return { segments, plain, text, skip, from, subrs, glyphs };
  }

  function runProgram(code, { subrs, glyphs }) {
    const contours = [], stack = [], given = [];
    let x = 0, y = 0, advance = 0, path = null, flex = null, isDone = false;
    const point = (dx, dy, on) => {
      x += dx;
      y += dy;
      path?.push({ x, y, on });
    };
    const moveTo = (dx, dy) => {
      x += dx;
      y += dy;
      if (flex) flex.push({ x, y });
      else {
        close();
        path = [{ x, y, on: true }];
      }
    };
    const close = () => {
      if (path?.length > 1) {
        if (same(path[0], path.at(-1))) path.pop();
        if (path.length > 1) contours.push(path);
      }
      path = null;
    };
    const line = (dx, dy) => point(dx, dy, true), curve = ([a, b, c, d, e, f]) => { point(a, b, false); point(c, d, false); point(e, f, true); };
    const run = (b, depth) => {
      for (let i = 0; i < b.length && !isDone;) {
        const value = b[i++];
        if (value >= 32) {
          if (value <= 246) stack.push(value - 139);
          else if (value <= 250) stack.push((value - 247) * 256 + b[i++] + 108);
          else if (value <= 254) stack.push(-(value - 251) * 256 - b[i++] - 108);
          else {
            stack.push(b[i] << 24 | b[i + 1] << 16 | b[i + 2] << 8 | b[i + 3]);
            i += 4;
          }
          continue;
        }
        const s = stack, clear = () => { s.length = 0; };
        if (value === 10) {
          const number = s.pop();
          if (subrs[number] && depth < 10) run(subrs[number], depth + 1);
          continue;
        }
        if (value === 11) return;
        if (value === 12) {
          const more = b[i++];
          if (more === 12) s.push(1 / s.pop() * s.pop());
          else if (more === 16) {
            const number = s.pop(), values = s.splice(s.length - s.at(-1) - 1).slice(0, -1);
            if (number === 1) flex = [];
            else if (number === 0 && flex) {
              const [, ...bends] = flex;
              flex = null;
              bends.forEach((bend, k) => path?.push({ ...bend, on: k % 3 === 2 }));
              given.push(y, x);
            } else if (number === 3) given.push(3);
            else if (number !== 2) given.push(...values.reverse());
          } else if (more === 17) s.push(given.pop() ?? 0);
          else if (more === 6) {
            // A letter with an accent.
            const [side, dx, dy, base, accent] = s, of = number => glyphs.get(NAMES[number - 32]), parts = [[of(base), 0, 0], [of(accent), dx - side, dy]];
            for (const [item, ox, oy] of parts) if (item) contours.push(...runProgram(item.code, { subrs, glyphs }).contours.map(list => list.map(p => ({ ...p, x: p.x + ox, y: p.y + oy }))));
            isDone = true;
          } else {
            if (more === 7) [x, y, advance] = s;
            clear();
          }
          continue;
        }
        if (value === 13) [x, advance] = s;
        else if (value === 21) moveTo(s.at(-2), s.at(-1));
        else if (value === 22) moveTo(s.at(-1), 0);
        else if (value === 4) moveTo(0, s.at(-1));
        else if (value === 5) line(s[0], s[1]);
        else if (value === 6) line(s[0], 0);
        else if (value === 7) line(0, s[0]);
        else if (value === 8) curve(s);
        else if (value === 30) curve([0, s[0], s[1], s[2], s[3], 0]);
        else if (value === 31) curve([s[0], 0, s[1], s[2], 0, s[3]]);
        else if (value === 9) close();
        else if (value === 14) isDone = true;
        clear();
      }
    };
    run(code, 0);
    close();
    return { advance, contours };
  }

  function readType1(bytes) {
    const all = programs(bytes), start = latin(all.segments[0].bytes), glyphs = new Map(), [, low, , high] = /\/FontBBox\s*\{?\[?\s*([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)/.exec(start)?.slice(1).map(Number) ?? [0, -250, 0, 900];
    CHARS.forEach((char, i) => {
      const item = all.glyphs.get(NAMES[i]) ?? all.glyphs.get(OTHER[NAMES[i]]);
      if (item) glyphs.set(char, runProgram(item.code, all));
    });
    return { kind: 'pfb', bytes, name: /\/FullName\s*\(([^)]*)/.exec(start)?.[1] ?? /\/FontName\s*\/(\S+)/.exec(start)?.[1] ?? '', em: 1000, ascent: high, descent: -low, cubic: true, glyphs };
  }

  function writeProgram({ advance, contours }) {
    const out = [], number = value => {
      if (value >= -107 && value <= 107) out.push(value + 139);
      else if (Math.abs(value) <= 1131) {
        const rest = Math.abs(value) - 108;
        out.push((value > 0 ? 247 : 251) + (rest >> 8), rest & 255);
      } else out.push(255, value >> 24 & 255, value >> 16 & 255, value >> 8 & 255, value & 255);
    };
    const side = Math.round(boxOf(contours)?.[0] ?? 0);
    let x = side, y = 0;
    const step = (point, values) => {
      const nx = Math.round(point.x), ny = Math.round(point.y);
      values.push(nx - x, ny - y);
      [x, y] = [nx, ny];
      return values;
    };
    const put = (values, command) => { values.forEach(number); out.push(command); };
    put([side, Math.round(advance)], 13);
    for (const contour of contours) {
      put(step(contour[0], []), 21);
      for (let i = 1; i <= contour.length; i++) {
        const point = contour[i % contour.length];
        if (point.on) {
          if (i < contour.length) put(step(point, []), 5);
          continue;
        }
        put([point, contour[i + 1], contour[(i + 2) % contour.length]].reduce((values, next) => step(next, values), []), 8);
        i += 2;
      }
      out.push(9);
    }
    out.push(14);
    return Uint8Array.from(out);
  }

  function buildType1(font, glyphs) {
    const changed = CHARS.filter(char => glyphs.get(char) && glyphs.get(char) !== font.glyphs.get(char));
    if (!changed.length) return font.bytes;
    const all = programs(font.bytes), edits = [];
    let count = 0, box = null;
    for (const char of changed) {
      const name = NAMES[CHARS.indexOf(char)], item = all.glyphs.get(name) ?? all.glyphs.get(OTHER[name]), code = encrypt(joined([new Uint8Array(all.skip), writeProgram(glyphs.get(char))]), 4330), own = boxOf(glyphs.get(char).contours);
      if (own) box = box ? [0, 1, 2, 3].map(i => i < 2 ? Math.min(box[i], own[i]) : Math.max(box[i], own[i])) : own;
      const word = /(RD|-\|) $/.exec(all.text.slice(0, [...all.glyphs.values()][0].at))[1], made = joined([bytesOf(`/${item ? /^\/([\w.]+)/.exec(all.text.slice(item.start, item.start + 60))[1] : name} ${code.length} ${word} `), code]);
      if (item) edits.push({ from: item.start, to: item.at + item.length, bytes: made });
      else {
        const first = [...all.glyphs.values()][0].start;
        edits.push({ from: first, to: first, bytes: joined([made, bytesOf(word === 'RD' ? ' ND\n' : ' |-\n')]) });
        count++;
      }
    }
    if (count) {
      const [whole, before, number] = /^(\/CharStrings\s+)(\d+)/.exec(all.text.slice(all.from, all.from + 60));
      edits.push({ from: all.from, to: all.from + whole.length, bytes: bytesOf(before + (Number(number) + count)) });
    }
    const pieces = [];
    let at = 0;
    for (const edit of edits.sort((a, b) => a.from - b.from || a.to - b.to)) {
      pieces.push(all.plain.subarray(at, edit.from), edit.bytes);
      at = edit.to;
    }
    pieces.push(all.plain.subarray(at));
    const secret = encrypt(joined(pieces), 55665), first = all.segments.findIndex(({ type }) => type === 2), out = [];
    all.segments.forEach((part, i) => {
      let { type, bytes } = part;
      if (type === 2 && i !== first) return;
      if (i === first) bytes = secret;
      else if (i < first && box) bytes = bytesOf(latin(bytes).replace(/(\/FontBBox\s*[{[]\s*)([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)/, (_, start, ...old) => start + [0, 1, 2, 3].map(k => k < 2 ? Math.min(old[k], Math.floor(box[k])) : Math.max(old[k], Math.ceil(box[k]))).join(' ')));
      const top = new Uint8Array(6);
      top.set([0x80, type]);
      viewOf(top).setUint32(2, bytes.length, true);
      out.push(top, bytes);
    });
    return joined([...out, Uint8Array.of(0x80, 3)]);
  }

  const build = (font, glyphs) => font.kind === 'ttf' ? buildTrueType(font, glyphs) : buildType1(font, glyphs);

  // Windows takes the widths of a Type 1 font from the PFM.
  function buildPFM(bytes, glyphs) {
    const out = bytes.slice(), v = viewOf(out), table = out.length > 127 ? v.getUint32(123, true) : 0, first = out[95], last = out[96];
    if (!table || table + (last - first + 1) * 2 > out.length) throw new Error('The widths in the PFM file could not be changed.');
    glyphs.forEach(({ advance }, char) => {
      const code = char.charCodeAt(0);
      if (code >= first && code <= last) v.setUint16(table + (code - first) * 2, Math.round(advance), true);
    });
    return out;
  }

  // Changing glyphs
  const mapPoints = (glyph, change, advance = glyph.advance) => ({ advance, contours: glyph.contours.map(contour => contour.map(point => ({ ...point, ...change(point) }))) });
  const turned = contour => {
    const list = [...contour].reverse();
    return [list.at(-1), ...list.slice(0, -1)];
  };
  // Above 0 when the contours go around against the clock, as in Type 1.
  const areaOf = contours => contours.reduce((sum, contour) => sum + contour.reduce((part, point, i) => {
    const next = contour[(i + 1) % contour.length];
    return part + point.x * next.y - next.x * point.y;
  }, 0) / 2, 0);

  // Makes a glyph fit another kind of font. Two bending points become one or more single ones, and the other way around.
  function convert(glyph, isCubic, toCubic, scale = 1) {
    const sized = mapPoints(glyph, ({ x, y }) => ({ x: x * scale, y: y * scale }), glyph.advance * scale);
    if (isCubic === toCubic) return sized;
    const contours = sized.contours.map(contour => {
      const out = [], at = i => contour[i % contour.length], mix = (a, b, part) => ({ x: a.x + (b.x - a.x) * part, y: a.y + (b.y - a.y) * part });
      for (let i = 0; i < contour.length; i++) {
        const point = at(i);
        if (!point.on) continue;
        out.push(point);
        if (at(i + 1).on) continue;
        if (toCubic) out.push({ ...mix(point, at(i + 1), 2 / 3), on: false }, { ...mix(at(i + 2), at(i + 1), 2 / 3), on: false });
        else {
          const split = (a, b, c, d, depth) => {
            const far = Math.hypot(d.x - 3 * c.x + 3 * b.x - a.x, d.y - 3 * c.y + 3 * b.y - a.y) * 0.0481;
            if (far < 0.6 || depth > 4) return void out.push({ x: (3 * b.x - a.x + 3 * c.x - d.x) / 4, y: (3 * b.y - a.y + 3 * c.y - d.y) / 4, on: false });
            const ab = mix(a, b, 0.5), bc = mix(b, c, 0.5), cd = mix(c, d, 0.5), abc = mix(ab, bc, 0.5), bcd = mix(bc, cd, 0.5), middle = mix(abc, bcd, 0.5);
            split(a, ab, abc, middle, depth + 1);
            out.push({ ...middle, on: true });
            split(middle, bcd, cd, d, depth + 1);
          };
          split(point, at(i + 1), at(i + 2), at(i + 3), 0);
        }
      }
      return turned(out);
    });
    return { advance: sized.advance, contours };
  }

  // Moves the line outwards (or inwards below 0) by this much, and makes room for it.
  function thicken(glyph, much) {
    const way = areaOf(glyph.contours) > 0 ? 1 : -1, unit = (a, b) => {
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      return length ? { x: (b.x - a.x) / length, y: (b.y - a.y) / length, length } : null;
    };
    const contours = glyph.contours.map(contour => contour.map((point, i) => {
      let before = null, after = null;
      for (let k = 1; k < contour.length && !before; k++) before = unit(contour.at(i - k), point);
      for (let k = 1; k < contour.length && !after; k++) after = unit(point, contour[(i + k) % contour.length]);
      if (!before || !after) return point;
      const cos = before.x * after.x + before.y * after.y;
      // At a sharp end the point would go very far away.
      const size = much * way / Math.max(0.3, 1 + cos), nx = before.y + after.y, ny = -before.x - after.x;
      return { ...point, x: point.x + nx * size + much, y: point.y + ny * size };
    }));
    return { advance: glyph.advance + (glyph.contours.length ? much * 2 : 0), contours };
  }

  return { CHARS, read, build, withNameOf, buildPFM, boxOf, mapPoints, turned, areaOf, convert, thicken };
})();
