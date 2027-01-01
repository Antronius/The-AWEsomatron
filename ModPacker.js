const $ = id => document.getElementById(id);
// "items" are the files that are different from the original game: { path, kind, on, size, handle, changes }. Programs have "changes" from
// ModProgram. Without the original game every file is listed, and the user chooses.
const SHOWN = 400, KINDS = { new: 'New', changed: 'Changed', missing: 'Missing', file: 'File' }, FIELDS = ['name', 'author', 'version', 'description'], PICTURE = 5 * 1024 * 1024;
let folder = null, found = [], homes = [], home = null, original = null, waiting = null, items = [], notes = [], picture = null, busy = false, compared = false, shownPicture = null;

const status = text => { $('status').textContent = text; };
const plural = (number, one, more = `${one}s`) => `${number} ${number === 1 ? one : more}`;
const sizeOf = bytes => bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
const readBytes = async handle => new Uint8Array(await (await handle.getFile()).arrayBuffer());
const originalKey = () => `originalGame-${home.game.id}`, pictureKey = () => `picture-${draftKey()}`, draftKey = () => `modPacker:${folder.name}/${home.home}${home.game.id}`;
const make = (tag, props = {}, ...parts) => {
  const element = Object.assign(document.createElement(tag), props);
  element.append(...parts);
  return element;
};

// Nothing else can be clicked while this runs.
async function work(task) {
  if (busy) return;
  busy = true;
  show();
  try {
    await task();
  } catch (error) {
    if (error.name !== 'AbortError') {
      console.warn(error);
      status(error.message);
    }
  }
  busy = false;
  show();
}

// What the user filled in and did not want in the mod is still there the next time.
function keepDraft() {
  if (!home) return;
  const draft = Object.fromEntries(FIELDS.map(id => [id, $(id).value]));
  if (compared) draft.choice = Object.fromEntries(items.filter(({ on, kind, isInstalled }) => on !== (!isInstalled && (kind === 'new' || kind === 'changed'))).map(({ path, on }) => [path, on]));
  else draft.choice = readDraft().choice;
  try {
    localStorage.setItem(draftKey(), JSON.stringify(draft));
  } catch {
    // It is only a convenience.
  }
}
function readDraft() {
  try {
    return JSON.parse(localStorage.getItem(draftKey())) ?? {};
  } catch {
    return {};
  }
}

const wanted = () => {
  const words = $('search').value.trim();
  return words ? items.filter(({ path }) => GameFolder.matches(path, words)) : items;
};

function showItems() {
  const list = wanted(), chosen = items.filter(({ on }) => on);
  $('changes').replaceChildren(...list.slice(0, SHOWN).map(item => {
    const box = make('input', { type: 'checkbox', checked: item.on, disabled: busy });
    box.onchange = () => {
      item.on = box.checked;
      keepDraft();
      showItems();
    };
    const text = make('span', { textContent: item.path });
    if (item.omt) text.append(make('br'), make('small', { textContent: `Only the differences: ${ModOMT.describe(item.omt)}.` }));
    if (item.changes) text.append(make('br'), make('small', { textContent: `${ModProgram.describe(item.changes).join('. ')}.` }));
    return make('label', {}, box, make('span', { className: `kind ${item.kind}`, textContent: KINDS[item.kind] }), text, make('small', { textContent: item.kind === 'missing' || item.changes ? '' : sizeOf(item.size) }));
  }), ...list.length > SHOWN ? [make('p', { textContent: `${list.length - SHOWN} more files are not shown. Search to find them.` })] : []);
  $('changes').hidden = !list.length;
  const size = chosen.reduce((sum, { size, changes, kind }) => sum + (changes || kind === 'missing' ? 0 : size), 0);
  $('summary').textContent = items.length ? `${chosen.length} of ${plural(items.length, 'file')} chosen, ${sizeOf(size)} before packing.` : 'Nothing is different from the original game.';
  $('save').disabled = busy || !chosen.length;
}

