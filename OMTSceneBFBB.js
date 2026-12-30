// SCN3 uses the same fixed-width fields and reversed tags as the other AWE scenes.
const OMTSceneBFBB = (() => {
  const T = (...keys) => keys.map(key => [key, 'text']);
  const F = (...keys) => keys.map(key => [key, 'f32']);
  const W = (...keys) => keys.map(key => [key, 's16']);
  const area = W('left', 'right', 'top', 'bottom');
  const prefix = [...T('name'), ...F('scale', 'x', 'y', 'z'), ...W('heading', 'pitch', 'roll', 'viewW', 'viewH'), ...F('distance', 'offsetY')];
  const simple = [...prefix, ...area];
  const variant = [...prefix, ...T('variant'), ...area, ...W('parameter')];
  const bot = [...prefix, ...W('hasShadow', 'shadowDistance'), ...F('shadowScale'), ...W('parameter1', 'parameter2'), ...area, ...T('variant')];
  const botExtra = [...bot, ...T('extra')];
  const edge = [...F('x', 'z'), ...T('event', 'condition', 'altEvent', 'description'), ...W('minX', 'maxX', 'minZ', 'maxZ')];
  const fields = {};
  const common = OMTSceneFormat.GAMES.stoo.fields;
  for (const [tag, length] of Object.entries({ CAMR: 24, LITE: 12, '2DOB': 21, ANIM: 29, CHAR: 31, SPOT: 23 })) {
    fields[tag] = common[tag].slice(0, length).map(([key, type]) => [key, type]);
  }
  fields.ANIM[27][0] = 'playFirst';
  fields.CHAR[25][0] = 'clothing';
  for (const tag of ['BOOT', 'PRUP', 'PROP', 'GADG', 'PART', 'GEAR', 'LKEY']) fields[tag] = simple;
  for (const tag of ['DGPL', 'KELP', 'BBPL', 'PLAY', 'LABP']) fields[tag] = variant;
  for (const tag of ['CBOT', 'BBOT', 'KBOT']) fields[tag] = bot;
  for (const tag of ['GBOT', 'LBOT']) fields[tag] = botExtra;
  fields.CREV = fields.ROPE = edge;
  fields.LADD = [...edge, ...W('gridX', 'gridY')];
  fields.FORM = [...T('name'), ...F('x', 'y', 'z'), ...W('heading', 'pitch', 'roll', 'viewW', 'viewH', 'parameter1', 'parameter2', 'parameter3'), ...F('speed')];
  const tags = Object.keys(fields).filter(tag => tag !== 'CAMR' && tag !== 'LITE');
  OMTSceneFormat.GAMES.scn3 = {
    name: 'SpongeBob SquarePants: Battle for Bikini Bottom (PC)', extension: 'scn3',
    half: 64, terrain: true, tags, fields
  };
  const objects = new Set(['BOOT', 'PRUP', 'PROP', 'GADG', 'PART', 'GEAR', 'LKEY', 'DGPL', 'KELP', 'BBPL', 'PLAY', 'LABP', 'CBOT', 'BBOT', 'KBOT', 'GBOT', 'LBOT', 'FORM']);
  const edges = new Set(['CREV', 'LADD', 'ROPE']);
  return { objects, edges, fields };
})();
