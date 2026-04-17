/**
 * createToolbarRegistry — manages floating node toolbar overlays.
 *
 * Each toolbar is a graph-level singleton overlay element that anchors to a
 * slot inside the currently selected node. This layer owns everything about
 * HOW toolbars are positioned — the presentation layer only says WHEN to
 * show/hide them and WHAT data to render.
 *
 * Architecture:
 *   headless    — toolbar data/schema on nodes (availableActions, availableStyleConfig …)
 *   ui-compute  — slot discovery, coordinate math, side-aware transform, drag tracking  ← here
 *   presentation — overlay components (rendering only), SelectionManager (show/hide only)
 *
 * Side-aware transform:
 *   'right' — overlay top-left at slot position  (slot has gap baked in via CSS)
 *   'top'   — overlay bottom-left at slot position + 8px gap  (translate -100% - 8px vertically)
 *   (extend for 'bottom' / 'left' as needed)
 *
 * register({ id, side, overlayEl, component, getSlot })
 *   component must expose: show(data), hide()
 *   overlayEl is the component's host DOM element (style.transform is written directly)
 *
 * show(id, nodeEl, data)       — anchor to node, render data, fix position after paint
 * hide(id)                     — detach and hide
 * hideAll()                    — hide all registered toolbars
 * repositionAll()              — call on every pan/zoom step
 * beginDrag(nodeUid)           — disable transition for frame-accurate drag tracking
 * endDrag()                    — restore transition
 * destroy()                    — clean up
 */

import { relativeScreenPos } from './overlay-geometry.js';

export function createToolbarRegistry(containerEl) {
    // id → { side, overlayEl, component, getSlot, activeNodeEl, showGen }
    const _toolbars = new Map();

    function _applyTransform(t, x, y) {
        const el = t.overlayEl;
        if (!el) return;
        if (t.side === 'top') {
            // Slot is at node top-left. Overlay renders downward, so shift it up
            // by its own rendered height + gap — pure pixels, no calc(%) in transform
            // (percentage in transforms causes pointer-event hit-area misalignment).
            const h = el.getBoundingClientRect().height;
            el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y - h - 8)}px)`;
        } else {
            el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
        }
    }

    function _reposition(t) {
        if (!t.activeNodeEl || !t.overlayEl) return;
        const slot = t.getSlot(t.activeNodeEl);
        if (!slot) return;
        const { x, y } = relativeScreenPos(containerEl, slot);
        _applyTransform(t, x, y);
    }

    return {
        /**
         * Register a toolbar.
         * getComponent is a function — resolved lazily so registration can happen
         * in postRender before child components have connected to composedScope.
         */
        register({ id, side = 'right', getComponent, getSlot }) {
            _toolbars.set(id, {
                side,
                get component() { return getComponent(); },
                get overlayEl()  { return getComponent()?._getDomNode(); },
                getSlot,
                activeNodeEl: null,
                showGen: 0,
            });
        },

        /**
         * Show a toolbar anchored to nodeEl, rendering data.
         * component.show(data) handles rendering + visibility animation.
         * Registry handles all transform/positioning via double-rAF (fixes
         * the "not working until drag" timing issue).
         */
        show(id, nodeEl, data) {
            const t = _toolbars.get(id);
            if (!t || !t.component) return;
            t.activeNodeEl = nodeEl;
            t.showGen = (t.showGen || 0) + 1;
            const gen = t.showGen;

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

        /** Call on every pan/zoom step to keep all visible toolbars aligned. */
        repositionAll() {
            for (const t of _toolbars.values()) _reposition(t);
        },

        /** Disable CSS transition so toolbars track the dragged node frame-by-frame. */
        beginDrag(nodeUid) {
            for (const t of _toolbars.values()) {
                if (t.overlayEl && t.activeNodeEl?.getAttribute('uid') === nodeUid) {
                    t.overlayEl.style.transition = 'none';
                }
            }
        },

        endDrag() {
            for (const t of _toolbars.values()) {
                if (t.overlayEl) t.overlayEl.style.transition = '';
            }
        },

        destroy() {
            _toolbars.clear();
        },
    };
}
