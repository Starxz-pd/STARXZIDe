/**
 * Trvszt-config.js — Trvzst Player Configuration v2.1 (claves unificadas sz_*)
 * Catálogo WATCH_CATALOG completo para enlaces /watch/xxx
 */
const SUPABASE_URL = 'https://hfuxnprosrqdnkojtvtx.supabase.co';
const SUPABASE_KEY = 'sb_publishable_32dM-aevXH2x_2aEVovDgA_pUps9U7s';

// [ROBUSTEZ] Acceso seguro a localStorage: si el navegador lo bloquea
// (modo privado estricto, particionado), devolver null sin romper la carga.
function lsGet(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
}

// [FALLBACK] showTrvzstNotify la define player-controls.js al inicializarse; si algún
// módulo la invoca antes (init diferido), que no rompa la carga ni lance error.
if (typeof window.showTrvzstNotify !== 'function') {
    window.showTrvzstNotify = (...args) => { try { console.log('[Trvzst]', ...args); } catch {} };
}

// ═══════════════════════════════════════════════════════════════
// WATCH_CATALOG — Catálogo interno para enlaces directos /watch/
// Cada entrada se indexa por el slug usado en las páginas.
// Estructura: { id, title, desc, baseName, subtitles? }
// [NO TOCAR] Tarea ya completada — sin cambios en esta sección.
// ═══════════════════════════════════════════════════════════════
const WATCH_CATALOG = {
    // ── A ──
    arrogancevegeta: {
        id: 'v_arrogancevegeta',
        title: 'La arrogancia de Vegeta 🥀😭',
        desc: 'Ego.Trvszt puede contener errores en textos, subtítulos, traducciones o reproducción.',
        baseName: 'arrogancevegeta.mp4',
        subtitles: {
            es: '/Subs/Arrogancevegeta.vtt',
            en: '/Subs/Arrogancevegeta-en.vtt'
        }
    },

    // ── C ──
    chapulincantando: {
        id: 'v_chapulincantando',
        title: 'chapulincantando',
        desc: 'Contenido corto viral del Chapulín Colorado.',
        baseName: 'chapulincantando.mp4',
        subtitles: {
            es: '/Subs/Amazonprm.vtt',
            en: '/Subs/Amazonprm-en.vtt'
        }
    },

    // ── D ──
    dblz: {
        id: 'v_DBLZ',
        title: 'DBLZ',
        desc: 'Episodio DBLZ.',
        baseName: 'DBLZ.mp4',
        subtitles: {
            es: '/Subs/dbz-dbl.vtt',
            en: '/Subs/dbz-dbl-en.vtt'
        }
    },
    delas2_oficialfilm: {
        // [FIX B2] El id en KNOWN_VIDEOS es 'v_delas2', no 'v_delas2_oficialfilm'.
        // Se unifica al id real para que la Vía B (catálogo) coincida con el handoff.
        id: 'v_delas2',
        title: 'Delas2 - Oficial Film',
        desc: 'Video musical oficial.',
        baseName: 'delas2-oficialfilm.mp4',
        subtitles: {
            es: '/Subs/love4-es.vtt',
            en: '/Subs/love4-en.vtt'
        }
    },
    despertarui: {
        // [FIX B1] baseName era 'GokuUI.mp4' — cargaba el archivo incorrecto.
        // El slug /watch/despertarui debe cargar DespertarUI.mp4, no GokuUI.mp4.
        id: 'v_despertarui',
        title: 'Despertar UI',
        desc: 'Clip de Dragon Ball Super — Goku Ultra Instinto.',
        baseName: 'DespertarUI.mp4',
        subtitles: {
            es: '/Subs/Amazonprm.vtt',
            en: '/Subs/Amazonprm-en.vtt'
        }
    },
    // ── E ──
    egodevegetaxd: {
        id: 'v_egodevegetaxd',
        title: 'Ego de Vegeta XD',
        desc: 'Clip humorístico de Vegeta.',
        baseName: 'EgodeVegetaxd.mp4',
        subtitles: { es: '/Subs/nosubtitles.vtt', en: '/Subs/nosubtitles.vtt' }
    },
    esprit: {
        id: 'v_esprit',
        title: 'Esprit',
        desc: 'Video musical Esprit.',
        baseName: 'Esprit.mp4',
        subtitles: {
            es: '/Subs/Esprit-es.vtt',
            en: '/Subs/Esprit-en.vtt'
        }
    },

    // ── F ──
    flymetothemoon: {
        id: 'v_flymetothemoon',
        title: 'Fly Me To The Moon',
        desc: 'Cover de Fly Me To The Moon.',
        baseName: 'FlyMeToTheMoon.mp4',
        subtitles: { es: '/Subs/nosubtitles.vtt', en: '/Subs/nosubtitles.vtt' }
    },
    friend: {
        id: 'v_friend',
        title: 'Friend',
        desc: 'Video musical Friend.',
        baseName: 'Friend.mp4',
        subtitles: { es: '/Subs/nosubtitles.vtt', en: '/Subs/nosubtitles.vtt' }
    },

    // ── G ──
    gioscotti: {
        id: 'v_gioscotti',
        title: 'Gioscotti',
        desc: 'Video Gioscotti.',
        baseName: 'gioscotti.mp4',
        subtitles: { es: '/Subs/nosubtitles.vtt', en: '/Subs/nosubtitles.vtt' }
    },
    gioscotti2: {
        id: 'v_Gioscotti2',
        title: 'Gioscotti 2',
        desc: 'Segunda parte de Gioscotti.',
        baseName: 'Gioscotti2.mp4',
        subtitles: { es: '/Subs/nosubtitles.vtt', en: '/Subs/nosubtitles.vtt' }
    },
    gokuui: {
        id: 'v_GokuUi',
        title: 'Goku UI',
        desc: 'Clip del Ultra Instinto de Goku.',
        baseName: 'GokuUI.mp4',
        subtitles: { es: '/Subs/nosubtitles.vtt', en: '/Subs/nosubtitles.vtt' }
    },

    // ── H ──
    homelanderfake: {
        id: 'v_homelanderfake',
        title: 'Homelander Fake',
        desc: 'Parodia de Homelander.',
        baseName: 'HomelanderFake.mp4',
        subtitles: { es: '/Subs/nosubtitles.vtt', en: '/Subs/nosubtitles.vtt' }
    },
    homelanderfury: {
        id: 'v_homelanderfury',
        title: 'Homelander Fury',
        desc: 'Clip de Homelander.',
        baseName: 'Homelanderfury.mp4',
        subtitles: { es: '/Subs/nosubtitles.vtt', en: '/Subs/nosubtitles.vtt' }
    },

    // ── I ──
    invinciblee: {
        id: 'v_invinciblee',
        title: 'Invincible',
        desc: 'Clip de la serie Invincible.',
        baseName: 'Invinciblee.mp4',
        subtitles: {
            es: '/Subs/Invinciblee-es.vtt',
            en: '/Subs/Invinciblee-en.vtt'
        }
    },
    iyaodna: {
        id: 'v_iyaodna',
        title: 'Iyaodna',
        desc: 'Video musical Iyaodna.',
        baseName: 'Iyaodna.mp4',
        subtitles: { es: '/Subs/nosubtitles.vtt', en: '/Subs/nosubtitles.vtt' }
    },

    // ── J ──
    jjtkaisenkashimo: {
        id: 'v_jjtkaisenkashimo',
        title: 'JJK Taisen Kashimo',
        desc: 'Clip de Jujutsu Kaisen - Kashimo.',
        baseName: 'jjtkaisenKashimo.mp4',
        subtitles: { es: '/Subs/nosubtitles.vtt', en: '/Subs/nosubtitles.vtt' }
    },

    // ── K ──
    k3nt4: {
        id: 'v_k3nt4',
        title: 'K3NT4!',
        desc: 'Video musical K3NT4!.',
        baseName: 'K3NT4!.mp4',
        subtitles: { es: '/Subs/nosubtitles.vtt', en: '/Subs/nosubtitles.vtt' }
    },

    // ── L ──
    love4: {
        id: 'v_love4',
        title: 'LOVE4',
        desc: 'Video musical LOVE4.',
        baseName: 'LOVE4.mp4',
        subtitles: {
            es: '/Subs/Love4-es.vtt',
            en: '/Subs/Love4-en.vtt'
        }
    },

    // ── M ──
    mattyeux_princess_chelsea_sometimes: {
        id: 'v_sometimes',
        title: 'Mattyeux, Princess Chelsea - Sometimes',
        desc: 'Video musical Sometimes.',
        baseName: 'Mattyeux, Princess Chelsea - Sometimes .mp4',
        subtitles: {
            es: '/Subs/Sometimes-ess.vtt',
            fra: '/Subs/Sometimes-ess.vtt',
            por:'/Subs/Sometimes-enn.vtt',
            en: '/Subs/Sometimes-enn.vtt'
        }
    },
    misery: {
        id: 'v_misery',
        title: 'Misery',
        desc: 'Video musical Misery.',
        baseName: 'misery.mp4',
        subtitles: {
            es: '/Subs/misery(lyrics).vtt'
        }
    },
    mogged1: {
        id: 'v_mogged1',
        title: 'Mogged 1',
        desc: 'Clip Mogged 1.',
        baseName: 'Mogged1.mp4',
        subtitles: {
            es: '/Subs/Mogged1.vtt',
            en: '/Subs/Mogged1-en.vtt'
        }
    },
    mogged2: {
        id: 'v_mogged2',
        title: 'Mogged 2',
        desc: 'Clip Mogged 2.',
        baseName: 'Mogged2.mp4',
        subtitles: { es: '/Subs/nosubtitles.vtt', en: '/Subs/nosubtitles.vtt' }
    },

    // ── N ──
    no_the_moon_hardtekk: {
        id: 'v_nothemoon',
        title: 'No The Moon Hardtekk',
        desc: 'Video musical Hardtekk.',
        baseName: 'no the moon hardtekk(tiktok version).mp4',
        subtitles: { es: '/Subs/Nothemoon-es.vtt', en: '/Subs/Nothemoon.vtt' }
    },
    nxy0tar0_porsche: {
        id: 'v_porsche',
        title: 'NXY0TAR0 - PORSCHE',
        desc: 'Video musical PORSCHE.',
        baseName: 'NXY0TAR0 - PORSCHE.mp4',
        subtitles: { es: '/Subs/nosubtitles.vtt', en: '/Subs/nosubtitles.vtt' }
    },

    // ── S ──
    siestafreestyle: {
        id: 'v_siestafreestyle',
        title: 'Siesta FreeStyle',
        desc: 'Video musical Siesta FreeStyle.',
        baseName: 'SiestaFreeStyle.mp4',
        subtitles: {
            es: '/Subs/SiestaFreeStyle-es.vtt',
            en: '/Subs/SiestaFreeStyle-en.vtt'
        }
    },
    skuna: {
        id: 'v_skuna',
        title: 'Skuna',
        desc: 'Clip Skuna.',
        baseName: 'Skuna.mp4',
        subtitles: { es: '/Subs/nosubtitles.vtt', en: '/Subs/nosubtitles.vtt' }
    },
    smoke_it_off: {
        id: 'v_smokeitoff',
        title: 'Smoke It Off',
        desc: 'Video musical Smoke It Off.',
        baseName: 'Smoke-it-off.mp4',
        subtitles: { es: '/Subs/nosubtitles.vtt', en: '/Subs/nosubtitles.vtt' }
    },
    ssstik_clavnigular: {
        id: 'v_ssstik_clavnigular',
        title: 'TikTok @clavnigular',
        desc: 'Clip de TikTok.',
        baseName: 'ssstik.io_@clavnigular_1778115075536.mp4',
        subtitles: { es: '/Subs/nosubtitles.vtt', en: '/Subs/nosubtitles.vtt' }
    },
    ssstik_crisd: {
        id: 'v_ssstik_crisd',
        title: 'TikTok @crisd_s',
        desc: 'Clip de TikTok.',
        baseName: 'ssstik.io_@crisd_s_1783113490877.mp4',
        subtitles: { es: '/Subs/nosubtitles.vtt', en: '/Subs/nosubtitles.vtt' }
    },
    ssstik_sulkedit: {
        id: 'v_ssstik_sulkedit',
        title: 'TikTok @sulkedit',
        desc: 'Clip de TikTok.',
        baseName: 'ssstik.io_@sulkedit_1782187641522.mp4',
        subtitles: { es: '/Subs/nosubtitles.vtt', en: '/Subs/nosubtitles.vtt' }
    },
    strsq: {
        id: 'v_strsq',
        title: 'STRSQ',
        desc: 'Video musical STRSQ.',
        baseName: 'STRSQ.mp4',
        subtitles: { es: '/Subs/nosubtitles.vtt', en: '/Subs/nosubtitles.vtt' }
    },
    strssq2a: {
        id: 'v_strssq2a',
        title: 'STRSSQ2A',
        desc: 'Video musical STRSSQ2A.',
        baseName: 'STRSSQ2A.mp4',
        subtitles: { es: '/Subs/nosubtitles.vtt', en: '/Subs/nosubtitles.vtt' }
    },
    strssq3a: {
        id: 'v_STRSSQ3A',
        title: 'STRSSQ3A',
        desc: 'Video musical STRSSQ3A.',
        baseName: 'STRSSQ3A.mp4',
        subtitles: { es: '/Subs/nosubtitles.vtt', en: '/Subs/nosubtitles.vtt' }
    },
    strssq3e: {
        id: 'v_STRSSQ3E',
        title: 'STRSSQ3E',
        desc: 'Video musical STRSSQ3E.',
        baseName: 'STRSSQ3E.mp4',
        subtitles: { es: '/Subs/nosubtitles.vtt', en: '/Subs/nosubtitles.vtt' }
    },

    // ── T ──
    thragg_worry: {
        id: 'v_thragg',
        title: 'Thragg - Worry',
        desc: 'Clip de Thragg.',
        baseName: 'Thragg-Worry.mp4',
        subtitles: {
            es: '/Subs/worrythragg.vtt',
            en: '/Subs/worrythragg-en.vtt'
        }
    },
    tiroteo: {
        id: 'v_tiroteo',
        title: 'Tiroteo',
        desc: 'Video musical Tiroteo.',
        baseName: 'Tiroteo.mp4',
        subtitles: {
            es: '/Subs/Tiroteo-es.vtt',
            en: '/Subs/Tiroteo-en.vtt'
        }
    },

      toji: {
        id: 'v_toji',
        title: 'Toji',
        desc: 'El papuh Toji',
        baseName: 'toji.mp4',
        subtitles: {
            es: '/Subs/nosubtitles.vtt',
            en: '/Subs/nosubtitles.vtt'
        }
    },

    // ── Z ──
    allhailzamasu: {
        id: 'v_allhailzamasu',
        title: 'allhailzamasu',
        desc: 'El dios definitivo. All Hail Zamasu.',
        baseName: 'Allhailzamasu.mp4',
        subtitles: {
            es: '/Subs/Fused Zamasu-es.vtt',
            en: '/Subs/Fused Zamasu.vtt'
        }
    }
};

