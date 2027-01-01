const $ = id => document.getElementById(id);
// "list" is what the user wants, and "game" (from ModInstall.open) knows what is installed.
const KEY = 'playFolder';
let folder = null, waiting = null, homes = [], home = null, game = null, list = [], saved = '', busy = false, early = [];
const SHOWN = 300, unfolded = new Set();

const status = text => { $('status').textContent = text; };
const plural = (number, one, more = `${one}s`) => `${number} ${number === 1 ? one : more}`;
const stateOf = list => JSON.stringify(list.map(({ key, file, on }) => [key, file, on]));
const isDirty = () => Boolean(game) && stateOf(list) !== saved;
const make = (tag, props = {}, ...parts) => {
  const element = Object.assign(document.createElement(tag), props);
  element.append(...parts);
  return element;
};
const button = (textContent, onclick, more = {}) => make('button', { type: 'button', textContent, onclick, ...more });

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

const pictures = new WeakMap();
function pictureOf(item) {
  const image = make('img', { alt: '' });
  if (!item.mod.picture) return make('div');
  if (!pictures.has(item)) pictures.set(item, item.mod.picture.read().then(bytes => URL.createObjectURL(new Blob([bytes]))));
  pictures.get(item).then(url => { image.src = url; }, () => image.remove());
  return make('div', {}, image);
}

// The list of everything that a mod changes, which the user can open.
function filesOf({ key, mod }) {
  const names = [...mod.programs.map(({ path }) => path), ...mod.parts.map(part => `${part.path} (${ModOMT.describe(part)})`), ...mod.files.map(({ path }) => path), ...mod.remove.map(path => `${path} (taken away)`)];
  if (!names.length) return [];
  const text = make('div', { className: 'text' }), box = make('details', { open: unfolded.has(key) }, make('summary', { textContent: 'Files' }), text);
  const fill = () => { if (box.open) text.textContent = [...names.slice(0, SHOWN), ...names.length > SHOWN ? [`and ${names.length - SHOWN} more`] : []].join('\n'); };
  box.ontoggle = () => {
    unfolded[box.open ? 'add' : 'delete'](key);
    fill();
  };
  fill();
  return [box];
}

function row(item, i) {
  const { mod, on, problem, file } = item, { name, author, version, description } = mod.about;
  const move = way => {
    list = list.toSpliced(i, 1).toSpliced(i + way, 0, item);
    show();
  };
  const set = value => {
    list = list.with(i, { ...item, on: value });
    if (pictures.has(item)) pictures.set(list[i], pictures.get(item));
    show();
  };
  const box = make('input', { type: 'checkbox', checked: on, disabled: busy || Boolean(problem), ariaLabel: `Use ${name}`, title: 'Use this mod' });
  box.onchange = () => set(box.checked);
  const counts = [mod.files.length ? plural(mod.files.length, 'file') : '', mod.parts.length ? `Changes in ${plural(mod.parts.length, 'OMT file')}` : '', mod.remove.length ? `${plural(mod.remove.length, 'file')} taken away` : '', ...mod.programs.flatMap(ModProgram.describe)].filter(Boolean).join('. ');
  const clashes = game.clashesOf(list, item).map(({ name, files, entries }) => `Uses its own version of ${[files ? plural(files, 'file') : '', entries ? plural(entries, 'picture or sound', 'pictures or sounds') : ''].filter(Boolean).join(' and ')} that "${name}" changes too.`);
  return make('div', { className: `mod${on ? '' : ' off'}` }, box, pictureOf(item),
    make('div', {}, make('strong', { textContent: [name, version].filter(Boolean).join(' ') }), ...author ? [make('small', { textContent: `By ${author}` })] : [], ...description ? [make('p', { className: 'text', textContent: description })] : [],
      make('small', { textContent: `${counts ? `${counts}.` : ''}${file ? '' : ' Not installed yet.'}` }), ...[problem, ...clashes].filter(Boolean).map(textContent => make('small', { className: 'warn', textContent })), ...filesOf(item)),
    make('div', { className: 'tools' }, button('Up', () => move(-1), { disabled: busy || !i }), button('Down', () => move(1), { disabled: busy || i === list.length - 1 }), button('Remove', () => {
      list = list.toSpliced(i, 1);
      show();
    }, { disabled: busy })));
}

function show() {
  const dirty = isDirty(), unfinished = game?.isUnfinished();
  $('choose').textContent = waiting ? `Allow access to "${waiting.name}"` : folder ? 'Choose another folder' : 'Choose the game folder';
  $('choose').disabled = $('games').disabled = $('add').disabled = busy;
  $('games').hidden = homes.length < 2;
  $('modsBox').hidden = !game;
  if (!game) return;
  $('mods').replaceChildren(...list.length ? list.map(row) : [make('p', { textContent: 'No mods yet.' })]);
  $('none').disabled = busy || !list.some(({ on }) => on);
  $('repair').disabled = busy || dirty || unfinished || !game.count();
  $('apply').disabled = busy || !dirty && !unfinished;
  $('pending').textContent = busy ? '' : unfinished ? 'The last installation was not finished. Click Apply to finish it.' : dirty ? 'The game is not changed until you click Apply.' : list.some(({ on }) => on) ? 'The mods are installed. You can start the game.' : 'The game is as it was without mods.';
}

