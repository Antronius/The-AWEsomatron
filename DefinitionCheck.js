// Finds likely mistakes in a definition.
const DefinitionCheck = (() => {
  const none = value => !value || /^none$/i.test(value.trim());
  const EVENTS = ['EVENT1', 'EVENT2', 'EVENT3', 'EVENT4', 'CALLSCRIPT', 'CLICKSCRIPT', 'CLICK', 'ROLLOVER', 'UNROLLOVER', 'DROP'];
  const DEFINITIONS = ['BULLET', 'DEATHSPAWN', 'DROPITEM', 'METER'], FILES = ['FILE', 'TRAIL', 'GLOW', 'TEXTURE', 'HITSOUND', 'CREATESOUND', 'SOUND'];

  // Gives [{ title, text, mark }]. The mark is a property to go to. "files" also lists what is not in the mod folder.
  function run(text, path, files) {
    const problems = DefinitionFormat.mistakes(text).map(({ line, text: words }) => ({ title: `Line ${line + 1}`, text: words, mark: DefinitionFormat.entries(text).find(entry => entry.line === line)?.name }));
    const object = DefinitionFormat.view(text), scripts = LevelWorld.scripts().map(({ name }) => name), say = (name, words) => problems.push({ title: name, text: words, mark: name });
    if (object.type && !DefinitionFormat.KINDS[object.type]) say('BASEID', `The game may not know the type ${object.type}.`);
    if (!DefinitionFormat.isDefinition(path)) problems.push({ title: path, text: 'The game only reads definitions that are in a folder inside the DEF folder.' });
    const same = LevelWorld.sameName(path);
    if (same.length) problems.push({ title: LevelWorld.baseName(path), text: `There is another definition with this name: ${same.map(item => item.path).join(', ')}. The game only uses one of them.` });
    for (const name of EVENTS) {
      const problem = LevelFields.eventProblem(object.get(name), scripts);
      if (problem) say(name, problem);
    }
    if (!files) return problems;
    for (const name of FILES) {
      const value = object.get(name);
      if (!none(value) && /\.\w+$/.test(value) && !LevelWorld.find(value)) say(name, `The file ${value} is not in the mod folder.`);
    }
    for (const name of DEFINITIONS) {
      const value = object.get(name);
      if (!none(value) && /\.def$/i.test(value) && !LevelWorld.def(value)) say(name, `The definition ${value} is not in the DEF folder.`);
    }
    return problems;
  }

  return { run };
})();