let _supabaseClient = null;
let _supabaseInitPromise = null;

function getSupabase() {
    const user = lsGet('loggedInUser');
    if (!user || user === 'Invitado' || user === 'Trvszt.pd') return null;

    if (!window.supabase?.createClient) {
        return null;
    }

    if (!_supabaseClient) {
        try {
            _supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
            // [FIX] Si hay token de sesión pasado por el iframe (SB_SESSION), restaurarlo
            // para que las queries autenticadas funcionen correctamente en el reproductor.
            const platformToken = window._PLATFORM_SB_TOKEN;
            if (platformToken?.access_token) {
                _supabaseClient.auth.setSession({
                    access_token: platformToken.access_token,
                    refresh_token: platformToken.refresh_token || '',
                }).catch(() => {});
                // Guardar UUID del usuario para queries
                if (platformToken.user_id) {
                    try { localStorage.setItem('sz_user_id', platformToken.user_id); } catch {}
                }
            }
            console.log('✅ Supabase inicializado');
        } catch (e) {
            console.warn('Error creando cliente Supabase:', e);
            return null;
        }
    }
    return _supabaseClient;
}

async function getSupabaseAsync() {
    const user = lsGet('loggedInUser');
    if (!user || user === 'Invitado' || user === 'Trvszt.pd') return null;
    if (_supabaseClient) return _supabaseClient;

    const MAX_WAIT = 5000;
    const INTERVAL = 100;
    let elapsed = 0;
    while (!window.supabase?.createClient && elapsed < MAX_WAIT) {
        await new Promise(r => setTimeout(r, INTERVAL));
        elapsed += INTERVAL;
    }
    return getSupabase();
}

