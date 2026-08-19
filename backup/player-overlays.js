/**
 * Trvzst Player — Overlays Manager (módulo reconstruido)
 *
 * API window.PlayerOverlays esperada por player-init.js / player-controls.js:
 *   init()                — sin requisitos de carga
 *   showLoader(initial)   — muestra el loader (#loader, clase .active)
 *   hideLoader()          — oculta el loader
 *   showError(msg, code)  — muestra #errorOverlay y cablea Reintentar/Ruta alt.
 *   hideError()
 *   openModal(sel, closeSel) — abre un modal (hidden=false), cablea cierre
 *   closeTopModal()       — cierra el modal visible más reciente (Escape)
 */
(function() {
    'use strict';

    const PlayerOverlays = {
        _modalStack: [],
        _modalBound: new WeakSet(),

        init() {},

        showLoader(initial) {
            const loader = document.getElementById('loader');
            if (!loader) return;
            loader.classList.add('active');
            if (initial) loader.classList.add('initial-load');
        },

        hideLoader() {
            const loader = document.getElementById('loader');
            if (!loader) return;
            loader.classList.remove('active');
            loader.classList.remove('initial-load');
        },

        showError(message, code) {
            const overlay = document.getElementById('errorOverlay');
            if (!overlay) return;
            const h3 = overlay.querySelector('h3');
            const p = overlay.querySelector('p');
            if (h3) h3.textContent = code ? `Error al cargar (código ${code})` : 'Error al cargar';
            if (p && message) p.textContent = message;
            overlay.hidden = false;

            if (!overlay.dataset.bound) {
                overlay.dataset.bound = '1';
                document.getElementById('retryBtn')?.addEventListener('click', () => {
                    window.showTrvzstNotify?.('🔄 Recargando...', 'info');
                    location.reload();
                });
                document.getElementById('altPathBtn')?.addEventListener('click', () => {
                    overlay.hidden = true;
                    if (window.VideoManager?.loadVideoWithFallback && CURRENT_VIDEO?.baseName) {
                        window.showTrvzstNotify?.('🔄 Buscando rutas alternativas...', 'info');
                        window.VideoManager.loadVideoWithFallback(
                            CURRENT_VIDEO.baseName,
                            () => {},
                            () => {
                                window.showTrvzstNotify?.('No hay rutas alternativas disponibles', 'error');
                                overlay.hidden = false;
                            }
                        );
                    } else {
                        window.showTrvzstNotify?.('No hay rutas alternativas disponibles', 'error');
                    }
                });
            }
        },

        hideError() {
            const overlay = document.getElementById('errorOverlay');
            if (overlay) overlay.hidden = true;
        },

        openModal(selector, closeSelector) {
            const modal = typeof selector === 'string' ? document.querySelector(selector) : selector;
            if (!modal) return null;
            modal.hidden = false;

            const close = () => { modal.hidden = true; };
            if (!this._modalBound.has(modal)) {
                this._modalBound.add(modal);
                const closeBtn = closeSelector ? modal.querySelector(closeSelector) : null;
                closeBtn?.addEventListener('click', close);
                modal.querySelector('.modal-backdrop')?.addEventListener('click', close);
            }
            this._modalStack.push(modal);
            try {
                const focusable = modal.querySelector('button, [tabindex]');
                if (focusable && document.activeElement !== focusable) focusable.focus();
            } catch {}
            return close;
        },

        closeTopModal() {
            for (let i = this._modalStack.length - 1; i >= 0; i--) {
                const m = this._modalStack[i];
                this._modalStack.splice(i, 1);
                if (m && !m.hidden) { m.hidden = true; return; }
            }
        }
    };

    window.PlayerOverlays = PlayerOverlays;
})();
