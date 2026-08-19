/**
 * Speed & Pitch Sync — Sincronización de velocidad/tono con indicador
 * 
 * Asegura que:
 * - El indicador de velocidad se actualice correctamente
 * - Velocidad y tono estén sincronizados
 * - Las barras de audio funcionen correctamente
 */

(function() {
    'use strict';
    
    // [PERF] Caché de referencias DOM para el indicador de velocidad. Se guarda
    // undefined como "no encontrado aún" para que si el elemento aparece más
    // tarde en el DOM se vuelva a consultar (no se queda con un ref nulo).
    const _speedEls = {};
    const _speedEl = (sel) => {
        if (_speedEls[sel] === undefined) _speedEls[sel] = document.querySelector(sel);
        return _speedEls[sel];
    };
    // [PERF] El elemento de video es estático en index.html (persiste toda la
    // sesión) y querySelectorAll devuelve una NodeList VIVA, así que ambas
    // referencias se cachean de forma segura para los timers de sincronización.
    const _videoEl = () => document.getElementById('trvzst-video');
    let _speedControlsList = null;
    const _speedControls = () => {
        if (!_speedControlsList) _speedControlsList = document.querySelectorAll('[data-speed-control]');
        return _speedControlsList;
    };
    
    const SpeedPitchSync = {
        _initialized: false,
        _updateInterval: null,
        
        init() {
            if (this._initialized) return;
            this._initialized = true;
            
            // Setup sincronización
            this.setupSpeedSync();
            this.setupPitchSync();
            this.setupAudioBarsSync();
            
            // Actualización periódica
            this._updateInterval = setInterval(() => {
                this.syncAll();
            }, 500);
            
            console.log('✅ Speed & Pitch Sync inicializado');
        },
        
        setupSpeedSync() {
            // Observar cambios en la velocidad del video
            const video = document.querySelector('#trvzst-video');
            if (!video) return;
            
            // Listener de cambio de velocidad
            video.addEventListener('ratechange', () => {
                this.updateSpeedIndicator(video.playbackRate);
            });
            
            // También sincronizar cuando PlayerState cambie la velocidad
            // PREVENIR WRAPPING INFINITO con flag
            if (window.PlayerState && !window.PlayerState._speedSyncPatched) {
                window.PlayerState._speedSyncPatched = true;
                window.PlayerState._setSpeedPatched = true;
                
                const originalSetSpeed = window.PlayerState.setSpeed;
                if (originalSetSpeed && typeof originalSetSpeed === 'function') {
                    window.PlayerState.setSpeed = function(speed) {
                        const result = originalSetSpeed.call(this, speed);
                        // Forzar actualización del indicador
                        setTimeout(() => {
                            SpeedPitchSync.updateSpeedIndicator(speed);
                        }, 50);
                        return result;
                    };
                }
            }
            
            // Sync inicial
            this.updateSpeedIndicator(video.playbackRate);
        },
        
        updateSpeedIndicator(speed) {
            // Actualizar badge de velocidad
            const speedTag = _speedEl('#speedTag');
            if (speedTag) {
                if (speed === 1 || Math.abs(speed - 1) < 0.01) {
                    speedTag.hidden = true;
                } else {
                    speedTag.hidden = false;
                    if (speedTag.textContent !== `${speed.toFixed(2)}×`) speedTag.textContent = `${speed.toFixed(2)}×`;
                }
            }
            
            // Actualizar select de velocidad si existe
            const speedSelect = _speedEl('#speedSelect, .speed-select, #speed-select');
            if (speedSelect && Math.abs(speedSelect.value - speed) > 0.01) {
                speedSelect.value = speed;
            }
            
            // Actualizar todos los controles de velocidad (NodeList viva cacheada)
            _speedControls().forEach(control => {
                if (control.value != speed) {
                    control.value = speed;
                }
            });
            
            // Sincronizar con PlayerState
            if (window.PlayerState && Math.abs(window.PlayerState.speed - speed) > 0.01) {
                window.PlayerState.speed = speed;
            }
            
            // Actualizar indicador visual si existe
            const speedDisplay = _speedEl('#speedDisplay, [data-speed-display]');
            if (speedDisplay && speedDisplay.textContent !== `${speed.toFixed(2)}×`) {
                speedDisplay.textContent = `${speed.toFixed(2)}×`;
            }
        },
        
        setupPitchSync() {
            // Sincronizar pitch con PlayerState
            const syncPitch = () => {
                const pitch = window.PlayerState?.pitch || 1;
                
                // Actualizar indicador de pitch si existe
                const pitchDisplay = _speedEl('#pitchDisplay, [data-pitch-display]');
                if (pitchDisplay) {
                    if (pitch === 1) {
                        pitchDisplay.textContent = '';
                        pitchDisplay.hidden = true;
                    } else {
                        pitchDisplay.textContent = `♪ ${pitch.toFixed(2)}`;
                        pitchDisplay.hidden = false;
                    }
                }
            };
            
            // Observer de cambios en PlayerState
            // [PERF] La patched de setSpeed ya se hizo en setupSpeedSync() (con
            // guard _setSpeedPatched). Este segundo wrap era redundante y creaba
            // wrappers anidados — solo se aplica si el primero no llegó a correr.
            if (window.PlayerState && !window.PlayerState._setSpeedPatched) {
                const originalSetSpeed = window.PlayerState.setSpeed;
                if (originalSetSpeed) {
                    window.PlayerState.setSpeed = function(speed) {
                        originalSetSpeed.call(this, speed);
                        SpeedPitchSync.updateSpeedIndicator(speed);
                    };
                }
            }
            
            // Sync inicial
            syncPitch();
            
            // Actualizar periódicamente
            setInterval(syncPitch, 1000);
        },
        
        setupAudioBarsSync() {
            // Verificar que el visualizador esté funcionando
            const checkAudioBars = () => {
                // [PERF] Sin reproducción activa no hay nada que vigilar — salir
                // pronto ahorra el querySelector + Array.from de cada tick.
                const video = window.PlayerState?.video;
                if (!video || video.paused) return;
                
                const canvas = document.querySelector('#visualizerCanvas');
                const analyser = window.PlayerState?.visualizerAnalyser;
                
                if (canvas && analyser) {
                    // Verificar que el canvas esté recibiendo datos
                    const dataArray = window.PlayerState.visualizerDataArray;
                    if (dataArray) {
                        const hasData = Array.from(dataArray).some(v => v > 0);
                        if (!hasData) {
                            console.warn('⚠️ Audio bars sin datos, intentando reconectar...');
                            this.reconnectAudioContext();
                        }
                    }
                } else {
                    // Si no existe el analyser, intentar inicializarlo
                    this.initializeAudioAnalyser();
                }
            };
            
            setInterval(checkAudioBars, 3000);
            
            // También verificar cuando el video comience a reproducirse
            const video = document.querySelector('#trvzst-video');
            if (video) {
                video.addEventListener('play', () => {
                    setTimeout(() => checkAudioBars(), 500);
                });
            }
        },
        
        initializeAudioAnalyser() {
            try {
                if (window.PlayerState?._getOrCreateAudioContext) {
                    window.PlayerState._getOrCreateAudioContext();
                    console.log('🎵 Audio analyser inicializado');
                }
            } catch (e) {
                console.error('Error inicializando audio analyser:', e);
            }
        },
        
        reconnectAudioContext() {
            try {
                if (window.PlayerState?._getOrCreateAudioContext) {
                    window.PlayerState._getOrCreateAudioContext();
                    console.log('🔄 Audio context reconectado');
                }
            } catch (e) {
                console.error('Error reconectando audio context:', e);
            }
        },
        
        syncAll() {
            const video = _videoEl();
            if (!video) return;
            
            // [PERF] Si el video está pausado y PlayerState ya está sincronizado,
            // no hay nada que corregir (playbackRate no cambia solo con el video
            // pausado) — salir pronto ahorra el trabajo de updateSpeedIndicator.
            if (video.paused && window.PlayerState && window.PlayerState.speed === video.playbackRate) return;
            
            // Sincronizar velocidad
            this.updateSpeedIndicator(video.playbackRate);
            
            // Verificar que PlayerState esté sincronizado
            if (window.PlayerState) {
                if (window.PlayerState.speed !== video.playbackRate) {
                    console.warn(`⚠️ Desincronización detectada: PlayerState=${window.PlayerState.speed}, Video=${video.playbackRate}`);
                    window.PlayerState.speed = video.playbackRate;
                }
            }
        },
        
        destroy() {
            if (this._updateInterval) {
                clearInterval(this._updateInterval);
                this._updateInterval = null;
            }
            this._initialized = false;
        }
    };
    
    // Auto-inicializar
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => {
            setTimeout(() => SpeedPitchSync.init(), 300);
        });
    } else {
        setTimeout(() => SpeedPitchSync.init(), 300);
    }
    
    // Exponer API
    window.SpeedPitchSync = SpeedPitchSync;
    
})();