function show() {
  $('foldersBox').hidden = $('aboutBox').hidden = !home;
  $('changesBox').hidden = !compared;
  for (const id of ['games', 'original', 'compare', 'all', 'none', 'choosePicture', 'noPicture', 'older', ...FIELDS]) $(id).disabled = busy;
  if (!home) return;
  $('games').hidden = homes.length < 2;
  $('modInfo').textContent = `Your mod: ${home.game.title}, in ${folder.name}${home.home ? `/${home.home.slice(0, -1)}` : ''}.`;
  $('original').textContent = waiting ? `Allow access to "${waiting.name}"` : original ? 'Choose another original' : 'Choose the original game';
  $('originalInfo').textContent = original ? `The original game: ${original.name}${original.home ? `/${original.home.slice(0, -1)}` : ''}.` : 'Choose the folder of an original copy of the game, so the packer can find everything that you changed. It is only read. Without one you choose the files yourself.';
  $('picture').hidden = $('noPicture').hidden = !picture;
  if (picture && shownPicture !== picture) {
    URL.revokeObjectURL($('picture').src);
    $('picture').src = URL.createObjectURL(new Blob([picture.bytes]));
    shownPicture = picture;
  }
  $('notes').replaceChildren(...notes.map(textContent => make('p', { className: 'warn', textContent })));
  if (compared) showItems();
}

async function isSame(a, b) {
  if (a.size !== b.size) return false;
  // Windows keeps the time when a file is copied.
  if (a.lastModified === b.lastModified) return true;
  const step = 4 * 1024 * 1024;
  for (let at = 0; at < a.size; at += step) {
    const [one, other] = (await Promise.all([a, b].map(file => file.slice(at, at + step).arrayBuffer()))).map(buffer => new Uint8Array(buffer));
    for (let i = 0; i < one.length; i++) if (one[i] !== other[i]) return false;
  }
  return true;
}

// Programs are compared with the original, or else with the ".bak" that the editors made.
async function compareProgram(item, first, backup) {
  const bytes = await readBytes(item.handle), problems = [];
  for (const base of [first, backup].filter(Boolean)) {
    try {
      const changes = await ModProgram.compare(await readBytes(base.handle), bytes);
      return changes && { ...item, kind: 'changed', size: 0, changes };
    } catch (error) {
      problems.push(error.message);
    }
  }
  if (problems.length) notes.push(`${item.path} is left out. ${problems[0]}`);
  return null;
}

async function compare() {
  compared = false;
  items = [];
  notes = [];
  status('Looking for files...');
  found = await LevelFiles.scan(folder);
  const inside = (files, start) => new Map(files.filter(({ path }) => path.startsWith(start)).map(({ path, handle }) => [path.slice(start.length).toLowerCase(), { path: path.slice(start.length), handle }]));
  const mine = inside(found, home.home), theirs = original ? inside(await LevelFiles.scan(original.handle), original.home) : null, left = [];
  const jobs = [...mine].filter(([path]) => !ModFile.isPersonal(path)), programs = [];
  let done = 0;
  const one = async ([key, item]) => {
    const other = theirs?.get(key);
    if (ModFile.gameOf(key)) return programs.push([key, item, other]);
    if (ModFile.isProgram(key)) {
      if (theirs && (!other || !await isSame(...await Promise.all([item, other].map(({ handle }) => handle.getFile()))))) left.push(item.path);
      return;
    }
    const problem = ModFile.problemWith(item.path);
    if (problem) return notes.push(`${item.path} is left out. ${problem}`);
    const file = await item.handle.getFile();
    if (!theirs) return items.push({ ...item, kind: 'file', size: file.size, time: file.lastModified, on: false });
    if (!other) items.push({ ...item, kind: 'new', size: file.size, on: true });
    else if (!await isSame(file, await other.handle.getFile())) {
      // An OMT file that was only packed again has the same in it.
      const omt = /\.omt$/i.test(key) ? ModOMT.compare(...await Promise.all([other, item].map(({ handle }) => readBytes(handle)))) : undefined;
      if (omt !== null) items.push({ ...item, kind: 'changed', size: omt ? omt.part.length : file.size, omt, on: true });
    }
  };
  // A few files at the same time, as most of the time is waiting for the disk.
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (jobs.length) {
      const job = jobs.shift();
      try {
        await one(job);
      } catch (error) {
        // One file that cannot be read must not stop the others.
        notes.push(`${job[1].path} could not be read, so it is left out: ${error.message}`);
      }
      if (!(++done % 25)) status(`Comparing: ${done} of ${done + jobs.length} files`);
    }
  }));
  for (const [key, item, other] of programs) {
    status(`Comparing ${item.path}...`);
    const program = await compareProgram(item, other, mine.get(`${key}.bak`));
    if (program) items.push({ ...program, on: true });
  }
  if (theirs) {
    for (const [key, { path }] of theirs) if (!mine.has(key) && !ModFile.problemWith(path)) items.push({ path, kind: 'missing', size: 0, on: false });
    if (items.some(({ kind }) => kind === 'missing')) notes.push('Missing files are in the original game and not in your mod folder. Choose them only when your mod should take them away.');
  }
  if (left.length) notes.push(`Other programs are never put in a mod, so these are left out: ${left.slice(0, 8).join(', ')}${left.length > 8 ? ` and ${left.length - 8} more` : ''}.`);
  const state = mine.get(ModInstall.STATE.toLowerCase());
  if (state) {
    const installed = await state.handle.getFile().then(file => file.text()).then(text => JSON.parse(text).files ?? {}).catch(() => ({})), others = [];
    for (const item of items) {
      const entry = installed[item.path.toLowerCase()];
      if (!entry || item.kind !== 'missing' && (await item.handle.getFile()).lastModified !== entry.time) continue;
      item.on = false;
      item.isInstalled = true;
      others.push(item.path);
    }
    if (others.length) notes.push(`${plural(others.length, 'file is', 'files are')} from mods that the Mod Installer put in this folder, so ${others.length === 1 ? 'it is' : 'they are'} not chosen.`);
    else if (Object.keys(installed).length) notes.push('The Mod Installer was used in this folder. Turn off the files that are from mods of other people.');
  }
  const order = theirs ? ['new', 'changed', 'missing'] : ['changed', 'file'];
  items.sort((a, b) => Boolean(b.changes) - Boolean(a.changes) || order.indexOf(a.kind) - order.indexOf(b.kind) || (b.time ?? 0) - (a.time ?? 0) || a.path.localeCompare(b.path));
  const { choice = {} } = readDraft();
  for (const item of items) if (Object.hasOwn(choice, item.path)) item.on = choice[item.path];
  compared = true;
  status(theirs ? '' : 'The files that were changed last are at the top.');
}

