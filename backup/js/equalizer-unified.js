// equalizer-unified.js – Unified Equalizer implementation
// This module replaces the legacy equalizer.js and works with the shared AudioContext from PlayerState.
// It provides the same public API expected by the UI (applyPreset, setBass, setMid, setTreble, setEnabled, reset, getSettings).

class EqualizerUnified {
    constructor() {
        this.audioContext = null;
        this.sourceNode = null;
        this.bassFilter = null;
        this.midFilter = null;
        this.trebleFilter = null;
        this.gainNode = null;
        this._sharedChain = false;
        this.enabled = false;
        this.bass = 0;
        this.mid = 0;
        this.treble = 0;
        this.STORAGE_KEY = 'sz_equalizer_settings';
        this.presets = {
            flat:        { bass: 0,   mid: 0,   treble: 0   },
            bass_boost:  { bass: 8,   mid: 0,   treble: -2  },
            treble_boost:{ bass: -2,  mid: 0,   treble: 8   },
            voice:       { bass: -3,  mid: 5,   treble: 3   },
            cinema:      { bass: 6,   mid: -1,  treble: 4   },
            rock:        { bass: 5,   mid: -1,  treble: 6   },
            classical:   { bass: -2,  mid: -1,  treble: 3   },
            jazz:        { bass: 3,   mid: 2,   treble: 4   },
            pop:         { bass: 4,   mid: 1,   treble: 3   },
            electronic:  { bass: 7,   mid: -1,  treble: 5   }
        };
        this.init();
    }

    // ---------------------------------------------------------------------
    // Initialization & audio chain handling
    // ---------------------------------------------------------------------
    init() {
        this.loadSettings();
        if (!window.AudioContext && !window.webkitAudioContext) {
            console.warn('⚠️ AudioContext not available');
            return;
        }
        // Wait for video to be ready
        if (typeof PlayerState !== 'undefined' && PlayerState.video) {
            this.connectToVideo();
        } else {
            document.addEventListener('DOMContentLoaded', () => setTimeout(() => this.connectToVideo(), 500));
        }
        this.createIndicator();
        this.updateIndicator();
    }

    connectToVideo() {
        if (typeof PlayerState === 'undefined' || !PlayerState?.video) {
            console.warn('[EqualizerUnified] Video not found — esperando evento trvzst:ready');
            window.addEventListener('trvzst:ready', () => this.connectToVideo(), { once: true });
            return;
        }
        const video = PlayerState.video;
        // If core already has an audio chain, reuse it
        const core = window.PlayerState;
        this._sharedChain = !!(core && core.audioContext && core.audioSource);
        if (this._sharedChain) {
            this.audioContext = core.audioContext;
            this.sourceNode = core.audioSource;
        } else {
            if (!this.audioContext) {
                try {
                    const AC = window.AudioContext || window.webkitAudioContext;
                    this.audioContext = new AC();
                } catch (e) {
                    console.error('[EqualizerUnified] Failed to create AudioContext', e);
                    return;
                }
            }
            try {
                this.sourceNode = this.audioContext.createMediaElementSource(video);
            } catch (e) {
                console.warn('[EqualizerUnified] Video already attached to a source, skipping');
                return;
            }
        }
        // Build filters
        this.bassFilter = this.audioContext.createBiquadFilter();
        this.bassFilter.type = 'lowshelf';
        this.bassFilter.frequency.value = 200;
        this.bassFilter.gain.value = this.enabled ? this.bass : 0;

        this.midFilter = this.audioContext.createBiquadFilter();
        this.midFilter.type = 'peaking';
        this.midFilter.frequency.value = 1000;
        this.midFilter.Q.value = 1;
        this.midFilter.gain.value = this.enabled ? this.mid : 0;

        this.trebleFilter = this.audioContext.createBiquadFilter();
        this.trebleFilter.type = 'highshelf';
        this.trebleFilter.frequency.value = 8000;
        this.trebleFilter.gain.value = this.enabled ? this.treble : 0;

        if (this._sharedChain && core._gainNode) {
            this.gainNode = core._gainNode;
        } else {
            this.gainNode = this.audioContext.createGain();
            this.gainNode.gain.value = 1;
        }
        // Connect chain safely
        try {
            this.sourceNode.connect(this.bassFilter);
            this.bassFilter.connect(this.midFilter);
            this.midFilter.connect(this.trebleFilter);
            this.trebleFilter.connect(this.gainNode);
            if (!this._sharedChain) this.gainNode.connect(this.audioContext.destination);
            console.log('✅ [EqualizerUnified] Audio chain connected' + (this._sharedChain ? ' (shared)' : ''));
        } catch (e) {
            console.error('[EqualizerUnified] Chain connection error', e);
            this.destroyAudioChain();
        }
    }

