const $ = id => document.getElementById(id);
const PARTS = {
  ModelOodle: () => ModelOodle, ModelGranny2: () => ModelGranny2, ModelTexture: () => ModelTexture, ModelMath: () => ModelMath, ModelGranny1: () => ModelGranny1, ModelImage: () => ModelImage, ModelFiles: () => ModelFiles,
  ModelFaces: () => ModelFaces, ModelScene: () => ModelScene, ModelBuild: () => ModelBuild, ModelGLB: () => ModelGLB, ModelFBX: () => ModelFBX, ModelView: () => ModelView, ModelGame: () => ModelGame, ModelVideo: () => ModelVideo,
  ModelPRO: () => ModelPRO
};
const VERSION = 56;

function checkParts() {
  const old = Object.entries(PARTS).filter(([, part]) => {
    try {
      return part().version !== VERSION;
    } catch {
      return true;
    }
  }).map(([name]) => `${name}.js`);
  if (Number(document.body.dataset.version) !== VERSION) old.unshift('ModelEditor.html');
  if (!old.length) return;
  const text = `These files are missing or from another version: ${old.join(', ')}. Copy all the files that start with Model from the same version into this folder, then reload the page.`;
  document.querySelectorAll('button, input, select').forEach(item => { item.disabled = true; });
  if ($('status')) $('status').textContent = text;
  alert(text);
  throw new Error(text);
}

checkParts();

const TYPES = /\.(gr2|grn|glb|fbx|pro)$/i;
const IMAGES = /\.(png|jpe?g|bmp|tga)$/i;
const GAMES = {
  gr2: [['new', 'The SpongeBob SquarePants Movie, Lights, Camera, Pants!, Cars and Bratz (GR2)'], ['scooby', 'Scooby-Doo (GR2 with an OMT for the textures)']],
  grn: [['sb2', 'SpongeBob SquarePants: Employee of the Month (GRN with an OMT for the textures)']],
  pro: [['opk', 'SpongeBob SquarePants: Operation Krabby Patty (PRO with BMP textures)']]
};

let files = [];
let images = [];
let movers = new Set();
let folder = null;
let selected = -1;
let file = null;
let opening = null;
let stage = null;
let view = null;
let moving = null;
let extra = null;
let worn = [];
let costume = null;
let mood = null;
let moodFrame = 0;
let passed = 0;
let playing = false;
let before = 0;
let frame = 0;
let turn = 0;
let busy = false;
let sharing = null;
let making = null;
let blinks = null;
let winks = null;
let idling = 0;
let idleBefore = 0;
let circling = 0;
let swapping = null;
let programs = [];
let krabbyMoves = null;
let marked = null;
let filming = null;
let batching = null;
const cache = new Map();
let sharedTextureIndex = null;
const sharedCanvases = new Map();

const status = message => { $('status').textContent = message; };
const make = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter(Boolean));
  return node;
};
const extensionOf = name => name.split('.').pop().toLowerCase();
const stemOf = name => name.split(/[\\/]/).pop().replace(/\.[^.]+$/, '');
const folderOf = path => path.slice(0, path.lastIndexOf('/') + 1);
const count = (number, one, many = `${one}s`) => `${number.toLocaleString('en-GB')} ${number === 1 ? one : many}`;
const MODEL_NAME = /_(model[^_]*|(feet|hair|lower|upper)\d+)$/i;
const familyOf = name => stemOf(name).toLowerCase().replace(MODEL_NAME, '');
const isModelName = name => MODEL_NAME.test(stemOf(name));
const fileAt = path => files.find(item => item.path === path);
const isGranny = item => /\.(gr2|grn)$/i.test(item.name);
const isKrabby = item => /\.pro$/i.test(item.name);

const REASONS = {
  NotFoundError: 'It is no longer in the mod folder. Click Refresh.', NotAllowedError: 'The browser is not allowed to use the mod folder. Reload the page and allow it.', NoModificationAllowedError: 'Another program is using the file, or it cannot be changed.',
  NotReadableError: 'The file cannot be opened. Another program may be using it.', QuotaExceededError: 'There is not enough space on the disk.', InvalidStateError: 'The file was changed by another program. Click Refresh and try again.'
};
const explain = error => REASONS[error.name] ?? (error.constructor === Error ? error.message : `Something unexpected went wrong (${error.message})`);

async function bytesOf(item) {
  return new Uint8Array(await (item.data ?? await item.handle.getFile()).arrayBuffer());
}

// Packed texts are a number of lines, each with its length and every byte changed with 0x30.
async function textOf(item) {
  const bytes = await bytesOf(item), view = new DataView(bytes.buffer), latin = new TextDecoder('windows-1252');
  if (/\.txt$/i.test(item.name)) return latin.decode(bytes);
  let text = '';
  for (let i = 0, at = 2; i < view.getUint16(0, true); i++) {
    const size = view.getUint16(at, true);
    text += latin.decode(bytes.slice(at + 2, at + 2 + size).map(byte => byte ^ 0x30));
    at += 2 + size;
  }
  return text;
}

function beside(item, name) {
  const wanted = name.toLowerCase(), near = [...(opening ?? file)?.extras ?? [], ...images].filter(other => other.name.toLowerCase() === wanted);
  return near.find(other => folderOf(other.path) === folderOf(item.path)) ?? near[0] ?? null;
}

async function indexSharedTextures() {
  const index = new Map(), candidates = images.filter(item => /\.omt$/i.test(item.name));
  async function add(item) {
    try {
      const source = await item.handle.getFile(), header = new Uint8Array(await source.slice(0, 8).arrayBuffer());
      const head = new DataView(header.buffer);
      if (header.length !== 8 || String.fromCharCode(...header.slice(0, 4)) !== '0MF2') return;
      const offset = head.getUint32(4);
      if (offset >= source.size) return;
      const bytes = new Uint8Array(await source.slice(offset).arrayBuffer()), view = new DataView(bytes.buffer);
      let at = 0;
      const next = () => { const value = view.getUint32(at); at += 4; return value; };
      const groups = next(), names = new Set();
      for (let i = 0; i < groups; i++) {
        const type = String.fromCharCode(...bytes.subarray(at, at += 4)), count = next();
        for (let j = 0; j < count; j++) {
          next(); next(); next();
          const length = bytes[at++], name = String.fromCharCode(...bytes.subarray(at, at += length));
          if (type === 'Canv' || type === '3DMa') names.add(ModelImage.stem(name).toLowerCase());
        }
      }
      for (const name of names) {
        if (!index.has(name)) index.set(name, []);
        index.get(name).push(item);
      }
    } catch { /* An unreadable OMT should not block other textures. */ }
  }
  for (let i = 0; i < candidates.length; i += 12) await Promise.all(candidates.slice(i, i + 12).map(add));
  return index;
}

async function sharedTexture(title, item) {
  sharedTextureIndex ??= indexSharedTextures();
  const index = await sharedTextureIndex, parent = folderOf(item.path);
  const choices = [...index.get(title) ?? []].sort((a, b) => {
    const distance = other => {
      const parts = folderOf(other.path).split('/'), here = parent.split('/');
      let n = 0;
      while (n < parts.length && parts[n].toLowerCase() === here[n]?.toLowerCase()) n++;
      return n;
    };
    return distance(b) - distance(a) || a.path.localeCompare(b.path);
  });
  for (const candidate of choices) {
    try {
      if (!sharedCanvases.has(candidate.path)) {
        sharedCanvases.set(candidate.path, bytesOf(candidate).then(bytes => ModelImage.readOMT(bytes)));
      }
      const groups = await sharedCanvases.get(candidate.path);
      const linked = ModelImage.texturesOf(groups).find(entry => ModelImage.stem(entry.name).toLowerCase() === title);
      const canvas = linked?.canvas ?? groups.find(group => group.type === 'Canv')?.entries.find(entry => ModelImage.stem(entry.name).toLowerCase() === title);
      if (canvas) {
        const material = ModelImage.materialsOf(groups).find(entry => ModelImage.stem(entry.name).toLowerCase() === title);
        return { ...ModelImage.readCanvas(canvas.data), omt: candidate, omtMaterial: material };
      }
    } catch { sharedCanvases.delete(candidate.path); }
  }
  return null;
}

async function findTextures(model, item) {
  const near = beside(item, `${stemOf(item.name)}.omt`), first = model.kind === 'grn', omt = first || near && folderOf(near.path) === folderOf(item.path) ? near : null;
  let known = [], plain = [], materials = [];
  if (omt) {
    try {
      const groups = ModelImage.readOMT(await bytesOf(omt)), used = new Set(model.textures.map(texture => ModelImage.stem(texture.name).toLowerCase()));
      known = ModelImage.texturesOf(groups);
      model.omt = omt;
      model.pictures = [...known];
      model.looks = known.filter(({ name }) => !used.has(name.toLowerCase()));
      const missed = ModelGame.missedBlinks(known);
      if (missed.length) model.notes.push(`${missed.map(name => `"${name}"`).join(' and ')} looks like a picture for blinking, but the game asks for one called "blink", with small letters. This character may not blink in the game.`);
      for (const canvas of groups.find(group => group.type === 'Canv')?.entries ?? []) {
        if (!known.some(entry => ModelImage.stem(entry.name).toLowerCase() === ModelImage.stem(canvas.name).toLowerCase())) {
          known.push({ name: canvas.name, canvas });
        }
      }
      materials = ModelImage.materialsOf(groups);
      plain = ModelImage.plainOf(groups).map(name => name.toLowerCase());
    } catch (error) {
      model.notes.push(`${omt.name}: ${explain(error)}`);
    }
  }
  for (const texture of model.textures) {
    const title = ModelImage.stem(texture.name).toLowerCase(), found = known.find(({ name }) => name === ModelImage.stem(texture.name)) ?? known.find(({ name }) => name.toLowerCase() === title);
    try {
      // The games with OMT files show those pictures, also when the model has its own.
      if (found) {
        const { width, height, data } = ModelImage.readCanvas(found.canvas.data);
        Object.assign(texture, { width, height, read: () => data, omt });
      } else if (!found && (first || !texture.read)) {
        const shared = await sharedTexture(title, item);
        if (shared) {
          const { width, height, data, omt: source, omtMaterial } = shared;
          Object.assign(texture, { width, height, read: () => data, omt: source, omtMaterial });
          continue;
        }
        if (first && omt && known.length && texture.read) {
          model.notes.push(`The picture "${title}" was not found in the OMT files. The model's copy is shown.`);
          continue;
        }
        const picture = ['png', 'tga', 'bmp', 'jpg'].map(type => beside(item, `${title}.${type}`)).find(Boolean);
        if (picture) {
          const { width, height, data } = await ModelImage.decode(await bytesOf(picture));
          Object.assign(texture, { width, height, read: () => data });
        }
      }
    } catch (error) {
      model.notes.push(`${texture.name}: ${explain(error)}`);
    }
    if (!texture.read && plain.includes(title)) model.notes.push(`"${ModelImage.stem(texture.name)}" is in ${omt.name}, but without a picture. Those parts are shown in one plain colour.`);
    else if (!texture.read) model.notes.push(first ? `The picture "${ModelImage.stem(texture.name)}" is missing. This game keeps it in ${stemOf(item.name)}.omt, next to the model.` : `The picture "${texture.name}" could not be found.`);
  }
  const normal = name => ModelImage.stem(name ?? '').toLowerCase();
  const textureUsers = new Map();
  for (const material of model.materials) textureUsers.set(material.texture, (textureUsers.get(material.texture) ?? 0) + 1);
  for (const material of model.materials) {
    const texture = model.textures[material.texture];
    // A picture can be shared by surfaces with different transparency settings.
    // Only use a picture-name match for an unambiguous material in the companion OMT.
    const named = material.name && materials.find(item => normal(item.name) === normal(material.name));
    const byPicture = texture && textureUsers.get(material.texture) === 1 && texture.omt === omt &&
      materials.find(item => normal(item.name) === normal(texture.name));
    const entry = named || byPicture;
    if (!entry || !entry.transparency) continue;
    material.colour = [...(material.colour ?? [1, 1, 1, 1])];
    material.colour[3] = 1 - entry.transparency;
    material.alphaMode = 'BLEND';
    material.alphaSource = 'OMT material';
  }
}

// The animations of the models of Operation Krabby Patty are only in its program: which frames, how fast and what they are called.
async function movesOf(name) {
  krabbyMoves ??= (async () => {
    const found = new Map();
    for (const item of programs) {
      try {
        const bytes = await bytesOf(item);
        if (!OPKProgram.isKnown(bytes)) continue;
        for (const { model, moves } of OPKProgram.read(bytes).types.values()) if (model && !found.has(stemOf(model.file).toLowerCase())) found.set(stemOf(model.file).toLowerCase(), moves.map(({ name: title, first, last, step }) => ({ name: title, first: first.value, last: last.value, step: step.value })));
      } catch {
        continue;
      }
    }
    return found;
  })();
  const all = await krabbyMoves, title = stemOf(name).toLowerCase();
  // The shadow of a model is a model with an s after the name, and with the same animations. "robokras" has it in place of the last letter.
  return all.get(title) ?? (title.endsWith('s') ? [...all].find(([main]) => main === title.slice(0, -1) || title.length > 6 && main.slice(0, -1) === title.slice(0, -1))?.[1] : null) ?? [];
}

// The pictures are in "Textures", next to the folder "Pros" of the models.
async function findKrabbyTextures(model, item) {
  const shared = path => {
    const own = folderOf(item.path).toLowerCase().split('/'), other = folderOf(path).toLowerCase().split('/');
    return own.findIndex((part, i) => part !== other[i]);
  };
  for (const texture of model.textures) {
    const wanted = texture.name.toLowerCase(), near = [...(opening ?? file)?.extras ?? [], ...images].filter(other => other.name.toLowerCase() === wanted).sort((a, b) => shared(b.path) - shared(a.path))[0];
    try {
      if (!near) throw new Error('The picture could not be found.');
      const { width, height, data } = await ModelImage.decode(await bytesOf(near));
      Object.assign(texture, { width, height, read: () => data, source: near });
    } catch (error) {
      model.notes.push(`${texture.name}: ${explain(error)}`);
    }
  }
}

async function readModel(item) {
  try {
    return await parseModel(item);
  } catch (error) {
    if (error.constructor === Error || error instanceof DOMException) throw error;
    throw new Error(`This file is damaged, or it is stored in a way that cannot be read (${error.message}).`);
  }
}

