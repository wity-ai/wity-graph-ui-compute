/**
 * svg-elements — named SVG DOM operations for graph rendering.
 *
 * All SVG namespace knowledge, element creation, and attribute mapping lives here.
 * The presentation layer calls these functions by intent — never by attribute name.
 *
 * Functions follow the pattern:
 *   create*(parentEl, data, ...) → Element   — creates, appends, returns the element
 *   update*(el, data, ...)       → void      — mutates an existing element
 *   ensure*(parentEl, ...)       → Element   — idempotent layer/container creation
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

// ─── Layers ───────────────────────────────────────────────────────────────────

/**
 * Idempotently create (or return existing) a named SVG <g> layer inside parent.
 * @param {SVGElement} parentEl
 * @param {string}     className   CSS class that identifies the layer
 * @param {Element}    [beforeEl]  If given, layer is inserted before this element
 * @returns {SVGGElement}
 */
export function ensureLayer(parentEl, className, beforeEl) {
    let layer = parentEl.querySelector(`g.${className}`);
    if (!layer) {
        layer = document.createElementNS(SVG_NS, 'g');
        layer.setAttribute('class', className);
        parentEl.insertBefore(layer, beforeEl ?? null);
    }
    return layer;
}

// ─── Node foreignObjects ──────────────────────────────────────────────────────

/**
 * Create a <foreignObject> node element and append it before beforeEl (or at end).
 * @param {SVGElement} parentEl
 * @param {object}     d          Node render data: { uid, containerClass, x, y, w, h }
 * @param {string}     markup     Inner HTML (the Muffin component markup)
 * @param {Element}    [beforeEl] Insert before this element for correct z-order
 * @returns {SVGForeignObjectElement}
 */
export function createNodeElement(parentEl, d, markup, beforeEl) {
    const fo = document.createElementNS(SVG_NS, 'foreignObject');
    fo.setAttribute('uid',          d.uid);
    fo.setAttribute('drag-allowed', 'true');
    fo.setAttribute('overflow',     'visible');
    fo.setAttribute('class',        d.containerClass);
    fo.setAttribute('x',            d.x);
    fo.setAttribute('y',            d.y);
    fo.setAttribute('width',        d.w);
    fo.setAttribute('height',       d.h);
    fo.innerHTML = markup;
    parentEl.insertBefore(fo, beforeEl ?? null);
    return fo;
}

/**
 * Move an existing node element to a new position.
 * @param {SVGForeignObjectElement} el
 * @param {object}                  d  { x, y }
 */
export function updateNodePosition(el, d) {
    el.setAttribute('x', d.x);
    el.setAttribute('y', d.y);
}

// ─── Edge paths ───────────────────────────────────────────────────────────────

/**
 * Create an SVG <path> edge element and append it to parentEl.
 * @param {SVGElement} parentEl
 * @param {object}     d  Edge render data: { uid, srcUid, targetUid, path, style: { stroke, strokeWidth?, dashArray?, className? } }
 * @returns {SVGPathElement}
 */
export function createEdgeElement(parentEl, d) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('uid',              d.uid);
    path.setAttribute('src-uid',          d.srcUid);
    path.setAttribute('target-uid',       d.targetUid);
    path.setAttribute('fill',             'none');
    _applyEdgeStyle(path, d);
    parentEl.appendChild(path);
    return path;
}

/**
 * Update an existing edge path's geometry and style.
 * @param {SVGPathElement} el
 * @param {object}         d  { path, style }
 */
export function updateEdgePath(el, d) {
    _applyEdgeStyle(el, d);
}

// ─── Port dots ────────────────────────────────────────────────────────────────

/**
 * Create an SVG <circle> port dot and append it to parentEl.
 *
 * Style fields (all optional — sensible defaults applied):
 *   color        {string}  Fill color.                          Default: '#6b7280'
 *   radius       {number}  Circle radius in px.                 Default: 6
 *   stroke       {string}  Stroke (outline) color.              Default: 'none'
 *   strokeWidth  {number}  Stroke width in px.                  Default: 0
 *   opacity      {number}  0–1 opacity.                         Default: 1
 *   className    {string}  CSS class(es) for full CSS styling.  Default: none
 *                          When set, CSS takes full control —
 *                          use fill/stroke/r in CSS rather than style fields.
 *
 * @param {SVGElement} parentEl
 * @param {object}     d  { nodeUid, portId, x, y, style? }
 * @returns {SVGCircleElement}
 */
