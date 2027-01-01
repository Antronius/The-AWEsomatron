// The pictures (PCX) of Operation Krabby Patty. They are on the CD, in the folder "pics". The game looks in "pics" in its own folder first (41D747),
// so a changed picture is put there.
const OPKPictures = (() => {
  const ZONE = /(?:^|\/)((?:zone[1-5]|command)\/.*\.pcx)$/;
  let host = null, found = new Map(), loaded = new Map();

  // The key of a picture is its path from the folder of the zone on, in small letters. "sprites" are the files of the sprite folder.
  function setFiles(files, sprites = []) {
    found = new Map();
    loaded = new Map();
    const add = (item, wins) => {
      const key = ZONE.exec(item.path.toLowerCase())?.[1];
      if (key && (wins || !found.has(key))) found.set(key, item);
    };
    // A picture in "pics" of the mod folder is the one that the game takes.
    files.forEach(item => add(item, false));
    sprites.forEach(item => add({ ...item, isSprite: true }, true));
    files.filter(({ path }) => /(^|\/)pics\//i.test(path)).forEach(item => add(item, true));
  }

  function decode(bytes) {
    const view = new DataView(bytes.buffer, bytes.byteOffset);
    if (bytes.length < 897 || bytes[0] !== 10 || bytes[3] !== 8 || bytes[65] !== 1 || bytes[bytes.length - 769] !== 12) throw new Error('This is not a PCX picture with 256 colours.');
    const width = view.getUint16(8, true) - view.getUint16(4, true) + 1, height = view.getUint16(10, true) - view.getUint16(6, true) + 1, line = view.getUint16(66, true), pixels = new Uint8Array(width * height), end = bytes.length - 769;
    let p = 128;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < line;) {
        if (p >= end) throw new Error('The picture is not complete.');
        let value = bytes[p++], count = 1;
        if (value >= 192) {
          count = value - 192;
          value = bytes[p++];
        }
        for (; count; count--, x++) if (x < width) pixels[y * width + x] = value;
      }
    }
    return { width, height, pixels, palette: bytes.slice(-768) };
  }

  function encode({ width, height, pixels, palette }) {
    const line = width + (width & 1), out = [], header = new Uint8Array(128), view = new DataView(header.buffer);
    header.set([10, 5, 1, 8]);
    view.setUint16(8, width - 1, true);
    view.setUint16(10, height - 1, true);
    view.setUint16(12, 72, true);
    view.setUint16(14, 72, true);
    header[65] = 1;
    view.setUint16(66, line, true);
    view.setUint16(68, 1, true);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < line;) {
        const value = x < width ? pixels[y * width + x] : 0;
        let count = 1;
        while (count < 63 && x + count < line && (x + count < width ? pixels[y * width + x + count] : 0) === value) count++;
        if (count > 1 || value >= 192) out.push(192 + count);
        out.push(value);
        x += count;
      }
    }
    const bytes = new Uint8Array(128 + out.length + 769);
    bytes.set(header);
    bytes.set(out, 128);
    bytes[bytes.length - 769] = 12;
    bytes.set(palette, bytes.length - 768);
    return bytes;
  }

  // Colour 0 is not drawn. "colour" can give another colour for a number, as [red, green, blue, alpha].
  function toCanvas({ width, height, pixels, palette }, mirror = false, colour = null) {
    const canvas = document.createElement('canvas'), image = new ImageData(width, height), whole = new Uint32Array(image.data.buffer), table = new Uint32Array(Uint8Array.from({ length: 1024 }, (_, i) => (colour?.(i >> 2) ?? [...palette.subarray((i >> 2) * 3, (i >> 2) * 3 + 3), i >> 2 ? 255 : 0])[i & 3]).buffer);
    canvas.width = width;
    canvas.height = height;
    for (let y = 0, i = 0; y < height; y++) for (let x = 0; x < width; x++, i++) whole[mirror ? y * width + width - 1 - x : i] = table[pixels[i]];
    canvas.getContext('2d').putImageData(image, 0, 0);
    return canvas;
  }

  const find = key => key ? found.get(key.toLowerCase()) ?? null : null;

  // Gives { image, picture } when it is loaded, and draws the page again later when it is not.
  function get(key, mirror = false, colour = null) {
    const item = find(key), id = `${key} ${mirror}`;
    if (!item) return { failed: true };
    if (!loaded.has(id)) {
      const entry = {};
      loaded.set(id, entry);
      host.read(item.handle).then(bytes => {
        entry.picture = decode(bytes);
        entry.image = toCanvas(entry.picture, mirror, colour);
      }).catch(() => { entry.failed = true; }).finally(host.redraw);
    }
    return loaded.get(id);
  }

  const read = async key => decode(await host.read(find(key).handle));

  // Changes the pixels of another picture to numbers. The colours of the old picture are kept when they fit,
  // and always for the ground of a level, where the numbers and not the colours have a meaning.
  function fromPixels(image, old, keep) {
    const { width, height, data } = image, pixels = new Uint8Array(width * height), colours = new Map();
    for (let i = 0; i < pixels.length; i++) if (data[i * 4 + 3] >= 128) {
      const colour = data[i * 4] << 16 | data[i * 4 + 1] << 8 | data[i * 4 + 2];
      colours.set(colour, (colours.get(colour) ?? 0) + 1);
    }
    const known = new Map(Array.from({ length: 255 }, (_, i) => [old.palette[i * 3 + 3] << 16 | old.palette[i * 3 + 4] << 8 | old.palette[i * 3 + 5], i + 1]));
    const palette = keep || [...colours.keys()].every(colour => known.has(colour)) ? old.palette : reduce(colours), used = new Map(palette === old.palette ? known : []);
    const nearest = colour => {
      if (used.has(colour)) return used.get(colour);
      const red = colour >> 16, green = colour >> 8 & 255, blue = colour & 255;
      let best = 1, least = Infinity;
      for (let i = 1; i < 256; i++) {
        const distance = (palette[i * 3] - red) ** 2 * 3 + (palette[i * 3 + 1] - green) ** 2 * 6 + (palette[i * 3 + 2] - blue) ** 2;
        if (distance < least) [best, least] = [i, distance];
      }
      used.set(colour, best);
      return best;
    };
    for (let i = 0; i < pixels.length; i++) if (data[i * 4 + 3] >= 128) pixels[i] = nearest(data[i * 4] << 16 | data[i * 4 + 1] << 8 | data[i * 4 + 2]);
    return { width, height, pixels, palette };
  }

  // Chooses this many colours by splitting the largest group of colours again and again. "colours" has how often each one is used.
  function choose(colours, most) {
    const part = (colour, shift) => colour >> shift & 255, boxes = [[...colours]];
    const widest = box => [16, 8, 0].map(shift => {
      const values = box.map(([colour]) => part(colour, shift));
      return [values.reduce((a, b) => Math.max(a, b)) - values.reduce((a, b) => Math.min(a, b)), shift];
    }).sort((a, b) => b[0] - a[0])[0];
    const scored = box => ({ box, wide: widest(box), count: box.reduce((sum, [, count]) => sum + count, 0) });
    const list = boxes[0].length ? boxes.map(scored) : [];
    while (list.length && list.length < most) {
      const next = list.filter(({ box }) => box.length > 1).sort((a, b) => b.wide[0] * Math.sqrt(b.count) - a.wide[0] * Math.sqrt(a.count))[0];
      if (!next) break;
      const sorted = [...next.box].sort((a, b) => part(a[0], next.wide[1]) - part(b[0], next.wide[1]));
      let sum = 0, cut = 0;
      while (cut < sorted.length - 1 && sum < next.count / 2) sum += sorted[cut++][1];
      list.splice(list.indexOf(next), 1, scored(sorted.slice(0, cut)), scored(sorted.slice(cut)));
    }
    return list.map(({ box, count }) => [16, 8, 0].map(shift => Math.round(box.reduce((sum, [colour, amount]) => sum + part(colour, shift) * amount, 0) / count)));
  }

  function reduce(colours) {
    const palette = new Uint8Array(768);
    choose(colours, 255).forEach((colour, i) => palette.set(colour, (i + 1) * 3));
    return palette;
  }

  return { init: options => { host = options; }, setFiles, decode, encode, toCanvas, fromPixels, choose, find, get, read, count: () => found.size };
})();
