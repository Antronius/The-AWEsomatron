const $ = id => document.getElementById(id);
// "state" has the bytes of the EXE and, for Cars, of the text file with the title. They are never changed in place, so undo keeps the old ones.
let folder = null, everything = [], files = [], file = null, state = null, saved = null, info = null, busy = false, opening = 0, undos = [], redos = [], controls = [];

const GAMES = {
  'sb2.exe': 'SpongeBob SquarePants: Employee of the Month', 'sb3.exe': 'SpongeBob SquarePants: Battle for Bikini Bottom', 'sb4.exe': 'The SpongeBob SquarePants Movie', 'sb_lcp.exe': 'SpongeBob SquarePants: Lights, Camera, Pants!',
  'scooby.exe': 'Scooby-Doo 2: Monsters Unleashed', 'cars.exe': 'Cars', 'sb6.exe': 'SpongeBob SquarePants: Nighty Nightmare', 'avatar.exe': 'Avatar: The Last Airbender', 'spongebob.exe': 'SpongeBob SquarePants: Operation Krabby Patty'
};
const LONGEST = { title: 127, name: 127, registry: 200, message: 1000, detail: 1000, string: 250 }, STEPS = 60;

const status = message => { $('status').textContent = message; };
const nameOf = path => path.split('/').pop();
const gameOf = path => GAMES[nameOf(path).toLowerCase()] ?? '';
const isDirty = () => Boolean(file) && (state.bytes !== saved.bytes || state.text !== saved.text);
const canLeave = () => !isDirty() || confirm('Discard your unsaved changes?');
const readBytes = async handle => new Uint8Array(await (await handle.getFile()).arrayBuffer());
const isIcon = path => /\.ico$/i.test(path);
const readInfo = (path, bytes) => isIcon(path) ? InfoProgram.readIconFile(bytes) : InfoProgram.read(bytes);
const near = name => everything.find(({ path }) => path.toLowerCase() === `${file.path.split('/').slice(0, -1).map(part => `${part}/`).join('')}${name}`.toLowerCase());
const backup = () => near(`${nameOf(file.path)}.bak`);
const titleNow = () => file.text ? InfoProgram.readTitle(state.text, file.packed) : info.title?.text;

function refresh() {
  $('filename').textContent = file ? `${file.path}${isDirty() ? ' (unsaved)' : ''}` : '';
  GameFolder.opened(file?.path, isDirty(), true);
  $('save').disabled = $('export').disabled = $('reload').disabled = !file || busy;
  $('undo').disabled = !undos.length || busy;
  $('redo').disabled = !redos.length || busy;
  $('original').hidden = !file || !backup();
  for (const update of controls) update();
  showTitle(file ? titleNow() : '');
}

function showTitle(text) {
  $('barTitle').textContent = text ?? '';
  $('bigName').textContent = file ? nameOf(file.path).replace(/\.(exe|ico)$/i, '') : '';
}

function put(next) {
  const isOther = next.bytes !== state.bytes;
  state = next;
  if (isOther) {
    info = readInfo(file.path, state.bytes);
    InfoIcon.show(info.icon);
  }
  refresh();
}

function change(next) {
  undos = [...undos.slice(1 - STEPS), state];
  redos = [];
  put({ ...state, ...next });
}

function step(from, to) {
  if (!from.length || busy) return;
  to.push(state);
  put(from.pop());
}
const undo = () => step(undos, redos), redo = () => step(redos, undos);

// The fields

function group(name, rows, about = '') {
  const box = document.createElement('details'), title = document.createElement('summary');
  box.open = true;
  title.textContent = name;
  box.append(title, ...about ? [Object.assign(document.createElement('p'), { className: 'about', textContent: about })] : [], ...rows);
  return box;
}

function row(label, control, note = '') {
  const box = document.createElement('label'), name = document.createElement('span'), side = document.createElement('div');
  box.className = 'row';
  side.className = 'control';
  name.textContent = label;
  side.append(control, ...note ? [Object.assign(document.createElement('small'), { textContent: note })] : []);
  box.append(name, side);
  return box;
}

