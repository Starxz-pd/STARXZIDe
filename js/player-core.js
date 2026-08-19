/**
 * Trvzst Player â€” Core Engine v5.4 (5.6: Ambilight eliminado por completo)
 */

function _lsGet(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }
function _lsSet(key, val) { try { localStorage.setItem(key, val); } catch (e) {} }
function _lsRemove(key) { try { localStorage.removeItem(key); } catch (e) {} }
// SincronizaciÃ³n multi-dispositivo (toggle smart features): activa por defecto.
function _mdsEnabled() { const v = _lsGet('sz_multidevice_sync'); return v === null || v === '1'; }

function flushTracks(video) {
    if (!video) return;
    video.querySelectorAll('track').forEach(t => t.remove());
    if (video.textTracks) {
        for (let i = 0; i < video.textTracks.length; i++) {
            const tt = video.textTracks[i];
            try { tt.mode = 'disabled'; } catch {}
            tt.oncuechange = null;
        }
    }
    if (window.PlayerControls) {
        window.PlayerControls.subtitleTracks = [];
        window.PlayerControls.currentSubtitleIndex = -1;
        window.PlayerControls.subtitlesEnabled = false;
        window.PlayerControls.updateSubtitleButtons?.();
    }
}

const _rawState = {
    video: null,
    player: null,
    controls: null,
    playing: false,
    volume: 1,
    previousVolume: 1,
    muted: false,
    speed: 1,
    loop: false,
    fullscreen: false,
    theater: true,   /* [SIMPLIFY] Modo cine siempre activo â€” no hay botÃ³n ni toggle */
    audioMode: false,
    hideControls: false,
    theme: 'dark',
    saveInterval: null,
    hideTimer: null,
    chapters: [],
    theaterOverlay: null,
    saveFailCount: 0,
    maxSaveFails: 3,
    supabaseDisabled: false,
    subtitleOffset: 0,
    pitch: 1,
    sleepTimer: null,
    sleepMinutes: 0,
    _sleepTimerStartedAt: 0,
    _sleepPausedAt: null,       /* Fix 5.1: declaradas en _rawState para serializaciÃ³n correcta */
    _sleepElapsedMs: 0,
    _sleepPauseListener: null,
    _sleepPlayListener: null,

    audioContext: null,
    audioSource: null,
    _gainNode: null,
    _masterOut: null,
    visualizerAnalyser: null,
    visualizerDataArray: null,
    visualizerAnimationId: null,
    _visualizerRunning: false,
    _visualizerRestartHooked: false,
    _visualizerAccent: null,

    _subtitleAbort: null,
    _saveDebounceTimer: null,
    _firstInteractionDone: false,
    _volLsTimer: null,
    _spdLsTimer: null,
    _pitchLsTimer: null,
    _cachedChIdx: -1,
    _audioArtwork: null,
    _effectNodes: null,

    /* YouTube IFrame API */
    _youtubeMode: false,
    _ytPlayer: null,
    _ytLoop: false,
    _ytCaptionsEnabled: false,
    _ytCaptionLang: 'en',
    _ytProgressInterval: null,
    _ytVideoId: null,
    _pendingYouTubeVideoId: null,
    _YT_SPEEDS: [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3, 3.5, 4],
    _YT_LANGS: [
        { code: 'en', label: 'English' },
        { code: 'es', label: 'EspaÃ±ol' },
        { code: 'fr', label: 'FranÃ§ais' },
        { code: 'de', label: 'Deutsch' },
        { code: 'ja', label: 'æ—¥æœ¬èªž' },
        { code: 'ko', label: 'í•œêµ­ì–´' },
        { code: 'zh-Hans', label: 'ä¸­æ–‡ (ç®€ä½“)' },
        { code: 'zh-Hant', label: 'ä¸­æ–‡ (ç¹é«”)' }
    ],

    /* Karaoke Subtitle System */
    _karaokeCues: [],
    // FIX: antes era un `true` fijo — enableKaraoke() guarda la preferencia
    // en 'sz_karaoke_enabled' pero nada la leía al arrancar, así que el
    // ajuste se olvidaba en cada recarga (mismo patrón ya corregido para
    // animaciones/sombras/blur más arriba en este archivo).
    _karaokeEnabled: (() => {
        try { return localStorage.getItem('sz_karaoke_enabled') !== 'false'; }
        catch (e) { return true; }
    })(),
    _karaokeLastRenderedTime: -1,
    _karaokeLastRenderedHTML: '',

    getCurrentMeta() { return CURRENT_VIDEO; },

    applySubtitleTrack() {
        const video = this.video;
        if (!video) return;
        if (this._subtitleAbort) {
            this._subtitleAbort.abort();
            TrvzstLogger?.log('Carga de subtÃ­tulos anterior abortada');
        }
        this.subtitleOffset = 0;
        this._subtitleAbort = new AbortController();
        const signal = this._subtitleAbort.signal;

        flushTracks(video);
        const subtitlesList = CURRENT_VIDEO.subtitles || [];
        if (!subtitlesList.length) {
            if (window.PlayerControls) {
                window.PlayerControls.subtitlesEnabled = false;
                window.PlayerControls.subtitleTracks = [];
                window.PlayerControls.currentSubtitleIndex = -1;
                window.PlayerControls.updateSubtitleButtons?.();
                window.PlayerControls.populateLanguageSelect?.();
            }
            return;
        }
        subtitlesList.forEach(sub => {
            if (signal.aborted) return;
            if (!sub?.src?.trim()) return;
            const track = document.createElement('track');
            track.setAttribute('kind', 'subtitles');
            track.setAttribute('label', sub.label || 'SubtÃ­tulos');
            track.setAttribute('srclang', sub.lang || 'es');
            track.setAttribute('src', sub.src);
            track.setAttribute('crossorigin', 'anonymous');
            if (sub.default) track.setAttribute('default', 'default');
            track.onerror = () => {
                if (signal.aborted) return;
                TrvzstLogger?.warn(`SubtÃ­tulo no encontrado: ${sub.src}`);
                track.remove();
            };
            if (!signal.aborted) video.appendChild(track);
        });
        setTimeout(() => {
            if (signal.aborted) return;
            window.PlayerControls?.resetSubtitles?.({ fullReset: true });
            window.PlayerControls?.initSubtitles?.();
            TrvsztEvents?.emit?.('subtitle:change', { meta: CURRENT_VIDEO });
            const ol = document.querySelector('#subtitleOverlay');
            if (ol && !ol.getAttribute('aria-live')) {
                ol.setAttribute('role', 'status');
                ol.setAttribute('aria-live', 'polite');
                ol.setAttribute('aria-atomic', 'true');
            }
        }, 80);
    },

    _getOrCreateAudioContext() {
        if (this.audioContext) {
            if (this.audioContext.state === 'suspended') this.audioContext.resume().catch(() => {});
            return this.audioContext;
        }
        if (!window.AudioContext && !window.webkitAudioContext) return null;
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        let ctx;
        try { ctx = new AudioCtx(); } catch { return null; }
        const video = this.video;
        if (!video) { this.audioContext = ctx; return ctx; }
        try {
            const source = ctx.createMediaElementSource(video);
            this.audioSource = source;
            const gainNode = ctx.createGain();
            gainNode.gain.value = Math.min(2, Math.max(0, this.volume));
            this._gainNode = gainNode;
            source.connect(gainNode);
            gainNode.connect(ctx.destination);
            this.audioContext = ctx;
            if (window.PlayerFeatures && !window.PlayerFeatures._eqConnected) {
                try { if (window.equalizerInstance?.connectToVideo) window.equalizerInstance.connectToVideo(); } catch {}
            }
        } catch { this.audioContext = ctx; }
        return ctx;
    },

    _insertEffectNodes(nodes) {
        if (!this.audioSource || !this._gainNode) return;
        try { this.audioSource.disconnect(); } catch {}
        let prev = this.audioSource;
        for (const node of nodes) {
            prev.connect(node);
            prev = node;
        }
        prev.connect(this._gainNode);
        this._effectNodes = nodes;
    },

    _removeEffectNodes() {
        if (!this.audioSource || !this._gainNode) return;
        try { this.audioSource.disconnect(); } catch {}
        if (this._effectNodes && this._effectNodes.length) {
            for (const node of this._effectNodes) {
                try { node.disconnect(); } catch {}
            }
            this._effectNodes = [];
        }
        this.audioSource.connect(this._gainNode);
    },

    _resumeAudioContext() {
        if (this.audioContext?.state === 'suspended') this.audioContext.resume().catch(() => {});
    },

    _ensureMasterOut() {
        if (this._masterOut) return this._masterOut;
        const ctx = this.audioContext;
        if (!ctx || !this._gainNode) return null;
        this._masterOut = ctx.createGain();
        this._masterOut.gain.value = 1;
        try { this._gainNode.disconnect(ctx.destination); } catch {}
        this._gainNode.connect(this._masterOut);
        this._masterOut.connect(ctx.destination);
        TrvzstLogger?.log('MasterOut creado: gain â†’ masterOut â†’ destination');
        return this._masterOut;
    },

    _ensureAudioAnalyser() {
        if (this.visualizerAnalyser) return true;
        const ctx = this._getOrCreateAudioContext();
        if (!ctx || !this.audioSource) return false;
        const masterOut = this._ensureMasterOut();
        if (!masterOut) return false;
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.8;
        this.visualizerDataArray = new Uint8Array(analyser.frequencyBinCount);
        try { masterOut.disconnect(ctx.destination); } catch {}
        masterOut.connect(analyser);
        analyser.connect(ctx.destination);
        this.visualizerAnalyser = analyser;
        TrvzstLogger?.log('Analyser creado: masterOut â†’ analyser â†’ destination (EQ intacto)');
        return true;
    },

    _initVisualizer() {
        if (!TrvzstConfig.visualizerEnabled) return;
        if (this._visualizerRunning) return;
        if (!this._ensureAudioAnalyser()) return;
        const canvas = document.querySelector('#visualizerCanvas');
        if (!canvas) return;
        // [PERF] Cuando el loop se cancela (pausa/pestaÃ±a oculta) hay que poder
        // reiniciarlo: enlazar una sola vez play + visibilitychange.
        if (!this._visualizerRestartHooked) {
            this._visualizerRestartHooked = true;
            const restart = () => {
                if (!this.video?.paused && !document.hidden && TrvzstConfig.visualizerEnabled) this._initVisualizer();
            };
            this.video?.addEventListener('play', restart);
            document.addEventListener('visibilitychange', restart);
        }
        this._startVisualizerLoop(canvas);
    },

    _getVisualizerAccent() {
        // [PERF] getComputedStyle() fuerza sincronizaciÃ³n de estilo/layout â€” leerlo
        // en CADA frame del loop del visualizador es un coste innecesario. Se cachea
        // y solo se invalida cuando el tema o el acento pueden haber cambiado
        // (setTheme, listener storage de sz_accent).
        if (this._visualizerAccent) return this._visualizerAccent;
        this._visualizerAccent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#f59e0b';
        return this._visualizerAccent;
    },

    _invalidateVisualizerAccent() {
        this._visualizerAccent = null;
    },

    _startVisualizerLoop(canvas) {
        if (this._visualizerRunning) return;
        this._visualizerRunning = true;
        const ctx2d = canvas.getContext('2d');
        let lastW = 0, lastH = 0, cachedGradient = null, cachedAccent = '';
        const draw = () => {
            if (!this._visualizerRunning || !this.visualizerAnalyser) {
                ctx2d.clearRect(0, 0, canvas.width, canvas.height);
                return;
            }
            if (this.video?.paused || document.hidden || !TrvzstConfig.visualizerEnabled) {
                // [PERF] Pausado o pestaÃ±a oculta: cancelar el bucle rAF en lugar de
                // seguir encolando un frame por tick sin dibujar (ahorro de CPU/baterÃ­a).
                if (this.visualizerAnimationId) { cancelAnimationFrame(this.visualizerAnimationId); this.visualizerAnimationId = null; }
                this._visualizerRunning = false;
                return;
            }
            this.visualizerAnimationId = requestAnimationFrame(draw);
            this.visualizerAnalyser.getByteFrequencyData(this.visualizerDataArray);
            const w = canvas.offsetWidth || 300;
            const h = canvas.offsetHeight || 50;
            if (w !== lastW || h !== lastH) { canvas.width = w; canvas.height = h; lastW = w; lastH = h; cachedGradient = null; }
            ctx2d.clearRect(0, 0, w, h);
            const accent = this._getVisualizerAccent();
            // [PERF] El gradiente solo depende de h y del acento: recrearlo por cada
            // barra en cada frame crea ~128 objetos de gradiente por fotograma.
            if (!cachedGradient || accent !== cachedAccent) {
                cachedAccent = accent;
                const g = ctx2d.createLinearGradient(0, h, 0, 0);
                g.addColorStop(0, 'rgba(0,0,0,0)');
                g.addColorStop(1, accent);
                cachedGradient = g;
            }
            const barCount = this.visualizerDataArray.length;
            const barW = (w / barCount) * 1.6;
            let x = 0;
            ctx2d.fillStyle = cachedGradient;
            for (let i = 0; i < barCount; i++) {
                const bh = (this.visualizerDataArray[i] / 255) * h;
                ctx2d.fillRect(x, h - bh, barW, bh);
                x += barW + 1;
            }
        };
        this.visualizerAnimationId = requestAnimationFrame(draw);
    },

    _stopVisualizer() {
        if (this.visualizerAnimationId) { cancelAnimationFrame(this.visualizerAnimationId); this.visualizerAnimationId = null; }
        this._visualizerRunning = false;
        const canvas = document.querySelector('#visualizerCanvas');
        if (canvas) canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
    },

    // â”€â”€ Media Session API â”€â”€ controles del sistema (auriculares, pantalla bloqueada)
    _initMediaSession() {
        if (typeof navigator === 'undefined' || typeof navigator.mediaSession === 'undefined') return;
        const v = this.video;
        if (!v || this._mediaSessionInited) return;
        this._mediaSessionInited = true;

        try {
            navigator.mediaSession.setActionHandler('play', () => this.play());
            navigator.mediaSession.setActionHandler('pause', () => this.pause());
            navigator.mediaSession.setActionHandler('previoustrack', () => this.prevChapter());
            navigator.mediaSession.setActionHandler('nexttrack', () => this.nextChapter());
        } catch (e) { TrvzstLogger?.warn?.('MediaSession setActionHandler no soportado:', e); }

        const update = () => {
            try {
                if (typeof MediaMetadata === 'undefined') return;
                const cv = window.CURRENT_VIDEO;
                const title = String(cv?.title || document.title || 'Trvzst').replace(/[ðŸŽ¬ðŸŽµðŸ“ºðŸ’€ðŸ¥€ðŸ˜­]/g, '').trim() || 'Trvzst';
                navigator.mediaSession.metadata = new MediaMetadata({
                    title,
                    artist: String(cv?.desc || 'Trvzst Player'),
                    album: 'Trvzst Player'
                });
            } catch (e) {}
        };
        update();
        v.addEventListener('loadedmetadata', update);
        const setState = (s) => { try { if ('playbackState' in navigator.mediaSession) navigator.mediaSession.playbackState = s; } catch {} };
        v.addEventListener('play', () => setState('playing'));
        v.addEventListener('pause', () => setState('paused'));
        if (window.TrvsztEvents) TrvsztEvents.on('video:change', () => { update(); setState('none'); });
    },

    toggleVisualizer() {
        TrvzstConfig.visualizerEnabled = !TrvzstConfig.visualizerEnabled;
        _lsSet('sz_visualizer', TrvzstConfig.visualizerEnabled);
        const canvas = document.querySelector('#visualizerCanvas');
        if (!TrvzstConfig.visualizerEnabled) {
            this._stopVisualizer();
            if (canvas) canvas.style.opacity = '0';
        } else {
            if (canvas) canvas.style.opacity = this.audioMode ? '1' : '0.4';
            this._visualizerRunning = false;
            this._initVisualizer();
        }
        window.showTrvzstNotify?.(TrvzstConfig.visualizerEnabled ? 'ðŸ“Š Visualizador activado' : 'ðŸ“Š Visualizador oculto', 'info');
    },

    async loadChapters() {
        const chaptersVTT = CURRENT_VIDEO.chaptersVtt;
        if (chaptersVTT) {
            const parsed = await this._parseChaptersVTT(chaptersVTT);
            if (parsed.length > 0) {
                this._cachedChIdx = -1;
                this.chapters = parsed;
                TrvzstLogger?.log(`CapÃ­tulos desde VTT: ${parsed.length}`);
                TrvsztEvents?.emit?.('chapters:loaded', { chapters: parsed });
                return;
            }
        }
        this._cachedChIdx = -1;
        this.chapters = CURRENT_VIDEO.chapters || [];
        if (this.chapters.length) {
            TrvzstLogger?.log(`CapÃ­tulos desde config: ${this.chapters.length}`);
            TrvsztEvents?.emit?.('chapters:loaded', { chapters: this.chapters });
        }
    },

    async _parseChaptersVTT(url) {
        try {
            const res = await fetch(url, { cache: 'default' });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const text = await res.text();
            const chapters = [];
            const lines = text.split(/\r?\n/);
            let i = 0;
            while (i < lines.length) {
                const tMatch = lines[i]?.match(/^(\d{2}:\d{2}:\d{2}\.\d{3})\s*-->\s*(\d{2}:\d{2}:\d{2}\.\d{3})/);
                if (tMatch) {
                    const start = this._vttTimeToSec(tMatch[1]);
                    i++;
                    while (i < lines.length && lines[i].trim() === '') i++;
                    const title = lines[i]?.trim() || `CapÃ­tulo ${chapters.length + 1}`;
                    chapters.push({ time: start, title });
                }
                i++;
            }
            return chapters;
        } catch (e) { TrvzstLogger?.warn('_parseChaptersVTT error:', e); return []; }
    },

    _vttTimeToSec(ts) {
        const [h, m, s] = ts.split(':');
        return parseInt(h) * 3600 + parseInt(m) * 60 + parseFloat(s);
    },

    getCurrentChapter() {
        const t = this._youtubeMode ? this.getCurrentTime() : (this.video?.currentTime || 0);
        const chs = this.chapters;
        if (!chs?.length) return null;
        const cur = chs[this._cachedChIdx];
        const next = chs[this._cachedChIdx + 1];
        if (cur && t >= cur.time && (!next || t < next.time)) return cur;
        let lo = 0, hi = chs.length - 1, found = -1;
        while (lo <= hi) {
            const mid = (lo + hi) >> 1;
            if (chs[mid].time <= t) { found = mid; lo = mid + 1; } else hi = mid - 1;
        }
        this._cachedChIdx = found;
        return found >= 0 ? chs[found] : null;
    },

    nextChapter() {
        const t = this.video?.currentTime || 0;
        const next = this.chapters.find(ch => ch.time > t + 0.5);
        if (next) { this.seek(next.time); window.showTrvzstNotify?.(`ðŸ“Œ ${next.title}`, 'info'); }
        else window.showTrvzstNotify?.('No hay capÃ­tulo siguiente', 'info');
    },

    prevChapter() {
        const t = this.video?.currentTime || 0;
        const prev = [...this.chapters].reverse().find(ch => ch.time < t - 1);
        if (prev) { this.seek(prev.time); window.showTrvzstNotify?.(`ðŸ“Œ ${prev.title}`, 'info'); }
        else window.showTrvzstNotify?.('No hay capÃ­tulo anterior', 'info');
    },

    _visualizerInited: false,
    _initAbort: null,

    async init() {
        if (this._initAbort) this._initAbort.abort();
        this._initAbort = new AbortController();
        const signal = this._initAbort.signal;

        TrvzstLogger?.perf('core_init_start');
        this.video = document.querySelector('#trvzst-video');
        this.player = document.querySelector('#playerContainer');
        this.controls = document.querySelector('#controlsBar');
        if (!this.video || !this.player) return this;

        const prefs = await PlayerStorage.loadAll();
        this.volume = prefs.volume;
        this.previousVolume = prefs.volume;
        this.speed = prefs.speed;
        this.pitch = prefs.pitch || 1;
        this.theme = prefs.theme;
        this.loop = prefs.loop;
        this.hideControls = prefs.hideControls;
        if (prefs.cinemaMode) {
            this.cinemaMode = false; // toggleCinemaMode() invierte este valor
            this.toggleCinemaMode();
        }
        this.audioMode = false;
        if (prefs.audioMode === true) {
            PlayerStorage.set(PlayerStorage.KEYS.audioMode, 'false');
        }

        this.video.volume = Math.min(1, this.volume);
        this.video.playbackRate = this.speed;
        this.video.loop = this.loop;
        this.video.muted = false;
        this._applyPitch(this.pitch);

        // [FIX] Aplicar sz_pitch_follow_speed en el arranque para que el
        // estado inicial del video sea consistente con la preferencia guardada.
        // Sin esto, el navegador siempre arranca con preservesPitch=true y
        // el efecto cassette no se aplica hasta que el usuario cambie la velocidad.
        (function _applyInitialPitchFollow() {
            const video = this.video;
            if (!video) return;
            const pitchFollowSpeed = _lsGet('sz_pitch_follow_speed') !== 'false';
            if (pitchFollowSpeed && (this.pitch || 1) === 1) {
                if ('preservesPitch' in video) video.preservesPitch = false;
                else if ('mozPreservesPitch' in video) video.mozPreservesPitch = false;
                else if ('webkitPreservesPitch' in video) video.webkitPreservesPitch = false;
            } else {
                if ('preservesPitch' in video) video.preservesPitch = true;
                else if ('mozPreservesPitch' in video) video.mozPreservesPitch = true;
                else if ('webkitPreservesPitch' in video) video.webkitPreservesPitch = true;
            }
        }).call(this);

        this.video.preload = 'metadata';
        this._initMediaSession();

        // [FIX] Crear la cadena de audio del core INMEDIATAMENTE, antes de que
        // Equalizer/AudioAdvanced intenten crear su propio MediaElementSource.
        // El <video> solo admite UN source de Web Audio; el primero que lo cree
        // se queda con Ã©l. Si esos mÃ³dulos ganaban la carrera, el core se quedaba
        // sin audioSource â†’ visualizador muerto, boost de volumen y EQ del modal
        // inoperantes.
        this._getOrCreateAudioContext();

        document.body.classList.toggle('light-theme', this.theme === 'light');
        if (this.hideControls && this.controls) this.controls.classList.add('hidden-mode');
        if (TrvzstConfig.debugMode) document.body.classList.add('debug-mode');

        // Aplicar el tema guardado completo (sepia, amoled, high-contrast, etc.)
        this.setTheme(this.theme);

        // [PERF 5.2] Aplicar ajustes de rendimiento desde localStorage al iniciar.
        // Antes solo se reaccionaba a cambios EN VIVO vÃ­a el listener 'storage' de
        // mÃ¡s abajo â€” un reproductor reciÃ©n abierto (primera carga, sin ningÃºn
        // evento 'storage' disparado todavÃ­a) ignoraba por completo cualquier
        // ajuste de rendimiento ya guardado por la raÃ­z (modo lento forzado,
        // animaciones desactivadas, efectos desactivados, imÃ¡genes en baja
        // calidad), hasta que el usuario cambiaba algo y se disparaba el evento.
        (function _applyInitialPerformance() {
            const perfForce = _lsGet('sz_perf_force') || 'auto';
            document.body.classList.toggle('slow-performance', perfForce === 'slow');

            const disableAnim = _lsGet('sz_disable_animations') === 'true';
            document.body.classList.toggle('no-animations', disableAnim);

            // FIX: sombras y blur solo se aplicaban en vivo mientras el modal
            // de ajustes estaba abierto en esa sesión (el listener 'change'
            // de player-controls.js) — al recargar la página, la preferencia
            // guardada se ignoraba por completo, igual que le pasaba antes a
            // 'no-animations' (ver el fix de arriba).
            const disableShadows = _lsGet('sz_shadows') === '0';
            document.body.classList.toggle('no-shadows', disableShadows);

            const disableBlur = _lsGet('sz_blur') === '0';
            document.body.classList.toggle('no-blur', disableBlur);

            const disableEffects = _lsGet('sz_disable_player_effects') === 'true';
            const vc = document.querySelector('#visualizerCanvas');
            if (disableEffects && vc) vc.style.setProperty('display', 'none', 'important');

            const lowQuality = _lsGet('sz_low_quality_images') === 'true';
            document.body.classList.toggle('low-quality-images', lowQuality);

            console.log(`Exito; player-core.js; Motivo; Ajustes rendimiento aplicados; Hora; ${new Date().toLocaleTimeString()}`);
        })();

        this._initTheaterMode();
        // [SIMPLIFY] Teatro siempre activo â€” aplicar clases permanentemente
        this.player?.classList.add('theater');
        document.body.classList.add('theater-active');
        this._initTimeScroll();

        const onFirstInteraction = () => {
            if (this._firstInteractionDone) return;
            this._firstInteractionDone = true;
            if (this.video.preload === 'none') { this.video.preload = 'metadata'; }
            this._resumeAudioContext();
            if (!this.audioContext) this._getOrCreateAudioContext();
            if (window.PlayerFeatures && !window.PlayerFeatures._eqConnected) {
                try { if (window.equalizerInstance?.connectToVideo) window.equalizerInstance.connectToVideo(); } catch {}
            }
            this._initVisualizer();
        };
        const container = document.querySelector('#playerContainer') || document;
        container.addEventListener('pointerenter', onFirstInteraction, { once: true, signal });
        container.addEventListener('touchstart', onFirstInteraction, { once: true, passive: true, signal });
        document.addEventListener('keydown', onFirstInteraction, { once: true, signal });

        const ol = document.querySelector('#subtitleOverlay');
        if (ol) {
            ol.setAttribute('role', 'status');
            ol.setAttribute('aria-live', 'polite');
            ol.setAttribute('aria-atomic', 'true');
        }

        if (!_lsGet('sz_theme')) {
            const dark = window.matchMedia('(prefers-color-scheme: dark)').matches;
            this.theme = dark ? 'dark' : 'light';
            document.body.classList.toggle('light-theme', !dark);
        }
        window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', e => {
            if (!_lsGet('sz_theme')) {
                this.theme = e.matches ? 'dark' : 'light';
                document.body.classList.toggle('light-theme', !e.matches);
            }
        }, { signal });

        // [BUG FIX] Mismo problema que loadSavedPosition() â€” loadPosition(path)
        // comparte una Ãºnica clave entre TODOS los videos del catÃ¡logo. Se usa
        // el progreso por-video real (ver PlayerStorage.loadProgress).
        const savedEntry = PlayerStorage.loadProgress(this.getVideoId());
        const savedPos = savedEntry?.currentTime || 0;
        if (savedPos > 10) {
            this.video.addEventListener('loadedmetadata', () => {
                if (savedPos < this.video.duration - 5) this._showResumeToast(savedPos);
            }, { once: true, signal });
        }

        this.loadChapters();
        PlayerSupabase.syncProgressFromCloud();
        PlayerSupabase.syncFavoritesFromCloud();
        // [MEJORA] Antes usaba CURRENT_VIDEO.title como nombre de sala/canal de
        // Watch Party â€” frÃ¡gil (tÃ­tulos con emojis/espacios, o dos videos
        // distintos que compartan tÃ­tulo colisionarÃ­an en el mismo canal).
        // Se usa el id real, consistente con el resto del sistema.
        // Watch Party desactivado para optimización de rendimiento
        // setTimeout(() => PlayerSupabase.startRealtime(this.getVideoId()), 2000);

        // [FIX CRÃTICO] Forzar loop en caso de que el atributo loop del video falle
        this.video.addEventListener('ended', () => {
            if (this.loop) {
                this.video.currentTime = 0;
                this.video.play().catch(e => TrvzstLogger?.warn?.('Loop: play() rechazado tras ended', e?.message));
                TrvzstLogger?.log('Loop forzado por evento ended');
            }
        }, { signal });

        // [FIX CRÃTICO] Ajustar aspect-ratio del contenedor para resoluciones atÃ­picas (ej. 2101Ã—781)
        this.video.addEventListener('loadedmetadata', () => {
            const w = this.video.videoWidth;
            const h = this.video.videoHeight;
            if (w && h && this.player) {
                const aspect = w / h;
                this.player.style.aspectRatio = aspect;
                
                // Detectar resoluciÃ³n atÃ­pica (diferente de 16:9 o 4:3)
                const is169 = Math.abs(aspect - 16/9) < 0.05;
                const is43 = Math.abs(aspect - 4/3) < 0.05;
                
                if (!is169 && !is43) {
                    this.player.classList.add('non-standard-aspect');
                    this.player.style.background = '#000';
                    this.video.style.objectFit = 'contain';
                    TrvzstLogger?.log(`ResoluciÃ³n atÃ­pica detectada: ${w}Ã—${h} (aspect: ${aspect.toFixed(2)})`);
                } else {
                    this.player.classList.remove('non-standard-aspect');
                    this.video.style.objectFit = 'contain';
                }
            }
        }, { signal });

        // [SYNC] Escuchar cambios en ajustes escritos desde la raÃ­z (u otra
        // pestaÃ±a de este mismo reproductor) sin necesidad de recargar.
        // 'storage' solo se dispara en OTROS documentos del mismo origen (no
        // en el que hizo el cambio), que es exactamente el caso de la raÃ­z
        // escribiendo mientras este iframe/pestaÃ±a ya estÃ¡ abierto.
        window.addEventListener('storage', (e) => {
            if (e.key === 'sz_theme' && e.newValue) {
                // [FIX] Antes colapsaba amoled/sepia al tema incorrecto.
                // Ahora pasa el valor tal cual a setTheme() que tiene el mapeo completo.
                const validThemes = ['dark', 'light', 'sepia', 'high-contrast', 'amoled'];
                const t = validThemes.includes(e.newValue) ? e.newValue : 'dark';
                this.setTheme(t);
            }
            if (e.key === 'sz_lang' && e.newValue) {
                try { window.setLocale?.(JSON.parse(e.newValue)); } catch { window.setLocale?.(e.newValue); }
            }
            if (e.key === 'shared_volume' && e.newValue && _mdsEnabled()) {
                this.volume = parseFloat(e.newValue);
                this.video.volume = Math.min(1, this.volume);
            }
            if (e.key === 'sz_accent' && e.newValue) {
                let accent = e.newValue;
                try { accent = JSON.parse(e.newValue); } catch {}
                document.documentElement.style.setProperty('--accent', accent);
                document.documentElement.style.setProperty('--accent-hover', accent);
                document.documentElement.style.setProperty('--custom-progress-color', accent);
                this._invalidateVisualizerAccent();
            }
            if (e.key === 'sz_perf_force') {
                const mode = e.newValue || 'auto';
                const isSlow = mode === 'slow';
                document.body.classList.toggle('slow-performance', isSlow);
            }
            if (e.key === 'sz_disable_animations') {
                document.body.classList.toggle('no-animations', e.newValue === 'true');
            }
            if (e.key === 'sz_shadows') {
                document.body.classList.toggle('no-shadows', e.newValue === '0');
            }
            if (e.key === 'sz_blur') {
                document.body.classList.toggle('no-blur', e.newValue === '0');
            }
            if (e.key === 'sz_disable_player_effects') {
                const disabled = e.newValue === 'true';
                document.querySelector('#visualizerCanvas')?.style.setProperty('display', disabled ? 'none' : '');
            }
            // [PERF 5.2] Reaccionar en vivo a cambios en calidad de imagen
            if (e.key === 'sz_low_quality_images') {
                document.body.classList.toggle('low-quality-images', e.newValue === 'true');
            }
            if (e.key === 'sz_video_source' && e.newValue) {
                // La fuente cambiarÃ¡ en el PRÃ“XIMO video que se cargue (no se
                // interrumpe la reproducciÃ³n en curso para evitar cortes).
                TrvzstLogger?.log(`Fuente de video actualizada desde la raÃ­z: ${e.newValue} (se aplicarÃ¡ al cambiar de video)`);
            }
            // [FIX] Reaccionar en vivo al cambio de preferencia de pitch-follow-speed
            if (e.key === 'sz_pitch_follow_speed') {
                this.setSpeed(this.speed); // re-aplica preservesPitch con la nueva preferencia
            }
        }, { signal });

        TrvzstLogger?.measure('core_init', 'core_init_start');
        return this;
    },

    _showResumeToast(pos) {
        const fmt = window.PlayerControls?.fmt?.(pos) || Math.floor(pos) + 's';
        const toast = document.createElement('div');
        toast.className = 'resume-toast';
        toast.innerHTML = `
      <span>Â¿Continuar desde <strong>${fmt}</strong>?</span>
      <div class="resume-actions">
        <button class="resume-btn resume-yes">SÃ­, continuar</button>
        <button class="resume-btn resume-no">Desde el inicio</button>
      </div>`;
        // Fix: inyectar en playerContainer para que sea visible en fullscreen
        const container = this.player || document.body;
        container.appendChild(toast);
        setTimeout(() => toast.classList.add('show'), 100);
        const hide = () => { toast.classList.remove('show'); setTimeout(() => toast.remove(), 400); };
        toast.querySelector('.resume-yes').addEventListener('click', () => { this.seek(pos); hide(); window.showTrvzstNotify?.(`â–¶ Reanudando desde ${fmt}`, 'success'); });
        toast.querySelector('.resume-no').addEventListener('click', () => { this.seek(0); hide(); });
        setTimeout(hide, 8000);
    },

    _initTheaterMode() {
        /* [SIMPLIFY] Teatro siempre activo â€” se aplica en init() directamente */
    },

    _initTimeScroll() {
        const container = document.querySelector('#trvzst-container');
        if (!container) return;
        container.addEventListener('wheel', (e) => {
            if (Math.abs(e.deltaX) > 20 || (e.shiftKey && Math.abs(e.deltaY) > 20)) {
                e.preventDefault();
                this.seekRelative((e.deltaX !== 0 ? e.deltaX : e.deltaY) > 0 ? 5 : -5);
            }
        }, { passive: false });
    },

    adjustSubtitleOffset(deltaMs) {
        this.subtitleOffset += deltaMs;
        const ctrl = window.PlayerControls;
        const track = ctrl?.subtitleTracks?.[ctrl?.currentSubtitleIndex];
        if (track?.track?.cues) {
            Array.from(track.track.cues).forEach(c => { c.startTime += deltaMs / 1000; c.endTime += deltaMs / 1000; });
        }
        window.showTrvzstNotify?.(`SincronizaciÃ³n: ${this.subtitleOffset > 0 ? '+' : ''}${this.subtitleOffset}ms`, 'info');
    },

    // [BUG FIX] DevolvÃ­a CURRENT_VIDEO.title en vez de CURRENT_VIDEO.id â€” todo
    // lo que se guarda con este "id" (favoritos, progreso, marcadores) quedaba
    // en realidad indexado por el TÃTULO del video. Esto rompÃ­a la sincronÃ­a
    // con la plataforma (Trvszt), que identifica cada video por un id fijo
    // tipo "v_arrogancevegeta" â€” un progreso/favorito guardado bajo el tÃ­tulo
    // nunca podÃ­a cruzarse con el catÃ¡logo real de la plataforma. Se mantiene
    // el tÃ­tulo como Ãºnico fallback para el caso (poco comÃºn) de abrir el
    // reproductor sin ningÃºn contexto de plataforma y sin id definido.
    getVideoId() { return CURRENT_VIDEO.id || CURRENT_VIDEO.title || 'Video'; },
    getCurrentTime() { 
        if (this._youtubeMode && this._ytPlayer) {
            return this._ytPlayer.getCurrentTime() || 0;
        }
        return this.video?.currentTime || 0; 
    },
    getDuration() { 
        if (this._youtubeMode && this._ytPlayer) {
            return this._ytPlayer.getDuration() || 0;
        }
        return this.video?.duration || 0; 
    },

    _vibrate(pattern = [10]) { if (navigator.vibrate) navigator.vibrate(pattern); },

    play() {
        if (this._youtubeMode && this._ytPlayer) {
            this._ytPlayer.playVideo();
            this.playing = true;
            return;
        }
        
        this._resumeAudioContext();
        if (window.PlayerFeatures && !window.PlayerFeatures._eqConnected) {
            try { if (window.equalizerInstance?.connectToVideo) window.equalizerInstance.connectToVideo(); } catch {}
        }
        this._firstInteractionDone = true;
        this.video?.play().catch(e => TrvzstLogger?.warn('play() rechazado:', e));
        this.playing = true;
    },

    pause() {
        if (this._youtubeMode && this._ytPlayer) {
            this._ytPlayer.pauseVideo();
            this.playing = false;
            return;
        }
        
        this.video?.pause();
        this.playing = false;
    },

    togglePlay() {
        this._vibrate([8]);
        if (this._youtubeMode) {
            this.playing ? this.pause() : this.play();
        } else {
            this.video?.paused ? this.play() : this.pause();
        }
    },

    seek(time) {
        if (this._youtubeMode && this._ytPlayer) {
            this._ytPlayer.seekTo(time, true);
            this._cachedChIdx = -1;
            return;
        }
        
        if (!this.video) return;
        this._cachedChIdx = -1;
        this.video.currentTime = Math.max(0, Math.min(this.video.duration || Infinity, time));
    },

    seekRelative(delta) { 
        const currentTime = this._youtubeMode ? this.getCurrentTime() : (this.video?.currentTime || 0);
        this.seek(currentTime + delta); 
    },

    setVolume(vol) {
        const n = Math.min(2, Math.max(0, vol));
        if (Math.abs(this.volume - n) < 0.001) return;
        this.volume = n;
        if (n > 0) this.previousVolume = n;
        
        if (this._youtubeMode && this._ytPlayer) {
            this._ytPlayer.setVolume(Math.round(n * 50));
            if (n === 0) {
                this._ytPlayer.mute();
            } else {
                this._ytPlayer.unMute();
            }
        } else {
            if (this.video) { this.video.volume = Math.min(1, n); this.video.muted = n === 0; }
            if (this._gainNode) this._gainNode.gain.value = Math.max(0, n);
        }
        
        this.muted = n === 0;
        clearTimeout(this._volLsTimer);
        this._volLsTimer = setTimeout(() => {
            PlayerStorage.set(PlayerStorage.KEYS.volume, n);
            if (_mdsEnabled()) _lsSet('shared_volume', n);
        }, 400);
    },

    toggleMute() {
        this._vibrate([8]);
        if (this._youtubeMode && this._ytPlayer) {
            if (this.muted) {
                this.setVolume(this.previousVolume > 0 ? this.previousVolume : 0.5);
            } else {
                this.previousVolume = this.volume;
                this.muted = true;
                this._ytPlayer.mute();
            }
            return;
        }
        
        if (!this.video) return;
        if (this.muted) { this.setVolume(this.previousVolume > 0 ? this.previousVolume : 0.5); }
        else { this.previousVolume = this.volume; this.muted = true; this.video.muted = true; }
    },

    // â”€â”€ YouTube Integration Methods â”€â”€
    loadYouTubeVideo(url) {
        const videoId = this.extractYouTubeID(url);
        if (!videoId) {
            TrvzstLogger?.error('Invalid YouTube URL:', url);
            window.showTrvzstNotify?.('âŒ URL de YouTube invÃ¡lida', 'error');
            return;
        }

        // Save original state
        this._originalVideoSrc = this.video?.src || '';
        this._originalVideoTitle = CURRENT_VIDEO?.title || '';
        this._originalVideoDesc = CURRENT_VIDEO?.desc || '';

        // Enter YouTube mode
        this._youtubeMode = true;
        this._ytVideoId = videoId;
        document.body.classList.add('youtube-mode');

        // Hide native video, show YouTube container
        if (this.video) this.video.style.display = 'none';
        const ytContainer = document.getElementById('youtubePlayer');
        if (ytContainer) ytContainer.style.display = 'block';

        // Initialize or load YouTube player
        if (this._ytPlayer) {
            this._ytPlayer.loadVideoById(videoId);
        } else {
            this._initYouTubePlayer(videoId);
        }

        // Add to queue
        this._addYouTubeToQueue(url, videoId);

        TrvzstLogger?.log(`YouTube video loaded: ${videoId}`);
    },

    _addYouTubeToQueue(url, videoId) {
        if (typeof VIDEO_QUEUE === 'undefined') return;
        
        // Check if already in queue
        const existingIndex = VIDEO_QUEUE.findIndex(v => v.id === videoId);
        if (existingIndex >= 0) {
            _currentQueueIndex = existingIndex;
            this.updateNavigationButtons();
            return;
        }
        
        // Create queue entry
        const queueEntry = {
            id: videoId,
            title: `YouTube: ${videoId}`,
            src: url,
            isYouTube: true,
            thumbnail: `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`
        };
        
        // Add to queue
        VIDEO_QUEUE.push(queueEntry);
        _currentQueueIndex = VIDEO_QUEUE.length - 1;
        
        // Update navigation buttons
        this.updateNavigationButtons();
        
        TrvzstLogger?.log(`YouTube video added to queue: ${videoId}`);
    },

    extractYouTubeID(url) {
        if (!url || typeof url !== 'string') return null;
        
        const patterns = [
            /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/|youtube\.com\/v\/)([^&\n?#]+)/,
            /^([a-zA-Z0-9_-]{11})$/ // Direct video ID
        ];
        
        for (const pattern of patterns) {
            const match = url.match(pattern);
            if (match && match[1]) {
                const id = match[1];
                // Validate ID length (typical YouTube IDs are 11 characters)
                if (id.length >= 10 && id.length <= 12) {
                    return id;
                }
            }
        }
        return null;
    },

    _initYouTubePlayer(videoId) {
        if (typeof YT === 'undefined' || typeof YT.Player === 'undefined') {
            TrvzstLogger?.warn('YouTube API not ready, waiting for API...');
            
            // Store the video ID for when API is ready
            this._pendingYouTubeVideoId = videoId;
            
            // Set up the callback if not already set
            if (!window.onYouTubeIframeAPIReady) {
                window.onYouTubeIframeAPIReady = () => {
                    TrvzstLogger?.log('YouTube API ready callback fired');
                    if (this._pendingYouTubeVideoId) {
                        this._initYouTubePlayer(this._pendingYouTubeVideoId);
                        this._pendingYouTubeVideoId = null;
                    }
                };
            }
            
            // Also listen for custom event
            window.addEventListener('youtube-api-ready', () => {
                TrvzstLogger?.log('YouTube API ready custom event fired');
                if (this._pendingYouTubeVideoId) {
                    this._initYouTubePlayer(this._pendingYouTubeVideoId);
                    this._pendingYouTubeVideoId = null;
                }
            }, { once: true });
            
            window.showTrvzstNotify?.('â³ Cargando API de YouTube...', 'info');
            return;
        }

        TrvzstLogger?.log('Creating YouTube player with ID:', videoId);
        
        this._ytPlayer = new YT.Player('youtubePlayer', {
            videoId: videoId,
            playerVars: {
                autoplay: 1,
                controls: 0,
                disablekb: 0,
                fs: 0,
                modestbranding: 1,
                rel: 0,
                showinfo: 0,
                cc_load_policy: 0,
                iv_load_policy: 3
            },
            events: {
                onReady: (event) => this._onYouTubeReady(event),
                onStateChange: (event) => this._onYouTubeStateChange(event),
                onError: (event) => this._onYouTubeError(event)
            }
        });
    },

    _onYouTubeReady(event) {
        TrvzstLogger?.log('YouTube player ready');
        
        // Apply current settings
        this._applyYouTubeSettings();
        
        // Extract metadata
        const videoData = event.target.getVideoData();
        if (videoData) {
            const title = videoData.title || 'YouTube Video';
            const description = videoData.description || '';
            
            // Update CURRENT_VIDEO
            CURRENT_VIDEO.title = title;
            CURRENT_VIDEO.desc = description;
            CURRENT_VIDEO.isYouTube = true;
            CURRENT_VIDEO.thumbnail = `https://img.youtube.com/vi/${this._ytVideoId}/hqdefault.jpg`;
            
            // Update UI
            document.title = title;
            const navbarMeta = document.getElementById('navbarMeta');
            if (navbarMeta) navbarMeta.textContent = title;
            
            // Parse chapters from description
            this._parseYouTubeChapters(description);
            
            // Update info modal thumbnail
            const infoModalThumb = document.getElementById('infoModalThumb');
            if (infoModalThumb) {
                infoModalThumb.innerHTML = `<img src="${CURRENT_VIDEO.thumbnail}" alt="Thumbnail" style="width:100%;height:auto;border-radius:8px;">`;
            }
        }
        
        // Start progress interval
        this._startYouTubeProgress();
        
        // Emit events
        TrvsztEvents?.emit?.('video:change', { meta: CURRENT_VIDEO });
        
        // Show success notification
        window.showTrvzstNotify?.('ðŸŽ¬ Video de YouTube cargado', 'success');
    },

    _onYouTubeStateChange(event) {
        const playerState = event.data;
        
        switch (playerState) {
            case YT.PlayerState.PLAYING:
                this.playing = true;
                TrvsztEvents?.emit?.('playback:play');
                break;
            case YT.PlayerState.PAUSED:
                this.playing = false;
                TrvsztEvents?.emit?.('playback:pause');
                break;
            case YT.PlayerState.ENDED:
                this.playing = false;
                TrvsztEvents?.emit?.('playback:ended');
                if (this._ytLoop) {
                    event.target.seekTo(0);
                    event.target.playVideo();
                }
                break;
        }
    },

    _onYouTubeError(event) {
        const errorMessages = {
            2: 'ParÃ¡metro invÃ¡lido en la solicitud',
            5: 'Error del reproductor HTML5',
            100: 'Video no encontrado o eliminado',
            101: 'Video no permitido para embebido',
            150: 'Video no permitido por restricciones del propietario'
        };
        const msg = errorMessages[event.data] || 'Error desconocido';
        TrvzstLogger?.error(`YouTube error ${event.data}: ${msg}`);
        window.showTrvzstNotify?.(`âŒ Error de YouTube: ${msg}`, 'error', 5000);
        
        // Log additional debugging info
        TrvzstLogger?.log('YouTube error details:', {
            errorCode: event.data,
            videoId: this._ytVideoId,
            playerState: this._ytPlayer?.getPlayerState?.()
        });
    },

    _applyYouTubeSettings() {
        if (!this._ytPlayer) return;
        
        // Volume (convert 0-2 to 0-100)
        this._ytPlayer.setVolume(Math.round(this.volume * 50));
        
        // Speed (round to nearest supported speed)
        const supportedSpeed = this._YT_SPEEDS.reduce((prev, curr) => 
            Math.abs(curr - this.speed) < Math.abs(prev - this.speed) ? curr : prev
        );
        this._ytPlayer.setPlaybackRate(supportedSpeed);
        
        // Mute
        if (this.muted) {
            this._ytPlayer.mute();
        } else {
            this._ytPlayer.unMute();
        }
    },

    _parseYouTubeChapters(description) {
        const chapters = [];
        const lines = description.split('\n');
        // Support multiple chapter formats: 0:00, 00:00, 0:00:00
        const chapterRegex = /(\d{1,2}):(\d{2})(?::(\d{2}))?\s+(.+)/;
        
        for (const line of lines) {
            const match = line.match(chapterRegex);
            if (match) {
                const minutes = parseInt(match[1]);
                const seconds = parseInt(match[2]);
                const hours = match[3] ? parseInt(match[3]) : 0;
                const time = hours * 3600 + minutes * 60 + seconds;
                const title = match[4].trim();
                chapters.push({ time, title });
            }
        }
        
        if (chapters.length > 0) {
            this.chapters = chapters;
            this._cachedChIdx = -1;
            TrvsztEvents?.emit?.('chapters:loaded', { chapters });
            TrvzstLogger?.log(`YouTube chapters parsed: ${chapters.length}`);
            
            // Trigger chapter marks rendering
            if (window.PlayerFeatures && window.PlayerFeatures.renderChapterMarks) {
                window.PlayerFeatures.renderChapterMarks();
            }
        }
    },

    _startYouTubeProgress() {
        this._stopYouTubeProgress();
        this._ytProgressInterval = setInterval(() => {
            if (this._ytPlayer && this._ytPlayer.getCurrentTime) {
                const currentTime = this._ytPlayer.getCurrentTime();
                const duration = this._ytPlayer.getDuration();
                
                // Update progress bar via PlayerControls
                if (window.PlayerControls) {
                    window.PlayerControls.updateProgress(currentTime, duration);
                }
            }
        }, 250);
    },

    _stopYouTubeProgress() {
        if (this._ytProgressInterval) {
            clearInterval(this._ytProgressInterval);
            this._ytProgressInterval = null;
        }
    },

    _destroyYouTubePlayer() {
        if (this._ytPlayer) {
            this._ytPlayer.destroy();
            this._ytPlayer = null;
        }
        this._stopYouTubeProgress();
        this._youtubeMode = false;
        this._ytVideoId = null;
        document.body.classList.remove('youtube-mode');
        
        // Show native video again
        if (this.video) this.video.style.display = 'block';
        const ytContainer = document.getElementById('youtubePlayer');
        if (ytContainer) ytContainer.style.display = 'none';
    },

    restoreOriginalVideo() {
        this._destroyYouTubePlayer();
        
        // Restore original state
        if (this._originalVideoSrc) {
            this.video.src = this._originalVideoSrc;
        }
        if (this._originalVideoTitle) {
            CURRENT_VIDEO.title = this._originalVideoTitle;
            document.title = this._originalVideoTitle;
        }
        if (this._originalVideoDesc) {
            CURRENT_VIDEO.desc = this._originalVideoDesc;
        }
        
        TrvzstLogger?.log('Original video restored');
    },

    toggleLoop() {
        this.loop = !this.loop;
        
        if (this._youtubeMode) {
            this._ytLoop = this.loop;
            TrvzstLogger?.log?.(`YouTube loop ${this.loop ? 'enabled' : 'disabled'}`);
        } else {
            if (this.video) this.video.loop = this.loop;
        }
        
        PlayerStorage.set(PlayerStorage.KEYS.loop, String(this.loop));
        
        // Update icon color
        const icon = document.querySelector('#loopBtn .material-icons-round') ||
                     document.querySelector('#loopBtn .material-icons');
        if (icon) icon.style.color = this.loop ? 'var(--accent)' : '';
        
        window.showTrvzstNotify?.(this.loop ? 'ðŸ” Bucle activado' : 'ðŸ” Bucle desactivado', 'info');
    },

    /* FIX: #cinemaBtn no tenia ningun manejador en todo el ecosistema -- el
       boton existia en el HTML (aria-label "Modo cine oscuro") pero no
       hacia nada al pulsarlo. La clase CSS .player-container.cinema-mode
       ya existia pero solo definia una transicion, sin ningun efecto
       visual real que activar. */
    cinemaMode: false,
    toggleCinemaMode() {
        this.cinemaMode = !this.cinemaMode;

        document.body.classList.toggle('cinema-mode-active', this.cinemaMode);
        const container = document.querySelector('.player-container');
        if (container) container.classList.toggle('cinema-mode', this.cinemaMode);

        PlayerStorage.set(PlayerStorage.KEYS.cinemaMode, String(this.cinemaMode));

        const btn = document.querySelector('#cinemaBtn');
        if (btn) {
            btn.classList.toggle('active', this.cinemaMode);
            btn.setAttribute('aria-pressed', String(this.cinemaMode));
        }
        const icon = document.querySelector('#cinemaBtn .material-icons-round') ||
                     document.querySelector('#cinemaBtn .material-icons');
        if (icon) icon.textContent = this.cinemaMode ? 'brightness_low' : 'brightness_4';

        window.showTrvzstNotify?.(
            this.cinemaMode ? 'Modo cine activado' : 'Modo cine desactivado',
            'info'
        );
    },

    setYouTubeCaptionLang(lang) {
        if (!this._ytPlayer) return;
        
        // YouTube IFrame API caption handling
        const player = this._ytPlayer;
        
        if (lang) {
            // Try to set the caption track
            try {
                const availableTracks = player.getOption('captions', 'tracks');
                if (availableTracks && availableTracks.length > 0) {
                    const track = availableTracks.find(t => t.languageCode === lang);
                    if (track) {
                        player.setOption('captions', 'track', track);
                        this._ytCaptionsEnabled = true;
                        this._ytCaptionLang = lang;
                        TrvzstLogger?.log(`YouTube captions enabled: ${lang}`);
                    } else {
                        // Try to enable with language code directly
                        player.setOption('captions', 'track', { languageCode: lang });
                        this._ytCaptionsEnabled = true;
                        this._ytCaptionLang = lang;
                        TrvzstLogger?.log(`YouTube captions enabled (direct): ${lang}`);
                    }
                } else {
                    // No captions available
                    this._ytCaptionsEnabled = false;
                    TrvzstLogger?.warn('No caption tracks available for this video');
                }
            } catch (e) {
                TrvzstLogger?.error('Error setting YouTube captions:', e);
                this._ytCaptionsEnabled = false;
            }
        } else {
            // Disable captions
            try {
                player.setOption('captions', 'track', {});
                this._ytCaptionsEnabled = false;
                TrvzstLogger?.log('YouTube captions disabled');
            } catch (e) {
                TrvzstLogger?.error('Error disabling YouTube captions:', e);
            }
        }
    },

    getYouTubeLanguages() {
        return this._YT_LANGS;
    },

    setSpeed(spd) {
        if (this.speed === spd) return;
        this.speed = spd;
        
        if (this._youtubeMode && this._ytPlayer) {
            // Round to nearest supported YouTube speed
            const supportedSpeed = this._YT_SPEEDS.reduce((prev, curr) => 
                Math.abs(curr - spd) < Math.abs(prev - spd) ? curr : prev
            );
            this._ytPlayer.setPlaybackRate(supportedSpeed);
        } else {
            if (this.video) this.video.playbackRate = spd;
        }
        
        clearTimeout(this._spdLsTimer);
        this._spdLsTimer = setTimeout(() => {
            PlayerStorage.set(PlayerStorage.KEYS.speed, spd);
            if (_mdsEnabled()) _lsSet('shared_speed', spd);
        }, 300);

        // [FEATURE] Pitch sigue a la velocidad â€” cuando estÃ¡ activado, bajar
        // la velocidad baja el tono proporcionalmente (como un cassette).
        // Se controla con sz_pitch_follow_speed (true por defecto).
        // Si el usuario tiene un pitch manual diferente de 1, tiene prioridad.
        const pitchFollowSpeed = _lsGet('sz_pitch_follow_speed') !== 'false';
        if (pitchFollowSpeed && (this.pitch || 1) === 1) {
            // Desactivar preservesPitch para que el navegador altere el tono
            // proporcionalmente a playbackRate (comportamiento nativo de cassette).
            const video = this.video;
            if (video) {
                if ('preservesPitch' in video) video.preservesPitch = false;
                else if ('mozPreservesPitch' in video) video.mozPreservesPitch = false;
                else if ('webkitPreservesPitch' in video) video.webkitPreservesPitch = false;
                video.playbackRate = spd;
            }
        } else if ((this.pitch || 1) !== 1) {
            this._applyPitch(this.pitch);
        } else {
            // sz_pitch_follow_speed = false Y pitch manual = 1:
            // preservesPitch = true â†’ tono constante independientemente de la velocidad.
            const video = this.video;
            if (video) {
                if ('preservesPitch' in video) video.preservesPitch = true;
                else if ('mozPreservesPitch' in video) video.mozPreservesPitch = true;
                else if ('webkitPreservesPitch' in video) video.webkitPreservesPitch = true;
                video.playbackRate = spd;
            }
        }
    },

    _applyPitch(p) {
        const video = this.video;
        if (!video) return;
        const c = Math.max(0.25, Math.min(2.0, p));
        const shiftPitch = Math.abs(c - 1.0) > 0.01;
        if ('preservesPitch' in video) video.preservesPitch = !shiftPitch;
        else if ('mozPreservesPitch' in video) video.mozPreservesPitch = !shiftPitch;
        else if ('webkitPreservesPitch' in video) video.webkitPreservesPitch = !shiftPitch;
        if (shiftPitch) {
            video.playbackRate = Math.max(0.0625, Math.min(16, this.speed * c));
        } else {
            video.playbackRate = Math.max(0.0625, Math.min(16, this.speed));
        }
    },

    setPitch(value) {
        const p = Math.max(0.25, Math.min(2.0, parseFloat(value) || 1));
        if (Math.abs((this.pitch || 1) - p) < 0.001) return;
        this.pitch = p;
        this._applyPitch(p);
        clearTimeout(this._pitchLsTimer);
        this._pitchLsTimer = setTimeout(() => { PlayerStorage.set(PlayerStorage.KEYS.pitch, p); }, 300);
        TrvsztEvents?.emit?.('pitch:change', { pitch: p });
        window.showTrvzstNotify?.(`ðŸŽµ Tono: ${p.toFixed(2)}x`, 'info');
    },

    toggleFullscreen() {
        this._vibrate([10]);
        document.fullscreenElement ?
            document.exitFullscreen() :
            this.player?.requestFullscreen().catch(() => {});
    },

    toggleTheater() {
        /* [SIMPLIFY] Teatro siempre activo â€” no-op para compatibilidad con llamadas existentes */
    },

    toggleTheme() {
        // Ciclo: dark â†’ light â†’ sepia â†’ amoled â†’ dark
        const cycle = ['dark', 'light', 'sepia', 'amoled'];
        const idx = cycle.indexOf(this.theme);
        const nt = cycle[(idx + 1) % cycle.length];
        this.setTheme(nt);
        PlayerStorage.notifyChange('theme_changed', { theme: nt });
        TrvsztEvents?.emit?.('theme:change', { theme: nt });
    },

    setTheme(t) {
        this.theme = t;
        // Quitar todas las clases de tema antes de aplicar la nueva
        document.body.classList.remove(
            'light-theme', 'high-contrast', 'sepia-theme', 'amoled-theme'
        );
        this._invalidateVisualizerAccent();
        // Mapeo de valores de tema â†’ clases CSS
        // Acepta los mismos valores que usa la plataforma raÃ­z (app.js):
        // 'light', 'dark', 'sepia', 'high-contrast', 'amoled'
        if (t === 'light')         document.body.classList.add('light-theme');
        if (t === 'high-contrast') document.body.classList.add('high-contrast');
        if (t === 'sepia')         document.body.classList.add('sepia-theme');
        if (t === 'amoled')        document.body.classList.add('amoled-theme');
        // 'dark' no aÃ±ade ninguna clase â€” es el estado base del CSS

        PlayerStorage.set(PlayerStorage.KEYS.theme, t);
        _lsSet('sz_theme', t);
        if (_mdsEnabled()) _lsSet('shared_theme', t);

        // Actualizar el Ã­cono del botÃ³n de tema en la navbar
        const icon = document.querySelector('#themeBtn .material-icons-round') ||
                     document.querySelector('#themeBtn .material-icons');
        const iconMap = {
            dark:           'dark_mode',
            light:          'wb_sunny',
            sepia:          'auto_awesome',
            'high-contrast':'contrast',
            amoled:         'brightness_1',
        };
        if (icon) icon.textContent = iconMap[t] || 'brightness_4';
    },

    toggleAudioMode() {
        this.audioMode = !this.audioMode;
        const videoEl = this.video;
        const vc = document.querySelector('#visualizerCanvas');

        if (this.audioMode) {
            if (videoEl) videoEl.style.opacity = '0';
            if (vc) vc.style.opacity = '1';

            const container = document.querySelector('#playerContainer');
            if (container && !this._audioArtwork) {
                const artwork = document.createElement('div');
                artwork.id = 'audioModeArtwork';
                artwork.className = 'audio-mode-artwork';

                let artSrc = null;
                if (videoEl?.videoWidth) {
                    try {
                        const c = document.createElement('canvas');
                        c.width = 320; c.height = 180;
                        c.getContext('2d').drawImage(videoEl, 0, 0, 320, 180);
                        artSrc = c.toDataURL('image/jpeg', 0.8);
                    } catch {}
                }

                artwork.innerHTML = `
          <div class="audio-artwork-bg" ${artSrc ? `style="background-image:url('${artSrc}')"` : ''}></div>
          <div class="audio-artwork-card">
            ${artSrc ? `<img class="audio-artwork-img" src="${artSrc}" alt="${CURRENT_VIDEO.title}">` : '<div class="audio-artwork-placeholder"><span class="material-icons-round">music_note</span></div>'}
            <div class="audio-artwork-title">${CURRENT_VIDEO.title || 'Audio'}</div>
            <div class="audio-artwork-pulse">
              ${Array.from({length: 5}, () => '<span></span>').join('')}
            </div>
          </div>`;
                container.appendChild(artwork);
                this._audioArtwork = artwork;
                requestAnimationFrame(() => artwork.classList.add('show'));
            }
        } else {
            if (videoEl) videoEl.style.opacity = '1';
            if (vc) vc.style.opacity = TrvzstConfig.visualizerEnabled ? '0.4' : '0';

            if (this._audioArtwork) {
                this._audioArtwork.classList.remove('show');
                setTimeout(() => { this._audioArtwork?.remove(); this._audioArtwork = null; }, 400);
            }
        }

        PlayerStorage.set(PlayerStorage.KEYS.audioMode, String(this.audioMode));
    },

    toggleHideControls() {
        this.hideControls = !this.hideControls;
        const icon = document.querySelector('#hideControlsBtn .material-icons-round') ||
                     document.querySelector('#hideControlsBtn .material-icons');
        if (this.hideControls) {
            this.controls?.classList.add('hidden-mode');
            if (icon) icon.textContent = 'visibility';
        } else {
            this.controls?.classList.remove('hidden-mode', 'show-temp');
            if (icon) icon.textContent = 'visibility_off';
        }
        PlayerStorage.set(PlayerStorage.KEYS.hideControls, String(this.hideControls));
    },

    showControlsTemp() {
        if (!this.hideControls) return;
        this.controls?.classList.add('show-temp');
        clearTimeout(this.hideTimer);
        this.hideTimer = setTimeout(() => this.controls?.classList.remove('show-temp'), 3000);
    },

    getSleepRemainingMinutes() {
        if (!this.sleepTimer || !this._sleepTimerStartedAt) return 0;
        const pausedOffset = this._sleepPausedAt ? (Date.now() - this._sleepPausedAt) : 0;
        const elapsed = ((Date.now() - this._sleepTimerStartedAt) - this._sleepElapsedMs - pausedOffset) / 60000;
        return Math.max(0, Math.ceil(this.sleepMinutes - elapsed));
    },

    // â”€â”€ SLEEP TIMER CON SEGUNDOS â”€â”€
    startSleepTimer(minutes) {
        this.clearSleepTimer();
        if (!minutes || minutes <= 0) return;
        this.sleepMinutes = minutes;
        this._sleepTimerStartedAt = Date.now();
        // Fix: el timer solo cuenta el tiempo de reproducciÃ³n real (no pausado)
        this._sleepPausedAt = null;
        this._sleepElapsedMs = 0;

        const scheduleTimeout = (remainingMs) => {
            this.sleepTimer = setTimeout(() => {
                if (this.video && !this.video.paused) {
                    this.pause();
                    window.showTrvzstNotify?.(`â° Video pausado tras ${minutes} min`, 'info');
                }
                // clearSleepTimer limpia campos, listeners de pause/play y emite sleep:clear
                const sel = document.querySelector('#s-sleep'); if (sel) sel.value = '0';
                this.clearSleepTimer();
            }, remainingMs);
        };

        scheduleTimeout(minutes * 60 * 1000);

        // Pausar el timer cuando el video se pausa, reanudar al reproducir
        const onPause = () => {
            if (!this.sleepTimer) return;
            this._sleepPausedAt = Date.now();
            clearTimeout(this.sleepTimer);
            this.sleepTimer = 'paused'; // marca de pausado
        };
        const onPlay = () => {
            if (this.sleepTimer !== 'paused' || !this._sleepPausedAt) return;
            this._sleepElapsedMs += Date.now() - this._sleepPausedAt;
            this._sleepPausedAt = null;
            // [FIX] El tiempo restante debe calcularse sobre el tiempo REPRODUCIDO,
            // no sobre la duraciÃ³n pausada. Antes se hacÃ­a `total - _sleepElapsedMs`,
            // donde _sleepElapsedMs acumula los lapsos pausados â€” pausar 20 min
            // al inicio "restaba" 20 min al timer, disparÃ¡ndolo antes de tiempo.
            const playedMs = (Date.now() - this._sleepTimerStartedAt) - this._sleepElapsedMs;
            const remaining = (minutes * 60 * 1000) - playedMs;
            if (remaining > 0) {
                scheduleTimeout(remaining);
            } else {
                this.pause();
                window.showTrvzstNotify?.(`â° Video pausado tras ${minutes} min`, 'info');
                this.clearSleepTimer();
            }
        };
        this.video?.addEventListener('pause', onPause);
        this.video?.addEventListener('play',  onPlay);
        // Guardar referencias para limpiarlos en clearSleepTimer
        this._sleepPauseListener = onPause;
        this._sleepPlayListener  = onPlay;

        window.showTrvzstNotify?.(`â° Sleep timer: ${minutes} min`, 'success');
        TrvzstLogger?.log(`Sleep timer iniciado: ${minutes} min`);
        TrvsztEvents?.emit?.('sleep:start', { minutes });
    },

    getSleepRemainingSeconds() {
        if (!this.sleepTimer || !this._sleepTimerStartedAt) return 0;
        const pausedOffset = this._sleepPausedAt ? (Date.now() - this._sleepPausedAt) : 0;
        const elapsed = ((Date.now() - this._sleepTimerStartedAt) - this._sleepElapsedMs - pausedOffset) / 1000;
        return Math.max(0, Math.ceil(this.sleepMinutes * 60 - elapsed));
    },

    clearSleepTimer() {
        if (this.sleepTimer && this.sleepTimer !== 'paused') clearTimeout(this.sleepTimer);
        this.sleepTimer = null;
        this.sleepMinutes = 0;
        this._sleepElapsedMs = 0;
        this._sleepPausedAt  = null;
        // Limpiar listeners del timer
        if (this._sleepPauseListener) { this.video?.removeEventListener('pause', this._sleepPauseListener); this._sleepPauseListener = null; }
        if (this._sleepPlayListener)  { this.video?.removeEventListener('play',  this._sleepPlayListener);  this._sleepPlayListener  = null; }
        TrvsztEvents?.emit?.('sleep:clear', {});
    },

    getSleepMinutes() { return this.sleepMinutes || 0; },

    saveProgressNow() {
        if (!this.video?.duration) return;
        const id = this.getVideoId();
        PlayerStorage.saveProgressImmediate(id, this.video.currentTime, this.video.duration);
        PlayerStorage.savePosition(location.pathname, this.video.currentTime);
    },

    saveProgress() {
        clearTimeout(this._saveDebounceTimer);
        this._saveDebounceTimer = setTimeout(() => this.saveProgressNow(), 500);
    },

    // [BUG FIX] Antes leÃ­a PlayerStorage.loadPosition(location.pathname) â€” como
    // TODOS los videos del catÃ¡logo se sirven desde la MISMA ruta (/rv_base/index.html,
    // solo cambia el query ?v=), esa clave era compartida por todo el catÃ¡logo:
    // reanudar "Video B" podÃ­a saltar al segundo donde se quedÃ³ "Video A" la
    // Ãºltima vez. Ahora se resuelve por el id real del video (getVideoId(), ya
    // corregido para devolver CURRENT_VIDEO.id) contra el mapa de progreso
    // por-video (ver PlayerStorage.loadProgress).
    loadSavedPosition() {
        const id = this.getVideoId();
        const entry = PlayerStorage.loadProgress(id);
        const pos = entry?.currentTime || 0;
        if (pos > 0 && this.video) {
            this.video.addEventListener('loadedmetadata', () => {
                if (pos < (this.video.duration - 5)) this.video.currentTime = pos;
            }, { once: true });
        }
    },

    startAutoSave() { this.saveInterval = setInterval(() => this.saveProgress(), 15000); },
    stopAutoSave() { clearInterval(this.saveInterval); this.saveInterval = null; },

    // [FEATURE 5.11] DiagnÃ³stico de pÃ©rdida de fotogramas.
    // Avisa al usuario con una notificaciÃ³n si se pierden mÃ¡s de 30 frames
    // en 5 segundos durante la reproducciÃ³n (seÃ±al de que el dispositivo no
    // puede decodificar fluidamente). El aviso no se repite en 30 segundos
    // para no saturar la UI con notificaciones repetidas.
    _frameDiagInterval: null,
    _lastDropped: 0,
    _lastFrameNotify: 0,

    startFrameDiagnostic() {
        if (this._frameDiagInterval) return; // ya activo
        // Referencia a frames al inicio para baseline correcto
        this._lastDropped = 0;
        this._lastFrameBaseline = -1; // -1 = pendiente de establecer baseline
        this._frameDiagInterval = setInterval(() => {
            const video = this.video;
            // [FIX] Solo medir durante reproducciÃ³n real, no al pausar ni hacer seeking.
            // El browser acumula frames perdidos durante seeking (hardware decoding
            // descarta frames al saltar posiciÃ³n), lo que inflaba falsamente el %
            // hasta el 80%. Se ignoran los intervalos en los que el video no estaba
            // reproduciÃ©ndose activamente.
            if (!video || video.paused || video.seeking || video.readyState < 3) return;
            const q = video.getVideoPlaybackQuality?.();
            if (!q) return;

            // Establecer baseline en el primer intervalo de reproducciÃ³n real
            if (this._lastFrameBaseline < 0) {
                this._lastFrameBaseline = q.droppedVideoFrames;
                this._lastDropped = q.droppedVideoFrames;
                return;
            }

            const delta = q.droppedVideoFrames - this._lastDropped;
            this._lastDropped = q.droppedVideoFrames;

            // Solo notificar si hay caÃ­da significativa en reproducciÃ³n continua.
            // [PERF] La notificaciÃ³n y el console.warn solo se emiten cuando el
            // porcentaje global de pÃ©rdida es relevante (>=15%); caÃ­das puntuales
            // o de decodificaciÃ³n momentÃ¡nea no saturan la consola ni la UI.
            if (delta > 30 && Date.now() - this._lastFrameNotify > 30000) {
                this._lastFrameNotify = Date.now();
                const dropped = q.droppedVideoFrames - this._lastFrameBaseline;
                const total = Math.max(1, q.totalVideoFrames - this._lastFrameBaseline);
                const pct = Math.round((dropped / total) * 100);
                if (pct >= 15) {
                    console.warn(`[DIAGNÃ“STICO] Fotogramas perdidos: ${delta} en los Ãºltimos 5s (total sesiÃ³n: ${dropped}/${total} = ${pct}%)`);
                    window.showTrvzstNotify?.(
                        `âš ï¸ Se perdieron ${delta} fotogramas â€” el dispositivo puede estar teniendo dificultades para reproducir este video.`,
                        'warning',
                        8000
                    );
                }
            }
        }, 5000);
    },

    stopFrameDiagnostic() {
        clearInterval(this._frameDiagInterval);
        this._frameDiagInterval = null;
    },

    // [FEATURE 5.9] Panel de debug intrusivo â€” se activa con Ctrl+Shift+D.
    // Muestra en tiempo real: CURRENT_VIDEO, PlayerState, localStorage relevante.
    _debugPanelInterval: null,

    _updateDebugPanel() {
        if (!document.body.classList.contains('debug-mode')) return;
        let panel = document.getElementById('_trvzst_debug_panel');
        if (!panel) {
            panel = document.createElement('div');
            panel.id = '_trvzst_debug_panel';
            panel.className = 'debug-panel';
            panel.innerHTML = `
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
                    <strong style="color:#0f0;font-size:.85rem">ðŸž Debug Panel</strong>
                    <button onclick="document.body.classList.remove('debug-mode');_lsSet('sz_debug','false');"
                        style="background:none;border:1px solid #0f0;color:#0f0;cursor:pointer;padding:2px 6px;font-size:.75rem;border-radius:3px">âœ•</button>
                </div>
                <pre id="_dbg_content" style="margin:0;font-size:.7rem;line-height:1.4;max-height:50vh;overflow-y:auto"></pre>
                <button id="_dbg_copy" style="margin-top:6px;background:#0f0;color:#000;border:none;cursor:pointer;padding:3px 8px;font-size:.75rem;border-radius:3px;width:100%">ðŸ“‹ Copiar estado</button>
            `;
            document.body.appendChild(panel);
            document.getElementById('_dbg_copy')?.addEventListener('click', () => {
                const content = document.getElementById('_dbg_content')?.textContent || '';
                navigator.clipboard?.writeText(content).catch(() => {});
                window.showTrvzstNotify?.('ðŸ“‹ Estado copiado al portapapeles', 'success', 2000);
            });
        }

        const v = this.video;
        const q = v?.getVideoPlaybackQuality?.();
        const state = {
            video: {
                id: CURRENT_VIDEO?.id || 'â€”',
                title: CURRENT_VIDEO?.title || 'â€”',
                source: CURRENT_VIDEO?.source || 'â€”',
                baseName: CURRENT_VIDEO?.baseName || 'â€”',
                src: (CURRENT_VIDEO?.src || 'â€”').slice(-60),
                time: v ? `${v.currentTime?.toFixed(1)}s / ${v.duration?.toFixed(1)}s` : 'â€”',
                readyState: v?.readyState ?? 'â€”',
                buffered: v?.buffered?.length > 0 ? `${v.buffered.end(v.buffered.length - 1).toFixed(1)}s` : 'â€”',
                paused: v?.paused ?? 'â€”',
            },
            player: {
                volume: this.volume?.toFixed(2),
                muted: this.muted,
                speed: this.speed,
                loop: this.loop,
                theater: this.theater,
                audioMode: this.audioMode,
                theme: this.theme,
                queueIndex: typeof _currentQueueIndex !== 'undefined' ? _currentQueueIndex : 'â€”',
                queueLen: typeof VIDEO_QUEUE !== 'undefined' ? VIDEO_QUEUE.length : 'â€”',
            },
            quality: q ? {
                dropped: q.droppedVideoFrames,
                total: q.totalVideoFrames,
                dropPct: q.totalVideoFrames ? `${Math.round((q.droppedVideoFrames / q.totalVideoFrames) * 100)}%` : 'â€”',
            } : 'API no disponible',
            storage: {
                sz_video_source: _lsGet('sz_video_source') || '(default supabase)',
                sz_perf_force: _lsGet('sz_perf_force') || '(auto)',
                sz_theme: _lsGet('sz_theme') || 'â€”',
                sz_volume: _lsGet('sz_volume') || 'â€”',
                sz_debug: _lsGet('sz_debug'),
                userLoggedIn: _lsGet('userLoggedIn'),
                loggedInUser: _lsGet('loggedInUser'),
            }
        };

        const el = document.getElementById('_dbg_content');
        if (el) el.textContent = JSON.stringify(state, null, 2);
    },

    startDebugPanel() {
        if (this._debugPanelInterval) return;
        this._debugPanelInterval = setInterval(() => this._updateDebugPanel(), 2000);
        this._updateDebugPanel(); // disparo inmediato
    },

    stopDebugPanel() {
        clearInterval(this._debugPanelInterval);
        this._debugPanelInterval = null;
        document.getElementById('_trvzst_debug_panel')?.remove();
    },

    updateNavigationButtons() {
        const prevBtn = document.querySelector('#prevVideoBtn');
        const nextBtn = document.querySelector('#nextVideoBtn');
        const hasQueue = typeof VIDEO_QUEUE !== 'undefined' && VIDEO_QUEUE.length > 1;
        const hasPrev = hasQueue && _currentQueueIndex > 0;
        const hasNext = hasQueue && _currentQueueIndex < VIDEO_QUEUE.length - 1;
        if (prevBtn) {
            prevBtn.disabled = !hasPrev;
            prevBtn.classList.toggle('disabled', !hasPrev);
            // Fix 4.1: tooltip descriptivo cuando no hay cola
            prevBtn.title = hasPrev
                ? `Anterior: ${VIDEO_QUEUE[_currentQueueIndex - 1]?.title || 'Video anterior'}`
                : VIDEO_QUEUE.length <= 1 ? 'Sin lista de reproducciÃ³n' : 'Ya estÃ¡s en el primer video';
            prevBtn.setAttribute('aria-label', prevBtn.title);
        }
        if (nextBtn) {
            nextBtn.disabled = !hasNext;
            nextBtn.classList.toggle('disabled', !hasNext);
            nextBtn.title = hasNext
                ? `Siguiente: ${VIDEO_QUEUE[_currentQueueIndex + 1]?.title || 'Video siguiente'}`
                : VIDEO_QUEUE.length <= 1 ? 'Sin lista de reproducciÃ³n' : 'Ya estÃ¡s en el Ãºltimo video';
            nextBtn.setAttribute('aria-label', nextBtn.title);
        }
    },

    hasNextInQueue() {
        return typeof VIDEO_QUEUE !== 'undefined' && VIDEO_QUEUE.length > 1 &&
               _currentQueueIndex < VIDEO_QUEUE.length - 1;
    },

    hasPrevInQueue() {
        return typeof VIDEO_QUEUE !== 'undefined' && VIDEO_QUEUE.length > 1 && _currentQueueIndex > 0;
    },

    loadVideoFromQueue(index) {
        if (typeof VIDEO_QUEUE === 'undefined' || index < 0 || index >= VIDEO_QUEUE.length) return;
        const next = VIDEO_QUEUE[index];
        if (!next?.src) return;
        _currentQueueIndex = index;
        Object.keys(CURRENT_VIDEO).forEach(k => delete CURRENT_VIDEO[k]);
        Object.assign(CURRENT_VIDEO, next);

        // [FIX B3] La cola que llega desde app.js puede traer subtitles como
        // objeto {es, en} (formato del catÃ¡logo) o como array (formato del
        // reproductor). Se normaliza siempre al formato array antes de llamar
        // a applySubtitleTrack(), que solo entiende arrays. Si la cola no
        // incluye subtitles (campo ausente o null), se deja vacÃ­o para no
        // mostrar pistas fantasma del video anterior.
        if (CURRENT_VIDEO.subtitles && !Array.isArray(CURRENT_VIDEO.subtitles)) {
            const subs = CURRENT_VIDEO.subtitles;
            const out = [];
            if (subs.es) out.push({ src: subs.es, lang: 'es', label: 'EspaÃ±ol', default: true });
            if (subs.en) out.push({ src: subs.en, lang: 'en', label: 'English', default: !subs.es });
            CURRENT_VIDEO.subtitles = out;
        } else if (!Array.isArray(CURRENT_VIDEO.subtitles)) {
            CURRENT_VIDEO.subtitles = [];
        }

        this.pause();
        
        // [FIX CRÃTICO] Resetear ecualizador al cambiar de video
        // Problema: El AudioContext y sus nodos quedaban vinculados al source
        // anterior, causando que el EQ no afectara el nuevo video o que se
        // perdiera el audio completamente.
        // SoluciÃ³n: Reconstruir el grafo de audio sin cerrar el contexto.
        // IMPORTANTE: el MediaElementSource estÃ¡ ligado al ELEMENTO <video>, no
        // al archivo concreto â€” sigue enrutando cualquier src que se cargue.
        // Cerrar el contexto (y perder el source) dejaba el elemento sin salida
        // de audio en el siguiente video de la cola.
        if (this.audioContext && this.audioSource) {
            try {
                this._stopVisualizer();
                if (this.visualizerAnalyser) { try { this.visualizerAnalyser.disconnect(); } catch {} }
                if (this._masterOut) { try { this._masterOut.disconnect(); } catch {} }

                // Desmontar el grafo y reconstruirlo limpio sobre el MISMO contexto
                try { this.audioSource.disconnect(); } catch {}
                try { this._gainNode?.disconnect(); } catch {}
                this.visualizerAnalyser = null;
                this.visualizerDataArray = null;
                this._masterOut = null;
                this._gainNode = this.audioContext.createGain();
                this._gainNode.gain.value = Math.min(2, Math.max(0, this.volume));
                this.audioSource.connect(this._gainNode);
                this._gainNode.connect(this.audioContext.destination);

                // Re-insert effect nodes if they exist (for equalizer)
                if (this._effectNodes && this._effectNodes.length) {
                    this._insertEffectNodes(this._effectNodes);
                }

                // Resetear estado del ecualizador en PlayerFeatures
                if (window.PlayerFeatures) {
                    window.PlayerFeatures._eqConnected = false;
                    window.PlayerFeatures.bassFilter = null;
                    window.PlayerFeatures.midFilter = null;
                    window.PlayerFeatures.trebleFilter = null;
                }

                // Re-conectar el EQ en cuanto suene el nuevo video (play() â†’
                // equalizerInstance.connectToVideo) y restaurar el visualizador.
                try { if (window.equalizerInstance?.connectToVideo) window.equalizerInstance.connectToVideo(); } catch {}
                if (TrvzstConfig.visualizerEnabled) {
                    this._visualizerRunning = false;
                    this._initVisualizer();
                }

                TrvzstLogger?.log('Grafo de audio reconstruido para nuevo video (contexto intacto)');
            } catch (e) {
                TrvzstLogger?.warn('Error al reconstruir grafo de audio:', e);
            }
        }
        
        // Fix: limpiar visualizador antes de cambiar video
        this._stopVisualizer();
        this._visualizerRunning = false;
        this.visualizerAnalyser = null;

        if (this.video) {
            this.video.src = next.src;
            this.video.load();
        }
        this._cachedChIdx = -1;
        this.subtitleOffset = 0;
        this.applySubtitleTrack();
        this.loadChapters();
        this.updateNavigationButtons();
        TrvsztEvents?.emit?.('video:change', { video: next, index });
        window.showTrvzstNotify?.(`â–¶ ${next.title || 'Siguiente video'}`, 'info');

        // [SYNC 5.3] Actualizar el handoff sz_active_video para que la raÃ­z
        // (Trvszt Entertainment) sepa en todo momento quÃ© video se estÃ¡
        // reproduciendo dentro de este reproductor â€” antes solo se escribÃ­a
        // este payload en la direcciÃ³n app.js â†’ reproductor (al ABRIR el
        // modal/iframe); si el usuario pasaba al SIGUIENTE video de la cola
        // dentro del propio reproductor (botÃ³n "siguiente", autoplay, etc.),
        // la raÃ­z nunca se enteraba del cambio y seguÃ­a mostrando/asumiendo
        // el video anterior en cualquier lÃ³gica que dependiera de esa clave.
        // El video reciÃ©n cargado aÃºn no tiene metadata (duration/currentTime
        // reales) en este instante â€” se guardan en 0 de forma segura; se
        // actualizarÃ¡ con valores reales en el siguiente saveProgress().
        try {
            const dur = this.getDuration();
            const curT = this.getCurrentTime();
            const progress = dur > 0 ? (curT / dur) * 100 : 0;
            let favorite = false;
            try {
                favorite = JSON.parse(_lsGet('userFavorites') || '[]')
                    .some(f => f.id === CURRENT_VIDEO.id);
            } catch {}
            const payload = {
                id: CURRENT_VIDEO.id,
                title: CURRENT_VIDEO.title,
                desc: CURRENT_VIDEO.desc || '',
                src: CURRENT_VIDEO.src,
                baseName: CURRENT_VIDEO.baseName || '',
                source: CURRENT_VIDEO.source || _lsGet('sz_video_source') || 'supabase',
                category: CURRENT_VIDEO.category || '',
                duration: CURRENT_VIDEO.duration || '',
                thumbnail: CURRENT_VIDEO.thumbnail || '',
                subtitles: CURRENT_VIDEO.subtitles || [],
                resume: curT,
                progress: progress,
                favorite: favorite,
                ts: Date.now()
            };
            _lsSet('sz_active_video', JSON.stringify(payload));
            TrvzstLogger?.log(`sz_active_video actualizado tras cambio de video: ${CURRENT_VIDEO.id}`);
        } catch (e) {
            TrvzstLogger?.warn('No se pudo actualizar sz_active_video:', e);
        }
    },

    playNextInQueue() {
        if (!this.hasNextInQueue()) return false;
        this.loadVideoFromQueue(_currentQueueIndex + 1);
        // [FIX C2] Con canplay solo, si el video ya estÃ¡ en cachÃ© el evento puede
        // dispararse ANTES de que se registre el listener (la llamada a load() en
        // loadVideoFromQueue es sÃ­ncrona pero canplay puede emitirse inmediatamente
        // para recursos cacheados). Se usa loadedmetadata como primer disparo seguro
        // y se verifica el estado del elemento por si el video ya estÃ¡ listo.
        const startPlay = () => { this.play(); };
        if (this.video && (this.video.readyState >= 3)) {
            // Ya listo (HAVE_FUTURE_DATA o HAVE_ENOUGH_DATA) â€” reproducir de inmediato
            startPlay();
        } else {
            this.video?.addEventListener('canplay', startPlay, { once: true });
        }
        return true;
    },

    playPrevInQueue() {
        if (!this.hasPrevInQueue()) return false;
        this.loadVideoFromQueue(_currentQueueIndex - 1);
        // [FIX C2] Mismo fix que playNextInQueue
        const startPlay = () => { this.play(); };
        if (this.video && (this.video.readyState >= 3)) {
            startPlay();
        } else {
            this.video?.addEventListener('canplay', startPlay, { once: true });
        }
        return true;
    },

    destroy() {
        clearTimeout(this._volLsTimer); this._volLsTimer = null;
        clearTimeout(this._spdLsTimer); this._spdLsTimer = null;
        if (this._initAbort) { this._initAbort.abort(); this._initAbort = null; }
        this._stopVisualizer();
        this.stopFrameDiagnostic();
        this.stopDebugPanel();

        PlayerSupabase.stopRealtime();
        clearTimeout(this._saveDebounceTimer);
        if (this._subtitleAbort) { this._subtitleAbort.abort(); this._subtitleAbort = null; }
        
        // Cleanup YouTube player
        this._destroyYouTubePlayer();
        if (window.PlayerFeatures?.voiceActive) window.PlayerFeatures._recognition?.stop();
        if (window.PlayerFeatures?.isGeneratingSprites) window.PlayerFeatures.isGeneratingSprites = false;
        if (this._audioArtwork?.isConnected) {
            this._audioArtwork.classList.remove('show');
            this._audioArtwork.remove();
        }
        this._audioArtwork = null;
        if (this._masterOut) {
            try { this._masterOut.disconnect(); } catch {}
            this._masterOut = null;
        }
        if (this.audioContext && this.audioContext.state !== 'closed') {
            try { this.audioContext.close(); } catch {}
            this.audioContext = null;
            this.audioSource = null;
            this._gainNode = null;
            this.visualizerAnalyser = null;
        }
        clearTimeout(this._pitchLsTimer); this._pitchLsTimer = null;
        this.clearSleepTimer();
        // Limpiar todos los listeners del EventBus para evitar memory leaks
        TrvzstLogger?.clearAllListeners?.();
        TrvzstLogger?.log('PlayerState v8 destruido limpiamente');
    },

    /**
     * Detecta el rendimiento del dispositivo basado en hardware y conexiÃ³n
     * @returns {'low'|'medium'|'high'}
     */
    detectDevicePerformance() {
        const cores = navigator.hardwareConcurrency || 4;
        const memory = navigator.deviceMemory || 8;
        const connection = navigator.connection;
        const effectiveType = connection?.effectiveType || '4g';

        // Dispositivos de gama baja
        if (cores <= 2 || memory <= 2 || effectiveType === 'slow-2g' || effectiveType === '2g') {
            return 'low';
        }

        // Dispositivos de gama media
        if (cores <= 4 || memory <= 4 || effectiveType === '3g') {
            return 'medium';
        }

        // Dispositivos de gama alta
        return 'high';
    },

    // â”€â”€ Karaoke Subtitle Methods â”€â”€
    setKaraokeCues(cues) {
        this._karaokeCues = cues || [];
        TrvzstLogger?.log(`Karaoke cues loaded: ${cues.length}`);
    },

    enableKaraoke(enabled) {
        this._karaokeEnabled = enabled !== false;
        localStorage.setItem('sz_karaoke_enabled', String(this._karaokeEnabled));
        TrvzstLogger?.log(`Karaoke ${this._karaokeEnabled ? 'enabled' : 'disabled'}`);
    },

    isKaraokeEnabled() {
        return this._karaokeEnabled;
    },

    getKaraokeHTML(currentTime, offset = 0) {
        if (!this._karaokeCues.length || !this._karaokeEnabled) return null;
        
        // Apply subtitle offset
        const adjustedTime = currentTime + (offset / 1000);
        
        // Find active cue
        const activeCue = this._karaokeCues.find(cue => 
            adjustedTime >= cue.start && adjustedTime <= cue.end
        );
        
        if (!activeCue) return null;
        
        // Create cache key based on time and cue
        const cacheKey = `${activeCue.start}-${Math.floor(adjustedTime * 20)}`;
        
        // Check cache
        if (this._karaokeLastRenderedTime === adjustedTime && this._karaokeLastRenderedHTML) {
            return this._karaokeLastRenderedHTML;
        }
        
        // Parse karaoke metadata
        const karaokeData = this.parseKaraokeMetadata(activeCue.text);
        // FIX: parseKaraokeMetadata() devuelve {fragments:[...]} (así lo exige
        // su propia regex, que requiere un JSON que empiece por "{"), pero aquí
        // se leía .length y se iteraba directamente sobre karaokeData como si
        // fuera el array — ambas cosas son undefined en un objeto plano, así
        // que esto devolvía null siempre, incluso con metadata válida.
        const fragments = karaokeData?.fragments;
        if (!fragments || !fragments.length) return null;
        
        // Build HTML with karaoke fragments
        let html = '';
        fragments.forEach((fragment, index) => {
            const isActive = adjustedTime >= fragment.start && adjustedTime < (fragment.start + fragment.duration);
            const className = isActive ? 'karaoke-fragment active' : 'karaoke-fragment';
            html += `<span class="${className}" data-index="${index}">${fragment.text}</span>`;
        });
        
        // Update cache
        this._karaokeLastRenderedTime = adjustedTime;
        this._karaokeLastRenderedHTML = html;
        
        return html;
    },

    parseKaraokeMetadata(cueText) {
        // Parse karaoke metadata from comment: <!-- KARAOKE:{fragments} -->
        const match = cueText.match(/<!-- KARAOKE:({.+}) -->/);
        if (!match) return null;
        
        try {
            return JSON.parse(match[1]);
        } catch (e) {
            TrvzstLogger?.warn('Failed to parse karaoke metadata:', e);
            return null;
        }
    }
};