const TrvzstConfig = {
    defaultVideoSource: 'local',  // [MOD D] Netlify videos/ como fuente preferida
    // FIX: igual que autoplay/autoPiP/saveHistory más abajo — se guardaba
    // sz_skip_seconds desde el modal de ajustes pero nunca se leía al
    // cargar, así que el valor configurado por el usuario se ignoraba
    // siempre y los botones de retroceso/avance usaban el 5 por defecto.
    skipSeconds: (() => {
        const v = parseInt(lsGet('sz_skip_seconds'), 10);
        return Number.isFinite(v) && v > 0 ? v : 5;
    })(),
    volumeStep: 0.05,
    speedStep: 0.05,
    speedMin: 0.25,
    speedMax: 4,
    // [SYNC 5.1] sz_debug → sz_debug
    debugMode: lsGet('sz_debug') === 'true',
    smartPreload: false,
    theaterAmbient: true,
    chaptersEnabled: true,
    // [SYNC 5.1] sz_accent → sz_accent
    accentColor: lsGet('sz_accent') || '#f59e0b',
    // [SYNC 5.1] sz_visualizer → sz_visualizer
    // Normaliza formatos: "1"/"0", "true"/"false" o ausente (por defecto activo)
    visualizerEnabled: (() => {
        const v = lsGet('sz_visualizer');
        if (v === null) return true;
        return !['false', '0', 'no', 'off'].includes(String(v).toLowerCase());
    })(),
    // Autoplay del siguiente video (antes solo se guardaba en localStorage desde el
    // modal pero nunca se leía al cargar, y el overlay de autoplay no lo consultaba).
    autoplay: (() => {
        const v = lsGet('sz_autoplay');
        if (v === null) return false;
        return !['false', '0', 'no', 'off'].includes(String(v).toLowerCase());
    })(),
    // PiP automático al salir de la pestaña (misma persistencia corregida)
    autoPiP: (() => {
        const v = lsGet('sz_autoPiP');
        if (v === null) return false;
        return !['false', '0', 'no', 'off'].includes(String(v).toLowerCase());
    })(),
    // Guardar historial local (antes se guardaba siempre; el toggle solo existía en el modal)
    saveHistory: (() => {
        const v = lsGet('sz_save_history');
        if (v === null) return true;
        return !['false', '0', 'no', 'off'].includes(String(v).toLowerCase());
    })(),
    // [NEW] Tema por defecto: Amoled
    defaultTheme: 'amoled'
};

