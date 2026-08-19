/**
 * Player Cleanup Manager
 * =====================
 * Módulo centralizado para trackear y limpiar event listeners
 * Previene memory leaks al cambiar de video o destruir el player
 * 
 * @version 1.0.0
 * @author Trvzst Entertainment
 */

class PlayerCleanupManager {
    constructor() {
        // Registro de listeners por categoría
        this.listeners = {
            video: [],      // Listeners del elemento <video>
            window: [],     // Listeners de window
            document: [],   // Listeners de document
            dom: [],        // Listeners de elementos DOM específicos
            custom: []      // Listeners customizados
        };
        
        // Registro de intervalos y timeouts
        this.intervals = new Set();
        this.timeouts = new Set();
        
        // Registro de recursos pesados
        this.resources = {
            audioContexts: [],
            workers: [],
            observers: []
        };
        
        // Estado
        this.enabled = true;
        this._destroyed = false;
        
        console.log('✅ [CleanupManager] Inicializado');
    }

    /**
     * Registra un event listener para limpieza posterior
     * @param {string} category - video|window|document|dom|custom
     * @param {EventTarget} target - Elemento que tiene el listener
     * @param {string} event - Nombre del evento
     * @param {Function} handler - Función handler
     * @param {Object} options - Opciones del addEventListener
     */
    registerListener(category, target, event, handler, options = {}) {
        if (this._destroyed) {
            console.warn('[CleanupManager] Intento de registrar en manager destruido');
            return;
        }

        if (!this.listeners[category]) {
            console.warn(`[CleanupManager] Categoría desconocida: ${category}`);
            category = 'custom';
        }

        const entry = {
            target,
            event,
            handler,
            options,
            timestamp: Date.now()
        };

        this.listeners[category].push(entry);
        
        // Agregar listener real
        target.addEventListener(event, handler, options);
        
        return entry;
    }

    /**
     * Wrapper para addEventListener que auto-registra
     * Uso: cleanupManager.addEventListener(element, 'click', handler)
     */
    addEventListener(target, event, handler, options = {}) {
        let category = 'custom';
        
        // Auto-detectar categoría
        if (target === window) category = 'window';
        else if (target === document) category = 'document';
        else if (target?.tagName === 'VIDEO') category = 'video';
        else category = 'dom';
        
        return this.registerListener(category, target, event, handler, options);
    }

    /**
     * Registra un interval para limpieza posterior
     */
    registerInterval(intervalId, description = '') {
        if (this._destroyed) return;
        
        this.intervals.add({
            id: intervalId,
            description,
            timestamp: Date.now()
        });
        
        return intervalId;
    }

    /**
     * Registra un timeout para limpieza posterior
     */
    registerTimeout(timeoutId, description = '') {
        if (this._destroyed) return;
        
        this.timeouts.add({
            id: timeoutId,
            description,
            timestamp: Date.now()
        });
        
        return timeoutId;
    }

    /**
     * Wrapper para setInterval que auto-registra
     */
    setInterval(callback, delay, description = '') {
        const id = setInterval(callback, delay);
        return this.registerInterval(id, description);
    }

    /**
     * Wrapper para setTimeout que auto-registra
     */
    setTimeout(callback, delay, description = '') {
        const id = setTimeout(callback, delay);
        return this.registerTimeout(id, description);
    }

    /**
     * Registra un AudioContext
     */
    registerAudioContext(audioContext, name = 'unnamed') {
        if (this._destroyed) return;
        
        this.resources.audioContexts.push({
            context: audioContext,
            name,
            timestamp: Date.now()
        });
    }

    /**
     * Registra un Worker
     */
    registerWorker(worker, name = 'unnamed') {
        if (this._destroyed) return;
        
        this.resources.workers.push({
            worker,
            name,
            timestamp: Date.now()
        });
    }

    /**
     * Registra un Observer (MutationObserver, IntersectionObserver, etc.)
     */
    registerObserver(observer, name = 'unnamed') {
        if (this._destroyed) return;
        
        this.resources.observers.push({
            observer,
            name,
            timestamp: Date.now()
        });
    }

    /**
     * Limpia todos los listeners de una categoría
     */
    cleanCategory(category) {
        if (!this.listeners[category]) {
            console.warn(`[CleanupManager] Categoría no encontrada: ${category}`);
            return 0;
        }

        const entries = this.listeners[category];
        let cleaned = 0;

        for (const entry of entries) {
            try {
                entry.target.removeEventListener(entry.event, entry.handler, entry.options);
                cleaned++;
            } catch (error) {
                console.warn('[CleanupManager] Error limpiando listener:', error);
            }
        }

        this.listeners[category] = [];
        
        if (cleaned > 0) {
            console.log(`[CleanupManager] Limpiados ${cleaned} listeners de categoría: ${category}`);
        }
        
        return cleaned;
    }

    /**
     * Limpia listeners del elemento video
     * Usar al cambiar de video o pausar
     */
    cleanVideoListeners() {
        return this.cleanCategory('video');
    }

    /**
     * Limpia todos los intervals registrados
     */
    cleanIntervals() {
        let cleaned = 0;
        
        for (const entry of this.intervals) {
            try {
                clearInterval(entry.id);
                cleaned++;
            } catch (error) {
                console.warn('[CleanupManager] Error limpiando interval:', error);
            }
        }
        
        this.intervals.clear();
        
        if (cleaned > 0) {
            console.log(`[CleanupManager] Limpiados ${cleaned} intervals`);
        }
        
        return cleaned;
    }

