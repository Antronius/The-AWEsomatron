const $ = id => document.getElementById(id);
const { get } = OPKFormat;
let folder = null, sprites = { handle: null, granted: false, files: [] }, allFiles = [], files = [], file = null, level = null, selection = [], busy = false, opening = 0, copied = [], pasted = 0;

const status = message => { $('status').textContent = message; };
const isDirty = () => Boolean(level) && !LevelHistory.isSaved();
const canLeave = () => !isDirty() || confirm('Discard your unsaved changes?');
const readBytes = async handle => new Uint8Array(await (await handle.getFile()).arrayBuffer());
const many = (count, one, more = `${one}s`) => `${count} ${count === 1 ? one : more}`;

// The unsaved level is kept in the browser.
const Draft = (() => {
  let timer = 0;

  async function store(mode, action) {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('opkEditor', 1);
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
      if (isDirty()) store('readwrite', drafts => drafts.put({ path: file.path, folder: folder?.name, bytes: OPKFormat.build(level) }, 'level')).catch(() => {});
    }, 1000);
  }

  async function show() {
    const draft = await read(), usable = draft && draft.folder === folder?.name && !isDirty() && files.some(({ path }) => path === draft.path);
    $('restore').hidden = !usable;
    if (usable) $('restore').textContent = `Restore unsaved changes to ${draft.path.split('/').pop()}`;
  }

  async function restore() {
    const draft = await read(), index = files.findIndex(({ path }) => path === draft?.path);
    if (index < 0 || file?.path !== draft.path && !await openFile(index)) return;
    level = OPKFormat.parse(draft.bytes);
    selection = [];
    changed();
    status('Restored the unsaved changes from last time. Use Undo to go back to the saved level.');
  }

  return { drop, keep, show, restore };
})();

function title() {
  $('filename').textContent = file ? `${file.path}${isDirty() ? ' (unsaved)' : ''}` : '';
  GameFolder.opened(file?.path, isDirty(), Boolean(file));
}

function updateTools() {
  const none = !selection.length;
  for (const id of ['copyOf', 'copy', 'remove', 'viewCenter', 'hideTag']) $(id).disabled = none;
  for (const id of ['add', 'saveCopy', 'overview', 'export', 'check', 'fit', 'tags', 'tagTypeFilter', 'tagFilter', 'selectFound']) $(id).disabled = !level;
  $('save').disabled = !level || busy;
  $('paste').disabled = !level || !copied.length;
  $('pasteSettings').disabled = none || !copied.length;
  ChangesWindow.update();
  $('undo').disabled = !level || !LevelHistory.canUndo();
  $('redo').disabled = !level || !LevelHistory.canRedo();
  $('duplicate').disabled = $('reload').disabled = !file || busy;
  $('find').disabled = !files.length;
  $('types').disabled = $('exeFiles').disabled = !OPKProgram.current();
  $('saveExe').hidden = !OPKProgram.isDirty();
  $('hideTag').textContent = `${selection.length && selection.every(OPKView.isHidden) ? 'Show' : 'Hide'} the object${selection.length > 1 ? 's' : ''}`;
  $('showTags').hidden = !OPKView.hiddenCount();
  ArrangeTools.update();
}

// Call after the objects changed. Changes with the same name that follow quickly are one undo step.
function changed(name, listed = true) {
  LevelHistory.touch(name);
  $('restore').hidden = true;
  Draft.keep();
  if (listed) listObjects();
  refresh();
}

function refresh() {
  title();
  rebuild();
  updateTools();
  OPKView.refresh();
}

function rebuild() {
  const top = $('fields').scrollTop, active = $('fields').contains(document.activeElement) ? document.activeElement.dataset.property : null;
  $('fields').replaceChildren(...OPKFields.build(selection));
  $('fields').scrollTop = top;
  if (active) $('fields').querySelector(`[data-property="${CSS.escape(active)}"]`)?.focus({ preventScroll: true });
}

// The choices of the list are whole groups, as "group:Players", or single types.
function foundObjects() {
  const words = $('tagFilter').value.toLowerCase().split(/\s+/).filter(Boolean), type = $('tagTypeFilter').value;
  return (level?.objects ?? []).filter(object => {
    if (type.startsWith('group:') ? OPKTypes.group(object.type) !== type.slice(6) : type && object.type !== type) return false;
    const text = words.length ? `${OPKTypes.title(object.type)} ${object.type} ${['tag', 'event', 'triggeredBy', 'instigator', 'endEvent'].map(name => get(object, name)).join(' ')}`.toLowerCase() : '';
    return words.every(word => text.includes(word));
  });
}

