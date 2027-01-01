// Shows what is in the open level, and the files its objects use.
const LevelOverview = (() => {
  const $ = id => document.getElementById(id), LIMIT = 300;
  let host = null, references = [];

  const button = (text, action, title = '') => Object.assign(document.createElement('button'), { type: 'button', textContent: text, onclick: action, title });

  // Gives { text, kind, objects } for each file, definition and script the objects name.
  function collect(objects) {
    const found = new Map(), add = (kind, text, object) => {
      const key = `${kind} ${text.toLowerCase()}`;
      if (!found.has(key)) found.set(key, { kind, text, objects: [] });
      if (found.get(key).objects.at(-1) !== object) found.get(key).objects.push(object);
    };
    for (const object of objects) for (const [, value] of object.props) {
      const text = value.trim(), script = LevelFields.scriptOf(text);
      if (script) add('script', script, object);
      else if (/\S\.def$/i.test(text)) add('definition', text.split(/\s+/).pop(), object);
      else if (/\.gr2$/i.test(text)) add('model', text, object);
      else if (/\.(tga|jpg|png|dds|bmp)$/i.test(text)) add('picture', text, object);
      else if (/\.(wav|bik)$/i.test(text)) add('file', text, object);
    }
    return [...found.values()].sort((a, b) => a.kind.localeCompare(b.kind) || a.text.localeCompare(b.text));
  }

  function opener({ kind, text }) {
    const item = kind === 'script' ? LevelWorld.script(text) : kind === 'definition' ? LevelWorld.def(text) : LevelWorld.find(text);
    if (!item) return Object.assign(document.createElement('small'), { className: 'missing', textContent: 'Not found' });
    if (kind === 'picture') return button('Preview', () => LevelFiles.show(text));
    const page = { script: 'ScriptEditor', definition: 'DefinitionEditor', model: 'ModelEditor' }[kind];
    return page ? button('Open', () => window.open(`${page}.html${GameFolder.linkTo(item.path)}`), 'Opens it in its editor') : '';
  }

  function list() {
    const query = $('referenceFilter').value, found = references.filter(({ kind, text }) => GameFolder.matches(`${kind} ${text}`, query));
    $('referenceList').replaceChildren(...found.slice(0, LIMIT).map(reference => {
      const row = document.createElement('div'), { kind, text, objects } = reference;
      row.className = 'tools';
      row.append(button(`${kind[0].toUpperCase()}${kind.slice(1)}: ${text} (${objects.length})`, () => {
        $('overviewDialog').close();
        host.select(objects);
      }, 'Selects the objects that use it'), opener(reference));
      return row;
    }));
    $('referenceCount').textContent = found.length > LIMIT ? `Showing ${LIMIT} of ${found.length} references.` : `${found.length} references.`;
  }

  function open() {
    const { objects, grid } = host.level(), counts = new Map();
    for (const { type } of objects) counts.set(type, (counts.get(type) ?? 0) + 1);
    $('overviewInfo').textContent = `${objects.length} objects, ${counts.size} types, ${LevelWorld.scripts().filter(({ common }) => !common).length} scripts of its own, ${grid.reduce((sum, cell) => sum + (cell ? 1 : 0), 0)} squares of wall${host.dirty() ? '. Unsaved changes' : ''}`;
    $('overviewTypes').replaceChildren(...[...counts].sort((a, b) => b[1] - a[1]).map(([type, count]) => button(`${LevelFields.typeName({ type })} (${count})`, () => {
      $('overviewDialog').close();
      host.browse(type);
    })));
    references = collect(objects);
    $('referenceFilter').value = '';
    list();
    $('overviewDialog').showModal();
  }

  function init(options) {
    host = options;
    $('referenceFilter').oninput = list;
    $('overviewClose').onclick = () => $('overviewDialog').close();
  }

  return { init, open };
})();