(function applyAccent() {
    try {
        const accent = TrvzstConfig.accentColor;
        document.documentElement.style.setProperty('--accent', accent);
        document.documentElement.style.setProperty('--accent-hover', accent);
        document.documentElement.style.setProperty('--custom-progress-color', accent);
    } catch (e) {}
})();

const CURRENT_VIDEO = {
    id: 'v_arrogancevegeta',
    src: 'https://jcjmuftmvxuviaduveva.supabase.co/storage/v1/object/public/TrvsztMedia/arrogancevegeta.mp4',
    title: 'La arrogancia de Vegeta🥀😭',
    desc: 'Ego.Trvszt puede contener errores, ya sea en textos, subtítulos, traducciones o en la reproducción de videos u funcionamiento de herramientas. Si encuentras algún error, por favor repórtalo a través de nuestro formulario de contacto.',
    date: '2026-06-15',
    match: '100%',
    chapters: [],
    chaptersVtt: null,
    subtitles: [
        { src: '/Subs/arrogancevegeta.vtt',    lang: 'es', label: 'Español', default: true  },
        { src: '/Subs/Arrogancevegeta-en.vtt', lang: 'en', label: 'English', default: false }
    ],
    // CRÍTICO: Agregar propiedades source y baseName para evitar valores undefined
    source: 'supabase',  // Fuente inicial del video por defecto
    baseName: 'arrogancevegeta.mp4'  // Nombre base del archivo
};