async function useOriginal(handle) {
  waiting = null;
  if (await handle.isSameEntry(folder)) throw new Error('That is the mod folder. Choose a folder with a copy of the game that was not changed.');
  status('Looking for the game...');
  const game = ModInstall.gamesIn(await LevelFiles.scan(handle)).find(({ game }) => game.id === home.game.id);
  if (!game) throw new Error(`"${handle.name}" has no copy of ${home.game.title}.`);
  original = { handle, name: handle.name, home: game.home };
  await compare();
}

async function openHome(next) {
  home = next;
  original = waiting = picture = null;
  compared = false;
  const draft = readDraft();
  for (const id of FIELDS) $(id).value = draft[id] ?? '';
  picture = await GameFolder.kept(pictureKey()).catch(() => null);
  const { handle, granted } = await GameFolder.getExtra(originalKey());
  if (handle && granted) return useOriginal(handle);
  waiting = handle;
  if (!handle) return compare();
  status('');
}

async function use(handle) {
  folder = handle;
  status('Looking for games...');
  found = await LevelFiles.scan(handle);
  homes = ModInstall.gamesIn(found);
  $('games').replaceChildren(...homes.map(({ home, game }, i) => new Option(home ? `${game.title} (${home.slice(0, -1)})` : game.title, i)));
  if (!homes.length) throw new Error(`There is no EXE of a game in the mod folder "${handle.name}", so the packer does not know which game the mod is for. Put your mod in a copy of the game.`);
  await work(() => openHome(homes[0]));
}

async function chooseOriginal() {
  if (waiting) {
    const handle = waiting;
    if (await GameFolder.reconnectExtra(handle)) return useOriginal(handle);
    waiting = null;
    return;
  }
  await useOriginal(await GameFolder.pickExtra(originalKey()));
}

async function choosePicture(file) {
  if (file.size > PICTURE) throw new Error('The picture can have up to 5 MB.');
  const type = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' }[file.type];
  if (!type) throw new Error('Choose a PNG, JPG, WebP or GIF picture.');
  await setPicture({ name: `picture.${type}`, bytes: new Uint8Array(await file.arrayBuffer()) });
}

async function setPicture(next) {
  picture = next;
  await GameFolder.keep(pictureKey(), next).catch(() => {});
}

