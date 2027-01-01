const ScriptDialogs = (() => {
  const LIMIT = 300;
  const $ = id => document.getElementById(id);
  const make = (tag, props = {}, ...children) => {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children.filter(Boolean));
    return node;
  };
  let host = null, turn = 0;

  function choose(title, list, { build, logic = false, joins = false, begin = '' }) {
    const dialog = $('stepDialog'), select = $('stepList');
    let controls = [];
    const current = () => list[Number(select.value)];
    const result = () => {
      const item = current(), values = controls.map(({ read }) => read().trim());
      return !item || select.value === '' || item.args.some((arg, i) => !arg.optional && !values[i]) ? '' : build(item, values);
    };
    const preview = () => {
      const text = result();
      $('stepPreview').textContent = text.replace(/\t/g, '  ') || 'Fill in the fields above.';
      $('stepAdd').disabled = !text;
    };
    const showItem = () => {
      const item = select.value === '' ? null : current();
      $('stepAbout').textContent = item?.about ?? 'Nothing was found.';
      controls = (item?.args ?? []).map(arg => host.control(arg, ScriptCommands.first(arg)));
      $('stepArgs').replaceChildren(...controls.map(({ input }, i) => {
        input.oninput = preview;
        return make('label', { textContent: item.args[i].name + (item.args[i].optional ? ' (optional)' : '') }, input);
      }));
      preview();
    };
    const fill = () => {
      const words = $('stepSearch').value.toLowerCase().split(/\s+/), groups = new Map();
      list.forEach((item, i) => {
        if (!words.every(word => `${item.group} ${item.literal || item.name} ${item.title} ${item.about}`.toLowerCase().includes(word))) return;
        if (!groups.has(item.group)) groups.set(item.group, make('optgroup', { label: item.group }));
        groups.get(item.group).append(new Option(logic ? item.title : `${item.title} (${item.literal || item.name})`, i));
      });
      select.replaceChildren(...groups.values());
      select.selectedIndex = 0;
      showItem();
    };
    $('stepTitle').textContent = title;
    $('stepLogic').hidden = !logic;
    $('stepNot').checked = false;
    $('stepJoin').value = / or /i.test(begin) ? 'or' : 'and';
    $('stepJoin').disabled = / or /i.test(begin);
    $('stepJoin').closest('label').hidden = !joins;
    $('stepSearch').value = '';
    $('stepSearch').oninput = fill;
    $('stepNot').onchange = $('stepJoin').onchange = preview;
    select.onchange = showItem;
    fill();
    dialog.returnValue = '';
    const finish = () => { if (!$('stepAdd').disabled) dialog.close('add'); };
    $('stepAdd').onclick = finish;
    select.ondblclick = finish;
    $('stepCancel').onclick = () => dialog.close('');
    dialog.showModal();
    return new Promise(resolve => dialog.addEventListener('close', () => resolve(dialog.returnValue === 'add' ? { line: result(), item: current() } : null), { once: true }));
  }

  const addCommand = game => choose('Add a command', ScriptCommands.commands(game), {
    build: (item, values) => ScriptCommands.build(item, ScriptCommands.headOf(item), values.map((text, i) => item.args[i]?.rest ? text : ScriptCommands.GAMES[game].tabs ? text.replace(/\t/g, ' ') : text.replace(/\s+/g, '')), game)
  });

  async function addCondition(text, game) {
    const begin = text.trim(), joins = Boolean(begin) && game !== 'sd2';
    const added = await choose('Add a condition', ScriptCommands.conditions(game), {
      logic: true, joins, begin,
      build: (item, values) => (begin ? begin + (joins && $('stepJoin').value === 'or' ? ' or ' : ' ') : '') + ($('stepNot').checked ? '!' : '') + item.write(values.map(value => value.replace(/\s+/g, '')))
    });
    return added?.line ?? null;
  }

  function show(list, results) {
    list.replaceChildren(...results.slice(0, LIMIT).map(({ text, about, action }) => {
      const button = make('button', { type: 'button', textContent: text, disabled: !action }, about && make('small', { textContent: about }));
      button.onclick = async () => {
        list.closest('dialog').close();
        await action();
      };
      return button;
    }));
  }

  async function problems(steps, game, room, path) {
    const found = steps.map((step, index) => ({ ...step, index })).filter(({ warning }) => warning);
    if (!$('checkFiles').checked) return found;
    let missing = host.missing(steps, game, room, path);
    if (await ScriptScenes.settled()) missing = host.missing(steps, game, room, path);
    return [...found, ...missing].sort((a, b) => a.index - b.index);
  }
  const inScripts = ({ path }) => ScriptNighty.isScript(path) || /(^|\/)scripts\//i.test(path) || !/\.txt$/i.test(path);

  function chooseFloor(scene, camera, [column, row]) {
    const dialog = $('floorDialog'), canvas = $('floor'), n = camera.gridSize, scale = 8, g = canvas.getContext('2d');
    canvas.width = canvas.height = n * scale;
    const square = (col, r, color) => {
      g.fillStyle = color;
      g.fillRect(col * scale, (n - 1 - r) * scale, scale - 1, scale - 1);
    };
    for (let col = 0; col < n; col++) {
      for (let r = 0; r < n; r++) square(col, r, camera.grid[col * n + r] === 1 ? 'rgb(55 55 55)' : 'rgb(80 170 210)');
    }
    scene.elements.filter(({ tag }) => ['PCXX', 'NPCX', 'ITEM', 'DOOR'].includes(tag)).forEach(element => {
      g.fillStyle = element.tag === 'PCXX' ? 'rgb(120 220 120)' : 'rgb(255 190 90)';
      g.beginPath();
      g.arc((element.x / camera.cell + n / 2) * scale, (n / 2 + element.z / camera.cell) * scale, 5, 0, Math.PI * 2);
      g.fill();
    });
    square(column, row, 'white');
    const spotAt = event => {
      const box = canvas.getBoundingClientRect();
      const [col, down] = [(event.clientX - box.left) * n / box.width, (event.clientY - box.top) * n / box.height].map(value => Math.max(0, Math.min(n - 1, Math.floor(value))));
      return [col, n - 1 - down];
    };
    let spot = null;
    $('floorSpot').textContent = 'Click a square.';
    canvas.onpointermove = event => {
      const [col, r] = spotAt(event);
      $('floorSpot').textContent = `Column ${col}, row ${r}${camera.grid[col * n + r] === 1 ? ', blocked' : ''}`;
    };
    canvas.onclick = event => {
      spot = spotAt(event);
      dialog.close();
    };
    $('floorCancel').onclick = () => dialog.close();
    dialog.showModal();
    return new Promise(resolve => dialog.addEventListener('close', () => resolve(spot), { once: true }));
  }

  async function openAt(item, index) {
    if (!host.isOpen(item)) await host.openItem(item);
    if (host.isOpen(item) && index !== undefined) host.goTo(index);
  }

  async function check() {
    const mine = ++turn, found = await problems(host.analyse(), host.file().game, host.sceneOf(), host.file().path);
    if (mine !== turn) return;
    $('checkTitle').textContent = 'Check script';
    $('checkEvery').hidden = false;
    $('checkFiles').closest('label').hidden = false;
    $('checkResult').textContent = found.length ? `Found ${found.length} ${found.length === 1 ? 'thing' : 'things'} to look at. Click one to go to its line.` : 'No problems found.';
    show($('checkList'), found.map(step => ({ text: `Line ${step.index + 1}: ${ScriptCommands.summary(step, host.file().game)}`, about: step.warning, action: () => host.goTo(step.index) })));
    if (!$('checkDialog').open) $('checkDialog').showModal();
  }

  async function everyScript(visit, say) {
    const mine = ++turn, items = host.scripts().filter(inScripts), results = [], broken = [];
    for (const [i, item] of items.entries()) {
      if (i % 20 === 0) say(`Reading ${i + 1} of ${items.length}...`);
      let parsed = null;
      try {
        parsed = host.isOpen(item) ? host.file() : await host.read(item);
      } catch {
        broken.push(item.handle.name);
      }
      if (mine !== turn) return null;
      if (parsed) results.push(...await visit(parsed, item));
    }
    return { results, broken, count: items.length };
  }

  const shortened = results => results.length > LIMIT ? ` Only the first ${LIMIT} are shown.` : '';
  const unread = broken => broken.length ? ` These files are not scripts the editor can read: ${broken.slice(0, 10).join(', ')}${broken.length > 10 ? ' and more' : ''}.` : '';

  async function problemsOf(parsed, item) {
    if (host.isOpen(item)) return problems(host.analyse(), parsed.game, host.sceneOf(), item.path);
    const [steps, game] = host.check(parsed, item.path), [starter] = $('checkFiles').checked && !ScriptNighty.isGame(game) ? await ScriptScenes.startersOf(ScriptScenes.nameOf(item.path), game) : [];
    return problems(steps, game, starter ?? null, item.path);
  }

  async function checkAll() {
    $('checkList').replaceChildren();
    $('checkTitle').textContent = 'Check every script';
    const found = await everyScript(async (parsed, item) => (await problemsOf(parsed, item)).map(step => ({ text: `${item.path}, line ${step.index + 1}: ${ScriptCommands.summary(step, ScriptNighty.isScript(item.path) ? ScriptNighty.gameOf(item.path) : undefined)}`, about: step.warning, action: () => openAt(item, step.index) })), text => { $('checkResult').textContent = text; });
    if (!found) return;
    const { results, broken, count } = found;
    $('checkResult').textContent = (results.length ? `Found ${results.length} ${results.length === 1 ? 'thing' : 'things'} to look at in ${count} scripts.` : `No problems found in ${count} scripts.`) + shortened(results) + unread(broken);
    show($('checkList'), results);
  }

  async function used() {
    const mine = ++turn, { name, game, path: here } = host.file(), nighty = ScriptNighty.isGame(game), base = name.replace(/\.[^.]+$/, ''), escaped = base.replace(/[^\w]/g, '\\$&'), older = ['sb2', 'sd2'];
    const call = new RegExp(`${nighty ? '^(?!\\s*[*/])(?:.*\\s)?' : '^\\s*'}script[\\t ]+${escaped}(?![\\w-])`, 'i');
    const inScene = new RegExp(game === 'sb2' ? `(^|[^\\w-])${escaped}(?![\\w-])` : `(^|[^\\w-])script +${escaped}(?![\\w-])`, 'i');
    const say = text => { $('checkResult').textContent = text; };
    $('checkTitle').textContent = 'Where it is used';
    $('checkEvery').hidden = true;
    $('checkFiles').closest('label').hidden = true;
    $('checkList').replaceChildren();
    say('Reading...');
    if (!$('checkDialog').open) $('checkDialog').showModal();
    const scenes = nighty ? [...host.scenes(), ...host.definitions()].filter(({ path }) => (ScriptNighty.isLevel(path) || /\.def$/i.test(path)) && (!here || ScriptNighty.reaches(path, here))) : host.scenes().filter(scene => !ScriptNighty.isGame(scene.game)).filter(scene => older.includes(game) ? scene.game === game : !older.includes(scene.game)), results = [];
    for (const { path, handle } of scenes) {
      try {
        const text = new TextDecoder('windows-1252').decode(await (await handle.getFile()).arrayBuffer());
        if (inScene.test(text)) results.push(nighty ? { text: path, about: 'Click to open it in its editor.', action: () => window.open(`${/\.def$/i.test(path) ? 'DefinitionEditor' : 'LevelEditor'}.html${GameFolder.linkTo(path)}`) } : { text: path, about: 'Open this scene in its scene editor to see where.' });
      } catch {
        continue;
      }
      if (mine !== turn) return;
    }
    const found = await everyScript((parsed, item) => nighty && here && !ScriptNighty.reaches(item.path, here) ? [] : parsed.text.split('\n').flatMap((line, index) => call.test(line) ? [{ text: `${item.path}, line ${index + 1}`, about: line.replace(/\t/g, ' '), action: () => openAt(item, index) }] : []), say);
    if (!found) return;
    results.push(...found.results);
    const itself = nighty && ScriptNighty.startedBy(base, game);
    say((itself ? `The game itself starts this script ${itself}. ` : '') + (results.length ? `${base} is started from ${results.length} ${results.length === 1 ? 'place' : 'places'} in the mod folder.${shortened(results)}` : itself ? 'Nothing else in the mod folder starts it.' : `Nothing in the mod folder starts ${base}. The original game files or the game itself can still use it.`));
    show($('checkList'), results);
  }

  async function search() {
    const wanted = $('findText').value.toLowerCase(), all = $('findAll').checked, open = host.file(), result = $('findResult');
    const visit = (text, name, action) => text.split('\n').flatMap((line, index) => line.toLowerCase().replace(/\t/g, ' ').includes(wanted.replace(/\t/g, ' ')) ? [{ text: `${name}${index + 1}: ${line.replace(/\t/g, ' ')}`, action: () => action(index) }] : []);
    turn++;
    $('findReplace').disabled = !open;
    $('findList').replaceChildren();
    result.textContent = '';
    if (!wanted.trim()) return;
    if (!all && !open) {
      result.textContent = 'Open a script first, or search in every script.';
      return;
    }
    const found = all ? await everyScript((parsed, item) => visit(parsed.text, `${item.path}, line `, index => openAt(item, index)), text => { result.textContent = text; }) : { results: visit(open.text, 'Line ', host.goTo), broken: [] };
    if (!found) return;
    result.textContent = `${found.results.length ? `Found ${found.results.length} ${found.results.length === 1 ? 'line' : 'lines'}. Click one to go there.` : 'Nothing was found.'}${shortened(found.results)}${unread(found.broken)}`;
    show($('findList'), found.results);
  }

  async function replace() {
    const from = $('findText').value, to = $('findNew').value;
    if (!from.trim()) {
      $('findResult').textContent = 'Type the text to replace in the box at the top.';
      return;
    }
    const pattern = new RegExp(from.replace(/[^\w\s]/g, '\\$&').replace(/[ \t]/g, '[ \\t]'), 'gi');
    let count = 0;
    const lines = host.lines().map(line => line.replace(pattern, () => {
      count++;
      return to;
    }));
    if (count) host.replaceAll(lines);
    await search();
    $('findResult').textContent = count ? `Replaced ${count}. The script is not saved yet, and Undo brings the old text back.` : `"${from}" was not found in this script.`;
  }

  function find() {
    $('findAll').checked ||= !host.file();
    $('findDialog').showModal();
    $('findText').select();
    search();
  }

  function init(options) {
    host = options;
    let wait = 0;
    $('findText').oninput = () => { clearTimeout(wait); wait = setTimeout(search, 250); };
    $('findAll').onchange = search;
    $('findReplace').onclick = replace;
    $('findClose').onclick = () => $('findDialog').close();
    $('checkEvery').onclick = checkAll;
    $('checkFiles').onchange = () => ($('checkTitle').textContent === 'Check script' ? check() : checkAll());
    $('checkClose').onclick = () => $('checkDialog').close();
    ['findDialog', 'checkDialog'].forEach(id => $(id).addEventListener('close', () => { turn++; }));
  }

  // For the pages that only add a command. They do not have the other dialogs.
  const prepare = options => { host = options; };

  return { init, prepare, chooseFloor, addCommand, addCondition, check, used, find };
})();
