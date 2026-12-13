import test from 'node:test';
import assert from 'node:assert/strict';
import {planRows, clean, valid} from '../planner.js';
import {watchPlanner} from '../session.js';

const example = {
  offset: 0, title: 'A', text: 'B', kind: 'story',
  format: '', visual: '', state: 'planned'
};

test('import converts local offsets, preserves dated backups and strips metadata', () => {
  const rows = planRows({items: [{...example, id: 'ignored', role: 'ignored'}, {...example, offset: 29}]}, '2026-12-13');
  assert.deepEqual(rows.map(x => x.date), ['2026-12-13', '2027-01-11']);
  assert.deepEqual(rows, planRows({items: rows}, '2027-04-07'));
  assert.equal(Object.keys(rows[0]).length, 7);
  assert.equal(planRows({items: [{...example, offset: 1}]}, '2028-02-28')[0].date, '2028-02-29');
  assert.equal(planRows({items: [{...example, offset: 9}]}, '2027-03-25')[0].date, '2027-04-03');
});

test('bad dates, types and out-of-range values block the entire import', () => {
  const item = clean({...example, date: '2026-12-13'});
  assert.ok(valid(item));
  for (const change of [
    {date: '2026-02-29'}, {date: '2026-04-31'}, {kind: ['reel']}, {title: '   '},
    {state: '__proto__'}, {kind: 'other'}, {text: 5}, {visual: 'x'.repeat(20001)},
    {title: 'x'.repeat(201)}, {format: 'x'.repeat(1001)}, {offset: -1}, {offset: 30}
  ]) assert.throws(() => planRows({items: [item, {...item, ...change}]}, '2026-12-13'));
  for (const items of [[], [null], Array(401).fill(item)]) assert.throws(() => planRows({items}, ''));
  assert.throws(() => planRows({items: [example]}, ''));
});

function fixture() {
  const events = {visible: false, calls: [], logouts: 0};
  const api = {
    onAuthStateChanged: (_, fn) => { events.signIn = fn; },
    signOut: async () => { events.logouts++; events.signIn(null); },
    collection: (_, ...parts) => parts.join('/'),
    onSnapshot: (path, opts, next, error) => {
      assert.equal(opts.includeMetadataChanges, true);
      const sub = {path, next, error, closed: false};
      events.calls.push(sub);
      return () => { sub.closed = true; };
    }
  };
  events.logout = watchPlanner({
    auth: {}, db: {}, api, reset: () => { events.visible = false; },
    status: (message, ready) => { events.message = message; events.ready = ready; },
    show: (path, docs) => { events.visible = true; events.docs = docs; events.path = path; }
  });
  return events;
}
const user = {uid: 'owner', emailVerified: true};
const snapshot = (fromCache, hasPendingWrites = false) => ({
  docs: [{id: 'item', data: () => ({title: 'Sample'})}], metadata: {fromCache, hasPendingWrites}
});

test('a cached result never opens the planner, and late callbacks cannot reopen it', async () => {
  const state = fixture();
  state.signIn(null);
  assert.ok(state.ready);
  state.signIn(user);
  const sub = state.calls[0];
  assert.equal(sub.path, 'studios/owner/items');
  sub.next(snapshot(true));
  sub.next(snapshot(false, true));
  assert.equal(state.visible, false);
  sub.next(snapshot(false));
  assert.equal(state.visible, true);
  assert.deepEqual(state.docs, [{id: 'item', title: 'Sample'}]);
  await state.logout();
  assert.ok(sub.closed);
  sub.next(snapshot(false));
  assert.equal(state.visible, false);
});

test('denied access, unverified users, and revoked access all lock the planner', () => {
  const state = fixture();
  state.signIn({...user, emailVerified: false});
  assert.equal(state.calls.length, 0);
  state.signIn(user);
  state.calls[0].error({code: 'permission-denied'});
  assert.equal(state.visible, false);
  assert.match(state.message, /не має доступу/);
  state.signIn(user);
  state.calls[1].next({...snapshot(false), docs: []});
  assert.equal(state.visible, true);
  state.calls[1].error({code: 'permission-denied'});
  assert.equal(state.visible, false);
  assert.equal(state.logouts, 3);
});

test('an old account cannot overwrite a new session', async () => {
  const state = fixture();
  state.signIn(user);
  const first = state.calls[0];
  state.signIn({...user, uid: 'second'});
  first.next(snapshot(false));
  first.error({code: 'permission-denied'});
  assert.ok(first.closed);
  assert.equal(state.visible, false);
  assert.equal(state.logouts, 0);
  state.calls[1].next(snapshot(false));
  assert.equal(state.path, 'studios/second/items');
  await state.logout();
});