async function parseModel(item) {
  const source = item.data ?? await item.handle.getFile(), stamp = `${source.size} ${source.lastModified}`, known = cache.get(item);
  if (known?.stamp === stamp) return known.model;
  const bytes = new Uint8Array(await source.arrayBuffer()), name = stemOf(item.name);
  let model;
  if (bytes.length < 28) throw new Error('This file is empty or damaged.');
  if (ModelGranny2.isGranny2(bytes)) {
    const parsed = ModelGranny2.read(bytes), sources = (parsed.root.Models ?? []).filter(Boolean), variants = [], main = ModelFiles.mainModel(sources);
    model = ModelFiles.fromGranny2(parsed, name, main);
    if (sources.length > 1) {
      sources.forEach((source, i) => variants.push({ name: source.Name || `Model ${i + 1}`, bare: !source.MeshBindings?.length, model: i === main ? model : null }));
      variants.forEach((variant, index) => {
        variant.get = () => variant.model ??= ModelFiles.fromGranny2(parsed, name, index);
      });
      variants.push({ name: 'View all models', all: true, model: null });
      model.variants = variants;
      model.variantIndex = main;
    }
  }
  else if (ModelGranny1.isGranny1(bytes)) model = ModelFiles.fromGranny1(ModelGranny1.read(bytes), name);
  else if (ModelPRO.isPRO(bytes)) model = ModelPRO.toModel(ModelPRO.read(bytes), name, await movesOf(name));
  else if (ModelGLB.isGLB(bytes)) model = ModelScene.toModel(await ModelGLB.read(bytes), name);
  else if (ModelFBX.isFBX(bytes)) model = ModelScene.toModel(await ModelFBX.read(bytes, async title => {
    const picture = beside(item, title);
    return picture && bytesOf(picture);
  }), name);
  else if (/\.gltf$/i.test(item.name)) throw new Error('This is a glTF file with its parts in separate files. Export it as GLB instead (in Blender: Format, glTF Binary).');
  else throw new Error('This is not a GR2, GRN, GLB, FBX or PRO file, or this kind of file is not supported.');
  if (isGranny(item)) await findTextures(model, item);
  else if (model.kind === 'pro') await findKrabbyTextures(model, item);
  cache.set(item, { stamp, model });
  return model;
}

const hasShape = model => model.bones.length > 0 || model.meshes.length > 0;

function modelsFor(item) {
  const title = stemOf(item.name).toLowerCase(), list = files.filter(other => other !== item && isGranny(other) && isModelName(other.name));
  const score = other => {
    const family = familyOf(other.name), near = folderOf(other.path) === folderOf(item.path) ? 1000 : 0;
    return title === family || title.startsWith(`${family}_`) ? near + family.length + 1 : 0;
  };
  return list.map(other => ({ other, score: score(other) })).sort((a, b) => b.score - a.score || a.other.path.localeCompare(b.other.path));
}

function animationFilesOf(item) {
  const home = folderOf(item.path).match(/^(.*\/)clothing\/$/i)?.[1], wearer = home && files.find(other => isGranny(other) && folderOf(other.path) === home && isModelName(other.name) && !isCostume(other));
  if (wearer) return animationFilesOf(wearer);
  const family = isModelName(item.name) ? familyOf(item.name) : stemOf(item.name).toLowerCase().split('_')[0], type = extensionOf(item.name), near = files.filter(other => other !== item && isGranny(other) && extensionOf(other.name) === type && folderOf(other.path) === folderOf(item.path) && !isModelName(other.name));
  const bases = near.length ? files.filter(other => isModelName(other.name) && folderOf(other.path) === folderOf(item.path)).map(other => familyOf(other.name)) : [];
  const own = near.filter(other => {
    const title = stemOf(other.name).toLowerCase(), best = bases.filter(base => title.startsWith(`${base}_`)).sort((a, b) => b.length - a.length)[0];
    return title.startsWith(`${family}_`) && (!best || best === family);
  });
  return { own, others: near.filter(other => !own.includes(other)) };
}

function showAnimations() {
  const group = (label, options) => options.length ? make('optgroup', { label }, ...options) : null, option = (textContent, value) => make('option', { textContent, value });
  const { own, others } = stage && file.inside && isGranny(stage.item) ? animationFilesOf(stage.item) : { own: [], others: [] }, place = item => `file ${item.path}`;
  for (const [id, none, used] of [['animation', 'No animation', moving], ['together', 'Nothing else', extra]]) {
    const before = $(id).value;
    $(id).replaceChildren(...[
      option(none, ''), stage && group('In this file', file.model.animations.map((animation, i) => option(animation.name, `own ${i}`))),
      group('Animations of this model', own.filter(item => item !== file.item).map(item => option(item.name, place(item)))), group('Other files in this folder', others.filter(item => item !== file.item).map(item => option(item.name, place(item))))
    ].filter(Boolean));
    $(id).value = used ? before : '';
  }
}

const isHeld = item => /(^|\/)items\//i.test(item.path);
const isCostume = item => /(^|\/)clothing\//i.test(item.path) || /[^_]b_model[^_]*\.gr2$/i.test(item.name) && !/^sb_model/i.test(item.name) && !movers.has(folderOf(item.path) + familyOf(item.name));
const hasBacks = item => isHeld(item) || !isGranny(item);
const bothSides = (item, model) => hasBacks(item) ? { ...model, meshes: model.meshes.map(mesh => ({ ...mesh, both: true })) } : model;
const extras = () => [...(costume ? [{ model: costume.model, holder: null }] : []), ...worn.map(entry => ({ ...entry, model: bothSides(entry.item, entry.model) }))];
const kindOf = item => isHeld(item) || isCostume(item) ? 'extra' : isGranny(item) && !isModelName(item.name) ? 'animation' : 'model';
const wholeModel = () => extras().length ? ModelScene.attach(stage.model, extras()) : bothSides(stage.item, stage.model);

function handOf(model, item) {
  const has = name => model.bones.some(bone => bone.name === name);
  if (/^(cloe|jade|roxxi|sasha|yasmin)/i.test(item.name) && has('Bone04')) return 'Bone04';
  return has('Bone28') ? 'Bone28' : model.bones.find(bone => /[ _]R[ _]Hand$/.test(bone.name))?.name ?? model.bones[0]?.name ?? null;
}

function fillBones(select, model, chosen) {
  select.replaceChildren(...model.bones.map(({ name }) => make('option', { value: name, textContent: name === 'Bone28' ? 'Bone28 (hand, where the games hold items)' : name })));
  select.value = chosen ?? '';
}

function showMoods() {
  const moods = stage ? ModelFaces.namesOf(stage.model) : [];
  $('mood').replaceChildren(make('option', { value: '', textContent: moods.length ? 'Normal' : 'This model has no expressions' }), ...moods.map(({ k }) => make('option', { value: k, textContent: ModelFaces.TITLES[k] })));
  $('mood').disabled = !moods.length;
}

function setMood(k) {
  cancelAnimationFrame(moodFrame);
  const away = k === null, from = performance.now(), length = 10 * ModelFaces.SECONDS * 1000;
  if (away && !mood) return;
  mood = { k: away ? mood.k : k, amount: away ? 1 : 0 };
  const step = now => {
    const part = Math.max(0, Math.min(1, (now - from) / length));
    mood.amount = away ? 1 - part : part;
    view.face(mood.k, mood.amount);
    view.pose(layersNow());
    if (part < 1) moodFrame = requestAnimationFrame(step);
    else if (away) mood = null;
  };
  step(from);
}