async function openGame(next) {
  home = next;
  game = null;
  // The files can be others than when the folder was chosen, such as after an installation.
  game = await ModInstall.open(folder, home.home, await LevelFiles.scan(folder));
  list = [...game.mods()];
  saved = stateOf(list);
  $('gameInfo').textContent = `${home.game.title}, in ${folder.name}${home.home ? `/${home.home.slice(0, -1)}` : ''}.`;
  status('');
}

async function use(handle) {
  folder = handle;
  waiting = game = null;
  status('Looking for the game...');
  homes = ModInstall.gamesIn(await LevelFiles.scan(handle));
  $('games').replaceChildren(...homes.map(({ home, game }, i) => new Option(home ? `${game.title} (${home.slice(0, -1)})` : game.title, i)));
  if (!homes.length) {
    $('gameInfo').textContent = `There is no game that the tool knows in "${handle.name}". Choose the folder with the EXE of the game.`;
    return status('');
  }
  // Mods that were dropped before the folder was chosen tell which game is meant.
  const files = early, first = files.length ? await ModFile.read(files[0]).then(({ about }) => about.game, () => '') : '';
  early = [];
  await openGame(homes.find(({ game }) => game.id === first) ?? homes[0]);
  $('games').value = homes.indexOf(home);
  if (files.length) await addFiles(files);
}

const canLeave = () => !isDirty() || confirm('Forget the changes in the list of mods?');

async function choose() {
  if (!window.showDirectoryPicker) return status('This browser cannot open folders. Use Chrome, Edge or another browser based on Chromium.');
  if (waiting) {
    if (await GameFolder.reconnectExtra(waiting, 'readwrite')) await use(waiting);
    else waiting = null;
    return;
  }
  if (canLeave()) await use(await GameFolder.pickExtra(KEY, 'readwrite'));
}

async function addFiles(files) {
  const notes = [];
  for (const file of files) {
    try {
      status(`Checking ${file.name}...`);
      // The chosen file can be moved or changed before Apply, so the page keeps its own copy.
      const item = await game.load(new Blob([await file.arrayBuffer()])), { about } = item.mod;
      if (about.game !== home.game.id) throw new Error(`"${about.name}" is for ${ModFile.titleOf(about.game)}, not for ${home.game.title}.`);
      // Reading everything once finds a damaged file before the game is changed.
      for (const entry of item.mod.files) await entry.read();
      for (const { entry } of item.mod.parts) ModOMT.readPart(await entry.read());
      const at = list.findIndex(({ key }) => key === item.key), old = list[at]?.mod.about;
      list = at < 0 ? [...list, item] : list.with(at, item);
      notes.push(old ? `"${about.name}" ${about.version} takes the place of ${old.version || 'the old version'}.` : `Added "${about.name}".`);
    } catch (error) {
      notes.push(`${file.name}: ${error.message}`);
    }
  }
  status(notes.join(' '));
}

async function apply(repair = false) {
  status('Comparing...');
  const plan = await game.plan(list, repair);
  if (repair && !plan.steps.length) return status('Every file of the mods is as it was installed.');
  if (plan.changed.length) {
    const some = plan.changed.slice(0, 10).join('\n');
    if (!confirm(`These files were changed after the mods were installed, and those changes will be lost:\n\n${some}${plan.changed.length > 10 ? `\nand ${plan.changed.length - 10} more` : ''}\n\nContinue?`)) return status('Nothing was changed.');
  }
  try {
    // "apply" gives new mods the name of their file, so it gets its own list.
    await game.apply(list, plan, (what, i, count, path = '') => status(`${what}: ${i + 1} of ${count}${path ? ` (${path})` : ''}`));
  } catch (error) {
    throw new Error(`${error.message} The installation is not finished. Close the game if it is running, and click Apply again.`);
  }
  saved = stateOf(list);
  status(`Done. ${plural(plan.steps.length, 'file')} changed.`);
}

$('choose').onclick = () => work(choose);
$('games').onchange = () => {
  if (canLeave()) return work(() => openGame(homes[$('games').value]));
  $('games').value = homes.indexOf(home);
};
$('add').onclick = () => $('input').click();
$('input').onchange = () => {
  const files = [...$('input').files];
  $('input').value = '';
  if (files.length) work(() => addFiles(files));
};
$('none').onclick = () => {
  list = list.map(item => ({ ...item, on: false }));
  show();
};
$('apply').onclick = () => work(() => apply());
$('repair').onclick = () => work(() => apply(true));
document.addEventListener('dragover', event => {
  event.preventDefault();
  document.body.classList.toggle('dropping', !busy);
});
document.addEventListener('dragleave', event => { if (!event.relatedTarget) document.body.classList.remove('dropping'); });
document.addEventListener('drop', event => {
  event.preventDefault();
  document.body.classList.remove('dropping');
  const files = [...event.dataTransfer.files];
  if (!game && files.length) {
    early.push(...files);
    return status(`Choose the game folder, and then ${early.length === 1 ? 'this mod is' : 'these mods are'} added.`);
  }
  if (files.length) work(() => addFiles(files));
});
window.addEventListener('beforeunload', event => { if (busy || isDirty()) event.preventDefault(); });

show();
work(async () => {
  const { handle, granted } = await GameFolder.getExtra(KEY, 'readwrite');
  if (handle && granted) await use(handle);
  else waiting = handle;
});
