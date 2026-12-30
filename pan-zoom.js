/**
 * bindPanZoom — framework-agnostic pan/zoom event binding and DOM application.
 *
 * Binds wheel + pointer drag to targetEl, writes the canvas transform to
 * viewportEl (SVG mode) or calls onApplyTransform (CSS mode), and exposes
 * an animateTo() controller for programmatic navigation.
 *
 * SVG mode (default — existing wity-app usage, zero changes):
 *   bindPanZoom(svgEl, viewportEl, canvas)
 *   → writes transform attribute on <g class="kg-viewport">
 *
 * CSS mode (new — for div-based layouts):
 *   bindPanZoom(containerEl, null, canvas, { onApplyTransform: (t) => el.style.transform = t })
 *   → calls onApplyTransform with a CSS matrix() string on every change
 *   → set dragTarget: 'any' so drag works on the whole container, not just SVG background
 *
 * @param {Element}          targetEl            Element that receives wheel/pointer events
 * @param {SVGGElement|null} viewportEl          SVG <g> to transform (null in CSS mode)
 * @param {object}           canvas              GraphCanvasState or PanZoomState instance
 * @param {object}           [opts]
 * @param {Function}         [opts.onTransformChange]   Called after every transform apply
 * @param {'svg'|'css'}      [opts.mode]                Explicit mode. 'svg' writes transform
 *                                                       attribute on viewportEl. 'css' calls
 *                                                       onApplyTransform instead. Inferred from
 *                                                       onApplyTransform presence if omitted.
 * @param {Function}         [opts.onApplyTransform]    Required in CSS mode — called with
 *                                                       transform string on every change
 * @param {'background'|'any'} [opts.dragTarget='background']
 *                                                'any' — drag starts on any pointer event
 *                                                'background' — default SVG behaviour
 * @param {(ev: PointerEvent) => boolean} [opts.pans]  whether a press that could pan does: a surface's tool may
 *                                                claim the background (draw a region, place a thing) — false
 *                                                leaves the press to it. Default: every such press pans
 * @returns {{ applyTransform, animateTo, animateToFit, destroy }}
 */