// ══════════════════════════════════════════════════════════════
// FIX: Barras de Audio — Reconexión automática
// ══════════════════════════════════════════════════════════════

(function() {
    'use strict';
    
    // Observer para detectar cuando el canvas se agrega al DOM
    const observer = new MutationObserver((mutations) => {
        mutations.forEach((mutation) => {
            mutation.addedNodes.forEach((node) => {
                if (node.id === 'visualizerCanvas' || node.classList?.contains('visualizer-canvas')) {
                    // Canvas agregado, verificar conexión
                    setTimeout(() => {
                        if (window.PlayerState?.visualizerAnalyser && window.PlayerState.video) {
                            console.log('🎵 Visualizador canvas detectado, verificando conexión...');
                            
                            // Verificar que el analyser esté conectado correctamente
                            const analyser = window.PlayerState.visualizerAnalyser;
                            if (analyser) {
                                const dataArray = new Uint8Array(analyser.frequencyBinCount);
                                analyser.getByteFrequencyData(dataArray);
                                
                                const hasData = Array.from(dataArray).some(v => v > 0);
                                if (!hasData && !window.PlayerState.video.paused) {
                                    console.warn('⚠️ Analyser sin datos, reconectando...');
                                    if (window.PlayerState._getOrCreateAudioContext) {
                                        window.PlayerState._getOrCreateAudioContext();
                                    }
                                }
                            }
                        }
                    }, 500);
                }
            });
        });
    });
    
    observer.observe(document.body, {
        childList: true,
        subtree: true
    });
    
    console.log('✅ Audio Bars Auto-fix activado');
    
})();
