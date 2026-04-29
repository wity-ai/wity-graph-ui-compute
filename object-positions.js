/**
 * computeObjectPositions — derive absolute SVG positions for all graph objects.
 *
 * Objects are anchored to nodes. Their absolute position is:
 *   x = anchor.x + object.offset.x
 *   y = anchor.y + object.offset.y
 *
 * This is a pure math helper — no DOM, no events. Feed the result into
 * keyedJoin + your own SVG element creation for the objects layer.
 *
 * Objects whose anchor node is not in the nodes array are skipped.
 */

/**
 * @param {object[]} objects  From store.getObjects()
 * @param {object[]} nodes    From store.getNodes()
 * @returns {Array<object & { x: number, y: number }>}
 *   Each entry is the original object spread with absolute x, y added.
 */
export function computeObjectPositions(objects, nodes) {
    const nodeMap = new Map(nodes.map(n => [n.uid, n]));
    const result  = [];
    for (const obj of objects) {
        const anchor = nodeMap.get(obj.anchoredTo);
        if (!anchor || anchor.x == null || anchor.y == null) continue;
        result.push({
            ...obj,
            x: anchor.x + obj.offset.x,
            y: anchor.y + obj.offset.y,
        });
    }
    return result;
}
