const test = require('node:test');
const assert = require('node:assert/strict');
const { createCommands } = require('../src/commands');
const { pickFood, hasFood, HUNGRY_AT } = require('../src/survival');

function fixture(prefix = '!') {
  const calls = [];
  const move = Object.fromEntries(['follow','stay','farm','fish','wander'].map(k => [k, (...args) => { calls.push([k, ...args]); return true; }]));
  move.getMode = () => 'stay';
  const bot = { chat: s => calls.push(['chat', s]) };
  const tell = { toPlayer: (...a) => calls.push(['reply', ...a]) };
  const commands = createCommands({ bot, config: { username: 'Bot', owners: ['Owner','Second'], chatPrefix: prefix }, memory: {}, saveMemory() {}, helpers: { getBehavior: () => move }, tell });
  return { calls, commands };
}
test('say treats command-like text as text', () => {
  const { calls, commands } = fixture();
  commands.handleCommand('Owner', '!say test !follow');
  assert.deepEqual(calls, [['chat', 'test !follow']]);
});
test('second owner can follow', () => {
  const { calls, commands } = fixture();
  commands.handleCommand('second', '!follow');
  assert.equal(calls[0][0], 'follow');
});
test('custom prefix and case', () => {
  const { calls, commands } = fixture('.');
  commands.handleCommand('Owner', '.FARM');
  assert.equal(calls[0][0], 'farm');
});
test('ordinary player does not execute commands', () => {
  const { calls, commands } = fixture();
  commands.handleCommand('Other', '!farm');
  assert.deepEqual(calls, []);
});
test('food selection respects hunger threshold and avoids excluded foods', () => {
  const bot = { food: HUNGRY_AT, registry: { foodsByName: { carrot: { foodPoints: 3 }, pufferfish: { foodPoints: 1 } } }, inventory: { items: () => [{name:'pufferfish'}, {name:'carrot'}] } };
  assert.equal(pickFood(bot).name, 'carrot');
  assert.equal(hasFood(bot), true);
});
