/**
 * keyed-diff — framework-agnostic keyed DOM reconciliation.
 *
 * Replaces D3's `.selectAll().data().join()` pattern.
 * D3's default join keys by array index — this always keys by a uid attribute,
 * which is correct for stable node/edge arrays where ordering may change.
 *
 * Usage:
 *   keyedJoin(parentEl, 'foreignObject[uid]', nodes, {
 *       onCreate: (datum)      => { ... append element ... },
 *       onUpdate: (el, datum)  => { ... update element ... },
 *       onExit:   (el)         => { el.remove() },
 *   });
 */

/**
 * Diff `data` against existing DOM children of `parent` matched by `selector`,
 * keyed by the `keyAttr` attribute (default 'uid').
 *
 * @param {Element}  parent     Container element to diff against
 * @param {string}   selector   CSS selector identifying the managed elements
 * @param {object[]} data       New data array — each item must have a [keyAttr] field
 * @param {object}   handlers
 * @param {Function} handlers.onCreate  (datum) → called for new items
 * @param {Function} handlers.onUpdate  (el, datum) → called for existing items
 * @param {Function} handlers.onExit    (el) → called for removed items
 * @param {string}   [keyAttr='uid']    Attribute used as the key
 */
export function keyedJoin(parent, selector, data, { onCreate, onUpdate, onExit, keyAttr = 'uid' }) {
    const existing = new Map(
        [...parent.querySelectorAll(selector)].map(el => [el.getAttribute(keyAttr), el])
    );
    const next = new Map(data.map(d => [d[keyAttr], d]));

    // Exit — items in DOM but not in new data
    for (const [key, el] of existing) {
        if (!next.has(key)) onExit?.(el);
    }

    // Enter + Update
    for (const [key, datum] of next) {
        if (existing.has(key)) {
            onUpdate?.(existing.get(key), datum);
        } else {
            onCreate?.(datum);
        }
    }
}
