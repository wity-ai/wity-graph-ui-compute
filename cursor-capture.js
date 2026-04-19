/**
 * bindCursorCapture — capture pointer position in SVG coordinate space.
 *
 * Bridges the DOM (pointermove events on the SVG canvas) to graph-absolute
 * SVG coordinates. This is the only place DOM pointer events are converted
 * for presence/session purposes — all downstream code works in SVG space.
 *
 * Why SVG space:
 *   Storing screen coordinates would make recorded positions dependent on
 *   the current pan/zoom. In SVG space, cursor positions are graph-absolute:
 *   they survive pan/zoom changes and are comparable across actors at
 *   different zoom levels. The presentation layer applies the same transform
 *   as everything else — actor cursors follow graph content correctly.
 *
 * Typical usage (local actor):
 *
 *   const capture = bindCursorCapture(svgEl, panZoomState, {
 *     onMove: ({ x, y, timestamp }) => {
 *       // Feed into session log (persists to history)
 *       sessionLog.record({ type: 'cursor:moved', actorId, payload: { x, y }, timestamp });
 *       // Or update presence directly (no history needed)
 *       presenceState.updateCursor(actorId, { x, y });
 *     },
 *     throttleMs: 50,  // 20fps — sufficient for cursor rendering
 *   });
 *
 *   // Later, on teardown:
 *   capture.destroy();
 *
 * @param {SVGElement} svgEl          Root SVG element to listen on
 * @param {object}     panZoomState   PanZoomState instance (provides screenToSvg)
 * @param {object}     options
 * @param {Function}   options.onMove          Called with { x, y, timestamp } in SVG space
 * @param {number}     [options.throttleMs=50] Throttle interval in ms. 0 = no throttle.
 *                                              50ms (20fps) is sufficient for cursor rendering
 *                                              and avoids saturating the session log.
 * @returns {{ destroy: Function }}
 */
export function bindCursorCapture(svgEl, panZoomState, { onMove, throttleMs = 50 }) {
    let lastEmit = 0;

    function handleMove(event) {
        const now = Date.now();
        if (throttleMs > 0 && now - lastEmit < throttleMs) return;
        lastEmit = now;

        const rect    = svgEl.getBoundingClientRect();
        const screenX = event.clientX - rect.left;
        const screenY = event.clientY - rect.top;
        const [x, y]  = panZoomState.screenToSvg(screenX, screenY);

        onMove({ x, y, timestamp: now });
    }

    svgEl.addEventListener('pointermove', handleMove);

    return {
        destroy() {
            svgEl.removeEventListener('pointermove', handleMove);
        },
    };
}
