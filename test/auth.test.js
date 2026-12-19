const test = require('node:test');
const assert = require('node:assert/strict');
const { createAuth } = require('../src/auth');

function setup(cfg = {}) {
  const sent = [];
  const bot = { chat: s => sent.push(s) };
  const auth = createAuth({ bot, config: { password: 'pw', autoLogin: true, autoRegister: true, ...cfg }, log() {}, retryMs: 50, minGapMs: 0 });
  return { sent, auth };
}
const wait = ms => new Promise(r => setTimeout(r, ms));

test('logs in on a login prompt', async () => {
  const { sent, auth } = setup();
  auth.onMessage('Zaloguj się: /login <hasło>');
  await wait(1000);
  assert.deepEqual(sent, ['/login pw']);
});
test('registers when server says not registered', async () => {
  const { sent, auth } = setup();
  auth.onMessage('Zarejestruj się: /register <hasło> <hasło>');
  await wait(1000);
  assert.deepEqual(sent, ['/register pw pw']);
});
test('prompt with both /login and /register logs in first', async () => {
  const { sent, auth } = setup();
  auth.onMessage('Please /login or /register');
  await wait(1000);
  assert.deepEqual(sent, ['/login pw']);
});
test('retries /login when server is silent, stops after success', async () => {
  const { sent, auth } = setup();
  auth.start(10);
  await wait(300);
  assert.ok(sent.length >= 2);
  auth.onMessage('Zalogowano pomyślnie!');
  const n = sent.length;
  await wait(300);
  assert.equal(sent.length, n);
  assert.ok(auth.isDone());
});
test('welcome text with "pomyślnie" and a prompt is not success', async () => {
  const { auth } = setup();
  auth.onMessage('Pomyślnie dołączyłeś. Zaloguj się: /login <hasło>');
  assert.equal(auth.isDone(), false);
  auth.stop();
});
test('no password -> sends nothing', async () => {
  const { sent, auth } = setup({ password: '' });
  auth.onMessage('/login');
  await wait(1000);
  assert.deepEqual(sent, []);
});
