// js/subtitle-renderer.js
// Handles rendering of subtitle cues onto the overlay.
// Uses DOMPurify for sanitization.

import DOMPurify from 'https://cdn.jsdelivr.net/npm/dompurify@2.5.5/dist/purify.min.js';

export class SubtitleRenderer {
  constructor() {
    this.overlay = document.getElementById('subtitleOverlay');
    if (!this.overlay) {
      this.overlay = document.createElement('div');
      this.overlay.id = 'subtitleOverlay';
      this.overlay.className = 'subtitle-overlay';
      document.body.appendChild(this.overlay);
    }
    this.lastRenderedHTML = '';
    this.lastTime = -1;
  }

  /** Update the whole cue list (e.g., after loading a new track). */
  update(cues) {
    this.cues = cues || [];
  }

  /** Render the active cues for the given time (seconds). */
  render(activeCues) {
    if (!this.overlay) return;
    const now = performance.now();
    // Throttle to avoid re‑rendering within 50 ms.
    if (Math.abs(now - this.lastTime) < 50) return;
    this.lastTime = now;

    const html = activeCues.map(c => `<div class="subtitle-cue">${this._sanitize(c.text)}</div>`).join('');
    if (html !== this.lastRenderedHTML) {
      this.overlay.innerHTML = html;
      this.overlay.classList.toggle('visible', !!html);
      this.lastRenderedHTML = html;
    }
  }

  _sanitize(html) {
    return DOMPurify.sanitize(html, {
      ALLOWED_TAGS: ['b', 'i', 'u', 's', 'ruby', 'rt', 'c', 'span', 'br'],
      ALLOWED_ATTR: ['class', 'style'],
      ALLOWED_STYLES: ['color']
    });
  }
}
