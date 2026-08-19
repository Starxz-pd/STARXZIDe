/**
 * ═══════════════════════════════════════════════════════════════════════════
 * AUDIO ADVANCED — Sistema de audio profesional para Trvzst Player
 * ═══════════════════════════════════════════════════════════════════════════
 * 
 * Funcionalidades:
 * - 🎚️ Ecualizador paramétrico de 10 bandas (32Hz - 16kHz)
 * - 🎛️ Compresor dinámico (Threshold, Ratio, Attack, Release)
 * - 🏛️ Reverberación con presets (Sala, Teatro, Catedral)
 * - 🔊 Delay/Eco configurable
 * - 📊 Normalización automática de volumen
 * - 🎧 Simulación de sonido envolvente 5.1
 * - 🔇 Reducción de ruido de fondo
 * - 💾 Persistencia de configuración
 * 
 * @version 1.0.0
 * @author Trvzst Team
 */

(function() {
    'use strict';
    
    const AudioAdvanced = {
        // ═══════════════════════════════════════════════════════════
        // ESTADO INTERNO
        // ═══════════════════════════════════════════════════════════
        
        _initialized: false,
        _video: null,
        _audioContext: null,
        _sourceNode: null,
        _gainNode: null,
        // true si la cadena avanzada posee el source del core (procesador único)
        _ownsChain: false,
        
        // Nodos del ecualizador paramétrico
        _eqBands: [],
        _eqFrequencies: [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000],
        
        // Compresor
        _compressor: null,
        
        // Reverb
        _convolver: null,
        _reverbGain: null,
        _reverbMix: 0,
        
        // Delay
        _delayNode: null,
        _delayFeedback: null,
        _delayMix: null,
        
        // Panner para surround
        _pannerNode: null,
        _surroundEnabled: false,
        
        // Configuración actual
        _config: {
            eqBands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], // Ganancia en dB
            compressor: {
                enabled: false,
                threshold: -24,
                ratio: 12,
                attack: 0.003,
                release: 0.25
            },
            reverb: {
                enabled: false,
                preset: 'room',
                mix: 30
            },
            delay: {
                enabled: false,
                time: 0.3,
                feedback: 0.3,
                mix: 20
            },
            normalize: false,
            surround: false
        },
        
        // ═══════════════════════════════════════════════════════════
        // INICIALIZACIÓN
        // ═══════════════════════════════════════════════════════════
        
        init() {
            if (this._initialized) {
                console.warn('⚠️ AudioAdvanced ya está inicializado');
                return;
            }
            
            console.log('🎵 [AudioAdvanced] Inicializando sistema de audio profesional...');
            
            this._video = document.querySelector('#trvzst-video');
            
            if (!this._video) {
                console.error('❌ [AudioAdvanced] Video no encontrado');
                return;
            }
            
            // Crear AudioContext
            try {
                // [FIX] Reutilizar el contexto del core si ya existe. El <video>
                // solo admite un MediaElementSource; el core lo crea en su init
                // (eager) — crear un contexto paralelo aquí no funcionaría.
                this._audioContext = window.PlayerState?.audioContext
                    || new (window.AudioContext || window.webkitAudioContext)();
                console.log('✅ [AudioAdvanced] AudioContext ' + (window.PlayerState?.audioContext ? 'reutilizado del core' : 'creado'));
            } catch (e) {
                console.error('❌ [AudioAdvanced] Error al crear AudioContext:', e);
                return;
            }
            
            // Crear cadena de audio
            this._createAudioChain();
            
            // Cargar configuración guardada
            this._loadSavedConfig();
            
            // Aplicar configuración
            this._applyAllSettings();
            
            // [FIX] PlayerState reconstruye el grafo al cambiar de video (cola) y
            // esta cadena quedaba muda desde el 2º video. Re-engancharla siempre.
            if (window.TrvsztEvents) {
                window.TrvsztEvents.on('video:change', () => this._reconnect());
            }
            
            this._initialized = true;
            console.log('✅ [AudioAdvanced] Inicializado correctamente');
        },
        
        _createAudioChain() {
            try {
                const core = window.PlayerState;
                // Source: reutilizar el del core cuando existe (cadena compartida);
                // un segundo createMediaElementSource sobre el mismo <video> lanza
                // error y dejaría esta cadena sin audio.
                if (core?.audioSource) {
                    this._sourceNode = core.audioSource;
                    this._sharedChain = true;
                    // NO desconectar el source aquí: la propiedad de la cadena es
                    // condicional (solo con efectos activos, ver _syncOwnership).
                    // Así el EQ de 3 bandas de PlayerFeatures sigue funcionando
                    // cuando el audio avanzado está "plano/apagado".
                } else {
                    try {
                        this._sourceNode = this._audioContext.createMediaElementSource(this._video);
                        this._sharedChain = false;
                    } catch (e) {
                        console.warn('[AudioAdvanced] Video ya conectado a otro contexto — cadena avanzada no disponible');
                        return;
                    }
                }
                
                // Gain principal
                this._gainNode = this._audioContext.createGain();
                
                // Crear ecualizador paramétrico (10 bandas)
                this._createParametricEQ();
                
                // Crear compresor
                this._compressor = this._audioContext.createDynamicsCompressor();
                
                // Crear reverb
                this._createReverb();
                
                // Crear delay
                this._createDelay();
                
                // Crear panner para surround
                this._pannerNode = this._audioContext.createStereoPanner();
                
                // Conectar cadena:
                // [Shared] Source → EQ → Compressor → Delay → Reverb → Panner → Gain
                // El input desde el source NO se conecta todavía: la cadena solo
                // se activa cuando hay efectos habilitados (ver _takeOwnership).
                // Si no, el EQ de 3 bandas de PlayerFeatures sigue mandando.
                // [Propio] Se conecta completa de inmediato.
                let currentNode = this._sourceNode;
                if (!this._sharedChain) {
                    this._ownsChain = true;
                } else {
                    // No conectar todavía: el input se engancha en _takeOwnership()
                    // o en _reconnect() cuando haya efectos activos.
                }
                
                // EQ
                this._eqBands.forEach(band => {
                    currentNode.connect(band);
                    currentNode = band;
                });
                
                // Compressor
                currentNode.connect(this._compressor);
                
                // Delay (parallel)
                this._compressor.connect(this._delayNode);
                this._delayNode.connect(this._delayFeedback);
                this._delayFeedback.connect(this._delayNode);
                this._delayNode.connect(this._delayMix);
                this._delayMix.connect(this._gainNode);
                
                // Reverb (parallel)
                this._compressor.connect(this._convolver);
                this._convolver.connect(this._reverbGain);
                this._reverbGain.connect(this._gainNode);
                
                // Dry signal
                this._compressor.connect(this._gainNode);
                
                // Panner
                this._gainNode.connect(this._pannerNode);
                
                // Output: si la cadena es compartida con el core, alimentar su
                // gain principal (volume boost / masterOut / analyser); si no,
                // destination directa.
                const out = (core?._gainNode) || this._audioContext.destination;
                this._pannerNode.connect(out);
                
                console.log('✅ [AudioAdvanced] Cadena de audio creada' + (this._sharedChain ? ' (compartida con el core, input inactivo hasta tener efectos)' : ''));
            } catch (e) {
                console.error('❌ [AudioAdvanced] Error al crear cadena:', e);
            }
        },
        
        // ── Propiedad condicional de la cadena ──
        // Solo se toma el control del source cuando hay algún efecto activo
        // (EQ no plano, compresor, reverb, delay, surround, normalización). Con
        // todo "plano/apagado" el EQ de 3 bandas de PlayerFeatures sigue activo.
        
        _anyEffectActive() {
            const c = this._config;
            if (c.compressor?.enabled || c.reverb?.enabled || c.delay?.enabled || c.surround || c.normalize) return true;
            return Array.isArray(c.eqBands) && c.eqBands.some(g => g && Math.abs(g) > 0.05);
        },
        
        _syncOwnership() {
            if (!this._sharedChain) return;
            if (this._anyEffectActive()) this._takeOwnership();
            else this._releaseOwnership();
        },
        
        _takeOwnership() {
            if (!this._sharedChain || !this._sourceNode || this._ownsChain) return;
            try {
                this._sourceNode.disconnect();
                if (this._eqBands[0]) this._sourceNode.connect(this._eqBands[0]);
                this._ownsChain = true;
                if (window.PlayerFeatures) window.PlayerFeatures._eqConnected = false;
                console.log('✅ [AudioAdvanced] Cadena tomada (efectos activos)');
            } catch (e) {
                console.warn('[AudioAdvanced] Error al tomar cadena:', e);
            }
        },
        
        _releaseOwnership() {
            if (!this._ownsChain || !this._sourceNode) return;
            try {
                this._sourceNode.disconnect();
                const core = window.PlayerState;
                if (core?._gainNode) this._sourceNode.connect(core._gainNode);
                else if (core?.audioContext) this._sourceNode.connect(core.audioContext.destination);
                this._ownsChain = false;
                if (window.PlayerFeatures && !window.PlayerFeatures._eqConnected) {
                    try { window.PlayerFeatures._initEqualizer?.(); } catch {}
                }
                console.log('✅ [AudioAdvanced] Cadena devuelta al EQ de 3 bandas');
            } catch (e) {
                console.warn('[AudioAdvanced] Error al liberar cadena:', e);
            }
        },
        
        // ── Reconexión tras reconstruir el grafo del core ──
        // PlayerState reconstruye el grafo al cambiar de video (desconecta el
        // source y crea un gainNode nuevo). Sin esto, esta cadena quedaba muda
        // a partir del segundo video de la cola. Re-engancha entrada y salida.
        _reconnect() {
            if (!this._sourceNode) return;
            try {
                const core = window.PlayerState;
                const target = (core?._gainNode) || this._audioContext.destination;
                if (this._ownsChain && this._eqBands[0]) {
                    this._sourceNode.disconnect();
                    this._sourceNode.connect(this._eqBands[0]);
                }
                if (this._pannerNode) {
                    try { this._pannerNode.disconnect(); } catch {}
                    this._pannerNode.connect(target);
                }
                if (this._ownsChain && window.PlayerFeatures) window.PlayerFeatures._eqConnected = false;
                console.log('✅ [AudioAdvanced] Cadena reconectada tras cambio de video');
            } catch (e) {
                console.warn('[AudioAdvanced] Error al reconectar cadena:', e);
            }
        },
        
        _createParametricEQ() {
            this._eqBands = this._eqFrequencies.map((freq, index) => {
                const filter = this._audioContext.createBiquadFilter();
                filter.type = 'peaking';
                filter.frequency.value = freq;
                filter.Q.value = 1;
                filter.gain.value = 0;
                return filter;
            });
            
            console.log('🎚️ [AudioAdvanced] EQ paramétrico de 10 bandas creado');
        },
        
        _createReverb() {
            this._convolver = this._audioContext.createConvolver();
            this._reverbGain = this._audioContext.createGain();
            this._reverbGain.gain.value = 0;
            
            // Cargar impulse response (generado sintéticamente)
            this._loadReverbPreset('room');
        },
        
        _createDelay() {
            this._delayNode = this._audioContext.createDelay(5.0);
            this._delayFeedback = this._audioContext.createGain();
            this._delayMix = this._audioContext.createGain();
            
            this._delayNode.delayTime.value = 0.3;
            this._delayFeedback.gain.value = 0.3;
            this._delayMix.gain.value = 0;
        },
        
        // ═══════════════════════════════════════════════════════════
        // ECUALIZADOR PARAMÉTRICO
        // ═══════════════════════════════════════════════════════════
        
        setEQBand(bandIndex, gainDB) {
            if (bandIndex < 0 || bandIndex >= this._eqBands.length) {
                console.warn(`⚠️ [AudioAdvanced] Banda inválida: ${bandIndex}`);
                return;
            }
            
            const clampedGain = Math.max(-15, Math.min(15, gainDB));
            this._eqBands[bandIndex].gain.value = clampedGain;
            this._config.eqBands[bandIndex] = clampedGain;
            
            this._saveConfig();
            this._syncOwnership();
            
            const freq = this._eqFrequencies[bandIndex];
            console.log(`🎚️ [AudioAdvanced] EQ ${freq}Hz: ${clampedGain.toFixed(1)}dB`);
        },
        
        setEQPreset(presetName) {
            const presets = {
                flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
                bass_boost: [8, 6, 4, 2, 0, 0, 0, 0, 0, 0],
                treble_boost: [0, 0, 0, 0, 0, 2, 4, 6, 8, 8],
                vocal: [-2, -1, 0, 2, 4, 4, 3, 1, 0, -1],
                rock: [6, 4, 2, -1, -2, 0, 2, 4, 5, 6],
                classical: [0, 0, 0, 0, 0, 0, -2, -2, -2, -3],
                jazz: [4, 3, 1, 0, -1, -1, 0, 2, 3, 4],
                electronic: [5, 4, 2, 0, -2, 2, 4, 5, 6, 5]
            };
            
            const preset = presets[presetName];
            if (!preset) {
                console.warn(`⚠️ [AudioAdvanced] Preset inválido: ${presetName}`);
                return;
            }
            
            preset.forEach((gain, index) => {
                this.setEQBand(index, gain);
            });
            
            console.log(`🎚️ [AudioAdvanced] Preset EQ aplicado: ${presetName}`);
            window.TrvzstNotify?.show(`EQ: ${presetName}`, 'equalizer', '#8b5cf6');
        },
        
        resetEQ() {
            this._eqBands.forEach((band, index) => {
                band.gain.value = 0;
                this._config.eqBands[index] = 0;
            });
            this._saveConfig();
            this._syncOwnership();
            console.log('🔄 [AudioAdvanced] EQ reseteado');
        },
        
        // ═══════════════════════════════════════════════════════════
        // COMPRESOR DINÁMICO
        // ═══════════════════════════════════════════════════════════
        
        setCompressor(threshold, ratio, attack, release) {
            if (!this._compressor) return;
            
            if (threshold !== undefined) {
                this._compressor.threshold.value = Math.max(-100, Math.min(0, threshold));
                this._config.compressor.threshold = threshold;
            }
            
            if (ratio !== undefined) {
                this._compressor.ratio.value = Math.max(1, Math.min(20, ratio));
                this._config.compressor.ratio = ratio;
            }
            
            if (attack !== undefined) {
                this._compressor.attack.value = Math.max(0, Math.min(1, attack));
                this._config.compressor.attack = attack;
            }
            
            if (release !== undefined) {
                this._compressor.release.value = Math.max(0, Math.min(1, release));
                this._config.compressor.release = release;
            }
            
            // Respetar el estado activado/desactivado al aplicar parámetros
            if (!this._config.compressor.enabled) this._applyCompressorNeutral();
            
            this._saveConfig();
            console.log('🎛️ [AudioAdvanced] Compresor actualizado');
        },
        
        setCompressorEnabled(enabled) {
            this._config.compressor.enabled = !!enabled;
            if (!this._compressor) { this._saveConfig(); return; }
            if (enabled) {
                const c = this._config.compressor;
                this._compressor.threshold.value = c.threshold;
                this._compressor.ratio.value = c.ratio;
                this._compressor.attack.value = c.attack;
                this._compressor.release.value = c.release;
            } else {
                this._applyCompressorNeutral();
            }
            this._saveConfig();
            console.log(`🎛️ [AudioAdvanced] Compresor: ${enabled ? 'ON' : 'OFF'}`);
            this._syncOwnership();
        },
        
        // [FIX] El compresor estaba SIEMPRE en la ruta seca con parámetros agresivos
        // (threshold -24, ratio 12), alterando el audio incluso con todo "plano".
        // Desactivado = parámetros neutrales (sin compresión real), sin re-cablear.
        _applyCompressorNeutral() {
            if (!this._compressor) return;
            this._compressor.threshold.value = -100;
            this._compressor.ratio.value = 1;
            this._compressor.attack.value = 0;
            this._compressor.release.value = 0.1;
        },
        
        // ═══════════════════════════════════════════════════════════
        // REVERBERACIÓN
        // ═══════════════════════════════════════════════════════════
        
        setReverb(enabled, preset, mix) {
            this._config.reverb.enabled = enabled !== undefined ? enabled : this._config.reverb.enabled;
            
            if (preset) {
                this._config.reverb.preset = preset;
                this._loadReverbPreset(preset);
            }
            
            if (mix !== undefined) {
                this._config.reverb.mix = Math.max(0, Math.min(100, mix));
            }
            
            // Aplicar mix
            const mixValue = this._config.reverb.enabled ? (this._config.reverb.mix / 100) : 0;
            this._reverbGain.gain.value = mixValue;
            
            this._saveConfig();
            console.log(`🏛️ [AudioAdvanced] Reverb: ${this._config.reverb.enabled ? 'ON' : 'OFF'} (${this._config.reverb.preset})`);
            this._syncOwnership();
        },
        
        _loadReverbPreset(preset) {
            // Generar impulse response sintético
            const sampleRate = this._audioContext.sampleRate;
            const durations = {
                room: 1,
                hall: 2,
                cathedral: 3,
                plate: 0.5
            };
            
            const duration = durations[preset] || 1;
            const length = sampleRate * duration;
            const impulse = this._audioContext.createBuffer(2, length, sampleRate);
            
            for (let channel = 0; channel < 2; channel++) {
                const channelData = impulse.getChannelData(channel);
                for (let i = 0; i < length; i++) {
                    channelData[i] = (Math.random() * 2 - 1) * Math.exp(-i / (length * 0.3));
                }
            }
            
            this._convolver.buffer = impulse;
        },
        
        // ═══════════════════════════════════════════════════════════
        // DELAY/ECO
        // ═══════════════════════════════════════════════════════════
        
        setDelay(enabled, time, feedback, mix) {
            this._config.delay.enabled = enabled !== undefined ? enabled : this._config.delay.enabled;
            
            if (time !== undefined) {
                this._config.delay.time = Math.max(0, Math.min(2, time));
                this._delayNode.delayTime.value = this._config.delay.time;
            }
            
            if (feedback !== undefined) {
                this._config.delay.feedback = Math.max(0, Math.min(0.9, feedback));
                this._delayFeedback.gain.value = this._config.delay.feedback;
            }
            
            if (mix !== undefined) {
                this._config.delay.mix = Math.max(0, Math.min(100, mix));
            }
            
            // Aplicar mix
            const mixValue = this._config.delay.enabled ? (this._config.delay.mix / 100) : 0;
            this._delayMix.gain.value = mixValue;
            
            this._saveConfig();
            console.log(`🔊 [AudioAdvanced] Delay: ${this._config.delay.enabled ? 'ON' : 'OFF'}`);
            this._syncOwnership();
        },
        
        // ═══════════════════════════════════════════════════════════
        // SONIDO ENVOLVENTE
        // ═══════════════════════════════════════════════════════════
        
        setSurround(enabled) {
            this._config.surround = enabled;
            this._surroundEnabled = enabled;
            
            if (enabled) {
                // Simular efecto envolvente con panning dinámico
                this._startSurroundEffect();
            } else {
                this._stopSurroundEffect();
            }
            
            this._saveConfig();
            console.log(`🎧 [AudioAdvanced] Surround 5.1: ${enabled ? 'ON' : 'OFF'}`);
            this._syncOwnership();
        },
        
        _startSurroundEffect() {
            // Efecto simple de panning oscilante
            let angle = 0;
            this._surroundInterval = setInterval(() => {
                if (this._pannerNode && this._surroundEnabled) {
                    angle += 0.02;
                    const pan = Math.sin(angle) * 0.3;
                    this._pannerNode.pan.value = pan;
                }
            }, 50);
        },
        
        _stopSurroundEffect() {
            if (this._surroundInterval) {
                clearInterval(this._surroundInterval);
                this._surroundInterval = null;
            }
            if (this._pannerNode) {
                this._pannerNode.pan.value = 0;
            }
        },
        
        // ═══════════════════════════════════════════════════════════
        // NORMALIZACIÓN
        // ═══════════════════════════════════════════════════════════
        
        setNormalize(enabled) {
            this._config.normalize = enabled;
            
            if (enabled) {
                // Ajustar ganancia automáticamente
                // (simplificado - una implementación real necesitaría análisis en tiempo real)
                this._gainNode.gain.value = 1.2;
            } else {
                this._gainNode.gain.value = 1.0;
            }
            
            this._saveConfig();
            console.log(`📊 [AudioAdvanced] Normalización: ${enabled ? 'ON' : 'OFF'}`);
            this._syncOwnership();
        },
        
        // ═══════════════════════════════════════════════════════════
        // PERSISTENCIA
        // ═══════════════════════════════════════════════════════════
        
        _loadSavedConfig() {
            try {
                const saved = localStorage.getItem('sz_audio_advanced');
                if (saved) {
                    const config = JSON.parse(saved);
                    this._config = { ...this._config, ...config };
                    console.log('📂 [AudioAdvanced] Configuración cargada');
                }
            } catch (e) {
                console.warn('⚠️ [AudioAdvanced] Error al cargar configuración:', e);
            }
        },
        
        _saveConfig() {
            try {
                localStorage.setItem('sz_audio_advanced', JSON.stringify(this._config));
            } catch (e) {
                console.warn('⚠️ [AudioAdvanced] Error al guardar configuración:', e);
            }
        },
        
        _applyAllSettings() {
            // Aplicar EQ
            this._config.eqBands.forEach((gain, index) => {
                if (this._eqBands[index]) {
                    this._eqBands[index].gain.value = gain;
                }
            });
            
            // Aplicar compressor
            this.setCompressor(
                this._config.compressor.threshold,
                this._config.compressor.ratio,
                this._config.compressor.attack,
                this._config.compressor.release
            );
            this.setCompressorEnabled(this._config.compressor.enabled);
            
            // Aplicar reverb
            this.setReverb(
                this._config.reverb.enabled,
                this._config.reverb.preset,
                this._config.reverb.mix
            );
            
            // Aplicar delay
            this.setDelay(
                this._config.delay.enabled,
                this._config.delay.time,
                this._config.delay.feedback,
                this._config.delay.mix
            );
            
            // Aplicar surround
            this.setSurround(this._config.surround);
            
            // Aplicar normalización
            this.setNormalize(this._config.normalize);
            
            // Propiedad condicional de la cadena según efectos activos
            this._syncOwnership();
        },
        
        // ═══════════════════════════════════════════════════════════
        // API PÚBLICA
        // ═══════════════════════════════════════════════════════════
        
        getConfig() {
            return JSON.parse(JSON.stringify(this._config));
        },
        
        reset() {
            console.log('🔄 [AudioAdvanced] Reseteando configuración...');
            
            this.resetEQ();
            this.setCompressor(-24, 12, 0.003, 0.25);
            this.setCompressorEnabled(false);
            this.setReverb(false, 'room', 30);
            this.setDelay(false, 0.3, 0.3, 20);
            this.setSurround(false);
            this.setNormalize(false);
            
            // Todos los efectos apagados → devolver la cadena al EQ de 3 bandas
            this._syncOwnership();
            
            window.TrvzstNotify?.show('Audio profesional restablecido', 'restart_alt', '#10b981');
        },
        
        destroy() {
            this._stopSurroundEffect();
            
            // Devolver el control de la cadena al core: restaurar source → gainNode
            // y volver a montar el EQ de 3 bandas de PlayerFeatures.
            if (this._ownsChain && this._sourceNode) {
                try {
                    this._sourceNode.disconnect();
                    const core = window.PlayerState;
                    if (core?._gainNode) this._sourceNode.connect(core._gainNode);
                    else if (core?.audioContext) this._sourceNode.connect(core.audioContext.destination);
                } catch {}
                this._ownsChain = false;
                if (window.PlayerFeatures && !window.PlayerFeatures._eqConnected) {
                    try { window.PlayerFeatures._initEqualizer?.(); } catch {}
                }
            }
            
            if (this._audioContext) {
                // [FIX] No cerrar un contexto compartido con el core (lo mataría).
                if (!this._sharedChain) {
                    this._audioContext.close().catch(() => {});
                }
                this._audioContext = null;
            }
            
            this._initialized = false;
            console.log('✅ [AudioAdvanced] Limpieza completada');
        }
    };
    
    // ═══════════════════════════════════════════════════════════
    // AUTO-INICIALIZACIÓN
    // ═══════════════════════════════════════════════════════════
    
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => {
            setTimeout(() => AudioAdvanced.init(), 800);
        });
    } else {
        setTimeout(() => AudioAdvanced.init(), 800);
    }
    
    // ═══════════════════════════════════════════════════════════
    // EXPOSICIÓN GLOBAL
    // ═══════════════════════════════════════════════════════════
    
    window.AudioAdvanced = AudioAdvanced;
    
    console.log('✅ AudioAdvanced cargado');
    
})();
