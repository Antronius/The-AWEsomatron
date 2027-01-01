const $ = id => document.getElementById(id);
// "state" has the letters of the open font: a picture (ImageData) or a glyph of FontFile for the key of every slot. Neither it nor the letters are ever changed in place, so undo keeps the old ones.
let folder = null, everything = [], fonts = [], font = null, state = null, saved = null, chosen = new Set(), last = '', copied = null, busy = false, opening = 0, undos = [], redos = [], tiles = new Map(), spriteFolder = null;

const GAMES = { bfbb: 'Battle for Bikini Bottom', sb2: 'Employee of the Month', sd2: 'Scooby-Doo 2', nn: 'Nighty Nightmare', av: 'Avatar: The Last Airbender', opk: 'Operation Krabby Patty' };
const SPRITES = 'opkSprites', COLUMNS = 16, STEPS = 60, TILE = 44;

const status = message => { $('status').textContent = message; };
const nameOf = path => path.split('/').pop();
const readBytes = async handle => new Uint8Array(await (await handle.getFile()).arrayBuffer());
// The font file that the letters of a state are for. It is another one after the whole font was replaced, so undo needs it too.
const bases = new WeakMap();
const isOutline = () => font?.kind === 'outline';
const isSame = (a, b) => a.size === b.size && [...a].every(([key, letter]) => b.get(key) === letter);
const isDirty = () => Boolean(font) && !isSame(state, saved);
const canLeave = () => !isDirty() || confirm('Discard your unsaved changes?');
const slotOf = key => font.slots.find(slot => slot.key === key);
const near = name => everything.find(({ path }) => path.toLowerCase() === `${font.path.split('/').slice(0, -1).map(part => `${part}/`).join('')}${name}`.toLowerCase());
const backup = () => font.kind === 'letters' ? null : near(`${nameOf(font.path)}.bak`);
const many = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

// How far the next letter is, as the game counts.
function advanceOf(slot, letter = state.get(slot.key)) {
  if (!letter) return null;
  return isOutline() ? letter.advance : font.rules.advance ? font.rules.advance(slot.char) : letter.width + (font.rules.gap ?? 0);
}

// Drawing

function pictureOf(image) {
  const canvas = new OffscreenCanvas(image.width, image.height);
  canvas.getContext('2d').putImageData(image, 0, 0);
  return canvas;
}

function drawLetter(canvas, letter, most = 4, guides = false) {
  const context = canvas.getContext('2d'), { width, height } = canvas;
  context.clearRect(0, 0, width, height);
  if (!letter) return;
  context.imageSmoothingEnabled = false;
  if (!isOutline()) {
    let scale = Math.min(width / letter.width, height / letter.height, most);
    if (scale > 1) scale = Math.floor(scale);
    context.drawImage(pictureOf(letter), Math.round((width - letter.width * scale) / 2), Math.round((height - letter.height * scale) / 2), letter.width * scale, letter.height * scale);
    return;
  }
  const { ascent, descent, cubic } = font.file, scale = Math.min(height / (ascent + descent), width / Math.max(letter.advance, 1)) * 0.92, x = (width - letter.advance * scale) / 2, y = (height + (ascent - descent) * scale) / 2;
  if (guides) {
    context.strokeStyle = 'rgba(120, 170, 255, 0.7)';
    context.beginPath();
    for (const at of [x, x + letter.advance * scale]) {
      context.moveTo(at, 0);
      context.lineTo(at, height);
    }
    context.moveTo(0, y);
    context.lineTo(width, y);
    context.stroke();
  }
  context.fillStyle = 'white';
  context.fill(FontMake.trace(new Path2D(), letter, cubic, x, y, scale));
}

// Draws a text with these letters as the game would. Gives the characters that the font does not have.
function drawText(canvas, text, letters, zoom, back) {
  const bySign = new Map(font.slots.filter(({ char }) => char).map(slot => [slot.char, slot])), outline = isOutline(), scale = outline ? FontGames.pixelsOf(Number($('size').value)) / font.file.em : 1;
  const advance = char => {
    const slot = bySign.get(char), letter = slot && letters.get(slot.key);
    return letter ? outline ? Math.round(advanceOf(slot, letter) * scale) : advanceOf(slot, letter) : null;
  };
  const tall = Math.max(1, ...outline ? [] : [...letters.values()].map(({ height }) => height)), line = outline ? Math.round((font.file.ascent + font.file.descent) * scale) : font.rules.line ?? tall + 2;
  const made = FontGames.layout(text, { advance, space: outline ? advance(' ') ?? 0 : font.rules.space, line, most: outline ? 640 : font.rules.most }), width = Math.max(1, Math.ceil(made.width) + 4), height = Math.max(1, Math.ceil(made.height - line + Math.max(line, tall)));
  // Outlines are drawn in their real size first, so the pixels look as in the game.
  const small = new OffscreenCanvas(width, height), context = small.getContext('2d');
  if (back) {
    context.fillStyle = back;
    context.fillRect(0, 0, width, height);
  }
  context.fillStyle = 'white';
  for (const { char, x, y } of made.letters) {
    const letter = letters.get(bySign.get(char).key);
    if (outline) context.fill(FontMake.trace(new Path2D(), letter, font.file.cubic, x, y + font.file.ascent * scale, scale));
    else context.drawImage(pictureOf(letter), x, y);
  }
  canvas.width = width * zoom;
  canvas.height = height * zoom;
  const target = canvas.getContext('2d');
  target.imageSmoothingEnabled = false;
  target.drawImage(small, 0, 0, canvas.width, canvas.height);
  return made;
}