let listed = [];
function listObjects() {
  const type = $('tagTypeFilter').value, counts = new Map(), groups = new Map();
  for (const object of level?.objects ?? []) counts.set(object.type, (counts.get(object.type) ?? 0) + 1);
  for (const [name, count] of counts) {
    const group = OPKTypes.group(name);
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push({ name, count, title: OPKTypes.title(name) });
  }
  $('tagTypeFilter').replaceChildren(new Option('All objects', ''), ...[...groups].sort(([a], [b]) => a.localeCompare(b)).map(([label, types]) => {
    const box = document.createElement('optgroup');
    box.label = label;
    box.append(new Option(`All in "${label}" (${types.reduce((sum, { count }) => sum + count, 0)})`, `group:${label}`), ...types.sort((a, b) => a.title.localeCompare(b.title, undefined, { numeric: true })).map(({ name, count, title }) => new Option(`${title} (${count})`, name)));
    return box;
  }));
  $('tagTypeFilter').value = type;
  if ($('tagTypeFilter').selectedIndex < 0) $('tagTypeFilter').value = '';
  listed = foundObjects();
  $('tags').replaceChildren(...listed.map(object => new Option(OPKTypes.label(object), object.key)));
  showChosen();
}

// Shows what is selected in the list and its place in it.
function showChosen() {
  const list = $('tags'), [first] = selection, at = selection.length === 1 ? listed.findIndex(({ key }) => key === first.key) : -1;
  list.querySelector('[data-extra]')?.remove();
  if (at < 0) {
    const text = selection.length > 1 ? `${selection.length} objects selected` : first ? `${OPKTypes.label(first)} (not in the search)` : listed.length ? 'Choose an object' : level ? 'Nothing found' : '', extra = new Option(text, '');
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

function select(objects, show = false) {
  selection = objects;
  LevelHistory.settle();
  LevelHistory.note();
  $('fields').scrollTop = 0;
  showChosen();
  refresh();
  if (show) OPKView.show(objects);
}

function stepObject(by) {
  const at = selection.length ? listed.findIndex(({ key }) => key === selection[0].key) : -1, next = listed[at < 0 ? (by > 0 ? 0 : listed.length - 1) : at + by];
  if (next) select([next], true);
}

// Puts changed objects in the place of the old ones with the same key.
function replace(objects, name, listed) {
  const next = new Map(objects.map(object => [object.key, object]));
  if (level.objects.every(object => (next.get(object.key) ?? object) === object)) return;
  level = { objects: level.objects.map(object => next.get(object.key) ?? object) };
  selection = selection.map(object => next.get(object.key) ?? object);
  changed(name, listed);
}

function edit(change) {
  try {
    replace(selection.map(change));
  } catch (error) {
    status(error.message);
    rebuild();
  }
}

function insert(objects) {
  level = { objects: [...level.objects, ...objects] };
  selection = objects;
  changed();
  select(objects, true);
}

// The zone runs the level, and the game keeps it in the first place of the file.
function removeSelected() {
  const chosen = selection.filter(({ kind }) => kind !== 'zone'), gone = new Set(chosen.map(({ key }) => key));
  if (!gone.size) return status(selection.length ? 'The zone cannot be removed. The level needs it.' : 'Nothing is selected.');
  level = { objects: level.objects.filter(({ key }) => !gone.has(key)) };
  selection = [];
  changed();
  status(`Removed ${gone.size === 1 ? 'the object' : `${gone.size} objects`}`);
}

// Copies of path points get the next free number in their names, since the game only finds the first one with a name.
function copiesOf(objects, distance) {
  const taken = new Set(level.objects.map(object => get(object, 'tag').toUpperCase()));
  return objects.filter(({ kind }) => kind !== 'zone').map(object => {
    const [, start, number] = /^(.*?)(\d+)$/.exec(get(object, 'tag')) ?? [];
    let copy = OPKFormat.moveBy(OPKFormat.copy(object), distance, distance);
    if (number && (object.kind === 'trigger' || object.type === 'CLOCATION') && taken.has(`${start}${number}`.toUpperCase())) {
      let next = Number(number);
      while (taken.has(`${start}${next}`.toUpperCase())) next++;
      taken.add(`${start}${next}`.toUpperCase());
      copy = OPKFormat.set(copy, 'tag', `${start}${next}`);
    }
    return copy;
  });
}

const spread = () => Number($('snap').value) || 24;

function duplicateSelected() {
  const copies = copiesOf(selection, spread());
  if (copies.length) insert(copies);
}

function copySelected() {
  if (!selection.length) return;
  copied = selection;
  pasted = 0;
  updateTools();
  status(`Copied ${copied.length === 1 ? 'the object' : `${copied.length} objects`}. You can also paste into another level.`);
}

const PASTED = ['radius', 'mass', 'touched', 'collision', 'vision', 'pushable', 'active', 'visible', 'solid', 'event', 'firstEvent', 'triggeredBy', 'instigator', 'endEvent', 'keepInWorld', 'log', 'ignoreMachines', 'ignoreArea', 'dontRunOver', 'when', 'firstWhen', 'action', 'firstAction', 'delay', 'firstDelay', 'reach', 'firstReach'];

// Gives the selected objects what the copied one has, but not its name, place, size or animation.
function pasteSettings() {
  if (!level || !copied.length || !selection.length) return;
  const [source] = copied, fits = selection.filter(({ kind }) => kind === source.kind);
  if (!fits.length) return status('The copied object is of another kind, so its settings do not fit.');
  const values = Object.fromEntries(PASTED.filter(name => OPKFormat.has(source, name)).map(name => [name, get(source, name)]));
  replace(fits.map(object => OPKFormat.change(object, values)));
  status(`Pasted the settings of the copied object into ${fits.length === 1 ? 'this one' : `${fits.length} objects`}`);
}

function paste() {
  if (!level || !copied.length) return;
  const copies = copiesOf(copied, ++pasted * spread());
  if (copies.length) insert(copies);
}

function hideSelected() {
  if (!selection.length) return;
  OPKView.hide(selection, !selection.every(OPKView.isHidden));
  updateTools();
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
    const time = await GameFolder.changedAt(item.handle), next = OPKFormat.parse(await readBytes(item.handle));
    if (mine !== opening) return false;
    if (!canLeave()) return stay();
    if (isDirty()) await Draft.drop();
    file = { path: item.path, handle: item.handle, time };
    level = next;
    selection = [];
    OPKView.forget();
    LevelHistory.reset(true);
    $('tagFilter').value = $('tagTypeFilter').value = '';
    $('tagFilter').dispatchEvent(new Event('input'));
    refresh();
    OPKView.fit();
    $('files').value = index;
    const zone = OPKFormat.zoneOf(level), notes = [OPKPictures.find(`zone${zone}/z${zone}bg.pcx`) ? '' : `The pictures of the game were not found, so only the places are shown. ${spriteHelp()}`, OPKProgram.current() ? '' : 'Without SpongeBob.exe the editor does not know which pictures the objects have.'].filter(Boolean);
    status(`Opened. This is zone ${zone} with ${level.objects.length} objects. ${notes.join(' ')}`);
    return true;
  } catch (error) {
    return mine === opening && stay(`${item.handle.name} could not be opened. ${error.message}`);
  }
}

// The pictures are not in the folder of the installed game but on its CD, so they can have a folder of their own. It is only read.
const SPRITES = 'opkSprites';
const spriteHelp = () => !sprites.handle ? 'Click "Choose the sprite folder" and pick the folder "pics" of the CD.' : !sprites.granted ? 'Click "Reconnect the sprite folder".' : '';

function showSprites() {
  const { handle, granted, files: found } = sprites;
  $('sprites').textContent = !handle ? 'Choose the sprite folder' : granted ? 'Change the sprite folder' : 'Reconnect the sprite folder';
  $('spriteNote').textContent = !handle ? '' : granted ? `${handle.name}: ${many(found.length, 'picture')}` : handle.name;
}

async function loadSprites(handle, granted) {
  sprites = { handle, granted, files: [] };
  try {
    if (granted) sprites.files = (await LevelFiles.scan(handle)).filter(({ path }) => /\.pcx$/i.test(path));
  } catch {
    // The folder was moved or the CD is not in the drive.
    sprites = { handle: null, granted: false, files: [] };
  }
  showSprites();
}

function usePictures() {
  OPKPictures.setFiles(allFiles, sprites.files);
  OPKTypes.forget();
}

async function chooseSprites() {
  try {
    const { handle, granted } = sprites, again = handle && !granted;
    const next = again ? handle : await GameFolder.pickExtra(SPRITES), allowed = !again || await GameFolder.reconnectExtra(handle);
    status('Looking for pictures...');
    await loadSprites(next, allowed);
    usePictures();
    refresh();
    OPKProgramWindows.refresh();
    status(!allowed ? 'The sprite folder was not opened.' : !sprites.handle ? `${next.name} could not be read. Choose the folder again.` : OPKPictures.count() ? `${many(OPKPictures.count(), 'picture')} found` : `There are no pictures of the game in ${next.name}. Choose the folder that has Zone1 to Zone5 in it.`);
  } catch (error) {
    if (error.name !== 'AbortError') status(error.message);
  }
}

// Types that were added to the EXE have the values of the type they are a copy of.
const learnTypes = () => OPKFormat.learn(OPKProgram.all().filter(({ base }) => base).map(({ name, base }) => [name, base]));

async function listFiles() {
  status('Scanning...');
  allFiles = await LevelFiles.scan(folder);
  if (sprites.granted) await loadSprites(sprites.handle, true);
  usePictures();
  await OPKProgram.setFiles(allFiles);
  learnTypes();
  files = allFiles.filter(({ path }) => OPKFormat.isLevel(path)).sort((a, b) => a.path.localeCompare(b.path));
  showFiles();
  await Draft.show();
  updateTools();
  status(files.length ? `${many(files.length, 'level')} and ${many(OPKPictures.count(), 'picture')} found. ${OPKPictures.count() ? '' : spriteHelp()}` : 'No levels were found. The mod folder needs the files of SpongeBob SquarePants: Operation Krabby Patty.');
}

function showFiles() {
  const names = GameFolder.labels(files);
  $('files').replaceChildren(...files.flatMap((item, i) => {
    if (!GameFolder.matches(item.path, $('fileFilter').value)) return [];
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
    refresh();
    status(`${many(files.length, 'level')} found. The file lists are up to date.`);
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
  try {
    if (!await GameFolder.mayReplace(file)) return status('Not saved');
    status('Saving...');
    const state = level;
    await LevelFiles.write(file.handle, OPKFormat.build(state));
    file.time = await GameFolder.changedAt(file.handle);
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

async function saveCopy(open) {
  if (!level || busy || open && !canLeave()) return;
  try {
    const name = GameFolder.askName('Name of the new level. The game only opens the names that are in the EXE, such as Zone1r.sav.', file.path.split('/').pop().replace(/\.sav$/i, ' copy.sav'));
    if (!name) return;
    const path = [...file.path.split('/').slice(0, -1), /\.sav$/i.test(name) ? name : `${name}.sav`].join('/'), handle = await LevelFiles.create(folder, path);
    if (!handle) throw new Error('That file already exists. Choose another name.');
    await LevelFiles.write(handle, OPKFormat.build(level));
    await listFiles();
    if (open) {
      LevelHistory.markSaved();
      await Draft.drop();
      await openFile(files.findIndex(item => item.path === path));
    } else refresh();
    status(open ? `Saved and opened ${path}` : `Saved a copy as ${path}. The open level is unchanged.`);
  } catch (error) {
    status(`The copy could not be saved: ${error.message}`);
  }
}

async function saveProgram() {
  try {
    status(await OPKProgram.save());
  } catch (error) {
    status(error.message);
  }
  OPKProgramWindows.refresh();
  OPKProgramWindows.tell($('status').textContent);
  updateTools();
}

// The file with this path, in any capitals, or a new one.
const fileAt = async path => allFiles.find(item => item.path.toLowerCase() === path.toLowerCase())?.handle ?? LevelFiles.create(folder, path);

// The game looks in "pics" next to its EXE before it looks on the CD, so that is where a changed picture goes.
function pictureTarget(key) {
  const now = OPKPictures.find(key), program = OPKProgram.current()?.item.path;
  return program === undefined && now && !now.isSprite ? now.path : [...(program ?? '').split('/').slice(0, -1), 'pics', ...(now?.path ?? key).split('/').slice(-key.split('/').length)].join('/');
}

let replacing = '';
function pictureButtons(key) {
  const replace = (text, title) => OPKFields.button(text, () => {
    replacing = key;
    $('pictureFile').value = '';
    $('pictureFile').click();
  }, title);
  if (!OPKPictures.find(key)) return [Object.assign(document.createElement('small'), { className: 'missing', textContent: 'Not found' }), replace('Add the picture', `Puts a picture in the game as ${key}`)];
  return [
    OPKFields.button('Export', async () => {
      try {
        const canvas = OPKPictures.toCanvas(await OPKPictures.read(key), false, /bt\.pcx$/.test(key) ? () => null : null), blob = await new Promise(resolve => canvas.toBlob(resolve));
        LevelFiles.download(key.split('/').pop().replace(/pcx$/, 'png'), blob);
      } catch (error) {
        status(error.message);
      }
    }, 'Saves the picture as PNG'),
    OPKFields.button('Edit', () => editPicture(key), 'Paint on the picture'),
    replace('Replace', 'Puts another picture in its place')
  ];
}

const tellPicture = text => {
  status(text);
  OPKProgramWindows.tell(text);
};

async function editPicture(key) {
  try {
    const old = await readBytes(OPKPictures.find(key).handle), isMap = ImageTools.isGroundMap(key), palette = isMap ? ImageTools.groundColours(old) : null, isLarge = /^zone\d\/z\db[gt]\.pcx$/.test(key);
    const next = await PicturePaint.open({
      image: ImageTools.readPCX(old), title: key.split('/').pop(), palette, ground: palette ? [...palette.find(({ number }) => number === ImageTools.OFF_GROUND), 255] : null,
      note: isMap ? 'The colours of a ground map say where the player can walk, so only its own colours can be used.' : isLarge ? 'The game expects this picture in the size it has now.' : 'A PCX has 256 colours, and every pixel is either solid or see-through.'
    });
    if (next) await savePicture(key, OPKPictures.decode(ImageTools.paintPCX(old, next, isMap)), isLarge);
  } catch (error) {
    tellPicture(`The picture could not be changed: ${error.message}`);
  }
}

async function replacePicture(chosen, key) {
  try {
    const old = OPKPictures.find(key) ? await OPKPictures.read(key) : { palette: new Uint8Array(768) }, isLarge = /^zone\d\/z\db[gt]\.pcx$/.test(key);
    let next = null;
    if (/\.pcx$/i.test(chosen.name)) next = OPKPictures.decode(new Uint8Array(await chosen.arrayBuffer()));
    else {
      const image = await createImageBitmap(chosen, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }), canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height }), context = canvas.getContext('2d');
      context.drawImage(image, 0, 0);
      next = OPKPictures.fromPixels(context.getImageData(0, 0, image.width, image.height), old, /bt\.pcx$/.test(key));
    }
    await savePicture(key, next, isLarge);
  } catch (error) {
    tellPicture(`The picture could not be replaced: ${error.message}`);
  }
}

async function savePicture(key, next, isLarge) {
  const old = OPKPictures.find(key) ? await OPKPictures.read(key) : {}, target = pictureTarget(key);
  if (isLarge && (next.width !== old.width || next.height !== old.height)) throw new Error(`This picture must be ${old.width} x ${old.height}.`);
  if (allFiles.some(({ path }) => path.toLowerCase() === target.toLowerCase()) && !confirm(`Replace ${target}?`)) return;
  await LevelFiles.write(await fileAt(target), OPKPictures.encode(next));
  allFiles = await LevelFiles.scan(folder);
  usePictures();
  refresh();
  OPKProgramWindows.refresh();
  tellPicture(`Saved ${target}.${OPKPictures.find(key).path === target ? '' : ' Another copy of this picture is shown here.'}${!old.width || next.width === old.width && next.height === old.height ? '' : ` The size was ${old.width} x ${old.height} before.`}`);
}

// The types that fit in this level, from the EXE or else from the level itself.
function usableTypes() {
  const zone = OPKFormat.zoneOf(level), names = OPKProgram.current() ? OPKProgram.all().map(({ name }) => name) : [...new Set(level.objects.map(({ type }) => type))];
  return names.filter(name => OPKFormat.kindOf(name) !== 'zone' && [0, zone].includes(OPKTypes.zone(name)));
}

function showUsable() {
  const groups = new Map();
  for (const name of usableTypes()) {
    const title = OPKTypes.title(name), group = OPKTypes.group(name);
    if (!GameFolder.matches(`${title} ${name} ${group}`, $('addSearch').value)) continue;
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push(new Option(`${title} (${name})`, name));
  }
  $('addList').replaceChildren(...[...groups].sort(([a], [b]) => a.localeCompare(b)).map(([label, options]) => OPKFields.make('optgroup', { label }, ...options.sort((a, b) => a.text.localeCompare(b.text, undefined, { numeric: true })))));
  if ($('addList').options.length) $('addList').selectedIndex = 0;
  showUsableOne();
}

function showUsableOne() {
  const type = $('addList').value, canvas = $('addPreview'), sprite = type && OPKTypes.sprite(type, OPKFormat.zoneOf(level)), count = level.objects.filter(object => object.type === type).length;
  $('addUse').disabled = !type;
  $('addInfo').textContent = !type ? 'Nothing was found.' : count ? `${count} in this level` : 'Not in this level yet. The zone may not do anything with it.';
  canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
  if (sprite) LevelFiles.drawPicture(canvas, sprite.image, 2);
}

// A new object is a copy of one of the same type, from this level or another one, or else made from one of the same kind.
async function addObject() {
  const type = $('addList').value, target = file, kind = OPKFormat.kindOf(type);
  if (!type || busy) return;
  $('addUse').disabled = true;
  try {
    const base = OPKTypes.baseOf(type), near = objects => objects.find(object => object.type === base) ?? objects.find(object => object.kind === kind);
    let example = level.objects.find(object => object.type === type), alike = near(level.objects);
    for (const item of files) {
      if (example) break;
      const { objects } = await readBytes(item.handle).then(OPKFormat.parse).catch(() => ({ objects: [] }));
      example = objects.find(object => object.type === type);
      if (alike?.type !== base) alike = objects.find(object => object.type === base) ?? alike ?? near(objects);
    }
    if (file !== target) return;
    if (!example && !alike) throw new Error('No level in the mod folder has an object like this to make it from.');
    let object = OPKFormat.create(type, example ?? alike);
    const step = Number($('snap').value) || 1, [x, y] = OPKView.centre().map(value => Math.round(value / step) * step), [left, top] = OPKFormat.placeOf(object);
    object = OPKFormat.change(OPKFormat.moveBy(object, x - left, y - top), { touched: 0 });
    if (kind === 'trigger' || type === 'CLOCATION') {
      const taken = new Set(level.objects.map(item => get(item, 'tag').toUpperCase())), start = get(object, 'tag').replace(/\d+$/, '');
      let number = 0;
      while (taken.has(`${start}${number}`.toUpperCase())) number++;
      object = OPKFormat.set(object, 'tag', `${start}${number}`);
    }
    $('addDialog').close();
    insert([object]);
    status(`Added ${OPKTypes.label(object)}`);
  } catch (error) {
    $('addInfo').textContent = error.message;
  } finally {
    $('addUse').disabled = false;
  }
}

function showOverview() {
  const counts = new Map(), zone = OPKFormat.zoneOf(level);
  for (const { type } of level.objects) counts.set(type, (counts.get(type) ?? 0) + 1);
  $('overviewInfo').textContent = `${file.path}: zone ${zone}, ${/w\.sav$/i.test(file.path) ? 'the wrong side of the bed, ' : /r\.sav$/i.test(file.path) ? 'the right side of the bed, ' : ''}${level.objects.length} objects of ${counts.size} types.${isDirty() ? ' It has unsaved changes.' : ''}`;
  $('overviewTypes').replaceChildren(...[...counts].sort((a, b) => b[1] - a[1]).map(([type, count]) => OPKFields.button(`${OPKTypes.title(type)} (${count})`, () => {
    $('overviewDialog').close();
    $('tagFilter').value = '';
    $('tagTypeFilter').value = type;
    $('tagFilter').dispatchEvent(new Event('input'));
    select([]);
    stepObject(1);
  }, type)));
  $('overviewDialog').showModal();
}

const KEYS = [
  ['Ctrl+S', 'Save the level'], ['Ctrl+F', 'Find and replace'], ['Ctrl+Z, Ctrl+Y', 'Undo, redo'], ['Ctrl+C, Ctrl+V', 'Copy or paste objects, also between levels'], ['Ctrl+Shift+V', 'Paste only the settings of the copied object'], ['Ctrl+D', 'Duplicate'], ['Ctrl+A', 'Select every object that was found'], ['Alt+Left, Alt+Right', 'Previous or next object'], ['Delete', 'Remove'],
  ['Arrow keys', 'Move the selected objects, faster with Shift'], ['F', 'Go to the object'], ['H', 'Hide or show'], ['Home', 'Show the whole level'], ['Esc', 'Select nothing, or put back what you are dragging'], ['Shift and drag', 'Select with a box'], ['Right mouse button', 'Move the view'], ['Scroll', 'Zoom']
];

function onKey(event) {
  if (document.querySelector('dialog[open]')) return;
  if (OPKView.isDragging()) {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    OPKView.drop();
    if (LevelHistory.cancel()) status('Put back where it was');
    return;
  }
  const key = event.key.toLowerCase(), control = event.ctrlKey || event.metaKey, typing = event.target.matches('input:not([type="checkbox"]), textarea, select');
  const act = action => {
    event.preventDefault();
    action();
  };
  if (control && key === 's') return act(() => {
    document.activeElement?.blur();
    saveFile();
  });
  if (control && key === 'f') return act(() => { if (files.length) LevelFind.open(); });
  if (!level || typing && !(event.altKey && event.target.matches('select'))) return;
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
    return;
  }
  const inView = event.target === $('view') || event.target === document.body, step = (Number($('snap').value) || 1) * (event.shiftKey ? 10 : 1), way = { arrowleft: [-step, 0], arrowright: [step, 0], arrowup: [0, -step], arrowdown: [0, step] }[key];
  if (way && inView && selection.length) act(() => replace(selection.filter(OPKView.hasPlace).map(object => OPKFormat.moveBy(object, ...way)), 'move', false));
  else if (key === 'delete') act(removeSelected);
  else if (key === 'f') act(() => OPKView.fit(selection));
  else if (key === 'h') act(hideSelected);
  else if (key === 'home' && inView) act(() => OPKView.fit());
  else if (key === '?') act(() => $('keysDialog').showModal());
  else if (key === 'escape') act(() => select([]));
}

OPKPictures.init({
  read: readBytes, redraw: () => {
    OPKView.refresh();
    OPKProgramWindows.drawFrames();
    if ($('addDialog').open) showUsableOne();
  }
});
OPKProgram.init({
  read: readBytes, write: LevelFiles.write, keepCopy: async (path, bytes) => {
    const handle = await LevelFiles.create(folder, path);
    if (handle) await LevelFiles.write(handle, bytes);
    return Boolean(handle);
  }
});

const TEXTS = [['tag', 'Name'], ['event', 'Goes to'], ['triggeredBy', 'Waits for'], ['instigator', 'Acts for'], ['endEvent', 'After animation'], ['animation', 'Animation']];
LevelFind.init({
  noun: 'level', files: () => files, current: () => level, path: () => file.path, isOpen: item => Boolean(level) && item.path === file.path,
  read: async item => OPKFormat.parse(await readBytes(item.handle)), write: (item, data) => LevelFiles.write(item.handle, OPKFormat.build(data)),
  look: ({ objects }, fits) => objects.flatMap((object, mark) => {
    const title = OPKTypes.label(object), found = TEXTS.find(([name, label]) => get(object, name) && fits(`${label} ${get(object, name)}`));
    return found || fits(`${title} ${object.type}`) ? [{ title, text: found ? `${found[1]}: ${get(object, found[0])}` : object.type, mark }] : [];
  }),
  replaced: ({ objects }, pattern, to) => {
    let count = 0;
    return {
      data: { objects: objects.map(object => TEXTS.reduce((now, [name]) => {
        const value = get(now, name) ?? '', next = value.replace(pattern, () => to);
        if (next === value) return now;
        count += value.match(pattern).length;
        return OPKFormat.set(now, name, next);
      }, object)) }, get count() { return count; }
    };
  },
  apply: data => {
    const next = new Map(data.objects.map(object => [object.key, object]));
    selection = selection.map(({ key }) => next.get(key));
    level = data;
    changed();
  },
  open: item => openFile(files.findIndex(({ path }) => path === item.path)),
  go: mark => { if (level.objects[mark]) select([level.objects[mark]], true); },
  check: (data, path, missing) => OPKCheck.run(data, path, missing).map(({ object, text }) => ({ title: OPKTypes.label(object), text, mark: data.objects.indexOf(object) })),
  saved: refreshFiles
});
// What is different from the saved level or another one.
ChangesWindow.init({
  noun: 'level', status, isOpen: () => Boolean(level), file: () => file, files: () => files, read: bytes => OPKFormat.parse(bytes),
  compare: other => {
    // The places that the game works out by itself follow the position.
    const titleOf = object => [OPKTypes.label(object), get(object, 'tag')].filter(Boolean).join(' - '), skip = ['before', 'start', 'drawn', 'playerX', 'playerZ', 'screenX', 'screenY'];
    const textOf = value => [value].flat().map(part => typeof part === 'number' ? Math.round(part * 1e4) / 1e4 : part).join(', ');
    const { pairs, gone, fresh, order } = ChangesWindow.match(other.objects, level.objects, object => ({ type: object.type, name: get(object, 'tag'), values: new Map(OPKFormat.LAYOUTS[object.kind].map(([name]) => name).filter(name => !skip.includes(name)).map(name => [ChangesWindow.words(name), textOf(get(object, name))])) }));
    return [
      ...pairs.filter(({ details }) => details.length).map(({ from, to, details }) => ({ kind: 'changed', title: titleOf(to), details, go: () => select([to], true), back: () => replace([{ ...OPKFormat.copy(from), key: to.key }]) })),
      ...fresh.map(object => ({ kind: 'new', title: titleOf(object), go: () => select([object], true), ...object.kind === 'zone' ? {} : { back: () => {
        level = { objects: level.objects.filter(({ key }) => key !== object.key) };
        selection = selection.filter(({ key }) => key !== object.key);
        changed();
      } } })),
      // The zone has to stay the first object.
      ...gone.map(object => ({ kind: 'gone', title: titleOf(object), ...object.kind === 'zone' ? {} : { back: () => {
        level = { objects: level.objects.toSpliced(Math.max(1, ChangesWindow.placeFor(object, other.objects, level.objects, pairs)), 0, OPKFormat.copy(object)) };
        changed();
      } } })),
      ...ChangesWindow.orderOf(level.objects, order, 'objects', objects => {
        level = { objects };
        changed();
      })
    ];
  }
});
LevelHistory.init({
  state: () => ({ objects: level?.objects, selection: selection.map(({ key }) => key) }),
  restore: ({ objects, selection: keys }) => {
    level = { objects };
    selection = objects.filter(({ key }) => keys.includes(key));
    if (isDirty()) Draft.keep();
    else Draft.drop();
    listObjects();
    refresh();
  }
});
OPKView.init({
  canvas: $('view'), level: () => level, selection: () => selection, snap: () => Math.max(0, Number($('snap').value) || 0), select, settle: LevelHistory.settle,
  edit: (objects, name) => replace(objects, name, false), hover: (x, y, ground) => { $('cell').textContent = `Right ${Math.round(x)}, down ${Math.round(y)}${ground ? `, ${ground}` : ''}`; }
});
OPKFields.init({
  level: () => level, rebuild, edit, set: (name, value) => edit(object => OPKFormat.set(object, name, value)), select: objects => select(objects, true), openType: type => OPKProgramWindows.openTypes(type), pictureButtons,
  editProgram: edits => {
    try {
      OPKProgram.change(edits);
      status('Changed, but not saved in the EXE yet.');
    } catch (error) {
      status(error.message);
    }
    refresh();
  }
});
OPKProgramWindows.init({
  level: () => level, status, save: saveProgram, pictureButtons, sounds: () => allFiles.flatMap(({ path }) => /(?:^|\/)sounds\/([^/]+\.wav)$/i.exec(path)?.[1] ?? []), changed: () => {
    learnTypes();
    OPKTypes.forget();
    if (level) rebuild();
    updateTools();
    OPKView.refresh();
  },
  modelLink: name => {
    const item = allFiles.find(({ path }) => `/${path.toLowerCase()}`.endsWith(`/pros/${name.toLowerCase()}`));
    return item ? `ModelEditor.html${GameFolder.linkTo(item.path)}` : null;
  },
  findSound: name => {
    const end = `/${name.toLowerCase().replaceAll('\\', '/')}`;
    return allFiles.find(({ path }) => `/${path.toLowerCase()}`.endsWith(end.startsWith('/sounds/') ? end : `/sounds${end}`)) ?? null;
  }
});

// Settings of the page that are kept for the next time.
const SETTINGS = 'opkEditorView';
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

const LAYERS = [['ground', 'Background'], ['objects', 'Scenery'], ['front', 'In front'], ['people', 'People'], ['hidden', 'Invisible objects'], ['paths', 'Path points'], ['map', 'Ground map']];
$('layers').append(...LAYERS.map(([name, text]) => {
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.checked = OPKView.layers[name] = remembered().layers?.[name] ?? OPKView.layers[name];
  input.onchange = () => {
    OPKView.layers[name] = input.checked;
    remember({ layers: { ...OPKView.layers } });
    OPKView.refresh();
  };
  return OPKFields.make('label', name === 'map' ? { title: 'Grey can be walked on, and lighter is higher. Pink stops everybody, red stops the townspeople, and blue is off the ground.' } : {}, input, text);
}));
$('keysList').append(...KEYS.flatMap(([keys, text]) => [OPKFields.make('dt', { textContent: keys }), OPKFields.make('dd', { textContent: text })]));

// Lining up and rows of copies.
function repeatSelected(count, { x = 0, y = 0 }) {
  const made = [], before = level;
  // Path points get new names, and each copy must know the names of the ones before.
  for (let i = 1; i <= count; i++) {
    const copies = copiesOf(selection.filter(OPKView.hasPlace), 0).map(object => OPKFormat.moveBy(object, x * i, y * i));
    made.push(...copies);
    level = { objects: [...level.objects, ...copies] };
  }
  level = before;
  insert(made);
  status(`Made ${made.length === 1 ? 'one copy' : `${made.length} copies`}. Use Undo to remove them.`);
}
const canMove = object => object.kind !== 'zone' && OPKView.hasPlace(object);
ArrangeTools.init($('arrange'), {
  status, repeat: repeatSelected,
  kinds: () => [{
    items: selection.filter(canMove).map(item => {
      const { x, y, width, height } = OPKView.boxOf(item);
      return { item, places: { x: [x, x + width], y: [y, y + height] } };
    }),
    axes: [
      { key: 'x', names: { low: 'Left sides', middle: 'Middles, left / right', high: 'Right sides', even: 'The same space between them, left / right' } },
      { key: 'y', names: { low: 'Top sides', middle: 'Middles, up / down', high: 'Bottom sides', even: 'The same space between them, up / down' } }
    ]
  }],
  ways: () => selection.length && selection.every(canMove) ? [{ key: 'x', name: 'Right', step: 60 }, { key: 'y', name: 'Down', step: 0 }] : null,
  move: moves => replace(moves.map(([object, { x = 0, y = 0 }]) => OPKFormat.moveBy(object, x, y)))
});

$('files').onchange = () => openFile(Number($('files').value));
$('fileFilter').oninput = showFiles;
$('refresh').onclick = refreshFiles;
$('reload').onclick = () => openFile(files.findIndex(({ path }) => path === file?.path));
$('duplicate').onclick = () => saveCopy(true);
$('saveCopy').onclick = () => saveCopy(false);
$('restore').onclick = () => Draft.restore().catch(error => status(error.message));
$('save').onclick = saveFile;
$('saveExe').onclick = saveProgram;
$('export').onclick = () => {
  LevelFiles.download(file.path.split('/').pop(), OPKFormat.build(level));
  status(`Exported ${file.path.split('/').pop()}`);
};
$('undo').onclick = LevelHistory.undo;
$('redo').onclick = LevelHistory.redo;
$('check').onclick = LevelFind.check;
$('find').onclick = LevelFind.open;
$('types').onclick = () => OPKProgramWindows.openTypes(selection[0]?.type);
$('sprites').onclick = chooseSprites;
$('exeFiles').onclick = OPKProgramWindows.openFiles;
$('overview').onclick = showOverview;
$('overviewClose').onclick = () => $('overviewDialog').close();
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
$('tags').onchange = () => select(level.objects.filter(({ key }) => String(key) === $('tags').value), true);
$('add').onclick = () => {
  $('addSearch').value = '';
  $('addDialog').showModal();
  showUsable();
};
$('addSearch').oninput = showUsable;
$('addList').onchange = showUsableOne;
$('addList').ondblclick = $('addUse').onclick = addObject;
$('addCancel').onclick = () => $('addDialog').close();
$('copyOf').onclick = duplicateSelected;
$('copy').onclick = copySelected;
$('paste').onclick = paste;
$('pasteSettings').onclick = pasteSettings;
$('snap').addEventListener('input', OPKView.refresh);
$('remove').onclick = removeSelected;
$('animate').onchange = () => {
  OPKView.animate($('animate').checked);
  remember({ animate: $('animate').checked });
};
$('fit').onclick = () => OPKView.fit();
$('viewCenter').onclick = () => OPKView.fit(selection);
$('hideTag').onclick = hideSelected;
$('showTags').onclick = () => {
  OPKView.showAll();
  updateTools();
};
$('pictureFile').onchange = () => { if ($('pictureFile').files.length) replacePicture($('pictureFile').files[0], replacing); };
$('keys').onclick = () => $('keysDialog').showModal();
$('keysClose').onclick = () => $('keysDialog').close();
document.addEventListener('keydown', onKey);
window.addEventListener('beforeunload', event => {
  if (isDirty() || OPKProgram.isDirty()) event.preventDefault();
});

async function start() {
  const { view = true, animate } = remembered();
  setFocus(view);
  $('animate').checked = Boolean(animate);
  OPKView.animate($('animate').checked);
  updateTools();
  await GameFolder.connect(await GameFolder.get(), status, async handle => {
    folder = handle;
    const extra = await GameFolder.getExtra(SPRITES);
    await loadSprites(extra.handle, extra.granted);
    await listFiles();
    await GameFolder.openLinked(files, openFile);
    updateTools();
  });
}

// What another tab saved is shown here too.
GameFolder.whenSaved(/\.(pcx|wav)$/i, () => folder && !busy, async path => {
  await refreshFiles();
  status(`${path.split('/').pop()} was saved in another tab, so the files were read again.`);
});

start().catch(error => {
  console.error(error);
  status(error.message);
});
