const SceneWorld = (() => {
  const RECORD = 258;
  const latin = new TextDecoder('windows-1252');
  const ROOM = /(?:^|[\\/])([^\\/]+)[\\/]\1(\d\d)\.car$/i;
  let dialogue = new Map(), scripts = [], scriptPaths = [], locations = [], questions = [], rooms = new Map(), inventories = new Map();

  const fileName = path => path.split(/[\\/]/).pop().replace(/\.[^.]+$/, '');
  const contains = (text, part) => text.toLowerCase().includes(part.toLowerCase());

  function kindOf(path) {
    if (/\.loc$/i.test(path)) return 'location';
    if (/(^|\/)dialogue\/.*\.(sbt|cat|rat|txt)$/i.test(path)) return 'dialogue';
    if (/(^|\/)scripts\/.*\.(sbt|cat|rat|txt)$/i.test(path)) return 'script';
    if (/(^|\/)elements\/text\/interface\.(sbt|cat|rat|txt)$/i.test(path)) return 'question';
    return null;
  }

  function linesOf(bytes, encoded) {
    if (!encoded) return latin.decode(bytes).split(/\r?\n/);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), lines = [];
    let at = 2;
    for (let i = 0; i < view.getUint16(0, true); i++) {
      const size = view.getUint16(at, true);
      lines.push(latin.decode(bytes.subarray(at + 2, at + 2 + size).map(b => b ^ 0x30)).replace(/[\r\n]+$/, ''));
      at += 2 + size;
    }
    return lines;
  }

  const numberOf = word => /^[a-z]/i.test(word) ? word.toUpperCase().charCodeAt(0) - 65 : (parseInt(word, 10) || 0) + 25;
  const wordOf = number => number < 26 ? String.fromCharCode(97 + number) : String(number - 25);

  function conversationsOf(lines) {
    const found = new Map();
    for (const line of lines.slice(1)) {
      if (line.length < 20) break;
      const [, conversation, thread, nest, speaker, text] = line.split(/\t+/);
      if (!conversation) continue;
      const key = numberOf(conversation);
      if (!found.has(key)) found.set(key, []);
      found.get(key).push({ thread, nest, speaker: speaker ?? '', text: (text ?? '').replace(/^"|"$/g, '') });
    }
    return found;
  }

  function parseLocation(bytes) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const count = bytes.length > 1 ? view.getUint16(0, true) : 0;
    if (bytes.length < 2 + count * RECORD) throw new Error('This location file is damaged or uses another format.');
    const scenes = Array.from({ length: count }, (_, i) => {
      const at = 2 + i * RECORD, name = bytes.slice(at + 2, at + RECORD), end = name.indexOf(0);
      return { start: view.getUint16(at, true), path: latin.decode(name.subarray(0, end < 0 ? name.length : end)), name };
    });
    return { scenes, tail: bytes.slice(2 + count * RECORD) };
  }

  function nameBytes(scene) {
    const end = scene.name?.indexOf(0) ?? -1;
    if (end >= 0 && latin.decode(scene.name.subarray(0, end)) === scene.path) return scene.name;
    if (scene.path.length > 255 || /[^\x20-\x7e]/.test(scene.path)) throw new Error(`This path cannot be stored in a location: ${scene.path}`);
    const bytes = new Uint8Array(256);
    bytes.set(new TextEncoder().encode(scene.path));
    return bytes;
  }

  function buildLocation({ scenes, tail }) {
    const bytes = new Uint8Array(2 + scenes.length * RECORD + tail.length), view = new DataView(bytes.buffer);
    view.setUint16(0, scenes.length, true);
    scenes.forEach((scene, i) => {
      view.setUint16(2 + i * RECORD, scene.start, true);
      bytes.set(nameBytes(scene), 4 + i * RECORD);
    });
    bytes.set(tail, 2 + scenes.length * RECORD);
    return bytes;
  }

  const readBytes = async handle => new Uint8Array(await (await handle.getFile()).arrayBuffer());

  async function setFiles(files) {
    const talk = new Map(), places = [], asked = new Map();
    await Promise.all(files.filter(({ kind }) => kind !== 'script').map(async file => {
      const name = fileName(file.path);
      try {
        const bytes = await readBytes(file.handle);
        if (file.kind === 'location') return places.push({ ...file, name, ...parseLocation(bytes) });
        const encoded = /\.(sbt|cat|rat)$/i.test(file.path);
        if (file.kind === 'question') {
          for (const line of linesOf(bytes, encoded)) {
            const [key, text] = line.split(line.includes('\t') ? /\t+/ : /\s*=\s*/);
            if (key && text) asked.set(key, text);
          }
          return;
        }
        if (encoded || !talk.has(name.toLowerCase())) talk.set(name.toLowerCase(), { name, conversations: conversationsOf(linesOf(bytes, encoded)) });
      } catch (error) {
        if (file.kind === 'location') places.push({ ...file, name, scenes: [], tail: new Uint8Array(), error: error.message });
      }
    }));
    dialogue = talk;
    questions = [...asked].sort(([a], [b]) => a.localeCompare(b));
    locations = places.sort((a, b) => a.name.localeCompare(b.name));
    scriptPaths = files.filter(({ kind }) => kind === 'script').map(({ path }) => path);
    scripts = [...new Set(files.filter(({ kind }) => kind === 'script').map(({ path }) => fileName(path)))].sort();
  }

  const sceneName = scene => fileName(scene.elements.find(({ tag }) => tag === 'SCEN')?.path ?? '');
  const diskName = scene => fileName(scene.source || sceneName(scene));
  const talkName = (file, scene) => scene?.game === 'car' ? diskName(scene).slice(0, -2) : file ? fileName(file) : scene ? diskName(scene) : '';
  const talkFile = (file, scene) => dialogue.get(talkName(file, scene).toLowerCase()) ?? null;
  const conversation = (file, word, scene) => talkFile(file, scene)?.conversations.get(numberOf(word)) ?? null;
  const conversations = (file, scene) => Array.from(talkFile(file, scene)?.conversations ?? [], ([number, lines]) => ({ word: wordOf(number), lines })).sort((a, b) => numberOf(a.word) - numberOf(b.word));

  function roomOf(path) {
    const match = path.match(ROOM);
    return match && { name: match[1], number: Number(match[2]) };
  }

  function setScenes(paths) {
    rooms = new Map();
    for (const found of paths.map(roomOf).filter(Boolean)) {
      const key = found.name.toLowerCase();
      if (!rooms.has(key)) rooms.set(key, { name: found.name, numbers: new Set() });
      rooms.get(key).numbers.add(found.number);
    }
  }

  const roomFile = (name, number) => name + String(number).padStart(2, '0');
  const hasRoom = (name, number) => Boolean(rooms.get(name.toLowerCase())?.numbers.has(number));

  function lastRoom(name) {
    let number = 0;
    while (hasRoom(name, number + 1)) number++;
    return number;
  }

  function roomIn(name, target) {
    for (let number = 1; number < 100; number++) {
      const file = roomFile(name, number);
      if (contains(`scenes\\${name}\\${file}.car`, target)) return file;
    }
    return null;
  }

  const fullName = path => path.split(/[\\/]/).pop().toLowerCase();
  const placesOf = scene => locations.filter(place => place.scenes.some(({ path }) => fullName(path) === `${diskName(scene)}.${scene.game}`.toLowerCase()));
  const chapterOf = name => Number(name.match(/chapter([1-9])/i)?.[1] ?? 0);
  const insideGame = path => path.replace(/^.*?(?=(?:^|[\\/])(?:scenes|elements)[\\/])/i, '');
  const isInventory = path => contains(insideGame(path), 'nventory') && !/\.sb5$/i.test(path);
  // The games keep saved games in a folder of their own, with the same extension as scenes.
  const isSavedGame = path => /(^|\/)(saved|users)\/(last|quick|slot\d+)\.\w+$|(^|\/)users\.sb3$/i.test(path);
  const SHARED = /(^|[\\/])interface[\\/]inventory[\\/]inventory\.sb5$/i;
  const isInventoryScene = scene => ['sb4', 'brt'].includes(scene.game) ? isInventory(scene.source || sceneName(scene)) : scene.game === 'sb5' && SHARED.test(scene.source || scene.elements.find(({ tag }) => tag === 'SCEN')?.path || '');

  async function setInventories(scenes) {
    const found = new Map();
    await Promise.all(scenes.filter(({ path }) => isInventory(path) || SHARED.test(path)).map(async ({ path, handle }) => {
      try {
        const scene = SceneFormat.parse(await readBytes(handle), path);
        found.set(SHARED.test(path) ? 'sb5' : fullName(path), scene.elements.filter(({ tag }) => tag === 'INVI').map(({ file }) => file));
      } catch {
        found.delete(SHARED.test(path) ? 'sb5' : fullName(path));
      }
    }));
    inventories = found;
  }

  function carried(scene) {
    if (scene.game === 'sb5') return inventories.has('sb5') ? [{ name: 'inventory', files: inventories.get('sb5') }] : null;
    const names = placesOf(scene).map(place => place.scenes.find(({ path }) => isInventory(path))).map(found => found && fullName(found.path));
    return names.length && names.every(name => inventories.has(name)) ? names.map(name => ({ name: fileName(name), files: inventories.get(name) })) : null;
  }

  const targetIn = (place, name) => place.scenes.find(({ path }) => !isInventory(path) && contains(path, name));

  return {
    setFiles, setScenes, setInventories, carried, isInventoryScene, diskName, roomOf, roomFile, lastRoom, roomIn, kindOf, fileName, contains, parseLocation, buildLocation, talkFile, conversation, conversations, placesOf, chapterOf, isInventory, isSavedGame, targetIn, sceneName, talkName,
    dialogueNames: () => Array.from(dialogue.values(), ({ name }) => name).sort(),
    scriptNames: () => scripts,
    scriptPath: name => scriptPaths.find(path => fileName(path).toLowerCase() === name.toLowerCase()) ?? null,
    roomNames: () => Array.from(rooms.values(), ({ name }) => name).sort(),
    questions: () => questions,
    inventoryItems: game => [...inventories].filter(([name]) => name === 'sb5' ? game === 'sb5' : name.endsWith(`.${game}`)).flatMap(([, files]) => files),
    locations: () => locations
  };
})();