// "get" gives the text as it is now, "set" changes it, and "problem" says what is wrong with a new text.
function field(label, { get, set, most, long = false, note = '', problem = () => '' }) {
  const control = Object.assign(document.createElement(long ? 'textarea' : 'input'), { maxLength: most, spellcheck: false });
  if (!long) control.type = 'text';
  const update = () => { control.value = get() ?? ''; };
  control.onchange = () => {
    const text = control.value;
    if (text === (get() ?? '')) return;
    const wrong = problem(text);
    try {
      if (wrong) throw new Error(wrong);
      set(text);
      status(`Changed "${label}". It is not saved yet.`);
    } catch (error) {
      update();
      showTitle(titleNow());
      status(error.message);
    }
  };
  controls.push(update);
  return row(label, control, note);
}

// A text in the code. The places stay the same, whatever the text is.
const notEmpty = text => text.trim() ? '' : 'This text cannot be empty.';
const inCode = (label, { places }, options) => field(label, { get: () => InfoProgram.textIn(state.bytes, places[0]), set: text => change({ bytes: InfoProgram.writeText(state.bytes, places, text) }), problem: notEmpty, ...options });

function windowGroup() {
  const rows = [];
  let title = null;
  if (info.title) title = inCode('Title', info.title, { most: LONGEST.title });
  else if (file.text) title = field('Title', { get: titleNow, set: text => change({ text: InfoProgram.writeTitle(state.text, file.packed, text) }), most: LONGEST.title, note: `This game keeps its title in ${file.text.path}, so that file is saved too.`, problem: notEmpty });
  if (title) {
    title.control.oninput = () => showTitle(title.control.value);
    rows.push(title);
  } else rows.push(Object.assign(document.createElement('p'), { textContent: info.titleInFile ? 'This game keeps its title in Elements/Text/interface.txt, and that file is not in the mod folder.' : 'The title of the window was not found in this program.' }));
  const isPath = text => notEmpty(text) || (text.includes('\\') ? 'This name cannot have a \\ in it.' : '');
  if (info.name) rows.push(inCode('Name for one copy at a time', info.name, { most: LONGEST.name, problem: isPath, note: 'The game does not start when another one with this name is running. With a name of its own, a mod can run next to the original.' }));
  if (info.registry) rows.push(inCode('Place of the settings', info.registry, {
    most: LONGEST.registry, note: 'Where the game keeps settings such as the volume in the Windows registry. With a place of its own, a mod does not change the settings of the original.',
    problem: text => /^software\\[^\\]+(\\[^\\]+)*$/i.test(text) && !/^software\\microsoft(\\|$)/i.test(text) ? '' : 'The place has to start with Software\\ and a name that is not Microsoft, such as Software\\My mod\\Settings.'
  }));
  return group('Window and settings', rows);
}

function messagesGroup() {
  const rows = info.captions.map(caption => inCode(`Title of ${caption.places.length > 1 ? `${caption.places.length} messages` : 'a message'}`, caption, { most: LONGEST.title }));
  info.messages.forEach((message, i) => rows.push(inCode(`Message ${i + 1}`, message, { most: LONGEST.message, long: true })));
  const texts = info.files.map(path => everything.find(item => item.path.toLowerCase().startsWith(`${file.path.split('/').slice(0, -1).map(part => `${part}/`).join('').toLowerCase()}${path}.`))).filter(item => item && /\.(sbt|sb3|sb2|sd2|rat|cat|txt)$/i.test(item.path));
  for (const { path } of texts) {
    const line = document.createElement('p'), link = Object.assign(document.createElement('a'), { href: `DialogueEditor.html${GameFolder.linkTo(path)}`, target: '_blank', textContent: nameOf(path) });
    line.append(/errors/i.test(path) ? 'The error messages of this game are in ' : 'More texts of this game are in ', link, '.');
    rows.push(line);
  }
  return rows.length ? [group('Messages', rows)] : [];
}

const versionGroup = () => group('Version details', InfoProgram.DETAILS.map(([key, label]) => field(label, {
  get: () => info.version[key], set: text => change({ bytes: InfoProgram.writeVersion(state.bytes, { [key]: text }) }), most: LONGEST.detail,
  note: { FileDescription: 'The taskbar and the Task Manager show this name.', FileVersion: 'Such as 1.0 or 1.0.0.0' }[key] ?? ''
})), 'Windows shows these in the properties of the file. Leave a line empty to leave it out.');

