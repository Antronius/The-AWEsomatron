// Find, replace and check in the Level Editor and the Definition Editor. The page tells how to read and search its files:
// a found thing is { title, text, mark }, and the page gets the mark back to go to it.
const LevelFind = (() => {
  const $ = id => document.getElementById(id), LIMIT = 300;
  let host = null, turn = 0, typing = 0;

  const nameOf = item => item.path.split('/').slice(-3).join('/');
  const many = count => count === 1 ? host.noun : `${host.noun}s`;

  function show(list, results) {
    list.replaceChildren(...results.slice(0, LIMIT).map(({ item, title, text, mark }) => {
      const button = document.createElement('button'), info = document.createElement('small');
      button.type = 'button';
      button.textContent = (item ? `${nameOf(item)}${title ? ', ' : ''}` : '') + title;
      if (item) button.title = item.path;
      info.textContent = text;
      button.append(info);
      button.onclick = async () => {
        if (item && !await host.open(item)) return;
        button.closest('dialog').close();
        host.go(mark);
      };
      return button;
    }));
  }

  // Runs "look" on every file, with the unsaved state of the open one. Gives null when something else was started.
  async function every(look, progress) {
    const mine = ++turn, results = [], broken = [], items = host.files();
    for (const [i, item] of items.entries()) {
      try {
        const open = host.isOpen(item), data = open ? host.current() : await host.read(item);
        if (mine !== turn) return null;
        results.push(...look(data, item.path).map(result => ({ ...result, item: open ? null : item })));
      } catch {
        broken.push(nameOf(item));
      }
      if (i % 20 === 19) progress(`Reading ${i + 1} of ${items.length} ${host.noun}s...`);
    }
    return { results, broken };
  }

  function summary({ results, broken }, nothing) {
    const amount = results.length > LIMIT ? `Found ${results.length}. Showing the first ${LIMIT}.` : results.length ? `Found ${results.length}. Click one to open it.` : nothing;
    return broken.length ? `${amount} These ${host.noun}s could not be read: ${broken.join(', ')}` : amount;
  }

  async function search() {
    const words = $('findText').value.toLowerCase().split(/\s+/).filter(Boolean), result = $('findResult'), list = $('findList');
    turn++;
    list.replaceChildren();
    if (!words.length) return void (result.textContent = 'Type a file name, a property, a script or any other text.');
    const look = data => host.look(data, text => words.every(word => text.toLowerCase().includes(word)));
    if (!$('findAll').checked) {
      if (!host.current()) return void (result.textContent = `Open a ${host.noun} first, or search in every ${host.noun}.`);
      const results = look(host.current());
      result.textContent = summary({ results, broken: [] }, 'Nothing found.');
      return show(list, results);
    }
    result.textContent = 'Searching...';
    const found = await every(look, text => { result.textContent = text; });
    if (!found) return;
    result.textContent = summary(found, 'Nothing found.');
    show(list, found.results);
  }

  // What replacing would do: { mine, work } for the open file and the others. Nothing is changed here.
  async function plan() {
    const from = $('findText').value.trim(), to = $('findNew').value.trim(), all = $('findAll').checked;
    if (!from) throw new Error('Type the text to replace in the box at the top.');
    if (!all && !host.current()) throw new Error(`Open a ${host.noun} first, or search in every ${host.noun}.`);
    const pattern = new RegExp(from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), work = [], mine = host.current() ? host.replaced(host.current(), pattern, to) : { count: 0 };
    for (const item of all ? host.files().filter(item => !host.isOpen(item)) : []) {
      const time = (await item.handle.getFile()).lastModified;
      let data = null;
      try {
        data = await host.read(item);
      } catch {
        continue;
      }
      try {
        const done = host.replaced(data, pattern, to);
        if (done.count) work.push({ item, time, ...done });
      } catch (error) {
        throw new Error(`${nameOf(item)}: ${error.message}`);
      }
    }
    return { from, to, mine, work };
  }

  async function previewReplace() {
    clearTimeout(typing);
    const list = $('replacePreview'), own = ++turn;
    list.textContent = 'Counting replacements...';
    try {
      const { mine, work } = await plan();
      if (own !== turn) return;
      const rows = [...mine.count ? [`Open ${host.noun}: ${mine.count}`] : [], ...work.map(({ item, count }) => `${nameOf(item)}: ${count}`)];
      list.replaceChildren(...rows.slice(0, LIMIT).map(text => Object.assign(document.createElement('div'), { textContent: text })));
      if (!rows.length) list.textContent = 'No replacements found.';
    } catch (error) {
      if (own === turn) list.textContent = error.message;
    }
  }

  async function replace() {
    const result = $('findResult'), saved = [];
    clearTimeout(typing);
    turn++;
    $('findReplace').disabled = true;
    try {
      const { from, to, mine, work } = await plan(), total = work.reduce((sum, { count }) => sum + count, mine.count);
      if (!total) return void (result.textContent = `"${from}" was not found. Replacing looks for the exact words, but capital letters do not matter.`);
      if (work.length && !confirm(`Replace "${from}" with "${to}" in ${work.length} other ${many(work.length)}? They are saved right away, and Undo cannot bring them back.`)) return;
      for (const { item, time, data } of work) {
        if ((await item.handle.getFile()).lastModified !== time) throw new Error(`${nameOf(item)} was just changed by another program.`);
        await host.write(item, data);
        saved.push(nameOf(item));
      }
      if (saved.length) await host.saved();
      if (mine.count) host.apply(mine.data);
      await search();
      result.textContent = `Replaced ${total}. ${saved.length ? `Saved ${saved.length} other ${many(saved.length)}. ` : ''}${mine.count ? `The open ${host.noun} is changed but not saved yet.` : ''}`;
    } catch (error) {
      result.textContent = `${error.message} ${saved.length ? `These were already changed: ${saved.join(', ')}.` : 'Nothing was replaced.'}`;
      if (saved.length) await host.saved();
    } finally {
      $('findReplace').disabled = false;
    }
  }

  function check() {
    turn++;
    const results = host.check(host.current(), host.path(), $('checkFiles').checked);
    $('checkResult').textContent = results.length ? `Found ${results.length} ${results.length === 1 ? 'thing' : 'things'} to look at. The original files have some of these too.` : 'No problems found.';
    show($('checkList'), results);
    if (!$('checkDialog').open) $('checkDialog').showModal();
  }

  async function checkAll() {
    $('checkList').replaceChildren();
    $('checkResult').textContent = 'Checking...';
    const files = $('checkFiles').checked, found = await every((data, path) => host.check(data, path, files), text => { $('checkResult').textContent = text; });
    if (!found) return;
    $('checkResult').textContent = summary(found, `No problems found in ${host.files().length} ${host.noun}s.`);
    show($('checkList'), found.results);
  }

  function open() {
    $('findDialog').showModal();
    $('findText').select();
    if ($('findText').value) search();
  }

  function init(options) {
    host = options;
    $('findText').oninput = () => {
      clearTimeout(typing);
      typing = setTimeout(search, 250);
    };
    $('findAll').onchange = search;
    $('findClose').onclick = () => $('findDialog').close();
    $('findReplace').onclick = replace;
    $('findPreview').onclick = previewReplace;
    for (const id of ['findText', 'findNew', 'findAll']) $(id).addEventListener('input', () => $('replacePreview').replaceChildren());
    $('checkFiles').onchange = check;
    $('checkEvery').onclick = checkAll;
    $('checkClose').onclick = () => $('checkDialog').close();
    for (const id of ['findDialog', 'checkDialog']) $(id).addEventListener('close', () => { turn++; });
  }

  return { init, open, check };
})();
