/**
 * graph-ui-compute — UI geometry compute layer.
 *
 * Sits between graph-headless (pure math) and the presentation layer (Muffin/React).
 * Zero framework dependencies. Can be extracted as a standalone package.
 *
 * Responsibilities:
 *   - Keyed DOM diffing (enter/update/exit without D3)
 *   - SVG element creation and attribute mapping (named operations, no SVG knowledge in presenter)
 *   - Overlay/panel screen position computation
 *   - SVG coordinate conversion (client → SVG space)
 *   - Node drag interaction (pointer-event drag with threshold)
 *   - Port dot render data derivation
 *
 * The presentation layer executes intent; this layer executes DOM writes.
 *
 *   graph-headless          pure math, no DOM
 *         ↓
 *   graph-ui-compute        DOM geometry, no framework   ← this layer
 *         ↓
 *   knowledge-graph-v2      Muffin presentation layer
 */

export { keyedJoin }              from './keyed-diff.js';
export { svgPointer }             from './svg-pointer.js';
export { bindNodeDrag }           from './node-drag.js';
export { bindPanZoom }            from './pan-zoom.js';
export { relativeScreenPos }      from './overlay-geometry.js';
export { createToolbarRegistry }  from './toolbar-registry.js';
export { bindContextMenu }        from './context-menu.js';
export { computePortDots }        from './port-dots.js';
export { computeObjectPositions } from './object-positions.js';

export {
    ensureLayer,
    createNodeElement,
    updateNodePosition,
    createEdgeElement,
    updateEdgePath,
    createPortDot,
    updatePortDotPosition,
    createTouchPointElement,
    updateTouchPointPosition,
    createPlaceholderLinkElement,
    updatePlaceholderLinkPath,
} from './svg-elements.js';

// Headless re-exports — presentation layer imports everything from @wity/graph-ui-compute only.
export { horizontalLinkPath, getNodeAtPoint, getNodesInRect } from '@wity/graph-headless';

// ─── Port drag ────────────────────────────────────────────────────────────────
// Drag-from-port gesture for drawing edges between existing nodes.
// Pair with getNodeAtPoint (graph-headless) to hit-test the drop target.
export { bindPortDrag }       from './port-drag.js';

// ─── Presence / cursor capture ────────────────────────────────────────────────
// Bridges DOM pointer events to SVG-space coordinates for session/presence use.
// Feed results into SessionLog.record() or PresenceState.updateCursor().
export { bindCursorCapture }  from './cursor-capture.js';

// ─── A knowledge graph on the page ────────────────────────────────────────────
// graph-markup's drawing mounted with no framework; what happens is told as DOM events.
export { mountGraph }         from './mount-graph.js';
export { mountNodeLayer }     from './node-layer.js';
export { planNodes, screenTransform, linksInSight, boxOf } from './node-plan.js';
