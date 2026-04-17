/**
 * createToolbarRegistry — manages floating node toolbar overlays.
 *
 * Each toolbar is a graph-level singleton overlay element. This layer owns
 * everything about HOW toolbars are positioned.
 *
 * Architecture:
 *   headless    — toolbar data/schema on nodes (availableActions, availableStyleConfig …)
 *   ui-compute  — slot discovery, coordinate math, side-aware transform, drag tracking  ← here
 *   presentation — overlay components (rendering only), SelectionManager (show/hide only)
 *
 * Side-aware positioning:
 *   'right'  — overlay top-left at slot position (slot has gap baked in via CSS)
 *   'top'    — overlay bottom-left at slot + 8px gap (height measured in JS, pure pixels)
 *   'cursor' — positioned at explicit (x, y) screen coords passed to show().
 *              Does NOT reposition on pan/zoom (dismisses instead).
 *              Does NOT participate in drag tracking.
 *
 * register({ id, side, getComponent, getSlot })
 *   component must expose: show(data), hide()
 *   getSlot not used for side:'cursor'
 *
 * show(id, nodeEl, data)           — slot-based toolbars (side: right/top)
 * show(id, { x, y }, data)         — cursor toolbars (side: cursor)
 * hide(id)                         — detach and hide
 * hideAll()                        — hide all registered toolbars
 * repositionAll()                  — call on every pan/zoom step (skips cursor toolbars)
 * beginDrag(nodeUid)               — disable transition for drag tracking (skips cursor)
 * endDrag()                        — restore transition
 * destroy()                        — clean up
 */

import { relativeScreenPos } from './overlay-geometry.js';

export function createToolbarRegistry(containerEl) {
    // id → { side, overlayEl, component, getSlot, activeNodeEl, showGen }
    const _toolbars = new Map();

    function _applyTransform(t, x, y) {
        const el = t.overlayEl;
        if (!el) return;
        if (t.side === 'top') {
            const h = el.getBoundingClientRect().height;
            el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y - h - 8)}px)`;
        } else {
            // 'right' and 'cursor' — place top-left at (x, y)
            el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
        }
    }

    function _reposition(t) {
        // Cursor-anchored toolbars don't track pan/zoom — they sit at a fixed
        // screen position and should be dismissed when the graph moves.
        if (t.side === 'cursor') return;
        if (!t.activeNodeEl || !t.overlayEl) return;
        const slot = t.getSlot(t.activeNodeEl);
        if (!slot) return;
        const { x, y } = relativeScreenPos(containerEl, slot);
        _applyTransform(t, x, y);
    }

    return {
        /**
         * Register a toolbar.
         * getComponent resolved lazily — safe to call in postRender before
         * child components have connected to composedScope.
         */
        register({ id, side = 'right', getComponent, getSlot }) {
            _toolbars.set(id, {
                side,
                get component() { return getComponent(); },
                get overlayEl()  { return getComponent()?._getDomNode(); },
                getSlot:     getSlot ?? (() => null),
                activeNodeEl: null,
                showGen: 0,
            });
        },

        /**
         * Show a toolbar.
         *
         * Slot-based (side: 'right' | 'top'):
         *   show(id, nodeEl, data)  — anchors to nodeEl's slot
         *
         * Cursor (side: 'cursor'):
         *   show(id, { x, y }, data)  — positions at container-relative screen coords
         */
        show(id, nodeElOrCoords, data) {
            const t = _toolbars.get(id);
            if (!t || !t.component) return;

            t.showGen = (t.showGen || 0) + 1;
            const gen = t.showGen;

            if (t.side === 'cursor') {
                const { x, y } = nodeElOrCoords;
                t.activeNodeEl = null;   // cursor toolbars have no node anchor
                t.component.show(data);

                requestAnimationFrame(() => requestAnimationFrame(() => {
                    if (t.showGen !== gen || !t.overlayEl) return;
                    t.overlayEl.style.transition = 'none';
                    _applyTransform(t, x, y);
                    requestAnimationFrame(() => { if (t.overlayEl) t.overlayEl.style.transition = ''; });
                }));
            } else {
                t.activeNodeEl = nodeElOrCoords;
                t.component.show(data);

                requestAnimationFrame(() => requestAnimationFrame(() => {
                    if (t.showGen !== gen || !t.activeNodeEl || !t.overlayEl) return;
                    const slot = t.getSlot(t.activeNodeEl);
                    if (!slot) return;
                    const { x, y } = relativeScreenPos(containerEl, slot);
                    t.overlayEl.style.transition = 'none';
                    _applyTransform(t, x, y);
                    requestAnimationFrame(() => { if (t.overlayEl) t.overlayEl.style.transition = ''; });
                }));
            }
        },

        hide(id) {
            const t = _toolbars.get(id);
            if (!t || !t.component) return;
            t.activeNodeEl = null;
            t.showGen = (t.showGen || 0) + 1;
            t.component.hide();
        },

        hideAll() {
            for (const id of _toolbars.keys()) this.hide(id);
        },

        /** Call on every pan/zoom step. Cursor-anchored toolbars are skipped. */
        repositionAll() {
            for (const t of _toolbars.values()) _reposition(t);
        },

        /** Disable CSS transition so slot-anchored toolbars track drag frame-by-frame. */
        beginDrag(nodeUid) {
            for (const t of _toolbars.values()) {
                if (t.side === 'cursor') continue;
                if (t.overlayEl && t.activeNodeEl?.getAttribute('uid') === nodeUid) {
                    t.overlayEl.style.transition = 'none';
                }
            }
        },

        endDrag() {
            for (const t of _toolbars.values()) {
                if (t.side === 'cursor') continue;
                if (t.overlayEl) t.overlayEl.style.transition = '';
            }
        },

        destroy() {
            _toolbars.clear();
        },
    };
}
