const $ = id => document.getElementById(id);
// "state" is what SpeakerProgram.read gives, or { talk } with the one colour of Nighty Nightmare and Avatar. It is never changed in place, so undo keeps the old ones.
let folder = null, everything = [], files = [], file = null, state = null, saved = null, spoken = new Map(), busy = false, opening = 0, undos = [], redos = [];

const GAMES = { 'sb4.exe': 'The SpongeBob SquarePants Movie', 'sb_lcp.exe': 'Lights, Camera, Pants!', 'cars.exe': 'Cars', 'sb2.exe': 'Employee of the Month', 'sb3.exe': 'Battle for Bikini Bottom', 'scooby.exe': 'Scooby-Doo 2' };
// These have pictures of letters, and the text of everybody looks the same or has one of two sets of them.
const WITHOUT = {
  'sb2.exe': 'This game only has two looks: one for the player and one for everybody else. Each is a set of pictures in Font.omt, so you can change the colours in the Font Editor, but the game cannot have more speakers.',
  'sb3.exe': 'This game shows the captions of everybody in the same letters. You can change their colour in the Font Editor.', 'scooby.exe': 'This game shows the captions of everybody in the same letters. You can change their colour in the Font Editor.'
};
const STEPS = 100, FRESH = [0xffb347, 0x7fd4ff, 0xc9a0ff, 0xff7f7f, 0x9be36b, 0xf5e663, 0xff9ed8, 0x6be3c5];

const status = message => { $('status').textContent = message; };
const nameOf = path => path.split('/').pop();
const folderOf = path => path.split('/').slice(0, -1).map(part => `${part}/`).join('');
const isScript = path => /\.txt$/i.test(path);
const gameOf = path => isScript(path) ? 'The colour of all speech' : GAMES[nameOf(path).toLowerCase()] ?? '';
const isDirty = () => Boolean(file && state) && JSON.stringify(state) !== JSON.stringify(saved);
const canLeave = () => !isDirty() || confirm('Discard your unsaved changes?');
const readBytes = async handle => new Uint8Array(await (await handle.getFile()).arrayBuffer());
const textOf = bytes => Array.from(bytes, byte => String.fromCharCode(byte)).join(''), bytesOf = text => Uint8Array.from(text, letter => letter.charCodeAt(0));
const near = name => everything.find(({ path }) => path.toLowerCase() === `${folderOf(file.path)}${name}`.toLowerCase());
const backup = () => near(`${nameOf(file.path)}.bak`);
const css = colour => `#${colour.toString(16).padStart(6, '0')}`, colourIn = input => parseInt(input.value.slice(1), 16);
const make = (tag, props = {}, ...parts) => {
  const element = Object.assign(document.createElement(tag), props);
  element.append(...parts);
  return element;
};
const button = (textContent, onclick, more = {}) => make('button', { type: 'button', textContent, onclick, ...more });

// What a file has for this editor: the list or the colour, or null.
function readState(path, bytes) {
  if (!isScript(path)) return SpeakerProgram.read(bytes);
  const talk = SpeakerProgram.readTalk(textOf(bytes));
  return talk === null ? null : { talk };
}
const build = bytes => isScript(file.path) ? bytesOf(SpeakerProgram.writeTalk(textOf(bytes), state.talk)) : SpeakerProgram.write(bytes, state);

function change(next, message) {
  if (JSON.stringify(next) === JSON.stringify(state)) return;
  undos = [...undos.slice(1 - STEPS), state];
  redos = [];
  state = next;
  show();
  if (message) status(`${message} It is not saved yet.`);
}

function step(from, to) {
  if (!from.length || busy) return;
  to.push(state);
  state = from.pop();
  show();
}
const undo = () => step(undos, redos), redo = () => step(redos, undos);

function dialogueIn(home) {
  const start = `${home}dialogue/`.toLowerCase();
  return everything.some(({ path }) => path.toLowerCase().startsWith(start)) ? start : null;
}

// Who talks in the dialogue of the game, with how many lines and the first one that is not very short.
async function readDialogue(path) {
  const found = new Map(), home = folderOf(path), start = dialogueIn(home) ?? dialogueIn(folderOf(home.slice(0, -1))) ?? '?', list = everything.filter(item => item.path.toLowerCase().startsWith(start) && /\.(sbt|rat|cat|cax|txt)$/i.test(item.path));
  await Promise.all(list.map(async ({ path, handle }) => {
    try {
      const bytes = await readBytes(handle), lines = isScript(path) ? textOf(bytes).split(/\r?\n/) : InfoProgram.unpack(bytes);
      for (const line of lines.slice(1)) {
        const [, , , , name = '', text = ''] = line.split('\t'), key = name.trim().toLowerCase();
        if (!/[a-z]/.test(key) || /^(speaker|line)$/.test(key) || text.trim().length < 2) continue;
        const item = found.get(key) ?? { count: 0, text: '' };
        item.count++;
        if (item.text.length < 20) item.text = text.trim().replace(/^"|"$/g, '').replaceAll('""', '"');
        found.set(key, item);
      }
    } catch (error) {
      // The Dialogue Editor tells what is wrong with a file.
      console.warn(path, error);
    }
  }));
  return new Map([...found].sort((a, b) => b[1].count - a[1].count));
}

