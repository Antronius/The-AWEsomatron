const $ = id => document.getElementById(id);
const DRAFT = 'definitionDraft', PAUSE = 700;
// "text" is the definition now, "saved" what is on the disk, and "first" what it was when it was opened.
let folder = null, everything = [], files = [], file = null, text = '', saved = null, first = '', busy = false, opening = 0;
let undos = [], redos = [], lastName = '', lastTime = 0, draftTimer = 0;

const status = message => { $('status').textContent = message; };
const isDirty = () => Boolean(file) && text !== saved;
const canLeave = () => !isDirty() || confirm('Discard your unsaved changes?');
const object = () => DefinitionFormat.view(text);
const kindName = type => DefinitionFormat.KINDS[type] ?? (type || 'No type');
const valuesOf = path => LevelWorld.allDefs().find(def => def.path === path)?.values;
const kindOf = path => (valuesOf(path)?.get('BASEID') ?? '').toUpperCase();

// The unsaved definition is kept in the browser.
function dropDraft() {
  clearTimeout(draftTimer);
  localStorage.removeItem(DRAFT);
  $('restore').hidden = true;
}

function keepDraft() {
  clearTimeout(draftTimer);
  draftTimer = setTimeout(() => {
    if (!isDirty()) return;
    try {
      localStorage.setItem(DRAFT, JSON.stringify({ folder: folder?.name, path: file.path, text }));
    } catch {
      // Without storage there is only no draft.
    }
  }, 800);
}

function readDraft() {
  try {
    const draft = JSON.parse(localStorage.getItem(DRAFT));
    return draft && draft.folder === folder?.name && DefinitionFormat.isDefinition(draft.path) ? draft : null;
  } catch {
    return null;
  }
}

function showDraft() {
  const draft = isDirty() ? null : readDraft();
  $('restore').hidden = !draft;
  if (draft) $('restore').textContent = `Restore unsaved changes to ${draft.path.split('/').pop()}`;
}

async function restoreDraft() {
  const draft = readDraft();
  if (!draft) return;
  const index = files.findIndex(({ path }) => path === draft.path);
  if (index < 0) openText(draft.text, { path: draft.path, handle: null }, null);
  else if (file?.path === draft.path || await openFile(index)) setText(draft.text);
  $('restore').hidden = true;
  status('Restored the unsaved changes from last time.');
}

function title() {
  $('filename').textContent = file ? `${file.path}${isDirty() ? ' (unsaved)' : ''}` : '';
  GameFolder.opened(file?.path, isDirty(), Boolean(file?.handle));
}

function updateTools() {
  for (const id of ['export', 'check', 'used', 'placed', 'duplicate', 'asText', 'tagFilter']) $(id).disabled = !file || busy;
  $('save').disabled = !file || busy;
  $('reload').disabled = !file?.handle || busy;
  $('undo').disabled = !undos.length;
  $('redo').disabled = !redos.length;
  $('create').disabled = !folder;
  $('find').disabled = !files.length;
}

function rebuild() {
  const top = $('fields').scrollTop, active = $('fields').contains(document.activeElement) ? document.activeElement.dataset.property : null, asText = $('asText').checked;
  $('fields').hidden = asText;
  $('text').hidden = !asText;
  $('tagFilter').disabled = asText || !file;
  if ($('text').value !== text.replace(/\r\n/g, '\n')) $('text').value = text;
  $('text').disabled = !file;
  const now = object();
  $('fields').replaceChildren(...(file ? LevelFields.build([now]) : [Object.assign(document.createElement('p'), { textContent: 'Choose a definition from the list.' })]));
  const rows = [...$('fields').querySelectorAll('.row')].filter(row => row.querySelector('[data-property]')), search = $('tagFilter').value.trim();
  if (search) {
    for (const row of rows) row.hidden = !GameFolder.matches(`${row.title} ${row.firstChild.textContent} ${row.querySelector('[data-property]').value}`, search);
    for (const group of $('fields').querySelectorAll('details')) {
      group.ontoggle = null;
      group.open = true;
      group.hidden = ![...group.querySelectorAll('.row')].some(row => rows.includes(row) && !row.hidden);
    }
  }
  $('tagCount').textContent = file ? `${rows.filter(row => !row.hidden).length} of ${now.props.length} properties` : '';
  $('fields').scrollTop = top;
  if (active) $('fields').querySelector(`[data-property="${CSS.escape(active)}"]`)?.focus({ preventScroll: true });
}