const VIDEO_QUEUE = [];

let _currentQueueIndex = VIDEO_QUEUE.length > 0
    ? Math.max(0, VIDEO_QUEUE.findIndex(v => v.src === CURRENT_VIDEO.src))
    : -1;

(function validateCurrentVideo() {
    if (!CURRENT_VIDEO.src || typeof CURRENT_VIDEO.src !== 'string') {
        console.error('[Trvzst] CURRENT_VIDEO.src inválido — el reproductor no funcionará correctamente');
    }
    if (!CURRENT_VIDEO.title) {
        CURRENT_VIDEO.title = 'Video sin título';
    }
    if (Array.isArray(CURRENT_VIDEO.subtitles)) {
        CURRENT_VIDEO.subtitles = CURRENT_VIDEO.subtitles.filter(s => s?.src?.trim());
    }
    
    // CRÍTICO: Asegurar que source y baseName existen
    if (!CURRENT_VIDEO.source) {
        // Detectar source desde la URL si no está definido
        const src = CURRENT_VIDEO.src || '';
        if (src.includes('videos/')) {
            CURRENT_VIDEO.source = 'local';
        } else if (src.includes('/TrvsztMedia//')) {
            CURRENT_VIDEO.source = 'supabase';
        } else if (src.includes('/TrvsztMedia/') && !src.includes('/TrvsztMedia//')) {
            CURRENT_VIDEO.source = 'supabase2';
        } else if (src.includes('/mainvideos/')) {
            CURRENT_VIDEO.source = 'github';
        } else {
            CURRENT_VIDEO.source = lsGet('sz_video_source') || 'supabase';
        }
        console.log(`[Trvzst] source auto-detectado: ${CURRENT_VIDEO.source}`);
    }
    
    if (!CURRENT_VIDEO.baseName) {
        // Extraer baseName desde la URL si no está definido
        const src = CURRENT_VIDEO.src || '';
        if (src.includes('videos/')) {
            CURRENT_VIDEO.baseName = src.split('videos/').pop().split('?')[0];
        } else if (src.includes('/TrvsztMedia/')) {
            CURRENT_VIDEO.baseName = src.split('/TrvsztMedia/').pop().replace(/^\/+/, '').split('?')[0];
        } else if (src.includes('/mainvideos/')) {
            CURRENT_VIDEO.baseName = src.split('/mainvideos/').pop().split('?')[0];
            CURRENT_VIDEO.baseName = decodeURIComponent(CURRENT_VIDEO.baseName);
        } else {
            // Último intento: tomar el último segmento de la URL
            const parts = src.split('/');
            CURRENT_VIDEO.baseName = parts[parts.length - 1].split('?')[0];
        }
        console.log(`[Trvzst] baseName auto-detectado: ${CURRENT_VIDEO.baseName}`);
    }
})();