const linesText = count => `${count} ${count === 1 ? 'line' : 'lines'}`;
const isPlain = name => !SpeakerProgram.problemWith([], name);

function sample(text, colour) {
  return make('div', { className: 'sample', textContent: text.length > 130 ? `${text.slice(0, 130)}...` : text, style: `color: ${css(colour)}; background-color: ${$('back').value}` });
}

// "use" gets the new colour. The sample follows while the colour is being chosen.
function picker(colour, label, text, use) {
  const input = make('input', { type: 'color', value: css(colour), ariaLabel: label, title: label });
  input.oninput = () => { if (text) text.style.color = input.value; };
  input.onchange = () => use(colourIn(input));
  return input;
}

function speakerRow(item, at, users) {
  const { speakers } = state, put = (next, message) => change({ ...state, speakers: speakers.with(at, { ...item, ...next }) }, message);
  const own = users.filter(name => SpeakerProgram.speakerFor(state, name) === item), exact = own.includes(item.name.toLowerCase()) ? item.name.toLowerCase() : own[0];
  const name = make('input', { type: 'text', value: item.name, maxLength: SpeakerProgram.LONGEST, spellcheck: false, ariaLabel: 'Name of the speaker' });
  name.onchange = () => {
    const problem = SpeakerProgram.problemWith(speakers, name.value.trim(), item);
    if (!problem) return put({ name: name.value.trim() }, `Changed the name to ${name.value.trim()}.`);
    name.value = item.name;
    status(problem);
  };
  const text = sample(spoken.get(exact)?.text ?? `This is how the text of ${item.name} looks.`, item.colour), colours = make('div', { className: 'colours' }, make('label', {}, 'Text', picker(item.colour, `Colour of ${item.name}`, text, colour => put({ colour }, `Changed the colour of ${item.name}.`))));
  if (state.everyone === null) {
    const has = make('input', { type: 'checkbox', checked: item.others !== null });
    has.onchange = () => put({ others: has.checked ? 0xffa000 : null }, `Changed the colour of the others for ${item.name}.`);
    colours.append(make('label', { title: `While ${item.name} is the player: the colour of everybody without one of their own, and of the answer under the mouse` }, has, 'Others when they are the player', ...item.others === null ? [] : [picker(item.others, `Colour of the others when ${item.name} is the player`, null, others => put({ others }, `Changed the colour of the others for ${item.name}.`))]));
  }
  const move = way => {
    const next = speakers.toSpliced(at, 1);
    next.splice(at + way, 0, item);
    change({ ...state, speakers: next }, `Moved ${item.name}.`);
  };
  const earlier = speakers.slice(0, at).find(other => item.name.toLowerCase().includes(other.name.toLowerCase())), many = own.length > 12 ? [...own.slice(0, 12), `${own.length - 12} more`] : own;
  const note = earlier ? `The game never gets to this one, because "${earlier.name}" is in this name and comes first. Move it up.` : own.length ? `Used for ${many.map(key => spoken.has(key) ? `${key} (${linesText(spoken.get(key).count)})` : key).join(', ')}` : spoken.size ? 'Nobody with this name talks in the dialogue.' : '';
  return make('div', { className: 'speaker' }, name, colours, text, make('div', { className: 'tools' },
    button('Up', () => move(-1), { disabled: !at, title: 'The first name that fits is used' }), button('Down', () => move(1), { disabled: at === speakers.length - 1 }),
    button('Remove', () => change({ ...state, speakers: speakers.toSpliced(at, 1) }, `Removed ${item.name}.`))), ...note ? [make('small', { textContent: note, className: earlier ? 'warn' : '' })] : []);
}

function addSpeaker(name) {
  const text = name.trim(), { speakers } = state, problem = SpeakerProgram.problemWith(speakers, text);
  if (problem) return status(problem);
  const used = new Set(speakers.map(({ colour }) => colour)), colour = FRESH.find(colour => !used.has(colour)) ?? 0xffffff;
  change({ ...state, speakers: speakers.toSpliced(SpeakerProgram.placeFor(speakers, text), 0, { name: text, colour, others: null }) }, `Added ${text}.`);
  $('newName').value = '';
}