function showSample() {
  if (!font) {
    $('sampleCanvas').width = $('sampleCanvas').height = 1;
    $('sampleNote').textContent = '';
    return;
  }
  const { missing, width } = drawText($('sampleCanvas'), $('sample').value, state, Number($('zoom').value), $('back').value);
  $('sampleNote').textContent = missing.length ? `The game leaves out ${missing.join(' ')} because this font does not have ${missing.length === 1 ? 'it' : 'them'}.` : `${Math.round(width)} pixels wide`;
  $('sampleNote').classList.toggle('warn', Boolean(missing.length));
}

function buildGrid() {
  tiles = new Map();
  $('grid').replaceChildren(...(font?.slots ?? []).map(slot => {
    const button = document.createElement('button'), canvas = Object.assign(document.createElement('canvas'), { width: TILE, height: TILE }), name = document.createElement('small');
    button.type = 'button';
    button.setAttribute('role', 'option');
    button.append(canvas, name);
    button.onclick = event => choose(slot.key, event);
    button.ondblclick = () => editLetter();
    tiles.set(slot.key, { button, canvas, name, drawn: undefined });
    return button;
  }));
}

function showGrid() {
  for (const { key, label } of font?.slots ?? []) {
    const tile = tiles.get(key), letter = state.get(key) ?? null;
    if (tile.drawn !== letter) {
      drawLetter(tile.canvas, letter);
      tile.drawn = letter;
    }
    const width = letter ? isOutline() ? letter.advance : letter.width : 'none';
    tile.name.textContent = `${label === ' ' ? 'space' : label}  ${width}`;
    tile.button.title = letter ? '' : 'This letter is not in the font yet';
    tile.button.classList.toggle('changed', letter !== (saved.get(key) ?? null));
    tile.button.classList.toggle('missing', !letter);
    tile.button.setAttribute('aria-selected', chosen.has(key));
  }
}

function choose(key, event = {}) {
  if (event.shiftKey && last) {
    const keys = font.slots.map(slot => slot.key), [from, to] = [keys.indexOf(last), keys.indexOf(key)].sort((a, b) => a - b);
    chosen = new Set([...event.ctrlKey ? chosen : [], ...keys.slice(from, to + 1)]);
  } else if (event.ctrlKey || event.metaKey) {
    if (!chosen.delete(key)) chosen.add(key);
    last = key;
  } else {
    chosen = new Set([key]);
    last = key;
  }
  refresh();
}

// Changing letters

function put(next) {
  state = next;
  if (isOutline()) font.file = bases.get(state);
  $('about').textContent = about();
  refresh();
}

// "base" is the new font file when it is another one.
function change(letters, message, base = null) {
  const next = new Map(base ? [] : state);
  for (const [key, letter] of letters) next.set(key, letter);
  if (isSame(next, state)) return status('Nothing was changed.');
  if (isOutline()) bases.set(next, base ?? font.file);
  undos = [...undos.slice(1 - STEPS), state];
  redos = [];
  put(next);
  status(`${message} It is not saved yet.`);
}

function step(from, to) {
  if (!from.length || busy) return;
  to.push(state);
  put(from.pop());
}
const undo = () => step(undos, redos), redo = () => step(redos, undos);

// The selected letters, or every letter when none are selected.
const targets = () => font.slots.filter(({ key }) => state.has(key) && (!chosen.size || chosen.has(key)));
const changeAll = (way, message) => change(targets().map(({ key }) => [key, way(state.get(key))]), `${message} of ${chosen.size ? many(targets().length, 'letter') : 'every letter'}.`);

// Puts a picture on another size, moved by this much.
function onSize(image, width, height, dx = 0, dy = 0) {
  const out = new ImageData(width, height);
  for (let y = Math.max(0, dy); y < Math.min(height, image.height + dy); y++) for (let x = Math.max(0, dx); x < Math.min(width, image.width + dx); x++) {
    const from = ((y - dy) * image.width + x - dx) * 4;
    out.data.set(image.data.subarray(from, from + 4), (y * width + x) * 4);
  }
  return out;
}
const isFixed = () => Boolean(font.rules.fixed);
// In some fonts every picture has to keep its size.
function fitted(image, slot) {
  const old = saved.get(slot.key) ?? [...saved.values()][0];
  if (!isFixed() || image.width === old.width && image.height === old.height) return image;
  const part = Math.min(1, old.width / image.width, old.height / image.height), small = part < 1 ? PictureFiles.toImage(ImageTools.resize(image, Math.max(1, Math.round(image.width * part)), Math.max(1, Math.round(image.height * part)), true)) : image;
  return onSize(small, old.width, old.height, Math.round((old.width - small.width) / 2), Math.round((old.height - small.height) / 2));
}

const only = () => chosen.size === 1 ? slotOf([...chosen][0]) : null;
const called = ({ label }) => label === ' ' ? 'the space' : `"${label}"`;

async function editLetter() {
  const slot = only(), opened = font;
  if (!slot || busy) return;
  const letter = state.get(slot.key);
  if (isOutline()) {
    const next = await FontOutline.open(letter ?? { advance: Math.round(font.file.em / 2), contours: [] }, font.file, `Letter ${slot.label}`);
    if (next && font === opened) change([[slot.key, next]], `Changed ${called(slot)}.`);
    return;
  }
  const image = letter ?? onSize([...state.values()][0], [...state.values()][0].width, [...state.values()][0].height, 9999);
  const next = await PicturePaint.open({ image, title: `Letter ${slot.label}`, note: isFixed() ? 'The game shows every letter of this font in the same size.' : 'The width of the picture is the room that the letter gets.' });
  if (!next || font !== opened) return;
  const made = new ImageData(new Uint8ClampedArray(next.data), next.width, next.height);
  if (next.palette) made.palette = next.palette;
  change([[slot.key, fitted(made, slot)]], `Changed ${called(slot)}.`);
}

