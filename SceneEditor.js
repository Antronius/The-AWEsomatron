const $ = id => document.getElementById(id);
const SCENES = /\.(sb4|sb5|car|brt)$/i;
let folder = null, files = [], programs = [], file = null, scene = null, current = null, dirty = false, selected = -1, busy = false, copied = null, opening = 0;

const remembered = () => {
  try {
    return JSON.parse(localStorage.getItem('sceneEditor')) ?? {};
  } catch {
    return {};
  }
};
const remember = values => localStorage.setItem('sceneEditor', JSON.stringify({ ...remembered(), ...values }));

const status = message => { $('status').textContent = message; };
const SINGLE = ['SCEN', 'CAMR', 'MUSC', 'EVNT', 'SHOW', 'RAW'];
const canLeave = () => {
  if (dirty && !confirm('Discard your unsaved changes?')) return false;
  return true;
};
let draftTimer = 0;

function readDraft() {
  try {
    return JSON.parse(localStorage.getItem('sceneDraft'));
  } catch {
    return null;
  }
}

function dropDraft() {
  clearTimeout(draftTimer);
  draftTimer = 0;
  localStorage.removeItem('sceneDraft');
  showDraft();
}

function keepDraft() {
  clearTimeout(draftTimer);
  draftTimer = 0;
  if (!dirty || !scene || !file?.handle) return;
  try {
    const bytes = SceneFormat.build(scene);
    let text = '';
    for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
    localStorage.setItem('sceneDraft', JSON.stringify({ path: file.path, folder: folder?.name, data: btoa(text) }));
  } catch {
    return;
  }
}

function showDraft() {
  const draft = readDraft(), usable = draft && draft.folder === folder?.name && !dirty && files.some(({ path }) => path === draft.path);
  $('restore').hidden = !usable;
  $('restore').textContent = usable ? `Restore unsaved changes to ${draft.path.split('/').pop()}` : '';
}

async function restoreDraft() {
  const draft = readDraft(), index = files.findIndex(({ path }) => path === draft?.path);
  if (index < 0 || (file?.path !== draft.path || !scene) && !await openFile(index)) return;
  try {
    const { elements } = SceneFormat.parse(Uint8Array.from(atob(draft.data), letter => letter.charCodeAt(0)), draft.path);
    replaceElements(elements);
    status('Restored the unsaved changes from last time. Use Undo to go back to the saved scene.');
  } catch (error) {
    status(error.message);
  }
}

function replaceElements(elements) {
  const index = Math.max(0, scene.elements.indexOf(current));
  SceneView.keepHidden(scene.elements, elements);
  scene.elements = elements;
  current = elements[Math.min(index, elements.length - 1)];
  changed(true);
  rebuild();
  loadImages(false);
}

function title() {
  $('filename').textContent = file ? `${file.path}${dirty ? ' (unsaved)' : ''}` : '';
  GameFolder.opened(file?.path, dirty, Boolean(file?.handle));
}

function changed(renamed) {
  if (!dirty) status('Unsaved changes');
  dirty = true;
  title();
  $('restore').hidden = true;
  draftTimer ||= setTimeout(keepDraft, 1000);
  if (renamed) listTags();
  SceneGroup.note();
  SceneView.refresh();
  SceneHistory.touch();
  SceneNavigator.sync();
}

const KEYS = [
  ['Ctrl+S', 'Save'], ['Ctrl+F', 'Find in this scene or every scene'], ['Ctrl+Z, Ctrl+Y', 'Undo, redo'], ['Ctrl+C, Ctrl+V', 'Copy or paste the tag, also in another tab of the browser'], ['Ctrl+Shift+V', 'Paste only the settings of the copied tag'], ['Ctrl+D', 'Duplicate the tag'],
  ['Alt+Up, Alt+Down', 'Move the tag up or down in its list'], ['Alt+Left, Alt+Right', 'Browse tags of the selected type'], ['Arrow keys', 'Move the element in the viewport, faster with Shift'], ['Page Up, Page Down', 'Raise or lower a cube'], ['[ and ]', 'Turn a cube'],
  ['Ctrl and click', 'Select one more tag, or take it out'], ['Ctrl and drag', 'Select with a box'], ['Ctrl+A', 'Select every tag that was found'],
  ['F', 'Centre on the tag'], ['H', 'Hide or show the tag in the viewport'], ['Delete', 'Remove the tag'], ['Right mouse button', 'Look around in 3D, or slide the view with Shift'], ['Scroll', 'Zoom'], ['Esc', 'Stop picking a square, put back what you are dragging, or select only one tag']
];

const sameTags = () => scene.elements.map((element, i) => i).filter(i => scene.elements[i].tag === current.tag);

function moveTag(step) {
  const same = sameTags(), at = same.indexOf(scene.elements.indexOf(current)), other = same[at + step];
  if (other === undefined) return;
  const elements = scene.elements, from = same[at];
  [elements[from], elements[other]] = [elements[other], elements[from]];
  changed(true);
  updateTools();
  status(`Moved to place ${at + step + 1} of ${same.length}. When names are alike, the game uses the first one.`);
}

// The model file of the selected tag, if it has one.
const modelPath = () => current && !SceneFormat.FLAT.includes(current.tag) && !['CAMR', 'LITE', 'PART', 'SCEN'].includes(current.tag) ? SceneMeshes.pathOf(current.file) : null;