function aboutText() {
  if (!file) return ['Choose a game from the list.'];
  if (!state) {
    const without = WITHOUT[nameOf(file.path).toLowerCase()], font = near('Font.omt');
    return [without ?? 'This program has no list of speakers with colours. The movie game, Lights, Camera, Pants! and Cars have one.', ...without && font ? [' ', make('a', { href: `FontEditor.html${GameFolder.linkTo(font.path)}`, target: '_blank', textContent: 'Open the Font Editor' })] : []];
  }
  if ('talk' in state) return ['Nighty Nightmare and Avatar have one colour for the speech of everybody. This script sets it when the game starts. For a colour of their own, put "Colour of the speech" (talkcolor) in a script before somebody talks, and once more after it. ', make('a', { href: `ScriptEditor.html${GameFolder.linkTo(file.path)}`, target: '_blank', textContent: 'Open the Script Editor' })];
  return ['The colour of what everybody says. A name also counts for longer names that have it in them, such as patrick for patrick2, and the first one in the list that fits is used.'];
}

function show() {
  const list = state?.speakers;
  $('filename').textContent = file ? `${file.path}${isDirty() ? ' (unsaved)' : ''}` : '';
  GameFolder.opened(file?.path, isDirty(), true);
  $('save').disabled = $('export').disabled = !state || busy;
  $('reload').disabled = !file || busy;
  $('undo').disabled = !undos.length || busy;
  $('redo').disabled = !redos.length || busy;
  $('original').hidden = !file || !state || !backup();
  $('about').replaceChildren(...aboutText());
  $('listBox').hidden = !state;
  $('addForm').hidden = !list;
  const names = [...spoken.keys()], free = list ? names.filter(name => !SpeakerProgram.speakerFor(state, name) && isPlain(name)) : [], rows = [];
  if (list) {
    rows.push(...list.map((item, at) => speakerRow(item, at, names)));
    if (state.everyone !== null) {
      const text = sample(spoken.get(free[0])?.text ?? 'This is how the text of the others looks.', state.everyone);
      rows.push(make('div', { className: 'speaker' }, make('strong', { textContent: 'Everybody else' }), make('div', { className: 'colours' }, make('label', {}, 'Text', picker(state.everyone, 'Colour of everybody else', text, everyone => change({ ...state, everyone }, 'Changed the colour of everybody else.')))), text));
    }
  } else if (state) {
    const text = sample('This is how the speech looks.', state.talk), row = make('div', { className: 'speaker plain' }, make('strong', { textContent: 'Everybody' }), make('div', { className: 'colours' }, make('label', {}, 'Text', picker(state.talk, 'Colour of the speech', text, talk => change({ talk }, 'Changed the colour of the speech.')))), text);
    if (state.talk > 0x808080) row.classList.remove('plain');
    rows.push(row);
  }
  $('speakers').replaceChildren(...rows);
  $('names').replaceChildren(...free.map(name => new Option(linesText(spoken.get(name).count), name)));
  $('othersBox').hidden = !free.length;
  $('others').replaceChildren(...free.map(name => button(`${name} (${spoken.get(name).count})`, () => addSpeaker(name), { title: spoken.get(name).text })));
}

// Files

async function openFile(index) {
  const mine = ++opening, item = files[index], stay = message => {
    $('files').value = files.findIndex(({ path }) => path === file?.path);
    if (message) status(message);
    return false;
  };
  if (busy) return stay('Wait until the file is saved.');
  if (!item) return stay('This file is no longer in the mod folder. Click Refresh to update the list.');
  try {
    const time = await GameFolder.changedAt(item.handle), read = readState(item.path, await readBytes(item.handle)), talkers = read?.speakers ? await readDialogue(item.path) : new Map();
    if (mine !== opening || !canLeave()) return stay();
    file = { path: item.path, handle: item.handle, time };
    state = saved = read;
    spoken = talkers;
    undos = [];
    redos = [];
    show();
    $('files').value = index;
    status(`Opened ${item.path}`);
    return true;
  } catch (error) {
    return mine === opening && stay(`${item.path} could not be opened. ${error.message}`);
  }
}

function showFiles() {
  const names = GameFolder.labels(files);
  $('files').replaceChildren(...files.flatMap(({ path }, i) => GameFolder.matches(`${path} ${gameOf(path)}`, $('fileFilter').value) ? [Object.assign(new Option(isScript(path) ? path : [names[i], gameOf(path)].filter(Boolean).join(' - '), i), { title: path })] : []));
  $('files').value = files.findIndex(({ path }) => path === file?.path);
  $('fileCount').textContent = files.length ? `${$('files').options.length} of ${files.length} files` : 'No files';
}