function stringsGroup() {
  if (!info.strings.length) return [];
  const search = Object.assign(document.createElement('input'), { type: 'search', placeholder: 'Search texts', ariaLabel: 'Search texts' });
  const rows = info.strings.map(({ id }) => field(`Text ${id}`, { get: () => info.strings.find(item => item.id === id)?.text, set: text => change({ bytes: InfoProgram.writeString(state.bytes, id, text) }), most: LONGEST.string, problem: text => notEmpty(text) || checkCodes(id, text) }));
  search.oninput = () => rows.forEach(row => { row.hidden = !GameFolder.matches(`${row.firstChild.textContent} ${row.control.value}`, search.value); });
  return [group('Texts in the game', [search, ...rows], 'The game cuts off texts that are too long for their place.')];
}

// The game fills in numbers and names at codes such as %d.
function checkCodes(id, text) {
  const codes = value => (value.match(/%[^a-z%]*[a-z%]/gi) ?? []).join(' '), old = codes(info.strings.find(item => item.id === id)?.text ?? '');
  return codes(text) === old ? '' : `The game fills in ${old || 'nothing'} here, so the new text needs exactly that too.`;
}

function build() {
  controls = [];
  const note = !file ? 'Choose a program or an icon from the list.' : isIcon(file.path) ? 'This file only has an icon, which shortcuts to the game can use. The icon of the game itself is in its EXE.' : '';
  $('fields').replaceChildren(...note ? [Object.assign(document.createElement('p'), { textContent: note })] : [windowGroup(), ...messagesGroup(), versionGroup(), ...stringsGroup()]);
  InfoIcon.show(file ? info.icon : null);
  refresh();
}

// Files

async function openFile(index) {
  const mine = ++opening, item = files[index], stay = message => {
    $('files').value = files.findIndex(({ path }) => path === file?.path);
    if (message) status(message);
    return false;
  };
  if (busy) return stay('Wait until the program is saved.');
  if (!item) return stay('This program is no longer in the mod folder. Click Refresh to update the list.');
  try {
    const time = await GameFolder.changedAt(item.handle), bytes = await readBytes(item.handle), read = readInfo(item.path, bytes);
    const next = { path: item.path, handle: item.handle, time, text: null, packed: false };
    let text = null;
    if (read.titleInFile) {
      const start = item.path.split('/').slice(0, -1).map(part => `${part}/`).join('').toLowerCase(), found = ['cat', 'cax', 'txt'].map(ending => everything.find(({ path }) => path.toLowerCase() === `${start}elements/text/interface.${ending}`)).find(Boolean);
      if (found) {
        const packed = !/\.txt$/i.test(found.path), content = await readBytes(found.handle);
        if (InfoProgram.readTitle(content, packed)) {
          text = content;
          Object.assign(next, { text: { ...found, time: await GameFolder.changedAt(found.handle) }, packed });
        }
      }
    }
    if (mine !== opening || !canLeave()) return stay();
    file = next;
    info = read;
    state = saved = { bytes, text };
    undos = [];
    redos = [];
    build();
    $('files').value = index;
    status(isIcon(item.path) ? `Opened ${item.path}` : `Opened ${item.path}. It was made on ${read.made.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}.`);
    return true;
  } catch (error) {
    return mine === opening && stay(`${item.path} could not be opened. ${error.message}`);
  }
}

function showFiles() {
  const names = GameFolder.labels(files);
  $('files').replaceChildren(...files.flatMap(({ path }, i) => GameFolder.matches(`${path} ${gameOf(path)}`, $('fileFilter').value) ? [Object.assign(new Option(names[i], i), { title: [path, gameOf(path)].filter(Boolean).join('\n') })] : []));
  $('files').value = files.findIndex(({ path }) => path === file?.path);
  $('fileCount').textContent = files.length ? `${$('files').options.length} of ${files.length} files` : 'No files';
}

async function listFiles() {
  status('Scanning...');
  everything = await LevelFiles.scan(folder);
  files = everything.filter(({ path }) => /\.(exe|ico)$/i.test(path)).sort((a, b) => isIcon(a.path) - isIcon(b.path) || Boolean(gameOf(b.path)) - Boolean(gameOf(a.path)) || a.path.localeCompare(b.path));
  showFiles();
  status(files.length ? `${files.length} ${files.length === 1 ? 'file' : 'files'} found` : 'No programs were found. The EXE of the game has to be in the mod folder.');
}

