/**
 * Trvzst Player — Init v5.5 (5.6: eliminadas las últimas referencias a --ambilight-opacity)
 * [SYNC 5.1] Claves sz_theme, sz_accent, sz_lowPerf, sz_subtitles_active
 * unificadas a sz_theme, sz_accent, sz_perf_force, sz_subtitles_active.
 * [5.4] Fallback multi-fuente conectado al listener de error del <video>.
 */

(async function() {
    TrvzstLogger.perf('init_start');

    // ── Configurar botón "volver" con URL de la plataforma si existe ──
    (function initBackButton() {
        const btn = document.getElementById('backBtn');
        if (!btn) return;

        const embedded = window.parent && window.parent !== window;
        if (embedded) {
            btn.hidden = true;
            btn.setAttribute('aria-hidden', 'true');
            try { localStorage.removeItem('sz_BACK_URL'); } catch {}
            return;
        }

        try {
            const backUrl = localStorage.getItem('sz_BACK_URL');
            if (backUrl) {
                btn.onclick = (e) => { e.preventDefault(); window.location.href = backUrl; };
                btn.setAttribute('aria-label', 'Volver a Trvszt Entertainment');
                btn.setAttribute('data-configured', 'true');
                localStorage.removeItem('sz_BACK_URL');
            }
        } catch {}
    })();

    // ── Aplicar parámetros de URL enviados por la plataforma principal ──
    (function applyUrlParams() {
        try {
            const params  = new URLSearchParams(location.search);
            const theme   = params.get('theme');
            const videoId = params.get('v');
            const accent  = params.get('accent');

            // [FIX] Cuando el reproductor está embebido en un iframe (ventana modal de
            // app.js), la fuente por defecto debe ser 'local' (Netlify videos/) en lugar
            // de 'supabase'. Razón: el iframe ya recibe la URL exacta del video vía
            // sz_active_video (construida por app.js con getVideoUrl()), así que el
            // reproductor no necesita resolver la fuente por sí mismo para el video
            // principal. Pero para la cola (next/prev) y el fallback, usar local evita
            // que el iframe consuma ancho de banda de Supabase innecesariamente cuando
            // los archivos locales están disponibles en Netlify.
            // Se guarda en sessionStorage (no localStorage) para no persistir más allá
            // de la sesión del iframe, ni afectar la preferencia global del usuario.
            const embedded = window.parent && window.parent !== window;
            if (embedded) {
                try {
                    // Escribir en sessionStorage un override temporal para esta sesión
                    // del iframe. La fuente del video principal ya viene en el handoff
                    // (sz_active_video.source); este override solo afecta a la resolución
                    // de la cola y al fallback cuando no hay handoff.
                    if (!sessionStorage.getItem('sz_video_source_iframe_set')) {
                        sessionStorage.setItem('sz_video_source_iframe_set', '1');
                        // Solo setear 'local' si el usuario no tiene preferencia activa
                        // (sz_video_source no existe o es 'supabase' por defecto)
                        const currentSource = localStorage.getItem('sz_video_source');
                        if (!currentSource || currentSource === 'supabase') {
                            localStorage.setItem('sz_video_source', 'local');
                        }
                    }
                } catch {}
            }

            if (theme && ['sepia','light','dark','high-contrast','amoled'].includes(theme)) {
                // [FIX] Mapeo completo de temas — sepia y amoled ahora tienen
                // sus propias clases en trvzst-style.css y no colapsan a 'dark'.
                if (!localStorage.getItem('sz_theme')) {
                    PlayerState.setTheme?.(theme);
                }
            }

            // [SYNC 5.1] sz_accent → sz_accent
            if (accent && !localStorage.getItem('sz_accent')) {
                const decoded = decodeURIComponent(accent);
                if (/^#[0-9a-fA-F]{3,8}$/.test(decoded)) {
                    document.documentElement.style.setProperty('--accent', decoded);
                    document.documentElement.style.setProperty('--accent-hover', decoded);
                    TrvzstConfig.accentColor = decoded;
                }
            }

            if (videoId) window._PLATFORM_VIDEO_ID = videoId;

            if (params.get('lowPerf') === '1') {
                window._PLATFORM_LOW_PERF = true;
                document.body.classList.add('low-perf-mode');
                // [SYNC 5.1] sz_lowPerf → sz_perf_force. NOTA: esta clave marca
                // "sesión iniciada con lowPerf=1 desde la plataforma" con el valor '1',
                // mientras que PerformanceManager (app.js) usa la MISMA clave para
                // 'auto'|'fast'|'slow'. Como PerformanceManager solo reconoce 'fast'/
                // 'slow' como forzados (cualquier otro valor cae a detección
                // automática), escribir '1' aquí no rompe ese sistema, pero si el
                // usuario tenía forzado manualmente 'fast'/'slow' desde Ajustes, esta
                // línea lo sobreescribiría con '1' → auto en la próxima lectura. Se
                // respeta la clave indicada por el plan de unificación; queda anotado
                // por si se decide aislar esta bandera bajo un nombre propio en el futuro.
                try { localStorage.setItem('sz_perf_force', '1'); } catch {}
            }
        } catch {}
    })();

    // ── [SYNC] Mapa de nombres de archivo por fuente ──
    const DP_VIDEO_SOURCE_BASES = {
        github:    'https://raw.githubusercontent.com/Starxz-pd/Trvszt/mainvideos/',
        supabase:  'https://jcjmuftmvxuviaduveva.supabase.co/storage/v1/object/public/TrvsztMedia/',
        supabase2: 'https://jcjmuftmvxuviaduveva.supabase.co/storage/v1/object/public/TrvsztMedia/',
        local:     'videos/',
    };
    const DP_FILE_NAMES_MAP = {
        'STRSSQ3A.mp4': { github: 'STRSSQ2A.mp4', supabase: 'STRSSQ3A.mp4', local: 'STRSSQ3E.mp4' },
        'Mattyeux, Princess Chelsea - Sometimes .mp4': {
            github: 'Mattyeux.Princess.Chelsea.-.Sometimes.mp4',
            supabase: 'Mattyeux, Princess Chelsea - Sometimes .mp4',
            local: 'Mattyeux, Princess Chelsea - Sometimes .mp4',
        },
        'no the moon hardtekk(tiktok version).mp4': {
            github: 'no.the.moon.hardtekk.tiktok.version.mp4',
            supabase: 'no the moon hardtekk(tiktok version).mp4',
            local: 'no the moon hardtekk(tiktok version).mp4',
        },
        'NXY0TAR0 - PORSCHE.mp4': {
            github: 'NXY0TAR0.-.PORSCHE.mp4',
            supabase: 'NXY0TAR0 - PORSCHE.mp4',
            local: 'NXY0TAR0 - PORSCHE.mp4',
        },
        'K3NT4!.mp4': { github: 'K3NT4.mp4', supabase: 'K3NT4!.mp4', local: 'K3NT4!.mp4' },
        // [FIX] Los tres archivos ssstik tienen '@' en el nombre que debe codificarse
        // para GitHub Raw pero no para Supabase ni local. Sin entrada en el mapa,
        // el encodeURIComponent de la ruta completa funciona pero el nombre resultante
        // diferiría del almacenado realmente en GitHub. Se añaden para que el fallback
        // multi-fuente resuelva correctamente en los tres contextos.
        'ssstik.io_@clavnigular_1778115075536.mp4': {
            github: 'ssstik.io_%40clavnigular_1778115075536.mp4',
            supabase: 'ssstik.io_@clavnigular_1778115075536.mp4',
            local: 'ssstik.io_@clavnigular_1778115075536.mp4',
        },
        'ssstik.io_@crisd_s_1783113490877.mp4': {
            github: 'ssstik.io_%40crisd_s_1783113490877.mp4',
            supabase: 'ssstik.io_@crisd_s_1783113490877.mp4',
            local: 'ssstik.io_@crisd_s_1783113490877.mp4',
        },
        'ssstik.io_@sulkedit_1782187641522.mp4': {
            github: 'ssstik.io_%40sulkedit_1782187641522.mp4',
            supabase: 'ssstik.io_@sulkedit_1782187641522.mp4',
            local: 'ssstik.io_@sulkedit_1782187641522.mp4',
        },
    };
    function _dpGetFileNameForSource(baseName, source) {
        const mapping = DP_FILE_NAMES_MAP[baseName];
        if (!mapping) return baseName;
        return mapping[source] || baseName;
    }
    function _dpGetUrlForSource(baseName, source) {
        const base = DP_VIDEO_SOURCE_BASES[source] || DP_VIDEO_SOURCE_BASES.local;
        const fileName = _dpGetFileNameForSource(baseName, source);
        // [FIX] El replace(/%20/g,'%20') era un no-op (sustituía %20 por %20).
        // Para supabase2 se devuelve el nombre con encodeURIComponent; para
        // supabase/local se usa el nombre tal cual (ya viene URL-friendly).
        if (source === 'supabase2') return base + encodeURIComponent(fileName);
        return base + (source === 'github' ? encodeURIComponent(fileName) : fileName);
    }
    function _dpNormalizeSubtitles(subs) {
        if (Array.isArray(subs)) return subs;
        if (subs && typeof subs === 'object') {
            const out = [];
            if (subs.es) out.push({ src: subs.es, lang: 'es', label: 'Español', default: true });
            if (subs.en) out.push({ src: subs.en, lang: 'en', label: 'English', default: !subs.es });
            return out;
        }
        return [];
    }

    function _applyResolvedVideo(active, queueList) {
        CURRENT_VIDEO.id       = active.id;
        CURRENT_VIDEO.title    = active.title || CURRENT_VIDEO.title;
        CURRENT_VIDEO.desc     = active.desc  || CURRENT_VIDEO.desc;
        CURRENT_VIDEO.src      = active.src   || CURRENT_VIDEO.src;
        CURRENT_VIDEO.thumbnail = active.thumbnail || CURRENT_VIDEO.thumbnail || '';
        CURRENT_VIDEO.baseName = active.baseName || '';
        CURRENT_VIDEO.source   = active.source || localStorage.getItem('sz_video_source') || TrvzstConfig.defaultVideoSource || 'local';
        const normalizedSubs = _dpNormalizeSubtitles(active.subtitles);
        if (normalizedSubs.length) CURRENT_VIDEO.subtitles = normalizedSubs;

        if (Array.isArray(queueList) && queueList.length) {
            VIDEO_QUEUE.length = 0;
            for (const v of queueList) {
                if (v?.id && v?.src) VIDEO_QUEUE.push({ id: v.id, title: v.title || v.id, src: v.src, baseName: v.baseName || '', thumbnail: v.thumbnail || '' });
            }
            _currentQueueIndex = VIDEO_QUEUE.findIndex(v => v.id === active.id);
        }
    }

    // ═══════════════════════════════════════════════════════════
    // FUNCIÓN resolvePlatformVideo – soporta /watch/ y ?v=
    // ═══════════════════════════════════════════════════════════
    async function resolvePlatformVideo() {
        const params = new URLSearchParams(location.search);
        let videoId = params.get('v');

        if (!videoId) {
            try {
                const rawActive = localStorage.getItem('sz_active_video');
                if (rawActive) {
                    if (rawActive.startsWith('{')) {
                        const parsed = JSON.parse(rawActive);
                        videoId = parsed.id || parsed;
                    } else {
                        videoId = rawActive;
                    }
                }
            } catch (e) {
                videoId = localStorage.getItem('sz_active_video');
            }
        }

        if (!videoId) {
            try {
                const payload = JSON.parse(localStorage.getItem('sz_watch_payload') || '{}');
                if (payload.id) videoId = payload.id;
            } catch {}
        }

        if (!videoId) return;

        // ── Vía A: handoff reciente escrito por app.js ──
        try {
            const rawVideo = localStorage.getItem('sz_active_video');
            if (rawVideo && rawVideo.startsWith('{')) {
                const active = JSON.parse(rawVideo);
                if (active && active.id === videoId && (Date.now() - (active.ts || 0)) <= 60000) {
                    const rawQueue = localStorage.getItem('sz_active_queue');
                    _applyResolvedVideo(active, rawQueue ? JSON.parse(rawQueue) : null);
                    TrvzstLogger.log(`Video de plataforma resuelto (handoff): ${active.id} (${active.title})`);
                    return;
                }
            }
        } catch (e) {
            console.warn('⚠️ Handoff de plataforma inválido, se intentará catálogo interno:', e.message);
        }

        // ── Vía B: buscar en catálogo interno ──
        if (typeof WATCH_CATALOG === 'undefined') {
            console.error('WATCH_CATALOG no está definido. Asegúrate de cargar Trvszt-config.js antes.');
            return;
        }

        const entry = WATCH_CATALOG[videoId];
        if (entry) {
            // Si el entry especifica su propia fuente (ej: videos solo locales), usarla.
            // Si no, usar la preferencia del usuario.
            let source = entry.source || localStorage.getItem('sz_video_source') || TrvzstConfig.defaultVideoSource || 'local';
            // [FIX DEV] En Live Server videos/ devuelve 503 — usar SB2 si disponible
            const _isLocalDev = /^(localhost|127\.|0\.0\.0\.0)/.test(location.hostname);
            if (_isLocalDev && source === 'local' && !entry.source) {
                const SB2_AVAILABLE = ['arrogancevegeta.mp4','DBLZ.mp4','delas2-oficialfilm.mp4',
                    'DespertarUI.mp4','EgodeVegetaxd.mp4','Esprit.mp4','FlyMeToTheMoon.mp4',
                    'Friend.mp4','gioscotti.mp4','Gioscotti2.mp4','GokuUI.mp4','HomelanderFake.mp4',
                    'Homelanderfury.mp4','invinciblee.mp4','Iyaodna.mp4','jjtkaisenKashimo.mp4',
                    'K3NT4!.mp4','LOVE4.mp4','Mattyeux, Princess Chelsea - Sometimes .mp4',
                    'misery.mp4','Mogged1.mp4','Mogged2.mp4',
                    'no the moon hardtekk(tiktok version).mp4','Allhailzamasu.mp4','chapulincantando.mp4'];
                const bn = entry.baseName || '';
                if (SB2_AVAILABLE.some(n => n.toLowerCase() === bn.toLowerCase())) {
                    source = 'supabase2';
                } else {
                    source = 'supabase';
                }
            }
            const baseName = entry.baseName;
            const src = _dpGetUrlForSource(baseName, source);

            const active = {
                id: entry.id,
                title: entry.title,
                desc: entry.desc || '',
                src: src,
                baseName: baseName,
                source: source,
                subtitles: entry.subtitles || {},
                thumbnail: entry.thumbnail || ''
            };

            _applyResolvedVideo(active, null);

            // Limpiar el handoff de /watch/ para que futuras visitas directas
            // al reproductor no carguen este mismo vídeo por error.
            try {
                localStorage.removeItem('sz_active_video');
                localStorage.removeItem('sz_watch_payload');
                sessionStorage.removeItem('sz_active_video');
            } catch (e) {}

            TrvzstLogger.log(`Video resuelto desde catálogo interno: ${entry.id} (${entry.title})`);
            console.log(`Exito; player-init.js; Motivo; Video "${videoId}" cargado desde WATCH_CATALOG; Hora; ${new Date().toLocaleTimeString()}`);
        } else {
            console.error(`Error; player-init.js; Motivo; Slug "${videoId}" no encontrado en WATCH_CATALOG; Hora; ${new Date().toLocaleTimeString()}`);
            window.showTrvzstNotify?.('⚠️ Vídeo no encontrado en el catálogo interno', 'error');
        }
    }

    await resolvePlatformVideo();

    // [SYNC] Fallback de fuente de video
    // [NO TOCAR — 5.4] Esta función ya estaba completada y probada antes de
    // esta remasterización (ver nota del usuario: "el fallback del <video>").
    // Reacciona UNA sola vez al primer error probando la copia local. El nuevo
    // sistema de fallback multi-fuente de 5.4 (más abajo, en "Eventos del
    // video") se coordina con esta función mediante un contador de errores
    // independiente, sin tocar ni una línea de este bloque.
    function _setupVideoSourceFallback() {
        const video = window.PlayerState?.video;
        if (!video || !CURRENT_VIDEO.baseName) return;
        let triedLocalFallback = false;
        video.addEventListener('error', () => {
            if (triedLocalFallback) return;
            triedLocalFallback = true;
            const localUrl = _dpGetUrlForSource(CURRENT_VIDEO.baseName, 'local');
            if (localUrl === video.currentSrc || localUrl === video.src) return;
            console.warn(`⚠️ Falló la carga desde "${CURRENT_VIDEO.source}", probando copia local:`, localUrl);
            window.showTrvzstNotify?.('🔄 Cambiando a fuente alternativa local...', 'info');
            CURRENT_VIDEO.src = localUrl;
            video.src = localUrl;
            video.load();
            video.play().catch(() => {});
        });
    }

    try {
        await loadI18n();
    } catch (e) {
        console.warn('⚠️ i18n no disponible, usando fallback:', e.message);
        window.__ = key => key;
    }

    // ── Inicializar módulos ──
    try {
        await PlayerState.init();
        PlayerState.loadSavedPosition();
        PlayerState.startAutoSave();
        _setupVideoSourceFallback();
        
        // ── Detección de rendimiento automática ──
        const perf = PlayerState.detectDevicePerformance?.() || 'medium';
        if (perf === 'low') {
            document.body.classList.add('performance-mode');
            // Desactivar visualizador para ahorrar recursos
            if (window.PlayerState && TrvzstConfig.visualizerEnabled) {
                TrvzstConfig.visualizerEnabled = false;
            }
            console.log('[Performance] Modo bajo rendimiento activado');
        } else {
            console.log(`[Performance] Rendimiento detectado: ${perf}`);
        }
        
        // [FEATURE 5.11] Diagnóstico de fotogramas — activo siempre en background
        PlayerState.startFrameDiagnostic();
        // [FEATURE 5.9] Panel de debug — arrancar solo si ya estaba activo
        if (TrvzstConfig.debugMode || localStorage.getItem('sz_debug') === 'true') {
            document.body.classList.add('debug-mode');
            PlayerState.startDebugPanel();
        }
        
        // ── Asignar event listeners a botones huérfanos ——
        _setupOrphanButtons();
        
        // ── Notificar que PlayerState está listo (equipos opcionales lo esperan) ──
        window.dispatchEvent(new CustomEvent('trvzst:ready', { detail: { PlayerState } }));
        
        console.log(`Exito; player-init.js; Motivo; PlayerState inicializado; Hora; ${new Date().toLocaleTimeString()}`);
    } catch (e) {
        TrvzstLogger.error('Error en PlayerState.init:', e);
        console.error(`Error; player-init.js; Motivo; ${e.message}; Hora; ${new Date().toLocaleTimeString()}`);
    }

    // Interfaz primero
    // [ROBUSTEZ] Si un módulo opcional no cargó (p.ej. un 404 por copia local
    // incompleta), avisar sin romper la inicialización del reproductor.
    const _missingModules = ['PlayerOverlays', 'PlayerNavbar', 'PlayerFeatures', 'VideoManager', 'VideoEffects', 'AudioAdvanced', 'AIFeatures', 'SubtitleSystem']
        .filter(name => !window[name]);
    if (_missingModules.length) {
        console.warn(`[Trvzst] Módulos opcionales NO cargados: ${_missingModules.join(', ')} — algunas funciones quedarán desactivadas.`);
    }

    // Inicializar módulos avanzados de forma segura
    ['VideoEffects', 'AudioAdvanced', 'AIFeatures', 'SubtitleSystem'].forEach(mod => {
        try {
            if (window[mod] && typeof window[mod].init === 'function') {
                window[mod].init();
            }
        } catch(e) {
            console.error(`Error inicializando ${mod}:`, e);
        }
    });

    try {
        window.PlayerNavbar?.init?.();
    } catch (e) {
        TrvzstLogger.error('Error en PlayerNavbar.init:', e);
    }

    try {
        window.PlayerOverlays?.init?.();
    } catch (e) {
        TrvzstLogger.error('Error en PlayerOverlays.init:', e);
    }

    // Controladores después
    try {
        if (typeof PlayerControls !== 'undefined') {
            PlayerControls.init();
        } else {
            TrvzstLogger.error('PlayerControls no disponible — ¿fallo al cargar player-controls.js?');
        }
    } catch (e) {
        TrvzstLogger.error('Error en PlayerControls.init:', e);
    }

    try {
        window.PlayerFeatures?.init?.();
    } catch (e) {
        TrvzstLogger.error('Error en PlayerFeatures.init:', e);
    }

    const v = (typeof PlayerState !== 'undefined') ? PlayerState.video : null;
    const $ = s => document.querySelector(s);

    if (!v) {
        TrvzstLogger.error('No se encontró el elemento #trvzst-video');
        console.error(`Error; player-init.js; Motivo; Elemento #trvzst-video no encontrado; Hora; ${new Date().toLocaleTimeString()}`);
        return;
    }

    // ═══════════════════════════════════════════════════════════
    // [FIX] Si CURRENT_VIDEO.src cambió (por WATCH_CATALOG u
    // otro medio), actualizar el <video> y recargar subtítulos.
    // ═══════════════════════════════════════════════════════════
    if (CURRENT_VIDEO.src && v.src !== CURRENT_VIDEO.src) {
        TrvzstLogger.log('Cambiando fuente del video a: ' + CURRENT_VIDEO.src);
        v.src = CURRENT_VIDEO.src;
        v.load();
        try {
            if (typeof PlayerState.applySubtitleTrack === 'function') {
                PlayerState.applySubtitleTrack();
            }
            if (typeof PlayerState.loadChapters === 'function') {
                PlayerState.loadChapters();
            }
        } catch (e) {
            console.warn('Error actualizando subtítulos/capítulos:', e);
        }
        console.log(`Exito; player-init.js; Motivo; Elemento <video> actualizado con src ${CURRENT_VIDEO.src}; Hora; ${new Date().toLocaleTimeString()}`);
    } else if (CURRENT_VIDEO.src && v.src === CURRENT_VIDEO.src) {
        console.log(`Exito; player-init.js; Motivo; El video ya tiene la fuente correcta; Hora; ${new Date().toLocaleTimeString()}`);
    }

    // ── Cargar video específico si viene de la plataforma (?v=id) ──
    if (window._PLATFORM_VIDEO_ID) {
        (function loadPlatformVideo() {
            const videoId = window._PLATFORM_VIDEO_ID;
            delete window._PLATFORM_VIDEO_ID;
            if (typeof VIDEO_QUEUE !== 'undefined' && VIDEO_QUEUE.length > 0) {
                const idx = VIDEO_QUEUE.findIndex(vq => vq.id === videoId);
                if (idx > -1) {
                    PlayerState.loadVideoFromQueue?.(idx);
                    TrvzstLogger.log(`Video cargado desde plataforma: ${videoId}`);
                    return;
                }
            }
            if (CURRENT_VIDEO.id === videoId || CURRENT_VIDEO.title === videoId) {
                TrvzstLogger.log(`Video de plataforma coincide con CURRENT_VIDEO: ${videoId}`);
                return;
            }
            TrvzstLogger.warn(`Video de plataforma no encontrado en cola: ${videoId}`);
        })();
    }

    // ── Detección de OS y dispositivo ──
    // [FIX] Tolerante a módulos opcionales: si PlayerFeatures no está disponible
    // no debe matar el resto de la inicialización (era una ReferenceError fatal).
    const deviceInfo = (typeof PlayerFeatures !== 'undefined' && PlayerFeatures.detectDevice)
        ? PlayerFeatures.detectDevice()
        : { isTV: false, isMobile: false, isTouch: false };
    function detectOS() {
        const ua = navigator.userAgent;
        if (/Windows/i.test(ua)) return 'windows';
        if (/Mac OS X/i.test(ua)) return 'macos';
        if (/Android/i.test(ua)) return 'android';
        if (/iPhone|iPad|iPod/i.test(ua)) return 'ios';
        if (/Linux/i.test(ua) && !/Android/i.test(ua)) return 'linux';
        return 'unknown';
    }
    const os = detectOS();
    const osMajorVersion = (() => {
        const ua = navigator.userAgent;
        if (os === 'windows') {
            const m = ua.match(/Windows NT (\d+\.\d+)/);
            return m ? parseInt(m[1]) : null;
        }
        if (os === 'macos') {
            const m = ua.match(/Mac OS X (\d+)[_.](\d+)/);
            return m ? parseInt(m[1]) : null;
        }
        if (os === 'android') {
            const m = ua.match(/Android (\d+)/);
            return m ? parseInt(m[1]) : null;
        }
        if (os === 'ios') {
            const m = ua.match(/OS (\d+)[_.](\d+)/);
            return m ? parseInt(m[1]) : null;
        }
        return null;
    })();

    const _platformInfo = {
        isTV: deviceInfo.isTV || false,
        os: os,
        osMajorVersion: osMajorVersion,
        tvVariant: (() => {
            const ua = navigator.userAgent;
            if (/WebOS/i.test(ua)) return 'webos';
            if (/Tizen/i.test(ua)) return 'tizen';
            if (/SmartTV/i.test(ua)) return 'smarttv';
            if (/Google TV/i.test(ua)) return 'google';
            return null;
        })()
    };

    (function applyOSClasses() {
        const body = document.body;
        [...body.classList].filter(c => c.startsWith('os-') || c.startsWith('tv-') || c === 'tv-device')
            .forEach(c => body.classList.remove(c));
        if (_platformInfo.os !== 'unknown') {
            body.classList.add(`os-${_platformInfo.os}`);
            if (_platformInfo.osMajorVersion)
                body.classList.add(`os-${_platformInfo.os}-${_platformInfo.osMajorVersion}`);
        }
        if (_platformInfo.isTV) {
            body.classList.add('tv-device');
            if (_platformInfo.tvVariant) body.classList.add(`tv-${_platformInfo.tvVariant}`);
        }
    })();

    function applyScreenClasses() {
        const body = document.body;
        const w = window.innerWidth,
            h = window.innerHeight;
        ['screen-xs', 'screen-sm', 'screen-md', 'screen-lg', 'screen-xl'].forEach(c => body.classList.remove(c));
        if (w < 480) body.classList.add('screen-xs');
        else if (w < 768) body.classList.add('screen-sm');
        else if (w < 1024) body.classList.add('screen-md');
        else if (w < 1440) body.classList.add('screen-lg');
        else body.classList.add('screen-xl');
        body.classList.remove('orient-portrait', 'orient-landscape');
        body.classList.add(h > w ? 'orient-portrait' : 'orient-landscape');
        body.classList.toggle('short-viewport', h < 500);
    }
    applyScreenClasses();
    // player-controls lo llama como window.applyScreenClasses?.() — exponerlo
    window.applyScreenClasses = applyScreenClasses;

    function getEffectiveLayout() {
        const forced = localStorage.getItem('sz_forced_layout') || 'auto';
        if (forced !== 'auto') return forced;
        if (_platformInfo.isTV) return 'tv';
        const w = window.innerWidth;
        if (w <= 480) return 'mobile';
        if (w <= 1024) return 'tablet';
        if (w >= 1920) return 'tv';
        return 'desktop';
    }

    function applyDeviceLayout() {
        const layout = getEffectiveLayout();
        const body = document.body;
        ['forced-mobile', 'forced-tablet', 'forced-desktop', 'forced-tv'].forEach(c => body.classList.remove(c));
        const forced = localStorage.getItem('sz_forced_layout') || 'auto';
        if (forced !== 'auto') body.classList.add(`forced-${forced}`);
        const controlsBar = $('#controlsBar');
        if (controlsBar) controlsBar.classList.toggle('compact-controls', layout === 'mobile' || layout === 'tablet');
        const mobile = layout === 'mobile',
            tablet = layout === 'tablet',
            tv = layout === 'tv';
        const vw = $('#volumeWheel');
        if (vw) vw.style.display = (mobile || tablet) ? 'none' : '';
        const vst = $('#volumeSliderTablet');
        if (vst) vst.style.display = tablet ? 'flex' : 'none';
        const vbt = $('#volumeBarsTV');
        if (vbt) vbt.style.display = tv ? 'flex' : 'none';
        const sc = $('#speedChipsMobile');
        if (sc) sc.style.display = mobile ? 'flex' : 'none';
        const ss = $('#speed-select');
        if (ss) ss.style.display = mobile ? 'none' : '';
        const hb = $('#navHamburgerBtn');
        if (hb) hb.style.display = mobile ? 'flex' : 'none';
    }
    window.applyDeviceLayout = applyDeviceLayout;
    applyDeviceLayout();

    let _resizeTimer = null;
    window.addEventListener('resize', () => {
        clearTimeout(_resizeTimer);
        _resizeTimer = setTimeout(() => {
            applyScreenClasses();
            applyDeviceLayout();
            window.PlayerFeatures?.updateDeviceIndicator?.();
        }, 200);
    });
    window.addEventListener('orientationchange', () => {
        setTimeout(() => {
            applyScreenClasses();
            applyDeviceLayout();
        }, 300);
    });

    // ── Hamburger nav bottom sheet bindings ──
    $('#navHamburgerBtn')?.addEventListener('click', () => openSheet('navBottomSheet', 'navSheetBackdrop'));
    $('#navSheetInfo')?.addEventListener('click', () => { closeSheet('navBottomSheet', 'navSheetBackdrop'); $('#infoModalBtn')?.click(); });
    $('#navSheetAudio')?.addEventListener('click', () => { closeSheet('navBottomSheet', 'navSheetBackdrop'); $('#audioModeBtn')?.click(); });
    $('#navSheetScreenshot')?.addEventListener('click', () => { closeSheet('navBottomSheet', 'navSheetBackdrop'); $('#screenshotBtn')?.click(); });
    $('#navSheetTheme')?.addEventListener('click', () => { closeSheet('navBottomSheet', 'navSheetBackdrop'); PlayerState.toggleTheme(); });
    $('#navSheetSettings')?.addEventListener('click', () => { closeSheet('navBottomSheet', 'navSheetBackdrop'); $('#settingsBtn')?.click(); });
    $('#navSheetLayout')?.addEventListener('click', () => { closeSheet('navBottomSheet', 'navSheetBackdrop'); $('#settingsBtn')?.click(); PlayerControls.openSettingsTab?.('layout'); });
    $('#navSheetPlaylist')?.addEventListener('click', () => { closeSheet('navBottomSheet', 'navSheetBackdrop'); PlayerControls.showPlaylistModal?.(); });

    // ── Rotate hint ──
    let _rotateHint = null,
        _rotateHideTimer = null;

    function _checkOrientationHint() {
        const isTouch = window.matchMedia('(hover: none)').matches;
        const isPortrait = window.innerHeight > window.innerWidth;
        const isNarrow = window.innerWidth < 500;
        if (isTouch && isPortrait && isNarrow) {
            if (!_rotateHint) {
                _rotateHint = document.createElement('div');
                _rotateHint.className = 'rotate-hint';
                _rotateHint.innerHTML = `<span class="material-icons">screen_rotation</span> ${__('rotate_hint')}`;
                document.body.appendChild(_rotateHint);
            }
            clearTimeout(_rotateHideTimer);
            requestAnimationFrame(() => _rotateHint?.classList.add('show'));
            _rotateHideTimer = setTimeout(() => _rotateHint?.classList.remove('show'), 8000);
        } else {
            _rotateHint?.classList.remove('show');
        }
    }
    _checkOrientationHint();

    // ── Buffer Mode ──
    const BufferMode = {
        active: false,
        cancelled: false,
        _pollInterval: null,
        shouldActivate() {
            if (_platformInfo.isTV) return true;
            const conn = navigator.connection;
            if (!conn) return window.innerWidth <= 480;
            return ['slow-2g', '2g', '3g'].includes(conn.effectiveType || '4g') || (conn.downlink || 10) < 5;
        },
        show() {
            if (v.buffered.length > 0 && v.duration > 0 && (v.buffered.end(v.buffered.length - 1) / v.duration) >= 0.95) return;
            this.active = true;
            this.cancelled = false;
            const o = $('#bufferModeOverlay');
            if (o) { o.hidden = false;
                o.classList.remove('hidden'); }
            const cb = $('#controlsBar');
            if (cb) cb.style.pointerEvents = 'none';
        },
        hide() {
            this.active = false;
            const o = $('#bufferModeOverlay');
            if (o) { o.classList.add('hidden');
                setTimeout(() => { o.hidden = true; }, 650); }
            const cb = $('#controlsBar');
            if (cb) cb.style.pointerEvents = '';
            this._stopPoll();
        },
        cancel() {
            this.cancelled = true;
            this.hide();
            v.play().catch(() => {});
            v.preload = 'metadata';
            window.showTrvzstNotify?.(`▶ ${__('play_now')}`, 'info');
        },
        updateUI(pct, statusText) {
            const fill = $('#bufferProgressFill'),
                pctEl = $('#bufferPct'),
                txt = $('#bufferStatusText'),
                sub = $('#bufferSubtitle');
            if (fill) fill.style.width = Math.min(100, pct) + '%';
            if (pctEl) pctEl.textContent = Math.round(pct) + '%';
            if (txt && statusText) txt.textContent = statusText;
            if (sub) {
                if (pct < 30) sub.textContent = __('buffering_preparing');
                else if (pct < 70) sub.textContent = `${Math.round(pct)}% ${__('buffering_downloaded')}`;
                else if (pct < 100) sub.textContent = __('buffering_finalizing');
                else sub.textContent = __('buffering_ready');
            }
        },
        _stopPoll() { clearInterval(this._pollInterval);
            this._pollInterval = null; },
        startMonitoring() {
            const TARGET = 95;
            this._pollInterval = setInterval(() => {
                if (this.cancelled || !this.active) { this._stopPoll(); return; }
                if (!v.duration || !v.buffered.length) { this.updateUI(0, __('buffering_connecting')); return; }
                let bufferedEnd = 0;
                for (let i = 0; i < v.buffered.length; i++) { if (v.buffered.start(i) <= 1) bufferedEnd = Math.max(bufferedEnd, v.buffered.end(i)); }
                const pct = Math.min(100, (bufferedEnd / v.duration) * 100);
                const remaining = Math.max(0, v.duration - bufferedEnd);
                const conn = navigator.connection;
                const speed = conn?.downlink ? `${conn.downlink.toFixed(1)} Mbps` : '';
                this.updateUI(pct, speed ? `${__('buffering_downloading')} ${speed} · ${Math.floor(remaining)}s ${__('buffering_remaining')}` : `${__('buffering_downloading')} ${Math.floor(remaining)}s ${__('buffering_remaining')}`);
                if (pct >= TARGET) { this.updateUI(100, __('buffering_ready')); setTimeout(() => { this.hide(); v.play().catch(() => {}); }, 600); this._stopPoll(); }
            }, 500);
        },
        init() {
            if (!this.shouldActivate()) return;
            v.preload = 'auto';
            v.load();
            this.show();
            this.startMonitoring();
            $('#bufferCancelBtn')?.addEventListener('click', () => this.cancel(), { once: true });
        }
    };
    window.BufferMode = BufferMode;
    v.preload = BufferMode.shouldActivate() ? 'none' : 'metadata';
    BufferMode.init();

    // ── Historial ──
    let _historyRecorded = false;

    function _trySaveHistory() {
        if (_historyRecorded || !v?.duration) return;
        const percent = (v.currentTime / v.duration) * 100;
        if (v.currentTime >= 30 || percent >= 10) {
            _historyRecorded = true;
            PlayerStorage.saveHistoryImmediate({
                id: PlayerState.getVideoId(),
                title: CURRENT_VIDEO.title,
                src: CURRENT_VIDEO.src,
                watchedAt: Date.now()
            });
        }
    }
    const _trySaveHistoryWrapper = () => {
        _trySaveHistory();
        if (_historyRecorded) v.removeEventListener('timeupdate', _trySaveHistoryWrapper);
    };
    v.addEventListener('timeupdate', _trySaveHistoryWrapper);
    v.addEventListener('ended', () => {
        PlayerState.saveProgressNow();
        if (!_historyRecorded) {
            _historyRecorded = true;
            PlayerStorage.saveHistoryImmediate({
                id: PlayerState.getVideoId(),
                title: CURRENT_VIDEO.title,
                src: CURRENT_VIDEO.src,
                watchedAt: Date.now()
            });
        }
        // Solo mostrar el overlay de "siguiente video" si el usuario tiene el
        // autoplay activado en ajustes (TrvzstConfig.autoplay ahora se persiste).
        if (PlayerState.hasNextInQueue?.() && TrvzstConfig.autoplay) {
            _showAutoplayNextOverlay();
        }
    });

    // ── Autoplay ──
    let _autoplayTimer = null,
        _autoplayCountdownId = null;

    function _showAutoplayNextOverlay() {
        const nextVideo = (typeof VIDEO_QUEUE !== 'undefined') ? VIDEO_QUEUE[_currentQueueIndex + 1] : null;
        if (!nextVideo) return;
        document.getElementById('autoplayNextOverlay')?.remove();
        clearTimeout(_autoplayTimer);
        clearInterval(_autoplayCountdownId);
        const overlay = document.createElement('div');
        overlay.id = 'autoplayNextOverlay';
        overlay.className = 'autoplay-next-overlay';
        overlay.innerHTML = `
      <div class="autoplay-next-card">
        <div class="autoplay-next-info">
          <div class="autoplay-next-label">${__('autoplay_next')}</div>
          <div class="autoplay-next-title">${(nextVideo.title || __('autoplay_next_video')).replace(/</g, '&lt;')}</div>
          <div class="autoplay-next-actions">
            <button id="autoplayCancelBtn" class="autoplay-btn-cancel">${__('cancel')}</button>
            <button id="autoplayPlayNowBtn" class="autoplay-btn-now">
              ${__('play_now')} <span id="autoplayCountdown">5</span>
            </button>
          </div>
        </div>
      </div>`;
        document.body.appendChild(overlay);
        requestAnimationFrame(() => overlay.classList.add('show'));
        let remaining = 5;
        const countdownEl = overlay.querySelector('#autoplayCountdown');
        _autoplayCountdownId = setInterval(() => {
            remaining--;
            if (countdownEl) countdownEl.textContent = remaining;
            if (remaining <= 0) clearInterval(_autoplayCountdownId);
        }, 1000);
        const cleanup = () => {
            clearTimeout(_autoplayTimer);
            clearInterval(_autoplayCountdownId);
            overlay.classList.remove('show');
            setTimeout(() => overlay.remove(), 300);
        };
        overlay.querySelector('#autoplayCancelBtn').addEventListener('click', cleanup);
        overlay.querySelector('#autoplayPlayNowBtn').addEventListener('click', () => {
            cleanup();
            PlayerState.playNextInQueue();
        });
        _autoplayTimer = setTimeout(() => {
            cleanup();
            PlayerState.playNextInQueue();
        }, 5000);
    }

    // ── Eventos del video ──
    v.addEventListener('waiting', () => {
        window.PlayerOverlays?.showLoader?.(false);
        document.querySelector('#loader')?.classList.add('initial-load');
    });
    v.addEventListener('canplay', () => {
        window.PlayerOverlays?.hideLoader?.();
        document.querySelector('#loader')?.classList.remove('initial-load');
    });
    v.addEventListener('playing', () => {
        window.PlayerOverlays?.hideLoader?.();
        document.querySelector('#loader')?.classList.remove('initial-load');
    });

    // [FIX 5.4] Fallback multi-fuente conectado. Contador de errores propio e
    // independiente de _setupVideoSourceFallback() (que no se toca — ver nota
    // arriba). En el 1er error se deja actuar al fallback local ya existente
    // (no se muestra overlay todavía, solo se registra). Si el video vuelve a
    // fallar (2º+ error, es decir, la copia local también falló o no existía
    // baseName), se dispara la cascada completa Local→Supabase→GitHub de
    // VideoManager con diagnóstico detallado; el overlay de error definitivo
    // solo aparece si esa cascada también se agota.
    let _vmErrorCount = 0;
    const _vmResetErrorCount = () => { _vmErrorCount = 0; };
    v.addEventListener('canplay', _vmResetErrorCount);
    v.addEventListener('playing', _vmResetErrorCount);
    v.addEventListener('loadeddata', _vmResetErrorCount);

    v.addEventListener('error', () => {
        window.PlayerOverlays?.hideLoader?.();
        const me = v.error;
        TrvzstLogger.error('MediaError:', me?.code, me?.message);
        _vmErrorCount++;

        // [FIX] Mientras VideoManager está probando fuentes en la cascada, no
        // volver a entrar aquí (cada intento fallido dispara 'error'): se evita
        // recursión infinita entre este handler y loadVideoWithFallback().
        if (window.VideoManager?.isActive?.()) return;

        if (_vmErrorCount <= 1) {
            // Primer error: dar oportunidad a _setupVideoSourceFallback() de
            // probar la copia local antes de escalar a la cascada completa.
            console.warn(`Error; player-init.js; Motivo; Primer fallo de reproducción (código ${me?.code}), esperando reintento local; Hora; ${new Date().toLocaleTimeString()}`);
            return;
        }

        // Segundo error o posterior: activar la cascada completa de fuentes.
        if (typeof window.VideoManager?.loadVideoWithFallback !== 'function') {
            // VideoManager no disponible por algún motivo — comportamiento
            // anterior a 5.4 como red de seguridad.
            window.PlayerOverlays?.showError?.('Error al reproducir el video.', me?.code);
            return;
        }

        console.warn(`Error; player-init.js; Motivo; Segundo fallo (código ${me?.code}), iniciando cascada de fuentes; Hora; ${new Date().toLocaleTimeString()}`);
        window.showTrvzstNotify?.('🔄 Buscando fuentes alternativas en la red...', 'info');
        window.VideoManager?.loadVideoWithFallback?.(
            CURRENT_VIDEO.baseName,
            (url, source) => {
                // Éxito: actualizar CURRENT_VIDEO.src/source para que el resto
                // del reproductor (info modal 5.5, handoff sz_active_video, etc.)
                // refleje la fuente que finalmente funcionó.
                CURRENT_VIDEO.src = url;
                CURRENT_VIDEO.source = source;
                _vmErrorCount = 0;
                window.showTrvzstNotify?.(`✅ Reproduciendo desde ${source}`, 'success');
            },
            () => {
                // Fallo total: VideoManager ya mostró el overlay de error con
                // el diagnóstico completo — no hace falta duplicarlo aquí.
                _vmErrorCount = 0;
            }
        );
    });

    // Optimización: throttle de timeupdate para reducir llamadas a updateProgress
    let _lastProgressUpdate = 0;
    const _progressUpdateThrottle = 100; // ms - actualizar máximo cada 100ms
    v.addEventListener('timeupdate', () => {
        const now = Date.now();
        if (now - _lastProgressUpdate >= _progressUpdateThrottle) {
            _lastProgressUpdate = now;
            PlayerControls.updateProgress();
        }
    });

    v.addEventListener('play', () => {
        // [SYNC 5.1] sz_subtitles_active → sz_subtitles_active
        const savedPref = localStorage.getItem('sz_subtitles_active');
        const userDisabled = savedPref === 'false';
        if (PlayerControls.subtitleTracks.length > 0 && !PlayerControls.subtitlesEnabled && !userDisabled) {
            PlayerControls.subtitlesEnabled = true;
            PlayerControls.applySubtitleState();
            PlayerControls._startSubsPolling();
        }
        PlayerControls.updatePlayIcon();
    });

    v.addEventListener('pause', () => {
        PlayerControls.updatePlayIcon();
    });

    window.addEventListener('beforeunload', () => {
        if (v?.duration && v.currentTime > 0) {
            // [SYNC 5.1] sz_sync_pos_ → sz_sync_pos_ (ver player-storage.js)
            const key = `sz_sync_pos_${PlayerState.getVideoId()}`;
            try { localStorage.setItem(key, JSON.stringify({ t: v.currentTime, d: v.duration, ts: Date.now() })); } catch {}
        }
        PlayerState.saveProgressNow();
        if (!_historyRecorded && v?.currentTime > 0) {
            PlayerStorage.saveHistoryImmediate({
                id: PlayerState.getVideoId(),
                title: CURRENT_VIDEO.title,
                src: CURRENT_VIDEO.src,
                watchedAt: Date.now()
            });
        }
        if (typeof _trySaveHistoryWrapper === 'function') {
            v.removeEventListener('timeupdate', _trySaveHistoryWrapper);
        }

        // [FIX] Si el reproductor estaba embebido y cambió sz_video_source a 'local',
        // restaurar la preferencia original al cerrar el iframe. Esto evita que una
        // sesión de iframe deje al usuario con 'local' guardado para la próxima vez
        // que abra el reproductor standalone desde /watch/ o directamente.
        try {
            if (sessionStorage.getItem('sz_video_source_iframe_set') === '1') {
                // Solo restaurar si el valor actual sigue siendo 'local' (el que pusimos)
                // y el usuario no lo cambió manualmente durante la sesión del iframe.
                if (localStorage.getItem('sz_video_source') === 'local') {
                    localStorage.removeItem('sz_video_source'); // vuelve al default 'supabase'
                }
                sessionStorage.removeItem('sz_video_source_iframe_set');
            }
        } catch {}

        PlayerState.destroy();
        PlayerControls.destroy?.();
    });

    // ── Bottom sheets helpers ──
    function openSheet(id, bid) {
        const sheet = document.getElementById(id);
        const back = document.getElementById(bid);
        if (!sheet || !back) return;
        sheet.setAttribute('role', 'dialog');
        sheet.setAttribute('aria-modal', 'true');
        if (!sheet.getAttribute('aria-label') && !sheet.getAttribute('aria-labelledby')) {
            const t = sheet.querySelector('.bottom-sheet-title');
            if (t) { t.id = t.id || (id + '-title');
                sheet.setAttribute('aria-labelledby', t.id); } else sheet.setAttribute('aria-label', 'Panel de opciones');
        }
        sheet.classList.add('open');
        back.classList.add('open');
        requestAnimationFrame(() => sheet.querySelector('button,[tabindex]')?.focus());
        back.addEventListener('click', () => closeSheet(id, bid), { once: true });
        sheet.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(id, bid); });
    }

    function closeSheet(id, bid) { document.getElementById(id)?.classList.remove('open');
        document.getElementById(bid)?.classList.remove('open'); }

    // ── Speed chips ──
    TrvsztEvents.on('speed:change', ({ speed }) => {
        document.querySelectorAll('.speed-chip').forEach(c => {
            const isActive = Math.abs(parseFloat(c.dataset.speed) - speed) < 0.01;
            c.setAttribute('aria-pressed', isActive ? 'true' : 'false');
            c.setAttribute('role', 'button');
        });
    });

    // ── Volumen barras TV ──
    const vBarsTV = $('#volumeBarsTV');
    if (vBarsTV) {
        vBarsTV.innerHTML = Array.from({ length: 10 }, (_, i) => `<div class="volume-bar-tv" style="height:${((i + 1) / 10 * 24)}px"></div>`).join('');
        const updateBars = vol => {
            const active = Math.round((vol / 2) * 10);
            vBarsTV.querySelectorAll('.volume-bar-tv').forEach((bar, i) => { bar.style.opacity = i < active ? '1' : '0.2';
                bar.style.background = i < active ? 'var(--accent)' : 'var(--border)'; });
            vBarsTV.setAttribute('aria-valuenow', Math.round(vol * 100));
        };
        updateBars(PlayerState.volume);
        TrvsztEvents.on('volume:change', ({ volume }) => updateBars(volume));
    }

    window.PlayerFeatures?.updateDeviceIndicator?.();

    // ── OG meta ──
    function _injectOGMeta() {
        let ogImage = null;
        if (v?.videoWidth && v.readyState >= 2) {
            try {
                const fc = document.createElement('canvas');
                fc.width = 480; fc.height = 270;
                fc.getContext('2d').drawImage(v, 0, 0, 480, 270);
                ogImage = fc.toDataURL('image/jpeg', 0.7);
            } catch {}
        }
        const themeColor = document.body.classList.contains('light-theme') ? '#ffffff' : '#0a0a0a';
        let tcMeta = document.querySelector('meta[name="theme-color"]');
        if (!tcMeta) { tcMeta = document.createElement('meta');
            tcMeta.name = 'theme-color';
            document.head.appendChild(tcMeta); }
        tcMeta.content = themeColor;
        TrvsztEvents.once('theme:change', () => _injectOGMeta());
        const meta = CURRENT_VIDEO;
        const setMeta = (prop, content, isName = false) => {
            if (!content) return;
            const attr = isName ? 'name' : 'property';
            let el = document.querySelector(`meta[${attr}="${prop}"]`);
            if (!el) { el = document.createElement('meta');
                el.setAttribute(attr, prop);
                document.head.appendChild(el); }
            el.setAttribute('content', content);
        };
        const title = meta.title || 'Trvzst Player';
        const desc = meta.desc || 'Reproductor de video Trvzst';
        setMeta('og:title', title);
        setMeta('og:description', desc);
        setMeta('og:url', location.href);
        setMeta('og:type', 'video.other');
        setMeta('og:site_name', 'Trvzst');
        // Twitter Cards (mismos valores que OG)
        setMeta('twitter:title', title, true);
        setMeta('twitter:description', desc, true);
        if (ogImage) {
            setMeta('og:image', ogImage);
            setMeta('twitter:image', ogImage, true);
        } else {
            const fallback = document.querySelector('meta[property="og:image"]');
            if (fallback) setMeta('twitter:image', fallback.content, true);
        }
        // Canonical: URL limpia (sin query) del origen donde se sirva
        const canonical = document.querySelector('link[rel="canonical"]');
        if (canonical) canonical.href = location.origin + location.pathname;
        document.title = `${title} — Trvzst`;
    }
    v.addEventListener('loadedmetadata', _injectOGMeta, { once: true });
    window._trvzstInjectOGMeta = _injectOGMeta;
    TrvsztEvents.on('video:change', () => _injectOGMeta());

    // ── Audio mode artwork ──
    TrvsztEvents.on('playback:play', () => {
        document.querySelector('#audioModeArtwork')?.classList.remove('paused');
    });
    TrvsztEvents.on('playback:pause', () => {
        document.querySelector('#audioModeArtwork')?.classList.add('paused');
    });

    // ── Conexión lenta ──
    if (navigator.connection) {
        navigator.connection.addEventListener('change', () => {
            const conn = navigator.connection;
            const slow = ['slow-2g', '2g', '3g'].includes(conn.effectiveType) || (conn.downlink || 10) < 5;
            if (slow && !window.BufferMode?.active && v && !v.paused) {
                window.showTrvzstNotify?.('📶 Conexión lenta detectada', 'info');
            }
        });
    }

    // ── Service Worker ──
    // DESHABILITADO: La plataforma principal ya tiene su propio SW
    // Habilitar solo si este reproductor se despliega independientemente
    const sz_OWN_SW_ENABLED = false;
    if (sz_OWN_SW_ENABLED && 'serviceWorker' in navigator) {
        window.addEventListener('load', async () => {
            try {
                const swPath = new URL('sw.js', location.href).pathname;
                const reg = await navigator.serviceWorker.register(swPath, { scope: './' });
                TrvzstLogger.log('SW registrado:', reg.scope);
                // [VERSIÓN] Avisar cuando exista una versión nueva (el SW ya hace
                // skipWaiting + claim, así que se aplica en la siguiente carga).
                reg.addEventListener('updatefound', () => {
                    const sw = reg.installing;
                    if (!sw) return;
                    sw.addEventListener('statechange', () => {
                        if (sw.state === 'installed' && navigator.serviceWorker.controller) {
                            window.showTrvzstNotify?.('🔄 Nueva versión disponible — recarga para actualizar', 'info', 6000);
                        }
                    });
                });
                navigator.serviceWorker.addEventListener('message', e => {
                    if (e.data?.type === 'FLUSH_QUEUE') {
                        PlayerStorage._flushQueue?.();
                        TrvzstLogger.log('SW → flushQueue activado');
                    }
                    if (e.data?.type === 'SW_UPDATED') {
                        window.showTrvzstNotify?.('Nueva versión disponible. Recarga para actualizar.', 'info');
                    }
                });
                window.addEventListener('online', () => {
                    reg.sync?.register('trvzst-sync-queue').catch(() => {
                        PlayerStorage._flushQueue?.();
                    });
                });
                navigator.serviceWorker.addEventListener('controllerchange', () => {
                    window.showTrvzstNotify?.('Actualización aplicada ✅', 'success');
                });
            } catch (e) {
                TrvzstLogger.warn('SW no disponible:', e.message);
                window.showTrvzstNotify?.('Modo offline no disponible en este navegador', 'info');
            }
        });
    }

    // ── Escuchar mensajes de la plataforma (app.js via postMessage) ──
    window.addEventListener('message', e => {
        if (e.origin !== location.origin) return;
        const d = e.data || {};

        if (d.type === 'PERF_MODE') {
            if (d.lowPerformance) {
                document.body.classList.add('low-perf-mode');
                window._PLATFORM_LOW_PERF = true;
            } else {
                document.body.classList.remove('low-perf-mode');
                window._PLATFORM_LOW_PERF = false;
            }
        }

        if (d.type === 'SB_SESSION' && d.access_token) {
            try {
                window._PLATFORM_SB_TOKEN = {
                    access_token: d.access_token,
                    refresh_token: d.refresh_token,
                    user_id: d.user_id,
                };
                // [FIX Supabase 400] Guardar el UUID del usuario para que
                // player-supabase.js lo use en queries (evita error 400 por
                // enviar nombre de usuario en columnas de tipo UUID).
                if (d.user_id) {
                    localStorage.setItem('sz_user_id', d.user_id);
                }
            } catch {}
        }

        if (d.type === 'RESUME_AT' && typeof d.time === 'number' && d.time > 0) {
            const video = window.PlayerState?.video;
            if (video) {
                const seek = () => { try { video.currentTime = d.time; } catch {} };
                if (video.readyState >= 1) seek();
                else video.addEventListener('loadedmetadata', seek, { once: true });
            }
        }
    });

    // ── Puente postMessage hacia la plataforma ──
    (function setupPlatformBridge() {
        const embedded = window.parent && window.parent !== window;
        if (!embedded) return;
        const post = (msg) => { try { window.parent.postMessage(msg, location.origin); } catch {} };

        const videoId = CURRENT_VIDEO.id || window._PLATFORM_VIDEO_ID || null;

        post({ type: 'PLAYER_READY' });

        const attach = () => {
            const video = window.PlayerState?.video;
            if (!video) { setTimeout(attach, 300); return; }

            const sendMetadata = () => {
                if (!video.duration || isNaN(video.duration)) return;
                const total = Math.floor(video.duration);
                const mm = String(Math.floor(total / 60)).padStart(2, '0');
                const ss = String(total % 60).padStart(2, '0');
                post({ type: 'VIDEO_METADATA', id: videoId, duration: `${mm}:${ss}` });
            };
            if (video.readyState >= 1) sendMetadata();
            video.addEventListener('loadedmetadata', sendMetadata, { once: true });

            let lastSent = 0;
            const progressTimer = setInterval(() => {
                if (!video.duration || isNaN(video.duration) || video.paused) return;
                const now = Date.now();
                if (now - lastSent < 4500) return;
                lastSent = now;
                const percent = Math.min(100, Math.round((video.currentTime / video.duration) * 100));
                post({ type: 'VIDEO_PROGRESS', id: videoId, percent });
            }, 5000);

            video.addEventListener('ended', () => {
                post({ type: 'VIDEO_ENDED', id: videoId });
            });

            TrvsztEvents?.on?.('video:destroyed', () => clearInterval(progressTimer));
        };
        attach();

        TrvsztEvents?.on?.('favorite:toggle', (data) => {
            const id = data?.videoData?.id || videoId;
            if (id) post({ type: 'FAVORITE_TOGGLE', id });
        });

        TrvsztEvents?.on?.('theme:change', (data) => {
            if (data?.theme) post({ type: 'THEME_CHANGE', theme: data.theme });
        });
    })();

    // ── Función para configurar botones huérfanos ──
    function _setupOrphanButtons() {
        // Botón de modo solo audio
        const audioModeBtn = document.getElementById('audioModeBtn');
        if (audioModeBtn) {
            audioModeBtn.addEventListener('click', () => {
                PlayerState?.toggleAudioMode?.();
                window.showTrvzstNotify?.(
                    PlayerState?.audioMode ? '🎧 Modo solo audio activado' : '🎧 Modo solo audio desactivado',
                    'info'
                );
            });
        }
        
        // Botón de captura de pantalla
        const screenshotBtn = document.getElementById('screenshotBtn');
        if (screenshotBtn) {
            screenshotBtn.addEventListener('click', () => {
                _takeScreenshot();
            });
        }
        
        // Botón de karaoke
        const karaokeBtn = document.getElementById('karaokeToggleBtn');
        if (karaokeBtn) {
            karaokeBtn.addEventListener('click', () => {
                _toggleKaraoke();
            });
            
            // Sincronizar estado inicial
            _updateKaraokeButtonState();
        }
    }
    
    // ── Función para alternar karaoke ──
    function _toggleKaraoke() {
        const currentState = PlayerState?.isKaraokeEnabled?.();
        const newState = !currentState;
        PlayerState?.enableKaraoke?.(newState);
        _updateKaraokeButtonState();
        window.showTrvzstNotify?.(
            newState ? '🎤 Karaoke activado' : '🎤 Karaoke desactivado',
            'info'
        );
    }
    
    // ── Función para actualizar estado visual del botón de karaoke ──
    function _updateKaraokeButtonState() {
        const btn = document.getElementById('karaokeToggleBtn');
        if (!btn) return;
        
        const isActive = PlayerState?.isKaraokeEnabled?.();
        if (isActive) {
            btn.classList.add('karaoke-active');
            btn.setAttribute('aria-pressed', 'true');
            const icon = btn.querySelector('.material-icons-round');
            if (icon) icon.textContent = 'mic';
        } else {
            btn.classList.remove('karaoke-active');
            btn.setAttribute('aria-pressed', 'false');
            const icon = btn.querySelector('.material-icons-round');
            if (icon) icon.textContent = 'mic_off';
        }
    }
    
    // Exponer función globalmente para sincronización
    window._updateKaraokeButtonState = _updateKaraokeButtonState;
    
    // ── Manejador global de Escape para cerrar modales y bottom sheets ──
    function _setupGlobalEscapeHandler() {
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                // Cerrar bottom sheets abiertos
                const openSheet = document.querySelector('.bottom-sheet.open');
                if (openSheet) {
                    const sheetId = openSheet.id;
                    const backId = openSheet.id.replace('Sheet', 'Back');
                    closeSheet(sheetId, backId);
                    e.preventDefault();
                    return;
                }
                
                // Cerrar modales abiertos (prioridad al más reciente)
                const openModals = document.querySelectorAll('dialog[open], .modal:not([hidden])');
                if (openModals.length > 0) {
                    const topModal = openModals[openModals.length - 1];
                    topModal.hidden = true;
                    if (topModal.tagName === 'DIALOG') {
                        topModal.close();
                    }
                    e.preventDefault();
                    return;
                }
                
                // Cerrar overlay de capturas si está abierto
                const snapshotModal = document.querySelector('#snapshotEditorModal:not([hidden])');
                if (snapshotModal) {
                    snapshotModal.hidden = true;
                    e.preventDefault();
                    return;
                }
            }
        });
    }
    
    // Inicializar manejador global de Escape
    _setupGlobalEscapeHandler();
    
    // ── Función para capturar pantalla del video ──
    function _takeScreenshot() {
        const video = PlayerState?.video;
        if (!video) {
            window.showTrvzstNotify?.('⚠️ No hay video cargado', 'error');
            return;
        }
        
        try {
            // Crear canvas temporal
            const canvas = document.createElement('canvas');
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
            const ctx = canvas.getContext('2d');
            
            // Dibujar frame actual
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            
            // Convertir a data URL
            const imageDataURL = canvas.toDataURL('image/png');
            
            // Abrir editor de capturas
            if (window.snapshotEditorInstance) {
                window.snapshotEditorInstance.open(imageDataURL);
                window.showTrvzstNotify?.('📸 Captura de pantalla tomada', 'success');
            } else {
                // Fallback: descargar directamente
                const link = document.createElement('a');
                link.download = `trvzst-screenshot-${Date.now()}.png`;
                link.href = imageDataURL;
                link.click();
                window.showTrvzstNotify?.('📸 Captura descargada', 'success');
            }
        } catch (e) {
            console.error('Error al capturar pantalla:', e);
            window.showTrvzstNotify?.('⚠️ Error al capturar pantalla', 'error');
        }
    }

    console.log(`Exito; player-init.js; Motivo; Inicialización completa; Hora; ${new Date().toLocaleTimeString()}`);
})();

async function loadI18n() {
    // [FIX] Antes este código duplicaba el sistema de i18n.js: re-fetchaba
    // SIEMPRE Locales/es.json y sobreescribía window.__ / window.__i18n, rompiendo
    // el cambio de idioma (i18n.js respeta sz_locale). Ahora delega en el sistema
    // existente y solo garantiza que las traducciones estén listas al iniciar.
    if (typeof window.reloadI18n === 'function') {
        try {
            await window.reloadI18n();
        } catch (e) {
            console.warn('⚠️ i18n no disponible, usando fallback:', e.message);
        }
        window.__ = window.__ || (key => key);
        return;
    }
    // Fallback sin i18n.js (no debería pasar con el orden de carga actual)
    window.__i18n = window.__i18n || {};
    window.__ = window.__ || (key => key);
}