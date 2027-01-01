// The row under the viewport that lines up the selected objects and makes a row of copies, for the scene, level and OPK editors.
const ArrangeTools = (() => {
  let host = null, box = null, kinds = [], ways = null;
  const middle = ([low, high]) => (low + high) / 2;

  // How far every place, as [low, high], must move. "low", "middle" and "high" use the outer sides of all of them, and "first" the place of the first one.
  function lineUp(places, how) {
    const low = Math.min(...places.map(place => place[0])), high = Math.max(...places.map(place => place[1]));
    return places.map(place => ({ low: low - place[0], middle: (low + high) / 2 - middle(place), high: high - place[1], first: middle(places[0]) - middle(place) })[how]);
  }

  // The same space between all of them. The first and the last one stay where they are.
  function spread(places) {
    const order = places.map((place, i) => i).sort((a, b) => middle(places[a]) - middle(places[b])), long = place => place[1] - place[0], first = places[order[0]], last = places[order.at(-1)], moves = places.map(() => 0);
    const gap = (last[1] - first[0] - places.reduce((sum, place) => sum + long(place), 0)) / (places.length - 1);
    let at = first[0];
    for (const i of order) {
      moves[i] = at - places[i][0];
      at += long(places[i]) + gap;
    }
    return moves;
  }

  const make = (tag, options, ...children) => {
    const element = Object.assign(document.createElement(tag), options);
    element.append(...children);
    return element;
  };

  // host.kinds gives the selected objects in lists of the same kind: { axes: [{ key, names: { low, middle, high, first, even } }], items: [{ item, places: { x: [low, high] } }] }.
  // host.move gets a list of [item, { x, y }]. host.ways gives what a copy can be moved in, as [{ key, name, step }], and host.repeat makes the copies.
  function init(element, options) {
    host = options;
    box = element;
    const how = make('select', { id: 'arrangeHow', ariaLabel: 'How to line up' }), line = make('button', { type: 'button', id: 'arrangeUse', textContent: 'Line up', onclick: arrange }), count = make('input', { type: 'number', id: 'repeatCount', min: 1, max: 100, value: 3 });
    box.replaceChildren(make('span', { id: 'arrangeLine' }, how, ' ', line), make('span', { id: 'repeatLine' }, make('label', {}, 'Copies ', count), make('span', { id: 'repeatWays' }), make('button', { type: 'button', id: 'repeatUse', textContent: 'Make a row', title: 'Makes copies of what is selected, each one moved further than the one before', onclick: repeat })));
    update();
  }

  function update() {
    if (!host) return;
    kinds = host.kinds().filter(({ items }) => items.length > 1);
    const how = box.querySelector('#arrangeHow'), before = how.value, choices = kinds.flatMap(({ axes, items }, at) => axes.flatMap(({ key, names }) => {
      const isPoint = items.every(({ places }) => places[key][0] === places[key][1]);
      return Object.entries(names).filter(([name]) => name === 'even' ? items.length > 2 : isPoint ? name === 'first' : name !== 'first').map(([name, text]) => new Option(text, `${at} ${key} ${name}`));
    }));
    how.replaceChildren(...choices);
    if (choices.some(({ value }) => value === before)) how.value = before;
    box.querySelector('#arrangeLine').hidden = !choices.length;
    const next = host.ways(), names = JSON.stringify(next);
    box.querySelector('#repeatLine').hidden = !next;
    if (next && names !== ways) box.querySelector('#repeatWays').replaceChildren(...next.map(({ key, name, step }) => {
      const input = make('input', { type: 'number', step: 'any', value: step, title: 'How far each copy is from the one before' });
      input.dataset.way = key;
      return make('label', {}, `${name} `, input);
    }));
    if (next) ways = names;
    box.hidden = !choices.length && !next;
  }

  function arrange() {
    const [at, key, how] = box.querySelector('#arrangeHow').value.split(' '), { items } = kinds[at], places = items.map(item => item.places[key]), moves = how === 'even' ? spread(places) : lineUp(places, how);
    const changes = items.map(({ item }, i) => [item, { [key]: moves[i] }]).filter(([, move]) => Math.abs(move[key]) > 1e-6);
    if (!changes.length) return host.status('They are already lined up.');
    host.move(changes);
    host.status(`Moved ${changes.length === 1 ? 'one of them' : changes.length}. Use Undo to put them back.`);
  }

  function repeat() {
    const count = Number(box.querySelector('#repeatCount').value), steps = Object.fromEntries([...box.querySelectorAll('[data-way]')].map(input => [input.dataset.way, Number(input.value) || 0]));
    if (!Number.isInteger(count) || count < 1 || count > 100) return host.status('Make 1 to 100 copies.');
    if (Object.values(steps).every(step => !step)) return host.status('The copies would all be in the same place. Type how far they should be from each other.');
    host.repeat(count, steps);
  }

  return { init, update, lineUp, spread };
})();
