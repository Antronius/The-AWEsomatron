// Finds likely mistakes in a level.
const LevelCheck = (() => {
  const none = value => !value || /^none$/i.test(value.trim());

  // Gives [{ object, text }]. "files" also lists the files and definitions that are not in the mod folder.
  function run({ objects, grid }, files = true) {
    const problems = [], points = new Set(), scripts = LevelWorld.scripts().map(({ name }) => name);
    for (const object of objects) {
      if (!object.name || object.type !== '3PAT') continue;
      const tag = object.name.toUpperCase();
      if (points.has(tag)) problems.push({ object, text: `There is more than one patrol point called ${object.name}.` });
      points.add(tag);
    }
    const players = objects.filter(object => /^AI_PLAYERCONTROL$/i.test(object.get('AI_STATE') ?? ''));
    if (players.length > 1) problems.push({ object: players[1], text: 'More than one character is controlled by the player.' });
    for (const object of objects) {
      const say = text => problems.push({ object, text }), file = object.get('FILE');
      if (files && !none(file) && !LevelWorld.find(file)) say(`The file ${file} is not in the mod folder.`);
      const next = object.get('NEXTPATROL'), patrols = object.type === '3PAT' || /PATROL/i.test(object.get('AI_STATE') ?? '');
      if (patrols && !none(next) && !points.has(next.trim().toUpperCase())) say(`The next patrol point ${next} is not in this level.`);
      for (const name of ['EVENT1', 'EVENT2', 'EVENT3', 'EVENT4', 'CALLSCRIPT', 'CLICKSCRIPT']) {
        const problem = LevelFields.eventProblem(object.get(name), scripts);
        if (problem) say(`${name}: ${problem}`);
      }
      for (const name of files ? ['DEF_FILE', 'BULLET', 'DEATHSPAWN', 'DROPITEM'] : []) {
        const def = object.get(name);
        if (!none(def) && /\.def$/i.test(def.trim()) && !LevelWorld.def(def)) say(`${name} uses ${def}, which is not in the DEF folder.`);
      }
      if (object.has('POSITION') && !LevelView.isScreen(object) && object.solid) {
        const [x, y] = LevelFormat.numbers(object.get('POSITION'), 3), at = LevelFormat.cellIndex(...LevelFormat.cellAt(x, y));
        if (at < 0) say('It is outside the area that can have walls.');
        else if (grid[at] && players.includes(object)) say('The player starts inside a wall.');
      }
    }
    return problems;
  }

  return { run };
})();
