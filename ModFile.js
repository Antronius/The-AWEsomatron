// Reads and writes mods: ".awm" files, which are ordinary ZIP files with another name. It does not touch the DOM.
// A mod has "mod.json" with its details, "files/" with the new and changed files at their paths in the folder of the game, a picture, in
// "program/" what the changes of an EXE need, and in "omt/" the changes of OMT files. ModProgram makes those of an EXE, because a mod never has
// an EXE in it, and ModOMT those of OMT files. Only mods with the last have format 2, so older installers still read the others.
const ModFile = (() => {
  const FORMAT = 2, INFO = 'mod.json', FILES = 'files/', HOME = 'Mods/', MOST = 0xffffffff;
  const GAMES = {
    'sb4.exe': ['sb4', 'The SpongeBob SquarePants Movie'], 'sb_lcp.exe': ['sb5', 'Lights, Camera, Pants!'], 'cars.exe': ['car', 'Cars'], 'bratz.exe': ['brt', 'Bratz: Rock Angelz'], 'sb2.exe': ['scn', 'Employee of the Month'],
    'scooby.exe': ['stoo', 'Scooby-Doo 2'], 'sb3.exe': ['scn3', 'Battle for Bikini Bottom'], 'sb6.exe': ['nn', 'Nighty Nightmare'], 'avatar.exe': ['av', 'Avatar: The Last Airbender'], 'spongebob.exe': ['opk', 'Operation Krabby Patty']
  };
  // Programs and what Windows starts like one. They are never put in a mod, and a mod that has them is not installed.
  const PROGRAM = /\.(exe|dll|com|bat|cmd|scr|pif|cpl|msi|msp|lnk|url|reg|vbs|vbe|js|jse|wsf|wsh|hta|ps1|jar|asi|ocx|sys|drv|m3d|inf)$/i;
  // What belongs to one player or is left over from an editor.
  const PERSONAL = /(^|\/)(saved?|users|mods)\/|(^|\/)(users?\d*\.(sb3|too|dat)|options\.dat|thumbs\.db|desktop\.ini|uninst\.isu)$|\.(bak|awm|original|tmp|crswap|log)$/i;
  const utf8 = new TextEncoder(), fromUTF8 = new TextDecoder();

  const gameOf = path => {
    const found = GAMES[path.split('/').pop().toLowerCase()];
    return found ? { id: found[0], title: found[1] } : null;
  };
  const titleOf = id => Object.values(GAMES).find(([game]) => game === id)?.[1] ?? id;

  // Why a path cannot be in a mod, or nothing. Mods come from other people, so this also keeps them inside the folder of the game.
  function problemWith(path) {
    if (typeof path !== 'string' || !path || path.length > 240) return 'The path is empty or too long.';
    const parts = path.split('/');
    if (parts.some(part => !part || /^\.+$/.test(part) || /[. ]$/.test(part) || /[\\:*?"<>|\x00-\x1f]/.test(part) || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(part))) return 'Windows does not allow this path.';
    if (PROGRAM.test(path)) return 'Programs are not allowed in mods.';
    if (PERSONAL.test(path)) return 'Saved games and backups are not allowed in mods.';
    return '';
  }

  // ZIP files

  const TABLE = Uint32Array.from({ length: 256 }, (_, i) => {
    for (let k = 0; k < 8; k++) i = i & 1 ? i >>> 1 ^ 0xedb88320 : i >>> 1;
    return i;
  });
  function crcOf(bytes) {
    let crc = -1;
    for (let i = 0; i < bytes.length; i++) crc = crc >>> 8 ^ TABLE[(crc ^ bytes[i]) & 255];
    return (crc ^ -1) >>> 0;
  }

  const through = (bytes, stream) => new Response(new Blob([bytes]).stream().pipeThrough(stream));
  const deflate = async bytes => new Uint8Array(await through(bytes, new CompressionStream('deflate-raw')).arrayBuffer());

  // Stops when there is more than the file says, so a small mod cannot fill the memory.
  async function inflate(bytes, size) {
    const reader = through(bytes, new DecompressionStream('deflate-raw')).body.getReader(), made = new Uint8Array(size);
    let at = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (at + value.length > size) {
        await reader.cancel();
        throw new Error('The mod is damaged.');
      }
      made.set(value, at);
      at += value.length;
    }
    if (at !== size) throw new Error('The mod is damaged.');
    return made;
  }

  function record(size, values) {
    const bytes = new Uint8Array(size), view = new DataView(bytes.buffer);
    for (const [at, length, value] of values) length === 2 ? view.setUint16(at, value, true) : view.setUint32(at, value, true);
    return bytes;
  }

  // "sink" gets the parts of the file one after another, so a large mod never has to be in the memory at once.
  function zipWriter(sink, date = new Date()) {
    const entries = [], time = date.getHours() << 11 | date.getMinutes() << 5 | date.getSeconds() >> 1, day = Math.max(0, date.getFullYear() - 1980) << 9 | date.getMonth() + 1 << 5 | date.getDate();
    let at = 0;
    const put = async bytes => {
      await sink(bytes);
      at += bytes.length;
    };
    return {
      async add(path, bytes) {
        const name = utf8.encode(path), packed = await deflate(bytes), isPacked = packed.length < bytes.length, data = isPacked ? packed : bytes, crc = crcOf(bytes);
        if (at + data.length > MOST - 0x2000000 || entries.length >= 65000) throw new Error('A mod cannot be larger than 4 GB or have more than 65000 files.');
        const about = [[0, 2, 20], [2, 2, 0x800], [4, 2, isPacked ? 8 : 0], [6, 2, time], [8, 2, day], [10, 4, crc], [14, 4, data.length], [18, 4, bytes.length], [22, 2, name.length]], shift = (by, list) => list.map(([place, length, value]) => [place + by, length, value]);
        entries.push([record(46, [[0, 4, 0x02014b50], [4, 2, 20], ...shift(6, about), [42, 4, at]]), name]);
        await put(record(30, [[0, 4, 0x04034b50], ...shift(4, about)]));
        await put(name);
        await put(data);
        return crc;
      },
      async finish() {
        const start = at;
        for (const entry of entries) for (const part of entry) await put(part);
        await put(record(22, [[0, 4, 0x06054b50], [8, 2, entries.length], [10, 2, entries.length], [12, 4, at - start], [16, 4, start]]));
        return at;
      }
    };
  }

  const slice = async (blob, start, end) => new Uint8Array(await blob.slice(start, end).arrayBuffer());

  // Gives the entries of a ZIP file with this "blob". Only the list at the end is read at first.
  async function readZIP(blob) {
    const from = Math.max(0, blob.size - 65557), tail = await slice(blob, from, blob.size), view = new DataView(tail.buffer);
    let end = tail.length - 22;
    while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
    if (end < 0) throw new Error('This is not a mod, or it is cut off.');
    const count = view.getUint16(end + 10, true), size = view.getUint32(end + 12, true), start = view.getUint32(end + 16, true);
    if (count === 65535 || start === MOST || start + size > blob.size) throw new Error('This mod is damaged, or its ZIP file is of a kind that is not supported.');
    const list = await slice(blob, start, start + size), about = new DataView(list.buffer), entries = new Map();
    for (let i = 0, at = 0; i < count; i++) {
      if (at + 46 > list.length || about.getUint32(at, true) !== 0x02014b50) throw new Error('This mod is damaged.');
      const [flags, method] = [8, 10].map(place => about.getUint16(at + place, true)), [crc, packed, length] = [16, 20, 24].map(place => about.getUint32(at + place, true)), [name, extra, note] = [28, 30, 32].map(place => about.getUint16(at + place, true)), place = about.getUint32(at + 42, true);
      const path = fromUTF8.decode(list.subarray(at + 46, at + 46 + name)).replaceAll('\\', '/');
      if (!path.endsWith('/')) entries.set(path, { path, size: length, crc, read: async () => {
        if (flags & 1 || ![0, 8].includes(method)) throw new Error('This ZIP file is of a kind that is not supported.');
        const head = new DataView((await slice(blob, place, place + 30)).buffer);
        if (head.byteLength < 30 || head.getUint32(0, true) !== 0x04034b50) throw new Error('This mod is damaged.');
        const begin = place + 30 + head.getUint16(26, true) + head.getUint16(28, true), data = await slice(blob, begin, begin + packed), bytes = method ? await inflate(data, length) : data;
        if (bytes.length !== length || crcOf(bytes) !== crc) throw new Error(`${path} in the mod is damaged.`);
        return bytes;
      } });
      at += 46 + name + extra + note;
    }
    return entries;
  }

  // Mods

  const README = ({ name, game }) => `${name}\r\n\r\nThis is a mod for ${titleOf(game)}. Open it with the mod installer of the AWEsomatron.\r\n`;

  // "about" has the name, author, version, description, game and id. "files" are { path, read } and "remove" are paths. "programs" are
  // { path, original, settings, patch } from ModProgram.
  async function write(sink, { about, picture, files, remove = [], programs = [], parts = [] }, progress = () => {}) {
    const zip = zipWriter(sink), info = { format: parts.length ? 2 : 1, ...about, made: new Date().toISOString(), picture: picture ? picture.name : null, remove, programs: [] };
    const extra = [];
    programs.forEach(({ path, original, settings, patch }, i) => {
      const { icon, ...rest } = settings, item = { path, original, settings: rest };
      if (icon) {
        item.icon = `program/${i}.ico`;
        extra.push([item.icon, icon]);
      }
      if (patch) {
        item.patch = `program/${i}.bin`;
        extra.push([item.patch, patch]);
      }
      info.programs.push(item);
    });
    if (parts.length) info.omts = parts.map(({ path, part, ...rest }, i) => {
      extra.push([`omt/${i}.bin`, part]);
      return { ...rest, path, part: `omt/${i}.bin` };
    });
    await zip.add(INFO, utf8.encode(JSON.stringify(info, null, 2)));
    await zip.add('readme.txt', utf8.encode(README(about)));
    if (picture) await zip.add(picture.name, picture.bytes);
    for (const [path, bytes] of extra) await zip.add(path, bytes);
    for (const [i, { path, read }] of files.entries()) {
      progress(i, files.length, path);
      const problem = problemWith(path);
      if (problem) throw new Error(`${path}: ${problem}`);
      await zip.add(FILES + path, await read());
    }
    return zip.finish();
  }

  const text = (value, most) => typeof value === 'string' ? value.slice(0, most) : '';

  // Gives { about, files, remove, programs, parts, picture }. "parts" are the changes of OMT files, with "keys" for the entries they replace. Everything in it was made by somebody else, so it is checked.
  async function read(blob) {
    const entries = await readZIP(blob), infoPath = [...entries.keys()].filter(path => path === INFO || path.endsWith(`/${INFO}`)).sort((a, b) => a.length - b.length)[0];
    if (infoPath === undefined) throw new Error('This ZIP file is not a mod made with the mod packer.');
    // Somebody may have packed the mod again with a folder around it.
    const home = infoPath.slice(0, -INFO.length);
    let info;
    try {
      info = JSON.parse(fromUTF8.decode(await entries.get(infoPath).read()));
    } catch {
      throw new Error('The details of this mod cannot be read.');
    }
    if (!Number.isInteger(info?.format)) throw new Error('The details of this mod cannot be read.');
    if (info.format > FORMAT) throw new Error('This mod was made with a newer version of the AWEsomatron. Get the newest one to install it.');
    const about = { id: text(info.id, 80), name: text(info.name, 80) || 'Mod without a name', author: text(info.author, 80), version: text(info.version, 30), description: text(info.description, 4000), game: text(info.game, 10), made: text(info.made, 40) };
    about.id ||= `${about.name}-${about.author}`.toLowerCase();
    const files = [...entries.values()].filter(({ path }) => path.startsWith(home + FILES)).map(entry => ({ ...entry, path: entry.path.slice(home.length + FILES.length) })), remove = Array.isArray(info.remove) ? info.remove : [];
    const count = value => Number.isInteger(value) && value > 0 ? value : 0;
    const parts = (Array.isArray(info.omts) ? info.omts : []).map(({ path, part, keys, changed, added, removed }) => {
      const entry = entries.get(home + part);
      if (!entry || !/\.omt$/i.test(path)) throw new Error('A part of this mod is missing.');
      return { path, entry, keys: Array.isArray(keys) ? keys.map(String) : [], changed: count(changed), added: count(added), removed: count(removed) };
    });
    for (const path of [...files, ...parts].map(({ path }) => path).concat(remove)) {
      const problem = problemWith(path);
      if (problem) throw new Error(`This mod cannot be installed. ${path}: ${problem}`);
    }
    if (new Set([...files, ...parts].map(({ path }) => path.toLowerCase())).size !== files.length + parts.length) throw new Error('This mod has a file twice.');
    const extra = async path => {
      const entry = path && entries.get(home + path);
      if (path && !entry) throw new Error('A part of this mod is missing.');
      return entry ? entry.read() : null;
    };
    const programs = [];
    for (const { path, original, settings, icon, patch } of Array.isArray(info.programs) ? info.programs : []) {
      // Only a program of the games can be changed, and only next to where the mod says.
      if (typeof path !== 'string' || !gameOf(path) || problemWith(`${path}.x`) || !settings || typeof settings !== 'object') throw new Error('This mod changes a program that the installer does not know.');
      const pixels = await extra(icon);
      programs.push({ path, original: text(original, 64), settings: { ...settings, ...pixels ? { icon: pixels } : {} }, patch: await extra(patch) });
    }
    const picture = info.picture && /\.(png|jpe?g|gif|webp|bmp)$/i.test(info.picture) ? entries.get(home + info.picture) : null;
    return { about, files, remove, programs, parts, picture: picture ?? null };
  }

  return { GAMES, HOME, gameOf, titleOf, problemWith, isProgram: path => PROGRAM.test(path), isPersonal: path => PERSONAL.test(path), crcOf, write, read, readZIP, zipWriter };
})();
