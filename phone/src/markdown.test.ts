import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blocks, marked, plain } from './markdown.ts';

const runs = (source: string) => blocks(source).flatMap(b => ('runs' in b ? b.runs : b.kind === 'table' ? b.rows.flat(2) : []));

test('every run knows where it is in the reply', () => {
  const source = '# Two files\n\nI **moved** them to `~/Docs`, see [the _new_ folder](https://a.b/c).\n- one\n- two *slanted*\n  more\n> said\n\n| a | b |\n|---|---|\n| c | **d** |';
  const all = runs(source);
  assert.ok(all.length > 12);
  for (const r of all) assert.equal(source.slice(r.at, r.at + r.text.length), r.text);
});

test('blocks', () => {
  assert.deepEqual(blocks('a\nb\n\n```sh\nls -l\n```\n---\n1. x\n   - y').map(b => b.kind), ['text', 'code', 'rule', 'item', 'item']);
  const code = blocks('```\nleft open');
  assert.equal(code[0].kind === 'code' && code[0].text, 'left open');
});

test('names with underscores and lone stars stay as they are', () => {
  assert.equal(plain('my_long_name and 2 * 3 * 4'), 'my_long_name and 2 * 3 * 4');
});

test('the sentence read aloud is cut out of its run', () => {
  assert.deepEqual(marked({ text: 'One. Two. Three.', at: 10 }, 15, 19), [
    { text: 'One. ', on: false }, { text: 'Two.', on: true }, { text: ' Three.', on: false }]);
  assert.equal(marked({ text: 'One.', at: 10 }, 0, 5).length, 1);
});
