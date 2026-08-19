/**
 * 🎬 TRVZST CINE NOCTURNO - Características Avanzadas
 * Sistema modular para activar las mejoras cinematográficas
 * @version 1.0.0
 */

// ============================================
// 🎭 1. THEATER INTRO - Cortinilla de Sala
// ============================================
const TheaterIntro = {
    shown: false,
    
    init() {
        // Solo mostrar una vez por sesión
        try {
            if (sessionStorage.getItem('theater_intro_shown')) {
                return;
            }
        } catch (e) { /* storage bloqueado: mostrar la intro de todas formas */ }
        
        this.show();
        try { sessionStorage.setItem('theater_intro_shown', 'true'); } catch (e) {}
    },
    
    show() {
        const intro = document.createElement('div');
        intro.className = 'theater-intro';
        intro.innerHTML = `
            <div class="theater-curtain"></div>
            <div class="theater-intro-logo">TRVZST</div>
            <div class="theater-intro-subtitle">Cinema Experience</div>
        `;
        
        document.body.appendChild(intro);
        
        // Remover después de la animación
        setTimeout(() => {
            intro.remove();
        }, 3500);
    }
};

// ============================================
// 🎨 2. MOOD LIGHTING - Ambiente Dinámico
// ============================================
const MoodLighting = {
    enabled: false,
    video: null,
    canvas: null,
    ctx: null,
    interval: null,
    
    init(videoElement) {
        this.video = videoElement;
        this.canvas = document.createElement('canvas');
        this.ctx = this.canvas.getContext('2d');
        this.canvas.width = 160;
        this.canvas.height = 90;
        
        this.setupMoodSelector();
        
        // NUEVO: Escuchar cambios de video
        this.setupVideoChangeListener();
    },
    
    setupVideoChangeListener() {
        // Actualizar referencia al video cuando cambie
        if (window.TrvzstEvents) {
            TrvzstEvents.on('video:change', () => {
                const newVideo = document.querySelector('#trvzst-video');
                if (newVideo && newVideo !== this.video) {
                    this.video = newVideo;
                    // Reiniciar mood lighting si estaba activo
                    if (this.enabled) {
                        this.stopAutoMood();
                        this.startAutoMood();
                    }
                    console.log('🎨 MoodLighting actualizado con nuevo video');
                }
            });
        }
    },
    
    setupMoodSelector() {
        const playerContainer = document.querySelector('.player-container');
        if (!playerContainer) return;
        
        const selector = document.createElement('div');
        selector.className = 'mood-selector';
        selector.innerHTML = `
            <button class="mood-btn auto active" data-mood="auto" title="Auto">
                <span style="font-size: 10px;">🌈</span>
            </button>
            <button class="mood-btn warm" data-mood="warm" title="Cálido">
                <span style="font-size: 10px;">🔥</span>
            </button>
            <button class="mood-btn cool" data-mood="cool" title="Frío">
                <span style="font-size: 10px;">❄️</span>
            </button>
            <button class="mood-btn action" data-mood="action" title="Acción">
                <span style="font-size: 10px;">💥</span>
            </button>
            <button class="mood-btn calm" data-mood="calm" title="Calma">
                <span style="font-size: 10px;">🌿</span>
            </button>
        `;
        
        playerContainer.appendChild(selector);
        
        // Event listeners
        selector.querySelectorAll('.mood-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                selector.querySelectorAll('.mood-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                this.setMood(btn.dataset.mood);
            });
        });
    },
    
    setMood(mood) {
        const playerContainer = document.querySelector('.player-container');
        
        if (mood === 'auto') {
            this.startAutoMood();
        } else {
            this.stopAutoMood();
            const colors = {
                warm: '#ff6b35',
                cool: '#4a90e2',
                action: '#ef4444',
                calm: '#10b981'
            };
            this.applyMood(colors[mood]);
        }
    },
    
    startAutoMood() {
        this.enabled = true;
        this.interval = setInterval(() => {
            if (this.video && !this.video.paused) {
                const color = this.extractDominantColor();
                this.applyMood(color);
            }
        }, 2000);
    },
    
    stopAutoMood() {
        this.enabled = false;
        if (this.interval) {
            clearInterval(this.interval);
        }
    },

    destroy() {
        this.stopAutoMood();
        document.querySelectorAll('.mood-selector').forEach(el => el.remove());
        this.video = null;
    },
    
    extractDominantColor() {
        if (!this.video || this.video.paused) return '#d7a75a';
        
        try {
            this.ctx.drawImage(this.video, 0, 0, this.canvas.width, this.canvas.height);
            const imageData = this.ctx.getImageData(0, 0, this.canvas.width, this.canvas.height);
            const data = imageData.data;
            
            let r = 0, g = 0, b = 0, count = 0;
            
            // Samplear cada 4 píxeles para performance
            for (let i = 0; i < data.length; i += 16) {
                r += data[i];
                g += data[i + 1];
                b += data[i + 2];
                count++;
            }
            
            r = Math.floor(r / count);
            g = Math.floor(g / count);
            b = Math.floor(b / count);
            
            return `rgb(${r}, ${g}, ${b})`;
        } catch (e) {
            return '#d7a75a'; // Fallback al acento por defecto
        }
    },
    
    applyMood(color) {
        const playerContainer = document.querySelector('.player-container');
        if (!playerContainer) return;
        playerContainer.style.setProperty('--mood-color', color);
        playerContainer.style.setProperty('--mood-opacity', '1');
        playerContainer.classList.add('mood-active');
    }
};

