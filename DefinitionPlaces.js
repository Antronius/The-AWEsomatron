// Finds where a definition is used, and gives its values to the objects that are already in the levels.
const DefinitionPlaces = (() => {
  const $ = id => document.getElementById(id), OWN = ['BASEID', 'TAG', 'DEF_FILE', 'POSITION', 'ROTATION', 'SCALE', 'LAYER'];
  const decoder = new TextDecoder('windows-1252');
  let host = null, turn = 0, found = [];

  const levels = () => host.all().filter(({ path }) => LevelFormat.isLevel(path) && sameGame(path));
  const sameGame = path => ScriptNighty.rootOf(path).toLowerCase() === ScriptNighty.rootOf(host.path()).toLowerCase();
  const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

  async function used() {
    const mine = ++turn, name = LevelWorld.baseName(host.path()), short = name.replace(/\.def$/i, ''), results = [], broken = [];
    // Commands for items leave out the .def.
    const named = new RegExp(`(^|[\\s\\\\/])${short.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}${/^i_/i.test(name) ? '(\\.def)?' : '\\.def'}(?=$|\\s)`, 'i');
    $('usedTitle').textContent = `Where ${name} is used`;
    $('usedResult').textContent = 'Searching...';
    $('usedList').replaceChildren();
    if (!$('usedDialog').open) $('usedDialog').showModal();
    const link = (page, path, query = '') => () => window.open(`${page}.html${query}${GameFolder.linkTo(path)}`);
    for (const item of host.all().filter(({ path }) => sameGame(path) && (LevelFormat.isLevel(path) || ScriptNighty.isScript(path) || DefinitionFormat.isDefinition(path)))) {
      try {
        const bytes = await LevelWorld.readBytes(item.handle);
        if (mine !== turn) return;
        if (LevelFormat.isLevel(item.path)) {
          const objects = LevelFormat.parse(bytes).objects, placed = objects.filter(object => LevelWorld.baseName(object.get('DEF_FILE') ?? '').toUpperCase() === name.toUpperCase()).length;
          const others = objects.filter(object => object.props.some(([key, value]) => key.toUpperCase() !== 'DEF_FILE' && named.test(value))).length;
          if (placed || others) results.push({ path: item.path, text: [placed && plural(placed, 'placed object'), others && `named by ${plural(others, 'object')}`].filter(Boolean).join(', '), open: link('LevelEditor', item.path, `?find=${encodeURIComponent(name)}`) });
          continue;
        }
        if (item.path === host.path()) continue;
        const lines = decoder.decode(bytes).split(/\r?\n/), at = lines.findIndex(line => !/^\s*[*/]/.test(line) && named.test(line.replace('=', ' ')));
        if (at >= 0) results.push({ path: item.path, text: `Line ${at + 1}: ${lines[at].trim()}`, open: link(ScriptNighty.isScript(item.path) ? 'ScriptEditor' : 'DefinitionEditor', item.path) });
      } catch {
        broken.push(item.path);
      }
    }
    if (mine !== turn) return;
    $('usedResult').textContent = `${results.length ? `Used in ${plural(results.length, 'file')}. Click one to open it.` : 'Nothing in the mod folder uses it. The game itself can still do that.'}${broken.length ? ` These files could not be read: ${broken.join(', ')}` : ''}`;
    $('usedList').replaceChildren(...results.map(({ path, text, open }) => {
      const button = Object.assign(document.createElement('button'), { type: 'button', textContent: path, onclick: open });
      button.append(Object.assign(document.createElement('small'), { textContent: text }));
      return button;
    }));
  }

  // The objects of every level that were made from the definition and say something else: { item, time, level, places }.
  async function collect() {
    const name = LevelWorld.baseName(host.path()).toUpperCase(), list = [];
    for (const item of levels()) {
      const time = (await item.handle.getFile()).lastModified, level = LevelFormat.parse(await LevelWorld.readBytes(item.handle));
      const places = level.objects.filter(object => LevelWorld.baseName(object.get('DEF_FILE') ?? '').toUpperCase() === name).map(object => ({ object, changes: LevelWorld.differences(object, OWN, host.values()) }));
      if (places.length) list.push({ item, time, level, places });
    }
    return list;
  }

  async function placed() {
    const mine = ++turn;
    $('placedResult').textContent = 'Reading the levels...';
    $('placedList').replaceChildren();
    $('placedUse').disabled = true;
    if (!$('placedDialog').open) $('placedDialog').showModal();
    try {
      const list = await collect();
      if (mine !== turn) return;
      found = list;
    } catch (error) {
      if (mine === turn) $('placedResult').textContent = `The levels could not be read: ${error.message}`;
      return;
    }
    const total = found.reduce((sum, { places }) => sum + places.length, 0), counts = new Map();
    for (const { places } of found) for (const { changes } of places) for (const name of Object.keys(changes)) counts.set(name, (counts.get(name) ?? 0) + 1);
    const changed = host.changed(), values = host.values(), sorted = [...counts].sort((a, b) => changed.has(b[0]) - changed.has(a[0]) || a[0].localeCompare(b[0]));
    $('placedResult').textContent = !total ? 'No level has an object with this definition.' : `${plural(total, 'object')} in ${plural(found.length, 'level')} ${total === 1 ? 'has' : 'have'} this definition. ${counts.size ? 'These values are different. What you changed since you opened the definition is already chosen.' : 'They all have its values.'}`;
    $('placedList').replaceChildren(...sorted.map(([name, count]) => {
      const label = document.createElement('label'), input = Object.assign(document.createElement('input'), { type: 'checkbox', value: name, checked: changed.has(name) });
      label.className = 'check';
      input.onchange = ready;
      label.append(input, Object.assign(document.createElement('span'), { textContent: `${name} to ${values.get(name) || 'nothing'} in ${plural(count, 'object')}` }));
      return label;
    }));
    ready();
  }

  const chosen = () => Array.from($('placedList').querySelectorAll('input:checked'), input => input.value);
  const ready = () => { $('placedUse').disabled = !chosen().length; };

  async function update() {
    const names = new Set(chosen()), saved = [];
    let count = 0;
    $('placedUse').disabled = true;
    try {
      const work = found.flatMap(({ item, time, level, places }) => {
        const next = new Map(places.map(({ object, changes }) => [object.key, LevelFormat.change(object, Object.fromEntries(Object.entries(changes).filter(([name]) => names.has(name))))])), objects = level.objects.map(object => next.get(object.key) ?? object);
        const different = objects.filter((object, i) => object !== level.objects[i]).length;
        return different ? [{ item, time, different, bytes: LevelFormat.build({ ...level, objects }) }] : [];
      });
      const total = work.reduce((sum, { different }) => sum + different, 0);
      if (!confirm(`Change ${plural(total, 'object')} in ${plural(work.length, 'level')}? The levels are saved right away, and Undo cannot bring them back.`)) return;
      for (const { item, time, different, bytes } of work) {
        if ((await item.handle.getFile()).lastModified !== time) throw new Error(`${item.path} was just changed by another program.`);
        await LevelFiles.write(item.handle, bytes);
        saved.push(item.path);
        count += different;
      }
      await placed();
      $('placedResult').textContent = `Changed ${plural(count, 'object')} in ${plural(saved.length, 'level')}.`;
    } catch (error) {
      $('placedResult').textContent = `${error.message} ${saved.length ? `These levels were already changed: ${saved.join(', ')}.` : 'Nothing was changed.'}`;
    } finally {
      ready();
    }
  }

  function init(options) {
    host = options;
    $('usedClose').onclick = () => $('usedDialog').close();
    $('placedClose').onclick = () => $('placedDialog').close();
    $('placedUse').onclick = update;
    for (const id of ['usedDialog', 'placedDialog']) $(id).addEventListener('close', () => { turn++; });
  }

  return { init, used, placed };
})();
