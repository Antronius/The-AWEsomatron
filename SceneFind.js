const SceneFind = (() => {
  const $ = id => document.getElementById(id);
  const LIMIT = 300;
  let host = null, turn = 0;

  const titleOf = element => {
    const name = SceneFields.TYPES[element.tag][0], detail = SceneFields.nameOf(element);
    return detail ? `${name}: ${detail}` : name;
  };

  function show(list, results) {
    list.replaceChildren(...results.map(({ item, element, index, text }) => {
      const button = document.createElement('button'), info = document.createElement('small');
      button.type = 'button';
      button.textContent = (item ? `${item.handle.name}, ` : '') + titleOf(element);
      if (item) button.title = item.path;
      info.textContent = text;
      button.append(info);
      button.onclick = async () => {
        if (item && !await host.open(item)) return;
        button.closest('dialog').close();
        host.select(host.scene().elements[index]);
      };
      return button;
    }));
  }

  async function everyScene(look, progress) {
    const mine = ++turn, results = [], broken = [];
    for (const [i, item] of host.files().entries()) {
      try {
        const open = host.isOpen(item), scene = open ? host.scene() : SceneFormat.parse(await host.read(item.handle), item.path);
        if (mine !== turn) return null;
        look(scene, item.path).forEach(result => results.push({ ...result, index: scene.elements.indexOf(result.element), item: open ? null : item }));
      } catch {
        broken.push(item.handle.name);
      }
      if (i % 20 === 19) progress(`Reading ${i + 1} of ${host.files().length} scenes...`);
    }
    return { results, broken };
  }

  function lookFor(words) {
    return scene => scene.elements.flatMap(element => {
      const title = titleOf(element);
      if (words.every(word => title.toLowerCase().includes(word))) return [{ element, text: element.file || element.path || title }];
      const text = SceneScript.strings(element).find(value => words.every(word => value.toLowerCase().includes(word)));
      return text ? [{ element, text }] : [];
    });
  }

  const summary = (results, broken) => {
    const amount = results.length > LIMIT ? `Found ${results.length}. Showing the first ${LIMIT}.` : results.length ? `Found ${results.length}. Click one to open it.` : 'Nothing found.';
    return broken.length ? `${amount} These scenes could not be read: ${broken.join(', ')}` : amount;
  };

  async function search() {
    const words = $('findText').value.toLowerCase().split(/\s+/).filter(Boolean), result = $('findResult'), list = $('findList');
    turn++;
    list.replaceChildren();
    if (!words.length) return void (result.textContent = 'Type a file name, a tag, a command or any other text.');
    const look = lookFor(words);
    if (!$('findAll').checked) {
      if (!host.scene()) return void (result.textContent = 'Open a scene first, or search in every scene.');
      const results = look(host.scene()).map(found => ({ ...found, index: host.scene().elements.indexOf(found.element) }));
      result.textContent = summary(results, []);
      return show(list, results.slice(0, LIMIT));
    }
    result.textContent = 'Searching...';
    const found = await everyScene(look, text => { result.textContent = text; });
    if (!found) return;
    result.textContent = summary(found.results, found.broken);
    show(list, found.results.slice(0, LIMIT));
  }

  function eachText(value, change) {
    if (!value || typeof value !== 'object' || ArrayBuffer.isView(value)) return;
    Object.entries(value).forEach(([key, child]) => {
      if (key === 'tag' || key[0] === '$') return;
      if (typeof child === 'string') value[key] = change(child);
      else eachText(child, change);
    });
  }

  function replaced(scene, from, to) {
    const copy = { ...scene, elements: structuredClone(scene.elements) }, pattern = new RegExp(from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    let count = 0;
    eachText(copy.elements, text => text.replace(pattern, () => { count++; return to; }));
    return { count, elements: copy.elements, bytes: count ? SceneFormat.build(copy) : null };
  }

  async function previewReplace() {
    const from = $('findText').value, to = $('findNew').value, all = $('findAll').checked;
    const list = $('replacePreview'), mine = ++turn, rows = [];
    list.replaceChildren();
    if (!from.trim()) return void (list.textContent = 'Enter text to replace first.');
    if (!all && !host.scene()) return void (list.textContent = 'Open a scene first.');
    list.textContent = 'Counting replacements…';
    const inspect = (scene, name) => {
      const { count } = replaced(scene, from, to);
      if (count) rows.push(name + ' · ' + count);
    };
    try {
      if (host.scene()) inspect(host.scene(), 'Open scene');
      if (all) for (const item of host.files().filter(item => !host.isOpen(item))) {
        const scene = SceneFormat.parse(await host.read(item.handle), item.path);
        if (mine !== turn) return;
        inspect(scene, item.handle.name);
      }
      if (mine !== turn) return;
      list.replaceChildren(...rows.slice(0, LIMIT).map(text => {
        const row = document.createElement('div');
        row.textContent = text;
        return row;
      }));
      if (!rows.length) list.textContent = 'No replacements found.';
      else if (rows.length > LIMIT) list.append('Showing the first ' + LIMIT + ' scenes.');
    } catch (error) {
      if (mine === turn) list.textContent = 'Preview failed: ' + error.message;
    }
  }

  async function replace() {
    $('findReplace').disabled = true;
    try {
      await replaceText();
    } finally {
      $('findReplace').disabled = false;
    }
  }

  async function replaceText() {
    const from = $('findText').value, to = $('findNew').value, all = $('findAll').checked, result = $('findResult');
    if (!from.trim()) return void (result.textContent = 'Type the text to replace in the box at the top.');
    if (!all && !host.scene()) return void (result.textContent = 'Open a scene first, or search in every scene.');
    turn++;
    const work = [], items = all ? host.files() : [];
    try {
      const mine = host.scene() ? replaced(host.scene(), from, to) : { count: 0 };
      for (const item of items.filter(item => !host.isOpen(item))) {
        let scene = null;
        try {
          scene = SceneFormat.parse(await host.read(item.handle), item.path);
        } catch {
          continue;
        }
        try {
          const done = replaced(scene, from, to);
          if (done.count) work.push({ item, ...done });
        } catch (error) {
          throw new Error(`${item.handle.name}: ${error.message}`);
        }
      }
      const total = work.reduce((sum, { count }) => sum + count, mine.count);
      if (!total) return void (result.textContent = `"${from}" was not found. Replacing looks for the exact words, but capital letters do not matter.`);
      if (work.length && !confirm(`Replace "${from}" with "${to}" in ${work.length} other ${work.length === 1 ? 'scene' : 'scenes'}? They are saved right away, and Undo cannot bring them back.`)) return;
      const saved = [];
      try {
        for (const { item, bytes } of work) {
          await host.write(item.handle, bytes);
          saved.push(item.handle.name);
        }
      } catch (error) {
        throw new Error(`${error.message} These scenes were already changed: ${saved.join(', ') || 'none'}.`);
      }
      if (work.length) await host.saved();
      if (mine.count) host.replaceElements(mine.elements);
      await search();
      result.textContent = `Replaced ${total}. ${work.length ? `Saved ${work.length} other ${work.length === 1 ? 'scene' : 'scenes'}. ` : ''}${mine.count ? 'The open scene is changed but not saved yet.' : ''}`;
    } catch (error) {
      result.textContent = `Nothing was replaced in the open scene. ${error.message}`;
    }
  }

  function check() {
    turn++;
    const results = SceneCheck.run(host.scene(), host.path(), $('checkFiles').checked).map(problem => ({ ...problem, index: host.scene().elements.indexOf(problem.element) }));
    $('checkResult').textContent = results.length ? `Found ${results.length} ${results.length === 1 ? 'thing' : 'things'} to look at. Click one to open its tag.` : 'No problems found.';
    show($('checkList'), results.slice(0, LIMIT));
    if (!$('checkDialog').open) $('checkDialog').showModal();
  }

  async function checkAll() {
    $('checkList').replaceChildren();
    $('checkResult').textContent = 'Checking...';
    const found = await everyScene((scene, path) => SceneCheck.run(scene, path, $('checkFiles').checked), text => { $('checkResult').textContent = text; });
    if (!found) return;
    $('checkResult').textContent = found.results.length || found.broken.length ? summary(found.results, found.broken) : `No problems found in ${host.files().length} scenes.`;
    show($('checkList'), found.results.slice(0, LIMIT));
  }

  function open() {
    $('findAll').disabled = !host.files().length;
    $('findDialog').showModal();
    $('findText').select();
    if ($('findText').value) search();
  }

  function init(options) {
    host = options;
    let wait = 0;
    $('findText').oninput = () => { clearTimeout(wait); wait = setTimeout(search, 250); };
    $('findAll').onchange = search;
    $('findClose').onclick = () => $('findDialog').close();
    $('findReplace').onclick = replace;
    $('findPreview').onclick = previewReplace;
    ['findText', 'findNew', 'findAll'].forEach(id => $(id).addEventListener('input', () => $('replacePreview').replaceChildren()));
    $('checkFiles').onchange = check;
    $('checkEvery').onclick = checkAll;
    $('checkClose').onclick = () => $('checkDialog').close();
    ['findDialog', 'checkDialog'].forEach(id => $(id).addEventListener('close', () => { turn++; }));
  }

  return { init, open, check };
})();