function choosePicture(use) {
  const input = $('pictureFile');
  input.onchange = async () => {
    const [source] = input.files, opened = font;
    input.value = '';
    if (!source) return;
    try {
      const image = await PictureFiles.decodeImage(new Uint8Array(await source.arrayBuffer()), source.name.split('.').pop().toLowerCase());
      if (font === opened) use(image, source.name);
    } catch (error) {
      status(`${source.name} could not be used. ${error.message}`);
    }
  };
  input.click();
}

const isSolid = () => font.kind === 'omt' || font.game === 'opk';
const settled = image => isSolid() ? FontMake.solid(image) : image;

function replaceLetter() {
  const slot = only();
  choosePicture((image, name) => change([[slot.key, fitted(settled(image), slot)]], `${called(slot)} is now ${name}.`));
}

async function savePicture() {
  const slot = only(), names = { '/': 'slash', '\\': 'backslash', ':': 'colon', '*': 'star', '?': 'question', '"': 'quote', '<': 'less', '>': 'greater', '|': 'bar', '.': 'dot' };
  LevelFiles.download(`${names[slot.label] ?? slot.label}${/[A-Z]/.test(slot.label) ? ' capital' : ''}.png`, await PictureFiles.encodeImage(state.get(slot.key), 'png'));
}

function copyLetters() {
  copied = { kind: isOutline() ? 'outline' : 'picture', file: font.file, letters: targets().map(({ key }) => [key, state.get(key)]) };
  status(`Copied ${many(copied.letters.length, 'letter')}. They can also be pasted into another font.`);
  refresh();
}

function pasteLetters() {
  const fit = (letter, slot) => isOutline() ? FontFile.convert(letter, copied.file.cubic, font.file.cubic, font.file.em / copied.file.em) : fitted(settled(letter), slot);
  const one = copied.letters.length === 1, list = one && chosen.size ? [...chosen].map(key => [key, copied.letters[0][1]]) : copied.letters.filter(([key]) => slotOf(key));
  change(list.map(([key, letter]) => [key, copied.file === font.file && isOutline() ? letter : fit(letter, slotOf(key))]), `Pasted ${many(list.length, 'letter')}.`);
}

function resizeAll(percent) {
  const size = percent / 100;
  if (!(size >= 0.05 && size <= 10)) return status('Choose a size from 5 to 1000 %.');
  if (isOutline()) changeAll(glyph => FontFile.mapPoints(glyph, ({ x, y }) => ({ x: Math.round(x * size), y: Math.round(y * size) }), Math.round(glyph.advance * size)), 'Changed the size');
  else changeAll(image => settled(PictureFiles.toImage(ImageTools.resize(image, Math.max(1, Math.round(image.width * size)), Math.max(1, Math.round(image.height * size)), true))), 'Changed the size');
}

const move = (dx, dy) => isOutline() ? changeAll(glyph => FontFile.mapPoints(glyph, ({ x, y }) => ({ x: x + dx, y: y - dy })), 'Changed the place')
  : changeAll(image => onSize(image, image.width, image.height, dx, dy), 'Changed the place');
// More or less room on one side.
function room(left, right) {
  if (isOutline()) return changeAll(glyph => FontFile.mapPoints(glyph, ({ x, y }) => ({ x: x + left, y }), Math.max(0, glyph.advance + left + right)), 'Changed the space');
  if (targets().some(({ key }) => state.get(key).width + left + right < 1)) return status('A letter cannot be narrower than one pixel.');
  changeAll(image => onSize(image, image.width + left + right, image.height, left), 'Changed the space');
}

function setWidth(slot, text) {
  const value = Math.round(Number(text)), letter = state.get(slot.key);
  if (!Number.isFinite(value) || value < (isOutline() ? 0 : 1) || value > (isOutline() ? 20000 : 1000)) {
    status('This is not a width that the letter can have.');
    return refresh();
  }
  change([[slot.key, isOutline() ? { ...letter, advance: value } : onSize(letter, value, letter.height)]], `Changed the width of ${called(slot)}.`);
}