function updateTools() {
  $('openModel').hidden = !modelPath();
  const same = current ? sameTags() : [], at = same.indexOf(scene?.elements.indexOf(current));
  $('moveUp').disabled = at < 1;
  $('moveDown').disabled = at < 0 || at === same.length - 1;
  $('hideTag').disabled = !current || current.x === undefined && current.tag !== 'SPOT';
  $('hideTag').textContent = `${current && SceneGroup.all().every(SceneView.isHidden) ? 'Show' : 'Hide'} the tag${SceneGroup.isMany() ? 's' : ''}`;
  $('showTags').hidden = !scene?.elements.some(SceneView.isHidden);
  $('selectFound').disabled = !scene;
  ArrangeTools.update();
}

function hideTag() {
  const all = SceneGroup.all(), hidden = all.every(SceneView.isHidden);
  all.filter(element => SceneView.isHidden(element) === hidden).forEach(SceneView.hide);
  updateTools();
}

// True when the tag has every word of the search.
function isFound(element) {
  const words = $('tagFilter').value.toLowerCase().split(/\s+/).filter(Boolean), found = `${SceneFields.TYPES[element.tag][0]} ${element.tag} ${SceneFields.nameOf(element)} ${element.label ?? ''}`.toLowerCase();
  return words.every(word => found.includes(word));
}

function selectFound() {
  const type = $('tagTypeFilter').value, found = scene.elements.filter(element => (!type || element.tag === type) && isFound(element) && SceneView.canJoin(element));
  if (!found.length) return status('Nothing was found that can be selected together. Only tags with a place can be.');
  const first = found.includes(current) ? current : found[0];
  select(first, found.filter(element => element !== first));
  status(`Selected ${found.length === 1 ? 'one tag' : `${found.length} tags`}`);
}

function countTags() {
  SceneEditorsUI.count('tags', 'tagCount', scene?.elements.length ?? 0, 'tags');
  if (SceneGroup.isMany()) $('tagCount').textContent += `, ${SceneGroup.all().length} selected`;
}

function listTags() {
  const groups = new Map();
  (scene?.elements ?? []).forEach((element, i) => {
    if (element !== current && !isFound(element)) return;
    if (!groups.has(element.tag)) groups.set(element.tag, []);
    groups.get(element.tag).push([element, i]);
  });
  const numbers = SceneEditorsUI.numbers(scene?.elements ?? [], SceneFields.nameOf);
  $('tags').replaceChildren(...Object.entries(SceneFields.TYPES).filter(([tag]) => groups.has(tag)).map(([tag, [name]]) => {
    const group = document.createElement('optgroup');
    group.label = `${name} (${tag})`;
    groups.get(tag).forEach(([element, i]) => {
      const detail = SceneFields.nameOf(element);
      group.append(new Option(`${name}${detail ? `: ${detail}` : ''}${numbers.get(element)}`, i));
    });
    return group;
  }));
  $('tags').value = scene ? scene.elements.indexOf(current) : '';
  countTags();
}

// "more" are other tags that are selected together with this one.
function select(element, more = []) {
  current = element;
  SceneGroup.set(more);
  SceneHistory.settle();
  SceneView.pickSquare(null);
  if ($('tagFilter').value) listTags();
  $('tags').value = scene ? scene.elements.indexOf(element) : '';
  countTags();
  rebuild();
  $('fields').scrollTop = 0;
  SceneNavigator.sync();
}

function rebuild() {
  const top = $('fields').scrollTop;
  $('fields').replaceChildren(...(scene ? [SceneGroup.hint(), ...SceneFields.build(current)] : []).filter(Boolean));
  $('fields').scrollTop = top;
  $('removeTag').disabled = !current || ['SCEN', 'CAMR'].includes(current.tag);
  $('copyOf').disabled = !current || SINGLE.includes(current.tag);
  $('copyTag').disabled = !current || ['SCEN', 'SHOW', 'RAW'].includes(current.tag);
  $('pasteTag').disabled = !scene || !copied;
  $('pasteSettings').disabled = !current || !copied;
  updateTools();
  SceneView.refresh();
  SceneNavigator.sync();
}

function render() {
  title();
  $('save').disabled = $('export').disabled = busy || !scene;
  $('savePicture').disabled = !scene;
  $('reloadScene').disabled = busy || !file?.handle;
  $('saveCopy').disabled = busy || !scene || !folder;
  $('tags').disabled = $('newTag').disabled = $('tagFilter').disabled = $('loadImages').disabled = $('checkScene').disabled = !scene;
  ChangesWindow.update();
  $('viewMode').disabled = !scene || SceneWorld.isInventoryScene(scene);
  $('places').hidden = !scene || scene.game === 'car';
  $('combine').hidden = scene?.game === 'car';
  updateHistory();
  $('hint').textContent = scene ? SceneWorld.isInventoryScene(scene) ? 'The game places the slots and the items by itself. This shows how a full inventory looks.' : 'Click to select, click again for what is behind it, and drag to move. Hold Ctrl to select more tags, or drag a box around them. Drag the red, green and blue handles to move a cube along one line, and the yellow one to turn it. Drag with the right mouse button to look around in 3D, hold Shift to slide the view, and scroll to zoom. The arrow keys take small steps, and [ and ] turn the cube.' : 'Choose a scene from the list.';
  listTags();
  rebuild();
}

function openScene(bytes, info) {
  const parsed = SceneFormat.parse(bytes, info.path);
  if (dirty) dropDraft();
  $('tagFilter').value = '';
  SceneView.pickSquare(null);
  file = info;
  scene = parsed;
  SceneGroup.set([]);
  current = scene.elements.find(({ tag }) => tag === 'CAMR') ?? scene.elements[0];
  dirty = false;
  SceneHistory.reset(true);
  SceneView.setView('game');
  render();
  $('fields').scrollTop = 0;
  loadImages(false);
}