async function listFiles() {
  status('Scanning...');
  everything = await LevelFiles.scan(folder);
  const rank = ({ path }) => isScript(path) ? 1 : nameOf(path).toLowerCase() in WITHOUT ? 2 : gameOf(path) ? 0 : 3;
  // A game can have another name in a mod. Other programs, such as those of Java next to Cars, are left out.
  const isGame = async ({ path, handle }) => /(^|\/)cmn\/scr\/gameinit\.txt$/i.test(path) || /\.exe$/i.test(path) && (nameOf(path).toLowerCase() in GAMES || dialogueIn(folderOf(path)) && await readBytes(handle).then(bytes => Boolean(SpeakerProgram.read(bytes))).catch(() => false));
  const wanted = await Promise.all(everything.map(isGame));
  files = everything.filter((_, i) => wanted[i]).sort((a, b) => rank(a) - rank(b) || Boolean(dialogueIn(folderOf(b.path))) - Boolean(dialogueIn(folderOf(a.path))) || a.path.localeCompare(b.path));
  showFiles();
  status(files.length ? `${files.length} ${files.length === 1 ? 'file' : 'files'} found` : 'No games were found. The EXE of the game has to be in the mod folder.');
}

async function refreshFiles() {
  if (!folder || busy) return;
  $('refresh').disabled = true;
  try {
    await listFiles();
    if (state?.speakers) spoken = await readDialogue(file.path);
    show();
  } catch (error) {
    status(error.message);
  } finally {
    $('refresh').disabled = false;
  }
}

async function saveFile() {
  if (!state || busy) return;
  if (!isDirty()) return status('There is nothing to save.');
  busy = true;
  $('files').disabled = true;
  show();
  status('Saving...');
  try {
    // The rest of the file is taken as it is now, so what the Info Editor saved in the meantime stays.
    const now = state, old = await readBytes(file.handle);
    if (JSON.stringify(readState(file.path, old)) !== JSON.stringify(saved) && !await GameFolder.mayReplace(file)) return status('Not saved');
    const bytes = build(old);
    if (!backup()) {
      const path = `${file.path}.bak`, handle = await LevelFiles.create(folder, path);
      if (handle) {
        await LevelFiles.write(handle, old);
        everything.push({ path, handle });
      }
    }
    await LevelFiles.write(file.handle, bytes);
    file.time = await GameFolder.changedAt(file.handle);
    saved = now;
    GameFolder.tellSaved(file.path);
    status(`Saved ${file.path}. The file from before the first change is kept as ${nameOf(file.path)}.bak.`);
  } catch (error) {
    const message = `Save failed: ${error.message} Close the game if it is running and try again.`;
    status(message);
    alert(message);
  } finally {
    busy = false;
    $('files').disabled = false;
    show();
  }
}

async function putBack() {
  const mine = opening;
  try {
    const old = readState(file.path, await readBytes(backup().handle));
    if (mine !== opening || busy) return;
    if (!old) return status(`There are no colours in ${nameOf(file.path)}.bak.`);
    if (JSON.stringify(old) === JSON.stringify(state)) return status('These are the original colours already.');
    change(old, `These are the colours from ${nameOf(file.path)}.bak.`);
  } catch (error) {
    status(error.message);
  }
}

function onKey(event) {
  const key = event.key.toLowerCase(), control = event.ctrlKey || event.metaKey, typing = event.target.matches('input:not([type="checkbox"], [type="color"])'), act = action => {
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

$('files').onchange = () => openFile(Number($('files').value));
$('fileFilter').oninput = showFiles;
$('refresh').onclick = refreshFiles;
$('reload').onclick = () => openFile(files.findIndex(({ path }) => path === file?.path));
$('save').onclick = saveFile;
$('undo').onclick = undo;
$('redo').onclick = redo;
$('original').onclick = putBack;
$('export').onclick = async () => {
  try {
    LevelFiles.download(nameOf(file.path), build(await readBytes(file.handle)));
    status(`Exported ${nameOf(file.path)}`);
  } catch (error) {
    status(error.message);
  }
};
$('addForm').onsubmit = event => {
  event.preventDefault();
  addSpeaker($('newName').value);
};
$('back').oninput = () => document.querySelectorAll('#speakers .sample').forEach(text => { text.style.backgroundColor = $('back').value; });
document.addEventListener('keydown', onKey);
window.addEventListener('beforeunload', event => {
  if (isDirty()) event.preventDefault();
});

async function start() {
  show();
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
