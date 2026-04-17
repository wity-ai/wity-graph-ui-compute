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
 */

import { getPortDots as _getPortDots, getNodeTypeConfig } from '../graph-headless/index.js';

/**
 * Compute port dot positions for all visible nodes.
 *
 * @param {object[]} nodes        Node array from GraphStore
 * @returns {Array<{ nodeUid, portId, side, x, y }>}
 */
export function computePortDots(nodes) {
    return nodes.flatMap(node => _getPortDots(node, getNodeTypeConfig));
}