export function createPortDot(parentEl, d) {
    const s = d.style ?? {};
    const c = document.createElementNS(SVG_NS, 'circle');
    c.setAttribute('node-uid',    d.nodeUid);
    c.setAttribute('port-id',     d.portId);
    c.setAttribute('cx',          d.x);
    c.setAttribute('cy',          d.y);
    c.setAttribute('r',           s.radius      ?? 6);
    c.setAttribute('fill',        s.color       ?? '#6b7280');
    c.setAttribute('stroke',      s.stroke      ?? 'none');
    c.setAttribute('stroke-width', s.strokeWidth ?? 0);
    if (s.opacity  != null) c.setAttribute('opacity', s.opacity);
    if (s.className)        c.setAttribute('class',   s.className);
    parentEl.appendChild(c);
    return c;
}

/**
 * Update the position (and optionally style) of an existing port dot.
 * @param {SVGCircleElement} el
 * @param {object}           d  { x, y, style? }
 */
export function updatePortDotPosition(el, d) {
    el.setAttribute('cx', d.x);
    el.setAttribute('cy', d.y);
    if (!d.style) return;
    const s = d.style;
    if (s.radius      != null) el.setAttribute('r',            s.radius);
    if (s.color       != null) el.setAttribute('fill',         s.color);
    if (s.stroke      != null) el.setAttribute('stroke',       s.stroke);
    if (s.strokeWidth != null) el.setAttribute('stroke-width', s.strokeWidth);
    if (s.opacity     != null) el.setAttribute('opacity',      s.opacity);
    if (s.className   != null) el.setAttribute('class',        s.className);
}

// ─── Touch point ──────────────────────────────────────────────────────────────

/**
 * Create an SVG <circle> touch-point indicator and append it to parentEl.
 * @param {SVGElement} parentEl
 * @param {object}     d  { x, y, r, stroke }
 * @returns {SVGCircleElement}
 */
export function createTouchPointElement(parentEl, d) {
    const c = document.createElementNS(SVG_NS, 'circle');
    c.setAttribute('class',             'context-touchpoint');
    c.setAttribute('data-tp',           'tp');
    c.setAttribute('cx',                d.x);
    c.setAttribute('cy',                d.y);
    c.setAttribute('r',                 d.r);
    c.setAttribute('fill',              'none');
    c.setAttribute('stroke',            d.stroke);
    c.setAttribute('stroke-width',      '5');
    c.setAttribute('stroke-dasharray',  '3');
    parentEl.appendChild(c);
    return c;
}

/**
 * Move an existing touch-point indicator.
 * @param {SVGCircleElement} el
 * @param {object}           d  { x, y }
 */
export function updateTouchPointPosition(el, d) {
    el.setAttribute('cx', d.x);
    el.setAttribute('cy', d.y);
}

// ─── Placeholder links ────────────────────────────────────────────────────────

/**
 * Create an SVG <path> for a drag-to-connect placeholder link.
 * @param {SVGElement} parentEl
 * @param {object}     d        { srcUid }
 * @param {string}     pathStr  SVG path data
 * @returns {SVGPathElement}
 */
/**
 * Create an SVG <path> for a drag-to-connect placeholder (rubber-band) link.
 *
 * @param {SVGElement} parentEl
 * @param {object}     d        { srcUid, style?: { stroke, strokeWidth, dashArray, className } }
 * @param {string}     pathStr  SVG path data
 * @returns {SVGPathElement}
 */
export function createPlaceholderLinkElement(parentEl, d, pathStr) {
    const s = d.style ?? {};
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('src-uid',          d.srcUid);
    path.setAttribute('fill',             'none');
    path.setAttribute('stroke',           s.stroke      ?? 'darkgray');
    path.setAttribute('stroke-width',     s.strokeWidth ?? '2px');
    path.setAttribute('stroke-dasharray', s.dashArray   ?? '6 3');
    path.setAttribute('d',                pathStr);
    path.setAttribute('class', s.className ? `placeholder-link ${s.className}` : 'placeholder-link');
    parentEl.appendChild(path);
    return path;
}

/**
 * Update the path data of an existing placeholder link.
 * @param {SVGPathElement} el
 * @param {string}         pathStr
 */
export function updatePlaceholderLinkPath(el, pathStr) {
    el.setAttribute('d', pathStr);
}

// ─── Internal ─────────────────────────────────────────────────────────────────

function _applyEdgeStyle(el, d) {
    el.setAttribute('d',                d.path);
    el.setAttribute('stroke',           d.style.stroke);
    el.setAttribute('stroke-width',     d.style.strokeWidth  ?? '2px');
    el.setAttribute('stroke-dasharray', d.style.dashArray    ?? '');
    if (d.style.className != null) el.className.baseVal = d.style.className;
}
