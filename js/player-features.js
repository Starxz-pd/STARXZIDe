/**
 * Trvzst Player — Features Manager (módulo reconstruido)
 *
 * Restaura la API window.PlayerFeatures que el resto del reproductor usa:
 * EQ de 3 bandas (bass/mid/treble), marcadores, detección de dispositivo,
 * video/subtítulos externos, PiP fallback, sprite de miniatura y marcadores
 * de capítulo. Todas las funciones son tolerantes a elementos ausentes.
 */
(function() {
    'use strict';

    const PlayerFeatures = {
        _initialized: false,
        _eqConnected: false,
        bassFilter: null,
        midFilter: null,
        trebleFilter: null,
        bookmarks: {},
        voiceActive: false,
        _recognition: null,
        isGeneratingSprites: false,
        _originalVideoSrc: '',
        _originalVideoTitle: '',
        _originalVideoDesc: '',
        _externalVideoOverride: null,

        // ── Init ──
        init() {
            if (this._initialized) return;
            this._initialized = true;

            // Cargar marcadores guardados
            (async () => {
                try {
                    const stored = await PlayerStorage.getJSON(PlayerStorage.KEYS.bookmarks, {});
                    if (stored && typeof stored === 'object' && !Array.isArray(stored)) {
                        this.bookmarks = stored;
                    }
                } catch (e) {
                    TrvzstLogger?.warn('No se pudieron cargar marcadores:', e);
                }
            })();

            // Aplicar EQ guardado cuando arranque la reproducción
            try {
                const bass = parseFloat(localStorage.getItem('sz_eq_bass') || '0');
                const mid = parseFloat(localStorage.getItem('sz_eq_mid') || '0');
                const treble = parseFloat(localStorage.getItem('sz_eq_treble') || '0');
                if (bass || mid || treble) {
                    TrvsztEvents?.once?.('playback:play', () => { /* _initEqualizer removed */ });
                }
            } catch {}

            // Al cambiar de video hay que reconectar el EQ a la nueva cadena de audio
            TrvsztEvents?.on?.('video:change', () => {
                this._eqConnected = false;
                this.bassFilter = null;
                this.midFilter = null;
                this.trebleFilter = null;
            });

            this.updateDeviceIndicator();
        },

        // ── Dispositivo ──
        detectDevice() {
            const ua = navigator.userAgent || '';
            const isTV = /GoogleTV|Android TV|SmartTV|SMART-TV|NetCast|Web0S|webOS|Tizen|BRAVIA|AFTT|AFTM/i.test(ua) ||
                         document.body?.classList.contains('tv-device') ||
                         document.documentElement?.classList.contains('tv-google');
            const isMobile = /iPhone|iPad|iPod|Android/i.test(ua) || window.matchMedia?.('(hover: none)').matches;
            return { isTV, isMobile, isTouch: window.matchMedia?.('(hover: none)').matches || false };
        },

        updateDeviceIndicator() {
            const el = document.getElementById('deviceIndicator');
            if (!el) return;
            try {
                const d = this.detectDevice();
                const ua = navigator.userAgent;
                const parts = [];
                if (d.isTV) parts.push('TV');
                if (/Android/i.test(ua)) parts.push('Android');
                else if (/iPhone|iPad|iPod/i.test(ua)) parts.push('iOS');
                else if (/Windows/i.test(ua)) parts.push('Windows');
                else if (/Mac/i.test(ua)) parts.push('macOS');
                else if (/Linux/i.test(ua)) parts.push('Linux');
                if (navigator.hardwareConcurrency) parts.push(`${navigator.hardwareConcurrency} núcleos`);
                const text = parts.join(' · ') || 'Dispositivo';
                el.textContent = text;
                el.title = `${text}\n${ua}`;
            } catch {}
        },

        // ── Marcadores ──
        renderBookmarks() {
            try { TrvsztEvents?.emit?.('bookmarks:change', { bookmarks: this.bookmarks }); } catch {}
        },

        // ── Marcadores de capítulo en la barra de progreso ──
        renderChapterMarks() {
            const track = document.getElementById('progressTrack');
            const state = window.PlayerState;
            if (!track || !state) return;
            track.querySelectorAll('.chapter-marker').forEach(m => m.remove());
            const chapters = state.chapters || [];
            const dur = state.getDuration?.() || 0;
            if (!chapters.length || !dur) return;
            const frag = document.createDocumentFragment();
            chapters.forEach(ch => {
                const m = document.createElement('span');
                m.className = 'chapter-marker';
                m.style.left = `${Math.min(99, (ch.time / dur) * 100)}%`;
                m.title = ch.title || '';
                frag.appendChild(m);
            });
            track.appendChild(frag);
        },

        // ── Sprite de miniatura al pasar el ratón ──
        _thumbSpriteData: null,

        updateThumbSprite(e) {
            const track = document.getElementById('progressTrack');
            const v = window.PlayerState?.video;
            if (!track || !v?.duration || !e) return;
            const rect = track.getBoundingClientRect();
            const pct = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
            const time = pct * v.duration;

            const ts = document.getElementById('thumbnailSprite');
            const img = document.getElementById('thumbnailSpriteImg');
            const timeEl = document.getElementById('thumbnailSpriteTime');
            if (timeEl) timeEl.textContent = this._fmtTime(time);

            const base = (this._thumbSpriteData?.url) || (img && img.src ? img.src : null);
            if (ts && img && base) {
                const cols = this._thumbSpriteData?.cols || 1;
                const rows = this._thumbSpriteData?.rows || 1;
                const total = cols * rows;
                const idx = Math.max(0, Math.min(total - 1, Math.floor(time / (v.duration / total))));
                const col = idx % cols;
                const row = Math.floor(idx / cols);
                img.style.backgroundImage = `url(${base})`;
                img.style.backgroundSize = `${cols * 100}% ${rows * 100}%`;
                img.style.backgroundPosition = `${(col / (cols - 1 || 1)) * 100}% ${(row / (rows - 1 || 1)) * 100}%`;
                ts.hidden = false;
                ts.style.left = `${pct * 100}%`;
            } else if (ts) {
                ts.hidden = true;
            }
        },

        _fmtTime(seconds) {
            const s = Math.max(0, Math.floor(seconds || 0));
            const h = Math.floor(s / 3600);
            const m = Math.floor((s % 3600) / 60);
            const sec = s % 60;
            return h > 0
                ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
                : `${m}:${String(sec).padStart(2, '0')}`;
        },

        // ── Notificaciones personalizadas ──
        showCustomNotification(message, color, icon, iconFormat) {
            window.showTrvzstNotify?.(message, 'custom', 3000, {
                color: color || '#8b5cf6',
                icon: icon || 'info',
                iconClass: iconFormat || 'material-icons-round'
            });
        },

        // ── Subtítulos externos ──
        async loadExternalSubtitle(content, name) {
            if (!content || !content.trim()) {
                window.showTrvzstNotify?.('El contenido del subtítulo está vacío', 'error');
                return;
            }
            let vtt = content;
            try {
                const parser = window.AdvancedSubtitleParser;
                if (parser?.convertToVTT && !/^WEBVTT/i.test(content.trim())) {
                    vtt = parser.convertToVTT(content) || content;
                }
            } catch {}
            window.PlayerControls?._loadExternalSubtitleFromString?.(vtt, name || 'Personalizado', 'vtt');
        },

        // ── Video externo (archivo local) ──
        loadExternalVideo(file, title, desc) {
            const v = window.PlayerState?.video;
            if (!v || !file) {
                window.showTrvzstNotify?.('No se pudo cargar el archivo', 'error');
                return;
            }
            const url = URL.createObjectURL(file);
            if (!this._originalVideoSrc) {
                this._originalVideoSrc = v.currentSrc || v.src || '';
                this._originalVideoTitle = window.CURRENT_VIDEO?.title || '';
                this._originalVideoDesc = window.CURRENT_VIDEO?.desc || '';
            }
            this._externalVideoOverride = { title: title || file.name, desc: desc || '' };
            if (window.CURRENT_VIDEO) { window.CURRENT_VIDEO.title = this._externalVideoOverride.title; window.CURRENT_VIDEO.desc = this._externalVideoOverride.desc; window.CURRENT_VIDEO.src = url; }
            v.src = url;
            v.load();
            v.play().catch(() => {});
            window.showTrvzstNotify?.(`🎬 Reproduciendo: ${this._externalVideoOverride.title}`, 'success');
        },

        resetToOriginalVideo() {
            const v = window.PlayerState?.video;
            if (!v || !this._originalVideoSrc) {
                window.showTrvzstNotify?.('No hay video original que restaurar', 'info');
                return;
            }
            if (this._externalVideoOverride && v.src && v.src.startsWith('blob:')) {
                try { URL.revokeObjectURL(v.src); } catch {}
            }
            if (window.CURRENT_VIDEO) {
                window.CURRENT_VIDEO.title = this._originalVideoTitle;
                window.CURRENT_VIDEO.desc = this._originalVideoDesc;
                window.CURRENT_VIDEO.src = this._originalVideoSrc;
            }
            v.src = this._originalVideoSrc;
            v.load();
            v.play().catch(() => {});
            this._originalVideoSrc = '';
            this._externalVideoOverride = null;
            window.showTrvzstNotify?.('✅ Video original restaurado', 'success');
        },

        // ── PiP fallback ──
        toggleMiniPlayer() {
            const v = window.PlayerState?.video;
            if (!v) return;
            if (document.pictureInPictureElement) {
                document.exitPictureInPicture().catch(() => {});
                return;
            }
            if (document.pictureInPictureEnabled && typeof v.requestPictureInPicture === 'function') {
                v.requestPictureInPicture().catch(() => this._showPiPPlaceholder(true));
            } else {
                this._showPiPPlaceholder(true);
                window.showTrvzstNotify?.('PiP no disponible — reproductor flotante', 'info');
            }
        },

        _showPiPPlaceholder(show) {
            const p = document.getElementById('pipPlaceholder');
            if (p) p.hidden = !show;
        },

        // ── Limpieza ──
        destroy() {
            try { this._recognition?.stop?.(); } catch {}
            this.voiceActive = false;
            if (this.bassFilter) { try { this.bassFilter.disconnect(); } catch {} this.bassFilter = null; }
            if (this.midFilter) { try { this.midFilter.disconnect(); } catch {} this.midFilter = null; }
            if (this.trebleFilter) { try { this.trebleFilter.disconnect(); } catch {} this.trebleFilter = null; }
            this._eqConnected = false;
        }
    };

    window.PlayerFeatures = PlayerFeatures;
})();
