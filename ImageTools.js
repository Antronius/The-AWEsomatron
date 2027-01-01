// PCX files and other sizes of pictures for the Graphic Editor. A picture is { width, height, data } with four bytes for each pixel, as ImageData.
// OPKPictures writes the PCX files, because the only game with them is Operation Krabby Patty.
const ImageTools = (() => {
  // In that game colour 0 is not drawn. The pictures that use this have pink there, and in the others it is a colour like the rest.
  const isPink = palette => palette[0] > 239 && palette[1] < 16 && palette[2] > 239;
  // In the ground map of a level the number of a colour has a meaning, so its colours must stay as they are.
  const isGroundMap = path => /(^|\/)z\dbt\.pcx$/i.test(path);

  // Reads any kind of PCX. The usual ones with 256 colours also give their numbers: { pixels, palette }.
  function readPCX(bytes) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), bits = bytes[3], planes = bytes[65];
    if (bytes.length < 129 || bytes[0] !== 10 || ![1, 2, 4, 8].includes(bits) || planes < 1 || planes > 4 || bits > 1 && bits < 8 && planes > 1 || bits === 8 && planes === 2) throw new Error('This is not a PCX picture that the editor can read.');
    const width = view.getUint16(8, true) - view.getUint16(4, true) + 1, height = view.getUint16(10, true) - view.getUint16(6, true) + 1, line = view.getUint16(66, true);
    if (width < 1 || height < 1 || line * 8 < width * bits) throw new Error('The size in this PCX picture is wrong.');
    const isIndexed = planes * bits <= 8, hasPalette = bits === 8 && planes === 1 && bytes.length > 897 && bytes[bytes.length - 769] === 12, end = hasPalette ? bytes.length - 769 : bytes.length;
    const rows = new Uint8Array(line * planes * height);
    for (let p = 128, at = 0; at < rows.length;) {
      if (p >= end) throw new Error('The picture is not complete.');
      let value = bytes[p++], count = 1;
      if (bytes[2] && value >= 192) {
        count = value - 192;
        value = bytes[p++];
      }
      rows.fill(value, at, at += count);
    }
    const data = new Uint8ClampedArray(width * height * 4);
    if (!isIndexed) {
      for (let y = 0, i = 0; y < height; y++) for (let x = 0; x < width; x++, i += 4) for (let k = 0; k < 4; k++) data[i + k] = k < planes ? rows[(y * planes + k) * line + x] : 255;
      return { width, height, data };
    }
    const grey = (_, i) => bits === 8 ? Math.floor(i / 3) : i < 3 ? 0 : 255;
    const palette = hasPalette ? bytes.slice(-768) : bits === 8 || bits * planes === 1 ? Uint8Array.from({ length: 768 }, grey) : Uint8Array.from({ length: 768 }, (_, i) => i < 48 ? bytes[16 + i] : 0);
    const pixels = new Uint8Array(width * height), clear = hasPalette && isPink(palette);
    for (let y = 0, i = 0; y < height; y++) for (let x = 0; x < width; x++, i++) {
      let number = 0;
      for (let k = 0; k < planes; k++) number |= (rows[(y * planes + k) * line + (x * bits >> 3)] >> 8 - bits - (x * bits & 7) & (1 << bits) - 1) << k * bits;
      pixels[i] = number;
      data[i * 4] = palette[number * 3];
      data[i * 4 + 1] = palette[number * 3 + 1];
      data[i * 4 + 2] = palette[number * 3 + 2];
      data[i * 4 + 3] = clear && !number ? 0 : 255;
    }
    return { width, height, data, ...hasPalette ? { pixels, palette } : {} };
  }

  // Large photos have so many colours that choosing 256 of them takes long. Colours that nearly look the same become one first.
  function fewer(image) {
    const most = 50000, pixels = new Uint32Array(image.data.slice().buffer);
    for (let bits = 1; bits < 5 && new Set(pixels).size > most; bits++) {
      const mask = 0xff - (1 << bits) + 1, middle = 1 << bits - 1, all = (mask << 16 | mask << 8 | mask | 0xff000000) >>> 0, add = middle << 16 | middle << 8 | middle;
      for (let i = 0; i < pixels.length; i++) pixels[i] = pixels[i] & all | add;
    }
    return { width: image.width, height: image.height, data: new Uint8ClampedArray(pixels.buffer) };
  }

  // "old" are the bytes of the picture that this one takes the place of. Its colours are kept when they fit, or always with "keep".
  function writePCX(image, old = null, keep = false) {
    const before = old ? readPCX(old).palette : null, picture = OPKPictures.fromPixels(fewer(image), { palette: before ?? new Uint8Array(768) }, keep && Boolean(before)), palette = picture.palette.slice();
    if (!keep) {
      if (before) palette.set(before.subarray(0, 3));
      if (picture.pixels.includes(0)) {
        if (!isPink(palette)) palette.set([255, 0, 255]);
      } else if (isPink(palette) && !before) palette.set([0, 0, 0]);
    }
    return OPKPictures.encode({ ...picture, palette });
  }

  const listOf = palette => Array.from({ length: palette.length / 3 }, (_, i) => [...palette.subarray(i * 3, i * 3 + 3)]);

  // Writes a picture that was painted. "image.palette" are the colours of the file after they were changed, and else it has the old ones.
  // A pixel keeps its number when that still has the right colour. New colours get the numbers that no pixel uses, and only when there are not enough of those all colours are chosen again.
  // With "keep" the colours of the file always stay, and a new colour becomes the nearest one.
  function paintPCX(bytes, image, keep = false) {
    const old = readPCX(bytes);
    if (!old.pixels) return writePCX(image, bytes, keep);
    const { data, width, height } = image, size = width * height, palette = (!keep && image.palette || old.palette).slice(), isSame = old.width === width && old.height === height;
    const hadClear = isPink(palette), isClear = at => data[at * 4 + 3] < 128;
    let hasClear = false;
    for (let at = 0; at < size && !hasClear; at++) hasClear = isClear(at);
    // A file without see-through pixels gets pink as colour 0 for them. What had that colour needs another number then.
    if (hasClear && !hadClear && keep) return writePCX(image, bytes, keep);
    const first = hadClear || hasClear ? 1 : 0, list = listOf(palette), numbers = PaintTools.owners(list, first), pixels = new Uint8Array(size), used = new Set(), fresh = new Map();
    for (let at = 0; at < size; at++) {
      if (isClear(at)) continue;
      const i = at * 4, key = data[i] << 16 | data[i + 1] << 8 | data[i + 2], own = isSame ? old.pixels[at] : 0, number = isSame && own >= first && PaintTools.keyOf(list[own]) === key ? own : numbers.get(key);
      if (number === undefined) fresh.set(key, null);
      else used.add(pixels[at] = number);
    }
    if (fresh.size) {
      // Colours that are there twice are given away first, and those that the user made last.
      const worth = i => numbers.get(PaintTools.keyOf(list[i])) !== i ? 0 : [0, 1, 2].every(k => palette[i * 3 + k] === old.palette[i * 3 + k]) ? 1 : 2;
      const free = list.map((_, i) => i).filter(i => i >= first && !used.has(i)).sort((a, b) => worth(a) - worth(b) || a - b);
      if (keep || fresh.size > free.length) return writePCX(image, bytes, keep);
      [...fresh.keys()].forEach((key, i) => {
        fresh.set(key, free[i]);
        palette.set([key >> 16, key >> 8 & 255, key & 255], free[i] * 3);
      });
      for (let at = 0; at < size; at++) if (!isClear(at)) pixels[at] = fresh.get(data[at * 4] << 16 | data[at * 4 + 1] << 8 | data[at * 4 + 2]) ?? pixels[at];
    }
    if (hasClear && !hadClear) palette.set([255, 0, 255]);
    return OPKPictures.encode({ width, height, palette, pixels });
  }

  // Changes colours of a PCX, as [old, new]. The numbers of the pixels stay. Gives null when no pixel has any of them.
  function recolourPCX(bytes, changes) {
    const image = readPCX(bytes);
    if (!PaintTools.recolour(image, changes)) return null;
    if (!image.pixels) return writePCX(image, bytes);
    const next = new Map(changes.map(([from, to]) => [PaintTools.keyOf(from), to])), palette = image.palette.slice();
    listOf(palette).forEach((colour, i) => { if (i >= (isPink(palette) ? 1 : 0)) palette.set(next.get(PaintTools.keyOf(colour)) ?? colour, i * 3); });
    return OPKPictures.encode({ width: image.width, height: image.height, pixels: image.pixels, palette });
  }

  // The best colours for a picture when it may have only this many.
  function reduce(image, most) {
    const exact = PaintTools.tally(image);
    if (exact.size <= most) return [...exact.keys()].map(key => [key >> 16, key >> 8 & 255, key & 255]);
    return OPKPictures.choose(PaintTools.tally(fewer(image)), most);
  }

  // Reads the palette files of most paint programs (JASC and Microsoft PAL, GIMP, ACT, lists of codes), and the palette of a PCX.
  function readPalette(bytes) {
    const text = new TextDecoder('latin1').decode(bytes.subarray(0, 65536)), view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), lines = text.split(/\r\n|\r|\n/).map(line => line.trim());
    const rows = list => list.map(line => /^(\d+)\s+(\d+)\s+(\d+)/.exec(line)?.slice(1).map(Number)).filter(Boolean);
    let list = [];
    if (text.startsWith('JASC-PAL')) list = rows(lines.slice(3));
    else if (text.startsWith('GIMP Palette')) list = rows(lines.slice(1));
    else if (text.startsWith('RIFF') && text.slice(8, 12) === 'PAL ' && bytes.length > 24) list = Array.from({ length: Math.min(view.getUint16(22, true), (bytes.length - 24) >> 2) }, (_, i) => [...bytes.subarray(24 + i * 4, 27 + i * 4)]);
    else if (bytes[0] === 10 && bytes.length > 897 && bytes[bytes.length - 769] === 12) list = listOf(bytes.slice(-768));
    else if (bytes.length === 768 || bytes.length === 772) list = listOf(bytes.slice(0, 768)).slice(0, bytes.length === 772 && view.getUint16(768) || 256);
    else if (lines.some(Boolean) && lines.every(line => !line || /^(;.*|#?[0-9a-f]{6})$/i.test(line))) list = lines.filter(line => line && line[0] !== ';').map(line => [0, 2, 4].map(at => parseInt(line.replace('#', '').slice(at, at + 2), 16)));
    list = list.filter(colour => colour.every(value => value < 256)).slice(0, 256);
    if (!list.length) throw new Error('This is not a palette that the editor can read. Use a PAL, GPL, ACT, HEX or PCX file.');
    return list;
  }

  const writePalette = list => new TextEncoder().encode(['JASC-PAL', '0100', list.length, ...list.map(colour => colour.join(' ')), ''].join('\r\n'));

  // The colours of a ground map with what they mean, as [red, green, blue] with "number" and "title".
  const OFF_GROUND = 254, MEANINGS = { 253: 'the townspeople cannot walk here', 254: 'off the ground', 255: 'nobody can walk here' };
  function groundColours(bytes) {
    const { palette } = readPCX(bytes), order = [255, 253, 254, ...Array.from({ length: 253 }, (_, i) => i)];
    // Two numbers can have the same colour. Only the first one can be painted then.
    const seen = new Set(), isNew = number => {
      const colour = palette.subarray(number * 3, number * 3 + 3).join();
      return !seen.has(colour) && Boolean(seen.add(colour));
    };
    return order.filter(isNew).map(number => Object.assign([...palette.subarray(number * 3, number * 3 + 3)], { number, title: `${number}: ${MEANINGS[number] ?? 'height'}` }));
  }

  const nearest = (from, to) => Uint32Array.from({ length: to }, (_, i) => Math.min(from - 1, Math.floor((i + 0.5) * from / to)));

  // The pixels in another size without new colours. "size" is how many values each pixel has.
  function pick(values, width, height, toWidth, toHeight, size) {
    const out = new values.constructor(toWidth * toHeight * size), columns = nearest(width, toWidth), rows = nearest(height, toHeight);
    for (let y = 0, o = 0; y < toHeight; y++) for (let x = 0; x < toWidth; x++) for (let k = 0, i = (rows[y] * width + columns[x]) * size; k < size; k++) out[o++] = values[i + k];
    return out;
  }

  // For every new pixel in a row, the first old one and how much of it and the next ones is used.
  function shares(from, to) {
    const scale = from / to, reach = Math.max(1, scale);
    return Array.from({ length: to }, (_, i) => {
      const centre = (i + 0.5) * scale - 0.5, first = Math.max(0, Math.ceil(centre - reach)), last = Math.min(from - 1, Math.floor(centre + reach)), parts = [];
      for (let k = first; k <= last; k++) parts.push(1 - Math.abs(k - centre) / reach);
      const sum = parts.reduce((a, b) => a + b, 0);
      return { first, parts: parts.map(part => part / sum) };
    });
  }

  // See-through pixels only count for the colour when there is nothing else, so they do not colour the edges.
  const LEAST = 0.25;
  function blend({ width, height, data }, toWidth, toHeight) {
    const wide = new Float32Array(toWidth * height * 4), out = new Uint8ClampedArray(toWidth * toHeight * 4), columns = shares(width, toWidth), rows = shares(height, toHeight);
    for (let y = 0, o = 0; y < height; y++) for (const { first, parts } of columns) {
      for (let k = 0, i = (y * width + first) * 4; k < parts.length; k++, i += 4) {
        const much = parts[k] * (data[i + 3] + LEAST);
        wide[o] += data[i] * much;
        wide[o + 1] += data[i + 1] * much;
        wide[o + 2] += data[i + 2] * much;
        wide[o + 3] += much;
      }
      o += 4;
    }
    rows.forEach(({ first, parts }, y) => {
      for (let x = 0; x < toWidth; x++) {
        let red = 0, green = 0, blue = 0, solid = 0;
        for (let k = 0, i = (first * toWidth + x) * 4; k < parts.length; k++, i += toWidth * 4) {
          red += wide[i] * parts[k];
          green += wide[i + 1] * parts[k];
          blue += wide[i + 2] * parts[k];
          solid += wide[i + 3] * parts[k];
        }
        out.set([red / solid, green / solid, blue / solid, solid - LEAST], (y * toWidth + x) * 4);
      }
    });
    return out;
  }

  const resize = (image, width, height, smooth) => ({ width, height, data: smooth ? blend(image, width, height) : pick(image.data, image.width, image.height, width, height, 4) });

  // Sharp pixels of a picture with 256 colours keep their numbers, so nothing else in the file changes.
  function resizePCX(bytes, width, height, smooth) {
    const image = readPCX(bytes);
    if (smooth || !image.pixels) return writePCX(resize(image, width, height, smooth), bytes);
    return OPKPictures.encode({ width, height, palette: image.palette, pixels: pick(image.pixels, image.width, image.height, width, height, 1) });
  }

  return { isPink, recolourPCX, reduce, readPalette, writePalette, isGroundMap, OFF_GROUND, groundColours, readPCX, writePCX, paintPCX, resize, resizePCX };
})();
