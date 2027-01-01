// Installs mods in the folder of a game and takes them out again. It works with folder handles and does not touch the DOM.
// Everything is kept in "Mods" in the folder of the game: the mods, the original of every file that a mod replaced (with ".original" behind its
// name, so the editors do not list it), and "installed.json" with what is installed.
const ModInstall = (() => {
  const STATE = `${ModFile.HOME}installed.json`, ORIGINALS = `${ModFile.HOME}Originals/`;
  const lower = text => text.toLowerCase();
  const readBytes = async handle => new Uint8Array(await (await handle.getFile()).arrayBuffer());

  // The folders with a game in them, as { home, game, program, count }, those with the most files first.
  function gamesIn(files) {
    const homes = files.map(({ path }) => ({ path, game: ModFile.gameOf(path) })).filter(({ game }) => game).map(({ path, game }) => ({ home: path.slice(0, path.lastIndexOf('/') + 1), game, program: path }));
    const count = ({ home }) => files.filter(({ path }) => path.startsWith(home)).length;
    // A copy of the program in a folder of the same game is not another game.
    return homes.filter(one => !homes.some(other => other !== one && other.game.id === one.game.id && one.home !== other.home && one.home.startsWith(other.home))).map(one => ({ ...one, count: count(one) })).sort((a, b) => b.count - a.count);
  }

  async function open(folder, home, found) {
    // The files of the game, with their paths in small letters as Windows does not tell them apart.
    const index = new Map(found.filter(({ path }) => path.startsWith(home)).map(({ path, handle }) => [lower(path.slice(home.length)), { path: path.slice(home.length), handle }]));
    const folders = new Map();
    for (const { path } of index.values()) for (let at = path.indexOf('/'); at >= 0; at = path.indexOf('/', at + 1)) folders.set(lower(path.slice(0, at)), path.slice(0, at));
    const get = path => index.get(lower(path));
    let state = { mods: [], files: {}, folders: [] }, mods = [];

    async function folderOf(path, made = null) {
      let dir = folder, at = '';
      for (const part of home.split('/').filter(Boolean)) dir = await dir.getDirectoryHandle(part);
      for (const part of path.split('/').slice(0, -1)) {
        const next = at + part, known = folders.get(lower(next));
        const name = known ? known.split('/').pop() : part, old = await dir.getDirectoryHandle(name).catch(() => null);
        if (!old && made) made.push(next);
        dir = old ?? await dir.getDirectoryHandle(name, { create: Boolean(made) });
        if (!known) folders.set(lower(next), next);
        at = `${next}/`;
      }
      return dir;
    }

    async function write(path, data) {
      const made = [], old = get(path), dir = old ? null : await folderOf(path, made), handle = old?.handle ?? await dir.getFileHandle(path.split('/').pop(), { create: true }), stream = await handle.createWritable();
      await stream.write(data);
      await stream.close();
      index.set(lower(path), { path: old?.path ?? path, handle });
      if (!path.startsWith(ModFile.HOME)) state.folders.push(...made);
      return (await handle.getFile()).lastModified;
    }

    async function remove(path) {
      const old = get(path);
      if (!old) return;
      await (await folderOf(old.path)).removeEntry(old.path.split('/').pop());
      index.delete(lower(path));
    }

    const saveState = () => write(STATE, new TextEncoder().encode(JSON.stringify(state, null, 1)));
    const backupOf = path => `${ORIGINALS}${path}.original`;

    // A mod that is installed, or that the user just chose: { key, file, blob, mod, on }.
    async function load(blob, file = null, on = true) {
      const mod = await ModFile.read(blob);
      return { key: lower(mod.about.id), file, blob, mod, on, problem: '' };
    }

    if (get(STATE)) {
      let saved;
      try {
        saved = JSON.parse(await (await get(STATE).handle.getFile()).text());
      } catch {
        throw new Error(`${home}${STATE} cannot be read, so the installer does not know what is installed.`);
      }
      state = { mods: saved.mods ?? [], files: saved.files ?? {}, folders: saved.folders ?? [] };
      for (const { file, on, name, key } of state.mods) {
        const item = get(ModFile.HOME + file), blob = item && await item.handle.getFile();
        try {
          if (!blob) throw new Error(`${file} is not in the folder Mods any more.`);
          mods.push(await load(blob, file, on));
        } catch (error) {
          // It can still be taken out, because that only needs the originals.
          mods.push({ key, file, blob, on: false, problem: error.message, mod: { about: { id: key, name, author: '', version: '', description: '', game: '' }, files: [], remove: [], programs: [], parts: [], picture: null } });
        }
      }
    }

    // What every file has to become, from the mods in their order. The last one wins.
    function wantedBy(list) {
      const wanted = new Map();
      for (const item of list.filter(({ on }) => on)) {
        for (const entry of item.mod.files) wanted.set(lower(entry.path), { path: entry.path, entry, by: item.mod.about.name, mark: `${entry.crc}:${entry.size}` });
        for (const path of item.mod.remove) wanted.set(lower(path), { path, by: item.mod.about.name, mark: 'removed' });
        // The changes of an OMT file are made in what the mods before this one made of it, or else in the original.
        for (const { path, entry } of item.mod.parts) {
          const before = wanted.get(lower(path)), old = before?.mark === 'removed' ? null : before;
          wanted.set(lower(path), { path: old?.path ?? path, entry: old?.entry, parts: [...old?.parts ?? [], { entry, name: item.mod.about.name }], by: item.mod.about.name, mark: `${old?.mark ?? 'original'}+${entry.crc}:${entry.size}` });
        }
      }
      return wanted;
    }

    // What a mod shares with each mod before it: { name, files, entries }. Different entries in the same OMT file do not get in each other's way.
    function clashesOf(list, { on, mod }) {
      const pathsOf = (...lists) => lists.flat().map(item => lower(item.path ?? item)), entriesOf = ({ parts }) => parts.flatMap(({ path, keys }) => keys.map(key => `${lower(path)} ${key}`));
      const own = new Set(pathsOf(mod.files, mod.remove)), entries = new Set(entriesOf(mod)), at = list.findIndex(item => item.mod === mod);
      return on ? list.slice(0, at).filter(item => item.on).map(({ mod: other }) => ({
        name: other.about.name, files: pathsOf(other.files, other.remove, other.parts).filter(path => own.has(path)).length, entries: entriesOf(other).filter(key => entries.has(key)).length
      })).filter(({ files, entries }) => files || entries) : [];
    }

    const baseOf = path => get(backupOf(path)) ?? get(path);

    // Finds out what has to be done. Everything that can go wrong with an EXE does so here, before a file is changed.
    // With "repair" the files that were changed since the installation are made again too.
    async function plan(list, repair = false) {
      const wanted = wantedBy(list), programs = new Map();
      for (const { path, entry, parts } of wanted.values()) if (parts && !entry && !baseOf(path)) throw new Error(`${path} is not in the folder of the game, and "${parts[0].name}" changes it.`);
      for (const { on, mod } of list) if (on) for (const program of mod.programs) programs.set(lower(program.path), [...programs.get(lower(program.path)) ?? [], { ...program, name: mod.about.name }]);
      for (const [key, changes] of programs) {
        const { path } = changes[0], base = baseOf(path);
        if (!base) throw new Error(`${path} is not in the folder of the game, and ${changes.map(({ name }) => `"${name}"`).join(' and ')} changes it.`);
        const bytes = await ModProgram.build(await readBytes(base.handle), changes);
        wanted.set(key, { path, bytes, by: changes.at(-1).name, mark: `${ModFile.crcOf(bytes)}:${bytes.length}` });
      }
      const steps = [], changed = [];
      for (const key of new Set([...Object.keys(state.files), ...wanted.keys()])) {
        const old = state.files[key], next = wanted.get(key), now = get(next?.path ?? old.path);
        const isEdited = Boolean(old?.mark && old.mark !== 'removed' && now) && (await now.handle.getFile()).lastModified !== old.time;
        // A file that is as this mod wants it stays, also when the user edited it since then.
        if (old && next && old.mark === next.mark && Boolean(now) === (next.mark !== 'removed') && !(repair && isEdited)) continue;
        steps.push({ key, old, next, now });
        if (isEdited) changed.push(now.path);
      }
      return { steps, changed };
    }

    async function contentOf({ path, bytes, entry, parts }) {
      if (bytes) return bytes;
      let content = entry ? await entry.read() : await readBytes(baseOf(path).handle);
      for (const { entry, name } of parts ?? []) {
        try {
          content = ModOMT.apply(content, await entry.read());
        } catch (error) {
          throw new Error(`The changes of "${name}" in ${path}: ${error.message}`);
        }
      }
      return content;
    }

    async function apply(list, plan, progress) {
      try {
        await install(list, plan, progress);
      } catch (error) {
        // What was done so far has to be known the next time.
        await saveState().catch(() => {});
        throw error;
      }
    }

    async function install(list, { steps }, progress = () => {}) {
      // The originals come first. When something stops the rest, the same can be done again, because a file without a mark is not finished.
      for (const [i, { key, old, next, now }] of steps.entries()) {
        if (old || !next) continue;
        progress('Keeping the originals', i, steps.length);
        const backup = backupOf(next.path), isKept = Boolean(get(backup));
        if (now && !isKept) await write(backup, await now.handle.getFile());
        state.files[key] = { path: now?.path ?? next.path, isNew: !now && !isKept, mark: '', time: 0 };
      }
      for (const { key, old } of steps) if (old) state.files[key] = { ...old, mark: '' };
      // The mods have to be in the folder before the list names them.
      for (const item of list) if (!item.file) {
        const name = `${item.mod.about.name} ${item.mod.about.version}`.replace(/[\\/:*?"<>|\x00-\x1f]/g, '').trim().replace(/[. ]+$/, '') || 'mod';
        let file = `${name}.awm`;
        for (let i = 2; get(ModFile.HOME + file); i++) file = `${name} (${i}).awm`;
        await write(ModFile.HOME + file, item.blob);
        item.file = file;
      }
      const before = state.mods, keep = new Set(list.map(({ file }) => file)), listed = list.map(({ key, file, on, mod }) => ({ key, file, on, name: mod.about.name }));
      // Mods that are going away stay in the list until their files are gone.
      state.mods = [...listed, ...before.filter(({ file }) => !keep.has(file)).map(item => ({ ...item, on: false }))];
      await saveState();
      for (const [i, { key, next }] of steps.entries()) {
        const item = state.files[key], { path } = item, backup = backupOf(path);
        progress(next ? 'Installing' : 'Putting back', i, steps.length, path);
        if (next) {
          if (next.mark === 'removed') await remove(path);
          else item.time = await write(path, await contentOf(next));
          item.mark = next.mark;
          continue;
        }
        if (item.isNew) await remove(path);
        else {
          const original = get(backup);
          if (!original) throw new Error(`The original of ${path} is not in ${ORIGINALS} any more, so it cannot be put back. Copy this file from the original game.`);
          await write(path, await original.handle.getFile());
          await remove(backup);
        }
        delete state.files[key];
      }
      // Folders that only the mods needed. A folder with something in it stays.
      const left = [];
      for (const path of [...new Set(state.folders)].sort((a, b) => b.length - a.length)) {
        const isGone = await folderOf(path).then(dir => dir.removeEntry(path.split('/').pop())).then(() => true, () => false);
        if (isGone) folders.delete(lower(path));
        else left.push(path);
      }
      state.folders = left;
      for (const { file } of before) if (!keep.has(file)) await remove(ModFile.HOME + file);
      state.mods = listed;
      await saveState();
      mods = list;
    }

    return { load, plan, apply, clashesOf, mods: () => mods, has: path => Boolean(get(path)), count: () => Object.keys(state.files).length, isUnfinished: () => Object.values(state.files).some(({ mark }) => !mark) };
  }

  return { STATE, gamesIn, open };
})();
