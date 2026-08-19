// ═══════════════════════════════════════════════════════════════
// TRVZST SMART — Fase 5 (identidad propia, sin copiar Netflix)
// · Continuar viendo inteligente (progreso + recencia)
// · Faros de tiempo (marcas en la barra: reanudación + capítulos clicables)
// · Modo Detalle (panel lateral: sinopsis, estadísticas, subtítulos)
// · Centro de actividad (historial, favoritos, marcadores, progreso)
// · Modo TV inmersivo (interfaz limpia para televisores)
// · Perfil de rendimiento (extensión de la detección automática)
// · Cola dinámica (reordena la cola: continuar → sin empezar → terminados)
// Todos los bloques van en try/catch: un fallo nunca rompe el reproductor.
// ═══════════════════════════════════════════════════════════════
(function () {
    'use strict';
    if (typeof window === 'undefined') return;

    const Smart = {
        _ready: false,
        _chipEl: null,
        _faroEl: null,
        _dynamicQueue: true,
        _originalQueue: null,
        _tvBtnWired: false,

        // ── utilidades ──
        _esc(s) {
            return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
        },
        // Traducción con fallback en español si `__()` no está disponible o la clave falta
        _L: {
            smart_continue: 'Continuar: ',
            smart_resume_from: 'Reanudar desde ',
            smart_queue_reordered: '🎯 Cola reordenada: lo pendiente primero',
            smart_no_description: 'Sin descripción para este video.',
            smart_duration: 'Duración',
            smart_resolution: 'Resolución',
            smart_speed: 'Velocidad',
            smart_volume: 'Volumen',
            smart_format: 'Formato',
            smart_no_subtitles: 'Este video no tiene pistas de subtítulos.',
            smart_track: 'Pista ',
            smart_no_history: 'Todavía no has visto nada.',
            smart_no_favorites: 'Sin favoritos todavía.',
            smart_no_bookmarks: 'Sin marcadores guardados.',
            smart_no_progress: 'Sin progresos guardados.',
            smart_mark: 'marca',
            smart_marks: 'marcas',
            smart_current: ' · actual',
            smart_done: ' · terminado',
            smart_tv_on: '📺 Modo TV inmersivo',
            smart_tv_off: 'Modo TV desactivado',
            smart_perf_low: '⚡ Perfil de rendimiento bajo activado',
            smart_perf_normal: 'Perfil de rendimiento normal',
            smart_center_title: 'Centro de actividad',
            smart_synopsis: 'Sinopsis',
            smart_stats: 'Estadísticas',
            smart_progress: 'Progreso',
            smart_detail_label: 'Modo detalle',
            smart_tv_label: 'Modo TV inmersivo',
            favorites: 'Favoritos',
            smart_voice_on: '🎤 Control por voz activado',
            smart_voice_off: 'Control por voz desactivado',
            smart_voice_unsupported: 'Voz no soportada en este navegador',
            smart_frames: 'Fotogramas',
            smart_dropped: 'Perdidos',
            smart_buffer: 'Buffer',
            smart_profile: 'Perfil',
            smart_debug_on: '🐞 Modo debug activado',
            smart_debug_off: 'Modo debug desactivado',
            smart_exported: '📦 Configuración exportada'
        },
        _t(key) {
            try { if (typeof window.__ === 'function' && window.__(key) !== key) return window.__(key); } catch (e) {}
            return this._L[key] != null ? this._L[key] : key;
        },
        _fmt(t) {
            try { if (window.PlayerControls && typeof window.PlayerControls.fmt === 'function') return window.PlayerControls.fmt(t); } catch (e) {}
            t = Math.max(0, Math.floor(t || 0));
            const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
            return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
        },
        _loadVideo(id) {
            if (typeof VIDEO_QUEUE === 'undefined' || !Array.isArray(VIDEO_QUEUE)) return false;
            const idx = VIDEO_QUEUE.findIndex(v => v && v.id === id);
            if (idx < 0) return false;
            try {
                window.PlayerState.loadVideoFromQueue(idx);
                window.PlayerState.play && window.PlayerState.play();
                return true;
            } catch (e) {
                console.warn('[TrvzstSmart] loadVideo:', e && e.message);
                return false;
            }
        },
        _notify(msg, type, ms) {
            try { window.showTrvzstNotify && window.showTrvzstNotify(msg, type || 'info', ms || 4000); } catch (e) {}
        },

        // ═══════════════════════════════════════════════════════════
        // COLACIÓN DINÁMICA — continuar primero, terminados al final
        // ═══════════════════════════════════════════════════════════
        reorderQueue(force) {
            try {
                if (typeof VIDEO_QUEUE === 'undefined' || !Array.isArray(VIDEO_QUEUE)) return;
                if (VIDEO_QUEUE.length < 2) return;
                if (!this._dynamicQueue) { this._restoreQueue(); return; }
                if (this._queueReordered && !force) return;

                if (!this._originalQueue) {
                    this._originalQueue = VIDEO_QUEUE.slice();
                }

                const rank = v => {
                    let p = null;
                    try { p = window.PlayerStorage && PlayerStorage.loadProgress(v && v.id); } catch (e) {}
                    const t = p && p.currentTime, d = p && p.duration;
                    const pct = d && t != null ? t / d : 0;
                    if (pct > 0.05 && pct < 0.92) return { st: 0, pct };  // a medias → continuar
                    if (pct >= 0.92) return { st: 2, pct };               // casi terminado → al final
                    return { st: 1, pct: 0 };                              // sin empezar
                };

                const hasSignal = VIDEO_QUEUE.some(v => rank(v).st === 0);
                if (!hasSignal) return; // sin datos de progreso, no tocar el orden

                VIDEO_QUEUE.sort((a, b) => {
                    const A = rank(a), B = rank(b);
                    return A.st - B.st || B.pct - A.pct;
                });

                this._queueReordered = true;
                console.log('[TrvzstSmart] Cola dinámica activada: continuar → sin empezar → terminados');
                this._notify(this._t('smart_queue_reordered'), 'info', 3500);
            } catch (e) {
                console.warn('[TrvzstSmart] reorderQueue:', e && e.message);
            }
        },
        _restoreQueue() {
            if (this._originalQueue && typeof VIDEO_QUEUE !== 'undefined') {
                VIDEO_QUEUE.length = 0;
                this._originalQueue.forEach(v => VIDEO_QUEUE.push(v));
                this._queueReordered = false;
                console.log('[TrvzstSmart] Orden original de la cola restaurado');
            }
        },
        setDynamicQueue(enabled) {
            this._dynamicQueue = !!enabled;
            try { localStorage.setItem('sz_dynamic_queue', this._dynamicQueue ? '1' : '0'); } catch (e) {}
            this._queueReordered = false;
            this.reorderQueue(true);
        },

        // ═══════════════════════════════════════════════════════════
        // CONTINUAR VIENDO INTELIGENTE — chip flotante
        // ═══════════════════════════════════════════════════════════
        _setupContinueChip() {
            if (this._chipEl) return;
            const chip = document.createElement('button');
            chip.type = 'button';
            chip.className = 'smart-continue-chip';
            chip.id = 'smartContinueChip';
            chip.hidden = true;
            document.body.appendChild(chip);
            this._chipEl = chip;
        },
        async _maybeContinue() {
            try {
                const chip = this._chipEl;
                if (!chip) return;
                if (!window.PlayerStorage || !window.PlayerState) return;
                const hist = await PlayerStorage.getHistory();
                if (!Array.isArray(hist) || !hist.length) { chip.hidden = true; return; }
                const curId = window.PlayerState.getVideoId();
                const cands = [];
                for (const h of hist) {
                    if (!h || !h.id || h.id === curId) continue;
                    let p = null;
                    try { p = PlayerStorage.loadProgress(h.id); } catch (e) {}
                    const d = p && p.duration, t = p && p.currentTime;
                    const pct = d && t != null ? t / d : 0;
                    if (pct < 0.05 || pct >= 0.92) continue;
                    cands.push({ id: h.id, title: h.title || h.id, pct, when: h.watchedAt || 0 });
                }
                cands.sort((a, b) => (b.when || 0) - (a.when || 0) || (b.pct - a.pct));
                const best = cands[0];
                if (!best) { chip.hidden = true; return; }
                if (typeof VIDEO_QUEUE === 'undefined' || !VIDEO_QUEUE.some(v => v && v.id === best.id)) {
                    chip.hidden = true; return; // solo cuando podemos cambiar de video
                }
                chip.innerHTML =
                    `<span class="smart-continue-icon" aria-hidden="true">▶</span>` +
                    `<span class="smart-continue-title">${this._esc(this._t('smart_continue'))}<b>${this._esc(best.title)}</b></span>` +
                    `<span class="smart-continue-pct">${Math.round(best.pct * 100)}%</span>`;
                chip.hidden = false;
                if (!chip._wired) {
                    chip._wired = true;
                    chip.addEventListener('click', () => {
                        this._loadVideo(best.id);
                        chip.hidden = true;
                    });
                }
            } catch (e) {
                console.warn('[TrvzstSmart] continue:', e && e.message);
                if (this._chipEl) this._chipEl.hidden = true;
            }
        },

        // ═══════════════════════════════════════════════════════════
        // FAROS DE TIEMPO — reanudación + capítulos clicables
        // ═══════════════════════════════════════════════════════════
        _setupFaros() {
            const track = document.getElementById('progressTrack');
            if (!track) return;
            if (!track._smartChapterClick) {
                track._smartChapterClick = true;
                track.addEventListener('click', e => {
                    const m = e.target && e.target.closest ? e.target.closest('.chapter-marker') : null;
                    if (!m || !window.PlayerState || !PlayerState.chapters) return;
                    const markers = track.querySelectorAll('.chapter-marker');
                    const i = Array.prototype.indexOf.call(markers, m);
                    const ch = PlayerState.chapters[i];
                    if (ch && typeof ch.time === 'number' && typeof PlayerState.seek === 'function') {
                        PlayerState.seek(ch.time);
                    }
                });
            }
        },
        _clearFaro() {
            if (this._faroEl) {
                try { this._faroEl.remove(); } catch (e) {}
                this._faroEl = null;
            }
        },
        _renderResumeFaro() {
            try {
                this._clearFaro();
                const track = document.getElementById('progressTrack');
                if (!track) return;
                if (!window.PlayerStorage || !window.PlayerState) return;
                const id = window.PlayerState.getVideoId();
                let p = null;
                try { p = PlayerStorage.loadProgress(id); } catch (e) {}
                const dur = PlayerState.getDuration ? PlayerState.getDuration() : 0;
                if (!p || !dur || p.currentTime == null) return;
                const pct = p.currentTime / dur;
                if (pct < 0.02 || pct >= 0.95) return; // inicio/final: el faro no aporta
                const faro = document.createElement('button');
                faro.type = 'button';
                faro.className = 'faro-marker';
                faro.title = this._t('smart_resume_from') + this._fmt(p.currentTime);
                faro.setAttribute('aria-label', faro.title);
                faro.style.left = Math.min(99, pct * 100) + '%';
                faro.addEventListener('click', () => {
                    if (typeof PlayerState.seek === 'function') PlayerState.seek(p.currentTime);
                });
                track.appendChild(faro);
                this._faroEl = faro;
            } catch (e) {
                console.warn('[TrvzstSmart] faro:', e && e.message);
            }
        },

        // ═══════════════════════════════════════════════════════════
        // MODO DETALLE — panel lateral
        // ═══════════════════════════════════════════════════════════
        _setupDetailPanel() {
            const btn = document.getElementById('detailBtn');
            const panel = document.getElementById('detailPanel');
            if (!btn || !panel) return;
            btn.addEventListener('click', () => {
                panel.hidden = !panel.hidden;
                if (!panel.hidden) this._refreshDetail();
            });
            const close = document.getElementById('detailClose');
            if (close) close.addEventListener('click', () => { panel.hidden = true; });
        },
        _refreshDetail() {
            try {
                const v = window.CURRENT_VIDEO || {};
                const tEl = document.getElementById('detailTitle');
                const dEl = document.getElementById('detailDesc');
                if (tEl) tEl.textContent = v.title || (window.PlayerState && PlayerState.getVideoId()) || 'Trvzst';
                if (dEl) dEl.textContent = v.desc || this._t('smart_no_description');
                this._refreshDetailStats(v);
                this._refreshDetailSubs();
            } catch (e) {
                console.warn('[TrvzstSmart] detail:', e && e.message);
            }
        },
        _refreshDetailStats() {
            const stats = document.getElementById('detailStats');
            if (!stats) return;
            const vid = window.PlayerState && PlayerState.video;
            const dur = PlayerState.getDuration ? PlayerState.getDuration() : 0;
            const rows = [
                [this._t('smart_duration'), dur ? this._fmt(dur) : '—'],
                [this._t('smart_resolution'), vid && vid.videoWidth ? `${vid.videoWidth}×${vid.videoHeight}` : '—'],
                [this._t('smart_speed'), (window.PlayerState && PlayerState.speed != null) ? (PlayerState.video && PlayerState.video.playbackRate ? PlayerState.video.playbackRate : PlayerState.speed) + '×' : '—'],
                [this._t('smart_volume'), (window.PlayerState && PlayerState.volume != null) ? Math.round(PlayerState.volume) + '%' : '—'],
                [this._t('smart_format'), vid && vid.src ? String(vid.src.split('.').pop()).split('?')[0].toUpperCase() : '—']
            ];
            stats.innerHTML = rows
                .map(([k, val]) => `<div class="detail-stat"><span>${this._esc(k)}</span><b>${this._esc(val)}</b></div>`)
                .join('');
        },
        _refreshDetailSubs() {
            const subs = document.getElementById('detailSubs');
            if (!subs) return;
            const pc = window.PlayerControls;
            const tracks = pc && Array.isArray(pc.subtitleTracks) ? pc.subtitleTracks : [];
            if (!tracks.length) {
                subs.innerHTML = '<p class="detail-empty">' + this._esc(this._t('smart_no_subtitles')) + '</p>';
                return;
            }
            const cur = pc.currentSubtitleIndex;
            subs.innerHTML = tracks.map((t, i) => {
                const label = (t.getAttribute && (t.getAttribute('label') || t.getAttribute('srclang'))) || (this._t('smart_track') + (i + 1));
                return `<button class="detail-sub${i === cur ? ' current' : ''}" data-i="${i}">${this._esc(label)}</button>`;
            }).join('');
            subs.querySelectorAll('.detail-sub').forEach(b => b.addEventListener('click', () => {
                if (pc && typeof pc.changeLanguageByIndex === 'function') pc.changeLanguageByIndex(Number(b.dataset.i));
                subs.querySelectorAll('.detail-sub').forEach(x => x.classList.remove('current'));
                b.classList.add('current');
            }));
        },

        // ═══════════════════════════════════════════════════════════
        // CENTRO DE ACTIVIDAD — historial, favoritos, marcadores, progreso
        // ═══════════════════════════════════════════════════════════
        _setupActivityCenter() {
            const btn = document.getElementById('activityBtn');
            const modal = document.getElementById('activityModal');
            if (!btn || !modal) return;
            btn.addEventListener('click', () => {
                modal.hidden = !modal.hidden;
                if (!modal.hidden) this._refreshActivity();
            });
            const close = document.getElementById('activityClose');
            if (close) close.addEventListener('click', () => { modal.hidden = true; });
            modal.querySelectorAll('.settings-tab[data-act]').forEach(t => {
                t.addEventListener('click', () => {
                    modal.querySelectorAll('.settings-tab[data-act]').forEach(x => {
                        x.classList.remove('active'); x.setAttribute('aria-selected', 'false');
                    });
                    t.classList.add('active'); t.setAttribute('aria-selected', 'true');
                    modal.querySelectorAll('.activity-panel').forEach(p => p.classList.remove('active'));
                    const panel = document.getElementById('act-' + t.dataset.act);
                    if (panel) panel.classList.add('active');
                });
            });
        },
        async _refreshActivity() {
            try {
                if (!window.PlayerStorage) return;
                const [history, favs, bookmarks, progress] = await Promise.all([
                    PlayerStorage.getHistory ? PlayerStorage.getHistory().catch(() => []) : [],
                    PlayerStorage.getJSON ? PlayerStorage.getJSON(PlayerStorage.KEYS.favorites, []).catch(() => []) : [],
                    PlayerStorage.getJSON ? PlayerStorage.getJSON(PlayerStorage.KEYS.bookmarks, {}).catch(() => ({})) : {},
                    PlayerStorage.getJSON ? PlayerStorage.getJSON(PlayerStorage.KEYS.progress, {}).catch(() => ({})) : {}
                ]);
                this._renderActivityHistory(history);
                this._renderActivityFavorites(favs);
                this._renderActivityBookmarks(bookmarks);
                this._renderActivityProgress(progress, history);
            } catch (e) {
                console.warn('[TrvzstSmart] activity:', e && e.message);
            }
        },
        _renderActivityHistory(history) {
            const panel = document.getElementById('act-historial');
            if (!panel) return;
            if (!Array.isArray(history) || !history.length) {
                panel.innerHTML = '<p class="detail-empty">' + this._esc(this._t('smart_no_history')) + '</p>';
                return;
            }
            panel.innerHTML = history.slice(0, 30).map(h => {
                const when = h.watchedAt ? new Date(h.watchedAt).toLocaleString() : '';
                return `<button class="activity-item" data-id="${this._esc(h.id)}">` +
                    `<span class="activity-item-main"><span class="activity-item-title">${this._esc(h.title || h.id)}</span>` +
                    `${when ? `<span class="activity-item-sub">${this._esc(when)}</span>` : ''}</span>` +
                    `<span class="activity-pct">▶</span></button>`;
            }).join('');
            panel.querySelectorAll('.activity-item').forEach(b => b.addEventListener('click', () => this._loadVideo(b.dataset.id)));
        },
        _renderActivityFavorites(favs) {
            const panel = document.getElementById('act-favoritos');
            if (!panel) return;
            const arr = Array.isArray(favs) ? favs : Object.values(favs || {});
            if (!arr.length) {
                panel.innerHTML = '<p class="detail-empty">' + this._esc(this._t('smart_no_favorites')) + '</p>';
                return;
            }
            panel.innerHTML = arr.slice(0, 30).map(f => {
                const id = f && (f.id || f.video_id);
                return `<button class="activity-item" data-id="${this._esc(id)}">` +
                    `<span class="activity-item-main"><span class="activity-item-title">${this._esc(f && (f.title || id))}</span></span>` +
                    `<span class="activity-pct">♥</span></button>`;
            }).join('');
            panel.querySelectorAll('.activity-item').forEach(b => b.addEventListener('click', () => this._loadVideo(b.dataset.id)));
        },
        _renderActivityBookmarks(bookmarks) {
            const panel = document.getElementById('act-marcadores');
            if (!panel) return;
            const entries = Object.entries(bookmarks || {}).filter(([, list]) => Array.isArray(list) && list.length);
            if (!entries.length) {
                panel.innerHTML = '<p class="detail-empty">' + this._esc(this._t('smart_no_bookmarks')) + '</p>';
                return;
            }
            panel.innerHTML = entries.slice(0, 30).map(([vid, list]) => {
                const first = list[0];
                const time = first && typeof first.time === 'number' ? first.time : null;
                return `<button class="activity-item" data-id="${this._esc(vid)}" data-time="${time == null ? '' : this._esc(time)}">` +
                    `<span class="activity-item-main"><span class="activity-item-title">${this._esc(vid)}</span>` +
                    `<span class="activity-item-sub">${list.length} ${list.length > 1 ? this._esc(this._t('smart_marks')) : this._esc(this._t('smart_mark'))}${time != null ? ' · ' + this._fmt(time) : ''}</span></span>` +
                    `<span class="activity-pct">📌</span></button>`;
            }).join('');
            panel.querySelectorAll('.activity-item').forEach(b => b.addEventListener('click', () => {
                if (this._loadVideo(b.dataset.id)) {
                    const t = Number(b.dataset.time);
                    if (!Number.isNaN(t) && t > 0) {
                        setTimeout(() => { try { PlayerState.seek(t); } catch (e) {} }, 500);
                    }
                }
            }));
        },
        _renderActivityProgress(progress, history) {
            const panel = document.getElementById('act-progreso');
            if (!panel) return;
            const titles = {};
            (history || []).forEach(h => { if (h && h.id) titles[h.id] = h.title || h.id; });
            const cur = window.PlayerState && PlayerState.getVideoId ? PlayerState.getVideoId() : null;
            const rows = Object.entries(progress || {})
                .filter(([, p]) => p && p.currentTime != null && p.duration)
                .map(([vid, p]) => {
                    const pct = Math.min(100, Math.round((p.currentTime / p.duration) * 100));
                    return { vid, pct, t: p.currentTime, done: pct >= 92 };
                })
                .sort((a, b) => b.t - a.t)
                .slice(0, 30);
            if (!rows.length) {
                panel.innerHTML = '<p class="detail-empty">' + this._esc(this._t('smart_no_progress')) + '</p>';
                return;
            }
            panel.innerHTML = rows.map(r => {
                const title = titles[r.vid] || (window.CURRENT_VIDEO && CURRENT_VIDEO.id === r.vid ? CURRENT_VIDEO.title : r.vid);
                const tag = r.vid === cur ? this._t('smart_current') : (r.done ? this._t('smart_done') : '');
                return `<button class="activity-item" data-id="${this._esc(r.vid)}" data-t="${this._esc(r.t)}">` +
                    `<span class="activity-item-main"><span class="activity-item-title">${this._esc(title)}${this._esc(tag)}</span>` +
                    `<span class="activity-item-sub">${this._fmt(r.t)} de ${this._fmt(r.done ? r.t : progress[r.vid].duration)}</span></span>` +
                    `<span class="activity-pct">${r.pct}%</span></button>`;
            }).join('');
            panel.querySelectorAll('.activity-item').forEach(b => b.addEventListener('click', () => {
                const t = Number(b.dataset.t);
                if (this._loadVideo(b.dataset.id) && !Number.isNaN(t) && t > 0) {
                    setTimeout(() => { try { PlayerState.seek(t); } catch (e) {} }, 500);
                }
            }));
        },

        // ═══════════════════════════════════════════════════════════
        // MODO TV INMERSIVO — navbar oculto, UI limpia
        // ═══════════════════════════════════════════════════════════
        _setupTVMode() {
            const btn = document.getElementById('tvModeBtn');
            if (!btn || this._tvBtnWired) return;
            this._tvBtnWired = true;
            btn.addEventListener('click', () => {
                const on = document.body.classList.toggle('tv-immersive');
                try { localStorage.setItem('sz_tv_immersive', on ? '1' : '0'); } catch (e) {}
                
                // Actualizar indicador visual del botón
                this._updateTVButtonState(on);
                
                this._notify(on ? this._t('smart_tv_on') : this._t('smart_tv_off'), 'info', 2500);
                this._wireTVPeek();
            });
            try {
                if (localStorage.getItem('sz_tv_immersive') === '1') {
                    document.body.classList.add('tv-immersive');
                    this._updateTVButtonState(true);
                    this._wireTVPeek();
                }
            } catch (e) {}
        },
        
        _updateTVButtonState(active) {
            const btn = document.getElementById('tvModeBtn');
            if (!btn) return;
            
            if (active) {
                btn.classList.add('tv-active');
                btn.setAttribute('aria-pressed', 'true');
                // Cambiar icono a relleno para indicar estado activo
                const icon = btn.querySelector('.material-icons-round');
                if (icon) icon.textContent = 'connected_tv';
                const badge = document.getElementById('tvModeBadge');
                if (badge) badge.style.display = 'block';
            } else {
                btn.classList.remove('tv-active');
                btn.setAttribute('aria-pressed', 'false');
                // Restaurar icono original
                const icon = btn.querySelector('.material-icons-round');
                if (icon) icon.textContent = 'tv';
                const badge = document.getElementById('tvModeBadge');
                if (badge) badge.style.display = 'none';
            }
        },

        // [Ronda 6] En modo TV el navbar queda oculto: cualquier interacción
        // (mover el ratón / tocar la pantalla) lo revela temporalmente durante
        // 3.5s, para volver a usarlo sin salir del modo inmersivo.
        _wireTVPeek() {
            if (this._tvPeekBound) return;
            this._tvPeekBound = true;
            const peek = () => {
                if (!document.body.classList.contains('tv-immersive')) return;
                document.body.classList.add('tv-navbar-peek');
                clearTimeout(this._tvPeekTimer);
                this._tvPeekTimer = setTimeout(() => {
                    try { document.body.classList.remove('tv-navbar-peek'); } catch (e) {}
                }, 3500);
            };
            try {
                document.addEventListener('mousemove', peek, { passive: true });
                document.addEventListener('touchstart', peek, { passive: true });
            } catch (e) {}
        },

        // ═══════════════════════════════════════════════════════════
        // PERFIL DE RENDIMIENTO — extensión de la detección automática
        // ═══════════════════════════════════════════════════════════
        getPerfProfile() {
            let detected = null;
            try { detected = (window.PlayerState && PlayerState.detectDevicePerformance && PlayerState.detectDevicePerformance()) || 'medium'; } catch (e) {}
            return {
                detected,
                activeClass: document.body.classList.contains('performance-mode'),
                profile: document.body.classList.contains('performance-mode') ? 'low' : 'normal'
            };
        },
        setPerfMode(mode) {
            mode = String(mode || '').toLowerCase();
            if (mode === 'low') document.body.classList.add('performance-mode');
            else if (mode === 'normal') document.body.classList.remove('performance-mode');
            try { localStorage.setItem('sz_perf_profile', mode); } catch (e) {}
            this._notify(mode === 'low' ? this._t('smart_perf_low') : this._t('smart_perf_normal'), 'info', 3000);
        },

        // ═══════════════════════════════════════════════════════════
        // LOCALIZACIÓN — encabezados estáticos de la UI nueva
        // ═══════════════════════════════════════════════════════════
        _localizeStatic() {
            try {
                const setText = (id, text) => {
                    const el = document.getElementById(id);
                    if (el) el.textContent = text;
                };
                setText('activityModalTitle', this._t('smart_center_title'));
                setText('detailSynopsis', this._t('smart_synopsis'));
                setText('detailStatsH', this._t('smart_stats'));
                setText('detailSubsH', this._t('subtitles'));
                const tabLabels = {
                    historial: this._t('history'),
                    favoritos: this._t('favorites'),
                    marcadores: this._t('bookmarks'),
                    progreso: this._t('smart_progress')
                };
                for (const [act, label] of Object.entries(tabLabels)) {
                    const b = document.querySelector(`#activityModal .settings-tab[data-act="${act}"]`);
                    if (!b) continue;
                    const icon = b.querySelector('span.material-icons-round');
                    b.innerHTML = '';
                    if (icon) b.appendChild(icon);
                    b.appendChild(document.createTextNode(' ' + label));
                }
                const navLabels = {
                    activityBtn: this._t('smart_center_title'),
                    detailBtn: this._t('smart_detail_label'),
                    tvModeBtn: this._t('smart_tv_label')
                };
                for (const [id, label] of Object.entries(navLabels)) {
                    const b = document.getElementById(id);
                    if (b) { b.setAttribute('aria-label', label); b.setAttribute('title', label); }
                }
            } catch (e) {}
        },

        // ═══════════════════════════════════════════════════════════
        // RECONEXIÓN DE BOTONES — botones muertos → funciones reales
        // ═══════════════════════════════════════════════════════════
        _fixDeadButtons() {
            try { this._wireFavorites(); } catch (e) { console.warn('[TrvzstSmart] favorites:', e && e.message); }
            try { this._wireKbdModal(); } catch (e) { console.warn('[TrvzstSmart] kbd:', e && e.message); }
            try { this._wireNerdModal(); } catch (e) { console.warn('[TrvzstSmart] nerd:', e && e.message); }
            try { this._wireDiagModal(); } catch (e) { console.warn('[TrvzstSmart] diag:', e && e.message); }
            try { this._wireSmartFeatures(); } catch (e) { console.warn('[TrvzstSmart] smartfeatures:', e && e.message); }
            try { this._wireMoreMenu(); } catch (e) { console.warn('[TrvzstSmart] moremenu:', e && e.message); }
            try { this._wireMiniPlayer(); } catch (e) { console.warn('[TrvzstSmart] miniplayer:', e && e.message); }
            try { this._wireTutorial(); } catch (e) { console.warn('[TrvzstSmart] tutorial:', e && e.message); }
            try { this._wireVoice(); } catch (e) { console.warn('[TrvzstSmart] voice:', e && e.message); }
            try { this._wireComments(); } catch (e) { console.warn('[TrvzstSmart] comments:', e && e.message); }
            try { this._wireTestSourceSelect(); } catch (e) { console.warn('[TrvzstSmart] testsource:', e && e.message); }
        },

        // ── Favoritos (fav-btn + moreBookmark) ──
        _toggleFavorite() {
            const v = window.CURRENT_VIDEO || {};
            if (!v.id) return;
            if (window.PlayerStorage && typeof PlayerStorage.saveFavorite === 'function') {
                PlayerStorage.saveFavorite({ id: v.id, title: v.title || v.id, src: v.src || '' })
                    .then(() => this._updateFavIcon())
                    .catch(() => {});
            }
        },
        _updateFavIcon() {
            const btn = document.getElementById('fav-btn');
            if (!btn || !window.PlayerStorage) return;
            PlayerStorage.getJSON(PlayerStorage.KEYS.favorites, []).then(favs => {
                const arr = Array.isArray(favs) ? favs : [];
                const is = arr.some(f => f && (f.id || f.video_id) === (window.PlayerState && PlayerState.getVideoId()));
                const ic = btn.querySelector('.material-icons-round');
                if (ic) ic.textContent = is ? 'favorite' : 'favorite_border';
                btn.classList.toggle('is-favorite', is);
                btn.setAttribute('aria-pressed', is ? 'true' : 'false');
            }).catch(() => {});
        },
        _wireFavorites() {
            const btn = document.getElementById('fav-btn');
            if (btn) btn.addEventListener('click', () => this._toggleFavorite());
            const moreBm = document.getElementById('moreBookmark');
            if (moreBm) moreBm.addEventListener('click', () => this._toggleFavorite());
            try { if (window.TrvsztEvents) TrvsztEvents.on('video:change', () => this._updateFavIcon()); } catch (e) {}
            this._updateFavIcon();
        },

        // ── Atajos de teclado (kbd-map-btn + kbdClose) ──
        _wireKbdModal() {
            const open = () => {
                const m = document.getElementById('kbdModal');
                if (m) { m.hidden = false; if (window.PlayerControls && typeof PlayerControls.populateKbdGrid === 'function') PlayerControls.populateKbdGrid(); }
            };
            const close = () => { const m = document.getElementById('kbdModal'); if (m) m.hidden = true; };
            const btn = document.getElementById('kbd-map-btn');
            if (btn) btn.addEventListener('click', open);
            const x = document.getElementById('kbdClose');
            if (x) x.addEventListener('click', close);
        },

        // ── Estadísticas (nerdBtn + nerdClose + nerdRefresh) ──
        _renderNerd() {
            const c = document.getElementById('nerdContent');
            if (!c || !window.PlayerState) return;
            const v = PlayerState.video;
            const q = v && typeof v.getVideoPlaybackQuality === 'function' ? v.getVideoPlaybackQuality() : null;
            const rows = [
                [this._t('smart_resolution'), v && v.videoWidth ? `${v.videoWidth}×${v.videoHeight}` : '—'],
                [this._t('smart_format'), v && v.src ? String(v.src.split('.').pop()).split('?')[0].toUpperCase() : '—'],
                [this._t('smart_speed'), `${(v && v.playbackRate) || 1}×`],
                [this._t('smart_volume'), `${Math.round(PlayerState.volume != null ? PlayerState.volume : 50)}%`],
                [this._t('smart_frames'), q ? String(q.totalVideoFrames) : '—'],
                [this._t('smart_dropped'), q ? String(q.droppedVideoFrames) : '—'],
                [this._t('smart_buffer'), v && v.buffered && v.buffered.length ? `${Math.round((v.buffered.end(v.buffered.length - 1) / Math.max(1, v.duration)) * 100)}%` : '—'],
                [this._t('smart_profile'), (typeof PlayerState.detectDevicePerformance === 'function') ? String(PlayerState.detectDevicePerformance()) : '—']
            ];
            c.innerHTML = `<div class="detail-stats">${rows.map(([k, val]) => `<div class="detail-stat"><span>${this._esc(k)}</span><b>${this._esc(val)}</b></div>`).join('')}</div>`;
        },
        _wireNerdModal() {
            const open = () => { const m = document.getElementById('nerdModal'); if (m) { m.hidden = false; this._renderNerd(); } };
            const close = () => { const m = document.getElementById('nerdModal'); if (m) m.hidden = true; };
            const btn = document.getElementById('nerdBtn');
            if (btn) btn.addEventListener('click', open);
            const moreNerd = document.getElementById('moreNerd');
            if (moreNerd) moreNerd.addEventListener('click', open);
            const x = document.getElementById('nerdClose');
            if (x) x.addEventListener('click', close);
            const r = document.getElementById('nerdRefresh');
            if (r) r.addEventListener('click', () => this._renderNerd());
        },

        // ── Diagnóstico (diagOverlayBtn + diagClose + diagRefresh + diagCopyReport) ──
        _buildDiagReport() {
            const v = window.PlayerState && PlayerState.video;
            const q = v && typeof v.getVideoPlaybackQuality === 'function' ? v.getVideoPlaybackQuality() : null;
            let storageInfo = 'no disponible';
            try { storageInfo = `${Object.keys(localStorage).filter(k => k.startsWith('sz_')).length} claves sz_*`; } catch (e) {}
            let conn = 'no API';
            try { if (navigator.connection) conn = `${navigator.connection.effectiveType || '?'} (${navigator.connection.downlink || '?'} Mbps)`; } catch (e) {}
            const lines = [
                ['Video', (window.PlayerState && PlayerState.getVideoId ? PlayerState.getVideoId() : '—')],
                ['Título', (window.CURRENT_VIDEO && CURRENT_VIDEO.title) || '—'],
                ['Fuente', (window.CURRENT_VIDEO && CURRENT_VIDEO.source) || (v && v.src ? 'directa' : '—')],
                ['Estado', v ? (v.paused ? 'pausado' : 'en reproducción') : '—'],
                ['Tiempo', v ? `${this._fmt(v.currentTime)} / ${this._fmt(v.duration)}` : '—'],
                ['Resolución', v && v.videoWidth ? `${v.videoWidth}×${v.videoHeight}` : '—'],
                ['Fotogramas perdidos', q ? String(q.droppedVideoFrames) : '—'],
                ['Red', conn],
                ['Dispositivo', (window.PlayerState && typeof PlayerState.detectDevicePerformance === 'function') ? String(PlayerState.detectDevicePerformance()) : '—'],
                ['Idioma', (() => { try { return localStorage.getItem('sz_locale') || 'es'; } catch (e) { return 'es'; } })()],
                ['Perf mode', document.body.classList.contains('performance-mode') ? 'bajo' : 'normal'],
                ['Debug', (typeof TrvzstConfig !== 'undefined' && TrvzstConfig.debugMode) ? 'activo' : 'inactivo'],
                ['Storage', storageInfo]
            ];
            return {
                text: lines.map(([k, val]) => `${k}: ${val}`).join('\n'),
                html: `<div class="detail-stats" style="grid-template-columns:1fr;">${lines.map(([k, val]) =>
                    `<div class="detail-stat" style="display:flex;justify-content:space-between;gap:10px;align-items:center;"><span>${this._esc(k)}</span><b style="font-size:.8rem;">${this._esc(val)}</b></div>`).join('')}</div>`
            };
        },
        _wireDiagModal() {
            const render = () => {
                const c = document.getElementById('diagContent');
                if (c) c.innerHTML = this._buildDiagReport().html;
            };
            const open = () => { const m = document.getElementById('diagModal'); if (m) { m.hidden = false; render(); } };
            const close = () => { const m = document.getElementById('diagModal'); if (m) m.hidden = true; };
            const btn = document.getElementById('diagOverlayBtn');
            if (btn) btn.addEventListener('click', open);
            const x = document.getElementById('diagClose');
            if (x) x.addEventListener('click', close);
            const r = document.getElementById('diagRefresh');
            if (r) r.addEventListener('click', render);
            const cp = document.getElementById('diagCopyReport');
            if (cp) cp.addEventListener('click', async () => {
                const text = this._buildDiagReport().text;
                try { await navigator.clipboard.writeText(text); this._notify('📋 Informe copiado', 'success'); }
                catch (e) { this._notify('No se pudo copiar el informe', 'error'); }
            });
        },

        // ── Smart Features (modal + tabs + botones) ──
        _refreshSmartFeatures() {
            try {
                const set = (id, text) => { const el = document.getElementById(id); if (el) el.textContent = text; };
                let favCount = 0, histCount = 0, szKeys = 0;
                if (window.PlayerStorage) {
                    PlayerStorage.getJSON(PlayerStorage.KEYS.favorites, []).then(favs => {
                        set('watchlistStats', `Favoritos: ${(Array.isArray(favs) ? favs : []).length}`);
                    }).catch(() => {});
                    PlayerStorage.getHistory().then(h => { set('behaviorStats', `Historial: ${(h || []).length} reproducciones`); }).catch(() => {});
                }
                try { szKeys = Object.keys(localStorage).filter(k => k.startsWith('sz_')).length; } catch (e) {}
                set('cacheStats', `Caché local: ${szKeys} claves sz_*`);
                const perf = (window.PlayerState && typeof PlayerState.detectDevicePerformance === 'function') ? PlayerState.detectDevicePerformance() : '?';
                set('performanceStats', `Perfil: ${perf} · performance-mode: ${document.body.classList.contains('performance-mode') ? 'sí' : 'no'}`);
                if (navigator.getBattery) {
                    navigator.getBattery().then(b => { set('batteryStats', `Batería: ${Math.round(b.level * 100)}%${b.charging ? ' (cargando)' : ''}`); }).catch(() => {});
                }
                set('gestureStats', 'Gestos configurados');
                let mdsOn = true;
                try { mdsOn = localStorage.getItem('sz_multidevice_sync') !== '0'; } catch (e) {}
                set('multiDeviceSyncStats', mdsOn ? 'Estado: Activado (sincroniza tabs/ventanas)' : 'Estado: Desactivado');
            } catch (e) {}
        },
        _wireSmartFeatures() {
            const modal = document.getElementById('smartFeaturesModal');
            const open = () => { if (modal) { modal.hidden = false; this._refreshSmartFeatures(); } };
            const close = () => { if (modal) modal.hidden = true; };
            const openBtn = document.getElementById('smartFeaturesBtn');
            if (openBtn) openBtn.addEventListener('click', open);
            const x = document.getElementById('smartFeaturesClose');
            if (x) x.addEventListener('click', close);

            if (modal) {
                modal.querySelectorAll('.sf-tab').forEach(t => t.addEventListener('click', () => {
                    modal.querySelectorAll('.sf-tab').forEach(x => x.classList.remove('active'));
                    t.classList.add('active');
                    modal.querySelectorAll('.sf-tab-content').forEach(c => c.style.display = 'none');
                    const target = modal.querySelector(`.sf-tab-content[data-content="${t.dataset.tab}"]`);
                    if (target) target.style.display = '';
                }));
            }

            const openAct = (tab) => {
                const am = document.getElementById('activityModal');
                if (am) {
                    am.hidden = false;
                    this._refreshActivity();
                    const tabBtn = am.querySelector(`.settings-tab[data-act="${tab}"]`);
                    if (tabBtn) tabBtn.click();
                }
            };
            const rec = document.getElementById('showRecommendations');
            if (rec) rec.addEventListener('click', () => openAct('progreso'));
            const wl = document.getElementById('showWatchlist');
            if (wl) wl.addEventListener('click', () => openAct('favoritos'));

            const dbg = document.getElementById('sfDebugBtn');
            if (dbg) dbg.addEventListener('click', () => {
                const on = !((typeof TrvzstConfig !== 'undefined' && TrvzstConfig.debugMode) || lsGet('sz_debug') === 'true');
                if (typeof TrvzstConfig !== 'undefined') TrvzstConfig.debugMode = on;
                try { localStorage.setItem('sz_debug', on ? 'true' : 'false'); } catch (e) {}
                document.body.classList.toggle('debug-mode', on);
                if (on) { try { window.PlayerState && PlayerState.startDebugPanel && PlayerState.startDebugPanel(); } catch (e) {} }
                else { try { window.PlayerState && PlayerState.stopDebugPanel && PlayerState.stopDebugPanel(); } catch (e) {} }
                this._notify(on ? this._t('smart_debug_on') : this._t('smart_debug_off'), on ? 'info' : 'info', 3000);
            });

            const exp = document.getElementById('sfExportBtn');
            if (exp) exp.addEventListener('click', () => {
                if (window.PlayerControls && typeof PlayerControls._exportConfig === 'function') {
                    PlayerControls._exportConfig().then(() => {}).catch(() => { this._notify(this._t('smart_exported'), 'success'); });
                } else { this._notify(this._t('smart_exported'), 'success'); }
            });

            const mds = document.getElementById('toggleMultiDeviceSync');
            if (mds) {
                let mdsOn = true;
                try { mdsOn = localStorage.getItem('sz_multidevice_sync') !== '0'; } catch (e) {}
                mds.checked = mdsOn;
                mds.addEventListener('change', () => {
                    try { localStorage.setItem('sz_multidevice_sync', mds.checked ? '1' : '0'); } catch (e) {}
                    const st = document.getElementById('multiDeviceSyncStats');
                    if (st) st.textContent = mds.checked ? 'Estado: Activado (sincroniza tabs/ventanas)' : 'Estado: Desactivado';
                    this._notify(mds.checked ? '🔄 Sincronización multi-dispositivo activada' : '🔄 Sincronización multi-dispositivo desactivada', 'info', 2500);
                });
            }

            const tel = document.getElementById('toggleTelemetry');
            if (tel) {
                let telOn = true;
                try { telOn = localStorage.getItem('sz_telemetry') !== '0'; } catch (e) {}
                tel.checked = telOn;
                tel.addEventListener('change', () => {
                    try { localStorage.setItem('sz_telemetry', tel.checked ? '1' : '0'); } catch (e) {}
                    this._notify(tel.checked ? '📊 Telemetría activada' : '📊 Telemetría desactivada', 'info', 2500);
                });
            }
        },

        // ── Menú "Más controles" (moreBtn + items) ──
        _wireMoreMenu() {
            const moreBtn = document.getElementById('moreBtn');
            if (!moreBtn) return;
            const menu = document.getElementById('moreMenu');
            const setVisible = () => {
                const show = (window.innerWidth || 0) < 640;
                moreBtn.style.display = show ? '' : 'none';
                if (!show && menu) { menu.hidden = true; moreBtn.classList.remove('active'); moreBtn.setAttribute('aria-expanded', 'false'); }
            };
            setVisible();
            try { window.addEventListener('resize', setVisible); } catch (e) {}
            if (!menu) return;
            const close = () => {
                menu.hidden = true;
                moreBtn.classList.remove('active');
                moreBtn.setAttribute('aria-expanded', 'false');
            };
            const toggle = (e) => {
                e.stopPropagation();
                menu.hidden = !menu.hidden;
                moreBtn.classList.toggle('active', !menu.hidden);
                moreBtn.setAttribute('aria-expanded', String(!menu.hidden));
            };
            moreBtn.addEventListener('click', toggle);
            document.addEventListener('click', close);
            const loop = document.getElementById('moreLoop');
            if (loop) loop.addEventListener('click', () => { close(); try { window.PlayerState && PlayerState.toggleLoop(); } catch (e) {} });
            const mini = document.getElementById('moreMiniPlayer');
            if (mini) mini.addEventListener('click', () => { close(); try { window.PlayerFeatures && PlayerFeatures.toggleMiniPlayer(); } catch (e) {} });
        },

        // ── Mini reproductor (miniPlayBtn + miniCloseBtn) ──
        _wireMiniPlayer() {
            const play = document.getElementById('miniPlayBtn');
            if (play) play.addEventListener('click', () => { try { window.PlayerState && PlayerState.togglePlay(); } catch (e) {} });
            const close = document.getElementById('miniCloseBtn');
            if (close) close.addEventListener('click', () => {
                const mp = document.getElementById('miniPlayer');
                if (mp) mp.hidden = true;
                try { if (document.pictureInPictureElement) document.exitPictureInPicture().catch(() => {}); } catch (e) {}
                try { window.PlayerFeatures && PlayerFeatures._showPiPPlaceholder && PlayerFeatures._showPiPPlaceholder(false); } catch (e) {}
            });
        },

        // ── Tutorial (tutorialClose) ──
        _wireTutorial() {
            const x = document.getElementById('tutorialClose');
            if (x) x.addEventListener('click', () => {
                const o = document.getElementById('tutorialOverlay');
                if (o) o.hidden = true;
                try { localStorage.setItem('sz_tutorial_seen', 'true'); } catch (e) {}
            });
        },

        // ── Control por voz (voiceBtn) ──
        _voiceCommand(text) {
            const t = String(text || '').toLowerCase();
            const v = window.PlayerState;
            let handled = false;
            if (/paus|deten|parar/.test(t)) { if (v && v.video && !v.video.paused) { v.pause(); handled = true; } }
            else if (/repro|play|contin|seguir|empezar/.test(t)) { if (v && v.video && v.video.paused) { v.play(); handled = true; } }
            else if (/siguiente|adelante|próxim|proxim/.test(t)) { if (v && v.playNextInQueue) { v.playNextInQueue(); handled = true; } }
            else if (/anterior|atrás|atras/.test(t)) { if (v && v.playPrevInQueue) { v.playPrevInQueue(); handled = true; } }
            else if (/silenci|mute/.test(t)) { if (v && v.toggleMute) { v.toggleMute(); handled = true; } }
            else if (/subir.*volumen|volumen.*arriba|más volumen|mas volumen/.test(t)) { if (v && v.setVolume) { v.setVolume(Math.min(100, (v.volume || 50) + 10)); handled = true; } }
            else if (/bajar.*volumen|volumen.*abajo|menos volumen/.test(t)) { if (v && v.setVolume) { v.setVolume(Math.max(0, (v.volume || 50) - 10)); handled = true; } }
            else if (/pantalla completa|fullscreen|pantalla/.test(t)) { if (v && v.toggleFullscreen) { v.toggleFullscreen(); handled = true; } }
            else if (/subt[tíi]tulos/.test(t)) { if (window.PlayerControls && PlayerControls.toggleSubtitles) { PlayerControls.toggleSubtitles(); handled = true; } }
            else if (/repetir|loop/.test(t)) { if (v && v.toggleLoop) { v.toggleLoop(); handled = true; } }
            if (handled) this._notify('🎤 ' + text, 'info', 2000);
        },
        _wireVoice() {
            const btn = document.getElementById('voiceBtn');
            if (!btn) return;
            btn.addEventListener('click', () => {
                const PF = window.PlayerFeatures;
                if (!PF) return;
                const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
                if (!SR) { this._notify(this._t('smart_voice_unsupported'), 'error', 4000); return; }
                if (PF.voiceActive) {
                    try { if (PF._recognition) PF._recognition.stop(); } catch (e) {}
                    PF.voiceActive = false;
                    btn.classList.remove('voice-active');
                    btn.setAttribute('aria-pressed', 'false');
                    this._notify(this._t('smart_voice_off'), 'info', 2500);
                    this._removeVoiceIndicator();
                    return;
                }
                try {
                    const rec = new SR();
                    rec.lang = (lsGet('sz_locale') === 'en') ? 'en-US' : 'es-ES';
                    rec.interimResults = false;
                    rec.maxAlternatives = 1;
                    rec.onresult = e => {
                        this._voiceCommand(e.results[0][0].transcript);
                        this._notify('🎤 "' + e.results[0][0].transcript + '"', 'info', 2000);
                    };
                    rec.onerror = (e) => {
                        if (e && e.error === 'aborted') return;
                        if (PF.voiceActive) {
                            PF.voiceActive = false;
                            btn.classList.remove('voice-active');
                            btn.setAttribute('aria-pressed', 'false');
                            this._removeVoiceIndicator();
                        }
                        this._notify(this._t('smart_voice_error'), 'error', 3000);
                    };
                    rec.onend = () => {
                        if (PF.voiceActive) {
                            PF.voiceActive = false;
                            btn.classList.remove('voice-active');
                            btn.setAttribute('aria-pressed', 'false');
                            this._removeVoiceIndicator();
                        }
                    };
                    rec.start();
                    PF._recognition = rec;
                    PF.voiceActive = true;
                    btn.classList.add('voice-active');
                    btn.setAttribute('aria-pressed', 'true');
                    this._notify(this._t('smart_voice_on'), 'info', 2500);
                    this._addVoiceIndicator(btn);
                } catch (e) {
                    this._notify(this._t('smart_voice_error'), 'error', 3000);
                }
            });
        },
        
        _addVoiceIndicator(btn) {
            // Remove existing indicator if any
            this._removeVoiceIndicator();
            
            const indicator = document.createElement('div');
            indicator.className = 'voice-listening-indicator';
            indicator.setAttribute('aria-hidden', 'true');
            btn.style.position = 'relative';
            btn.appendChild(indicator);
        },
        
        _removeVoiceIndicator() {
            const indicator = document.querySelector('.voice-listening-indicator');
            if (indicator) indicator.remove();
        },

        // ── Comentarios (commentHoverBtn) ──
        _wireComments() {
            const btn = document.getElementById('commentHoverBtn');
            if (!btn) return;
            btn.addEventListener('click', () => {
                let section = document.getElementById('comments-section');
                if (!section) {
                    section = document.createElement('section');
                    section.id = 'comments-section';
                    section.className = 'comments-section';
                    section.innerHTML =
                        '<h3 class="comments-section-title">Comentarios</h3>' +
                        '<div id="comments-list"></div>' +
                        '<div id="comments-empty" class="comments-empty"></div>' +
                        '<form id="comment-form" class="comment-form">' +
                        '<input type="text" id="comment-input" class="comment-input" placeholder="Escribe un comentario…" aria-label="Comentario">' +
                        '<button type="submit" id="comment-submit" class="comment-submit">Enviar</button>' +
                        '</form>';
                    const app = document.getElementById('trvzst-container') || document.body;
                    app.appendChild(section);
                }
                section.hidden = !section.hidden;
                if (!section.hidden) {
                    try { section.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (e) {}
                    if (window.CommentsEnhanced && typeof window.CommentsEnhanced.init === 'function') {
                        window.CommentsEnhanced.init().catch(() => {});
                    }
                }
            });
        },

        // ── Selector de fuente en Testing Playground ──
        _wireTestSourceSelect() {
            const sel = document.getElementById('testVideoSourceSelect');
            if (!sel) return;
            const cur = lsGet('sz_video_source') || 'local';
            sel.value = Array.prototype.some.call(sel.options, o => o.value === cur) ? cur : 'local';
            sel.addEventListener('change', () => {
                if (window.tpChangeSource && typeof window.tpChangeSource === 'function') {
                    window.tpChangeSource(sel.value);
                }
            });
        },

        // ═══════════════════════════════════════════════════════════
        // ARRANQUE
        // ═══════════════════════════════════════════════════════════
        init() {
            if (this._ready) return;
            this._ready = true;
            this._localizeStatic();
            this._fixDeadButtons();
            try { this._dynamicQueue = (lsGet('sz_dynamic_queue') || '1') !== '0'; } catch (e) {}
            try {
                if (lsGet('sz_perf_profile') === 'low') document.body.classList.add('performance-mode');
            } catch (e) {}

            this.reorderQueue();
            this._setupContinueChip();
            this._setupFaros();
            this._setupDetailPanel();
            this._setupActivityCenter();
            this._setupTVMode();

            const runAfter = (fn, delay) => setTimeout(() => { try { fn.call(this); } catch (e) {} }, delay || 400);
            runAfter(this._maybeContinue, 900);
            runAfter(this._renderResumeFaro, 700);
            runAfter(this._refreshDetail, 100);

            // Reaccionar a cambios de video
            try {
                if (window.TrvsztEvents) {
                    TrvsztEvents.on('video:change', () => {
                        runAfter(this._maybeContinue, 600);
                        runAfter(this._renderResumeFaro, 500);
                        this._refreshDetail();
                    });
                    TrvsztEvents.on('chapters:loaded', () => {
                        runAfter(this._renderResumeFaro, 100);
                    });
                }
            } catch (e) {}
        }
    };

    window.TrvzstSmart = Smart;

    // Arranque diferido (no compite con el boot del reproductor)
    const boot = () => {
        if (typeof scheduleIdle === 'function') scheduleIdle(() => Smart.init());
        else setTimeout(() => Smart.init(), 300);
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();

    console.log('✅ TrvzstSmart (Fase 5) cargado');
})();
