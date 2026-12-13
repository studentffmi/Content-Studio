// Exercise the real page and Google popup through the local Auth and Firestore
// emulators. No deployment, user data, production endpoints or real credentials.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {initializeTestEnvironment} from '@firebase/rules-unit-testing';
import {doc, setDoc} from 'firebase/firestore';
import {chromium} from 'playwright-core';

const projectId = 'demo-content-studio';
const email = 'owner@example.invalid';

test('Google popup, denial, owner sync, import, edit, reload and logout', {timeout: 100000}, async t => {
  assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST, '127.0.0.1:9099');
  assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:8080');
  const env = await initializeTestEnvironment({projectId,
    firestore: {host: '127.0.0.1', port: 8080}});
  t.after(() => env.cleanup());
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), 'settings', 'owner'), {email}));

  const files = new Map();
  for (const name of ['index.html', 'session.js', 'planner.js', 'manifest.webmanifest', 'icon.svg']) {
    files.set('/' + name, await readFile(new URL('../' + name, import.meta.url), 'utf8'));
  }
  const config = {projectId, authDomain: projectId + '.firebaseapp.com', apiKey: 'demo', appId: '1:123:web:local'};
  files.set('/config.js', 'export const firebaseConfig = ' + JSON.stringify(config));
  const pageSource = files.get('/index.html');
  const init = 'db = api.getFirestore(app);';
  assert.ok(pageSource.includes(init));
  files.set('/index.html', pageSource.replace(init, `
    authSDK.connectAuthEmulator(auth, 'http://127.0.0.1:9099');
    db = api.getFirestore(app);
    api.connectFirestoreEmulator(db, '127.0.0.1', 8080);
  `));
  const server = createServer((req, res) => {
    if (!files.has(req.url)) return res.writeHead(404).end();
    const types = {html: 'text/html', js: 'text/javascript', webmanifest: 'application/manifest+json', svg: 'image/svg+xml'};
    res.setHeader('Content-Type', types[req.url.split('.').at(-1)] + '; charset=utf-8');
    res.end(files.get(req.url));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const browser = await chromium.launch({channel: 'chrome', headless: true});
  t.after(() => browser.close());
  const page = await browser.newPage({viewport: {width: 390, height: 844}});
  page.setDefaultTimeout(15000);
  page.on('pageerror', error => console.error(error.message));
  page.on('requestfailed', req => console.error('Failed request', new URL(req.url()).pathname, req.failure()?.errorText));
  await page.goto('http://127.0.0.1:' + server.address().port + '/index.html');
  async function login(address) {
    const open = page.waitForEvent('popup');
    await page.locator('#login').click();
    const popup = await open;
    await popup.waitForURL('http://127.0.0.1:9099/**');
    await popup.locator('#add-account-button').click();
    await popup.locator('#email-input').fill(address);
    await popup.locator('#sign-in').click();
  }
  const workspace = page.locator('#app');
  await login('someone@example.invalid');
  await page.getByText(/не має доступу/).waitFor();
  assert.ok(await workspace.isHidden());
  await login(email);
  await workspace.waitFor();
  await page.locator('#start').fill('2026-12-13');
  page.once('dialog', dialog => dialog.accept());
  const items = Array.from({length: 78}, (_, i) => ({
    offset: i % 30, title: 'Item ' + i, text: 'Sample', kind: 'story',
    state: 'planned', format: '', visual: ''
  }));
  await page.locator('#file').setInputFiles({name: 'test.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({items}))});
  await page.locator('#importStatus').filter({hasText: '78'}).waitFor();
  await page.locator('#items article').first().getByText('Редагувати').click();
  await page.locator('#title').fill('Edited item');
  await page.locator('#save').click();
  await page.locator('#editor').waitFor({state: 'hidden'});
  const completed = page.locator('#items article').filter({has: page.getByRole('heading', {name: 'Edited item', exact: true})}).getByRole('checkbox');
  await completed.check();
  await page.locator('#progressCount').filter({hasText: 'Опубліковано 1 із'}).waitFor();
  await page.locator('#sync').filter({hasText: 'Синхронізовано'}).waitFor();
  await page.reload();
  await workspace.waitFor();
  // Navigate from the actual current month to the fixed test month.
  const now = new Date();
  const change = (2026 - now.getFullYear()) * 12 + 11 - now.getMonth();
  for (let i = 0; i < Math.abs(change); i++) await page.locator(change < 0 ? '#prev' : '#next').click();
  await page.locator('#all').click();
  await page.getByText('Edited item', {exact: true}).waitFor();
  assert.ok(await completed.isChecked());
  await completed.uncheck();
  await page.locator('#progressCount').filter({hasText: 'Опубліковано 0 із'}).waitFor();
  await page.locator('#sync').filter({hasText: 'Синхронізовано'}).waitFor();
  await page.locator('#logout').click();
  await page.locator('#login:enabled').waitFor();
  assert.ok(await workspace.isHidden());
  assert.equal(await page.locator('#items article').count(), 0);
});