// 1.0 becomes 1.1, and 1.9 becomes 1.10.
const nextVersion = version => version.replace(/\d+(?=\D*$)/, number => String(Number(number) + 1));

async function useOlder(file) {
  const { about, picture: image } = await ModFile.read(file);
  if (about.game !== home.game.id) throw new Error(`"${about.name}" is a mod for ${ModFile.titleOf(about.game)}.`);
  if (FIELDS.some(id => $(id).value.trim()) && !confirm('Replace the details that you filled in?')) return;
  for (const id of FIELDS) $(id).value = about[id];
  $('version').value = nextVersion(about.version);
  if (image) await setPicture({ name: image.path.split('/').pop(), bytes: await image.read() });
  keepDraft();
  status(`These are the details of "${about.name}" ${about.version}, with the next version number. Keep the name and the maker, so the installer knows that it is the same mod.`);
}

async function save() {
  const about = Object.fromEntries(FIELDS.map(id => [id, $(id).value.trim()])), chosen = items.filter(({ on }) => on);
  if (!about.name) {
    $('name').focus();
    throw new Error('Give the mod a name first.');
  }
  about.version ||= '1.0';
  about.game = home.game.id;
  // A mod with the same name and maker is a new version of the same mod for the installer.
  about.id = `${about.name}-${about.author}-${about.game}`.toLowerCase();
  const name = `${about.name} ${about.version}`.replace(/[\\/:*?"<>|\x00-\x1f]/g, '').trim().replace(/[. ]+$/, '') || 'mod', parts = [];
  let stream = null, target = null;
  if (window.showSaveFilePicker) target = await window.showSaveFilePicker({ id: 'mods', suggestedName: `${name}.awm`, types: [{ description: 'Mod', accept: { 'application/octet-stream': ['.awm'] } }] });
  if (target) stream = await target.createWritable();
  try {
    const size = await ModFile.write(bytes => stream ? stream.write(bytes) : void parts.push(bytes), {
      about, picture, remove: chosen.filter(({ kind }) => kind === 'missing').map(({ path }) => path), programs: chosen.filter(({ changes }) => changes).map(({ path, changes }) => ({ path, ...changes })),
      files: chosen.filter(({ kind, changes, omt }) => kind !== 'missing' && !changes && !omt).map(({ path, handle }) => ({ path, read: () => readBytes(handle) })),
      parts: chosen.filter(({ omt }) => omt).map(({ path, omt }) => ({ path, ...omt }))
    }, (i, count, path) => status(`Packing: ${i + 1} of ${count} (${path})`));
    if (stream) {
      await stream.close();
      stream = null;
      status('Checking the mod...');
      const made = await target.getFile(), { files, parts } = await ModFile.read(made);
      if (made.size !== size || files.length + parts.length !== chosen.filter(({ kind, changes }) => kind !== 'missing' && !changes).length) throw new Error('The mod was not written correctly. Is the disk full?');
    }
    else {
      const link = make('a', { href: URL.createObjectURL(new Blob(parts)), download: `${name}.awm` });
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    }
    status(`Made the mod "${about.name}" (${sizeOf(size)}). Players open it with the Mod Installer.`);
  } catch (error) {
    await stream?.abort().catch(() => {});
    throw error;
  }
}

$('games').onchange = () => work(() => openHome(homes[$('games').value]));
$('original').onclick = () => work(chooseOriginal);
$('compare').onclick = () => work(compare);
$('save').onclick = () => work(save);
$('search').oninput = showItems;
for (const [id, on] of [['all', true], ['none', false]]) $(id).onclick = () => {
  for (const item of wanted()) item.on = on;
  keepDraft();
  showItems();
};
for (const id of FIELDS) $(id).oninput = keepDraft;
$('choosePicture').onclick = () => $('pictureInput').click();
$('pictureInput').onchange = () => {
  const [file] = $('pictureInput').files;
  $('pictureInput').value = '';
  if (file) work(() => choosePicture(file));
};
$('noPicture').onclick = () => work(() => setPicture(null));
$('older').onclick = () => $('olderInput').click();
$('olderInput').onchange = () => {
  const [file] = $('olderInput').files;
  $('olderInput').value = '';
  if (file) work(() => useOlder(file));
};
window.addEventListener('beforeunload', event => { if (busy) event.preventDefault(); });

GameFolder.get().then(answer => GameFolder.connect(answer, status, use)).catch(error => status(error.message));
