// The property panel of the OPK Editor.
const OPKFields = (() => {
  const { get, has } = OPKFormat, opened = new Map([['Place', true], ['Events', true], ['Trigger', true], ['Object', true], ['The level', true]]);
  let host = null, lists = 0;

  // Label, name of the value and kind. "about" is shown when the mouse rests on the row.
  const GROUPS = [
    ['Trigger', [['When', 'when', 'when'], ['What it does', 'action', 'action'], ['Delay', 'delay', 'number', 'Seconds. Only for the two choices with a delay.'], ['Reach', 'reach', 'number', 'How far away an object can be for "Send away from" and "Come here"']]],
    ['Events', [['Goes to', 'event', 'event', 'The name of an object, or a random one: P4? is one of P0 to P3, and P4?28 is one of P28 to P31'], ['Waits for', 'triggeredBy', 'tag', 'Only objects with this name start it. Empty means everything does.'], ['Acts for', 'instigator', 'tag', 'The object that the action is done to, when it is not the one that touched it'], ['After animation', 'endEvent', 'tag', 'Triggers with this name start when an animation ends']]],
    ['Object', [['Name', 'tag', 'text'], ['Animation', 'animation', 'animation'], ['Turned on', 'active', 'flag'], ['Visible', 'visible', 'flag'], ['Touches others', 'collision', 'flag'], ['Radius', 'radius', 'number', 'How near something must be to touch it'], ['Solid', 'solid', 'flag'], ['Can be pushed', 'pushable', 'flag'], ['Stays in the level', 'keepInWorld', 'flag'], ['Base', 'base', 'number', 'How far under its middle an object touches the ground. The game draws what is lower on the screen later.'],
      ['Ignores machines', 'ignoreMachines', 'flag'], ['Ignores the ground map', 'ignoreArea', 'flag'], ['Cannot be run over', 'dontRunOver', 'flag']]],
    ['Other values', [['Mass', 'mass', 'number'], ['Scale', 'scale', 'vector'], ['Turn', 'turn', 'vector', 'Degrees. Only for the players, who are 3D models.'], ['Middle x', 'centerX', 'number', '-1 is the middle of the picture'], ['Middle y', 'centerY', 'number', '-1 is the middle of the picture'], ['Seen by others', 'vision', 'flag'], ['Write a log', 'log', 'flag']]]
  ];

  function make(tag, values = {}, ...children) {
    const element = Object.assign(document.createElement(tag), values);
    element.append(...children.filter(child => child !== null && child !== undefined && child !== false));
    return element;
  }
  const button = (textContent, onclick, title = '') => make('button', { type: 'button', textContent, onclick, title });

  // The value that all objects have, or null when they differ.
  function shared(objects, name) {
    const first = get(objects[0], name);
    return objects.every(object => String(get(object, name)) === String(first)) ? first : null;
  }

  function prepare(input, name, label) {
    input.setAttribute('aria-label', label);
    input.dataset.property = name;
    return input;
  }

  function textInput(objects, name, label, choices = []) {
    const value = shared(objects, name), input = prepare(make('input', { type: 'text', value: value ?? '', placeholder: value === null ? 'Different' : '', maxLength: 63, spellcheck: false, autocomplete: 'off' }), name, label);
    input.onchange = () => host.set(name, input.value.trim());
    if (!choices.length) return [input];
    const list = make('datalist', { id: `opkChoices${++lists}` }, ...choices.map(text => new Option(text, text)));
    input.setAttribute('list', list.id);
    return [input, list];
  }

  function numberInput(value, label, change, name = label) {
    const input = prepare(make('input', { type: 'number', step: 'any', value: value === null ? '' : Number(value.toFixed(3)), placeholder: value === null ? 'Different' : '' }), name, label);
    input.onchange = () => Number.isFinite(input.valueAsNumber) ? change(input.valueAsNumber) : host.rebuild();
    return input;
  }

  function choice(objects, name, label, names) {
    const value = shared(objects, name), select = prepare(make('select', {}, ...names.map((text, i) => new Option(text, i))), name, label);
    if (value === null || !names[value]) select.prepend(new Option(value === null ? 'Different' : `Unknown (${value})`, ''));
    select.value = value !== null && names[value] ? value : '';
    select.onchange = () => { if (select.value !== '') host.set(name, Number(select.value)); };
    return [select];
  }

  const tags = () => [...new Set(host.level().objects.map(object => get(object, 'tag')).filter(Boolean))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  function goButton(name) {
    const target = host.level().objects.find(object => get(object, 'tag').toUpperCase() === (name ?? '').toUpperCase());
    return name && target && button('Go to', () => host.select([target]), 'Select this object');
  }

  function control(objects, name, label, kind) {
    const value = shared(objects, name);
    if (kind === 'flag') {
      const input = prepare(make('input', { type: 'checkbox', checked: Boolean(value), indeterminate: value === null }), name, label);
      input.onchange = () => host.set(name, Number(input.checked));
      return [input];
    }
    if (kind === 'number') return [numberInput(value, label, number => host.set(name, number), name)];
    if (kind === 'vector') return ['x', 'y', 'z'].map((axis, i) => numberInput(objects.every(object => get(object, name)[i] === get(objects[0], name)[i]) ? get(objects[0], name)[i] : null, `${label} ${axis}`, number => host.edit(object => OPKFormat.change(object, { [name]: get(object, name).map((old, at) => at === i ? number : old) })), `${name}${i}`));
    if (kind === 'when') return choice(objects, name, label, OPKFormat.WHEN);
    if (kind === 'action') return choice(objects, name, label, OPKFormat.ACTIONS);
    if (kind === 'animation') return textInput(objects, name, label, OPKProgram.type(objects[0].type)?.animations.map(({ name }) => name) ?? []);
    if (kind === 'tag') return [...textInput(objects, name, label, tags()), goButton(value)];
    if (kind === 'event') {
      const goals = OPKFormat.targets(value ?? ''), known = new Map(host.level().objects.map(object => [get(object, 'tag').toUpperCase(), object])), found = goals.map(goal => known.get(goal.toUpperCase())).filter(Boolean);
      const problem = objects.length === 1 ? OPKCheck.eventProblems(objects[0], known)[0] : '', action = objects.every(({ kind }) => kind === 'trigger') ? shared(objects, 'action') : OPKFormat.GOTO, isGoTo = action === OPKFormat.GOTO;
      const info = problem || { 6: 'The name of any file in the folder "sounds"', 9: 'The name of any movie of the game, such as credits.smk' }[action] || (isGoTo && goals.length > 1 ? `A random one of ${goals[0]} to ${goals.at(-1)}` : '');
      return [...textInput(objects, name, label, tags()), found.length > 1 ? button('Select them', () => host.select(found)) : goButton(value), info && make('small', { className: problem ? 'missing' : 'about', textContent: info })];
    }
    return textInput(objects, name, label);
  }

  const row = (label, title, ...content) => make('div', { className: 'row', title }, make('span', { textContent: label }), make('div', { className: 'control wide' }, ...content));

  function group(title, rows) {
    const box = make('details', { open: opened.get(title) ?? false }, make('summary', { textContent: title }), ...rows);
    box.ontoggle = () => opened.set(title, box.open);
    return box;
  }

  function place(objects) {
    const at = index => {
      const values = objects.map(object => OPKFormat.placeOf(object)[index]);
      return values.every(value => Math.abs(value - values[0]) < 0.01) ? values[0] : null;
    };
    const move = index => number => host.edit(object => {
      const old = OPKFormat.placeOf(object);
      return OPKFormat.moveBy(object, index ? 0 : number - old[0], index ? number - old[1] : 0);
    });
    return group('Place', [row('Right, down', 'The place in the background picture. The game itself keeps the place from above, where 1 down is 0.83 there.', numberInput(at(0), 'Right', move(0)), numberInput(at(1), 'Down', move(1)))]);
  }

  // What the level itself has: its pictures, and the area that the EXE keeps the player in.
  function levelPanel() {
    const zone = OPKFormat.zoneOf(host.level()), area = OPKProgram.type(`CZONE${zone}`)?.area;
    const pictures = [['Background', `zone${zone}/z${zone}bg.pcx`], ['Ground map', `zone${zone}/z${zone}bt.pcx`], ['Map', `zone${zone}/map/map.pcx`]].map(([label, key]) => row(label, key, ...OPKPictures.find(key) ? host.pictureButtons(key) : [make('small', { className: 'missing', textContent: 'Not found' })]));
    const sides = area && ['left', 'right', 'top', 'bottom'].map(side => area[side] && row(`Area, ${side}`, 'The player cannot go further. This is saved in the EXE.', numberInput(area[side].value * (side === 'top' || side === 'bottom' ? OPKFormat.DEEP : 1), side, number => host.editProgram([{ at: { place: area[side].place }, number: number / (side === 'top' || side === 'bottom' ? OPKFormat.DEEP : 1) }]))));
    return group('The level', [...pictures, ...sides?.filter(Boolean) ?? []]);
  }

  function build(objects) {
    if (!host.level()) return [];
    if (!objects.length) return [make('p', { textContent: 'Select an object in the viewport or in the list.' }), levelPanel()];
    const [first] = objects, alike = objects.every(({ type }) => type === first.type), title = objects.length > 1 ? `${objects.length} objects. A change is made to all of them.` : `${OPKTypes.title(first.type)} (${first.type})`;
    const heading = make('p', { className: 'heading' }, make('strong', { textContent: title }), alike && OPKProgram.type(first.type) && first.kind !== 'zone' && button(first.kind === 'player' ? 'Model and animations' : 'Pictures and speed', () => host.openType(first.type), 'Opens what the EXE says about this type of object'));
    if (objects.every(({ kind }) => kind === 'zone')) return [heading, levelPanel()];
    const groups = GROUPS.flatMap(([name, rows]) => {
      const fitting = rows.filter(([, key]) => objects.every(object => has(object, key)));
      return fitting.length ? [group(name, fitting.map(([label, key, kind, about = '']) => row(label, about, ...control(objects, key, label, kind))))] : [];
    });
    return [heading, ...objects.every(OPKView.hasPlace) ? [place(objects)] : [], ...groups];
  }

  return { init: options => { host = options; }, build, make, button, numberInput };
})();
