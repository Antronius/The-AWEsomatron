// The window that shows what is different from the saved file or from another one, such as the original of the game. Used by the scene, level, OPK and script editors.
// The page gives "host" with { noun, isOpen, file, files, read, compare, status }. "read" makes something to compare with from bytes and a path, and "compare" gives a list of
// { kind, title, details, go, back }. "kind" is changed, new or gone. "back" takes back only this difference and may be missing.
const ChangesWindow = (() => {
  const KINDS = { changed: 'Changed', new: 'Only here', gone: 'Not here' }, MOST = 400, LONG = 90;
  let host = null, button = null, turn = 0;

  const short = text => text.length > LONG ? `${text.slice(0, LONG - 2)}...` : text;
  const quoted = value => value === undefined ? 'not there' : value === '' ? 'empty' : short(value);

  // What is different between two lists of values, as Maps of a name and a text.
  function differences(before, now) {
    return [...new Set([...before.keys(), ...now.keys()])].filter(name => before.get(name) !== now.get(name)).map(name => {
      const from = before.get(name), to = now.get(name);
      return (from?.length ?? 0) > LONG && (to?.length ?? 0) > LONG ? `${name}: changed` : `${name}: ${quoted(from)} → ${quoted(to)}`;
    });
  }

  // Finds which objects of two lists belong together. "describe" gives { type, name, values } of an object. Nothing in the files says it, so equal ones come first, then those
  // with the same name, and then those that have the most in common. Two with different names have to be nearly the same. Gives { pairs: [{ from, to, details }], gone, fresh, order }, where "order" has the objects
  // as they were before when they are in another order now.
  function match(before, now, describe) {
    const left = before.map((object, at) => ({ object, at, ...describe(object) })), right = now.map((object, at) => ({ object, at, ...describe(object) })), pairs = [], used = new Set();
    const join = keyOf => {
      const open = new Map();
      for (const item of left) {
        const key = used.has(item) ? null : keyOf(item);
        if (key === null) continue;
        if (!open.has(key)) open.set(key, []);
        open.get(key).push(item);
      }
      for (const item of right) {
        const key = used.has(item) ? null : keyOf(item), other = key === null ? null : open.get(key)?.shift();
        if (!other) continue;
        pairs.push([other, item]);
        used.add(other).add(item);
      }
    };
    join(({ type, values }) => JSON.stringify([type, ...values]));
    join(({ type, name }) => name ? `${type}|${name}` : null);
    const isOnly = ({ type }, list) => list.filter(item => item.type === type).length === 1;
    const rest = right.filter(item => !used.has(item)).flatMap(to => left.filter(from => !used.has(from) && from.type === to.type).map(from => {
      const names = [...new Set([...from.values.keys(), ...to.values.keys()])];
      return { from, to, same: names.filter(name => from.values.get(name) === to.values.get(name)).length / Math.max(1, names.length) };
    })).filter(({ from, to, same }) => same >= (from.name && to.name ? 0.9 : 0.4) || isOnly(from, left) && isOnly(to, right)).sort((a, b) => b.same - a.same || Math.abs(a.from.at - a.to.at) - Math.abs(b.from.at - b.to.at));
    for (const { from, to } of rest) if (!used.has(from) && !used.has(to)) {
      pairs.push([from, to]);
      used.add(from).add(to);
    }
    pairs.sort((a, b) => a[1].at - b[1].at);
    return {
      pairs: pairs.map(([from, to]) => ({ from: from.object, to: to.object, details: differences(from.values, to.values) })),
      gone: left.filter(item => !used.has(item)).map(({ object }) => object), fresh: right.filter(item => !used.has(item)).map(({ object }) => object),
      order: pairs.some(([from], i) => i && from.at < pairs[i - 1][0].at) ? [...pairs].sort((a, b) => a[0].at - b[0].at).map(([, to]) => to.object) : null
    };
  }

  // The difference in the order, as one that can be put back. "use" gets the list in the old order, where what is only in this one keeps its place.
  function orderOf(now, order, noun, use) {
    if (!order) return [];
    return [{ kind: 'changed', title: `The order of the ${noun}`, back: () => {
      const known = new Set(order);
      let next = 0;
      use(now.map(object => known.has(object) ? order[next++] : object));
    } }];
  }

  // Where an object that is gone was: behind the nearest one before it that is still there.
  function placeFor(object, before, now, pairs) {
    for (let at = before.indexOf(object) - 1; at >= 0; at--) {
      const pair = pairs.find(({ from }) => from === before[at]);
      if (pair) return now.indexOf(pair.to) + 1;
    }
    return 0;
  }

  const textOf = value => typeof value === 'number' ? String(Math.round(value * 1e4) / 1e4) : ArrayBuffer.isView(value) ? Array.from(value).join(' ') : value && typeof value === 'object' ? JSON.stringify(value, (key, part) => key.startsWith('$') ? undefined : ArrayBuffer.isView(part) ? Array.from(part) : typeof part === 'number' ? Math.round(part * 1e4) / 1e4 : part) : String(value);

  // "compare" for the two scene editors, whose tags are changed in place. The tag SCEN only has the path of the file. "page" has { scene, titleOf, nameOf, select, changed }.
  const forTags = ({ scene, titleOf, nameOf, select, changed }) => other => {
    const { elements } = scene(), tagsOf = list => list.filter(({ tag }) => tag !== 'SCEN'), before = tagsOf(other.elements);
    const { pairs, gone, fresh, order } = match(before, tagsOf(elements), element => ({ type: element.tag, name: nameOf(element), values: new Map(Object.entries(element).filter(([key]) => key !== 'tag' && !key.startsWith('$')).map(([key, value]) => [words(key), textOf(value)])) }));
    return [
      ...pairs.filter(({ details }) => details.length).map(({ from, to, details }) => ({ kind: 'changed', title: titleOf(to), details, go: () => select(to), back: () => {
        const element = structuredClone(from);
        elements[elements.indexOf(to)] = element;
        changed(element);
      } })),
      ...fresh.map(element => ({ kind: 'new', title: titleOf(element), go: () => select(element), ...element.tag === 'CAMR' ? {} : { back: () => {
        elements.splice(elements.indexOf(element), 1);
        changed(elements[0]);
      } } })),
      ...gone.map(element => ({ kind: 'gone', title: titleOf(element), back: () => {
        const copy = structuredClone(element);
        elements.splice(Math.max(placeFor(element, before, elements, pairs), elements.findIndex(({ tag }) => tag === 'SCEN') + 1), 0, copy);
        changed(copy);
      } })),
      ...orderOf(elements, order, 'tags', list => {
        elements.splice(0, elements.length, ...list);
        changed();
      })
    ];
  };

  // What "Paste settings" of the scene editors leaves as it is.
  const OWN = /^(tag|version|name|label|file|x|y|z|left|right|top|bottom|width|height|pitch|heading|roll|angle[XYZ]|points)$/;

  // Gives the tags the settings of "source" when they are of the same type. Gives how many were changed.
  function pasteSettings(source, tags) {
    const names = Object.entries(source).filter(([key, value]) => !OWN.test(key) && !key.startsWith('$') && typeof value !== 'object').map(([key]) => key), fits = tags.filter(({ tag }) => tag === source.tag);
    for (const element of fits) for (const key of names) if (key in element) {
      element[key] = source[key];
      if ('$' + key in element && '$' + key in source) element['$' + key] = structuredClone(source['$' + key]);
    }
    return fits.length;
  }

  // Which lines are different, as [{ at, before, now }], where "at" is the first line in the new text.
  function lines(before, now) {
    let start = 0, end = 0;
    while (start < before.length && start < now.length && before[start] === now[start]) start++;
    while (end < before.length - start && end < now.length - start && before.at(-1 - end) === now.at(-1 - end)) end++;
    const a = before.slice(start, before.length - end), b = now.slice(start, now.length - end);
    if (!a.length && !b.length) return [];
    if (a.length * b.length > 9e6) return [{ at: start, before: a, now: b }];
    const wide = b.length + 1, best = new Uint16Array((a.length + 1) * wide), out = [];
    for (let i = a.length - 1; i >= 0; i--) for (let k = b.length - 1; k >= 0; k--) best[i * wide + k] = a[i] === b[k] ? best[(i + 1) * wide + k + 1] + 1 : Math.max(best[(i + 1) * wide + k], best[i * wide + k + 1]);
    let part = null;
    for (let i = 0, k = 0; i < a.length || k < b.length;) {
      if (i < a.length && k < b.length && a[i] === b[k]) {
        part = null;
        i++;
        k++;
        continue;
      }
      if (!part) out.push(part = { at: start + k, before: [], now: [] });
      if (k >= b.length || i < a.length && best[(i + 1) * wide + k] >= best[i * wide + k + 1]) part.before.push(a[i++]);
      else part.now.push(b[k++]);
    }
    return out;
  }

  // A name from the program code as words, such as ambientSound.
  const words = name => name.replace(/([a-z])([A-Z0-9])/g, '$1 $2').toLowerCase().replace(/^./, letter => letter.toUpperCase());

  const readBytes = async handle => new Uint8Array(await (await handle.getFile()).arrayBuffer());

  function open() {
    if (!host.isOpen()) return;
    const dialog = document.createElement('dialog'), { noun } = host, file = host.file(), others = host.files().filter(({ path }) => path !== file?.path);
    dialog.className = 'changesDialog';
    dialog.setAttribute('aria-label', 'Changes');
    dialog.innerHTML = `<h1>Changes</h1>
      <div class="tools"><button type="button" name="saved">Compare with the saved ${noun}</button><button type="button" name="outside" title="Such as the original file of the game, when it is not in the mod folder">Compare with a file from somewhere else</button></div>
      <div class="tools"><input type="text" name="path" list="changesFiles" placeholder="Or another ${noun} in the mod folder" aria-label="Path of another ${noun}" spellcheck="false"><datalist id="changesFiles"></datalist><button type="button" name="other">Compare</button></div>
      <input type="file" hidden>
      <p class="changesNote" aria-live="polite"></p>
      <div class="changesList"></div>
      <div class="tools"><button type="button" name="close">Close</button></div>`;
    const find = name => dialog.querySelector(`[name="${name}"]`), note = text => { dialog.querySelector('.changesNote').textContent = text; }, list = dialog.querySelector('.changesList'), input = dialog.querySelector('input[type="file"]');
    let other = null, called = '';
    dialog.querySelector('datalist').append(...others.map(({ path }) => Object.assign(document.createElement('option'), { value: path })));

    function show() {
      const found = host.compare(other), top = list.scrollTop, count = found.length;
      note(`${count ? `${count} ${count === 1 ? 'difference' : 'differences'} from ${called}.` : `Nothing is different from ${called}.`}${count > MOST ? ` The first ${MOST} are shown.` : ''}`);
      list.replaceChildren(...found.slice(0, MOST).map(({ kind, title, details = [], go, back }) => {
        const box = document.createElement('div'), name = document.createElement(go ? 'button' : 'strong');
        box.className = `change ${kind}`;
        name.textContent = `${KINDS[kind]}: ${title}`;
        if (go) Object.assign(name, { type: 'button', onclick: () => { dialog.close(); go(); } });
        box.append(name);
        if (back) box.append(Object.assign(document.createElement('button'), { type: 'button', textContent: { changed: 'Put back', new: 'Remove', gone: 'Bring back' }[kind], onclick: () => {
          try {
            back();
            show();
          } catch (error) {
            note(error.message);
          }
        } }));
        if (details.length) box.append(Object.assign(document.createElement('small'), { textContent: [...details.slice(0, 12), ...details.length > 12 ? [`and ${details.length - 12} more`] : []].join('\n') }));
        return box;
      }));
      list.scrollTop = top;
    }

    async function compareWith(load, path, name) {
      const mine = ++turn;
      note('Comparing...');
      list.replaceChildren();
      try {
        const next = await host.read(await load(), path);
        if (mine !== turn) return;
        other = next;
        called = name;
        show();
      } catch (error) {
        if (mine === turn) note(`${path} could not be compared. ${error.message}`);
      }
    }

    const saved = () => compareWith(() => readBytes(file.handle), file.path, `the saved ${noun}`);
    find('saved').disabled = !file?.handle;
    find('saved').onclick = saved;
    find('other').onclick = () => {
      const wanted = find('path').value.trim().toLowerCase(), item = others.find(({ path }) => path.toLowerCase() === wanted) ?? others.find(({ path }) => wanted && GameFolder.matches(path, wanted));
      if (!item) return note(`No other ${noun} in the mod folder has this name.`);
      find('path').value = item.path;
      compareWith(() => readBytes(item.handle), item.path, item.path);
    };
    find('path').onkeydown = event => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      find('other').click();
    };
    find('outside').onclick = () => input.click();
    input.onchange = () => {
      const [source] = input.files;
      input.value = '';
      if (source) compareWith(async () => new Uint8Array(await source.arrayBuffer()), source.name, source.name);
    };
    find('close').onclick = () => dialog.close();
    dialog.addEventListener('close', () => {
      turn++;
      dialog.remove();
    }, { once: true });
    document.body.append(dialog);
    dialog.showModal();
    if (file?.handle) saved();
    else note(`This ${noun} is not saved yet, so choose another one to compare with.`);
  }

  function init(options) {
    host = options;
    button = document.getElementById('changes');
    button.onclick = open;
  }

  return { init, match, orderOf, placeFor, lines, words, forTags, pasteSettings, open, update: () => { button.disabled = !host.isOpen(); } };
})();
