const $ = id => document.getElementById(id);
let folder = null, files = [], file = null, scene = null, current = null, dirty = false, selected = -1, busy = false, copied = null, opening = 0;

const remembered = () => {
  try {
    return JSON.parse(localStorage.getItem('omtSceneEditor')) ?? {};
  } catch {
    return {};
  }
};
const remember = values => localStorage.setItem('omtSceneEditor', JSON.stringify({ ...remembered(), ...values }));

const status = message => { $('status').textContent = message; };
const isFixed = element => !element || OMTSceneFormat.HEADER.includes(element.tag);
const canLeave = () => {
  if (dirty && !confirm('Discard your unsaved changes?')) return false;
  return true;
};
let draftTimer = 0;

function readDraft() {
  try {
    return JSON.parse(localStorage.getItem('omtSceneDraft'));
  } catch {
    return null;
  }
}

function dropDraft() {
  clearTimeout(draftTimer);
  draftTimer = 0;
  localStorage.removeItem('omtSceneDraft');
  showDraft();
}

function keepDraft() {
  clearTimeout(draftTimer);
  draftTimer = 0;
  if (!dirty || !scene || !file?.handle) return;
  try {
    const bytes = OMTSceneFormat.build(scene);
    let text = '';
    for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
    localStorage.setItem('omtSceneDraft', JSON.stringify({ path: file.path, folder: folder?.name, data: btoa(text) }));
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
    const { elements } = OMTSceneFormat.parse(Uint8Array.from(atob(draft.data), letter => letter.charCodeAt(0)), draft.path);
    replaceElements(elements);
    status('Restored the unsaved changes from last time. Use Undo to go back to the saved scene.');
  } catch (error) {
    status(error.message);
  }
}

function replaceElements(elements) {
  const index = Math.max(0, scene.elements.indexOf(current));
  OMTSceneView.keepHidden(scene.elements, elements);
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
  OMTSceneView.refresh();
  OMTSceneHistory.touch();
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
  status(`Moved to place ${at + step + 1} of ${same.length}. At the same distance, the later one is in front.`);
}

// The model file of the selected tag, if it has one.
const modelPath = () => current && !OMTSceneFormat.FLAT.includes(current.tag) && !['CAMR', 'LITE', 'PART'].includes(current.tag) ? SceneMeshes.pathOf(current.name) : null;

function updateTools() {
  $('openModel').hidden = !modelPath();
  const same = !isFixed(current) ? sameTags() : [], at = same.indexOf(scene?.elements.indexOf(current));
  $('moveUp').disabled = at < 1;
  $('moveDown').disabled = at < 0 || at === same.length - 1;
  $('hideTag').disabled = !current || !OMTSceneView.canHide(current);
  $('hideTag').textContent = `${current && SceneGroup.all().every(OMTSceneView.isHidden) ? 'Show' : 'Hide'} the tag${SceneGroup.isMany() ? 's' : ''}`;
  $('showTags').hidden = !scene?.elements.some(OMTSceneView.isHidden);
  $('selectFound').disabled = !scene;
  ArrangeTools.update();
}

function hideTag() {
  const all = SceneGroup.all(), hidden = all.every(OMTSceneView.isHidden);
  all.filter(element => OMTSceneView.isHidden(element) === hidden).forEach(OMTSceneView.hide);
  updateTools();
}

// True when the tag has every word of the search.
function isFound(element) {
  const words = $('tagFilter').value.toLowerCase().split(/\s+/).filter(Boolean), found = `${OMTSceneFields.TYPES[element.tag][0]} ${element.tag} ${OMTSceneFields.nameOf(element)} ${element.description ?? ''}`.toLowerCase();
  return words.every(word => found.includes(word));
}

