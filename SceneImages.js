const SceneImages = (() => {
  const TARGA = ['tga', 'raa', 'sba', 'caa'];
  const FALLBACK = { tga: ['tga', 'sba', 'caa', 'raa'], jpg: ['jpg', 'sbg', 'cag', 'rag'], wav: ['wav', 'sbv', 'cav', 'rav'] };
  const KINDS = {
    graphic: /\.(png|jpg|tga|bmp|sbg|sba|cag|caa|raa|rag)$/i,
    model: /\.gr2$/i,
    sound: /\.(wav|mp3|ogg|sbv|cav|rav)$/i,
    movie: /\.bik$/i
  };
  const extensionOf = name => name.split('.').pop().toLowerCase();
  let library = [];
  const lookup = new Map(), images = new Map(), tinted = new Map();

  function decodeTGA(b) {
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength), type = b[2], bits = b[16], desc = b[17];
    const w = v.getUint16(12, true), h = v.getUint16(14, true);
    const mapStart = 18 + b[0], mapBytes = b[1] ? v.getUint16(5, true) * Math.ceil(b[7] / 8) : 0;
    if (![1, 2, 3, 9, 10, 11].includes(type) || !w || !h) throw new Error('Unsupported TGA file.');
    const size = Math.ceil(bits / 8);
    const color = (at, depth) => {
      if (depth === 8) return [b[at], b[at], b[at], 255];
      if (depth < 24) {
        const p = v.getUint16(at, true);
        return [p >> 10, p >> 5, p, 255].map((c, i) => i < 3 ? ((c & 31) << 3) | ((c & 31) >> 2) : c);
      }
      return [b[at + 2], b[at + 1], b[at], depth === 32 ? b[at + 3] : 255];
    };
    const pixel = at => (type & 7) !== 1 ? color(at, bits) :
      color(mapStart + ((size === 2 ? v.getUint16(at, true) : b[at]) - v.getUint16(3, true)) * Math.ceil(b[7] / 8), b[7]);
    const image = new ImageData(w, h);
    let at = mapStart + mapBytes, run = 0, raw = 0, value;
    for (let i = 0; i < w * h; i++) {
      if (type > 8 && !run && !raw) {
        const head = b[at++];
        if (head & 128) { run = (head & 127) + 1; value = pixel(at); at += size; }
        else raw = head + 1;
      }
      let p;
      if (run) { p = value; run--; }
      else { p = pixel(at); at += size; if (raw) raw--; }
      const x = i % w, y = Math.floor(i / w);
      image.data.set(p, 4 * ((desc & 32 ? y : h - 1 - y) * w + (desc & 16 ? w - 1 - x : x)));
    }
    if (bits === 32 && image.data.every((c, i) => i % 4 !== 3 || !c)) {
      for (let i = 3; i < image.data.length; i += 4) image.data[i] = 255;
    }
    return image;
  }

  async function decode(handle) {
    const bytes = new Uint8Array(await (await handle.getFile()).arrayBuffer());
    if (!TARGA.includes(extensionOf(handle.name))) return createImageBitmap(new Blob([bytes]));
    const image = decodeTGA(bytes);
    const canvas = new OffscreenCanvas(image.width, image.height);
    canvas.getContext('2d').putImageData(image, 0, 0);
    return canvas;
  }

  const normal = path => path.replace(/[\\/]+/g, '/').replace(/^\//, '').toLowerCase();

  function gamePath(path) {
    const parts = path.split('/');
    const at = parts.findIndex(part => /^(scenes|elements|models|sounds|items|movies|vo)$/i.test(part));
    return (at > 0 && at < parts.length - 1 ? parts.slice(at) : parts).join('\\').replace(/\.(sba|caa|raa)$/i, '.tga').replace(/\.(sbg|cag|rag)$/i, '.jpg').replace(/\.(sbv|cav|rav)$/i, '.wav');
  }

  function setLibrary(found) {
    library = found.sort((a, b) => a.path.localeCompare(b.path));
    lookup.clear();
    for (const item of library) {
      const parts = normal(item.path).split('/');
      parts.forEach((_, i) => {
        const key = parts.slice(i).join('/');
        if (!lookup.has(key)) lookup.set(key, item);
      });
      lookup.set(parts.join('/'), item);
    }
  }

  function find(path) {
    const key = normal(path), ext = extensionOf(key);
    for (const option of FALLBACK[ext] ?? [ext]) {
      const item = lookup.get(key.replace(/[^.]+$/, option));
      if (item) return item;
    }
    return null;
  }

  async function load(paths, reload) {
    if (reload) { images.clear(); tinted.clear(); }
    const missing = [];
    await Promise.all([...new Set(paths.filter(Boolean).map(normal))].map(async key => {
      if (images.get(key)) return;
      const item = find(key);
      try {
        if (!item) throw new Error('Not found.');
        images.set(key, await decode(item.handle));
      } catch {
        images.set(key, null);
        missing.push(key);
      }
    }));
    return missing;
  }

  function get(path, color) {
    const key = normal(path), image = images.get(key);
    if (!image || color.every(c => c >= 0.999)) return image || null;
    const css = `rgb(${color.map(c => Math.round(Math.max(0, Math.min(1, c)) * 255)).join(' ')})`;
    const saved = tinted.get(key);
    if (saved?.css === css) return saved.canvas;
    const canvas = new OffscreenCanvas(image.width, image.height), g = canvas.getContext('2d');
    g.drawImage(image, 0, 0);
    g.globalCompositeOperation = 'multiply';
    g.fillStyle = css;
    g.fillRect(0, 0, image.width, image.height);
    g.globalCompositeOperation = 'destination-in';
    g.drawImage(image, 0, 0);
    tinted.set(key, { css, canvas });
    return canvas;
  }
  async function preview(path) {
    const item = find(path);
    return item ? decode(item.handle) : null;
  }

  const kindOf = name => Object.keys(KINDS).find(kind => KINDS[kind].test(name));
  function packed(path, game) {
    const key = normal(path), ext = extensionOf(key);
    if (!FALLBACK[ext] || !lookup.has(key)) return null;
    if (game === 'brt' && ext === 'wav') return null;
    const start = game === 'brt' ? 'ra' : game !== 'car' ? 'sb' : ext === 'wav' ? 'ca' : 'ra', found = lookup.get(key.replace(/[^.]+$/, start + ext.at(-1)));
    return found ? found.path.split('/').pop() : null;
  }

  const holds = path => library.some(({ kind }) => kind === kindOf(path));
  const list = kind => library.filter(item => item.kind === kind).map(item => gamePath(item.path));

  return { setLibrary, handleOf: path => find(path)?.handle ?? null, pathOf: path => find(path)?.path ?? null, has: path => Boolean(find(path)), holds, packed, load, get, preview, list, kindOf, gamePath };
})();
