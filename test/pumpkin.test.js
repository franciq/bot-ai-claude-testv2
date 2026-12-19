const test = require('node:test');
const assert = require('node:assert/strict');
const { Vec3 } = require('vec3');
const { farmStep } = require('../src/farm');

function world(blocks, { failGoto = false } = {}) {
  const map = new Map(Object.entries(blocks));
  const k = p => `${p.x},${p.y},${p.z}`;
  const calls = { dug: [], goto: [] };
  const ids = { pumpkin: 1, wheat: 2, carrots: 3, potatoes: 4, beetroots: 5, sugar_cane: 6, farmland: 7 };
  const mk = (pos, name) => ({ name, position: pos, getProperties: () => ({}) });
  const bot = {
    entity: { position: new Vec3(0, 64, 0), yaw: 0, pitch: 0, height: 1.62 },
    registry: { blocksByName: Object.fromEntries(Object.entries(ids).map(([n, id]) => [n, { id }])) },
    inventory: { emptySlotCount: () => 20, items: () => [] },
    pathfinder: { goto: async g => { calls.goto.push(g); if (failGoto) throw new Error('no path'); } },
    findBlocks: ({ matching, count = 1 }) => [...map.keys()]
      .filter(key => matching.includes(ids[map.get(key)]))
      .map(key => new Vec3(...key.split(',').map(Number)))
      .sort((a, b) => a.distanceTo(bot.entity.position) - b.distanceTo(bot.entity.position))
      .slice(0, count),
    blockAt: p => { const n = map.get(k(p)); return n ? mk(p, n) : null; },
    look: async () => {},
    equip: async () => {},
    dig: async b => { calls.dug.push(k(b.position)); map.delete(k(b.position)); },
  };
  return { bot, calls };
}

test('harvests a pumpkin next to an attached stem, even behind many decorative pumpkins', async () => {
  const blocks = {};
  for (let i = 0; i < 100; i++) blocks[`${1 + (i % 10)},64,${-5 - Math.floor(i / 10)}`] = 'pumpkin'; // dekoracje bliżej
  blocks['10,64,10'] = 'pumpkin';
  blocks['11,64,10'] = 'attached_pumpkin_stem';
  const { bot, calls } = world(blocks);
  assert.equal(await farmStep(bot), true);
  assert.deepEqual(calls.dug, ['10,64,10']);
});

test('does not touch pumpkins without a stem', async () => {
  const { bot, calls } = world({ '3,64,3': 'pumpkin' });
  assert.equal(await farmStep(bot), false);
  assert.deepEqual(calls.dug, []);
});

test('an unreachable pumpkin is skipped, farmStep does not throw', async () => {
  const { bot, calls } = world({ '3,64,3': 'pumpkin', '4,64,3': 'attached_pumpkin_stem' }, { failGoto: true });
  assert.equal(await farmStep(bot), true);
  assert.deepEqual(calls.dug, []);
  // drugi raz ta sama dynia jest pomijana, nie blokuje reszty
  assert.equal(await farmStep(bot), false);
});
