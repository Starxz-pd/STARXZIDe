/**
 * Trvzst Player — Supabase Bridge v2.0 (Watch Party real)
 */
const PlayerSupabase = {
  _client: null,
  _connected: false,
  _realtimeChannel: null,
  _sessionId: null,
  _realtimeInterval: null,
  _offlineQueue: [],
  _syncing: false,
  _participants: {},

  init() {
    if (typeof getSupabase === 'function') {
      this._client = getSupabase();
    }
    if (this._client) {
      this._connected = true;
      TrvzstLogger.log('Supabase bridge conectado');
    }
  },

  getClient() { return this._client; },
  isAvailable() { return this._connected && !!this._client; },

  _isValidUser() {
    // [FIX E3] loggedInUser guarda el nombre de usuario (string), no un UUID.
    // La validación anterior con uuidRegex hacía que _isValidUser() devolviera
    // siempre false para cualquier usuario real, bloqueando Watch Party y sync.
    const isLoggedIn = localStorage.getItem('userLoggedIn') === 'true' ||
                       document.cookie.includes('userLoggedIn=true');
    if (!isLoggedIn) return false;
    const user = localStorage.getItem('loggedInUser');
    // Solo verificar que sea un string no vacío y que no sea el usuario invitado por defecto
    return !!(user && typeof user === 'string' && user.trim().length >= 2 && user !== 'Invitado');
  },

  async syncProgressFromCloud() {
    if (!this.isAvailable() || !this._isValidUser()) return;
    // [FIX Supabase 400] Usar sz_user_id (UUID real de Supabase) para los
    // queries. loggedInUser guarda el nombre visible (ej. "Starxzt.pd") que
    // no es un UUID válido y causa error 400 en columnas de tipo UUID.
    const user = localStorage.getItem('sz_user_id') || localStorage.getItem('loggedInUser');
    if (!user) return;
    try {
      const { data, error } = await this._client
        .from('video_progress')
        .select('*')
        .eq('user_id', user);
      if (error) throw error;
      if (data?.length) {
        const map = {};
        data.forEach(p => {
          map[p.video_id] = {
            currentTime: p.current_time,
            duration: p.duration,
            percentage: (p.current_time / p.duration) * 100,
            timestamp: new Date(p.updated_at).getTime()
          };
        });
        await PlayerStorage.setJSON(PlayerStorage.KEYS.progress, map);
      }
    } catch (e) {
      TrvzstLogger.warn('Cloud sync progress:', e);
    }
  },

  async syncFavoritesFromCloud() {
    if (!this.isAvailable() || !this._isValidUser()) return;
    // [FIX Supabase 400] Usar UUID real para queries
    const user = localStorage.getItem('sz_user_id') || localStorage.getItem('loggedInUser');
    if (!user) return;
    try {
      const { data, error } = await this._client
        .from('favorites')
        .select('*')
        .eq('user_id', user);
      if (error) throw error;
      if (data?.length) {
        await PlayerStorage.setJSON(PlayerStorage.KEYS.favorites,
          data.map(f => ({ id: f.video_id, ...f })));
      }
    } catch (e) {
      TrvzstLogger.warn('Cloud sync favorites:', e);
    }
  },

  startRealtime(videoId) {
    // Watch Party desactivado para optimización de rendimiento
    return;
    /*
    if (!this.isAvailable() || !this._isValidUser()) return;
    // [FIX Supabase 400] Usar UUID para queries cuando esté disponible
    const user = localStorage.getItem('sz_user_id') || localStorage.getItem('loggedInUser');
    if (!user) return;
    // [FIX 63] Los nombres de canal de Realtime están limitados a 63 caracteres.
    // Antes se concatenaba user (hasta 36 chars de UUID) + videoId (64 chars),
    // superando el límite y causando fallos de conexión. Ahora: componentes
    // truncados + hash determinista (mismo usuario+video → mismo canal).
    const hashStr = (s) => {
      let h = 0;
      for (let i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0;
      return (h >>> 0).toString(36);
    };
    const clean = (s, n) => String(s).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, n);
    const channelName = `player_${clean(user, 14)}_${clean(videoId, 22)}_${hashStr(user + '|' + videoId)}`;
    if (this._realtimeChannel?.topic === channelName) {
      TrvzstLogger.log('Realtime: ya conectado al canal', channelName);
      return;
    }
    this.stopRealtime();
    this._realtimeChannel = this._client.channel(channelName);
    this._realtimeChannel
      .on('broadcast', { event: 'position' }, ({ payload }) => {
        if (payload.sessionId === this._sessionId) return;
        this._participants[payload.sessionId] = Date.now();
        const now = Date.now();
        Object.keys(this._participants).forEach(sid => {
          if (now - this._participants[sid] > 30000) delete this._participants[sid];
        });
        const count = Object.keys(this._participants).length;
        const latencyMs = (payload.ts && typeof payload.ts === 'number') ? Math.max(0, now - payload.ts) : null;
        const latStr = latencyMs !== null ? ` · ${latencyMs}ms` : '';
        const wpEl = document.querySelector('#wpParticipants');
        if (wpEl) {
          wpEl.textContent = count === 0
            ? 'Sin participantes'
            : `${count} participante${count !== 1 ? 's' : ''} conectado${count !== 1 ? 's' : ''}${latStr}`;
          wpEl.classList.toggle('active', count > 0);
        }
        const wpBtn = document.querySelector('#watchPartyBtn');
        if (wpBtn) {
          let badge = wpBtn.querySelector('.wp-badge');
          if (!badge) { badge = document.createElement('span'); badge.className = 'wp-badge'; wpBtn.appendChild(badge); }
          badge.textContent = count;
          badge.style.display = count > 0 ? '' : 'none';
        }
        
        // Calcular tiempo ajustado por latencia
        const remoteTime = payload.currentTime || 0;
        const targetTime = latencyMs !== null ? remoteTime + (latencyMs / 1000) : remoteTime;
        const currentTime = PlayerState.video?.currentTime || 0;
        const diff = Math.abs(targetTime - currentTime);
        
        if (diff > 5) {
          window.showTrvzstNotify?.(`📡 Otro dispositivo en ${window.PlayerControls?.fmt?.(targetTime) || '?'}`, 'info');
          this._offerRemoteSync(targetTime);
        }
      })
      .on('broadcast', { event: 'control' }, ({ payload }) => {
        if (payload.sessionId === this._sessionId) return;
        const v = PlayerState.video;
        if (!v) return;
        if (payload.action === 'pause' && !v.paused) {
          v.pause();
          window.showTrvzstNotify?.('⏸ Pausado por el host', 'info');
        } else if (payload.action === 'play' && v.paused) {
          v.play().catch(() => {});
          window.showTrvzstNotify?.('▶ Reproducido por el host', 'info');
        } else if (payload.action === 'seek' && typeof payload.time === 'number') {
          const diff = Math.abs(v.currentTime - payload.time);
          if (diff > 2) {
            PlayerState.seek?.(payload.time);
            window.showTrvzstNotify?.(`⏩ Salto a ${window.PlayerControls?.fmt?.(payload.time) || '?'}`, 'info');
          }
        }
      })
      .subscribe(status => TrvzstLogger.log('Realtime status:', status));
    this._sessionId = Math.random().toString(36).slice(2);
    this._realtimeInterval = setInterval(() => {
      if (!PlayerState.video?.currentTime || PlayerState.video.paused) return;
      const now = Date.now();
      this._realtimeChannel.send({
        type: 'broadcast',
        event: 'position',
        payload: {
          sessionId: this._sessionId,
          currentTime: PlayerState.video.currentTime,
          videoId: videoId,
          ts: now
        }
      }).catch(() => {});
    }, 1500); /* Fix crítico: reducido de 5s a 1.5s para mejor sincronización en Watch Party */
    const vEl = PlayerState.video;
    if (vEl) {
      this._wpPlayListener = () => { if (!window.BufferMode?.active) this.broadcastControl('play'); };
      this._wpPauseListener = () => { if (!window.BufferMode?.active) this.broadcastControl('pause'); };
      this._wpSeekedListener = () => {
        if (window.BufferMode?.active) return;
        const v = PlayerState.video;
        if (!v?.duration || isNaN(v.duration)) return;
        this.broadcastControl('seek', v.currentTime);
      };
      vEl.addEventListener('play', this._wpPlayListener);
      vEl.addEventListener('pause', this._wpPauseListener);
      vEl.addEventListener('seeked', this._wpSeekedListener);
    }
    TrvzstLogger.log(`Realtime iniciado: ${channelName}`);
    document.querySelector('#watchPartyBtn')?.classList.add('wp-active');
    */
  },

  stopRealtime() {
    // Watch Party desactivado para optimización de rendimiento
    clearInterval(this._realtimeInterval);
    this._realtimeInterval = null;
    this._realtimeChannel?.unsubscribe?.();
    this._realtimeChannel = null;
    this._participants = {};
    document.querySelector('#watchPartyBtn .wp-badge')?.remove();
    document.querySelector('#watchPartyBtn')?.classList.remove('wp-active');
    const wpEl = document.querySelector('#wpParticipants');
    if (wpEl) { wpEl.textContent = 'Sin participantes'; wpEl.classList.remove('active'); }
    const vEl = PlayerState.video;
    if (vEl) {
      if (this._wpPlayListener)   { vEl.removeEventListener('play', this._wpPlayListener); this._wpPlayListener = null; }
      if (this._wpPauseListener)  { vEl.removeEventListener('pause', this._wpPauseListener); this._wpPauseListener = null; }
      if (this._wpSeekedListener) { vEl.removeEventListener('seeked', this._wpSeekedListener); this._wpSeekedListener = null; }
    }
  },

  broadcastControl(action, time) {
    // Watch Party desactivado para optimización de rendimiento
    return;
    /*
    if (!this._realtimeChannel || !this._sessionId) return;
    this._realtimeChannel.send({
      type: 'broadcast', event: 'control',
      payload: { sessionId: this._sessionId, action, time, ts: Date.now() }
    }).catch(() => {});
    */
  },

  pushToQueue(action) {
    if (!this.isAvailable() || !this._isValidUser()) {
      this._offlineQueue.push(action);
      return;
    }
    try { this._processQueueItem(action); } catch { this._offlineQueue.push(action); }
  },

  _flushQueueLock: null,
  flushQueue() {
    if (!navigator.onLine || !this.isAvailable() || !this._isValidUser()) return Promise.resolve();
    if (this._flushQueueLock) return this._flushQueueLock;
    this._flushQueueLock = this._doFlushQueue().finally(() => { this._flushQueueLock = null; });
    return this._flushQueueLock;
  },

  async _doFlushQueue() {
    if (this._syncing) return;
    this._syncing = true;
    try {
      while (this._offlineQueue.length) {
        await this._processQueueItem(this._offlineQueue.shift());
      }
    } catch (e) { TrvzstLogger.warn('flushQueue error:', e); }
    this._syncing = false;
  },

  async _processQueueItem(item) {
    // [FIX Supabase 400] Usar sz_user_id (UUID) para queries de Supabase.
    // loggedInUser guarda el nombre visible que no es UUID y causa error 400.
    const user = localStorage.getItem('sz_user_id') || localStorage.getItem('loggedInUser');
    if (!user || !this._isValidUser()) return;
    switch (item.action) {
      case 'save_progress':
        // [FIX E1] El reproductor solo escribía en video_progress (posición exacta).
        // app.js escribe el historial de "visto" en watch_history.
        // Al guardar progreso, también actualizamos watch_history para que
        // la plataforma vea el video en el historial del usuario aunque haya
        // abierto el reproductor directamente (sin iframe/postMessage).
        await this._client.from('video_progress').upsert({
          user_id: user, video_id: item.videoId,
          current_time: item.currentTime, duration: item.duration,
          updated_at: new Date().toISOString()
        });
        // Solo escribir en watch_history si hay progreso real (evitar
        // entradas con 0s que ensucian el historial de la plataforma)
        if (item.currentTime > 5 || (item.duration > 0 && (item.currentTime / item.duration) > 0.02)) {
          const progress = item.duration > 0 ? Math.round((item.currentTime / item.duration) * 100) : 0;
          await this._client.from('watch_history').upsert({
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
        await this._client.from('favorites').upsert({
          user_id: user, video_id: item.videoId, video_title: item.title
        });
        break;
      case 'remove_favorite':
        await this._client.from('favorites').delete()
          .eq('user_id', user).eq('video_id', item.videoId);
        break;
    }
  },

  _offerRemoteSync(remoteTime) {
    // Watch Party desactivado para optimización de rendimiento
    return;
    /*
    const fmt = window.PlayerControls?.fmt?.(remoteTime) || Math.floor(remoteTime) + 's';
    const toast = document.createElement('div');
    toast.className = 'resume-toast';
    toast.innerHTML = `
      <span>📡 Otro dispositivo está en <strong>${fmt}</strong></span>
      <div class="resume-actions">
        <button class="resume-btn resume-yes">Sincronizar</button>
        <button class="resume-btn resume-no">Ignorar</button>
      </div>`;
    // Fix 8.3: añadir al playerContainer para ser visible en fullscreen
    const container = window.PlayerState?.player || document.body;
    container.appendChild(toast);
    setTimeout(() => toast.classList.add('show'), 50);
    const hide = () => { toast.classList.remove('show'); setTimeout(() => toast.remove(), 400); };
    toast.querySelector('.resume-yes').addEventListener('click', () => {
      PlayerState.seek(remoteTime); hide();
      window.showTrvzstNotify?.(`📡 Sincronizado en ${fmt}`, 'success');
    });
    toast.querySelector('.resume-no').addEventListener('click', hide);
    setTimeout(hide, 8000);
    */
  },

  generateRoomCode() {
    return Math.random().toString(36).slice(2, 8).toUpperCase();
  },

  showWatchPartyModal() {
    // Watch Party desactivado para optimización de rendimiento
    window.showTrvzstNotify?.('Watch Party desactivado por optimización de rendimiento', 'info');
    return;
    /*
    // Solo usuarios registrados
    if (!this._isValidUser()) {
      window.showTrvzstNotify?.('⚠️ Debes iniciar sesión para usar Watch Party', 'error');
      return;
    }
    const existing = document.querySelector('#watchPartyModal');
    if (existing) {
      const isConnected = !!this._realtimeChannel;
      existing.querySelector('#wpStartBtn').style.display = isConnected ? 'none' : '';
      existing.querySelector('#wpLeaveBtn').style.display = isConnected ? '' : 'none';
      if (!isConnected) {
        existing.querySelector('#wpRoomCode').textContent = '------';
        existing.querySelector('#wpParticipants').textContent = 'Sin participantes';
      }
      existing.hidden = false;
      return;
    }
    const modal = document.createElement('div');
    modal.id = 'watchPartyModal';
    modal.className = 'modal';
    modal.setAttribute('role','dialog'); modal.setAttribute('aria-modal','true');
    modal.setAttribute('aria-labelledby','wpModalTitle');
    modal.innerHTML = `
<div class="modal-backdrop"></div>
<div class="modal-panel" style="max-width:380px">
  <div class="modal-header">
    <h3 id="wpModalTitle"><span class="material-icons">groups</span> Watch Party</h3>
    <button class="modal-close" id="wpClose" aria-label="Cerrar"><span class="material-icons">close</span></button>
  </div>
  <div style="padding:1.25rem;display:flex;flex-direction:column;gap:1rem">
    <p style="font-size:.82rem;color:var(--text-dim);line-height:1.5;margin:0">
      Mira el video sincronizado. Comparte el código para que otros se unan.
    </p>
    <div>
      <div style="font-size:.78rem;color:var(--text-dim);margin-bottom:.4rem">Código de sala</div>
      <div style="display:flex;align-items:center;gap:.6rem">
        <div id="wpRoomCode" style="flex:1;font-size:1.6rem;font-weight:800;letter-spacing:.3em;text-align:center;padding:.6rem;background:var(--surface);border:1px solid var(--border);border-radius:var(--radius-md);color:var(--accent)">------</div>
        <button id="wpCopyCode" class="chip-btn" title="Copiar"><span class="material-icons" style="font-size:1rem">content_copy</span></button>
      </div>
      <div id="wpParticipants" style="margin-top:.5rem;font-size:.72rem;color:var(--text-dim)">Sin participantes</div>
    </div>
    <div style="border-top:1px solid var(--border);padding-top:.75rem">
      <div style="font-size:.78rem;color:var(--text-dim);margin-bottom:.4rem">Contraseña de sala (opcional)</div>
      <input id="wpPassword" type="password" placeholder="Sin contraseña"
        style="width:100%;background:var(--surface);color:var(--text);border:1px solid var(--border);border-radius:var(--radius-sm);padding:7px 10px;font-size:.82rem;font-family:var(--font);margin-bottom:.75rem;box-sizing:border-box">
    </div>
    <div style="border-top:1px solid var(--border);padding-top:.75rem">
      <div style="font-size:.78rem;color:var(--text-dim);margin-bottom:.4rem">Unirte a sala existente</div>
      <div style="display:flex;gap:.5rem">
        <input id="wpJoinCode" type="text" maxlength="6" placeholder="ABC123"
          style="flex:1;text-transform:uppercase;letter-spacing:.2em;font-size:1rem;font-weight:700;text-align:center;background:var(--surface);color:var(--text);border:1px solid var(--border);border-radius:var(--radius-sm);padding:8px;font-family:var(--font)">
        <button id="wpJoinBtn" class="chip-btn">Unirse</button>
      </div>
    </div>
    <div style="display:flex;gap:.5rem">
      <button id="wpStartBtn" class="chip-btn" style="flex:1;justify-content:center;gap:.3rem">
        <span class="material-icons" style="font-size:1rem">play_circle</span> Crear sala
      </button>
      <button id="wpLeaveBtn" class="chip-btn" style="color:#f87171;border-color:#f87171;display:none">
        <span class="material-icons" style="font-size:1rem">logout</span> Salir
      </button>
    </div>
  </div>
</div>`;
    document.body.appendChild(modal);
    const close = () => { modal.hidden = true; };
    modal.querySelector('#wpClose').addEventListener('click', close);
    modal.querySelector('.modal-backdrop').addEventListener('click', close);
    modal.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
    modal.querySelector('#wpStartBtn').addEventListener('click', async () => {
      const code = this.generateRoomCode();
      modal.querySelector('#wpRoomCode').textContent = code;
      const safeTitle = (CURRENT_VIDEO.title || 'video').replace(/[^a-zA-Z0-9]/g, '_').slice(0, 20);
      const pwd = modal.querySelector('#wpPassword')?.value.trim() || '';
      // Fix 8.1: listener async para que el await del hash funcione correctamente
      let pwdHash = '';
      if (pwd) {
          try {
              const msgBuf = new TextEncoder().encode(pwd);
              const hashBuf = await crypto.subtle.digest('SHA-256', msgBuf);
              pwdHash = Array.from(new Uint8Array(hashBuf)).map(b => b.toString(16).padStart(2,'0')).join('').slice(0, 12);
          } catch { pwdHash = btoa(pwd).slice(0, 8); }
      }
      // Watch Party desactivado para optimización de rendimiento
      // this.startRealtime(`${safeTitle}_${code}${pwdHash ? '_' + pwdHash : ''}`);
      if (pwdHash) modal.querySelector('#wpRoomCode').title = 'Contraseña activada';
      modal.querySelector('#wpStartBtn').style.display = 'none';
      modal.querySelector('#wpLeaveBtn').style.display = '';
      window.showTrvzstNotify?.(`🎬 Sala creada: ${code}${pwdHash ? ' 🔒' : ''}`, 'success');
    });
    modal.querySelector('#wpCopyCode').addEventListener('click', () => {
      const code = modal.querySelector('#wpRoomCode').textContent;
      if (code === '------') return;
      navigator.clipboard.writeText(`Únete a mi Watch Party: ${code}`)
        .then(() => window.showTrvzstNotify?.('✅ Código copiado', 'success'))
        .catch(() => window.showTrvzstNotify?.('No se pudo copiar', 'error'));
    });
    modal.querySelector('#wpJoinBtn').addEventListener('click', async () => {
      // Fix 8.1: listener async para que el await del hash funcione correctamente
      const code = (modal.querySelector('#wpJoinCode').value || '').trim().toUpperCase();
      if (code.length !== 6) { window.showTrvzstNotify?.('Código inválido — 6 caracteres', 'error'); return; }
      const safeTitle2 = (CURRENT_VIDEO.title || 'video').replace(/[^a-zA-Z0-9]/g, '_').slice(0, 20);
      const pwd2 = modal.querySelector('#wpPassword')?.value.trim() || '';
      let pwdHash2 = '';
      if (pwd2) {
          try {
              const msgBuf2 = new TextEncoder().encode(pwd2);
              const hashBuf2 = await crypto.subtle.digest('SHA-256', msgBuf2);
              pwdHash2 = Array.from(new Uint8Array(hashBuf2)).map(b => b.toString(16).padStart(2,'0')).join('').slice(0, 12);
          } catch { pwdHash2 = btoa(pwd2).slice(0, 8); }
      }
      // Watch Party desactivado para optimización de rendimiento
      // this.startRealtime(`${safeTitle2}_${code}${pwdHash2 ? '_' + pwdHash2 : ''}`);
      modal.querySelector('#wpRoomCode').textContent = code;
      modal.querySelector('#wpStartBtn').style.display = 'none';
      modal.querySelector('#wpLeaveBtn').style.display = '';
      window.showTrvzstNotify?.(`✅ Unido a sala ${code}`, 'success');
    });
    modal.querySelector('#wpLeaveBtn').addEventListener('click', () => {
      this.stopRealtime();
      modal.querySelector('#wpRoomCode').textContent = '------';
      modal.querySelector('#wpStartBtn').style.display = '';
      modal.querySelector('#wpLeaveBtn').style.display = 'none';
      modal.querySelector('#wpParticipants').textContent = 'Sin participantes';
      window.showTrvzstNotify?.('Sala abandonada', 'info');
    });
    modal.hidden = false;
    */
  }
};

PlayerSupabase.init();
console.log('✅ PlayerSupabase v2.0');
// [LOG 5.21] Log de módulo con formato estándar
console.log(`Exito; player-supabase.js; Motivo; PlayerSupabase inicializado; Hora; ${new Date().toLocaleTimeString()}`);