    destroyAudioChain() {
        try {
            if (this._sharedChain && this.sourceNode) {
                try { this.sourceNode.disconnect(); } catch {}
                const core = window.PlayerState;
                if (core?.audioSource && core?._gainNode) {
                    this.sourceNode.connect(core._gainNode);
                } else if (core?.audioContext) {
                    this.sourceNode.connect(core.audioContext.destination);
                }
            } else if (this.sourceNode) {
                this.sourceNode.disconnect();
                this.sourceNode = null;
            }
            [this.bassFilter, this.midFilter, this.trebleFilter].forEach(f => { if (f) { f.disconnect(); } });
            if (this.gainNode && !this._sharedChain) this.gainNode.disconnect();
            console.log('[EqualizerUnified] Audio chain destroyed');
        } catch (e) {
            console.warn('[EqualizerUnified] destroy error', e);
        }
    }

    destroy() {
        this.destroyAudioChain();
        if (this.audioContext && this.audioContext.state !== 'closed' && !this._sharedChain) {
            this.audioContext.close().catch(() => {});
        }
        this.audioContext = null;
        const ind = document.getElementById('eqIndicator');
        if (ind) ind.remove();
        console.log('[EqualizerUnified] Fully destroyed');
    }

    // ---------------------------------------------------------------------
    // Public API (mirrors legacy behavior)
    // ---------------------------------------------------------------------
    setBass(v) { this.bass = this.clamp(v, -15, 15); this.updateFilters(); this.saveSettings(); this.updateIndicator(); }
    setMid(v)  { this.mid = this.clamp(v, -15, 15); this.updateFilters(); this.saveSettings(); this.updateIndicator(); }
    setTreble(v){ this.treble = this.clamp(v, -15, 15); this.updateFilters(); this.saveSettings(); this.updateIndicator(); }

    setEnabled(en) {
        this.enabled = !!en;
        if (!this.enabled) {
            if (this.bassFilter) this.bassFilter.gain.value = 0;
            if (this.midFilter) this.midFilter.gain.value = 0;
            if (this.trebleFilter) this.trebleFilter.gain.value = 0;
        } else {
            this.updateFilters();
        }
        this.saveSettings();
        this.updateIndicator();
    }

    toggle() { this.setEnabled(!this.enabled); return this.enabled; }

    reset() {
        this.bass = 0; this.mid = 0; this.treble = 0; this.enabled = false;
        this.updateFilters();
        this.saveSettings();
        this.updateIndicator();
    }

    applyPreset(name) {
        const preset = this.presets[name];
        if (!preset) { console.warn(`[EqualizerUnified] Preset "${name}" not found`); return false; }
        this.bass = preset.bass; this.mid = preset.mid; this.treble = preset.treble; this.enabled = true;
        this.updateFilters(); this.saveSettings(); this.updateIndicator();
        console.log(`[EqualizerUnified] Preset applied: ${name}`);
        return true;
    }

    getSettings() { return { enabled: this.enabled, bass: this.bass, mid: this.mid, treble: this.treble }; }

    // ---------------------------------------------------------------------
    // Internals
    // ---------------------------------------------------------------------
    updateFilters() {
        if (!this.bassFilter || !this.midFilter || !this.trebleFilter) return;
        if (this.enabled) {
            this.bassFilter.gain.value = this.bass;
            this.midFilter.gain.value = this.mid;
            this.trebleFilter.gain.value = this.treble;
        } else {
            this.bassFilter.gain.value = 0;
            this.midFilter.gain.value = 0;
            this.trebleFilter.gain.value = 0;
        }
    }

    clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }

    saveSettings() {
        const data = { enabled: this.enabled, bass: this.bass, mid: this.mid, treble: this.treble };
        try { localStorage.setItem(this.STORAGE_KEY, JSON.stringify(data)); }
        catch (e) { console.warn('[EqualizerUnified] Save error', e); }
    }

    loadSettings() {
        try {
            const raw = localStorage.getItem(this.STORAGE_KEY);
            if (raw) {
                const cfg = JSON.parse(raw);
                this.enabled = cfg.enabled || false;
                this.bass = cfg.bass || 0;
                this.mid = cfg.mid || 0;
                this.treble = cfg.treble || 0;
                console.log('[EqualizerUnified] Settings loaded', cfg);
            }
        } catch (e) { console.warn('[EqualizerUnified] Load error', e); }
    }

    // ---------------------------------------------------------------------
    // UI Indicator (kept from legacy implementation)
    // ---------------------------------------------------------------------
    createIndicator() {
        const indicator = document.createElement('div');
        indicator.id = 'eqIndicator';
        indicator.className = 'eq-indicator';
        indicator.innerHTML = '<span class="material-icons-round">equalizer</span> EQ';
        indicator.style.cssText = `
            position: fixed;
            top: calc(var(--navbar-h, 60px) + 12px);
            left: 12px;
            background: var(--accent-soft, rgba(215,167,90,0.14));
            backdrop-filter: blur(12px);
            border: 1px solid var(--accent, #d7a75a);
            color: var(--accent, #d7a75a);
            padding: 6px 12px;
            border-radius: var(--r-full, 9999px);
            font-size: 0.75rem;
            font-weight: 600;
            display: none;
            align-items: center;
            gap: 6px;
            z-index: 50;
            box-shadow: 0 4px 12px rgba(0,0,0,0.2);
            cursor: pointer;
            transition: all 0.2s ease;
        `;
        indicator.addEventListener('mouseenter', () => { indicator.style.transform = 'scale(1.05)'; });
        indicator.addEventListener('mouseleave', () => { indicator.style.transform = 'scale(1)'; });
        indicator.addEventListener('click', () => { this.toggle(); if (window.showTrvzstNotify) window.showTrvzstNotify(`Ecualizador ${this.enabled ? 'activado' : 'desactivado'}`, this.enabled ? 'success' : 'info', 2000); });
        document.body.appendChild(indicator);
        this.indicator = indicator;
        if (!document.getElementById('eqIndicatorStyles')) {
            const style = document.createElement('style');
            style.id = 'eqIndicatorStyles';
            style.textContent = `
                @keyframes slideInLeft { from { opacity:0; transform:translateX(-20px);} to { opacity:1; transform:translateX(0);} }
                .eq-indicator .material-icons-round { font-size:1rem; }
            `;
            document.head.appendChild(style);
        }
    }

    updateIndicator() {
        if (!this.indicator) return;
        const active = this.enabled && (this.bass !== 0 || this.mid !== 0 || this.treble !== 0);
        this.indicator.style.display = active ? 'flex' : 'none';
        if (active) {
            const b = this.bass > 0 ? `+${this.bass}` : this.bass;
            const m = this.mid > 0 ? `+${this.mid}` : this.mid;
            const t = this.treble > 0 ? `+${this.treble}` : this.treble;
            this.indicator.title = `Ecualizador activo\nBass: ${b}dB\nMid: ${m}dB\nTreble: ${t}dB`;
        }
    }

    // ---------------------------------------------------------------------
    // Facade installation – replaces legacy window.equalizer implementation
    // ---------------------------------------------------------------------
    installFacade() {
        const legacy = window.equalizerInstance; // keep reference for state sync if needed
        window.equalizer = {
            applyPreset: (name) => this.applyPreset(name),
            setBass: (v) => this.setBass(v),
            setMid: (v) => this.setMid(v),
            setTreble: (v) => this.setTreble(v),
            setEnabled: (en) => this.setEnabled(en),
            reset: () => this.reset(),
            getSettings: () => this.getSettings()
        };
        console.log('✅ window.equalizer (unified) installed');
    }
}

// Auto‑initialization when the script is loaded in a browser context
if (typeof window !== 'undefined') {
    window.EqualizerUnified = EqualizerUnified;
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => {
            window.equalizerInstance = new EqualizerUnified();
            window.equalizerInstance.installFacade();
        });
    } else {
        window.equalizerInstance = new EqualizerUnified();
        window.equalizerInstance.installFacade();
    }
}

// Export for environments that support CommonJS
if (typeof module !== 'undefined' && module.exports) {
    module.exports = EqualizerUnified;
}
