/**
 * Trvzst Player — VideoManager (módulo reconstruido)
 *
 * API window.VideoManager.loadVideoWithFallback(baseName, onSuccess, onFail)
 * que player-init.js espera para la cascada multi-fuente:
 *   local → supabase → supabase2 → github
 * El flag _active evita reentradas: el handler global de 'error' de
 * player-init.js NO debe volver a lanzar la cascada mientras esta corre.
 */
(function() {
    'use strict';

    const BASES = {
        local:     'videos/',
        supabase:  'https://jcjmuftmvxuviaduveva.supabase.co/storage/v1/object/public/TrvsztMedia/',
        supabase2: 'https://jcjmuftmvxuviaduveva.supabase.co/storage/v1/object/public/TrvsztMedia/',
        github:    'https://raw.githubusercontent.com/Starxz-pd/Trvszt/mainvideos/'
    };
    const SOURCE_ORDER = ['local', 'supabase', 'supabase2', 'github'];

    // Los únicos nombres que difieren en GitHub respecto al original
    const GITHUB_RENAMES = {
        'K3NT4!.mp4': 'K3NT4.mp4',
        'Mattyeux, Princess Chelsea - Sometimes .mp4': 'Mattyeux.Princess.Chelsea.-.Sometimes.mp4',
        'no the moon hardtekk(tiktok version).mp4': 'no.the.moon.hardtekk.tiktok.version.mp4',
        'NXY0TAR0 - PORSCHE.mp4': 'NXY0TAR0.-.PORSCHE.mp4'
    };

    function buildUrl(baseName, source) {
        const base = BASES[source];
        if (!base) return null;
        if (source === 'github') {
            const name = GITHUB_RENAMES[baseName] || baseName;
            return base + encodeURIComponent(name);
        }
        if (source === 'supabase2') return base + encodeURIComponent(baseName);
        return base + baseName;
    }

    const VideoManager = {
        _active: false,

        isActive() { return this._active; },

        async loadVideoWithFallback(baseName, onSuccess, onFail) {
            if (this._active) return;
            if (!baseName) { onFail?.(); return; }

            const v = window.PlayerState?.video;
            if (!v) { onFail?.(); return; }

            this._active = true;
            try {
                const currentSrc = v.currentSrc || v.src || '';
                for (const source of SOURCE_ORDER) {
                    const url = buildUrl(baseName, source);
                    if (!url || url === currentSrc) continue;

                    let ok = false;
                    const tryLoad = new Promise((resolve) => {
                        const onData = () => resolve(true);
                        const onErr = () => resolve(false);
                        const done = () => {
                            v.removeEventListener('loadeddata', onData);
                            v.removeEventListener('canplay', onData);
                            v.removeEventListener('error', onErr);
                        };
                        v.addEventListener('loadeddata', onData, { once: true });
                        v.addEventListener('canplay', onData, { once: true });
                        v.addEventListener('error', onErr, { once: true });
                        try {
                            v.src = url;
                            v.load();
                        } catch { done(); resolve(false); }
                        // Si el recurso ya está listo en caché, los eventos pueden
                        // haberse disparado antes de attachar listeners: verificar.
                        setTimeout(() => {
                            if (!ok && v.readyState >= 3 && (v.currentSrc === url || v.src === url)) {
                                done(); resolve(true);
                            }
                        }, 600);
                        // Guardar ref para no resolver dos veces
                        try { v._vmUrl = url; } catch {}
                    });
                    ok = await tryLoad;
                    if (ok) {
                        if (CURRENT_VIDEO) { CURRENT_VIDEO.src = url; CURRENT_VIDEO.source = source; }
                        window.showTrvzstNotify?.(`✅ Reproduciendo desde ${source}`, 'success');
                        onSuccess?.(url, source);
                        return;
                    }
                }
                onFail?.();
                PlayerOverlays?.showError?.(
                    'No se pudo reproducir el video desde ninguna de las fuentes disponibles.',
                    v.error?.code
                );
                return;
            } finally {
                this._active = false;
            }
        }
    };

    window.VideoManager = VideoManager;
})();