const readBytes = async handle => new Uint8Array(await (await handle.getFile()).arrayBuffer());

const changedAt = async handle => (await handle.getFile()).lastModified;

async function openFile(index) {
  const mine = ++opening, stay = message => {
    $('files').value = selected;
    if (message) status(message);
    return false;
  };
  const item = files[index];
  if (busy) return stay('Wait until the scene is saved.');
  if (!item) return stay('This scene is no longer in the mod folder. Click Refresh to update the list.');
  try {
    const { handle, path } = item, time = await changedAt(handle), bytes = await readBytes(handle);
    SceneFormat.parse(bytes, path);
    if (mine !== opening) return false;
    if (busy || !canLeave()) return stay();
    openScene(bytes, { path, handle, time });
    selected = files.findIndex(other => other.path === path);
    $('files').value = selected;
    status(`Opened. This is a scene from ${SceneFormat.GAMES[scene.game].name}`);
    return true;
  } catch (error) {
    return mine === opening && stay(`${item.handle.name} could not be opened. ${error.message}`);
  }
}

const openItem = item => openFile(files.findIndex(({ path }) => path === item.path));

// Pictures load by themselves when a scene opens. Only then the message is added to the one that is already there.
const addStatus = text => status(/^Opened/.test($('status').textContent) ? `${$('status').textContent.replace(/\.$/, '')}. ${text}` : text);

async function loadImages(reload) {
  const target = scene;
  const paths = scene.elements.filter(({ tag }) => ['2DOB', '2DAN', 'SPOT', 'MOVI'].includes(tag)).map(element => element.file).filter(Boolean);
  $('loadImages').disabled = true;
  if (reload) status('Loading images...');
  try {
    const missing = await SceneImages.load(paths, reload);
    if (scene !== target) return;
    const total = new Set(paths.map(path => path.toLowerCase())).size;
    if (!reload) {
      if (missing.length) addStatus(`${missing.length} of ${total} pictures are not in the mod folder.`);
    } else status(missing.length ? `Loaded ${total - missing.length} of ${total} images. Not found or unreadable: ${missing.join(', ')}` : `Loaded ${total} images`);
  } finally {
    $('loadImages').disabled = !scene;
    SceneView.refresh();
  }
}

async function scan(dir, path = '', scenes = [], assets = [], world = [], exes = [], models = [], omts = []) {
  for await (const entry of dir.values()) {
    if (entry.kind === 'directory') await scan(entry, `${path}${entry.name}/`, scenes, assets, world, exes, models, omts);
    else if (SCENES.test(entry.name)) {
      if (!SceneWorld.isSavedGame(path + entry.name)) scenes.push({ path: path + entry.name, handle: entry });
    }
    else if (/\.(grn|gr2)$/i.test(entry.name)) {
      const item = { path: path + entry.name, handle: entry };
      models.push(item);
      if (SceneImages.kindOf(entry.name)) assets.push({ ...item, kind: 'model' });
    }
    else if (/\.omt$/i.test(entry.name)) omts.push({ path: path + entry.name, handle: entry });
    else if (/\.exe$/i.test(entry.name)) exes.push({ path: path + entry.name, handle: entry });
    else {
      const kind = SceneImages.kindOf(entry.name);
      const part = SceneWorld.kindOf(path + entry.name);
      if (kind) assets.push({ path: path + entry.name, handle: entry, kind });
      if (part) world.push({ path: path + entry.name, handle: entry, kind: part });
    }
  }
  return { scenes, assets, world, exes, models, omts };
}

async function listFiles() {
  status('Scanning...');
  const { scenes, assets, world, exes, models, omts } = await scan(folder);
  SceneMeshes.setLibrary(models, omts);
  programs = exes;
  await Promise.all([SceneWorld.setFiles(world), SceneWorld.setInventories(scenes)]);
  SceneWorld.setScenes(scenes.map(({ path }) => path));
  SceneImages.setLibrary(assets);
  files = scenes.sort((a, b) => a.handle.name.localeCompare(b.handle.name) || a.path.localeCompare(b.path));
  selected = files.findIndex(item => item.path === file?.path);
  showFiles();
  showDraft();
  status(`${files.length} scenes found`);
}

function showFiles() {
  const search = $('fileFilter').value, names = GameFolder.labels(files);
  $('files').replaceChildren(...files.flatMap((item, i) => {
    if (!GameFolder.matches(item.path, search)) return [];
    const option = new Option(names[i], i);
    option.title = item.path;
    return [option];
  }));
  $('files').value = selected;
  SceneEditorsUI.count('files', 'fileCount', files.length, 'scenes');
}

async function refreshFiles() {
  if (!folder || busy) return;
  $('refresh').disabled = true;
  try {
    await listFiles();
    if (scene) rebuild();
    if (scene) await loadImages(true);
    status(`${files.length} scenes found. The file lists are up to date.`);
  } catch (error) {
    status(error.message);
  } finally {
    $('refresh').disabled = false;
  }
}

function copyPath(path, extension) {
  const room = SceneWorld.roomOf(path), last = room ? SceneWorld.lastRoom(room.name) : 0;
  if (last && last < 99) return path.replace(/[^/]+$/, `${SceneWorld.roomFile(room.name, last + 1)}.${extension}`);
  return path.replace(/\.[^.]+$/, `_copy.${extension}`);
}

function findNamed(name) {
  const wanted = name?.toLowerCase(), extension = `.${scene.game}`;
  return wanted ? files.find(item => item.handle.name.toLowerCase() === wanted + extension) ?? null : null;
}