const PlayerState = new Proxy(_rawState, {
    set(target, prop, value) {
        const old = target[prop];
        target[prop] = value;
        if (old === value) return true;
        if (prop === 'volume') TrvsztEvents?.emit?.('volume:change', { volume: value, muted: target.muted });
        if (prop === 'playing') TrvsztEvents?.emit?.(value ? 'playback:play' : 'playback:pause', {});
        if (prop === 'theme') TrvsztEvents?.emit?.('theme:change', { theme: value });
        if (prop === 'speed') TrvsztEvents?.emit?.('speed:change', { speed: value });
        if (prop === 'theater') TrvsztEvents?.emit?.('theater:change', { theater: value });
        return true;
    }
});

window.addEventListener('error', e => TrvzstLogger?.error('Error global:', e.message, e.filename + ':' + e.lineno));
window.addEventListener('unhandledrejection', e => {
    // [FIX] Registrar la promesa rechazada pero evitar el "Uncaught (in promise)"
    // rojo del navegador: el error ya queda en el log de Trvzst para diagnÃ³stico.
    e.preventDefault();
    TrvzstLogger?.error('Promise no manejada:', e.reason);
});

// Exportar PlayerState globalmente
window.PlayerState = PlayerState;

// Facade del visualizador: player-controls lo referencia como window.AudioVisualizer
// (start/stop) pero no estaba definido â€” el toggle del modal de ajustes solo escribÃ­a
// localStorage sin activar/parar el visualizador en vivo.
window.AudioVisualizer = {
    start() {
        TrvzstConfig.visualizerEnabled = true;
        if (PlayerState) {
            PlayerState._visualizerRunning = false;
            PlayerState._initVisualizer();
        }
    },
    stop() {
        TrvzstConfig.visualizerEnabled = false;
        PlayerState?._stopVisualizer?.();
    },
    toggle() {
        if (TrvzstConfig.visualizerEnabled) this.stop();
        else this.start();
        _lsSet('sz_visualizer', String(TrvzstConfig.visualizerEnabled));
    }
};

console.log('âœ… PlayerCore v5.4 (5.6: Ambilight eliminado)');