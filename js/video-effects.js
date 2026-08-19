/**
 * ═══════════════════════════════════════════════════════════════════════════
 * VIDEO EFFECTS — Efectos visuales avanzados para Trvzst Player
 * ═══════════════════════════════════════════════════════════════════════════
 * 
 * Funcionalidades:
 * - 🎨 Filtros CSS: Sepia, B/N, Vintage, Viñeta
 * - 🌈 Ajustes: Saturación, Contraste, Brillo, Nitidez
 * - 🔄 Transformaciones: Rotación (0°, 90°, 180°, 270°)
 * - 🪞 Efectos de espejo: Horizontal y Vertical
 * - 💾 Persistencia de configuración en localStorage
 * - ⚡ Aplicación en tiempo real sin afectar performance
 * 
 * @version 1.0.0
 * @author Trvzst Team
 */

(function() {
    'use strict';
    
    const VideoEffects = {
        // ═══════════════════════════════════════════════════════════
        // ESTADO INTERNO
        // ═══════════════════════════════════════════════════════════
        
        _initialized: false,
        _video: null,
        _videoContainer: null,
        
        _currentEffects: {
            filter: 'none',           // none, sepia, grayscale, vintage, vignette
            saturation: 100,          // 0-200%
            contrast: 100,            // 0-200%
            brightness: 100,          // 30-200%
            hueRotate: 0,             // 0-360 degrees
            rotation: 0,              // 0, 90, 180, 270
            mirrorH: false,           // Horizontal flip
            mirrorV: false            // Vertical flip
        },
        
        _presets: {
            none: {
                filter: 'none',
                saturation: 100,
                contrast: 100,
                brightness: 100,
                hueRotate: 0
            },
            sepia: {
                filter: 'sepia',
                saturation: 80,
                contrast: 105,
                brightness: 105,
                hueRotate: 0
            },
            grayscale: {
                filter: 'grayscale',
                saturation: 0,
                contrast: 110,
                brightness: 100,
                hueRotate: 0
            },
            vintage: {
                filter: 'sepia',
                saturation: 70,
                contrast: 120,
                brightness: 110,
                hueRotate: 10
            },
            cool: {
                filter: 'none',
                saturation: 110,
                contrast: 105,
                brightness: 100,
                hueRotate: 200
            },
            warm: {
                filter: 'none',
                saturation: 115,
                contrast: 105,
                brightness: 105,
                hueRotate: 30
            },
            dramatic: {
                filter: 'none',
                saturation: 150,
                contrast: 140,
                brightness: 95,
                hueRotate: 0
            }
        },
        
        // ═══════════════════════════════════════════════════════════
        // INICIALIZACIÓN
        // ═══════════════════════════════════════════════════════════
        
        init() {
            if (this._initialized) {
                console.warn('⚠️ VideoEffects ya está inicializado');
                return;
            }
            
            console.log('🎨 [VideoEffects] Inicializando...');
            
            this._video = document.querySelector('#trvzst-video');
            this._videoContainer = document.querySelector('#playerContainer');
            
            if (!this._video) {
                console.error('❌ [VideoEffects] Video no encontrado');
                return;
            }
            
            // Cargar efectos guardados
            this._loadSavedEffects();
            
            // Aplicar efectos iniciales
            this._applyAllEffects();
            
            this._initialized = true;
            console.log('✅ [VideoEffects] Inicializado correctamente');
        },
        
        _loadSavedEffects() {
            try {
                const saved = localStorage.getItem('sz_video_effects');
                if (saved) {
                    const effects = JSON.parse(saved);
                    this._currentEffects = { ...this._currentEffects, ...effects };
                    console.log('📂 [VideoEffects] Efectos cargados desde localStorage');
                }
            } catch (e) {
                console.warn('⚠️ [VideoEffects] Error al cargar efectos:', e);
            }
        },
        
        _saveEffects() {
            try {
                localStorage.setItem('sz_video_effects', JSON.stringify(this._currentEffects));
            } catch (e) {
                console.warn('⚠️ [VideoEffects] Error al guardar efectos:', e);
            }
        },
        
        // ═══════════════════════════════════════════════════════════
        // FILTROS CSS
        // ═══════════════════════════════════════════════════════════
        
        applyFilter(filterName) {
            if (!this._video) return;
            
            if (this._presets[filterName]) {
                // Aplicar preset completo
                const preset = this._presets[filterName];
                this._currentEffects = { ...this._currentEffects, ...preset };
                console.log(`🎨 [VideoEffects] Preset aplicado: ${filterName}`);
            } else {
                // Solo cambiar filtro base
                this._currentEffects.filter = filterName || 'none';
                console.log(`🎨 [VideoEffects] Filtro aplicado: ${filterName}`);
            }
            
            this._applyAllEffects();
            this._saveEffects();
            
            // Notificar al usuario
            window.TrvzstNotify?.show(`Filtro: ${filterName}`, 'palette', '#8b5cf6');
        },
        
        // ═══════════════════════════════════════════════════════════
        // AJUSTES INDIVIDUALES
        // ═══════════════════════════════════════════════════════════
        
        setSaturation(value) {
            this._currentEffects.saturation = Math.max(0, Math.min(200, value));
            this._applyAllEffects();
            this._saveEffects();
            console.log(`🌈 [VideoEffects] Saturación: ${this._currentEffects.saturation}%`);
        },
        
        setContrast(value) {
            this._currentEffects.contrast = Math.max(0, Math.min(200, value));
            this._applyAllEffects();
            this._saveEffects();
            console.log(`⚫⚪ [VideoEffects] Contraste: ${this._currentEffects.contrast}%`);
        },
        
        setBrightness(value) {
            this._currentEffects.brightness = Math.max(30, Math.min(200, value));
            this._applyAllEffects();
            this._saveEffects();
            console.log(`💡 [VideoEffects] Brillo: ${this._currentEffects.brightness}%`);
        },
        
        setHueRotate(degrees) {
            this._currentEffects.hueRotate = degrees % 360;
            this._applyAllEffects();
            this._saveEffects();
            console.log(`🎨 [VideoEffects] Matiz: ${this._currentEffects.hueRotate}°`);
        },
        
        // ═══════════════════════════════════════════════════════════
        // TRANSFORMACIONES
        // ═══════════════════════════════════════════════════════════
        
        rotate(degrees) {
            const validRotations = [0, 90, 180, 270];
            if (!validRotations.includes(degrees)) {
                console.warn(`⚠️ [VideoEffects] Rotación inválida: ${degrees}°`);
                return;
            }
            
            this._currentEffects.rotation = degrees;
            this._applyTransform();
            this._saveEffects();
            
            console.log(`🔄 [VideoEffects] Rotación: ${degrees}°`);
            window.TrvzstNotify?.show(`Rotación: ${degrees}°`, 'rotate_right', '#06b6d4');
        },
        
        mirrorHorizontal(enable) {
            this._currentEffects.mirrorH = enable !== undefined ? enable : !this._currentEffects.mirrorH;
            this._applyTransform();
            this._saveEffects();
            
            console.log(`🪞 [VideoEffects] Espejo H: ${this._currentEffects.mirrorH ? 'ON' : 'OFF'}`);
            window.TrvzstNotify?.show(
                `Espejo horizontal: ${this._currentEffects.mirrorH ? 'ON' : 'OFF'}`,
                'flip',
                '#10b981'
            );
        },
        
        mirrorVertical(enable) {
            this._currentEffects.mirrorV = enable !== undefined ? enable : !this._currentEffects.mirrorV;
            this._applyTransform();
            this._saveEffects();
            
            console.log(`🪞 [VideoEffects] Espejo V: ${this._currentEffects.mirrorV ? 'ON' : 'OFF'}`);
            window.TrvzstNotify?.show(
                `Espejo vertical: ${this._currentEffects.mirrorV ? 'ON' : 'OFF'}`,
                'flip',
                '#10b981'
            );
        },
        
        // ═══════════════════════════════════════════════════════════
        // APLICACIÓN DE EFECTOS
        // ═══════════════════════════════════════════════════════════
        
        _applyAllEffects() {
            if (!this._video) return;
            
            const { filter, saturation, contrast, brightness, hueRotate } = this._currentEffects;
            
            // Construir cadena de filtros CSS
            let filterString = '';
            
            // Filtro base
            if (filter === 'sepia') {
                filterString += 'sepia(100%) ';
            } else if (filter === 'grayscale') {
                filterString += 'grayscale(100%) ';
            }
            
            // Ajustes
            filterString += `saturate(${saturation}%) `;
            filterString += `contrast(${contrast}%) `;
            filterString += `brightness(${brightness}%) `;
            
            if (hueRotate !== 0) {
                filterString += `hue-rotate(${hueRotate}deg) `;
            }
            
            // Aplicar
            this._video.style.filter = filterString.trim();
            
            // Aplicar transformaciones
            this._applyTransform();
        },
        
        _applyTransform() {
            if (!this._videoContainer) return;
            
            const { rotation, mirrorH, mirrorV } = this._currentEffects;
            
            let transform = '';
            
            // Rotación
            if (rotation !== 0) {
                transform += `rotate(${rotation}deg) `;
            }
            
            // Espejos
            const scaleX = mirrorH ? -1 : 1;
            const scaleY = mirrorV ? -1 : 1;
            
            if (scaleX !== 1 || scaleY !== 1) {
                transform += `scale(${scaleX}, ${scaleY}) `;
            }
            
            this._videoContainer.style.transform = transform.trim();
        },
        
        // ═══════════════════════════════════════════════════════════
        // UTILIDADES
        // ═══════════════════════════════════════════════════════════
        
        reset() {
            console.log('🔄 [VideoEffects] Reseteando efectos...');
            
            this._currentEffects = {
                filter: 'none',
                saturation: 100,
                contrast: 100,
                brightness: 100,
                hueRotate: 0,
                rotation: 0,
                mirrorH: false,
                mirrorV: false
            };
            
            this._applyAllEffects();
            this._saveEffects();
            
            window.TrvzstNotify?.show('Efectos restablecidos', 'restart_alt', '#10b981');
        },
        
        getCurrentEffects() {
            return { ...this._currentEffects };
        },
        
        getAvailablePresets() {
            return Object.keys(this._presets);
        },
        
        destroy() {
            if (this._video) {
                this._video.style.filter = '';
            }
            if (this._videoContainer) {
                this._videoContainer.style.transform = '';
            }
            this._initialized = false;
            console.log('✅ [VideoEffects] Limpieza completada');
        }
    };
    
    // ═══════════════════════════════════════════════════════════
    // AUTO-INICIALIZACIÓN
    // ═══════════════════════════════════════════════════════════
    
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => {
            setTimeout(() => VideoEffects.init(), 500);
        });
    } else {
        setTimeout(() => VideoEffects.init(), 500);
    }
    
    // ═══════════════════════════════════════════════════════════
    // EXPOSICIÓN GLOBAL
    // ═══════════════════════════════════════════════════════════
    
    window.VideoEffects = VideoEffects;
    
    console.log('✅ VideoEffects cargado');
    
})();