async function duplicate() {
  const source = files[selected];
  if (!source) return status('Choose the scene you want to duplicate from the list first.');
  if (!canLeave()) return;
  const extension = source.path.split('.').pop();
  let path = prompt('Path of the new scene inside the mod folder:', copyPath(source.path, extension))?.trim().replace(/\\/g, '/').replace(/^\/+/, '');
  if (!path) return;
  if (!path.toLowerCase().endsWith('.' + extension.toLowerCase())) path += '.' + extension;
  if (path.toLowerCase() === source.path.toLowerCase()) return status('Give the new scene a different name.');
  try {
    const bytes = await readBytes(source.handle);
    openScene(bytes, { path, handle: null });
    const name = scene.elements.find(({ tag }) => tag === 'SCEN');
    const inside = SceneImages.gamePath(path);
    name.path = /^scenes\\/i.test(inside) ? inside : name.path.replace(/[^\\/]*$/, '') + path.split('/').pop();
    selected = -1;
    $('files').selectedIndex = -1;
    dirty = true;
    SceneHistory.reset(false);
    render();
    if (!await saveFile()) return;
    if (scene.game !== 'car') return status(`Saved ${file.path}. Use the Locations button to add it to a location, so the game can open it.`);
    const { name: place, number } = SceneCheck.room(scene);
    if (place) status(`Saved ${file.path}. Open it from another scene of ${place} with: scene ${SceneWorld.roomFile(place, number)} 1 1`);
  } catch (error) {
    status(error.message);
  }
}

async function targetHandle(path) {
  const parts = path.split('/'), name = parts.pop();
  let dir = folder;
  for (const part of parts) dir = await dir.getDirectoryHandle(part, { create: true });
  const exists = await dir.getFileHandle(name).then(() => true, error => {
    if (error.name === 'NotFoundError') return false;
    throw error;
  });
  if (exists && !confirm(`Replace the existing ${path}?`)) return null;
  return dir.getFileHandle(name, { create: true });
}

async function keepCopy(path, bytes) {
  const parts = path.split('/'), name = parts.pop();
  let dir = folder;
  for (const part of parts) dir = await dir.getDirectoryHandle(part);
  const exists = await dir.getFileHandle(name).then(() => true, error => {
    if (error.name === 'NotFoundError') return false;
    throw error;
  });
  if (!exists) await writeBytes(await dir.getFileHandle(name, { create: true }), bytes);
  return !exists;
}

function download(bytes, name) {
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' })), link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function writeBytes(handle, bytes) {
  const writable = await handle.createWritable();
  await writable.write(bytes);
  await writable.close();
}

async function saveFile() {
  if (busy) return;
  const target = file;
  busy = true;
  $('save').disabled = $('export').disabled = true;
  document.querySelectorAll('aside button, aside select').forEach(control => { control.disabled = true; });
  status('Saving...');
  try {
    if (!folder) throw new Error('Choose a mod folder on the main page first.');
    const bytes = SceneFormat.build(scene);
    const isNew = !target.handle;
    const time = target.handle && await changedAt(target.handle).catch(() => null);
    if (time && target.time && time !== target.time && !confirm(`${target.path} was changed by another program after you opened it. Save anyway and lose those changes?`)) return status('Not saved');
    const handle = target.handle ?? await targetHandle(target.path);
    if (!handle) return status('Not saved');
    dirty = false;
    SceneHistory.markSaved();
    try {
      await writeBytes(handle, bytes);
    } catch (error) {
      dirty = true;
      SceneHistory.markSaved(false);
      throw error;
    }
    target.handle = handle;
    target.time = await changedAt(handle);
    if (!dirty) dropDraft();
    if (isNew) {
      await listFiles();
      rebuild();
    }
    else if (SceneWorld.isInventoryScene(scene)) await SceneWorld.setInventories(files);
    status(`Saved ${target.path}`);
    return true;
  } catch (error) {
    status(`Save failed: ${error.message}`);
    alert(`Save failed: ${error.message}`);
  } finally {
    busy = false;
    document.querySelectorAll('aside button, aside select').forEach(control => { control.disabled = false; });
    $('save').disabled = $('export').disabled = !scene;
    title();
  }
}

async function saveNewCopy() {
  if (!scene || busy) return;
  if (!folder) return status('Choose a mod folder on the main page first.');
  const extension = scene.game, initial = copyPath(file.path, extension);
  try {
    const path = await MediaEditorTools.choosePath(folder, initial, extension);
    if (!path) return;
    if (!path.toLowerCase().endsWith('.' + extension)) throw new Error('Use the current scene format.');
    const bytes = SceneFormat.build(scene), parts = path.split('/'), name = parts.pop();
    let dir = folder;
    for (const part of parts) dir = await dir.getDirectoryHandle(part, { create: true });
    const exists = await dir.getFileHandle(name).then(() => true, error => {
      if (error.name === 'NotFoundError') return false;
      throw error;
    });
    if (exists) throw new Error('That file already exists. Choose a new filename.');
    await writeBytes(await dir.getFileHandle(name, { create: true }), bytes);
    await listFiles();
    status('Saved a copy as ' + path + '. The open scene is unchanged.');
  } catch (error) {
    status('Copy could not be saved: ' + error.message);
  }
}

function exportFile() {
  try {
    const name = file.path.split('/').pop();
    download(SceneFormat.build(scene), name);
    status(`Exported ${name}`);
  } catch (error) {
    status(error.message);
  }
}

async function savePicture() {
  const blob = await SceneView.picture(), name = file.path.split('/').pop().replace(/[^.]+$/, 'png');
  download(blob, name);
  status(`Exported ${name}`);
}