function showWear() {
  const shape = stage?.model.meshes.length, free = shape ? files.filter(item => isGranny(item) && isModelName(item.name) && item !== stage.item && item !== costume?.item && !worn.some(other => other.item === item)) : [], kinds = new Map([['Items to hold', []], ['Clothes and parts', []], ['Other models', []]]);
  const fits = shape ? (stage.costumes ?? []) : [], others = shape ? files.filter(item => item !== stage.item && isGranny(item) && isModelName(item.name) && (/(^|\/)clothing\//i.test(item.path) || /^clothes/i.test(item.name) || item === costume?.item) && !fits.includes(item)) : [];
  const group = (label, items) => items.length ? make('optgroup', { label }, ...items.map(item => make('option', { value: item.path, textContent: item.name, title: item.path }))) : null;
  for (const item of free) kinds.get(isHeld(item) ? 'Items to hold' : isCostume(item) || /^clothes|_(feet|hair|lower|upper)\d+\./i.test(item.name) ? 'Clothes and parts' : 'Other models').push(item);
  $('costume').replaceChildren(...[make('option', { value: '', textContent: 'No costume' }), group('For this character', fits), group('Other costumes', others)].filter(Boolean));
  $('costume').value = costume?.item.path ?? '';
  $('costume').disabled = $('costume').options.length < 2;
  $('wear').replaceChildren(...[make('option', { value: '', textContent: worn.length ? 'Something more...' : 'Nothing' }), ...[...kinds].map(([label, items]) => group(label, items))].filter(Boolean));
  $('wear').disabled = !free.length;
  $('worn').replaceChildren(...worn.map(entry => {
    const name = stemOf(entry.item.name), bone = make('select', { ariaLabel: `Where ${name} is attached`, autocomplete: 'off' });
    fillBones(bone, stage.model, entry.holder);
    bone.prepend(make('option', { value: '', textContent: 'Worn on the body' }));
    bone.value = entry.holder ?? '';
    bone.onchange = () => {
      entry.holder = bone.value || null;
      showWorn();
    };
    return make('div', { className: 'tools' }, make('span', { textContent: `${name} on` }), bone, make('button', { type: 'button', textContent: 'Remove', ariaLabel: `Remove ${name}`, onclick: () => {
      worn = worn.filter(other => other !== entry);
      showWorn();
    } }));
  }));
}

const lookOfData = ({ canvas }) => ModelImage.readCanvas(canvas.data);

function lookOf({ canvas, name }) {
  const { width, height, data } = ModelImage.readCanvas(canvas.data);
  return { name: `${name}.bmp`, width, height, read: () => data, painted: true };
}

function showPaints() {
  const looks = stage?.plain.looks, isOld = stage?.plain.kind === 'grn';
  $('paintText').textContent = looks ? 'Other picture' : 'Paint job';
  $('paintText').title = isOld && looks ? 'Other pictures in the .omt file. The script command texture puts one of them on the whole character.' : looks ? 'Other pictures in the .omt file. The value "Other texture" in a scene picks look 1, 2 and so on, which are the pictures with a B, C and so on after their name.' : 'Pictures next to the model that the game can put on it, such as mcq_body_01.tga';
  const letters = looks && !isOld ? ModelGame.lettersFor(stage.plain.textures, looks) : new Map(), reels = looks && !isOld ? ModelGame.reelsFor(stage.plain.pictures) : new Map(), titles = new Map();
  for (const [letter, set] of letters) titles.set(`look ${letter}`, `Look ${letter.charCodeAt(0) - 65}: ${[...set.values()].map(({ name }) => name).join(', ')}`);
  for (const [name, pictures] of reels) titles.set(`moving ${name}`, `Moving: ${name}, ${pictures.length} pictures`);
  const paints = looks ? new Map([...[...letters].map(([letter, set]) => [`look ${letter}`, set]), ...[...reels].map(([name, pictures]) => [`moving ${name}`, { reel: pictures }]), ...looks.filter(look => ![...letters.values()].some(set => [...set.values()].includes(look)) && ![...reels.values()].some(list => list.includes(look))).map(look => [look.name, look])]) : stage?.model.meshes.length && !stage.item.data ? ModelGame.paintsFor(stage.model.textures, images.filter(other => IMAGES.test(other.name) && folderOf(other.path) === folderOf(stage.item.path))) : new Map();
  $('paint').replaceChildren(make('option', { value: '', textContent: 'As in the file' }), ...[...paints.keys()].map(name => make('option', { value: name, textContent: titles.get(name) ?? (titles.size || looks && !isOld ? `Everywhere: ${name}` : name) })));
  $('paint').value = stage?.paint ?? '';
  $('paintLine').hidden = !paints.size;
  return paints;
}

async function setPaint(name) {
  const at = stage, pictures = showPaints().get(name), number = at.painting = (at.painting ?? 0) + 1;
  try {
    const whole = pictures?.canvas ? lookOf(pictures) : null, textures = whole ? [whole] : [...at.plain.textures];
    const reel = pictures?.reel?.map(lookOf) ?? null;
    for (const [i, item] of whole || reel ? [] : pictures ?? []) {
      const { width, height, data } = item.canvas ? lookOfData(item) : await ModelImage.decode(await bytesOf(item));
      textures[i] = { ...textures[i], width, height, read: () => data, painted: true };
    }
    if (stage !== at || at.painting !== number) return;
    at.paint = pictures ? name : '';
    at.reel = reel && { pictures: reel, time: 0 };
    at.model = whole ? { ...at.plain, textures, materials: [...at.plain.materials.map(material => ({ ...material, texture: 0 })), { name: 'Material', texture: 0, colour: [1, 1, 1, 1] }], meshes: at.plain.meshes.map(mesh => ({ ...mesh, groups: mesh.groups.map(group => ({ ...group, material: group.material ?? at.plain.materials.length })) })) } : pictures && !reel ? { ...at.plain, textures } : at.plain;
    showWorn();
    showAbout();
    view.wink(null);
    startIdle();
    status(reel ? `Showing the ${reel.length} pictures after each other` : whole ? `Showing ${name} on the whole character` : pictures ? `Showing ${[...pictures.values()].map(item => item.name).join(', ')}` : 'Showing the pictures of the file itself');
  } catch (error) {
    if (stage === at) status(explain(error));
  }
  if (stage === at) $('paint').value = at.paint ?? '';
}

// Employee of the Month has blink and blink2 and only changes the last picture of the model. Battle for Bikini Bottom has only blink, on every part (45EC60 and 460A90 in sb3.exe).
function findWinks() {
  const isOld = stage?.plain.kind === 'grn';
  const looks = stage?.plain.looks?.filter(({ name }) => ModelGame.isWink(name)) ?? [], pick = title => looks.find(({ name }) => name === title);
  winks = null;
  $('blinkLine').title = 'The games play the blink animations by themselves while the character stands, walks or runs. A script can change how often.';
  if (!pick('blink')) return;
  try {
    winks = { blink: lookOf(pick('blink')), blink2: isOld && pick('blink2') ? lookOf(pick('blink2')) : null, all: !isOld, wait: 2, time: 0, twice: false };
    $('blinkLine').hidden = false;
    $('blinkLine').title = isOld ? 'The game shows the pictures blink and blink2 from the .omt file every few seconds.' : 'The game shows the picture blink from the .omt file on the whole character every few seconds.';
  } catch (error) {
    stage.plain.notes.push(`blink: ${explain(error)}`);
  }
}

// How long the game shows each picture of animtex for the smoke of Scooby-Doo 2 (420784 in Scooby.exe).
const REEL = 0.05;

function wink(seconds) {
  if (stage?.reel) {
    const { reel } = stage;
    reel.time += seconds;
    view.wink(reel.pictures[Math.floor(reel.time / REEL) % reel.pictures.length], null, stage.model.meshes.length);
    return;
  }
  if (!winks) return;
  // Look 1 of a player is for a power-up, and the game does not blink during that.
  if (!winks.forced && !$('blinking').checked || stage.paint && !(winks.all && /^look [^B]$/.test(stage.paint))) {
    view.wink(null);
    winks.forced = false;
    return;
  }
  winks.wait -= seconds;
  if (winks.wait > 0) return;
  if (!winks.time) winks.twice = Math.random() < (winks.all ? 1 / 3 : 0.5);
  const look = ModelGame.winkAt(winks.time, winks.twice, winks.blink2);
  winks.time += seconds;
  if (look === 'over') Object.assign(winks, { forced: false, time: 0, wait: 3 + Math.floor(Math.random() * (winks.all ? 4 : 7)) });
  view.wink(winks[look] ?? null, winks.all || winks.blink2 ? null : stage.model.textures.length - 1, stage.model.meshes.length);
}

function showBlinks() {
  const none = !blinks && !winks;
  $('blinkLine').hidden = none;
  $('blinkNow').hidden = none;
  $('alwaysLine').hidden = !blinks;
  startIdle();
}

async function flipsFor(at) {
  const found = [], { textures } = at.plain;
  if (extensionOf(at.item.name) !== 'gr2') return found;
  for (let i = 1; i < 11; i++) {
    const item = ['sbt', 'cat', 'rat', 'txt'].map(type => beside(at.item, `${familyOf(at.item.name)}_blink${i}.${type}`)).find(Boolean);
    if (!item) break;
    const flips = ModelGame.flipsOf(ModelGame.readFlips(await textOf(item)), textures);
    if (flips) found.push(flips);
  }
  if (found.length) return found;
  const guess = ModelGame.guessFlips(textures);
  return guess ? [{ ...guess, guessed: true }] : [];
}

async function findBlinks() {
  const at = stage;
  blinks = null;
  view.wink(null);
  findWinks();
  showBlinks();
  if (!at?.model.meshes.length || !isGranny(at.item)) return;
  let found = await findMoves(at), flips = [];
  if (stage !== at) return;
  if (!found.length) flips = await flipsFor(at).catch(() => []);
  if (stage !== at || !found.length && !flips.length) return;
  $('always').checked = flips.length > 0;
  $('blinkLine').title = !flips.length ? $('blinkLine').title : flips[0].guessed ? `This character blinks by swapping pictures. ${familyOf(at.item.name)}_blink1.txt or .sbt, where the game keeps the speed, is not next to the model, so the speed is a guess.` : 'This character blinks by swapping pictures, as its blink file says.';
  blinks = { list: found.length ? found : flips, wait: 1, now: null, time: 0, left: 0, forced: false };
  showBlinks();
}

async function findMoves(at) {
  const found = [];
  if (!at.model.bones.length || !file.inside) return found;
  for (const item of animationFilesOf(at.item).own.filter(other => ModelGame.isBlink(stemOf(other.name)))) {
    try {
      const [animation] = (await readModel(item)).animations;
      if (stage !== at) return [];
      if (animation?.duration && sharedBones(at.model, animation)) found.push(animation);
    } catch {
      continue;
    }
  }
  return found;
}

function showFlip() {
  const { pictures, only, speed } = blinks?.now ?? {};
  if (pictures && !stage.paint) view.wink(pictures[Math.floor(blinks.time / speed) % pictures.length], only, stage.model.meshes.length);
  else if (blinks) view.wink(null);
}

function blinkNow() {
  if (winks) Object.assign(winks, { wait: 0, time: 0, forced: true });
  if (blinks) Object.assign(blinks, { now: blinks.list[0], time: 0, left: 1, forced: true });
  startIdle();
}

const resting = () => !playing && Boolean(stage) && Boolean(blinks || winks || stage.reel) && (!moving && !extra || Boolean(blinks?.forced || winks?.forced));

function startIdle() {
  if (idling || !resting()) return;
  idleBefore = 0;
  idling = requestAnimationFrame(idle);
}

function idle(now) {
  idling = 0;
  if (!resting()) return;
  const seconds = idleBefore ? (now - idleBefore) / 1000 : 0, moved = blinks?.now && !blinks.now.pictures;
  idleBefore = now;
  blink(seconds);
  wink(seconds);
  if (moved || blinks?.now && !blinks.now.pictures) view.pose(layersNow());
  if (resting()) idling = requestAnimationFrame(idle);
}

function blink(seconds) {
  if (!blinks || stage?.reel) return;
  if (!blinks.forced && (!$('blinking').checked || !$('always').checked && !(moving && ModelGame.blinksWith(moving.name)))) {
    blinks.now = null;
    showFlip();
    return;
  }
  if (blinks.now) {
    blinks.time += seconds;
    if (blinks.time < blinks.now.duration * blinks.left) {
      showFlip();
      return;
    }
    Object.assign(blinks, { now: null, forced: false, wait: 5 + Math.random() * 3 });
    showFlip();
  }
  blinks.wait -= seconds;
  if (blinks.wait > 0) return;
  const pick = Math.floor(Math.random() * (blinks.list.length + 1));
  Object.assign(blinks, { now: blinks.list[Math.max(0, pick - 1)], time: 0, left: pick === 1 ? 2 : 1 });
  showFlip();
}

function showWorn() {
  view.show(wholeModel(), true);
  if (mood) view.face(mood.k, mood.amount);
  view.pose(layersNow());
  showWear();
}

function relink() {
  const current = item => item.data ? item : fileAt(item.path) ?? item;
  if (!stage) return;
  if (costume) costume.item = current(costume.item);
  worn.forEach(entry => { entry.item = current(entry.item); });
  stage.costumes = stage.costumes?.map(item => fileAt(item.path)).filter(Boolean);
  showWear();
  showPaints();
  findCostumes(false);
}

async function findCostumes(first = true) {
  const at = stage, home = at && folderOf(at.item.path), fits = [];
  if (!at?.model.meshes.length || !files.includes(at.item)) return;
  for (const item of files.filter(other => other !== at.item && isGranny(other) && isModelName(other.name) && isCostume(other) && folderOf(other.path).startsWith(home)).slice(0, 60)) {
    try {
      const model = await readModel(item);
      if (stage !== at) return;
      if (model.meshes.length && ModelScene.belongs(at.model, model)) fits.push(item);
    } catch {
      continue;
    }
  }
  if (stage !== at || (!fits.length && !at.costumes?.length)) return;
  at.costumes = fits;
  const usual = first && /^sb_model\.gr2$/i.test(at.item.name) && !costume ? fits.find(item => /^clothesb_model\.gr2$/i.test(item.name)) : null;
  if (usual) await putOn(usual);
  else showWear();
}

async function putOn(item) {
  const at = stage;
  if (!at) return;
  const number = at.dressing = (at.dressing ?? 0) + 1;
  try {
    const model = item && await readModel(item);
    if (stage !== at || at.dressing !== number) return;
    if (item && !model.meshes.length) throw new Error('There is no model in this file.');
    costume = item && { item, model };
    worn = worn.filter(entry => entry.item !== item);
    showWorn();
    status(!item ? 'Costume taken off' : ModelScene.belongs(at.model, model) ? `Wearing ${item.name}` : `${item.name} is made for another skeleton, so it does not move with this model.`);
  } catch (error) {
    if (stage !== at) return;
    status(`${item.name}: ${explain(error)}`);
    showWear();
  }
}

async function addWorn() {
  const item = fileAt($('wear').value), at = stage;
  if (!item) return;
  try {
    const model = await readModel(item);
    if (stage !== at) return;
    if (!model.meshes.length) throw new Error('There is no model in this file.');
    worn.push({ item, model, holder: !isHeld(item) && ModelScene.belongs(at.model, model) ? null : handOf(at.model, at.item) });
    showWorn();
    status(`Attached ${item.name}`);
  } catch (error) {
    status(`${item.name}: ${explain(error)}`);
    showWear();
  }
}

function showAbout() {
  const box = $('about'), closed = new Map([...box.querySelectorAll(':scope > details')].map(part => [part.dataset.title, part.open]));
  if (!stage) {
    box.replaceChildren(make('p', { textContent: 'Pick a model or an animation in the list.' }));
    return;
  }
  const { model } = stage, roles = rolesNow(), drawn = model.meshes.filter(ModelBuild.isDrawn), points = model.meshes.reduce((sum, mesh) => sum + mesh.positions.length / 3, 0), triangles = model.meshes.reduce((sum, mesh) => sum + mesh.indices.length / 3, 0), notes = [...new Set([...file.model.notes, ...model.notes])];
  // Sections stay open or closed when the same model is shown again.
  const section = (title, open, ...content) => {
    const plain = title.replace(/ \(.*/, ''), part = make('details', { open: box.stage === stage.plain ? closed.get(plain) ?? open : open }, make('summary', { textContent: title }), ...content);
    part.dataset.title = plain;
    return part;
  }, list = items => make('ul', {}, ...items.map(textContent => make('li', { textContent })));
  const sourceEntry = (label, path) => {
    const name = path.split(/[\\/]/).pop();
    return make('details', {}, make('summary', { textContent: `${label}: ${name}` }),
      make('p', { textContent: path, style: 'overflow-wrap: anywhere' }));
  };
  mark(null);
  const sources = [
    sourceEntry('Opened file', stage.item.path || stage.item.name),
    ...(model.sourceFiles ?? []).map(path => sourceEntry('Embedded source', path)),
    ...model.textures.filter(texture => texture.path).map(texture => sourceEntry('Texture source', texture.path)),
    ...(model.sourceTool ? [make('p', { textContent: `Art tool: ${model.sourceTool}` })] : []),
    ...(model.exporter ? [make('p', { textContent: `Exporter: ${model.exporter}` })] : [])
  ];
  const pictures = model.textures.map((texture, i) => {
    const card = make('div', { className: 'entry' }, make('div', { textContent: `${texture.name} (${texture.width} × ${texture.height})` }));
    if (texture.read) pictureLink(texture).then(url => {
      if (!card.isConnected) { URL.revokeObjectURL(url); return; }
      const image = make('img', { alt: texture.name });
      image.onload = image.onerror = () => URL.revokeObjectURL(url);
      image.src = url;
      card.append(image, make('button', { type: 'button', textContent: 'Save as PNG', onclick: () => savePicture(i) }),
        ...(canSwap(texture) ? [make('button', { type: 'button', textContent: 'Edit', ariaLabel: `Edit ${texture.name}`, title: 'Paint on the picture. It is saved in the model when you are done.', onclick: () => editPicture(i) }), make('button', { type: 'button', textContent: 'Replace...', ariaLabel: `Replace ${texture.name}`, title: 'Put another picture in the model. Nothing else in the file changes.', onclick: () => pickPicture(i) })] : []));
    }).catch(error => card.append(make('p', { textContent: explain(error) })));
    else card.append(...[make('p', { textContent: 'The picture could not be found.' }), canSwap(texture) && make('button', { type: 'button', textContent: 'Add a picture...', ariaLabel: `Add a picture for ${texture.name}`, onclick: () => pickPicture(i) })].filter(Boolean));
    return card;
  });
  box.replaceChildren(...[
    make('p', { textContent: `${count(points, 'point')}, ${count(triangles, 'triangle')}, ${count(model.bones.length, 'bone')}` }),
    drawn.length ? make('p', { textContent: sizeText(drawn) }) : null,
    section('Source files and export information', false, ...sources),
    ...notes.map(textContent => make('p', { textContent, className: 'warning', style: 'margin: 6px 0' })),
    pictures.length ? section(`Textures (${pictures.length})`, true,
      make('button', { type: 'button', textContent: 'Export all textures', disabled: !model.textures.some(texture => texture.read), onclick: exportTextures }), ...pictures) : null,
    lookBox(section),
    model.meshes.length ? section(`Parts (${model.meshes.length})`, model.meshes.length < 12, partBox(model)) : null,
    ModelFaces.namesOf(model).length ? section(`Expressions (${ModelFaces.namesOf(model).length})`, false, list(ModelFaces.namesOf(model).map(({ name, k }) => `${ModelFaces.TITLES[k]}: morph ${name}`))) : null,
    roles.length ? section(`Animations the games start by themselves (${roles.filter(({ here }) => here).length} of ${roles.length})`, false, list(rolesText(roles.filter(({ here }) => here), false)), make('p', { textContent: 'Not here. A character only needs the ones its game uses:' }), list(rolesText(roles.filter(({ here }) => !here), true))) : null,
    model.bones.length ? section(`Bones (${model.bones.length})`, false, make('p', { textContent: 'Click a bone to see where it is.' }), make('ul', {}, ...model.bones.map((bone, i) => markLine(bone.name, { bone: i })))) : null
  ].filter(Boolean));
  box.stage = stage.plain;
}

function showModelChoices() {
  const variants = file?.model.variants ?? [];
  $('modelChoiceLine').hidden = variants.length < 2;
  $('modelChoice').replaceChildren(...variants.map((variant, i) =>
    make('option', { value: String(i), textContent: variant.bare ? `${variant.name} (nothing to see)` : variant.name })));
  $('modelChoice').value = String(file?.model.variantIndex ?? 0);
}

function combineModels(parts) {
  const out = ModelFiles.empty(parts[0].model.name), animations = [];
  out.boneAliases = new Map();
  for (const { name, model } of parts) {
    const materialOffset = out.materials.length, textureOffset = out.textures.length;
    const root = out.bones.length, placement = model.placement?.position ? ModelMath.matrixOf(model.placement) : ModelMath.MATRIX;
    const inverse = ModelMath.invert(placement), names = new Map();
    const normal = values => values.flatMap((_, i) => {
      if (i % 3) return [];
      const [x, y, z] = values.slice(i, i + 3);
      return ModelMath.unit([inverse[0] * x + inverse[1] * y + inverse[2] * z,
        inverse[4] * x + inverse[5] * y + inverse[6] * z, inverse[8] * x + inverse[9] * y + inverse[10] * z]);
    });
    const points = values => values.flatMap((_, i) => i % 3 ? [] : ModelMath.point(placement, values.slice(i, i + 3)));
    const moved = mesh => ({ positions: points(mesh.positions), normals: normal(mesh.normals) });
    out.bones.push({ name: `Model ${root + 1} placement`, parent: -1, ...ModelMath.split(placement) });
    model.bones.forEach((bone, i) => {
      const title = `${root + 1}: ${name}: ${bone.name}`;
      names.set(bone.name, title);
      if (!out.boneAliases.has(bone.name)) out.boneAliases.set(bone.name, []);
      out.boneAliases.get(bone.name).push(title);
      out.bones.push({ ...bone, name: title, parent: bone.parent < 0 ? root : root + 1 + bone.parent });
    });
    out.textures.push(...model.textures);
    out.materials.push(...model.materials.map(material => ({ ...material, texture: material.texture === null ? null : material.texture + textureOffset })));
    out.meshes.push(...model.meshes.map(mesh => ({
      ...mesh, ...moved(mesh), name: `${name}: ${mesh.name}`,
      joints: mesh.joints.length ? mesh.joints.map((joint, i) => mesh.weights[i] ? model.bones.length ? root + 1 + joint : root : 0) : new Array(mesh.positions.length / 3 * 4).fill(root),
      weights: mesh.weights.length ? mesh.weights : Array.from({ length: mesh.positions.length / 3 * 4 }, (_, i) => i % 4 ? 0 : 1),
      groups: mesh.groups.map(group => ({ ...group, material: group.material === null ? null : group.material + materialOffset })),
      faces: mesh.faces?.map(face => ({ ...face, ...moved(face) })),
      shapes: mesh.shapes && { count: mesh.shapes.count, at: i => { const shape = mesh.shapes.at(i); return { ...shape, ...moved(shape) }; } }
    })));
    model.animations.forEach((animation, i) => {
      if (!animations[i]) animations[i] = { ...animation, tracks: new Map() };
      for (const [bone, track] of animation.tracks) if (names.has(bone)) animations[i].tracks.set(names.get(bone), track);
    });
    out.notes.push(...model.notes);
  }
  out.animations = animations.filter(Boolean);
  out.group = 'All models';
  return out;
}

async function chooseModel() {
  const current = file, variants = current?.model.variants, index = Number($('modelChoice').value);
  if (!variants?.[index] || index === current.model.variantIndex) return;
  const request = ++turn;
  $('modelChoice').disabled = true;
  try {
    const variant = variants[index];
    if (variant.all && !variant.model) {
      const parts = [];
      for (const part of variants.filter(entry => !entry.all)) {
        const model = part.get();
        if (!model.variants) {
          await findTextures(model, current.item);
          model.variants = variants;
          model.variantIndex = variants.indexOf(part);
        }
        parts.push({ name: part.name, model });
      }
      variant.model = combineModels(parts);
      variant.model.variants = variants;
      variant.model.variantIndex = index;
    }
    const model = variant.all ? variant.model : variant.get();
    if (!model.variants) {
      await findTextures(model, current.item);
      model.variants = variants;
      model.variantIndex = index;
    }
    if (request !== turn || file !== current) return;
    current.model = model;
    setStage(current.item, model);
    setAnimation(model.animations[0] ?? null);
    showModelChoices();
    status(`Showing ${variants[index].name}`);
  } catch (error) {
    status(`Could not show model: ${explain(error)}`);
    showModelChoices();
  } finally { $('modelChoice').disabled = false; }
}

function markLine(text, place, ...more) {
  const line = make('li', {}, make('button', { type: 'button', className: 'finder', textContent: text, title: 'Show where it is', onclick: () => mark(place) }), ...more);
  line.dataset.mark = place.bone === undefined ? `part ${place.part} ${place.group}` : `bone ${place.bone}`;
  return line;
}

function partBox(model) {
  const box = make('div'), all = make('button', { type: 'button', textContent: 'Show all parts', onclick: () => {
    for (const [place, { mode }] of [...stage.looks]) if (mode === 'hidden') stage.looks.delete(place);
    view.setLooks(stage.looks);
    fill();
  } });
  const fill = (whole = true) => {
    all.disabled = ![...stage.looks.values()].some(({ mode }) => mode === 'hidden');
    if (whole) box.replaceChildren(make('p', { textContent: 'Click a part here or in the picture to find it.' }), all, partList(model, fill));
  };
  fill();
  return box;
}

function partList(model, refill) {
  return make('ul', {}, ...model.meshes.flatMap((mesh, i) => {
    if (!ModelBuild.isDrawn(mesh)) return [make('li', { textContent: `${mesh.name}: ${count(mesh.indices.length / 3, 'triangle')}, hidden helper` })];
    return mesh.groups.map((group, k) => {
      const place = `${i} ${k}`, material = model.materials[group.material], look = material?.name, name = mesh.groups.length > 1 && look ? `${mesh.name} (${look})` : mesh.name;
      const saved = stage.looks.get(place) ?? {};
      const pick = make('select', { ariaLabel: `Transparency for ${name}`, title: 'Preview only', autocomplete: 'off' },
        ...[['', 'As in the file'], ['opaque', 'Opaque'], ['mask', 'Cutout'], ['blend', 'Blend'], ['hidden', 'Hidden']]
          .map(([value, textContent]) => make('option', { value, textContent })));
      const opacity = make('input', { type: 'range', min: 0, max: 1, step: 0.01, value: saved.opacity ?? (material?.alphaSource ? material.colour[3] : 0.5), ariaLabel: `Opacity for ${name}` });
      const cutoff = make('input', { type: 'range', min: 0, max: 1, step: 0.01, value: saved.cutoff ?? 0.5, ariaLabel: `Cutoff for ${name}` });
      const opacityText = make('span'), cutoffText = make('span');
      const opacityLine = make('label', {}, 'Opacity ', opacity, opacityText);
      const cutoffLine = make('label', {}, 'Cutoff ', cutoff, cutoffText);
      const controls = make('div', { className: 'surfaceControls' }, pick, opacityLine, cutoffLine);
      pick.value = saved.mode ?? '';
      function update() {
        opacityLine.hidden = pick.value !== 'blend';
        cutoffLine.hidden = pick.value !== 'mask';
        opacityText.textContent = Math.round(Number(opacity.value) * 100) + '%';
        cutoffText.textContent = Math.round(Number(cutoff.value) * 100) + '%';
      }
      function apply() {
        if (!pick.value) stage.looks.delete(place);
        else stage.looks.set(place, { mode: pick.value, opacity: pick.value === 'blend' ? Number(opacity.value) : 1, cutoff: Number(cutoff.value) });
        update();
        view.setLooks(stage.looks);
      }
      const only = make('button', { type: 'button', textContent: 'Show only this', ariaLabel: `Show only ${name}`, onclick: () => {
        model.meshes.forEach((other, a) => other.groups.forEach((_, b) => {
          const spot = `${a} ${b}`;
          if (spot !== place) stage.looks.set(spot, { mode: 'hidden', opacity: 1, cutoff: 0.5 });
          else if (stage.looks.get(spot)?.mode === 'hidden') stage.looks.delete(spot);
        }));
        view.setLooks(stage.looks);
        refill();
      } });
      controls.append(only);
      pick.onchange = () => {
        apply();
        refill(false);
      };
      opacity.oninput = cutoff.oninput = apply;
      update();
      const source = material?.alphaSource ? make('small', { textContent: `OMT transparency estimate: ${Math.round((1 - material.colour[3]) * 100)}%` }) : null;
      return markLine(`${name}: ${count(group.count / 3, 'triangle')}`, { part: i, group: k }, source, controls);
    });
  }));
}

function sizeText(meshes) {
  const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
  meshes.forEach(({ positions }) => positions.forEach((value, i) => {
    low[i % 3] = Math.min(low[i % 3], value);
    high[i % 3] = Math.max(high[i % 3], value);
  }));
  const [wide, deep, tall] = high.map((value, k) => Number((value - low[k]).toFixed(1)).toLocaleString('en-GB'));
  return `Size in the game: ${wide} wide, ${deep} deep, ${tall} high`;
}

function rolesNow() {
  const { item, model } = stage;
  if (!file.inside || !isGranny(item) || model.bones.length < 2 || kindOf(item) === 'extra') return [];
  const names = new Set([...animationFilesOf(item).own, item].map(({ name }) => stemOf(name).toLowerCase())), family = familyOf(item.name);
  const roles = ModelGame.rolesFor(extensionOf(item.name)).map(role => ({ ...role, here: names.has(`${family}_${role.name}`.toLowerCase()) }));
  return isModelName(item.name) && roles.some(({ here }) => here) ? roles : [];
}

function rolesText(roles, withGames) {
  const lines = new Map();
  for (const { name, use, games } of roles) {
    const text = `${use}${withGames && games ? ` (${games})` : ''}`;
    lines.set(text, [...lines.get(text) ?? [], name]);
  }
  return [...lines].map(([text, names]) => `${names.join(', ')}: ${text}`);
}

const canSwap = texture => !texture.painted && (isGranny(stage.item) || isKrabby(stage.item)) && !stage.item.data && files.includes(stage.item);

function pickPicture(i) {
  swapping = { item: stage.item, i, omt: stage.plain.omt };
  $('newPicture').click();
}

async function swapPicture() {
  const [data] = $('newPicture').files, { item, i } = swapping;
  $('newPicture').value = '';
  if (data && typeof i === 'string') {
    try {
      const picture = await ModelImage.decode(new Uint8Array(await data.arrayBuffer())), { omt } = swapping;
      if (confirm(`Put ${data.name} in ${omt.name}? It replaces the picture ${i}. The first version of a file is kept with .bak after its name.`)) await putLook({ item, omt }, i, picture);
      else status('Nothing changed');
    } catch (error) {
      status(`The picture was not changed: ${explain(error)}`);
    }
    return;
  }
  if (data) await putPicture(item, i, data.name, async () => ModelImage.decode(new Uint8Array(await data.arrayBuffer())).catch(() => {
    throw new Error(`${data.name} is not a picture that can be read. Use a PNG, JPG, BMP or TGA.`);
  }));
}

async function editPicture(i) {
  const { item, model } = stage, texture = model.textures[i];
  try {
    const { width, height } = texture, next = await PicturePaint.open({
      image: { width, height, data: new Uint8ClampedArray(texture.read()) }, title: texture.name, ground: isKrabby(item) ? [255, 255, 255, 255] : null,
      note: isKrabby(item) ? 'The game needs pictures of 256 × 256, which cannot be see-through.' : ''
    });
    if (next) await putPicture(item, i, 'your picture', async () => next);
  } catch (error) {
    status(`The picture was not changed: ${explain(error)}`);
  }
}

// "read" gives the new picture, and "title" is what it is called in the messages.
async function putPicture(item, i, title, read) {
  try {
    const texture = (await readModel(item)).textures[i], picture = await read(), { width, height, data: pixels } = picture, inOMT = Boolean(texture.omt) || extensionOf(item.name) === 'grn';
    const near = isKrabby(item) ? null : beside(item, `${stemOf(item.name)}.omt`), omt = texture.omt ?? (inOMT || near && folderOf(near.path) === folderOf(item.path) ? near : null), old = omt && await bytesOf(omt), fresh = { ...texture, width, height, read: () => pixels }, made = [];
    if (isKrabby(item)) {
      const at = texture.source ?? { dir: await texturesFolder(item.dir) };
      made.push({ name: texture.source?.name ?? texture.name, at, bytes: ModelPRO.toBMP(ModelImage.resize(picture, 256, 256)) });
    } else if (!inOMT) made.push({ name: item.name, at: item, bytes: ModelGame.withPicture(await bytesOf(item), i, { width, height, data: pixels }) });
    if (inOMT || old && ModelImage.texturesOf(ModelImage.readOMT(old)).some(({ name }) => name.toLowerCase() === ModelImage.stem(texture.name).toLowerCase())) made.push({ name: omt?.name ?? `${stemOf(item.name)}.omt`, at: omt ?? item, bytes: ModelImage.buildOMT([fresh], old) });
    const targets = made.map(({ name }) => name).join(' and ');
    if (!confirm(`Put ${title} in ${targets}${texture.read ? `? It replaces the picture ${texture.name}.` : '?'} The first version of a file is kept with .bak after its name.`)) {
      status('Nothing changed');
      return;
    }
    for (const { name, at, bytes } of made) await write([{ name, bytes }], at);
    await reopen();
    status(`${title[0].toUpperCase()}${title.slice(1)} is now in ${targets} at ${isKrabby(item) ? '256 × 256' : `${width} × ${height}`}`);
  } catch (error) {
    status(`The picture was not changed: ${explain(error)}`);
  }
}

// The pictures in the OMT file that the model does not name itself: blinking, other looks and so on.
const canAdd = () => Boolean(stage?.plain.omt && files.includes(stage.item) && !stage.item.data);
const taskOf = name => {
  const { kind, textures, pictures } = stage.plain, isOld = kind === 'grn';
  if (name === 'blink') return 'Blinking';
  if (name === 'blink2') return isOld ? 'Blinking, the middle of it with the eyes shut' : 'The game does not use it';
  if (isOld) return `For the script command "texture ${familyOf(stage.item.name)} ${name}"`;
  const [letter] = [...ModelGame.lettersFor(textures, pictures)].find(([, set]) => [...set.values()].some(look => look.name === name)) ?? [], [reel] = [...ModelGame.reelsFor(pictures)].find(([, list]) => list.some(look => look.name === name)) ?? [];
  if (letter) return `Look ${letter.charCodeAt(0) - 65}`;
  return reel ? `Moving picture, for the script command animtex` : 'No known use';
};

function lookBox(section) {
  const { omt, looks } = stage.plain;
  if (!omt) return null;
  const cards = looks.map(look => {
    const { name } = look, card = make('div', { className: 'entry' }, make('div', { textContent: name }), make('p', { textContent: taskOf(name) }));
    const button = (textContent, onclick, title = '') => make('button', { type: 'button', textContent, ariaLabel: `${textContent.replace('...', '')} ${name}`, title, onclick });
    try {
      const picture = lookOf(look);
      card.firstChild.textContent = `${name} (${picture.width} × ${picture.height})`;
      pictureLink(picture).then(url => {
        const image = make('img', { alt: name });
        image.onload = image.onerror = () => URL.revokeObjectURL(url);
        image.src = url;
        card.children[1].after(image);
      }).catch(error => card.append(make('p', { textContent: explain(error) })));
      card.append(button('Save as PNG', async () => download(await ModelImage.toPNG({ ...picture, data: picture.read() }), `${name}.png`)), canAdd() && button('Edit', () => editLook(name)));
    } catch (error) {
      card.append(make('p', { textContent: explain(error) }));
    }
    if (canAdd()) card.append(button('Replace...', () => pickPicture(name)), button('Remove', () => removeLook(name), 'Takes the picture out of the .omt file'));
    return card;
  });
  return section(`Blinking and other looks (${looks.length})`, true, ...[make('p', { textContent: `These pictures are in ${omt.name}. The game puts them on the model by itself or when a scene or script asks for it.` }), canAdd() && make('button', { type: 'button', id: 'addLook', textContent: 'Add a picture...', onclick: openLook }), ...cards]);
}

// Puts a picture in the OMT file under this name. "like" is the picture it was made from.
async function putLook({ item, omt }, name, picture, like = null) {
  await write([{ name: omt.name, bytes: ModelImage.buildOMT([{ ...picture, name: `${name}.bmp`, read: () => picture.data, exact: true, like }], await bytesOf(omt)) }], omt);
  await reopen();
  if (stage?.item.path === item.path) status(`${name} is now in ${omt.name}`);
}

const lookNamed = name => lookOf(stage.plain.pictures.find(look => look.name === name));
const paintLook = (name, from) => {
  const { width, height, read } = lookNamed(from);
  return PicturePaint.open({ image: { width, height, data: new Uint8ClampedArray(read()) }, title: name });
};

async function editLook(name) {
  const at = { item: stage.item, omt: stage.plain.omt };
  try {
    const next = await paintLook(name, name);
    if (!next) return;
    if (confirm(`Put your picture in ${at.omt.name}? It replaces the picture ${name}. The first version of a file is kept with .bak after its name.`)) await putLook(at, name, next);
    else status('Nothing changed');
  } catch (error) {
    status(`The picture was not changed: ${explain(error)}`);
  }
}

async function removeLook(name) {
  const { item, plain: { omt } } = stage;
  if (!confirm(`Remove the picture ${name} from ${omt.name}? The first version of a file is kept with .bak after its name.`)) return;
  try {
    await write([{ name: omt.name, bytes: ModelImage.withoutPicture(await bytesOf(omt), name) }], omt);
    await reopen();
    if (stage?.item.path === item.path) status(`Removed ${name} from ${omt.name}`);
  } catch (error) {
    status(`The picture was not removed: ${explain(error)}`);
  }
}

// What can still be added to this model: [name, what it is for].
function newLooks() {
  const { kind, textures, pictures } = stage.plain, has = name => pictures.some(look => look.name === name), choices = [];
  if (!has('blink')) choices.push(['blink', 'Blinking']);
  else if (kind === 'grn' && !has('blink2')) choices.push(['blink2', 'Blinking, the middle of it with the eyes shut']);
  if (kind !== 'grn') {
    for (const name of new Set(textures.map(texture => ModelImage.stem(texture.name)).filter(has))) {
      let number = 1;
      while (number < 26 && has(name + ModelGame.letterOf(number))) number++;
      if (number < 26) choices.push([name + ModelGame.letterOf(number), `Look ${number} of ${name}`]);
    }
    for (const [name, list] of ModelGame.reelsFor(pictures)) if (list.length < 99) choices.push([name + String(list.length + 1).padStart(2, '0'), `Next moving picture of ${name}`]);
  }
  return [...choices, ['', kind === 'grn' ? 'For the script command texture' : 'Something else']];
}

function openLook() {
  const { textures, pictures } = stage.plain, main = pictures.find(({ name }) => textures.some(texture => ModelImage.stem(texture.name) === name));
  $('lookFor').replaceChildren(...newLooks().map(([value, textContent]) => make('option', { value, textContent })));
  $('lookFrom').replaceChildren(...pictures.map(({ name }) => make('option', { value: name, textContent: name })));
  $('lookFrom').value = (main ?? pictures[0])?.name ?? '';
  $('lookDialog').at = { item: stage.item, omt: stage.plain.omt };
  showLook();
  $('lookDialog').showModal();
}

function showLook() {
  const name = $('lookFor').value, from = [...$('lookFrom').options].map(({ value }) => value).find(value => name === value + name.at(-1) && /[B-Z]$/.test(name));
  $('lookName').value = name;
  $('lookName').readOnly = Boolean(name);
  if (from) $('lookFrom').value = from;
  $('lookText').textContent = '';
}

async function addLook(file) {
  const { at } = $('lookDialog'), name = $('lookName').value.trim(), from = $('lookFrom').value, wrong = !/^[\w -]{1,31}$/.test(name) ? 'Type a name with at most 31 letters and numbers.' : stage.plain.pictures.some(look => look.name === name) ? `There is already a picture called ${name}.` : stage.item !== at.item ? 'Another model was opened.' : '';
  $('lookText').textContent = wrong;
  if (wrong) return;
  try {
    const picture = file ? await ModelImage.decode(new Uint8Array(await file.arrayBuffer())).catch(() => {
      throw new Error(`${file.name} is not a picture that can be read. Use a PNG, JPG, BMP or TGA.`);
    }) : null;
    $('lookDialog').close();
    // Without a change in the paint window the copy itself is what the user wants.
    const { width, height, read } = lookNamed(from), next = picture ?? await paintLook(name, from) ?? (confirm(`Add ${name} as a copy of ${from}, without changes?`) ? { width, height, data: read() } : null);
    if (next) await putLook(at, name, next, from);
    else status('Nothing was added');
  } catch (error) {
    if ($('lookDialog').open) $('lookText').textContent = explain(error);
    else status(`The picture was not added: ${explain(error)}`);
  }
}

async function pictureLink(texture) {
  return URL.createObjectURL(new Blob([await ModelImage.toPNG({ ...texture, data: texture.read() })], { type: 'image/png' }));
}

async function savePicture(i) {
  try {
    const texture = stage.model.textures[i];
    download(await ModelImage.toPNG({ ...texture, data: texture.read() }), `${ModelImage.stem(texture.name)}.png`);
  } catch (error) {
    status(explain(error));
  }
}

async function exportTextures() {
  if (!stage) return;
  const { model, item } = stage;
  const textures = model.textures.filter(texture => texture.read);
  if (!textures.length) return;
  try {
    status('Exporting textures...');
    const files = [];
    for (const texture of textures) {
      files.push({ name: ModelImage.stem(texture.name) + '.png',
        bytes: await ModelImage.toPNG({ ...texture, data: texture.read() }) });
    }
    download(MediaEditorTools.zipFiles(files), stemOf(item.name) + '_textures.zip');
    status(`Exported ${count(files.length, 'texture')}`);
  } catch (error) { status(`Texture export failed: ${explain(error)}`); }
}

function showFiles() {
  const wanted = $('findModel').value, kind = $('kind').value, names = GameFolder.labels(files.map(({ name, path }) => ({ path, handle: { name } })));
  $('files').replaceChildren(...files.flatMap((item, i) => {
    const { path } = item;
    if (!GameFolder.matches(path, wanted) || kind && kindOf(item) !== kind) return [];
    return [make('option', { value: i, textContent: names[i], title: path })];
  }));
  $('files').value = selected;
  $('fileCount').textContent = `${$('files').options.length} of ${files.length} files`;
  updateButtons();
}

async function scan(dir, path = '', found = { models: [], images: [], programs: [] }) {
  for await (const entry of dir.values()) {
    const item = { name: entry.name, path: path + entry.name, handle: entry, dir };
    if (entry.kind === 'directory') await scan(entry, `${path}${entry.name}/`, found);
    else if (TYPES.test(entry.name)) found.models.push(item);
    else if (/\.exe$/i.test(entry.name) && /spongebob/i.test(entry.name)) found.programs.push(item);
    else if (IMAGES.test(entry.name) || /\.omt$|_blink\d+\.(sbt|cat|rat|txt)$/i.test(entry.name)) found.images.push(item);
  }
  return found;
}

async function listFiles() {
  status('Scanning...');
  const found = await scan(folder);
  files = found.models.sort((a, b) => a.name.localeCompare(b.name) || a.path.localeCompare(b.path));
  images = found.images;
  programs = found.programs;
  krabbyMoves = null;
  sharedTextureIndex = null;
  sharedCanvases.clear();
  movers = new Set(files.filter(item => isGranny(item) && !isModelName(item.name)).flatMap(item => {
    const words = stemOf(item.name).toLowerCase().split('_');
    return words.slice(1).map((_, i) => folderOf(item.path) + words.slice(0, i + 1).join('_'));
  }));
  cache.clear();
  if (file?.inside) {
    selected = files.findIndex(({ path }) => path === file.item.path);
    if (selected >= 0) file.item = files[selected];
    if (stage?.item && !stage.item.data) stage.item = files.find(({ path }) => path === stage.item.path) ?? stage.item;
  }
  showFiles();
  relink();
  status(`${count(files.length, 'model or animation', 'models and animations')} found`);
}

function setPlaying(on) {
  playing = Boolean(on && (moving || extra));
  $('play').textContent = playing ? 'Pause' : 'Play';
  before = 0;
  cancelAnimationFrame(frame);
  if (playing) frame = requestAnimationFrame(tick);
  else startIdle();
}

function togglePlay() {
  const shown = moving ?? extra;
  if (!playing && shown && !$('again').checked && passed >= shown.duration) passed = 0;
  setPlaying(!playing);
}

function step(by) {
  const shown = moving ?? extra;
  if (!shown?.duration) return;
  setPlaying(false);
  if (blinks) blinks.now = null;
  const last = Math.round(shown.duration * 30), at = Math.round(timeIn(shown) * 30) + by;
  passed = Math.min(shown.duration, (at < 0 ? last : at > last ? 0 : at) / 30);
  view.pose(layersNow());
  showTime();
}

function circle(now, last = now) {
  circling = 0;
  if (!$('turning').checked) return;
  view.camera.yaw += (now - last) / 1000 * 0.6;
  view.draw();
  circling = requestAnimationFrame(next => circle(next, now));
}

const timeIn = ({ duration }) => !duration ? 0 : passed > duration ? passed % duration : passed;
const fits = new WeakMap();
const combinedTracks = new WeakMap();
function tracksFor(model, animation) {
  if (!model.boneAliases) return animation;
  if (!combinedTracks.has(model)) combinedTracks.set(model, new WeakMap());
  const cache = combinedTracks.get(model);
  if (!cache.has(animation)) {
    const tracks = new Map(animation.tracks);
    for (const [name, track] of animation.tracks) {
      for (const alias of model.boneAliases.get(name) ?? []) if (!tracks.has(alias)) tracks.set(alias, track);
    }
    cache.set(animation, { ...animation, tracks });
  }
  return cache.get(animation);
}
const mendOf = animation => ModelGame.mend(stage.model, tracksFor(stage.model, animation), fits.get(animation));
const suited = animation => stage ? mendOf(animation).animation : animation;
const layersNow = () => [...[moving, extra].filter(Boolean).map(animation => ({ animation: suited(animation), time: timeIn(animation) })), ...(blinks?.now && !blinks.now.pictures ? [{ animation: suited(blinks.now), time: blinks.time % blinks.now.duration }] : [])];

function showTime() {
  const shown = moving ?? extra, time = shown ? timeIn(shown) : 0;
  $('time').value = shown?.duration ? time / shown.duration : 0;
  $('clock').textContent = shown ? `${time.toFixed(2)} / ${shown.duration.toFixed(2)} s` : '';
}

function seekTime(end) {
  const shown = moving ?? extra;
  if (!shown?.duration) return;
  setPlaying(false);
  if (blinks) blinks.now = null;
  passed = end ? shown.duration : 0;
  view.pose(layersNow());
  showTime();
}

function cycleAnimation(direction) {
  const select = $('animation');
  const choices = Array.from(select.options).filter(option => option.value);
  if (!choices.length) return;
  const at = choices.findIndex(option => option.value === select.value);
  const next = at < 0 ? (direction > 0 ? 0 : choices.length - 1) : (at + direction + choices.length) % choices.length;
  select.value = choices[next].value;
  pickAnimation('animation');
}

function tick(now) {
  if (!playing) return;
  if (before) {
    const seconds = (now - before) / 1000 * Number($('speed').value);
    passed += seconds;
    const { duration } = moving ?? extra;
    if (!$('again').checked && passed >= duration) {
      passed = duration;
      setPlaying(false);
    }
    blink(seconds);
    wink(seconds);
  }
  before = now;
  view.pose(layersNow());
  showTime();
  if (playing) frame = requestAnimationFrame(tick);
}

function restart() {
  passed = 0;
  if (blinks) blinks.now = null;
  view.follow(moving && suited(moving));
  view.pose(layersNow());
  showTime();
  showMend();
  updateButtons();
  setPlaying(Boolean(moving?.duration || extra?.duration));
}

function mendItem() {
  const [, kind, place] = $('animation').value.match(/^(\w+) (.*)$/) ?? [], item = kind === 'file' ? fileAt(place) : kind ? file.item : null;
  return item && files.includes(item) && extensionOf(item.name) === 'gr2' ? item : null;
}

function showMend() {
  const { fit, differs, other } = stage && moving ? mendOf(moving) : {};
  $('mendLine').hidden = !differs;
  $('mendFit').checked = Boolean(fit);
  $('mendSave').hidden = !fit || !mendItem();
  $('mendText').textContent = !differs ? '' : other ? `This animation was made for another version of this model. ${fit ? 'It is shown fitted here, but in the game parts can look torn until you save it.' : 'Parts can look torn or missing.'}` : '';
}

async function saveMend() {
  const item = mendItem(), { animation, bones } = mendOf(moving);
  if (!item || !confirm(`Save the fitted animation in ${item.name}? This replaces the file. Its first version is kept as ${item.name}.bak.`)) return;
  try {
    const bytes = ModelGame.withTracks(await bytesOf(item), animation, bones);
    await write([{ name: item.name, bytes }], item);
    await reopen();
    status(`Saved the fitted animation in ${item.name}`);
  } catch (error) {
    status(`The animation was not changed: ${explain(error)}`);
  }
}

function setAnimation(animation) {
  moving = animation;
  restart();
}

function updateButtons() {
  const type = file ? extensionOf(file.item.name) : '', ready = Boolean(!opening && stage && hasShape(stage.model));
  $('reload').disabled = Boolean(opening) || !file?.inside;
  $('toGLB').disabled = !ready || type === 'glb';
  $('toFBX').disabled = !ready || type === 'fbx';
  $('toGR2').disabled = !ready || type === 'gr2';
  $('toGRN').disabled = !ready || type === 'grn';
  $('toPRO').disabled = !ready || type === 'pro' || !stage.model.meshes.some(ModelBuild.isDrawn);
  $('front').disabled = !ready;
  $('snap').disabled = $('angle').disabled = !ready;
  $('film').disabled = !filming && (!ready || !moving?.duration && !extra?.duration && !$('turning').checked);
  $('film').textContent = filming ? 'Stop filming' : 'Save as video';
  $('convertListed').disabled = !batching && !listed().length;
  $('convertListed').textContent = batching ? 'Stop converting' : 'Convert the listed models to GLB';
  ['play', 'time', 'speed', 'frameBack', 'frameOn', 'again', 'timeStart', 'timeEnd'].forEach(id => { $(id).disabled = !moving?.duration && !extra?.duration; });
  ['animation', 'together'].forEach(id => { $(id).disabled = $(id).options.length < 2; });
  const hasAnimations = Array.from($('animation').options).some(option => option.value);
  $('previousAnimation').disabled = $('nextAnimation').disabled = !hasAnimations;
}

function setStage(item, model, first = true) {
  stage = model && { item, model, plain: model, looks: new Map() };
  if (filming) Object.assign(filming, { stopped: true, left: true });
  view.setLooks(stage?.looks ?? new Map());
  worn = [];
  costume = null;
  cancelAnimationFrame(moodFrame);
  mood = null;
  extra = null;
  view.show(model && bothSides(item, model));
  $('backLine').hidden = !model || hasBacks(item);
  showAnimations();
  showMoods();
  showWear();
  showPaints();
  showAbout();
  findCostumes(first);
  findBlinks();
}

async function openItem(item, extras = [], was = null) {
  const number = ++turn, inside = files.includes(item), next = { item, model: null, inside, extras };
  status(`Opening ${item.name}...`);
  opening = next;
  updateButtons();
  try {
    const model = await readModel(item), alone = !model.meshes.length && isGranny(item) && model.animations.length > 0, partners = alone ? modelsFor(item) : [], wanted = was && partners.some(({ other }) => other.path === was.shownOn) ? was.shownOn : partners[0]?.score ? partners[0].other.path : '';
    next.model = model;
    let chosen = wanted, shown = model;
    if (alone) {
      shown = await bodyFor(next, fileAt(wanted)).catch(() => {
        chosen = '';
        return bodyFor(next, null);
      });
    }
    if (number !== turn) return;
    file = next;
    showModelChoices();
    selected = files.indexOf(item);
    if (inside && !GameFolder.matches(item.path, $('findModel').value)) $('findModel').value = '';
    if (inside && $('kind').value && $('kind').value !== kindOf(item)) $('kind').value = '';
    showFiles();
    $('filename').textContent = item.name;
    $('filename').title = item.path;
    GameFolder.opened(item.path, false, files.includes(item));
    $('standsOn').hidden = !alone;
    $('shownOn').replaceChildren(...partners.map(({ other }) => make('option', { value: other.path, textContent: other.name, title: other.path })), make('option', { value: '', textContent: 'No model, only bones' }));
    $('shownOn').value = chosen;
    if (alone) placeOn(fileAt(chosen), shown, !was);
    else {
      setStage(item, model, !was);
      $('animation').value = model.animations.length ? 'own 0' : '';
      setAnimation(model.animations[0] ?? null);
      status(hasShape(model) ? 'Opened' : 'This file has no model in it.');
    }
    if (was) await putBack(was);
  } catch (error) {
    if (number !== turn) return;
    $('files').value = selected;
    status(`${item.name}: ${explain(error)}`);
  } finally {
    if (opening === next) {
      opening = null;
      updateButtons();
    }
  }
}

async function bodyFor(own, partner) {
  return partner ? await readModel(partner) : own.model.bones.length ? own.model : await guessModel(own);
}

function placeOn(partner, model, first = true) {
  const [animation] = file.model.animations;
  setStage(partner ?? file.item, model, first);
  $('animation').value = 'own 0';
  setAnimation(animation);
  status(!animation.tracks.size ? 'This animation has no movement in it.' : sharedBones(model, animation) ? 'Opened' : 'This animation is for another model. None of its bones are in this one.');
}

async function standOn() {
  const number = ++turn, partner = fileAt($('shownOn').value);
  try {
    const model = await bodyFor(file, partner);
    if (number === turn) placeOn(partner, model);
  } catch (error) {
    if (number !== turn) return;
    $('shownOn').value = stage.item === file.item ? '' : stage.item.path;
    status(`${partner?.name ?? file.item.name}: ${explain(error)}`);
  }
}

const stateNow = () => ({
  variantIndex: file?.model.variantIndex ?? null,
  shownOn: $('shownOn').value, choices: ['animation', 'together'].map(id => [id, $(id).value]), mood: $('mood').value, paint: stage?.paint ?? '', looks: stage?.looks, costume: costume?.item.path, worn: worn.map(({ item, holder }) => ({ path: item.path, holder })),
  camera: { ...view.camera, target: [...view.camera.target] }, passed, playing
});

async function putBack(was) {
  if (was.variantIndex !== null && was.variantIndex !== file?.model.variantIndex && file?.model.variants?.[was.variantIndex]) {
    $('modelChoice').value = String(was.variantIndex);
    await chooseModel();
  }
  const at = stage, has = (id, value) => [...$(id).options].some(option => option.value === value);
  if (at && was.looks) {
    at.looks = was.looks;
    view.setLooks(at.looks);
    showAbout();
  }
  if (was.costume && fileAt(was.costume)) await putOn(fileAt(was.costume));
  for (const { path, holder } of was.worn) {
    try {
      const item = fileAt(path), model = item && await readModel(item);
      if (stage !== at) return;
      if (model?.meshes.length) worn.push({ item, model, holder: at.model.bones.some(({ name }) => name === holder) ? holder : null });
    } catch {
      continue;
    }
  }
  if (stage !== at) return;
  if (was.worn.length) showWorn();
  if (was.paint && has('paint', was.paint)) await setPaint(was.paint);
  for (const [id, value] of was.choices) {
    if (stage !== at) return;
    if (!has(id, value) || $(id).value === value) continue;
    $(id).value = value;
    await pickAnimation(id);
  }
  if (stage !== at) return;
  if (was.mood && has('mood', was.mood)) {
    $('mood').value = was.mood;
    setMood(Number(was.mood));
  }
  Object.assign(view.camera, was.camera);
  passed = was.passed;
  setPlaying(was.playing);
  view.pose(layersNow());
  showTime();
}

const sharedBones = (model, animation) => {
  const { tracks } = tracksFor(model, animation);
  return model.bones.filter(bone => tracks.has(bone.name)).length;
};

async function pickAnimation(id) {
  const [, kind, place] = $(id).value.match(/^(\w+) (.*)$/) ?? [], number = ++turn, item = kind === 'file' ? fileAt(place) : null;
  const use = animation => {
    if (id === 'animation') moving = animation;
    else extra = animation;
    restart();
  };
  if (!kind) return use(null);
  if (kind === 'own') return use(file.model.animations[Number(place)]);
  try {
    const { animations: [animation] } = await readModel(item);
    if (number !== turn) return undefined;
    if (!animation) throw new Error('There is no animation in this file.');
    use(animation);
    status(sharedBones(stage.model, animation) ? `Playing ${item.name}` : 'This animation is for another model. None of its bones are in this one.');
  } catch (error) {
    if (number === turn) status(`${item.name}: ${explain(error)}`);
  }
  return undefined;
}

async function guessModel({ item, inside, model }) {
  const near = inside ? animationFilesOf(item).own : [], animations = [...model.animations];
  for (const other of near) {
    try {
      animations.push(...(await readModel(other)).animations);
    } catch {
      continue;
    }
  }
  return { ...ModelScene.guess(stemOf(item.name), animations), kind: model.kind };
}

function download(bytes, name) {
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' })), link = make('a', { href: url, download: name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function targetFolder(partner, use = 'model') {
  if (use === 'costume' && /(^|\/)models\/[^/]+\/$/i.test(folderOf(partner.path))) {
    for await (const entry of partner.dir.values()) if (entry.kind === 'directory' && entry.name.toLowerCase() === 'clothing') return { dir: entry, path: `${folderOf(partner.path)}${entry.name}/` };
    return { dir: await partner.dir.getDirectoryHandle('clothing', { create: true }), path: `${folderOf(partner.path)}clothing/` };
  }
  if (partner) return { dir: partner.dir, path: folderOf(partner.path) };
  if (file.inside) return { dir: file.item.dir, path: folderOf(file.item.path) };
  for await (const entry of folder.values()) if (entry.kind === 'directory' && entry.name.toLowerCase() === 'models') return { dir: entry, path: `${entry.name}/` };
  return { dir: folder, path: '' };
}

async function namesIn(dir) {
  const names = new Map();
  for await (const entry of dir.values()) if (entry.kind === 'file') names.set(entry.name.toLowerCase(), entry);
  return names;
}

async function store(made, { dir, path }) {
  const names = await namesIn(dir), known = made.filter(({ name }) => names.has(name.toLowerCase()));
  if (known.length && !confirm(`Replace the existing ${known.map(({ name }) => path + names.get(name.toLowerCase()).name).join(', ')}? The first version of a file is kept with .bak after its name.`)) return false;
  await write(made, { dir, path });
  status(`Saved ${made.map(({ name }) => path + (names.get(name.toLowerCase())?.name ?? name)).join(', ')}`);
  return true;
}

async function write(made, { dir }) {
  const names = await namesIn(dir);
  for (const { name, bytes } of made) {
    const known = names.get(name.toLowerCase());
    // The first version of a replaced file is kept, like the scene editors do with the EXE.
    if (known && !names.has(`${known.name}.bak`.toLowerCase())) {
      const copy = await (await dir.getFileHandle(`${known.name}.bak`, { create: true })).createWritable();
      await copy.write(await known.getFile());
      await copy.close();
    }
    const handle = known ?? await dir.getFileHandle(name, { create: true }), writable = await handle.createWritable();
    await writable.write(bytes);
    await writable.close();
    GameFolder.tellSaved(name);
  }
  await listFiles();
  showAnimations();
  if (stage) {
    showAbout();
    findBlinks();
  }
}

function checkName(name) {
  if (!/^[\w][\w .()-]*$/.test(name)) throw new Error('A file name can only have letters, numbers, spaces, dots, - and _.');
  return name;
}

function openShare(type) {
  const { own } = file.inside && isGranny(stage.item) ? animationFilesOf(stage.item) : { own: [] }, items = [...file.model.animations.map(animation => ({ title: animation.name, animation })), ...own.filter(item => item !== file.item).map(item => ({ title: item.name, item }))], shown = $('animation').value;
  sharing = { type, items: items.map(entry => ({ ...entry, box: make('input', { type: 'checkbox', checked: entry.animation ? shown === `own ${file.model.animations.indexOf(entry.animation)}` : shown === `file ${entry.item.path}` }) })) };
  if (moving && !sharing.items.some(({ box }) => box.checked) && shown.startsWith('file')) sharing.items.push({ title: fileAt(shown.slice(5)).name, animation: moving, box: make('input', { type: 'checkbox', checked: true }) });
  $('shareTitle').textContent = `Convert to ${type.toUpperCase()}`;
  $('shareName').value = stemOf(file.item.name);
  $('shareList').replaceChildren(...sharing.items.map(({ title, box }) => make('label', { className: 'check' }, box, ` ${title}`)));
  $('shareText').textContent = items.length || sharing.items.length ? 'Animations to put in the file:' : 'There are no animations for this model.';
  ['shareAll', 'shareNone', 'shareList'].forEach(id => { $(id).hidden = !sharing.items.length; });
  $('shareWorn').checked = true;
  $('shareWorn').closest('label').hidden = !extras().length;
  $('shareHelpers').closest('label').hidden = stage.model.meshes.every(ModelBuild.isDrawn);
  $('shareSave').disabled = !folder;
  $('shareSaveAs').disabled = !folder;
  $('shareDialog').showModal();
}

async function share(keep) {
  const { type, items } = sharing, buttons = ['shareSave', 'shareSaveAs', 'shareDownload', 'shareClose'];
  busy = true;
  buttons.forEach(id => { $(id).disabled = true; });
  try {
    const name = `${checkName($('shareName').value.trim().replace(new RegExp(`\\.${type}$`, 'i'), ''))}.${type}`, animations = [], left = [];
    status(`Making ${name}...`);
    for (const { animation, item, title, box } of items) {
      if (!box.checked) continue;
      const found = animation ?? (await readModel(item)).animations[0];
      if (found && sharedBones(stage.model, found)) animations.push(item ? { ...suited(found), name: stemOf(item.name) } : suited(found));
      else left.push(title);
    }
    const bytes = await { glb: ModelGLB, fbx: ModelFBX }[type].write($('shareWorn').checked ? wholeModel() : stage.model, animations, { helpers: $('shareHelpers').checked }), note = left.length ? ` Left out, because the bones do not match: ${left.join(', ')}.` : '';
    if (keep === 'choose') {
      const target = await targetFolder(null);
      const saved = await MediaEditorTools.saveCopy(folder, target.path + name, type, bytes);
      if (!saved) { status('Not saved'); return; }
      await listFiles();
      status(`Saved ${saved.name}.${note}`);
    } else if (keep) {
      if (!await store([{ name, bytes }], await targetFolder(null))) {
        status('Not saved');
        return;
      }
      $('status').textContent += note;
    } else {
      download(bytes, name);
      status(`Made ${name}.${note}`);
    }
    $('shareDialog').close();
  } catch (error) {
    status(`Convert failed: ${explain(error)}`);
    alert(explain(error));
  } finally {
    busy = false;
    $('shareSave').disabled = !folder;
    $('shareSaveAs').disabled = !folder;
    ['shareDownload', 'shareClose'].forEach(id => { $(id).disabled = false; });
  }
}

function openGame(type) {
  const family = familyOf(file.item.name), title = stemOf(file.item.name), models = files.filter(item => item !== file.item && extensionOf(item.name) === type && (type === 'pro' || isModelName(item.name))), guess = models.find(item => stemOf(item.name).toLowerCase() === title.toLowerCase()) ?? models.filter(item => familyOf(item.name) === family || title.toLowerCase().startsWith(`${familyOf(item.name)}_`)).sort((a, b) => familyOf(b.name).length - familyOf(a.name).length)[0];
  const animations = moving && !file.model.animations.includes(moving) ? [...file.model.animations, moving] : file.model.animations, hasParts = stage.item === file.item && file.model.meshes.length > 0;
  const row = (label, animation) => ({ label, animation, only: make('input', { type: 'checkbox', checked: /talk/i.test(animation?.name ?? ''), autocomplete: 'off' }), box: make('input', { type: 'checkbox', checked: true, ariaLabel: label }), input: make('input', { type: 'text', ariaLabel: `File name for ${label}`, autocomplete: 'off' }) });
  making = { type, title, parts: stage.model.meshes.filter(ModelBuild.isDrawn).map(mesh => ({ mesh, box: make('input', { type: 'checkbox', checked: true, autocomplete: 'off' }) })), rows: [...(hasParts ? [row('Model', null)] : []), ...animations.map(animation => row(`Animation: ${animation.name}`, animation))] };
  $('gameTitle').textContent = `Convert to ${type.toUpperCase()}`;
  $('game').replaceChildren(...GAMES[type].map(([value, textContent]) => make('option', { value, textContent })));
  if (type === 'gr2' && images.some(({ path }) => /\.omt$/i.test(path) && files.some(item => item.path.toLowerCase() === path.toLowerCase().replace(/omt$/, 'gr2')))) $('game').value = 'scooby';
  $('match').replaceChildren(make('option', { value: '', textContent: 'None, this is a new model' }), ...models.map(item => make('option', { value: item.path, textContent: item.name, title: item.path })));
  $('match').value = guess?.path ?? '';
  $('useAs').value = 'model';
  $('useAs').closest('.row').hidden = type !== 'gr2' || !hasParts;
  $('partList').replaceChildren(...making.parts.map(({ mesh, box }) => make('label', { className: 'check' }, box, ` ${mesh.name}`)));
  $('gameList').replaceChildren(...making.rows.flatMap(({ label, animation, only, box, input }) => [
    make('div', { className: 'row' }, make('label', {}, box, ` ${label}`), input, make('span', { textContent: `.${type}` })),
    animation && make('label', { className: 'check', title: 'For animations that the games play on top of another one, such as talking. The rest of the body then follows the other animation.' }, only, ' Only the bones that move, for talking and similar')
  ].filter(Boolean)));
  $('gameSave').disabled = !folder;
  $('gameDialog').showModal();
  showUse();
  if (!guess) findMatch(models);
}

async function findMatch(models) {
  const shown = making, { model } = stage;
  const near = models.filter(other => file.inside && folderOf(other.path) === folderOf(file.item.path));
  for (const item of [...near.filter(other => !isCostume(other)), ...near.filter(isCostume)]) {
    try {
      const old = await readModel(item), { fits, moved } = ModelScene.compare(model, old);
      if (making !== shown || !$('gameDialog').open || $('match').value) return;
      if (!fits && (moved.length || !ModelScene.belongs(model, old))) continue;
      $('match').value = item.path;
      showUse();
      return;
    } catch {
      continue;
    }
  }
}

function nameFiles() {
  if ($('useAs').value !== 'model') {
    making.rows[0].input.value = `${making.title.replace(/b?_model.*$/i, '').replace(/[^\w-]+/g, '_') || 'new'}${$('useAs').value === 'costume' ? 'b_model' : '_model'}`;
    return;
  }
  const partner = fileAt($('match').value), family = familyOf(partner?.name ?? stage.item.name), taken = new Set();
  $('gameNames').replaceChildren(...ModelGame.rolesFor(making.type).map(({ name, use }) => make('option', { value: `${family}_${name}`, textContent: use })));
  for (const { animation, input } of making.rows) {
    const plain = (animation?.name ?? 'model').replace(/[^\w-]+/g, '_'), base = !animation && partner ? stemOf(partner.name) : plain.toLowerCase().startsWith(`${family}_`) ? plain : `${family}_${plain}`;
    let name = base, number = 2;
    while (taken.has(name.toLowerCase())) name = `${base}_${number++}`;
    taken.add(name.toLowerCase());
    if (animation) input.setAttribute('list', 'gameNames');
    input.value = name;
  }
}

async function showMatch() {
  const partner = fileAt($('match').value), shown = making, use = $('useAs').value;
  if (use !== 'model') return showFitting(partner, use);
  if (!partner) {
    $('matchText').textContent = 'Pick the model from the game that this one replaces or belongs to. Then the animations of the game keep working with it.';
    return undefined;
  }
  try {
    const old = await readModel(partner), { shared, missing, moved, fits } = ModelScene.compare(stage.model, old);
    if (making !== shown || fileAt($('match').value) !== partner || $('useAs').value !== 'model') return undefined;
    const some = list => `${list.slice(0, 5).join(', ')}${list.length > 5 ? ` and ${list.length - 5} more` : ''}`;
    if (fits) $('matchText').textContent = `The skeleton matches ${partner.name}, so its animations will work.`;
    else if (!shared) $('matchText').textContent = `None of the bones in ${partner.name} are in this file. The animations of the game will not move this model.`;
    else $('matchText').textContent = `The skeleton is different from ${partner.name}, so the animations of the game can look wrong.${missing.length ? ` Bones that are not in the game model: ${some(missing)}.` : ''}${moved.length ? ` Bones in another place: ${some(moved)}.` : ''}`;
  } catch (error) {
    $('matchText').textContent = `${partner.name}: ${explain(error)}`;
  }
}

function showBoneRow() {
  const use = $('useAs').value, old = making.old;
  $('inHandLine').hidden = use !== 'item' || !old;
  $('gameBone').closest('.row').hidden = !old || (use === 'item' ? !$('inHand').checked : use !== 'costume' || stage.model.bones.some(bone => old.bones.some(({ name }) => name === bone.name)));
}

async function showFitting(partner, use) {
  const shown = making, number = shown.number = (shown.number ?? 0) + 1, where = use === 'costume' ? 'Lights, Camera, Pants! looks for costumes in models/(character)/clothing, with a name that ends in b_model.' : 'Lights, Camera, Pants! looks for items to hold in items/Inventory, as (name)_model. The movie game uses items/Chapter1 and so on, as (name)b_model. Bratz uses items, as (name)_b_model.';
  shown.old = null;
  showBoneRow();
  if (!partner) {
    $('matchText').textContent = `${use === 'costume' ? 'Pick the character that wears it.' : 'You can pick the character that holds it, if it was made in the hand.'} ${where}`;
    return;
  }
  try {
    const old = await readModel(partner);
    if (making !== shown || shown.number !== number) return;
    const whole = ModelScene.belongs(stage.model, old), names = new Set(whole ? old.meshes.map(mesh => mesh.name) : []), fresh = shown.parts.filter(({ mesh }) => !names.has(mesh.name)), known = stage.model.bones.some(bone => old.bones.some(({ name }) => name === bone.name)), { lost } = ModelScene.dress(stage.model, old, null);
    shown.old = old;
    shown.parts.forEach(entry => { entry.box.checked = !fresh.length || fresh.includes(entry); });
    fillBones($('gameBone'), old, use === 'costume' ? old.bones.find(bone => /[ _]Head$/.test(bone.name))?.name : handOf(old, partner));
    $('inHand').checked = whole;
    showBoneRow();
    $('matchText').textContent = `${use === 'item' ? '' : !known ? `This file has none of the bones of ${partner.name}, so the costume follows the one bone picked below. ` : lost.length ? `Some bones are not in ${partner.name}: ${lost.slice(0, 5).join(', ')}${lost.length > 5 ? ` and ${lost.length - 5} more` : ''}. What hangs on them follows the bone above. ` : `The bones match ${partner.name}, so the costume moves with the character. `}${where}`;
  } catch (error) {
    if (making === shown) $('matchText').textContent = `${partner.name}: ${explain(error)}`;
  }
}

function showUse() {
  const use = $('useAs').value, plain = use === 'model';
  making.old = null;
  making.rows.forEach(({ animation, input, only, box }) => {
    if (animation) [input, only].forEach(node => { node.closest('.row, .check').hidden = !plain; });
    else box.hidden = !plain;
  });
  $('matchLabel').textContent = { model: 'Game model to match', costume: 'Character that wears it', item: 'Character that holds it' }[use];
  $('match').options[0].textContent = plain ? 'None, this is a new model' : use === 'costume' ? 'Pick a character' : 'None, it was made on its own';
  ['partText', 'partList'].forEach(id => { $(id).hidden = plain; });
  nameFiles();
  // A PRO file has all animations in it, so they have no names of their own.
  if (making.type === 'pro') making.rows.forEach(({ animation, input, only, box }) => {
    if (animation) [input, only.parentElement].forEach(node => { node.hidden = true; });
    else box.disabled = true;
    if (animation) input.nextElementSibling.hidden = true;
  });
  showBoneRow();
  showMatch();
}

async function buildWorn(use) {
  const partner = fileAt($('match').value) ?? null, old = partner && await readModel(partner), meshes = making.parts.filter(({ box }) => box.checked).map(({ mesh }) => mesh), name = checkName(making.rows[0].input.value.trim().replace(/\.gr2$/i, '')), bone = $('gameBone').value;
  if (!meshes.length) throw new Error('Tick at least one part to use.');
  if (use === 'costume' && !old) throw new Error('Pick the character that wears the costume.');
  if (old && name.toLowerCase() === stemOf(partner.name).toLowerCase()) throw new Error('This name belongs to the character itself. Give the file another name.');
  const part = { ...ModelScene.only(stage.model, meshes), name, animations: [] }, holder = stage.model.bones.some(({ name: title }) => title === bone) ? stage.model : old;
  const { model, notes } = ModelBuild.prepare(use === 'costume' ? ModelScene.dress(part, old, bone) : old && $('inHand').checked ? ModelScene.carry(part, holder, bone) : part), made = [{ name: `${name}.gr2`, bytes: ModelBuild.toGranny2(model, []) }];
  if ($('game').value !== 'new') made.push({ name: `${name}.omt`, textures: model.textures });
  if (meshes.some(mesh => mesh.faces?.length)) notes.push('Shape keys were left out, because the games only use expressions on the character itself.');
  return { made, notes, partner: use === 'costume' ? partner : null };
}

async function texturesFolder(dir) {
  const known = images.find(item => /(^|\/)textures\/[^/]+\.bmp$/i.test(item.path) && files.some(other => other.dir === dir && folderOf(folderOf(other.path).slice(0, -1)) === folderOf(folderOf(item.path).slice(0, -1))));
  return known?.dir ?? dir;
}

// One PRO file has the shape and every animation. Its pictures are BMP files of 256 x 256 in another folder.
async function buildKrabby() {
  const { rows } = making, partner = fileAt($('match').value) ?? null, old = partner && await readModel(partner), name = checkName(rows[0].input.value.trim().replace(/\.pro$/i, '')), animations = rows.filter(({ animation, box }) => animation && box.checked).map(({ animation }) => animation);
  if (name.length > 27) throw new Error('The game can only use names of up to 27 letters for its models.');
  const stranger = animations.find(animation => !sharedBones(stage.model, animation));
  if (stranger) throw new Error(`The animation "${stranger.name}" does not belong to this model.`);
  const source = { ...stage.model, animations: animations.map(suited) }, fits = old && ModelScene.compare(source, old).fits, { model, notes } = ModelBuild.prepare(fits ? ModelScene.refit(source, old) : source), moves = await movesOf(partner?.name ?? name), taken = new Set(), made = [];
  // What the file does not have itself comes from the model of the game, when that has the same bones.
  if (fits && old.animations.length && !model.animations.some(animation => animation.name === ModelPRO.WHOLE)) model.animations.push(old.animations.at(-1));
  if (model.animations.length) {
    const lost = moves.filter(move => !fits && move.first < move.last && !model.animations.some(animation => ModelScene.titleOf(animation.name).toUpperCase() === move.name || ModelScene.titleOf(animation.name) === ModelPRO.WHOLE)).map(move => move.name);
    if (lost.length) notes.push(`The model stands still in these animations of the game, because the file does not have them: ${[...new Set(lost)].join(', ')}.`);
  }
  if (ModelFaces.namesOf(stage.model).length) notes.push('Expressions were left out, because a PRO file cannot hold them.');
  const heightOf = ({ meshes }) => {
    const tall = meshes.filter(ModelBuild.isDrawn).flatMap(mesh => mesh.positions.filter((_, i) => i % 3 === 2));
    return tall.reduce((a, b) => Math.max(a, b), -Infinity) - tall.reduce((a, b) => Math.min(a, b), Infinity);
  };
  let size = old ? heightOf(old) / heightOf(model) : 1;
  if (!(size > 0 && Number.isFinite(size)) || size > 0.5 && size < 2) size = 1;
  else notes.push(`The model was made ${Number(size.toPrecision(3))} times as large, to be as tall as ${partner.name}.`);
  const textures = model.textures.map((texture, i) => {
    const original = stage.model.textures[i], kept = original?.source && ModelImage.stem(original.name).length <= 8, known = old?.textures.find(other => ModelImage.stem(other.name).toLowerCase() === ModelImage.stem(texture.name).toLowerCase());
    let title = kept ? ModelImage.stem(original.name) : known ? ModelImage.stem(known.name) : ModelImage.stem(texture.name).replace(/\W/g, '').slice(0, 8) || 'TEXTURE', number = 2;
    const base = title;
    while (taken.has(title.toLowerCase())) title = `${base.slice(0, 8 - String(number).length)}${number++}`;
    taken.add(title.toLowerCase());
    const file = `${title.toUpperCase()}.BMP`;
    const pixels = kept ? null : texture.read(), before = known?.read && known.width === texture.width && known.height === texture.height ? known.read() : null;
    // A picture that the game already has stays as it is.
    if (!kept && !(before && ModelImage.stem(known.name) === title && before.every((value, k) => k % 4 === 3 || Math.abs(value - pixels[k]) < 2))) made.push({ name: file, picture: true, bytes: ModelPRO.toBMP(ModelImage.resize({ width: texture.width, height: texture.height, data: pixels }, 256, 256)) });
    return { ...texture, name: file };
  });
  const { bytes, notes: more } = ModelPRO.write({ ...model, textures }, model.animations, moves, size);
  return { made: [{ name: `${name}.pro`, bytes }, ...made], notes: [...notes, ...more], partner };
}

async function buildGame() {
  if (making.type === 'pro') return buildKrabby();
  if ($('useAs').value !== 'model') return buildWorn($('useAs').value);
  const { type, rows } = making, partner = fileAt($('match').value) ?? null, chosen = rows.filter(({ box }) => box.checked), animations = chosen.map(({ animation }) => animation).filter(Boolean), names = chosen.map(({ input }) => checkName(input.value.trim().replace(new RegExp(`\\.${type}$`, 'i'), '')));
  if (!chosen.length) throw new Error('Tick at least one file to make.');
  if (new Set(names.map(name => name.toLowerCase())).size < names.length) throw new Error('Two of the files have the same name.');
  const old = partner && await readModel(partner), stranger = animations.find(animation => !sharedBones(stage.model, animation));
  if (stranger) throw new Error(`The animation "${stranger.name}" does not belong to this model.`);
  const source = { ...stage.model, animations: animations.map(suited) }, { model, notes } = ModelBuild.prepare(old && ModelScene.compare(source, old).fits ? ModelScene.refit(source, old) : source, old);
  if (type === 'grn' && chosen.some(({ animation }) => !animation) && ModelFaces.namesOf(stage.model).length) notes.push('Expressions were left out, because a GRN file cannot hold them.');
  const write = type === 'gr2' ? ModelBuild.toGranny2 : ModelBuild.toGranny1, made = [];
  chosen.forEach(({ animation, only }, i) => {
    const own = { ...model, name: names[i] }, finished = animation && model.animations[animations.indexOf(animation)];
    made.push({ name: `${names[i]}.${type}`, bytes: animation ? write(own, [{ ...(only.checked ? ModelBuild.onlyMoving(finished) : type === 'gr2' ? ModelBuild.withoutStill(finished, model.bones) : finished), name: names[i] }], { shape: false }) : write(own, []) });
    if (!animation && $('game').value !== 'new') made.push({ name: `${names[i]}.omt`, textures: model.textures });
  });
  return { made, notes, partner };
}

async function makeGame(keep) {
  busy = true;
  ['gameSave', 'gameDownload', 'gameClose'].forEach(id => { $(id).disabled = true; });
  try {
    status('Converting...');
    await new Promise(resolve => setTimeout(resolve, 20));
    const { made, notes, partner } = await buildGame(), target = keep ? await targetFolder(partner, $('useAs').value) : null;
    for (const item of made.filter(({ textures }) => textures)) {
      const known = keep ? (await namesIn(target.dir)).get(item.name.toLowerCase()) : null;
      item.bytes = ModelImage.buildOMT(item.textures, known ? new Uint8Array(await (await known.getFile()).arrayBuffer()) : null);
    }
    if (keep) {
      const pictures = made.filter(({ picture }) => picture), dir = pictures.length ? await texturesFolder(target.dir) : null, apart = dir && dir !== target.dir;
      if (!await store(apart ? made.filter(({ picture }) => !picture) : made, target)) {
        status('Not saved');
        return;
      }
      if (apart) {
        const said = $('status').textContent;
        status(await store(pictures, { dir, path: folderOf(images.find(item => item.dir === dir)?.path ?? '') }) ? `${said}. ${$('status').textContent}` : `${said}. The pictures were not saved`);
      }
    } else {
      for (const { bytes, name } of made) {
        download(bytes, name);
        await new Promise(resolve => setTimeout(resolve, 150));
      }
      status(`Made ${made.map(({ name }) => name).join(', ')}`);
    }
    if (notes.length) $('status').textContent += `. ${notes.join(' ')}`;
    $('gameDialog').close();
  } catch (error) {
    status(`Convert failed: ${explain(error)}`);
    alert(explain(error));
  } finally {
    busy = false;
    $('gameSave').disabled = !folder;
    ['gameDownload', 'gameClose'].forEach(id => { $(id).disabled = false; });
  }
}

function openPicked(list) {
  const picked = Array.from(list, data => ({ name: data.name, path: data.name, data })), main = picked.find(({ name }) => TYPES.test(name)) ?? picked.find(({ name }) => /\.gltf$/i.test(name));
  $('picker').value = '';
  if (!picked.length) return;
  if (main) openItem(main, picked.filter(item => item !== main));
  else status('Pick a GLB, FBX, GR2, GRN or PRO file. Pictures can be picked together with it.');
}

async function reconnect() {
  try {
    if (await GameFolder.reconnect(folder)) {
      await listFiles();
      await openLinked();
      return;
    }
    status('Access was not allowed. Click anywhere to try again.');
  } catch (error) {
    status(explain(error));
  }
  document.addEventListener('click', reconnect, { once: true });
}

const SAVED = ['ground', 'speed', 'again', 'blinking'];

function remembered() {
  try {
    return JSON.parse(localStorage.getItem('modelEditor')) ?? {};
  } catch {
    return {};
  }
}

function keepSettings() {
  const boxes = [...document.querySelectorAll('[data-layer]')].map(box => [box.dataset.layer, box.checked]);
  localStorage.setItem('modelEditor', JSON.stringify({ ...Object.fromEntries(SAVED.map(id => [id, $(id).type === 'checkbox' ? $(id).checked : $(id).value])), layers: Object.fromEntries(boxes) }));
}

function useSettings() {
  const { layers = {}, ...saved } = remembered();
  SAVED.filter(id => id in saved).forEach(id => {
    if ($(id).type === 'checkbox') $(id).checked = saved[id];
    else if ([...$(id).options].some(({ value }) => value === saved[id])) $(id).value = saved[id];
  });
  view.set('ground', $('ground').value);
  document.querySelectorAll('[data-layer]').forEach(box => {
    box.checked = layers[box.dataset.layer] ?? box.checked;
    view.set(box.dataset.layer, box.checked);
  });
}

const openLinked = () => GameFolder.openLinked(files, index => openItem(files[index]));

// Marks a part or a bone in the picture and in the lists. Marking it again takes the mark away.
function mark(next, reveal = false) {
  const same = next && marked && !reveal && next.bone === marked.bone && next.part === marked.part && next.group === marked.group;
  marked = same ? null : next;
  view.setMark(marked);
  const key = marked && (marked.bone === undefined ? `part ${marked.part} ${marked.group}` : `bone ${marked.bone}`);
  document.querySelectorAll('#about [data-mark]').forEach(line => {
    const chosen = line.dataset.mark === key;
    line.classList.toggle('marked', chosen);
    if (!chosen || !reveal) return;
    line.closest('details').open = true;
    line.scrollIntoView({ block: 'nearest' });
  });
}

function pickAt(x, y) {
  const found = view.pick(x, y);
  mark(found && { part: found.part, group: found.group }, true);
  if (found) status(found.part < stage.model.meshes.length ? `This is the part ${found.name}` : `This is ${found.name}, from something attached`);
  else status('');
}

const VIEWS = { front: [0, 0], back: [Math.PI, 0], left: [Math.PI / 2, 0], right: [-Math.PI / 2, 0], above: [0, 1.5], below: [0, -1.5] };

function lookFrom(side) {
  if (VIEWS[side] && stage) view.look(...VIEWS[side]);
  $('angle').value = '';
}

// Films one round of the animation, or more rounds if it is very short. Without an animation it films one turn.
// Every picture is drawn for its own moment, so the video has the right speed on a slow computer too.
async function film() {
  if (filming) {
    filming.stopped = true;
    return;
  }
  const shown = moving?.duration ? moving : extra, speed = Number($('speed').value), turning = $('turning').checked;
  const name = [...new Set([stemOf(file.item.name), ...shown?.duration ? [stemOf(shown.name || 'animation')] : []])].join('_').replace(/[^\w .()-]+/g, '_');
  const round = shown?.duration ? shown.duration / speed : 2 * Math.PI / 0.6, count = Math.max(1, Math.round(round * (shown?.duration && $('again').checked ? Math.max(1, Math.ceil(2 / round)) : 1) * ModelVideo.RATE));
  const run = filming = { stopped: false }, was = { passed, playing, yaw: view.camera.yaw }, { width, height } = $('view');
  mark(null);
  setPlaying(false);
  if (blinks) blinks.now = null;
  updateButtons();
  try {
    const bytes = await ModelVideo.make({
      width: Math.max(2, width & ~1), height: Math.max(2, height & ~1), count, stopped: () => run.stopped,
      progress: done => status(`Filming: ${Math.round(done / count * 100)}%`),
      draw: i => {
        const seconds = i / ModelVideo.RATE;
        if (shown?.duration) passed = $('again').checked ? seconds * speed : Math.min(shown.duration, seconds * speed);
        if (turning) view.camera.yaw = was.yaw + seconds * 0.6;
        blink(speed / ModelVideo.RATE);
        wink(speed / ModelVideo.RATE);
        view.pose(layersNow());
        view.paint();
        return $('view');
      }
    });
    if (bytes) download(bytes, `${name}.webm`);
    status(bytes ? `Made ${name}.webm` : 'Stopped. No video was saved.');
  } catch (error) {
    status(`The video could not be saved. ${explain(error)}`);
  } finally {
    filming = null;
    // Another model may have been opened while filming.
    if (!run.left) {
      passed = was.passed;
      view.camera.yaw = was.yaw;
      view.pose(layersNow());
      showTime();
      setPlaying(was.playing);
    }
    updateButtons();
  }
}

const listed = () => [...$('files').options].map(({ value }) => files[Number(value)]).filter(item => (isGranny(item) || isKrabby(item)) && kindOf(item) !== 'animation');

// Converts every model in the list to GLB, in one ZIP file.
async function convertListed() {
  if (batching) {
    batching.stopped = true;
    return;
  }
  const items = listed(), made = [], failed = [], run = batching = { stopped: false };
  try {
    if (!items.length) {
      status('There are no GR2, GRN or PRO models in the list.');
      return;
    }
    if (!confirm(`Convert ${count(items.length, 'model')} in the list to GLB, in one ZIP file? Search or pick a kind first to convert fewer. Animations in separate files are not included.`)) return;
    updateButtons();
    for (const [i, item] of items.entries()) {
      if (run.stopped) break;
      status(`Converting ${i + 1} of ${items.length}: ${item.name}`);
      await new Promise(resolve => setTimeout(resolve));
      const known = cache.has(item);
      try {
        const model = await readModel(item);
        // The folders are kept, since many models can have the same name.
        const path = item.path.replace(/\.[^./]+$/, ''), name = made.some(other => other.name.toLowerCase() === `${path}.glb`.toLowerCase()) ? `${path}_${extensionOf(item.name)}.glb` : `${path}.glb`;
        if (hasShape(model)) made.push({ name, bytes: await ModelGLB.write(bothSides(item, model), model.animations) });
        else failed.push(item.name);
      } catch {
        failed.push(item.name);
      }
      if (!known && item !== file?.item && item !== stage?.item) cache.delete(item);
    }
    if (run.stopped) status('Stopped. Nothing was saved.');
    else if (made.length) download(MediaEditorTools.zipFiles(made), 'models.zip');
    if (!run.stopped) status(`Converted ${count(made.length, 'model')}.${failed.length ? ` Could not convert: ${failed.slice(0, 8).join(', ')}${failed.length > 8 ? ` and ${failed.length - 8} more` : ''}.` : ''}`);
  } catch (error) {
    status(`Convert failed: ${explain(error)}`);
  } finally {
    batching = null;
    updateButtons();
  }
}

async function reopen() {
  const next = opening, item = next?.inside ? fileAt(next.item.path) : file?.inside && !next ? file.item : null;
  if (files.includes(item)) await openItem(item, [], next ? null : stage && stateNow());
}

async function refresh() {
  try {
    if (!folder) return;
    await listFiles();
    await reopen();
  } catch (error) {
    status(explain(error));
  }
}

async function init() {
  try {
    view = ModelView.create($('view'));
    useSettings();
    showAnimations();
    showAbout();
    updateButtons();
    const saved = await GameFolder.get();
    folder = saved.handle;
    if (!folder) status('Choose a mod folder on the main page first.');
    else if (saved.granted) {
      await listFiles();
      await openLinked();
    }
    else {
      status(`Click anywhere to allow access to "${folder.name}".`);
      document.addEventListener('click', reconnect, { once: true });
    }
  } catch (error) {
    status(explain(error));
  }
}

const ACTIONS = {
  mendSave: saveMend,
  mendFit: () => {
    fits.set(moving, $('mendFit').checked);
    showMend();
    view.pose(layersNow());
  },
  snap: async () => download(new Uint8Array(await (await view.snap()).arrayBuffer()), `${stemOf(file.item.name)}.png`),
  film, convertListed, import: () => $('picker').click(), refresh, toGLB: () => openShare('glb'), toFBX: () => openShare('fbx'), toGR2: () => openGame('gr2'), toGRN: () => openGame('grn'), toPRO: () => openGame('pro'), front: () => view.focus(), play: togglePlay, blinkNow, frameBack: () => step(-1), frameOn: () => step(1),
  shareAll: () => sharing.items.forEach(({ box }) => { box.checked = true; }), shareNone: () => sharing.items.forEach(({ box }) => { box.checked = false; }), shareSave: () => share(true), shareSaveAs: () => share('choose'), shareDownload: () => share(false), shareClose: () => $('shareDialog').close(),
  previousAnimation: () => cycleAnimation(-1), nextAnimation: () => cycleAnimation(1),
  timeStart: () => seekTime(false), timeEnd: () => seekTime(true),
  gameSave: () => makeGame(true), gameDownload: () => makeGame(false), gameClose: () => $('gameDialog').close()
};
Object.entries(ACTIONS).forEach(([id, action]) => $(id).addEventListener('click', () => action()));
$('files').addEventListener('change', () => openItem(files[Number($('files').value)]));
$('findModel').addEventListener('input', showFiles);
$('modelChoice').addEventListener('change', chooseModel);
document.addEventListener('keydown', event => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f' && !document.querySelector('dialog[open]')) {
    event.preventDefault();
    $('findModel').focus();
    $('findModel').select();
  }
});
['shareDialog', 'gameDialog'].forEach(id => $(id).addEventListener('cancel', event => { if (busy) event.preventDefault(); }));
$('picker').addEventListener('change', () => openPicked($('picker').files));
$('newPicture').addEventListener('change', swapPicture);
$('kind').addEventListener('change', showFiles);
$('paint').addEventListener('change', () => setPaint($('paint').value));
$('lookFor').addEventListener('change', showLook);
$('lookPaint').addEventListener('click', () => addLook(null));
$('lookFile').addEventListener('click', () => $('lookPicture').click());
$('lookPicture').addEventListener('change', () => {
  const [picked] = $('lookPicture').files;
  $('lookPicture').value = '';
  if (picked) addLook(picked);
});
$('lookClose').addEventListener('click', () => $('lookDialog').close());
$('blinking').addEventListener('change', () => {
  view.wink(null);
  if (blinks) Object.assign(blinks, { now: null, forced: false, wait: 1 });
  view.pose(layersNow());
});
$('always').addEventListener('change', () => {
  if (blinks) blinks.wait = Math.min(blinks.wait, 1);
});
$('angle').addEventListener('change', () => lookFrom($('angle').value));
[...SAVED.map($), ...document.querySelectorAll('[data-layer]')].forEach(item => item.addEventListener('change', keepSettings));
$('turning').addEventListener('change', updateButtons);
$('turning').addEventListener('change', () => { if (!circling) circling = requestAnimationFrame(now => circle(now)); });
$('ground').addEventListener('change', () => view.set('ground', $('ground').value));
let pressed = null;
$('view').addEventListener('pointerdown', event => { pressed = event.button === 0 && !event.shiftKey ? [event.clientX, event.clientY] : null; });
$('view').addEventListener('pointerup', event => {
  if (!pressed || !stage || filming || Math.hypot(event.clientX - pressed[0], event.clientY - pressed[1]) > 4) return;
  const { left, top } = $('view').getBoundingClientRect();
  pickAt(event.clientX - left, event.clientY - top);
});
$('view').addEventListener('keydown', event => {
  if (!event.ctrlKey && !event.metaKey && !event.altKey && /^[1-6]$/.test(event.key)) {
    lookFrom(Object.keys(VIEWS)[Number(event.key) - 1]);
    return;
  }
  if (event.key === 'Escape') mark(null);
  if (event.key === 'Home' || event.key === 'End') {
    event.preventDefault();
    seekTime(event.key === 'End');
    return;
  }
  if (event.key === '[' || event.key === ']') {
    event.preventDefault();
    cycleAnimation(event.key === '[' ? -1 : 1);
    return;
  }
  if (event.key === ',' || event.key === '.') step(event.key === ',' ? -1 : 1);
  if (event.key !== ' ') return;
  event.preventDefault();
  if (!$('play').disabled) togglePlay();
});
document.addEventListener('dragover', event => {
  if (event.dataTransfer.types.includes('Files')) event.preventDefault();
});
document.addEventListener('drop', event => {
  if (!event.dataTransfer.files.length) return;
  event.preventDefault();
  if (!document.querySelector('dialog[open]')) openPicked(event.dataTransfer.files);
});
['animation', 'together'].forEach(id => $(id).addEventListener('change', () => pickAnimation(id)));
$('wear').addEventListener('change', addWorn);
$('costume').addEventListener('change', () => putOn(fileAt($('costume').value)));
$('mood').addEventListener('change', () => setMood($('mood').value === '' ? null : Number($('mood').value)));
$('useAs').addEventListener('change', showUse);
$('inHand').addEventListener('change', showBoneRow);
$('shownOn').addEventListener('change', standOn);
$('match').addEventListener('change', showUse);
$('time').addEventListener('input', () => {
  setPlaying(false);
  if (blinks) blinks.now = null;
  passed = Number($('time').value) * (moving ?? extra).duration;
  view.pose(layersNow());
  showTime();
});
document.querySelectorAll('[data-layer]').forEach(box => box.addEventListener('change', () => view.set(box.dataset.layer, box.checked)));

showModelChoices();
init();