async function refreshFiles() {
  if (!folder || busy) return;
  $('refresh').disabled = true;
  try {
    await listFiles();
    refresh();
  } catch (error) {
    status(error.message);
  } finally {
    $('refresh').disabled = false;
  }
}

async function saveFile() {
  if (!file || busy) return;
  if (!isDirty()) return status('There is nothing to save.');
  busy = true;
  $('files').disabled = true;
  refresh();
  status('Saving...');
  try {
    const now = state, { text } = file, notes = [];
    for (const item of [file, text]) if (item && !await GameFolder.mayReplace(item)) return status('Not saved');
    if (now.bytes !== saved.bytes) {
      // The first EXE that is replaced stays next to it, as in the OPK Editor.
      if (!backup() && !isIcon(file.path)) {
        const path = `${file.path}.bak`, handle = await LevelFiles.create(folder, path);
        if (handle) {
          await LevelFiles.write(handle, await readBytes(file.handle));
          everything.push({ path, handle });
        }
      }
      await LevelFiles.write(file.handle, now.bytes);
      file.time = await GameFolder.changedAt(file.handle);
      saved = { ...saved, bytes: now.bytes };
      if (!isIcon(file.path)) notes.push(`The EXE from before the first change is kept as ${nameOf(file.path)}.bak.`);
    }
    if (now.text !== saved.text) {
      await LevelFiles.write(text.handle, now.text);
      text.time = await GameFolder.changedAt(text.handle);
      saved = { ...saved, text: now.text };
      notes.push(`The title is in ${text.path}.`);
    }
    status([`Saved ${file.path}.`, ...notes].join(' '));
  } catch (error) {
    const message = `Save failed: ${error.message} Close the game if it is running and try again.`;
    status(message);
    alert(message);
  } finally {
    busy = false;
    $('files').disabled = false;
    refresh();
  }
}

async function putBack() {
  const mine = opening;
  try {
    const bytes = await readBytes(backup().handle);
    InfoProgram.read(bytes);
    if (mine !== opening || busy) return;
    change({ bytes });
    status(`This is the EXE from ${nameOf(file.path)}.bak, from before every change${/operation krabby/i.test(gameOf(file.path)) ? ', also those of the OPK Editor' : ''}. Use Save to keep it, or Undo.`);
  } catch (error) {
    status(error.message);
  }
}

function onKey(event) {
  if (document.querySelector('dialog[open]')) return;
  const key = event.key.toLowerCase(), control = event.ctrlKey || event.metaKey, typing = event.target.matches('input, textarea'), act = action => {
    event.preventDefault();
    action();
  };
  if (control && key === 's') act(() => {
    if (typing) document.activeElement.blur();
    saveFile();
  });
  else if (control && (key === 'z' || key === 'y') && !typing) act(key === 'y' || event.shiftKey ? redo : undo);
  else if (event.altKey && (key === 'arrowup' || key === 'arrowdown')) act(() => {
    const list = $('files'), next = list.selectedIndex + (key === 'arrowup' ? -1 : 1);
    if (list.options[next]) openFile(Number(list.options[next].value));
  });
}

InfoIcon.init({
  status, name: () => nameOf(file.path).replace(/\.(exe|ico)$/i, ''),
  change: images => {
    if (isIcon(file.path) && !images.length) return status('An icon file needs at least one size.');
    change({ bytes: isIcon(file.path) ? InfoProgram.writeICO(images) : InfoProgram.writeIcon(state.bytes, images) });
    status('Changed the icon. It is not saved yet.');
  }
});
$('files').onchange = () => openFile(Number($('files').value));
$('fileFilter').oninput = showFiles;
$('refresh').onclick = refreshFiles;
$('reload').onclick = () => openFile(files.findIndex(({ path }) => path === file?.path));
$('save').onclick = saveFile;
$('undo').onclick = undo;
$('redo').onclick = redo;
$('export').onclick = () => {
  LevelFiles.download(nameOf(file.path), state.bytes);
  status(`Exported ${nameOf(file.path)}`);
};
$('original').onclick = putBack;
document.addEventListener('keydown', onKey);
window.addEventListener('beforeunload', event => {
  if (isDirty()) event.preventDefault();
});

async function start() {
  build();
  await GameFolder.connect(await GameFolder.get(), status, async handle => {
    folder = handle;
    await listFiles();
    await GameFolder.openLinked(files, openFile);
  });
}

start().catch(error => {
  console.error(error);
  status(error.message);
});
