const $ = id => document.getElementById(id);
let folder = null, files = [], file = null, level = null, selection = [], busy = false, opening = 0, copied = [], pasted = 0;

const status = message => { $('status').textContent = message; };
const isDirty = () => Boolean(level) && !LevelHistory.isSaved();
const canLeave = () => !isDirty() || confirm('Discard your unsaved changes?');
const WALL_NAMES = ['Nothing (erase)', 'Group 1', 'Group 2', 'Group 3', 'Group 4'];

// The unsaved level is kept in the browser. It is too large for localStorage.
const Draft = (() => {
  let timer = 0;

  async function store(mode, action) {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('levelEditor', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('drafts');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      return await new Promise((resolve, reject) => {
        const request = action(db.transaction('drafts', mode).objectStore('drafts'));
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    } finally {
      db.close();
    }
  }

  const read = () => store('readonly', drafts => drafts.get('level')).catch(() => null);

  function drop() {
    clearTimeout(timer);
    timer = 0;
    $('restore').hidden = true;
    return store('readwrite', drafts => drafts.delete('level')).catch(() => {});
  }

  function keep() {
    timer ||= setTimeout(() => {
      timer = 0;
      if (isDirty() && file?.handle) store('readwrite', drafts => drafts.put({ path: file.path, folder: folder?.name, bytes: LevelFormat.build(level) }, 'level')).catch(() => {});
    }, 1500);
  }

  async function show() {
    const draft = await read(), usable = draft && draft.folder === folder?.name && !isDirty() && files.some(({ path }) => path === draft.path);
    $('restore').hidden = !usable;
    if (usable) $('restore').textContent = `Restore unsaved changes to ${draft.path.split('/').pop()}`;
  }

  async function restore() {
    const draft = await read(), index = files.findIndex(({ path }) => path === draft?.path);
    if (index < 0 || file?.path !== draft.path && !await openFile(index)) return;
    const { objects, grid } = LevelFormat.parse(draft.bytes);
    level = { ...level, objects, grid };
    selection = [];
    changed();
    status('Restored the unsaved changes from last time. Use Undo to go back to the saved level.');
  }

  return { drop, keep, show, restore };
})();

function title() {
  $('filename').textContent = file ? `${file.path}${isDirty() ? ' (unsaved)' : ''}` : '';
  GameFolder.opened(file?.path, isDirty(), Boolean(file?.handle));
}

function updateTools() {
  const none = !selection.length;
  for (const id of ['copyOf', 'copy', 'remove', 'moveUp', 'moveDown', 'toFront', 'toBack', 'viewCenter', 'hideTag']) $(id).disabled = none;
  for (const id of ['add', 'saveCopy', 'overview', 'export', 'scripts', 'check', 'viewMode', 'fit', 'walls', 'tags', 'tagTypeFilter', 'tagFilter', 'selectFound']) $(id).disabled = !level;
  $('save').disabled = !level || busy;
  $('paste').disabled = !level || !copied.length;
  $('pasteSettings').disabled = none || !copied.length;
  ChangesWindow.update();
  $('undo').disabled = !level || !LevelHistory.canUndo();
  $('redo').disabled = !level || !LevelHistory.canRedo();
  $('duplicate').disabled = $('reload').disabled = !file || busy;
  $('find').disabled = !files.length;
  $('hideTag').textContent = `${selection.length && selection.every(LevelView.isHidden) ? 'Show' : 'Hide'} the object${selection.length > 1 ? 's' : ''}`;
  $('showTags').hidden = !LevelView.hiddenCount();
  $('openModel').hidden = !modelPath();
  ArrangeTools.update();
}

const modelPath = () => selection.length === 1 ? LevelView.modelOf(selection[0]) : null;

// Call after the objects or the walls changed. Changes with the same name that follow quickly are one undo step.
function changed(name, listed = true) {
  LevelHistory.touch(name);
  $('restore').hidden = true;
  Draft.keep();
  if (listed) listObjects();
  refresh();
}

function refresh(fields = true) {
  title();
  if (fields) rebuild();
  updateTools();
  LevelView.refresh();
}

function rebuild() {
  const top = $('fields').scrollTop, active = $('fields').contains(document.activeElement) ? document.activeElement.dataset.property : null;
  $('fields').replaceChildren(...(level ? LevelFields.build(selection) : []));
  $('fields').scrollTop = top;
  if (active) $('fields').querySelector(`[data-property="${CSS.escape(active)}"]`)?.focus({ preventScroll: true });
}

const typeCounts = () => {
  const counts = new Map();
  for (const { type } of level?.objects ?? []) counts.set(type, (counts.get(type) ?? 0) + 1);
  return counts;
};

// The objects that match the search and the chosen type.
function foundObjects() {
  const words = $('tagFilter').value.toLowerCase().split(/\s+/).filter(Boolean), type = $('tagTypeFilter').value;
  return (level?.objects ?? []).filter(object => {
    if (type && object.type !== type) return false;
    if (!words.length) return true;
    const text = `${LevelFields.typeName(object)} ${object.name} ${object.props.map(([, value]) => value).join(' ')}`.toLowerCase();
    return words.every(word => text.includes(word));
  });
}

let listed = [];
function listObjects() {
  const type = $('tagTypeFilter').value, counts = typeCounts(), name = type => LevelFields.typeName({ type });
  $('tagTypeFilter').replaceChildren(new Option('All objects', ''), ...[...counts].sort((a, b) => name(a[0]).localeCompare(name(b[0]))).map(([type, count]) => new Option(`${name(type)} (${count})`, type)));
  $('tagTypeFilter').value = counts.has(type) ? type : '';
  listed = foundObjects();
  $('tags').replaceChildren(...listed.map(object => new Option(`${LevelFields.describe(object)} - ${LevelFields.typeName(object)}`, object.key)));
  showChosen();
}

// Shows what is selected in the list and its place in it.
function showChosen() {
  const list = $('tags'), [first] = selection, at = selection.length === 1 ? listed.findIndex(({ key }) => key === first.key) : -1;
  list.querySelector('[data-extra]')?.remove();
  if (at < 0) {
    const text = selection.length > 1 ? `${selection.length} objects selected` : first ? `${LevelFields.describe(first)} - ${LevelFields.typeName(first)} (not in the search)` : listed.length ? 'Choose an object' : level ? 'Nothing found' : '', extra = new Option(text, '');
    extra.dataset.extra = '';
    extra.hidden = true;
    list.prepend(extra);
    list.selectedIndex = 0;
  } else list.value = first.key;
  $('tagPosition').textContent = `${at + 1} / ${listed.length}`;
  $('tagPrevious').disabled = !listed.length || at === 0;
  $('tagNext').disabled = !listed.length || at === listed.length - 1;
  $('tagCount').textContent = level ? `${listed.length} of ${level.objects.length} objects${selection.length > 1 ? `, ${selection.length} selected` : ''}` : '';
}

function stepObject(by) {
  const at = selection.length ? listed.findIndex(({ key }) => key === selection[0].key) : -1, next = listed[at < 0 ? (by > 0 ? 0 : listed.length - 1) : at + by];
  if (!next) return;
  select([next]);
  LevelView.show([next]);
}

function select(objects) {
  selection = objects;
  LevelHistory.settle();
  LevelHistory.note();
  $('fields').scrollTop = 0;
  showChosen();
  refresh();
}

// Puts changed objects in the place of the old ones with the same key.
function replace(objects, name, listed) {
  const next = new Map(objects.map(object => [object.key, object]));
  if (level.objects.every(object => (next.get(object.key) ?? object) === object)) return;
  level = { ...level, objects: level.objects.map(object => next.get(object.key) ?? object) };
  selection = selection.map(object => next.get(object.key) ?? object);
  changed(name, listed);
}

function changeEach(changesFor) {
  try {
    replace(selection.map(object => LevelFormat.change(object, changesFor(object))));
  } catch (error) {
    status(error.message);
    rebuild();
  }
}

function insert(objects) {
  level = { ...level, objects: [...level.objects, ...objects] };
  selection = objects;
  changed();
  select(objects);
}

function removeSelected() {
  if (!selection.length) return;
  const gone = new Set(selection.map(({ key }) => key)), count = selection.length;
  level = { ...level, objects: level.objects.filter(({ key }) => !gone.has(key)) };
  selection = [];
  changed();
  status(`Removed ${count === 1 ? 'the object' : `${count} objects`}`);
}

function copiesOf(objects, distance) {
  return objects.map(object => object.has('POSITION') ? LevelView.moved(LevelFormat.copy(object), distance, LevelView.isScreen(object) ? distance : -distance) : LevelFormat.copy(object));
}

const duplicateSelected = () => { if (selection.length) insert(copiesOf(selection, Number($('snap').value) || 32)); };

function copySelected() {
  if (!selection.length) return;
  copied = selection;
  pasted = 0;
  updateTools();
  status(`Copied ${copied.length === 1 ? 'the object' : `${copied.length} objects`}. You can also paste into another level.`);
}

// What belongs to one object and not to its settings.
const OWN = /^(TAG|NAME|TYPE|FILE|DEF_FILE|ANIMDIR|POSITION|ROTATION|SCALE|LAYER|BBOX.*|COLLISION_OFFSET|NEXTPATROL|IS_WORLD|IS_HUD|IS_ORTHO)$/;

function pasteSettings() {
  if (!level || !copied.length || !selection.length) return;
  const [source] = copied, fits = selection.filter(({ type }) => type === source.type);
  if (!fits.length) return status(`The copied object is of another type: ${LevelFields.typeName(source)}`);
  try {
    replace(fits.map(object => LevelFormat.change(object, Object.fromEntries(source.props.filter(([name]) => !OWN.test(name.toUpperCase()) && object.has(name))))));
    status(`Pasted the settings of the copied object into ${fits.length === 1 ? 'this one' : `${fits.length} objects`}`);
  } catch (error) {
    status(error.message);
  }
}

function paste() {
  if (level && copied.length) insert(copiesOf(copied, ++pasted * (Number($('snap').value) || 32)));
}

function reorder(front) {
  const chosen = new Set(selection.map(({ key }) => key)), moved = level.objects.filter(({ key }) => chosen.has(key)), others = level.objects.filter(({ key }) => !chosen.has(key));
  level = { ...level, objects: front ? [...others, ...moved] : [...moved, ...others] };
  changed();
}

// Moves the selected objects one place in the list, which is the order they are drawn in.
function moveObjects(by) {
  if (!selection.length) return;
  const chosen = new Set(selection.map(({ key }) => key)), objects = [...level.objects], has = i => objects[i] && chosen.has(objects[i].key);
  for (let i = by < 0 ? 1 : objects.length - 2; i >= 0 && i < objects.length; i -= by) if (has(i) && !has(i + by)) [objects[i], objects[i + by]] = [objects[i + by], objects[i]];
  if (objects.every((object, i) => object === level.objects[i])) return;
  level = { ...level, objects };
  changed('order');
}

// What the definition says and the object does not. The place and size are meant to be different.
const OWN_VALUES = ['BASEID', 'TAG', 'DEF_FILE', 'POSITION', 'ROTATION', 'SCALE', 'LAYER'];

function useDefinition() {
  let count = 0;
  try {
    const objects = selection.map(object => {
      const next = LevelFormat.change(object, LevelWorld.differences(object, OWN_VALUES));
      if (next !== object) count++;
      return next;
    });
    replace(objects);
    status(count ? `Changed ${count === 1 ? 'the object' : `${count} objects`} to the values of the definition. The place, size and tag stay the same.` : 'The object already has the values of its definition.');
  } catch (error) {
    status(error.message);
  }
}

function hideSelected() {
  if (!selection.length) return;
  LevelView.hide(selection, !selection.every(LevelView.isHidden));
  updateTools();
}

function openLevel(bytes, info) {
  const parsed = LevelFormat.parse(bytes);
  file = info;
  level = parsed;
  selection = [];
  LevelWorld.setLevel(info.path);
  LevelView.forget();
  LevelHistory.reset(true);
  $('tagFilter').value = $('tagTypeFilter').value = '';
  $('tagFilter').dispatchEvent(new Event('input'));
  setWalls(false);
  const screens = parsed.objects.filter(LevelView.isScreen).length, world = parsed.objects.filter(object => object.has('POSITION') && !LevelView.isScreen(object)).length;
  LevelView.setMode(screens > world ? 'screen' : 'world');
  listObjects();
  refresh();
}

async function openFile(index) {
  const mine = ++opening, item = files[index], stay = message => {
    $('files').value = files.findIndex(({ path }) => path === file?.path);
    if (message) status(message);
    return false;
  };
  if (busy) return stay('Wait until the level is saved.');
  if (!item) return stay('This level is no longer in the mod folder. Click Refresh to update the list.');
  try {
    const time = (await item.handle.getFile()).lastModified, bytes = await LevelWorld.readBytes(item.handle);
    LevelFormat.parse(bytes);
    if (mine !== opening) return false;
    if (!canLeave()) return stay();
    if (isDirty()) await Draft.drop();
    openLevel(bytes, { path: item.path, handle: item.handle, time });
    $('files').value = index;
    status(`Opened. This is a level from ${ScriptNighty.TITLES[ScriptNighty.gameOf(item.path)]} with ${level.objects.length} objects.`);
    return true;
  } catch (error) {
    return mine === opening && stay(`${item.handle.name} could not be opened. ${error.message}`);
  }
}

async function listFiles() {
  status('Scanning...');
  const found = await LevelFiles.scan(folder);
  await LevelWorld.setFiles(found);
  LevelWorld.setLevel(file?.path);
  files = found.filter(({ path }) => LevelFormat.isLevel(path)).sort((a, b) => a.path.localeCompare(b.path));
  showFiles();
  await Draft.show();
  status(files.length ? `${files.length} levels found` : 'No levels were found. The mod folder needs the files of SpongeBob SquarePants: Nighty Nightmare or Avatar: The Last Airbender.');
}

function showFiles() {
  const search = $('fileFilter').value, names = GameFolder.labels(files);
  $('files').replaceChildren(...files.flatMap((item, i) => {
    if (!GameFolder.matches(item.path, search)) return [];
    const option = new Option(names[i], i);
    option.title = item.path;
    return [option];
  }));
  $('files').value = files.findIndex(({ path }) => path === file?.path);
  SceneEditorsUI.count('files', 'fileCount', files.length, 'levels');
}

async function refreshFiles() {
  if (!folder || busy) return;
  $('refresh').disabled = true;
  try {
    await listFiles();
    LevelView.forget();
    refresh();
    status(`${files.length} levels found. The file lists are up to date.`);
  } catch (error) {
    status(error.message);
  } finally {
    $('refresh').disabled = false;
  }
}

async function saveFile() {
  if (!level || busy) return;
  busy = true;
  updateTools();
  $('files').disabled = true;
  status('Saving...');
  try {
    const time = (await file.handle.getFile()).lastModified, state = level, bytes = LevelFormat.build(state);
    if (file.time && time !== file.time && !confirm(`${file.path} was changed by another program after you opened it. Save anyway and lose those changes?`)) return status('Not saved');
    await LevelFiles.write(file.handle, bytes);
    file.time = (await file.handle.getFile()).lastModified;
    if (level === state) {
      LevelHistory.markSaved();
      await Draft.drop();
    }
    status(`Saved ${file.path}`);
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

function freePath(path) {
  const taken = new Set(files.map(item => item.path.toLowerCase())), start = path.replace(/\d+$/, '');
  for (let i = 2; ; i++) if (!taken.has(`${start}${i}`.toLowerCase())) return `${start}${i}`;
}

// Writes a copy of the open level, and of its scripts when the user wants that. Returns the path.
async function writeCopy(question) {
  const path = prompt(question, freePath(file.path))?.trim().replaceAll('\\', '/').replace(/^\/+/, '');
  if (!path) return null;
  if (!LevelFormat.isLevel(path) || path.split('/').some(part => !part || part === '.' || part === '..' || /[:*?"<>|]/.test(part))) throw new Error('A level needs a name without an extension, in a folder called Levelfile.');
  const handle = await LevelFiles.create(folder, path);
  if (!handle) throw new Error('That file already exists. Choose another name.');
  await LevelFiles.write(handle, LevelFormat.build(level));
  const own = LevelWorld.scripts().filter(({ common }) => !common), from = LevelWorld.scriptFolder();
  if (own.length && confirm(`Copy the ${own.length} scripts of this level for the new level too?`)) {
    LevelWorld.setLevel(path);
    const to = LevelWorld.scriptFolder();
    LevelWorld.setLevel(file.path);
    for (const script of own) {
      const target = await LevelFiles.create(folder, to + script.path.slice(from.length));
      if (target) await LevelFiles.write(target, await LevelWorld.readBytes(script.handle));
    }
  }
  await listFiles();
  return path;
}

async function saveCopy(open) {
  if (!level || busy || open && !canLeave()) return;
  try {
    const path = await writeCopy(`Path of the new level inside the mod folder:`);
    if (!path) return;
    if (open) {
      LevelHistory.markSaved();
      await Draft.drop();
      await openFile(files.findIndex(item => item.path === path));
      status(`Saved and opened ${path}. A script opens it with: loadlevel ${path.split('/').slice(-3).join('/')} false 0.001`);
    } else {
      refresh();
      status(`Saved a copy as ${path}. The open level is unchanged.`);
    }
  } catch (error) {
    status(`The copy could not be saved: ${error.message}`);
  }
}

const exportFile = () => LevelFiles.download(file.path.split('/').pop(), LevelFormat.build(level));

function placedDefs() {
  return LevelWorld.allDefs().filter(({ values }) => LevelWorld.PLACED.includes(LevelWorld.typeOf(values.get('BASEID')))).sort((a, b) => a.path.localeCompare(b.path));
}

function showDefs() {
  const defs = placedDefs(), groups = new Map();
  defs.forEach((def, i) => {
    const parts = def.path.split('/'), folderName = parts.at(-2), kind = LevelFields.typeName({ type: LevelWorld.typeOf(def.values.get('BASEID')) });
    if (!GameFolder.matches(`${def.path} ${kind} ${def.values.get('NAME') ?? ''}`, $('addSearch').value)) return;
    if (!groups.has(folderName)) groups.set(folderName, []);
    groups.get(folderName).push(new Option(`${parts.at(-1).replace(/\.def$/i, '')} - ${kind}`, i));
  });
  $('addList').replaceChildren(...[...groups].map(([name, options]) => {
    const group = document.createElement('optgroup');
    group.label = name;
    group.append(...options);
    return group;
  }));
  if ($('addList').options.length) $('addList').selectedIndex = 0;
  showDef();
}

function showDef() {
  const def = placedDefs()[$('addList').value];
  $('addUse').disabled = !def;
  $('addInfo').textContent = def ? `${LevelFields.typeName({ type: LevelWorld.typeOf(def.values.get('BASEID')) })}. ${def.values.get('FILE') ?? ''}` : 'Nothing was found.';
  LevelFiles.preview($('addPreview'), def?.values.get('FILE'));
}

async function addObject() {
  const def = placedDefs()[$('addList').value];
  if (!def || busy) return;
  const target = file, [x, y] = LevelView.centre();
  $('addUse').disabled = true;
  $('addInfo').textContent = 'Reading the levels of the game for an example...';
  try {
    let object = await LevelWorld.create(def, level.objects);
    if (file !== target) return;
    const step = Number($('snap').value) || 0, near = value => step ? Math.round(value / step) * step : Math.round(value), screen = LevelView.isScreen(object);
    if (screen === (LevelView.mode() === 'screen')) object = LevelFormat.change(object, { POSITION: LevelFormat.vector([near(x), near(y), screen ? 0 : 500]) });
    $('addDialog').close();
    insert([object]);
    LevelView.show([object]);
    status(`Added ${LevelFields.describe(object)}`);
  } catch (error) {
    $('addInfo').textContent = error.message;
  } finally {
    $('addUse').disabled = false;
  }
}

// Opens a script in the Script Editor. One that is not there yet is made for this level.
function openScript(name) {
  const item = LevelWorld.script(name);
  if (!item && !/^[\w-]+$/.test(name)) return status('The name of a script can only have letters, numbers, - and _.');
  window.open(`ScriptEditor.html${item ? GameFolder.linkTo(item.path) : `?new=${encodeURIComponent(`${LevelWorld.scriptFolder()}${name}.txt`)}`}`);
}

function setWalls(on) {
  LevelView.setTool(on ? 'walls' : 'select');
  $('walls').setAttribute('aria-pressed', on);
  $('walls').classList.toggle('pressed', on);
  $('wallTools').hidden = !on;
  if (on && LevelView.mode() !== 'world') LevelView.setMode('world');
}

const KEYS = [
  ['Ctrl+S', 'Save'], ['Ctrl+F', 'Find and replace'], ['Ctrl+Z, Ctrl+Y', 'Undo, redo'], ['Ctrl+C, Ctrl+V', 'Copy or paste objects, also between levels'], ['Ctrl+Shift+V', 'Paste only the settings of the copied object'], ['Ctrl+D', 'Duplicate'], ['Ctrl+A', 'Select every object that was found'], ['Alt+Left, Alt+Right', 'Previous or next object'], ['Alt+Up, Alt+Down', 'Move the object up or down in the list'], ['Delete', 'Remove'],
  ['Arrow keys', 'Move the selected objects, faster with Shift'], ['[ and ]', 'Turn the selected objects'], ['F', 'Go to the object'], ['H', 'Hide or show'], ['Home', 'Show everything'], ['Esc', 'Select nothing, stop editing walls, or put back what you are dragging'],
  ['Shift and drag', 'Select with a box'], ['Shift while turning', 'Turn in steps of 15 degrees'], ['Ctrl and a corner', 'Change the width and height separately'], ['Right mouse button', 'Move the view'], ['Scroll', 'Zoom']
];

function turnSelected(amount) {
  replace(selection.filter(object => object.has('ROTATION')).map(object => {
    const rotation = LevelFormat.numbers(object.get('ROTATION'), 3), at = object.solid ? 1 : 2;
    rotation[at] = ((rotation[at] + amount) % 360 + 360) % 360;
    return LevelFormat.change(object, { ROTATION: LevelFormat.vector(rotation) });
  }), 'turn', false);
}

function onKey(event) {
  if (document.querySelector('dialog[open]')) return;
  if (LevelView.isDragging()) {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    LevelView.drop();
    if (LevelHistory.cancel()) status('Put back where it was');
    return;
  }
  const key = event.key.toLowerCase(), control = event.ctrlKey || event.metaKey, typing = event.target.matches('input:not([type="checkbox"]), textarea, select');
  if (control && key === 's') {
    event.preventDefault();
    document.activeElement?.blur();
    return void saveFile();
  }
  if (control && key === 'f') {
    event.preventDefault();
    if (files.length) LevelFind.open();
    return;
  }
  if (!level || typing && !(event.altKey && event.target.matches('select'))) return;
  const act = action => {
    event.preventDefault();
    action();
  };
  if (control) {
    if (key === 'z') act(event.shiftKey ? LevelHistory.redo : LevelHistory.undo);
    else if (key === 'y') act(LevelHistory.redo);
    else if (key === 'c' && !String(getSelection())) act(copySelected);
    else if (key === 'v') act(event.shiftKey ? pasteSettings : paste);
    else if (key === 'd') act(duplicateSelected);
    else if (key === 'a') act(() => select(foundObjects()));
    return;
  }
  if (event.altKey) {
    if (key === 'arrowleft' || key === 'arrowright') act(() => stepObject(key === 'arrowleft' ? -1 : 1));
    else if (key === 'arrowup' || key === 'arrowdown') act(() => moveObjects(key === 'arrowup' ? -1 : 1));
    return;
  }
  const inView = event.target === $('view') || event.target === document.body, step = (Number($('snap').value) || 1) * (event.shiftKey ? 10 : 1), side = LevelView.mode() === 'screen' ? -1 : 1;
  const way = { arrowleft: [-step, 0], arrowright: [step, 0], arrowup: [0, step * side], arrowdown: [0, -step * side] }[key];
  if (way && inView && selection.length) act(() => replace(selection.filter(object => object.has('POSITION')).map(object => LevelView.moved(object, ...way)), 'move', false));
  else if (key === 'delete') act(removeSelected);
  else if (key === '[' || key === ']') act(() => turnSelected(key === ']' ? -5 : 5));
  else if (key === 'f') act(() => LevelView.fit(selection.length ? selection : undefined));
  else if (key === 'h') act(hideSelected);
  else if (key === 'home' && inView) act(() => LevelView.fit());
  else if (key === '?') act(() => $('keysDialog').showModal());
  else if (key === 'escape') act(() => LevelView.tool() === 'walls' ? setWalls(false) : select([]));
}

LevelFiles.init({ status });
LevelOverview.init({
  level: () => level, dirty: isDirty, select: objects => { select(objects); LevelView.show(objects); },
  browse: type => {
    $('tagFilter').value = '';
    $('tagTypeFilter').value = type;
    $('tagFilter').dispatchEvent(new Event('input'));
    stepObject(1);
  }
});

// Numbers and switches are not text to search in.
const isText = value => Boolean(value) && !/^(true|false|none|[-\d.,\s]*)$/i.test(value);
LevelFind.init({
  noun: 'level', files: () => files, current: () => level, path: () => file.path, isOpen: item => Boolean(level) && item.path === file.path,
  read: async item => LevelFormat.parse(await LevelWorld.readBytes(item.handle)), write: (item, data) => LevelFiles.write(item.handle, LevelFormat.build(data)),
  look: ({ objects }, fits) => objects.flatMap((object, mark) => {
    const title = `${LevelFields.describe(object)} - ${LevelFields.typeName(object)}`, found = object.props.find(([name, value]) => isText(value) && fits(`${name} ${value}`));
    return found ? [{ title, text: `${found[0]}: ${found[1]}`, mark }] : fits(title) ? [{ title, text: object.get('FILE') ?? '', mark }] : [];
  }),
  replaced: (data, pattern, to) => {
    let count = 0;
    const objects = data.objects.map(object => {
      const changes = Object.fromEntries(object.props.flatMap(([name, value]) => {
        const next = isText(value) ? value.replace(pattern, () => to) : value;
        if (next === value) return [];
        count += value.match(pattern).length;
        return [[name, next]];
      }));
      return LevelFormat.change(object, changes);
    });
    return { count, data: { ...data, objects } };
  },
  apply: data => {
    const next = new Map(data.objects.map(object => [object.key, object]));
    selection = selection.map(({ key }) => next.get(key));
    level = data;
    changed();
  },
  open: item => openFile(files.findIndex(({ path }) => path === item.path)),
  go: mark => {
    const object = level.objects[mark];
    if (!object) return;
    select([object]);
    LevelView.show([object]);
  },
  // Files are looked up from the place of the level, so that is set for a moment.
  check: (data, path, missing) => {
    LevelWorld.setLevel(path);
    try {
      return LevelCheck.run(data, missing).map(({ object, text }) => ({ title: `${LevelFields.describe(object)} - ${LevelFields.typeName(object)}`, text, mark: data.objects.indexOf(object) }));
    } finally {
      LevelWorld.setLevel(file?.path);
    }
  },
  saved: refreshFiles
});
LevelWorld.init({ redraw: LevelView.refresh });
// What is different from the saved level or another one.
ChangesWindow.init({
  noun: 'level', status, isOpen: () => Boolean(level), file: () => file, files: () => files, read: bytes => LevelFormat.parse(bytes),
  compare: other => {
    const titleOf = object => `${LevelFields.describe(object)} - ${LevelFields.typeName(object)}`, show = object => {
      select([object]);
      LevelView.show([object]);
    };
    const { pairs, gone, fresh, order } = ChangesWindow.match(other.objects, level.objects, object => ({ type: object.type, name: object.get('TAG'), values: new Map(object.props.map(([name, value]) => [name.toUpperCase(), value])) }));
    const cells = level.grid.reduce((sum, value, i) => sum + (value !== other.grid[i]), 0);
    return [
      ...cells ? [{ kind: 'changed', title: 'Walls', details: [`${cells} ${cells === 1 ? 'cell is' : 'cells are'} different`], back: () => {
        level = { ...level, grid: other.grid.slice() };
        changed('', false);
      } }] : [],
      ...pairs.filter(({ details }) => details.length).map(({ from, to, details }) => ({ kind: 'changed', title: titleOf(to), details, go: () => show(to), back: () => replace([{ ...LevelFormat.copy(from), key: to.key }]) })),
      ...fresh.map(object => ({ kind: 'new', title: titleOf(object), go: () => show(object), back: () => {
        level = { ...level, objects: level.objects.filter(({ key }) => key !== object.key) };
        selection = selection.filter(({ key }) => key !== object.key);
        changed();
      } })),
      ...gone.map(object => ({ kind: 'gone', title: titleOf(object), back: () => {
        level = { ...level, objects: level.objects.toSpliced(ChangesWindow.placeFor(object, other.objects, level.objects, pairs), 0, LevelFormat.copy(object)) };
        changed();
      } })),
      ...ChangesWindow.orderOf(level.objects, order, 'objects', objects => {
        level = { ...level, objects };
        changed();
      })
    ];
  }
});
LevelHistory.init({
  state: () => ({ objects: level?.objects, grid: level?.grid, selection: selection.map(({ key }) => key) }),
  restore: ({ objects, grid, selection: keys }) => {
    level = { ...level, objects, grid };
    selection = objects.filter(({ key }) => keys.includes(key));
    if (isDirty()) Draft.keep();
    else Draft.drop();
    listObjects();
    refresh();
  }
});
LevelView.init({
  canvas: $('view'), level: () => level, selection: () => selection, snap: () => Math.max(0, Number($('snap').value) || 0),
  select: objects => select(objects), edit: (objects, name) => replace(objects, name, false), settle: LevelHistory.settle,
  paint: grid => {
    if (grid.every((value, i) => value === level.grid[i])) return;
    level = { ...level, grid };
    changed('', false);
  },
  hover: (x, y, mode) => {
    const at = mode === 'world' ? LevelFormat.cellIndex(...LevelFormat.cellAt(x, y)) : -1, value = at < 0 ? 0 : level.grid[at];
    $('cell').textContent = `x ${Math.round(x)}, y ${Math.round(y)}${value ? `, wall group ${value}` : ''}`;
  },
  modeChanged: mode => { $('viewMode').value = mode; }
});
LevelFields.init({
  level: () => level, path: () => file?.path ?? '', status, rebuild, chooseFile: LevelFiles.choose, preview: LevelFiles.show, play: LevelFiles.play, openScript, changeEach,
  extra: objects => objects.some(object => LevelWorld.def(object.get('DEF_FILE') ?? '')) ? [Object.assign(document.createElement('button'), { type: 'button', textContent: 'Use the values of the definition', title: 'The game does not read the definition again for objects that are already in a level. The place, size and tag stay the same.', onclick: useDefinition })] : [],
  change: (name, value) => changeEach(() => ({ [name]: value })), select: objects => { select(objects); LevelView.show(objects); },
  propertyNames: object => [...new Set(level.objects.filter(({ solid, flat }) => solid === object.solid && flat === object.flat).flatMap(({ props }) => props.map(([name]) => name.toUpperCase())))].sort(),
  usualValue: (object, name) => {
    const counts = new Map();
    for (const other of level.objects) if (other.type === object.type && other.has(name)) counts.set(other.get(name), (counts.get(other.get(name)) ?? 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
  }
});

// Settings of the page that are kept for the next time.
const SETTINGS = 'levelEditorView';
function remembered() {
  try {
    return JSON.parse(localStorage.getItem(SETTINGS)) ?? {};
  } catch {
    return {};
  }
}

function remember(values) {
  try {
    localStorage.setItem(SETTINGS, JSON.stringify({ ...remembered(), ...values }));
  } catch {
    // Without storage the page starts with the usual settings.
  }
}

function setFocus(view) {
  $('boxes').classList.toggle('viewFocus', view);
  $('swap').textContent = view ? 'Focus on the main box' : 'Focus on the 2D viewport';
}

const LAYERS = [['floor', 'Background'], ['models', 'Models'], ['front', 'In front'], ['hidden', 'Triggers and invisible objects'], ['patrol', 'Patrol points'], ['walls', 'Walls']];
$('layers').append(...LAYERS.map(([name, text]) => {
  const label = document.createElement('label'), input = document.createElement('input');
  input.type = 'checkbox';
  input.checked = LevelView.layers[name] = remembered().layers?.[name] ?? LevelView.layers[name];
  input.onchange = () => {
    LevelView.layers[name] = input.checked;
    remember({ layers: { ...LevelView.layers } });
    LevelView.refresh();
  };
  label.append(input, text);
  return label;
}));
$('brushValue').append(...WALL_NAMES.map((name, value) => new Option(name, value)));
$('brushValue').value = 1;
$('wallLegend').append(...LevelView.WALLS.slice(1).map((colour, i) => {
  const item = document.createElement('span');
  item.style.color = colour;
  item.textContent = `■ ${WALL_NAMES[i + 1]}`;
  return item;
}), 'A script can turn a group off with: setcollisiongrid 2 0');
$('keysList').append(...KEYS.flatMap(([keys, text]) => [Object.assign(document.createElement('dt'), { textContent: keys }), Object.assign(document.createElement('dd'), { textContent: text })]));

// Lining up and rows of copies. Up is more in the level, and less on the screen.
const hasPlace = object => object.has('POSITION') && object.has('SCALE');
function repeatSelected(count, { x = 0, y = 0 }) {
  const objects = selection.filter(hasPlace), down = LevelView.isScreen(objects[0]) ? 1 : -1;
  insert(Array.from({ length: count }, (_, i) => objects.map(object => LevelView.moved(LevelFormat.copy(object), x * (i + 1), y * (i + 1) * down))).flat());
  status(`Made ${count * objects.length === 1 ? 'one copy' : `${count * objects.length} copies`}. Use Undo to remove them.`);
}
ArrangeTools.init($('arrange'), {
  status, repeat: repeatSelected,
  kinds: () => [false, true].map(screen => ({
    items: selection.filter(object => hasPlace(object) && LevelView.isScreen(object) === screen).map(item => ({ item, places: LevelView.extentOf(item) })),
    axes: [
      { key: 'x', names: { low: 'Left sides', middle: 'Middles, left / right', high: 'Right sides', even: 'The same space between them, left / right' } },
      { key: 'y', names: { [screen ? 'low' : 'high']: 'Top sides', middle: 'Middles, up / down', [screen ? 'high' : 'low']: 'Bottom sides', even: 'The same space between them, up / down' } }
    ]
  })),
  ways: () => {
    const objects = selection.filter(hasPlace);
    return objects.length && objects.every(object => LevelView.isScreen(object) === LevelView.isScreen(objects[0])) ? [{ key: 'x', name: 'Right', step: LevelView.isScreen(objects[0]) ? 50 : 200 }, { key: 'y', name: 'Down', step: 0 }] : null;
  },
  move: moves => replace(moves.map(([object, { x = 0, y = 0 }]) => LevelView.moved(object, x, y)))
});

$('files').onchange = () => openFile(Number($('files').value));
$('fileFilter').oninput = showFiles;
$('refresh').onclick = refreshFiles;
$('reload').onclick = () => openFile(files.findIndex(({ path }) => path === file?.path));
$('duplicate').onclick = () => saveCopy(true);
$('saveCopy').onclick = () => saveCopy(false);
$('restore').onclick = () => Draft.restore().catch(error => status(error.message));
$('save').onclick = saveFile;
$('export').onclick = exportFile;
$('undo').onclick = LevelHistory.undo;
$('redo').onclick = LevelHistory.redo;
$('scripts').onclick = () => window.open(`ScriptEditor.html?find=${encodeURIComponent(LevelWorld.scriptFolder())}`);
$('check').onclick = LevelFind.check;
$('find').onclick = LevelFind.open;
$('overview').onclick = LevelOverview.open;
$('swap').onclick = () => {
  const view = !$('boxes').classList.contains('viewFocus');
  setFocus(view);
  remember({ view });
};
$('tagFilter').addEventListener('input', listObjects);
$('tagFilter').onkeydown = event => {
  if (event.key !== 'Enter' || !listed.length) return;
  event.preventDefault();
  stepObject(1);
};
$('tagTypeFilter').onchange = () => {
  listObjects();
  if (listed.length && !selection.some(object => listed.includes(object))) stepObject(1);
};
$('tagPrevious').onclick = () => stepObject(-1);
$('tagNext').onclick = () => stepObject(1);
$('selectFound').onclick = () => select(foundObjects());
$('tags').onchange = () => {
  const objects = level.objects.filter(({ key }) => String(key) === $('tags').value);
  select(objects);
  LevelView.show(objects);
};
$('add').onclick = () => {
  $('addSearch').value = '';
  showDefs();
  $('addDialog').showModal();
};
$('addSearch').oninput = showDefs;
$('addList').onchange = showDef;
$('addList').ondblclick = $('addUse').onclick = addObject;
$('addCancel').onclick = () => $('addDialog').close();
$('copyOf').onclick = duplicateSelected;
$('copy').onclick = copySelected;
$('paste').onclick = paste;
$('pasteSettings').onclick = pasteSettings;
$('snap').addEventListener('input', LevelView.refresh);
$('remove').onclick = removeSelected;
$('toFront').onclick = () => reorder(true);
$('toBack').onclick = () => reorder(false);
$('moveUp').onclick = () => moveObjects(-1);
$('moveDown').onclick = () => moveObjects(1);
$('viewMode').onchange = () => {
  if ($('viewMode').value === 'screen') setWalls(false);
  LevelView.setMode($('viewMode').value);
};
$('animate').onchange = () => {
  LevelView.animate($('animate').checked);
  remember({ animate: $('animate').checked });
};
$('openModel').onclick = () => window.open(`ModelEditor.html${GameFolder.linkTo(modelPath())}`);
$('fit').onclick = () => LevelView.fit();
$('viewCenter').onclick = () => {
  LevelView.show(selection);
  LevelView.fit(selection);
};
$('hideTag').onclick = hideSelected;
$('showTags').onclick = () => {
  LevelView.showAll();
  updateTools();
};
$('walls').onclick = () => setWalls(LevelView.tool() !== 'walls');
$('brushValue').onchange = () => LevelView.setBrush({ value: Number($('brushValue').value) });
$('brushSize').onchange = () => {
  $('brushSize').value = Math.max(1, Math.min(32, Math.round($('brushSize').valueAsNumber) || 1));
  LevelView.setBrush({ size: Number($('brushSize').value) });
};
$('keys').onclick = () => $('keysDialog').showModal();
$('keysClose').onclick = () => $('keysDialog').close();
document.addEventListener('keydown', onKey);
window.addEventListener('beforeunload', event => {
  if (isDirty()) event.preventDefault();
});

// The Definition Editor links here with something to look for in the level.
function lookFor(text) {
  window.history.replaceState(null, '', location.pathname + location.hash);
  $('tagFilter').value = text;
  $('tagFilter').dispatchEvent(new Event('input'));
  stepObject(1);
}

async function start() {
  const { view = true, animate } = remembered(), asked = new URLSearchParams(location.search).get('find');
  setFocus(view);
  $('animate').checked = Boolean(animate);
  LevelView.animate($('animate').checked);
  updateTools();
  if (level === null) rebuild();
  await GameFolder.connect(await GameFolder.get(), status, async handle => {
    folder = handle;
    await listFiles();
    await GameFolder.openLinked(files, openFile);
    updateTools();
    if (asked && level) lookFor(asked);
  });
}

// What another tab saved is shown here too.
GameFolder.whenSaved(/\.(png|jpg|tga|bmp|sbg|sba|raa|rag|caa|cag|wav|gr2|def)$/i, () => folder && !busy, async path => {
  await refreshFiles();
  status(`${path.split('/').pop()} was saved in another tab, so the files were read again.`);
});

start().catch(error => {
  console.error(error);
  status(error.message);
});
