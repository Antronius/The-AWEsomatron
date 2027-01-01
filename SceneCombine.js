const SceneCombine = (() => {
  const $ = id => document.getElementById(id);
  const BASE = 0x400000, MARK = 'AWECOMB1', OFF = '?', ANY = '.';
  const NAME = 31, SCRIPT = 255;
  const GAMES = {
    sb4: {
      title: 'The SpongeBob SquarePants Movie', first: 'brush', space: [0x4671c0, 0x468000],
      recipes: [
        { items: [[[0x4105a6, 0x46f990], [0x4105ce, 0x46f990]], [[0x4105bc, 0x46f988], [0x4105e0, 0x46f988]]], result: [0x4108c6, 0x46fa3c], script: [0x41098f, 0x46f9fc] },
        { items: [[[0x4105fb, 0x46f97c], [0x41061f, 0x46f97c]], [[0x41060d, 0x46f974], [0x410631, 0x46f974]]], result: [0x4108d1, 0x46fa30], script: [0x410998, 0x46f9ec] },
        { items: [[[0x41064c, 0x46f968], [0x410670, 0x46f968]], [[0x41065e, 0x46f960], [0x410682, 0x46f960]]], result: [0x4108dc, 0x46fa24], script: [0x4109a1, 0x46f9dc] },
        { items: [[[0x41069d, 0x46f958], [0x4106c1, 0x46f958]], [[0x4106af, 0x46f950], [0x4106d3, 0x46f950]]], extra: [[0x4106e5, 0x46f94c], [0x4106f7, 0x46f94c]], result: [0x4108e7, 0x46fa1c], script: [0x4109aa, 0x46f9c8] },
        { items: [[[0x410712, 0x46f944], [0x410736, 0x46f944]], [[0x410724, 0x46f93c], [0x410748, 0x46f93c]]], result: [0x4108f2, 0x46f928], script: [0x4109b3, 0x46f9b8] },
        { items: [[[0x410763, 0x46f944], [0x410787, 0x46f944]], [[0x410775, 0x46f934], [0x410799, 0x46f934]]], result: [0x4108fd, 0x46f920], script: [0x4109bc, 0x46f9a8] },
        { items: [[[0x4107b4, 0x46f928], [0x4107d8, 0x46f928]], [[0x4107c6, 0x46f934], [0x4107ea, 0x46f934]]], other: [[[0x410805, 0x46f920], [0x410829, 0x46f920]], [[0x410817, 0x46f93c], [0x41083b, 0x46f93c]]], result: [0x410908, 0x46fa10], script: [0x4109c5, 0x46f998] }
      ]
    },
    sb5: {
      title: 'Lights, Camera, Pants!', first: 'jellyJar', space: [0x4ad1a0, 0x4ae000],
      recipes: [
        { items: [[[0x425267, 0x4b0a78], [0x425291, 0x4b0a90]], [[0x42527c, 0x4b0a84], [0x4252a6, 0x4b0a9c]]], result: [0x4255c4, 0x4b0bb4], script: [0x425712, 0x4b0c04] },
        { items: [[[0x4252c4, 0x4b0aa8], [0x4252ee, 0x4b0ab4]], [[0x4252d9, 0x4b0aac], [0x425303, 0x4b0ab8]]], result: [0x4255d7, 0x4b0bc4], script: [0x42572b, 0x4b0c18] },
        { items: [[[0x425321, 0x4b0ac0], [0x42534b, 0x4b0ad4]], [[0x425336, 0x4b0acc], [0x425360, 0x4b0ae0]]], result: [0x4255ea, 0x4b0bd4], script: [0x425741, 0x4b0c2c] },
        { items: [[[0x42537e, 0x4b0ae8], [0x4253a8, 0x4b0af8]], [[0x425393, 0x4b0af0], [0x4253bd, 0x4b0b00]]], result: [0x4255fd, 0x4b0bdc], script: [0x425757, 0x4b0c40] },
        { items: [[[0x4253db, 0x4b0b08], [0x425405, 0x4b0b1c]], [[0x4253f0, 0x4b0b10], [0x42541a, 0x4b0b24]]], result: [0x425610, 0x4b0be4], script: [0x42576d, 0x4b0c54] },
        { items: [[[0x425438, 0x4b0b30], [0x425462, 0x4b0b4c]], [[0x42544d, 0x4b0b3c], [0x425477, 0x4b0b58]]], result: [0x425623, 0x4b0bec], script: [0x425783, 0x4b0c68] },
        { items: [[[0x425495, 0x4b0b68], [0x4254bf, 0x4b0b7c]], [[0x4254aa, 0x4b0b74], [0x4254d4, 0x4b0b88]]], other: [[[0x4254ef, 0x4b0b90], [0x425519, 0x4b0ba0]], [[0x425504, 0x4b0b98], [0x42552e, 0x4b0ba8]]], result: [0x425636, 0x4b0bf8], script: [0x425799, 0x4b0c7c] }
      ]
    },
    brt: {
      title: 'Bratz: Rock Angelz', first: 'brush', space: [0x477400, 0x478000],
      recipes: [
        { items: [[[0x41d016, 0x481d6c], [0x41d03e, 0x481d6c]], [[0x41d02c, 0x481d64], [0x41d050, 0x481d64]]], result: [0x41d336, 0x481e18], script: [0x41d3ff, 0x481dd8] },
        { items: [[[0x41d06b, 0x481d58], [0x41d08f, 0x481d58]], [[0x41d07d, 0x481d50], [0x41d0a1, 0x481d50]]], result: [0x41d341, 0x481e0c], script: [0x41d408, 0x481dc8] },
        { items: [[[0x41d0bc, 0x481d44], [0x41d0e0, 0x481d44]], [[0x41d0ce, 0x481d3c], [0x41d0f2, 0x481d3c]]], result: [0x41d34c, 0x481e00], script: [0x41d411, 0x481db8] },
        { items: [[[0x41d10d, 0x481d34], [0x41d131, 0x481d34]], [[0x41d11f, 0x481d2c], [0x41d143, 0x481d2c]]], extra: [[0x41d155, 0x481d28], [0x41d167, 0x481d28]], result: [0x41d357, 0x481df8], script: [0x41d41a, 0x481da4] },
        { items: [[[0x41d182, 0x481d20], [0x41d1a6, 0x481d20]], [[0x41d194, 0x481d18], [0x41d1b8, 0x481d18]]], result: [0x41d362, 0x481d04], script: [0x41d423, 0x481d94] },
        { items: [[[0x41d1d3, 0x481d20], [0x41d1f7, 0x481d20]], [[0x41d1e5, 0x481d10], [0x41d209, 0x481d10]]], result: [0x41d36d, 0x481cfc], script: [0x41d42c, 0x481d84] },
        { items: [[[0x41d224, 0x481d04], [0x41d248, 0x481d04]], [[0x41d236, 0x481d10], [0x41d25a, 0x481d10]]], other: [[[0x41d275, 0x481cfc], [0x41d299, 0x481cfc]], [[0x41d287, 0x481d18], [0x41d2ab, 0x481d18]]], result: [0x41d378, 0x481dec], script: [0x41d435, 0x481d74] }
      ]
    }
  };
  let host = null, open = null, edited = false;

  const at = address => address - BASE;
  const pointer = (bytes, address) => new DataView(bytes.buffer, bytes.byteOffset).getUint32(at(address), true);
  const usesOf = recipe => [...recipe.items, ...(recipe.other ?? []), ...(recipe.extra ? [recipe.extra] : []), [recipe.result], [recipe.script]].flat();

  function textAt(bytes, address) {
    const start = at(address), end = bytes.indexOf(0, start);
    if (start <= 0 || start >= bytes.length || end < 0 || end - start > SCRIPT) return null;
    return String.fromCharCode(...bytes.subarray(start, end));
  }

  function gameOf(bytes) {
    return Object.keys(GAMES).find(game => {
      const { recipes, first, space } = GAMES[game];
      if (bytes[0] !== 0x4d || bytes[1] !== 0x5a || bytes.length < at(space[1]) || textAt(bytes, recipes[0].items[0][0][1]) !== first) return false;
      return recipes.flatMap(usesOf).every(([place]) => [0x68, 0xbf].includes(bytes[at(place)]) && textAt(bytes, pointer(bytes, place + 1)) !== null);
    }) ?? null;
  }

  const shown = text => text === OFF || text === ANY ? '' : text;

  function read(bytes, original = false) {
    const game = gameOf(bytes);
    if (!game) throw new Error('This is not a version of sb4.exe, sb_lcp.exe or Bratz.exe that the editor knows.');
    const value = ([[place, first]]) => shown(textAt(bytes, original ? first : pointer(bytes, place + 1)));
    const added = original ? [] : CombineProgram.read(bytes).map(({ items, result, text }) => ({ items, other: null, extra: null, result, script: text, added: true }));
    return {
      game, recipes: [...GAMES[game].recipes.map(recipe => ({
        items: recipe.items.map(value), other: recipe.other?.map(value) ?? null, extra: recipe.extra ? value(recipe.extra) : null, result: value([recipe.result]), script: value([recipe.script])
      })), ...added]
    };
  }

  function problem(recipe) {
    const pairs = [recipe.items, ...(recipe.other ? [recipe.other] : [])];
    const names = [...pairs.flat(), recipe.result, recipe.extra ?? ''];
    if (names.some(name => name.length > NAME)) return `Item names can have up to ${NAME} characters.`;
    if (names.some(name => /[^\w-]/.test(name))) return 'Item names can only have letters, numbers, "-" and "_".';
    if (recipe.script.length > SCRIPT || /[^\x20-\x7e]/.test(recipe.script)) return `The script can have up to ${SCRIPT} characters, without special letters.`;
    if (recipe.added && !recipe.items.every(Boolean)) return 'Fill in both items, or remove the combination.';
    if (pairs.some(([a, b]) => Boolean(a) !== Boolean(b))) return 'Fill in both items, or leave both empty to turn the combination off.';
    if (pairs.some(([a]) => a) && !recipe.result) return 'Fill in the new item.';
    return '';
  }

  function write(source, recipes) {
    const bytes = source.slice(), view = new DataView(bytes.buffer), game = gameOf(bytes);
    if (!game) throw new Error('This is not a version of sb4.exe, sb_lcp.exe or Bratz.exe that the editor knows.');
    const wrong = recipes.findIndex(problem);
    if (wrong >= 0) throw new Error(`Combination ${wrong + 1}: ${problem(recipes[wrong])}`);
    const [low, high] = GAMES[game].space, room = bytes.subarray(at(low), at(high));
    if (room.some(byte => byte) && String.fromCharCode(...room.subarray(0, MARK.length)) !== MARK) throw new Error('Another change to this EXE already uses the space the editor needs.');
    room.fill(0);
    const placed = new Map();
    let next = low + MARK.length;
    const put = (uses, text) => uses.forEach(([place, first]) => {
      let target = textAt(source, first) === text ? first : placed.get(text);
      if (!target) {
        if (next + text.length + 1 > high) throw new Error('The scripts are too long to fit in the EXE.');
        target = next;
        placed.set(text, target);
        [...text].forEach((letter, i) => { bytes[at(target) + i] = letter.charCodeAt(0); });
        next += text.length + 1;
      }
      view.setUint32(at(place + 1), target, true);
    });
    GAMES[game].recipes.forEach((recipe, i) => {
      const values = recipes[i];
      recipe.items.forEach((uses, n) => put(uses, values.items[n] || OFF));
      recipe.other?.forEach((uses, n) => put(uses, values.other[n] || OFF));
      if (recipe.extra) put(recipe.extra, values.extra || ANY);
      put([recipe.result], values.result || OFF);
      put([recipe.script], values.script);
    });
    if (placed.size) [...MARK].forEach((letter, i) => { room[i] = letter.charCodeAt(0); });
    return CombineProgram.write(bytes, game, recipes.filter(({ added }) => added).map(({ items, result, script }) => ({ items, result, text: script })));
  }

  function summary(game) {
    const { recipes } = open?.game === game ? open : { recipes: null };
    return recipes?.filter(({ items }) => items[0]).map(({ items, result }) => `${items.join(' + ')} = ${result}`).join(', ') ?? '';
  }

  function itemNames() {
    const paths = [...SceneImages.list('model').filter(path => /(^|\\)items\\/i.test(path)), ...SceneWorld.inventoryItems(open.game)];
    return [...new Set(paths.map(path => path.split('\\').pop().replace(/(_model)?\.gr2$/i, '')))].sort();
  }

  function make(tag, props = {}, ...children) {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children);
    return node;
  }

  function field(title, value, set, options = {}) {
    const input = make('input', { type: 'text', value, spellcheck: false, ariaLabel: title, maxLength: options.size ?? NAME, placeholder: options.placeholder ?? title });
    if (!options.size) input.setAttribute('list', 'combineItems');
    input.oninput = () => {
      set(input.value.trim());
      edited = true;
      refresh();
    };
    return input;
  }

  function warningFor(recipe, index) {
    const wrong = problem(recipe);
    if (wrong) return wrong;
    if (!recipe.items[0] && !recipe.other?.[0]) return '';
    // The game looks whether the name is anywhere in the file name of the item, so "amp" is also true for "ampvac".
    const fits = pair => pair[0] && [pair, [pair[1], pair[0]]].some(names => names.every((name, n) => SceneWorld.contains(recipe.items[n], name)));
    const same = open.recipes.slice(0, index).findIndex(({ items, other, extra }) => (fits(items) && (!extra || recipe.items.some(name => SceneWorld.contains(name, extra)))) || (other && fits(other)));
    if (same >= 0) return `Combination ${same + 1} also fits these items and comes first, so this one never happens.`;
    const known = SceneWorld.inventoryItems(open.game);
    if (known.length && !known.some(file => SceneWorld.contains(file, recipe.result))) return `No inventory scene has an item called "${recipe.result}", and getting it can crash the game. Add it there as an inventory item first.`;
    return SceneScript.check('script', recipe.script, blankScene());
  }

  const blankScene = () => ({ game: open.game, source: `none.${open.game}`, elements: [] });
  let refresh = () => {};

  function show() {
    const list = $('combineList');
    $('combineSave').disabled = !open?.handle || !edited;
    $('combineExport').disabled = $('combineReset').disabled = !open;
    $('combineAdd').disabled = !open || !CombineProgram.canAdd(open.bytes, open.game) || open.recipes.filter(({ added }) => added).length >= CombineProgram.MOST;
    if (!open) return list.replaceChildren();
    $('combineItems').replaceChildren(...itemNames().map(name => new Option(name)));
    const updates = [];
    list.replaceChildren(...open.recipes.map((recipe, i) => {
      const edit = (title, value, set, options = {}) => field(title, value, set, options);
      const pair = items => [edit('First item', items[0], value => { items[0] = value; }), make('span', { textContent: '+' }), edit('Second item', items[1], value => { items[1] = value; })];
      const warning = make('small', { className: 'warning' }), speech = make('small', { className: 'speech' });
      const script = edit('Script afterwards', recipe.script, value => { recipe.script = value; }, { size: SCRIPT, placeholder: 'talk a gamegensb' });
      const remove = make('button', { type: 'button', textContent: 'Remove', hidden: !recipe.added });
      remove.onclick = () => {
        open.recipes.splice(i, 1);
        edited = true;
        show();
      };
      const add = make('button', { type: 'button', textContent: 'Add command' });
      add.onclick = async () => {
        const value = await SceneScript.open('script', recipe.script, { scene: blankScene(), scenes: host.sceneNames() });
        if (value === null) return;
        script.value = value.slice(0, SCRIPT);
        script.oninput();
      };
      updates.push(() => {
        warning.textContent = warningFor(recipe, i);
        speech.textContent = SceneScript.preview(recipe.script, blankScene());
      });
      return make('div', { className: 'entry' },
        make('div', { className: 'recipeTitle' }, make('strong', { textContent: `Combination ${i + 1}${recipe.added ? ' (added)' : ''}` }), remove),
        make('div', { className: 'recipe' }, ...pair(recipe.items), make('span', { textContent: '=' }), edit('New item', recipe.result, value => { recipe.result = value; })),
        ...(recipe.other ? [make('div', { className: 'recipe' }, ...pair(recipe.other), make('span', { textContent: '=' }), make('span', { textContent: 'The same new item' }))] : []),
        ...(recipe.extra === null ? [] : [make('div', { className: 'recipe extra' }, make('span', { textContent: 'One of the file names must also contain' }), edit('Extra word', recipe.extra, value => { recipe.extra = value; }, { placeholder: 'Nothing' }))]),
        make('div', { className: 'recipe script' }, make('span', { textContent: 'Script' }), script, add), warning, speech);
    }));
    refresh = () => {
      updates.forEach(update => update());
      $('combineSave').disabled = !open.handle || !edited;
    };
    refresh();
  }

  function addRecipe() {
    open.recipes.push({ items: ['', ''], other: null, extra: null, result: '', script: '', added: true });
    edited = true;
    show();
    const entry = $('combineList').lastElementChild;
    entry.scrollIntoView({ block: 'nearest' });
    entry.querySelector('input').focus();
  }

  async function use(bytes, path, handle) {
    const { game, recipes } = read(bytes);
    open = { bytes, path, handle, game, recipes };
    edited = false;
    $('combineInfo').textContent = `${path}, ${GAMES[game].title}. ${handle ? '' : 'This file is outside the mod folder, so use Export to save it. '}The game has ${GAMES[game].recipes.length} built-in combinations. Leave both items empty to turn one off. ${CombineProgram.canAdd(bytes, game) ? 'You can also add new ones.' : 'No new ones can be added to this version of the EXE.'}`;
    show();
  }

  async function load(item) {
    try {
      await use(await host.read(item.handle), item.path, item.handle);
    } catch (error) {
      open = null;
      edited = false;
      show();
      $('combineInfo').textContent = `${item.path}: ${error.message}`;
    }
  }

  const canLeave = () => !edited || confirm('Discard the changes to the combinations?');

  async function start() {
    const programs = [];
    for (const item of host.programs()) {
      const game = await host.read(item.handle).then(gameOf, () => null);
      if (game) programs.push({ ...item, game });
    }
    $('combineFile').replaceChildren(...programs.map(({ path }, i) => new Option(path, i)));
    $('combineFile').hidden = programs.length < 2;
    $('combineFile').onchange = () => {
      if (canLeave()) load(programs[Number($('combineFile').value)]);
      else $('combineFile').value = programs.findIndex(({ path }) => path === open?.path);
    };
    open = null;
    edited = false;
    const chosen = Math.max(0, programs.findIndex(({ game }) => game === host.scene()?.game));
    if (programs.length) {
      $('combineFile').value = chosen;
      await load(programs[chosen]);
    } else {
      show();
      $('combineInfo').textContent = 'The item combinations are stored in the EXE of the game. No sb4.exe, sb_lcp.exe or Bratz.exe was found in the mod folder, so choose it here.';
    }
    if (!$('combineDialog').open) $('combineDialog').showModal();
  }

  async function save() {
    try {
      const bytes = write(open.bytes, open.recipes), backup = `${open.path}.bak`;
      const fresh = await host.read(open.handle);
      if (fresh.length !== open.bytes.length || fresh.some((byte, i) => byte !== open.bytes[i])) throw new Error('The EXE was changed by something else. Close this window and open it again.');
      const made = await host.keepCopy(backup, open.bytes);
      await host.writeBytes(open.handle, bytes);
      const check = await host.read(open.handle);
      if (check.length !== bytes.length || check.some((byte, i) => byte !== bytes[i])) throw new Error(`The EXE was not written correctly. Restore it from ${backup}.`);
      open.bytes = bytes;
      edited = false;
      refresh();
      $('combineInfo').textContent = `Saved ${open.path}. ${made ? `The EXE from before the change is kept as ${backup}.` : `The first backup is still in ${backup}.`}`;
    } catch (error) {
      alert(`Save failed: ${error.message}`);
    }
  }

  function exportFile() {
    try {
      host.download(write(open.bytes, open.recipes), open.path.split('/').pop());
    } catch (error) {
      alert(error.message);
    }
  }

  function reset() {
    if (!confirm('Put back the original combinations of the game? The ones you added are removed too. Nothing is saved until you click Save.')) return;
    open.recipes = read(open.bytes, true).recipes;
    edited = true;
    show();
  }

  function init(options) {
    host = options;
    $('combineSave').onclick = save;
    $('combineExport').onclick = exportFile;
    $('combineReset').onclick = reset;
    $('combineAdd').onclick = addRecipe;
    $('combineOpen').onclick = () => { if (canLeave()) $('combineInput').click(); };
    $('combineInput').onchange = async () => {
      const [chosen] = $('combineInput').files;
      $('combineInput').value = '';
      if (!chosen) return;
      try {
        await use(new Uint8Array(await chosen.arrayBuffer()), chosen.name, null);
      } catch (error) {
        alert(error.message);
      }
    };
    $('combineClose').onclick = () => { if (canLeave()) $('combineDialog').close(); };
    $('combineDialog').addEventListener('cancel', event => { if (event.target === $('combineDialog') && !canLeave()) event.preventDefault(); });
  }

  return { init, open: start, read, write, gameOf, summary };
})();
