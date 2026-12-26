const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const manifest = require('../package.json').pebble;
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

function start(storage = new Map()) {
  let source, config;
  const refresh = [];
  vm.runInNewContext(read(manifest.plugin.script), {
    Pebble: {
      registerSourceHandler(fn) { source = fn; },
      registerConfigHandler(fn) { config = fn; },
      refreshSources(keys) { refresh.push(...keys); },
    },
    localStorage: {
      getItem: key => storage.get(key) ?? null,
      setItem: (key, data) => storage.set(key, data),
      removeItem: key => storage.delete(key),
    },
    btoa, atob,
  });
  function send(message) {
    let result;
    config(message, value => { result = value; });
    return result;
  }
  function request(iconPixelSize, properties) {
    let result;
    source({ category: 'image', item: 'drawing', iconPixelSize, properties },
      { data({ instances }) { result = instances[0]; } });
    return result;
  }
  return { refresh, send, request };
}

const drawing = {
  points: [[0, 0, 'ffffff', 3], [254, 254, 'ffffff', 3], null, [127, 127, 'ff0000', 8]],
  color: 'ffffff', brushSize: 3, backgroundColor: '000000',
};

function unpack({ pixels, palette, width, height }) {
  const raw = Buffer.from(pixels, 'base64'), table = Buffer.from(palette, 'base64');
  const stride = Math.ceil(width / 2);
  assert.equal(raw.length, stride * height);
  assert.ok(table.length >= 1 && table.length <= 16);
  return Array.from({ length: width * height }, (_, i) => {
    const x = i % width;
    const b = raw[Math.floor(i / width) * stride + (x >> 1)];
    const color = table[x % 2 ? b & 15 : b >> 4];
    assert.notEqual(color, undefined);
    return color;
  });
}

test('no instance until saved, save refreshes the stable source, removal survives restart', () => {
  const storage = new Map();
  const first = start(storage);
  assert.equal(first.request({ w: 10, h: 10 }), undefined);
  assert.equal(first.send({ type: 'save', drawing }).ok, true);
  assert.deepEqual(first.refresh, ['image/drawing']);
  const next = start(storage);
  assert.equal(JSON.stringify(next.send({ type: 'load' }).drawing), JSON.stringify(drawing));
  const instance = next.request({ w: 144, h: 168 });
  assert.equal(instance.instanceId, 'drawing');
  assert.equal(instance.properties.picture.image.width, 144);
  next.send({ type: 'remove' });
  assert.equal(start(storage).request({ w: 10, h: 10 }), undefined);
});

test('bitmap has background, stroke and dot colors at exact requested sizes', () => {
  const { send, request } = start();
  send({ type: 'save', drawing });
  for (const [w, h] of [[200, 228], [260, 260], [180, 180], [144, 168], [51, 29]]) {
    const image = request({ w, h }).properties.picture.image;
    assert.equal(image.width, w);
    assert.equal(image.height, h);
    const colors = new Set(unpack(image));
    assert.ok(colors.has(192)); // black background
    assert.ok(colors.has(255)); // white stroke
    assert.ok(colors.has(240)); // red dot
  }
});

test('only include a bitmap when the consumer asks for one with a pixel size', () => {
  const { request, send } = start();
  send({ type: 'save', drawing });
  assert.equal(request().properties.picture, undefined);
  assert.equal(request({ w: 10, h: 10 }, ['name']).properties.picture, undefined);
  assert.equal(request({ w: 10, h: 10 }, ['picture']).properties.picture.image.width, 10);
});

test('malformed drawings cannot replace the published one', () => {
  const { send, request } = start();
  send({ type: 'save', drawing });
  for (const bad of [null, { ...drawing, backgroundColor: 'x' },
      { ...drawing, points: [[999, 0, 'ffffff', 3]] },
      { ...drawing, points: [[0, 0, 'ffffff', 99]] }]) {
    assert.ok(send({ type: 'save', drawing: bad }).error);
  }
  assert.ok(request({ w: 10, h: 10 }));
});