// ══════════════════════════════════════════════════════════════
// AdvancedSettings — store de ajustes persistente (localStorage)
// Varios módulos (subtitle-system, player-controls) lo referencian
// con window.AdvancedSettings?.get/set pero no estaba definido:
// los ajustes de tamaño/fuente de subtítulos y modo de rendimiento
// se perdían. Backed por localStorage para persistir entre sesiones.
// ══════════════════════════════════════════════════════════════
window.AdvancedSettings = (() => {
    const PREFIX = 'sz_adv_';
    const cache = {};

    function read(key) {
        if (cache[key] !== undefined) return cache[key];
        try {
            const raw = localStorage.getItem(PREFIX + key);
            if (raw === null) return undefined;
            return cache[key] = JSON.parse(raw);
        } catch (e) { return undefined; }
    }

    return {
        get(key, fallback) {
            const v = read(key);
            return v === undefined ? fallback : v;
        },        set(key, value) {
            cache[key] = value;
            try { localStorage.setItem(PREFIX + key, JSON.stringify(value)); } catch (e) {}
        },
        remove(key) {
            delete cache[key];
            try { localStorage.removeItem(PREFIX + key); } catch (e) {}
        },
        clear() {
            try {
                Object.keys(cache).forEach(k => delete cache[k]);
                for (let i = localStorage.length - 1; i >= 0; i--) {
                    const k = localStorage.key(i);
                    if (k && k.startsWith(PREFIX)) localStorage.removeItem(k);
                }
            } catch (e) {}
        }
    };
})();

