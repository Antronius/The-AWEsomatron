const $ = id => document.getElementById(id);
const chars = new TextDecoder('windows-1252').decode(Uint8Array.from({ length: 256 }, (_, i) => i));
const TYPES = /\.(sbt|sb3|sb2|sd2|rat|cat|txt)$/i;
const FOLDERS = ['dialogue', 'text', 'dlg'];
// Texts that come with games and mods and are not scripts.
const OTHER_TEXTS = /^(read ?me|config|licen[cs]e|eula|changelog)\.txt$/i;
const SCENES = { sb4: 'sb4', sb5: 'sb5', car: 'car', brt: 'brt', scn: 'sb2', stoo: 'sd2', scn3: 'bfbb' };
const PROGRAMS = [[/^sb4/i, 'sb4'], [/lcp|^sb5/i, 'sb5'], [/^cars/i, 'car'], [/^bratz/i, 'brt'], [/^sb2/i, 'sb2'], [/^scooby/i, 'sd2'], [/^sb3\.exe$/i, 'bfbb'], [/^sb6/i, 'nn'], [/^avatar/i, 'av']];
const LIKELY = { sbt: ['sb4', 'sb5'], rat: ['brt', 'car'], cat: ['car'], sb2: ['sb2'], sd2: ['sd2'], sb3: ['bfbb'], txt: ['sb4', 'sb5', 'car', 'brt', 'sb2', 'sd2', 'bfbb'] };
const KEYS = [
  ['Ctrl+S', 'Save the script'], ['Ctrl+Z', 'Undo'], ['Ctrl+Y or Ctrl+Shift+Z', 'Redo'], ['Ctrl+F', 'Find'], ['Ctrl+G', 'Go to a line'], ['Insert', 'Add a command below the selected one'], ['Enter or double click', 'Go to the fields of the selected command'],
  ['Ctrl+D', 'Duplicate the selected commands'], ['Ctrl+C', 'Copy the selected commands'], ['Ctrl+V', 'Paste the copied commands, also in another script'], ['Delete', 'Remove the selected commands'],
  ['Ctrl+/', 'Turn the selected commands off or on again'], ['Alt+Up / Alt+Down', 'Move the selected commands'], ['Shift or Ctrl and click', 'Select several commands'], ['Ctrl+A', 'Select every command']
];
const PAUSE = 400;
const { GAMES } = ScriptCommands;
// Nighty Nightmare and Avatar, which have levels in place of scenes.
const isLevelGame = ScriptNighty.isGame;

let files = [];
let file = null;
let dirty = false;
let selected = -1;
let folder = null;
let folderGame = null;
let sceneNames = {};
let soundFiles = [];
let sceneFiles = [];
let definitions = [];
let steps = [];
let picked = [];
let clipboard = null;
let savedText = null;
let past = [];
let future = [];
let typing = 0;
let waiting = 0;
let opening = 0;
const chosen = new Map();
const chosenScenes = new Map();
let draftTimer = 0;

const remembered = key => {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
};

function dropDraft() {
  clearTimeout(draftTimer);
  draftTimer = 0;
  localStorage.removeItem('scriptDraft');
  showDraft();
}

function keepDraft() {
  clearTimeout(draftTimer);
  draftTimer = 0;
  if (!dirty || !file?.handle) return;
  try {
    localStorage.setItem('scriptDraft', JSON.stringify({ path: file.path, folder: folder?.name, text: file.text }));
  } catch {
    return;
  }
}

function showDraft() {
  const draft = remembered('scriptDraft'), usable = draft && draft.folder === folder?.name && !dirty && files.some(({ path }) => path === draft.path);
  $('restore').hidden = !usable;
  $('restore').textContent = usable ? `Restore unsaved changes to ${draft.path.split('/').pop()}` : '';
}

async function restoreDraft() {
  const draft = remembered('scriptDraft'), item = files.find(({ path }) => path === draft?.path);
  if (!item) return;
  if (file?.path !== item.path) await openItem(item);
  if (file?.path !== item.path) return;
  setText(draft.text);
  status('Restored the unsaved changes from last time. Use Undo to go back to the saved script.');
}

const extensionOf = name => name.split('.').pop().toLowerCase();
const baseOf = name => name.split(/[\\/]/).pop().replace(/\.[^.]+$/, '');
const status = message => { $('status').textContent = message; };
const make = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter(Boolean));
  return node;
};
const makeButton = (textContent, onclick, props = {}) => make('button', { type: 'button', textContent, onclick, ...props });

function decodeRecords(bytes) {
  const damaged = () => new Error('This is not a script the editor can read, or it is damaged.');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const records = [];
  let offset = 2;
  if (bytes.length < 2) throw damaged();
  for (let i = 0; i < view.getUint16(0, true); i++) {
    if (offset + 2 > bytes.length) throw damaged();
    const length = view.getUint16(offset, true);
    offset += 2;
    if (offset + length > bytes.length) throw damaged();
    records.push(Array.from(bytes.subarray(offset, offset + length), b => chars[b ^ 0x30]).join(''));
    offset += length;
  }
  if (offset !== bytes.length) throw damaged();
  return records;
}

function encodeRecords(text, tail) {
  const lines = text ? text.split('\n') : [], open = tail === '' || lines.at(-1) !== '';
  if (!open) lines.pop();
  if (lines.length > 65535) throw new Error('Too many lines.');
  const output = [lines.length & 255, lines.length >> 8];
  lines.forEach((line, row) => {
    const record = line + (open && row === lines.length - 1 ? '' : tail);
    if (record.length > 65535) throw new Error(`Line ${row + 1} is too long.`);
    output.push(record.length & 255, record.length >> 8);
    for (const c of record) {
      const code = chars.indexOf(c);
      if (code < 0) throw new Error(`Line ${row + 1} has a character that can't be saved: ${c}`);
      output.push(code ^ 0x30);
    }
  });
  return Uint8Array.from(output);
}

function encodeFile() {
  if (file.ext !== 'txt') return encodeRecords(file.text, file.tail);
  let text = file.crlf ? file.text.replace(/\n/g, '\r\n') : file.text;
  if (file.bom) text = '\uFEFF' + text;
  if (file.ansi) {
    return Uint8Array.from(text, c => {
      const code = chars.indexOf(c);
      if (code < 0) throw new Error(`This text file can't store the character: ${c}`);
      return code;
    });
  }
  return new TextEncoder().encode(text);
}

function parseFile(name, bytes) {
  const result = { name, ext: extensionOf(name), bom: false, ansi: false, crlf: false, tail: '\n' };
  if (result.ext !== 'txt') {
    const records = decodeRecords(bytes);
    if (records.length) result.tail = records[0].match(/[\r\n\0]*$/)[0];
    const { tail } = result, bare = record => record.slice(0, record.length - tail.length);
    result.text = records.map((record, i) => tail && record.endsWith(tail) ? bare(record) + (i === records.length - 1 ? '\n' : '') : record).join('\n');
    return result;
  }
  let text;
  try {
    text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    text = new TextDecoder('windows-1252').decode(bytes);
    result.ansi = true;
  }
  if (text.startsWith('\uFEFF')) {
    result.bom = true;
    text = text.slice(1);
  }
  // The games read one byte per letter, so a file without special letters yet must not turn into UTF-8.
  if (!result.bom && !bytes.some(byte => byte > 127)) result.ansi = true;
  result.crlf = text.includes('\r\n');
  result.text = text.replace(/\r\n?/g, '\n');
  return result;
}

