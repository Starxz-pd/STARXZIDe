/**
 * ═══════════════════════════════════════════════════════════════════════════
 * AI FEATURES — Inteligencia Artificial para Trvzst Player
 * ═══════════════════════════════════════════════════════════════════════════
 * 
 * Funcionalidades:
 * - 🎬 Reconocimiento de escenas (detección de cambios)
 * - 🗣️ Subtítulos automáticos (Web Speech API)
 * - 🤖 Recomendaciones por contenido
 * - 🔇 Detección de silencios para skip automático
 * - 📊 Análisis de patrones de visualización
 * - 🎯 Marcadores inteligentes automáticos
 * - 🧠 Predicción ML de comportamiento de usuario
 * 
 * @version 1.0.0
 * @author Trvzst Team
 */

(function() {
    'use strict';
    
    const AIFeatures = {
        // ═══════════════════════════════════════════════════════════
        // ESTADO INTERNO
        // ═══════════════════════════════════════════════════════════
        
        _initialized: false,
        _video: null,
        _canvas: null,
        _ctx: null,
        
        // Reconocimiento de escenas
        _sceneDetection: {
            enabled: false,
            threshold: 30, // Diferencia de píxeles para detectar cambio
            lastFrame: null,
            scenes: [],
            checkInterval: null
        },
        
        // Subtítulos automáticos
        _autoSubtitles: {
            enabled: false,
            recognition: null,
            transcript: [],
            language: 'es-ES'
        },
        
        // Detección de silencios
        _silenceDetection: {
            enabled: false,
            threshold: -50, // dB
            duration: 5000, // ms
            silences: [],
            analyser: null,
            checkInterval: null
        },
        
        // Recomendaciones
        _recommendations: {
            enabled: true,
            history: [],
            similar: []
        },
        
        // Marcadores inteligentes
        _smartBookmarks: {
            enabled: false,
            volumePeaks: [],
            sceneChanges: []
        },
        
        // Predicción ML
        _mlPredictor: {
            enabled: false,
            patterns: [],
            predictions: {}
        },
        
        // ═══════════════════════════════════════════════════════════
        // INICIALIZACIÓN
        // ═══════════════════════════════════════════════════════════
        
        init() {
            if (this._initialized) {
                console.warn('⚠️ AIFeatures ya está inicializado');
                return;
            }
            
            console.log('🧠 [AIFeatures] Inicializando sistema de IA...');
            
            this._video = document.querySelector('#trvzst-video');
            
            if (!this._video) {
                console.error('❌ [AIFeatures] Video no encontrado');
                return;
            }
            
            // Crear canvas para análisis de fotogramas
            this._canvas = document.createElement('canvas');
            this._canvas.width = 160;
            this._canvas.height = 90;
            this._ctx = this._canvas.getContext('2d');
            
            // Cargar configuración
            this._loadConfig();
            
            // Inicializar módulos activos
            if (this._sceneDetection.enabled) {
                this.startSceneDetection();
            }
            
            if (this._autoSubtitles.enabled) {
                this.startAutoSubtitles();
            }
            
            if (this._silenceDetection.enabled) {
                this.startSilenceDetection();
            }
            
            this._initialized = true;
            console.log('✅ [AIFeatures] Inicializado correctamente');
        },
        
        // ═══════════════════════════════════════════════════════════
        // RECONOCIMIENTO DE ESCENAS
        // ═══════════════════════════════════════════════════════════
        
        startSceneDetection() {
            if (this._sceneDetection.checkInterval) {
                console.warn('⚠️ [SceneDetection] Ya está activo');
                return;
            }
            
            console.log('🎬 [SceneDetection] Iniciando detección de escenas...');
            
            this._sceneDetection.enabled = true;
            this._sceneDetection.scenes = [];
            
            // Analizar cada segundo
            this._sceneDetection.checkInterval = setInterval(() => {
                this._analyzeFrame();
            }, 1000);
            
            this._saveConfig();
        },
        
        stopSceneDetection() {
            if (this._sceneDetection.checkInterval) {
                clearInterval(this._sceneDetection.checkInterval);
                this._sceneDetection.checkInterval = null;
            }
            
            this._sceneDetection.enabled = false;
            console.log('🎬 [SceneDetection] Detenido');
            this._saveConfig();
        },
        
        _analyzeFrame() {
            if (document.hidden || !this._video || this._video.paused || this._video.ended) return;
            
            try {
                // Dibujar frame actual en canvas
                this._ctx.drawImage(this._video, 0, 0, this._canvas.width, this._canvas.height);
                const imageData = this._ctx.getImageData(0, 0, this._canvas.width, this._canvas.height);
                const currentFrame = imageData.data;
                
                // Comparar con frame anterior
                if (this._sceneDetection.lastFrame) {
                    const difference = this._calculateFrameDifference(
                        this._sceneDetection.lastFrame,
                        currentFrame
                    );
                    
                    // Si la diferencia es mayor al threshold, es un cambio de escena
                    if (difference > this._sceneDetection.threshold) {
                        const time = this._video.currentTime;
                        this._sceneDetection.scenes.push({
                            time,
                            difference,
                            timestamp: Date.now()
                        });
                        
                        console.log(`🎬 [SceneDetection] Cambio detectado en ${time.toFixed(2)}s (diff: ${difference.toFixed(1)})`);
                        
                        // Crear marcador automático
                        if (this._smartBookmarks.enabled) {
                            this._createSmartBookmark(time, 'scene_change');
                        }
                        
                        // Notificar (solo en debug)
                        if (window.TrvzstConfig?.debugMode) {
                            window.TrvzstNotify?.show(
                                `Cambio de escena: ${Math.floor(time / 60)}:${Math.floor(time % 60).toString().padStart(2, '0')}`,
                                'movie',
                                '#f59e0b'
                            );
                        }
                    }
                }
                
                // Guardar frame actual
                this._sceneDetection.lastFrame = new Uint8ClampedArray(currentFrame);
                
            } catch (e) {
                console.warn('⚠️ [SceneDetection] Error al analizar frame:', e);
            }
        },
        
        _calculateFrameDifference(frame1, frame2) {
            let diff = 0;
            const length = frame1.length;
            
            for (let i = 0; i < length; i += 4) {
                // Comparar RGB (ignorar alpha)
                diff += Math.abs(frame1[i] - frame2[i]);         // R
                diff += Math.abs(frame1[i + 1] - frame2[i + 1]); // G
                diff += Math.abs(frame1[i + 2] - frame2[i + 2]); // B
            }
            
            // Normalizar (0-100)
            return (diff / (length * 3)) * 100;
        },
        
        getScenes() {
            return [...this._sceneDetection.scenes];
        },
        
        // ═══════════════════════════════════════════════════════════
        // SUBTÍTULOS AUTOMÁTICOS (Web Speech API)
        // ═══════════════════════════════════════════════════════════
        
        startAutoSubtitles(language = 'es-ES') {
            if (!('webkitSpeechRecognition' in window) && !('SpeechRecognition' in window)) {
                console.error('❌ [AutoSubtitles] Web Speech API no soportada');
                window.TrvzstNotify?.show('Tu navegador no soporta subtítulos automáticos', 'error', '#ef4444');
                return;
            }
            
            console.log('🗣️ [AutoSubtitles] Iniciando transcripción automática...');
            
            const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
            this._autoSubtitles.recognition = new SpeechRecognition();
            
            this._autoSubtitles.recognition.continuous = true;
            this._autoSubtitles.recognition.interimResults = true;
            this._autoSubtitles.recognition.lang = language;
            
            this._autoSubtitles.recognition.onresult = (event) => {
                const transcript = Array.from(event.results)
                    .map(result => result[0].transcript)
                    .join('');
                
                // Mostrar subtítulo en tiempo real
                this._displayAutoSubtitle(transcript);
                
                // Guardar en historial si es final
                if (event.results[event.results.length - 1].isFinal) {
                    this._autoSubtitles.transcript.push({
                        time: this._video.currentTime,
                        text: transcript
                    });
                }
            };
            
            this._autoSubtitles.recognition.onerror = (event) => {
                console.error('❌ [AutoSubtitles] Error:', event.error);
            };
            
            try {
                this._autoSubtitles.recognition.start();
                this._autoSubtitles.enabled = true;
                window.TrvzstNotify?.show('Subtítulos automáticos activados', 'mic', '#10b981');
            } catch (e) {
                console.error('❌ [AutoSubtitles] Error al iniciar:', e);
            }
            
            this._saveConfig();
        },
        
        stopAutoSubtitles() {
            if (this._autoSubtitles.recognition) {
                this._autoSubtitles.recognition.stop();
                this._autoSubtitles.recognition = null;
            }
            
            this._autoSubtitles.enabled = false;
            console.log('🗣️ [AutoSubtitles] Detenido');
            window.TrvzstNotify?.show('Subtítulos automáticos desactivados', 'mic_off', '#f59e0b');
            this._saveConfig();
        },
        
        _displayAutoSubtitle(text) {
            // Buscar overlay de subtítulos
            const subtitleOverlay = document.querySelector('#subtitleOverlay');
            if (!subtitleOverlay) return;
            
            // Crear elemento de subtítulo automático
            let autoSubDiv = subtitleOverlay.querySelector('.auto-subtitle');
            if (!autoSubDiv) {
                autoSubDiv = document.createElement('div');
                autoSubDiv.className = 'auto-subtitle';
                autoSubDiv.style.cssText = 'color: #60a5fa; font-style: italic; margin-top: 8px;';
                subtitleOverlay.appendChild(autoSubDiv);
            }
            
            autoSubDiv.textContent = `[Auto] ${text}`;
        },
        
        getTranscript() {
            return [...this._autoSubtitles.transcript];
        },
        
        exportTranscript() {
            // Exportar como SRT
            let srt = '';
            this._autoSubtitles.transcript.forEach((entry, index) => {
                const startTime = this._formatSRTTime(entry.time);
                const endTime = this._formatSRTTime(entry.time + 3); // Duración estimada de 3s
                srt += `${index + 1}\n${startTime} --> ${endTime}\n${entry.text}\n\n`;
            });
            
            return srt;
        },
        
        _formatSRTTime(seconds) {
            const h = Math.floor(seconds / 3600);
            const m = Math.floor((seconds % 3600) / 60);
            const s = Math.floor(seconds % 60);
            const ms = Math.floor((seconds % 1) * 1000);
            return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')},${ms.toString().padStart(3, '0')}`;
        },
        
        // ═══════════════════════════════════════════════════════════
        // DETECCIÓN DE SILENCIOS
        // ═══════════════════════════════════════════════════════════
        
        startSilenceDetection() {
            if (!window.AudioContext && !window.webkitAudioContext) {
                console.error('❌ [SilenceDetection] AudioContext no soportado');
                return;
            }
            
            console.log('🔇 [SilenceDetection] Iniciando detección de silencios...');
            
            try {
                // CRÍTICO: NO crear un AudioContext ni createMediaElementSource propios —
                // solo puede existir UN MediaElementSource por <video>, y player-core lo
                // crea (rompería la cadena de audio si esta función ganara la carrera).
                // En su lugar, reutilizar el contexto y la cadena compartida del core.
                const core = window.PlayerState;
                if (!core) {
                    console.error('❌ [SilenceDetection] PlayerState no disponible');
                    return;
                }
                
                const ctx = core.audioContext || core._getOrCreateAudioContext?.();
                if (!ctx) {
                    console.error('❌ [SilenceDetection] Sin AudioContext compartido');
                    return;
                }
                
                // Reutilizar el analyser del visualizador si ya existe (masterOut → analyser → destination);
                // si no, crear uno propio enganchado al masterOut compartido.
                let analyser = core.visualizerAnalyser;
                if (!analyser) {
                    analyser = ctx.createAnalyser();
                    analyser.fftSize = 512;
                    analyser.smoothingTimeConstant = 0.6;
                    const masterOut = core._masterOut || core._ensureMasterOut?.();
                    if (!masterOut) {
                        console.error('❌ [SilenceDetection] Sin masterOut compartido');
                        return;
                    }
                    masterOut.connect(analyser);
                    analyser.connect(ctx.destination);
                }
                
                this._silenceDetection.analyser = analyser;
                this._silenceDetection.enabled = true;
                
                // Analizar cada 500ms
                let silenceStart = null;
                this._silenceDetection.checkInterval = setInterval(() => {
                    const volume = this._getCurrentVolume(analyser);
                    
                    if (volume < this._silenceDetection.threshold) {
                        if (!silenceStart) {
                            silenceStart = this._video.currentTime;
                        }
                    } else {
                        if (silenceStart) {
                            const silenceDuration = (this._video.currentTime - silenceStart) * 1000;
                            
                            if (silenceDuration >= this._silenceDetection.duration) {
                                this._silenceDetection.silences.push({
                                    start: silenceStart,
                                    end: this._video.currentTime,
                                    duration: silenceDuration
                                });
                                
                                console.log(`🔇 [SilenceDetection] Silencio detectado: ${silenceDuration.toFixed(0)}ms`);
                            }
                            
                            silenceStart = null;
                        }
                    }
                }, 500);
                
                this._saveConfig();
            } catch (e) {
                console.error('❌ [SilenceDetection] Error:', e);
            }
        },
        
        stopSilenceDetection() {
            if (this._silenceDetection.checkInterval) {
                clearInterval(this._silenceDetection.checkInterval);
                this._silenceDetection.checkInterval = null;
            }
            
            this._silenceDetection.enabled = false;
            console.log('🔇 [SilenceDetection] Detenido');
            this._saveConfig();
        },
        
        _getCurrentVolume(analyser) {
            const dataArray = new Uint8Array(analyser.frequencyBinCount);
            analyser.getByteFrequencyData(dataArray);
            
            let sum = 0;
            for (let i = 0; i < dataArray.length; i++) {
                sum += dataArray[i];
            }
            
            const average = sum / dataArray.length;
            return 20 * Math.log10(average / 255); // Convertir a dB
        },
        
        getSilences() {
            return [...this._silenceDetection.silences];
        },
        
        // ═══════════════════════════════════════════════════════════
        // RECOMENDACIONES INTELIGENTES
        // ═══════════════════════════════════════════════════════════
        
        generateRecommendations() {
            console.log('🤖 [Recommendations] Generando recomendaciones...');
            
            // Obtener video actual (CURRENT_VIDEO es un const global, no está en window)
            const currentVideo = window.CURRENT_VIDEO || (typeof CURRENT_VIDEO !== 'undefined' ? CURRENT_VIDEO : null);
            if (!currentVideo) return [];
            
            // Obtener catálogo
            const catalog = (window.WATCH_CATALOG && Array.isArray(window.WATCH_CATALOG))
                ? window.WATCH_CATALOG
                : (typeof WATCH_CATALOG !== 'undefined' ? Object.values(WATCH_CATALOG) : []);
            
            // Análisis simple: buscar videos con título/género similar
            const recommendations = catalog
                .filter(v => v.id !== currentVideo.id)
                .map(v => ({
                    video: v,
                    score: this._calculateSimilarity(currentVideo, v)
                }))
                .sort((a, b) => b.score - a.score)
                .slice(0, 5)
                .map(r => r.video);
            
            this._recommendations.similar = recommendations;
            console.log(`🤖 [Recommendations] ${recommendations.length} recomendaciones generadas`);
            
            return recommendations;
        },
        
        _calculateSimilarity(video1, video2) {
            let score = 0;
            
            // Comparar títulos (palabras en común)
            const words1 = (video1.title || '').toLowerCase().split(' ');
            const words2 = (video2.title || '').toLowerCase().split(' ');
            const commonWords = words1.filter(w => words2.includes(w) && w.length > 3);
            score += commonWords.length * 10;
            
            // Comparar géneros
            if (video1.genre && video2.genre && video1.genre === video2.genre) {
                score += 20;
            }
            
            // Comparar duración (similar = mejor)
            if (video1.duration && video2.duration) {
                const durationDiff = Math.abs(video1.duration - video2.duration);
                score += Math.max(0, 10 - durationDiff / 60); // Penalizar diferencias grandes
            }
            
            return score;
        },
        
        // ═══════════════════════════════════════════════════════════
        // MARCADORES INTELIGENTES
        // ═══════════════════════════════════════════════════════════
        
        enableSmartBookmarks() {
            this._smartBookmarks.enabled = true;
            console.log('🎯 [SmartBookmarks] Marcadores inteligentes activados');
            this._saveConfig();
        },
        
        disableSmartBookmarks() {
            this._smartBookmarks.enabled = false;
            console.log('🎯 [SmartBookmarks] Marcadores inteligentes desactivados');
            this._saveConfig();
        },
        
        _createSmartBookmark(time, type) {
            if (!window.PlayerControls) return;
            
            // Crear marcador automático
            const bookmark = {
                time,
                type,
                auto: true,
                timestamp: Date.now()
            };
            
            if (type === 'scene_change') {
                this._smartBookmarks.sceneChanges.push(bookmark);
            } else if (type === 'volume_peak') {
                this._smartBookmarks.volumePeaks.push(bookmark);
            }
            
            console.log(`🎯 [SmartBookmarks] Marcador automático creado: ${type} @ ${time.toFixed(2)}s`);
        },
        
        getSmartBookmarks() {
            return {
                sceneChanges: [...this._smartBookmarks.sceneChanges],
                volumePeaks: [...this._smartBookmarks.volumePeaks]
            };
        },
        
        // ═══════════════════════════════════════════════════════════
        // PERSISTENCIA
        // ═══════════════════════════════════════════════════════════
        
        _loadConfig() {
            try {
                const saved = localStorage.getItem('sz_ai_features');
                if (saved) {
                    const config = JSON.parse(saved);
                    
                    if (config.sceneDetection) {
                        this._sceneDetection.enabled = config.sceneDetection.enabled;
                        this._sceneDetection.threshold = config.sceneDetection.threshold;
                    }
                    
                    if (config.autoSubtitles) {
                        this._autoSubtitles.language = config.autoSubtitles.language;
                    }
                    
                    if (config.silenceDetection) {
                        this._silenceDetection.enabled = config.silenceDetection.enabled;
                        this._silenceDetection.threshold = config.silenceDetection.threshold;
                        this._silenceDetection.duration = config.silenceDetection.duration;
                    }
                    
                    if (config.smartBookmarks) {
                        this._smartBookmarks.enabled = config.smartBookmarks.enabled;
                    }
                    
                    console.log('📂 [AIFeatures] Configuración cargada');
                }
            } catch (e) {
                console.warn('⚠️ [AIFeatures] Error al cargar configuración:', e);
            }
        },
        
        _saveConfig() {
            try {
                const config = {
                    sceneDetection: {
                        enabled: this._sceneDetection.enabled,
                        threshold: this._sceneDetection.threshold
                    },
                    autoSubtitles: {
                        language: this._autoSubtitles.language
                    },
                    silenceDetection: {
                        enabled: this._silenceDetection.enabled,
                        threshold: this._silenceDetection.threshold,
                        duration: this._silenceDetection.duration
                    },
                    smartBookmarks: {
                        enabled: this._smartBookmarks.enabled
                    }
                };
                
                localStorage.setItem('sz_ai_features', JSON.stringify(config));
            } catch (e) {
                console.warn('⚠️ [AIFeatures] Error al guardar configuración:', e);
            }
        },
        
        // ═══════════════════════════════════════════════════════════
        // API PÚBLICA
        // ═══════════════════════════════════════════════════════════
        
        getStatus() {
            return {
                sceneDetection: this._sceneDetection.enabled,
                autoSubtitles: this._autoSubtitles.enabled,
                silenceDetection: this._silenceDetection.enabled,
                smartBookmarks: this._smartBookmarks.enabled,
                scenesDetected: this._sceneDetection.scenes.length,
                transcriptLines: this._autoSubtitles.transcript.length,
                silencesDetected: this._silenceDetection.silences.length
            };
        },
        
        destroy() {
            this.stopSceneDetection();
            this.stopAutoSubtitles();
            this.stopSilenceDetection();
            
            this._initialized = false;
            console.log('✅ [AIFeatures] Limpieza completada');
        }
    };
    
    // ═══════════════════════════════════════════════════════════
    // AUTO-INICIALIZACIÓN
    // ═══════════════════════════════════════════════════════════
    
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => {
            scheduleIdle(() => AIFeatures.init(), { timeout: 2000 });
        });
    } else {
        scheduleIdle(() => AIFeatures.init(), { timeout: 2000 });
    }
    
    // ═══════════════════════════════════════════════════════════
    // EXPOSICIÓN GLOBAL
    // ═══════════════════════════════════════════════════════════
    
    window.AIFeatures = AIFeatures;
    
    console.log('✅ AIFeatures cargado');
    
})();