function refresh() {
  title();
  rebuild();
  updateTools();
  Preview.update();
}

// Changes with the same name that follow quickly are one step of undo.
function setText(next, name = '') {
  if (next === text) return;
  if (!name || name !== lastName || Date.now() - lastTime > PAUSE) undos = [...undos.slice(-199), text];
  redos = [];
  lastName = name;
  lastTime = Date.now();
  text = next;
  $('restore').hidden = true;
  keepDraft();
  refresh();
}

function step(from, to) {
  if (!from.length) return;
  to.push(text);
  text = from.pop();
  lastName = '';
  if (isDirty()) keepDraft();
  else dropDraft();
  refresh();
}

const undo = () => step(undos, redos), redo = () => step(redos, undos);

function changeEach(changesFor) {
  const changes = changesFor(object());
  for (const [name, value] of Object.entries(changes)) {
    if (value !== null && String(value).length > DefinitionFormat.VALUE) {
      status(`The value of ${name} can be at most ${DefinitionFormat.VALUE} letters long.`);
      return rebuild();
    }
  }
  setText(DefinitionFormat.change(text, changes));
}

function openText(next, info, onDisk) {
  file = info;
  text = first = next;
  saved = onDisk;
  undos = [];
  redos = [];
  lastName = '';
  LevelWorld.setLevel(info.path);
  $('fields').scrollTop = 0;
  if (onDisk === null) keepDraft();
  refresh();
}

async function openFile(index) {
  const mine = ++opening, item = files[index], stay = message => {
    $('files').value = files.findIndex(({ path }) => path === file?.path);
    if (message) status(message);
    return false;
  };
  if (busy) return stay('Wait until the definition is saved.');
  if (!item) return stay('This definition is no longer in the mod folder. Click Refresh to update the list.');
  try {
    const time = (await item.handle.getFile()).lastModified, next = DefinitionFormat.decode(await LevelWorld.readBytes(item.handle));
    if (mine !== opening || !canLeave()) return stay();
    if (isDirty()) dropDraft();
    openText(next, { path: item.path, handle: item.handle, time }, next);
    $('files').value = index;
    status(`Opened ${item.path}`);
    return true;
  } catch (error) {
    return mine === opening && stay(`${item.path} could not be opened. ${error.message}`);
  }
}

async function listFiles() {
  status('Scanning...');
  everything = await LevelFiles.scan(folder);
  await LevelWorld.setFiles(everything);
  files = everything.filter(({ path }) => DefinitionFormat.isDefinition(path)).sort((a, b) => a.path.localeCompare(b.path));
  // A definition shows its own game folder. Without one, the first is used.
  LevelWorld.setLevel(file?.path ?? files[0]?.path);
  showFiles();
  showDraft();
  status(files.length ? `${files.length} definitions found` : 'No definitions were found. The mod folder needs the files of SpongeBob SquarePants: Nighty Nightmare or Avatar: The Last Airbender.');
}

function showFiles() {
  const search = $('fileFilter').value, names = GameFolder.labels(files), kinds = files.map(({ path }) => kindOf(path)), wanted = $('kindFilter').value, counts = new Map();
  for (const kind of kinds) counts.set(kind, (counts.get(kind) ?? 0) + 1);
  $('kindFilter').replaceChildren(new Option('Every type', '*'), ...[...counts].sort((a, b) => kindName(a[0]).localeCompare(kindName(b[0]))).map(([kind, count]) => new Option(`${kindName(kind)} (${count})`, kind)));
  $('kindFilter').value = counts.has(wanted) ? wanted : '*';
  $('files').replaceChildren(...files.flatMap((item, i) => {
    if ($('kindFilter').value !== '*' && kinds[i] !== $('kindFilter').value || !GameFolder.matches(`${item.path} ${kindName(kinds[i])}`, search)) return [];
    return [Object.assign(new Option(names[i], i), { title: `${item.path}\n${kindName(kinds[i])}` })];
  }));
  $('files').value = files.findIndex(({ path }) => path === file?.path);
  SceneEditorsUI.count('files', 'fileCount', files.length, 'definitions');
}