function colours() {
  const dialog = document.createElement('dialog'), slots = targets(), opened = font;
  dialog.className = 'colourDialog';
  dialog.setAttribute('aria-label', 'Change the colours');
  dialog.innerHTML = `<h1>Change the colours</h1>
    <label>Colour around <input type="range" name="hue" min="-180" max="180" value="0"><output></output></label>
    <label>Strength <input type="range" name="strength" min="0" max="200" value="100"><output></output></label>
    <label>Lighter or darker <input type="range" name="light" min="-100" max="100" value="0"><output></output></label>
    <label class="check"><input type="checkbox" name="isOnly"> Everything in one colour <input type="color" name="only" value="#ffd23c"></label>
    <div class="colourView"><canvas></canvas></div>
    <div class="tools"><button type="button" name="use">Use these colours</button><button type="button" name="cancel">Cancel</button></div>`;
  const find = name => dialog.querySelector(`[name="${name}"]`);
  const settings = () => ({ hue: Number(find('hue').value), strength: find('strength').value / 100, light: find('light').value / 100, only: find('isOnly').checked ? [1, 3, 5].map(at => parseInt(find('only').value.slice(at, at + 2), 16)) : null });
  const draw = () => {
    dialog.querySelectorAll('input[type="range"]').forEach(input => { input.nextElementSibling.textContent = input.value; });
    const shown = new Map(slots.slice(0, 24).map(({ key }) => [key, FontMake.recolour(state.get(key), settings())]));
    drawText(dialog.querySelector('canvas'), slots.slice(0, 24).map(({ char }) => char).join(''), shown, 1);
  };
  dialog.querySelectorAll('input').forEach(input => { input.oninput = draw; });
  find('only').onchange = () => {
    find('isOnly').checked = true;
    draw();
  };
  find('use').onclick = () => {
    const now = settings();
    dialog.close();
    if (font === opened) change(slots.map(({ key }) => [key, FontMake.recolour(state.get(key), now)]), `Changed the colours of ${many(slots.length, 'letter')}.`);
  };
  find('cancel').onclick = () => dialog.close();
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  document.body.append(dialog);
  dialog.showModal();
  draw();
}

// A TTF is replaced by the new file itself. For other fonts all letters are made from another font.
function replaceFont() {
  if (font.file?.kind !== 'ttf') {
    chosen = new Set(font.slots.map(({ key }) => key));
    refresh();
    return makeLetters();
  }
  const input = $('fontFile');
  input.onchange = async () => {
    const [source] = input.files, opened = font;
    input.value = '';
    if (!source) return;
    try {
      const file = FontFile.read(FontFile.withNameOf(new Uint8Array(await source.arrayBuffer()), font.file.bytes)), missing = [...state.keys()].filter(char => !file.glyphs.has(char));
      if (font === opened && !busy) change(file.glyphs, `Replaced the font with ${source.name}.${missing.length ? ` It does not have ${missing.join(' ')}.` : ''}`, file);
    } catch (error) {
      status(`${source.name} could not be used. ${error.message}`);
    }
  };
  input.click();
}

async function makeLetters() {
  const opened = font, slots = font.slots.filter(({ char }) => char), images = new Map(slots.filter(({ key }) => state.has(key)).map(({ key, char }) => [char, state.get(key)])), usual = images.get('H') ?? [...images.values()][0];
  const made = await FontMake.open({
    kind: font.kind, font: font.file, glyphs: state, images, isSolid: isSolid(), height: usual?.height, width: isFixed() ? usual?.width : undefined,
    chars: slots.map(({ char }) => char), chosen: slots.filter(({ key }) => chosen.has(key)).map(({ char }) => char), missing: slots.filter(({ key }) => !state.has(key)).map(({ char }) => char)
  });
  if (!made || font !== opened) return;
  const list = [...made.letters].map(([char, letter]) => [slots.find(slot => slot.char === char).key, letter]);
  change(list, `Made ${many(list.length, 'letter')} from ${made.name}.${made.without.length ? ` It does not have ${made.without.join(' ')}, so ${made.without.length === 1 ? 'that one is' : 'those are'} as before.` : ''}`);
}

// One picture with all letters. What is pink does not belong to a letter, so the room of a letter can be made wider or narrower there.
const isFiller = (data, i) => data[i] > 250 && data[i + 1] < 6 && data[i + 2] > 250 && data[i + 3] > 250;

function sheetOf(letters) {
  const all = [...letters.values()], wide = Math.max(...all.map(({ width }) => width)) + (isFixed() ? 2 : 10), tall = Math.max(...all.map(({ height }) => height)) + 2, rows = Math.ceil(font.slots.length / COLUMNS), sheet = new ImageData(wide * COLUMNS, tall * rows);
  for (let i = 0; i < sheet.data.length; i += 4) sheet.data.set([255, 0, 255, 255], i);
  font.slots.forEach(({ key }, n) => {
    const image = letters.get(key);
    if (image) for (let y = 0; y < image.height; y++) sheet.data.set(image.data.subarray(y * image.width * 4, (y + 1) * image.width * 4), ((Math.floor(n / COLUMNS) * tall + y) * sheet.width + n % COLUMNS * wide) * 4);
  });
  return sheet;
}

function readSheet(sheet) {
  const rows = Math.ceil(font.slots.length / COLUMNS), wide = sheet.width / COLUMNS, tall = sheet.height / rows, before = sheetOf(state);
  if (!Number.isInteger(wide) || !Number.isInteger(tall) || tall !== before.height / rows) throw new Error(`This is not a picture of all letters of this font. It has to be ${before.width} x ${before.height}, as "Save all as a picture" makes it.`);
  const found = [];
  font.slots.forEach(({ key }, n) => {
    const left = n % COLUMNS * wide, top = Math.floor(n / COLUMNS) * tall, at = (x, y) => ((top + y) * sheet.width + left + x) * 4;
    let width = 0, height = 0;
    for (let y = 0; y < tall; y++) for (let x = 0; x < wide; x++) if (!isFiller(sheet.data, at(x, y))) {
      width = Math.max(width, x + 1);
      height = Math.max(height, y + 1);
    }
    if (!width) return;
    const image = new ImageData(width, height), old = state.get(key);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (!isFiller(sheet.data, at(x, y))) image.data.set(sheet.data.subarray(at(x, y), at(x, y) + 4), (y * width + x) * 4);
    // PNG files change colours that are nearly see-through a little.
    const isOld = old?.width === width && old.height === height && image.data.every((value, i) => i % 4 === 3 ? value === old.data[i] : Math.abs(value - old.data[i]) * image.data[i - i % 4 + 3] <= 255);
    if (!isOld) found.push([key, fitted(settled(image), slotOf(key))]);
  });
  return found;
}