export function bindPanZoom(targetEl, viewportEl, canvas, opts = {}) {
    const { onTransformChange, onApplyTransform, dragTarget = 'background', mode, pans } = opts;
    // CSS mode: explicit mode:'css', or inferred when onApplyTransform is provided
    const cssMode = mode === 'css' || (mode == null && onApplyTransform != null);

    const PAN_ANIMATION_DURATION = 300;   // ms
    const PAN_ANIMATION_INTERVAL = 15;    // ms per step
    const ZOOM_TRANSITION_TIME   = 250;   // ms

    let _panIntervalId = null;
    let _zoomRafId     = null;

    // ─── Core apply ───────────────────────────────────────────────────────────

    function applyTransform() {
        if (cssMode) {
            onApplyTransform?.(canvas.getTransform());
        } else if (viewportEl) {
            viewportEl.setAttribute('transform', canvas.getTransform());
        }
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
        cancelAnimationFrame(_zoomRafId);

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
                    const vp        = canvas.getViewport?.() ?? { width: 900, height: 500 };
                    const fx        = focalPoint?.x ?? vp.width  / 2;
                    const fy        = focalPoint?.y ?? vp.height / 2;

                    const tick = (now) => {
                        const p    = Math.min((now - t0) / ZOOM_TRANSITION_TIME, 1);
                        const newZ = startZoom + dz * (p * p);   // ease-in quadratic
                        canvas.zoomToPoint(newZ, fx, fy);
                        applyTransform();
                        if (p < 1) {
                            _zoomRafId = requestAnimationFrame(tick);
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

    /**
     * Animate pan and zoom simultaneously to fit a pre-computed getFitToContent result.
     *
     * Unlike animateTo() which sequences pan → zoom, this interpolates both in a
     * single RAF loop so the computed pan (which is zoom-dependent) stays correct
     * throughout the transition.
     *
     * @param {{ pan: { x, y }, zoom: number } | null} fitResult  Return value of getFitToContent()
     * @param {Function} [onComplete]
     */
    function animateToFit(fitResult, onComplete) {
        if (!fitResult) return;
        clearInterval(_panIntervalId);
        cancelAnimationFrame(_zoomRafId);

        const FIT_DURATION = 350;   // ms
        const startPan     = { x: canvas.pan.x, y: canvas.pan.y };
        const startZoom    = canvas.zoom;
        const { pan: targetPan, zoom: targetZoom } = fitResult;
        const t0 = performance.now();

        const tick = (now) => {
            const raw = Math.min((now - t0) / FIT_DURATION, 1);
            const p   = 1 - Math.pow(1 - raw, 3);   // ease-out cubic

            canvas.setZoomRaw(startZoom + (targetZoom - startZoom) * p);
            canvas.setPan(
                startPan.x + (targetPan.x - startPan.x) * p,
                startPan.y + (targetPan.y - startPan.y) * p,
            );
            applyTransform();

            if (raw < 1) {
                _zoomRafId = requestAnimationFrame(tick);
            } else {
                canvas.setZoomRaw(targetZoom);
                canvas.setPan(targetPan.x, targetPan.y);
                applyTransform();
                onComplete?.();
            }
        };
        _zoomRafId = requestAnimationFrame(tick);
    }

    // ─── Event binding ────────────────────────────────────────────────────────

    targetEl.style.touchAction = 'none';

    function _onWheel(ev) {
        ev.preventDefault();
        const rect   = targetEl.getBoundingClientRect();
        const factor = Math.exp(-ev.deltaY * 0.003);
        canvas.zoomToPoint(canvas.zoom * factor, ev.clientX - rect.left, ev.clientY - rect.top);
        applyTransform();
    }

    // ─── Pointer tracking (single-pointer pan + multi-pointer pinch-zoom) ────

    const _pointers = new Map();
    let _dragging = false;
    let _lastX = 0, _lastY = 0;
    let _pinching = false;
    let _lastPinchDist = 0;
    let _lastPinchMidX = 0;
    let _lastPinchMidY = 0;

    function _pointerMid() {
        const pts = [..._pointers.values()];
        return {
            x: (pts[0].x + pts[1].x) / 2,
            y: (pts[0].y + pts[1].y) / 2,
        };
    }

    function _pointerDist() {
        const pts = [..._pointers.values()];
        const dx = pts[1].x - pts[0].x;
        const dy = pts[1].y - pts[0].y;
        return Math.sqrt(dx * dx + dy * dy);
    }

    function _onPointerDown(ev) {
        const isBackground = dragTarget === 'any'
            || ev.target === targetEl
            || ev.target.getAttribute('name') === 'background';
        if (!isBackground || (pans && !pans(ev))) return;

        _pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
        if (targetEl.setPointerCapture) targetEl.setPointerCapture(ev.pointerId);

        if (_pointers.size === 2) {
            _dragging = false;
            _pinching = true;
            _lastPinchDist = _pointerDist();
            const mid = _pointerMid();
            _lastPinchMidX = mid.x;
            _lastPinchMidY = mid.y;
        } else if (_pointers.size === 1) {
            _dragging = true;
            _pinching = false;
            _lastX = ev.clientX;
            _lastY = ev.clientY;
        }

        document.body.style.userSelect = 'none';
    }

    function _onPointerMove(ev) {
        if (!_pointers.has(ev.pointerId)) return;
        _pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });

        if (_pinching && _pointers.size >= 2) {
            const dist = _pointerDist();
            const mid  = _pointerMid();
            const rect = targetEl.getBoundingClientRect();

            // Pinch zoom around midpoint
            if (_lastPinchDist > 0) {
                const factor = dist / _lastPinchDist;
                const fx = mid.x - rect.left;
                const fy = mid.y - rect.top;
                canvas.zoomToPoint(canvas.zoom * factor, fx, fy);
            }

            // Pan by midpoint delta
            canvas.panBy(mid.x - _lastPinchMidX, mid.y - _lastPinchMidY);

            _lastPinchDist = dist;
            _lastPinchMidX = mid.x;
            _lastPinchMidY = mid.y;
            applyTransform();
            return;
        }

        if (_dragging) {
            canvas.panBy(ev.clientX - _lastX, ev.clientY - _lastY);
            _lastX = ev.clientX;
            _lastY = ev.clientY;
            applyTransform();
        }
    }

    function _onPointerStop(ev) {
        _pointers.delete(ev.pointerId);

        if (_pinching) {
            _pinching = false;
            // If one pointer remains, resume single-pointer pan from its current position
            if (_pointers.size === 1) {
                const remaining = [..._pointers.values()][0];
                _dragging = true;
                _lastX = remaining.x;
                _lastY = remaining.y;
            }
        }

        if (_pointers.size === 0) {
            _dragging = false;
            document.body.style.userSelect = '';
        }
    }

    targetEl.addEventListener('wheel',         _onWheel,       { passive: false });
    targetEl.addEventListener('pointerdown',   _onPointerDown);
    targetEl.addEventListener('pointermove',   _onPointerMove);
    targetEl.addEventListener('pointerup',     _onPointerStop);
    targetEl.addEventListener('pointercancel', _onPointerStop);

    // ─── Controller ───────────────────────────────────────────────────────────

    function destroy() {
        clearInterval(_panIntervalId);
        cancelAnimationFrame(_zoomRafId);
        targetEl.style.touchAction = '';
        targetEl.removeEventListener('wheel',         _onWheel);
        targetEl.removeEventListener('pointerdown',   _onPointerDown);
        targetEl.removeEventListener('pointermove',   _onPointerMove);
        targetEl.removeEventListener('pointerup',     _onPointerStop);
        targetEl.removeEventListener('pointercancel', _onPointerStop);
    }

    return { applyTransform, animateTo, animateToFit, destroy };
}
