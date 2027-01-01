const ScriptScenes = (() => {
  const OLD = { sb2: ['sb2'], sd2: ['sd2'] };
  const latin = new TextDecoder('windows-1252');
  let scenes = [], talks = [], calls = null, loaded = new Map(), read = new Map(), waiting = new Set();

  const nameOf = path => path.split(/[\\/]/).pop().replace(/\.[^.]+$/, '');
  const bytesOf = async handle => new Uint8Array(await (await handle.getFile()).arrayBuffer());
  const inGame = (scene, game) => OLD[game] ? OLD[game].includes(scene.game) : scene.game === game;
  const list = game => scenes.filter(scene => inGame(scene, game));
  const find = (name, game) => list(game).find(({ path }) => nameOf(path).toLowerCase() === name.toLowerCase()) ?? null;

  function setFiles(newScenes, newTalks) {
    scenes = [...newScenes].sort((a, b) => a.path.localeCompare(b.path));
    talks = newTalks;
    calls = null;
    loaded = new Map();
    read = new Map();
  }

  async function readCalls() {
    const found = new Map();
    for (const { path, handle, game } of scenes) {
      if (ScriptNighty.isGame(game)) continue;
      try {
        const text = latin.decode(await bytesOf(handle));
        const names = game === 'sb2' ? text.matchAll(/(?<![\w-])(s[\w-]+)/gi) : text.matchAll(/(?<![\w-])script +([\w-]+)/gi);
        found.set(path, new Set(Array.from(names, match => match[1].toLowerCase())));
      } catch {
        continue;
      }
    }
    return found;
  }

  async function startersOf(script, game) {
    calls ??= readCalls();
    const found = await calls;
    return list(game).filter(({ path }) => found.get(path)?.has(script.toLowerCase()));
  }

  function once(map, key, work, ready) {
    if (!map.has(key)) {
      map.set(key, null);
      const job = work().then(value => {
        map.set(key, value);
        waiting.delete(job);
        ready();
      }, () => waiting.delete(job));
      waiting.add(job);
    }
    return map.get(key);
  }

  function open(scene, ready) {
    if (!scene || OLD[scene.game] || !scene.handle) return null;
    if (ScriptNighty.isGame(scene.game)) return once(loaded, scene.path, async () => ({ game: scene.game, source: scene.path, elements: LevelFormat.parse(await bytesOf(scene.handle)).objects }), ready);
    if (scene.game === 'bfbb') return once(loaded, scene.path, async () => ({ ...OMTSceneFormat.parse(await bytesOf(scene.handle), scene.path), game: 'bfbb' }), ready);
    return once(loaded, scene.path, async () => SceneFormat.parse(await bytesOf(scene.handle), scene.path), ready);
  }

  function linesIn(bytes, path) {
    if (/\.txt$/i.test(path)) return latin.decode(bytes).split(/\r?\n/);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), lines = [];
    let at = 2;
    for (let i = 0; i < view.getUint16(0, true); i++) {
      const size = view.getUint16(at, true);
      lines.push(latin.decode(bytes.subarray(at + 2, at + 2 + size).map(value => value ^ 0x30)).replace(/[\r\n\0]+$/, ''));
      at += 2 + size;
    }
    return lines;
  }

  const cells = line => line.split(/\t+/).filter(Boolean);
  const unquoted = text => text.replace(/^"|"$/g, '');

  function table(kind, lines) {
    if (kind === 'caption') return new Map(lines.slice(0, 20).map((line, i) => [String(i), line]).filter(([, line]) => line));
    const rows = lines.map(cells), found = new Map();
    for (const row of kind === 'comment' ? rows.slice(1) : rows) {
      if (kind === 'comment' && row[0]?.slice(1, 4) === '000') break;
      const id = kind === 'comment' ? row[0]?.toLowerCase() : row.slice(1, 4).join('').toUpperCase(), text = kind === 'comment' ? row[1] : row[6];
      if (!text || kind === 'dialogue' && !/^[A-Z]{3}$/.test(id) || found.has(id)) continue;
      found.set(id, kind === 'comment' ? unquoted(text) : `${row[4]}: ${unquoted(text)}`);
    }
    return found;
  }

  function linesOf(kind, room, ready) {
    const folder = kind === 'caption' ? 'text' : 'dialogue', names = kind === 'comment' ? ['help', 'comments'] : room ? [room.toLowerCase()] : [];
    const found = new Map();
    for (const name of names) {
      const files = talks.filter(({ path }) => path.toLowerCase().split('/').at(-2) === folder && nameOf(path).toLowerCase() === name), best = files.find(({ path }) => !/\.txt$/i.test(path)) ?? files[0];
      const lines = best && once(read, `${kind} ${best.path}`, async () => table(kind, linesIn(await bytesOf(best.handle), best.path)), ready);
      lines?.forEach((text, id) => found.set(id, text));
    }
    return found;
  }

  async function settled() {
    if (!waiting.size) return false;
    await Promise.all(waiting);
    return true;
  }

  return { setFiles, settled, list, find, nameOf, startersOf, open, linesOf };
})();
