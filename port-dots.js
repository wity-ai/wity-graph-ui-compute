/**
 * port-dots — compute port dot render data from graph nodes.
 *
 * Wraps graph-headless's getPortDots to produce an array of render instructions
 * for the SVG ports layer (kg-ports). The renderer draws SVG circles at these
 * positions — they are NOT inside HTML foreignObjects.
 *
 * SVG layer order (z-order = DOM order):
 *   kg-edges → kg-nodes → kg-ports → kg-drag-preview
 *
 * Port dot positions are already in SVG/graph space (same coordinate system as
 * node x/y), so they sit correctly under the viewport <g> transform.
 *
 * getNodeTypeConfig is accepted as a parameter (not imported) to avoid the
 * dual-module-instance problem: when graph-headless is a bundled dependency of
 * graph-ui-compute, a direct import would produce a separate NODE_TYPES registry
 * in memory, silently disconnected from registerNodeType calls in the presentation
 * layer. Injecting the function ensures a single shared registry is always used.
 */

import { getPortDots as _getPortDots } from '@wity/graph-headless';

/**
 * Compute port dot positions for all visible nodes.
 *
 * @param {object[]} nodes            Node array from GraphStore
 * @param {Function} getNodeTypeConfig  From the same @wity/graph-headless instance
 *                                      used by the presentation layer and graph-store.
 *                                      Import it once at app init and pass it here.
 * @returns {Array<{ nodeUid, portId, side, x, y, style }>}
 */
export function computePortDots(nodes, getNodeTypeConfig) {
    return nodes.flatMap(node => _getPortDots(node, getNodeTypeConfig));
}
