/**
 * mountGraph — a knowledge graph on the page, with no framework: graph-markup's drawing put in an element and kept up
 * to date node by node, with pan/zoom, selection and dragging bound. It changes nothing of the graph; what happens is
 * told as DOM events on the element, for whatever the page is made with (a Muffin page, React, plain script):
 *
 *   kg-select  { uids }               the selection changed (click; shift/meta-click adds)
 *   kg-move    { uid, x, y }          a node was dragged to x, y (graph units) — the host moves it and updates
 *   kg-action  { uid, action, el }    something in a node marked [data-kg-action] was clicked
 *   kg-link    { srcUid, srcPort, targetUid }  a link was drawn from a node's output to another node — the host adds it
 *   kg-field   { uid, field, value }  something typed in a node, in a field marked [data-kg-field]
 *   kg-view    { pan, zoom }          the view was panned or zoomed
 *   kg-context { uid, x, y, graphX, graphY }  a right-click on a node (uid) or the canvas (uid null): x, y in the element,
 *                                      graphX, graphY in graph units — the host shows its menu
 *
 *   const view = mountGraph(element, { markup, drawers, place, edges, draggable, backdrop, nodes, links })
 *   backdrop: SVG markup drawn behind everything, panned and zoomed with it (a grid, its <defs> with it)
 *   nodes:    { mount(uid, node) → Element, update?(uid, node, el), unmount?(uid, el), changed?(before, now) } — each node a real element the
 *             host makes once and keeps (live content: a map simulating, a machine), placed in a layer over the drawing
 *             (./node-layer.js) and as tall as it is drawn; none given: each node graph-markup's, as markup
 *   links:    (group) => { draw(edges, box), destroy?() } — the links drawn by what is given, in that SVG group: the
 *             edges to draw (both ends in sight), and box(uid) where a node is ({ x, y, w, h }, graph units); none
 *             given: graph-markup's, with their link points
 *   view.update(graph)   draw the graph as it now is (only what changed is replaced)
 *   view.select(uids)    view.fit()    view.destroy()
 *   view.hide(uids) / view.show(uids?)  take nodes out of sight, with their links and points (show(): all) — a replay
 *   view.mark(uid, name, on)            a mark on a node's element, kept across redraws: data-<name> (highlighted…)
 *   view.markLinks(uid, name, on)       a mark on every link of a node, kept across redraws: data-<name> (running…)
 *   view.hideType(type, hidden)         every node of a type out of sight (a layer)
 *   view.box(uid), view.element(uid)    where a node is (graph units, as drawn), and its element
 *   view.layer(name)                    an SVG group of the host's, under the links, panned and zoomed with them (a drawing)
 *   view.canvas, view.panZoom           the pan/zoom state and its controller (animateTo, animateToFit, applyTransform)
 *   view.svg                            the drawing's <svg>
 *
 * markup: @wity-ai/graph-markup (given, so this layer holds no drawing of its own and no copy of it).
 */
import { PanZoomState, getFitToContent, getNodeAtPoint, horizontalLinkPath } from '@wity/graph-headless';
import { bindPanZoom } from './pan-zoom.js';
import { bindNodeDrag } from './node-drag.js';
import { bindPortDrag } from './port-drag.js';
import { mountNodeLayer } from './node-layer.js';
import { linksInSight } from './node-plan.js';

const SVG = 'http://www.w3.org/2000/svg';
// a node of the layer out of sight takes no room and no pointer (what is out of sight is out of the way)
const LAYER_CSS = '.kg-node-layer > [data-kg-hidden] { display: none !important; }';