async function refreshFiles() {
  if (!folder || busy) return;
  $('refresh').disabled = true;
  try {
    await listFiles();
    refresh();
    status(`${files.length} definitions found. The file lists are up to date.`);
  } catch (error) {
    status(error.message);
  } finally {
    $('refresh').disabled = false;
  }
}

async function saveFile() {
  if (!file || busy) return;
  busy = true;
  updateTools();
  $('files').disabled = true;
  status('Saving...');
  try {
    const state = text, bytes = DefinitionFormat.encode(state), isNew = !file.handle;
    if (file.handle && file.time !== (await file.handle.getFile()).lastModified && !confirm(`${file.path} was changed by another program after you opened it. Save anyway and lose those changes?`)) return status('Not saved');
    if (isNew) {
      const handle = await LevelFiles.create(folder, file.path);
      if (!handle) throw new Error('That file already exists. Click Refresh to update the list.');
      file.handle = handle;
    }
    await LevelFiles.write(file.handle, bytes);
    file.time = (await file.handle.getFile()).lastModified;
    GameFolder.tellSaved(file.path);
    saved = state;
    if (text === state) dropDraft();
    if (isNew) await listFiles();
    else {
      LevelWorld.updateDef(file.path, state);
      showFiles();
    }
    status(`Saved ${file.path}. The game uses it for objects it makes from now on.`);
  } catch (error) {
    status(`Save failed: ${error.message}`);
    alert(`Save failed: ${error.message}`);
  } finally {
    busy = false;
    $('files').disabled = false;
    title();
    updateTools();
  }
}

