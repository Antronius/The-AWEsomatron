const OMTSceneCombine = (() => {
  const $ = id => document.getElementById(id);
  let host = null, open = null, values = null, edited = false, refresh = () => {};

  function make(tag, props = {}, ...children) {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children);
    return node;
  }

  function field(title, value, set, options = {}) {
    const input = make('input', { type: 'text', value, spellcheck: false, ariaLabel: title, maxLength: OMTSceneProgram.NAME, placeholder: title });
    if (options.list !== null) input.setAttribute('list', options.list ?? 'combineItems');
    input.oninput = () => {
      set(input.value.trim());
      edited = true;
      refresh();
    };
    return input;
  }

  const known = () => OMTSceneWorld.list('thing', 'scn').filter(name => /^i/i.test(name));
  const itemNames = () => [...new Set([...OMTSceneProgram.originals().recipes.flatMap(recipe => [...OMTSceneProgram.pairsOf(recipe).flat(), recipe.result]), ...known()])].sort();

  function warningFor(recipe, index) {
    const wrong = OMTSceneProgram.problem(recipe);
    if (wrong) return wrong;
    if (!OMTSceneProgram.pairsOf(recipe).some(([a]) => a)) return '';
    const other = OMTSceneProgram.clash(values.recipes, index);
    if (other >= 0) return `Combination ${other + 1} uses the same items and comes first, so these items never make this one.`;
    const names = [...OMTSceneProgram.pairsOf(recipe).flat(), recipe.result].filter(Boolean), odd = names.find(name => !/^i/i.test(name));
    if (odd) return `"${odd}" does not start with an i. Conditions such as "Only show if" can then not check if the player has it.`;
    if (!itemNames().some(name => name.toLowerCase() === recipe.result.toLowerCase())) return `The mod folder has no models\\items\\${recipe.result}_model.grn. This is fine if the item is from the original game. Otherwise the game has no model to show.`;
    return '';
  }

  const sentence = recipe => OMTSceneProgram.pairsOf(recipe).filter(([a]) => a).map(([a, b]) => `${a} and ${b} become ${recipe.result}${recipe.title ? `, "${recipe.title}"` : ''}.`).join(' ') || 'This combination is off.';

  function show() {
    $('combineSave').disabled = !open?.handle || !edited;
    $('combineExport').disabled = $('combineReset').disabled = !open;
    $('combineAdd').disabled = !open || !CombineProgram.canAdd(open.bytes, 'scn') || values.recipes.filter(({ added }) => added).length >= CombineProgram.MOST;
    if (!open) return $('combineList').replaceChildren();
    $('combineItems').replaceChildren(...itemNames().map(name => new Option(name)));
    $('combineComments').replaceChildren(...OMTSceneText.list('comment').filter(id => /^h/i.test(id)).map(value => Object.assign(make('option'), { value, label: `${value} ${OMTSceneText.quote('comment', value, '', 60)}` })));
    const updates = [];
    const recipes = values.recipes.map((recipe, i) => {
      const edit = (title, value, set, options = {}) => field(title, value, set, options);
      const warning = make('small', { className: 'warning' }), speech = make('small', { className: 'speech' });
      const pair = items => [edit('First item', items[0], value => { items[0] = value; }), make('span', { textContent: '+' }), edit('Second item', items[1], value => { items[1] = value; }), make('span', { textContent: '=' })];
      updates.push(() => {
        warning.textContent = warningFor(recipe, i);
        speech.textContent = OMTSceneProgram.problem(recipe) ? '' : sentence(recipe);
      });
      const remove = make('button', { type: 'button', textContent: 'Remove', hidden: !recipe.added });
      remove.onclick = () => {
        values.recipes.splice(i, 1);
        edited = true;
        show();
      };
      return make('div', { className: 'entry' }, make('div', { className: 'recipeTitle' }, make('strong', { textContent: `Combination ${i + 1}${recipe.added ? ' (added)' : ''}` }), remove),
        make('div', { className: 'recipe' }, ...pair(recipe.items), edit('New item', recipe.result, value => { recipe.result = value; })),
        ...(recipe.other ? [make('div', { className: 'recipe' }, ...pair(recipe.other), make('span', { textContent: 'The same new item' }))] : []),
        make('div', { className: 'recipe name' }, make('span', { textContent: 'Name the player sees' }), edit('Name the player sees', recipe.title, value => { recipe.title = value; }, { list: null })), warning, speech);
    });
    const speech = make('small', { className: 'speech' }), warning = make('small', { className: 'warning' });
    updates.push(() => {
      const fits = /^h\w+$/i.test(values.wrong);
      warning.textContent = !fits ? 'The comment must start with an h, such as H000F.' : OMTSceneText.missing('comment', values.wrong) ? `The comments and help dialogue files have no "${values.wrong}".` : '';
      speech.textContent = fits ? OMTSceneText.quote('comment', values.wrong) : '';
    });
    $('combineList').replaceChildren(...recipes, make('div', { className: 'entry' }, make('strong', { textContent: 'When two items do not fit together' }),
      make('div', { className: 'recipe name' }, make('span', { textContent: 'Comment' }), field('Comment', values.wrong, value => { values.wrong = value; }, { list: 'combineComments' })), warning, speech));
    refresh = () => {
      updates.forEach(update => update());
      $('combineSave').disabled = !open.handle || !edited;
    };
    refresh();
  }

  function addRecipe() {
    values.recipes.push({ items: ['', ''], result: '', title: '', other: null, added: true });
    edited = true;
    show();
    // The last box is the comment for items that do not fit together.
    const entry = $('combineList').children[values.recipes.length - 1];
    entry.scrollIntoView({ block: 'nearest' });
    entry.querySelector('input').focus();
  }

  async function use(program) {
    open = program;
    values = structuredClone(program.values);
    edited = false;
    $('combineInfo').textContent = `${program.path}, SpongeBob SquarePants: Employee of the Month. ${program.handle ? '' : 'This file is outside the mod folder, so use Export to save it. '}The game has ${values.recipes.filter(({ added }) => !added).length} built-in combinations. Leave both items empty to turn one off. ${CombineProgram.canAdd(program.bytes, 'scn') ? 'You can also add new ones.' : 'No new ones can be added to this version of the EXE.'}`;
    show();
  }

  function fail(message) {
    open = null;
    edited = false;
    show();
    $('combineInfo').textContent = message;
  }

  async function load(item) {
    try {
      await use(await OMTSceneProgram.load(item));
      host.changed();
    } catch (error) {
      fail(`${item.path}: ${error.message}`);
    }
  }

  const canLeave = () => !edited || confirm('Discard the changes to the combinations?');

  async function start() {
    const programs = OMTSceneProgram.programs(), now = () => programs.findIndex(({ path }) => path === OMTSceneProgram.current()?.path);
    $('combineFile').replaceChildren(...programs.map(({ path }, i) => new Option(path, i)));
    $('combineFile').hidden = programs.length < 2;
    $('combineFile').onchange = () => {
      if (canLeave()) load(programs[Number($('combineFile').value)]);
      else $('combineFile').value = now();
    };
    if (programs.length) {
      const chosen = Math.max(0, now());
      $('combineFile').value = chosen;
      await load(programs[chosen]);
    } else fail('The item combinations are stored in the EXE of the game. No sb2.exe that the editor knows was found in the mod folder, so choose it here.');
    if (!$('combineDialog').open) $('combineDialog').showModal();
  }

  async function save() {
    $('combineSave').disabled = true;
    try {
      const message = await OMTSceneProgram.save(values);
      open = OMTSceneProgram.current();
      values = structuredClone(open.values);
      edited = false;
      show();
      $('combineInfo').textContent = message;
      host.changed();
    } catch (error) {
      refresh();
      alert(`Save failed: ${error.message}`);
    }
  }

  function exportFile() {
    try {
      host.download(OMTSceneProgram.write(open.bytes, values), open.path.split('/').pop());
      edited = false;
    } catch (error) {
      alert(error.message);
    }
  }

  function reset() {
    if (!confirm('Put back the original combinations of the game? The ones you added are removed too. Nothing is saved until you click Save.')) return;
    const { recipes, wrong } = OMTSceneProgram.originals();
    Object.assign(values, { recipes, wrong });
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
        const bytes = new Uint8Array(await chosen.arrayBuffer());
        await use({ bytes, path: chosen.name, handle: null, values: OMTSceneProgram.read(bytes) });
      } catch (error) {
        alert(error.message);
      }
    };
    $('combineClose').onclick = () => { if (canLeave()) $('combineDialog').close(); };
    $('combineDialog').addEventListener('cancel', event => { if (event.target === $('combineDialog') && !canLeave()) event.preventDefault(); });
  }

  return { init, open: start };
})();
