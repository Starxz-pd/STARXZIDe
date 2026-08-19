/**
 * BlobManager.js
 * Utility for handling Blob URLs (object URLs) within Trvzst Player.
 * Provides caching, automatic revocation, and convenience methods for
 * creating URLs from binary data (e.g., fetched subtitles, video fragments).
 */

class BlobManager {
  constructor() {
    // Map original source identifier -> object URL
    this._urlMap = new Map();
  }

  /**
   * Creates an object URL for the given Blob and stores it under the provided key.
   * If a URL already exists for the key, it is revoked and replaced.
   * @param {string} key - Unique identifier for the blob (e.g., subtitle URL).
   * @param {Blob} blob - The blob data to create an URL for.
   * @returns {string} The generated object URL.
   */
  createUrl(key, blob) {
    if (this._urlMap.has(key)) {
      URL.revokeObjectURL(this._urlMap.get(key));
    }
    const url = URL.createObjectURL(blob);
    this._urlMap.set(key, url);
    return url;
  }

  /**
   * Retrieves an existing object URL for the given key, if any.
   * @param {string} key
   * @returns {string|null}
   */
  getUrl(key) {
    return this._urlMap.get(key) || null;
  }

  /**
   * Revokes and removes the object URL associated with the given key.
   * @param {string} key
   */
  revokeUrl(key) {
    const url = this._urlMap.get(key);
    if (url) {
      URL.revokeObjectURL(url);
      this._urlMap.delete(key);
    }
  }

  /**
   * Clears all stored URLs, revoking each one.
   */
  clearAll() {
    for (const url of this._urlMap.values()) {
      URL.revokeObjectURL(url);
    }
    this._urlMap.clear();
  }
}

export default BlobManager;
