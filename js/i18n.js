/**
 * Trvzst Player — i18n System v2.1 (claves unificadas sz_*)
 * Fix 11.1: ruta relativa para funcionar en subdirectorios
 * Carga el archivo de traducciones y expone la función __()
 * [SYNC 5.1] sz_locale → sz_locale
 */
(function() {
    let _translations = {};

    async function loadTranslations(locale) {
        // [SYNC 5.1] sz_locale → sz_locale
        locale = locale || localStorage.getItem('sz_locale') || 'es';
        try {
            // Fix: ruta relativa basada en el documento actual (funciona en subcarpetas)
            const base = document.baseURI || location.href;
            const url  = new URL(`Locales/${locale}.json`, base).href;
            const res  = await fetch(url);
            if (!res.ok) throw new Error(`HTTP ${res.status} — ${url}`);
            _translations = await res.json();
            console.log(`✅ i18n cargado (${locale})`);
        } catch (e) {
            console.warn('[i18n] fallback — no se cargaron traducciones:', e.message);
            _translations = {};
        }
        // Exponer función de traducción con aviso de claves faltantes en debug
        window.__i18n = _translations;
        window.__ = function(key) {
            const val = _translations[key];
            if ((val === undefined || val === null) && typeof TrvzstLogger !== 'undefined' && typeof TrvzstConfig !== 'undefined' && TrvzstConfig.debugMode) {
                TrvzstLogger.warnMissingI18n?.(key);
            }
            return (val !== undefined && val !== null) ? val : key;
        };
    }

    // Cargar al inicio — no bloqueante
    loadTranslations();

    // Exponer para recarga manual y cambio de idioma
    window.reloadI18n  = loadTranslations;
    // [FIX F1] sz_lang y sz_locale son dos claves para el mismo ajuste.
    // app.js escribe sz_lang; el reproductor escucha ese evento storage y
    // llama setLocale(), que antes solo escribía sz_locale. Si el usuario
    // cambiaba idioma desde los ajustes del reproductor, se escribía
    // sz_locale pero NO sz_lang, por lo que la plataforma raíz no se
    // enteraba. Ahora setLocale() escribe ambas para mantener sincronía.
    window.setLocale = (locale) => {
        localStorage.setItem('sz_locale', locale);
        // Sincronizar también sz_lang para que la plataforma raíz sepa
        // el idioma activo aunque el cambio venga desde el reproductor
        if (localStorage.getItem('sz_lang') !== locale) {
            localStorage.setItem('sz_lang', locale);
        }
        loadTranslations(locale);
    };
})();
// [LOG 5.21] Log de módulo con formato estándar
console.log(`Exito; i18n.js; Motivo; Sistema i18n listo; Hora; ${new Date().toLocaleTimeString()}`);