    /**
     * Limpia todos los timeouts registrados
     */
    cleanTimeouts() {
        let cleaned = 0;
        
        for (const entry of this.timeouts) {
            try {
                clearTimeout(entry.id);
                cleaned++;
            } catch (error) {
                console.warn('[CleanupManager] Error limpiando timeout:', error);
            }
        }
        
        this.timeouts.clear();
        
        if (cleaned > 0) {
            console.log(`[CleanupManager] Limpiados ${cleaned} timeouts`);
        }
        
        return cleaned;
    }

    /**
     * Cierra todos los AudioContexts registrados
     */
    async cleanAudioContexts() {
        let cleaned = 0;
        
        for (const entry of this.resources.audioContexts) {
            try {
                if (entry.context.state !== 'closed') {
                    await entry.context.close();
                    cleaned++;
                    console.log(`[CleanupManager] AudioContext cerrado: ${entry.name}`);
                }
            } catch (error) {
                console.warn(`[CleanupManager] Error cerrando AudioContext ${entry.name}:`, error);
            }
        }
        
        this.resources.audioContexts = [];
        return cleaned;
    }

    /**
     * Termina todos los Workers registrados
     */
    cleanWorkers() {
        let cleaned = 0;
        
        for (const entry of this.resources.workers) {
            try {
                entry.worker.terminate();
                cleaned++;
                console.log(`[CleanupManager] Worker terminado: ${entry.name}`);
            } catch (error) {
                console.warn(`[CleanupManager] Error terminando Worker ${entry.name}:`, error);
            }
        }
        
        this.resources.workers = [];
        return cleaned;
    }

    /**
     * Desconecta todos los Observers registrados
     */
    cleanObservers() {
        let cleaned = 0;
        
        for (const entry of this.resources.observers) {
            try {
                entry.observer.disconnect();
                cleaned++;
                console.log(`[CleanupManager] Observer desconectado: ${entry.name}`);
            } catch (error) {
                console.warn(`[CleanupManager] Error desconectando Observer ${entry.name}:`, error);
            }
        }
        
        this.resources.observers = [];
        return cleaned;
    }

    /**
     * Limpieza suave: solo video y timers
     * Usar al cambiar de video
     */
    softCleanup() {
        console.log('[CleanupManager] Ejecutando limpieza suave...');
        
        const stats = {
            video: this.cleanVideoListeners(),
            intervals: this.cleanIntervals(),
            timeouts: this.cleanTimeouts()
        };
        
        const total = stats.video + stats.intervals + stats.timeouts;
        console.log(`[CleanupManager] Limpieza suave completada: ${total} recursos liberados`, stats);
        
        return stats;
    }

    /**
     * Limpieza completa: todos los recursos
     * Usar al destruir el player o cerrar la aplicación
     */
    async fullCleanup() {
        if (this._destroyed) {
            console.warn('[CleanupManager] Ya está destruido');
            return;
        }

        console.log('[CleanupManager] Ejecutando limpieza completa...');
        
        const stats = {
            video: this.cleanCategory('video'),
            window: this.cleanCategory('window'),
            document: this.cleanCategory('document'),
            dom: this.cleanCategory('dom'),
            custom: this.cleanCategory('custom'),
            intervals: this.cleanIntervals(),
            timeouts: this.cleanTimeouts(),
            audioContexts: await this.cleanAudioContexts(),
            workers: this.cleanWorkers(),
            observers: this.cleanObservers()
        };
        
        const total = Object.values(stats).reduce((a, b) => a + b, 0);
        console.log(`✅ [CleanupManager] Limpieza completa: ${total} recursos liberados`, stats);
        
        return stats;
    }

    /**
     * Destruye el manager completamente
     */
    async destroy() {
        await this.fullCleanup();
        this._destroyed = true;
        console.log('[CleanupManager] Destruido');
    }

    /**
     * Obtiene estadísticas de recursos registrados
     */
    getStats() {
        const listenerCount = Object.values(this.listeners)
            .reduce((sum, arr) => sum + arr.length, 0);

        return {
            listeners: {
                total: listenerCount,
                video: this.listeners.video.length,
                window: this.listeners.window.length,
                document: this.listeners.document.length,
                dom: this.listeners.dom.length,
                custom: this.listeners.custom.length
            },
            timers: {
                intervals: this.intervals.size,
                timeouts: this.timeouts.size
            },
            resources: {
                audioContexts: this.resources.audioContexts.length,
                workers: this.resources.workers.length,
                observers: this.resources.observers.length
            },
            destroyed: this._destroyed
        };
    }

    /**
     * Log de estadísticas en consola
     */
    logStats() {
        const stats = this.getStats();
        console.table(stats.listeners);
        console.table(stats.timers);
        console.table(stats.resources);
        console.log('Total listeners:', stats.listeners.total);
    }
}

// ── Instancia global ──
window.PlayerCleanupManager = new PlayerCleanupManager();

// ── Limpieza automática en beforeunload ──
window.addEventListener('beforeunload', () => {
    if (window.PlayerCleanupManager) {
        window.PlayerCleanupManager.softCleanup();
    }
});

// ── Debugging helpers ──
window.cleanupStats = () => window.PlayerCleanupManager?.getStats();
window.cleanupLog = () => window.PlayerCleanupManager?.logStats();
window.cleanupSoft = () => window.PlayerCleanupManager?.softCleanup();
window.cleanupFull = () => window.PlayerCleanupManager?.fullCleanup();

console.log('✅ [CleanupManager] Módulo cargado - Helpers: cleanupStats(), cleanupLog(), cleanupSoft(), cleanupFull()');
