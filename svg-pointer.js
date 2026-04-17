/**
 * svg-pointer — client coordinate → SVG element coordinate conversion.
 *
 * Replaces d3.pointer(event) / d3.pointer(event, refEl).
 *
 * D3's d3.pointer uses getScreenCTM().inverse() internally — this does the same.
 * Works for any SVG element including transformed <g> elements, so coordinates
 * are returned in that element's own coordinate space (i.e. graph space when
 * called with the kg-viewport <g> as the reference element).
 */

/**
 * Convert a pointer event's client coordinates to SVG element space.
 *
 * @param {PointerEvent|MouseEvent} event
 * @param {SVGElement}              refEl   SVG element to use as coordinate reference.
 *                                          Pass the kg-viewport <g> to get graph-space coords.
 * @returns {[number, number]}  [x, y] in refEl's coordinate space
 */
export function svgPointer(event, refEl) {
    const ctm = refEl.getScreenCTM?.();
    if (ctm) {
        const inv = ctm.inverse();
        return [
            event.clientX * inv.a + event.clientY * inv.c + inv.e,
            event.clientX * inv.b + event.clientY * inv.d + inv.f,
        ];
    }
    // Fallback for elements without CTM (e.g. not yet mounted)
    const rect = refEl.getBoundingClientRect();
    return [event.clientX - rect.left, event.clientY - rect.top];
}
