/**
 * overlay-geometry — screen-space position computation for floating overlays.
 *
 * Framework-agnostic. Uses getBoundingClientRect to compute where a DOM element
 * sits relative to a container, so floating overlays can be positioned correctly
 * without being moved into the SVG (which would disconnect Muffin/React components).
 *
 * Moved from selection-manager.js#_slotScreenPos.
 */

/**
 * Position of `targetEl` relative to `containerEl` in screen space.
 * Returns { x, y } suitable for use as `left`/`top` CSS or as overlay position.
 *
 * @param {Element} containerEl   The positioned parent (e.g. the graph root div)
 * @param {Element} targetEl      The element to measure (e.g. .kg-action-slot)
 * @returns {{ x: number, y: number }}
 */
export function relativeScreenPos(containerEl, targetEl) {
    const containerRect = containerEl.getBoundingClientRect();
    const targetRect    = targetEl.getBoundingClientRect();
    return {
        x: targetRect.left - containerRect.left,
        y: targetRect.top  - containerRect.top,
    };
}
