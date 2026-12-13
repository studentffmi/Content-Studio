import {readFile} from 'node:fs/promises';
import {test, before, after} from 'node:test';
import {initializeTestEnvironment, assertFails, assertSucceeds} from '@firebase/rules-unit-testing';
import {collection, deleteDoc, doc, getDoc, getDocs, serverTimestamp, setDoc, updateDoc, writeBatch} from 'firebase/firestore';

let env;
const email = 'person@example.invalid';
const owner = 'example-owner';
const record = (db, uid = owner) => doc(db, 'studios', uid, 'items', 'example');
const items = (db, uid = owner) => collection(db, 'studios', uid, 'items');
const settings = db => doc(db, 'settings', 'owner');
const data = () => ({
  date: '2026-12-13', kind: 'post', state: 'planned', title: 'Test',
  text: '', visual: '', format: '', updatedAt: serverTimestamp()
});
function account(id = owner, overrides = {}) {
  return env.authenticatedContext(id, {
    email, email_verified: true, firebase: {sign_in_provider: 'google.com', identities: {}}, ...overrides
  }).firestore();
}

before(async () => {
  const host = process.env.FIRESTORE_EMULATOR_HOST;
  if (!/^127\.0\.0\.1:[0-9]+$/.test(host || '')) throw Error('Start the local Firestore emulator first.');
  env = await initializeTestEnvironment({
    projectId: 'demo-content-studio',
    firestore: {host: '127.0.0.1', port: Number(host.split(':')[1]),
      rules: await readFile(new URL('../firestore.rules', import.meta.url), 'utf8')}
  });
  await env.clearFirestore();
});
after(async () => { await env?.cleanup(); });

test('missing owner fails closed, then an admin can provision the one allowed address', async () => {
  const db = account();
  await assertFails(getDocs(items(db)));
  await assertFails(setDoc(settings(db), {email}));
  await env.withSecurityRulesDisabled(ctx => setDoc(settings(ctx.firestore()), {email}));
  await assertSucceeds(getDocs(items(db)));
  await assertFails(getDoc(settings(db)));
  await assertFails(setDoc(settings(db), {email: 'other@example.invalid'}));
  await assertFails(deleteDoc(settings(db)));
});

test('valid server reads, creates, updates, deletes and full-sized plan import', async () => {
  const db = account();
  await assertSucceeds(setDoc(record(db), data()));
  await assertSucceeds(getDoc(record(db)));
  await assertSucceeds(updateDoc(record(db), {state: 'published', updatedAt: serverTimestamp()}));
  const batch = writeBatch(db);
  for (let i = 0; i < 78; i++) batch.set(doc(items(db)), data());
  await assertSucceeds(batch.commit());
  await assertSucceeds(getDocs(items(db)));
  await assertSucceeds(deleteDoc(record(db)));
});

test('a different user, provider, unverified address or anonymous session cannot read or write', async () => {
  const other = account('other', {email: 'other@example.invalid'});
  for (const [db, uid] of [
    [env.unauthenticatedContext().firestore(), owner], [other, owner], [other, 'other'],
    [account(owner, {email_verified: false}), owner], [account(owner, {email: 'other@example.invalid'}), owner],
    [account(owner, {firebase: {sign_in_provider: 'password', identities: {}}}), owner],
    [account(), 'other']
  ]) {
    await assertFails(getDocs(items(db, uid)));
    await assertFails(getDoc(record(db, uid)));
    await assertFails(setDoc(record(db, uid), data()));
    await assertFails(deleteDoc(record(db, uid)));
  }
});

test('fields and server time are checked on create and update, without extra privileges', async () => {
  const db = account();
  for (const patch of [
    {uid: 'other'}, {isAdmin: true}, {title: '   '}, {kind: 'bad'}, {state: 'bad'},
    {date: '2026-13-34'}, {text: 7}, {visual: 'x'.repeat(20001)},
    {format: 'x'.repeat(1001)}, {title: 'x'.repeat(201)}, {updatedAt: new Date(0)}
  ]) {
    const target = doc(items(db));
    await assertFails(setDoc(target, {...data(), ...patch}));
    await assertSucceeds(setDoc(target, data()));
    await assertFails(updateDoc(target, {updatedAt: serverTimestamp(), ...patch}));
    const incomplete = data();
    delete incomplete.kind;
    await assertFails(setDoc(target, incomplete));
  }
  await assertFails(setDoc(doc(db, 'studios', owner), data()));
  await assertFails(setDoc(doc(db, 'studios', owner, 'items', 'example', 'nested', 'x'), data()));
});

test('a pinned UID must also match the verified Google account', async () => {
  await env.withSecurityRulesDisabled(ctx => setDoc(settings(ctx.firestore()), {email, uid: owner}));
  await assertFails(getDocs(items(account('replacement'), 'replacement')));
  await assertSucceeds(getDocs(items(account())));
});
