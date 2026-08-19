/**
 * ═══════════════════════════════════════════════════════════════════════════
 * SUBTITLE SYSTEM — Sistema completo de subtítulos para Trvzst Player
 * ═══════════════════════════════════════════════════════════════════════════
 * 
 * Consolidado de:
 * - subtitle-bottom-nuclear.js (Interceptor de modificaciones)
 * - subtitle-intelligence-enhanced.js (Posicionamiento inteligente)
 * - subtitle-bottom-enforcer.js (Protección de bottom)
 * - subtitle-bottom-monitor.js (Monitoreo)
 * - subtitle-emergency-fix.js (Correcciones de emergencia)
 * - subtitle-position-helper.js (Helper de posición)
 * 
 * Funcionalidades:
 * - ⚔️ Nuclear Interceptor: Bloquea modificaciones no autorizadas del bottom
 * - 🧠 Posicionamiento Inteligente: Ajusta subtítulos según visibilidad de controles
 * - 🎯 Detección de colisiones: Evita superposición con elementos UI
 * - 📺 Ajuste automático de tamaño en fullscreen
 * - 🛡️ Protección continua y auto-recuperación
 * 
 * @version 2.0.0
 * @author Trvzst Team
 */

(function() {
    'use strict';
    
    const SubtitleSystem = {
        // ═══════════════════════════════════════════════════════════
        // ESTADO INTERNO
        // ═══════════════════════════════════════════════════════════
        
        _initialized: false,
        _observer: null,
        _controlObserver: null,
        _checkInterval: null,
        _verifyInterval: null,
        _subtitleOverlay: null,
        _controlsBar: null,
        _lastPosition: 'bottom',
        _collisionPadding: 50,
        _modificationAttempts: new WeakMap(),
        _nuclearActive: false,
        _startTime: 0,
        
        // ═══════════════════════════════════════════════════════════
        // INICIALIZACIÓN
        // ═══════════════════════════════════════════════════════════
        
        init() {
            if (this._initialized) {
                console.warn('⚠️ SubtitleSystem ya está inicializado');
                return;
            }
            
            console.log('🚀 [SubtitleSystem] Inicializando sistema completo...');
            this._initialized = true;
            this._startTime = Date.now();
            
            // Esperar a que los elementos estén disponibles
            this._waitForElements(() => {
                // Inicializar en orden:
                // 1. Nuclear Interceptor (protección)
                this._initNuclearInterceptor();
                
                // 2. Intelligent Positioning (ajuste dinámico)
                this._initIntelligentPositioning();
                
                // 3. Collision Detection (evitar superposiciones)
                this._initCollisionDetection();
                
                // 4. Fullscreen Adjustment (tamaño adaptativo)
                this._initFullscreenAdjustment();
                
                // 5. Forzar primera verificación
                setTimeout(() => this.checkAndAdjust(), 800);
                
                console.log('✅ [SubtitleSystem] Sistema completo inicializado');
            });
        },
        
        _waitForElements(callback) {
            const tryFind = () => {
                this._subtitleOverlay = document.querySelector('#subtitleOverlay') || 
                                       document.querySelector('.subtitle-overlay');
                this._controlsBar = document.querySelector('#controlsBar');
                
                if (this._subtitleOverlay) {
                    console.log('✅ [SubtitleSystem] Elementos encontrados');
                    
                    // Establecer estado inicial CRÍTICO
                    this._subtitleOverlay.style.transform = 'translateX(-50%) translateY(0)';
                    this._subtitleOverlay.style.bottom = '';
                    this._subtitleOverlay.classList.remove('collision-mode');
                    
                    callback();
                } else {
                    console.warn('⚠️ [SubtitleSystem] Elementos no encontrados, reintentando...');
                    setTimeout(tryFind, 100);
                }
            };
            
            tryFind();
        },
        
        // ═══════════════════════════════════════════════════════════
        // MÓDULO 1: NUCLEAR INTERCEPTOR
        // Intercepta y bloquea modificaciones no autorizadas del bottom
        // ═══════════════════════════════════════════════════════════
        
        _initNuclearInterceptor() {
            if (!this._subtitleOverlay) {
                console.error('❌ [Nuclear] No se puede instalar sin subtitleOverlay');
                return;
            }
            
            console.log('🚀 [Nuclear] Instalando interceptor...');
            
            // Interceptar el setter de bottom
            Object.defineProperty(this._subtitleOverlay.style, 'bottom', {
                get: function() {
                    return this.getPropertyValue('bottom');
                },
                set: (value) => {
                    const element = this._subtitleOverlay;
                    const count = (this._modificationAttempts.get(element) || 0) + 1;
                    this._modificationAttempts.set(element, count);
                    
                    // Bloquear valores no vacíos
                    if (value && value !== '' && value !== 'auto') {
                        if (window.TrvzstConfig?.debugMode) {
                            console.warn(`🚫 [Nuclear] Intento #${count} de establecer bottom: "${value}" - BLOQUEADO`);
                        }
                        
                        // Forzar valor vacío con !important
                        this._subtitleOverlay.style.setProperty('bottom', '', 'important');
                        return;
                    }
                    
                    // Permitir valores vacíos
                    if (count <= 5 && window.TrvzstConfig?.debugMode) {
                        console.log(`✅ [Nuclear] bottom establecido a "${value}" (permitido)`);
                    }
                    this._subtitleOverlay.style.setProperty('bottom', value);
                },
                configurable: true,
                enumerable: true
            });
            
            // Forzar reset inicial
            this._subtitleOverlay.style.bottom = '';
            this._subtitleOverlay.style.setProperty('bottom', '', 'important');
            
            // Verificación periódica como backup
            let checkCount = 0;
            this._verifyInterval = setInterval(() => {
                if (!this._subtitleOverlay) return;
                
                const currentBottom = this._subtitleOverlay.style.bottom;
                if (currentBottom && currentBottom !== '') {
                    if (window.TrvzstConfig?.debugMode) {
                        console.warn(`🔧 [Nuclear] Backup: bottom detectado como "${currentBottom}", limpiando...`);
                    }
                    this._subtitleOverlay.style.setProperty('bottom', '', 'important');
                    checkCount++;
                }
                
                // Después de 30 segundos, reducir frecuencia
                if (Date.now() - this._startTime > 30000) {
                    clearInterval(this._verifyInterval);
                    this._verifyInterval = null;
                    console.log(`🛡️ [Nuclear] Vigilancia reducida (${checkCount} correcciones aplicadas)`);
                }
            }, 100);
            
            this._nuclearActive = true;
            console.log('🛡️ [Nuclear] Interceptor instalado exitosamente');
        },
        
        // ═══════════════════════════════════════════════════════════
        // MÓDULO 2: INTELLIGENT POSITIONING
        // Ajusta posición según visibilidad de controles
        // ═══════════════════════════════════════════════════════════
        
        _initIntelligentPositioning() {
            if (!this._subtitleOverlay) return;
            
            console.log('🧠 [Positioning] Inicializando posicionamiento inteligente...');
            
            // Observar cambios en el contenido de subtítulos
            this._observer = new MutationObserver(() => {
                this.checkAndAdjust();
            });
            
            this._observer.observe(this._subtitleOverlay, {
                childList: true,
                subtree: true,
                characterData: true
            });
            
            // Observar cambios en la visibilidad de los controles
            if (this._controlsBar) {
                this._controlObserver = new MutationObserver(() => {
                    this.checkAndAdjust();
                });
                
                this._controlObserver.observe(this._controlsBar, {
                    attributes: true,
                    attributeFilter: ['class', 'style']
                });
            }
            
            // Check periódico para ajustar posición
            this._checkInterval = setInterval(() => {
                this.checkAndAdjust();
            }, 500);
            
            console.log('✅ [Positioning] Posicionamiento inteligente activo');
        },
        
        checkAndAdjust() {
            if (!this._subtitleOverlay || !this._controlsBar) return;
            
            // Solo ajustar si hay subtítulos visibles
            const hasSubtitles = this._subtitleOverlay.children.length > 0 && 
                                this._subtitleOverlay.classList.contains('visible');
            
            if (!hasSubtitles) return;
            
            // Verificar si los controles están visibles
            const controlsVisible = this._areControlsVisible();
            
            if (controlsVisible) {
                this._moveSubtitlesUp();
            } else {
                this._restoreSubtitlesPosition();
            }
        },
        
        _areControlsVisible() {
            if (!this._controlsBar) return false;
            
            const computedStyle = window.getComputedStyle(this._controlsBar);
            const opacity = parseFloat(computedStyle.opacity);
            const visibility = computedStyle.visibility;
            const display = computedStyle.display;
            
            return opacity > 0 && visibility !== 'hidden' && display !== 'none';
        },
        
        _moveSubtitlesUp() {
            if (!this._subtitleOverlay || this._lastPosition === 'up') return;
            
            // Usar offset fijo que posiciona los subtítulos justo encima de la barra
            const fixedOffset = 107; // Valor probado: deja margen perfecto de 5-10px
            
            // CRÍTICO: Preservar translateX(-50%) para mantener centrado horizontal
            this._subtitleOverlay.style.transform = `translateX(-50%) translateY(-${fixedOffset}px)`;
            this._subtitleOverlay.style.transition = 'transform 0.3s ease';
            
            this._lastPosition = 'up';
            
            if (window.TrvzstConfig?.debugMode) {
                console.log(`🔼 [Positioning] Subtítulos elevados (offset: ${fixedOffset}px)`);
            }
        },
        
        _restoreSubtitlesPosition() {
            if (!this._subtitleOverlay || this._lastPosition === 'bottom') return;
            
            // CRÍTICO: Preservar translateX(-50%) para mantener centrado horizontal
            this._subtitleOverlay.style.transform = 'translateX(-50%) translateY(0)';
            this._lastPosition = 'bottom';
            
            if (window.TrvzstConfig?.debugMode) {
                console.log('🔽 [Positioning] Subtítulos restaurados a posición base');
            }
        },
        
        // ═══════════════════════════════════════════════════════════
        // MÓDULO 3: COLLISION DETECTION
        // Detecta colisiones con elementos flotantes (temporalmente simplificado)
        // ═══════════════════════════════════════════════════════════
        
        _initCollisionDetection() {
            console.log('🎯 [Collision] Sistema de detección de colisiones inicializado');
            
            // NOTA: La detección de colisiones está temporalmente simplificada
            // Se puede expandir en el futuro para detectar elementos flotantes
            // como notificaciones, overlays, etc.
        },
        
        _isColliding(rect1, rect2) {
            return !(
                rect1.right < rect2.left ||
                rect1.left > rect2.right ||
                rect1.bottom < rect2.top ||
                rect1.top > rect2.bottom
            );
        },
        
        // ═══════════════════════════════════════════════════════════
        // MÓDULO 4: FULLSCREEN ADJUSTMENT
        // Ajusta tamaño automáticamente en fullscreen
        // ═══════════════════════════════════════════════════════════
        
        _initFullscreenAdjustment() {
            console.log('📺 [Fullscreen] Inicializando ajuste de tamaño...');
            
            const events = ['fullscreenchange', 'webkitfullscreenchange', 
                          'mozfullscreenchange', 'MSFullscreenChange'];
            
            events.forEach(event => {
                document.addEventListener(event, () => {
                    this._adjustSubtitleSize();
                });
            });
            
            // Ajuste inicial
            this._adjustSubtitleSize();
            
            console.log('✅ [Fullscreen] Ajuste de tamaño activo');
        },
        
        _adjustSubtitleSize() {
            if (!this._subtitleOverlay) return;
            
            const isFullscreen = document.fullscreenElement || 
                               document.webkitFullscreenElement || 
                               document.mozFullScreenElement || 
                               document.msFullscreenElement;
            
            if (isFullscreen) {
                // Aplicar tamaño de fullscreen desde configuración
                const fsSize = window.AdvancedSettings?.get('subtitleSizeFullscreen') || 1.6;
                this._subtitleOverlay.style.fontSize = `${fsSize}rem`;
                this._subtitleOverlay.classList.add('fullscreen-mode');
                
                if (window.TrvzstConfig?.debugMode) {
                    console.log(`📺 [Fullscreen] Tamaño ajustado a ${fsSize}rem`);
                }
            } else {
                // Aplicar tamaño normal desde configuración
                const regularSize = window.AdvancedSettings?.get('subtitleSizeRegular') || 1.0;
                this._subtitleOverlay.style.fontSize = `${regularSize}rem`;
                this._subtitleOverlay.classList.remove('fullscreen-mode');
                
                if (window.TrvzstConfig?.debugMode) {
                    console.log(`🖥️ [Fullscreen] Tamaño ajustado a ${regularSize}rem`);
                }
            }
        },
        
        // ═══════════════════════════════════════════════════════════
        // API PÚBLICA
        // ═══════════════════════════════════════════════════════════
        
        setCollisionPadding(padding) {
            this._collisionPadding = Math.max(0, padding);
            console.log(`⚙️ [SubtitleSystem] Padding de colisión: ${this._collisionPadding}px`);
        },
        
        forceCheck() {
            console.log('🔄 [SubtitleSystem] Forzando verificación...');
            this.checkAndAdjust();
        },
        
        getStats() {
            return {
                initialized: this._initialized,
                nuclearActive: this._nuclearActive,
                lastPosition: this._lastPosition,
                collisionPadding: this._collisionPadding,
                currentBottom: this._subtitleOverlay?.style.bottom || 'none',
                modificationAttempts: this._modificationAttempts.get(this._subtitleOverlay) || 0,
                uptime: Math.floor((Date.now() - this._startTime) / 1000)
            };
        },
        
        destroy() {
            console.log('🔄 [SubtitleSystem] Limpiando recursos...');
            
            if (this._observer) {
                this._observer.disconnect();
                this._observer = null;
            }
            
            if (this._controlObserver) {
                this._controlObserver.disconnect();
                this._controlObserver = null;
            }
            
            if (this._checkInterval) {
                clearInterval(this._checkInterval);
                this._checkInterval = null;
            }
            
            if (this._verifyInterval) {
                clearInterval(this._verifyInterval);
                this._verifyInterval = null;
            }
            
            this._initialized = false;
            this._nuclearActive = false;
            
            console.log('✅ [SubtitleSystem] Recursos liberados');
        }
    };
    
    // ═══════════════════════════════════════════════════════════
    // AUTO-INICIALIZACIÓN
    // ═══════════════════════════════════════════════════════════
    
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => {
            setTimeout(() => SubtitleSystem.init(), 600);
        });
    } else {
        setTimeout(() => SubtitleSystem.init(), 600);
    }
    
    // ═══════════════════════════════════════════════════════════
    // EXPOSICIÓN GLOBAL
    // ═══════════════════════════════════════════════════════════
    
    window.SubtitleSystem = SubtitleSystem;
    
    // Aliases para compatibilidad con código anterior
    window.SubtitleIntelligence = SubtitleSystem;
    window.SubtitleIntelligenceEnhanced = SubtitleSystem;
    
    // Función global de diagnóstico
    window.getNuclearStats = () => SubtitleSystem.getStats();
    window.subtitleSystemStats = () => SubtitleSystem.getStats();
    
    console.log('✅ SubtitleSystem cargado y listo');
    
})();
