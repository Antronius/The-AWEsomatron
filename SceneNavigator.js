const SceneNavigator = (() => {
  const $ = id => document.getElementById(id);
  let host, references = [];
  const makeButton = (text, action) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = text;
    button.onclick = action;
    return button;
  };
  const matching = () => {
    const type = $('tagTypeFilter').value;
    return (host?.scene()?.elements ?? []).filter(element => !type || element.tag === type);
  };
  function sync() {
    if (!host) return;
    const scene = host.scene(), filter = $('tagTypeFilter'), type = filter.value;
    const counts = new Map();
    for (const element of scene?.elements ?? []) counts.set(element.tag, (counts.get(element.tag) ?? 0) + 1);
    filter.replaceChildren(new Option('All tags', ''), ...Object.entries(SceneFields.TYPES)
      .filter(([tag]) => counts.has(tag)).map(([tag, [name]]) => new Option(name + ' (' + counts.get(tag) + ')', tag)));
    if (counts.has(type)) filter.value = type;
    const list = matching(), index = list.indexOf(host.selected());
    $('tagPosition').textContent = (index < 0 ? 0 : index + 1) + ' / ' + list.length;
    $('tagPrevious').disabled = index <= 0;
    $('tagNext').disabled = !list.length || index === list.length - 1;
    $('tagTypeFilter').disabled = $('overview').disabled = !scene;
    $('reloadScene').disabled = !host.hasDiskFile();
  }
  function step(direction) {
    const list = matching(), index = list.indexOf(host.selected()), next = list[index + direction];
    if (next) host.select(next);
  }
  function showReferences() {
    const query = $('referenceFilter').value.toLowerCase(), found = references.filter(ref => ref.text.toLowerCase().includes(query));
    $('referenceList').replaceChildren(...found.slice(0, 300).map(({ text, element, target }) => {
      const row = document.createElement('div'), linked = target && host.linked(text);
      row.className = 'tools';
      row.append(makeButton(text, () => {
        $('overviewDialog').close();
        host.select(element);
      }));
      if (linked) row.append(makeButton('Open scene', async () => {
        if (await host.open(linked)) $('overviewDialog').close();
      }));
      return row;
    }));
    $('referenceCount').textContent = found.length > 300 ? 'Showing 300 of ' + found.length + ' references.' : found.length + ' references.';
  }
  function overview() {
    const scene = host.scene();
    if (!scene) return;
    const counts = new Map();
    for (const element of scene.elements) counts.set(element.tag, (counts.get(element.tag) ?? 0) + 1);
    $('overviewInfo').textContent = SceneFormat.GAMES[scene.game].name + ' · ' + scene.elements.length +
      ' tags · ' + counts.size + ' tag types' + (host.dirty() ? ' · Unsaved changes' : '');
    $('overviewTypes').replaceChildren(...[...counts].map(([tag, count]) => makeButton(
      SceneFields.TYPES[tag][0] + ' (' + count + ')', () => {
        $('tagTypeFilter').value = tag;
        const element = scene.elements.find(entry => entry.tag === tag);
        $('overviewDialog').close();
        host.select(element);
      })));
    references = [];
    for (const element of scene.elements) {
      const unique = new Set(SceneScript.strings(element).map(text => text.trim()).filter(Boolean));
      for (const text of unique) {
        if (!/[\\/]|\.(sb4|sb5|car|brt|omt|grn|gr2|bik|wav|sbv|png|jpg|tga|txt)\b/i.test(text)) continue;
        references.push({ text, element, target: /\.(sb4|sb5|car|brt)$/i.test(text) });
      }
    }
    $('referenceFilter').value = '';
    showReferences();
    $('overviewDialog').showModal();
  }
  function init(options) {
    host = options;
    $('tagTypeFilter').onchange = () => {
      const list = matching();
      if (list.length && !list.includes(host.selected())) host.select(list[0]);
      else sync();
    };
    $('tagPrevious').onclick = () => step(-1);
    $('tagNext').onclick = () => step(1);
    $('overview').onclick = overview;
    $('overviewClose').onclick = () => $('overviewDialog').close();
    $('referenceFilter').oninput = showReferences;
    sync();
  }
  return { init, sync, step };
})();
