/**
 * Trvzst Player — Logger & EventBus v2.0
 */
(function() {
    const MAX_HISTORY = 200;
    const _history = [];
    const _levels = { log: true, warn: true, error: true, perf: false };

    function _push(level, args) {
        _history.push({ level, args: args.map(a => typeof a === 'object' ? JSON.stringify(a).slice(0, 200) : String(a)), ts: Date.now() });
        if (_history.length > MAX_HISTORY) _history.shift();
    }

    let _remoteDisabled = false;
    let _pendingReports = []; // cola de errores pendientes por enviar

    async function _reportRemote(message, detail) {
        if (_remoteDisabled) return;
        const payload = {
            message: String(message).slice(0, 300),
            detail: JSON.stringify(detail).slice(0, 1000),
            ts: new Date().toISOString()
        };
        if (!navigator.onLine) {
            // Guardar para reintento cuando vuelva la conexión (máx 20)
            if (_pendingReports.length < 20) _pendingReports.push(payload);
            return;
        }
        try {
            const sb = typeof getSupabase === 'function' ? getSupabase() : null;
            if (!sb) return;
            const user = localStorage.getItem('loggedInUser') || 'anon';
            if (!user || user === 'Invitado' || user === 'Trvszt.pd') return;
            const { error } = await sb.from('player_errors').insert({
                user_id: user,
                message: payload.message,
                detail: payload.detail,
                url: location.href,
                ua: navigator.userAgent.slice(0, 200),
                ts: payload.ts
            });
            // Solo deshabilitar permanentemente si la tabla no existe (esquema incorrecto)
            if (error && (error.code === '42P01' || error.status === 404)) {
                _remoteDisabled = true;
            }
        } catch {}
    }

    // Reenviar errores pendientes al recuperar conexión
    window.addEventListener('online', async () => {
        if (!_pendingReports.length) return;
        const pending = [..._pendingReports];
        _pendingReports = [];
        for (const p of pending) await _reportRemote(p.message, p.detail);
    });

    window.TrvzstLogger = {
        setLevel(level, enabled) { if (level in _levels) _levels[level] = !!enabled; },
        log(...args) {
            _push('log', args);
            if (_levels.log && typeof TrvzstConfig !== 'undefined' && TrvzstConfig.debugMode)
                console.log('%c[Trvzst]', 'color:#f59e0b;font-weight:600', ...args);
        },
        warn(...args) {
            _push('warn', args);
            if (_levels.warn && typeof TrvzstConfig !== 'undefined' && TrvzstConfig.debugMode)
                console.warn('%c[Trvzst]', 'color:#fb923c;font-weight:600', ...args);
        },
        error(...args) {
            _push('error', args);
            console.error('%c[Trvzst ERROR]', 'color:#f87171;font-weight:700', ...args);
            _reportRemote(args[0], args.slice(1));
        },
        perf(label) {
            _push('perf', [label]);
            try { performance.mark(`sz_${label}`); } catch {}
            if (_levels.perf && typeof TrvzstConfig !== 'undefined' && TrvzstConfig.debugMode)
                console.log(`%c[Perf] ${label}`, 'color:#34d399;font-weight:600', performance.now().toFixed(1) + 'ms');
        },
        measure(label, startMark) {
            try {
                const m = performance.measure(`sz_${label}`, `sz_${startMark}`);
                if (_levels.perf && typeof TrvzstConfig !== 'undefined' && TrvzstConfig.debugMode)
                    console.log(`%c[Perf] ${label}`, 'color:#34d399;font-weight:600', m.duration.toFixed(1) + 'ms');
            } catch {}
        },
        getHistory(level = null) { return level ? _history.filter(h => h.level === level) : [..._history]; },
        dumpHistory() {
            console.group('[Trvzst] Log History');
            _history.forEach(h => {
                const ts = new Date(h.ts).toISOString().slice(11, 23);
                const colors = { log: 'color:#f59e0b', warn: 'color:#fb923c', error: 'color:#f87171', perf: 'color:#34d399' };
                console.log(`%c[${ts}] [${h.level.toUpperCase()}]`, colors[h.level] || '', ...h.args);
            });
            console.groupEnd();
        },
        /** Descarga los logs como archivo .txt — útil para soporte */
        exportLogs() {
            const lines = _history.map(h => {
                const ts = new Date(h.ts).toISOString().replace('T', ' ').slice(0, 23);
                return `[${ts}] [${h.level.toUpperCase()}] ${h.args.join(' ')}`;
            });
            const blob = new Blob([lines.join('\n')], { type: 'text/plain' });
            const a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = `trvzst-logs-${Date.now()}.txt`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            URL.revokeObjectURL(a.href);
        },
        /** Activa el nivel de log de rendimiento */
        enablePerf() { _levels.perf = true; },
        /** Limpia todos los listeners del EventBus — llamar en destroy() */
        clearAllListeners() {
            if (window.TrvsztEvents) window.TrvsztEvents.clear();
        },
        /** En debugMode: registrar claves i18n no encontradas */
        warnMissingI18n(key) {
            if (typeof TrvzstConfig !== 'undefined' && TrvzstConfig.debugMode) {
                this.warn(`[i18n] Clave no encontrada: "${key}"`);
            }
        }
    };

    window.TrvsztEvents = (() => {
        const _listeners = {};
        const _onceMap = new WeakMap();
        return {
            on(event, fn) {
                if (!_listeners[event]) _listeners[event] = [];
                if (!_listeners[event].includes(fn)) _listeners[event].push(fn);
                return () => this.off(event, fn);
            },
            once(event, fn) {
                const wrapper = (data) => { fn(data); this.off(event, wrapper); };
                _onceMap.set(wrapper, fn);
                return this.on(event, wrapper);
            },
            off(event, fn) {
                if (!_listeners[event]) return;
                _listeners[event] = _listeners[event].filter(f => {
                    const orig = _onceMap.get(f);
                    return f !== fn && (!orig || orig !== fn);
                });
                if (!_listeners[event].length) delete _listeners[event];
            },
            clear(event) { if (event) delete _listeners[event]; else Object.keys(_listeners).forEach(k => delete _listeners[k]); },
            emit(event, data) {
                window.TrvzstLogger.log(`⚡ ${event}`, data);
                [...(_listeners[event] || [])].forEach(fn => { try { fn(data); } catch (e) { window.TrvzstLogger.error(`EventBus error [${event}]:`, e); } });
            },
            async emitAsync(event, data) {
                window.TrvzstLogger.log(`⚡ async ${event}`, data);
                for (const fn of [...(_listeners[event] || [])]) {
                    try { await fn(data); } catch (e) { window.TrvzstLogger.error(`EventBus async error [${event}]:`, e); }
                }
            },
            emitWithTimeout(event, data, timeoutMs = 2000) {
                window.TrvzstLogger.log(`⚡ timed ${event}`);
                [...(_listeners[event] || [])].forEach(fn => {
                    const t = setTimeout(() => window.TrvzstLogger.warn(`Handler lento detectado en [${event}]`), timeoutMs);
                    try { Promise.resolve(fn(data)).finally(() => clearTimeout(t)); } catch (e) { clearTimeout(t); window.TrvzstLogger.error(`EventBus timed error [${event}]:`, e); }
                });
            },
            listEvents() { return Object.keys(_listeners).map(ev => ({ event: ev, handlers: _listeners[ev]?.length || 0 })); }
        };
    })();

    // Crear alias para compatibilidad (algunos módulos usan TrvzstEvents sin 'z')
    window.TrvzstEvents = window.TrvsztEvents;
    // También crear alias EventBus para código legacy
    window.EventBus = window.TrvsztEvents;

    console.log('✅ Logger & EventBus inicializados');
    console.log(`Exito; player-logger.js; Motivo; Logger & EventBus inicializados; Hora; ${new Date().toLocaleTimeString()}`);
})();