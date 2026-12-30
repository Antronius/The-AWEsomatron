const OMTSceneNavigator = (() => {
  const $ = id => document.getElementById(id);
  let host, references = [];
  function button(text, action) {
    const node = document.createElement('button');
    node.type = 'button';
    node.textContent = text;
    node.onclick = action;
    return node;
  }
  function matching() {
    const type = $('tagTypeFilter').value;
    return (host?.scene()?.elements ?? []).filter(element => !type || element.tag === type);
  }
  function sync() {
    if (!host) return;
    const scene = host.scene(), filter = $('tagTypeFilter'), type = filter.value, counts = new Map();
    for (const element of scene?.elements ?? []) counts.set(element.tag, (counts.get(element.tag) ?? 0) + 1);
    filter.replaceChildren(new Option('All tags', ''), ...Object.entries(OMTSceneFields.TYPES)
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
    const list = matching(), next = list[list.indexOf(host.selected()) + direction];
    if (next) host.select(next);
  }
  function showReferences() {
    const query = $('referenceFilter').value.toLowerCase(), found = references.filter(ref => ref.text.toLowerCase().includes(query));
    $('referenceList').replaceChildren(...found.slice(0, 300).map(({ text, element }) => {
      const row = document.createElement('div'), linked = host.linked(text);
      row.className = 'tools';
      row.append(button(text, () => { $('overviewDialog').close(); host.select(element); }));
      if (linked) row.append(button('Open scene', async () => {
        if (await host.open(linked)) $('overviewDialog').close();
      }));
      return row;
    }));
    $('referenceCount').textContent = (found.length > 300 ? 'Showing 300 of ' : '') + found.length + ' references.';
  }
  function overview() {
    const scene = host.scene();
    if (!scene) return;
    const counts = new Map();
    for (const element of scene.elements) counts.set(element.tag, (counts.get(element.tag) ?? 0) + 1);
    $('overviewInfo').textContent = OMTSceneFormat.GAMES[scene.game].name + ' · ' + scene.elements.length +
      ' tags · ' + counts.size + ' tag types' + (host.dirty() ? ' · Unsaved changes' : '');
    $('overviewTypes').replaceChildren(...[...counts].map(([tag, count]) => button(
      OMTSceneFields.TYPES[tag][0] + ' (' + count + ')', () => {
        $('tagTypeFilter').value = tag;
        $('overviewDialog').close();
        host.select(scene.elements.find(element => element.tag === tag));
      })));
    references = scene.elements.flatMap(element => [...new Set(OMTSceneScriptStrings(element))]
      .filter(text => /[\\/]|\.(scn|stoo|scn3|grn|gr2|omt|sb3|sb2|bik)\b/i.test(text))
      .map(text => ({ text, element })));
    $('referenceFilter').value = '';
    showReferences();
    $('overviewDialog').showModal();
  }
  function OMTSceneScriptStrings(element) {
    return OMTSceneScript.strings(element).map(text => text.trim()).filter(Boolean);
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
