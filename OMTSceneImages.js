const OMTSceneImages = (() => {
  let library = [], indexes = new Map(), pictures = new Map(), shownFor = '';

  const text = bytes => String.fromCharCode(...bytes);
  const baseName = path => path.split('/').pop().replace(/\.[^.]+$/, '').toLowerCase();
  const viewOf = b => new DataView(b.buffer, b.byteOffset, b.byteLength);

  async function readIndex(handle) {
    const file = await handle.getFile();
    const head = new Uint8Array(await file.slice(0, 8).arrayBuffer());
    if (head.length < 8 || text(head.subarray(0, 4)) !== '0MF2') throw new Error(`${handle.name} is not an OMT file.`);
    const b = new Uint8Array(await file.slice(viewOf(head).getUint32(4)).arrayBuffer()), v = viewOf(b), entries = [];
    let at = 0;
    const next = () => { at += 4; return v.getUint32(at - 4); };
    for (let groups = next(); groups > 0; groups--) {
      const type = text(b.subarray(at, at += 4));
      for (let count = next(); count > 0; count--) {
        next();
        const offset = next(), length = next(), size = b[at++], name = text(b.subarray(at, at += size));
        entries.push({ type, name, offset, length });
      }
    }
    return { file, entries };
  }

  function indexOf(item) {
    if (!indexes.has(item.path)) indexes.set(item.path, readIndex(item.handle).catch(() => ({ file: null, entries: [], broken: true })));
    return indexes.get(item.path);
  }

  const readEntry = async ({ file }, { offset, length }) => new Uint8Array(await file.slice(offset, offset + length).arrayBuffer());

  function canvasHeader(b) {
    const v = viewOf(b);
    if (!['OmCv', 'OmMC'].includes(text(b.subarray(0, 4))) || text(b.subarray(8, 12)) !== 'OmGW') throw new Error('Unsupported canvas.');
    const head = { w: v.getUint16(12), h: v.getUint16(14), depth: v.getUint16(16), mode: b[18], nbytes: v.getUint16(20), key: null, palette: null };
    let at = 24;
    if (v.getInt16(22)) {
      if (b[19]) { head.key = v.getUint32(at); at += 4; }
      else at += 6;
    }
    const paletted = v.getInt16(at);
    at += 2;
    if (paletted) {
      const opa = text(b.subarray(at, at + 4)) === 'OPa2';
      at += 4;
      if (opa && b[at] === 0) at++;
      const count = v.getUint32(at);
      at += 4;
      head.palette = Array.from({ length: count }, (_, i) => [b[at + i * 6], b[at + i * 6 + 2], b[at + i * 6 + 4]]);
      at += count * 6 + (opa ? 4096 : 0);
    }
    head.start = at + 4;
    return head;
  }

  function decodeCanvas(b) {
    const { w, h, depth, nbytes, key, palette, mode, start } = canvasHeader(b), v = viewOf(b), unit = [1, 2, 4][mode];
    const image = new ImageData(w, h), out = image.data, line = new Uint8Array(nbytes), r = viewOf(line);
    const wide = value => ((value & 31) << 3) | ((value & 31) >> 2);
    let at = start, to = 0;
    for (let y = 0; y < h; y++) {
      const end = at + 2 + v.getUint16(at);
      let p = at + 2, o = 0;
      line.fill(0);
      while (p < end && o < nbytes) {
        const control = b[p] << 24 >> 24;
        p += unit;
        if (control === -128 && unit === 1) continue;
        const length = Math.min((Math.abs(control) + 1) * unit, nbytes - o);
        if (control >= 0) {
          line.set(b.subarray(p, p + length), o);
          p += (control + 1) * unit;
        } else {
          for (let i = 0; i < length; i++) line[o + i] = b[p + i % unit];
          p += unit;
        }
        o += length;
      }
      at = end;
      for (let x = 0; x < w; x++, to += 4) {
        let value;
        if (depth === 16) {
          value = r.getUint16(x * 2);
          out[to] = wide(value >> 10);
          out[to + 1] = wide(value >> 5);
          out[to + 2] = wide(value);
        } else if (depth === 32) {
          value = r.getUint32(x * 4);
          out[to] = value >> 16;
          out[to + 1] = value >> 8 & 255;
          out[to + 2] = value & 255;
        } else {
          value = depth === 8 ? line[x] : line[x >> 1] >> (x % 2 ? 0 : 4) & 15;
          const gray = depth === 8 ? value : value * 17, color = palette?.[value];
          out[to] = color ? color[0] : gray;
          out[to + 1] = color ? color[1] : gray;
          out[to + 2] = color ? color[2] : gray;
        }
        out[to + 3] = value === key ? 0 : 255;
      }
    }
    const canvas = new OffscreenCanvas(w, h);
    canvas.getContext('2d').putImageData(image, 0, 0);
    return canvas;
  }

  const inArt = ({ path }) => /(^|\/)sceneart\//i.test(path);
  const isRoom = name => /^(c\d+)?l\d+[a-z]?\d*s\d+$/i.test(name);

  function sources(name) {
    const own = library.filter(item => baseName(item.path) === name.toLowerCase()).sort((a, b) => inArt(b) - inArt(a));
    return [...own, ...library.filter(item => !own.includes(item) && !inArt(item) && !isRoom(baseName(item.path)))];
  }

  const skies = chapter => library.filter(item => baseName(item.path) === `c${chapter}skies`);

  async function locate(items, name) {
    for (const item of items) {
      const index = await indexOf(item), entry = index.entries.find(found => found.type === 'Canv' && found.name.toLowerCase() === name);
      if (entry) return { index, entry, path: item.path };
    }
    return null;
  }

  const frameName = (name, frame = 1) => name + String(frame).padStart(2, '0');

  function skyOf(scene, name) {
    const camera = scene.elements[0], chapter = name.match(/^c(\d+)/i)?.[1];
    return scene.game === 'scn' && camera.sky > 0 && chapter ? { chapter, name: frameName('sky', camera.sky) } : null;
  }

  function wanted(scene) {
    return scene.elements.flatMap(({ tag, name, highlight }) => [
      ...(tag === '2DOB' && name ? [name] : []), ...(tag === 'ANIM' && name ? [frameName(name)] : []), ...(highlight ? [highlight] : [])
    ]);
  }

  async function load(scene, name, reload) {
    if (reload) indexes.clear();
    if (reload || shownFor !== name) pictures = new Map();
    shownFor = name;
    const mine = pictures, items = sources(name), sky = skyOf(scene, name), missing = [];
    const jobs = [...new Set(['background', ...wanted(scene).map(value => value.toLowerCase())])].map(key => ({ key, items }));
    if (sky) jobs.push({ key: sky.name, items: skies(sky.chapter) });
    for (const { key, items: from } of jobs) {
      if (mine.get(key)) continue;
      let picture = null;
      try {
        const found = await locate(from, key);
        if (found) picture = decodeCanvas(await readEntry(found.index, found.entry));
      } catch {
        picture = null;
      }
      mine.set(key, picture);
      if (!picture) missing.push(key);
    }
    return { missing, total: jobs.length };
  }

  async function names(sceneName) {
    const lists = await Promise.all(sources(sceneName).map(indexOf));
    return [...new Set(lists.flatMap(({ entries }) => entries.filter(({ type, name }) => type === 'Canv' && name).map(({ name }) => name)))].sort((a, b) => a.localeCompare(b));
  }

  async function picture(sceneName, name) {
    const found = await locate(sources(sceneName), name.toLowerCase());
    return found ? decodeCanvas(await readEntry(found.index, found.entry)) : null;
  }

  // The OMT file with a picture of a scene, and the name of the picture in it.
  async function placeOf(sceneName, name) {
    const found = await locate(sources(sceneName), name.toLowerCase());
    return found && { path: found.path, entry: found.entry.name };
  }

  function setLibrary(found) {
    library = found.sort((a, b) => a.path.localeCompare(b.path));
    indexes.clear();
  }

  return {
    setLibrary, load, names, picture, placeOf, readIndex, readEntry, frameName, skyOf,
    get: name => pictures.get(name.toLowerCase()) ?? null,
    ownArt: name => library.find(item => inArt(item) && baseName(item.path) === name.toLowerCase()) ?? null,
    hasArt: name => sources(name).length > 0
  };
})();