// ============================================
// 💾 3. SNAPSHOT RESUME - Recuperación con Fotograma
// ============================================
const SnapshotResume = {
    video: null,
    _lastFrameSave: 0,
    
    init(videoElement) {
        this.video = videoElement;
        this.checkForSnapshot();
        this.setupAutoSave();
    },
    
    currentVideoId() {
        if (window.CURRENT_VIDEO && window.CURRENT_VIDEO.id) return window.CURRENT_VIDEO.id;
        if (typeof CURRENT_VIDEO !== 'undefined' && CURRENT_VIDEO.id) return CURRENT_VIDEO.id;
        return null;
    },
    
    checkForSnapshot() {
        let savedTime, savedFrame, savedId;
        try {
            savedTime = localStorage.getItem('video_resume_time');
            savedFrame = localStorage.getItem('video_resume_frame');
            savedId = localStorage.getItem('video_resume_video_id');
        } catch (e) { return; }
        
        // No ofrecer reanudar si el snapshot pertenece a otro video
        const currentId = this.currentVideoId();
        if (currentId && savedId && savedId !== currentId) return;
        
        if (savedTime && savedFrame && parseFloat(savedTime) > 5) {
            this.showResumeOverlay(savedTime, savedFrame);
        }
    },
    
    showResumeOverlay(time, frameDataUrl) {
        const playerContainer = document.querySelector('.player-container');
        if (!playerContainer) return;
        
        const overlay = document.createElement('div');
        overlay.className = 'snapshot-resume active';
        overlay.style.backgroundImage = `url(${frameDataUrl})`;
        
        const minutes = Math.floor(time / 60);
        const seconds = Math.floor(time % 60);
        const timeStr = `${minutes}:${seconds.toString().padStart(2, '0')}`;
        
        overlay.innerHTML = `
            <div class="snapshot-content">
                <h2 class="snapshot-title">Continuar donde lo dejaste</h2>
                <div class="snapshot-time">${timeStr}</div>
                <button class="snapshot-resume-btn" id="snapshotResumeBtn">
                    <span class="material-icons-round">play_arrow</span>
                </button>
                <button class="snapshot-dismiss" id="snapshotDismiss">Empezar desde el inicio</button>
            </div>
        `;
        
        playerContainer.appendChild(overlay);
        
        // Event listeners
        document.getElementById('snapshotResumeBtn').addEventListener('click', () => {
            this.video.currentTime = parseFloat(time);
            this.video.play().catch(() => {}); // [FIX] pause() concurrente aborta play() → no dejar rechazo sin manejar
            overlay.classList.remove('active');
            setTimeout(() => overlay.remove(), 500);
        });
        
        document.getElementById('snapshotDismiss').addEventListener('click', () => {
            this.clearSnapshot();
            overlay.classList.remove('active');
            setTimeout(() => overlay.remove(), 500);
        });
    },
    
    setupAutoSave() {
        // Guardar cada 5 segundos
        setInterval(() => {
            if (this.video && !this.video.paused && this.video.currentTime > 5) {
                this.saveSnapshot();
            }
        }, 5000);
        
        // Guardar al cerrar la página
        window.addEventListener('beforeunload', () => {
            if (this.video && this.video.currentTime > 5) {
                this.saveSnapshot(true);
            }
        });
    },
    
    saveSnapshot(forceFrame = false) {
        try {
            const now = Date.now();
            // El fotograma es caro: capturarlo como mucho cada 15s;
            // el tiempo de reanudación se guarda siempre (barato).
            if (forceFrame || now - this._lastFrameSave >= 15000) {
                this._lastFrameSave = now;
                const canvas = document.createElement('canvas');
                canvas.width = 320;
                canvas.height = 180;
                const ctx = canvas.getContext('2d');
                ctx.drawImage(this.video, 0, 0, canvas.width, canvas.height);
                localStorage.setItem('video_resume_frame', canvas.toDataURL('image/jpeg', 0.5));
            }
            localStorage.setItem('video_resume_time', this.video.currentTime.toString());
            const id = this.currentVideoId();
            if (id) localStorage.setItem('video_resume_video_id', id);
        } catch (e) {
            console.warn('No se pudo guardar el snapshot:', e);
        }
    },
    
    clearSnapshot() {
        try {
            localStorage.removeItem('video_resume_time');
            localStorage.removeItem('video_resume_frame');
            localStorage.removeItem('video_resume_video_id');
        } catch (e) {}
    }
};


