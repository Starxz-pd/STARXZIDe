/**
 * Trvzst Player â€” Controls Manager v6.2 (claves unificadas sz_*)
 * - Ahora asigna evento al botÃ³n settingsBtn aunque ya exista en el HTML.
 * - Testing Playground mejorado, sleep timer, etc.
 */

function debounce(fn, ms) {
    let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}
function throttle(fn, ms) {
    let last = 0;
    return (...a) => { const now = Date.now(); if (now - last >= ms) { last = now; fn(...a); } };
}

// Fallback para navegadores sin VTTCue (Safari antiguo): usa TextTrackCue si existe.
function vttCueCtor() {
    if (typeof VTTCue !== 'undefined') return VTTCue;
    if (typeof window !== 'undefined' && window.VTTCue) return window.VTTCue;
    if (typeof window !== 'undefined' && window.TextTrackCue) return window.TextTrackCue;
    return null;
}

const PlayerControls = {
    // â”€â”€ Propiedades â”€â”€
    subtitleTracks: [],
    currentSubtitleIndex: -1,
    subtitlesEnabled: false,
    _initialized: false,
    _initSubtitlesRunning: false,
    _brightnessOverlay: null,
    _volumeEditActive: false,
    _equalizer: null,
    _subsPollInterval: null,
    _notifyQueue: [],
    _notifyBusy: false,
    _progressThrottled: null,
    _globalListeners: [],
    _customKeybinds: {},
    _lastBufPct: 0,
    _lastFmtSec: -1,
    _lastFmtStr: '00:00',
    _lastDur: 0,
    _lastDurStr: '',
    _domRefs: null,
    _settingsModalBuilt: false,
    // [FIX 2.1] JSON.parse seguro con fallback (datos corruptos no rompen export/init)
    _safeParse(raw, fallback) {
        if (raw === null || raw === undefined || raw === '') return fallback;
        try { const v = JSON.parse(raw); return v === null || v === undefined ? fallback : v; } catch { return fallback; }
    },
    _volumeAriaAnnounce: null,
    _speedAriaAnnounce: null,
    _fetchAbortControllers: {},
    _lightMode: false,
    _speechRecognition: null,
    _speechActive: false,
    _orientationTimer: null,
    _lastTVProgress: 0,
    _brightnessIndicator: null,
    _brightnessTimer: null,
    _pinchStartDist: 0,
    _pinchStartZoom: 1,
    _currentZoom: 1,
    _brightnessSaveTimer: null,
    _dragListeners: null,
    _hideControlsPanelOpen: false,
    _notifyStacking: false,

    // â”€â”€ GestiÃ³n Global â”€â”€
    _trackGlobal(target, ev, fn, opts) {
        target.addEventListener(ev, fn, opts);
        this._globalListeners.push({ target, ev, fn, opts });
    },

    // â”€â”€ Keybinds â”€â”€
    _loadCustomKeybinds() {
        // [SYNC 5.1] sz_keybinds â†’ sz_keybinds
        try { this._customKeybinds = JSON.parse(localStorage.getItem('sz_keybinds') || '{}'); } catch { this._customKeybinds = {}; }
    },

    saveCustomKeybind(action, key) {
        this._customKeybinds[action] = key;
        localStorage.setItem('sz_keybinds', JSON.stringify(this._customKeybinds));
        window.showTrvzstNotify?.(`âŒ¨ï¸ Atajo guardado: ${action} â†’ ${key}`, 'success');
    },

    resetCustomKeybinds() {
        this._customKeybinds = {};
        localStorage.removeItem('sz_keybinds');
        window.showTrvzstNotify?.('Atajos restablecidos', 'info');
    },

    _normalizeKey(k) {
        if (k === ' ') return 'Space';
        if (k === 'ArrowLeft') return 'â†';
        if (k === 'ArrowRight') return 'â†’';
        if (k === 'ArrowUp') return 'â†‘';
        if (k === 'ArrowDown') return 'â†“';
        if (k === 'Escape') return 'Esc';
        if (k === 'Enter') return 'Enter';
        return k.length === 1 ? k.toUpperCase() : k;
    },

    _handleCustomKeybind(e) {
        const kb = this._customKeybinds;
        if (!Object.keys(kb).length) return false;
        const key = this._normalizeKey(e.key);
        for (const [action, boundKey] of Object.entries(kb)) {
            if (key !== boundKey) continue;
            e.preventDefault();
            switch (action) {
                case 'play': PlayerState.togglePlay(); this.updatePlayIcon(); return true;
                case 'seek_back': PlayerState.seekRelative(-TrvzstConfig.skipSeconds); this.showToast(`â© ${this.fmt(PlayerState.getCurrentTime())}`, 400); return true;
                case 'seek_fwd': PlayerState.seekRelative(TrvzstConfig.skipSeconds); this.showToast(`â© ${this.fmt(PlayerState.getCurrentTime())}`, 400); return true;
                case 'mute': PlayerState.toggleMute(); this.updateMuteIcon(); return true;
                case 'fullscreen': PlayerState.toggleFullscreen(); return true;
                case 'theater': PlayerState.toggleTheater(); return true;
                case 'subtitles': this.toggleSubtitles(); return true;
                case 'vol_up': PlayerState.setVolume(Math.min(2, PlayerState.volume + TrvzstConfig.volumeStep)); return true;
                case 'vol_down': PlayerState.setVolume(Math.max(0, PlayerState.volume - TrvzstConfig.volumeStep)); return true;
                case 'speed_up': PlayerState.setSpeed(Math.min(TrvzstConfig.speedMax, Math.round((PlayerState.speed + TrvzstConfig.speedStep) * 100) / 100)); return true;
                case 'speed_down': PlayerState.setSpeed(Math.max(TrvzstConfig.speedMin, Math.round((PlayerState.speed - TrvzstConfig.speedStep) * 100) / 100)); return true;
            }
        }
        return false;
    },

    // â”€â”€ UI Helpers â”€â”€

    // Helper: obtiene el icono de un elemento sin importar si es material-icons o material-icons-round
    _ic(el) {
        if (!el) return null;
        return el.querySelector('.material-icons-round') || el.querySelector('.material-icons');
    },
    // Helper: obtiene icono por selector CSS
    _icSel(sel) {
        const el = document.querySelector(sel + ' .material-icons-round') ||
                   document.querySelector(sel + ' .material-icons');
        return el;
    },

    updatePlayIcon() {
        const t = PlayerState.video?.paused ? 'play_arrow' : 'pause';
        const pb = this._icSel('#play-pause-btn'); if (pb) pb.textContent = t;
        const ob = this._icSel('#playOverlayBtn');  if (ob) ob.textContent = t;
        document.querySelector('#playerContainer')?.classList.toggle('paused', PlayerState.video?.paused ?? true);
    },

    updateMuteIcon() {
        const i = this._icSel('#mute-btn');
        if (!i) return;
        const v = PlayerState.muted || PlayerState.volume === 0;
        i.textContent = v ? 'volume_off' : PlayerState.volume < 0.5 ? 'volume_down' : 'volume_up';
    },

    updateVolumeWheel() {
        const vc = document.querySelector('#volumeCircle');
        const vwv = document.querySelector('#volumeWheelValue');
        const vol = PlayerState.muted ? 0 : PlayerState.volume;
        if (vc) vc.setAttribute('stroke-dashoffset', Math.max(0, 100 - (vol / 2 * 100)));
        const vsl = document.querySelector('#volume-slider');
        if (vsl) { vsl.value = Math.round(vol * 100); vsl.setAttribute('aria-valuetext', Math.round(vol * 100) + '%'); }
        const vsti = document.querySelector('#volumeSliderTabletInput');
        if (vsti) vsti.value = Math.round(vol * 100);
        if (vwv && !this._volumeEditActive) vwv.textContent = Math.round(vol * 100);
        const vw2 = document.querySelector('#volumeWheel');
        if (vw2) {
            vw2.setAttribute('aria-valuenow', Math.round(vol * 100));
            vw2.setAttribute('aria-label', 'Volumen');
            vw2.setAttribute('aria-valuetext', Math.round(vol * 100) + '%');
        }
        if (this._volumeAriaAnnounce) {
            this._volumeAriaAnnounce.textContent = `Volumen ${Math.round(vol * 100)} por ciento`;
        }
    },

    updateSpeedBadge() {
        const st = document.querySelector('#speedTag');
        if (!st) return;
        const r = PlayerState.video?.playbackRate || 1;
        st.hidden = r === 1;
        if (r !== 1) st.textContent = r.toFixed(2) + 'Ã—';
    },

    updateThemeIcon() {
        const i = this._icSel('#themeBtn');
        if (i) i.textContent = PlayerState.theme === 'dark' ? 'dark_mode' : 'brightness_4';
    },

    updateSubtitleButtons() {
        const btn = document.querySelector('#subtitleToggleBtn');
        const ic = this._ic(btn);
        
        // YouTube mode: show based on YouTube caption state
        if (PlayerState._youtubeMode) {
            const enabled = PlayerState._ytCaptionsEnabled;
            if (ic) ic.textContent = enabled ? 'closed_caption' : 'closed_caption_disabled';
            if (btn) btn.style.color = enabled ? 'var(--accent)' : '';
            return;
        }
        
        // Native video mode: show based on local subtitle state
        if (ic) ic.textContent = this.subtitlesEnabled ? 'closed_caption' : 'closed_caption_disabled';
        if (btn) btn.style.color = this.subtitlesEnabled ? 'var(--accent)' : '';
    },

    showToast(m, d = 2000) {
        const e = document.querySelector('#toastMsg');
        if (!e) return;
        e.textContent = m;
        e.classList.add('show');
        clearTimeout(e._t);
        e._t = setTimeout(() => e.classList.remove('show'), d);
    },

    fmt(s) {
        if (isNaN(s) || s < 0) return '00:00';
        const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = Math.floor(s % 60);
        if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
        return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
    },

    // â”€â”€ CapÃ­tulos â”€â”€
    _addChapterButtons() {
        if (document.querySelector('#prevChapterBtn')) return;
        const rewindBtn = document.querySelector('#rewindBtn');
        if (!rewindBtn) return;
        const bar = rewindBtn.parentElement;
        if (!bar) return;

        const prevBtn = document.createElement('button');
        prevBtn.id = 'prevChapterBtn'; prevBtn.className = 'ctrl-btn';
        prevBtn.setAttribute('aria-label', 'CapÃ­tulo anterior');
        prevBtn.title = 'CapÃ­tulo anterior ([)';
        prevBtn.innerHTML = '<span class="material-icons">skip_previous</span>';
        prevBtn.addEventListener('click', () => PlayerState.prevChapter?.());

        const nextBtn = document.createElement('button');
        nextBtn.id = 'nextChapterBtn'; nextBtn.className = 'ctrl-btn';
        nextBtn.setAttribute('aria-label', 'Siguiente capÃ­tulo');
        nextBtn.title = 'Siguiente capÃ­tulo (])';
        nextBtn.innerHTML = '<span class="material-icons">skip_next</span>';
        nextBtn.addEventListener('click', () => PlayerState.nextChapter?.());

        bar.insertBefore(prevBtn, rewindBtn);
        const forwardBtn = document.querySelector('#forwardBtn');
        if (forwardBtn?.nextSibling) bar.insertBefore(nextBtn, forwardBtn.nextSibling);
        else bar.appendChild(nextBtn);

        const toggleVisibility = () => {
            const has = (PlayerState.chapters?.length || 0) > 0;
            prevBtn.style.display = has ? '' : 'none';
            nextBtn.style.display = has ? '' : 'none';
        };
        TrvsztEvents?.on?.('chapters:loaded', toggleVisibility);
        toggleVisibility();
    },

    // â”€â”€ SubtÃ­tulos â”€â”€
    resetSubtitles(options = {}) {
        const video = PlayerState.video;
        if (!video) return;
        this._stopSubsPolling();
        this.subtitleTracks = [];
        video.querySelectorAll('track').forEach(t => {
            if (t.kind === 'subtitles' || t.kind === 'captions') {
                t.mode = 'hidden';
                t.oncuechange = null;
                this.subtitleTracks.push(t);
            }
        });
        if (options.fullReset) {
            // [SYNC 5.1] sz_subtitle_lang â†’ sz_subtitle_lang, sz_subtitles_active â†’ sz_subtitles_active
            const savedLang = localStorage.getItem('sz_subtitle_lang');
            const savedEn = localStorage.getItem('sz_subtitles_active');
            this.subtitlesEnabled = savedEn === null ? true : savedEn === 'true';
            const idx = savedLang ? this.subtitleTracks.findIndex(t => (t.getAttribute('srclang') || t.label) === savedLang) : -1;
            this.currentSubtitleIndex = idx >= 0 ? idx : (this.subtitleTracks.length > 0 ? 0 : -1);
        }
        if (this.subtitleTracks.length > 0 && this.currentSubtitleIndex === -1) this.currentSubtitleIndex = 0;
        this.subtitleTracks.forEach((track, idx) => {
            const onLoad = async () => {
                if (track.track?.cues?.length > 0) {
                    if (idx === this.currentSubtitleIndex && this.subtitlesEnabled) {
                        this.applySubtitleState();
                        this._startSubsPolling();
                    }
                    return;
                }
                const src = track.getAttribute('src');
                if (src) {
                    const n = await this._fetchAndParseSubtitle(track, src);
                    if (idx === this.currentSubtitleIndex && this.subtitlesEnabled && n > 0) {
                        this.applySubtitleState();
                        this._startSubsPolling();
                    }
                }
            };
            track.addEventListener('load', onLoad, { once: true });
            track.addEventListener('error', () => TrvzstLogger?.warn('VTT error:', track.getAttribute('src')), { once: true });
        });
        this.applySubtitleState();
        this.populateLanguageSelect();
        this.updateSubtitleButtons();
    },

    _fetchAbortControllers: {},

    async _fetchAndParseSubtitle(track, url) {
        const trackKey = url;
        if (this._fetchAbortControllers[trackKey]) {
            this._fetchAbortControllers[trackKey].abort();
        }
        const abortCtrl = new AbortController();
        this._fetchAbortControllers[trackKey] = abortCtrl;
        try {
            const res = await fetch(url, { mode: 'cors', cache: 'default', signal: abortCtrl.signal });
            if (!res.ok) { TrvzstLogger?.warn(`Subtitle HTTP ${res.status}: ${url}`); return 0; }
            const contentType = res.headers.get('content-type') || '';
            const text = await res.text();

            const tt = track.track;
            if (!tt) return 0;
            while (tt.cues?.length) tt.removeCue(tt.cues[0]);

            let vttText = text;
            let hasKaraoke = false;
            
            if (contentType.includes('ttml') || text.trim().startsWith('<?xml') || text.includes('<tt>')) {
                vttText = this._convertTTMLtoVTT(text);
            } else if (contentType.includes('ass') || contentType.includes('ssa') || url.toLowerCase().endsWith('.ass') || url.toLowerCase().endsWith('.ssa')) {
                vttText = this._convertASSToVTT(text);
                // Check for karaoke in ASS files
                hasKaraoke = text.match(/\{\\[kK][o]?\d+\}/) !== null;
            }
            
            // Parse VTT 
            const count = this._parseVTTString(vttText, tt);
            
            // Extract karaoke cues if detected
            if (hasKaraoke && count > 0) {
                const karaokeCues = [];
                for (let i = 0; i < tt.cues.length; i++) {
                    const cue = tt.cues[i];
                    if (cue.text && cue.text.includes('<!-- KARAOKE:')) {
                        karaokeCues.push({
                            start: cue.startTime,
                            end: cue.endTime,
                            text: cue.text
                        });
                    }
                }
                if (karaokeCues.length > 0) {
                    window.PlayerState?.setKaraokeCues?.(karaokeCues);
                }
            }
            
            TrvzstLogger?.log(`SubtÃ­tulos parseados: ${count} cues â€” ${url}`);
            delete this._fetchAbortControllers[trackKey];
            return count;
        } catch (e) {
            if (e.name === 'AbortError') { TrvzstLogger?.log(`Subtitle cancelado: ${url}`); return 0; }
            TrvzstLogger?.error('_fetchAndParseSubtitle:', e);
            return 0;
        }
    },

    /**
     * Convierte texto ASS/SSA a WEBVTT. Soporta negrita/cursiva/subrayado
     * básicos y, cuando una línea de diálogo contiene etiquetas de karaoke
     * (\k, \K, \kf, \ko), embebe la temporización por fragmento como
     * comentario `<!-- KARAOKE:{"fragments":[...]} -->` al final del cue,
     * en el formato exacto que PlayerState.parseKaraokeMetadata()/
     * getKaraokeHTML() ya esperan (tiempos absolutos en segundos respecto
     * al video, no relativos al cue).
     */
    _convertASSToVTT(text) {
        const escapeHtml = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

        const parseASSTime = (t) => {
            if (!t) return 0;
            const parts = String(t).split(':');
            if (parts.length !== 3) return 0;
            const h = parseInt(parts[0], 10) || 0;
            const m = parseInt(parts[1], 10) || 0;
            const secParts = parts[2].split('.');
            const s = parseInt(secParts[0], 10) || 0;
            const cs = parseInt(secParts[1], 10) || 0;
            return h * 3600 + m * 60 + s + cs / 100;
        };

        const formatVTTTime = (seconds) => {
            const h = Math.floor(seconds / 3600);
            const m = Math.floor((seconds % 3600) / 60);
            const s = Math.floor(seconds % 60);
            const ms = Math.floor((seconds % 1) * 1000);
            return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
        };

        // ── Parsear [Events]: Format:/Dialogue: ──
        const lines = String(text).replace(/^\uFEFF/, '').split(/\r?\n/);
        let formatFields = null;
        let inEvents = false;
        const events = [];
        for (const raw of lines) {
            const line = raw.trim();
            if (/^\[Events\]/i.test(line)) { inEvents = true; continue; }
            if (/^\[/.test(line) && !/^\[Events\]/i.test(line)) { inEvents = inEvents && false; }
            if (!inEvents) continue;
            if (line.startsWith('Format:')) {
                formatFields = line.replace('Format:', '').split(',').map(s => s.trim());
                continue;
            }
            if (line.startsWith('Dialogue:') && formatFields) {
                const colonPos = line.indexOf(':');
                const rest = (colonPos > -1 ? line.slice(colonPos + 1) : line).trim();
                const parts = rest.split(',');
                const textIndex = formatFields.indexOf('Text');
                const ev = {};
                let idx = 0;
                formatFields.forEach((key, i) => {
                    if (i === textIndex) ev[key] = parts.slice(idx).join(',').trim();
                    else if (idx < parts.length) { ev[key] = parts[idx].trim(); idx++; }
                });
                const start = parseASSTime(ev.Start);
                const end = parseASSTime(ev.End);
                if (end > start) events.push({ start, end, text: ev.Text || '' });
            }
        }

        const hasKaraoke = (t) => /\\k[of]?\d+/i.test(t || '');

        // ── Fragmentos de karaoke con tiempo absoluto (video, no cue) ──
        const convertKaraoke = (rawText, cueStart) => {
            const tokenRe = /\{([^}]*)\}([^{]*)/g;
            let m, cumulativeCs = 0;
            let openB = false, openI = false, openU = false;
            const displayParts = [];
            const fragments = [];
            while ((m = tokenRe.exec(rawText)) !== null) {
                const tags = (m[1] || '').match(/\\[^\\]+/g) || [];
                let durationCs = null;
                for (const tag of tags) {
                    const k = tag.match(/^\\k[of]?(\d+)$/i);
                    if (k) { durationCs = parseInt(k[1], 10); continue; }
                    if (tag.startsWith('\\b1')) openB = true;
                    else if (tag.startsWith('\\b0')) openB = false;
                    else if (tag.startsWith('\\i1')) openI = true;
                    else if (tag.startsWith('\\i0')) openI = false;
                    else if (tag.startsWith('\\u1')) openU = true;
                    else if (tag.startsWith('\\u0')) openU = false;
                }
                const segText = (m[2] || '').replace(/\\N/g, '\n').replace(/\\n/g, ' ').replace(/\\h/g, ' ');
                if (!segText) continue;
                let inner = escapeHtml(segText);
                if (openB) inner = `<b>${inner}</b>`;
                if (openI) inner = `<i>${inner}</i>`;
                if (openU) inner = `<u>${inner}</u>`;
                displayParts.push(inner);
                if (durationCs !== null) {
                    const start = cueStart + cumulativeCs / 100;
                    cumulativeCs += durationCs;
                    fragments.push({ text: inner, start: +start.toFixed(3), duration: +(durationCs / 100).toFixed(3) });
                }
            }
            return { displayText: displayParts.join(''), fragments };
        };

        // ── Cues sin karaoke: limpieza básica de estilos ASS más comunes ──
        const convertPlain = (rawText) => {
            const t = rawText
                .replace(/\{\\b1\}/g, '\u0001B1\u0002').replace(/\{\\b0\}/g, '\u0001B0\u0002')
                .replace(/\{\\i1\}/g, '\u0001I1\u0002').replace(/\{\\i0\}/g, '\u0001I0\u0002')
                .replace(/\{\\u1\}/g, '\u0001U1\u0002').replace(/\{\\u0\}/g, '\u0001U0\u0002')
                .replace(/\{[^}]*\}/g, '')
                .replace(/\\N/g, '\n').replace(/\\n/g, ' ').replace(/\\h/g, ' ');
            return escapeHtml(t)
                .replace(/\u0001B1\u0002/g, '<b>').replace(/\u0001B0\u0002/g, '</b>')
                .replace(/\u0001I1\u0002/g, '<i>').replace(/\u0001I0\u0002/g, '</i>')
                .replace(/\u0001U1\u0002/g, '<u>').replace(/\u0001U0\u0002/g, '</u>');
        };

        let vtt = 'WEBVTT\n\n';
        events.forEach((ev, i) => {
            vtt += `${i + 1}\n${formatVTTTime(ev.start)} --> ${formatVTTTime(ev.end)}\n`;
            if (hasKaraoke(ev.text)) {
                const { displayText, fragments } = convertKaraoke(ev.text, ev.start);
                vtt += displayText;
                if (fragments.length) vtt += `\n<!-- KARAOKE:${JSON.stringify({ fragments })} -->`;
            } else {
                vtt += convertPlain(ev.text);
            }
            vtt += '\n\n';
        });
        return vtt;
    },

    _parseVTTString(text, tt) {
        let count = 0;
        const lines = text.split(/\r?\n/);
        let i = 0;
        while (i < lines.length && !lines[i].includes('-->')) i++;
        while (i < lines.length) {
            while (i < lines.length && (lines[i].trim() === '' || lines[i].startsWith('NOTE'))) i++;
            if (i >= lines.length) break;
            const m = lines[i].match(/^(\d{1,2}:)?(\d{1,2}:)?(\d{1,2})[.,](\d{2,3})\s*-->\s*(\d{1,2}:)?(\d{1,2}:)?(\d{1,2})[.,](\d{2,3})/);
            if (!m) { i++; continue; }
            const start = this._parseVTTTimestamp(m.slice(1, 5));
            const end = this._parseVTTTimestamp(m.slice(5, 9));
            i++;
            const textLines = [];
            while (i < lines.length && lines[i].trim() !== '') { textLines.push(lines[i]); i++; }
            const cueText = textLines.join('\n').trim();
            if (cueText) {
                try {
                    const Cue = vttCueCtor();
                    if (Cue) tt.addCue(new Cue(start, end, cueText));
                    count++;
                } catch {}
            }
        }
        return count;
    },

    _convertTTMLtoVTT(ttml) {
        let vtt = 'WEBVTT\n\n';
        const parser = new DOMParser();
        const doc = parser.parseFromString(ttml, 'text/xml');
        const pEls = doc.querySelectorAll('p');
        pEls.forEach(p => {
            const begin = p.getAttribute('begin') || '';
            const end = p.getAttribute('end') || '';
            if (!begin || !end) return;
            const start = this._parseTTMLTime(begin);
            const endSec = this._parseTTMLTime(end);
            const text = p.textContent.trim();
            if (text) {
                vtt += `${this._secToVTTTime(start)} --> ${this._secToVTTTime(endSec)}\n${text}\n\n`;
            }
        });
        return vtt;
    },

    _convertAssToVtt(ass) {
        let vtt = 'WEBVTT\n\n';
        const lines = String(ass).replace(/^\uFEFF/, '').split(/\r?\n/);
        let counter = 1;
        
        for (const line of lines) {
            if (line.startsWith('Dialogue:')) {
                const parts = line.split(',');
                if (parts.length >= 10) {
                    const start = parts[1].trim();
                    const end = parts[2].trim();
                    const text = parts.slice(9).join(',')
                        .replace(/\\N/g, '\n')
                        .replace(/\{[^}]*\}/g, ''); // Remove ASS tags
                    
                    vtt += `${counter}\n`;
                    vtt += `${start}.000 --> ${end}.000\n`;
                    vtt += `${text}\n\n`;
                    counter++;
                }
            }
        }
        
        return vtt;
    },

    _parseTTMLTime(str) {
        const m = str.match(/(\d{2}):(\d{2}):(\d{2})[.:](\d{3})/);
        if (m) {
            return parseInt(m[1]) * 3600 + parseInt(m[2]) * 60 + parseInt(m[3]) + parseInt(m[4]) / 1000;
        }
        return 0;
    },

    _secToVTTTime(sec) {
        const h = Math.floor(sec / 3600);
        const m = Math.floor((sec % 3600) / 60);
        const s = Math.floor(sec % 60);
        const ms = Math.round((sec % 1) * 1000);
        return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
    },

    _parseVTTTimestamp(parts) {
        const [a, b, s, ms] = parts;
        let h = 0, m = 0, sec = 0;
        if (a && b) { h = parseInt(a); m = parseInt(b); sec = parseInt(s); }
        else if (a) { m = parseInt(a); sec = parseInt(s); }
        else { sec = parseInt(s); }
        const millis = parseInt(ms) * (ms?.length === 2 ? 10 : 1);
        return h * 3600 + m * 60 + sec + millis / 1000;
    },

    _startSubsPolling() {
        this._stopSubsPolling();
        let lastTime = -1;
        let forceRenderOnce = true; // Forzar primer render incluso si estÃ¡ pausado
        const update = () => {
            // [PERF] Si no hay subtÃ­tulos activos, el loop se detiene solo en vez
            // de mantener un poll permanente.
            if (!this.subtitlesEnabled || this.currentSubtitleIndex < 0) {
                this._subsPollInterval = null;
                return;
            }
            const video = PlayerState.video;
            if (video) {
                const currentTime = video.currentTime;
                // Actualizar si: el tiempo cambiÃ³ >100ms, o es el primer render forzado
                const timeChanged = Math.abs(currentTime - lastTime) > 0.1;
                const shouldUpdate = timeChanged || forceRenderOnce;
                if (shouldUpdate) {
                    lastTime = currentTime;
                    forceRenderOnce = false;
                    const track = this.subtitleTracks[this.currentSubtitleIndex];
                    if (track?.track) {
                        this.renderCustomSubtitles(track);
                    }
                }
            }
        };
        // [PERF] 10 fps (interval de 100ms) en vez de requestAnimationFrame a 60fps:
        // el render ya estÃ¡ limitado por cambio de tiempo (>100ms), pero antes el
        // bucle hacÃ­a ~60 ticks/s haciendo una resta sin cambiar nada.
        update();
        this._subsPollInterval = setInterval(update, 100);
    },

    _stopSubsPolling() { 
        if (this._subsPollInterval) {
            clearInterval(this._subsPollInterval);
            this._subsPollInterval = null;
        }
    },

    initSubtitles() {
        if (!this.subtitleTracks.length || this._initSubtitlesRunning) return;
        this._initSubtitlesRunning = true;
        this.applySubtitleState();
        this._initSubtitlesRunning = false;
    },

    _parseVTTCueText(raw) {
        let text = raw;
        
        // Remover timestamps VTT
        text = text.replace(/<\d{2}:\d{2}[:.\d]+>/g, '');
        
        // Remover voice tags VTT
        text = text.replace(/<v\s[^>]+>/gi, '');
        
        // Procesar clases de color en tags <c> (e.g., <c.yellow>texto</c>)
        text = text.replace(/<c\.([^>]+)>([^<]+)<\/c>/gi, (match, className, content) => {
            // Si es una clase de color predefinida, aplicarla
            const colors = ['white', 'yellow', 'cyan', 'lime', 'magenta', 'red', 'blue', 'green', 'orange', 'purple', 'pink', 'gold', 'silver'];
            if (colors.includes(className.toLowerCase())) {
                return `<span class="${className.toLowerCase()}">${content}</span>`;
            }
            // Si es un color hex (colorFFFFFF), convertir a estilo inline
            if (className.startsWith('color')) {
                const hex = '#' + className.substring(5);
                return `<span style="color: ${hex}">${content}</span>`;
            }
            return content;
        });
        
        // Mantener tags HTML vÃ¡lidos para subtÃ­tulos
        text = text.replace(/<\/?(?:b|i|u|s|ruby|rt|c(?:\.[^>]+)?|span(?:\.[^>]+)?)>/gi, m => m);
        
        // Remover cualquier otro tag no soportado
        text = text.replace(/<[^>]+>/g, '');
        
        // Convertir saltos de lÃ­nea a <br>
        text = text.replace(/\n/g, '<br>');
        
        return text;
    },

    _parseCueSetting(cue, key) {
        const raw = cue[key] ?? (cue.__settings__ ? cue.__settings__[key] : undefined);
        return raw !== undefined ? raw : null;
    },

    // â”€â”€ Cache optimizado de subtÃ­tulos â”€â”€
    _subtitleCache: new Map(),
    _lastRenderedTime: -1,
    _lastRenderedHTML: '',
    _subtitleOverlayEl: null,

    // Limpiar cachÃ© (llamar al cambiar de video)
    _clearSubtitleCache() {
        this._subtitleCache.clear();
        this._lastRenderedTime = -1;
        this._lastRenderedHTML = '';
    },

    renderCustomSubtitles(track) {
        // [PERF] El overlay es estÃ¡tico â€” cachear la referencia en vez de
        // document.querySelector() en cada frame del polling de subtÃ­tulos.
        const overlay = this._subtitleOverlayEl || (this._subtitleOverlayEl = document.querySelector('#subtitleOverlay'));
        if (!overlay) return;
        
        const tt = track?.track;
        if (!this.subtitlesEnabled || !tt) {
            if (overlay.innerHTML) {
                overlay.innerHTML = '';
                overlay.classList.remove('visible');
            }
            this._clearSubtitleCache();
            return;
        }
        
        const video = PlayerState.video;
        if (!video) return;
        
        const currentTime = video.currentTime;
        
        // Aplicar offset de sincronizaciÃ³n si existe
        const offset = PlayerState.subtitleOffset || 0;
        const adjustedTime = currentTime + (offset / 1000);
        
        // OptimizaciÃ³n: Solo renderizar si el tiempo cambiÃ³ significativamente (>50ms)
        if (Math.abs(adjustedTime - this._lastRenderedTime) < 0.05) {
            return;
        }
        
        // Buscar cues activos con offset aplicado
        let cues = [];
        if (tt.cues && tt.cues.length > 0) {
            for (let i = 0; i < tt.cues.length; i++) {
                const c = tt.cues[i];
                if (adjustedTime >= c.startTime && adjustedTime <= c.endTime) {
                    cues.push(c);
                }
            }
        }
        
        // Si no hay cues activos, limpiar overlay
        if (cues.length === 0) {
            if (overlay.innerHTML) {
                overlay.innerHTML = '';
                overlay.classList.remove('visible');
            }
            this._lastRenderedTime = adjustedTime;
            this._lastRenderedHTML = '';
            return;
        }
        
        // â”€â”€ Karaoke Mode Check â”€â”€
        // Check if karaoke is available and enabled (not in YouTube mode)
        if (!PlayerState._youtubeMode && window.PlayerState?.isKaraokeEnabled?.()) {
            const karaokeHTML = window.PlayerState?.getKaraokeHTML?.(currentTime, offset);
            if (karaokeHTML) {
                // Render karaoke HTML
                if (karaokeHTML !== this._lastRenderedHTML) {
                    overlay.innerHTML = karaokeHTML;
                    overlay.classList.add('visible');
                    this._lastRenderedHTML = karaokeHTML;
                }
                this._lastRenderedTime = adjustedTime;
                return;
            }
        }
        
        // Generar clave de cachÃ© optimizada (basada en tiempo redondeado)
        const cacheKey = Math.floor(adjustedTime * 20) + '-' + cues.map(c => `${c.startTime}`).join(',');
        
        // Verificar cachÃ©
        if (this._subtitleCache.has(cacheKey) && this._lastRenderedHTML === this._subtitleCache.get(cacheKey)) {
            this._lastRenderedTime = adjustedTime;
            return; // Ya renderizado, no hacer nada
        }

        // Renderizar con DocumentFragment para mejor performance
        const fragment = document.createDocumentFragment();
        const tempDiv = document.createElement('div');
        
        cues.forEach(cue => {
            const text = this._parseVTTCueText(cue.text || '');
            const cueDiv = document.createElement('div');
            cueDiv.className = 'vtt-cue';
            
            // Detectar tipo de subtÃ­tulo
            const rawText = cue.text || '';
            if (rawText.match(/\{\\[kK]\d*\}/)) cueDiv.classList.add('karaoke');
            else if (rawText.match(/^\(.*\)$/) || rawText.match(/^\[.*\]$/)) cueDiv.classList.add('narration');
            else if (rawText.match(/\{\\bord[3-9]/)) cueDiv.classList.add('outline-thick');
            else if (rawText.includes('{\\blur') || rawText.includes('{\\be')) cueDiv.classList.add('glow');
            
            // Aplicar posicionamiento si existe
            const line = this._parseCueSetting(cue, 'line');
            if (line !== null && line !== 'auto') {
                if (typeof line === 'number') {
                    const pct = line < 0 ? (100 + line * 5.33) : (line * 5.33);
                    if (pct < 30) cueDiv.setAttribute('data-position', 'top');
                    else if (pct > 70) cueDiv.setAttribute('data-position', 'bottom');
                    else cueDiv.setAttribute('data-position', 'middle');
                }
            }
            
            cueDiv.innerHTML = this._sanitizeSubtitleHTML(text);
            tempDiv.appendChild(cueDiv);
        });
        
        const renderedHTML = tempDiv.innerHTML;
        
        // Actualizar DOM solo si cambiÃ³
        if (renderedHTML !== this._lastRenderedHTML) {
            overlay.innerHTML = renderedHTML;
            overlay.classList.add('visible');
            this._lastRenderedHTML = renderedHTML;
        }
        
        // Guardar en cachÃ© (lÃ­mite de 30 entradas)
        if (this._subtitleCache.size > 30) {
            const firstKey = this._subtitleCache.keys().next().value;
            this._subtitleCache.delete(firstKey);
        }
        this._subtitleCache.set(cacheKey, renderedHTML);
        this._lastRenderedTime = adjustedTime;
    },

    applySubtitleState() {
        const overlay = this._subtitleOverlayEl || (this._subtitleOverlayEl = document.querySelector('#subtitleOverlay'));
        this.subtitleTracks.forEach(t => {
            const tt = t.track || t;
            tt.mode = 'hidden';
        });

        if (this.subtitlesEnabled && this.currentSubtitleIndex >= 0 && this.currentSubtitleIndex < this.subtitleTracks.length) {
            if (overlay) overlay.style.display = '';
            this._startSubsPolling();
        } else {
            if (overlay) {
                overlay.style.display = 'none';
                overlay.classList.remove('visible');
            }
            this._stopSubsPolling();
        }
    },

    toggleSubtitles() {
        // YouTube mode: toggle YouTube captions
        if (PlayerState._youtubeMode) {
            if (PlayerState._ytCaptionsEnabled) {
                PlayerState.setYouTubeCaptionLang(null);
                this.showToast('SubtÃ­tulos desactivados', 1500);
            } else {
                // Enable with current or default language
                const lang = PlayerState._ytCaptionLang || 'en';
                PlayerState.setYouTubeCaptionLang(lang);
                this.showToast('ðŸ—¨ SubtÃ­tulos activados', 1500);
            }
            this.updateSubtitleButtons();
            this.populateLanguageSelect();
            return;
        }
        
        // Native video mode: toggle local subtitles
        if (!this.subtitleTracks.length) { this.showToast('Sin subtÃ­tulos disponibles', 2000); return; }
        this.subtitlesEnabled = !this.subtitlesEnabled;
        // [SYNC 5.1] sz_subtitles_active â†’ sz_subtitles_active
        localStorage.setItem('sz_subtitles_active', this.subtitlesEnabled);
        this.applySubtitleState();
        this.updateSubtitleButtons();
        this.showToast(this.subtitlesEnabled ? 'ðŸ—¨ SubtÃ­tulos activados' : 'SubtÃ­tulos desactivados', 1500);
    },

    populateLanguageSelect() {
        const sel = document.querySelector('#subtitleLangSelect');
        if (!sel) return;
        sel.innerHTML = '';
        
        // YouTube mode: show YouTube caption languages
        if (PlayerState._youtubeMode && PlayerState.getYouTubeLanguages) {
            const ytLangs = PlayerState.getYouTubeLanguages();
            sel.disabled = false;
            
            // Add "Off" option
            const offOpt = document.createElement('option');
            offOpt.value = '';
            offOpt.textContent = 'Desactivados';
            offOpt.selected = !PlayerState._ytCaptionsEnabled;
            sel.appendChild(offOpt);
            
            // Add language options
            ytLangs.forEach(lang => {
                const opt = document.createElement('option');
                opt.value = lang.code;
                opt.textContent = lang.label;
                opt.selected = PlayerState._ytCaptionsEnabled && PlayerState._ytCaptionLang === lang.code;
                sel.appendChild(opt);
            });
            
            // Add change listener for YouTube captions
            sel.onchange = (e) => {
                const lang = e.target.value;
                PlayerState.setYouTubeCaptionLang(lang);
                this.updateSubtitleButtons();
            };
            
            return;
        }
        
        // Native video mode: show local subtitle tracks
        if (!this.subtitleTracks.length) { sel.innerHTML = '<option value="">Sin subtÃ­tulos</option>'; sel.disabled = true; return; }
        sel.disabled = false;
        this.subtitleTracks.forEach((t, idx) => {
            const opt = document.createElement('option');
            opt.value = idx; opt.selected = (idx === this.currentSubtitleIndex);
            opt.textContent = t.getAttribute('label') || t.label || `Track ${idx + 1}`;
            sel.appendChild(opt);
        });
    },

    changeLanguageByIndex(idx) {
        // YouTube mode: handle YouTube caption language change
        if (PlayerState._youtubeMode) {
            const langSelect = document.querySelector('#subtitleLangSelect');
            if (langSelect) {
                const lang = langSelect.value;
                PlayerState.setYouTubeCaptionLang(lang);
                this.updateSubtitleButtons();
                this.showToast('Idioma: ' + (lang || 'Desactivados'), 1500);
            }
            return;
        }
        
        // Native video mode: handle local subtitle track change
        if (!this.subtitleTracks.length || idx < 0 || idx >= this.subtitleTracks.length) return;
        const ot = this.subtitleTracks[this.currentSubtitleIndex];
        if (ot) (ot.track || ot).mode = 'hidden';
        this.currentSubtitleIndex = idx;
        const track = this.subtitleTracks[idx];
        // [SYNC 5.1] sz_subtitle_lang â†’ sz_subtitle_lang
        localStorage.setItem('sz_subtitle_lang', track.getAttribute('srclang') || track.label || '');
        if (!this.subtitlesEnabled) { this.subtitlesEnabled = true; localStorage.setItem('sz_subtitles_active', 'true'); }
        this.applySubtitleState();
        this.updateSubtitleButtons();
        this.populateLanguageSelect();
        this.showToast('Idioma: ' + (track.getAttribute('label') || track.label || '?'), 1500);
        TrvsztEvents?.emit?.('subtitle:change', { index: idx });
    },

    testSubtitles() {
        const video = PlayerState.video;
        if (!video) return;
        const temp = document.createElement('track');
        temp.setAttribute('kind', 'subtitles');
        temp.setAttribute('label', 'Test');
        temp.setAttribute('srclang', 'test');
        video.appendChild(temp);
        temp.track.mode = 'hidden';
        try {
            const Cue = vttCueCtor();
            if (Cue) temp.track.addCue(new Cue(video.currentTime, video.currentTime + 3, 'âœ¨ SubtÃ­tulos funcionando âœ¨'));
        } catch (e) { TrvzstLogger?.warn?.('testSubtitles: no se pudo aÃ±adir cue', e?.message); }
        this.subtitleTracks.push(temp);
        this.currentSubtitleIndex = this.subtitleTracks.length - 1;
        this.subtitlesEnabled = true;
        this.applySubtitleState();
        this.renderCustomSubtitles(temp);
        setTimeout(() => {
            this.subtitleTracks.pop();
            this.currentSubtitleIndex = -1;
            this.subtitlesEnabled = false;
            this.applySubtitleState();
            video.removeChild(temp);
        }, 3000);
        this.showToast('Prueba de subtÃ­tulos mostrada', 2000);
    },

    updateSubtitleUI() { this.populateLanguageSelect(); this.updateSubtitleButtons(); },

    // â”€â”€ SubtÃ­tulos AutomÃ¡ticos â”€â”€
    _toggleAutoSubtitles() {
        const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SR) { this.showToast('Voz no disponible en este navegador', 3000); return; }
        if (this._speechActive) {
            this._speechRecognition?.stop();
            this._speechActive = false;
            const btn = document.querySelector('#autoSubsBtn');
            if (btn) btn.style.color = '';
            this.showToast('ðŸŽ¤ SubtÃ­tulos automÃ¡ticos desactivados', 1500);
            return;
        }
        this._speechRecognition = new SR();
        this._speechRecognition.lang = 'es-ES';
        this._speechRecognition.continuous = true;
        this._speechRecognition.interimResults = true;
        this._speechRecognition.onresult = e => {
            let transcript = '';
            for (let i = e.resultIndex; i < e.results.length; i++) {
                transcript += e.results[i][0].transcript;
            }
            const overlay = document.querySelector('#subtitleOverlay');
            if (overlay && transcript.trim()) {
                overlay.textContent = transcript;
                overlay.classList.add('visible');
                setTimeout(() => overlay.classList.remove('visible'), 3000);
            }
        };
        this._speechRecognition.start();
        this._speechActive = true;
        const btn = document.querySelector('#autoSubsBtn');
        if (btn) btn.style.color = 'var(--accent)';
        this.showToast('ðŸŽ¤ Escuchandoâ€¦ (auto-subs)', 2000);
    },

    // â”€â”€ Progreso â”€â”€
    updateProgress() {
        const isTV = document.body.classList.contains('tv-device');
        if (isTV) {
            const now = Date.now();
            if (!this._lastTVProgress || now - this._lastTVProgress >= 500) {
                this._lastTVProgress = now;
                this._doUpdateProgress();
            }
        } else {
            this._progressThrottled?.();
        }
    },

    _ensureDomRefs() {
        if (this._domRefs) return this._domRefs;
        this._domRefs = {
            curEl: document.querySelector('#current-time'),
            durEl: document.querySelector('#total-duration'),
            bar: document.querySelector('#progress-bar'),
            fill: document.querySelector('#progressFill'),
            bufFill: document.querySelector('#bufferFill'),
            ci: document.querySelector('#chapterIndicator'),
            ct: document.querySelector('#chapterTitle'),
        };
        return this._domRefs;
    },

    _doUpdateProgress() {
        const v = PlayerState.video;
        if (!v) return;
        const cur = v.currentTime, dur = v.duration;
        const sec = Math.floor(cur);
        if (sec !== this._lastFmtSec) { this._lastFmtSec = sec; this._lastFmtStr = this.fmt(cur); }
        if (dur !== this._lastDur) { this._lastDur = dur; this._lastDurStr = this.fmt(dur); }
        const d = this._ensureDomRefs();
        if (d.curEl) d.curEl.textContent = this._lastFmtStr;
        if (d.durEl && dur) d.durEl.textContent = this._lastDurStr;
        if (d.bar && dur && document.activeElement !== d.bar) {
            const pct = (cur / dur) * 100;
            d.bar.value = pct;
            d.bar.setAttribute('aria-valuetext', this._lastFmtStr + ' de ' + this._lastDurStr);
        }
        if (d.fill && dur) {
            const pctNum = cur / dur * 100;
            d.fill.style.width = pctNum + '%';
            // [UI v6] Sincroniza el handle luminoso del track (CSS --progress-pct)
            d.fill.parentElement?.style.setProperty('--progress-pct', pctNum + '%');
        }
        if (d.bufFill && v.buffered.length > 0 && dur) {
            const newBufPct = (v.buffered.end(v.buffered.length - 1) / dur * 100);
            if (!this._lastBufPct || Math.abs(newBufPct - this._lastBufPct) > 0.5) {
                this._lastBufPct = newBufPct;
                d.bufFill.style.width = newBufPct + '%';
            }
        }
        if (TrvzstConfig.chaptersEnabled) {
            const ch = PlayerState.getCurrentChapter?.();
            if (d.ci) { d.ci.hidden = !ch; if (ch && d.ct) d.ct.textContent = ch.title; }
        }
        
        // [B3] Auto-show controls near the end of video
        if (dur > 0 && dur - cur <= 5 && !v.paused && PlayerState.hideControls) {
            PlayerState.showControlsTemp();
        }
    },

    handleMediaError(mediaError) {
        if (!mediaError) return;
        const codes = {
            1: { msg: 'ReproducciÃ³n interrumpida por el usuario.', action: null },
            2: { msg: 'Error de red al cargar el video. Verifica tu conexiÃ³n.', action: 'retry' },
            3: { msg: 'Error de decodificaciÃ³n. El archivo puede estar daÃ±ado.', action: 'alt' },
            4: { msg: 'Formato de video no compatible con este navegador.', action: 'alt' },
        };
        const code = mediaError.code || 0;
        const { msg, action } = codes[code] || { msg: `Error desconocido (cÃ³digo ${code}).`, action: 'retry' };
        TrvzstLogger?.error(`MediaError ${code}:`, msg, mediaError.message || '');
        window.PlayerOverlays?.showError?.(msg, code);
        if (action === 'retry') {
            window.showTrvzstNotify?.('ðŸ”„ Reintentando conexiÃ³n...', 'info');
            setTimeout(() => {
                const v = PlayerState.video;
                if (v) { v.load(); v.play().catch(() => {}); }
            }, 2000);
        }
    },

    // â”€â”€ Keyboard shortcuts â”€â”€
    _initKeyboardShortcuts(v) {
        this._trackGlobal(document, 'keydown', e => {
            if (e.key === 'Escape') { window.PlayerOverlays?.closeTopModal?.(); return; }
            if (['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName) && e.target !== v) return;
            if (e.target.isContentEditable) return;
            if (this._handleCustomKeybind(e)) return;

            // [FIX A4] Ctrl+Shift+D activa/desactiva el modo debug con panel
            // y bordes rojos (tarea 5.9). Antes solo existÃ­a el botÃ³n #debugModeBtn
            // en la navbar â€” no habÃ­a ningÃºn atajo de teclado implementado.
            if (e.ctrlKey && e.shiftKey && (e.key === 'D' || e.key === 'd')) {
                e.preventDefault();
                TrvzstConfig.debugMode = !TrvzstConfig.debugMode;
                localStorage.setItem('sz_debug', TrvzstConfig.debugMode);
                document.body.classList.toggle('debug-mode', TrvzstConfig.debugMode);
                this.showToast(TrvzstConfig.debugMode ? 'ðŸž Debug activado (Ctrl+Shift+D)' : 'Debug desactivado', 2000);
                // Arrancar o parar el panel de debug
                if (TrvzstConfig.debugMode) {
                    PlayerState.startDebugPanel?.();
                } else {
                    PlayerState.stopDebugPanel?.();
                }
                // Sincronizar el botÃ³n en la navbar si existe
                const dbgBtn = document.querySelector('#debugModeBtn');
                if (dbgBtn) dbgBtn.style.color = TrvzstConfig.debugMode ? 'var(--accent)' : '';
                return;
            }

            const shift = e.shiftKey;
            const key = e.key;

            switch (key) {
                case ' ': case 'k': case 'K':
                    e.preventDefault();
                    // Fix 6.4: stopPropagation solo para teclas que controlan el reproductor,
                    // evitando conflictos cuando estÃ¡ embebido en pÃ¡ginas con sus propios handlers
                    e.stopPropagation();
                    PlayerState.togglePlay(); this.updatePlayIcon(); break;
                case 'ArrowLeft': case 'j': case 'J':
                    e.preventDefault(); e.stopPropagation();
                    PlayerState.seekRelative(-TrvzstConfig.skipSeconds);
                    this.showToast(`â© ${this.fmt(PlayerState.getCurrentTime())}`, 400);
                    break;
                case 'ArrowRight': case 'l': case 'L':
                    e.preventDefault(); e.stopPropagation();
                    PlayerState.seekRelative(TrvzstConfig.skipSeconds);
                    this.showToast(`â© ${this.fmt(PlayerState.getCurrentTime())}`, 400);
                    break;
                case 'ArrowUp':
                    e.preventDefault(); e.stopPropagation();
                    PlayerState.setVolume(Math.min(2, PlayerState.volume + TrvzstConfig.volumeStep)); this.updateVolumeWheel(); break;
                case 'ArrowDown':
                    e.preventDefault(); e.stopPropagation();
                    PlayerState.setVolume(Math.max(0, PlayerState.volume - TrvzstConfig.volumeStep)); this.updateVolumeWheel(); break;
                case 'm': case 'M':
                    e.stopPropagation();
                    PlayerState.toggleMute(); this.updateMuteIcon(); this.updateVolumeWheel(); break;
                case 'f': case 'F':
                    e.preventDefault(); e.stopPropagation();
                    PlayerState.toggleFullscreen(); break;
                case 't': case 'T':
                    e.preventDefault(); e.stopPropagation();
                    PlayerState.toggleTheater(); break;
                case 'c': case 'C':
                    e.preventDefault(); e.stopPropagation();
                    this.toggleSubtitles(); break;
                case 'b': case 'B':
                    e.preventDefault(); document.querySelector('#bookmark-btn')?.click(); break;
                case 'i': case 'I':
                    e.preventDefault(); this.showInfoModal(); break;
                case 'p': case 'P':
                    e.preventDefault(); document.querySelector('#settingsBtn')?.click(); break;
                case 'h': case 'H':
                    e.preventDefault(); PlayerState.toggleHideControls(); break;
                case 'a': case 'A':
                    e.preventDefault(); PlayerState.toggleAudioMode(); break;
                case 'k': case 'K':
                    if (shift) {
                        e.preventDefault(); 
                        // Toggle karaoke
                        const currentState = PlayerState?.isKaraokeEnabled?.();
                        PlayerState?.enableKaraoke?.(!currentState);
                        window._updateKaraokeButtonState?.();
                        window.showTrvzstNotify?.(
                            !currentState ? 'ðŸŽ¤ Karaoke activado' : 'ðŸŽ¤ Karaoke desactivado',
                            'info'
                        );
                        break;
                    }
                    // Regular K is for play/pause, let it fall through
                    break;
                case 'n': case 'N':
                    e.preventDefault(); document.querySelector('#nerdBtn')?.click(); break;
                case 'v': case 'V':
                    e.preventDefault(); PlayerState.toggleVisualizer?.(); break;
                case 'd': case 'D':
                    e.preventDefault(); document.querySelector('#diagOverlayBtn')?.click(); break;
                case 'u': case 'U':
                    e.preventDefault(); this._openSubtitleUrlDialog(); break;
                case ',':
                    PlayerState.setSpeed(Math.max(TrvzstConfig.speedMin, Math.round((PlayerState.speed - TrvzstConfig.speedStep) * 100) / 100)); this.updateSpeedBadge(); break;
                case '.':
                    PlayerState.setSpeed(Math.min(TrvzstConfig.speedMax, Math.round((PlayerState.speed + TrvzstConfig.speedStep) * 100) / 100)); this.updateSpeedBadge(); break;
                case '[':
                    if (shift) {
                        e.preventDefault(); this._jumpToBookmark(-1); break;
                    }
                    PlayerState.prevChapter?.(); break;
                case ']':
                    if (shift) {
                        e.preventDefault(); this._jumpToBookmark(1); break;
                    }
                    PlayerState.nextChapter?.(); break;
                case '?':
                    e.preventDefault(); document.querySelector('#kbdModal').hidden = false; this.populateKbdGrid(); break;
                default:
                    if (!e.ctrlKey && !e.altKey && !e.metaKey && key >= '0' && key <= '9') {
                        e.preventDefault();
                        if (v.duration) PlayerState.seek((parseInt(key) / 10) * v.duration);
                    }
            }
        });
    },

    // â”€â”€ Touch gestures â”€â”€
    _initTouchGestures(container) {
        let startX, startY, startVol, startBright, startTime, gestureStarted = false, gestureType = null;
        const THRESHOLD = 12;

        container.addEventListener('touchstart', e => {
            if (e.touches.length === 2) {
                const dx = e.touches[0].clientX - e.touches[1].clientX;
                const dy = e.touches[0].clientY - e.touches[1].clientY;
                this._pinchStartDist = Math.sqrt(dx * dx + dy * dy);
                this._pinchStartZoom = this._currentZoom || 1;
                gestureType = 'pinch';
                gestureStarted = true;
                return;
            }
            if (e.touches.length > 1) return;
            const t = e.touches[0];
            startX = t.clientX; startY = t.clientY;
            startVol = PlayerState.volume;
            startBright = this._getBrightness();
            startTime = Date.now();
            this._startVideoTime = PlayerState.getCurrentTime(); // Guardar el tiempo real de inicio
            gestureStarted = false; gestureType = null;
        }, { passive: true });

        container.addEventListener('touchmove', e => {
            if (e.touches.length === 2 && gestureType === 'pinch') {
                const dx = e.touches[0].clientX - e.touches[1].clientX;
                const dy = e.touches[0].clientY - e.touches[1].clientY;
                const dist = Math.sqrt(dx * dx + dy * dy);
                const scale = dist / this._pinchStartDist;
                const newZoom = Math.min(2, Math.max(0.5, this._pinchStartZoom * scale));
                this._currentZoom = newZoom;
                const video = PlayerState.video;
                if (video) {
                    video.style.objectFit = 'none';
                    video.style.transform = `scale(${newZoom})`;
                    video.style.transformOrigin = 'center center';
                }
                return;
            }
            if (e.touches.length > 1) return;
            const t = e.touches[0];
            const dx = t.clientX - startX;
            const dy = t.clientY - startY;

            if (!gestureStarted) {
                if (Math.abs(dx) < THRESHOLD && Math.abs(dy) < THRESHOLD) return;
                gestureStarted = true;
                gestureType = Math.abs(dx) > Math.abs(dy) ? 'seek' : 'vertical';
                // [Ronda 6] Feedback hÃ¡ptico al iniciar un gesto de brillo/volumen
                if (gestureType === 'vertical' && navigator.vibrate) navigator.vibrate(8);
            }

            if (gestureType === 'vertical') {
                e.preventDefault();
                const rect = container.getBoundingClientRect();
                const ratio = dy / rect.height;
                const isLeft = startX < rect.width / 2;
                if (isLeft) {
                    const newBright = Math.min(1, Math.max(0.05, startBright - ratio * 1.2));
                    this._setBrightness(newBright);
                    this._showBrightnessIndicator(newBright);
                } else {
                    const newVol = Math.min(2, Math.max(0, startVol - ratio * 1.2));
                    PlayerState.setVolume(newVol);
                    this.updateVolumeWheel();
                }
            } else if (gestureType === 'seek') {
                if (Math.abs(dx) > 40) {
                    const dur = PlayerState.getDuration();
                    const seekDelta = (dx / container.getBoundingClientRect().width) * Math.max(30, dur * 0.15);
                    const newTime = Math.min(dur, Math.max(0, this._startVideoTime + seekDelta));
                    this.showToast(`â© ${this.fmt(newTime)}`, 400);
                }
            }
        }, { passive: false });

        container.addEventListener('touchend', e => {
            if (gestureType === 'pinch') {
                gestureType = null; gestureStarted = false;
                return;
            }
            const dt = Date.now() - startTime;
            const t = e.changedTouches[0];
            if (!t) return;
            const dx = Math.abs(t.clientX - startX);
            const dy = Math.abs(t.clientY - startY);

            if (gestureType === 'seek' && dx > 40) {
                const dur = PlayerState.getDuration();
                const seekDelta = ((t.clientX - startX) / container.getBoundingClientRect().width) * Math.max(30, dur * 0.15);
                PlayerState.seek(Math.min(dur, Math.max(0, this._startVideoTime + seekDelta)));
                this.showSkip(seekDelta > 0 ? 'right' : 'left');
                return;
            }

            if (!gestureStarted && dt < 280 && dx < 10 && dy < 10) {
                if (container._lastTap && Date.now() - container._lastTapTime < 280) {
                    container._lastTap = false;
                    const rect = container.getBoundingClientRect();
                    const isRight = t.clientX > rect.left + rect.width / 2;
                    const seekAmount = isRight ? 10 : -10;
                    PlayerState.seekRelative(seekAmount);
                    this.showSkip(isRight ? 'right' : 'left');
                    if (navigator.vibrate) navigator.vibrate(15);
                } else {
                    container._lastTap = true;
                    container._lastTapTime = Date.now();
                    setTimeout(() => {
                        if (container._lastTap) {
                            container._lastTap = false;
                            PlayerState.togglePlay();
                            this.updatePlayIcon();
                        }
                    }, 280);
                }
            }
            gestureType = null; gestureStarted = false;
        }, { passive: true });
    },

    _showBrightnessIndicator(value) {
        if (!this._brightnessIndicator) {
            const el = document.createElement('div');
            el.className = 'brightness-indicator';
            el.innerHTML = `
                <span class="material-icons">brightness_6</span>
                <div class="brightness-track"><div class="brightness-fill"></div></div>
                <span class="brightness-pct">100%</span>
            `;
            document.body.appendChild(el);
            this._brightnessIndicator = el;
        }
        const pct = Math.round(value * 100);
        const fill = this._brightnessIndicator.querySelector('.brightness-fill');
        const label = this._brightnessIndicator.querySelector('.brightness-pct');
        if (fill) fill.style.width = pct + '%';
        if (label) label.textContent = pct + '%';
        this._brightnessIndicator.classList.add('show');
        clearTimeout(this._brightnessTimer);
        this._brightnessTimer = setTimeout(() => {
            this._brightnessIndicator?.classList.remove('show');
        }, 1000);
    },

    // â”€â”€ Brillo persistente â”€â”€
    _setBrightness(val) {
        if (!this._brightnessOverlay) return;
        const inv = 1 - Math.min(1, Math.max(0, val));
        this._brightnessOverlay.style.opacity = inv;
        this._brightnessOverlay.style.background = `rgba(0,0,0,${inv})`;
        clearTimeout(this._brightnessSaveTimer);
        this._brightnessSaveTimer = setTimeout(() => {
            localStorage.setItem('sz_brightness', val);
        }, 300);
    },

    _getBrightness() {
        const op = parseFloat(this._brightnessOverlay?.style.opacity || 0);
        return Math.round((1 - op) * 100) / 100;
    },

    // â”€â”€ Sleep Timer Indicator â”€â”€
    _initSleepTimerIndicator() {
        const groupRight = document.querySelector('.controls-group.group-right');
        if (!groupRight) return;
        const indicator = document.createElement('div');
        indicator.id = 'sleepTimerIndicator';
        indicator.className = 'sleep-timer-indicator';
        indicator.hidden = true;
        indicator.innerHTML = `
            <span class="material-icons">timer</span>
            <span id="sleepTimerRemaining"></span>
        `;
        groupRight.prepend(indicator);

        let interval = null;
        const updateDisplay = () => {
            const remainingSec = PlayerState.getSleepRemainingSeconds?.() || 0;
            const el = document.querySelector('#sleepTimerRemaining');
            const container = document.querySelector('#sleepTimerIndicator');
            if (!el || !container) return;
            if (remainingSec <= 0) {
                container.hidden = true;
                clearInterval(interval);
                interval = null;
                return;
            }
            container.hidden = false;
            const mins = Math.floor(remainingSec / 60);
            const secs = Math.floor(remainingSec % 60);
            el.textContent = `${mins}:${String(secs).padStart(2, '0')}`;
        };

        TrvsztEvents?.on?.('sleep:start', () => {
            clearInterval(interval);
            updateDisplay();
            interval = setInterval(updateDisplay, 1000);
        });
        TrvsztEvents?.on?.('sleep:clear', () => {
            clearInterval(interval);
            interval = null;
            const container = document.querySelector('#sleepTimerIndicator');
            if (container) container.hidden = true;
        });
    },

    // â”€â”€ Drag & Drop de subtÃ­tulos â”€â”€
    _initDragDropSubtitles(container) {
        let dragCounter = 0;
        const handleDragOver = (e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'copy';
            container.classList.add('drag-over');
        };
        const handleDragLeave = (e) => {
            e.preventDefault();
            dragCounter--;
            if (dragCounter <= 0) {
                dragCounter = 0;
                container.classList.remove('drag-over');
            }
        };
        const handleDrop = (e) => {
            e.preventDefault();
            container.classList.remove('drag-over');
            dragCounter = 0;
            const files = e.dataTransfer.files;
            if (!files.length) return;
            const file = files[0];
            const ext = file.name.split('.').pop().toLowerCase();
            if (!['vtt', 'srt', 'ttml', 'ass', 'ssa', 'sbv', 'sub'].includes(ext)) {
                this.showToast('âŒ Formato no soportado. Usa .vtt, .srt, .ttml, .ass, .ssa, .sbv o .sub', 2500);
                return;
            }
            const reader = new FileReader();
            reader.onload = (ev) => {
                let content = ev.target.result;
                if (!content.includes('-->') && !content.trim().startsWith('<?xml') && !content.trim().startsWith('<tt')) {
                    this.showToast('âŒ El archivo no parece un subtÃ­tulo vÃ¡lido', 2500);
                    return;
                }
                // Normalizar cualquier formato (SRT/TTML/...) a VTT antes de inyectarlo
                if (window.AdvancedSubtitleParser && (ext !== 'vtt')) {
                    try {
                        const converted = window.AdvancedSubtitleParser.convertToVTT(content);
                        if (converted && converted.includes('-->')) content = converted;
                    } catch { /* si falla, se intenta como VTT crudo */ }
                }
                this._loadExternalSubtitleFromString(content, file.name, ext);
            };
            reader.readAsText(file);
        };
        container.addEventListener('dragover', handleDragOver);
        container.addEventListener('dragenter', (e) => { e.preventDefault(); dragCounter++; container.classList.add('drag-over'); });
        container.addEventListener('dragleave', handleDragLeave);
        container.addEventListener('drop', handleDrop);
        this._dragListeners = { handleDragOver, handleDragLeave, handleDrop };
    },

    _loadExternalSubtitleFromString(content, filename, ext) {
        const video = PlayerState.video;
        if (!video) return;
        const existing = this.subtitleTracks.filter(t => t.getAttribute('srclang') === 'ext');
        existing.forEach(t => {
            const idx = this.subtitleTracks.indexOf(t);
            if (idx > -1) this.subtitleTracks.splice(idx, 1);
            if (t._blobUrl) { try { URL.revokeObjectURL(t._blobUrl); } catch (e) {} }
            t.remove();
        });
        const blob = new Blob([content], { type: 'text/vtt' });
        const url = URL.createObjectURL(blob);
        const track = document.createElement('track');
        track.kind = 'subtitles';
        track.label = `Externo: ${filename}`;
        track.srclang = 'ext';
        track.src = url;
        track._blobUrl = url;
        track.setAttribute('crossorigin', 'anonymous');
        video.appendChild(track);
        this.subtitleTracks.push(track);
        this.currentSubtitleIndex = this.subtitleTracks.length - 1;
        this.subtitlesEnabled = true;
        this.applySubtitleState();
        this.populateLanguageSelect();
        this.updateSubtitleButtons();
        this.showToast(`ðŸ“„ SubtÃ­tulos cargados: ${filename}`, 2500);
        TrvsztEvents?.emit?.('subtitle:external', { filename, url });
    },

    // â”€â”€ Salto a marcador â”€â”€
    _jumpToBookmark(direction) {
        const videoId = PlayerState.getVideoId();
        const bookmarks = (window.PlayerFeatures?.bookmarks?.[videoId] || [])
            .sort((a, b) => a.time - b.time);
        if (!bookmarks.length) {
            this.showToast('No hay marcadores en este video', 1500);
            return;
        }
        const current = PlayerState.getCurrentTime();
        let targetIndex = -1;
        if (direction === 1) {
            targetIndex = bookmarks.findIndex(b => b.time > current + 1);
            if (targetIndex === -1) targetIndex = 0;
        } else {
            const reversed = [...bookmarks].reverse();
            const found = reversed.find(b => b.time < current - 1);
            targetIndex = found ? bookmarks.indexOf(found) : bookmarks.length - 1;
        }
        const target = bookmarks[targetIndex];
        if (target) {
            PlayerState.seek(target.time);
            this.showToast(`ðŸ”– ${this.fmt(target.time)}${target.note ? ' â€” ' + target.note : ''}`, 2000);
        }
    },

    // â”€â”€ Settings â”€â”€
    _initSettingsButton() {
        // ðŸ”¥ CORRECCIÃ“N: asignar evento aunque el botÃ³n ya exista en el HTML
        let btn = document.querySelector('#settingsBtn');
        if (!btn) {
            const navRight = document.querySelector('.navbar-right');
            if (!navRight) return;
            btn = document.createElement('button');
            btn.className = 'navbar-btn';
            btn.id = 'settingsBtn';
            btn.setAttribute('aria-label', 'Ajustes');
            btn.title = 'Ajustes del reproductor (P)';
            btn.innerHTML = '<span class="material-icons">tune</span>';
            navRight.insertBefore(btn, navRight.firstChild);
        }
        // Evitar mÃºltiples asignaciones
        // NOTA: El botÃ³n settingsBtn ahora abre el modal de ajustes clÃ¡sicos
        if (!btn._listenerAdded) {
            btn.addEventListener('click', () => {
                const modal = document.querySelector('#settingsModal');
                if (modal) {
                    modal.hidden = false;
                    this._syncSettingsUI();
                    modal.querySelector('#settingsClose')?.focus();
                }
            });
            btn._listenerAdded = true;
        }
    },

    _initSettingsModal() {
        const modal = document.querySelector('#settingsModal');
        if (!modal) return;
        // [FIX] Registrar los listeners del modal UNA sola vez (flag _settingsModalBuilt)
        if (this._settingsModalBuilt) return;
        this._settingsModalBuilt = true;

        // â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
        // VERIFICACIÃ“N DE MÃ“DULOS NUEVOS
        // â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
        console.group('ðŸ” [PlayerControls] VerificaciÃ³n de mÃ³dulos avanzados');
        
        // Verificar VideoEffects
        if (window.VideoEffects) {
            console.log('âœ… VideoEffects cargado correctamente');
            const effects = window.VideoEffects.getCurrentEffects();
            console.log('   â€¢ Efectos actuales:', effects);
            console.log('   â€¢ Presets disponibles:', window.VideoEffects.getAvailablePresets());
        } else {
            console.warn('âš ï¸ VideoEffects NO estÃ¡ cargado');
        }
        
        // Verificar AudioAdvanced
        if (window.AudioAdvanced) {
            console.log('âœ… AudioAdvanced cargado correctamente');
            const config = window.AudioAdvanced.getConfig();
            console.log('   â€¢ ConfiguraciÃ³n:', config);
        } else {
            console.warn('âš ï¸ AudioAdvanced NO estÃ¡ cargado');
        }
        
        // Verificar AIFeatures
        if (window.AIFeatures) {
            console.log('âœ… AIFeatures cargado correctamente');
            const status = window.AIFeatures.getStatus();
            console.log('   â€¢ Estado:', status);
        } else {
            console.warn('âš ï¸ AIFeatures NO estÃ¡ cargado');
        }
        
        // Verificar SubtitleSystem
        if (window.SubtitleSystem) {
            console.log('âœ… SubtitleSystem cargado correctamente');
            const stats = window.SubtitleSystem.getStats();
            console.log('   â€¢ EstadÃ­sticas:', stats);
        } else {
            console.warn('âš ï¸ SubtitleSystem NO estÃ¡ cargado');
        }
        
        console.groupEnd();

        // â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
        // NAVEGACIÃ“N ENTRE TABS
        // â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
        const tabs = modal.querySelectorAll('.settings-tab');
        const tabPanels = modal.querySelectorAll('.settings-tab-panel');

        tabs.forEach(tab => {
            tab.addEventListener('click', () => {
                // Remover active de todos
                tabs.forEach(t => {
                    t.classList.remove('active');
                    t.setAttribute('aria-selected', 'false');
                });
                tabPanels.forEach(p => p.classList.remove('active'));
                
                // Activar el clickeado
                tab.classList.add('active');
                tab.setAttribute('aria-selected', 'true');
                
                const targetId = tab.getAttribute('data-tab');
                const targetPanel = modal.querySelector(`#tab-${targetId}`);
                if (targetPanel) {
                    targetPanel.classList.add('active');
                }
                
                // Guardar tab activa
                localStorage.setItem('sz_settings_active_tab', targetId);
            });
        });

        // Restaurar tab activa guardada
        const activeTab = localStorage.getItem('sz_settings_active_tab') || 'video';
        const activeTabBtn = modal.querySelector(`[data-tab="${activeTab}"]`);
        if (activeTabBtn) activeTabBtn.click();

        // Cerrar modal
        const close = () => {
            modal.hidden = true;
            document.querySelector('#settingsBtn')?.focus();
        };
        
        modal.querySelector('#settingsClose')?.addEventListener('click', close);
        modal.querySelector('.modal-backdrop')?.addEventListener('click', close);

        // Tema
        const themeSelect = modal.querySelector('#s-theme');
        if (themeSelect) {
            themeSelect.addEventListener('change', (e) => {
                PlayerState.setTheme?.(e.target.value);
            });
        }

        // Color de acento
        const accentInput = modal.querySelector('#s-accent');
        if (accentInput) {
            accentInput.addEventListener('input', (e) => {
                const c = e.target.value;
                document.documentElement.style.setProperty('--accent', c);
                TrvzstConfig.accentColor = c;
                localStorage.setItem('sz_accent', c);
                // El evento 'storage' no se dispara en la misma pestaÃ±a: invalidar
                // la cachÃ© del acento del visualizador manualmente para que el
                // gradiente se actualice al momento.
                PlayerState._invalidateVisualizerAccent?.();
            });
        }

        // Idioma
        const localeSelect = modal.querySelector('#s-locale');
        if (localeSelect) {
            localeSelect.addEventListener('change', (e) => {
                const loc = e.target.value;
                window.setLocale?.(loc);
                Promise.resolve(window.reloadI18n?.(loc)).then(() => {
                    window.showTrvzstNotify?.(loc === 'en' ? 'ðŸŒ Language set to English' : 'ðŸŒ Idioma cambiado a espaÃ±ol', 'success');
                    this._syncSettingsUI();
                }).catch(() => window.showTrvzstNotify?.(loc === 'en' ? 'Could not load English' : 'No se pudo cargar el idioma', 'error'));
            });
        }

        // TamaÃ±o de subtÃ­tulos fullscreen
        const subSizeFs = modal.querySelector('#s-sub-size');
        const subSizeFsVal = modal.querySelector('#s-sub-size-val');
        if (subSizeFs && subSizeFsVal) {
            subSizeFs.addEventListener('input', (e) => {
                const val = parseFloat(e.target.value);
                subSizeFsVal.textContent = `${val}rem`;
                window.AdvancedSettings?.set('subtitleSizeFullscreen', val);
            });
        }

        // TamaÃ±o de subtÃ­tulos normal
        const subSizeReg = modal.querySelector('#s-sub-size-regular');
        const subSizeRegVal = modal.querySelector('#s-sub-size-regular-val');
        if (subSizeReg && subSizeRegVal) {
            subSizeReg.addEventListener('input', (e) => {
                const val = parseFloat(e.target.value);
                subSizeRegVal.textContent = `${val}rem`;
                window.AdvancedSettings?.set('subtitleSizeRegular', val);
            });
        }

        // Cargar subtÃ­tulos desde URL
        modal.querySelector('#s-sub-url-load')?.addEventListener('click', () => {
            const url = modal.querySelector('#s-sub-url')?.value?.trim();
            if (url) {
                this._loadExternalSubtitle(url);
                close();
            }
        });

        // Autoplay
        const autoplayCheck = modal.querySelector('#s-autoplay');
        if (autoplayCheck) {
            autoplayCheck.addEventListener('change', (e) => {
                TrvzstConfig.autoplay = e.target.checked;
                localStorage.setItem('sz_autoplay', e.target.checked ? '1' : '0');
            });
        }

        // Auto PiP
        const autoPipCheck = modal.querySelector('#s-autopip');
        if (autoPipCheck) {
            autoPipCheck.addEventListener('change', (e) => {
                TrvzstConfig.autoPiP = e.target.checked;
                localStorage.setItem('sz_autoPiP', e.target.checked ? '1' : '0');
            });
        }

        // Salto en segundos
        const skipSeconds = modal.querySelector('#s-skip-seconds');
        const skipSecondsVal = modal.querySelector('#s-skip-seconds-val');
        if (skipSeconds && skipSecondsVal) {
            skipSeconds.addEventListener('input', (e) => {
                const val = parseInt(e.target.value);
                skipSecondsVal.textContent = `${val}s`;
                TrvzstConfig.skipSeconds = val;
                localStorage.setItem('sz_skip_seconds', val);
            });
        }

        // Historial enabled
        const historyCheck = modal.querySelector('#s-history-enabled');
        if (historyCheck) {
            historyCheck.addEventListener('change', (e) => {
                TrvzstConfig.saveHistory = e.target.checked;
                localStorage.setItem('sz_save_history', e.target.checked ? '1' : '0');
            });
        }

        // Limpiar historial
        modal.querySelector('#s-history-clear')?.addEventListener('click', async () => {
            if (!confirm('Â¿Eliminar todo el historial?')) return;
            await PlayerStorage.clearHistory?.();
            window.showTrvzstNotify?.('ðŸ—‘ï¸ Historial eliminado', 'success');
            this._syncSettingsUI();
        });

        // Exportar configuraciÃ³n
        modal.querySelector('#s-export-config')?.addEventListener('click', () => {
            const config = {
                theme: document.documentElement.dataset.theme || window.PlayerState?.theme || 'dark',
                accent: getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(),
                autoplay: TrvzstConfig.autoplay,
                autoPiP: TrvzstConfig.autoPiP,
                skipSeconds: TrvzstConfig.skipSeconds,
                saveHistory: TrvzstConfig.saveHistory,
                subtitleSizeFs: window.AdvancedSettings?.get('subtitleSizeFullscreen') || 1.6,
                subtitleSizeReg: window.AdvancedSettings?.get('subtitleSizeRegular') || 1.0
            };
            const blob = new Blob([JSON.stringify(config, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = 'trvzst-config.json';
            document.body.appendChild(a);
            a.click();
            a.remove();
            URL.revokeObjectURL(url);
            window.showTrvzstNotify?.('ðŸ’¾ ConfiguraciÃ³n exportada', 'success');
        });

        // Importar configuraciÃ³n
        modal.querySelector('#s-import-config')?.addEventListener('click', () => {
            document.querySelector('#s-import-file')?.click();
        });
        const importFileInput = modal.querySelector('#s-import-file');
        if (importFileInput) {
            importFileInput.addEventListener('change', async (e) => {
                const file = e.target.files[0];
                if (!file) return;
                try {
                    const text = await file.text();
                    const config = JSON.parse(text);
                    
                    if (config.theme) PlayerState.setTheme?.(config.theme);
                    if (config.accent) {
                        document.documentElement.style.setProperty('--accent', config.accent);
                        TrvzstConfig.accentColor = config.accent;
                        localStorage.setItem('sz_accent', config.accent);
                    }
                    if (config.autoplay !== undefined) {
                        TrvzstConfig.autoplay = config.autoplay;
                        localStorage.setItem('sz_autoplay', config.autoplay ? '1' : '0');
                    }
                    if (config.autoPiP !== undefined) {
                        TrvzstConfig.autoPiP = config.autoPiP;
                        localStorage.setItem('sz_autoPiP', config.autoPiP ? '1' : '0');
                    }
                    if (config.skipSeconds) {
                        TrvzstConfig.skipSeconds = config.skipSeconds;
                        localStorage.setItem('sz_skip_seconds', config.skipSeconds);
                    }
                    if (config.saveHistory !== undefined) {
                        TrvzstConfig.saveHistory = config.saveHistory;
                        localStorage.setItem('sz_save_history', config.saveHistory ? '1' : '0');
                    }
                    if (config.subtitleSizeFs) window.AdvancedSettings?.set('subtitleSizeFullscreen', config.subtitleSizeFs);
                    if (config.subtitleSizeReg) window.AdvancedSettings?.set('subtitleSizeRegular', config.subtitleSizeReg);
                    
                    this._syncSettingsUI();
                    window.showTrvzstNotify?.('âœ… ConfiguraciÃ³n importada', 'success');
                } catch (e) {
                    window.showTrvzstNotify?.('âŒ Error al importar', 'error');
                    console.error('Error importing config:', e);
                }
                importFileInput.value = '';
            });
        }

        // Restablecer todo
        modal.querySelector('#s-reset-all')?.addEventListener('click', () => {
            if (!confirm('Â¿Restablecer toda la configuraciÃ³n? Esta acciÃ³n no se puede deshacer.')) return;
            
            // Restablecer tema
            PlayerState.setTheme?.('dark');
            
            // Restablecer acento
            document.documentElement.style.setProperty('--accent', '#d7a75a');
            localStorage.removeItem('sz_accent');
            
            // Restablecer configuraciones
            localStorage.removeItem('sz_autoplay');
            localStorage.removeItem('sz_autoPiP');
            localStorage.removeItem('sz_skip_seconds');
            localStorage.removeItem('sz_save_history');
            
            TrvzstConfig.autoplay = false;
            TrvzstConfig.autoPiP = false;
            TrvzstConfig.skipSeconds = 5;
            TrvzstConfig.saveHistory = true;
            
            window.AdvancedSettings?.set('subtitleSizeFullscreen', 1.6);
            window.AdvancedSettings?.set('subtitleSizeRegular', 1.0);
            
            this._syncSettingsUI();
            window.showTrvzstNotify?.('ðŸ”„ ConfiguraciÃ³n restablecida', 'info');
        });

        // â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
        // CONTROLES NUEVOS - TAB VIDEO
        // â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
        
        // Velocidad con botones Â±
        const speedSlider = modal.querySelector('#s-speed');
        const speedVal = modal.querySelector('#s-speed-val');
        const speedDown = modal.querySelector('#s-speed-down');
        const speedUp = modal.querySelector('#s-speed-up');
        
        if (speedSlider && speedVal) {
            speedSlider.addEventListener('input', (e) => {
                const val = parseFloat(e.target.value);
                speedVal.textContent = `${val.toFixed(2)}Ã—`;
                if (PlayerState.video) PlayerState.video.playbackRate = val;
            });
        }
        if (speedDown) {
            speedDown.addEventListener('click', () => {
                const current = parseFloat(speedSlider.value);
                const newVal = Math.max(0.25, current - 0.05);
                speedSlider.value = newVal;
                speedSlider.dispatchEvent(new Event('input'));
            });
        }
        if (speedUp) {
            speedUp.addEventListener('click', () => {
                const current = parseFloat(speedSlider.value);
                const newVal = Math.min(4, current + 0.05);
                speedSlider.value = newVal;
                speedSlider.dispatchEvent(new Event('input'));
            });
        }

        // Brillo
        const brightness = modal.querySelector('#s-brightness');
        const brightnessVal = modal.querySelector('#s-brightness-val');
        if (brightness && brightnessVal) {
            brightness.addEventListener('input', (e) => {
                const val = parseFloat(e.target.value);
                brightnessVal.textContent = `${Math.round(val * 100)}%`;
                if (PlayerState.video) {
                    PlayerState.video.style.filter = `brightness(${val})`;
                }
                localStorage.setItem('sz_brightness', val);
            });
        }

        // Visualizador
        const visualizer = modal.querySelector('#s-visualizer');
        if (visualizer) {
            visualizer.addEventListener('change', (e) => {
                const enabled = e.target.checked;
                // Formato normalizado: booleano como string ("true"/"false")
                localStorage.setItem('sz_visualizer', String(enabled));
                // Activar/desactivar visualizador
                if (window.AudioVisualizer) {
                    if (enabled) {
                        window.AudioVisualizer.start?.();
                    } else {
                        window.AudioVisualizer.stop?.();
                    }
                } else if (window.PlayerState) {
                    window.PlayerState.toggleVisualizer?.();
                }
            });
        }

        // â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
        // CONTROLES NUEVOS - TAB AUDIO
        // â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
        
        // Volumen
        const vol = modal.querySelector('#s-vol');
        const volVal = modal.querySelector('#s-vol-val');
        if (vol && volVal) {
            vol.addEventListener('input', (e) => {
                const val = parseInt(e.target.value);
                volVal.textContent = `${val}%`;
                if (PlayerState.video) {
                    PlayerState.video.volume = Math.min(val / 100, 1);
                }
            });
        }

        // Preset de ecualizador
        const eqPreset = modal.querySelector('#s-eq-preset');
        if (eqPreset) {
            eqPreset.addEventListener('change', (e) => {
                const preset = e.target.value;
                window.equalizerUnified?.applyPreset?.(preset);
                localStorage.setItem('sz_eq_preset', preset);
                // Actualizar valores de los sliders
                if (window.equalizerUnified) {
                    const settings = window.equalizerUnified.getSettings?.();
                    if (settings) {
                        const bassSlider = modal.querySelector('#s-bass');
                        const midSlider = modal.querySelector('#s-mid');
                        const trebleSlider = modal.querySelector('#s-treble');
                        if (bassSlider) {
                            bassSlider.value = settings.bass || 0;
                            bassSlider.dispatchEvent(new Event('input'));
                        }
                        if (midSlider) {
                            midSlider.value = settings.mid || 0;
                            midSlider.dispatchEvent(new Event('input'));
                        }
                        if (trebleSlider) {
                            trebleSlider.value = settings.treble || 0;
                            trebleSlider.dispatchEvent(new Event('input'));
                        }
                    }
                }
            });
        }

        // Graves, Medios, Agudos
        const bass = modal.querySelector('#s-bass');
        const bassVal = modal.querySelector('#s-bass-val');
        if (bass && bassVal) {
            bass.addEventListener('input', (e) => {
                const val = parseFloat(e.target.value);
                bassVal.textContent = `${val >= 0 ? '+' : ''}${val} dB`;
                window.equalizerUnified?.setBass?.(val);
            });
        }

        const mid = modal.querySelector('#s-mid');
        const midVal = modal.querySelector('#s-mid-val');
        if (mid && midVal) {
            mid.addEventListener('input', (e) => {
                const val = parseFloat(e.target.value);
                midVal.textContent = `${val >= 0 ? '+' : ''}${val} dB`;
                window.equalizerUnified?.setMid?.(val);
            });
        }

        const treble = modal.querySelector('#s-treble');
        const trebleVal = modal.querySelector('#s-treble-val');
        if (treble && trebleVal) {
            treble.addEventListener('input', (e) => {
                const val = parseFloat(e.target.value);
                trebleVal.textContent = `${val >= 0 ? '+' : ''}${val} dB`;
                window.equalizerUnified?.setTreble?.(val);
            });
        }

        // Pitch
        const pitch = modal.querySelector('#s-pitch');
        const pitchVal = modal.querySelector('#s-pitch-val');
        if (pitch && pitchVal) {
            pitch.addEventListener('input', (e) => {
                const val = parseFloat(e.target.value);
                pitchVal.textContent = `${val.toFixed(2)}Ã—`;
                // Implementar cambio de pitch si estÃ¡ disponible
                localStorage.setItem('sz_pitch', val);
            });
        }

        // Pitch sigue velocidad
        const pitchFollow = modal.querySelector('#s-pitch-follow-speed');
        if (pitchFollow) {
            pitchFollow.addEventListener('change', (e) => {
                const enabled = e.target.checked;
                localStorage.setItem('sz_pitch_follow_speed', enabled ? '1' : '0');
                if (PlayerState.video) {
                    PlayerState.video.preservesPitch = !enabled;
                }
            });
        }

        // Sleep Timer
        const sleepApply = modal.querySelector('#s-sleep-apply');
        const sleepClear = modal.querySelector('#s-sleep-clear');
        if (sleepApply) {
            sleepApply.addEventListener('click', () => {
                const input = modal.querySelector('#s-sleep-input')?.value;
                const unit = modal.querySelector('#s-sleep-unit')?.value;
                const minutes = unit === 'hours' ? input * 60 : input;
                
                // FIX: antes solo se guardaba en localStorage y se mostraba
                // "programado" sin llamar jamas a startSleepTimer() -- el video
                // nunca se pausaba de verdad pese a que la notificacion decia
                // lo contrario.
                PlayerState.startSleepTimer(Number(minutes));
                localStorage.setItem('sz_sleep_timer', minutes);
                window.showTrvzstNotify?.(`â° Apagado programado en ${input} ${unit === 'hours' ? 'horas' : 'minutos'}`, 'info');
            });
        }
        if (sleepClear) {
            sleepClear.addEventListener('click', () => {
                // FIX: idem -- solo borraba la clave de localStorage, el timer
                // real seguia corriendo en segundo plano y pausaba el video
                // igualmente pese al boton "Cancelar".
                PlayerState.clearSleepTimer();
                localStorage.removeItem('sz_sleep_timer');
                window.showTrvzstNotify?.('â° Sleep timer cancelado', 'info');
            });
        }

        // â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
        // CONTROLES NUEVOS - TAB SUBTÃTULOS
        // â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
        
        // Fuente de subtÃ­tulos
        const subFont = modal.querySelector('#s-subtitle-font');
        if (subFont) {
            subFont.addEventListener('change', (e) => {
                const font = e.target.value;
                window.AdvancedSettings?.set('subtitleFont', font);
                const overlay = document.querySelector('#subtitleOverlay');
                if (overlay) {
                    overlay.style.fontFamily = font === 'system' ? '' : font;
                }
            });
        }

        // Color y fondo de subtÃ­tulos
        const subColor = modal.querySelector('#s-sub-color');
        if (subColor) {
            subColor.addEventListener('input', (e) => {
                const color = e.target.value;
                const overlay = document.querySelector('#subtitleOverlay');
                if (overlay) overlay.style.color = color;
                localStorage.setItem('sz_sub_color', color);
            });
        }

        const subBg = modal.querySelector('#s-sub-bg');
        if (subBg) {
            subBg.addEventListener('input', (e) => {
                const bg = e.target.value;
                localStorage.setItem('sz_sub_bg', bg);
            });
        }

        // Opacidad de fondo
        const subOpacity = modal.querySelector('#s-sub-opacity');
        const subOpacityVal = modal.querySelector('#s-sub-opacity-val');
        if (subOpacity && subOpacityVal) {
            subOpacity.addEventListener('input', (e) => {
                const val = parseInt(e.target.value);
                subOpacityVal.textContent = `${val}%`;
                localStorage.setItem('sz_sub_opacity', val);
            });
        }

        // Offset de subtÃ­tulos
        const subBack = modal.querySelector('#s-sub-back');
        const subForward = modal.querySelector('#s-sub-forward');
        const subOffset = modal.querySelector('#s-sub-offset');
        let currentOffset = 0;
        
        if (subBack && subOffset) {
            subBack.addEventListener('click', () => {
                currentOffset -= 500;
                subOffset.textContent = `${currentOffset}ms`;
                localStorage.setItem('sz_sub_offset', currentOffset);
                // Aplicar offset
                window.PlayerControls?.applySubtitleOffset?.(currentOffset);
            });
        }
        if (subForward && subOffset) {
            subForward.addEventListener('click', () => {
                currentOffset += 500;
                subOffset.textContent = `${currentOffset}ms`;
                localStorage.setItem('sz_sub_offset', currentOffset);
                // Aplicar offset
                window.PlayerControls?.applySubtitleOffset?.(currentOffset);
            });
        }

        // â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
        // CONTROLES NUEVOS - TAB INTERFAZ
        // â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
        
        // Modo de rendimiento
        const perfMode = modal.querySelector('#s-perf-mode');
        if (perfMode) {
            perfMode.addEventListener('change', (e) => {
                const mode = e.target.value;
                window.AdvancedSettings?.set('performanceMode', mode);
                document.body.dataset.perfMode = mode;
            });
        }

        // Animaciones
        const animations = modal.querySelector('#s-animations');
        if (animations) {
            animations.addEventListener('change', (e) => {
                const enabled = e.target.checked;
                document.body.classList.toggle('no-animations', !enabled);
                // FIX: player-core.js solo lee 'sz_disable_animations' (arranque
                // + listener 'storage' entre pestañas) — escribir 'sz_animations'
                // aquí hacía que el ajuste se perdiera en cada recarga.
                localStorage.setItem('sz_disable_animations', enabled ? 'false' : 'true');
            });
        }

        // Sombras
        const shadows = modal.querySelector('#s-shadows');
        if (shadows) {
            shadows.addEventListener('change', (e) => {
                const enabled = e.target.checked;
                document.body.classList.toggle('no-shadows', !enabled);
                localStorage.setItem('sz_shadows', enabled ? '1' : '0');
            });
        }

        // Blur
        const blur = modal.querySelector('#s-blur');
        if (blur) {
            blur.addEventListener('change', (e) => {
                const enabled = e.target.checked;
                document.body.classList.toggle('no-blur', !enabled);
                localStorage.setItem('sz_blur', enabled ? '1' : '0');
            });
        }

        // Opacidad de fondos
        const bgOpacity = modal.querySelector('#s-bg-opacity');
        const bgOpacityVal = modal.querySelector('#s-bg-opacity-val');
        if (bgOpacity && bgOpacityVal) {
            bgOpacity.addEventListener('input', (e) => {
                const val = parseInt(e.target.value);
                bgOpacityVal.textContent = `${val}%`;
                document.documentElement.style.setProperty('--surface-opacity', val / 100);
                localStorage.setItem('sz_bg_opacity', val);
            });
        }

        // Ocultar marcadores
        const hideBookmarks = modal.querySelector('#s-hide-bookmarks');
        if (hideBookmarks) {
            hideBookmarks.addEventListener('change', (e) => {
                const hide = e.target.checked;
                localStorage.setItem('sz_hide_bookmarks', hide ? '1' : '0');
                document.body.classList.toggle('hide-bookmarks', hide);
            });
        }

        // Apilar notificaciones
        const notifyStacking = modal.querySelector('#s-notify-stacking');
        if (notifyStacking) {
            notifyStacking.addEventListener('change', (e) => {
                const stack = e.target.checked;
                localStorage.setItem('sz_notify_stacking', stack ? '1' : '0');
            });
        }

        // â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
        // CONTROLES NUEVOS - TAB DATOS
        // â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
        
        // Ver historial completo
        const historyBtn = modal.querySelector('#s-history-btn');
        if (historyBtn) {
            historyBtn.addEventListener('click', () => {
                // Abrir modal de historial
                PlayerControls._showHistoryModal?.();
            });
        }

        // Limpiar cachÃ© de miniaturas
        const clearThumbnails = modal.querySelector('#s-clear-thumbnails');
        if (clearThumbnails) {
            clearThumbnails.addEventListener('click', async () => {
                if (!confirm('Â¿Limpiar todas las miniaturas guardadas?')) return;
                try {
                    // Limpiar IndexedDB de miniaturas
                    const db = await indexedDB.databases?.();
                    if (db) {
                        for (const database of db) {
                            if (database.name?.includes('thumbnail') || database.name?.includes('cache')) {
                                indexedDB.deleteDatabase(database.name);
                            }
                        }
                    }
                    window.showTrvzstNotify?.('ðŸ—‘ï¸ Miniaturas eliminadas', 'success');
                } catch (e) {
                    console.error('Error clearing thumbnails:', e);
                    window.showTrvzstNotify?.('âŒ Error al limpiar', 'error');
                }
            });
        }

        // Borrar todos los datos
        const clearData = modal.querySelector('#s-clear-data');
        if (clearData) {
            clearData.addEventListener('click', () => {
                if (!confirm('âš ï¸ Â¿BORRAR TODOS LOS DATOS? Esta acciÃ³n no se puede deshacer.\n\n- Historial\n- ConfiguraciÃ³n\n- Marcadores\n- Progreso\n- CachÃ©')) return;
                if (!confirm('Â¿EstÃ¡s completamente seguro? Se perderÃ¡ TODO.')) return;
                
                // Limpiar localStorage
                const keysToKeep = ['sz_theme']; // Mantener tema
                const allKeys = Object.keys(localStorage);
                allKeys.forEach(key => {
                    if (key.startsWith('sz_') && !keysToKeep.includes(key)) {
                        localStorage.removeItem(key);
                    }
                });
                
                // Limpiar IndexedDB
                indexedDB.databases?.().then(dbs => {
                    dbs.forEach(db => {
                        if (db.name?.startsWith('sz_') || db.name?.startsWith('trvzst_')) {
                            indexedDB.deleteDatabase(db.name);
                        }
                    });
                });
                
                window.showTrvzstNotify?.('ðŸ—‘ï¸ Todos los datos eliminados', 'info');
                setTimeout(() => location.reload(), 2000);
            });
        }

        // â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
        // CONTROLES NUEVOS - TAB TECLAS
        // â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
        
        // PersonalizaciÃ³n de atajos (TAB TECLAS â†’ sz_keybinds + _customKeybinds, acciones reales)
        const kbMap = { playpause: 'play', seekback: 'seek_back', seekforward: 'seek_fwd', volup: 'vol_up', voldown: 'vol_down' };
        const kbDefaults = { play: 'Espacio', seek_back: 'â†', seek_fwd: 'â†’', vol_up: 'â†‘', vol_down: 'â†“' };
        const kbInputs = modal.querySelectorAll('.kb-input');
        const syncKbInputs = () => {
            kbInputs.forEach(input => {
                const action = kbMap[input.dataset.action];
                if (!action) return;
                input.value = this._customKeybinds[action] || kbDefaults[action] || '';
            });
        };
        kbInputs.forEach(input => {
            input.addEventListener('click', () => {
                if (input.dataset.capturing) return;
                input.dataset.capturing = '1';
                input.value = 'Presiona una tecla...';
                input.style.background = 'var(--accent-soft)';
                const handleKey = (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const action = kbMap[input.dataset.action];
                    if (action) this.saveCustomKeybind(action, this._normalizeKey(e.key));
                    document.removeEventListener('keydown', handleKey);
                    input.dataset.capturing = '';
                    input.style.background = '';
                    syncKbInputs();
                };
                document.addEventListener('keydown', handleKey);
            });
        });

        // Restablecer atajos
        const resetKeybinds = modal.querySelector('#s-reset-keybinds');
        if (resetKeybinds) {
            resetKeybinds.addEventListener('click', () => {
                if (!confirm('Â¿Restablecer todos los atajos a valores predeterminados?')) return;
                this.resetCustomKeybinds();
                syncKbInputs();
            });
        }
        syncKbInputs();

        // CONTROLES NUEVOS - TAB DISEÃ‘O
        // â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
        
        // Modo de diseÃ±o
        const layoutMode = modal.querySelector('#s-layout-mode');
        const layoutWarning = modal.querySelector('#layout-warning');
        if (layoutMode) {
            layoutMode.addEventListener('change', (e) => {
                const mode = e.target.value;
                localStorage.setItem('sz_layout_mode', mode);
                
                // Mostrar advertencia si no es auto
                if (layoutWarning) {
                    layoutWarning.style.display = mode === 'auto' ? 'none' : 'block';
                }
                
                // Aplicar clases segÃºn modo
                document.body.classList.remove('layout-mobile', 'layout-tablet', 'layout-desktop', 'layout-tv');
                if (mode !== 'auto') {
                    document.body.classList.add(`layout-${mode}`);
                }
            });
        }

        // OrientaciÃ³n
        const orientation = modal.querySelector('#s-orientation');
        if (orientation) {
            orientation.addEventListener('change', (e) => {
                const orient = e.target.value;
                localStorage.setItem('sz_orientation', orient);
                
                if (orient !== 'auto' && screen.orientation) {
                    screen.orientation.lock?.(orient).catch(() => {
                        window.showTrvzstNotify?.('âš ï¸ No se pudo forzar orientaciÃ³n', 'warning');
                    });
                }
            });
        }

        // TamaÃ±o de controles
        const controlSize = modal.querySelector('#s-control-size');
        const controlSizeVal = modal.querySelector('#s-control-size-val');
        if (controlSize && controlSizeVal) {
            controlSize.addEventListener('input', (e) => {
                const val = parseFloat(e.target.value);
                controlSizeVal.textContent = `${val.toFixed(1)}Ã—`;
                document.documentElement.style.setProperty('--control-scale', val);
                localStorage.setItem('sz_control_size', val);
            });
        }

        // â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
        // ðŸ†• INTEGRACIÃ“N CON MÃ“DULOS NUEVOS
        // â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
        
        // Verificar que los mÃ³dulos estÃ©n cargados
        if (window.VideoEffects) {
            console.log('âœ… VideoEffects conectado al modal');
            
            // Los controles de VideoEffects se conectarÃ¡n cuando se cree la pestaÃ±a
            // Por ahora, aseguramos que el mÃ³dulo estÃ© disponible
        }
        
        if (window.AudioAdvanced) {
            console.log('âœ… AudioAdvanced conectado al modal');
            
            // Sincronizar preset EQ con AudioAdvanced si existe
            if (eqPreset) {
                eqPreset.addEventListener('change', (e) => {
                    const preset = e.target.value;
                    // Usar AudioAdvanced si estÃ¡ disponible, sino usar equalizer bÃ¡sico
                    if (window.AudioAdvanced.setEQPreset) {
                        window.AudioAdvanced.setEQPreset(preset);
                    } else {
                        window.equalizer?.applyPreset?.(preset);
                    }
                });
            }
        }
        
        if (window.AIFeatures) {
            console.log('âœ… AIFeatures conectado al modal');
            
            // Los controles de IA se conectarÃ¡n en una pestaÃ±a futura
            // Por ahora, el mÃ³dulo estÃ¡ disponible para uso programÃ¡tico
        }

        // Sincronizar UI con valores guardados
        this._syncSettingsUI();
    },

    _syncSettingsUI() {
        const modal = document.querySelector('#settingsModal');
        if (!modal) return;

        // FIX: _updateSleepStatus() estaba completamente implementada pero
        // nunca se llamaba desde ningún sitio del ecosistema.
        this._updateSleepStatus(modal);
        if (!modal.hidden && !this._sleepStatusInterval) {
            this._sleepStatusInterval = setInterval(() => {
                if (modal.hidden) {
                    clearInterval(this._sleepStatusInterval);
                    this._sleepStatusInterval = null;
                    return;
                }
                this._updateSleepStatus(modal);
            }, 1000);
        }
        
        // â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
        // TAB VIDEO
        // â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
        
        // Velocidad
        const speed = modal.querySelector('#s-speed');
        const speedVal = modal.querySelector('#s-speed-val');
        if (speed && speedVal && PlayerState.video) {
            const val = PlayerState.video.playbackRate || 1;
            speed.value = val;
            speedVal.textContent = `${val.toFixed(2)}Ã—`;
        }

        // Brillo
        const brightness = modal.querySelector('#s-brightness');
        const brightnessVal = modal.querySelector('#s-brightness-val');
        if (brightness && brightnessVal) {
            const val = parseFloat(localStorage.getItem('sz_brightness')) || 1;
            brightness.value = val;
            brightnessVal.textContent = `${Math.round(val * 100)}%`;
        }

        // Visualizador â€” leer estado normalizado (TrvzstConfig ya lo parsea)
        const visualizer = modal.querySelector('#s-visualizer');
        if (visualizer) {
            visualizer.checked = typeof TrvzstConfig !== 'undefined' ? TrvzstConfig.visualizerEnabled : true;
        }
        
        // Autoplay
        const autoplayCheck = modal.querySelector('#s-autoplay');
        if (autoplayCheck) {
            autoplayCheck.checked = TrvzstConfig.autoplay || false;
        }
        
        // Auto PiP
        const autoPipCheck = modal.querySelector('#s-autopip');
        if (autoPipCheck) {
            autoPipCheck.checked = TrvzstConfig.autoPiP || false;
        }
        
        // Salto en segundos
        const skipSeconds = modal.querySelector('#s-skip-seconds');
        const skipSecondsVal = modal.querySelector('#s-skip-seconds-val');
        if (skipSeconds && skipSecondsVal) {
            const val = TrvzstConfig.skipSeconds || 5;
            skipSeconds.value = val;
            skipSecondsVal.textContent = `${val}s`;
        }

        // â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
        // TAB AUDIO
        // â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
        
        // Volumen
        const vol = modal.querySelector('#s-vol');
        const volVal = modal.querySelector('#s-vol-val');
        if (vol && volVal && PlayerState.video) {
            const val = Math.round((PlayerState.video.volume || 1) * 100);
            vol.value = val;
            volVal.textContent = `${val}%`;
        }

        // Preset de ecualizador
        const eqPreset = modal.querySelector('#s-eq-preset');
        if (eqPreset) {
            eqPreset.value = localStorage.getItem('sz_eq_preset') || 'flat';
        }

        // Graves, Medios, Agudos
        if (window.equalizer) {
            const settings = window.equalizer.getSettings?.();
            if (settings) {
                const bass = modal.querySelector('#s-bass');
                const bassVal = modal.querySelector('#s-bass-val');
                if (bass && bassVal) {
                    bass.value = settings.bass || 0;
                    bassVal.textContent = `${settings.bass >= 0 ? '+' : ''}${settings.bass} dB`;
                }

                const mid = modal.querySelector('#s-mid');
                const midVal = modal.querySelector('#s-mid-val');
                if (mid && midVal) {
                    mid.value = settings.mid || 0;
                    midVal.textContent = `${settings.mid >= 0 ? '+' : ''}${settings.mid} dB`;
                }

                const treble = modal.querySelector('#s-treble');
                const trebleVal = modal.querySelector('#s-treble-val');
                if (treble && trebleVal) {
                    treble.value = settings.treble || 0;
                    trebleVal.textContent = `${settings.treble >= 0 ? '+' : ''}${settings.treble} dB`;
                }
            }
        }

        // Pitch
        const pitch = modal.querySelector('#s-pitch');
        const pitchVal = modal.querySelector('#s-pitch-val');
        if (pitch && pitchVal) {
            const val = parseFloat(localStorage.getItem('sz_pitch')) || 1;
            pitch.value = val;
            pitchVal.textContent = `${val.toFixed(2)}Ã—`;
        }

        // Pitch sigue velocidad
        const pitchFollow = modal.querySelector('#s-pitch-follow-speed');
        if (pitchFollow) {
            pitchFollow.checked = localStorage.getItem('sz_pitch_follow_speed') === '1';
        }

        // â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
        // TAB SUBTÃTULOS
        // â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
        
        // TamaÃ±os de subtÃ­tulos
        const subSizeFs = modal.querySelector('#s-sub-size');
        const subSizeFsVal = modal.querySelector('#s-sub-size-val');
        if (subSizeFs && subSizeFsVal) {
            const val = window.AdvancedSettings?.get('subtitleSizeFullscreen') || 1.6;
            subSizeFs.value = val;
            subSizeFsVal.textContent = `${val}rem`;
        }
        
        const subSizeReg = modal.querySelector('#s-sub-size-regular');
        const subSizeRegVal = modal.querySelector('#s-sub-size-regular-val');
        if (subSizeReg && subSizeRegVal) {
            const val = window.AdvancedSettings?.get('subtitleSizeRegular') || 1.0;
            subSizeReg.value = val;
            subSizeRegVal.textContent = `${val}rem`;
        }

        // Fuente
        const subFont = modal.querySelector('#s-subtitle-font');
        if (subFont) {
            subFont.value = window.AdvancedSettings?.get('subtitleFont') || 'system';
        }

        // Color y fondo
        const subColor = modal.querySelector('#s-sub-color');
        if (subColor) {
            subColor.value = localStorage.getItem('sz_sub_color') || '#ffffff';
        }

        const subBg = modal.querySelector('#s-sub-bg');
        if (subBg) {
            subBg.value = localStorage.getItem('sz_sub_bg') || '#000000';
        }

        // Opacidad
        const subOpacity = modal.querySelector('#s-sub-opacity');
        const subOpacityVal = modal.querySelector('#s-sub-opacity-val');
        if (subOpacity && subOpacityVal) {
            const val = parseInt(localStorage.getItem('sz_sub_opacity')) || 80;
            subOpacity.value = val;
            subOpacityVal.textContent = `${val}%`;
        }

        // Offset
        const subOffset = modal.querySelector('#s-sub-offset');
        if (subOffset) {
            const val = parseInt(localStorage.getItem('sz_sub_offset')) || 0;
            subOffset.textContent = `${val}ms`;
        }

        // Karaoke toggle
        const karaokeToggle = modal.querySelector('#s-karaoke-enabled');
        if (karaokeToggle) {
            karaokeToggle.checked = window.PlayerState?.isKaraokeEnabled?.() !== false;
            
            karaokeToggle.addEventListener('change', (e) => {
                const enabled = e.target.checked;
                window.PlayerState?.enableKaraoke?.(enabled);
                window.showTrvzstNotify?.(enabled ? 'ðŸŽ¤ Karaoke activado' : 'ðŸŽ¤ Karaoke desactivado', 'info');
                
                // Sincronizar con botÃ³n de la barra de controles
                window._updateKaraokeButtonState?.();
            });
        }

        // â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
        // TAB INTERFAZ
        // â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
        
        // Tema
        const themeSelect = modal.querySelector('#s-theme');
        if (themeSelect) {
            themeSelect.value = document.body.dataset.theme || 'dark';
        }
        
        // Color de acento
        const accentInput = modal.querySelector('#s-accent');
        if (accentInput) {
            const currentAccent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
            accentInput.value = currentAccent || '#d7a75a';
        }

        // Idioma
        const localeSelect = modal.querySelector('#s-locale');
        if (localeSelect) {
            localeSelect.value = localStorage.getItem('sz_locale') || 'es';
        }

        // Modo de rendimiento
        const perfMode = modal.querySelector('#s-perf-mode');
        if (perfMode) {
            perfMode.value = window.AdvancedSettings?.get('performanceMode') || 'high';
        }

        // Animaciones, sombras, blur
        const animations = modal.querySelector('#s-animations');
        if (animations) {
            animations.checked = localStorage.getItem('sz_disable_animations') !== 'true';
        }

        const shadows = modal.querySelector('#s-shadows');
        if (shadows) {
            shadows.checked = localStorage.getItem('sz_shadows') !== '0';
        }

        const blur = modal.querySelector('#s-blur');
        if (blur) {
            blur.checked = localStorage.getItem('sz_blur') !== '0';
        }

        // Opacidad de fondos
        const bgOpacity = modal.querySelector('#s-bg-opacity');
        const bgOpacityVal = modal.querySelector('#s-bg-opacity-val');
        if (bgOpacity && bgOpacityVal) {
            const val = parseInt(localStorage.getItem('sz_bg_opacity')) || 72;
            bgOpacity.value = val;
            bgOpacityVal.textContent = `${val}%`;
        }

        // Ocultar marcadores
        const hideBookmarks = modal.querySelector('#s-hide-bookmarks');
        if (hideBookmarks) {
            hideBookmarks.checked = localStorage.getItem('sz_hide_bookmarks') === '1';
        }

        // Apilar notificaciones
        const notifyStacking = modal.querySelector('#s-notify-stacking');
        if (notifyStacking) {
            notifyStacking.checked = localStorage.getItem('sz_notify_stacking') !== '0';
        }

        // â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
        // TAB DATOS
        // â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
        
        // Historial
        const historyCheck = modal.querySelector('#s-history-enabled');
        if (historyCheck) {
            historyCheck.checked = TrvzstConfig.saveHistory !== false;
        }
        
        // Actualizar preview del historial
        PlayerStorage.getHistory?.().then(history => {
            const preview = modal.querySelector('#s-history-preview');
            if (!preview) return;
            const count = (history || []).length;
            preview.textContent = `${count} video${count !== 1 ? 's' : ''}`;
        });

        // â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
        // TAB DISEÃ‘O
        // â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
        
        // Modo de diseÃ±o
        const layoutMode = modal.querySelector('#s-layout-mode');
        if (layoutMode) {
            layoutMode.value = localStorage.getItem('sz_layout_mode') || 'auto';
        }

        // Dispositivo detectado
        const deviceDetected = modal.querySelector('#s-device-detected');
        if (deviceDetected) {
            const platform = document.body.classList.contains('os-ios') ? 'iOS' :
                           document.body.classList.contains('os-android') ? 'Android' :
                           document.body.classList.contains('os-windows') ? 'Windows' :
                           document.body.classList.contains('tv-google') ? 'TV' : 'Escritorio';
            deviceDetected.textContent = platform;
        }

        // OrientaciÃ³n
        const orientation = modal.querySelector('#s-orientation');
        if (orientation) {
            orientation.value = localStorage.getItem('sz_orientation') || 'auto';
        }

        // TamaÃ±o de controles
        const controlSize = modal.querySelector('#s-control-size');
        const controlSizeVal = modal.querySelector('#s-control-size-val');
        if (controlSize && controlSizeVal) {
            const val = parseFloat(localStorage.getItem('sz_control_size')) || 1;
            controlSize.value = val;
            controlSizeVal.textContent = `${val.toFixed(1)}Ã—`;
        }

        // â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
        // ðŸ†• SINCRONIZACIÃ“N CON MÃ“DULOS NUEVOS
        // â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
        
        // VideoEffects - Sincronizar efectos actuales
        if (window.VideoEffects) {
            try {
                const effects = window.VideoEffects.getCurrentEffects();
                if (effects) {
                    console.log('ðŸ“Š [Sync] VideoEffects:', {
                        filter: effects.filter,
                        saturation: effects.saturation,
                        contrast: effects.contrast,
                        brightness: effects.brightness,
                        rotation: effects.rotation,
                        mirrorH: effects.mirrorH,
                        mirrorV: effects.mirrorV
                    });
                }
            } catch (e) {
                console.warn('âš ï¸ Error al sincronizar VideoEffects:', e);
            }
        }
        
        // AudioAdvanced - Sincronizar configuraciÃ³n de audio
        if (window.AudioAdvanced) {
            try {
                const audioConfig = window.AudioAdvanced.getConfig();
                if (audioConfig) {
                    console.log('ðŸ“Š [Sync] AudioAdvanced:', {
                        eqBands: audioConfig.eqBands,
                        compressor: audioConfig.compressor,
                        reverb: audioConfig.reverb.enabled,
                        delay: audioConfig.delay.enabled,
                        surround: audioConfig.surround
                    });
                    
                    // Sincronizar preset de EQ si existe el control
                    const eqPresetSelect = modal.querySelector('#s-eq-preset');
                    if (eqPresetSelect) {
                        // El preset se manejarÃ¡ con AudioAdvanced.setEQPreset()
                        console.log('   â€¢ EQ preset control encontrado');
                    }
                }
            } catch (e) {
                console.warn('âš ï¸ Error al sincronizar AudioAdvanced:', e);
            }
        }
        
        // AIFeatures - Sincronizar estado de IA
        if (window.AIFeatures) {
            try {
                const aiStatus = window.AIFeatures.getStatus();
                if (aiStatus) {
                    console.log('ðŸ“Š [Sync] AIFeatures:', {
                        sceneDetection: aiStatus.sceneDetection,
                        autoSubtitles: aiStatus.autoSubtitles,
                        silenceDetection: aiStatus.silenceDetection,
                        smartBookmarks: aiStatus.smartBookmarks,
                        scenesDetected: aiStatus.scenesDetected,
                        transcriptLines: aiStatus.transcriptLines,
                        silencesDetected: aiStatus.silencesDetected
                    });
                }
            } catch (e) {
                console.warn('âš ï¸ Error al sincronizar AIFeatures:', e);
            }
        }
        
        // SubtitleSystem - Verificar estado
        if (window.SubtitleSystem) {
            try {
                const subtitleStats = window.SubtitleSystem.getStats();
                if (subtitleStats) {
                    console.log('ðŸ“Š [Sync] SubtitleSystem:', {
                        initialized: subtitleStats.initialized,
                        nuclearActive: subtitleStats.nuclearActive,
                        lastPosition: subtitleStats.lastPosition,
                        uptime: `${subtitleStats.uptime}s`
                    });
                }
            } catch (e) {
                console.warn('âš ï¸ Error al verificar SubtitleSystem:', e);
            }
        }
        
        console.log('âœ… [Sync] SincronizaciÃ³n de UI completada');
    },

    _bindSlider(modal, id, valId, format, onChange) {
        const slider = modal.querySelector(`#${id}`);
        const valEl  = modal.querySelector(`#${valId}`);
        if (!slider) return;
        slider.addEventListener('input', () => {
            const v = parseFloat(slider.value);
            if (valEl) valEl.textContent = format(v);
            onChange(v);
        });
    },

    _updateSleepStatus(modal) {
        const remaining = PlayerState.getSleepRemainingSeconds?.() || 0;
        const statusEl = modal?.querySelector('#sleep-timer-status');
        const remEl = modal?.querySelector('#sleep-timer-remaining');
        if (statusEl) {
            if (remaining > 0) {
                statusEl.style.display = '';
                const mins = Math.floor(remaining / 60);
                const secs = Math.floor(remaining % 60);
                if (remEl) remEl.textContent = `${mins}:${String(secs).padStart(2, '0')}`;
            } else {
                statusEl.style.display = 'none';
            }
        }
    },

    _applyLightMode() {
        document.body.classList.toggle('light-mode', this._lightMode);
        const visualizer = document.querySelector('#visualizerCanvas');
        if (visualizer) visualizer.style.opacity = this._lightMode ? '0' : (TrvzstConfig.visualizerEnabled ? '0.4' : '0');
        const gradients = document.querySelectorAll('.player-gradient-top, .player-gradient-bottom');
        gradients.forEach(el => el.style.opacity = this._lightMode ? '0.2' : '1');
        if (this._lightMode && TrvzstConfig.visualizerEnabled) {
            PlayerState.toggleVisualizer?.();
        }
    },

    // â”€â”€ Export / Import â”€â”€
    async _exportConfig() {
        const prefs = await PlayerStorage.loadAll();
        const blob = new Blob([JSON.stringify({
            version: 10,
            exported: new Date().toISOString(),
            volume: prefs.volume, speed: prefs.speed, theme: prefs.theme,
            loop: prefs.loop, pitch: prefs.pitch,
            accentColor: TrvzstConfig.accentColor,
            // [SYNC 5.1] sz_forced_layout â†’ sz_forced_layout
            layoutMode: localStorage.getItem('sz_forced_layout') || 'auto',
            lightMode: this._lightMode,
            // [SYNC 5.1] sz_sub_* â†’ sz_sub_*
            subtitleSize: localStorage.getItem('sz_sub_size'),
            subtitleColor: localStorage.getItem('sz_sub_color'),
            subtitleBg: localStorage.getItem('sz_sub_bg'),
            subtitleOpacity: localStorage.getItem('sz_sub_opacity'),
            keybinds: this._customKeybinds,
            // [SYNC 5.1] sz_eq_* â†’ sz_eq_*
            eqBass: parseFloat(localStorage.getItem('sz_eq_bass')) || 0,
            eqMid: parseFloat(localStorage.getItem('sz_eq_mid')) || 0,
            eqTreble: parseFloat(localStorage.getItem('sz_eq_treble')) || 0,
            bookmarks: prefs.bookmarks,
            favorites: prefs.favorites,
            // [SYNC 5.1] sz_custom_theme â†’ sz_custom_theme
            customTheme: this._safeParse(localStorage.getItem('sz_custom_theme'), {}),
            // [SYNC 5.1] sz_hide_bookmarks â†’ sz_hide_bookmarks
            hideBookmarks: localStorage.getItem('sz_hide_bookmarks') === 'true',
            notifyStacking: this._notifyStacking,
        }, null, 2)], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `trvzst-config-${Date.now()}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(a.href);
        window.showTrvzstNotify?.('ðŸ“¦ ConfiguraciÃ³n exportada', 'success');
    },

    async _importConfig(file) {
        if (!file) return;
        try {
            const text = await file.text();
            const data = JSON.parse(text);
            if (data.volume !== undefined) { PlayerStorage.set(PlayerStorage.KEYS.volume, data.volume); PlayerState.setVolume(data.volume); }
            if (data.speed !== undefined) { PlayerStorage.set(PlayerStorage.KEYS.speed, data.speed); PlayerState.setSpeed(data.speed); }
            if (data.theme) PlayerState.setTheme?.(data.theme);
            if (data.accentColor) { document.documentElement.style.setProperty('--accent', data.accentColor); TrvzstConfig.accentColor = data.accentColor; localStorage.setItem('sz_accent', data.accentColor); }
            if (data.bookmarks) await PlayerStorage.setJSON(PlayerStorage.KEYS.bookmarks, data.bookmarks);
            if (data.favorites) await PlayerStorage.setJSON(PlayerStorage.KEYS.favorites, data.favorites);
            // [SYNC 5.1] sz_sub_* â†’ sz_sub_*
            if (data.subtitleSize) localStorage.setItem('sz_sub_size', data.subtitleSize);
            if (data.subtitleColor) localStorage.setItem('sz_sub_color', data.subtitleColor);
            if (data.subtitleBg) localStorage.setItem('sz_sub_bg', data.subtitleBg);
            if (data.subtitleOpacity) localStorage.setItem('sz_sub_opacity', data.subtitleOpacity);
            if (data.pitch !== undefined) { PlayerStorage.set(PlayerStorage.KEYS.pitch, data.pitch); PlayerState.setPitch?.(data.pitch); }
            if (data.lightMode !== undefined) { this._lightMode = data.lightMode; this._applyLightMode(); }
            // [SYNC 5.1] sz_eq_* â†’ sz_eq_*
            if (typeof data.eqBass === 'number') { localStorage.setItem('sz_eq_bass', data.eqBass); window.PlayerFeatures?.setBass?.(data.eqBass); }
            if (typeof data.eqMid === 'number') { localStorage.setItem('sz_eq_mid', data.eqMid); window.PlayerFeatures?.setMid?.(data.eqMid); }
            if (typeof data.eqTreble === 'number') { localStorage.setItem('sz_eq_treble', data.eqTreble); window.PlayerFeatures?.setTreble?.(data.eqTreble); }
            // [SYNC 5.1] sz_keybinds â†’ sz_keybinds
            if (data.keybinds) { this._customKeybinds = data.keybinds; localStorage.setItem('sz_keybinds', JSON.stringify(data.keybinds)); }
            // [SYNC 5.1] sz_forced_layout â†’ sz_forced_layout
            if (data.layoutMode) { localStorage.setItem('sz_forced_layout', data.layoutMode); window.applyDeviceLayout?.(); }
            // [SYNC 5.1] sz_custom_theme â†’ sz_custom_theme
            if (data.customTheme) { localStorage.setItem('sz_custom_theme', JSON.stringify(data.customTheme)); }
            // [SYNC 5.1] sz_hide_bookmarks â†’ sz_hide_bookmarks
            if (data.hideBookmarks !== undefined) { localStorage.setItem('sz_hide_bookmarks', data.hideBookmarks); }
            // [SYNC 5.1] sz_notify_stacking â†’ sz_notify_stacking
            if (data.notifyStacking !== undefined) { this._notifyStacking = data.notifyStacking; localStorage.setItem('sz_notify_stacking', data.notifyStacking); }
            this._syncSettingsUI();
            window.showTrvzstNotify?.('âœ… ConfiguraciÃ³n importada', 'success');
        } catch (e) {
            window.showTrvzstNotify?.('Error al importar el archivo', 'error');
            TrvzstLogger?.error('Import error:', e);
        }
    },

    // â”€â”€ History â”€â”€
    _initHistoryModal() {
        if (document.querySelector('#historyModal')) return;
        const modal = document.createElement('div');
        modal.id = 'historyModal'; modal.className = 'modal'; modal.hidden = true;
        modal.setAttribute('role', 'dialog'); modal.setAttribute('aria-modal', 'true');
        modal.setAttribute('aria-labelledby', 'historyModalTitle');
        modal.innerHTML = `
<div class="modal-backdrop"></div>
<div class="modal-panel" style="max-width:440px;max-height:82vh;display:flex;flex-direction:column">
  <div class="modal-header">
    <h3 id="historyModalTitle"><span class="material-icons">history</span> ${__('history')}</h3>
    <button class="modal-close" id="historyClose" aria-label="Cerrar"><span class="material-icons">close</span></button>
  </div>
  <div style="padding:.4rem .75rem;border-bottom:1px solid var(--border);display:flex;align-items:center;gap:.5rem">
    <span class="material-icons" style="font-size:1rem;color:var(--text-dim)">search</span>
    <input id="historySearch" type="text" placeholder="${__('search_history')}" aria-label="${__('search')}"
      style="flex:1;background:none;border:none;outline:none;font-family:var(--font);font-size:.82rem;color:var(--text);padding:4px 0">
    <button id="historyClearAll" style="background:none;border:none;color:#ef4444;font-size:.7rem;cursor:pointer;font-family:var(--font);padding:2px 6px;border-radius:4px;border:1px solid #ef4444">${__('clear_all')}</button>
  </div>
  <div id="historyList" style="overflow-y:auto;flex:1;padding:.5rem .75rem;display:flex;flex-direction:column;gap:.35rem"></div>
  <div id="historyEmpty" style="display:none;text-align:center;padding:2.5rem 1rem;color:var(--text-dim);font-size:.84rem">
    <span class="material-icons" style="font-size:2.5rem;display:block;margin-bottom:.5rem;opacity:.3">history</span>
    ${__('no_history')}
  </div>
</div>`;
        document.body.appendChild(modal);
        const close = () => { modal.hidden = true; };
        modal.querySelector('#historyClose').addEventListener('click', close);
        modal.querySelector('.modal-backdrop').addEventListener('click', close);
        modal.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
        modal.querySelector('#historyClearAll').addEventListener('click', async () => {
            // Fix: doble clic en lugar de confirm() bloqueante
            const btn = modal.querySelector('#historyClearAll');
            if (btn._clearPending) {
                clearTimeout(btn._clearPending);
                btn._clearPending = null;
                btn.textContent = __('clear_all');
                btn.style.opacity = '';
                await PlayerStorage.clearHistory?.();
                this._renderHistoryItems([], modal);
                window.showTrvzstNotify?.('Historial borrado', 'info');
            } else {
                btn.textContent = 'âš  ' + __('clear_all') + ' (confirmar)';
                btn.style.opacity = '0.7';
                btn._clearPending = setTimeout(() => {
                    btn._clearPending = null;
                    btn.textContent = __('clear_all');
                    btn.style.opacity = '';
                }, 3000);
            }
        });
        let _searchTimer;
        modal.querySelector('#historySearch').addEventListener('input', e => {
            clearTimeout(_searchTimer);
            _searchTimer = setTimeout(async () => {
                const q = e.target.value.trim().toLowerCase();
                const all = await PlayerStorage.getHistory?.() || [];
                const filtered = q ? all.filter(h => (h.title || '').toLowerCase().includes(q)) : all;
                this._renderHistoryItems(filtered, modal);
            }, 200);
        });
    },

    _sanitizeHTML(str) {
        return String(str || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
    },

    _sanitizeSubtitleHTML(html) {
        // [SEC Ronda 6] Los cues de subtÃ­tulos pueden traer HTML (VTT/ASS/SRT),
        // pero _parseVTTCueText solo limpia por regex. AquÃ­ se re-parsea con
        // DOMParser y se permite solo etiquetas whitelist SIN atributos (salvo
        // class/style de color inocuos), impidiendo inyecciÃ³n (onerror, href...).
        if (!html || String(html).indexOf('<') === -1) return String(html == null ? '' : html);
        const escapeTxt = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
        if (typeof DOMParser === 'undefined') return escapeTxt(html);
        try {
            const doc = new DOMParser().parseFromString(String(html), 'text/html');
            const allowed = { b: 1, i: 1, u: 1, s: 1, ruby: 1, rt: 1, c: 1, span: 1 };
            const walk = (node) => {
                let out = '';
                const kids = node.childNodes || [];
                for (let i = 0; i < kids.length; i++) {
                    const ch = kids[i];
                    if (ch.nodeType === 3) { out += escapeTxt(ch.nodeValue); continue; }
                    if (ch.nodeType !== 1) continue;
                    if (ch.tagName && ch.tagName.toLowerCase() === 'br') { out += '<br>'; continue; }
                    const tag = (ch.tagName || '').toLowerCase().replace(/\..*$/, '');
                    if (!allowed[tag]) { out += walk(ch); continue; }
                    let attrs = '';
                    const cls = (ch.getAttribute('class') || '').trim();
                    const style = (ch.getAttribute('style') || '').trim();
                    if (cls && /^[a-zA-Z][a-zA-Z0-9_-]*$/.test(cls)) attrs += ' class="' + cls + '"';
                    if (style && /^color:\s*#[0-9a-fA-F]{3,8}$/.test(style)) attrs += ' style="' + style + '"';
                    out += '<' + tag + attrs + '>' + walk(ch) + '</' + tag + '>';
                }
                return out;
            };
            return walk(doc.body);
        } catch (e) {
            try { TrvzstLogger?.warn?.('_sanitizeSubtitleHTML:', e && e.message); } catch (_) {}
            return escapeTxt(html);
        }
    },


    _renderHistoryItems(items, modal) {
        const list  = modal.querySelector('#historyList');
        const empty = modal.querySelector('#historyEmpty');
        if (!list) return;
        if (!items.length) { list.innerHTML = ''; list.style.display = 'none'; if (empty) empty.style.display = ''; return; }
        list.style.display = 'flex'; if (empty) empty.style.display = 'none';
        list.innerHTML = items.slice(0, 100).map((item, i) => {
            const date = new Date(item.watchedAt || Date.now()).toLocaleString('es', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
            return `<div class="history-item" data-idx="${i}" style="display:flex;align-items:center;gap:.6rem;padding:.4rem .5rem;border-radius:6px;border:1px solid var(--border);cursor:pointer;transition:background var(--tr),transform var(--tr)">
                <div style="width:64px;height:36px;background:var(--surface-alt);border-radius:4px;flex-shrink:0;display:flex;align-items:center;justify-content:center"><span class="material-icons" style="font-size:.9rem;color:var(--text-dim)">movie</span></div>
                <div style="flex:1;min-width:0">
                    <div style="font-size:.8rem;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--text)">${this._sanitizeHTML(item.title || 'Video')}</div>
                    <div style="font-size:.68rem;color:var(--text-dim);margin-top:1px">${date}</div>
                </div>
                <span class="material-icons" style="font-size:.9rem;color:var(--text-dim);flex-shrink:0">play_circle</span>
            </div>`;
        }).join('');
        list.querySelectorAll('.history-item').forEach(el => {
            el.addEventListener('mouseenter', () => { el.style.background = 'var(--accent-light)'; el.style.transform = 'translateX(2px)'; });
            el.addEventListener('mouseleave', () => { el.style.background = ''; el.style.transform = ''; });
            el.addEventListener('click', () => { modal.hidden = true; window.showTrvzstNotify?.('â–¶ Reanudandoâ€¦', 'info'); });
        });
    },

    async _showHistoryModal() {
        this._initHistoryModal();
        const modal = document.querySelector('#historyModal');
        if (!modal) return;
        const search = modal.querySelector('#historySearch');
        if (search) search.value = '';
        modal.hidden = false;
        const list = modal.querySelector('#historyList');
        if (list) {
            list.style.display = 'flex';
            list.innerHTML = Array.from({length: 3}, () => `
                <div style="display:flex;align-items:center;gap:.6rem;padding:.4rem .5rem;border-radius:6px;border:1px solid var(--border)">
                    <div style="width:64px;height:36px;border-radius:4px;background:linear-gradient(90deg,var(--border) 25%,var(--surface) 50%,var(--border) 75%);background-size:200% 100%;animation:shimmer 1.2s infinite"></div>
                    <div style="flex:1;display:flex;flex-direction:column;gap:4px">
                        <div style="height:10px;border-radius:4px;background:linear-gradient(90deg,var(--border) 25%,var(--surface) 50%,var(--border) 75%);background-size:200% 100%;animation:shimmer 1.2s infinite;width:70%"></div>
                        <div style="height:8px;border-radius:4px;background:linear-gradient(90deg,var(--border) 25%,var(--surface) 50%,var(--border) 75%);background-size:200% 100%;animation:shimmer 1.2s infinite;width:40%"></div>
                    </div>
                </div>`).join('');
        }
        const history = await PlayerStorage.getHistory?.() || [];
        this._renderHistoryItems(history, modal);
        search?.focus();
    },

    // â”€â”€ Bookmarks â”€â”€
    _initBookmarksModal() {
        if (document.querySelector('#bookmarksModal')) return;
        const modal = document.createElement('div');
        modal.id = 'bookmarksModal'; modal.className = 'modal'; modal.hidden = true;
        modal.setAttribute('role','dialog'); modal.setAttribute('aria-modal','true');
        modal.setAttribute('aria-labelledby','bkModalTitle');
        modal.innerHTML = `
<div class="modal-backdrop"></div>
<div class="modal-panel" style="max-width:420px;max-height:80vh;display:flex;flex-direction:column">
  <div class="modal-header">
    <h3 id="bkModalTitle"><span class="material-icons">bookmarks</span> ${__('bookmarks')}</h3>
    <button class="modal-close" id="bkClose" aria-label="Cerrar"><span class="material-icons">close</span></button>
  </div>
  <div id="bkList" style="overflow-y:auto;flex:1;padding:.5rem .75rem;display:flex;flex-direction:column;gap:.35rem"></div>
  <div id="bkEmpty" style="display:none;text-align:center;padding:2rem;color:var(--text-dim);font-size:.84rem">
    <span class="material-icons" style="font-size:2.5rem;display:block;margin-bottom:.5rem;opacity:.3">bookmark_border</span>
    ${__('no_bookmarks')}
  </div>
  <div style="padding:.5rem .75rem;border-top:1px solid var(--border)">
    <button id="bkClearAll" class="chip-btn" style="color:#ef4444;border-color:#ef4444;width:100%;justify-content:center">
      <span class="material-icons" style="font-size:.9rem">delete_sweep</span> ${__('clear_all')}
    </button>
  </div>
</div>`;
        document.body.appendChild(modal);
        const close = () => { modal.hidden = true; };
        modal.querySelector('#bkClose').addEventListener('click', close);
        modal.querySelector('.modal-backdrop').addEventListener('click', close);
        modal.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
        modal.querySelector('#bkClearAll').addEventListener('click', async () => {
            const btn = modal.querySelector('#bkClearAll');
            if (btn._clearPending) {
                clearTimeout(btn._clearPending);
                btn._clearPending = null;
                if (window.PlayerFeatures) {
                    const vid = PlayerState.getVideoId?.();
                    if (vid) {
                        PlayerFeatures.bookmarks[vid] = [];
                        await PlayerStorage.setJSON(PlayerStorage.KEYS.bookmarks, PlayerFeatures.bookmarks);
                        PlayerFeatures.renderBookmarks?.();
                    }
                }
                this._renderBookmarksList([], modal);
                window.showTrvzstNotify?.('Marcadores borrados', 'info');
            } else {
                btn._clearPending = setTimeout(() => {
                    btn._clearPending = null;
                    window.showTrvzstNotify?.('Cancelado', 'info');
                }, 3000);
                window.showTrvzstNotify?.('Pulsa de nuevo para confirmar el borrado', 'info');
            }
        });
    },

    _renderBookmarksList(bookmarks, modal) {
        const list  = modal.querySelector('#bkList');
        const empty = modal.querySelector('#bkEmpty');
        if (!list) return;
        if (!bookmarks.length) { list.innerHTML = ''; list.style.display = 'none'; if (empty) empty.style.display = ''; return; }
        list.style.display = 'flex'; if (empty) empty.style.display = 'none';
        list.innerHTML = bookmarks.map((bk, i) => {
            const time  = this.fmt?.(bk.time) || Math.floor(bk.time) + 's';
            const note  = this._sanitizeHTML(bk.note || '');
            const thumb = bk.thumbnail ? `<img src="${this._sanitizeHTML(bk.thumbnail)}" style="width:64px;height:36px;object-fit:cover;border-radius:4px;flex-shrink:0">` : `<div style="width:64px;height:36px;background:var(--surface-alt);border-radius:4px;flex-shrink:0;display:flex;align-items:center;justify-content:center"><span class="material-icons" style="font-size:.9rem;color:var(--text-dim)">bookmark</span></div>`;
            return `<div class="bookmark-item" data-time="${bk.time}" style="display:flex;align-items:center;gap:.6rem;padding:.4rem .5rem;border-radius:6px;border:1px solid var(--border);cursor:pointer;transition:background var(--tr)">
                ${thumb}
                <div style="flex:1;min-width:0">
                    <div style="font-size:.82rem;font-weight:700;color:var(--accent)">${time}</div>
                    <div style="font-size:.72rem;color:var(--text-dim);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${note || 'Sin nota'}</div>
                </div>
                <button class="bk-delete" data-idx="${i}" style="background:none;border:none;color:var(--text-dim);cursor:pointer;padding:2px"><span class="material-icons" style="font-size:.9rem">close</span></button>
            </div>`;
        }).join('');
        list.querySelectorAll('.bookmark-item').forEach(el => {
            el.addEventListener('mouseenter', () => el.style.background = 'var(--accent-light)');
            el.addEventListener('mouseleave', () => el.style.background = '');
            el.addEventListener('click', e => {
                if (e.target.closest('.bk-delete')) return;
                const t = parseFloat(el.dataset.time);
                PlayerState.seek?.(t);
                modal.hidden = true;
            });
        });
        list.querySelectorAll('.bk-delete').forEach(btn => {
            btn.addEventListener('click', async e => {
                e.stopPropagation();
                const idx = parseInt(btn.dataset.idx);
                const vid = PlayerState.getVideoId?.();
                if (window.PlayerFeatures && vid) {
                    PlayerFeatures.bookmarks[vid]?.splice(idx, 1);
                    await PlayerStorage.setJSON(PlayerStorage.KEYS.bookmarks, PlayerFeatures.bookmarks);
                    PlayerFeatures.renderBookmarks?.();
                    this._renderBookmarksList(PlayerFeatures.bookmarks[vid] || [], modal);
                }
            });
        });
    },

    async showBookmarksModal() {
        this._initBookmarksModal();
        const modal = document.querySelector('#bookmarksModal');
        if (!modal) return;
        modal.hidden = false;
        const vid = PlayerState.getVideoId?.();
        const bks = (vid && window.PlayerFeatures?.bookmarks?.[vid]) || [];
        this._renderBookmarksList(bks, modal);
        modal.querySelector('#bkClose')?.focus();
    },

    // â”€â”€ Playlist â”€â”€
    _initPlaylistModal() {
        if (document.querySelector('#playlistModal')) return;
        const modal = document.createElement('div');
        modal.id = 'playlistModal'; modal.className = 'modal'; modal.hidden = true;
        modal.setAttribute('role','dialog'); modal.setAttribute('aria-modal','true');
        modal.setAttribute('aria-labelledby','plModalTitle');
        modal.innerHTML = `
<div class="modal-backdrop"></div>
<div class="modal-panel" style="max-width:420px;max-height:82vh;display:flex;flex-direction:column">
  <div class="modal-header">
    <h3 id="plModalTitle"><span class="material-icons">queue_music</span> ${__('playlist')}</h3>
    <button class="modal-close" id="plClose" aria-label="Cerrar"><span class="material-icons">close</span></button>
  </div>
  <div style="padding:.5rem .75rem;border-bottom:1px solid var(--border);display:flex;gap:.5rem">
    <input id="plNewName" type="text" placeholder="${__('playlist_name_placeholder')}" style="flex:1;background:var(--surface);color:var(--text);border:1px solid var(--border);border-radius:var(--radius-sm);padding:5px 8px;font-size:.8rem;font-family:var(--font)">
    <button id="plCreateBtn" class="chip-btn"><span class="material-icons" style="font-size:.9rem">add</span> ${__('create')}</button>
  </div>
  <div id="plList" style="overflow-y:auto;flex:1;padding:.5rem .75rem;display:flex;flex-direction:column;gap:.4rem"></div>
  <div id="plEmpty" style="display:none;text-align:center;padding:2rem;color:var(--text-dim);font-size:.82rem">
    <span class="material-icons" style="font-size:2.5rem;display:block;margin-bottom:.5rem;opacity:.3">queue_music</span>
    ${__('no_playlists')}
  </div>
</div>`;
        document.body.appendChild(modal);
        const close = () => { modal.hidden = true; };
        modal.querySelector('#plClose').addEventListener('click', close);
        modal.querySelector('.modal-backdrop').addEventListener('click', close);
        modal.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
        modal.querySelector('#plCreateBtn').addEventListener('click', async () => {
            const name = modal.querySelector('#plNewName').value.trim();
            if (!name) return;
            await PlayerStorage.savePlaylist?.(name, []);
            modal.querySelector('#plNewName').value = '';
            this._renderPlaylistList(modal);
            window.showTrvzstNotify?.(`âœ… Playlist "${name}" creada`, 'success');
        });
        modal.querySelector('#plNewName').addEventListener('keydown', e => {
            if (e.key === 'Enter') modal.querySelector('#plCreateBtn')?.click();
        });
    },

    async _renderPlaylistList(modal) {
        const list  = modal.querySelector('#plList');
        const empty = modal.querySelector('#plEmpty');
        if (!list) return;
        const playlists = await PlayerStorage.getPlaylists?.() || {};
        const names = Object.keys(playlists);
        if (!names.length) { list.innerHTML = ''; list.style.display = 'none'; if (empty) empty.style.display = ''; return; }
        list.style.display = 'flex'; if (empty) empty.style.display = 'none';
        list.innerHTML = names.map(name => {
            const count = (playlists[name] || []).length;
            const safeName = this._sanitizeHTML(name);
            return `<div class="playlist-item" style="display:flex;align-items:center;gap:.6rem;padding:.5rem .6rem;border-radius:6px;border:1px solid var(--border);cursor:pointer;transition:background var(--tr)">
                <span class="material-icons" style="color:var(--accent);flex-shrink:0">queue_music</span>
                <div style="flex:1;min-width:0">
                    <div style="font-size:.82rem;font-weight:600;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${safeName}</div>
                    <div style="font-size:.7rem;color:var(--text-dim)">${count} video${count !== 1 ? 's' : ''}</div>
                </div>
                <button class="pl-add-current" data-name="${safeName}" title="${__('add_current_to_playlist')}" style="background:none;border:none;color:var(--text-dim);cursor:pointer;padding:2px"><span class="material-icons" style="font-size:.9rem">add_circle_outline</span></button>
                <button class="pl-delete" data-name="${safeName}" title="${__('delete_playlist')}" style="background:none;border:none;color:#f87171;cursor:pointer;padding:2px"><span class="material-icons" style="font-size:.9rem">delete_outline</span></button>
            </div>`;
        }).join('');
        list.querySelectorAll('.pl-add-current').forEach(btn => {
            btn.addEventListener('click', async e => {
                e.stopPropagation();
                const vid = PlayerState.getVideoId?.();
                if (vid) {
                    await PlayerStorage.addToPlaylist?.(btn.dataset.name, vid);
                    window.showTrvzstNotify?.(`âž• AÃ±adido a "${btn.dataset.name}"`, 'success');
                    this._renderPlaylistList(modal);
                }
            });
        });
        list.querySelectorAll('.pl-delete').forEach(btn => {
            btn.addEventListener('click', async e => {
                e.stopPropagation();
                // Fix: doble clic en lugar de confirm() bloqueante
                if (btn._deletePending) {
                    clearTimeout(btn._deletePending);
                    btn._deletePending = null;
                    await PlayerStorage.deletePlaylist?.(btn.dataset.name);
                    this._renderPlaylistList(modal);
                    window.showTrvzstNotify?.('Playlist eliminada', 'info');
                } else {
                    btn._deletePending = setTimeout(() => { btn._deletePending = null; }, 3000);
                    window.showTrvzstNotify?.(`Pulsa de nuevo para eliminar "${btn.dataset.name}"`, 'info');
                }
            });
        });
    },

    async showPlaylistModal() {
        this._initPlaylistModal();
        const modal = document.querySelector('#playlistModal');
        if (!modal) return;
        modal.hidden = false;
        this._renderPlaylistList(modal);
        modal.querySelector('#plNewName')?.focus();
    },

    // â”€â”€ Copy timestamp â”€â”€
    _initCopyTimestamp() {
        if (document.querySelector('#copyTimestampBtn')) return;
        const groupRight = document.querySelector('.controls-group.group-right');
        if (!groupRight) return;
        const btn = document.createElement('button');
        btn.className = 'ctrl-btn'; btn.id = 'copyTimestampBtn';
        btn.title = 'Copiar enlace con timestamp';
        btn.setAttribute('aria-label', 'Copiar enlace con timestamp');
        btn.innerHTML = '<span class="material-icons">link</span>';
        const fsBtn = document.querySelector('#fsBtn');
        if (fsBtn) groupRight.insertBefore(btn, fsBtn);
        else groupRight.appendChild(btn);
        btn.addEventListener('click', () => {
            const t = Math.floor(PlayerState.getCurrentTime());
            const url = new URL(location.href);
            url.searchParams.set('t', t);
            navigator.clipboard.writeText(url.toString())
                .then(() => this.showToast(`ðŸ”— Enlace copiado (t=${t}s)`, 2500))
                .catch(() => this.showToast('No se pudo copiar', 2000));
        });
    },

    // â”€â”€ SubtÃ­tulos externos â”€â”€
    _openSubtitleUrlDialog() {
        // Fix: reemplazar prompt() bloqueante por input dentro de los ajustes
        // Abrir la pestaÃ±a de subtÃ­tulos en el modal de ajustes
        this.openSettingsTab?.('subs');
        const urlInput = document.querySelector('#s-sub-url');
        if (urlInput) {
            urlInput.focus();
            urlInput.select();
            window.showTrvzstNotify?.('Introduce la URL del subtÃ­tulo en la pestaÃ±a "Subs"', 'info');
        }
    },

    _loadExternalSubtitle(url) {
        const video = PlayerState.video;
        if (!video) return;
        
        // ValidaciÃ³n de URL
        if (!url || typeof url !== 'string') {
            this.showToast('âš ï¸ URL invÃ¡lida', 2000);
            return;
        }
        
        // Validar que sea una URL vÃ¡lida
        try {
            const urlObj = new URL(url, window.location.href);
            // Permitir solo HTTP(S) y rutas relativas
            if (urlObj.protocol !== 'http:' && urlObj.protocol !== 'https:' && urlObj.protocol !== 'file:') {
                this.showToast('âš ï¸ Protocolo no permitido', 2000);
                return;
            }
        } catch (e) {
            this.showToast('âš ï¸ URL mal formada', 2000);
            return;
        }
        
        const existing = this.subtitleTracks.filter(t => t.getAttribute('srclang') === 'ext');
        existing.forEach(t => {
            const idx = this.subtitleTracks.indexOf(t);
            if (idx > -1) this.subtitleTracks.splice(idx, 1);
            if (t._blobUrl) { try { URL.revokeObjectURL(t._blobUrl); } catch (e) {} }
            t.remove();
        });
        const track = document.createElement('track');
        track.kind = 'subtitles';
        track.label = 'Externo';
        track.srclang = 'ext';
        track.src = url;
        track.setAttribute('crossorigin', 'anonymous');
        video.appendChild(track);
        this.subtitleTracks.push(track);
        this.currentSubtitleIndex = this.subtitleTracks.length - 1;
        this.subtitlesEnabled = true;
        this.applySubtitleState();
        this.populateLanguageSelect();
        this.updateSubtitleButtons();
        this.showToast('ðŸ“„ SubtÃ­tulos externos cargados', 2000);
    },

    // â”€â”€ Notificaciones â”€â”€
    _initNotifications() {
        this._volumeAriaAnnounce = document.createElement('span');
        this._volumeAriaAnnounce.className = 'sr-only';
        this._volumeAriaAnnounce.setAttribute('aria-live', 'polite');
        this._volumeAriaAnnounce.setAttribute('aria-atomic', 'true');
        document.body.appendChild(this._volumeAriaAnnounce);

        this._speedAriaAnnounce = document.createElement('span');
        this._speedAriaAnnounce.className = 'sr-only';
        this._speedAriaAnnounce.setAttribute('aria-live', 'polite');
        this._speedAriaAnnounce.setAttribute('aria-atomic', 'true');
        document.body.appendChild(this._speedAriaAnnounce);

        window.showTrvzstNotify = (message, type = 'info', duration, options = {}) => {
            if (this._notifyQueue.length >= 8) this._notifyQueue.shift();
            // Soporte para duraciÃ³n como tercer parÃ¡metro (retrocompatibilidad)
            if (typeof duration === 'number') {
                options.duration = duration;
            }
            this._notifyQueue.push({ message, type, options });
            this._drainNotifyQueue();
        };
        // Alias para mÃ³dulos que usan window.TrvzstNotify.show(msg, icon, color)
        window.TrvzstNotify = {
            show: (message, icon, color) => {
                window.showTrvzstNotify?.(message, 'info', undefined, { icon, color });
            }
        };
        TrvsztEvents?.on?.('favorite:toggle', d => window.showTrvzstNotify?.(d.added ? 'â¤ï¸ AÃ±adido a favoritos' : 'ðŸ’” Eliminado de favoritos', 'success'));
        PlayerState.video?.addEventListener('enterpictureinpicture', () => window.showTrvzstNotify?.('PiP activado', 'success'));
        PlayerState.video?.addEventListener('leavepictureinpicture', () => window.showTrvzstNotify?.('PiP desactivado', 'info'));

        TrvsztEvents?.on?.('speed:change', ({ speed }) => {
            if (this._speedAriaAnnounce) {
                this._speedAriaAnnounce.textContent = `Velocidad ${speed.toFixed(2)}`;
            }
        });
        TrvsztEvents?.on?.('volume:change', ({ volume, muted }) => {
            if (this._volumeAriaAnnounce) {
                if (muted || volume === 0) {
                    this._volumeAriaAnnounce.textContent = 'Silenciado';
                } else {
                    this._volumeAriaAnnounce.textContent = `Volumen ${Math.round(volume * 100)} por ciento`;
                }
            }
        });
    },

    _drainNotifyQueue() {
        if (this._notifyBusy || !this._notifyQueue.length) return;
        if (this._notifyStacking) {
            while (this._notifyQueue.length) {
                const { message, type, options } = this._notifyQueue.shift();
                this._showSingleNotify(message, type, null, options || {});
            }
            return;
        }
        this._notifyBusy = true;
        const { message, type, options } = this._notifyQueue.shift();
        this._showSingleNotify(message, type, () => {
            this._notifyBusy = false;
            this._drainNotifyQueue();
        }, options || {});
    },

    _showSingleNotify(message, type, onComplete, options = {}) {
        const container = document.querySelector('#notify-container');
        if (!container) { if (onComplete) onComplete(); return; }
        
        // ConfiguraciÃ³n mejorada con soporte para personalizaciÃ³n
        const config = {
            success: { icon: 'check_circle', color: '#22c55e', iconClass: 'material-icons-round' },
            error: { icon: 'error', color: '#ef4444', iconClass: 'material-icons-round' },
            info: { icon: 'info', color: '#3b82f6', iconClass: 'material-icons-round' },
            warning: { icon: 'warning', color: '#f59e0b', iconClass: 'material-icons-round' },
            custom: { 
                icon: options.icon || 'info', 
                color: options.color || '#8b5cf6', 
                iconClass: options.iconClass || 'material-icons-round' 
            }
        };
        
        const style = config[type] || config.info;
        
        // Crear notificaciÃ³n con estilo mejorado (Testing Playground style)
        const el = document.createElement('div');
        el.className = 'trvzst-notify-enhanced';
        el.style.cssText = `
            position: relative;
            background: ${style.color};
            color: white;
            padding: 14px 20px;
            border-radius: 14px;
            box-shadow: 
                0 12px 32px rgba(0,0,0,0.4),
                0 0 0 1px rgba(255,255,255,0.15) inset;
            backdrop-filter: blur(12px);
            display: flex;
            align-items: center;
            gap: 12px;
            margin-bottom: 12px;
            animation: slideInRight 0.4s cubic-bezier(0.34, 1.56, 0.64, 1);
            font-size: 0.9rem;
            font-weight: 500;
            max-width: 380px;
            transform-origin: right center;
            transition: all 0.3s ease;
            cursor: pointer;
        `;
        
        el.innerHTML = `
            <span class="${style.iconClass}" style="font-size: 1.4rem; flex-shrink: 0;">${style.icon}</span>
            <span style="flex: 1;">${message}</span>
        `;
        
        // Hover effects
        el.addEventListener('mouseenter', () => {
            el.style.transform = 'translateX(-4px) scale(1.02)';
            el.style.boxShadow = '0 16px 40px rgba(0,0,0,0.5), 0 0 0 1px rgba(255,255,255,0.2) inset';
        });
        
        el.addEventListener('mouseleave', () => {
            el.style.transform = '';
            el.style.boxShadow = '0 12px 32px rgba(0,0,0,0.4), 0 0 0 1px rgba(255,255,255,0.15) inset';
        });
        
        // Click para cerrar
        el.addEventListener('click', () => {
            el.style.animation = 'slideOutRight 0.3s ease';
            setTimeout(() => {
                el.remove();
                if (onComplete) onComplete();
            }, 300);
        });
        
        container.appendChild(el);
        
        // Auto-cerrar con animaciÃ³n
        setTimeout(() => {
            if (el.parentNode) {
                el.style.animation = 'slideOutRight 0.3s ease';
                setTimeout(() => {
                    if (el.parentNode) {
                        el.remove();
                        if (onComplete) onComplete();
                    }
                }, 300);
            }
        }, options.duration || 3500);
    },

    togglePictureInPicture() {
        const v = PlayerState.video;
        if (!v) return;
        if (document.pictureInPictureElement) document.exitPictureInPicture().catch(() => {});
        else if (document.pictureInPictureEnabled) v.requestPictureInPicture().catch(() => window.PlayerFeatures?.toggleMiniPlayer?.());
        else window.PlayerFeatures?.toggleMiniPlayer?.();
    },

    _startVolumeEdit(span) {
        this._volumeEditActive = true;
        const input = document.createElement('input');
        input.type = 'number'; input.min = 0; input.max = 200;
        input.value = Math.round(PlayerState.volume * 100);
        input.style.cssText = 'width:44px;font-size:.6rem;background:var(--surface);color:var(--text);border:1px solid var(--border);border-radius:4px;text-align:center;padding:1px;';
        span.replaceWith(input); input.select();
        const finish = () => {
            const v = Math.min(200, Math.max(0, parseInt(input.value) || 100)) / 100;
            PlayerState.setVolume(v); this.updateVolumeWheel();
            const ns = document.createElement('span');
            ns.className = 'volume-wheel-value'; ns.id = 'volumeWheelValue';
            ns.textContent = Math.round(v * 100);
            ns.addEventListener('dblclick', e => { e.preventDefault(); this._startVolumeEdit(ns); });
            input.replaceWith(ns); this._volumeEditActive = false;
        };
        input.addEventListener('blur', finish);
        input.addEventListener('keydown', e => { if (e.key === 'Enter') finish(); if (e.key === 'Escape') { input.value = Math.round(PlayerState.volume * 100); finish(); } });
        input.focus();
    },

    showSkip(dir) {
        const el = document.querySelector(dir === 'left' ? '#skipLeft' : '#skipRight');
        if (!el) return;
        el.classList.add('show');
        clearTimeout(el._t);
        el._t = setTimeout(() => el.classList.remove('show'), 700);
    },

    populateKbdGrid() {
        const grid = document.querySelector('#kbdGrid');
        if (!grid) return;
        // CachÃ©: no reconstruir si los keybinds no han cambiado
        const kb = JSON.stringify(this._customKeybinds);
        if (grid._lastKbHash === kb && grid.children.length > 0) return;
        grid._lastKbHash = kb;
        const shortcuts = [
            ['Espacio / K','Reproducir / Pausar'],['â† / J','Retroceder 5s'],['â†’ / L','Avanzar 5s'],
            ['â†‘ / â†“','Volumen Â±'],['M','Silenciar'],['F','Pantalla completa'],['T','Modo cine'],
            ['C','SubtÃ­tulos'],['B','Marcador'],['I','Info'],['H','Ocultar controles'],
            ['A','Solo audio'],['P','Captura'],['N','EstadÃ­sticas'],['V','Visualizador'],
            ['D','DiagnÃ³stico'],['U','Subs externos'],[', / .','Velocidad âˆ’/+'],
            ['Shift+, / .','Velocidad fina'],['0â€“9','Saltar al %'],['[ / ]','CapÃ­tulo âˆ’/+'],
            ['Shift+A / B','Loop A/B puntos'],['\\','Limpiar loop'],['Ctrl+F','Modo concentraciÃ³n'],
            ['Ctrl+S','Marcador rÃ¡pido'],['Ctrl+Shift+L','Compartir con timestamp'],
            ['?','Mostrar atajos'],['P','Abrir ajustes'],
        ];
        grid.innerHTML = shortcuts.map(([kbd, desc]) =>
            `<div class="kbd-item" role="listitem"><kbd>${kbd}</kbd><span>${desc}</span></div>`).join('');
    },

    updateAllUI() {
        this._lastFmtSec = -1; this._lastFmtStr = '00:00';
        this._lastDur = 0; this._lastDurStr = '';
        this._domRefs = null;
        this.updatePlayIcon(); this.updateMuteIcon(); this.updateVolumeWheel();
        this.updateSpeedBadge(); this.updateThemeIcon(); this.updateSubtitleButtons();
    },

    openSettingsTab(tabName) {
        const modal = document.querySelector('#settingsModal');
        if (!modal) return;
        modal.hidden = false;
        this._syncSettingsUI();
        const btn = modal.querySelector(`[data-tab="${tabName}"]`);
        if (btn) {
            modal.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
            modal.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
            btn.classList.add('active');
            modal.querySelector(`#tab-${tabName}`)?.classList.add('active');
        }
    },

    showInfoModal() {
        const modal = document.querySelector('#infoModal');
        if (!modal) return;
        const v = PlayerState.video;
        const meta = PlayerState.getCurrentMeta();
        const titleEl = document.querySelector('#infoModalTitleText');
        const descEl = document.querySelector('#infoModalDesc');
        const thumbEl = document.querySelector('#infoModalThumb');
        const yearEl = document.querySelector('#infoModalYear');
        const ratingEl = document.querySelector('#infoModalRating');
        const durEl = document.querySelector('#infoModalDuration');
        const resEl = document.querySelector('#infoModalResolution');
        const codecEl = document.querySelector('#infoModalCodec');

        if (meta) {
            if (titleEl) titleEl.textContent = meta.title || 'TÃ­tulo desconocido';
            if (descEl) descEl.textContent = meta.desc || 'Sin descripciÃ³n.';
            if (yearEl) yearEl.textContent = meta.date ? meta.date.split('-')[0] : '----';
            if (ratingEl) ratingEl.textContent = '16+';
            if (durEl && v) durEl.textContent = PlayerControls.fmt(v.duration) || '--:--';
            if (resEl && v) resEl.textContent = v.videoWidth ? `${v.videoWidth}Ã—${v.videoHeight}` : '--Ã—--';
            if (codecEl) {
                // Fix 6.3: obtener formato desde currentSrc si no hay elemento <source>
                const src = v?.querySelector('source');
                let codec = 'MP4'; // fallback
                if (src?.type) {
                    codec = src.type.replace('video/', '').toUpperCase();
                } else if (v?.currentSrc) {
                    const ext = v.currentSrc.split('?')[0].split('.').pop()?.toUpperCase();
                    if (ext && ['MP4','WEBM','OGG','MOV','AVI','MKV'].includes(ext)) codec = ext;
                }
                codecEl.textContent = codec;
                // Marcar si es estimado (sin elemento source)
                codecEl.dataset.srcDirect = (!src).toString();
            }
            if (thumbEl && v?.videoWidth) {
                try {
                    const c = document.createElement('canvas');
                    c.width = 320; c.height = 180;
                    c.getContext('2d').drawImage(v, 0, 0, 320, 180);
                    thumbEl.innerHTML = `<img src="${c.toDataURL('image/jpeg', 0.7)}" alt="Vista previa" style="width:100%;display:block;border-radius:var(--radius-md);">`;
                } catch {
                    thumbEl.innerHTML = '<span>No se pudo generar vista previa</span>';
                }
            } else {
                thumbEl.innerHTML = '<span>Sin vista previa</span>';
            }

            // [FIX A1] Etiqueta de servidor en modal info (tarea 5.5).
            // Antes showInfoModal() mostraba tÃ­tulo, descripciÃ³n, aÃ±o, rating,
            // duraciÃ³n, resoluciÃ³n y codec, pero nunca el servidor activo.
            const sourceLabels = {
                local:    'ðŸ  Servidor Local',
                supabase: 'â˜ï¸ Supabase Storage',
                github:   'ðŸ™ GitHub Releases',
                watch:    'ðŸ”— Enlace directo'
            };
            const sourceName = sourceLabels[CURRENT_VIDEO.source || 'supabase'] || (CURRENT_VIDEO.source || 'Desconocido');
            // Eliminar etiqueta previa para no acumular al reabrir el modal
            const existingSource = modal.querySelector('.player-info-source');
            if (existingSource) existingSource.remove();
            const infoContent = modal.querySelector('#infoModalContent');
            if (infoContent) {
                const sourceEl = document.createElement('div');
                sourceEl.className = 'player-info-source';
                sourceEl.textContent = sourceName;
                infoContent.appendChild(sourceEl);
            }
        } else {
            if (titleEl) titleEl.textContent = 'Video';
            if (descEl) descEl.textContent = 'Sin descripciÃ³n.';
            if (yearEl) yearEl.textContent = '----';
            if (ratingEl) ratingEl.textContent = '--';
            if (durEl) durEl.textContent = '--:--';
            if (resEl) resEl.textContent = '--Ã—--';
            if (codecEl) codecEl.textContent = '--';
        }

        modal.hidden = false;
        modal.querySelector('#infoModalClose')?.focus();
    },

    showTestingPlayground() {
        const modal = document.querySelector('#testingModal');
        if (!modal) return;
        // Emitir evento para que los handlers restauren los valores guardados
        TrvsztEvents?.emit?.('testing:open', {});
        if (window.PlayerOverlays?.openModal) {
            PlayerOverlays?.openModal?.('#testingModal', '#testingClose');
        } else {
            modal.hidden = false;
        }
        const result = document.querySelector('#testResult');
        if (result) result.textContent = 'Listo para pruebas.';
    },

    showHideControlsPanel() {
        if (this._hideControlsPanelOpen) {
            document.querySelector('#hideControlsPanel')?.remove();
            this._hideControlsPanelOpen = false;
            return;
        }
        const panel = document.createElement('div');
        panel.id = 'hideControlsPanel';
        panel.className = 'hide-controls-panel';
        panel.innerHTML = `
            <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 12px;border-bottom:1px solid var(--border)">
                <span style="font-weight:600;font-size:.9rem">Ocultar elementos</span>
                <button id="hidePanelClose" class="modal-close" style="background:none;border:none;color:var(--text-dim);cursor:pointer"><span class="material-icons">close</span></button>
            </div>
            <div style="padding:12px;display:flex;flex-direction:column;gap:8px;">
                <label style="display:flex;align-items:center;gap:8px;font-size:.85rem"><input type="checkbox" class="hide-option" data-target=".controls-bar" checked> Barra de controles</label>
                <label style="display:flex;align-items:center;gap:8px;font-size:.85rem"><input type="checkbox" class="hide-option" data-target=".navbar" checked> Barra de navegaciÃ³n</label>
                <label style="display:flex;align-items:center;gap:8px;font-size:.85rem"><input type="checkbox" class="hide-option" data-target=".bookmarks-layer" checked> Marcadores en barra</label>
                <label style="display:flex;align-items:center;gap:8px;font-size:.85rem"><input type="checkbox" class="hide-option" data-target=".subtitle-overlay" checked> SubtÃ­tulos</label>
                <label style="display:flex;align-items:center;gap:8px;font-size:.85rem"><input type="checkbox" class="hide-option" data-target=".diag-btn" checked> BotÃ³n DiagnÃ³stico</label>
                <label style="display:flex;align-items:center;gap:8px;font-size:.85rem"><input type="checkbox" class="hide-option" data-target=".play-overlay" checked> Overlay de reproducciÃ³n</label>
                <label style="display:flex;align-items:center;gap:8px;font-size:.85rem"><input type="checkbox" class="hide-option" data-target=".speed-tag" checked> Indicador de velocidad</label>
                <label style="display:flex;align-items:center;gap:8px;font-size:.85rem"><input type="checkbox" class="hide-option" data-target=".chapter-indicator" checked> Indicador de capÃ­tulos</label>
            </div>
            <div style="padding:8px 12px;border-top:1px solid var(--border);display:flex;gap:8px;justify-content:flex-end">
                <button id="hidePanelApply" class="chip-btn">Aplicar</button>
                <button id="hidePanelReset" class="chip-btn" style="color:#f87171;border-color:#f87171">Restablecer</button>
            </div>
        `;
        document.body.appendChild(panel);
        this._hideControlsPanelOpen = true;

        // [SYNC 5.1] sz_hide_options â†’ sz_hide_options
        const saved = this._safeParse(localStorage.getItem('sz_hide_options'), {});
        panel.querySelectorAll('.hide-option').forEach(cb => {
            const target = cb.dataset.target;
            if (target && saved[target] !== undefined) cb.checked = saved[target];
        });

        const close = () => { panel.remove(); this._hideControlsPanelOpen = false; };
        panel.querySelector('#hidePanelClose').addEventListener('click', close);
        panel.querySelector('#hidePanelApply').addEventListener('click', () => {
            const options = {};
            panel.querySelectorAll('.hide-option').forEach(cb => {
                options[cb.dataset.target] = cb.checked;
                const el = document.querySelector(cb.dataset.target);
                if (el) el.style.display = cb.checked ? '' : 'none';
            });
            // [SYNC 5.1] sz_hide_options â†’ sz_hide_options
            localStorage.setItem('sz_hide_options', JSON.stringify(options));
            window.showTrvzstNotify?.('Opciones de visibilidad aplicadas', 'success');
            close();
        });
        panel.querySelector('#hidePanelReset').addEventListener('click', () => {
            // [SYNC 5.1] sz_hide_options â†’ sz_hide_options
            localStorage.removeItem('sz_hide_options');
            panel.querySelectorAll('.hide-option').forEach(cb => cb.checked = true);
            document.querySelectorAll('.hide-option').forEach(cb => {
                const el = document.querySelector(cb.dataset.target);
                if (el) el.style.display = '';
            });
            window.showTrvzstNotify?.('Visibilidad restablecida', 'info');
            close();
        });
    },

    // â”€â”€ InicializaciÃ³n â”€â”€
    init() {
        if (this._initialized) return;
        this._initialized = true;

        // [SYNC 5.1] sz_light_mode â†’ sz_light_mode
        this._lightMode = localStorage.getItem('sz_light_mode') === 'true';
        document.body.classList.toggle('light-mode', this._lightMode);

        this._loadCustomKeybinds();
        this._progressThrottled = throttle(() => this._doUpdateProgress(), 250);

        const v = PlayerState.video, p = PlayerState.player;
        if (!v || !p) return;

        const $ = s => document.querySelector(s);
        const safeOn = (sel, ev, fn) => { const el = $(sel); if (el) this._trackGlobal(el, ev, fn); };

        // Speed select
        const speedSelect = $('#speed-select');
        if (speedSelect) {
            let html = '';
            for (let s = TrvzstConfig.speedMin; s <= TrvzstConfig.speedMax; s = Math.round((s + TrvzstConfig.speedStep) * 100) / 100) {
                html += `<option value="${s}" ${s === 1 ? 'selected' : ''}>${s}Ã—</option>`;
            }
            speedSelect.innerHTML = html;
            speedSelect.addEventListener('change', () => PlayerState.setSpeed(parseFloat(speedSelect.value)));
        }

        safeOn('#play-pause-btn', 'click', () => { PlayerState.togglePlay(); this.updatePlayIcon(); });
        safeOn('#playOverlayBtn', 'click', () => { PlayerState.togglePlay(); this.updatePlayIcon(); });
        safeOn('#rewindBtn', 'click', () => { PlayerState.seekRelative(-TrvzstConfig.skipSeconds); this.showSkip('left'); });
        safeOn('#forwardBtn', 'click', () => { PlayerState.seekRelative(TrvzstConfig.skipSeconds); this.showSkip('right'); });
        safeOn('#prevVideoBtn', 'click', () => PlayerState.playPrevInQueue?.());
        safeOn('#nextVideoBtn', 'click', () => PlayerState.playNextInQueue?.());
        PlayerState.updateNavigationButtons?.();

        this._addChapterButtons();

        safeOn('#mute-btn', 'click', () => { PlayerState.toggleMute(); this.updateMuteIcon(); this.updateVolumeWheel(); });
        safeOn('#loopBtn', 'click', () => PlayerState.toggleLoop());
        safeOn('#cinemaBtn', 'click', () => PlayerState.toggleCinemaMode());

        // FIX: #moreBtn/#moreMenu (menú de controles adicionales para
        // pantallas pequeñas) no tenía ningún manejador en todo el
        // ecosistema. Cada item dispara el clic del botón real
        // correspondiente para no duplicar lógica.
        const moreBtn = $('#moreBtn');
        const moreMenu = $('#moreMenu');
        if (moreBtn && moreMenu) {
            const closeMoreMenu = () => { moreMenu.hidden = true; moreBtn.setAttribute('aria-expanded', 'false'); };
            this._trackGlobal(moreBtn, 'click', (e) => {
                e.stopPropagation();
                const willOpen = moreMenu.hidden;
                moreMenu.hidden = !willOpen;
                moreBtn.setAttribute('aria-expanded', String(willOpen));
            });
            [
                ['#moreLoop', '#loopBtn'],
                ['#moreBookmark', '#bookmark-btn'],
                ['#moreNerd', '#nerdBtn'],
                ['#moreMiniPlayer', '#miniPlayerBtn']
            ].forEach(([itemSel, targetSel]) => {
                safeOn(itemSel, 'click', () => {
                    document.querySelector(targetSel)?.click();
                    closeMoreMenu();
                });
            });
            safeOn('#autoSubsBtn', 'click', () => { this._toggleAutoSubtitles(); closeMoreMenu(); });
            this._trackGlobal(document, 'click', (e) => {
                if (!moreMenu.hidden && !moreMenu.contains(e.target) && e.target !== moreBtn) closeMoreMenu();
            });
        }
        safeOn('#fsBtn', 'click', () => PlayerState.toggleFullscreen());
        safeOn('#themeBtn', 'click', () => { PlayerState.toggleTheme(); this.updateThemeIcon(); });

        // â”€â”€ BOTÃ“N HIDE CONTROLS: comportamiento dual â”€â”€
        const hideBtn = document.querySelector('#hideControlsBtn');
        if (hideBtn) {
            hideBtn.addEventListener('click', () => {
                PlayerState.toggleHideControls();
                const icon = this._ic(hideBtn);
                if (icon) icon.textContent = PlayerState.hideControls ? 'visibility' : 'visibility_off';
            });
            hideBtn.addEventListener('dblclick', (e) => {
                e.stopPropagation();
                this.showHideControlsPanel();
            });
        }

        safeOn('#miniPlayerBtn', 'click', () => this.togglePictureInPicture());

        // Modo Cine (Eliminado, era redundante con el diseÃ±o base)

        p.addEventListener('mousemove', e => {
            if (PlayerState.hideControls && e.clientY > p.getBoundingClientRect().bottom - 80)
                PlayerState.showControlsTemp();
        });

        safeOn('#subtitleToggleBtn', 'click', () => this.toggleSubtitles());
        const langSelect = $('#subtitleLangSelect');
        if (langSelect) langSelect.addEventListener('change', e => {
            // YouTube mode: handle language code directly
            if (PlayerState._youtubeMode) {
                const lang = e.target.value;
                PlayerState.setYouTubeCaptionLang(lang);
                this.updateSubtitleButtons();
                this.showToast('Idioma: ' + (lang || 'Desactivados'), 1500);
            } else {
                // Native video mode: handle index
                const ni = parseInt(e.target.value, 10);
                if (!isNaN(ni) && ni !== this.currentSubtitleIndex) this.changeLanguageByIndex(ni);
            }
        });
        safeOn('#subtitleTestBtn', 'click', () => this.testSubtitles());

        safeOn('#debugModeBtn', 'click', () => {
            TrvzstConfig.debugMode = !TrvzstConfig.debugMode;
            // [SYNC 5.1] sz_debug â†’ sz_debug
            localStorage.setItem('sz_debug', TrvzstConfig.debugMode);
            document.body.classList.toggle('debug-mode', TrvzstConfig.debugMode);
            // [FEATURE 5.9] Arrancar o parar el panel de debug al pulsar el botÃ³n
            if (TrvzstConfig.debugMode) {
                PlayerState.startDebugPanel?.();
            } else {
                PlayerState.stopDebugPanel?.();
            }
            this.showToast(TrvzstConfig.debugMode ? 'ðŸž Debug activado' : 'Debug desactivado', 2000);
        });

        // â”€â”€ â­ NUEVOS LISTENERS â”€â”€
        safeOn('#bookmarksModalBtn', 'click', () => {
            this.showBookmarksModal();
        });

        safeOn('#watchPartyBtn', 'click', () => {
            if (typeof PlayerSupabase !== 'undefined' && PlayerSupabase.showWatchPartyModal) {
                PlayerSupabase.showWatchPartyModal();
            } else {
                this.showToast('Watch Party no disponible', 2000);
            }
        });

        // â”€â”€ INFO modal â”€â”€
        safeOn('#infoModalBtn', 'click', () => this.showInfoModal());
        safeOn('#infoModalClose', 'click', () => { document.querySelector('#infoModal').hidden = true; });
        safeOn('#infoModalCloseBtn', 'click', () => { document.querySelector('#infoModal').hidden = true; });
        document.querySelector('#infoModal .modal-backdrop')?.addEventListener('click', () => {
            document.querySelector('#infoModal').hidden = true;
        });

        // â”€â”€ TESTING PLAYGROUND MEJORADO â”€â”€
        safeOn('#testingBtn', 'click', () => this.showTestingPlayground());
        safeOn('#testingClose', 'click', () => { document.querySelector('#testingModal').hidden = true; });
        document.querySelector('#testingModal .modal-backdrop')?.addEventListener('click', () => {
            document.querySelector('#testingModal').hidden = true;
        });

        // â”€â”€ NOTIFICACIÃ“N PERSONALIZADA â”€â”€
        const _notifyDefaults = () => ({
            color:  localStorage.getItem('sz_test_notify_color')  || '#f59e0b',
            text:   localStorage.getItem('sz_test_notify_text')   || 'Esto es una prueba',
            icon:   localStorage.getItem('sz_test_notify_icon')   || 'info',
            format: localStorage.getItem('sz_test_notify_format') || 'material-icons-round'
        });

        // Restaurar valores guardados al abrir el modal
        TrvsztEvents?.on?.('testing:open', () => {
            const d = _notifyDefaults();
            const colorEl  = document.querySelector('#testNotifyColor');
            const textEl   = document.querySelector('#testNotifyMsg');
            const iconEl   = document.querySelector('#testNotifyIcon');
            const formatEl = document.querySelector('#testNotifyIconFormat');
            if (colorEl)  colorEl.value  = d.color;
            if (textEl)   textEl.value   = d.text;
            if (iconEl)   iconEl.value   = d.icon;
            if (formatEl) formatEl.value = d.format;
            _updateIconPreview();
        });

        // Vista previa del icono en tiempo real
        const _updateIconPreview = () => {
            const icon   = document.querySelector('#testNotifyIcon')?.value   || 'info';
            const format = document.querySelector('#testNotifyIconFormat')?.value || 'material-icons-round';
            const color  = document.querySelector('#testNotifyColor')?.value  || '#f59e0b';
            const previewEl = document.querySelector('#testNotifyIconPreviewIcon');
            if (!previewEl) return;
            previewEl.className = format;
            previewEl.textContent = icon;
            previewEl.style.color = color;
            previewEl.style.fontSize = '1.1rem';
        };
        document.querySelector('#testNotifyIcon')?.addEventListener('input', _updateIconPreview);
        document.querySelector('#testNotifyIconFormat')?.addEventListener('change', _updateIconPreview);
        document.querySelector('#testNotifyColor')?.addEventListener('input', _updateIconPreview);

        // Enviar notificaciÃ³n
        document.querySelector('#testNotifyBtn')?.addEventListener('click', () => {
            const msg    = document.querySelector('#testNotifyMsg')?.value      || 'NotificaciÃ³n de prueba';
            const color  = document.querySelector('#testNotifyColor')?.value    || '#f59e0b';
            const icon   = document.querySelector('#testNotifyIcon')?.value     || 'info';
            const format = document.querySelector('#testNotifyIconFormat')?.value || 'material-icons-round';
            if (window.PlayerFeatures) {
                window.PlayerFeatures.showCustomNotification(msg, color, icon, format);
            } else {
                window.showTrvzstNotify?.(msg, 'info');
            }
            const result = document.querySelector('#testResult');
            if (result) result.textContent = 'âœ… NotificaciÃ³n enviada';
        });

        // Helper para animaciÃ³n de botÃ³n guardado
        const _flashSaved = (btn) => {
            if (!btn) return;
            btn.classList.add('saved');
            setTimeout(() => btn.classList.remove('saved'), 1200);
        };

        // Guardar color
        document.querySelector('#testNotifySaveColor')?.addEventListener('click', () => {
            const val = document.querySelector('#testNotifyColor')?.value;
            // [SYNC 5.1] sz_test_notify_color â†’ sz_test_notify_color
            if (val) { localStorage.setItem('sz_test_notify_color', val); _flashSaved(document.querySelector('#testNotifySaveColor')); window.showTrvzstNotify?.(`ðŸŽ¨ Color guardado: ${val}`, 'success'); }
        });

        // Guardar texto
        document.querySelector('#testNotifySaveText')?.addEventListener('click', () => {
            const val = document.querySelector('#testNotifyMsg')?.value;
            // [SYNC 5.1] sz_test_notify_text â†’ sz_test_notify_text
            if (val) { localStorage.setItem('sz_test_notify_text', val); _flashSaved(document.querySelector('#testNotifySaveText')); window.showTrvzstNotify?.('ðŸ’¬ Texto guardado', 'success'); }
        });

        // Guardar icono
        document.querySelector('#testNotifySaveIcon')?.addEventListener('click', () => {
            const val = document.querySelector('#testNotifyIcon')?.value;
            // [SYNC 5.1] sz_test_notify_icon â†’ sz_test_notify_icon
            if (val) { localStorage.setItem('sz_test_notify_icon', val); _flashSaved(document.querySelector('#testNotifySaveIcon')); window.showTrvzstNotify?.(`â­ Icono guardado: ${val}`, 'success'); }
        });

        // Guardar formato de icono
        document.querySelector('#testNotifySaveFormat')?.addEventListener('click', () => {
            const val = document.querySelector('#testNotifyIconFormat')?.value;
            // [SYNC 5.1] sz_test_notify_format â†’ sz_test_notify_format
            if (val) { localStorage.setItem('sz_test_notify_format', val); _flashSaved(document.querySelector('#testNotifySaveFormat')); window.showTrvzstNotify?.(`ðŸŽ­ Formato guardado: ${val}`, 'success'); }
        });

        // â”€â”€ SUBTÃTULOS â”€â”€
        document.querySelector('#testSubsFile')?.addEventListener('change', (e) => {
            const file = e.target.files[0]; if (!file) return;
            const reader = new FileReader();
            reader.onload = (ev) => {
                const textarea = document.querySelector('#testSubsContent');
                if (textarea) textarea.value = ev.target.result;
                const result = document.querySelector('#testResult');
                if (result) result.textContent = `ðŸ“„ Archivo cargado: ${file.name}`;
            };
            reader.readAsText(file);
        });

        document.querySelector('#testSubsApply')?.addEventListener('click', () => {
            const content = document.querySelector('#testSubsContent')?.value || '';
            if (!content.trim()) { window.showTrvzstNotify?.('Introduce o carga un subtÃ­tulo primero.', 'error'); return; }
            if (window.PlayerFeatures) {
                window.PlayerFeatures.loadExternalSubtitle(content, 'Personalizado');
                const result = document.querySelector('#testResult');
                if (result) result.textContent = 'ðŸ“„ SubtÃ­tulos personalizados aplicados';
            }
        });

        // â”€â”€ VIDEO EXTERNO: archivo local â”€â”€
        let selectedVideoFile = null;
        document.querySelector('#testVideoFile')?.addEventListener('change', (e) => {
            const file = e.target.files[0];
            if (file) {
                selectedVideoFile = file;
                const result = document.querySelector('#testResult');
                if (result) result.textContent = `ðŸŽ¬ Archivo seleccionado: ${file.name}`;
                const titleInput = document.querySelector('#testVideoTitle');
                if (titleInput && !titleInput.value) titleInput.value = file.name.replace(/\.[^.]+$/, '');
            }
        });

        document.querySelector('#testVideoApply')?.addEventListener('click', () => {
            if (!selectedVideoFile) { window.showTrvzstNotify?.('Selecciona un archivo de video primero.', 'error'); return; }
            const title = document.querySelector('#testVideoTitle')?.value || selectedVideoFile.name.replace(/\.[^.]+$/, '');
            const desc  = document.querySelector('#testVideoDesc')?.value  || '';
            if (window.PlayerFeatures) {
                window.PlayerFeatures.loadExternalVideo(selectedVideoFile, title, desc);
                const result = document.querySelector('#testResult');
                if (result) result.textContent = `ðŸŽ¬ Archivo "${title}" cargado`;
            }
            selectedVideoFile = null;
            const fi = document.querySelector('#testVideoFile'); if (fi) fi.value = '';
        });

        // â”€â”€ VIDEO EXTERNO: URL directa (NUEVO) â”€â”€
        document.querySelector('#testVideoUrlApply')?.addEventListener('click', () => {
            const urlInput = document.querySelector('#testVideoUrl');
            const url = urlInput?.value?.trim();
            if (!url) { window.showTrvzstNotify?.('Introduce una URL de video vÃ¡lida.', 'error'); return; }

            const title = document.querySelector('#testVideoTitle')?.value ||
                          url.split('/').pop()?.split('?')[0] || 'Video externo';
            const desc  = document.querySelector('#testVideoDesc')?.value || '';

            const v = PlayerState.video;
            if (!v) { window.showTrvzstNotify?.('No se encontrÃ³ el reproductor.', 'error'); return; }

            // Guardar estado original si no se ha guardado
            if (window.PlayerFeatures) {
                if (!PlayerFeatures._originalVideoSrc) {
                    PlayerFeatures._originalVideoSrc  = v.currentSrc || v.src || '';
                    PlayerFeatures._originalVideoTitle = CURRENT_VIDEO.title || '';
                    PlayerFeatures._originalVideoDesc  = CURRENT_VIDEO.desc  || '';
                }
                PlayerFeatures._externalVideoOverride = { title, desc };
            }

            // Cargar URL directamente en el elemento video
            v.src = url;
            v.load();
            v.play().catch(err => {
                window.showTrvzstNotify?.(`No se pudo reproducir: ${err.message}`, 'error');
                TrvzstLogger?.warn('Video URL externo â€” error:', err.message);
            });

            // Actualizar UI
            const titleEl   = document.querySelector('#infoModalTitleText');
            const navbarMeta = document.querySelector('#navbarMeta');
            if (titleEl)    titleEl.textContent    = title;
            if (navbarMeta) navbarMeta.textContent  = `ðŸ”— ${title}`;
            document.title = `${title} â€” Trvzst`;

            v.addEventListener('loadedmetadata', () => {
                const durEl = document.querySelector('#infoModalDuration');
                const resEl = document.querySelector('#infoModalResolution');
                if (durEl) durEl.textContent = PlayerControls.fmt(v.duration);
                if (resEl) resEl.textContent = v.videoWidth ? `${v.videoWidth}Ã—${v.videoHeight}` : '--';
                window.showTrvzstNotify?.(`ðŸ”— Reproduciendo: ${title}`, 'success');
            }, { once: true });

            v.addEventListener('error', () => {
                window.showTrvzstNotify?.('Error al cargar la URL. Comprueba CORS y que sea un enlace directo al archivo.', 'error');
            }, { once: true });

            const result = document.querySelector('#testResult');
            if (result) result.textContent = `ðŸ”— URL cargada: ${url.slice(0, 60)}â€¦`;
        });

        // Enter en el campo URL activa la carga
        document.querySelector('#testVideoUrl')?.addEventListener('keydown', e => {
            if (e.key === 'Enter') document.querySelector('#testVideoUrlApply')?.click();
        });

        // â”€â”€ RESTAURAR ORIGINAL â”€â”€
        document.querySelector('#testResetBtn')?.addEventListener('click', () => {
            if (window.PlayerFeatures) {
                window.PlayerFeatures.resetToOriginalVideo();
                const result = document.querySelector('#testResult');
                if (result) result.textContent = 'â†º Original restaurado';
            } else {
                const vr = PlayerState.video;
                if (vr) { const src = vr.querySelector('source')?.src || CURRENT_VIDEO.src; vr.src = src; vr.load(); vr.play().catch(() => {}); }
            }
        });

        // â”€â”€ Barra de progreso â”€â”€
        const bar = $('#progress-bar');
        if (bar) {
            bar.style.touchAction = 'none';
            bar.addEventListener('input', () => {
                if (!v.duration) return;
                const pct = parseFloat(bar.value);
                const t = (pct / 100) * v.duration;
                const cur = $('#current-time'); if (cur) cur.textContent = this.fmt(t);
                const pf = $('#progressFill'); if (pf) pf.style.width = pct + '%';
                // [UI v6] Scrubbing: respuesta 1:1 sin transiciÃ³n + handle activo
                const track = $('#progressTrack');
                track?.classList.add('scrubbing');
                track?.style.setProperty('--progress-pct', pct + '%');
            });
            bar.addEventListener('change', () => {
                if (v.duration) {
                    const pct = parseFloat(bar.value);
                    const t = (pct / 100) * v.duration;
                    PlayerState.seek(t);
                }
                $('#progressTrack')?.classList.remove('scrubbing');
            });
        }

        const progressTrack = $('#progressTrack');
        if (progressTrack) {
            progressTrack.addEventListener('mousemove', e => {
                if (!v.duration) return;
                const rect = progressTrack.getBoundingClientRect();
                const pct = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
                const tt = $('#timeTooltip');
                if (tt) { tt.textContent = this.fmt(pct * v.duration); tt.style.left = (pct * 100) + '%'; tt.classList.add('visible'); }
                window.PlayerFeatures?.updateThumbSprite(e);
            });
            progressTrack.addEventListener('mouseleave', () => {
                $('#timeTooltip')?.classList.remove('visible');
                const ts = $('#thumbnailSprite'); if (ts) ts.hidden = true;
            });
        }

        // Volumen
        const volSlider = $('#volume-slider');
        if (volSlider) {
            volSlider.addEventListener('input', () => {
                PlayerState.setVolume(parseInt(volSlider.value) / 100);
                this.updateVolumeWheel();
            });
        }

        // Volumen (slider tablet/mÃ³vil)
        const vstI = $('#volumeSliderTabletInput');
        if (vstI) {
            vstI.addEventListener('input', () => {
                PlayerState.setVolume(parseInt(vstI.value) / 100);
                this.updateVolumeWheel();
            });
        }

        const vw = $('#volumeWheel'), vwv = $('#volumeWheelValue');
        if (vw) {
            vw.addEventListener('click', () => { PlayerState.toggleMute(); this.updateMuteIcon(); this.updateVolumeWheel(); });
            let _vwScrolling = false;
            vw.addEventListener('wheel', e => {
                e.preventDefault();
                if (_vwScrolling) return;
                _vwScrolling = true;
                requestAnimationFrame(() => {
                    PlayerState.setVolume(Math.min(2, Math.max(0, PlayerState.volume + (e.deltaY < 0 ? TrvzstConfig.volumeStep : -TrvzstConfig.volumeStep))));
                    this.updateMuteIcon(); this.updateVolumeWheel();
                    setTimeout(() => _vwScrolling = false, 50);
                });
            }, { passive: false });
            // [A11Y] Operable por teclado: el slider tiene tabindex y role="slider".
            vw.addEventListener('keydown', e => {
                const step = TrvzstConfig.volumeStep || 0.05;
                let vol = null;
                if (e.key === 'ArrowUp' || e.key === 'ArrowRight') vol = Math.min(2, PlayerState.volume + step);
                else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') vol = Math.max(0, PlayerState.volume - step);
                else if (e.key === 'Home') vol = 2;
                else if (e.key === 'End') vol = 0;
                else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); PlayerState.toggleMute(); this.updateMuteIcon(); this.updateVolumeWheel(); return; }
                else return;
                e.preventDefault();
                PlayerState.setVolume(vol);
                this.updateMuteIcon(); this.updateVolumeWheel();
            });
        }
        if (vwv) vwv.addEventListener('dblclick', e => { e.preventDefault(); this._startVolumeEdit(vwv); });

        p.addEventListener('click', e => {
            if (e.target.closest('.controls-bar,.play-overlay,.diag-btn,.hide-controls-btn')) return;
            PlayerState.togglePlay(); this.updatePlayIcon();
        });

        this._brightnessOverlay = document.createElement('div');
        this._brightnessOverlay.className = 'brightness-overlay';
        p.appendChild(this._brightnessOverlay);

        // [SYNC 5.1] sz_brightness â†’ sz_brightness
        const savedBrightness = localStorage.getItem('sz_brightness');
        if (savedBrightness !== null) {
            const val = parseFloat(savedBrightness);
            if (!isNaN(val) && val >= 0 && val <= 1) {
                this._setBrightness(val);
                const s = document.querySelector('#s-brightness');
                if (s) s.value = val;
            }
        }

        this._initSleepTimerIndicator();
        this._initDragDropSubtitles(p);

        this._initKeyboardShortcuts(v);
        this._initTouchGestures(p);
        this._initSettingsButton(); // Ahora siempre asigna evento
        this._initSettingsModal(); // Inicializar modal de ajustes clÃ¡sicos
        this._initCopyTimestamp();
        this._initNotifications();
        this._initHistoryModal();
        this._initBookmarksModal();
        this._initPlaylistModal();

        // â”€â”€ Eventos globales â”€â”€
        TrvsztEvents?.on?.('playback:play', () => { this.updatePlayIcon(); this._startSubsPolling(); this._lastBufPct = 0; });
        TrvsztEvents?.on?.('playback:pause', () => this.updatePlayIcon());
        TrvsztEvents?.on?.('volume:change', () => { this.updateMuteIcon(); this.updateVolumeWheel(); });
        TrvsztEvents?.on?.('speed:change', () => { this.updateSpeedBadge(); const ss = $('#speed-select'); if (ss) ss.value = PlayerState.speed; });
        TrvsztEvents?.on?.('subtitle:change', () => this.updateSubtitleUI());
        TrvsztEvents?.on?.('video:change', () => { this._lastBufPct = 0; });
        TrvsztEvents?.on?.('chapters:loaded', () => window.PlayerFeatures?.renderChapterMarks?.());
        TrvsztEvents?.on?.('pitch:change', ({ pitch }) => {
            const slider = $('#s-pitch'), label = $('#s-pitch-val');
            if (slider) slider.value = Math.round((pitch || 1) * 100);
            if (label)  label.textContent = (pitch || 1).toFixed(2) + 'x';
        });
        TrvsztEvents?.on?.('theater:change', ({ theater }) => {
            const btn = $('#theaterBtn');
            if (btn) {
                btn.setAttribute('aria-pressed', theater ? 'true' : 'false');
                btn.classList.toggle('active', theater);
            }
        });

        TrvsztEvents?.on?.('theme:change', () => {
            this.updateThemeIcon();
            // Soporte material-icons-round (DP) y material-icons (otras instancias)
            document.querySelectorAll(
                '.navbar-btn .material-icons-round, .navbar-btn .material-icons,' +
                '.ctrl-btn .material-icons-round, .ctrl-btn .material-icons'
            ).forEach(icon => { icon.style.color = ''; });
        });

        this._trackGlobal(document, 'visibilitychange', () => {
            if (typeof TrvzstConfig === 'undefined' || !TrvzstConfig.autoPiP) return;
            if (document.hidden && !v.paused && document.pictureInPictureEnabled && !document.pictureInPictureElement)
                v.requestPictureInPicture().catch(() => {});
        });

        this._trackGlobal(window, 'orientationchange', () => {
            clearTimeout(this._orientationTimer);
            this._orientationTimer = setTimeout(() => {
                window.applyScreenClasses?.();
                window.applyDeviceLayout?.();
                this._domRefs = null;
                this.updateProgress();
            }, 300);
        });

        this._trackGlobal(document, 'fullscreenchange', () => {
            const isFullscreen = !!document.fullscreenElement;
            document.body.classList.toggle('fullscreen-mode', isFullscreen);
            const overlay = document.querySelector('#subtitleOverlay');
            const controls = document.querySelector('#controlsBar');
            const navbar = document.querySelector('#navbar');
            if (isFullscreen) {
                overlay?.classList.add('fullscreen');
                controls?.classList.add('fullscreen');
                navbar?.classList.add('hidden');
            } else {
                overlay?.classList.remove('fullscreen');
                controls?.classList.remove('fullscreen');
                navbar?.classList.remove('hidden');
            }
        });

        this.updateAllUI();
        this.populateKbdGrid();

        this._applyLightMode();

        v.addEventListener('play', () => this.updatePlayIcon());
        v.addEventListener('pause', () => this.updatePlayIcon());

        setTimeout(() => {
            this.resetSubtitles({ fullReset: true });
            this.initSubtitles();
            if (!v.paused && this.subtitleTracks.length > 0) {
                this.subtitlesEnabled = true;
                this.applySubtitleState();
                this._startSubsPolling();
            }
        }, 500);

        // [SYNC 5.1] sz_hide_options â†’ sz_hide_options
        const hideOpts = this._safeParse(localStorage.getItem('sz_hide_options'), {});
        Object.keys(hideOpts).forEach(sel => {
            const el = document.querySelector(sel);
            if (el) el.style.display = hideOpts[sel] ? '' : 'none';
        });

        // [SYNC 5.1] sz_custom_theme â†’ sz_custom_theme
        const customTheme = this._safeParse(localStorage.getItem('sz_custom_theme'), {});
        if (customTheme.btnColor) document.documentElement.style.setProperty('--custom-btn-bg', customTheme.btnColor);
        if (customTheme.btnHover) document.documentElement.style.setProperty('--custom-btn-hover', customTheme.btnHover);
        if (customTheme.textColor) document.documentElement.style.setProperty('--custom-text-color', customTheme.textColor);
        if (customTheme.progressColor) document.documentElement.style.setProperty('--custom-progress-color', customTheme.progressColor);
        if (customTheme.subText) {
            const overlay = document.querySelector('#subtitleOverlay');
            if (overlay) overlay.dataset.customText = customTheme.subText;
        }
        if (customTheme.username) {
            const nameEl = document.querySelector('#navbarUsername');
            if (nameEl) nameEl.textContent = customTheme.username;
        }

        // [SYNC 5.1] sz_notify_stacking â†’ sz_notify_stacking
        this._notifyStacking = localStorage.getItem('sz_notify_stacking') === 'true';

        TrvzstLogger?.log('âœ… PlayerControls v6.2 (claves unificadas sz_*)');
        console.log('âœ… PlayerControls v6.2 (claves unificadas sz_*)');
    },

    destroy() {
        this._globalListeners.forEach(l => {
            try { l.target.removeEventListener(l.ev, l.fn, l.opts); } catch {}
        });
        this._globalListeners = [];
        if (this._volumeAriaAnnounce) { this._volumeAriaAnnounce.remove(); this._volumeAriaAnnounce = null; }
        if (this._speedAriaAnnounce) { this._speedAriaAnnounce.remove(); this._speedAriaAnnounce = null; }
        if (this._speechRecognition) { try { this._speechRecognition.stop(); } catch {} this._speechRecognition = null; }
        if (this._brightnessIndicator) { this._brightnessIndicator.remove(); this._brightnessIndicator = null; }
        if (this._dragListeners) {
            const p = PlayerState.player;
            if (p) {
                p.removeEventListener('dragover', this._dragListeners.handleDragOver);
                p.removeEventListener('dragenter', () => {});
                p.removeEventListener('dragleave', this._dragListeners.handleDragLeave);
                p.removeEventListener('drop', this._dragListeners.handleDrop);
            }
            this._dragListeners = null;
        }
        clearTimeout(this._brightnessTimer);
        clearTimeout(this._orientationTimer);
        clearTimeout(this._brightnessSaveTimer);
        TrvzstLogger?.log('PlayerControls v6.2 destruido');
    }
};

window.PlayerControls = PlayerControls;
console.log('âœ… PlayerControls v6.2 (claves unificadas sz_*)');
// [LOG 5.21] Log de mÃ³dulo con formato estÃ¡ndar
console.log(`Exito; player-controls.js; Motivo; PlayerControls inicializado; Hora; ${new Date().toLocaleTimeString()}`);