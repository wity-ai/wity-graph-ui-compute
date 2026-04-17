/**
 * node-drag — pointer-event drag binding for SVG foreignObject nodes.
 *
 * Replaces d3.drag() with a threshold-based implementation:
 *   - Pointerdown: enters 'pending' state — no capture yet, clicks still work
 *   - Pointermove beyond threshold: enters 'dragging', captures pointer,
 *     fires onStart then onDrag with dx/dy deltas each frame
 *   - Pointerup/pointercancel: fires onEnd, returns to idle
 *
 * Using setPointerCapture only after crossing the threshold means clicks on
 * node content (buttons, inputs inside foreignObject) work normally.
 *
 * Provides the same delta-based interface as d3.drag's ev.dx/ev.dy so
 * callers don't need to change their drag handlers.
 */

const DRAG_THRESHOLD_PX = 3;

/**
 * Bind drag behaviour to a single element.
 * Call once per element — uses a marker to prevent double-binding.
 *
 * @param {Element}  el
 * @param {object}   handlers
 * @param {Function} handlers.getData   () → datum (called on pointerdown)
 * @param {Function} handlers.onStart   (datum, event) → void
 * @param {Function} handlers.onDrag    ({ dx, dy, sourceEvent }, datum) → void
 * @param {Function} handlers.onEnd     ({ sourceEvent }, datum) → void
 */
export function bindNodeDrag(el, { getData, onStart, onDrag, onEnd }) {
    if (el._kgDragBound) return;
    el._kgDragBound = true;

    let state     = 'idle';   // idle | pending | dragging
    let startX    = 0, startY  = 0;
    let lastX     = 0, lastY   = 0;
    let pointerId = null;
    let datum     = null;

    el.addEventListener('pointerdown', ev => {
        if (ev.button !== 0 || state !== 'idle') return;
        datum = getData();
        if (!datum) return;
        state     = 'pending';
        pointerId = ev.pointerId;
        startX = lastX = ev.clientX;
        startY = lastY = ev.clientY;
    });

    el.addEventListener('pointermove', ev => {
        if (state === 'idle' || ev.pointerId !== pointerId) return;

        if (state === 'pending') {
            if (Math.hypot(ev.clientX - startX, ev.clientY - startY) < DRAG_THRESHOLD_PX) return;
            // Crossed threshold — become the pointer owner, start drag
            state = 'dragging';
            try { el.setPointerCapture(ev.pointerId); } catch {}
            document.body.style.userSelect = 'none';   // suppress text selection for entire drag
            onStart?.(datum, ev);
        }

        const dx = ev.clientX - lastX;
        const dy = ev.clientY - lastY;
        lastX = ev.clientX;
        lastY = ev.clientY;
        if (dx !== 0 || dy !== 0) {
            onDrag?.({ dx, dy, sourceEvent: ev }, datum);
        }
    });

    const stop = (ev) => {
        if (state === 'idle' || ev.pointerId !== pointerId) return;
        const wasDragging = state === 'dragging';
        state = 'idle';
        pointerId = null;
        document.body.style.userSelect = '';   // restore text selection
        if (wasDragging) onEnd?.({ sourceEvent: ev }, datum);
        datum = null;
    };

    el.addEventListener('pointerup',     stop);
    el.addEventListener('pointercancel', stop);
}