const actionButton = (text, act, disabled = false, title = '') => Object.assign(document.createElement('button'), { type: 'button', textContent: text, title, disabled: disabled || busy, onclick: act });
function actionRow(text, less, more) {
  const row = document.createElement('div');
  row.className = 'step';
  row.append(text, actionButton('−', less), actionButton('+', more));
  row.children[0].ariaLabel = `${text}: less`;
  row.children[1].ariaLabel = `${text}: more`;
  return row;
}

function showLetter() {
  const slot = font && only(), letter = slot && state.get(slot.key), box = document.createElement('div');
  $('letterName').textContent = !font ? '' : slot ? `Letter ${slot.label === ' ' ? 'space' : slot.label}` : chosen.size ? many(chosen.size, 'letter') : 'Every letter';
  $('letterView').hidden = !slot;
  if (slot) drawLetter($('letterView'), letter, 12, true);
  if (!font) return $('actions').replaceChildren();
  const size = isOutline() ? 10 : 1, rows = [];
  box.className = 'tools';
  if (slot) {
    box.append(actionButton(letter ? 'Edit' : 'Draw this letter', editLetter, false, 'Enter or double-click'));
    if (!isOutline()) box.append(actionButton('Replace with a picture', replaceLetter), actionButton('Save as a picture', savePicture, !letter));
  }
  box.append(actionButton('Copy', copyLetters, !targets().length, 'Ctrl+C'), actionButton('Paste', pasteLetters, copied?.kind !== (isOutline() ? 'outline' : 'picture'), 'Ctrl+V'));
  if (!isOutline()) box.append(actionButton('Change the colours', colours, !targets().length));
  rows.push(box);
  if (slot && !slot.char && !isOutline()) rows.push(Object.assign(document.createElement('p'), { textContent: 'The game does not use this picture in normal text.' }));
  if (slot && letter && !isFixed()) {
    const label = document.createElement('label'), input = Object.assign(document.createElement('input'), { type: 'number', min: isOutline() ? 0 : 1, value: isOutline() ? letter.advance : letter.width });
    input.onchange = () => setWidth(slot, input.value);
    label.append('Width', input, ...isOutline() ? [`of ${font.file.em}`] : letter ? [`x ${letter.height} pixels`] : []);
    rows.push(label);
  }
  if (targets().length) {
    if (!isFixed()) rows.push(actionRow('Space on the left', () => room(-size, 0), () => room(size, 0)), actionRow('Space on the right', () => room(0, -size), () => room(0, size)));
    rows.push(actionRow('Higher', () => move(0, size), () => move(0, -size)), actionRow('More to the right', () => move(-size, 0), () => move(size, 0)));
    if (isOutline()) rows.push(actionRow('Thicker', () => changeAll(glyph => FontFile.thicken(glyph, -5), 'Changed the lines'), () => changeAll(glyph => FontFile.thicken(glyph, 5), 'Changed the lines')), actionRow('Slanted', () => slant(-0.05), () => slant(0.05)));
    if (!isFixed()) {
      const label = document.createElement('label'), input = Object.assign(document.createElement('input'), { type: 'number', min: 5, max: 1000, value: 110, ariaLabel: 'Size in percent' });
      label.append('Size', input, '%', actionButton('Resize', () => resizeAll(Number(input.value))));
      rows.push(label);
    }
  }
  if (!chosen.size) rows.push(Object.assign(document.createElement('p'), { textContent: 'No letter is selected, so this changes the whole font.' }));
  $('actions').replaceChildren(...rows);
}
const slant = much => changeAll(glyph => FontFile.mapPoints(glyph, ({ x, y }) => ({ x: x + y * much, y })), 'Changed the slant');

function refresh() {
  $('filename').textContent = font ? `${font.link}${isDirty() ? ' (unsaved)' : ''}` : '';
  GameFolder.opened(font?.link, isDirty(), true);
  for (const id of ['save', 'export', 'reload', 'make', 'replaceFont', 'sheetOut', 'sheetIn', 'selectAll', 'selectNone']) $(id).disabled = !font || busy;
  $('sheetOut').hidden = $('sheetIn').hidden = isOutline();
  $('sizeLabel').hidden = !isOutline();
  $('undo').disabled = !undos.length || busy;
  $('redo').disabled = !redos.length || busy;
  $('original').hidden = !font || !backup();
  $('selection').textContent = chosen.size ? `${chosen.size} of ${font.slots.length} selected` : '';
  showGrid();
  showLetter();
  showSample();
}

// Files

async function load(item) {
  const next = { ...item, sources: new Map() }, letters = new Map();
  if (item.kind === 'outline') {
    next.time = await GameFolder.changedAt(item.handle);
    next.file = FontFile.read(await readBytes(item.handle));
    next.slots = FontGames.ORDER.filter(char => FontFile.CHARS.includes(char)).map(char => ({ key: char, char, label: char }));
    for (const char of FontFile.CHARS) if (!next.slots.some(slot => slot.key === char)) next.slots.push({ key: char, char, label: char });
    return { next, letters: new Map(next.file.glyphs) };
  }
  if (item.kind === 'omt') {
    next.time = await GameFolder.changedAt(item.handle);
    const canvases = canvasesOf(PictureFiles.parseOMT(await readBytes(item.handle)));
    for (const { key, id } of item.slots) {
      const data = canvases.find(entry => entry.id === id)?.data;
      if (!data) continue;
      next.sources.set(key, data);
      letters.set(key, PictureFiles.decodeCanvas(data));
    }
    return { next, letters };
  }
  next.slots = item.slots.map(slot => ({ ...slot }));
  await Promise.all(next.slots.filter(({ handle }) => handle).map(async slot => {
    const bytes = await readBytes(slot.handle);
    slot.time = slot.isSprite ? 0 : await GameFolder.changedAt(slot.handle);
    next.sources.set(slot.key, bytes);
    letters.set(slot.key, await PictureFiles.decodeImage(bytes, slot.path.split('.').pop().toLowerCase()));
  }));
  return { next, letters };
}
const canvasesOf = omt => omt.groups.find(({ type }) => type === 'Canv')?.entries ?? [];

