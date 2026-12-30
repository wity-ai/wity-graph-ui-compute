// What a layer of nodes does, decided (node-plan.js) — every case from what is given; a browser only carries it out.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planNodes, screenTransform, linksInSight, boxOf, SAYS } from '../node-plan.js';

const at = (uid, node, x = 0, y = 0, w = 100) => ({ uid, node, x, y, w });
const held = (...pairs) => new Map(pairs);

test('nothing held: every node made, in the list’s order; that order is the drawing order', () => {
    const a = { label: 'A' }, b = { label: 'B' };
    assert.deepEqual(planNodes(held(), [at('a', a), at('b', b)]), { mount: ['a', 'b'], update: [], unmount: [], order: ['a', 'b'] });
});

test('the same nodes, handed anew (a graph copies them): nothing made, nothing told — by what they say, never identity', () => {
    const before = held(['a', { label: 'A', data: { x: 1 } }], ['b', { label: 'B' }]);
    const plan = planNodes(before, [at('a', { label: 'A', data: { x: 1 } }), at('b', { label: 'B' })]);
    assert.deepEqual(plan, { mount: [], update: [], unmount: [], order: ['a', 'b'] });
});

test('a node saying something else is told, not made again; one gone is ended; one new is made', () => {
    const plan = planNodes(held(['a', { tall: 50 }], ['b', { tall: 80 }]), [at('a', { tall: 120 }), at('c', { tall: 10 })]);
    assert.deepEqual(plan, { mount: ['c'], update: ['a'], unmount: ['b'], order: ['a', 'c'] });
});

test('a host that knows cheaper says what changed; the same object is never changed', () => {
    const same = { v: 1 };
    const byVersion = (x, y) => x.v !== y.v;
    assert.deepEqual(planNodes(held(['a', same]), [at('a', same)], () => true).update, [], 'the same object: unchanged, not asked');
    assert.deepEqual(planNodes(held(['a', { v: 1, big: 'x' }]), [at('a', { v: 1, big: 'y' })], byVersion).update, []);
    assert.deepEqual(planNodes(held(['a', { v: 1 }]), [at('a', { v: 2 })], byVersion).update, ['a']);
});

test('reordered: only the order changes (drawing order — each later one above)', () => {
    const n = { k: 1 };
    assert.deepEqual(planNodes(held(['a', n], ['b', n]), [at('b', n), at('a', n)]), { mount: [], update: [], unmount: [], order: ['b', 'a'] });
});

test('a node twice in one list is refused — a layer holds a node once', () => {
    assert.throws(() => planNodes(held(), [at('a', {}), at('a', {})]), /twice/);
});

test('SAYS: what a node says, as JSON', () => {
    assert.equal(SAYS({ a: 1 }, { a: 1 }), false);
    assert.equal(SAYS({ a: 1 }, { a: 2 }), true);
});

test('where graph units are on screen: translated, then scaled from the top-left', () => {
    assert.equal(screenTransform({ x: 300, y: 0 }, { zoom: 2, pan: { x: 10, y: 20 } }), 'translate(610px, 20px) scale(2)');
    assert.equal(screenTransform({ x: -5, y: 7 }, { zoom: 1, pan: { x: 0, y: 0 } }), 'translate(-5px, 7px) scale(1)');
});

test('a node’s box: where it is and how wide, as tall as it is drawn — drawn taller, its links meet it taller', () => {
    assert.deepEqual(boxOf({ x: 1, y: 2, w: 200 }, 50), { x: 1, y: 2, w: 200, h: 50 });
    assert.deepEqual(boxOf({ x: 1, y: 2, w: 200 }, 120), { x: 1, y: 2, w: 200, h: 120 });
    assert.deepEqual(boxOf({ x: 1, y: 2, w: 200 }, undefined), { x: 1, y: 2, w: 200, h: 0 }, 'not drawn yet: no height');
});

test('the links drawn: both ends in sight and placed — none to a node out of sight, or not placed', () => {
    const edges = [{ uid: 'ab', srcUid: 'a', targetUid: 'b' }, { uid: 'bc', srcUid: 'b', targetUid: 'c' }, { uid: 'ad', srcUid: 'a', targetUid: 'd' }];
    const boxes = { a: { h: 1 }, b: { h: 1 }, c: { h: 1 } };      // d: not placed
    const box = (u) => boxes[u] ?? null;
    assert.deepEqual(linksInSight(edges, { box }).map((e) => e.uid), ['ab', 'bc']);
    assert.deepEqual(linksInSight(edges, { box, hidden: (u) => u === 'c' }).map((e) => e.uid), ['ab']);
    assert.deepEqual(linksInSight(edges, { box, hidden: (u) => u === 'a' }).map((e) => e.uid), ['bc']);
});
