// js/subtitle-manager.js
// Central manager for subtitles: parsing, rendering, and synchronization.
// Uses UnifiedSubtitleParser and SubtitleRenderer.

import { UnifiedSubtitleParser } from './unified-subtitle-parser.js';
import { SubtitleRenderer } from './subtitle-renderer.js';

export class SubtitleManager {
  constructor() {
    this.activeCues = [];
    this.parser = new UnifiedSubtitleParser();
    this.renderer = new SubtitleRenderer();
    this.syncOffset = 0; // milliseconds offset for sync adjustments
    this._boundSync = this._sync.bind(this);
  }

  /**
   * Load a subtitle track from a source URL.
   * @param {string} source URL of subtitle file.
   * @param {string} format Expected format: 'srt', 'ass', 'vtt', 'ttml', etc.
   */
  async loadTrack(source, format) {
    try {
      const cues = await this.parser.parse(source, format);
      this.activeCues = cues;
      this.renderer.update(cues);
    } catch (e) {
      console.error('SubtitleManager.loadTrack error:', e);
    }
  }

  /** Attach to a HTMLVideoElement to synchronize subtitles via timeupdate event. */
  attachToVideo(video) {
    if (!video) return;
    video.removeEventListener('timeupdate', this._boundSync);
    video.addEventListener('timeupdate', this._boundSync);
  }

  /** Internal sync handler: renders cues for current time. */
  _sync(event) {
    const video = event.target;
    const currentTime = video.currentTime + this.syncOffset / 1000;
    // Find active cues (simple linear scan – could be optimized with binary search).
    const active = this.activeCues.filter(c => currentTime >= c.start && currentTime <= c.end);
    this.renderer.render(active);
  }

  /** Optional: adjust global sync offset (ms). */
  setSyncOffset(ms) {
    this.syncOffset = ms;
  }
}