function about() {
  if (!font) return 'Choose a font from the list.';
  if (font.game === 'opk') return `${GAMES.opk}. ${font.slots.some(({ isSprite }) => isSprite) ? 'The sprite folder stays as it is. Changed letters are saved in pics in the folder of the game, where the game looks first.' : ''}`;
  if (font.kind !== 'outline') return `${GAMES[font.game]}${font.kind === 'omt' ? '. All fonts of this game are in the same file.' : ''}`;
  const sizes = FontGames.sizesOf(font.file.name), settings = everything.find(({ path }) => path.toLowerCase().startsWith(`${font.path.split('/').slice(0, -2).map(part => `${part}/`).join('')}elements/text/interface.sb`.toLowerCase()));
  return [`${font.file.name}. ${sizes.length ? `The games use it in size ${sizes.join(' and ')}. ` : ''}The games find a font by this name, so it stays the same.`, ...settings && /bikini/i.test(font.file.name) ? [` Which font and size most of the text has is set in ${settings.path}.`] : []].join('');
}

async function openFont(index) {
  const mine = ++opening, item = fonts[index], stay = message => {
    $('files').value = fonts.findIndex(({ key }) => key === font?.key);
    if (message) status(message);
    return false;
  };
  if (busy) return stay('Wait until the font is saved.');
  if (!item) return stay('This font is no longer in the mod folder. Click Refresh to update the list.');
  try {
    const { next, letters } = await load(item);
    if (mine !== opening || !canLeave()) return stay();
    font = next;
    state = saved = letters;
    if (isOutline()) bases.set(letters, font.file);
    undos = [];
    redos = [];
    chosen = new Set();
    last = '';
    if (isOutline()) {
      const used = FontGames.sizesOf(font.file.name);
      $('size').replaceChildren(...[...new Set([...used, 12, 14, 16, 20, 24, 32, 48])].sort((a, b) => a - b).map(size => new Option(`${size}${used.includes(size) ? ' (used)' : ''}`, size)));
      $('size').value = used[0] ?? 24;
    }
    buildGrid();
    $('about').textContent = about();
    $('files').value = index;
    refresh();
    status(`Opened ${font.link}`);
    return true;
  } catch (error) {
    return mine === opening && stay(`${item.link} could not be opened. ${error.message}`);
  }
}

function showFiles() {
  const groups = new Map();
  fonts.forEach((item, i) => {
    if (!GameFolder.matches(`${item.link} ${GAMES[item.game] ?? ''}`, $('fileFilter').value)) return;
    const label = item.kind === 'outline' ? item.path.split('/').slice(0, -1).join('/') || 'Main folder' : item.kind === 'omt' ? item.path : GAMES[item.game];
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push(Object.assign(new Option(item.name, i), { title: item.link }));
  });
  $('files').replaceChildren(...[...groups].map(([label, options]) => {
    const group = Object.assign(document.createElement('optgroup'), { label });
    group.append(...options);
    return group;
  }));
  $('files').value = fonts.findIndex(({ key }) => key === font?.key);
  $('fileCount').textContent = fonts.length ? `${$('files').options.length} of ${many(fonts.length, 'font')}` : 'No fonts';
}

// The pictures of Operation Krabby Patty are on its CD. The folder with them is only read.
async function findSprites() {
  const game = everything.map(({ path }) => /^(.*\/)?zone1r\.sav$/i.exec(path)).find(Boolean);
  $('sprites').hidden = !game;
  if (!game) return [];
  spriteFolder ??= await GameFolder.getExtra(SPRITES);
  const { handle, granted } = spriteFolder;
  $('sprites').textContent = !handle ? 'Choose the sprite folder' : granted ? 'Change the sprite folder' : 'Reconnect the sprite folder';
  if (!handle || !granted || await folder.resolve(handle)) return [];
  const own = new Set(everything.map(({ path }) => path.toLowerCase())), found = [];
  for (const item of await LevelFiles.scan(handle)) {
    const [inside] = /(?:zone[1-5]|command)\/(?:small)?font\/[^/]+\.pcx$/i.exec(item.path) ?? [], path = `${game[1] ?? ''}pics/${inside}`;
    if (inside && !own.has(path.toLowerCase())) found.push({ path, handle: item.handle, isSprite: true });
  }
  return found;
}

