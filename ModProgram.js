// Finds out what was changed in the EXE of a game and makes the same changes in the EXE of another player, so no mod has an EXE in it. It does
// not touch the DOM. "settings" are the changes of the editors, such as the colour of a speaker, and those of several mods can be used together.
// What is not one of them, such as the changes of the OPK Editor, is a "patch": the bytes that are different, which needs the same original EXE.
const ModProgram = (() => {
  const OWN = ['.info', '.cmb', '.spk', '.rsrc2'], MAGIC = 0x50455741;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const lower = text => text.toLowerCase();
  const viewOf = bytes => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const equal = (a, b) => a.length === b.length && a.every((byte, i) => byte === b[i]);
  const attempt = make => {
    try {
      return make();
    } catch {
      return null;
    }
  };

  async function hashOf(bytes) {
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), byte => byte.toString(16).padStart(2, '0')).join('');
  }

  // Both scene editors change combinations in their own way.
  const combinerFor = bytes => attempt(() => SceneCombine.gameOf(bytes)) ? SceneCombine : attempt(() => OMTSceneProgram.isKnown(bytes)) ? OMTSceneProgram : null;
  function readCombinations(bytes) {
    const combiner = combinerFor(bytes);
    if (!combiner) return null;
    const { recipes, wrong, start } = combiner.read(bytes);
    return { recipes, wrong, start };
  }
  const writeCombinations = (bytes, { recipes, wrong, start }) => combinerFor(bytes) === SceneCombine ? SceneCombine.write(bytes, recipes) : OMTSceneProgram.write(bytes, { recipes, wrong, start });

  // Everything in an EXE that the editors can change, without the places.
  function read(bytes) {
    const info = InfoProgram.read(bytes), one = field => field?.text ?? null;
    return {
      title: one(info.title), name: one(info.name), registry: one(info.registry), messages: info.messages.map(one), captions: info.captions.map(one), version: info.version, strings: Object.fromEntries(info.strings.map(({ id, text }) => [id, text])),
      icon: info.icon.map(({ width, height, bits, data }) => [width, height, bits, ModFile.crcOf(data)]), speakers: attempt(() => SpeakerProgram.read(bytes)), combinations: readCombinations(bytes)
    };
  }

  const changedKeys = (before, after) => Object.fromEntries([...new Set([...Object.keys(before), ...Object.keys(after)])].filter(key => before[key] !== after[key]).map(key => [key, after[key] ?? '']));

  function speakerChanges(before, after) {
    const old = new Map(before.speakers.map(item => [lower(item.name), item])), names = new Set(after.speakers.map(({ name }) => lower(name)));
    const changes = { set: after.speakers.filter(item => !same(item, old.get(lower(item.name)))), remove: before.speakers.filter(({ name }) => !names.has(lower(name))).map(({ name }) => name) };
    if (before.everyone !== after.everyone) changes.everyone = after.everyone;
    // Another order cannot be told one by one, so then the whole list is used.
    return same(withSpeakers(before, changes), after) ? changes : { all: after };
  }

  function withSpeakers(list, { all, set = [], remove = [], everyone }) {
    if (all) return all;
    const gone = new Set(remove.map(lower));
    let speakers = list.speakers.filter(({ name }) => !gone.has(lower(name)));
    for (const item of set) {
      const at = speakers.findIndex(({ name }) => lower(name) === lower(item.name));
      speakers = at >= 0 ? speakers.with(at, item) : speakers.toSpliced(SpeakerProgram.placeFor(speakers, item.name), 0, item);
    }
    return { ...list, speakers, everyone: everyone === undefined ? list.everyone : everyone };
  }

  function combinationChanges(before, after) {
    const built = ({ recipes }) => recipes.filter(({ added }) => !added), own = ({ recipes }) => recipes.filter(({ added }) => added), old = built(before);
    const changes = { change: Object.fromEntries(built(after).map((recipe, i) => [i, recipe]).filter(([i, recipe]) => !same(recipe, old[i]))), add: own(after).filter(recipe => !own(before).some(other => same(other, recipe))) };
    for (const key of ['wrong', 'start']) if (before[key] !== after[key]) changes[key] = after[key];
    return changes;
  }

  function withCombinations(list, { change = {}, add = [], wrong, start }) {
    const recipes = list.recipes.map((recipe, i) => recipe.added ? recipe : change[i] ?? recipe);
    for (const recipe of add) if (!recipes.some(other => same(other, recipe))) recipes.push({ ...recipe, added: true });
    return { recipes, wrong: wrong ?? list.wrong, start: start ?? list.start };
  }

  function settingsFrom(before, after, changed) {
    const settings = {};
    for (const key of ['title', 'name', 'registry']) if (before[key] !== after[key] && after[key] !== null) settings[key] = after[key];
    for (const key of ['messages', 'captions', 'version', 'strings']) {
      const found = changedKeys(before[key], after[key]);
      if (Object.keys(found).length) settings[key] = found;
    }
    if (!same(before.icon, after.icon)) settings.icon = InfoProgram.writeICO(InfoProgram.read(changed).icon);
    if (before.speakers && after.speakers && !same(before.speakers, after.speakers)) settings.speakers = speakerChanges(before.speakers, after.speakers);
    if (before.combinations && after.combinations && !same(before.combinations, after.combinations)) settings.combinations = combinationChanges(before.combinations, after.combinations);
    return settings;
  }

  // Makes the changes in an EXE. What is already so stays as it is.
  function apply(source, settings) {
    let bytes = source;
    const setText = (find, text) => {
      const field = find(InfoProgram.read(bytes));
      if (!field) throw new Error('This version of the EXE does not have a text that the mod changes.');
      if (field.text !== text) bytes = InfoProgram.writeText(bytes, field.places, String(text));
    };
    for (const key of ['title', 'name', 'registry']) if (key in settings) setText(info => info[key], settings[key]);
    for (const key of ['messages', 'captions']) for (const [i, text] of Object.entries(settings[key] ?? {})) setText(info => info[key][i], text);
    if (settings.version) bytes = InfoProgram.writeVersion(bytes, settings.version);
    for (const [id, text] of Object.entries(settings.strings ?? {})) bytes = InfoProgram.writeString(bytes, Number(id), text);
    if (settings.icon) bytes = InfoProgram.writeIcon(bytes, InfoProgram.readICO(settings.icon));
    if (settings.speakers) {
      const list = SpeakerProgram.read(bytes);
      if (!list) throw new Error('This version of the EXE has no list of speakers that the installer knows.');
      const next = withSpeakers(list, settings.speakers);
      if (!same(list, next)) bytes = SpeakerProgram.write(bytes, next);
    }
    if (settings.combinations) {
      const list = readCombinations(bytes);
      if (!list) throw new Error('This version of the EXE has no item combinations that the installer knows.');
      const next = withCombinations(list, settings.combinations);
      if (!same(list, next)) bytes = writeCombinations(bytes, next);
    }
    return bytes;
  }

  // Whether something was changed that the settings do not explain: "made" is the original with the settings. Pictures and texts that Windows
  // reads are compared by "read", because their places move when one gets longer.
  function hasMore(clean, changed, made) {
    const head = InfoProgram.headers(clean), known = new Set(head.sections.map(({ name }) => name));
    if (InfoProgram.headers(changed).sections.some(({ name }) => !known.has(name) && !OWN.includes(name)) || !same(read(made), read(changed))) return true;
    return head.sections.some(({ name, start, raw }) => {
      if (name === '.rsrc') return false;
      for (let i = start; i < start + raw; i++) if (changed[i] !== clean[i] && made[i] === clean[i]) return true;
      return false;
    });
  }

  // The patch: a mark, the length of the new EXE, and then the place, the length and the bytes of every difference.
  function makePatch(clean, changed) {
    const runs = [];
    let total = 8, different = 0;
    for (let i = 0; i < changed.length; i++) {
      if (i < clean.length && changed[i] === clean[i]) continue;
      let end = i + 1;
      // A few equal bytes in between take less room than a new run.
      for (let k = end; k < changed.length && k - end < 8; k++) if (k >= clean.length || changed[k] !== clean[k]) end = k + 1;
      runs.push([i, end]);
      total += 8 + end - i;
      if (i < clean.length) different += Math.min(end, clean.length) - i;
      i = end - 1;
    }
    const patch = new Uint8Array(total), view = viewOf(patch);
    view.setUint32(0, MAGIC, true);
    view.setUint32(4, changed.length, true);
    let at = 8;
    for (const [start, end] of runs) {
      view.setUint32(at, start, true);
      view.setUint32(at + 4, end - start, true);
      patch.set(changed.subarray(start, end), at + 8);
      at += 8 + end - start;
    }
    return { patch, different };
  }

  function usePatch(clean, patch) {
    const view = viewOf(patch), size = patch.length >= 8 && view.getUint32(0, true) === MAGIC ? view.getUint32(4, true) : 0;
    if (!size || size > clean.length + patch.length) throw new Error('The changes of the EXE in this mod are damaged.');
    const bytes = new Uint8Array(size);
    bytes.set(clean.subarray(0, size));
    for (let at = 8; at < patch.length;) {
      const start = at + 8 <= patch.length ? view.getUint32(at, true) : size, length = start < size ? view.getUint32(at + 4, true) : 0;
      if (!length || at + 8 + length > patch.length || start + length > size) throw new Error('The changes of the EXE in this mod are damaged.');
      bytes.set(patch.subarray(at + 8, at + 8 + length), start);
      at += 8 + length;
    }
    return bytes;
  }

  // What was changed in an EXE: { original, settings, patch }, or null when nothing was.
  async function compare(clean, changed) {
    if (equal(clean, changed)) return null;
    const settings = settingsFrom(read(clean), read(changed), changed), made = attempt(() => apply(clean, settings)), original = await hashOf(clean);
    if (made && !hasMore(clean, changed, made)) return Object.keys(settings).length ? { original, settings, patch: null } : null;
    const { patch, different } = makePatch(clean, changed);
    // Another version of the game is different everywhere, and the patch would be most of the program.
    if (different > clean.length / 5) throw new Error('This EXE was not made from the original EXE. It is probably from another version of the game.');
    return { original, settings, patch };
  }

  // Makes the changes of several mods, each { name, settings, patch, original }, in an original EXE. Only one of them can have a patch.
  async function build(clean, mods) {
    const patched = mods.filter(({ patch }) => patch);
    let bytes = clean;
    if (patched.length > 1) throw new Error(`"${patched[0].name}" and "${patched[1].name}" both change the program itself, so they cannot be used together. Turn one of them off.`);
    for (const { name, patch, original } of patched) {
      if (await hashOf(clean) !== original) throw new Error(`"${name}" needs the original EXE of the version of the game that it was made for, and yours is another one.`);
      bytes = usePatch(clean, patch);
    }
    for (const { name, settings } of mods) {
      try {
        bytes = apply(bytes, settings);
      } catch (error) {
        throw new Error(`The changes of "${name}" in the EXE: ${error.message}`);
      }
    }
    return bytes;
  }

  // What the changes are, in words.
  function describe({ settings, patch }) {
    const list = [], { speakers, combinations } = settings, short = text => text.length > 60 ? `${text.slice(0, 60)}...` : text, count = (number, one, more) => `${number} ${number === 1 ? one : more}`;
    if (settings.title) list.push(`The title is "${short(String(settings.title))}"`);
    if (settings.icon) list.push('Another icon');
    if (settings.name || settings.registry) list.push('Another name for Windows');
    const texts = ['messages', 'captions', 'strings'].reduce((sum, key) => sum + Object.keys(settings[key] ?? {}).length, 0);
    if (texts) list.push(count(texts, 'changed message', 'changed messages'));
    if (settings.version) list.push('Version details');
    if (speakers) list.push(speakers.all ? 'Another list of speakers' : [speakers.set?.length ? `Speakers: ${short(speakers.set.map(({ name }) => name).join(', '))}` : '', speakers.remove?.length ? `speakers removed: ${short(speakers.remove.join(', '))}` : ''].filter(Boolean).join('; ') || 'Colour of the other speakers');
    if (combinations) {
      const changed = Object.keys(combinations.change ?? {}).length, added = combinations.add?.length ?? 0;
      if (changed) list.push(count(changed, 'changed item combination', 'changed item combinations'));
      if (added) list.push(count(added, 'new item combination', 'new item combinations'));
      if (combinations.start) list.push(`The game starts in ${combinations.start}`);
      if (combinations.wrong) list.push('Another comment for items that do not fit together');
    }
    if (patch) list.push('Changes of the program itself, which need the same version of the game');
    return list;
  }

  return { hashOf, compare, apply, build, describe, makePatch, usePatch };
})();