function show(newFile, isDirty) {
  opening++;
  if (dirty) dropDraft();
  file = newFile;
  dirty = isDirty;
  savedText = isDirty ? null : file.text;
  past = [];
  future = [];
  typing = 0;
  picked = linesOf().some(line => line.trim()) ? [0] : [];
  $('filename').textContent = file.name;
  $('filename').title = file.path ?? '';
  render();
}

function changed() {
  dirty = file.text !== savedText;
  if (dirty) {
    $('restore').hidden = true;
    draftTimer ||= setTimeout(keepDraft, 1000);
  } else dropDraft();
  status(dirty ? 'Unsaved changes' : 'No unsaved changes');
  updateButtons();
}

const canLeave = () => !dirty || confirm('Discard your unsaved changes?');

const linesOf = () => file.text.split('\n');
const nightyNames = path => ScriptNighty.names('script', { path });
const scriptNames = () => isLevelGame(file?.game) ? nightyNames(placeOf()) : [...new Set(files.filter(({ path }) => /(^|\/)scripts\//i.test(path)).map(({ handle }) => baseOf(handle.name)))].sort((a, b) => a.localeCompare(b));
// Where a script of Nighty Nightmare or Avatar is, or the level chosen for a script that every level can use.
const placeOf = () => file.path && !ScriptNighty.isCommon(file.path) ? file.path : file.place && !ScriptNighty.isCommon(file.place) ? file.place : file.scene?.path ?? file.path ?? file.place ?? '';
const MOVES = { sb2: ['switch'], sd2: ['scene'], bfbb: ['scene'] };

function sceneAt(index, list = steps, start = file.scene, game = file.game) {
  const moves = MOVES[game] ?? ['scene'];
  for (let i = index - 1; i >= 0; i--) {
    const { item, values } = list[i] ?? {};
    if (item?.name === 'location' || item?.name === 'locmap') return null;
    if (!moves.includes(item?.name) || !values[0]) continue;
    const name = values[0].replace(/^(c\dl\ds\d+|l\d[ag]\ds\d)p\d+$/i, '$1');
    return ScriptScenes.find(name, game) ?? { path: name, game, handle: null };
  }
  return start ?? null;
}

const at = () => picked.length ? picked[0] : steps.length;

function sceneFor(index = at()) {
  const scene = sceneAt(index), opened = ScriptScenes.open(scene, sceneReady);
  return opened?.game === file.game ? opened : { game: file.game, source: `${baseOf(scene?.path ?? file.path ?? file.name)}.${file.game}`, elements: [] };
}

function sceneReady() {
  showReading();
  if (!file || !$('simple').checked) return;
  if ($('fields').contains(document.activeElement) || $('stepDialog').open) showNotes();
  else renderFields();
}

async function findScene() {
  const mine = file;
  if (!mine || mine.scene !== undefined) return;
  const key = mine.path ?? mine.name;
  if (chosenScenes.has(key)) mine.scene = chosenScenes.get(key);
  else if (isLevelGame(mine.game)) {
    const level = ScriptNighty.levelOf(mine.path ?? mine.place ?? '');
    mine.scene = level && ScriptScenes.list(mine.game).find(({ path }) => path === level.path) || null;
  }
  else {
    mine.scene = null;
    const [first] = await ScriptScenes.startersOf(baseOf(mine.name), mine.game);
    if (file !== mine || mine.scene) return;
    mine.scene = first ?? null;
  }
  showScenes();
  sceneReady();
}

function showScenes() {
  const scenes = ScriptScenes.list(file.game), nighty = isLevelGame(file.game), what = nighty ? 'level' : 'scene';
  $('scene').replaceChildren(new Option(scenes.length ? `Choose a ${what}` : `No ${what}s in the mod folder`, ''), ...scenes.map(({ path }) => new Option(nighty ? `${ScriptScenes.nameOf(path)} (${path.split('/').at(-3)})` : ScriptScenes.nameOf(path), path)));
  $('openScene').textContent = `Open ${what}`;
  $('scene').value = file.scene?.path ?? '';
  $('scene').disabled = !scenes.length;
  $('openScene').disabled = !file.scene?.path;
}

const KNOWN = { scene: 'scene', sound: 'sound', soundFile: 'sound file', movie: 'movie', dialogue: 'dialogue file', dialogueId: 'dialogue', commentId: 'comment' };

function missingIn(list, game, start, path = '') {
  if (isLevelGame(game)) return list.flatMap((step, index) => {
    if (step.warning || step.blank || step.note) return [];
    const { item, values } = ScriptCommands.core(step.line, game), warning = (item?.args ?? []).map((arg, i) => ScriptNighty.missing(arg.kind, values[i], path)).find(Boolean);
    return warning ? [{ ...step, index, warning }] : [];
  });
  return list.flatMap((step, index) => (step.item?.args ?? []).flatMap((arg, i) => {
    const value = step.values[i], what = KNOWN[arg.kind];
    if (!value || !what || step.warning) return [];
    // The scene is the second word of the script that starts this one, such as "script trans2 bbtrivt01".
    if (arg.kind === 'scene' && ['bfbb', 'sd2'].includes(game) && value.toLowerCase() === 'dummy') return [];
    const place = sceneAt(index, list, start, game), names = namesFor(arg.kind, game, place).map(name => Array.isArray(name) ? name[0] : name).map(name => name.toLowerCase());
    const wanted = value.toLowerCase().replace(/^(c\dl\ds\d+|l\d[ag]\ds\d)p\d+$/, '$1');
    if (['dialogueId', 'commentId'].includes(arg.kind) && !names.length || names.some(name => arg.kind === 'scene' ? name.includes(wanted) : name === wanted || name.split('\\').pop() === wanted)) return [];
    return [{ ...step, index, warning: arg.kind.endsWith('Id') ? `The ${what} file${arg.kind === 'dialogueId' ? ` of ${ScriptScenes.nameOf(place.path)}` : ''} has no "${value}".` : `The mod folder has no ${what} called "${value}". This is fine if it is a file from the original game.` }];
  }));
}

function pickGame() {
  const likely = LIKELY[file.ext], key = file.path ?? file.name;
  if (chosen.has(key)) return chosen.get(key);
  if (ScriptNighty.isScript(file.path ?? file.place ?? '')) return ScriptNighty.gameOf(file.path ?? file.place);
  return ScriptCommands.guess(ScriptCommands.isBlinkFile(baseOf(file.name)) ? [] : linesOf(), likely, chosen.get(file.ext) ?? folderGame);
}

function remember(grouped = false) {
  const now = Date.now();
  if (!grouped || now - typing > PAUSE) {
    past.push({ text: file.text, picked });
    if (past.length > 300) past.shift();
  }
  future = [];
  typing = grouped ? now : 0;
}

function setText(text) {
  remember();
  file.text = text;
  picked = picked.filter(index => index < linesOf().length);
  changed();
  render();
}

function setLines(lines, selection, grouped = false) {
  remember(grouped);
  file.text = lines.join('\n');
  picked = selection;
  changed();
  renderSimple();
}

function step(from, to) {
  if (!file || !from.length) return;
  to.push({ text: file.text, picked });
  const { text, picked: selection } = from.pop();
  typing = 0;
  file.text = text;
  picked = selection;
  changed();
  if ($('simple').checked) renderSimple();
  else {
    $('editor').value = text;
    showLine();
  }
}

function hint(line, item) {
  file.hints ??= new Map();
  file.hints.set(`${file.game} ${line}`, item);
}

const hintOf = line => file.hints?.get(`${file.game} ${line}`);
const LOOSE = ['sbt', 'rat', 'cat', 'sb3'];
const analyse = () => ScriptCommands.analyse(shownLines(), file.game, scriptNames(), baseOf(file.name), { hintOf, loosely: LOOSE.includes(file.ext) });

function shownLines() {
  const lines = linesOf();
  if (lines.at(-1) === '') lines.pop();
  return lines;
}

function insert(texts) {
  const lines = linesOf(), at = picked.length ? picked.at(-1) + 1 : shownLines().length;
  lines.splice(at, 0, ...texts);
  setLines(lines, texts.map((_, i) => at + i));
}

function removePicked() {
  if (!picked.length) return;
  const lines = linesOf().filter((_, i) => !picked.includes(i)), left = lines.at(-1) === '' ? lines.length - 1 : lines.length;
  setLines(lines, left ? [Math.min(picked[0], left - 1)] : []);
}

function movePicked(by) {
  const lines = linesOf(), first = picked[0], last = picked.at(-1);
  if (!picked.length || first + by < 0 || last + by >= shownLines().length) return;
  for (const index of by < 0 ? picked : [...picked].reverse()) [lines[index], lines[index + by]] = [lines[index + by], lines[index]];
  setLines(lines, picked.map(index => index + by));
}

// A command that is turned off is a note, which the games skip.
const noteMark = () => isLevelGame(file.game) ? /^(\s*)[*/]\s?/ : /^(\s*)(\/\/|[#;*']|--)\s?/;
const noted = line => noteMark().test(line);

function turnOff() {
  const used = picked.filter(index => linesOf()[index]?.trim());
  if (!used.length) return;
  const lines = linesOf(), isOff = used.every(index => noted(lines[index])), mark = isLevelGame(file.game) ? '* ' : '// ';
  for (const index of used) {
    if (isOff) lines[index] = lines[index].replace(noteMark(), '$1');
    else if (!noted(lines[index])) lines[index] = mark + lines[index];
  }
  setLines(lines, picked);
  status(`${isOff ? 'Turned on' : 'Turned off'} ${used.length === 1 ? 'one line' : `${used.length} lines`}`);
}

function copyPicked() {
  if (!picked.length) return;
  clipboard = { tabs: Boolean(GAMES[file.game].tabs), lines: picked.map(index => linesOf()[index]) };
  updateButtons();
  status(`Copied ${picked.length} ${picked.length === 1 ? 'command' : 'commands'}`);
}

function paste() {
  if (!clipboard) return;
  const tabs = Boolean(GAMES[file.game].tabs);
  insert(clipboard.lines.map(line => clipboard.tabs === tabs ? line : line.split(clipboard.tabs ? '\t' : ' ').join(tabs ? '\t' : ' ')));
}

function namesFor(kind, game = file.game, scene = sceneAt(at())) {
  if (isLevelGame(game)) {
    const place = placeOf();
    ScriptNighty.read(place, sceneReady);
    return ScriptNighty.names(kind, { path: place, objects: sceneFor().elements, lines: linesOf() });
  }
  const inModels = test => [...new Set(SceneImages.list('model').filter(path => test.test(path)).map(path => baseOf(path).replace(/_model\d*$/i, '')))];
  const used = file && (kind === 'character' || kind === 'person') ? linesOf().map(line => ScriptCommands.wordsOf(line, file.game)).filter(([name]) => name?.toLowerCase() === 'setchar').map(([, name]) => name) : [];
  const sceneNamesOf = type => {
    try {
      return SceneScript.choices(type, { scene: sceneFor(), scenes: [] });
    } catch {
      return [];
    }
  };
  if (game === 'bfbb' && ['character', 'person', 'thing', 'animation'].includes(kind)) {
    const elements = sceneFor().elements;
    if (kind === 'character' || kind === 'person') return [...used, ...elements.filter(e => e.tag === 'CHAR' || OMTSceneBFBB.people.has(e.tag)).map(e => e.name).filter(Boolean)];
    if (kind === 'thing') return elements.filter(e => e.tag === 'ITEM' || OMTSceneBFBB.pickups.has(e.tag)).map(e => e.name).filter(Boolean);
    return ['idle1', 'idle2', 'talk', 'walk', 'run', 'rotate'];
  }
  switch (kind) {
    case 'word': case 'number': case 'pick': return [];
    case 'script': case 'scriptFile': return scriptNames();
    case 'person': return [...used, ...inModels(/people/i)];
    case 'thing': return inModels(/items/i);
    case 'soundFile': return soundFiles;
    case 'movie': if (GAMES[game].tabs) return SceneImages.list('movie').map(baseOf); break;
    case 'scene': if (GAMES[game].tabs) return ScriptScenes.list(game).map(({ path }) => ScriptScenes.nameOf(path)); break;
    case 'dialogueId': case 'commentId': case 'captionId': return [...ScriptScenes.linesOf(kind.slice(0, -2), scene && ScriptScenes.nameOf(scene.path), sceneReady)];
    case 'character': return [...used, ...sceneNamesOf('character'), ...inModels(/^(?!.*(items|scenes)\\).*_model\.gr2$/i)];
  }
  if (game === 'bfbb') {
    const elements = sceneFor().elements;
    return elements.map(e => e.name).filter(Boolean);
  }
  try {
    return SceneScript.choices(kind, { scene: game === file?.game ? sceneFor() : { game, source: `none.${game}`, elements: [] }, scenes: sceneNames[game] ?? [] });
  } catch {
    return [];
  }
}

function listFor(kind) {
  const id = `names-${kind}`;
  if (!$(id)) {
    const names = new Map(namesFor(kind).filter(Boolean).map(option => Array.isArray(option) ? option : [option, option]));
    $('names').append(make('datalist', { id }, ...Array.from(names, ([value, title]) => new Option(title, value))));
  }
  return $(id).options.length ? id : null;
}

function choicesOf(arg) {
  return arg.options.map(ScriptCommands.optionOf);
}

function control(arg, value) {
  const prefix = arg.prefix ?? '', shown = prefix && value.startsWith(prefix) ? value.slice(prefix.length) : value;
  if (arg.kind === 'pick') {
    const options = choicesOf(arg), known = options.find(([key]) => key.toLowerCase() === value.toLowerCase());
    const select = make('select', {}, ...options.map(([key, title]) => new Option(title, key)));
    if (!known) select.prepend(new Option(value ? `Custom (${value})` : 'Choose', value));
    select.value = known ? known[0] : value;
    return { input: select, read: () => select.value };
  }
  const numeric = arg.kind === 'number' && !isLevelGame(file.game) && (shown === '' || Number.isFinite(Number(shown)));
  const input = make('input', numeric ? { type: 'number', step: 'any', value: shown } : { type: 'text', value: shown, spellcheck: false, autocomplete: 'off', placeholder: arg.hint ? `For example ${arg.hint}` : '' });
  const list = listFor(arg.kind);
  if (list) input.setAttribute('list', list);
  return { input, read: () => input.value && prefix + input.value };
}

const cleaned = (text, arg) => arg?.rest ? text.replace(/\s+/g, ' ').trimStart() : GAMES[file.game].tabs ? text.replace(/[\t\r\n]/g, ' ').trimStart() : text.replace(/\s+/g, '');
const row = (title, ...controls) => make('label', { className: 'row' }, make('span', { textContent: title }), make('div', { className: 'control' }, ...controls));

function writeLine(index, text) {
  const lines = linesOf();
  if (lines[index] === text) return;
  remember(true);
  lines[index] = text;
  file.text = lines.join('\n');
  changed();
  renderList();
  showNotes();
}

function commandPicker(index, item) {
  const list = ScriptCommands.commands(file.game), groups = new Map(), select = make('select', { id: 'kind' });
  list.forEach((other, i) => {
    if (!groups.has(other.group)) groups.set(other.group, make('optgroup', { label: other.group }));
    groups.get(other.group).append(new Option(other.title, i));
  });
  if (!list.includes(item)) select.append(new Option(item ? item.title : 'Not a command', ''));
  select.append(...groups.values());
  select.value = list.includes(item) ? list.indexOf(item) : '';
  select.onchange = () => {
    if (select.value === '') return;
    const next = list[Number(select.value)], old = steps[index].values, lines = linesOf();
    const values = next.args.map((arg, i) => item?.args[i]?.kind === arg.kind && arg.kind !== 'pick' && old[i] ? old[i] : ScriptCommands.first(arg));
    lines[index] = ScriptCommands.build(next, ScriptCommands.headOf(next), values, file.game);
    hint(lines[index], next);
    setLines(lines, [index]);
    $('kind')?.focus();
  };
  return select;
}

function renderFields() {
  const index = picked[0], current = picked.length === 1 ? steps[index] : null;
  $('names').replaceChildren();
  if (!current) {
    const about = picked.length ? `${picked.length} commands are selected. You can move, copy, duplicate or remove them together.` : steps.length ? 'Select a command in the list to change it.' : 'This script is empty. Use "Add command" to start.';
    $('fields').replaceChildren(make('p', { textContent: about }));
    return;
  }
  if (current.blank) {
    $('fields').replaceChildren(make('p', { textContent: 'This line is empty. The game does nothing here.' }));
    return;
  }
  if (current.note) {
    const input = make('input', { type: 'text', value: current.line, spellcheck: false });
    input.oninput = () => writeLine(index, input.value);
    $('fields').replaceChildren(row('Note', input), make('p', { textContent: 'The game does not use this line. It is only a note for the person who reads the script.' }));
    return;
  }
  const { item, head } = current, values = [...current.values], rows = [row('Command', commandPicker(index, item))];
  if (!item) {
    const input = make('input', { type: 'text', value: current.line, spellcheck: false });
    input.oninput = () => writeLine(index, input.value);
    rows.push(row('The whole line', input));
  } else {
    rows.push(make('p', { textContent: item.about }));
    const write = (i, text) => {
      while (values.length <= i) values.push('');
      values[i] = cleaned(text, item.args[i]);
      const line = ScriptCommands.build(item, head, values, file.game, current.separator);
      hint(line, item);
      writeLine(index, line);
    };
    for (let i = 0; i < Math.max(item.args.length, values.length); i++) {
      const arg = item.args[i] ?? { name: 'Extra word', kind: 'word', optional: true }, { input, read } = control(arg, values[i] ?? '');
      input.oninput = () => write(i, read());
      const more = arg.kind === 'condition' && makeButton('Add a condition', async () => {
        const text = await ScriptDialogs.addCondition(input.value, file.game);
        if (text === null || steps[index]?.item !== item) return;
        input.value = text;
        write(i, text);
      });
      const command = arg.rest && makeButton('Choose a command', async () => {
        const added = await ScriptDialogs.addCommand(file.game);
        if (!added || steps[index]?.item !== item) return;
        input.value = added.line;
        write(i, added.line);
        renderFields();
      });
      rows.push(row(arg.name + (arg.optional && !(arg.kind === 'pick' && choicesOf(arg).some(([key]) => key === '')) ? ' (optional)' : ''), input, more || command));
    }
  }
  const [column, floorRow] = ['Floor column', 'Floor row'].map(name => item?.args.findIndex(arg => arg.name === name) ?? -1);
  if (column >= 0 && floorRow >= 0) {
    const place = sceneFor(index), camera = place.elements.find(({ tag }) => tag === 'CAMR');
    if (camera?.grid) rows.push(makeButton('Choose on the floor', async () => {
      const spot = await ScriptDialogs.chooseFloor(place, camera, [Number(values[column]), Number(values[floorRow])]);
      if (!spot || steps[index]?.item !== item) return;
      values[column] = String(spot[0]);
      values[floorRow] = String(spot[1]);
      const line = ScriptCommands.build(item, head, values, file.game, steps[index].separator), lines = linesOf();
      hint(line, item);
      lines[index] = line;
      setLines(lines, [index]);
    }));
  }
  rows.push(make('small', { id: 'speech', className: 'speech' }), make('small', { id: 'warning', className: 'warning' }));
  if (current.loose) rows.push(makeButton(GAMES[file.game].tabs ? 'Put tabs in every line that needs them' : 'Put spaces in every line that needs them', () => setLines(linesOf().map(line => ScriptCommands.repair(line, file.game)), picked)));
  if (item?.name === 'script' || isLevelGame(file.game)) rows.push(makeButton('Open this script', () => {
    const target = targetOf(linesOf()[index]);
    if (target) openItem(target);
  }, { id: 'openScript' }));
  $('fields').replaceChildren(...rows);
  $('fields').scrollTop = 0;
  showNotes();
}

function speechOf({ item, line, values, actor }, index = at()) {
  if (isLevelGame(file.game)) {
    const { item: last, values: [talk, part] } = ScriptCommands.core(line, file.game), inner = last !== item && last ? `${ScriptCommands.summary(ScriptCommands.core(line, file.game), file.game)}\n${last.about}` : '';
    if (last?.name === 'talk') ScriptNighty.read(placeOf(), sceneReady);
    return [inner, last?.name === 'talk' && ScriptNighty.spoken(talk, part)].filter(Boolean).join('\n');
  }
  const { game } = file, notes = [], asked = item?.args.findIndex(({ kind }) => kind === 'condition') ?? -1;
  if (actor && item?.group === 'Characters' && !['setchar', 'show', 'hide'].includes(item.name)) notes.push(`This is done by ${actor}.`);
  if (item && /^(re)?talka?$/i.test(item.name) && !GAMES[game].tabs) notes.push(SceneScript.preview(line, sceneFor(index)));
  const spoken = item?.args.findIndex(({ kind }) => /Id$/.test(kind)) ?? -1;
  if (spoken >= 0 && values[spoken]) {
    const kind = item.args[spoken].kind.slice(0, -2), place = sceneAt(index), lines = ScriptScenes.linesOf(kind, place && ScriptScenes.nameOf(place.path), sceneReady), id = values[spoken];
    const wanted = kind === 'dialogue' ? [id.toUpperCase()] : kind === 'comment' ? [id.toLowerCase()] : /^\d-\d$/.test(id) ? Array.from({ length: Number(id[2]) }, (_, i) => String(Number(id[0]) + i)) : [id];
    notes.push(...wanted.map(key => lines.get(key)).filter(Boolean));
    if (!place && kind !== 'comment') notes.push('Choose a scene in "Runs in" to see the text.');
  }
  if (asked >= 0) notes.push(ScriptCommands.explain(values[asked] ?? '', game));
  return notes.filter(Boolean).join('\n');
}

// The window with the whole script in words. The dialogue of a scene is read from its file first, so "sceneReady" shows it again.
let reading = null;

function showReading() {
  if (!reading) return;
  const list = reading.querySelector('.readList'), top = list.scrollTop, all = analyse();
  list.replaceChildren(...all.flatMap((current, index) => {
    if (current.blank) return [];
    const speech = current.note ? '' : speechOf(current, index), line = makeButton(`${index + 1}. ${ScriptCommands.summary(current, file.game)}`, () => {
      reading.close();
      goTo(index);
    });
    if (speech) line.append(make('small', { textContent: speech }));
    line.style.marginLeft = `${Math.min(6, current.depth) * 24}px`;
    line.classList.toggle('off', Boolean(current.note));
    return [line];
  }));
  list.scrollTop = top;
}

function readThrough() {
  // What the scenes say depends on the steps, which the text mode does not keep.
  steps = analyse();
  reading = make('dialog', { className: 'readDialog', ariaLabel: 'Read through' }, make('h1', { textContent: file.name }), make('div', { className: 'readList' }), make('div', { className: 'tools' },
    makeButton('Copy as text', async () => {
      const text = [...reading.querySelectorAll('.readList button')].map(line => [line.firstChild.textContent, ...line.children.length ? [line.children[0].textContent.replace(/^/gm, '    ')] : []].join('\n')).join('\n');
      await navigator.clipboard.writeText(text).then(() => status('Copied the script in words'), () => status('The text could not be copied.'));
    }), makeButton('Close', () => reading.close())));
  reading.addEventListener('close', () => {
    reading.remove();
    reading = null;
  }, { once: true });
  document.body.append(reading);
  reading.showModal();
  showReading();
}

function showNotes() {
  const current = steps[picked[0]];
  if (!$('warning') || !current) return;
  $('warning').textContent = current.warning;
  $('speech').textContent = speechOf(current);
  if ($('openScript')) $('openScript').hidden = !targetOf(current.line);
}

function renderList(reveal = false) {
  const list = $('steps'), top = list.scrollTop;
  steps = analyse();
  picked = picked.filter(index => index < steps.length);
  list.replaceChildren(...steps.map((current, index) => {
    const text = current.blank ? '(empty line)' : ScriptCommands.summary(current, file.game) + (current.warning ? ' (look at this)' : '');
    return make('option', { value: index, title: current.warning || current.item?.about || '', textContent: `${'\u2003\u2003'.repeat(current.depth)}${index + 1}. ${text}`, selected: picked.includes(index) });
  }));
  list.scrollTop = top;
  if (reveal && picked.length) list.options[picked.at(-1)].scrollIntoView({ block: 'nearest' });
  const commands = steps.filter(({ blank }) => !blank).length, room = GAMES[file.game].lines, warnings = steps.filter(({ warning }) => warning).length;
  const count = [`${commands} ${commands === 1 ? 'command' : 'commands'}`];
  if (room) count.push(`${steps.length} of ${room} lines used`);
  if (warnings) count.push(`${warnings} to look at`);
  $('count').textContent = count.join(', ');
  updateButtons();
}

function updateButtons() {
  GameFolder.opened(file ? file.path ?? file.name : '', dirty, Boolean(file?.path));
  const open = Boolean(file), some = open && picked.length > 0;
  $('jumpLine').disabled = $('jumpGo').disabled = !open;
  ['save', 'export', 'check', 'duplicate', 'used', 'read', 'editor'].forEach(id => { $(id).disabled = !open; });
  $('reload').disabled = !file?.handle;
  $('undo').disabled = !past.length;
  $('redo').disabled = !future.length;
  ['copyOf', 'copy', 'remove', 'turnOff'].forEach(id => { $(id).disabled = !some; });
  $('turnOff').textContent = some && picked.some(index => linesOf()[index]?.trim()) && picked.every(index => !linesOf()[index]?.trim() || noted(linesOf()[index])) ? 'Turn on' : 'Turn off';
  ChangesWindow.update();
  $('paste').disabled = !clipboard;
  $('moveUp').disabled = !some || picked[0] === 0;
  $('moveDown').disabled = !some || picked.at(-1) >= steps.length - 1;
}

function targetOf(line) {
  if (isLevelGame(file.game)) {
    const { item, values: [name] } = ScriptCommands.core(line, file.game), found = item?.name === 'script' && name && ScriptNighty.scriptFor(placeOf(), name);
    return found ? files.find(({ path }) => path === found.path) ?? null : null;
  }
  const wanted = ScriptCommands.wordsOf(line, file.game)[1]?.toLowerCase(), near = (file.path ?? '').replace(/[^/]*$/, '');
  const found = files.filter(({ handle, path }) => wanted && baseOf(handle.name).toLowerCase() === wanted && /(^|\/)scripts\//i.test(path));
  const rank = ({ path }) => (path.startsWith(near) ? 0 : 2) + (/\.txt$/i.test(path) ? 1 : 0);
  return found.sort((a, b) => rank(a) - rank(b))[0] ?? null;
}

async function addCommand() {
  const added = await ScriptDialogs.addCommand(file.game);
  if (!added) return;
  hint(added.line, added.item);
  insert([added.line]);
  $('steps').focus();
}

function renderSimple() {
  showScenes();
  findScene();
  $('game').value = file.game;
  renderList(true);
  renderFields();
}

function showLine() {
  const info = $('lineInfo');
  if (!file || $('simple').checked) return;
  const at = $('editor').value.slice(0, $('editor').selectionStart).split('\n').length - 1, current = analyse()[at];
  picked = current ? [at] : [];
  info.textContent = `Line ${at + 1}: ${!current || current.blank ? 'empty' : [ScriptCommands.summary(current, file.game), current.item?.about, current.warning].filter(Boolean).join('. ').replace(/\.\. /g, '. ')}`;
}

function goTo(index) {
  picked = [index];
  if ($('simple').checked) return renderSimple();
  const start = linesOf().slice(0, index).reduce((sum, line) => sum + line.length + 1, 0), editor = $('editor');
  editor.focus();
  editor.setSelectionRange(start, start + linesOf()[index].length);
  editor.scrollTop = Math.max(0, index - 5) * editor.scrollHeight / linesOf().length;
  showLine();
}

function render() {
  const simple = $('simple').checked;
  if (file) file.game ??= pickGame();
  $('editor').hidden = simple;
  $('lineInfo').hidden = simple;
  $('lineInfo').textContent = '';
  $('boxes').hidden = !simple || !file;
  $('editor').value = file ? file.text : '';
  updateButtons();
  if (!file) return;
  if (simple) return renderSimple();
  if (picked.length && picked[0]) goTo(picked[0]);
  else {
    $('editor').setSelectionRange(0, 0);
    showLine();
  }
}

async function scan(dir, path = '', inside = false, found = { all: [], definitions: [], scripts: [], folders: [], assets: [], world: [], scenes: {}, sceneFiles: [], talks: [], programs: [], sounds: [] }) {
  const name = dir.name.toLowerCase();
  if (name === 'scripts') found.folders.push({ handle: dir, path, count: 0 });
  inside ||= FOLDERS.includes(name);
  for await (const entry of dir.values()) {
    const full = path + entry.name;
    // Cars comes with Java, which has a lot of texts.
    if (entry.kind === 'directory' && entry.name.toLowerCase() === 'jre') continue;
    if (entry.kind === 'directory') {
      await scan(entry, `${full}/`, inside, found);
      continue;
    }
    found.all.push({ path: full, handle: entry });
    if (/(^|\/)def\/.+\.def$/i.test(full)) found.definitions.push({ path: full, handle: entry });
    const scene = ScriptNighty.isLevel(full) ? 'nn' : SCENES[extensionOf(entry.name)], kind = SceneImages.kindOf(entry.name), part = SceneWorld.kindOf(full);
    if (scene && !SceneWorld.isSavedGame(full)) {
      (found.scenes[scene] ??= []).push(baseOf(entry.name));
      found.sceneFiles.push({ path: full, handle: entry, game: scene });
    }
    if (/\.exe$/i.test(entry.name)) found.programs.push(entry.name);
    if (/(^|\/)sounds\/.*\.omt$/i.test(full)) found.sounds.push(baseOf(entry.name));
    if (/(^|\/)(dialogue|text)\/[^/]*\.(sb2|sb3|sd2|txt)$/i.test(full)) found.talks.push({ path: full, handle: entry });
    if (kind || /\.grn$/i.test(entry.name)) found.assets.push({ path: full, handle: entry, kind: kind ?? 'model' });
    if (part && part !== 'script') found.world.push({ path: full, handle: entry, kind: part });
    if (!inside && TYPES.test(entry.name) && !OTHER_TEXTS.test(entry.name) && !SceneWorld.isSavedGame(full)) found.scripts.push({ path: full, handle: entry });
  }
  return found;
}

function gameOfFolder({ scenes, programs }) {
  const [most] = Object.entries(scenes).sort(([, a], [, b]) => b.length - a.length);
  return most?.[0] ?? PROGRAMS.find(([test]) => programs.some(name => test.test(name)))?.[1] ?? null;
}

function showFiles() {
  const wanted = $('findScript').value, names = new Map();
  files.forEach(({ handle }) => names.set(handle.name.toLowerCase(), (names.get(handle.name.toLowerCase()) ?? 0) + 1));
  $('files').replaceChildren(...files.flatMap(({ handle, path }, i) => {
    if (!GameFolder.matches(path, wanted)) return [];
    const where = path.split('/').at(-2);
    return [make('option', { value: i, title: path, textContent: names.get(handle.name.toLowerCase()) > 1 ? `${handle.name} (${where ?? 'main folder'})` : handle.name })];
  }));
  $('files').value = selected;
  $('fileCount').textContent = `${$('files').options.length} of ${files.length} files`;
}

async function listFiles() {
  status('Scanning...');
  const found = await scan(folder);
  files = found.scripts.sort((a, b) => a.handle.name.localeCompare(b.handle.name) || a.path.localeCompare(b.path));
  GameFolder.suggestKind($('createKind'), files);
  ScriptNighty.setFiles(found.all);
  // Which game a level is from can only be told when every file is known.
  delete found.scenes.nn;
  for (const scene of found.sceneFiles.filter(({ game }) => game === 'nn')) {
    scene.game = ScriptNighty.gameOf(scene.path);
    (found.scenes[scene.game] ??= []).push(baseOf(scene.handle.name));
  }
  folderGame = gameOfFolder(found);
  definitions = found.definitions;
  const levelGames = Object.keys(found.scenes).filter(isLevelGame);
  $('newNighty').hidden = !levelGames.length;
  $('newNighty').textContent = `Create new ${levelGames.length === 1 ? { nn: 'Nighty Nightmare', av: 'Avatar' }[levelGames[0]] : 'level'} script`;
  sceneNames = Object.fromEntries(Object.entries(found.scenes).map(([game, names]) => [game, [...new Set(names)].sort()]));
  sceneFiles = found.sceneFiles;
  ScriptScenes.setFiles(found.sceneFiles, found.talks);
  if (file) file.scene = file.scene ? ScriptScenes.list(file.game).find(({ path }) => path === file.scene.path) : undefined;
  soundFiles = [...new Set(found.sounds)].sort();
  SceneImages.setLibrary(found.assets);
  await SceneWorld.setFiles(found.world);
  SceneWorld.setScenes(found.assets.length || found.world.length || files.length ? (sceneNames.car ?? []).map(name => `${name.replace(/\d\d$/, '')}/${name}.car`) : []);
  selected = files.findIndex(({ path }) => path === file?.path);
  showFiles();
  showDraft();
  if (file && $('simple').checked) renderSimple();
  status(`${files.length} ${files.length === 1 ? 'script' : 'scripts'} found`);
}

function openedNote(item, differs) {
  const notes = ['Opened'], base = item.path.replace(/txt$/i, '');
  const packed = !isLevelGame(file.game) && /\.txt$/i.test(item.path) && files.find(({ path }) => path !== item.path && path.toLowerCase().startsWith(base.toLowerCase()) && !path.slice(base.length).includes('/') && !path.slice(base.length).includes('.'));
  if (packed) notes.push(`The game reads ${packed.handle.name} first, so changes in this file have no effect while that one exists`);
  if (ScriptCommands.isBlinkFile(baseOf(item.handle.name))) notes.push('This is not a script. It tells the game how a character blinks, and the Model Editor can show it');
  else if (!ScriptCommands.looksLikeScript(linesOf(), file.game)) notes.push('Only a few lines in this file are commands, so it may not be a script');
  if (differs) notes.push('This file mixes different line endings. Saving makes them all the same');
  return notes.join('. ') + (notes.length > 1 ? '.' : '');
}

async function openItem(item) {
  if (!canLeave()) {
    $('files').value = selected;
    return;
  }
  // A script that cannot be opened leaves the open one as it is. Only the last script that was chosen is opened.
  const mine = ++opening;
  try {
    const source = await item.handle.getFile(), time = source.lastModified;
    const bytes = new Uint8Array(await source.arrayBuffer());
    if (mine !== opening) return;
    const parsed = parseFile(item.handle.name, bytes), before = file;
    let rebuilt = null;
    try {
      file = parsed;
      rebuilt = encodeFile();
    } finally {
      file = before;
    }
    const differs = rebuilt.length !== bytes.length || rebuilt.some((b, i) => b !== bytes[i]);
    if (differs && parsed.ext !== 'txt') throw new Error("This file can't be edited without changing its structure.");
    parsed.handle = item.handle;
    parsed.path = item.path;
    parsed.time = time;
    selected = files.indexOf(item);
    if (!GameFolder.matches(item.path, $('findScript').value)) $('findScript').value = '';
    showFiles();
    show(parsed, false);
    status(openedNote(item, differs));
  } catch (error) {
    if (mine !== opening) return;
    $('files').value = selected;
    status(`${item.handle.name} could not be opened. ${error.message}`);
  }
}

// A new script of Nighty Nightmare or Avatar gets its whole path at once, because each level has its own folder.
function createNighty(source = null, wanted = '') {
  if (!canLeave()) return;
  const near = source?.path ?? (isLevelGame(file?.game) ? file.path ?? file.place : null) ?? files.find(({ path }) => ScriptNighty.isScript(path))?.path ?? 'CMN/SCR/', place = near.slice(0, near.lastIndexOf('/') + 1);
  const path = (wanted || prompt('Path of the new script inside the mod folder. The scripts of one level are in its Scripfile folder, and those for every level in CMN/SCR:', `${place}${source ? `${baseOf(source.name)}2` : 'newscript'}.txt`) || '').trim().replaceAll('\\', '/').replace(/^\/+/, '').replace(/(\.txt)?$/i, '.txt');
  if (path === '.txt') return;
  if (!ScriptNighty.isScript(path) || !/^[\w-]+\.txt$/.test(path.split('/').pop()) || path.split('/').includes('..')) {
    status('The script has to be in Scripfile/(name of the level) or in CMN/SCR, and its name can only have letters, numbers, - and _.');
    return;
  }
  const { text = 'wait 1\n', hints } = source ?? {};
  selected = -1;
  $('files').selectedIndex = -1;
  show({ name: path.split('/').pop(), ext: 'txt', place: path, text, tail: '\n', crlf: true, bom: false, ansi: true, game: ScriptNighty.gameOf(path), hints: new Map(hints) }, true);
  $('filename').title = path;
  status(`New file. Use Save to add ${path} to your mod folder.`);
}

function createFile(type, source = null) {
  if (source ? isLevelGame(source.game) : type === 'txt' && isLevelGame(folderGame)) return createNighty(source);
  if (!canLeave()) return;
  const name = prompt(type === 'sb2' ? 'File name (without extension). It has to start with an s:' : 'File name (without extension):', source ? `${baseOf(source.name)}2` : type === 'sb2' ? 'snewscript' : 'newscript')?.trim();
  if (!name) return;
  if (!/^[\w-]+$/.test(name)) {
    status('A script name can only have letters, numbers, - and _.');
    return;
  }
  if (type === 'sb2' && !/^s/i.test(name)) {
    status('The name of an SB2 script has to start with an s, or the game cannot run it.');
    return;
  }
  let inside = '';
  if (type === 'sb2') {
    const chapter = prompt('Chapter of the script (a number):', source?.path?.match(/(?:^|\/)c(\d)\//i)?.[1] ?? '1')?.trim();
    if (!chapter) return;
    if (!/^\d$/.test(chapter)) {
      status('The chapter has to be one digit, such as 1.');
      return;
    }
    inside = `c${chapter}`;
  }
  const created = { name: `${name}.${type}`, ext: type, inside, text: '', tail: '\n', crlf: type === 'txt', bom: false, ansi: type === 'txt' };
  if (source) {
    const { text, tail, crlf, bom, ansi, game, hints } = source;
    Object.assign(created, { text, tail, crlf, bom, ansi, game, scene: source.scene, hints: new Map(hints) });
  } else {
    created.game = ScriptCommands.guess([], LIKELY[type], chosen.get(type) ?? folderGame);
    created.text = `${GAMES[created.game].tabs ? 'idle\t1' : 'wait 1'}\n`;
  }
  selected = -1;
  $('files').selectedIndex = -1;
  show(created, true);
  status('New file. Use Save to add it to your mod folder.');
}

async function findNewFileFolder(created) {
  const { folders } = await scan(folder);
  folders.forEach(target => { target.count = files.filter(({ path }) => path.startsWith(target.path)).length; });
  folders.sort((a, b) => b.count - a.count || a.path.localeCompare(b.path));
  let { handle, path } = folders[0] ?? { handle: await folder.getDirectoryHandle('scripts', { create: true }), path: 'scripts/' };
  if (created.inside) {
    for await (const entry of handle.values()) {
      if (entry.kind === 'directory' && entry.name.toLowerCase() === created.inside) return { handle: entry, path: `${path}${entry.name}/` };
    }
    handle = await handle.getDirectoryHandle(created.inside, { create: true });
    path += `${created.inside}/`;
  }
  return { handle, path };
}

async function folderAt(path) {
  let handle = folder;
  for (const part of path.split('/').slice(0, -1)) handle = await handle.getDirectoryHandle(part, { create: true });
  return { handle, path: path.slice(0, path.lastIndexOf('/') + 1) };
}

async function fileExists(dir, name) {
  try {
    await dir.getFileHandle(name);
    return true;
  } catch (error) {
    if (error.name === 'NotFoundError') return false;
    throw error;
  }
}

async function saveFile() {
  if (!file || $('save').disabled) return;
  const current = file;
  $('save').disabled = true;
  try {
    if (!folder) throw new Error('Choose a mod folder on the main page first.');
    const bytes = encodeFile();
    const text = current.text;
    let { handle, path } = current;
    if (!await GameFolder.mayReplace(current)) {
      status('Not saved');
      return;
    }
    if (!handle) {
      const target = current.place ? await folderAt(current.place) : await findNewFileFolder(current);
      path = target.path + current.name;
      if (await fileExists(target.handle, current.name) && !confirm(`Replace the existing ${path}?`)) {
        status('Not saved');
        return;
      }
      handle = await target.handle.getFileHandle(current.name, { create: true });
    }
    const writable = await handle.createWritable();
    await writable.write(bytes);
    await writable.close();
    const isNew = !current.handle;
    current.handle = handle;
    current.path = path;
    current.time = await GameFolder.changedAt(handle);
    if (chosen.has(current.name)) chosen.set(path, chosen.get(current.name));
    if (file === current) {
      savedText = text;
      dirty = current.text !== text;
      typing = 0;
      if (!dirty) dropDraft();
    }
    if (isNew) await listFiles();
    status(`Saved ${path}`);
  } catch (error) {
    status(`Save failed: ${error.message}`);
  } finally {
    updateButtons();
  }
}

function exportFile() {
  if (!file) return;
  try {
    const url = URL.createObjectURL(new Blob([encodeFile()], { type: 'application/octet-stream' }));
    const link = make('a', { href: url, download: file.name });
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    status(`Exported ${file.name}${dirty ? '. The file in your mod folder is not changed until you click Save.' : ''}`);
  } catch (error) {
    status(error.message);
  }
}

const openLinked = () => GameFolder.openLinked(files, index => openItem(files[index]));

async function reconnect() {
  try {
    if (await GameFolder.reconnect(folder)) {
      await listFiles();
      await openLinked();
      openAsked();
      return;
    }
    status('Access was not allowed. Click anywhere to try again.');
  } catch (error) {
    status(error.message);
  }
  document.addEventListener('click', reconnect, { once: true });
}

// Other editors link here with a script to make, or with a search for the scripts of one level.
function openAsked() {
  const asked = new URLSearchParams(location.search), path = asked.get('new');
  if (!asked.size) return;
  window.history.replaceState(null, '', location.pathname + location.hash);
  if (asked.has('find')) {
    $('findScript').value = asked.get('find');
    showFiles();
  }
  if (path) createNighty(null, path);
}

async function init() {
  $('simple').checked = Boolean(remembered('scriptEditor')?.simple);
  $('game').append(...Object.entries(GAMES).map(([game, { title }]) => new Option(title, game)));
  render();
  try {
    const saved = await GameFolder.get();
    folder = saved.handle;
    if (!folder) {
      status('Choose a mod folder on the main page first.');
    } else if (saved.granted) {
      await listFiles();
      await openLinked();
      openAsked();
    } else {
      status(`Click anywhere to allow access to "${folder.name}".`);
      document.addEventListener('click', reconnect, { once: true });
    }
  } catch (error) {
    status(error.message);
  }
}

async function refresh() {
  try {
    if (folder) await listFiles();
  } catch (error) {
    status(error.message);
  }
}

$('keysList').append(...KEYS.flatMap(([key, text]) => [make('dt', { textContent: key }), make('dd', { textContent: text })]));
ChangesWindow.init({
  noun: 'script', status, isOpen: () => Boolean(file), file: () => file, files: () => files, read: (bytes, path) => parseFile(path.split('/').pop(), bytes).text,
  compare: other => ChangesWindow.lines(other.split('\n'), linesOf()).map(({ at, before, now }) => {
    const place = now.length > 1 ? `Lines ${at + 1} to ${at + now.length}` : `Line ${at + 1}`;
    return {
      kind: !before.length ? 'new' : !now.length ? 'gone' : 'changed', title: place, details: [...before.map(line => `- ${line || '(empty line)'}`), ...now.map(line => `+ ${line || '(empty line)'}`)],
      go: () => goTo(Math.min(at, linesOf().length - 1)),
      back: () => setText(linesOf().toSpliced(at, now.length, ...before).join('\n'))
    };
  })
});
ScriptDialogs.init({
  file: () => file, lines: linesOf, control, goTo, analyse, scripts: () => files, scenes: () => sceneFiles, openItem, isOpen: item => item.path === file?.path,
  read: async item => parseFile(item.handle.name, new Uint8Array(await (await item.handle.getFile()).arrayBuffer())),
  check: (parsed, path) => {
    const lines = parsed.text.split('\n');
    if (lines.at(-1) === '') lines.pop();
    const game = chosen.get(path) ?? (ScriptNighty.isScript(path) ? ScriptNighty.gameOf(path) : null) ?? ScriptCommands.guess(lines, LIKELY[parsed.ext], chosen.get(parsed.ext) ?? folderGame);
    return [ScriptCommands.analyse(lines, game, isLevelGame(game) ? nightyNames(path) : scriptNames(), baseOf(parsed.name), { loosely: LOOSE.includes(parsed.ext) }), game];
  },
  replaceAll: lines => setText(lines.join('\n')),
  definitions: () => definitions, missing: (list, game, room, path) => missingIn(list, game, room, path), sceneOf: () => file.scene
});

const ACTIONS = {
  read: readThrough, turnOff,
  save: saveFile, export: exportFile, undo: () => step(past, future), redo: () => step(future, past), find: ScriptDialogs.find, check: ScriptDialogs.check, used: ScriptDialogs.used, refresh,
  keys: () => $('keysDialog').showModal(), keysClose: () => $('keysDialog').close(), duplicate: () => createFile(file.ext, file), add: addCommand, copyOf: () => insert(picked.map(index => linesOf()[index])),
  copy: copyPicked, paste, remove: removePicked, moveUp: () => movePicked(-1), moveDown: () => movePicked(1)
};
Object.entries(ACTIONS).forEach(([id, action]) => $(id).addEventListener('click', () => action()));

$('files').addEventListener('change', () => openItem(files[Number($('files').value)]));
$('findScript').addEventListener('input', showFiles);
$('lineJump').addEventListener('submit', event => {
  event.preventDefault();
  if (!file) return;
  const line = Math.max(1, Math.min(linesOf().length, Math.round(Number($('jumpLine').value) || 1)));
  $('jumpLine').value = line;
  goTo(line - 1);
  if ($('simple').checked) $('steps').focus();
});
$('simple').addEventListener('change', () => {
  localStorage.setItem('scriptEditor', JSON.stringify({ simple: $('simple').checked }));
  render();
});
$('restore').addEventListener('click', restoreDraft);
$('reload').addEventListener('click', () => {
  const item = files.find(({ path }) => path === file.path);
  if (item) openItem(item);
  else status('This script is no longer in the mod folder. Click Refresh to update the list.');
});
$('openScene').addEventListener('click', () => {
  const { path } = file.scene;
  window.open(`${isLevelGame(file.game) ? 'LevelEditor' : /\.(scn|stoo|scn3)$/i.test(path) ? 'OMTSceneEditor' : 'SceneEditor'}.html${GameFolder.linkTo(path)}`);
});
$('scene').addEventListener('change', () => {
  file.scene = ScriptScenes.list(file.game).find(({ path }) => path === $('scene').value) ?? null;
  chosenScenes.set(file.path ?? file.name, file.scene);
  $('openScene').disabled = !file.scene;
  renderFields();
});
window.addEventListener('pagehide', keepDraft);
$('game').addEventListener('change', () => {
  file.game = $('game').value;
  chosen.set(file.path ?? file.name, file.game);
  chosen.set(file.ext, file.game);
  file.scene = undefined;
  renderSimple();
});
$('steps').addEventListener('change', () => {
  picked = Array.from($('steps').selectedOptions, ({ value }) => Number(value));
  typing = 0;
  renderFields();
  updateButtons();
});
const toFields = () => ($('fields').querySelector('.row:nth-of-type(n+2) input, .row:nth-of-type(n+2) select') ?? $('kind'))?.focus();
$('steps').addEventListener('dblclick', toFields);
$('steps').addEventListener('keydown', event => {
  const command = event.ctrlKey || event.metaKey, key = event.key.toLowerCase();
  const action = command ? { d: 'copyOf', c: 'copy', v: 'paste' }[key] : event.altKey ? { arrowup: 'moveUp', arrowdown: 'moveDown' }[key] : { delete: 'remove', backspace: 'remove', insert: 'add' }[key];
  if (!action && key !== 'enter') return;
  event.preventDefault();
  if (key === 'enter') toFields();
  else if (!$(action).disabled) ACTIONS[action]();
});
$('editor').addEventListener('input', () => {
  remember(true);
  file.text = $('editor').value;
  changed();
  clearTimeout(waiting);
  waiting = setTimeout(showLine, 120);
});
$('editor').addEventListener('keydown', event => {
  if (!file || event.ctrlKey || event.altKey || event.metaKey) return;
  const editor = $('editor'), { value, selectionStart: start, selectionEnd: end } = editor;
  const lineStart = start ? value.lastIndexOf('\n', start - 1) + 1 : 0;
  if (event.key === 'Enter' && !event.shiftKey) {
    const indent = value.slice(lineStart, start).match(/^[ \t]*/)[0];
    if (!indent) return;
    event.preventDefault();
    editor.setRangeText('\n' + indent, start, end, 'end');
  } else if (event.key === 'Tab' && GAMES[file.game].tabs) {
    event.preventDefault();
    if (start === end && !event.shiftKey) editor.setRangeText('\t', start, end, 'end');
    else {
      const last = end > start && value[end - 1] === '\n' ? end - 1 : end;
      const lineEnd = value.indexOf('\n', last), stop = lineEnd < 0 ? value.length : lineEnd;
      const lines = value.slice(lineStart, stop).split('\n');
      const replacement = lines.map(line => event.shiftKey ? line.replace(/^(\t| {1,4})/, '') : '\t' + line).join('\n');
      editor.setRangeText(replacement, lineStart, stop, 'select');
    }
  } else return;
  editor.dispatchEvent(new Event('input', { bubbles: true }));
});
$('editor').addEventListener('keyup', event => { if (/^(Arrow|Home|End|Page)/.test(event.key)) showLine(); });
$('editor').addEventListener('click', showLine);
$('newNighty').addEventListener('click', () => createNighty());
$('create').addEventListener('click', () => createFile($('createKind').value));
document.addEventListener('keydown', event => {
  const key = event.key.toLowerCase();
  if (!(event.ctrlKey || event.metaKey) || document.querySelector('dialog[open]')) return;
  if (key === 'g' && file) {
    event.preventDefault();
    $('jumpLine').focus();
    $('jumpLine').select();
    return;
  }
  if (key === '/' && file && $('simple').checked && !event.target.matches('input, textarea')) {
    event.preventDefault();
    return turnOff();
  }
  const action = key === 's' ? 'save' : key === 'f' ? 'find' : key === 'y' || key === 'z' && event.shiftKey ? 'redo' : key === 'z' ? 'undo' : null;
  if (!action || (action === 'undo' || action === 'redo') && event.target.type === 'search') return;
  event.preventDefault();
  ACTIONS[action]();
});
window.addEventListener('beforeunload', event => {
  if (dirty) event.preventDefault();
});

init();
