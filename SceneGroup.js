// The tags that are selected together with the open one, for the two scene editors. The open tag is always the first one.
const SceneGroup = (() => {
  // These change by the same amount in every tag, so the tags keep their places to each other.
  const PLACES = ['x', 'y', 'z', 'left', 'right', 'top', 'bottom'];
  let host = null, others = [], before = null;

  const all = () => {
    const current = host.selected(), elements = host.scene()?.elements ?? [];
    return current ? [current, ...others.filter(element => element !== current && elements.includes(element))] : [];
  };
  const isMany = () => all().length > 1;
  const simple = element => Object.fromEntries(Object.entries(element ?? {}).filter(([key, value]) => typeof value !== 'object' && !key.startsWith('$')));

  // Keeps the values of the open tag, to see later what was changed.
  const note = () => { before = { element: host.selected(), values: simple(host.selected()) }; };

  function set(elements) {
    others = elements;
    note();
  }

  // Undo puts copies of the elements in the scene. The same ones stay selected when no element was added or removed.
  function follow(from, to) {
    const places = others.map(element => from.indexOf(element));
    others = from.length === to.length ? places.filter(at => at >= 0).map(at => to[at]) : [];
  }

  // Changes the other selected tags of the same type in the same way as the open one.
  function spread() {
    const current = host.selected();
    if (before?.element === current && isMany()) {
      const now = simple(current), keys = Object.keys(now).filter(key => now[key] !== before.values[key]);
      for (const other of all().slice(1)) if (other.tag === current.tag) for (const key of keys) {
        if (!(key in other)) continue;
        other[key] = PLACES.includes(key) && typeof now[key] === 'number' && typeof before.values[key] === 'number' ? other[key] + now[key] - before.values[key] : now[key];
      }
    }
    note();
  }

  // Adds a tag to the selection or takes it out. Gives the new selection.
  function toggled(element) {
    const now = all();
    if (now.includes(element)) return now.length > 1 ? now.filter(other => other !== element) : now;
    return now.every(host.canJoin) ? [...now, element] : [element];
  }

  function hint() {
    const now = all(), same = now.filter(({ tag }) => tag === now[0]?.tag).length;
    if (now.length < 2) return null;
    const text = `${now.length} tags are selected. ${same < 2 ? 'What you change here only changes this one.' : `What you change here is also changed in ${same === 2 ? 'the other one' : `the ${same - 1} others`} of the same type, but not lists and scripts.`}`;
    return Object.assign(document.createElement('p'), { className: 'groupHint', textContent: text });
  }

  return { init: options => { host = options; }, all, isMany, set, note, follow, spread, toggled, hint };
})();