function newElement(tag) {
  const element = SceneFormat.create(tag, scene.game);
  const model = SceneWorld.isInventoryScene(scene) && tag !== 'LITE' && scene.elements.findLast(other => other.tag === tag);
  if (!model) return element;
  const copy = structuredClone(model);
  ['file', 'label', 'script', 'condition'].forEach(key => { if (key in copy) copy[key] = ''; });
  ['scripts', 'labels'].forEach(key => { if (key in copy) copy[key] = []; });
  if (tag === '2DAN') Object.assign(copy, { file: model.file, x: model.x + 100 });
  return copy;
}

function addTag(tag) {
  $('tagDialog').close();
  const existing = ['MUSC', 'EVNT', 'SHOW'].includes(tag) && scene.elements.find(element => element.tag === tag);
  if (existing && tag === 'SHOW') {
    select(existing);
    return status('This scene already has this tag');
  }
  if (existing) existing.entries.push({ when: '', then: '' });
  const element = existing || SceneFormat.insert(scene, newElement(tag));
  const player = scene.elements.find(other => other.tag === 'PCXX' && other !== element);
  if (player && !existing && ['NPCX', 'ITEM', 'DOOR', 'PART'].includes(tag)) Object.assign(element, { x: player.x + 150, y: player.y, z: player.z });
  current = element;
  changed(true);
  select(element);
  status(existing ? 'Added a new entry to the existing tag' : `Added: ${SceneFields.TYPES[tag][0]}`);
}

function showTagTypes() {
  const types = SceneWorld.isInventoryScene(scene) ? ['INVI', '2DAN', 'LITE'] : [...SceneFormat.GAMES[scene.game].tags, 'MUSC', 'EVNT', ...(scene.game === 'brt' ? ['SHOW'] : [])];
  $('tagTypes').replaceChildren(...types.map(tag => {
    const button = document.createElement('button'), info = document.createElement('small');
    button.type = 'button';
    button.textContent = `${SceneFields.TYPES[tag][0]} (${tag})`;
    info.textContent = SceneFields.TYPES[tag][1];
    button.append(info);
    button.onclick = () => addTag(tag);
    return button;
  }));
  $('tagDialog').showModal();
}

function removeTags() {
  const gone = new Set(SceneGroup.all()), index = scene.elements.indexOf(current);
  scene.elements = scene.elements.filter(element => !gone.has(element));
  current = scene.elements[Math.min(index, scene.elements.length - 1)];
  changed(true);
  select(current);
  status(`Removed ${gone.size} tags. Use Undo to bring them back.`);
}

function removeTag() {
  if (SceneGroup.isMany()) return removeTags();
  const index = scene.elements.indexOf(current);
  scene.elements.splice(index, 1);
  current = scene.elements[Math.min(index, scene.elements.length - 1)];
  changed(true);
  select(current);
  status('Tag removed. Use Undo to bring it back.');
}

function updateHistory() {
  $('undo').disabled = !scene || !SceneHistory.canUndo();
  $('redo').disabled = !scene || !SceneHistory.canRedo();
}

function restore(elements, element, unsaved) {
  SceneView.keepHidden(scene.elements, elements);
  SceneGroup.follow(scene.elements, elements);
  scene.elements = elements;
  current = element;
  SceneGroup.note();
  dirty = unsaved;
  if (dirty) draftTimer ||= setTimeout(keepDraft, 1000);
  else dropDraft();
  title();
  listTags();
  rebuild();
  loadImages(false);
}

function travel(direction) {
  if (!scene || SceneView.dragging() || !(direction === 'undo' ? SceneHistory.canUndo() : SceneHistory.canRedo())) return;
  SceneHistory[direction]();
  status(direction === 'undo' ? 'Undone' : 'Redone');
}

function duplicateTag() {
  if (SceneGroup.isMany()) {
    const made = copyTags(1, copy => SceneView.shift(copy, { x: 20, y: SceneView.isFlat(copy) ? 20 : 0 }));
    return status(`Duplicated ${made.length} tags`);
  }
  const element = structuredClone(current);
  scene.elements.splice(scene.elements.indexOf(current) + 1, 0, element);
  if (element.tag !== 'LITE') SceneView.nudge(element, 20, SceneFormat.FLAT.includes(element.tag) ? 20 : 0);
  changed(true);
  select(element);
  status('Tag duplicated');
}

// Copies of every selected tag, each one after the tag it was made from. "place" moves a copy, and gets which one it is.
function copyTags(count, place) {
  const made = SceneGroup.all().map(element => {
    const copies = Array.from({ length: count }, () => structuredClone(element));
    scene.elements.splice(scene.elements.indexOf(element) + 1, 0, ...copies);
    copies.forEach((copy, i) => place(copy, i + 1));
    return copies;
  }).flat();
  changed(true);
  select(made[0], made.slice(1));
  loadImages(false);
  return made;
}

function repeatTags(count, { x = 0, y = 0, z = 0 }) {
  const made = copyTags(count, (copy, i) => SceneView.shift(copy, { x: x * i, y: y * i, z: z * i }));
  status(`Made ${made.length === 1 ? 'one copy' : `${made.length} copies`}. Use Undo to remove them.`);
}

const shareCopy = SceneEditorsUI.shareCopies('sceneEditor', data => {
  copied = data;
  $('pasteTag').disabled = !scene;
  $('pasteSettings').disabled = !current;
});

function copyTag() {
  const all = SceneGroup.all();
  copied = { game: scene.game, element: structuredClone(current), more: structuredClone(all.slice(1)) };
  $('pasteTag').disabled = $('pasteSettings').disabled = false;
  shareCopy(copied);
  status(`Copied ${all.length > 1 ? `${all.length} tags` : SceneFields.TYPES[current.tag][0].toLowerCase()}. You can paste it in this scene or in another one, also in another tab.`);
}