function selectFound() {
  const type = $('tagTypeFilter').value, found = scene.elements.filter(element => (!type || element.tag === type) && isFound(element) && OMTSceneView.canJoin(element));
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
  const numbers = SceneEditorsUI.numbers(scene?.elements ?? [], OMTSceneFields.nameOf);
  $('tags').replaceChildren(...Object.entries(OMTSceneFields.TYPES).filter(([tag]) => groups.has(tag)).map(([tag, [name]]) => {
    const group = document.createElement('optgroup');
    group.label = `${name} (${tag})`;
    groups.get(tag).forEach(([element, i]) => {
      const detail = OMTSceneFields.nameOf(element);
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
  OMTSceneHistory.settle();
  OMTSceneView.pickSquare(null);
  if ($('tagFilter').value) listTags();
  $('tags').value = scene ? scene.elements.indexOf(element) : '';
  countTags();
  rebuild();
  $('fields').scrollTop = 0;
}

function rebuild() {
  const top = $('fields').scrollTop;
  $('fields').replaceChildren(...(scene ? [SceneGroup.hint(), ...OMTSceneFields.build(current)] : []).filter(Boolean));
  $('fields').scrollTop = top;
  $('removeTag').disabled = $('copyOf').disabled = $('copyTag').disabled = isFixed(current);
  $('pasteTag').disabled = !scene || !copied;
  $('pasteSettings').disabled = !current || !copied;
  updateTools();
  OMTSceneView.refresh();
  OMTSceneNavigator.sync();
}

function render() {
  title();
  $('save').disabled = $('export').disabled = busy || !scene;
  $('savePicture').disabled = !scene;
  $('reloadScene').disabled = busy || !file?.handle;
  $('tags').disabled = $('newTag').disabled = $('tagFilter').disabled = $('loadImages').disabled = $('checkScene').disabled = !scene;
  ChangesWindow.update();
  $('viewMode').disabled = !scene;
  $('saveCopy').disabled = busy || !scene || !folder;
  $('combine').hidden = scene?.game !== 'scn';
  updateHistory();
  $('hint').textContent = scene ? 'Click to select, click again for what is behind it, and drag to move. Hold Ctrl to select more tags, or drag a box around them. Drag the red, green and blue handles to move a cube along one line, and the yellow one to turn it. Drag with the right mouse button to look around in 3D, hold Shift to slide the view, and scroll to zoom. The arrow keys take small steps, and [ and ] turn the cube.' : 'Choose a scene from the list.';
  listTags();
  rebuild();
}

function openScene(bytes, info) {
  const parsed = OMTSceneFormat.parse(bytes, info.path);
  if (dirty) dropDraft();
  $('tagFilter').value = '';
  OMTSceneView.pickSquare(null);
  file = info;
  scene = parsed;
  SceneGroup.set([]);
  current = scene.elements[0];
  dirty = false;
  OMTSceneHistory.reset(true);
  OMTSceneView.setView('game');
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
    OMTSceneFormat.parse(bytes, path);
    if (mine !== opening) return false;
    if (busy || !canLeave()) return stay();
    openScene(bytes, { path, handle, time });
    selected = files.findIndex(other => other.path === path);
    $('files').value = selected;
    status(`Opened. This is a scene from ${OMTSceneFormat.GAMES[scene.game].name}.`);
    return true;
  } catch (error) {
    return mine === opening && stay(`${item.handle.name} could not be opened. ${error.message}`);
  }
}

const openItem = item => openFile(files.findIndex(({ path }) => path === item.path));

const sceneName = () => file ? OMTSceneWorld.fileName(file.path) : '';

// Pictures load by themselves when a scene opens. Only then the message is added to the one that is already there.
const addStatus = text => status(/^Opened/.test($('status').textContent) ? `${$('status').textContent.replace(/\.$/, '')}. ${text}` : text);

async function loadImages(reload) {
  const target = scene;
  $('loadImages').disabled = true;
  if (reload) status('Loading images...');
  try {
    const { missing, total } = await OMTSceneImages.load(scene, sceneName(), reload);
    if (scene !== target) return;
    const none = !OMTSceneImages.hasArt(sceneName());
    if (!reload) {
      if (none) addStatus('No OMT with pictures was found for this scene.');
      else if (missing.length) addStatus(`${missing.length} of ${total} pictures are not in the mod folder.`);
    } else status(none ? `No OMT with pictures was found for ${sceneName()}. The mod folder needs sceneart/${sceneName()}.omt.` : missing.length ? `Loaded ${total - missing.length} of ${total} images. Not found or unreadable: ${missing.join(', ')}` : `Loaded ${total} images`);
  } catch (error) {
    if (reload) status(error.message);
    else addStatus(error.message);
  } finally {
    $('loadImages').disabled = !scene;
    OMTSceneView.refresh();
  }
}

async function scan(dir, path = '', found = { scene: [], sound: [], art: [], model: [], movie: [], script: [], dialogue: [], program: [] }) {
  for await (const entry of dir.values()) {
    if (entry.kind === 'directory') await scan(entry, `${path}${entry.name}/`, found);
    else {
      const kind = OMTSceneWorld.kindOf(path + entry.name);
      if (kind) found[kind].push({ path: path + entry.name, handle: entry });
    }
  }
  return found;
}

async function listFiles() {
  status('Scanning...');
  const found = await scan(folder);
  SceneMeshes.setLibrary(found.model, found.art);
  await OMTSceneWorld.setFiles(found, readBytes);
  await OMTSceneProgram.setFiles(found.program);
  OMTSceneImages.setLibrary(found.art);
  files = found.scene.sort((a, b) => a.handle.name.localeCompare(b.handle.name) || a.path.localeCompare(b.path));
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

function copyPath(path) {
  const [, start, number, extension] = path.match(/^(.*?)(\d*)\.([^.]+)$/), taken = new Set(files.map(item => item.path.toLowerCase()));
  const [, level, digit] = start.match(/^(.*c\dl)(\d)s$/i) ?? [];
  if (level && /^scn$/i.test(extension)) {
    const places = Array.from({ length: 9 }, (_, i) => `${start}${(Number(number[0]) + i) % 9 + 1}.${extension}`);
    for (let next = Number(digit) + 1; next < 10; next++) places.push(...Array.from({ length: 9 }, (_, i) => `${level}${next}s${i + 1}.${extension}`));
    return places.find(place => !taken.has(place.toLowerCase())) ?? path;
  }
  for (let i = Number(number || 1) + 1; i < 1000; i++) {
    const candidate = `${start}${String(i).padStart(number.length, '0')}.${extension}`;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
  return path;
}

async function copyArt(from, to) {
  const art = OMTSceneImages.ownArt(from);
  if (!art || OMTSceneImages.ownArt(to)) return false;
  const path = art.path.replace(/[^/]+$/, `${to}.omt`);
  if (!confirm(`The background and pictures of ${from} are in ${art.path}. Copy them to ${path} for the new scene?`)) return false;
  await writeBytes(await targetHandle(path), await readBytes(art.handle));
  return true;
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
  let path = prompt('Path of the new scene inside the mod folder:', copyPath(source.path))?.trim().replace(/\\/g, '/').replace(/^\/+/, '');
  if (!path) return;
  if (!path.toLowerCase().endsWith('.' + extension.toLowerCase())) path += '.' + extension;
  if (path.toLowerCase() === source.path.toLowerCase()) return status('Give the new scene a different name.');
  try {
    const bytes = await readBytes(source.handle);
    openScene(bytes, { path, handle: null });
    selected = -1;
    $('files').selectedIndex = -1;
    dirty = true;
    OMTSceneHistory.reset(false);
    render();
    if (!await saveFile()) return;
    const from = OMTSceneWorld.fileName(source.path), to = sceneName(), copied = await copyArt(from, to);
    if (copied) await listFiles();
    if (copied) await loadImages(true);
    status(`Saved ${file.path}. ${copied ? 'Its pictures were copied too. ' : OMTSceneImages.ownArt(to) ? '' : `It has no background until there is a sceneart/${to}.omt. `}${scene.game === 'stoo' && OMTSceneGames.gameOf(from)?.code !== OMTSceneGames.gameOf(to)?.code ? `The minigame is not the same as in ${from}, because the game chooses it by the name of the scene. ` : ''}${scene.game === 'scn' && OMTSceneRooms.about(from).length ? `The copy does not have what is built into the game for ${from}. ` : ''}Open it from another scene with: ${scene.game === 'scn' ? '' : 'scene '}${to}`);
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
    const bytes = OMTSceneFormat.build(scene);
    const isNew = !target.handle;
    const time = target.handle && await changedAt(target.handle).catch(() => null);
    if (time && target.time && time !== target.time && !confirm(`${target.path} was changed by another program after you opened it. Save anyway and lose those changes?`)) return status('Not saved');
    const handle = target.handle ?? await targetHandle(target.path);
    if (!handle) return status('Not saved');
    dirty = false;
    OMTSceneHistory.markSaved();
    try {
      await writeBytes(handle, bytes);
    } catch (error) {
      dirty = true;
      OMTSceneHistory.markSaved(false);
      throw error;
    }
    target.handle = handle;
    target.time = await changedAt(handle);
    if (!dirty) dropDraft();
    if (isNew) {
      await listFiles();
      rebuild();
    }
    else await OMTSceneWorld.learn(target.path, readBytes, handle);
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
  if (!scene || busy || !folder) return;
  try {
    const extension = scene.game, initial = copyPath(file.path);
    const path = await MediaEditorTools.choosePath(folder, initial, extension);
    if (!path) return;
    if (!path.toLowerCase().endsWith('.' + extension)) throw new Error('Use the current scene format.');
    const parts = path.split('/'), name = parts.pop();
    let dir = folder;
    for (const part of parts) dir = await dir.getDirectoryHandle(part, { create: true });
    const exists = await dir.getFileHandle(name).then(() => true, error => {
      if (error.name === 'NotFoundError') return false;
      throw error;
    });
    if (exists) throw new Error('That file already exists. Choose a new filename.');
    await writeBytes(await dir.getFileHandle(name, { create: true }), OMTSceneFormat.build(scene));
    await listFiles();
    status('Saved a copy as ' + path + '. The open scene is unchanged.');
  } catch (error) {
    status('Copy could not be saved: ' + error.message);
  }
}

function exportFile() {
  try {
    const name = file.path.split('/').pop();
    download(OMTSceneFormat.build(scene), name);
    status(`Exported ${name}`);
  } catch (error) {
    status(error.message);
  }
}

async function savePicture() {
  const blob = await OMTSceneView.picture(), name = file.path.split('/').pop().replace(/[^.]+$/, 'png');
  download(blob, name);
  status(`Exported ${name}`);
}

function addTag(tag) {
  $('tagDialog').close();
  const element = OMTSceneFormat.insert(scene, OMTSceneFormat.create(tag, scene.game));
  const floor = scene.elements.find(other => other.tag === 'GRID' && other !== element), player = scene.elements.find(other => other.tag === 'CHAR' && other.player && other !== element);
  if (['CHAR', 'ITEM', 'TRIG'].includes(tag) && (player || floor)) Object.assign(element, { x: (player ?? floor).x + (player ? 120 : 0), y: (player ?? floor).y, z: (player ?? floor).z });
  current = element;
  changed(true);
  select(element);
  status(`Added: ${OMTSceneFields.TYPES[tag][0]}`);
}

function showTagTypes() {
  const types = OMTSceneFormat.allowed(scene);
  $('tagTypes').replaceChildren(...types.map(tag => {
    const button = document.createElement('button'), info = document.createElement('small');
    button.type = 'button';
    button.textContent = `${OMTSceneFields.TYPES[tag][0]} (${tag})`;
    info.textContent = OMTSceneFields.TYPES[tag][1];
    button.append(info);
    button.onclick = () => addTag(tag);
    return button;
  }));
  $('tagDialog').showModal();
}

function removeTags() {
  const gone = new Set(SceneGroup.all()), index = scene.elements.indexOf(current), names = [...gone].filter(element => OMTSceneFields.needed(element)).map(({ name }) => `"${name}"`);
  scene.elements = scene.elements.filter(element => !gone.has(element));
  current = scene.elements[Math.min(index, scene.elements.length - 1)];
  changed(true);
  select(current);
  status(`Removed ${gone.size} tags. ${names.length ? `The code in the EXE looks for ${names.join(', ')} in this scene. ` : ''}Use Undo to bring them back.`);
}

function removeTag() {
  if (SceneGroup.isMany()) return removeTags();
  const index = scene.elements.indexOf(current), needed = OMTSceneFields.needed(current), { name } = current;
  scene.elements.splice(index, 1);
  current = scene.elements[Math.min(index, scene.elements.length - 1)];
  changed(true);
  select(current);
  status(`Tag removed. ${needed ? `The code in the EXE looks for the name "${name}" in this scene. ` : ''}Use Undo to bring it back.`);
}

function updateHistory() {
  $('undo').disabled = !scene || !OMTSceneHistory.canUndo();
  $('redo').disabled = !scene || !OMTSceneHistory.canRedo();
}

function restore(elements, element, unsaved) {
  OMTSceneView.keepHidden(scene.elements, elements);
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
  if (!scene || OMTSceneView.dragging() || !(direction === 'undo' ? OMTSceneHistory.canUndo() : OMTSceneHistory.canRedo())) return;
  OMTSceneHistory[direction]();
  status(direction === 'undo' ? 'Undone' : 'Redone');
}

function duplicateTag() {
  if (SceneGroup.isMany()) {
    const made = copyTags(1, copy => OMTSceneView.shift(copy, { x: 20, y: OMTSceneView.isFlat(copy) ? 20 : 0 }));
    return status(`Duplicated ${made.length} tags`);
  }
  const element = structuredClone(current);
  scene.elements.splice(scene.elements.indexOf(current) + 1, 0, element);
  OMTSceneView.nudge(element, 20, OMTSceneFormat.FLAT.includes(element.tag) ? 20 : 0);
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
  const made = copyTags(count, (copy, i) => OMTSceneView.shift(copy, { x: x * i, y: y * i, z: z * i }));
  status(`Made ${made.length === 1 ? 'one copy' : `${made.length} copies`}. Use Undo to remove them.`);
}

const shareCopy = SceneEditorsUI.shareCopies('omtSceneEditor', data => {
  copied = data;
  $('pasteTag').disabled = !scene;
  $('pasteSettings').disabled = !current;
});

function copyTag() {
  const all = SceneGroup.all();
  copied = { game: scene.game, element: structuredClone(current), more: structuredClone(all.slice(1)) };
  $('pasteTag').disabled = $('pasteSettings').disabled = false;
  shareCopy(copied);
  status(`Copied ${all.length > 1 ? `${all.length} tags` : OMTSceneFields.TYPES[current.tag][0].toLowerCase()}. You can paste it in this scene or in another one, also in another tab.`);
}

// Gives the selected tags what the copied one has, but not its name, place, size or file.
function pasteSettings() {
  if (copied.game !== scene.game) return status('Settings can only be pasted in scenes from the same game.');
  const count = ChangesWindow.pasteSettings(copied.element, SceneGroup.all());
  if (!count) return status(`The copied tag is of another type: ${OMTSceneFields.TYPES[copied.element.tag][0]}`);
  changed(true);
  rebuild();
  status(`Pasted the settings of the copied tag into ${count === 1 ? 'this one' : `${count} tags`}`);
}

function pasteTag() {
  if (copied.game !== scene.game) return status(`Tags can only be pasted in scenes from the same game. The copied tag is from ${OMTSceneFormat.GAMES[copied.game].name}.`);
  const [element, ...more] = [copied.element, ...copied.more ?? []].map(other => OMTSceneFormat.insert(scene, structuredClone(other)));
  changed(true);
  select(element, more);
  loadImages(false);
  status(more.length ? `Pasted ${more.length + 1} tags` : 'Tag pasted');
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
    if (key === 'f') return run('find', OMTSceneFind.open);
    if (isTyping(event.target)) return;
    if (key === 'z') return run(event.shiftKey ? 'redo' : 'undo', () => travel(event.shiftKey ? 'redo' : 'undo'));
    if (key === 'y') return run('redo', () => travel('redo'));
    if (key === 'd') return run('copyOf', duplicateTag);
    if (key === 'a' && event.target === $('view')) return run('selectFound', selectFound);
    if (key === 'c' && !String(getSelection())) return run('copyTag', copyTag);
    if (key === 'v') return event.shiftKey ? run('pasteSettings', pasteSettings) : run('pasteTag', pasteTag);
    return;
  }
  if (key === 'escape' && OMTSceneView.dragging()) {
    if (!OMTSceneView.drop()) return;
    OMTSceneHistory.undo();
    return status('Put back where it was');
  }
  if (key === 'escape' && OMTSceneView.picking()) {
    OMTSceneView.pickSquare(null);
    return status('Stopped picking a square');
  }
  if (key === 'escape' && event.target === $('view') && SceneGroup.isMany()) return select(current);
  if (event.altKey && (key === 'arrowup' || key === 'arrowdown') && !isTyping(event.target)) return run(key === 'arrowup' ? 'moveUp' : 'moveDown', () => moveTag(key === 'arrowup' ? -1 : 1));
  if (event.altKey && (key === 'arrowleft' || key === 'arrowright') && !isTyping(event.target)) {
    event.preventDefault();
    return OMTSceneNavigator.step(key === 'arrowleft' ? -1 : 1);
  }
  if (key === '?' && !isTyping(event.target)) return run('keys', () => $('keysDialog').showModal());
  if (event.target !== $('view') || !scene) return;
  if (key === 'delete' || key === 'backspace') return run('removeTag', removeTag);
  if (key === 'f') return OMTSceneView.center();
  if (key === 'h') return run('hideTag', hideTag);
  if (key === '[' || key === ']') {
    if (!SceneGroup.all().filter(element => OMTSceneView.rotate(element, key === '[' ? -1 : 1)).length) return;
    changed();
    return OMTSceneFields.sync();
  }
  const step = event.shiftKey ? 10 : 1;
  const move = { arrowleft: [-step, 0], arrowright: [step, 0], arrowup: [0, -step], arrowdown: [0, step], pageup: [0, 0, step], pagedown: [0, 0, -step] }[key];
  if (!move) return;
  event.preventDefault();
  if (!SceneGroup.all().filter(element => OMTSceneView.nudge(element, ...move)).length) return;
  changed();
  OMTSceneFields.sync();
}

const CHOICES = {
  image: ['Choose a picture', 'pictures'], frames: ['Choose an animation', 'animations'], person: ['Choose a character', 'character models'], thing: ['Choose an item', 'item models'],
  movie: ['Choose a movie', 'movies'], script: ['Choose a script', 'scripts'], sound: ['Choose a sound', 'sounds'], music: ['Choose the music', 'music'], background: ['Choose a background sound', 'sounds'], scene: ['Choose a scene', 'scenes']
};

async function choices(kind) {
  if (kind !== 'image' && kind !== 'frames') return OMTSceneWorld.list(kind, scene.game);
  const names = await OMTSceneImages.names(sceneName());
  return kind === 'image' ? names : names.filter(name => /.01$/.test(name)).map(name => name.slice(0, -2));
}

async function choose(kind, now) {
  const target = scene, [title, plural] = CHOICES[kind], names = await choices(kind), dialog = $('fileDialog'), search = $('fileSearch'), list = $('fileList'), preview = $('filePreview'), pictures = kind === 'image' || kind === 'frames';
  if (scene !== target) return null;
  if (!names.length) {
    status(`No ${plural} were found in the mod folder. You can still type the name.`);
    return null;
  }
  let turn = 0;
  const look = async () => {
    const mine = ++turn, name = list.value;
    if (!pictures) return;
    const picture = name ? await OMTSceneImages.picture(sceneName(), kind === 'frames' ? OMTSceneImages.frameName(name) : name).catch(() => null) : null;
    if (mine !== turn) return;
    const g = preview.getContext('2d'), size = picture ? Math.min(1, preview.width / picture.width, preview.height / picture.height) : 0;
    g.clearRect(0, 0, preview.width, preview.height);
    if (picture) g.drawImage(picture, (preview.width - picture.width * size) / 2, (preview.height - picture.height * size) / 2, picture.width * size, picture.height * size);
  };
  const show = () => {
    const words = search.value.toLowerCase().split(/\s+/);
    list.replaceChildren(...names.filter(name => words.every(word => name.toLowerCase().includes(word))).map(name => new Option(name)));
    list.selectedIndex = 0;
    $('fileUse').disabled = !list.options.length;
    look();
  };
  $('fileTitle').textContent = title;
  preview.hidden = !pictures;
  search.value = '';
  search.oninput = show;
  list.onchange = look;
  show();
  const at = names.findIndex(name => name.toLowerCase() === now.toLowerCase());
  if (at > 0) list.selectedIndex = at;
  look();
  dialog.returnValue = '';
  dialog.showModal();
  list.selectedOptions[0]?.scrollIntoView({ block: 'nearest' });
  $('fileUse').onclick = list.ondblclick = () => dialog.close(list.value);
  $('fileCancel').onclick = () => dialog.close('');
  return new Promise(resolve => dialog.addEventListener('close', () => { turn++; resolve(dialog.returnValue || null); }, { once: true }));
}

let player = null;

// Opens the picture or sound in its own editor.
async function editMedia(kind, name) {
  if (!name) return status('Choose a file first.');
  const isSound = !['image', 'frames'].includes(kind);
  try {
    const place = isSound ? OMTSceneWorld.soundPlace(kind, name) : await OMTSceneImages.placeOf(sceneName(), kind === 'frames' ? OMTSceneImages.frameName(name) : name);
    if (!place) return status(`${name} is not in the ${isSound ? 'sound' : 'picture'} files of the mod folder.`);
    window.open(GameFolder.entryLink(isSound ? 'AudioEditor.html' : 'GraphicEditor.html', place.path, place.entry));
  } catch (error) {
    status(error.message);
  }
}

async function playSound(kind, name) {
  if (player) {
    player.pause();
    URL.revokeObjectURL(player.src);
    const same = player.name === name && !player.ended;
    player = null;
    if (same) return status('Stopped the sound');
  }
  if (!name) return status('Choose a sound first.');
  try {
    const bytes = await OMTSceneWorld.soundBytes(kind, name);
    if (!bytes) return status(`${name} is not in the sound files of the mod folder.`);
    const sound = new Audio(URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' })));
    sound.name = name;
    player = sound;
    await sound.play();
    status(`Playing ${name}. Click Play again to stop.`);
  } catch {
    status(`The browser cannot play ${name}. The game may still be able to.`);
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
  const host = { scene: () => scene, selected: () => current, selection: SceneGroup.all, toggled: SceneGroup.toggled, snap: () => Math.max(0, Number($('snap').value) || 0), sceneName, select, changed, rebuild, status, choose, hover: text => { $('cell').textContent = text; }, findNamed, openNamed: openItem, play: playSound, editMedia, imageChosen: () => loadImages(false), moved: () => { changed(); OMTSceneFields.sync(); } };
  host.pickSquare = action => {
    OMTSceneView.pickSquare(action);
    $('view').focus({ preventScroll: true });
    status('Click the square on the floor to walk to. Press Esc to stop.');
  };
  SceneGroup.init({ scene: host.scene, selected: host.selected, canJoin: OMTSceneView.canJoin });
  // What is changed in the panel is also changed in the other selected tags.
  OMTSceneFields.init({ ...host, changed: renamed => { SceneGroup.spread(); changed(renamed); } });
  ArrangeTools.init($('arrange'), { status, kinds: () => OMTSceneView.kindsOf(SceneGroup.all()), ways: () => OMTSceneView.waysOf(SceneGroup.all()), move: moves => {
    moves.forEach(([element, by]) => OMTSceneView.shift(element, by));
    changed();
    rebuild();
  }, repeat: repeatTags });
  ChangesWindow.init({
    noun: 'scene', status, isOpen: () => Boolean(scene), file: () => file, files: () => files,
    read: (bytes, path) => {
      const other = OMTSceneFormat.parse(bytes, path);
      if (other.game !== scene.game) throw new Error('It is a scene from another game.');
      return other;
    },
    compare: ChangesWindow.forTags({
      scene: () => scene, nameOf: OMTSceneFields.nameOf, titleOf: element => [OMTSceneFields.TYPES[element.tag]?.[0] ?? element.tag, OMTSceneFields.nameOf(element)].filter(Boolean).join(': '),
      select: element => {
        select(element);
        OMTSceneView.center?.();
      },
      changed: (element = current) => {
        current = element;
        changed(true);
        select(element);
        loadImages(false);
      }
    })
  });
  OMTSceneNavigator.init({
    scene: () => scene, selected: () => current, select, dirty: () => dirty,
    hasDiskFile: () => Boolean(file?.handle), open: openItem,
    linked: text => {
      const name = text.replaceAll(String.fromCharCode(92), '/').split('/').pop().toLowerCase();
      const matches = files.filter(item => item.handle.name.toLowerCase() === name);
      return matches.find(item => item.path.toLowerCase() === text.toLowerCase()) ?? (matches.length === 1 ? matches[0] : null);
    }
  });
  SceneMeshes.onReady(() => OMTSceneView.refresh());
  $('keysList').append(...KEYS.flatMap(([key, text]) => [['dt', key], ['dd', text]]).map(([tag, textContent]) => Object.assign(document.createElement(tag), { textContent })));
  $('keys').onclick = () => $('keysDialog').showModal();
  $('keysClose').onclick = () => $('keysDialog').close();
  $('moveUp').onclick = () => moveTag(-1);
  $('moveDown').onclick = () => moveTag(1);
  $('hideTag').onclick = hideTag;
  $('openModel').onclick = () => window.open(`ModelEditor.html${GameFolder.linkTo(modelPath())}`);
  $('showTags').onclick = () => { OMTSceneView.showAll(); updateTools(); };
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
  $('viewMode').append(...OMTSceneView.VIEWS.map(([key, name]) => new Option(name, key)));
  $('viewMode').onchange = () => OMTSceneView.setView($('viewMode').value);
  $('viewCenter').onclick = OMTSceneView.center;
  $('viewUse').onclick = () => {
    if (!OMTSceneView.useAsCamera()) return;
    changed();
    OMTSceneFields.sync();
    status('The game now uses this view. The background, 2D elements and click areas stay where they are on the screen.');
  };
  OMTSceneView.init($('view'), host);
  OMTSceneView.setView('game');
  OMTSceneHistory.init({ scene: () => scene, selected: () => current, dragging: OMTSceneView.dragging, restore, update: updateHistory });
  // A drag right after another change is a step of its own.
  $('view').addEventListener('pointerdown', () => { if (scene) OMTSceneHistory.settle(); });
  OMTSceneFind.init({ scene: () => scene, path: () => file.path, files: () => files, isOpen: item => Boolean(scene) && item.path === file.path, read: readBytes, write: writeBytes, replaceElements, open: openItem, select,
    saved: items => Promise.all(items.map(item => OMTSceneWorld.learn(item.path, readBytes, item.handle))) });
  const refreshed = () => { if (scene) rebuild(); };
  OMTSceneWorld.watch(() => scene && file ? { scene, name: sceneName() } : null);
  OMTSceneProgram.init({ read: readBytes, writeBytes, keepCopy });
  OMTSceneCombine.init({ download, folder: () => folder, changed: refreshed });
  OMTScenePlaces.init({ scene: () => scene, sceneName, changed: refreshed, open: openItem, find: (name, game) => files.find(({ handle }) => handle.name.toLowerCase() === `${name}.${game}`.toLowerCase()) ?? null });
  const { view, layers } = remembered();
  if (view) swapFocus();
  Object.keys(OMTSceneView.shown).forEach(key => { OMTSceneView.shown[key] = layers?.[key] ?? OMTSceneView.shown[key]; });
  $('layers').append(...OMTSceneView.LAYERS.map(([key, name]) => {
    const label = document.createElement('label'), box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = OMTSceneView.shown[key];
    box.onchange = () => { OMTSceneView.shown[key] = box.checked; remember({ layers: OMTSceneView.shown }); OMTSceneView.refresh(); };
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
$('find').addEventListener('click', OMTSceneFind.open);
$('copyOf').addEventListener('click', duplicateTag);
$('copyTag').addEventListener('click', copyTag);
$('pasteTag').addEventListener('click', pasteTag);
$('pasteSettings').addEventListener('click', pasteSettings);
document.addEventListener('keydown', pressKey);
$('duplicate').addEventListener('click', duplicate);
$('saveCopy').addEventListener('click', saveNewCopy);
$('reloadScene').addEventListener('click', () => {
  const index = files.findIndex(item => item.path === file?.path);
  if (index >= 0) openFile(index);
});
$('save').addEventListener('click', saveFile);
$('export').addEventListener('click', exportFile);
$('savePicture').addEventListener('click', () => savePicture().catch(error => status(error.message)));
$('checkScene').addEventListener('click', OMTSceneFind.check);
$('places').addEventListener('click', OMTScenePlaces.open);
$('combine').addEventListener('click', OMTSceneCombine.open);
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
GameFolder.whenSaved(/\.(omt|wav|grn|gr2)$/i, () => folder && !busy && !OMTSceneView.dragging(), async path => {
  await refreshFiles();
  status(`${path.split('/').pop()} was saved in another tab, so the files were read again.`);
});

init();
