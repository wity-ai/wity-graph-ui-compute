/**
 * mountGraph — a knowledge graph on the page, with no framework: graph-markup's drawing put in an element and kept up
 * to date node by node, with pan/zoom, selection and dragging bound. It changes nothing of the graph; what happens is
 * told as DOM events on the element, for whatever the page is made with (a Muffin page, React, plain script):
 *
 *   kg-select  { uids }               the selection changed (click; shift/meta-click adds)
 *   kg-move    { uid, x, y }          a node was dragged to x, y (graph units) — the host moves it and updates
 *   kg-action  { uid, action, el }    something in a node marked [data-kg-action] was clicked
 *
 *   const view = mountGraph(element, { markup, drawers, place, edges, draggable })
 *   view.update(graph)   draw the graph as it now is (only what changed is replaced)
 *   view.select(uids)    view.fit()    view.destroy()
 *
 * markup: @wity-ai/graph-markup (given, so this layer holds no drawing of its own and no copy of it).
 */
import { PanZoomState, getFitToContent } from '@wity/graph-headless';
import { bindPanZoom } from './pan-zoom.js';
import { bindNodeDrag } from './node-drag.js';

const SVG = 'http://www.w3.org/2000/svg';

export function mountGraph(element, { markup, drawers, place, edges = (e) => e.type !== 'contains', draggable = true } = {}) {
    if (!markup?.drawNode) throw new Error('mountGraph: markup — @wity-ai/graph-markup');
    element.replaceChildren();
    const style = document.createElement('style');
    style.textContent = markup.GRAPH_CSS;
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('class', 'kg-graph');
    svg.style.cssText = 'width:100%;height:100%;display:block;touch-action:none;';
    const viewport = document.createElementNS(SVG, 'g');
    viewport.setAttribute('class', 'kg-viewport');
    const edgeLayer = document.createElementNS(SVG, 'g'); edgeLayer.setAttribute('class', 'kg-edges');
    const nodeLayer = document.createElementNS(SVG, 'g'); nodeLayer.setAttribute('class', 'kg-nodes');
    viewport.append(edgeLayer, nodeLayer);
    svg.append(viewport);
    element.append(style, svg);

    const canvas = new PanZoomState();
    const panZoom = bindPanZoom(svg, viewport, canvas);
    const drawn = new Map();          // key → markup string last drawn
    let graph = null, ctx = null, selected = new Set();

    const tell = (type, detail) => element.dispatchEvent(new CustomEvent(type, { detail, bubbles: true }));
    const parse = (html) => {
        const t = document.createElementNS(SVG, 'svg');
        t.innerHTML = html;
        return t.firstElementChild;
    };

    /** Put each piece where it belongs, replacing only what drew differently, in the graph's order. */
    function patch(layer, pieces, prefix) {
        const seen = new Set();
        let before = layer.firstElementChild;
        for (const [key, html] of pieces) {
            seen.add(prefix + key);
            let el = layer.querySelector(`:scope > [data-kg-key="${CSS.escape(key)}"]`);
            if (!el || drawn.get(prefix + key) !== html) {
                const fresh = parse(html);
                fresh.setAttribute('data-kg-key', key);
                if (el) el.replaceWith(fresh); else layer.insertBefore(fresh, before);
                el = fresh;
                drawn.set(prefix + key, html);
                if (prefix === 'n:') bindNode(el, key);
            }
            before = el.nextElementSibling;
        }
        for (const el of [...layer.children]) {
            const k = prefix + el.getAttribute('data-kg-key');
            if (!seen.has(k)) { el.remove(); drawn.delete(k); }
        }
    }

    function bindNode(el, uid) {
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
                el.setAttribute('x', at.x); el.setAttribute('y', at.y);
            },
            onEnd: () => { tell('kg-move', { uid, x: at.x, y: at.y }); at = null; },
        });
    }

    function showSelection() {
        for (const el of nodeLayer.children) {
            const on = selected.has(el.getAttribute('data-kg-key'));
            if (on) el.setAttribute('aria-selected', 'true'); else el.removeAttribute('aria-selected');
        }
    }

    function onClick(ev) {
        const node = ev.target.closest?.('.kg-node');
        const act = ev.target.closest?.('[data-kg-action]');
        if (node && act && node.contains(act)) {
            tell('kg-action', { uid: node.getAttribute('data-kg-key'), action: act.getAttribute('data-kg-action'), el: act });
            return;
        }
        const uid = node?.getAttribute('data-kg-key');
        const next = new Set(ev.shiftKey || ev.metaKey ? selected : []);
        if (uid) { if (next.has(uid) && (ev.shiftKey || ev.metaKey)) next.delete(uid); else next.add(uid); }
        if (next.size === selected.size && [...next].every((u) => selected.has(u))) return;
        selected = next;
        showSelection();
        tell('kg-select', { uids: [...selected] });
    }
    svg.addEventListener('click', onClick);

    return {
        element,
        update(next) {
            graph = next;
            ctx = markup.graphContext(graph, { drawers, place });
            const nodes = graph.getNodes().filter((n) => ctx.box(n.uid));
            patch(nodeLayer, nodes.map((n) => [n.uid, markup.drawNode(n, ctx)]), 'n:');
            patch(edgeLayer, graph.getEdges().filter(edges).map((e) => [e.uid, markup.drawEdge(e, ctx)]).filter(([, h]) => h), 'e:');
            for (const uid of [...selected]) if (!ctx.box(uid)) selected.delete(uid);
            showSelection();
        },
        select(uids = []) { selected = new Set(uids); showSelection(); },
        get selection() { return [...selected]; },
        fit() {
            if (!graph) return;
            const boxes = graph.getNodes().map((n) => ctx.box(n.uid)).filter(Boolean);
            panZoom.animateToFit(getFitToContent(boxes, { width: svg.clientWidth, height: svg.clientHeight }));
        },
        destroy() { svg.removeEventListener('click', onClick); panZoom.destroy?.(); element.replaceChildren(); drawn.clear(); },
    };
}