// Opens a definition that is not in the mod folder yet.
function start(path, content) {
  if (!DefinitionFormat.isDefinition(path) || path.split('/').some(part => !part || part === '.' || part === '..' || /[:*?"<>|]/.test(part))) return 'A definition has to be a .def file in a folder inside the DEF folder.';
  if (files.some(item => item.path.toLowerCase() === path.toLowerCase())) return 'That file already exists. Choose another name.';
  if (!canLeave()) return '';
  opening++;
  openText(content, { path, handle: null }, null);
  $('files').selectedIndex = -1;
  const same = LevelWorld.sameName(path);
  status(`New definition. Use Save to add ${path} to your mod folder.${same.length ? ` There already is one with this name in ${same[0].path}, and the game only uses one of them.` : ''}`);
  return '';
}

function duplicate() {
  if (!file) return;
  const taken = new Set(files.map(({ path }) => path.toLowerCase())), base = file.path.replace(/\d*\.def$/i, '');
  let number = 2;
  while (taken.has(`${base}${number}.def`.toLowerCase())) number++;
  const path = prompt('Path of the new definition inside the mod folder:', `${base}${number}.def`)?.trim().replaceAll('\\', '/').replace(/^\/+/, '');
  if (!path) return;
  const problem = start(/\.def$/i.test(path) ? path : `${path}.def`, text);
  if (problem) status(problem);
}

// The properties most definitions of this type have, with their usual values.
function example(type, name) {
  const like = LevelWorld.allDefs().filter(({ values }) => values.get('BASEID')?.toUpperCase() === type), counts = new Map();
  for (const { values } of like) for (const [key, value] of values) {
    if (!counts.has(key)) counts.set(key, new Map());
    counts.get(key).set(value, (counts.get(key).get(value) ?? 0) + 1);
  }
  const lines = [['baseid', type], ['tag', name], ['name', name]];
  for (const [key, seen] of counts) {
    const total = [...seen.values()].reduce((sum, count) => sum + count, 0);
    if (total >= like.length * 0.6 && !['BASEID', 'TAG', 'NAME'].includes(key)) lines.push([key.toLowerCase(), [...seen].sort((a, b) => b[1] - a[1])[0][0]]);
  }
  if (!counts.has('FILE')) lines.push(['file', 'none']);
  return `${lines.map(([key, value]) => `${key}=${value}`).join('\r\n')}\r\n`;
}

const rootFolder = () => files.length ? files.find(({ path }) => path === file?.path)?.path.split('/').slice(0, -2).join('/') ?? files[0].path.split('/').slice(0, -2).join('/') : 'DEF';

function showCreate() {
  const counts = new Map(), root = `${rootFolder()}/`;
  for (const { path } of files) counts.set(kindOf(path), (counts.get(kindOf(path)) ?? 0) + 1);
  $('createKind').replaceChildren(...Object.entries(DefinitionFormat.KINDS).sort((a, b) => (counts.get(b[0]) ?? 0) - (counts.get(a[0]) ?? 0)).map(([id, name]) => new Option(`${name} (${id})${counts.get(id) ? '' : ' - not used by the game files'}`, id)));
  $('createFolders').replaceChildren(...[...new Set(files.filter(({ path }) => path.startsWith(root)).map(({ path }) => path.slice(root.length).split('/')[0]))].map(name => new Option(name, name)));
  $('createFolder').value = (file ?? files[0])?.path.split('/').at(-2) ?? 'new';
  $('createName').value = '';
  $('createInfo').textContent = 'It starts with the usual values of its type.';
  $('createDialog').showModal();
  $('createName').focus();
}

function create() {
  const name = $('createName').value.trim().replace(/\.def$/i, ''), place = $('createFolder').value.trim();
  if (!/^[\w-]{1,27}$/.test(name) || !/^[\w -]+$/.test(place)) return void ($('createInfo').textContent = 'The names can only have letters, numbers, - and _, and the definition at most 27 of them.');
  const problem = start(`${rootFolder()}/${place}/${name}.def`, example($('createKind').value, name));
  if (problem) return void ($('createInfo').textContent = problem);
  $('createDialog').close();
}

// The picture or model of the definition.
const Preview = (() => {
  let shown = '', turn = 0.45, model = null, home = null, layer = null, frame = 0, began = 0, mine = 0;
  const canvas = $('view');

  const clear = message => {
    canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
    $('cell').textContent = message;
  };

  function draw() {
    if (!model) return;
    const time = layer ? (performance.now() - began) / 1000 % layer.duration : 0;
    LevelFiles.drawModel(canvas, layer ? SceneAnimation.pose(model, { animation: layer, time }) : model, turn, SceneMeshes.extent(model));
  }

  function tick() {
    cancelAnimationFrame(frame);
    draw();
    if (model && layer && $('animate').checked) frame = requestAnimationFrame(tick);
  }

  // Animations are files next to the model.
  function siblings(path) {
    const start = `${path.split('/').slice(0, -1).join('/')}/`.toLowerCase();
    return everything.filter(item => item.path.toLowerCase().startsWith(start) && /\.gr2$/i.test(item.path) && item.path !== path && !/_model[^/]*$/i.test(item.path) && !item.path.slice(start.length).includes('/')).sort((a, b) => a.path.localeCompare(b.path));
  }

  async function choose() {
    const own = mine, item = home && siblings(home).find(({ path }) => path === $('animation').value);
    layer = null;
    if (item && $('animate').checked) {
      const source = await SceneMeshes.ready(item.path).catch(() => null), animation = source?.animations.find(({ duration }) => duration > 0);
      if (own !== mine) return;
      if (animation) {
        layer = animation;
        began = performance.now();
      } else status(`${item.path} has no animation that can be shown.`);
    }
    tick();
  }

  async function update() {
    const value = file ? object().get('FILE') ?? '' : '', key = `${value}|${LevelWorld.find(value)?.path}`;
    if (key === shown) return;
    shown = key;
    const own = ++mine, item = LevelWorld.find(value);
    model = home = layer = null;
    cancelAnimationFrame(frame);
    $('animation').hidden = true;
    if (!item) return clear(!file ? '' : value && !/^none$/i.test(value) ? `${value} is not in the mod folder.` : 'This definition has no picture or model.');
    clear('Loading...');
    if (/\.gr2$/i.test(item.path)) {
      const found = await SceneMeshes.ready(item.path).catch(() => null);
      if (own !== mine) return;
      if (!found) return clear(`${item.path} cannot be shown.`);
      model = found;
      home = item.path;
      const list = siblings(home), idle = list.find(({ path }) => /idle/i.test(path));
      $('animation').replaceChildren(...list.map(({ path }) => new Option(path.split('/').pop().replace(/\.gr2$/i, ''), path)));
      $('animation').hidden = !list.length;
      if (idle) $('animation').value = idle.path;
      $('cell').textContent = item.path;
      LevelFiles.light();
      return choose();
    }
    const image = await LevelFiles.picture(value);
    if (own !== mine) return;
    if (!image) return clear(`${item.path} cannot be shown.`);
    LevelFiles.drawPicture(canvas, image, 4);
    $('cell').textContent = `${item.path}, ${image.width} x ${image.height}`;
  }

  canvas.onpointerdown = event => canvas.setPointerCapture(event.pointerId);
  canvas.onpointermove = event => {
    if (!event.buttons || !model) return;
    turn += event.movementX * 0.01;
    if (!layer) draw();
  };
  $('animate').onchange = $('animation').onchange = choose;
  return { update, forget: () => { shown = ''; } };
})();

const KEYS = [['Ctrl+S', 'Save'], ['Ctrl+Z, Ctrl+Y', 'Undo, redo'], ['Ctrl+F', 'Find and replace'], ['Alt+Up, Alt+Down', 'Previous or next definition in the list'], ['?', 'Show the shortcuts']];

function onKey(event) {
  if (document.querySelector('dialog[open]')) return;
  const key = event.key.toLowerCase(), control = event.ctrlKey || event.metaKey, typing = event.target.matches('input:not([type="checkbox"]), textarea'), act = action => {
    event.preventDefault();
    action();
  };
  if (control && key === 's') act(() => {
    if (event.target.matches('#fields *')) document.activeElement.blur();
    saveFile();
  });
  else if (control && key === 'f') act(() => { if (files.length) LevelFind.open(); });
  else if (control && (key === 'z' || key === 'y') && (!typing || event.target === $('text'))) act(key === 'y' || event.shiftKey ? redo : undo);
  else if (event.altKey && (key === 'arrowup' || key === 'arrowdown')) act(() => {
    const list = $('files'), next = list.selectedIndex + (key === 'arrowup' ? -1 : 1);
    if (list.options[next]) openFile(Number(list.options[next].value));
  });
  else if (key === '?' && !typing) act(() => $('keysDialog').showModal());
}

LevelWorld.init({ redraw: () => {} });
LevelFiles.init({ status });
LevelFields.init({
  // Nothing in a definition has to be there, so every property can be removed.
  sparse: true, level: () => ({ objects: file ? [object()] : [] }), path: () => file?.path ?? '', status, rebuild, select: () => {}, chooseFile: LevelFiles.choose, preview: LevelFiles.show, play: LevelFiles.play, changeEach,
  change: (name, value) => changeEach(() => ({ [name]: value })),
  openScript: name => {
    const item = LevelWorld.script(name);
    if (!item && !/^[\w-]+$/.test(name)) return status('The name of a script can only have letters, numbers, - and _.');
    window.open(`ScriptEditor.html${item ? GameFolder.linkTo(item.path) : `?new=${encodeURIComponent(`${ScriptNighty.rootOf(file.path)}CMN/SCR/${name}.txt`)}`}`);
  },
  propertyNames: () => [...new Set(LevelWorld.allDefs().flatMap(({ values }) => [...values.keys()]))].sort(),
  usualValue: ({ type }, name) => {
    const all = LevelWorld.allDefs().filter(({ values }) => values.has(name)), same = all.filter(({ values }) => values.get('BASEID')?.toUpperCase() === type), counts = new Map();
    for (const { values } of same.length ? same : all) counts.set(values.get(name), (counts.get(values.get(name)) ?? 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'none';
  }
});
DefinitionPlaces.init({
  all: () => everything, path: () => file.path, values: () => new Map(object().props),
  changed: () => {
    const before = new Map(DefinitionFormat.view(first).props);
    return new Set(object().props.filter(([name, value]) => before.get(name) !== value).map(([name]) => name));
  }
});
LevelFind.init({
  noun: 'definition', files: () => files, current: () => file ? text : null, path: () => file.path, isOpen: item => item.path === file?.path,
  read: async item => DefinitionFormat.decode(await LevelWorld.readBytes(item.handle)), write: (item, data) => LevelFiles.write(item.handle, DefinitionFormat.encode(data)),
  look: (data, fits) => DefinitionFormat.entries(data).filter(({ name, value }) => fits(`${name}=${value}`)).map(({ name, value, line }) => ({ title: `Line ${line + 1}`, text: `${name}=${value}`, mark: name })),
  replaced: (data, pattern, to) => {
    const lines = data.split('\n');
    let count = 0;
    for (const { name, value, line, start } of DefinitionFormat.entries(data)) {
      const next = value.replace(pattern, () => to);
      if (next === value) continue;
      if (next.length > DefinitionFormat.VALUE) throw new Error(`The new value of ${name} is too long.`);
      count += value.match(pattern).length;
      lines[line] = lines[line].slice(0, start) + next + (lines[line].endsWith('\r') ? '\r' : '');
    }
    const result = lines.join('\n');
    DefinitionFormat.encode(result);
    return { count, data: result };
  },
  apply: data => setText(data), open: item => openFile(files.findIndex(({ path }) => path === item.path)),
  go: name => {
    if (!name || $('asText').checked) return;
    const input = $('fields').querySelector(`[data-property="${CSS.escape(name)}"], [data-property^="${CSS.escape(name)}."]`), group = input?.closest('details');
    if (group) group.open = true;
    input?.focus();
  },
  check: (data, path, missing) => {
    LevelWorld.setLevel(path);
    try {
      return DefinitionCheck.run(data, path, missing);
    } finally {
      LevelWorld.setLevel(file?.path);
    }
  },
  saved: refreshFiles
});

$('keysList').append(...KEYS.flatMap(([keys, words]) => [Object.assign(document.createElement('dt'), { textContent: keys }), Object.assign(document.createElement('dd'), { textContent: words })]));
$('files').onchange = () => openFile(Number($('files').value));
$('fileFilter').addEventListener('input', showFiles);
$('kindFilter').onchange = showFiles;
$('create').onclick = showCreate;
$('createUse').onclick = create;
$('createCancel').onclick = () => $('createDialog').close();
$('createName').onkeydown = event => { if (event.key === 'Enter') create(); };
$('duplicate').onclick = duplicate;
$('refresh').onclick = refreshFiles;
$('reload').onclick = () => openFile(files.findIndex(({ path }) => path === file?.path));
$('restore').onclick = () => restoreDraft().catch(error => status(error.message));
$('save').onclick = saveFile;
$('undo').onclick = undo;
$('redo').onclick = redo;
$('export').onclick = () => {
  try {
    LevelFiles.download(file.path.split('/').pop(), DefinitionFormat.encode(text));
  } catch (error) {
    status(error.message);
  }
};
$('find').onclick = LevelFind.open;
$('check').onclick = LevelFind.check;
$('used').onclick = DefinitionPlaces.used;
$('placed').onclick = () => {
  if (isDirty()) status('Save the definition first.');
  else DefinitionPlaces.placed();
};
$('asText').onchange = rebuild;
$('tagFilter').addEventListener('input', rebuild);
$('text').oninput = () => {
  const end = text.includes('\r\n') || !text.includes('\n') ? '\r\n' : '\n';
  setText($('text').value.replace(/\n/g, end), 'typing');
};
$('keys').onclick = () => $('keysDialog').showModal();
$('keysClose').onclick = () => $('keysDialog').close();
document.addEventListener('keydown', onKey);
window.addEventListener('beforeunload', event => {
  if (isDirty()) event.preventDefault();
});

async function begin() {
  refresh();
  await GameFolder.connect(await GameFolder.get(), status, async handle => {
    folder = handle;
    await listFiles();
    updateTools();
    await GameFolder.openLinked(files, openFile);
  });
}

// What another tab saved is shown here too.
GameFolder.whenSaved(/\.(png|jpg|tga|bmp|sbg|sba|raa|rag|caa|cag|wav|gr2)$/i, () => folder && !busy, async path => {
  await refreshFiles();
  status(`${path.split('/').pop()} was saved in another tab, so the files were read again.`);
});

begin().catch(error => {
  console.error(error);
  status(error.message);
});
