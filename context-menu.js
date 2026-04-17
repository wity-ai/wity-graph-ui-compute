/**
 * bindContextMenu — context-menu event binding for graph canvases.
 *
 * Listens for right-click on the SVG, determines whether the target is a node
 * or the canvas background, computes container-relative screen coordinates,
 * and fires the appropriate callback. Zero rendering — purely event + geometry.
 *
 * Node detection: walks up the DOM from event.target looking for an element
 * with a `uid` attribute (foreignObject) or `vector-uid` attribute (inner node el).
 *
 * @param {SVGElement}  svgEl        The graph SVG element to listen on.
 * @param {HTMLElement} containerEl  The positioned container (used for coord math).
 * @param {object}      callbacks
 * @param {function}    [callbacks.onNodeContext]    ({ uid, x, y }) → void
 * @param {function}    [callbacks.onCanvasContext]  ({ x, y })      → void
 * @returns {function}  unbind — call to remove the listener.
 */
export function bindContextMenu(svgEl, containerEl, { onNodeContext, onCanvasContext } = {}) {
    function handler(ev) {
        ev.preventDefault();

        const rect = containerEl.getBoundingClientRect();
        const x    = ev.clientX - rect.left;
        const y    = ev.clientY - rect.top;

        // Walk up from the event target to find a node uid.
        let uid = null;
        let el  = ev.target;
        while (el && el !== svgEl) {
            if (el.hasAttribute?.('uid'))        { uid = el.getAttribute('uid');        break; }
            if (el.hasAttribute?.('vector-uid')) { uid = el.getAttribute('vector-uid'); break; }
            el = el.parentElement;
        }

        if (uid) {
            onNodeContext?.({ uid, x, y });
        } else {
            onCanvasContext?.({ x, y });
        }
    }

    svgEl.addEventListener('contextmenu', handler);
    return () => svgEl.removeEventListener('contextmenu', handler);
}