// Gives the selected tags what the copied one has, but not its name, place, size or file.
function pasteSettings() {
  if (copied.game !== scene.game) return status('Settings can only be pasted in scenes from the same game.');
  const count = ChangesWindow.pasteSettings(copied.element, SceneGroup.all());
  if (!count) return status(`The copied tag is of another type: ${SceneFields.TYPES[copied.element.tag][0]}`);
  changed(true);
  rebuild();
  status(`Pasted the settings of the copied tag into ${count === 1 ? 'this one' : `${count} tags`}`);
}

function pasteTag() {
  if (copied.game !== scene.game) return status(`Tags can only be pasted in scenes from the same game. The copied tag is from ${SceneFormat.GAMES[copied.game].name}`);
  const element = structuredClone(copied.element), { tag } = element, existing = SINGLE.includes(tag) && scene.elements.find(other => other.tag === tag);
  if (existing && tag === 'CAMR') scene.elements[scene.elements.indexOf(existing)] = element;
  else if (existing) existing.entries.push(...element.entries);
  else SceneFormat.insert(scene, element);
  const more = structuredClone(copied.more ?? []).map(other => SceneFormat.insert(scene, other));
  changed(true);
  select(existing && tag !== 'CAMR' ? existing : element, more);
  loadImages(false);
  status(more.length ? `Pasted ${more.length + 1} tags` : !existing ? 'Tag pasted' : tag === 'CAMR' ? 'Replaced the camera and the walkable floor' : 'Added the entries to the existing tag');
}

const isTyping = target => target.matches?.('textarea, select, input:not([type="range"], [type="checkbox"], [type="color"])');

function pressKey(event) {
  const key = event.key.toLowerCase(), command = event.ctrlKey || event.metaKey;
  if (busy || document.querySelector('dialog[open]')) return;
  const run = (button, action) => {
    event.preventDefault();
    if (!$(button).disabled) action();
  };
  if (command && !event.altKey) {
    if (key === 's') return run('save', saveFile);
    if (key === 'f') return run('find', SceneFind.open);
    if (isTyping(event.target)) return;
    if (key === 'z') return run(event.shiftKey ? 'redo' : 'undo', () => travel(event.shiftKey ? 'redo' : 'undo'));
    if (key === 'y') return run('redo', () => travel('redo'));
    if (key === 'd') return run('copyOf', duplicateTag);
    if (key === 'a' && event.target === $('view')) return run('selectFound', selectFound);
    if (key === 'c' && !String(getSelection())) return run('copyTag', copyTag);
    if (key === 'v') return event.shiftKey ? run('pasteSettings', pasteSettings) : run('pasteTag', pasteTag);
    return;
  }
  if (key === 'escape' && SceneView.dragging()) {
    if (!SceneView.drop()) return;
    SceneHistory.undo();
    return status('Put back where it was');
  }
  if (key === 'escape' && SceneView.picking()) {
    SceneView.pickSquare(null);
    return status('Stopped picking a square');
  }
  if (key === 'escape' && event.target === $('view') && SceneGroup.isMany()) return select(current);
  if (event.altKey && (key === 'arrowup' || key === 'arrowdown') && !isTyping(event.target)) return run(key === 'arrowup' ? 'moveUp' : 'moveDown', () => moveTag(key === 'arrowup' ? -1 : 1));
  if (event.altKey && (key === 'arrowleft' || key === 'arrowright') && !isTyping(event.target)) {
    event.preventDefault();
    return SceneNavigator.step(key === 'arrowleft' ? -1 : 1);
  }
  if (key === '?' && !isTyping(event.target)) return run('keys', () => $('keysDialog').showModal());
  if (event.target !== $('view') || !scene) return;
  if (key === 'delete' || key === 'backspace') return run('removeTag', removeTag);
  if (key === 'f') return SceneView.center();
  if (key === 'h') return run('hideTag', hideTag);
  if (key === '[' || key === ']') {
    if (!SceneGroup.all().filter(element => SceneView.rotate(element, key === '[' ? -1 : 1)).length) return;
    changed();
    return SceneFields.sync();
  }
  const step = event.shiftKey ? 10 : 1;
  const move = { arrowleft: [-step, 0], arrowright: [step, 0], arrowup: [0, -step], arrowdown: [0, step], pageup: [0, 0, step], pagedown: [0, 0, -step] }[key];
  if (!move) return;
  event.preventDefault();
  if (!SceneGroup.all().filter(element => SceneView.nudge(element, ...move)).length) return;
  changed();
  SceneFields.sync();
}