// ============================================
// 📊 5. QUALITY INDICATOR - Indicador de Calidad
// ============================================
const QualityIndicator = {
    indicator: null,
    video: null,
    
    init(videoElement) {
        this.video = videoElement;
        this.createIndicator();
        this.startMonitoring();
    },
    
    createIndicator() {
        const playerContainer = document.querySelector('.player-container');
        if (!playerContainer) return;
        
        this.indicator = document.createElement('div');
        this.indicator.className = 'quality-indicator';
        this.indicator.innerHTML = `
            <span class="quality-dot"></span>
            <span class="quality-text">HD</span>
        `;
        
        playerContainer.appendChild(this.indicator);
    },
    
    startMonitoring() {
        this.video.addEventListener('waiting', () => {
            this.show('buffering', 'Buffering...');
        });
        
        this.video.addEventListener('playing', () => {
            this.updateQuality();
        });
        
        this.video.addEventListener('canplay', () => {
            this.updateQuality();
        });
    },
    
    updateQuality() {
        const height = this.video.videoHeight;
        const width = this.video.videoWidth;
        
        // Soporte completo de resoluciones modernas
        if (height >= 4320 || width >= 7680) {
            this.show('uhd', '8K');
        } else if (height >= 2160 || width >= 3840) {
            this.show('uhd', '4K');
        } else if (height >= 1440 || width >= 2560) {
            this.show('qhd', '2K');
        } else if (height >= 1080) {
            this.show('hd', 'Full HD');
        } else if (height >= 720) {
            this.show('hd', 'HD');
        } else {
            this.show('sd', 'SD');
        }
    },
    
    show(type, text) {
        if (!this.indicator) return;
        this.indicator.className = `quality-indicator ${type} visible`;
        this.indicator.querySelector('.quality-text').textContent = text;
        
        // Auto-ocultar después de 3 segundos (excepto buffering)
        if (type !== 'buffering') {
            setTimeout(() => {
                this.indicator.classList.remove('visible');
            }, 3000);
        }
    }
};

// ============================================
// 🚀 INICIALIZACIÓN AUTOMÁTICA
// ============================================
document.addEventListener('DOMContentLoaded', () => {
    const video = document.getElementById('trvzst-video');
    
    if (video) {
        // Inicializar características
        TheaterIntro.init();
        MoodLighting.init(video);
        SnapshotResume.init(video);
        // [Ronda 6] Gestos tactiles: los gestiona PlayerControls._initTouchGestures (modulo duplicado eliminado)
        QualityIndicator.init(video);
        
        console.log('🎬 Cine Nocturno activado');
    }
});

// Exportar para uso global
window.CineNocturno = {
    TheaterIntro,
    MoodLighting,
    SnapshotResume,
    QualityIndicator
};
