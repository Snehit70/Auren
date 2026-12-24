import assert from 'node:assert/strict';
import { test } from 'node:test';
import { askEnd, end, left, mood, older, day, size, span, wire, doing, RAN } from './words.ts';

const link = (kind: string, more = {}) => ({ kind, via: 'tailscale', host: '', trying: '', lostAt: null, cert: '', restarted: false, proto: 2, phones: 1, ...more }) as any;
const line = (how: string, more = {}) => ({ id: 'a', at: 0, text: 'x', source: 'typed', how, why: '', reply: '', steps: [], asks: [], files: [], ...more }) as any;
const pc = { pc: 'Studio PC', connected: true, now: 100_000 };
const hands = { on: false } as any;
const idle = { state: 'idle', detail: '', origin: '', idle: true, mine: false } as any;

test('times', () => {
  assert.equal(span(38), '0:38');
  assert.equal(span(3723), '1:02:03');
  assert.equal(size(12_000), '12 KB');
  assert.equal(size(3_100_000), '3.1 MB');
  const now = new Date(2026, 11, 24, 9).getTime();
  assert.equal(day(new Date(2026, 11, 23, 23, 59).getTime(), now), 'Yesterday');
  assert.equal(day(new Date(2026, 10, 2).getTime(), now), '2 November');
});

test('a short drop says nothing', () => {
  assert.equal(wire(link('connecting', { lostAt: 98_000 }), 'PC', 100_000).dot, 'full');
  assert.equal(wire(link('connecting', { lostAt: 90_000 }), 'PC', 100_000).label, 'Reconnecting');
  assert.equal(wire(link('connected'), 'PC', 0).long, 'PC, Tailscale');
});

test('sending again is only plain when nothing ran', () => {
  assert.deepEqual(end(line('failed', { began: false }), pc).acts, ['again', 'edit']);
  assert.deepEqual(end(line('failed', { began: true }), pc).acts, ['anyway', 'edit']);
  const unknown = end(line('stopped'), pc);
  assert.deepEqual(unknown.acts, ['anyway', 'edit']);
  assert.equal(unknown.more, RAN);
});

test('an older PC gets no "Done."', () => {
  assert.equal(end(line('replied', { reply: 'Hi' }), pc).title, '');
  assert.equal(end(line('ended'), pc).title, '');
  assert.equal(end(line('done'), pc).title, 'Done.');
});

test('a yes that failed says so', () => {
  assert.equal(end(line('failed', { asks: [{ how: 'yes' }], why: 'no window' }), pc).title, 'You said yes, but it failed.');
});

test('time left', () => {
  const ask = { until: 100_000 } as any;
  assert.equal(left(ask, 48_000, false).text, '0:52 left');
  assert.equal(left(ask, 48_000, false).low, true);
  assert.equal(left({ until: 345_000 } as any, 100_000, true).text, 'About 4 min left');
  assert.equal(left({ until: null } as any, 0, true).text, 'Time left unknown');
});

test('one mood at a time', () => {
  const base = { link: link('connected'), pc: idle, own: '', ask: null, talk: null, hands, reading: false, now: 100_000 };
  assert.equal(mood(base), 'idle');
  assert.equal(mood({ ...base, ask: { answering: null } as any, reading: true }), 'asking');
  assert.equal(mood({ ...base, pc: { ...idle, state: 'working', idle: false } }), 'away');
  assert.equal(mood({ ...base, own: 'a', pc: { ...idle, state: 'working', idle: false } }), 'working');
  assert.equal(mood({ ...base, line: line('done', { endAt: 99_000 }) }), 'done');
  assert.equal(doing({ ...base, link: link('unreachable') }), 'Out of reach');
});

test('what a PC can do comes from its protocol, and who answered is said', () => {
  assert.equal(older(link('connected', { proto: 1 })), true);
  assert.equal(older(link('connected')), false);
  assert.equal(askEnd('yes', 'me'), 'You said yes');
  assert.equal(askEnd('yes', 'desk'), 'Answered at the desk');
  assert.equal(askEnd('late', ''), askEnd('late'));
});
