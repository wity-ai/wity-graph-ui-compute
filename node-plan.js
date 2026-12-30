/**
 * What a layer of nodes does, decided — pure: no DOM, no browser. The layer that holds real elements (./node-layer.js)
 * only carries this out and tells how tall each element is drawn, the one thing only a browser knows; every decision is
 * here, from what is given.
 *
 *   planNodes(held, list, changed)  what to make, tell, end and arrange for a new list of nodes
 *     held     Map uid → node: the nodes as they were last set
 *     list     [{ uid, node, x, y, w }]: the nodes now, in drawing order (each later one drawn above)
 *     changed  (before, now) => boolean: whether a node held is changed (default: what it says, as JSON — a graph
 *              hands each node anew, so never by identity)
 *     → { mount: [uid], update: [uid], unmount: [uid], order: [uid] } — mount and update in the list's order
 *   screenTransform({ x, y }, { zoom, pan })   where graph units are on screen, as a CSS transform from the top-left
 *   linksInSight(edges, { hidden, box })        the links drawn: both ends in sight and placed
 *   boxOf(place, drawnHeight)                   a node's box: where it is and how wide, as tall as it is drawn
 */

export const SAYS = (before, now) => JSON.stringify(before) !== JSON.stringify(now);

export function planNodes(held, list, changed = SAYS) {
    const now = new Set();
    const mount = [], update = [];
    for (const { uid, node } of list) {
        if (now.has(uid)) throw new Error(`planNodes: '${uid}' is in the list twice`);
        now.add(uid);
        if (!held.has(uid)) mount.push(uid);
        else if (held.get(uid) !== node && changed(held.get(uid), node)) update.push(uid);
    }
    const unmount = [...held.keys()].filter((uid) => !now.has(uid));
    return { mount, update, unmount, order: list.map((n) => n.uid) };
}

export const screenTransform = ({ x, y }, { zoom, pan }) => `translate(${x * zoom + pan.x}px, ${y * zoom + pan.y}px) scale(${zoom})`;

export const linksInSight = (edges, { hidden = () => false, box }) =>
    edges.filter((e) => !hidden(e.srcUid) && !hidden(e.targetUid) && box(e.srcUid) && box(e.targetUid));

export const boxOf = ({ x, y, w }, drawnHeight) => ({ x, y, w, h: drawnHeight || 0 });
