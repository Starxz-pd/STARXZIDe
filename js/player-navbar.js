/**
 * Trvzst Player — Navbar Manager (módulo reconstruido)
 *
 * El sistema de overflow del navbar vive inline en index.html. Este módulo
 * restaura la API window.PlayerNavbar.init() que player-init.js espera:
 * sincroniza el botón de usuario y el estado de tema con el navbar.
 * Todas las llamadas son tolerantes a elementos ausentes.
 */
(function() {
    'use strict';

    const PlayerNavbar = {
        _initialized: false,

        init() {
            if (this._initialized) return;
            this._initialized = true;

            this._updateUserButton();

            try {
                TrvsztEvents.on('auth:change', () => this._updateUserButton());
            } catch {}

            // El tema lo aplica PlayerState.setTheme() en su propio init;
            // aquí solo aseguramos el icono del botón de tema si existe.
            try {
                const icon = document.querySelector('#themeBtn .material-icons-round') ||
                             document.querySelector('#themeBtn .material-icons');
                if (icon && !icon.textContent) icon.textContent = 'dark_mode';
            } catch {}
        },

        _updateUserButton() {
            const userEl = document.getElementById('navbarUser');
            if (!userEl) return;

            let username = null;
            try {
                const raw = localStorage.getItem('loggedInUser');
                if (raw) {
                    try {
                        const p = JSON.parse(raw);
                        username = p.username || p.email || p.userName || raw;
                    } catch {
                        username = raw;
                    }
                } else if (localStorage.getItem('userLoggedIn') === 'true') {
                    username = 'Usuario';
                }
            } catch {
                username = null;
            }

            if (username) {
                userEl.hidden = false;
                const nameEl = userEl.querySelector('.navbar-user-name');
                if (nameEl) nameEl.textContent = username;
                const avatarEl = userEl.querySelector('.navbar-user-avatar');
                if (avatarEl) avatarEl.textContent = String(username).charAt(0).toUpperCase();
            } else {
                userEl.hidden = true;
            }
        }
    };

    window.PlayerNavbar = PlayerNavbar;
})();
