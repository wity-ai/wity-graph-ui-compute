/**
 * A layer of nodes that are real elements — HTML a host makes once and keeps (a card holding a live map, a machine,
 * a board shown by reference) — placed over a drawing and panned and zoomed with it. What a node holds is the host's;
 * where it is and how wide is this layer's, and it tells how tall each is drawn. Every decision is ./node-plan.js's
 * (pure, tested there): this only carries it out on elements, and measures — the one thing only a browser knows.
 *
 *   const layer = mountNodeLayer(parent, { canvas, mount, update, attached, unmount, changed, onResize })
 *     canvas    the drawing's PanZoomState (@wity/graph-headless): where graph units are on screen
 *     mount     (uid, node) => Element — made once, when a node first is
 *     update    (uid, node, el) => void — the node changed; what it holds is the host's to change
 *     attached  (uid, el) => void — a node's element is in the document (styles reach it), before it is measured
 *     unmount   (uid, el) => void — the node is gone: end what it started (a simulation, a subscription)
 *     changed   (before, now) => boolean — whether a node is changed (node-plan's SAYS unless a host knows cheaper)
 *     onResize  (uids) => void — nodes drawn at another height (what they hold changed): their links follow.
 *               Told once a frame for every node that changed in it.
 *
 *   layer.set(nodes)   [{ uid, node, x, y, w }] in drawing order (planNodes): made, told, ended, arranged
 *   layer.place()      every node where the view now puts it — on every pan and zoom
 *   layer.move(uid, at)    one node somewhere else, or as wide ({ x?, y?, w? }, graph units), until the next set
 *   layer.box(uid)     { x, y, w, h } in graph units, h as tall as it is drawn; null when not there
 *   layer.element(uid) its element      layer.uids  every node, in order      layer.root  the layer's element
 *   layer.destroy()    every node unmounted, the layer taken out
 *
 * A node's element is placed by a transform from its top-left corner at its width in graph units: its layout is that
 * of its own size, so what it holds wraps the same at every zoom. A height of its own is what it holds says (the host's).
 */
import { planNodes, screenTransform, boxOf, SAYS } from './node-plan.js';

export function mountNodeLayer(parent, { canvas, mount, update = () => {}, attached = () => {}, unmount = () => {}, changed = SAYS, onResize = () => {} } = {}) {
    if (!canvas || typeof mount !== 'function') throw new Error('mountNodeLayer: canvas (a PanZoomState) and mount are required');
    const root = document.createElement('div');
    root.className = 'kg-node-layer';
    // not a box of its own to scroll or clip: its host clips it, as it does the drawing, and a scroll (focus, find in
    // the page) moves the host — the nodes and the drawing together
    root.style.cssText = 'position:absolute;inset:0;pointer-events:none;';
    parent.appendChild(root);

    const held = new Map();         // uid → { node, x, y, w, el }
    const drawnH = new Map();       // element → its drawn height (unscaled)
    let order = [];
    let resized = new Set(), frame = 0;     // drawn at another height since the last frame

    const sized = new ResizeObserver((entries) => {
        for (const e of entries) {
            const h = e.borderBoxSize?.[0]?.blockSize ?? e.target.offsetHeight;
            if (drawnH.get(e.target) === h) continue;
            drawnH.set(e.target, h);
            if (e.target.dataset.kgKey) resized.add(e.target.dataset.kgKey);
        }
        if (!resized.size || frame) return;
        frame = requestAnimationFrame(() => { frame = 0; const uids = [...resized]; resized = new Set(); onResize(uids); });
    });

    function placeOne(entry) {
        entry.el.style.transform = screenTransform(entry, canvas);
        entry.el.style.width = `${entry.w}px`;
    }

    function end(uid) {
        const entry = held.get(uid);
        sized.unobserve(entry.el);
        drawnH.delete(entry.el);
        unmount(uid, entry.el);
        entry.el.remove();
        held.delete(uid);
    }

    function make(uid, node) {
        const el = mount(uid, node);
        if (!(el instanceof Element)) throw new Error(`mountNodeLayer: mount gave no element for ${uid}`);
        el.dataset.kgKey = uid;
        el.style.position = 'absolute'; el.style.left = '0'; el.style.top = '0';
        el.style.transformOrigin = '0 0'; el.style.pointerEvents = 'auto';
        held.set(uid, { node, el });
    }

    return {
        root,
        set(list) {
            const plan = planNodes(new Map([...held].map(([uid, e]) => [uid, e.node])), list, changed);
            const byUid = new Map(list.map((n) => [n.uid, n]));
            for (const uid of plan.unmount) end(uid);
            for (const uid of plan.mount) make(uid, byUid.get(uid).node);
            for (const uid of plan.update) { const e = held.get(uid); e.node = byUid.get(uid).node; update(uid, e.node, e.el); }
            for (const { uid, node, x, y, w } of list) Object.assign(held.get(uid), { node, x, y, w });
            // in drawing order (each later one above), moving only what is out of place
            let before = null;
            for (let i = plan.order.length - 1; i >= 0; i--) {
                const entry = held.get(plan.order[i]);
                const fresh = entry.el.parentNode !== root;
                if (fresh || entry.el.nextSibling !== before) root.insertBefore(entry.el, before);
                if (fresh) { attached(plan.order[i], entry.el); sized.observe(entry.el); }
                before = entry.el;
                placeOne(entry);
            }
            order = plan.order;
        },
        place() { for (const entry of held.values()) placeOne(entry); },
        move(uid, at) {
            const e = held.get(uid);
            if (!e) return;
            for (const k of ['x', 'y', 'w']) if (Number.isFinite(at[k])) e[k] = at[k];
            placeOne(e);
        },
        box(uid) {
            const e = held.get(uid);
            if (!e) return null;
            if (!drawnH.has(e.el) && e.el.isConnected) drawnH.set(e.el, e.el.offsetHeight);
            return boxOf(e, drawnH.get(e.el));
        },
        element(uid) { return held.get(uid)?.el ?? null; },
        get uids() { return [...order]; },
        destroy() {
            if (frame) cancelAnimationFrame(frame);
            for (const uid of [...held.keys()]) end(uid);
            sized.disconnect();
            root.remove();
        },
    };
}
