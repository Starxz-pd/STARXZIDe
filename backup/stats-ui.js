/**
 * Stats UI — Interfaz de usuario para estadísticas de visualización
 */

(() => {
    'use strict';

    // ══════════════════════════════════════════════════════════════
    // SmartFeatures — analítica de visualización
    // (subsistema que faltaba: stats-ui lo usaba pero nadie lo definía)
    // ══════════════════════════════════════════════════════════════
    const ANALYTICS_KEY = 'sz_watch_analytics';
    const SESSION_KEY   = 'sz_current_session';
    const QUALITY_KEY   = 'sz_quality_stats';
    const MAX_SESSIONS  = 60;
    // Telemetría opt-in (toggle smart features); activa por defecto para no
    // cambiar el comportamiento histórico. `0` = desactivada.
    function telemetryEnabled() {
        try { return localStorage.getItem('sz_telemetry') !== '0'; } catch (e) { return true; }
    }

    const analyticsStore = {
        load() {
            try {
                const arr = JSON.parse(localStorage.getItem(ANALYTICS_KEY) || '[]');
                return Array.isArray(arr) ? arr : [];
            } catch (e) { return []; }
        },
        save(arr) {
            try {
                while (arr.length > MAX_SESSIONS) arr.shift();
                localStorage.setItem(ANALYTICS_KEY, JSON.stringify(arr));
            } catch (e) {}
        }
    };

    function currentVideoInfo() {
        if (window.CURRENT_VIDEO) return window.CURRENT_VIDEO;
        if (typeof CURRENT_VIDEO !== 'undefined') return CURRENT_VIDEO;
        return null;
    }

    const recorder = (() => {
        let session = null;
        let playing = false;
        let lastTick = 0;
        let videoEl = null;

        function commit() {
            if (!session || !telemetryEnabled()) return;
            try { localStorage.setItem(SESSION_KEY, JSON.stringify(session)); } catch (e) {}
        }

        function readSaved() {
            try {
                const s = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
                return s && s.videoId ? s : null;
            } catch (e) { return null; }
        }

        function start(video) {
            if (!telemetryEnabled()) return;
            finalize();
            const v = video || currentVideoInfo() || {};
            session = {
                videoId: v.id || v.baseName || 'unknown',
                videoTitle: v.title || 'Video sin título',
                startTime: Date.now(),
                totalWatchTime: 0,
                pauseCount: 0,
                completionRate: 0
            };
            playing = false;
            lastTick = 0;
            commit();
        }

        function tick(now) {
            if (!session || !playing || !videoEl || videoEl.ended) return;
            if (lastTick) session.totalWatchTime += Math.max(0, (now - lastTick) / 1000);
            lastTick = now;
        }

        function pause() {
            if (!session) return;
            tick(performance.now());
            session.pauseCount = (session.pauseCount || 0) + 1;
            playing = false;
            lastTick = 0;
            commit();
        }

        function updateCompletion() {
            if (!session || !videoEl) return;
            const dur = videoEl.duration;
            if (isFinite(dur) && dur > 0) {
                session.completionRate = Math.min(100, Math.round((videoEl.currentTime / dur) * 100));
            }
        }

        function finalize() {
            if (!session || !telemetryEnabled()) return;
            updateCompletion();
            const arr = analyticsStore.load();
            arr.push(session);
            analyticsStore.save(arr);
            try { localStorage.removeItem(SESSION_KEY); } catch (e) {}
            session = null;
            playing = false;
            lastTick = 0;
        }

        function attach(video) {
            videoEl = video;
            const saved = readSaved();
            if (saved) session = saved;

            video.addEventListener('play', () => {
                if (!session || session.videoId !== (currentVideoInfo()?.id || currentVideoInfo()?.baseName)) {
                    start();
                }
                playing = true;
                lastTick = performance.now();
            });
            video.addEventListener('playing', () => { playing = true; lastTick = performance.now(); });
            video.addEventListener('pause', pause);
            video.addEventListener('ended', () => { if (session) { updateCompletion(); finalize(); } });
            video.addEventListener('seeked', () => { lastTick = performance.now(); });
            setInterval(() => { tick(performance.now()); commit(); }, 5000);
        }

        return {
            attach, start, tick, pause, finalize,
            flush() { tick(performance.now()); commit(); },
            get active() { return session; }
        };
    })();

    function initRecorder() {
        let tries = 0;
        const iv = setInterval(() => {
            const v = document.getElementById('trvzst-video');
            if (v) {
                recorder.attach(v);
                clearInterval(iv);
                return;
            }
            if (++tries > 40) clearInterval(iv);
        }, 500);
        if (window.TrvsztEvents) {
            window.TrvsztEvents.on('video:change', d => recorder.start(d && d.video));
        }
        window.addEventListener('pagehide', () => recorder.flush());
    }

    window.SmartFeatures = {
        getWatchStats() {
            const arr = analyticsStore.load();
            const totalSessions = arr.length;
            const totalWatchTime = Math.round(arr.reduce((s, x) => s + (x.totalWatchTime || 0), 0));
            const averageCompletion = arr.length
                ? Math.round(arr.reduce((s, x) => s + (x.completionRate || 0), 0) / arr.length)
                : 0;
            const recentSessions = [...arr].slice(-8).reverse().map(s => ({
                videoTitle: s.videoTitle,
                totalWatchTime: s.totalWatchTime || 0,
                completionRate: s.completionRate || 0,
                pauseCount: s.pauseCount || 0
            }));
            return { totalSessions, totalWatchTime, averageCompletion, recentSessions };
        },
        getQualityStats() {
            try {
                const q = JSON.parse(localStorage.getItem(QUALITY_KEY) || 'null');
                return { current: (q && q.current) || 'auto', history: (q && q.history) || [] };
            } catch (e) { return { current: 'auto', history: [] }; }
        },
        recordQuality(quality) {
            try {
                const q = { current: quality, history: [], lastChange: Date.now() };
                localStorage.setItem(QUALITY_KEY, JSON.stringify(q));
            } catch (e) {}
        },
        predictNextVideo() {
            const arr = analyticsStore.load();
            if (!arr.length) return null;
            const counts = {};
            arr.forEach(s => { counts[s.videoId] = (counts[s.videoId] || 0) + 1; });
            const [videoId, count] = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
            return { videoId, confidence: count / arr.length };
        },
        clearAll() {
            try {
                localStorage.removeItem(ANALYTICS_KEY);
                localStorage.removeItem(SESSION_KEY);
            } catch (e) {}
        },
        BackupManager: {
            export() {
                const payload = {};
                [ANALYTICS_KEY, SESSION_KEY, QUALITY_KEY, 'sz_theme', 'sz_accent', 'sz_locale',
                 'sz_watch_history', 'sz_bookmarks', 'sz_sleep_timer', 'sz_eq_preset'].forEach(k => {
                    try {
                        const v = localStorage.getItem(k);
                        if (v != null) payload[k] = v;
                    } catch (e) {}
                });
                const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
                const a = document.createElement('a');
                a.href = URL.createObjectURL(blob);
                a.download = `trvzst-backup-${new Date().toISOString().slice(0, 10)}.json`;
                document.body.appendChild(a);
                a.click();
                a.remove();
                setTimeout(() => URL.revokeObjectURL(a.href), 1000);
                window.showTrvzstNotify?.('📦 Backup exportado', 'success');
                return true;
            },
            restore() {
                const input = document.createElement('input');
                input.type = 'file';
                input.accept = 'application/json';
                input.style.display = 'none';
                input.onchange = () => {
                    const file = input.files && input.files[0];
                    if (!file) return;
                    const reader = new FileReader();
                    reader.onload = () => {
                        try {
                            const data = JSON.parse(reader.result);
                            let restored = 0;
                            Object.entries(data).forEach(([k, v]) => {
                                try { localStorage.setItem(k, v); restored++; } catch (e) {}
                            });
                            window.showTrvzstNotify?.(`🔄 Backup restaurado (${restored} claves)`, 'success');
                            updateStatsDisplay();
                        } catch (e) {
                            window.showTrvzstNotify?.('⚠️ Backup inválido', 'error');
                        }
                    };
                    reader.readAsText(file);
                };
                document.body.appendChild(input);
                input.click();
                input.remove();
                return true;
            }
        }
    };

    function escapeHtml(text) {
        return String(text ?? '').replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[m]));
    }

    function initStatsModal() {
        const modal = document.getElementById('statsModal');
        const closeBtn = document.getElementById('statsClose');
        const refreshBtn = document.getElementById('statsRefresh');
        const exportBtn = document.getElementById('statsExport');
        const restoreBtn = document.getElementById('statsRestore');
        const clearBtn = document.getElementById('statsClear');
        
        if (!modal) {
            if (typeof TrvzstLogger !== 'undefined') {
                TrvzstLogger.warn('[StatsUI] Modal no encontrado');
            } else {
                console.warn('[StatsUI] Modal no encontrado');
            }
            return;
        }
        
        // Botón de cerrar
        if (closeBtn) {
            closeBtn.addEventListener('click', () => {
                modal.hidden = true;
            });
        }
        
        // Click en backdrop
        const backdrop = modal.querySelector('.modal-backdrop');
        if (backdrop) {
            backdrop.addEventListener('click', () => {
                modal.hidden = true;
            });
        }
        
        // Botón de refrescar
        if (refreshBtn) {
            refreshBtn.addEventListener('click', () => {
                updateStatsDisplay();
                window.showTrvzstNotify?.('🔄 Estadísticas actualizadas', 'success');
            });
        }
        
        // Botón de exportar (NUEVO)
        if (exportBtn) {
            exportBtn.addEventListener('click', () => {
                if (window.SmartFeatures?.BackupManager) {
                    window.SmartFeatures.BackupManager.export();
                }
            });
        }
        
        // Botón de restaurar backup (NUEVO)
        if (restoreBtn) {
            restoreBtn.addEventListener('click', () => {
                if (window.SmartFeatures?.BackupManager) {
                    const restored = window.SmartFeatures.BackupManager.restore();
                    if (restored) {
                        updateStatsDisplay();
                    }
                }
            });
        }
        
        // Botón de limpiar
        if (clearBtn) {
            clearBtn.addEventListener('click', () => {
                if (confirm('¿Estás seguro de que quieres limpiar todo el historial de estadísticas?')) {
                    if (window.SmartFeatures?.clearAll) window.SmartFeatures.clearAll();
                    updateStatsDisplay();
                    window.showTrvzstNotify?.('🗑️ Historial limpiado', 'success');
                }
            });
        }
        
        if (typeof TrvzstLogger !== 'undefined') {
            TrvzstLogger.log('[StatsUI] Modal de estadísticas inicializado');
        } else {
            console.log('[StatsUI] Modal de estadísticas inicializado');
        }
    }
    
    function formatTime(seconds) {
        const hours = Math.floor(seconds / 3600);
        const minutes = Math.floor((seconds % 3600) / 60);
        return hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;
    }
    
    function updateStatsDisplay() {
        if (!window.SmartFeatures) {
            if (typeof TrvzstLogger !== 'undefined') {
                TrvzstLogger.warn('[StatsUI] SmartFeatures no disponible');
            } else {
                console.warn('[StatsUI] SmartFeatures no disponible');
            }
            return;
        }
        
        const stats = window.SmartFeatures.getWatchStats();
        const qualityStats = window.SmartFeatures.getQualityStats();
        const prediction = window.SmartFeatures.predictNextVideo();
        
        if (!stats) {
            if (typeof TrvzstLogger !== 'undefined') {
                TrvzstLogger.warn('[StatsUI] No hay estadísticas disponibles');
            } else {
                console.warn('[StatsUI] No hay estadísticas disponibles');
            }
            return;
        }
        
        // Actualizar tarjetas principales
        document.getElementById('statsTotalSessions').textContent = stats.totalSessions;
        document.getElementById('statsTotalTime').textContent = formatTime(stats.totalWatchTime);
        document.getElementById('statsCompletion').textContent = `${stats.averageCompletion}%`;
        document.getElementById('statsQuality').textContent = 
            qualityStats.current.toUpperCase() || 'AUTO';
        
        // Actualizar sesiones recientes
        const recentContainer = document.getElementById('statsRecent');
        let html = '';
        
        // Mostrar predicción ML si está disponible
        if (prediction && prediction.confidence > 0.5) {            html += `
                <div style="padding: 0.75rem; background: linear-gradient(135deg, rgba(147, 51, 234, 0.1), rgba(79, 70, 229, 0.1)); border-radius: var(--r-md); border: 1px solid rgba(147, 51, 234, 0.3); margin-bottom: 1rem;">
                    <div style="display: flex; align-items: center; gap: 0.5rem; margin-bottom: 0.5rem;">
                        <span style="font-size: 1.2rem;">🧠</span>
                        <strong style="color: var(--text);">Predicción ML</strong>
                    </div>
                    <div style="font-size: var(--fs-sm); color: var(--text-dim);">
                        Probabilidad de ver video <strong>${escapeHtml(prediction.videoId)}</strong>: 
                        <span style="color: var(--accent);">${Math.round(prediction.confidence * 100)}%</span>
                    </div>
                </div>
            `;
        }
        
        if (!recentContainer) return;
        
        if (stats.recentSessions && stats.recentSessions.length > 0) {
            html += '<h4>📋 Sesiones recientes</h4>';
            html += stats.recentSessions.map(session => `
                <div class="stats-session-item">
                    <div class="stats-session-title">${escapeHtml(session.videoTitle || 'Video sin título')}</div>
                    <div class="stats-session-meta">
                        <span>⏱️ ${formatTime(session.totalWatchTime || 0)}</span>
                        <span>✅ ${Math.floor(session.completionRate || 0)}%</span>
                        <span>⏸️ ${session.pauseCount || 0} pausas</span>
                    </div>
                </div>
            `).join('');
        } else {
            html += '<p style="color: var(--text-dim); padding: 1rem; text-align: center;">No hay sesiones registradas aún</p>';
        }
        
        recentContainer.innerHTML = html;
    }
    
    function openStatsModal() {
        const modal = document.getElementById('statsModal');
        if (!modal) return;
        
        // ── OPTIMIZACIÓN: Preparar GPU primero ──
        const panel = modal.querySelector('.modal-panel');
        if (panel) {
            panel.style.willChange = 'transform, opacity, backdrop-filter';
        }
        
        // Usar PlayerOverlays si está disponible (focus trap correcto)
        if (window.PlayerOverlays?.openModal) {
            window.PlayerOverlays.openModal('#statsModal', '#statsClose');
            
            // Actualizar estadísticas DESPUÉS de abrir (lazy)
            requestAnimationFrame(() => {
                updateStatsDisplay();
            });
        } else {
            modal.hidden = false;
            requestAnimationFrame(() => {
                updateStatsDisplay();
            });
        }
    }
    
    // Exponer API pública
    window.StatsUI = {
        init: initStatsModal,
        open: openStatsModal,
        update: updateStatsDisplay
    };
    
    // Agregar event listener al botón del navbar
    function attachStatsButton() {
        const statsBtn = document.getElementById('statsBtn');
        if (statsBtn) {
            statsBtn.addEventListener('click', openStatsModal);
            if (typeof TrvzstLogger !== 'undefined') {
                TrvzstLogger.log('[StatsUI] Botón de estadísticas conectado');
            } else {
                console.log('[StatsUI] Botón de estadísticas conectado');
            }
        }
    }
    
    // Auto-inicializar
    const boot = () => {
        initStatsModal();
        attachStatsButton();
        initRecorder();
    };
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => scheduleIdle(boot));
    } else {
        scheduleIdle(boot);
    }
    
    if (typeof TrvzstLogger !== 'undefined') {
        TrvzstLogger.log('[StatsUI] Módulo cargado');
    } else {
        console.log('[StatsUI] Módulo cargado');
    }

})();