// ═══════════════════════════════════════════════════════════════
// [DEPENDENCIA] Comprobación de versión del SDK de Supabase.
// La versión esperada está PINNEADA en index.html (ver comentario
// junto al <script> del CDN). Si el CDN cambia sin que lo pinemos,
// aquí aparece el aviso.
// ═══════════════════════════════════════════════════════════════
try {
    const sb = window.supabase;
    if (!sb || typeof sb.createClient !== 'function') {
        console.warn('[Trvzst] ⚠️ El SDK de Supabase no cargó (¿CDN bloqueado?). Watch Party / nube quedarán desactivados.');
    } else {
        const ver = String(sb.VERSION || sb.version || 'desconocida');
        console.log(`[Trvzst] Supabase SDK cargado — versión ${ver}`);
        if (ver !== 'desconocida' && !ver.startsWith('2.56')) {
            console.warn(`[Trvzst] ⚠️ Versión de Supabase SDK (${ver}) ≠ pinneada (2.56.1). Revisar el CDN.`);
        }
    }
} catch (e) {
    console.warn('[Trvzst] No se pudo comprobar la versión de Supabase:', e.message);
}

// ═══════════════════════════════════════════════════════════════
// [PERF] scheduleIdle — ejecuta fn cuando el navegador está ocioso
// (requestIdleCallback), en lugar de bloquear el arranque del player.
// Fallback a setTimeout si el navegador/entorno no lo soporta, y cada
// invocación va en try/catch para que un fallo nunca rompa el boot.
// timeout: plazo máximo (ms) antes de que fn se ejecute sí o sí.
// ═══════════════════════════════════════════════════════════════
function scheduleIdle(fn, { timeout = 3000 } = {}) {
    const run = () => {
        try { fn(); } catch (e) { console.warn('[Trvzst] scheduleIdle:', e && e.message); }
    };
    if (typeof requestIdleCallback === 'function') {
        try {
            requestIdleCallback(run, { timeout });
            return;
        } catch (e) { /* fallthrough al fallback */ }
    }
    setTimeout(run, 250);
}