/**
 * bindPanZoom — framework-agnostic pan/zoom event binding and DOM application.
 *
 * Binds wheel + pointer drag to svgEl, writes the canvas transform to viewportEl,
 * and exposes an animateTo() controller for programmatic navigation.
 *
 * Analogous to bindNodeDrag — the presentation layer calls this once in init(),
 * passes an onTransformChange callback for its own notifications, and delegates
 * all SVG attribute writes and event wiring here.
 *
 * @param {SVGSVGElement}    svgEl       The root <svg> element (receives events)
 * @param {SVGGElement}      viewportEl  The <g class="kg-viewport"> to transform
 * @param {object}           canvas      GraphCanvasState instance
 * @param {object}           [opts]
 * @param {Function}         [opts.onTransformChange]  Called after every transform apply
 * @returns {{ applyTransform, animateTo, destroy }}
 */
export function bindPanZoom(svgEl, viewportEl, canvas, opts = {}) {
    const { onTransformChange } = opts;

    const PAN_ANIMATION_DURATION = 300;   // ms
    const PAN_ANIMATION_INTERVAL = 15;    // ms per step
    const ZOOM_TRANSITION_TIME   = 250;   // ms

    let _panIntervalId = null;

    // ─── Core apply ───────────────────────────────────────────────────────────

    function applyTransform() {
        if (viewportEl) viewportEl.setAttribute('transform', canvas.getTransform());
        onTransformChange?.();
    }

    // ─── Animation ────────────────────────────────────────────────────────────

    /**
     * Sequential pan → zoom animation.
     *
     * Phase 1: setInterval linear pan (no CSS transition).
     * Phase 2: rAF ease-in quadratic zoom around focalPoint.
     *
     * @param {{ x: number, y: number }} targetPan
     * @param {number|null}              [targetZoom]
     * @param {Function}                 [onComplete]
     * @param {{ x: number, y: number }} [focalPoint]
     */
    function animateTo(targetPan, targetZoom = null, onComplete, focalPoint) {
        clearInterval(_panIntervalId);

        const startPan = canvas.pan;
        const steps    = Math.round(PAN_ANIMATION_DURATION / PAN_ANIMATION_INTERVAL);
        const dx       = targetPan.x - startPan.x;
        const dy       = targetPan.y - startPan.y;
        let   step     = 0;

        _panIntervalId = setInterval(() => {
            step++;
            const t = Math.min(step / steps, 1);

            canvas.setPan(startPan.x + dx * t, startPan.y + dy * t);
            applyTransform();

            if (step >= steps) {
                clearInterval(_panIntervalId);
                canvas.setPan(targetPan.x, targetPan.y);
                applyTransform();

                if (targetZoom != null) {
                    const startZoom = canvas.zoom;
                    const dz        = targetZoom - startZoom;
                    const t0        = performance.now();
                    const vp        = canvas.getViewport();
                    const fx        = focalPoint?.x ?? vp.width  / 2;
                    const fy        = focalPoint?.y ?? vp.height / 2;

                    const tick = (now) => {
                        const p    = Math.min((now - t0) / ZOOM_TRANSITION_TIME, 1);
                        const newZ = startZoom + dz * (p * p);   // ease-in quadratic
                        canvas.zoomToPoint(newZ, fx, fy);
                        applyTransform();
                        if (p < 1) {
                            requestAnimationFrame(tick);
                        } else {
                            canvas.zoomToPoint(targetZoom, fx, fy);
                            applyTransform();
                            onComplete?.();
                        }
                    };
                    requestAnimationFrame(tick);
                } else {
                    onComplete?.();
                }
            }
        }, PAN_ANIMATION_INTERVAL);
    }

    // ─── Event binding ────────────────────────────────────────────────────────

    function _onWheel(ev) {
        ev.preventDefault();
        const rect   = svgEl.getBoundingClientRect();
        const factor = Math.exp(-ev.deltaY * 0.003);
        canvas.zoomToPoint(canvas.zoom * factor, ev.clientX - rect.left, ev.clientY - rect.top);
        applyTransform();
    }

    let _dragging = false;
    let _lastX = 0, _lastY = 0;

    function _onPointerDown(ev) {
        if (ev.target !== svgEl && ev.target.getAttribute('name') !== 'background') return;
        _dragging = true;
        _lastX = ev.clientX;
        _lastY = ev.clientY;
        document.body.style.userSelect = 'none';   // suppress text selection for entire pan
    }

    function _onPointerMove(ev) {
        if (!_dragging) return;
        canvas.panBy(ev.clientX - _lastX, ev.clientY - _lastY);
        _lastX = ev.clientX;
        _lastY = ev.clientY;
        applyTransform();
    }

    function _onPointerStop() {
        if (!_dragging) return;
        _dragging = false;
        document.body.style.userSelect = '';   // restore text selection
    }

    svgEl.addEventListener('wheel',         _onWheel,       { passive: false });
    svgEl.addEventListener('pointerdown',   _onPointerDown);
    svgEl.addEventListener('pointermove',   _onPointerMove);
    svgEl.addEventListener('pointerup',     _onPointerStop);
    svgEl.addEventListener('pointercancel', _onPointerStop);

    // ─── Controller ───────────────────────────────────────────────────────────

    function destroy() {
        clearInterval(_panIntervalId);
        svgEl.removeEventListener('wheel',         _onWheel);
        svgEl.removeEventListener('pointerdown',   _onPointerDown);
        svgEl.removeEventListener('pointermove',   _onPointerMove);
        svgEl.removeEventListener('pointerup',     _onPointerStop);
        svgEl.removeEventListener('pointercancel', _onPointerStop);
    }

    return { applyTransform, animateTo, destroy };
}