export function mountGraph(element, { markup, drawers, place, edges = (e) => e.type !== 'contains', draggable = true, backdrop = '', nodes: host = null, links: linkDrawer = null } = {}) {
    if (!markup?.drawNode) throw new Error('mountGraph: markup — @wity-ai/graph-markup');
    const placeOf = place ?? markup.ownPlace;
    element.replaceChildren();
    const style = document.createElement('style');
    style.textContent = markup.GRAPH_CSS + (host ? LAYER_CSS : '');
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('class', 'kg-graph');
    svg.style.cssText = 'width:100%;height:100%;display:block;touch-action:none;';
    const viewport = document.createElementNS(SVG, 'g');
    viewport.setAttribute('class', 'kg-viewport');
    const edgeLayer = document.createElementNS(SVG, 'g'); edgeLayer.setAttribute('class', 'kg-edges');
    const nodeLayer = document.createElementNS(SVG, 'g'); nodeLayer.setAttribute('class', 'kg-nodes');
    const portLayer = document.createElementNS(SVG, 'g'); portLayer.setAttribute('class', 'kg-ports');
    const draft = document.createElementNS(SVG, 'path'); draft.setAttribute('class', 'kg-link-draft'); draft.style.display = 'none';
    const behind = document.createElementNS(SVG, 'g'); behind.setAttribute('class', 'kg-backdrop');
    if (backdrop) behind.innerHTML = backdrop;
    viewport.append(behind, edgeLayer, nodeLayer, portLayer, draft);
    svg.append(viewport);
    element.append(style, svg);

    const canvas = new PanZoomState();
    // nodes that are elements (host): in a layer over the drawing, placed whenever the view moves
    const layer = host ? mountNodeLayer(element, {
        canvas,
        mount: host.mount, update: host.update, unmount: host.unmount, ...(host.changed ? { changed: host.changed } : {}),
        onResize: () => { if (graph) { ctx = contextOf(graph); drawLinks(); } },
    }) : null;
    if (layer && getComputedStyle(element).position === 'static') element.style.position = 'relative';
    const lines = linkDrawer ? linkDrawer(edgeLayer) : null;
    const panZoom = bindPanZoom(svg, viewport, canvas, {
        onTransformChange: () => { layer?.place(); tell('kg-view', { pan: canvas.pan, zoom: canvas.zoom }); },
    });
    const hidden = new Set();         // node uids out of sight
    const hiddenTypes = new Set();    // node types out of sight (a layer)
    const isHidden = (uid) => hidden.has(uid) || hiddenTypes.has(graph?.getNode(uid)?.type);
    const marks = new Map();          // uid → Set of mark names
    const linkMarks = new Map();      // node uid → Set of mark names, put on its links
    const linkMarkNames = new Set();  // every name a link has been marked with
    const drawn = new Map();          // key → markup string last drawn
    const hostLayers = new Map();     // name → the host's SVG group (view.layer)
    let graph = null, ctx = null, selected = new Set();
    let gestured = false;             // a drag or a link just ended: the click that follows it (same task) is not a click
    const gesture = () => { gestured = true; setTimeout(() => { gestured = false; }, 0); };

    const tell = (type, detail) => element.dispatchEvent(new CustomEvent(type, { detail, bubbles: true }));
    const parse = (html) => {
        const t = document.createElementNS(SVG, 'svg');
        t.innerHTML = html;
        return t.firstElementChild;
    };
    // where each node is: its place, as tall as it is drawn when it is an element of the layer
    const placed = (n) => {
        const p = placeOf(n);
        if (!p || !layer) return p;
        const b = layer.box(n.uid);
        return b ? { ...p, h: b.h } : p;
    };
    const contextOf = (g) => markup.graphContext(g, { drawers, place: placed });
    /** Every node's element, wherever it is drawn. */
    const nodeEls = () => (layer ? layer.uids.map((u) => layer.element(u)).filter(Boolean) : [...nodeLayer.children]);
    const nodeEl = (uid) => (layer ? layer.element(uid) : nodeLayer.querySelector(`:scope > [data-kg-key="${CSS.escape(uid)}"]`));
    /** The node an event happened in. */
    const nodeAt = (target) => (layer
        ? (layer.root.contains(target) ? target.closest?.('.kg-node-layer > [data-kg-key]') : null)
        : target.closest?.('.kg-node'));

    /** Put each piece where it belongs, replacing only what drew differently, in the graph's order. */
    function patch(into, pieces, prefix) {
        const seen = new Set();
        let before = into.firstElementChild;
        for (const [key, html] of pieces) {
            seen.add(prefix + key);
            let el = into.querySelector(`:scope > [data-kg-key="${CSS.escape(key)}"]`);
            if (!el || drawn.get(prefix + key) !== html) {
                const fresh = parse(html);
                fresh.setAttribute('data-kg-key', key);
                if (el) el.replaceWith(fresh); else into.insertBefore(fresh, before);
                el = fresh;
                drawn.set(prefix + key, html);
                if (prefix === 'n:') bindNode(el, key);
                if (prefix === 'p:') bindPort(el);
            }
            before = el.nextElementSibling;
        }
        for (const el of [...into.children]) {
            const k = prefix + el.getAttribute('data-kg-key');
            if (!seen.has(k)) { el.remove(); drawn.delete(k); }
        }
    }

    /** What a node's element carries of the view: hidden, its marks. */
    function dress(el, uid) {
        el.toggleAttribute('data-kg-hidden', isHidden(uid));
        for (const m of marks.get(uid) ?? []) el.setAttribute(`data-${m}`, '');
    }
    /** Links and points out of sight with either end. */
    function dressLinks() {
        if (lines) return;     // what is drawn by the given drawer is only what is in sight (drawLinks)
        for (const p of portLayer.children) p.toggleAttribute('data-kg-hidden', isHidden(p.getAttribute('data-node-uid')));
        for (const e of edgeLayer.children) {
            const edge = graph?.getEdge(e.getAttribute('data-kg-key'));
            e.toggleAttribute('data-kg-hidden', !edge || isHidden(edge.srcUid) || isHidden(edge.targetUid));
            const names = new Set([...(linkMarks.get(edge?.srcUid) ?? []), ...(linkMarks.get(edge?.targetUid) ?? [])]);
            for (const m of linkMarkNames) e.toggleAttribute(`data-${m}`, names.has(m));
        }
    }

    function bindNode(el, uid) {
        dress(el, uid);
        el.toggleAttribute('aria-selected', selected.has(uid));
        if (selected.has(uid)) el.setAttribute('aria-selected', 'true');
        if (!draggable) return;
        let at = null;
        bindNodeDrag(el, {
            getData: () => ctx?.box(uid) ?? null,
            onStart: (box) => { at = { x: box.x, y: box.y }; },
            onDrag: ({ dx, dy }) => {
                const z = canvas.zoom || 1;
                at = { x: at.x + dx / z, y: at.y + dy / z };
                if (layer) layer.move(uid, at.x, at.y);
                else { el.setAttribute('x', at.x); el.setAttribute('y', at.y); }
                Object.assign(ctx.box(uid), at);   // the links follow it until the host updates the graph
                drawLinks();
            },
            onEnd: () => { gesture(); drawn.delete('n:' + uid); tell('kg-move', { uid, x: at.x, y: at.y }); at = null; },
        });
    }

    /** Links and link points, as the boxes now are (after an update, or while a node is dragged). */
    function drawLinks() {
        const shown = graph.getEdges().filter(edges);
        if (lines) {
            const box = (uid) => ctx.box(uid);
            lines.draw(linksInSight(shown, { hidden: isHidden, box }), box);
            return;
        }
        const nodes = graph.getNodes().filter((n) => ctx.box(n.uid));
        patch(portLayer, nodes.flatMap((n) => markup.portsOf(n, ctx)), 'p:');
        patch(edgeLayer, shown.map((e) => [e.uid, markup.drawEdge(e, ctx)]).filter(([, h]) => h), 'e:');
        dressLinks();
    }

    function bindPort(el) {
        if (el.getAttribute('data-side') !== 'output') return;
        const srcUid = el.getAttribute('data-node-uid');
        const srcPort = el.getAttribute('data-port').slice(srcUid.length + 1);
        const from = [Number(el.getAttribute('cx')), Number(el.getAttribute('cy'))];
        const boxes = () => graph.getNodes().map((n) => ({ uid: n.uid, ...ctx.box(n.uid) })).filter((b) => Number.isFinite(b.x));
        bindPortDrag(el, viewport, {
            onStart: () => { draft.setAttribute('d', horizontalLinkPath(from, from)); draft.style.display = ''; },
            onMove: ({ x, y }) => draft.setAttribute('d', horizontalLinkPath(from, [x, y])),
            onDrop: ({ x, y }) => {
                gesture();
                draft.style.display = 'none';
                const target = getNodeAtPoint(x, y, boxes(), { exclude: [srcUid] });
                if (target) tell('kg-link', { srcUid, srcPort, targetUid: target.uid });
            },
            onCancel: () => { draft.style.display = 'none'; },
        });
    }

    /** A node's link points light up while it is under the pointer. */
    function onHover(ev) {
        const uid = ev.type === 'pointerleave' ? null : nodeAt(ev.target)?.getAttribute('data-kg-key')
            ?? ev.target.closest?.('.kg-port')?.getAttribute('data-node-uid');
        for (const p of portLayer.children) p.toggleAttribute('data-hot', p.getAttribute('data-node-uid') === uid);
    }
    element.addEventListener('pointerover', onHover);
    element.addEventListener('pointerleave', onHover);

    function onInput(ev) {
        const field = ev.target.closest?.('[data-kg-field]');
        const node = field && nodeAt(field);
        if (node) tell('kg-field', { uid: node.getAttribute('data-kg-key'), field: field.getAttribute('data-kg-field'), value: field.value ?? field.textContent });
    }
    element.addEventListener('input', onInput);

    function showSelection() {
        for (const el of nodeEls()) {
            const on = selected.has(el.getAttribute('data-kg-key'));
            if (on) el.setAttribute('aria-selected', 'true'); else el.removeAttribute('aria-selected');
        }
    }

    function onClick(ev) {
        if (gestured) { gestured = false; return; }
        const node = nodeAt(ev.target);
        const act = ev.target.closest?.('[data-kg-action]');
        if (node && act && node.contains(act)) {
            tell('kg-action', { uid: node.getAttribute('data-kg-key'), action: act.getAttribute('data-kg-action'), el: act });
            return;
        }
        if (!node && !svg.contains(ev.target)) return;     // something of the host's over the drawing: not the canvas
        const uid = node?.getAttribute('data-kg-key');
        const next = new Set(ev.shiftKey || ev.metaKey ? selected : []);
        if (uid) { if (next.has(uid) && (ev.shiftKey || ev.metaKey)) next.delete(uid); else next.add(uid); }
        if (next.size === selected.size && [...next].every((u) => selected.has(u))) return;
        selected = next;
        showSelection();
        tell('kg-select', { uids: [...selected] });
    }
    element.addEventListener('click', onClick);

    function onContext(ev) {
        const node = nodeAt(ev.target);
        if (!node && !svg.contains(ev.target)) return;
        ev.preventDefault();
        const r = element.getBoundingClientRect();
        const x = ev.clientX - r.left, y = ev.clientY - r.top;
        const { x: graphX, y: graphY } = canvas.screenToSvg(x, y);
        tell('kg-context', { uid: node?.getAttribute('data-kg-key') ?? null, x, y, graphX, graphY });
    }
    element.addEventListener('contextmenu', onContext);

    return {
        element,
        update(next) {
            graph = next;
            const nodes = graph.getNodes();
            if (layer) {
                // each node an element, made once: placed where it says, at its width — its height as it is drawn
                const list = [];
                for (const n of nodes) { const p = placeOf(n); if (p) list.push({ uid: n.uid, node: n, x: p.x, y: p.y, w: p.w }); }
                const fresh = new Set(list.map((n) => n.uid).filter((u) => !layer.element(u)));
                layer.set(list);
                for (const uid of fresh) bindNode(layer.element(uid), uid);
                for (const el of nodeEls()) dress(el, el.getAttribute('data-kg-key'));
                ctx = contextOf(graph);
            } else {
                ctx = contextOf(graph);
                patch(nodeLayer, nodes.filter((n) => ctx.box(n.uid)).map((n) => [n.uid, markup.drawNode(n, ctx)]), 'n:');
            }
            drawLinks();
            for (const uid of [...selected]) if (!ctx.box(uid)) selected.delete(uid);
            showSelection();
        },
        select(uids = []) { selected = new Set(uids); showSelection(); },
        hide(uids) {
            for (const u of uids) hidden.add(u);
            for (const el of nodeEls()) dress(el, el.getAttribute('data-kg-key'));
            if (lines && graph) drawLinks(); else dressLinks();
        },
        show(uids) {
            if (uids) for (const u of uids) hidden.delete(u); else hidden.clear();
            for (const el of nodeEls()) dress(el, el.getAttribute('data-kg-key'));
            if (lines && graph) drawLinks(); else dressLinks();
        },
        mark(uid, name, on = true) {
            if (!/^[a-z][a-z0-9-]*$/.test(name)) throw new Error(`mountGraph: mark '${name}'`);
            const set = marks.get(uid) ?? new Set();
            if (on) set.add(name); else set.delete(name);
            marks.set(uid, set);
            nodeEl(uid)?.toggleAttribute(`data-${name}`, on);
        },
        markLinks(uid, name, on = true) {
            if (!/^[a-z][a-z0-9-]*$/.test(name)) throw new Error(`mountGraph: mark '${name}'`);
            const set = linkMarks.get(uid) ?? new Set();
            if (on) set.add(name); else set.delete(name);
            linkMarks.set(uid, set);
            linkMarkNames.add(name);
            dressLinks();
        },
        hideType(type, off = true) {
            if (off) hiddenTypes.add(type); else hiddenTypes.delete(type);
            this.show([]);
        },
        box(uid) { return ctx?.box(uid) ?? null; },
        element(uid) { return nodeEl(uid) ?? null; },
        layer(name) {
            if (!/^[a-z][a-z0-9-]*$/.test(name)) throw new Error(`mountGraph: layer '${name}'`);
            let g = hostLayers.get(name);
            if (!g) { g = document.createElementNS(SVG, 'g'); g.setAttribute('class', name); viewport.insertBefore(g, edgeLayer); hostLayers.set(name, g); }
            return g;
        },
        canvas, panZoom, svg,
        get selection() { return [...selected]; },
        fit() {
            if (!graph) return;
            const boxes = graph.getNodes().map((n) => ctx.box(n.uid)).filter(Boolean);
            panZoom.animateToFit(getFitToContent(boxes, { width: svg.clientWidth, height: svg.clientHeight }));
        },
        destroy() {
            element.removeEventListener('click', onClick); element.removeEventListener('contextmenu', onContext); element.removeEventListener('input', onInput);
            element.removeEventListener('pointerover', onHover); element.removeEventListener('pointerleave', onHover);
            panZoom.destroy?.(); lines?.destroy?.(); layer?.destroy(); element.replaceChildren(); drawn.clear(); hostLayers.clear();
        },
    };
}
