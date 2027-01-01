// The windows of the OPK Editor for what is in SpongeBob.exe: the pictures and speeds of each type of object, and the names of its files.
const OPKProgramWindows = (() => {
  const $ = id => document.getElementById(id), { make, button, numberInput } = OPKFields, LIMIT = 400;
  let host = null, chosen = '', playing = 0, sound = null;

  const zone = () => OPKTypes.zone(chosen) || OPKFormat.zoneOf(host.level() ?? { objects: [] }) || 1;
  const pathOf = frame => `zone${zone()}/${OPKProgram.pictureOf(frame)}`;

  function edit(edits) {
    try {
      OPKProgram.change(edits);
      host.changed();
    } catch (error) {
      host.status(error.message);
      for (const id of ['typeResult', 'exeResult']) $(id).textContent = error.message;
      refresh();
      return false;
    }
    refresh();
    host.status('Changed, but not saved in the EXE yet.');
    for (const id of ['typeResult', 'exeResult']) $(id).textContent = 'Changed, but not saved in the EXE yet.';
    return true;
  }

  function showChosen() {
    const list = $('typeList'), option = list.selectedOptions[0];
    if (option) list.scrollTop += option.getBoundingClientRect().top - list.getBoundingClientRect().top - list.clientHeight / 2;
  }

  function newType() {
    const from = chosen, title = `${OPKTypes.title(from)} (${from})`;
    let free = `${from}NEW`;
    for (let i = 2; OPKProgram.type(free); i++) free = `${from}NEW${i}`;
    const name = prompt(`Name of the new type. It starts as a copy of ${title} and does the same in the game. The name starts with C and has capital letters and numbers. With CZ1 to CZ5 at the start it is for that zone, and its pictures are read from there.`, free)?.trim().toUpperCase();
    if (!name || !edit([{ addType: { name, from } }])) return;
    chosen = name;
    $('typeSearch').value = '';
    listTypes();
    showChosen();
    $('typeResult').textContent = `Added ${name}. Change its pictures and speeds here, save the EXE, and then put it in a level with "New object".`;
  }

  function removeType() {
    const name = chosen, count = (host.level()?.objects ?? []).filter(({ type }) => type === name).length;
    if (!confirm(`Remove ${name} from the EXE? ${count ? `The open level has ${count} of these. ` : ''}The game cannot open a level that still has one.`)) return;
    chosen = OPKTypes.baseOf(name);
    if (!edit([{ removeType: name }])) chosen = name;
    listTypes();
    showChosen();
  }

  function newAnimation() {
    const name = prompt('Name of the new animation. Objects in a level play it when its name is in their "Animation".')?.trim().toUpperCase(), now = OPKTypes.animation(chosen, $('typeAnimation').value);
    if (!name || !edit([{ addAnimation: { type: chosen, name, frames: now.frames.slice(0, 1).map(frame => frame.file ? frame : { file: 'new.pcx', folder: 1, mirror: false }), speed: now.speed.value } }])) return;
    $('typeAnimation').value = name;
    showAnimation();
  }

  function removeAnimation() {
    if (confirm(`Remove the animation ${$('typeAnimation').value}?`)) edit([{ removeAnimation: { type: chosen, name: $('typeAnimation').value } }]);
  }

  // A sound that is played when an object starts an animation.
  function soundInput({ name, sound }) {
    const input = make('input', { type: 'text', value: sound ?? '', maxLength: 40, spellcheck: false, placeholder: 'No sound' }), item = sound && host.findSound(sound);
    input.setAttribute('list', 'soundNames');
    input.setAttribute('aria-label', 'Sound');
    input.onchange = () => edit([{ setSound: { type: chosen, animation: name, file: input.value.trim() } }]);
    return [input, item && button('Play', () => playSound(item)), sound && !item && make('small', { className: 'missing', textContent: 'Not found' })];
  }

  const isWhole = number => Number.isInteger(number) && number >= 0;
  // Every number that the constructor of a type sets, with what the game does with it.
  const FIELDS = [
    ['radius', 'Size for touching', 'How near another object must be to touch it', false], ['layer', 'Layer', '1 is behind and between people, 2 is in front of them', true],
    ['step', 'Order in the layer', 'Higher numbers are drawn later, so in front', true], ['lower', 'Moved down by', 'How many pixels lower the picture is drawn', true]
  ];

  function listTypes() {
    const only = $('typeZone').checked ? OPKFormat.zoneOf(host.level() ?? { objects: [] }) : 0, groups = new Map();
    for (const { name, animations, model } of OPKProgram.all()) {
      const own = OPKTypes.zone(name), title = OPKTypes.title(name);
      if (!animations.length && !model || only && own && own !== only || !GameFolder.matches(`${title} ${name} ${model?.file ?? ''} ${animations.flatMap(({ frames }) => frames.map(({ file }) => file ?? '')).join(' ')}`, $('typeSearch').value)) continue;
      const label = own ? `Zone ${own}` : 'Every zone';
      if (!groups.has(label)) groups.set(label, []);
      groups.get(label).push(new Option(`${title} (${name})`, name));
    }
    $('typeList').replaceChildren(...[...groups].sort(([a], [b]) => a.localeCompare(b)).map(([label, options]) => make('optgroup', { label }, ...options.sort((a, b) => a.text.localeCompare(b.text, undefined, { numeric: true })))));
    $('typeList').value = chosen;
    if ($('typeList').selectedIndex < 0) $('typeList').selectedIndex = 0;
    chosen = $('typeList').value;
    showType(true);
  }

  function showType(first) {
    const about = OPKProgram.type(chosen), current = $('typeAnimation').value;
    $('typeAnimation').replaceChildren(...(about?.animations ?? []).map(({ name, frames }) => new Option(`${name} (${frames.length})`, name)));
    $('typeAnimation').value = !first && about?.animations.some(({ name }) => name === current) ? current : about?.first ?? '';
    if ($('typeAnimation').selectedIndex < 0) $('typeAnimation').selectedIndex = 0;
    showAnimation();
  }

  function showAnimation() {
    const about = OPKProgram.type(chosen), moves = OPKTypes.animation(chosen, $('typeAnimation').value), line = (label, title, ...content) => make('div', { className: 'row', title }, make('span', { textContent: label }), make('div', { className: 'control' }, ...content));
    const number = (value, title, spot, fits = () => true) => numberInput(value, title, next => fits(next) ? edit([{ at: spot, number: next }]) : showType());
    const plain = about ? FIELDS.filter(([name]) => about.places[name] !== undefined).map(([name, title, note, whole]) => line(title, note, number(about.fields[name], title, { place: about.places[name], whole }, whole ? Number.isInteger : undefined))) : [];
    const pace = about?.speed && line('Moving speed', 'How fast objects of this type move', number(about.speed.value, 'Moving speed', about.speed));
    $('typeNew').disabled = !about || OPKFormat.kindOf(chosen) === 'zone' || chosen === 'CEDITOR';
    $('typeRemove').disabled = !about?.isAdded;
    $('animationRemove').disabled = !moves?.isAdded;
    $('typeAnimation').closest('.row').hidden = $('typePreview').hidden = !moves;
    if (!moves) {
      $('typeValues').replaceChildren(...[pace, ...plain].filter(Boolean));
      return $('typeFrames').replaceChildren(...about?.model ? modelRows(about) : [make('p', { textContent: 'Nothing was found.' })]);
    }
    const { speed } = moves;
    $('typeValues').replaceChildren(...[
      line('Pictures a second', '', number(speed.value, 'Pictures a second', speed, value => value > 0)), line('Sound', 'Played when an object changes to this animation, louder when it is near. The game may also play sounds of its own.', ...soundInput(moves)), pace, ...plain
    ].filter(Boolean));
    const rows = moves.frames.map((frame, i) => frameRow(moves, frame, i)), normal = new Set(moves.frames.filter(({ file, mirror }) => file && !mirror).map(({ file }) => file.toLowerCase()));
    if (moves.frames.some(({ file, mirror }) => file && mirror && normal.has(file.toLowerCase()))) rows.push(make('p', { className: 'missing', textContent: 'The game loads each picture only once in a zone. A picture that is used mirrored and not mirrored looks the same in both places, so give one of them another file.' }));
    const last = moves.frames.at(-1);
    $('typeFrames').replaceChildren(...rows, make('div', { className: 'frame' },
      button('Add a picture', () => setFrames(moves, [...moves.frames, last?.file ? last : moves.frames.find(({ file }) => file) ?? { file: 'new.pcx', folder: 1, mirror: false }]), 'Adds a copy of the last picture. Then change its name.'),
      button('Add an empty one', () => setFrames(moves, [...moves.frames, { file: null }]), 'Nothing is shown for that time')));
    drawFrames();
  }

  const setFrames = (animation, frames) => edit([{ animation, frames }]);

  function frameRow(moves, frame, i) {
    const { frames } = moves, swapped = to => frames.map((other, k) => k === i ? frames[to] : k === to ? frame : other), put = values => setFrames(moves, frames.map((other, k) => k === i ? { ...other, ...values } : other));
    const small = (text, label, run, disabled = false) => Object.assign(button(text, run, label), { ariaLabel: `${label}: picture ${i + 1}`, disabled });
    const order = [small('↑', 'Earlier', () => setFrames(moves, swapped(i - 1)), !i), small('↓', 'Later', () => setFrames(moves, swapped(i + 1)), i === frames.length - 1), small('Copy', 'Add the same picture after this one', () => setFrames(moves, frames.toSpliced(i, 0, frame))), small('Remove', 'Remove from the animation', () => setFrames(moves, frames.toSpliced(i, 1)), frames.length < 2)];
    if (!frame.file) return make('div', { className: 'frame' }, make('span', { className: 'grow', textContent: `${i + 1}. Empty` }), ...order);
    const key = pathOf(frame), input = make('input', { type: 'text', value: frame.file, maxLength: frame.room, spellcheck: false, title: `Up to ${frame.room} letters` }), canvas = make('canvas', { width: 48, height: 48 }), mirror = make('input', { type: 'checkbox', checked: frame.mirror });
    const place = make('select', { title: 'The folder of the picture' }, ...[[1, 'anims'], [2, 'people'], [3, 'powerups'], [0, `zone${zone()}`]].map(([value, text]) => new Option(text, value)));
    input.setAttribute('aria-label', `Picture ${i + 1}`);
    place.setAttribute('aria-label', `Folder of picture ${i + 1}`);
    input.onchange = () => edit([{ places: [frame.place], text: input.value.trim() }]);
    place.value = frame.folder;
    place.onchange = () => put({ folder: Number(place.value) });
    mirror.onchange = () => put({ mirror: mirror.checked });
    canvas.dataset.key = key;
    canvas.dataset.mirror = frame.mirror ? 'yes' : '';
    return make('div', { className: 'frame' }, canvas, input, place, make('label', { className: 'check', title: 'The game flips the picture' }, mirror, ' Mirrored'), ...order, ...host.pictureButtons(key));
  }

  // Players are models. Their animations are parts of one long row of frames in the model.
  function modelRows({ model, moves }) {
    const input = make('input', { type: 'text', value: model.file, maxLength: model.room, spellcheck: false, title: `Up to ${model.room} letters` }), link = host.modelLink(model.file);
    input.setAttribute('aria-label', 'Model');
    input.onchange = () => edit([{ places: [model.place], text: input.value.trim() }]);
    const cell = (move, name, label, fits) => {
      const field = numberInput(move[name].value, `${label} of ${move.name}`, number => fits(number) ? edit([{ at: move[name], number }]) : showType());
      return make('td', {}, field);
    };
    return [
      make('div', { className: 'frame' }, make('span', { textContent: 'Model' }), input, link ? make('a', { href: link, textContent: 'Open in the Model Editor' }) : make('small', { className: 'missing', textContent: 'Not found' })),
      model.scale && make('div', { className: 'frame' }, make('span', { textContent: 'Size of the model' }), numberInput(model.scale.value, 'Size of the model', number => number > 0 ? edit([{ at: model.scale, number }]) : showType())),
      make('table', { className: 'moves' }, make('thead', {}, make('tr', {}, ...['Animation', 'First frame', 'Last frame', 'Seconds a frame'].map(textContent => make('th', { textContent })))),
        make('tbody', {}, ...moves.map(move => make('tr', {}, make('td', { textContent: move.name }), cell(move, 'first', 'First frame', isWhole), cell(move, 'last', 'Last frame', isWhole), cell(move, 'step', 'Seconds a frame', number => number > 0)))))
    ].filter(Boolean);
  }

  // Also called when a picture was loaded.
  function drawFrames() {
    if (!$('typesDialog').open) return;
    for (const canvas of $('typeFrames').querySelectorAll('canvas')) {
      const { image } = OPKPictures.get(canvas.dataset.key, Boolean(canvas.dataset.mirror));
      if (image) LevelFiles.drawPicture(canvas, image, 1);
    }
  }

  function play() {
    if (!$('typesDialog').open) return void clearInterval(playing);
    const canvas = $('typePreview'), sprite = OPKTypes.sprite(chosen, zone(), $('typeAnimation').value, performance.now() / 1000);
    if (sprite) LevelFiles.drawPicture(canvas, sprite.image, 2);
    else canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
  }

  function showSounds() {
    $('soundNames').replaceChildren(...[...new Set(host.sounds())].sort((a, b) => a.localeCompare(b)).map(name => new Option(name)));
  }

  const missing = () => host.status('There is no SpongeBob.exe of Operation Krabby Patty in the mod folder.');

  function openTypes(type = chosen) {
    if (!OPKProgram.current()) return missing();
    chosen = type;
    $('typeSearch').value = $('typeResult').textContent = '';
    $('typesDialog').showModal();
    showSounds();
    listTypes();
    showChosen();
    clearInterval(playing);
    playing = setInterval(play, 60);
    play();
  }

  const KINDS = { wav: 'Sounds', smk: 'Movies', pcx: 'Pictures', bmp: 'Textures', pro: 'Models', sav: 'Levels', dat: 'Other', text: 'Messages' };
  const kindOf = ({ text, isFile }) => isFile ? text.toLowerCase().split('.').pop() : 'text';

  function listFiles() {
    const kind = $('exeKind').value, found = OPKProgram.files().filter(item => (kind ? kindOf(item) === kind : item.isFile) && GameFolder.matches(item.text, $('exeSearch').value));
    $('exeCount').textContent = `${found.length} ${found.length === 1 ? 'name' : 'names'}${found.length > LIMIT ? `. Showing the first ${LIMIT}.` : ''}`;
    $('exeList').replaceChildren(...found.slice(0, LIMIT).map(file => {
      const { text, room, places } = file;
      const input = make('input', { type: 'text', value: text, maxLength: room, spellcheck: false, title: `Up to ${room} letters` }), item = kindOf(file) === 'wav' && host.findSound(text);
      input.setAttribute('aria-label', text);
      input.onchange = () => edit([{ places, text: input.value.trim() }]);
      return make('div', { className: 'frame' }, input, item && button('Play', () => playSound(item)), places.length > 1 && make('small', { className: 'about', textContent: `${places.length} places` }));
    }));
  }

  function listTargets() {
    const zoneNow = OPKFormat.zoneOf(host.level() ?? { objects: [] }), before = $('addFileType').value;
    const types = OPKProgram.all().filter(({ name, animations }) => animations.length && (!zoneNow || [0, zoneNow].includes(OPKTypes.zone(name)))).map(({ name }) => new Option(`${OPKTypes.title(name)} (${name})`, name));
    $('addFileType').replaceChildren(...types.sort((a, b) => a.text.localeCompare(b.text, undefined, { numeric: true })));
    if (types.some(({ value }) => value === before)) $('addFileType').value = before;
    listAnimations();
  }

  function listAnimations() {
    const before = $('addFileAnimation').value, names = (OPKProgram.type($('addFileType').value)?.animations ?? []).map(({ name }) => name);
    $('addFileAnimation').replaceChildren(...names.map(name => new Option(name)));
    if (names.includes(before)) $('addFileAnimation').value = before;
  }

  function addFile() {
    const file = $('addFile').value.trim(), type = $('addFileType').value, animation = OPKProgram.type(type)?.animations.find(({ name }) => name === $('addFileAnimation').value), tell = text => { $('exeResult').textContent = text; };
    if (!animation) return tell('Choose a type and an animation.');
    const isPicture = /\.pcx$/i.test(file);
    if (!isPicture && !/\.wav$/i.test(file)) return tell('Only names of pictures (.pcx) and sounds (.wav) can be added here.');
    if (!isPicture && animation.sound && !confirm(`${type} already plays ${animation.sound} with ${animation.name}. Play ${file} and not that one?`)) return;
    const last = animation.frames.findLast(frame => frame.file) ?? { folder: 1 };
    if (!edit([isPicture ? { animation, frames: [...animation.frames, { file, folder: last.folder, mirror: false }] } : { setSound: { type, animation: animation.name, file } }])) return;
    $('addFile').value = '';
    $('exeSearch').value = file;
    listFiles();
    tell(`Added ${file} to ${animation.name} of ${OPKTypes.title(type)}. It is not saved in the EXE yet.`);
  }

  async function playSound(item) {
    const same = sound?.path === item.path && !sound.audio.paused;
    sound?.audio.pause();
    if (same) return;
    const url = URL.createObjectURL(await item.handle.getFile()), audio = new Audio(url);
    audio.onended = audio.onpause = () => URL.revokeObjectURL(url);
    sound = { path: item.path, audio };
    audio.play().catch(() => { $('exeResult').textContent = `The browser cannot play ${item.path}. The game may still be able to.`; });
  }

  function openFiles() {
    if (!OPKProgram.current()) return missing();
    $('exeResult').textContent = '';
    $('exeDialog').showModal();
    showSounds();
    listTargets();
    listFiles();
  }

  function refresh() {
    const dirty = OPKProgram.isDirty();
    for (const id of ['typeSave', 'typeUndo', 'exeSave', 'exeUndo']) $(id).disabled = !dirty;
    for (const id of ['typeBack', 'exeBack']) $(id).disabled = !OPKProgram.canStepBack();
    if ($('typesDialog').open) {
      if (OPKProgram.type(chosen)) showType();
      else listTypes();
    }
    if ($('exeDialog').open) listTargets();
    if ($('exeDialog').open) listFiles();
  }

  function init(options) {
    host = options;
    $('exeKind').append(new Option('Every kind', ''), ...Object.entries(KINDS).map(([kind, text]) => new Option(text, kind)));
    $('typeSearch').oninput = $('typeZone').onchange = listTypes;
    $('typeList').onchange = () => {
      chosen = $('typeList').value;
      showType(true);
    };
    $('typeAnimation').onchange = showAnimation;
    $('typeNew').onclick = newType;
    $('typeRemove').onclick = removeType;
    $('animationNew').onclick = newAnimation;
    $('animationRemove').onclick = removeAnimation;
    $('addFileType').onchange = listAnimations;
    $('addFileUse').onclick = addFile;
    $('exeSearch').oninput = $('exeKind').onchange = listFiles;
    $('typeSave').onclick = $('exeSave').onclick = host.save;
    $('typeUndo').onclick = $('exeUndo').onclick = () => {
      if (!confirm('Go back to what is saved in the EXE?')) return;
      OPKProgram.undo();
      host.changed();
      refresh();
      for (const id of ['typeResult', 'exeResult']) $(id).textContent = '';
    };
    $('typeBack').onclick = $('exeBack').onclick = () => {
      OPKProgram.stepBack();
      host.changed();
      refresh();
      for (const id of ['typeResult', 'exeResult']) $(id).textContent = 'The last change was undone.';
    };
    $('typeClose').onclick = () => $('typesDialog').close();
    $('exeClose').onclick = () => $('exeDialog').close();
    $('typesDialog').addEventListener('close', () => sound?.audio.pause());
    $('exeDialog').addEventListener('close', () => sound?.audio.pause());
    refresh();
  }

  return { init, openTypes, openFiles, refresh, drawFrames, tell: text => { for (const id of ['typeResult', 'exeResult']) $(id).textContent = text; } };
})();
