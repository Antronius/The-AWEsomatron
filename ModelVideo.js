const ModelVideo = (() => {
  const RATE = 30;

  function joined(pieces) {
    const out = new Uint8Array(pieces.reduce((sum, piece) => sum + piece.length, 0));
    let at = 0;
    for (const piece of pieces) {
      out.set(piece, at);
      at += piece.length;
    }
    return out;
  }

  function number(value) {
    const bytes = [];
    do {
      bytes.unshift(value % 256);
      value = Math.floor(value / 256);
    } while (value);
    return Uint8Array.from(bytes);
  }

  // One WebM element: its id, its size in eight bytes, and what is in it.
  function element(id, ...content) {
    const body = joined(content.map(item => typeof item === 'number' ? number(item) : typeof item === 'string' ? new TextEncoder().encode(item) : item)), size = new Uint8Array(8);
    new DataView(size.buffer).setUint32(4, body.length);
    size[0] = 1;
    return joined([number(id), size, body]);
  }

  function float(value) {
    const bytes = new Uint8Array(8);
    new DataView(bytes.buffer).setFloat64(0, value);
    return bytes;
  }

  // Frames are { time, key, bytes } with the time in milliseconds. The first one must be a key frame.
  function webm(frames, width, height, duration) {
    const head = element(0x1A45DFA3, element(0x4286, 1), element(0x42F7, 1), element(0x42F2, 4), element(0x42F3, 8), element(0x4282, 'webm'), element(0x4287, 2), element(0x4285, 2));
    const info = element(0x1549A966, element(0x2AD7B1, 1000000), element(0x4489, float(duration)), element(0x4D80, 'AWEsomatron'), element(0x5741, 'AWEsomatron'));
    const tracks = element(0x1654AE6B, element(0xAE, element(0xD7, 1), element(0x73C5, 1), element(0x83, 1), element(0x9C, 0), element(0x86, 'V_VP8'), element(0xE0, element(0xB0, width), element(0xBA, height))));
    const groups = [], clusters = [], cues = [];
    for (const frame of frames) {
      if (frame.key) groups.push([]);
      groups.at(-1).push(frame);
    }
    let at = info.length + tracks.length;
    for (const group of groups) {
      const start = group[0].time, cluster = element(0x1F43B675, element(0xE7, start), ...group.map(({ time, key, bytes }) => element(0xA3, Uint8Array.of(0x81, time - start >> 8, time - start & 255, key ? 0x80 : 0), bytes)));
      cues.push(element(0xBB, element(0xB3, start), element(0xB7, element(0xF7, 1), element(0xF1, at))));
      clusters.push(cluster);
      at += cluster.length;
    }
    return joined([head, element(0x18538067, info, tracks, ...clusters, element(0x1C53BB6B, ...cues))]);
  }

  // Makes a video of "count" pictures. "draw" gets the number of each and returns a canvas. Gives null when "stopped" says so.
  async function make({ width, height, count, draw, stopped, progress }) {
    const config = { codec: 'vp8', width, height, bitrate: 12e6, framerate: RATE, hardwareAcceleration: 'prefer-software' };
    if (!window.VideoEncoder || !(await VideoEncoder.isConfigSupported(config)).supported) throw new Error('This browser cannot save videos.');
    const frames = [], canvas = Object.assign(document.createElement('canvas'), { width, height }), flat = canvas.getContext('2d', { alpha: false });
    let failed = null;
    const encoder = new VideoEncoder({
      output: chunk => {
        const bytes = new Uint8Array(chunk.byteLength);
        chunk.copyTo(bytes);
        frames.push({ time: Math.round(chunk.timestamp / 1000), key: chunk.type === 'key', bytes });
      },
      error: error => { failed = error; }
    });
    try {
      encoder.configure(config);
      for (let i = 0; i < count; i++) {
        flat.drawImage(draw(i), 0, 0, width, height);
        const picture = new VideoFrame(canvas, { timestamp: Math.round(i * 1e6 / RATE), duration: Math.round(1e6 / RATE) });
        encoder.encode(picture, { keyFrame: i % RATE === 0 });
        picture.close();
        progress(i + 1);
        do await new Promise(resolve => setTimeout(resolve)); while (encoder.encodeQueueSize > 4 && !failed && !stopped());
        if (failed) throw failed;
        if (stopped()) return null;
      }
      await encoder.flush();
      return webm(frames, width, height, count * 1000 / RATE);
    } finally {
      if (encoder.state !== 'closed') encoder.close();
    }
  }

  return { version: 56, RATE, make };
})();
