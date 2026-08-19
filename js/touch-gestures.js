/**
 * TouchGestures.js
 * Modern touch gesture handling for Trvzst Player.
 * Supports tap (play/pause), double‑tap (fullscreen), swipe left/right (seek), swipe up/down (volume), and pinch (zoom subtitle size).
 */

class TouchGestures {
  /**
   * @param {HTMLVideoElement} videoElement - The video element to attach gestures to.
   * @param {Object} [options] - Optional callbacks.
   * @param {Function} [options.onTap] - Called on single tap.
   * @param {Function} [options.onDoubleTap] - Called on double tap.
   * @param {Function} [options.onSwipeLeft] - Called on swipe left.
   * @param {Function} [options.onSwipeRight] - Called on swipe right.
   * @param {Function} [options.onSwipeUp] - Called on swipe up.
   * @param {Function} [options.onSwipeDown] - Called on swipe down.
   * @param {Function} [options.onPinch] - Called with scale factor on pinch.
   */
  constructor(videoElement, options = {}) {
    if (!videoElement || !(videoElement instanceof HTMLVideoElement)) {
      throw new Error('TouchGestures requires a valid HTMLVideoElement');
    }
    this.video = videoElement;
    this.opts = options;
    this._initState();
    this._bindEvents();
  }

  _initState() {
    this.lastTap = 0;
    this.tapTimeout = null;
    this.touchStart = null;
    this.touchMove = null;
    this.pinchStartDist = null;
  }

  _bindEvents() {
    this.video.addEventListener('touchstart', this._onTouchStart.bind(this), { passive: true });
    this.video.addEventListener('touchmove', this._onTouchMove.bind(this), { passive: false });
    this.video.addEventListener('touchend', this._onTouchEnd.bind(this));
  }

  _onTouchStart(e) {
    if (e.touches.length === 1) {
      this.touchStart = e.touches[0];
      this.touchMove = null;
    } else if (e.touches.length === 2) {
      // Pinch start
      const [t1, t2] = e.touches;
      this.pinchStartDist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
    }
  }

  _onTouchMove(e) {
    if (e.touches.length === 1 && this.touchStart) {
      this.touchMove = e.touches[0];
    } else if (e.touches.length === 2 && this.pinchStartDist) {
      const [t1, t2] = e.touches;
      const curDist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
      const scale = curDist / this.pinchStartDist;
      if (this.opts.onPinch) this.opts.onPinch(scale);
      e.preventDefault(); // Prevent page scroll during pinch
    }
  }

  _onTouchEnd(e) {
    const now = Date.now();
    const TAP_MAX_DURATION = 250; // ms
    const TAP_MAX_MOVEMENT = 10; // px
    const SWIPE_MIN_DISTANCE = 30; // px
    const SWIPE_MAX_DURATION = 500; // ms

    // Handle single‑finger gestures
    if (e.touches.length === 0 && this.touchStart) {
      const duration = now - this.touchStart.timeStamp;
      const dx = this.touchMove ? this.touchMove.clientX - this.touchStart.clientX : 0;
      const dy = this.touchMove ? this.touchMove.clientY - this.touchStart.clientY : 0;
      const distance = Math.hypot(dx, dy);

      // Tap detection
      if (duration < TAP_MAX_DURATION && distance < TAP_MAX_MOVEMENT) {
        // Double‑tap detection
        if (now - this.lastTap < 300) {
          clearTimeout(this.tapTimeout);
          this.lastTap = 0;
          if (this.opts.onDoubleTap) this.opts.onDoubleTap();
        } else {
          this.lastTap = now;
          this.tapTimeout = setTimeout(() => {
            if (this.opts.onTap) this.opts.onTap();
            this.lastTap = 0;
          }, 300);
        }
        this._reset();
        return;
      }

      // Swipe detection (horizontal dominant)
      if (duration < SWIPE_MAX_DURATION && Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > SWIPE_MIN_DISTANCE) {
        if (dx > 0) {
          if (this.opts.onSwipeRight) this.opts.onSwipeRight();
        } else {
          if (this.opts.onSwipeLeft) this.opts.onSwipeLeft();
        }
        this._reset();
        return;
      }

      // Swipe detection (vertical dominant for volume)
      if (duration < SWIPE_MAX_DURATION && Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > SWIPE_MIN_DISTANCE) {
        if (dy < 0) {
          if (this.opts.onSwipeUp) this.opts.onSwipeUp();
        } else {
          if (this.opts.onSwipeDown) this.opts.onSwipeDown();
        }
        this._reset();
        return;
      }
    }
    // Reset state after any gesture handling
    this._reset();
  }

  _reset() {
    this.touchStart = null;
    this.touchMove = null;
    this.pinchStartDist = null;
  }
}

export default TouchGestures;
