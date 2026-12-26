// PEBBLE PAINT PLUGIN: the drawing made in the settings page is published as
// an image source (category "image", item "drawing"), like the Image demo
// plugin. The stored master is the vector stroke list, so the bitmap is
// rasterized at exactly the size each consumer asks for.
const KEY = 'pebble-paint-plugin.v1';
const MAX_POINTS = 1200;

function validSize(w, h, max) {
  return Number.isInteger(w) && Number.isInteger(h) && w > 0 && h > 0 && w <= max && h <= max;
}

function validColor(value) {
  return typeof value === 'string' && /^[0-9a-f]{6}$/i.test(value);
}

// Pebble ARGB8: alpha 3 (opaque) plus 2 bits per channel.
function argb8(hex) {
  const n = parseInt(hex, 16);
  const channel = shift => Math.round(((n >> shift) & 255) / 85);
  return 192 | (channel(16) << 4) | (channel(8) << 2) | channel(0);
}

function decode(drawing) {
  if (!drawing || !Array.isArray(drawing.points) || drawing.points.length > MAX_POINTS ||
      !validColor(drawing.backgroundColor) || !validColor(drawing.color) ||
      !Number.isInteger(drawing.brushSize) || drawing.brushSize < 1 || drawing.brushSize > 8) {
    throw Error('Invalid drawing.');
  }
  for (const point of drawing.points) {
    if (point === null) continue;
    if (!Array.isArray(point) || point.length !== 4 ||
        !Number.isInteger(point[0]) || point[0] < 0 || point[0] > 254 ||
        !Number.isInteger(point[1]) || point[1] < 0 || point[1] > 254 ||
        !validColor(point[2]) ||
        !Number.isInteger(point[3]) || point[3] < 1 || point[3] > 8) {
      throw Error('Invalid drawing.');
    }
  }
  return drawing;
}

// Preserve common colors first, then spend remaining entries on contrasting
// detail. Same palette strategy as the Image demo plugin.
function distance(a, b) {
  function diff(shift) { return ((a >> shift) & 3) - ((b >> shift) & 3); }
  return 3 * diff(2) ** 2 + 2 * diff(4) ** 2 + diff(0) ** 2;
}

function indexColors(colors) {
  const count = new Uint32Array(256);
  for (const color of colors) count[color]++;
  const palette = count[0] ? [0] : [];
  const used = [];
  for (let i = 192; i < 256; i++) if (count[i]) used.push(i);
  const nearest = new Uint8Array(256);
  const error = new Uint8Array(256).fill(255);
  while (palette.length < 16) {
    let best = 0, score = 0;
    for (const c of used) {
      const next = Math.sqrt(count[c]) * error[c];
      if (next > score) { best = c; score = next; }
    }
    if (!score) break;
    for (const c of used) {
      const d = distance(c, best);
      if (d < error[c]) { error[c] = d; nearest[c] = palette.length; }
    }
    palette.push(best);
  }
  return { palette, nearest };
}

function stamp(colors, w, h, cx, cy, radius, color) {
  const x0 = Math.max(0, Math.floor(cx - radius));
  const x1 = Math.min(w - 1, Math.ceil(cx + radius));
  const y0 = Math.max(0, Math.floor(cy - radius));
  const y1 = Math.min(h - 1, Math.ceil(cy + radius));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = x - cx, dy = y - cy;
      if (dx * dx + dy * dy <= radius * radius) colors[y * w + x] = color;
    }
  }
}

function bitmap(drawing, w, h) {
  if (!validSize(w, h, 260)) throw Error('Invalid image dimensions.');
  decode(drawing);
  const colors = new Uint8Array(w * h).fill(argb8(drawing.backgroundColor));
  // Points are normalized to 0..254 on both axes; brush sizes are in pixels
  // of a 144-wide screen, scaled to the requested width.
  const brushScale = w / 144;
  let previous = null;
  for (const point of drawing.points) {
    if (!point) { previous = null; continue; }
    const x = point[0] * (w - 1) / 254;
    const y = point[1] * (h - 1) / 254;
    const radius = Math.max(0.5, point[3] * brushScale / 2);
    const color = argb8(point[2]);
    if (previous) {
      const steps = Math.max(1, Math.ceil(Math.hypot(x - previous.x, y - previous.y)));
      for (let i = 0; i <= steps; i++) {
        stamp(colors, w, h,
          previous.x + (x - previous.x) * i / steps,
          previous.y + (y - previous.y) * i / steps,
          radius, color);
      }
    } else {
      stamp(colors, w, h, x, y, radius, color);
    }
    previous = { x, y };
  }
  const { palette, nearest } = indexColors(colors);
  // First pixel in the high nibble. Each row starts at a byte boundary.
  let packed = '';
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x += 2) {
      const i = y * w + x;
      packed += String.fromCharCode((nearest[colors[i]] << 4) |
        (x + 1 < w ? nearest[colors[i + 1]] : 0));
    }
  }
  return { width: w, height: h, pixels: btoa(packed), palette: btoa(String.fromCharCode(...palette)) };
}

function saved() {
  try {
    const drawing = JSON.parse(localStorage.getItem(KEY));
    if (drawing) decode(drawing);
    return drawing;
  } catch (_) { return null; }
}

Pebble.registerSourceHandler(function (request, respond) {
  const drawing = saved();
  if (!drawing) return respond.data({ instances: [] });
  const props = { name: { shortText: { text: 'My drawing' } } };
  const size = request.iconPixelSize;
  if (size && (!request.properties || request.properties.includes('picture'))) {
    props.picture = { image: bitmap(drawing, size.w, size.h) };
  }
  respond.data({ instances: [{ instanceId: 'drawing', properties: props }] });
});

Pebble.registerConfigHandler(function (message, respond) {
  try {
    switch (message.type) {
      case 'load': return respond({ drawing: saved() });
      case 'preview': return respond({ bitmap: bitmap(message.drawing, message.w, message.h) });
      case 'save': {
        const { points, color, brushSize, backgroundColor } = message.drawing;
        const drawing = { points, color, brushSize, backgroundColor };
        decode(drawing);
        localStorage.setItem(KEY, JSON.stringify(drawing));
        break;
      }
      case 'remove': localStorage.removeItem(KEY); break;
      default: throw Error('Unknown request.');
    }
    Pebble.refreshSources(['image/drawing']);
    respond({ ok: true });
  } catch (e) {
    respond({ error: e.message || 'Could not update the drawing.' });
  }
});