function chooseFile(kind, now = '') {
  const paths = SceneImages.list(kind), dialog = $('fileDialog'), search = $('fileSearch'), list = $('fileList');
  if (!paths.length) {
    status('No files of this type were found in the mod folder. You can still type the path.');
    return Promise.resolve(null);
  }
  const preview = $('filePreview'), pictures = kind === 'graphic';
  $('fileTitle').textContent = { graphic: 'Choose a picture', model: 'Choose a model', sound: 'Choose a sound', movie: 'Choose a movie' }[kind] ?? 'Choose a file';
  let turn = 0;
  preview.hidden = !pictures;
  const look = async () => {
    if (!pictures) return;
    const mine = ++turn, path = list.value, g = preview.getContext('2d');
    g.clearRect(0, 0, preview.width, preview.height);
    if (!path) return;
    const picture = await SceneImages.preview(path).catch(() => null);
    try {
      if (mine !== turn || !picture) return;
      const size = Math.min(1, preview.width / picture.width, preview.height / picture.height);
      g.drawImage(picture, (preview.width - picture.width * size) / 2, (preview.height - picture.height * size) / 2, picture.width * size, picture.height * size);
    } finally { picture?.close?.(); }
  };
  const show = () => {
    const words = search.value.toLowerCase().split(/\s+/);
    list.replaceChildren(...paths.filter(path => words.every(word => path.toLowerCase().includes(word))).map(path => new Option(path)));
    list.selectedIndex = 0;
    $('fileUse').disabled = !list.options.length;
    look();
  };
  search.value = '';
  search.oninput = show;
  list.onchange = look;
  show();
  const at = [...list.options].findIndex(option => option.value.toLowerCase() === now.toLowerCase());
  if (at > 0) { list.selectedIndex = at; look(); }
  dialog.returnValue = '';
  dialog.showModal();
  list.selectedOptions[0]?.scrollIntoView({ block: 'nearest' });
  $('fileUse').onclick = list.ondblclick = () => dialog.close(list.value);
  $('fileCancel').onclick = () => dialog.close('');
  return new Promise(resolve => dialog.addEventListener('close', () => { turn++; resolve(dialog.returnValue || null); }, { once: true }));
}

let player = null;

async function playSound(path) {
  if (player) {
    player.pause();
    URL.revokeObjectURL(player.src);
    const same = player.path === path && !player.ended;
    player = null;
    if (same) return status('Stopped the sound');
  }
  if (!path) return status('Choose a sound first.');
  const handle = SceneImages.handleOf(path);
  if (!handle) return status(`${path} is not in the mod folder.`);
  const sound = new Audio(URL.createObjectURL(new Blob([await readBytes(handle)], { type: /\.(mp3|ogg)$/i.test(handle.name) ? '' : 'audio/wav' })));
  sound.path = path;
  player = sound;
  try {
    await sound.play();
    status(`Playing ${path}. Click Play again to stop.`);
  } catch {
    if (player === sound) status(`The browser cannot play ${path}. The game may still be able to.`);
  }
}

function swapFocus() {
  const view = $('boxes').classList.toggle('viewFocus');
  remember({ view });
  $('swap').textContent = view ? 'Focus on the main box' : 'Focus on the 2D viewport';
}

async function reconnect() {
  try {
    if (await GameFolder.reconnect(folder)) {
      await listFiles();
      await GameFolder.openLinked(files, openFile);
      return;
    }
    status('Access was not allowed. Click anywhere to try again.');
  } catch (error) {
    status(error.message);
  }
  document.addEventListener('click', reconnect, { once: true });
}