async function listFiles() {
  status('Scanning...');
  everything = await LevelFiles.scan(folder);
  let extra = [];
  try {
    extra = await findSprites();
  } catch {
    // The folder was moved or the CD is not in the drive.
    spriteFolder = { handle: null, granted: false };
    $('sprites').textContent = 'Choose the sprite folder';
  }
  const found = FontGames.inFolders([...everything, ...extra]), problems = [];
  for (const item of everything.filter(({ path }) => /(^|\/)font\.omt$/i.test(path))) {
    try {
      found.push(...FontGames.inOMT(item.path, canvasesOf(PictureFiles.parseOMT(await readBytes(item.handle)))).map(font => ({ ...font, handle: item.handle })));
    } catch (error) {
      problems.push(`${item.path} could not be read. ${error.message}`);
    }
  }
  const order = { omt: 0, letters: 1, outline: 2 };
  // Names such as "Font.omt - Small", because several fonts are in one file.
  fonts = found.map(item => ({ ...item, link: item.kind === 'omt' ? `${item.path} - ${item.name}` : item.path })).sort((a, b) => order[a.kind] - order[b.kind] || (a.path === b.path ? 0 : a.path.localeCompare(b.path)));
  showFiles();
  status(problems.join(' ') || (fonts.length ? `${many(fonts.length, 'font')} found` : $('sprites').hidden ? 'No fonts were found in the mod folder.' : 'No fonts were found. Choose the sprite folder, because the letters of this game are on its CD.'));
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

async function chooseSprites() {
  const { handle, granted } = spriteFolder ?? {}, again = handle && !granted;
  try {
    if (again && !await GameFolder.reconnectExtra(handle)) return status('The sprite folder was not opened.');
    spriteFolder = { handle: again ? handle : await GameFolder.pickExtra(SPRITES), granted: true };
    await refreshFiles();
  } catch (error) {
    if (error.name !== 'AbortError') status(error.message);
  }
}

// The bytes of the whole font as it is now.
function buildOMT(bytes, letters) {
  const omt = PictureFiles.parseOMT(bytes), canvases = canvasesOf(omt);
  for (const { key, id } of font.slots) {
    if (letters.get(key) === saved.get(key)) continue;
    const entry = canvases.find(item => item.id === id);
    if (!entry) throw new Error(`The letter ${slotOf(key).label} is no longer in the file.`);
    entry.data = PictureFiles.encodeCanvas(letters.get(key), entry.data);
  }
  return PictureFiles.buildOMT(omt);
}

const encodeFile = (slot, letter) => {
  const old = font.sources.get(slot.key), ending = slot.path.split('.').pop().toLowerCase();
  return ending === 'pcx' && old ? ImageTools.paintPCX(old, letter) : PictureFiles.encodeImage(letter, ending, old ?? [...font.sources.values()][0], slot.path);
};

// The file from before the first change stays next to it.
async function keepOriginal(path, handle) {
  const copy = `${path}.bak`, fresh = near(nameOf(copy)) ? null : await LevelFiles.create(folder, copy);
  if (!fresh) return;
  await LevelFiles.write(fresh, await readBytes(handle));
  everything.push({ path: copy, handle: fresh });
}

async function saveFont() {
  if (!font || busy) return;
  if (!isDirty()) return status('There is nothing to save.');
  busy = true;
  $('files').disabled = true;
  refresh();
  status('Saving...');
  const now = state, notes = [];
  try {
    if (font.kind === 'letters') {
      const changed = font.slots.filter(({ key }) => now.get(key) && now.get(key) !== saved.get(key));
      for (const slot of changed) if (slot.handle && !slot.isSprite && !await GameFolder.mayReplace(slot)) return status('Not saved');
      for (const slot of changed) {
        const bytes = await encodeFile(slot, now.get(slot.key));
        if (!slot.handle || slot.isSprite) {
          const handle = await LevelFiles.create(folder, slot.path);
          if (!handle) throw new Error(`${slot.path} is there already. Click Refresh and open the font again.`);
          Object.assign(slot, { handle, isSprite: false });
        }
        await LevelFiles.write(slot.handle, bytes);
        slot.time = await GameFolder.changedAt(slot.handle);
        font.sources.set(slot.key, bytes);
        // When a file cannot be written, the ones before it are saved.
        saved = new Map(saved).set(slot.key, now.get(slot.key));
        GameFolder.tellSaved(slot.path);
      }
      const item = fonts.find(({ key }) => key === font.key);
      if (item) item.slots = font.slots;
      status(`Saved ${many(changed.length, 'letter')} in ${font.path}.`);
      return;
    }
    if (!await GameFolder.mayReplace(font)) return status('Not saved');
    if (font.kind === 'omt') {
      const bytes = buildOMT(await readBytes(font.handle), now);
      await keepOriginal(font.path, font.handle);
      await LevelFiles.write(font.handle, bytes);
    } else {
      const bytes = FontFile.build(font.file, now), pfm = font.file.kind === 'pfb' ? near(nameOf(font.path).replace(/\.pfb$/i, '.pfm')) : null;
      const widths = pfm ? FontFile.buildPFM(await readBytes(pfm.handle), now) : null, file = FontFile.read(bytes);
      await keepOriginal(font.path, font.handle);
      if (pfm) await keepOriginal(pfm.path, pfm.handle);
      await LevelFiles.write(font.handle, bytes);
      if (pfm) {
        await LevelFiles.write(pfm.handle, widths);
        notes.push(`The widths are in ${nameOf(pfm.path)}.`);
      }
      // The letters stay the same objects, so undo still knows which ones are changed.
      font.file = { ...file, glyphs: now };
      bases.set(now, font.file);
    }
    font.time = await GameFolder.changedAt(font.handle);
    saved = now;
    GameFolder.tellSaved(font.path);
    status([`Saved ${font.path}.`, ...notes, `The file from before the first change is kept as ${nameOf(font.path)}.bak.`].join(' '));
  } catch (error) {
    const message = `Save failed: ${error.message} Close the game if it is running and try again.`;
    status(message);
    alert(message);
  } finally {
    busy = false;
    $('files').disabled = false;
    showFiles();
    refresh();
  }
}

async function putBack() {
  const opened = font;
  try {
    const { letters, next } = await load({ ...font, handle: backup().handle });
    if (font !== opened || busy) return;
    const same = (a, b) => isOutline() ? JSON.stringify(a) === JSON.stringify(b) : a?.width === b.width && a.height === b.height && a.data.every((value, i) => value === b.data[i]);
    const changed = [...letters].filter(([key, letter]) => !same(state.get(key), letter));
    change(isOutline() && changed.length ? letters : changed, `These are the letters from ${nameOf(font.path)}.bak, from before every change.`, isOutline() && changed.length ? next.file : null);
  } catch (error) {
    status(error.message);
  }
}

async function exportFont() {
  try {
    if (isOutline()) LevelFiles.download(nameOf(font.path), FontFile.build(font.file, state));
    else if (font.kind === 'omt') LevelFiles.download(nameOf(font.path), buildOMT(await readBytes(font.handle), state));
    else {
      const files = [];
      for (const slot of font.slots) if (state.has(slot.key)) files.push({ name: nameOf(slot.path), bytes: state.get(slot.key) === saved.get(slot.key) ? font.sources.get(slot.key) : await encodeFile(slot, state.get(slot.key)) });
      LevelFiles.download(`${font.name}.zip`, await MediaEditorTools.zipFiles(files).arrayBuffer());
    }
    status(`Exported ${font.name}`);
  } catch (error) {
    status(error.message);
  }
}

function onKey(event) {
  if (document.querySelector('dialog[open]')) return;
  const key = event.key.toLowerCase(), control = event.ctrlKey || event.metaKey, typing = event.target.matches('input, textarea'), inGrid = $('grid').contains(event.target), act = action => {
    event.preventDefault();
    action();
  };
  if (control && key === 's') act(() => {
    if (typing) document.activeElement.blur();
    saveFont();
  });
  else if (event.altKey && (key === 'arrowup' || key === 'arrowdown')) act(() => {
    const list = $('files'), next = list.selectedIndex + (key === 'arrowup' ? -1 : 1);
    if (list.options[next]) openFont(Number(list.options[next].value));
  });
  else if (!font || typing) return;
  else if (control && (key === 'z' || key === 'y')) act(key === 'y' || event.shiftKey ? redo : undo);
  else if (control && key === 'a' && inGrid) act($('selectAll').onclick);
  else if (control && key === 'c' && !getSelection().toString() && targets().length) act(copyLetters);
  else if (control && key === 'v' && copied?.kind === (isOutline() ? 'outline' : 'picture')) act(pasteLetters);
  else if (inGrid && key === 'enter') act(editLetter);
  else if (inGrid && key === 'escape') act($('selectNone').onclick);
  else if (inGrid && key.startsWith('arrow')) act(() => {
    const columns = getComputedStyle($('grid')).gridTemplateColumns.split(' ').length, next = font.slots[font.slots.findIndex(slot => slot.key === last) + { arrowleft: -1, arrowright: 1, arrowup: -columns, arrowdown: columns }[key]];
    if (!next) return;
    choose(next.key);
    tiles.get(next.key).button.focus();
  });
}

$('files').onchange = () => openFont(Number($('files').value));
$('fileFilter').oninput = showFiles;
$('refresh').onclick = refreshFiles;
$('reload').onclick = () => openFont(fonts.findIndex(({ key }) => key === font?.key));
$('sprites').onclick = chooseSprites;
$('save').onclick = saveFont;
$('undo').onclick = undo;
$('redo').onclick = redo;
$('make').onclick = makeLetters;
$('replaceFont').onclick = replaceFont;
$('export').onclick = exportFont;
$('original').onclick = putBack;
$('sheetOut').onclick = async () => LevelFiles.download(`${font.name}.png`, await PictureFiles.encodeImage(sheetOf(state), 'png'));
$('sheetIn').onclick = () => choosePicture((image, name) => {
  const list = readSheet(image);
  change(list, `Took ${many(list.length, 'letter')} from ${name}.`);
});
$('selectAll').onclick = () => {
  chosen = new Set(font.slots.map(({ key }) => key));
  refresh();
};
$('selectNone').onclick = () => {
  chosen = new Set();
  refresh();
};
for (const id of ['sample', 'size', 'zoom', 'back']) $(id).oninput = showSample;
document.addEventListener('keydown', onKey);
GameFolder.whenSaved(/\.(omt|tga|pcx|ttf|pfb)$/i, () => !busy && !isDirty(), path => {
  if (font && (path === font.path || path.startsWith(`${font.path}/`))) openFont(fonts.findIndex(({ key }) => key === font.key));
});
window.addEventListener('beforeunload', event => {
  if (isDirty()) event.preventDefault();
});

async function start() {
  $('about').textContent = about();
  refresh();
  await GameFolder.connect(await GameFolder.get(), status, async handle => {
    folder = handle;
    await listFiles();
    // A link can also have only the path of a file with several fonts.
    const asked = decodeURIComponent(location.hash.slice(1)).toLowerCase(), first = fonts.findIndex(({ link, path }) => link.toLowerCase() === asked || path.toLowerCase() === asked);
    await GameFolder.openLinked(fonts.map(({ link }, i) => ({ path: i === first ? asked : link })), openFont);
  });
}

start().catch(error => {
  console.error(error);
  status(error.message);
});
