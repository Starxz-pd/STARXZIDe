/**
 * Trvzst Player — Storage Manager v3.2
 * [SYNC 5.1] Todas las claves utilizan prefijo 'sz_' de forma consistente.
 * ELIMINADO: _migrateAndClean() - migración redundante que causaba confusión.
 */

const PlayerStorage = {
    SYNC_CHANNEL: null,
    IDB_NAME: 'TrvzstPlayerDB',
    IDB_VERSION: 2,
    IDB_STORE: 'large_data',
    QUEUE_STORE: 'sync_queue',
    _idb: null,
    LARGE_DATA_THRESHOLD: 3072,
    _offlineQueue: [],
    _syncing: false,
    _memCache: {},

    // [SYNC 5.1] Claves unificadas: prefijo 'sz_' en lugar de 'sz_'.
    KEYS: {
        volume: 'sz_volume',
        speed: 'sz_speed',
        theme: 'sz_theme',
        loop: 'sz_loop',
        pitch: 'sz_pitch',
        hideControls: 'sz_hide_controls',
        audioMode: 'sz_audio_mode',
        progress: 'sz_progress_map',
        bookmarks: 'sz_bookmarks',
        favorites: 'sz_favorites',
        history: 'sz_history',
        playlists: 'sz_playlists',
        lastPosition: 'sz_last_position_',
        cinemaMode: 'sz_cinema_mode',
        shared_volume: 'shared_volume',
        shared_speed: 'shared_speed',
        shared_theme: 'shared_theme',
        platform_favorites: 'userFavorites',
        platform_progress: 'videoProgressMap',
        platform_history: 'userHistory'
    },

    _openIDB() {
        if (this._idb) return Promise.resolve(this._idb);
        return new Promise((resolve, reject) => {
            if (!('indexedDB' in window)) return reject(new Error('IndexedDB no disponible'));
            const req = indexedDB.open(this.IDB_NAME, this.IDB_VERSION);
            req.onupgradeneeded = e => {
                const db = e.target.result;
                if (!db.objectStoreNames.contains(this.IDB_STORE))
                    db.createObjectStore(this.IDB_STORE, { keyPath: 'key' });
                if (!db.objectStoreNames.contains(this.QUEUE_STORE))
                    db.createObjectStore(this.QUEUE_STORE, { keyPath: 'id', autoIncrement: true });
            };
            req.onsuccess = () => { this._idb = req.result; resolve(this._idb); };
            req.onerror = () => reject(req.error);
        });
    },

    async _idbGet(key) {
        try {
            const db = await this._openIDB();
            return new Promise(res => {
                const req = db.transaction(this.IDB_STORE, 'readonly').objectStore(this.IDB_STORE).get(key);
                req.onsuccess = () => res(req.result?.value ?? null);
                req.onerror = () => res(null);
            });
        } catch { return null; }
    },

    async _idbSet(key, value) {
        try {
            const db = await this._openIDB();
            return new Promise(res => {
                const tx = db.transaction(this.IDB_STORE, 'readwrite');
                tx.objectStore(this.IDB_STORE).put({ key, value, ts: Date.now() });
                tx.oncomplete = res;
                tx.onerror = res;
            });
        } catch (e) { TrvzstLogger.warn('IDB set error:', e); }
    },

    async _idbDelete(key) {
        try {
            const db = await this._openIDB();
            return new Promise(res => {
                const tx = db.transaction(this.IDB_STORE, 'readwrite');
                tx.objectStore(this.IDB_STORE).delete(key);
                tx.oncomplete = res;
                tx.onerror = res;
            });
        } catch {}
    },

    async _pushToQueue(action) {
        try {
            const db = await this._openIDB();
            return new Promise(res => {
                const tx = db.transaction(this.QUEUE_STORE, 'readwrite');
                tx.objectStore(this.QUEUE_STORE).add({ ...action, ts: Date.now() });
                tx.oncomplete = res;
                tx.onerror = res;
            });
        } catch { this._offlineQueue.push(action); }
    },

    async _flushQueue() {
        if (this._syncing || !navigator.onLine) return;
        this._syncing = true;
        try {
            const db = await this._openIDB();
            const items = await new Promise(res => {
                const req = db.transaction(this.QUEUE_STORE, 'readonly').objectStore(this.QUEUE_STORE).getAll();
                req.onsuccess = () => res(req.result || []);
                req.onerror = () => res([]);
            });
            for (const item of items) {
                const ok = await this._processQueueItem(item);
                // Si devolvió false, no había cliente Supabase: conservar el item
                // para el próximo flush (evita pérdida de datos).
                if (ok === false) continue;
                const tx = db.transaction(this.QUEUE_STORE, 'readwrite');
                tx.objectStore(this.QUEUE_STORE).delete(item.id);
                await new Promise(res => { tx.oncomplete = res; tx.onerror = res; });
            }
            while (this._offlineQueue.length) {
                await this._processQueueItem(this._offlineQueue.shift());
            }
            if (items.length) TrvzstLogger.log(`Cola procesada: ${items.length} operaciones`);
        } catch (e) { TrvzstLogger.warn('flushQueue error:', e); }
        this._syncing = false;
    },

    async _processQueueItem(item, retryCount = 0) {
        // [FIX 4.2] Esperar al SDK de Supabase (hasta 5s) en lugar de usar el
        // cliente síncrono, que puede devolver null si aún no cargó — antes las
        // operaciones pendientes se descartaban silenciosamente al reanudar.
        const sb = typeof getSupabaseAsync === 'function'
            ? await getSupabaseAsync()
            : (typeof getSupabase === 'function' ? getSupabase() : null);
        // [FIX Supabase 400] Usar sz_user_id (UUID de Supabase) para queries.
        // loggedInUser guarda el nombre visible, no el UUID, y causa error 400.
        const user = localStorage.getItem('sz_user_id') || localStorage.getItem('loggedInUser');
        // Sin cliente disponible: devolver false para que la cola conserve el item
        // (no se borre en _flushQueue) y se reintente en el próximo flush.
        if (!sb || !user || user.length < 2) return false;
        
        // [FIX CRÍTICO] Reintentos con backoff exponencial para operaciones de red
        const MAX_RETRIES = 3;
        const BASE_DELAY = 1000; // 1 segundo
        
        try {
            switch (item.action) {
                case 'save_progress':
                    await sb.from('video_progress').upsert({
                        user_id: user, video_id: item.videoId,
                        current_time: item.currentTime, duration: item.duration,
                        updated_at: new Date(item.ts).toISOString()
                    });
                    // [FIX E1] También escribir en watch_history para que la plataforma
                    // (app.js) vea el progreso en su historial. Solo cuando hay progreso real.
                    if (item.currentTime > 5 || (item.duration > 0 && (item.currentTime / item.duration) > 0.02)) {
                        const progress = item.duration > 0 ? Math.round((item.currentTime / item.duration) * 100) : 0;
                        await sb.from('watch_history').upsert({
                            user_id: user, video_id: item.videoId,
                            video_title: item.title || item.videoId,
                            watched_at: new Date().toISOString(),
                            progress: progress
                        }, { onConflict: 'user_id,video_id' }).catch(() => {});
                    }
                    break;
                case 'save_favorite':
                    // [FIX E2] Usar video_title para alinear con el esquema de Supabase
                    // que usa app.js (upsertFavorites → video_title). El campo 'title' anterior
                    // causaba que la columna video_title quedara nula en la plataforma.
                    await sb.from('favorites').upsert({ user_id: user, video_id: item.videoId, video_title: item.title });
                    break;
                case 'remove_favorite':
                    await sb.from('favorites').delete().eq('user_id', user).eq('video_id', item.videoId);
                    break;
            }
        } catch (e) {
            // Si es un error de red y no hemos alcanzado el máximo de reintentos, reintentar
            const isNetworkError = e.message?.includes('fetch') || e.message?.includes('network') || 
                                   e.code === 'PGRST301' || !navigator.onLine;
            
            if (isNetworkError && retryCount < MAX_RETRIES) {
                const delay = BASE_DELAY * Math.pow(2, retryCount); // 1s, 2s, 4s
                TrvzstLogger.warn(`processQueueItem fallo (intento ${retryCount + 1}/${MAX_RETRIES}), reintentando en ${delay}ms:`, e);
                
                await new Promise(resolve => setTimeout(resolve, delay));
                return this._processQueueItem(item, retryCount + 1);
            }
            
            TrvzstLogger.warn('processQueueItem error tras reintentos:', e);
        }
    },

    _isValidString(val) {
        return typeof val === 'string' && val.trim() !== '' && val !== 'undefined' && val !== 'null';
    },
    _isValidJSON(val, type = null) {
        if (!val) return false;
        try {
            const p = JSON.parse(val);
            if (type === 'array') return Array.isArray(p);
            if (type === 'object') return typeof p === 'object' && !Array.isArray(p) && p !== null;
            return true;
        } catch { return false; }
    },

    _lsSet(key, value) {
        if (value === undefined || value === null || value === 'undefined') {
            TrvzstLogger.warn(`Storage: valor inválido para "${key}"`);
            return false;
        }
        try { localStorage.setItem(key, value); return true; }
        catch (e) {
            if (e.name === 'QuotaExceededError') {
                TrvzstLogger.warn('Cuota localStorage llena — evicción');
                this._evictOldEntries();
                try { localStorage.setItem(key, value); return true; } catch { return false; }
            }
            return false;
        }
    },

    _evictOldEntries() {
        const prefix = this.KEYS.lastPosition;
        const keys = [];
        for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i);
            if (k?.startsWith(prefix)) keys.push(k);
        }
        // Eliminar el 75% más antiguo para liberar espacio suficiente
        const toRemove = Math.max(1, Math.ceil(keys.length * 0.75));
        keys.slice(0, toRemove).forEach(k => localStorage.removeItem(k));
        TrvzstLogger.log(`Evicted ${toRemove} of ${keys.length} position entries`);
    },

    async _setLargeJSON(key, data) {
        const str = JSON.stringify(data);
        delete this._memCache[key];
        if (str.length > this.LARGE_DATA_THRESHOLD) {
            await this._idbSet(key, data);
            this._lsSet(key + '__idb', '1');
        } else {
            this._lsSet(key, str);
            localStorage.removeItem(key + '__idb');
        }
    },

    async _getLargeJSON(key, fallback = null) {
        if (this._memCache[key] !== undefined) return this._memCache[key];
        if (localStorage.getItem(key + '__idb') === '1') {
            const data = await this._idbGet(key);
            if (data !== null) {
                // Validación básica de estructura
                if (typeof data !== 'object' && !Array.isArray(data)) {
                    TrvzstLogger.warn(`IDB: dato corrupto para "${key}", descartando`);
                } else {
                    this._memCache[key] = data;
                    return data;
                }
            }
        }
        try {
            const raw = localStorage.getItem(key);
            if (!raw) return fallback;
            const parsed = JSON.parse(raw);
            // Validar que el tipo sea coherente (no null, no string cruda)
            if (parsed === null || typeof parsed === 'string') return fallback;
            this._memCache[key] = parsed;
            return parsed;
        } catch {
            TrvzstLogger.warn(`_getLargeJSON: error parseando "${key}", usando fallback`);
            return fallback;
        }
    },

    get(key) { try { return localStorage.getItem(key); } catch { return null; } },
    set(key, val) { this._lsSet(key, val); },

    getJSONSync(key, fallback = {}) {
        try { return JSON.parse(localStorage.getItem(key) || JSON.stringify(fallback)); }
        catch { return fallback; }
    },

    async getJSON(key, fallback = {}) {
        const result = await this._getLargeJSON(key, null);
        return result !== null ? result : fallback;
    },

    async setJSON(key, value) {
        if (value === undefined || value === null) {
            TrvzstLogger.warn(`setJSON: valor inválido para "${key}"`);
            return;
        }
        await this._setLargeJSON(key, value);
    },

    getCookie(name) {
        try {
            const m = document.cookie.match(new RegExp('(^| )' + name + '=([^;]+)'));
            return m ? decodeURIComponent(m[2]) : null;
        } catch { return null; }
    },

    init() {
        // [MIGRATION REMOVED] Ya no es necesaria la migración sz_* → sz_*
        // Todas las claves usan consistentemente el prefijo 'sz_'

        if ('BroadcastChannel' in window) {
            this.SYNC_CHANNEL = new BroadcastChannel('sz_sync');
            this.SYNC_CHANNEL.onmessage = e => this._handleBroadcast(e.data);
        }
        window.addEventListener('storage', e => this.handleStorageChange(e));
        window.addEventListener('online', () => {
            TrvzstLogger.log('Conexión restaurada — vaciando cola');
            this._flushQueue();
            this._syncFromCloud();
        });
        this._migrateFromTrvszt();
        this.syncFromPlatform();

        // ── Política de retención automática: ejecutar 1 vez por sesión ──
        // Evita que historial y progreso crezcan indefinidamente
        try {
            if (!sessionStorage.getItem('sz_retention_run')) {
                sessionStorage.setItem('sz_retention_run', '1');
                this._applyRetentionPolicy();
            }
        } catch (e) {}

        // ── Guardar historial pendiente al cerrar (fix 7.3) ──
        window.addEventListener('beforeunload', () => {
            if (this._saveHistoryTimer) {
                clearTimeout(this._saveHistoryTimer);
                this._saveHistoryTimer = null;
                // Flush sincrónico de historial pendiente
                const pending = this._pendingHistoryEntry;
                if (pending) {
                    try {
                        const key = this.KEYS.history;
                        const raw = localStorage.getItem(key);
                        const arr = raw ? JSON.parse(raw) : [];
                        if (!arr.find(h => h.id === pending.id)) {
                            arr.unshift({ ...pending, watchedAt: Date.now() });
                            if (arr.length > 100) arr.splice(100);
                            localStorage.setItem(key, JSON.stringify(arr));
                        }
                    } catch {}
                }
            }
        });
    },

    _pendingHistoryEntry: null,

    /** Elimina entradas de historial y progreso más antiguas de 60 días */
    async _applyRetentionPolicy() {
        const DAYS = 60;
        const cutoff = Date.now() - (DAYS * 24 * 60 * 60 * 1000);
        try {
            const history = await this.getJSON(this.KEYS.history, []);
            if (Array.isArray(history) && history.length > 0) {
                const trimmed = history.filter(h => (h.watchedAt || 0) > cutoff);
                if (trimmed.length < history.length) {
                    delete this._memCache[this.KEYS.history];
                    await this.setJSON(this.KEYS.history, trimmed);
                    TrvzstLogger.log(`Retención: ${history.length - trimmed.length} entradas de historial eliminadas`);
                }
            }
            const progress = await this.getJSON(this.KEYS.progress, {});
            if (progress && typeof progress === 'object') {
                let cleaned = 0;
                for (const [id, entry] of Object.entries(progress)) {
                    if ((entry.timestamp || 0) < cutoff) { delete progress[id]; cleaned++; }
                }
                if (cleaned > 0) {
                    delete this._memCache[this.KEYS.progress];
                    await this.setJSON(this.KEYS.progress, progress);
                    TrvzstLogger.log(`Retención: ${cleaned} entradas de progreso eliminadas`);
                }
            }
        } catch (e) { TrvzstLogger.warn('Retención de datos falló:', e); }
    },

    _migrateFromTrvszt() {
        // [SYNC 5.1] Esta migración es distinta de _migrateAndClean(): cubre el
        // prefijo histórico MÁS ANTIGUO 'Trvszt_*' (anterior incluso a
        // 'sz_*'). Usa this.KEYS.* dinámicamente, así que ya apunta a las
        // claves sz_* actuales sin necesitar cambios adicionales aquí.
        const migrations = [
            ['Trvszt_volume', this.KEYS.volume],
            ['Trvszt_speed', this.KEYS.speed],
            ['Trvszt_theme', this.KEYS.theme],
            ['Trvszt_loop', this.KEYS.loop],
            ['Trvszt_bookmarks', this.KEYS.bookmarks],
            ['Trvszt_favorites', this.KEYS.favorites],
        ];
        let migrated = 0;
        migrations.forEach(([old, newKey]) => {
            // [ROBUSTEZ] this.get() es tolerante a storage bloqueado
            const val = this.get(old);
            if (val && !this.get(newKey)) {
                this._lsSet(newKey, val);
                try { localStorage.removeItem(old); } catch (e) {}
                migrated++;
            }
        });
        if (migrated) TrvzstLogger.log(`Migración: ${migrated} claves de Trvszt → Trvzst`);
    },

    syncFromPlatform() {
        const sv = this.get(this.KEYS.shared_volume);
        const ss = this.get(this.KEYS.shared_speed);
        const st = this.get(this.KEYS.shared_theme);
        if (this._isValidString(sv) && !this.get(this.KEYS.volume)) this._lsSet(this.KEYS.volume, sv);
        if (this._isValidString(ss) && !this.get(this.KEYS.speed)) this._lsSet(this.KEYS.speed, ss);
        if (this._isValidString(st) && !this.get(this.KEYS.theme)) this._lsSet(this.KEYS.theme, st);

        const pf = this.get(this.KEYS.platform_favorites);
        if (this._isValidJSON(pf, 'array')) {
            const ex = this.get(this.KEYS.favorites);
            const pa = JSON.parse(pf);
            const ea = this._isValidJSON(ex, 'array') ? JSON.parse(ex) : [];
            if (pa.length > ea.length) this._lsSet(this.KEYS.favorites, pf);
        }
        const pp = this.get(this.KEYS.platform_progress);
        if (this._isValidJSON(pp, 'object')) {
            const ex = this.get(this.KEYS.progress);
            const po = JSON.parse(pp);
            const eo = this._isValidJSON(ex, 'object') ? JSON.parse(ex) : {};
            if (Object.keys(po).length > Object.keys(eo).length) this._lsSet(this.KEYS.progress, pp);
        }
        console.log('✅ Preferencias sincronizadas');
    },

    async _syncFromCloud() {
        // Fix 4.2: usar getSupabaseAsync para garantizar que el SDK esté disponible
        const sb = typeof getSupabaseAsync === 'function'
            ? await getSupabaseAsync()
            : (typeof getSupabase === 'function' ? getSupabase() : null);
        // [FIX Supabase 400] Usar sz_user_id (UUID real) para queries Supabase.
        // loggedInUser guarda el nombre visible que no es UUID y causa error 400.
        const user = localStorage.getItem('sz_user_id') || localStorage.getItem('loggedInUser');
        if (!sb || !user || user.length < 2 || user === 'Invitado') return;
        try {
            const [{ data: prog }, { data: favs }] = await Promise.all([
                sb.from('video_progress').select('*').eq('user_id', user),
                sb.from('favorites').select('*').eq('user_id', user)
            ]);
            if (prog?.length) {
                const map = {};
                prog.forEach(p => { map[p.video_id] = { currentTime: p.current_time, duration: p.duration, percentage: (p.current_time / p.duration) * 100, timestamp: new Date(p.updated_at).getTime() }; });
                await this.setJSON(this.KEYS.progress, map);
            }
            if (favs?.length) {
                await this.setJSON(this.KEYS.favorites, favs.map(f => ({ id: f.video_id, ...f })));
            }
            TrvzstLogger.log('Cloud sync completado');
        } catch (e) { TrvzstLogger.warn('Cloud sync fallido:', e); }
    },

    handleStorageChange(e) {
        if (!e.key) return;
        if (e.key === this.KEYS.platform_favorites && this._isValidJSON(e.newValue, 'array'))
            this._lsSet(this.KEYS.favorites, e.newValue);
        if (e.key === this.KEYS.platform_progress && this._isValidJSON(e.newValue, 'object'))
            this._lsSet(this.KEYS.progress, e.newValue);
        if (e.key === this.KEYS.shared_theme && this._isValidString(e.newValue)) {
            let mdsOn = true;
            try { mdsOn = localStorage.getItem('sz_multidevice_sync') !== '0'; } catch (err) {}
            if (mdsOn) {
                this._lsSet(this.KEYS.theme, e.newValue);
                document.body.classList.toggle('light-theme', e.newValue === 'light');
            }
        }
        Object.values(this.KEYS).forEach(k => {
            if (e.key === k || e.key === k + '__idb') delete this._memCache[k];
        });
    },

    _handleBroadcast(msg) {
        if (!msg?.action) return;
        TrvzstLogger.log('Broadcast:', msg.action);
        if (msg.action === 'theme_changed' && msg.data?.theme) {
            document.body.classList.toggle('light-theme', msg.data.theme === 'light');
        }
        if (msg.action === 'progress_updated' || msg.action === 'favorite_added' || msg.action === 'favorite_removed') {
            delete this._memCache[this.KEYS.progress];
            delete this._memCache[this.KEYS.favorites];
        }
    },

    notifyChange(action, data) {
        this.SYNC_CHANNEL?.postMessage({ action, data });
        switch (action) {
            case 'favorite_added':
            case 'favorite_removed': {
                const raw = localStorage.getItem(this.KEYS.favorites);
                if (raw) this._lsSet(this.KEYS.platform_favorites, raw);
                break;
            }
            case 'progress_updated': {
                const raw = localStorage.getItem(this.KEYS.progress);
                if (raw) this._lsSet(this.KEYS.platform_progress, raw);
                break;
            }
            case 'theme_changed':
                if (data?.theme) this._lsSet(this.KEYS.shared_theme, data.theme);
                break;
        }
    },

    async loadAll() {
        const [favs, progress, bookmarks, history, playlists] = await Promise.all([
            this._getLargeJSON(this.KEYS.favorites, null),
            this._getLargeJSON(this.KEYS.progress, null),
            this._getLargeJSON(this.KEYS.bookmarks, null),
            this._getLargeJSON(this.KEYS.history, null),
            this._getLargeJSON(this.KEYS.playlists, null)
        ]);

        // [SYNC] La raíz (userFavorites/userHistory/videoProgressMap) es ahora
        // la fuente de verdad — antes se leía primero el caché interno
        // sz_* y solo se consultaba la clave de la raíz si el interno no
        // existía en absoluto, así que cambios hechos en la raíz (favoritos
        // marcados ahí, por ejemplo) nunca se reflejaban aquí mientras
        // quedara cualquier caché interno viejo. sz_* queda como
        // respaldo, solo si la raíz no tiene nada guardado todavía.
        const parseFavs = () => {
            const platformRaw = localStorage.getItem(this.KEYS.platform_favorites);
            if (this._isValidJSON(platformRaw, 'array')) return JSON.parse(platformRaw);
            if (favs) return favs;
            const raw = this.get(this.KEYS.favorites) || '[]';
            return this._isValidJSON(raw, 'array') ? JSON.parse(raw) : [];
        };

        const parseHistory = () => {
            const platformRaw = localStorage.getItem(this.KEYS.platform_history);
            if (this._isValidJSON(platformRaw, 'array')) return JSON.parse(platformRaw);
            return history || [];
        };

        const parseProgressMap = () => {
            const platformRaw = localStorage.getItem(this.KEYS.platform_progress);
            if (this._isValidJSON(platformRaw, 'object')) return JSON.parse(platformRaw);
            return progress || this.getJSONSync(this.KEYS.progress, {});
        };

        return {
            volume: parseFloat(this.get(this.KEYS.volume)) || parseFloat(this.get(this.KEYS.shared_volume)) || 1,
            speed: parseFloat(this.get(this.KEYS.speed)) || parseFloat(this.get(this.KEYS.shared_speed)) || 1,
            pitch: parseFloat(this.get(this.KEYS.pitch)) || 1,
            theme: this.get(this.KEYS.theme) || this.get(this.KEYS.shared_theme) || 'dark',
            loop: this.get(this.KEYS.loop) === 'true',
            cinemaMode: this.get(this.KEYS.cinemaMode) === 'true',
            hideControls: this.get(this.KEYS.hideControls) === 'true',
            audioMode: this.get(this.KEYS.audioMode) === 'true',
            progressMap: parseProgressMap(),
            bookmarks: bookmarks || this.getJSONSync(this.KEYS.bookmarks, {}),
            favorites: parseFavs(),
            history: parseHistory(),
            playlists: playlists || this.getJSONSync(this.KEYS.playlists, {}),
            username: this.getCookie('loggedInUser') || localStorage.getItem('loggedInUser') || null,
            isLoggedIn: this.getCookie('userLoggedIn') === 'true' || localStorage.getItem('userLoggedIn') === 'true'
        };
    },

    _saveProgressTimer: null,

    async saveProgress(videoId, currentTime, duration) {
        if (!videoId || currentTime === undefined || !duration) return;
        clearTimeout(this._saveProgressTimer);
        this._saveProgressTimer = setTimeout(async () => {
            const map = await this.getJSON(this.KEYS.progress, {});
            if (typeof map !== 'object' || Array.isArray(map)) return;
            const entry = { currentTime, duration, percentage: (currentTime / duration) * 100, timestamp: Date.now() };
            map[videoId] = entry;
            delete this._memCache[this.KEYS.progress];
            await this.setJSON(this.KEYS.progress, map);
            this._lsSet(this.KEYS.platform_progress, JSON.stringify(map));
            this.notifyChange('progress_updated', { videoId, ...entry });
            if (!navigator.onLine) {
                // [FIX E1] Incluir title en el payload para que _processQueueItem
                // pueda escribir watch_history con el título correcto
                const title = (typeof CURRENT_VIDEO !== 'undefined' && CURRENT_VIDEO.id === videoId)
                    ? (CURRENT_VIDEO.title || videoId) : videoId;
                await this._pushToQueue({ action: 'save_progress', videoId, currentTime, duration, title });
            }
        }, 500);
    },

    saveProgressImmediate(videoId, currentTime, duration) {
        if (!videoId || currentTime === undefined || !duration) return;
        // [SYNC 5.1] sz_sync_pos_ → sz_sync_pos_
        const key = `sz_sync_pos_${videoId}`;
        try {
            localStorage.setItem(key, JSON.stringify({ t: currentTime, d: duration, ts: Date.now() }));
        } catch {}
        this.saveProgress(videoId, currentTime, duration);
    },

    savePosition(path, time) { if (path && time !== undefined) this._lsSet(this.KEYS.lastPosition + path, time); },
    loadPosition(path) { return parseFloat(this.get(this.KEYS.lastPosition + path)) || 0; },

    // [MEJORA] Antes solo existía la escritura del progreso por video
    // (saveProgress/saveProgressImmediate) — no había ninguna forma de LEER
    // ese progreso de vuelta por id de video. loadSavedPosition() en
    // player-core.js usaba en su lugar loadPosition(location.pathname), que
    // guarda por RUTA DE PÁGINA — como todos los videos comparten la misma
    // ruta (/rv_base/index.html, cambia solo el query ?v=), esa clave era la MISMA
    // para todos los videos del catálogo, mezclando el progreso de uno con
    // otro. Se lee primero del mapa local (this.KEYS.progress) y, si no
    // existe, del mirror de plataforma (videoProgressMap) por si la
    // plataforma ya guardó un progreso ahí antes de abrir este video.
    loadProgress(videoId) {
        if (!videoId) return null;
        try {
            const local = JSON.parse(this.get(this.KEYS.progress) || '{}');
            if (local && typeof local === 'object' && local[videoId]) return local[videoId];
        } catch {}
        try {
            const platform = JSON.parse(localStorage.getItem(this.KEYS.platform_progress) || '{}');
            if (platform && typeof platform === 'object' && platform[videoId]) return platform[videoId];
        } catch {}
        return null;
    },

    async saveFavorite(videoData) {
        if (!videoData?.id) return false;
        const raw = this.get(this.KEYS.favorites) || '[]';
        let arr = this._isValidJSON(raw, 'array') ? JSON.parse(raw) : [];
        const idx = arr.findIndex(f => f.id === videoData.id);
        const added = idx === -1;
        if (!added) { arr.splice(idx, 1); this.notifyChange('favorite_removed', videoData); }
        else { arr.unshift(videoData); this.notifyChange('favorite_added', videoData); }
        delete this._memCache[this.KEYS.favorites];
        await this.setJSON(this.KEYS.favorites, arr);
        this._lsSet(this.KEYS.platform_favorites, JSON.stringify(arr));
        TrvsztEvents?.emit?.('favorite:toggle', { videoData, added });
        if (!navigator.onLine) {
            await this._pushToQueue({ action: added ? 'save_favorite' : 'remove_favorite', videoId: videoData.id, title: videoData.title });
        }
        return added;
    },

    _saveHistoryTimer: null,

    async saveHistory(entry) {
        if (!entry?.id) return;
        // Respetar el ajuste "Guardar historial" del modal de ajustes
        if (typeof TrvzstConfig !== 'undefined' && TrvzstConfig.saveHistory === false) return;
        // Guardar referencia para el flush en beforeunload (fix 7.3)
        this._pendingHistoryEntry = entry;
        clearTimeout(this._saveHistoryTimer);
        this._saveHistoryTimer = setTimeout(async () => {
            const history = await this.getJSON(this.KEYS.history, []);
            const arr = Array.isArray(history) ? history : [];
            const existingIdx = arr.findIndex(h => h.id === entry.id);
            if (existingIdx > -1) {
                arr[existingIdx].watchedAt = Date.now();
                const [item] = arr.splice(existingIdx, 1);
                arr.unshift(item);
            } else {
                arr.unshift({ ...entry, watchedAt: Date.now() });
            }
            if (arr.length > 100) arr.splice(100);
            delete this._memCache[this.KEYS.history];
            await this.setJSON(this.KEYS.history, arr);
            this._pendingHistoryEntry = null;
            this._saveHistoryTimer = null;
        }, 1000);
    },

    saveHistoryImmediate(entry) {
        if (!entry?.id) return;
        // [SYNC 5.1] sz_history_sync → sz_history_sync
        const key = `sz_history_sync`;
        try {
            const raw = localStorage.getItem(key);
            let arr = raw ? JSON.parse(raw) : [];
            if (!Array.isArray(arr)) arr = [];
            const idx = arr.findIndex(h => h.id === entry.id);
            if (idx > -1) {
                arr[idx].watchedAt = Date.now();
                const [item] = arr.splice(idx, 1);
                arr.unshift(item);
            } else {
                arr.unshift({ ...entry, watchedAt: Date.now() });
            }
            if (arr.length > 100) arr.splice(100);
            localStorage.setItem(key, JSON.stringify(arr));
        } catch {}
        this.saveHistory(entry);
    },

    async getHistory() {
        return this.getJSON(this.KEYS.history, []);
    },

    async clearHistory() {
        delete this._memCache[this.KEYS.history];
        await this._idbDelete(this.KEYS.history);
        localStorage.removeItem(this.KEYS.history);
        localStorage.removeItem(this.KEYS.history + '__idb');
        TrvzstLogger.log('Historial borrado');
    },

    async getPlaylists() { return this.getJSON(this.KEYS.playlists, {}); },
    async savePlaylist(name, ids) { const p = await this.getPlaylists(); p[name] = ids; await this.setJSON(this.KEYS.playlists, p); },
    async deletePlaylist(name) { const p = await this.getPlaylists(); delete p[name]; await this.setJSON(this.KEYS.playlists, p); },
    async addToPlaylist(name, id) {
        const p = await this.getPlaylists();
        if (!p[name]) p[name] = [];
        if (!p[name].includes(id)) p[name].push(id);
        await this.setJSON(this.KEYS.playlists, p);
    },
    async removeFromPlaylist(name, id) {
        const p = await this.getPlaylists();
        if (p[name]) p[name] = p[name].filter(v => v !== id);
        await this.setJSON(this.KEYS.playlists, p);
    },

    async clearAll() {
        // [SYNC 5.1] keep ahora usa las claves nuevas 'sz_*'. Se conserva también
        // 'sz_tutorial_seen' junto a 'sz_tutorial_seen' en el set de "conservar"
        // porque rv_base/index.html (fuera del alcance de esta tarea) todavía
        // escribe la clave con el nombre antiguo — así clearAll() no la borra
        // por accidente y el tutorial no reaparece tras una limpieza de datos.
        const keep = new Set(['loggedInUser', 'userLoggedIn', 'sz_tutorial_seen', 'sz_accent', 'sz_debug', 'sz_user_id', 'sz_pitch_follow_speed']);
        const toRemove = [];
        for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i);
            if (k && (k.startsWith('sz_') || k.startsWith('Trvszt_')) && !keep.has(k))
                toRemove.push(k);
        }
        toRemove.forEach(k => localStorage.removeItem(k));

        // Fix 9.2: limpiar IDB con manejo de errores individual y verificación de éxito
        const idbResults = await Promise.allSettled([
            this._idbDelete(this.KEYS.favorites),
            this._idbDelete(this.KEYS.progress),
            this._idbDelete(this.KEYS.bookmarks),
            this._idbDelete(this.KEYS.history),
            this._idbDelete(this.KEYS.playlists),
            // Limpiar QUEUE_STORE con reintentos
            (async () => {
                try {
                    const db = await this._openIDB();
                    await new Promise((res, rej) => {
                        const tx = db.transaction(this.QUEUE_STORE, 'readwrite');
                        tx.objectStore(this.QUEUE_STORE).clear();
                        tx.oncomplete = res;
                        tx.onerror   = () => rej(tx.error);
                        tx.onabort   = () => rej(new Error('Transaction aborted'));
                    });
                } catch (e) {
                    // Segundo intento: eliminar registro a registro
                    try {
                        const db = await this._openIDB();
                        const items = await new Promise(res => {
                            const req = db.transaction(this.QUEUE_STORE, 'readonly')
                                          .objectStore(this.QUEUE_STORE).getAll();
                            req.onsuccess = () => res(req.result || []);
                            req.onerror   = () => res([]);
                        });
                        for (const item of items) {
                            const tx = db.transaction(this.QUEUE_STORE, 'readwrite');
                            tx.objectStore(this.QUEUE_STORE).delete(item.id);
                            await new Promise(r => { tx.oncomplete = r; tx.onerror = r; });
                        }
                    } catch { /* silencioso */ }
                }
            })()
        ]);

        const failed = idbResults.filter(r => r.status === 'rejected').length;
        if (failed) TrvzstLogger.warn(`clearAll: ${failed} operaciones IDB fallaron`);

        this._memCache = {};
        this._offlineQueue = [];
        TrvzstLogger.log(`Limpieza: ${toRemove.length} claves localStorage, ${idbResults.length - failed} IDB OK`);
    }
};

// Exportar PlayerStorage globalmente
window.PlayerStorage = PlayerStorage;

PlayerStorage.init();
console.log('✅ PlayerStorage v3.1 (claves unificadas sz_*)');