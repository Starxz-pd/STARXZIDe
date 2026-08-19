/**
 * Theme Initialization — Establecer tema Amoled por defecto
 * Se ejecuta lo más pronto posible para evitar flash
 */

(function() {
    'use strict';
    
    // [ROBUSTEZ] Acceso seguro a storage: si el navegador lo bloquea
    // (modo privado estricto, particionado), se usa el fallback sin romper
    // el arranque del reproductor.
    function safeGet(key) {
        try { return localStorage.getItem(key); } catch (e) { return null; }
    }
    function safeSet(key, val) {
        try { localStorage.setItem(key, val); } catch (e) {}
    }
    
    // Obtener tema guardado o usar Amoled por defecto
    let savedTheme = safeGet('sz_theme');
    
    // Si es la primera vez (no hay tema guardado), establecer Amoled
    if (!savedTheme) {
        savedTheme = 'amoled';
        safeSet('sz_theme', 'amoled');
        console.log('🎨 Tema por defecto establecido: Amoled');
    }
    
    // Parsear si está como JSON
    try {
        if (savedTheme.startsWith('"') || savedTheme.startsWith('{')) {
            savedTheme = JSON.parse(savedTheme);
        }
    } catch (e) {
        // No es JSON, usar tal cual
    }
    
    // Mapa de temas
    const themeMap = {
        'sepia': 'sepia-theme',
        'light': 'light-theme',
        'dark': 'dark-theme',
        'high-contrast': 'high-contrast',
        'amoled': 'amoled-theme'
    };
    
    const themeClass = themeMap[savedTheme] || 'amoled-theme';
    
    // Aplicar inmediatamente al body
    if (document.body) {
        // Remover todas las clases de tema
        Object.values(themeMap).forEach(cls => document.body.classList.remove(cls));
        // Aplicar el tema correcto
        document.body.classList.add(themeClass);
    }
    
    // Aplicar también al HTML
    if (document.documentElement) {
        document.documentElement.setAttribute('data-theme', savedTheme);
    }
    
    // Aplicar accent color si existe
    const accent = safeGet('sz_accent') || '#f59e0b';
    try {
        const accentParsed = accent.startsWith('"') ? JSON.parse(accent) : accent;
        document.documentElement.style.setProperty('--accent', accentParsed);
        document.documentElement.style.setProperty('--accent-hover', accentParsed);
    } catch (e) {
        document.documentElement.style.setProperty('--accent', accent);
        document.documentElement.style.setProperty('--accent-hover', accent);
    }
    
    console.log(`🎨 Tema inicializado: ${savedTheme} (${themeClass})`);
    
    // Asegurar que el tema se aplique incluso si PlayerState no está listo
    window.addEventListener('DOMContentLoaded', () => {
        const currentTheme = safeGet('sz_theme') || 'amoled';
        
        // Si PlayerState existe, sincronizar
        if (window.PlayerState && typeof window.PlayerState.setTheme === 'function') {
            let parsedTheme = currentTheme;
            try { parsedTheme = currentTheme.startsWith('"') ? JSON.parse(currentTheme) : currentTheme; } catch {}
            if (window.PlayerState.theme !== parsedTheme) {
                window.PlayerState.theme = parsedTheme;
                console.log(`🔄 PlayerState sincronizado con tema: ${parsedTheme}`);
            }
        }
    });
    
})();
