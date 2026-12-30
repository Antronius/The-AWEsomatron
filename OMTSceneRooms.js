const OMTSceneRooms = (() => {
  const NOSAVE = 'The player cannot save the game in this scene.';
  const song = scene => `If the player chose a song with "skip" in ${scene}, that song plays here instead.`;
  const NAMES = { c2l3s3: ['mack'], c2l5s3: ['spin', 'spin2', 'spin3', '253light1', '253light2', '253light3'], c2l5s4: ['254drip1', '254drip2', '254archa01', '254archa02', '254archb01', '254archb02'] };
  const ROOMS = {
    c1l3s6: [NOSAVE], c2l4s9: [NOSAVE], c4l2s4: [NOSAVE], c4l4s0: [NOSAVE],
    c1l4s7: ['Clicking in this scene plays the sound "squeeze".'],
    c1l5s5: [song('c1l5s7')], c1l5s6: [song('c1l5s7')], c1l5s7: ['A song chosen here with the action "skip" is remembered for c1l5s5, c1l5s6 and c1l5s7.'],
    c2l4s5: ['The inventory is hidden.', 'The character "plankton" uses the animation "comm1" instead of the usual ones.'],
    c3l2s3: ['A song chosen here with the action "skip" is remembered for c3l2s3, c3l2s4 and c3l2s5.'],
    c3l4s8: ['The game comes back here after a movie from the list of movies.'],
    c4l5s5: ['Things that are unlocked appear further to the right on the screen than in other scenes.'],
    c1l5s9: ['When there is no player character in the scene, the character "sb" says the comments.'],
    c2l3s3: ['Dialogue ADA also runs the script "smack".', 'If the player has got the item ifm1 or ikc2, the script "smack2" runs when the scene opens, but only once. It needs the character "mack".'],
    c2l4s0: ['The player looks around in a larger picture. The script "splank" runs once when the right place is found.'],
    c2l5s2: ['The player comes back here, at start point 2, after a wrong turn in the maze of c2l5s4. The comment h252d is said then.'],
    c2l5s3: ['The slot machine is built in. It chooses the route through the maze of c2l5s4 at random. It needs the animations "spin", "spin2" and "spin3" and the pictures "253light1", "253light2" and "253light3".'],
    c2l5s4: ['This is a maze with three turns. The script command "maze" with a number from 0 to 3 chooses a way. The correct way opens this scene again at start point 1, 2, 3 or 4, the third correct way goes to c2l5s5 at start point 1, and a wrong way goes to c2l5s2 at start point 2.', 'Built-in code shows and hides the pictures "254drip1", "254drip2", "254archa01", "254archa02", "254archb01" and "254archb02".'],
    c2l5s6: ['Dialogue ADA also gives the player the item imw1, the Magic Wand.'],
    c3l2s4: ['Dialogue AAA also runs the script "sstellawalk".', song('c3l2s3')],
    c3l2s5: ['A throwing game with a high score is built in. It uses the script "sthrow".', song('c3l2s3')],
    c3l4s0: ['The script "snelson" runs every time the scene opens.', 'The inventory is hidden.'],
    c4l2s2: ['Things named 1 to 9 are buttons here. Pointing at one shows "Press" and the number.'],
    c4l3s1: ['After the script "sgrow", and until the player has been in c4l3s3, the player character uses the animation "head". Otherwise it uses "head2".'],
    c4l3s2: ['After the script "sgrow", and until the player has been in c4l3s3, the player character uses the animation "head". Otherwise it uses "head2".'],
    c4l4s8: ['Dialogue ABA also runs the script "stransition2".', 'When there is no player character in the scene, the character "sbsit" says the comments.'],
    c4l4s9: ['The player looks around in a larger picture. The script "sbinoc" runs once when the right place is found.']
  };
  const OPENS = { '121CAA': 'chap102', '164CAA': 'chap103', '154ACA': 'chap104', '135ABA': 'chap105', '222BAA': 'chap202', '242ACA': 'chap203', '324BAA': 'chap302', '334BAA': 'chap303', '340DAA': 'chap304', '421BAA': 'chap402', '421ADA': 'chap403', '422AAA': 'chap404' };
  const ENTRANCES = { c2l5s4: 'The maze opens this scene again after every correct way.', c2l5s5: 'The maze of c2l5s4 leads here.', c2l5s2: 'A wrong way in the maze of c2l5s4 leads here.', c3l4s8: 'The game comes back here after a movie from the list of movies.' };

  const special = scene => Object.hasOwn(ROOMS, scene.toLowerCase());

  function about(scene) {
    const [, chapter, level, number] = scene.match(/^c(\d)l(\d)s(\d)$/i) ?? [];
    const opened = Object.entries(OPENS).filter(([id]) => id.slice(0, 3) === `${chapter}${level}${number}`);
    const [, first, point = '1'] = OMTSceneProgram.values().start.match(/^(.*?)(?:p(\d+))?$/i);
    return [...first.toLowerCase() === scene.toLowerCase() ? [`A new game starts here, at start point ${point}, after the opening movies. The Locations button can change this.`] : [], ...special(scene) ? ROOMS[scene.toLowerCase()] : [], ...opened.map(([id, picture]) => `After dialogue ${id.slice(3)} here, the picture "${picture}" blinks as a newly opened place.`)];
  }

  const needs = (scene, name) => Boolean(name) && (NAMES[scene.toLowerCase()] ?? []).includes(name.toLowerCase());
  const missing = (scene, names) => scene.toLowerCase() === 'c2l5s3' ? NAMES.c2l5s3.filter(name => !names.some(other => other.toLowerCase() === name)) : [];

  const same = (a, b) => a.toLowerCase() === b.toLowerCase();
  const entrance = scene => ENTRANCES[scene.toLowerCase()] ?? (/^c\dl1s1$/i.test(scene) ? 'A button in the top right corner of the inventory opens this scene at start point 1, from every scene of the chapter.' : '');

  function mixes(item) {
    const name = item.toLowerCase();
    const all = OMTSceneProgram.values().recipes.flatMap(recipe => OMTSceneProgram.pairsOf(recipe).map(pair => [...pair, recipe.result, recipe.title])).filter(([one]) => one);
    return !name ? [] : all.flatMap(([one, two, result, title]) => {
      if (same(name, one) || same(name, two)) return [`Combined with ${same(name, one) ? two : one} in the inventory, it becomes ${result}, "${title}".`];
      return same(name, result) ? [`The player can make it by combining ${one} and ${two} in the inventory.`] : [];
    });
  }

  return { entrance, about, mixes, needs, missing };
})();
