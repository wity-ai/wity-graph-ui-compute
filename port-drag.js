/**
 * port-drag — pointer-event drag binding for port-initiated edge drawing.
 *
 * Handles the "drag from port dot → target node" gesture used to draw edges
 * between two existing nodes. Designed to be composed with getNodeAtPoint
 * (graph-headless) for hit-testing the drop target.
 *
 * Gesture lifecycle:
 *   pointerdown on portEl  → onStart  ({ x, y, portEl })   drag begins immediately
 *   pointermove            → onMove   ({ x, y })            caller updates rubber-band line
 *   pointerup              → onDrop   ({ x, y })            caller hit-tests drop position
 *   Escape / pointercancel → onCancel ()                    caller removes rubber-band line
 *
 * Key design decisions:
 *   - No drag threshold (unlike node-drag) — port is a small intentional target,
 *     pointerdown is always drag intent.
 *   - setPointerCapture on pointerdown so move/up fire on portEl regardless of cursor position.
 *   - stopPropagation on pointerdown so node-drag does not co-fire.
 *   - Escape key cancels at any point.
 *   - All x, y coordinates are in graph/SVG space (via svgPointer).
 *   - throttleMs caps onMove emission rate to avoid layout thrash (default ≈ 60fps).
 *
 * @example
 *   const { destroy } = bindPortDrag(portEl, viewportEl, {
 *     onStart:  ({ x, y }) => showRubberBand(x, y),
 *     onMove:   ({ x, y }) => updateRubberBand(x, y),
 *     onDrop:   ({ x, y }) => {
 *       const target = getNodeAtPoint(x, y, store.getNodes(), { exclude: [srcUid] });
 *       if (target) store.addEdge({ srcUid, targetUid: target.uid });
 *       hideRubberBand();
 *     },
 *     onCancel: () => hideRubberBand(),
 *   });
 *   // later: destroy() to unbind
 */

import { svgPointer } from './svg-pointer.js';

/**
 * Bind port-drag behaviour to a port dot element.
 *
 * @param {Element}    portEl       Port dot DOM element — pointerdown starts the drag
 * @param {SVGElement} viewportEl   SVG <g> viewport element for graph-space coordinate conversion
 * @param {object}     handlers
 * @param {Function}   [handlers.onStart]      ({ x, y, portEl }) → void
 * @param {Function}   [handlers.onMove]       ({ x, y })         → void
 * @param {Function}   [handlers.onDrop]       ({ x, y })         → void
 * @param {Function}   [handlers.onCancel]     ()                  → void
 * @param {number}     [handlers.throttleMs=16]  Move throttle in ms (default ≈ 60fps)
 * @returns {{ destroy: Function }}
 */
export function bindPortDrag(portEl, viewportEl, {
    onStart,
    onMove,
    onDrop,
    onCancel,
    throttleMs = 16,
} = {}) {
    let dragging   = false;
    let pointerId  = null;
    let lastEmitT  = 0;

    const toGraph = (ev) => svgPointer(ev, viewportEl);

    const handlePointerDown = (ev) => {
        if (ev.button !== 0 || dragging) return;
        ev.stopPropagation();                      // prevent node-drag from co-firing
        dragging   = true;
        pointerId  = ev.pointerId;
        portEl.setPointerCapture(ev.pointerId);    // route all move/up to portEl
        document.body.style.userSelect = 'none';
        const [x, y] = toGraph(ev);
        onStart?.({ x, y, portEl });
    };

    const handlePointerMove = (ev) => {
        if (!dragging || ev.pointerId !== pointerId) return;
        const now = Date.now();
        if (now - lastEmitT < throttleMs) return;
        lastEmitT = now;
        const [x, y] = toGraph(ev);
        onMove?.({ x, y });
    };

    const handlePointerUp = (ev) => {
        if (!dragging || ev.pointerId !== pointerId) return;
        end();
        const [x, y] = toGraph(ev);
        onDrop?.({ x, y });
    };

    const handlePointerCancel = (ev) => {
        if (!dragging || ev.pointerId !== pointerId) return;
        end();
        onCancel?.();
    };

    const handleKeyDown = (ev) => {
        if (dragging && ev.key === 'Escape') {
            end();
            onCancel?.();
        }
    };

    const end = () => {
        dragging  = false;
        pointerId = null;
        document.body.style.userSelect = '';
    };

    portEl.addEventListener('pointerdown',   handlePointerDown);
    portEl.addEventListener('pointermove',   handlePointerMove);
    portEl.addEventListener('pointerup',     handlePointerUp);
    portEl.addEventListener('pointercancel', handlePointerCancel);
    document.addEventListener('keydown',     handleKeyDown);

    return {
        destroy() {
            portEl.removeEventListener('pointerdown',   handlePointerDown);
            portEl.removeEventListener('pointermove',   handlePointerMove);
            portEl.removeEventListener('pointerup',     handlePointerUp);
            portEl.removeEventListener('pointercancel', handlePointerCancel);
            document.removeEventListener('keydown',     handleKeyDown);
        },
    };
}