async function init() {
  const host = { scene: () => scene, selected: () => current, selection: SceneGroup.all, toggled: SceneGroup.toggled, snap: () => Math.max(0, Number($('snap').value) || 0), select, changed, rebuild, status, chooseFile, hover: text => { $('cell').textContent = text; }, findNamed, openNamed: openItem, play: playSound, sceneNames: () => [...new Set(files.filter(({ path }) => !scene || path.toLowerCase().endsWith(`.${scene.game}`)).map(item => item.handle.name.replace(/\.[^.]+$/, '')))], imageChosen: () => loadImages(false), moved: () => { changed(); SceneFields.sync(); } };
  host.pickSquare = action => {
    SceneView.pickSquare(action);
    $('view').focus({ preventScroll: true });
    status('Click the place on the floor to walk to. Press Esc to stop.');
  };
  SceneGroup.init({ scene: host.scene, selected: host.selected, canJoin: SceneView.canJoin });
  // What is changed in the panel is also changed in the other selected tags.
  SceneFields.init({ ...host, changed: renamed => { SceneGroup.spread(); changed(renamed); } });
  ArrangeTools.init($('arrange'), { status, kinds: () => SceneView.kindsOf(SceneGroup.all()), ways: () => SceneView.waysOf(SceneGroup.all()), move: moves => {
    moves.forEach(([element, by]) => SceneView.shift(element, by));
    changed();
    rebuild();
  }, repeat: repeatTags });
  SceneMeshes.onReady(() => SceneView.refresh());
  $('keysList').append(...KEYS.flatMap(([key, text]) => [['dt', key], ['dd', text]]).map(([tag, textContent]) => Object.assign(document.createElement(tag), { textContent })));
  $('keys').onclick = () => $('keysDialog').showModal();
  $('keysClose').onclick = () => $('keysDialog').close();
  $('moveUp').onclick = () => moveTag(-1);
  $('moveDown').onclick = () => moveTag(1);
  $('hideTag').onclick = hideTag;
  $('openModel').onclick = () => window.open(`ModelEditor.html${GameFolder.linkTo(modelPath())}`);
  $('showTags').onclick = () => { SceneView.showAll(); updateTools(); };
  $('tagFilter').oninput = listTags;
  $('tagFilter').onkeydown = event => {
    if (event.key !== 'Enter' || !scene) return;
    const first = [...$('tags').options].find(option => scene.elements[option.value] !== current) ?? $('tags').options[0];
    if (first) select(scene.elements[first.value]);
  };
  host.viewed = view => {
    $('viewMode').value = view;
    $('viewCenter').hidden = view === 'game';
    $('viewUse').hidden = view !== 'free';
  };
  $('viewMode').append(...SceneView.VIEWS.map(([key, name]) => new Option(name, key)));
  $('viewMode').onchange = () => SceneView.setView($('viewMode').value);
  $('viewCenter').onclick = SceneView.center;
  $('viewUse').onclick = () => {
    if (!SceneView.useAsCamera()) return;
    changed();
    SceneFields.sync();
    status('The game now uses this view. The background, 2D elements and click areas stay where they are on the screen.');
  };
  SceneView.init($('view'), host);
  SceneView.setView('game');
  SceneCombine.init({ scene: () => scene, programs: () => programs, folder: () => folder, read: readBytes, writeBytes, keepCopy, download, sceneNames: host.sceneNames });
  SceneHistory.init({ scene: () => scene, selected: () => current, dragging: SceneView.dragging, restore, update: updateHistory });
  // A drag right after another change is a step of its own.
  $('view').addEventListener('pointerdown', () => { if (scene) SceneHistory.settle(); });
  ChangesWindow.init({
    noun: 'scene', status, isOpen: () => Boolean(scene), file: () => file, files: () => files,
    read: (bytes, path) => {
      const other = SceneFormat.parse(bytes, path);
      if (other.game !== scene.game) throw new Error('It is a scene from another game.');
      return other;
    },
    compare: ChangesWindow.forTags({
      scene: () => scene, nameOf: SceneFields.nameOf, titleOf: element => [SceneFields.TYPES[element.tag]?.[0] ?? element.tag, SceneFields.nameOf(element)].filter(Boolean).join(': '),
      select: element => {
        select(element);
        SceneView.center?.();
      },
      changed: (element = current) => {
        current = element;
        changed(true);
        select(element);
        loadImages(false);
      }
    })
  });
  SceneNavigator.init({
    scene: () => scene, selected: () => current, select, dirty: () => dirty,
    hasDiskFile: () => Boolean(file?.handle), open: openItem,
    linked: text => {
      const path = text.replace(/\\/g, '/').toLowerCase(), name = path.split('/').pop();
      const matches = files.filter(item => item.handle.name.toLowerCase() === name);
      return matches.find(item => item.path.toLowerCase() === path) ?? (matches.length === 1 ? matches[0] : null);
    }
  });
  SceneFind.init({ scene: () => scene, path: () => file.path, files: () => files, isOpen: item => Boolean(scene) && item.path === file.path, read: readBytes, write: writeBytes, replaceElements, open: openItem, select, saved: () => SceneWorld.setInventories(files) });
  ScenePlaces.init({ scene: () => scene, path: () => file.path, status, rebuild, targetHandle, writeBytes, listFiles });
  const { view, layers } = remembered();
  if (view) swapFocus();
  Object.keys(SceneView.shown).forEach(key => { SceneView.shown[key] = layers?.[key] ?? SceneView.shown[key]; });
  $('layers').append(...SceneView.LAYERS.map(([key, name]) => {
    const label = document.createElement('label'), box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = SceneView.shown[key];
    box.onchange = () => { SceneView.shown[key] = box.checked; remember({ layers: SceneView.shown }); SceneView.refresh(); };
    label.append(box, ` ${name}`);
    return label;
  }));
  render();
  try {
    const saved = await GameFolder.get();
    folder = saved.handle;
    if (!folder) status('Choose a mod folder on the main page first.');
    else if (saved.granted) {
      await listFiles();
      await GameFolder.openLinked(files, openFile);
    }
    else {
      status(`Click anywhere to allow access to "${folder.name}".`);
      document.addEventListener('click', reconnect, { once: true });
    }
  } catch (error) {
    status(error.message);
  }
}

$('files').addEventListener('change', () => openFile(Number($('files').value)));
$('fileFilter').addEventListener('input', showFiles);
$('refresh').addEventListener('click', refreshFiles);
$('restore').addEventListener('click', restoreDraft);
$('undo').addEventListener('click', () => travel('undo'));
$('redo').addEventListener('click', () => travel('redo'));
$('find').addEventListener('click', SceneFind.open);
$('copyOf').addEventListener('click', duplicateTag);
$('copyTag').addEventListener('click', copyTag);
$('pasteTag').addEventListener('click', pasteTag);
$('pasteSettings').addEventListener('click', pasteSettings);
document.addEventListener('keydown', pressKey);
$('duplicate').addEventListener('click', duplicate);
$('save').addEventListener('click', saveFile);
$('saveCopy').addEventListener('click', saveNewCopy);
$('reloadScene').addEventListener('click', () => {
  const index = files.findIndex(item => item.path === file?.path);
  if (index >= 0) openFile(index);
});
$('export').addEventListener('click', exportFile);
$('savePicture').addEventListener('click', () => savePicture().catch(error => status(error.message)));
$('checkScene').addEventListener('click', SceneFind.check);
$('places').addEventListener('click', ScenePlaces.open);
$('combine').addEventListener('click', SceneCombine.open);
$('swap').addEventListener('click', swapFocus);
$('tags').addEventListener('change', () => select(scene.elements[Number($('tags').value)]));
$('newTag').addEventListener('click', showTagTypes);
$('tagCancel').addEventListener('click', () => $('tagDialog').close());
$('removeTag').addEventListener('click', removeTag);
$('selectFound').addEventListener('click', selectFound);
$('loadImages').addEventListener('click', () => loadImages(true));
window.addEventListener('beforeunload', event => {
  if (!dirty) return;
  keepDraft();
  event.preventDefault();
});

// What another tab saved is shown here too.
GameFolder.whenSaved(/\.(png|jpg|tga|bmp|sbg|sba|raa|rag|caa|cag|wav|sbv|cav|rav|gr2)$/i, () => folder && !busy && !SceneView.dragging(), async path => {
  await refreshFiles();
  status(`${path.split('/').pop()} was saved in another tab, so the files were read again.`);
});

init();
