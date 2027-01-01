// Changes the samples of WAV files for the Audio Editor. A sound is { rate, channels, bits, samples }, where the samples are numbers
// from -1 to 1 with the channels one after the other. Places in a sound are counted in frames, which have one sample for each channel.
const SoundTools = (() => {
  // How a whole number is stored: [bytes, what 1 is, read, write]. Sounds with 8 bits have silence at 128.
  const DEPTHS = {
    8: [1, 128, (view, at) => view.getUint8(at) - 128, (view, at, value) => view.setUint8(at, value + 128)],
    16: [2, 32768, (view, at) => view.getInt16(at, true), (view, at, value) => view.setInt16(at, value, true)],
    24: [3, 8388608, (view, at) => view.getInt8(at + 2) * 65536 + view.getUint16(at, true), (view, at, value) => {
      view.setInt8(at + 2, value >> 16);
      view.setUint16(at, value & 0xffff, true);
    }],
    32: [4, 2147483648, (view, at) => view.getInt32(at, true), (view, at, value) => view.setInt32(at, value, true)]
  };
  const codes = text => Array.from(text, letter => letter.charCodeAt(0));

  // The chunks of a WAV file, or null when it is another kind of file: { format, channels, rate, bits, start, length, frames, seconds }.
  function info(bytes) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), is = (at, text) => at + 4 <= bytes.length && codes(text).every((code, i) => bytes[at + i] === code);
    if (!is(0, 'RIFF') || !is(8, 'WAVE')) return null;
    let found = null;
    for (let at = 12; at + 8 <= bytes.length;) {
      const size = view.getUint32(at + 4, true);
      if (is(at, 'fmt ') && at + 24 <= bytes.length) found = { format: view.getUint16(at + 8, true), channels: view.getUint16(at + 10, true), rate: view.getUint32(at + 12, true), speed: view.getUint32(at + 16, true), bits: view.getUint16(at + 22, true), start: 0, length: 0, frames: 0, seconds: 0 };
      else if (is(at, 'data') && found) {
        const length = Math.min(size, bytes.length - at - 8), frame = found.channels * found.bits / 8;
        return { ...found, start: at + 8, length, frames: found.format === 1 && frame ? Math.floor(length / frame) : 0, seconds: found.speed ? length / found.speed : 0 };
      }
      at += 8 + size + (size & 1);
    }
    return found;
  }

  // Gives null for sounds that are packed in some way. The browser must unpack those first.
  function read(bytes) {
    const about = info(bytes);
    if (about?.format !== 1 || !DEPTHS[about.bits] || !about.channels || !about.start) return null;
    const { rate, channels, bits, start, frames } = about, [size, whole, get] = DEPTHS[bits], view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), samples = new Float64Array(frames * channels);
    // Nearly every sound has 16 bits, and music is long, so those are read and written as a whole.
    if (bits === 16) {
      const values = new Int16Array(bytes.slice(start, start + samples.length * 2).buffer);
      for (let i = 0; i < samples.length; i++) samples[i] = values[i] / 32768;
    } else for (let i = 0; i < samples.length; i++) samples[i] = get(view, start + i * size) / whole;
    return { rate, channels, bits, samples };
  }

  function write({ rate, channels, bits, samples }) {
    const [size, whole, , put] = DEPTHS[bits], length = samples.length * size, bytes = new Uint8Array(44 + length + (length & 1)), view = new DataView(bytes.buffer);
    [[0, 'RIFF'], [8, 'WAVEfmt '], [36, 'data']].forEach(([at, text]) => bytes.set(codes(text), at));
    [[4, bytes.length - 8], [16, 16], [24, rate], [28, rate * channels * size], [40, length]].forEach(([at, value]) => view.setUint32(at, value, true));
    [[20, 1], [22, channels], [32, channels * size], [34, bits]].forEach(([at, value]) => view.setUint16(at, value, true));
    if (bits === 16) {
      const values = new Int16Array(bytes.buffer, 44, samples.length);
      for (let i = 0; i < samples.length; i++) values[i] = Math.max(-32768, Math.min(32767, Math.round(samples[i] * 32768)));
    } else for (let i = 0; i < samples.length; i++) put(view, 44 + i * size, Math.max(-whole, Math.min(whole - 1, Math.round(samples[i] * whole))));
    return bytes;
  }

  const framesIn = ({ channels, samples }) => samples.length / channels;
  const keep = (sound, from, to) => ({ ...sound, samples: sound.samples.slice(from * sound.channels, to * sound.channels) });

  function remove(sound, from, to) {
    const { channels, samples } = sound, start = samples.subarray(0, from * channels), end = samples.subarray(to * channels), joined = new Float64Array(start.length + end.length);
    joined.set(start);
    joined.set(end, start.length);
    return { ...sound, samples: joined };
  }

  // The loudest sample, from 0 to 1.
  function peak({ channels, samples }, from, to) {
    let most = 0;
    for (let i = from * channels; i < to * channels; i++) if (Math.abs(samples[i]) > most) most = Math.abs(samples[i]);
    return most;
  }

  // "strength" gives what to multiply with for a part of the way from 0 to 1.
  function shape(sound, from, to, strength) {
    const { channels } = sound, samples = sound.samples.slice(), last = Math.max(1, to - from - 1);
    for (let frame = from; frame < to; frame++) {
      const times = strength((frame - from) / last);
      for (let k = 0; k < channels; k++) samples[frame * channels + k] *= times;
    }
    return { ...sound, samples };
  }

  // Makes it louder or softer, but never so loud that the tops are cut off. Gives null when it cannot be louder.
  const LOUDEST = 0.99;
  function volume(sound, from, to, times) {
    const top = peak(sound, from, to), possible = top ? Math.min(times, LOUDEST / top) : 1;
    return times > 1 && possible < 1.01 ? null : shape(sound, from, to, () => possible);
  }

  // The lowest and highest sample for every column of a drawing of the frames "first" to "last".
  function outline({ channels, samples }, width, first = 0, last = samples.length / channels) {
    const frames = last - first, lows = new Float32Array(width), highs = new Float32Array(width);
    for (let x = 0; x < width; x++) {
      const from = Math.floor(first + x * frames / width) * channels, to = Math.max(from + channels, Math.floor(first + (x + 1) * frames / width) * channels);
      for (let i = from; i < to && i < samples.length; i++) {
        if (samples[i] < lows[x]) lows[x] = samples[i];
        if (samples[i] > highs[x]) highs[x] = samples[i];
      }
    }
    return { lows, highs };
  }

  // Every channel as a list of its own, and back.
  const split = ({ channels, samples }) => Array.from({ length: channels }, (_, k) => {
    const list = new Float64Array(samples.length / channels);
    for (let i = 0, at = k; i < list.length; i++, at += channels) list[i] = samples[at];
    return list;
  });
  function weave(sound, lists) {
    const channels = lists.length, samples = new Float64Array(lists[0].length * channels);
    lists.forEach((list, k) => { for (let i = 0; i < list.length; i++) samples[i * channels + k] = list[i]; });
    return { ...sound, channels, samples };
  }

  // Puts other samples in the place of the frames "from" to "to". They must have the same channels.
  function splice(sound, from, to, samples) {
    const { channels } = sound, start = sound.samples.subarray(0, from * channels), end = sound.samples.subarray(to * channels), joined = new Float64Array(start.length + samples.length + end.length);
    joined.set(start);
    joined.set(samples, start.length);
    joined.set(end, start.length + samples.length);
    return { ...sound, samples: joined };
  }

  // Changes only a part. "change" gets its channels one by one, and may give back another length.
  const changePart = (sound, from, to, change) => splice(sound, from, to, weave(sound, split(keep(sound, from, to)).map(change)).samples);

  // Reads a list at "times" the speed. Between two samples it uses the four around, and what is too high for the new speed is taken away first.
  function resample(list, times, length = Math.max(1, Math.round(list.length / times))) {
    const source = times > 1.01 ? lowPass(lowPass(list, 0.45 / times), 0.45 / times) : list, out = new Float64Array(length), end = source.length - 1;
    for (let i = 0; i < length; i++) {
      const place = i * times, k = Math.min(end, Math.floor(place)), t = place - k, a = source[k ? k - 1 : 0], b = source[k], c = source[k < end ? k + 1 : end], d = source[k + 2 < end ? k + 2 : end];
      out[i] = b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
    }
    return out;
  }

  // Filters. "cut" is the frequency as a part of the rate.
  function filter(list, [b0, b1, b2, a1, a2]) {
    const out = new Float64Array(list.length);
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < list.length; i++) {
      const x = list[i], y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
      x2 = x1;
      x1 = x;
      y2 = y1;
      out[i] = y1 = y;
    }
    return out;
  }
  function pass(list, cut, isHigh) {
    const turn = 2 * Math.PI * Math.min(0.49, cut), cos = Math.cos(turn), alpha = Math.sin(turn) / Math.SQRT2, a0 = 1 + alpha, b = (isHigh ? 1 + cos : 1 - cos) / 2 / a0;
    return filter(list, [b, isHigh ? -2 * b : 2 * b, b, -2 * cos / a0, (1 - alpha) / a0]);
  }
  const lowPass = (list, cut) => pass(list, cut, false), highPass = (list, cut) => pass(list, cut, true);

  // The same sound with another rate or number of channels.
  function convert(sound, { rate = sound.rate, channels = sound.channels, bits = sound.bits }) {
    let lists = split(sound);
    if (channels === 1 && lists.length > 1) lists = [lists[0].map((_, i) => lists.reduce((sum, list) => sum + list[i], 0) / lists.length)];
    else if (channels !== lists.length) lists = Array.from({ length: channels }, (_, k) => lists[Math.min(k, lists.length - 1)]);
    if (rate !== sound.rate) lists = lists.map(list => resample(list, sound.rate / rate));
    return { ...weave(sound, lists), rate, bits };
  }

  // Puts another sound in the place of the frames "from" to "to". It gets the rate and channels of this one.
  const insert = (sound, from, to, other) => splice(sound, from, to, convert(other, sound).samples);

  // Lays another sound over this one. The sound gets longer when it needs to, and softer when it would be too loud.
  function mix(sound, from, other, strength = 1) {
    const { channels } = sound, { samples: added } = convert(other, sound), samples = new Float64Array(Math.max(sound.samples.length, from * channels + added.length));
    samples.set(sound.samples);
    for (let i = 0; i < added.length; i++) samples[from * channels + i] += added[i] * strength;
    return fit({ ...sound, samples });
  }

  function fit(sound) {
    const top = peak(sound, 0, framesIn(sound));
    return top > 1 ? shape(sound, 0, framesIn(sound), () => LOUDEST / top) : sound;
  }

  const silence = (sound, at, seconds) => splice(sound, at, at, new Float64Array(Math.round(seconds * sound.rate) * sound.channels));
  const reverse = (sound, from, to) => changePart(sound, from, to, list => list.slice().reverse());
  // Faster is also higher, as with a tape.
  const speed = (sound, from, to, times) => changePart(sound, from, to, list => resample(list, times));

  // Another speed with the same pitch: short pieces are taken from the sound at the new speed and faded into each other,
  // each one from the place near there that fits best with the one before. All channels use the same places.
  function tempo(sound, from, to, times) {
    const lists = split(keep(sound, from, to)), frames = to - from, size = Math.max(32, Math.round(sound.rate * 0.04)), half = size >> 1, reach = Math.round(sound.rate * 0.012), length = Math.max(1, Math.round(frames / times));
    if (frames < size * 2) return speed(sound, from, to, times);
    const all = lists.length > 1 ? lists[0].map((_, i) => lists.reduce((sum, list) => sum + list[i], 0)) : lists[0], out = lists.map(() => new Float64Array(length + size)), fade = Float64Array.from({ length: half }, (_, i) => 0.5 - 0.5 * Math.cos(Math.PI * (i + 0.5) / half)), thin = Math.max(1, Math.round(sound.rate / 7000)), shape = Float64Array.from({ length: size }, (_, i) => i < half ? fade[i] : 1 - fade[i - half]);
    let last = 0;
    for (let at = 0; at < length; at += half) {
      const wish = Math.round(at * times), next = last + half;
      let best = Math.max(0, Math.min(frames - size, wish)), most = -Infinity;
      if (at) for (let place = Math.max(0, wish - reach); place <= Math.min(frames - size, wish + reach); place += thin) {
        let same = 0, much = 1e-9;
        for (let i = 0, end = Math.min(half, frames - next); i < end; i += thin) {
          const value = all[place + i];
          same += value * all[next + i];
          much += value * value;
        }
        const score = same / Math.sqrt(much);
        if (score > most) [most, best] = [score, place];
      }
      lists.forEach((list, k) => {
        const target = out[k];
        for (let i = 0; i < size; i++) target[at + i] += list[best + i] * (at || i >= half ? shape[i] : 1);
      });
      last = best;
    }
    return splice(sound, from, to, weave(sound, out.map(list => list.subarray(0, length))).samples);
  }

  // Higher or lower by half tones, with the same length.
  function pitch(sound, from, to, tones) {
    const times = 2 ** (tones / 12), part = keep(sound, from, to), slow = tempo(part, 0, to - from, 1 / times);
    return splice(sound, from, to, weave(sound, split(slow).map(list => resample(list, times, to - from))).samples);
  }

  // Every repeat is softer than the one before. The sound gets longer when they go on after its end.
  function echo(sound, from, to, seconds, strength) {
    const { channels } = sound, part = keep(sound, from, to).samples, step = Math.max(1, Math.round(seconds * sound.rate)) * channels, times = Math.min(40, Math.ceil(Math.log(0.01) / Math.log(strength))), samples = new Float64Array(Math.max(sound.samples.length, from * channels + part.length + step * times));
    samples.set(sound.samples);
    for (let n = 1, much = strength; n <= times; n++, much *= strength) for (let i = 0, at = from * channels + step * n; i < part.length; i++) samples[at + i] += part[i] * much;
    return trim(fit({ ...sound, samples }), 0.002, framesIn(sound));
  }

  const muffle = (sound, from, to, hertz) => changePart(sound, from, to, list => lowPass(lowPass(list, hertz / sound.rate), hertz / sound.rate));
  // As a voice in a telephone or a radio: only the middle of the sound.
  const phone = (sound, from, to) => changePart(sound, from, to, list => lowPass(highPass(highPass(list, 500 / sound.rate), 500 / sound.rate), 2800 / sound.rate));

  // The frames of the first and the last sample that can be heard, or null.
  function heard({ channels, samples }, quiet = 0.01) {
    let first = 0, last = samples.length - 1;
    while (first <= last && Math.abs(samples[first]) < quiet) first++;
    while (last > first && Math.abs(samples[last]) < quiet) last--;
    return first > last ? null : { from: Math.floor(first / channels), to: Math.floor(last / channels) + 1 };
  }

  // Cuts off the silent end, but never before "least".
  function trim(sound, quiet, least) {
    const end = Math.max(least, heard(sound, quiet)?.to ?? 0);
    return end < framesIn(sound) ? keep(sound, 0, end) : sound;
  }

  return { convert, insert, mix, silence, reverse, speed, tempo, pitch, echo, muffle, phone, heard, info, read, write, framesIn, keep, remove, volume, fadeIn: (sound, from, to) => shape(sound, from, to, part => part), fadeOut: (sound, from, to) => shape(sound, from, to, part => 1 - part), outline };
})();
