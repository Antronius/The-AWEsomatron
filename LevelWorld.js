// The files of the mod folder a level uses: pictures, models, object definitions (DEF), scripts and other levels.
const LevelWorld = (() => {
  let files = new Map(), defs = new Map(), root = '', levelPath = '', redraw = () => {}, running = 0, templates = null;
  const pictures = new Map(), queue = [];

  const tidy = path => (path ?? '').trim().replaceAll('\\', '/').replace(/\/+/g, '/').replace(/^\//, '');
  const baseName = path => tidy(path).split('/').pop();
  const readBytes = async handle => new Uint8Array(await (await handle.getFile()).arrayBuffer());
  const decoder = new TextDecoder('windows-1252');

  // The folder of the game is two folders above the Levelfile folder, and may be inside the mod folder.
  const rootOf = path => path.split('/').slice(0, -3).map(part => `${part}/`).join('');

  function setLevel(path) {
    const next = path ? rootOf(path) : '';
    levelPath = path ?? '';
    if (next === root) return;
    root = next;
    pictures.clear();
    templates = null;
  }

  async function setFiles(entries) {
    files = new Map(entries.map(item => [item.path.toLowerCase(), item]));
    pictures.clear();
    templates = null;
    SceneMeshes.setLibrary(entries.filter(({ path }) => /\.gr2$/i.test(path)), []);
    const found = await Promise.all(entries.filter(({ path }) => /(^|\/)def\/.+\.def$/i.test(path)).map(async item => {
      try {
        return { ...item, values: readDef(decoder.decode(await readBytes(item.handle))) };
      } catch {
        return null;
      }
    }));
    ScriptNighty.setFiles(entries);
    defs = new Map();
    for (const def of found.filter(Boolean)) {
      const key = baseName(def.path).toLowerCase();
      if (!defs.has(key)) defs.set(key, []);
      defs.get(key).push(def);
    }
  }

  // Call after a definition was saved.
  function updateDef(path, text) {
    const known = [...defs.values()].flat().find(item => item.path === path);
    if (known) known.values = readDef(text);
  }

  function readDef(text) {
    return new Map(DefinitionFormat.view(text).props);
  }

  // Finds a file by the path the game uses for it.
  const find = path => path ? files.get((root + tidy(path)).toLowerCase()) ?? null : null;
  const inGame = path => path.toLowerCase().startsWith(root.toLowerCase());
  const gamePath = path => path.slice(root.length).replaceAll('/', '\\').toUpperCase();
  const list = pattern => [...files.values()].filter(({ path }) => inGame(path) && pattern.test(path)).map(({ path }) => gamePath(path)).sort();
  const allDefs = () => [...defs.values()].flat().filter(({ path }) => inGame(path));
  const def = name => defs.get(baseName(name).toLowerCase())?.find(({ path }) => inGame(path)) ?? null;

  // Other definitions with the same name. The game looks them up without their folder.
  const sameName = path => (defs.get(baseName(path).toLowerCase()) ?? []).filter(item => inGame(item.path) && item.path !== path);

  // Where the scripts of the open level are, or where new ones go. The ones for every level are in CMN/SCR.
  function scriptFolder() {
    const parts = levelPath.split('/'), name = parts.pop(), start = `${parts.slice(0, -1).join('/')}/`, wanted = `${start}scripfile/${name}/`.toLowerCase();
    const known = [...files.values()].find(({ path }) => path.toLowerCase().startsWith(wanted)), other = [...files.values()].find(({ path }) => path.toLowerCase().startsWith(`${start}scripfile/`.toLowerCase()));
    if (known) return known.path.slice(0, wanted.length);
    return other ? `${other.path.slice(0, start.length + 10)}${name}/` : `${start}scripfile/${name}/`;
  }

  const scripts = () => ScriptNighty.scriptsFor(levelPath).map(item => ({ ...item, name: baseName(item.path).replace(/\.txt$/i, ''), common: ScriptNighty.isCommon(item.path) })).sort((a, b) => a.common - b.common || a.name.localeCompare(b.name));

  const script = name => {
    const wanted = name.toLowerCase().replace(/\.txt$/, '');
    return scripts().find(item => item.name.toLowerCase() === wanted) ?? null;
  };

  function readDDS(bytes) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), height = view.getUint32(12, true), width = view.getUint32(16, true), flags = view.getUint32(80, true), data = bytes.subarray(128);
    const format = { DXT1: 1, DXT3: 2, DXT5: 3 }[String.fromCharCode(...bytes.subarray(84, 88))];
    if (flags & 4) {
      if (!format) throw new Error('This DDS picture cannot be read.');
      return { width, height, data: ModelTexture.unpackBlocks(data, width, height, format) };
    }
    const masks = [92, 96, 100, 104].map(at => view.getUint32(at, true)), size = view.getUint32(88, true) / 8;
    const shifts = masks.map(mask => mask ? 31 - Math.clz32(mask & -mask) : 0), bits = masks.map((mask, i) => mask ? 32 - Math.clz32(mask >>> shifts[i]) : 0);
    const image = ModelTexture.unpackRaw(data, width, height, 0, { bytes: size, shifts, bits });
    if (!masks[0] && !masks[1] && !masks[2]) for (let i = 0; i < image.length; i += 4) image.fill(255, i, i + 3);
    return { width, height, data: image };
  }

  async function decode(bytes) {
    if (String.fromCharCode(...bytes.subarray(0, 4)) === 'DDS ') return toBitmap(readDDS(bytes));
    if (bytes[0] === 0xff && bytes[1] === 0xd8 || bytes[0] === 0x89 || bytes[0] === 0x42 && bytes[1] === 0x4d) return createImageBitmap(new Blob([bytes]));
    return toBitmap(ModelImage.decodeTGA(bytes));
  }

  const toBitmap = ({ width, height, data }) => createImageBitmap(new ImageData(data, width, height));

  function pump() {
    while (running < 4 && queue.length) {
      const { item, entry } = queue.shift();
      running++;
      readBytes(item.handle).then(decode).then(image => { entry.image = image; }, () => { entry.failed = true; }).finally(() => {
        running--;
        redraw();
        pump();
      });
    }
  }

  // A picture as { image }, { failed } when it is missing or unreadable, or {} while it loads.
  function picture(path) {
    const key = tidy(path).toLowerCase();
    if (!pictures.has(key)) {
      const item = find(path), entry = item ? {} : { failed: true };
      pictures.set(key, entry);
      if (item) {
        queue.push({ item, entry });
        pump();
      }
    }
    return pictures.get(key);
  }

  // Every object of the levels in the same game folder, to make new objects from. "open" is the open level.
  async function readTemplates(open) {
    if (!templates) {
      templates = [];
      const own = levelPath.toLowerCase();
      for (const { path, handle } of files.values()) {
        if (!inGame(path) || !LevelFormat.isLevel(path) || path.toLowerCase() === own) continue;
        try {
          templates.push(...LevelFormat.parse(await readBytes(handle)).objects);
        } catch (error) {
          console.warn(path, error);
        }
      }
    }
    return [...open, ...templates];
  }

  // What the definition of an object says and the object does not, as changes for LevelFormat. "skip" are names to leave out.
  function differences(object, skip, values = def(object.get('DEF_FILE') ?? '')?.values ?? []) {
    const same = (a, b) => a !== undefined && (a.toUpperCase() === b.toUpperCase() || LevelFormat.isOn(a) && LevelFormat.isOn(b) || isNumbers(a) && isNumbers(b) && a.split(',').length === b.split(',').length && a.split(',').every((part, i) => Math.abs(parseFloat(part) - parseFloat(b.split(',')[i])) < 1e-4));
    return Object.fromEntries([...values].map(([name, value]) => [name, LevelFormat.FLAGS[name] ? String(LevelFormat.isOn(value)).toUpperCase() : value]).filter(([name, value]) => !skip.includes(name) && !same(object.get(name), value)));
  }
  const isNumbers = value => /^\s*[-+]?[\d.]+(\s*,\s*[-+]?[\d.]+)*\s*$/.test(value);

  // What the game calls a class in a DEF file is not always what a level calls it.
  const typeOf = baseid => {
    const type = (baseid ?? '').toUpperCase();
    return type === '2PAT' ? '3PAT' : type;
  };

  // The types that are placed in levels. The game makes the others itself, like bullets.
  const PLACED = ['2SPR', '3DAI', '3DSC', '2CHK', '3PAT', '2POW', '2ITM', '2PIC', '2EFF', '2INT', '2MET', '2SPO'];

  // Makes an object the way the game's own levels have it: the properties that every object of its kind has, with their usual values, and then the DEF file.
  async function create({ path, values }, open) {
    const type = typeOf(values.get('BASEID')), file = baseName(path).toUpperCase(), known = (await readTemplates(open)).filter(object => object.type === type && object.has('POSITION'));
    if (!known.length) throw new Error(`No level in the mod folder has an object of the type ${type}, and the editor needs one as an example.`);
    const same = known.filter(object => (object.get('DEF_FILE') ?? '').toUpperCase() === file), like = same.length ? same : known, counts = new Map();
    for (const { props } of like) {
      for (const [name, value] of props) {
        if (!counts.has(name)) counts.set(name, new Map());
        counts.get(name).set(value, (counts.get(name).get(value) ?? 0) + 1);
      }
    }
    const pattern = like.reduce((best, object) => object.bytes.length < best.bytes.length ? object : best), changes = {};
    for (const [name] of pattern.props) {
      const seen = counts.get(name), total = [...seen.values()].reduce((sum, count) => sum + count, 0);
      changes[name] = total < like.length ? null : [...seen].sort((a, b) => b[1] - a[1])[0][0];
    }
    for (const [name, value] of values) if (name !== 'BASEID') changes[name] = LevelFormat.FLAGS[name] ? String(LevelFormat.isOn(value)).toUpperCase() : value;
    for (const [name, size] of [['POSITION', 3], ['SCALE', 3], ['ROTATION', 3], ['COLOR_RGBA', 4]]) if (changes[name] && values.has(name)) changes[name] = LevelFormat.vector(LevelFormat.numbers(changes[name], size));
    changes.DEF_FILE = file;
    changes.TAG = (values.get('TAG') ?? '').toUpperCase();
    if (!values.has('ROTATION')) changes.ROTATION = LevelFormat.vector([0, 0, 0]);
    if (pattern.has('NEXTPATROL') && !values.has('NEXTPATROL')) changes.NEXTPATROL = 'NONE';
    return LevelFormat.matched(LevelFormat.change(LevelFormat.copy(pattern), changes));
  }

  return { init: options => { redraw = options.redraw; }, setLevel, setFiles, readBytes, tidy, baseName, find, list, allDefs, def, scripts, script, scriptFolder, picture, typeOf, PLACED, create, differences, sameName, updateDef };
})();
