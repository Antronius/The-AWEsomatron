// SCN3 uses the same fixed-width fields and reversed tags as the other AWE scenes.
// The order of the fields was read from the loaders in sb3.exe. Most tags share a layout with one of the older games.
const OMTSceneBFBB = (() => {
  const { GAMES, DEFAULTS, FLAT, BOXED, AREAS } = OMTSceneFormat;
  const { scn: { fields: older }, stoo: { fields: common } } = GAMES;
  const F = (...keys) => keys.map(key => [key, 'f32']);
  const W = (...keys) => keys.map(key => [key, 's16']);
  const area = W('left', 'right', 'top', 'bottom');

  const player = common.PCXX.slice(0, 18);
  const pickup = player.filter(([key]) => key !== 'clothing' && key !== 'minigame');
  const robot = common.NPCX.slice(0, 22), scripted = common.NPCX.slice(0, 23);
  const edge = common.SPOT.slice(0, 10);

  const fields = {};
  for (const [tag, length] of Object.entries({ CAMR: 24, LITE: 12, '2DOB': 21, ANIM: 29, CHAR: 31, SPOT: 23 })) {
    fields[tag] = common[tag].slice(0, length).map(([key, type]) => [key, type]);
  }
  fields.ANIM[27][0] = 'playFirst';
  fields.ITEM = older.ITEM;
  fields.TRIG = common.TRIG;
  const pickups = ['BOOT', 'PRUP', 'PROP', 'GADG', 'PART', 'GEAR', 'LKEY'], players = ['PLAY', 'BBPL', 'KELP', 'DGPL', 'LABP'], robots = ['CBOT', 'BBOT', 'KBOT', 'GBOT', 'LBOT'];
  for (const tag of pickups) fields[tag] = pickup;
  for (const tag of players) fields[tag] = player;
  for (const tag of robots) fields[tag] = ['GBOT', 'LBOT'].includes(tag) ? scripted : robot;
  fields.CREV = fields.ROPE = edge;
  fields.LADD = [...edge, ...W('index', 'color')];
  fields.FORM = [...common['2DOB'].slice(0, 5), ...area, ...W('moving', 'edge1', 'edge2'), ...F('speed')];

  GAMES.scn3 = {
    name: 'SpongeBob SquarePants: Battle for Bikini Bottom (PC)', extension: 'scn3',
    half: 64, terrain: true, tags: Object.keys(fields).filter(tag => tag !== 'CAMR' && tag !== 'LITE'), fields
  };

  const people = new Set([...players, ...robots]), edges = ['CREV', 'LADD', 'ROPE'];
  for (const tag of people) DEFAULTS[tag] = DEFAULTS.NPCX;
  for (const tag of pickups) DEFAULTS[tag] = DEFAULTS.PIEC;
  for (const tag of edges) DEFAULTS[tag] = DEFAULTS.SPOT;
  DEFAULTS.FORM = { x: 270, y: 190 };
  FLAT.push('FORM');
  BOXED.push(...people, ...pickups);
  AREAS.push(...edges);

  return { people, pickups: new Set(pickups), robots: new Set(robots), fields };
})();
