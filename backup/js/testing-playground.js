/* ============================================================
   TESTING PLAYGROUND — Reescritura completa v3.0
   · Notificaciones con selector de color, icono y formato
   · Subtítulos personalizados (VTT/SRT/ASS con upload)
   · Video/Audio externo (URL + archivo local)
   · Logs de resultados
   · Restauración del estado original
   · Modal más ancho (720px) con mejor organización
   ============================================================ */

class TestingPlayground {
    constructor() {
        this.originalState = {
            videoSrc: null,
            videoTitle: '',
            videoDesc: '',
            videoSource: 'local', // NUEVO: Fuente actual
            subtitles: [],
            notifyDefaults: {
                color: localStorage.getItem('sz_notify_test_color') || '#f59e0b',
                text: localStorage.getItem('sz_notify_test_text') || 'Esto es una prueba',
                icon: localStorage.getItem('sz_notify_test_icon') || 'info',
                iconFormat: localStorage.getItem('sz_notify_test_icon_format') || 'material-icons-round'
            }
        };
        
        this.currentSubtitleTrack = null;
        this.currentVideoOverride = false;
                this._localFileUrl = null; // Blob URL del archivo local (revocar al cambiar de medio)
        this._selectedFile = null; // Archivo de video/audio seleccionado
        this._fileLabel = null; // Referencia al label del input
        this._customThumbnail = null; // NUEVO: Thumbnail personalizado
        
        this.init();
    }

    init() {
        // Guardar estado original del video
        const video = document.querySelector('#trvzst-video');
        if (video) {
            this.originalState.videoSrc = video.src || video.querySelector('source')?.src || '';
            this.originalState.videoTitle = window.CURRENT_VIDEO?.title || '';
            this.originalState.videoDesc = window.CURRENT_VIDEO?.desc || '';
            this.originalState.videoSource = localStorage.getItem('sz_video_source') || 'local';
            
            // Guardar subtítulos originales
            const tracks = video.querySelectorAll('track');
            this.originalState.subtitles = Array.from(tracks).map(track => ({
                kind: track.kind,
                label: track.label,
                srclang: track.srclang,
                src: track.src,
                default: track.default
            }));
        }

        this.attachEventListeners();
        this.loadSavedPreferences();
        
        // NUEVO: Actualizar debug cuando se abra el modal
        document.querySelector('#testingModal')?.addEventListener('show', () => {
            this.updateDebugInfo();
        });
    }

    attachEventListeners() {
        // --- NOTIFICACIONES ---
        const notifyBtn = document.querySelector('#testNotifyBtn');
        const notifyMsg = document.querySelector('#testNotifyMsg');
        const notifyColor = document.querySelector('#testNotifyColor');
        const notifyIcon = document.querySelector('#testNotifyIcon');
        const notifyIconFormat = document.querySelector('#testNotifyIconFormat');
        const notifyIconPreview = document.querySelector('#testNotifyIconPreviewIcon');

        // Enviar notificación
        notifyBtn?.addEventListener('click', () => {
            const msg = notifyMsg?.value || 'Prueba';
            const color = notifyColor?.value || '#f59e0b';
            const icon = notifyIcon?.value || 'info';
            const iconFormat = notifyIconFormat?.value || 'material-icons-round';

            this.sendTestNotification(msg, color, icon, iconFormat);
        });

        // Actualizar preview del icono en tiempo real
        notifyIcon?.addEventListener('input', () => {
            if (notifyIconPreview) {
                notifyIconPreview.textContent = notifyIcon.value || 'info';
            }
        });

        notifyIconFormat?.addEventListener('change', () => {
            if (notifyIconPreview) {
                notifyIconPreview.className = notifyIconFormat.value;
            }
        });

        // Botones de guardado
        document.querySelector('#testNotifySaveColor')?.addEventListener('click', () => {
            const color = notifyColor?.value;
            if (color) {
                localStorage.setItem('sz_notify_test_color', color);
                this.logResult('✅ Color guardado como predeterminado');
            }
        });

        document.querySelector('#testNotifySaveText')?.addEventListener('click', () => {
            const text = notifyMsg?.value;
            if (text) {
                localStorage.setItem('sz_notify_test_text', text);
                this.logResult('✅ Texto guardado como predeterminado');
            }
        });

        document.querySelector('#testNotifySaveIcon')?.addEventListener('click', () => {
            const icon = notifyIcon?.value;
            if (icon) {
                localStorage.setItem('sz_notify_test_icon', icon);
                this.logResult('✅ Icono guardado como predeterminado');
            }
        });

        document.querySelector('#testNotifySaveFormat')?.addEventListener('click', () => {
            const format = notifyIconFormat?.value;
            if (format) {
                localStorage.setItem('sz_notify_test_icon_format', format);
                this.logResult('✅ Formato de icono guardado');
            }
        });

        // --- SUBTÍTULOS ---
        document.querySelector('#testSubsApply')?.addEventListener('click', () => {
            const content = document.querySelector('#testSubsContent')?.value;
            if (content && content.trim()) {
                this.applyCustomSubtitles(content);
            } else {
                this.logResult('⚠️ Escribe o carga el contenido del subtítulo');
            }
        });

        document.querySelector('#testSubsFile')?.addEventListener('change', (e) => {
            const file = e.target.files[0];
            if (file) {
                this.loadSubtitleFile(file);
            }
        });

        // --- VIDEO EXTERNO (archivo local) ---
        const fileInput = document.querySelector('#testVideoFile');
        const fileLabel = fileInput?.closest('label') || document.querySelector('label[for="testVideoFile"]');
        this._fileLabel = fileLabel;

        fileInput?.addEventListener('change', (e) => {
            const file = e.target.files[0];
            if (file) {
                this._selectedFile = file;
                
                // Actualizar label con el nombre del archivo
                if (fileLabel) {
                    const span = fileLabel.querySelector('span') || fileLabel;
                    span.textContent = `📁 ${file.name}`;
                }
                
                // Rellenar título si está vacío
                const titleInput = document.querySelector('#testVideoTitle');
                if (titleInput && !titleInput.value) {
                    titleInput.value = file.name.replace(/\.[^.]+$/, '');
                }
                
                // Mostrar en resultado
                this.logResult(`📎 Archivo seleccionado: ${file.name} (${this.formatFileSize(file.size)})`);
            } else {
                this._selectedFile = null;
                if (fileLabel) {
                    const span = fileLabel.querySelector('span') || fileLabel;
                    span.textContent = '📁 Archivo local';
                }
                this.logResult('📎 Selección cancelada');
            }
        });

        // Botón "Cargar archivo"
        document.querySelector('#testVideoApply')?.addEventListener('click', () => {
            const file = this._selectedFile;
            
            if (!file) {
                this.logResult('⚠️ Selecciona un archivo de video o audio primero.');
                if (window.showTrvzstNotify) {
                    window.showTrvzstNotify('Selecciona un archivo de video o audio', 'error', 2000);
                }
                return;
            }

            // Validar tipo MIME
            const validTypes = ['video/', 'audio/'];
            const isValid = validTypes.some(t => file.type.startsWith(t));
            
            if (!isValid && file.type) {
                this.logResult(`❌ El archivo "${file.name}" no es un formato de video o audio soportado.`);
                if (window.showTrvzstNotify) {
                    window.showTrvzstNotify('Formato no soportado', 'error', 2000);
                }
                return;
            }

            const title = document.querySelector('#testVideoTitle')?.value || file.name.replace(/\.[^.]+$/, '');
            const desc = document.querySelector('#testVideoDesc')?.value || '';

            this.loadExternalVideo(file, title, desc);
        });

        // Botón "Limpiar"
        document.querySelector('#testVideoClear')?.addEventListener('click', () => {
            this._selectedFile = null;
            if (fileInput) fileInput.value = '';
            if (fileLabel) {
                const span = fileLabel.querySelector('span') || fileLabel;
                span.textContent = '📁 Archivo local';
            }
            const titleInput = document.querySelector('#testVideoTitle');
            if (titleInput) titleInput.value = '';
            this.logResult('🧹 Selección limpiada');
        });

        document.querySelector('#testVideoUrlApply')?.addEventListener('click', () => {
            const url = document.querySelector('#testVideoUrl')?.value;
            const title = document.querySelector('#testVideoTitle')?.value || 'Video externo';
            const desc = document.querySelector('#testVideoDesc')?.value || '';

            if (url && url.trim()) {
                this.logResult(`🔗 URL recibida: ${url.trim()}`);
                
                // Check if it's a YouTube URL
                const youtubeId = this.extractYouTubeID(url.trim());
                this.logResult(`🔍 Detección YouTube: ${youtubeId ? `ID encontrado: ${youtubeId}` : 'No es YouTube'}`);
                
                if (youtubeId) {
                    this.loadYouTubeVideo(url.trim(), title, desc);
                } else {
                    this.loadExternalVideoUrl(url.trim(), title, desc);
                }
            } else {
                this.logResult('⚠️ Ingresa una URL válida');
            }
        });

        // --- RESET ---
        document.querySelector('#testResetBtn')?.addEventListener('click', () => {
            this.restoreOriginal();
        });
        
        // --- UTILIDADES AVANZADAS ---
        document.querySelector('#testSubStatsBtn')?.addEventListener('click', () => {
            this.showSubtitleDebugInfo();
        });
        
        document.querySelector('#testExportSubsBtn')?.addEventListener('click', () => {
            this.exportCurrentSubtitles();
        });
        
        document.querySelector('#testParserInfoBtn')?.addEventListener('click', () => {
            if (window.AdvancedSubtitleParser) {
                const info = window.AdvancedSubtitleParser.getSupportedFormats();
                let msg = `📚 Advanced Subtitle Parser v${info.version}<br><br>`;
                msg += `<b>Formatos soportados (${info.formats.length}):</b><br>`;
                info.formats.forEach(f => {
                    msg += `• <b>${f.name}</b> ${f.extension}<br>`;
                    msg += `  ${f.description}<br>`;
                });
                this.logResult(msg);
            } else {
                this.logResult('❌ Parser de subtítulos no disponible');
            }
        });
        
        document.querySelector('#testConvertASSBtn')?.addEventListener('click', () => {
            this.convertASSToVTT();
        });
        
        // --- ATAJOS DE TECLADO ---
        this.setupKeyboardShortcuts();
    }
    
    setupKeyboardShortcuts() {
        document.addEventListener('keydown', (e) => {
            // Solo funcionar si el modal está abierto
            const modal = document.querySelector('#testingModal');
            if (!modal || !modal.classList.contains('show')) return;
            
            // Ctrl/Cmd + tecla
            const isMod = e.ctrlKey || e.metaKey;
            
            if (isMod && e.key === 'n') {
                e.preventDefault();
                document.querySelector('#testNotifyBtn')?.click();
                this.logResult('⌨️ Atajo: Ctrl+N - Enviar notificación');
            } else if (isMod && e.key === 's') {
                e.preventDefault();
                document.querySelector('#testSubStatsBtn')?.click();
                this.logResult('⌨️ Atajo: Ctrl+S - Ver stats subtítulos');
            } else if (isMod && e.key === 'e') {
                e.preventDefault();
                document.querySelector('#testExportSubsBtn')?.click();
                this.logResult('⌨️ Atajo: Ctrl+E - Exportar subtítulos');
            } else if (isMod && e.key === 'i') {
                e.preventDefault();
                document.querySelector('#testParserInfoBtn')?.click();
                this.logResult('⌨️ Atajo: Ctrl+I - Info del parser');
            } else if (isMod && e.key === 't') {
                e.preventDefault();
                document.querySelector('#testConvertASSBtn')?.click();
                this.logResult('⌨️ Atajo: Ctrl+T - Convertir ASS a VTT');
            } else if (isMod && e.key === 'r') {
                e.preventDefault();
                document.querySelector('#testResetBtn')?.click();
                this.logResult('⌨️ Atajo: Ctrl+R - Restaurar original');
            }
        });
    }

    loadSavedPreferences() {
        // Cargar preferencias guardadas
        const notifyColor = document.querySelector('#testNotifyColor');
        const notifyMsg = document.querySelector('#testNotifyMsg');
        const notifyIcon = document.querySelector('#testNotifyIcon');
        const notifyIconFormat = document.querySelector('#testNotifyIconFormat');
        const notifyIconPreview = document.querySelector('#testNotifyIconPreviewIcon');

        if (notifyColor) notifyColor.value = this.originalState.notifyDefaults.color;
        if (notifyMsg) notifyMsg.value = this.originalState.notifyDefaults.text;
        if (notifyIcon) notifyIcon.value = this.originalState.notifyDefaults.icon;
        if (notifyIconFormat) notifyIconFormat.value = this.originalState.notifyDefaults.iconFormat;
        
        if (notifyIconPreview) {
            notifyIconPreview.textContent = this.originalState.notifyDefaults.icon;
            notifyIconPreview.className = this.originalState.notifyDefaults.iconFormat;
        }
    }

    sendTestNotification(message, color, icon, iconFormat) {
        // Usar el sistema de notificaciones del reproductor
        if (window.showTrvzstNotify) {
            window.showTrvzstNotify(message, 'custom', 3000, {
                color: color,
                icon: icon,
                iconClass: iconFormat
            });
            this.logResult(`📣 Notificación enviada: "${message}"`);
        } else {
            // Fallback: crear notificación manual
            this.createManualNotification(message, color, icon, iconFormat);
            this.logResult(`📣 Notificación manual enviada: "${message}"`);
        }
    }

    createManualNotification(message, color, icon, iconFormat) {
        try {
            const container = document.querySelector('#notify-container') || document.body;
            
            const notif = document.createElement('div');
            notif.className = 'notification enhanced-notify';
            notif.style.cssText = `
                position: fixed;
                top: 80px;
                right: 20px;
                background: ${color};
                color: white;
                padding: 14px 20px;
                border-radius: 14px;
                box-shadow: 
                    0 12px 32px rgba(0,0,0,0.4),
                    0 0 0 1px rgba(255,255,255,0.15) inset;
                backdrop-filter: blur(12px);
                display: flex;
                align-items: center;
                gap: 12px;
                z-index: 10000;
                animation: slideInRight 0.4s cubic-bezier(0.34, 1.56, 0.64, 1);
                font-size: 0.9rem;
                font-weight: 500;
                max-width: 380px;
                transform-origin: right center;
                transition: all 0.3s ease;
            `;
            
            notif.innerHTML = `
                <span class="${iconFormat}" style="font-size: 1.4rem; flex-shrink: 0;">${icon}</span>
                <span style="flex: 1;">${this.escapeHtml(message)}</span>
            `;
            
            // Hover effect
            notif.addEventListener('mouseenter', () => {
                notif.style.transform = 'translateX(-4px) scale(1.02)';
                notif.style.boxShadow = '0 16px 40px rgba(0,0,0,0.5), 0 0 0 1px rgba(255,255,255,0.2) inset';
            });
            
            notif.addEventListener('mouseleave', () => {
                notif.style.transform = '';
                notif.style.boxShadow = '0 12px 32px rgba(0,0,0,0.4), 0 0 0 1px rgba(255,255,255,0.15) inset';
            });
            
            // Click para cerrar
            notif.addEventListener('click', () => {
                notif.style.animation = 'slideOutRight 0.3s ease';
                setTimeout(() => notif.remove(), 300);
            });
            
            container.appendChild(notif);
            
            // Auto-cerrar con animación
            setTimeout(() => {
                if (notif.parentNode) {
                    notif.style.animation = 'slideOutRight 0.3s ease';
                    setTimeout(() => {
                        if (notif.parentNode) notif.remove();
                    }, 300);
                }
            }, 4000);
            
            // Añadir keyframes si no existen
            if (!document.getElementById('manualNotifyStyles')) {
                const style = document.createElement('style');
                style.id = 'manualNotifyStyles';
                style.textContent = `
                    @keyframes slideInRight {
                        from {
                            opacity: 0;
                            transform: translateX(100px) scale(0.9);
                        }
                        to {
                            opacity: 1;
                            transform: translateX(0) scale(1);
                        }
                    }
                    @keyframes slideOutRight {
                        from {
                            opacity: 1;
                            transform: translateX(0) scale(1);
                        }
                        to {
                            opacity: 0;
                            transform: translateX(100px) scale(0.9);
                        }
                    }
                `;
                document.head.appendChild(style);
            }
        } catch (error) {
            console.error('[TestingPlayground] Error al crear notificación manual:', error);
            // Fallback simple
            alert(`${icon} ${message}`);
        }
    }

    applyCustomSubtitles(content) {
        const video = document.querySelector('#trvzst-video');
        if (!video) {
            this.logResult('❌ Elemento de video/audio no encontrado');
            return;
        }

        try {
            // Detectar tipo de medio de forma más precisa
            const isAudio = this.isAudioMedia(video);

            // Detectar formato del subtítulo
            const format = this.detectSubtitleFormat(content);
            const formatInfo = this.getFormatInfo(format);
            this.logResult(`🔍 Formato detectado: ${format.toUpperCase()} - ${formatInfo.description}`);
            this.logResult(`📋 Medio: ${isAudio ? 'Audio' : 'Video'} | Conversión: ${formatInfo.needsConversion ? 'Sí' : 'No'}`);
            
            
            // Convertir a VTT si es necesario
            let vttContent = content;
            // Primero delegar en el parser avanzado (corregido) si está disponible
            if (format !== 'vtt' && format !== 'unknown' && window.AdvancedSubtitleParser?.convertToVTT) {
                try {
                    const converted = window.AdvancedSubtitleParser.convertToVTT(content, format);
                    if (converted && converted.includes('-->')) {
                        vttContent = converted;
                        this.logResult(`🔄 Convertido de ${format.toUpperCase()} a VTT (parser avanzado)`);
                    }
                } catch (e) {
                    this.logResult(`⚠️ Parser avanzado falló (${e.message}) — usando conversión clásica`);
                }
            }
            if (format === 'srt' && vttContent === content) {
                vttContent = this.convertSrtToVtt(content);
                this.logResult('🔄 Convertido de SRT a VTT (clásico)');
            } else if (format === 'ass' && vttContent === content) {
                vttContent = this.convertAssToVtt(content);
                this.logResult('🔄 Convertido de ASS/SSA a VTT (clásico)');
            } else if (format === 'ttml' && vttContent === content) {
                vttContent = this.convertTtmlToVtt(content);
                this.logResult('🔄 Convertido de TTML a VTT (clásico)');
            }

            // Asegurar que tiene encabezado WEBVTT
            if (!vttContent.trim().startsWith('WEBVTT')) {
                vttContent = 'WEBVTT\n\n' + vttContent;
            }

            // Crear blob URL con tipo MIME correcto
            const blob = new Blob([vttContent], { type: 'text/vtt;charset=utf-8' });
            const blobUrl = URL.createObjectURL(blob);

            // Limpiar track anterior
            if (this.currentSubtitleTrack) {
                try {
                    // Limpiar el blobUrl anterior
                    if (this.currentSubtitleTrack._blobUrl) {
                        URL.revokeObjectURL(this.currentSubtitleTrack._blobUrl);
                    }
                    // Deshabilitar el track antes de removerlo
                    if (this.currentSubtitleTrack.track) {
                        this.currentSubtitleTrack.track.mode = 'disabled';
                    }
                    this.currentSubtitleTrack.remove();
                } catch (e) {
                    console.warn('Error limpiando track anterior:', e);
                }
                this.currentSubtitleTrack = null;
            }

            // Deshabilitar todos los tracks existentes
            if (video.textTracks && video.textTracks.length > 0) {
                for (let i = 0; i < video.textTracks.length; i++) {
                    video.textTracks[i].mode = 'disabled';
                }
            }

            // Crear nuevo track
            const track = document.createElement('track');
            track.kind = 'subtitles';
            track.label = 'Subtítulo Personalizado';
            track.srclang = 'custom';
            track.src = blobUrl;
            track.default = true;
            track._blobUrl = blobUrl; // Guardar referencia para limpieza
            track._isCustomSubtitle = true; // Marcar como subtítulo personalizado

            // Para audio, asegurar que el overlay existe ANTES de cargar el track
            if (isAudio) {
                this.ensureSubtitleOverlayForAudio();
            }

            // Manejadores de eventos
            track.addEventListener('load', () => {
                this.logResult('✅ Subtítulos cargados correctamente');
                
                // Forzar activación del track
                if (track.track) {
                    track.track.mode = 'showing';
                    
                    // Log de cues cargados
                    const cueCount = track.track.cues ? track.track.cues.length : 0;
                    this.logResult(`📝 ${cueCount} cues de subtítulos disponibles`);
                    
                    // DEBUG: Mostrar primer cue
                    if (track.track.cues && track.track.cues.length > 0) {
                        const firstCue = track.track.cues[0];
                        console.log('[DEBUG] Primer cue:', {
                            start: firstCue.startTime,
                            end: firstCue.endTime,
                            text: firstCue.text
                        });
                    }
                    
                    // Habilitar subtítulos en PlayerControls si existe
                    if (window.PlayerControls) {
                        window.PlayerControls.subtitlesEnabled = true;
                        window.PlayerControls.updateSubtitleButtons?.();
                        
                        // Registrar el track en PlayerControls
                        if (!window.PlayerControls.subtitleTracks.includes(track)) {
                            window.PlayerControls.subtitleTracks.push(track);
                            window.PlayerControls.currentSubtitleIndex = window.PlayerControls.subtitleTracks.length - 1;
                        }
                        
                        // Iniciar polling de subtítulos
                        window.PlayerControls._startSubsPolling?.();
                    }
                    
                    // Para audio, forzar visibilidad del overlay
                    if (isAudio) {
                        const overlay = document.querySelector('#subtitleOverlay');
                        if (overlay) {
                            overlay.style.display = '';
                            overlay.classList.add('visible');
                            this.logResult('✅ Overlay de subtítulos activado para audio');
                        }
                    }
                }
            });

            track.addEventListener('error', (e) => {
                this.logResult('❌ Error al cargar el track de subtítulos');
                console.error('Track error:', e);
                
                // Fallback: intentar inyectar cues manualmente
                this.injectCuesManually(track, vttContent);
            });

            // Añadir al video/audio
            video.appendChild(track);
            this.currentSubtitleTrack = track;

            // Activar inmediatamente (backup por si el evento load no se dispara)
            setTimeout(() => {
                if (track.track) {
                    track.track.mode = 'showing';
                    
                    // DEBUG: Verificar overlay
                    const overlay = document.querySelector('#subtitleOverlay');
                    console.log('[DEBUG] Subtitle overlay:', {
                        exists: !!overlay,
                        display: overlay?.style.display,
                        visible: overlay?.classList.contains('visible'),
                        innerHTML: overlay?.innerHTML.substring(0, 100)
                    });
                    
                    // Forzar overlay visible
                    if (overlay) {
                        overlay.style.display = '';
                        overlay.classList.add('visible');
                    }
                    
                    // CRÍTICO: Mover video al primer cue para que haya algo que mostrar
                    if (track.track.cues && track.track.cues.length > 0 && video) {
                        const firstCue = track.track.cues[0];
                        video.currentTime = firstCue.startTime + 0.1; // Justo después del inicio del primer cue
                        console.log('[DEBUG] Video movido a tiempo:', firstCue.startTime);
                    }
                    
                    // Forzar renderizado inicial si hay PlayerControls
                    if (window.PlayerControls) {
                        // Activar subtítulos en PlayerControls
                        window.PlayerControls.subtitlesEnabled = true;
                        window.PlayerControls.updateSubtitleButtons?.();
                        
                        // DEBUG: Verificar estado
                        console.log('[DEBUG] PlayerControls:', {
                            enabled: window.PlayerControls.subtitlesEnabled,
                            trackCount: window.PlayerControls.subtitleTracks?.length,
                            currentIndex: window.PlayerControls.currentSubtitleIndex
                        });
                        
                        // Forzar inicio del polling (incluso si el video está pausado)
                        window.PlayerControls._startSubsPolling?.();
                        
                        // CRÍTICO: Modificar el polling para que SIEMPRE renderice durante los primeros 5 segundos
                        const originalStopPolling = window.PlayerControls._stopSubsPolling;
                        let forceRenderCount = 0;
                        const maxForceRenders = 50; // 5 segundos a 10fps
                        
                        const forceRenderInterval = setInterval(() => {
                            if (forceRenderCount++ < maxForceRenders) {
                                // Renderizar forzosamente
                                if (window.PlayerControls.renderCustomSubtitles && track.track) {
                                    window.PlayerControls.renderCustomSubtitles(track);
                                    
                                    // Verificar que el overlay tenga contenido
                                    if (forceRenderCount % 10 === 0) { // Cada segundo
                                        const overlay = document.querySelector('#subtitleOverlay');
                                        console.log(`[DEBUG] Render #${forceRenderCount}: overlay length = ${overlay?.innerHTML?.length || 0}`);
                                    }
                                }
                            } else {
                                clearInterval(forceRenderInterval);
                                console.log('[DEBUG] Render forzado completado después de', maxForceRenders, 'intentos');
                            }
                        }, 100); // Cada 100ms
                    }
                    
                    // Para audio, verificar que el overlay sea visible
                    if (isAudio) {
                        const overlay = document.querySelector('#subtitleOverlay');
                        if (overlay && !overlay.classList.contains('visible')) {
                            overlay.classList.add('visible');
                        }
                    }
                }
                
                this.logResult(`✅ Subtítulos ${format.toUpperCase()} aplicados a ${isAudio ? 'audio' : 'video'}`);
            }, 150);

            // Para video externo (de URL o archivo), asegurar integración completa
            if (this.currentVideoOverride && window.PlayerControls) {
                window.PlayerControls.resetSubtitles({ fullReset: false });
            }

        } catch (error) {
            this.logResult(`❌ Error al aplicar subtítulos: ${error.message}`);
            console.error('[TestingPlayground] Error en applyCustomSubtitles:', error);
        }
    }

    isAudioMedia(video) {
        // Detectar si el medio es audio de forma más completa
        if (video.tagName === 'AUDIO') return true;
        if (window.PlayerState?.audioMode) return true;
        
        // Verificar extensión del src
        const src = video.src || video.currentSrc || '';
        if (src) {
            const audioExtensions = ['.mp3', '.m4a', '.ogg', '.wav', '.flac', '.aac', '.opus', '.weba'];
            if (audioExtensions.some(ext => src.toLowerCase().endsWith(ext))) {
                return true;
            }
        }
        
        // Verificar si el video tiene dimensiones (si está cargado)
        if (video.readyState >= 1) {
            if (video.videoWidth === 0 || video.videoHeight === 0) {
                return true;
            }
        }
        
        // Verificar clase CSS del contenedor
        const playerContainer = document.getElementById('playerContainer');
        if (playerContainer?.classList.contains('audio-only-interface')) {
            return true;
        }
        
        return false;
    }

    injectCuesManually(track, vttContent) {
        // Fallback: inyectar cues manualmente si el track.load falla
        try {
            if (!track.track) return;
            
            const lines = vttContent.split(/\r?\n/);
            let i = 0;
            
            // Saltar encabezado WEBVTT
            while (i < lines.length && !lines[i].includes('-->')) i++;
            
            while (i < lines.length) {
                // Saltar líneas vacías y notas
                while (i < lines.length && (lines[i].trim() === '' || lines[i].startsWith('NOTE'))) i++;
                if (i >= lines.length) break;
                
                // Buscar línea de tiempo
                const timeLine = lines[i];
                const timeMatch = timeLine.match(/(\d{2}:\d{2}:\d{2}\.\d{3})\s*-->\s*(\d{2}:\d{2}:\d{2}\.\d{3})/);
                
                if (!timeMatch) {
                    i++;
                    continue;
                }
                
                const start = this.parseVTTTime(timeMatch[1]);
                const end = this.parseVTTTime(timeMatch[2]);
                i++;
                
                // Recoger texto del cue
                const textLines = [];
                while (i < lines.length && lines[i].trim() !== '') {
                    textLines.push(lines[i]);
                    i++;
                }
                
                const cueText = textLines.join('\n').trim();
                if (cueText) {
                    try {
                        track.track.addCue(new VTTCue(start, end, cueText));
                    } catch (e) {
                        console.warn('Error añadiendo cue:', e);
                    }
                }
            }
            
            this.logResult(`✅ ${track.track.cues?.length || 0} cues inyectados manualmente`);
            track.track.mode = 'showing';
            
        } catch (error) {
            console.error('Error inyectando cues manualmente:', error);
        }
    }

    parseVTTTime(timeStr) {
        // Parsear tiempo VTT: HH:MM:SS.mmm
        const parts = timeStr.split(':');
        const hours = parseInt(parts[0]) || 0;
        const minutes = parseInt(parts[1]) || 0;
        const secondsParts = parts[2].split('.');
        const seconds = parseInt(secondsParts[0]) || 0;
        const milliseconds = parseInt(secondsParts[1]) || 0;
        
        return hours * 3600 + minutes * 60 + seconds + milliseconds / 1000;
    }

    ensureSubtitleOverlayForAudio() {
        // Asegurar que existe el overlay de subtítulos para modo audio
        let overlay = document.querySelector('#subtitleOverlay');
        
        if (!overlay) {
            overlay = document.createElement('div');
            overlay.id = 'subtitleOverlay';
            overlay.className = 'subtitle-overlay';
            overlay.setAttribute('role', 'region');
            overlay.setAttribute('aria-label', 'Subtítulos');
            overlay.setAttribute('aria-live', 'assertive');
            overlay.setAttribute('aria-atomic', 'true');
            
            const playerContainer = document.querySelector('#playerContainer');
            if (playerContainer) {
                playerContainer.appendChild(overlay);
                this.logResult('✅ Overlay de subtítulos creado dentro del player container');
            } else {
                // Fallback: añadir al body pero con posicionamiento fijo
                document.body.appendChild(overlay);
                this.logResult('⚠️ Overlay de subtítulos creado en body (fallback)');
            }
        }
        
        // Asegurar que está visible y posicionado correctamente
        const isInPlayerContainer = overlay.closest('#playerContainer');
        
        if (isInPlayerContainer) {
            // Posicionamiento absoluto dentro del contenedor
            overlay.style.cssText = `
                position: absolute;
                bottom: 100px;
                left: 50%;
                transform: translateX(-50%);
                max-width: 85%;
                width: auto;
                text-align: center;
                z-index: var(--z-controls, 10);
                pointer-events: none;
                display: block;
            `;
        } else {
            // Posicionamiento fijo si está en el body
            overlay.style.cssText = `
                position: fixed;
                bottom: 120px;
                left: 50%;
                transform: translateX(-50%);
                max-width: 85%;
                width: auto;
                text-align: center;
                z-index: 1000;
                pointer-events: none;
                display: block;
            `;
        }
        
        // Verificar que el overlay tenga los estilos CSS correctos
        if (!overlay.classList.contains('subtitle-overlay')) {
            overlay.classList.add('subtitle-overlay');
        }
        
        return overlay;
    }

    loadSubtitleFile(file) {
        const reader = new FileReader();
        reader.onload = (e) => {
            const content = e.target.result;
            document.querySelector('#testSubsContent').value = content;
            this.logResult(`✅ Archivo cargado: ${file.name}`);
        };
        reader.onerror = () => {
            this.logResult(`❌ Error al leer archivo: ${file.name}`);
        };
        reader.readAsText(file);
    }

    detectSubtitleFormat(content) {
        // Usar el parser avanzado si está disponible
        if (window.AdvancedSubtitleParser) {
            return window.AdvancedSubtitleParser.detectFormat(content);
        }
        
        // Fallback: detección básica
        const trimmed = content.trim();
        
        // VTT
        if (trimmed.startsWith('WEBVTT')) return 'vtt';
        
        // SRT (números seguidos de timestamps)
        if (/^\d+\s*\n\d{2}:\d{2}:\d{2}[,\.]\d{3}\s*-->\s*\d{2}:\d{2}:\d{2}[,\.]\d{3}/m.test(trimmed)) {
            return 'srt';
        }
        
        // ASS/SSA
        if (trimmed.includes('[Script Info]') || 
            trimmed.includes('[V4+ Styles]') || 
            trimmed.includes('[Events]')) {
            return 'ass';
        }
        
        // TTML/DFXP
        if (trimmed.includes('<tt ') || 
            trimmed.includes('<tt>') || 
            trimmed.includes('<?xml') && trimmed.includes('ttml')) {
            return 'ttml';
        }
        
        return 'unknown';
    }
    
    /**
     * Obtiene información detallada sobre el formato de subtítulo
     */
    getFormatInfo(format) {
        // Usar la API del parser avanzado si está disponible
        if (window.AdvancedSubtitleParser) {
            const supportedFormats = window.AdvancedSubtitleParser.getSupportedFormats();
            const formatData = supportedFormats.formats.find(f => 
                f.name.toLowerCase() === format.toLowerCase() || 
                f.extension === `.${format}`
            );
            
            if (formatData) {
                return {
                    name: formatData.name,
                    description: formatData.description,
                    needsConversion: format !== 'vtt',
                    features: formatData.features
                };
            }
        }
        
        // Fallback a definiciones locales
        const formats = {
            'vtt': {
                name: 'WebVTT',
                description: 'Web Video Text Tracks (nativo)',
                needsConversion: false,
                features: ['Estilos', 'Posicionamiento', 'Metadata']
            },
            'srt': {
                name: 'SubRip',
                description: 'SubRip Text (más común)',
                needsConversion: true,
                features: ['HTML básico', 'Formato simple']
            },
            'ass': {
                name: 'ASS/SSA',
                description: 'Advanced SubStation Alpha',
                needsConversion: true,
                features: ['Estilos avanzados', 'Colores', 'Fuentes', 'Efectos']
            },
            'ssa': {
                name: 'SSA',
                description: 'SubStation Alpha v4',
                needsConversion: true,
                features: ['Estilos', 'Colores', 'Posicionamiento']
            },
            'sbv': {
                name: 'SubViewer',
                description: 'YouTube subtitle format',
                needsConversion: true,
                features: ['Formato simple', 'Multi-línea']
            },
            'microdvd': {
                name: 'MicroDVD',
                description: 'Frame-based subtitles',
                needsConversion: true,
                features: ['Basado en frames', 'Formatos básicos']
            },
            'ttml': {
                name: 'TTML',
                description: 'Timed Text Markup Language',
                needsConversion: true,
                features: ['XML-based', 'Estilos CSS']
            },
            'unknown': {
                name: 'Desconocido',
                description: 'Formato no reconocido',
                needsConversion: false,
                features: []
            }
        };
        
        return formats[format] || formats['unknown'];
    }

    convertSrtToVtt(srt) {
        // Usar el parser avanzado si está disponible
        if (window.AdvancedSubtitleParser) {
            try {
                return window.AdvancedSubtitleParser.convertToVTT(srt, 'srt');
            } catch (error) {
                console.error('[TestingPlayground] Error con parser avanzado, usando fallback:', error);
            }
        }
        
        // Fallback: conversión básica
        try {
            let vtt = 'WEBVTT\n\n';
            
            // Limpiar BOM y espacios
            srt = srt.replace(/^\uFEFF/, '').trim();
            
            // Reemplazar comas por puntos en timestamps
            let converted = srt.replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2');
            
            // Eliminar números de secuencia duplicados que puedan causar problemas
            const lines = converted.split('\n');
            const cleanedLines = [];
            
            for (let i = 0; i < lines.length; i++) {
                const line = lines[i].trim();
                
                // Si es solo un número (índice de subtítulo), omitirlo en VTT
                if (/^\d+$/.test(line) && i + 1 < lines.length && 
                    /\d{2}:\d{2}:\d{2}.\d{3}\s*-->\s*\d{2}:\d{2}:\d{2}.\d{3}/.test(lines[i + 1])) {
                    continue;
                }
                
                cleanedLines.push(line);
            }
            
            vtt += cleanedLines.join('\n');
            return vtt;
        } catch (error) {
            console.error('[TestingPlayground] Error convirtiendo SRT:', error);
            return 'WEBVTT\n\n' + srt;
        }
    }

    convertAssToVtt(ass) {
        // Usar el parser avanzado si está disponible (mucho más completo)
        if (window.AdvancedSubtitleParser) {
            try {
                return window.AdvancedSubtitleParser.convertToVTT(ass, 'ass');
            } catch (error) {
                console.error('[TestingPlayground] Error con parser avanzado ASS, usando fallback:', error);
            }
        }
        
        // Fallback: conversión básica
        try {
            let vtt = 'WEBVTT\n\n';
            const lines = ass.split('\n');
            let counter = 1;
            
            for (const line of lines) {
                if (line.startsWith('Dialogue:')) {
                    try {
                        const parts = line.substring(9).split(','); // Remover 'Dialogue:'
                        
                        if (parts.length >= 10) {
                            // ASS format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
                            const start = this.convertAssTimeToVtt(parts[1].trim());
                            const end = this.convertAssTimeToVtt(parts[2].trim());
                            const text = parts.slice(9).join(',')
                                .replace(/\\N/g, '\n')  // Nueva línea
                                .replace(/\\n/g, '\n')  // Nueva línea alternativa
                                .replace(/\{[^}]+\}/g, '')  // Eliminar tags de estilo
                                .trim();
                            
                            if (text && start && end) {
                                vtt += `${counter}\n`;
                                vtt += `${start} --> ${end}\n`;
                                vtt += `${text}\n\n`;
                                counter++;
                            }
                        }
                    } catch (e) {
                        console.warn('Error procesando línea ASS:', line, e);
                    }
                }
            }
            
            return vtt;
        } catch (error) {
            console.error('[TestingPlayground] Error convirtiendo ASS:', error);
            return 'WEBVTT\n\n';
        }
    }

    convertAssTimeToVtt(assTime) {
        // ASS: 0:00:00.00 -> VTT: 00:00:00.000
        try {
            const parts = assTime.split(':');
            if (parts.length === 3) {
                const hours = parts[0].padStart(2, '0');
                const minutes = parts[1].padStart(2, '0');
                const secondsParts = parts[2].split('.');
                const seconds = secondsParts[0].padStart(2, '0');
                const centiseconds = secondsParts[1] || '00';
                const milliseconds = (centiseconds.padEnd(3, '0')).substring(0, 3);
                
                return `${hours}:${minutes}:${seconds}.${milliseconds}`;
            }
            return assTime;
        } catch (e) {
            return assTime;
        }
    }

    convertTtmlToVtt(ttml) {
        try {
            let vtt = 'WEBVTT\n\n';
            
            // Parser simple de XML
            const parser = new DOMParser();
            const xmlDoc = parser.parseFromString(ttml, 'text/xml');
            
            // Buscar todos los elementos <p> que contienen subtítulos
            const paragraphs = xmlDoc.querySelectorAll('p');
            
            paragraphs.forEach((p, index) => {
                const begin = p.getAttribute('begin') || p.getAttribute('start');
                const end = p.getAttribute('end');
                
                if (begin && end) {
                    const startTime = this.convertTtmlTimeToVtt(begin);
                    const endTime = this.convertTtmlTimeToVtt(end);
                    const text = p.textContent.trim();
                    
                    if (text && startTime && endTime) {
                        vtt += `${index + 1}\n`;
                        vtt += `${startTime} --> ${endTime}\n`;
                        vtt += `${text}\n\n`;
                    }
                }
            });
            
            return vtt;
        } catch (error) {
            console.error('[TestingPlayground] Error convirtiendo TTML:', error);
            return 'WEBVTT\n\n';
        }
    }

    convertTtmlTimeToVtt(ttmlTime) {
        // TTML puede venir en varios formatos: HH:MM:SS.mmm, HH:MM:SS:frames, offset
        try {
            // Formato más común: 00:00:12.500
            if (/\d{2}:\d{2}:\d{2}\.\d{3}/.test(ttmlTime)) {
                return ttmlTime;
            }
            
            // Formato con frames: 00:00:12:15 (asumiendo 25fps)
            if (/\d{2}:\d{2}:\d{2}:\d{2}/.test(ttmlTime)) {
                const parts = ttmlTime.split(':');
                const frames = parseInt(parts[3]);
                const milliseconds = Math.floor((frames / 25) * 1000).toString().padStart(3, '0');
                return `${parts[0]}:${parts[1]}:${parts[2]}.${milliseconds}`;
            }
            
            // Formato de offset en segundos: 12.5s
            if (ttmlTime.endsWith('s')) {
                const seconds = parseFloat(ttmlTime);
                const hours = Math.floor(seconds / 3600).toString().padStart(2, '0');
                const minutes = Math.floor((seconds % 3600) / 60).toString().padStart(2, '0');
                const secs = Math.floor(seconds % 60).toString().padStart(2, '0');
                const ms = Math.floor((seconds % 1) * 1000).toString().padStart(3, '0');
                return `${hours}:${minutes}:${secs}.${ms}`;
            }
            
            return ttmlTime;
        } catch (e) {
            console.warn('Error convirtiendo tiempo TTML:', ttmlTime, e);
            return '00:00:00.000';
        }
    }

    loadExternalVideo(file, title, desc) {
        const video = document.querySelector('#trvzst-video');
        if (!video) {
            this.logResult('❌ Video no encontrado');
            return;
        }

        try {
            // Detectar si es audio por el tipo MIME o extensión
            const isAudio = (file.type && file.type.startsWith('audio/')) || 
                           file.name.match(/\.(mp3|wav|ogg|flac|aac|m4a|opus|weba)$/i);

            // Crear URL del archivo (revocar la blob URL anterior si existía)
            if (this._localFileUrl) { URL.revokeObjectURL(this._localFileUrl); this._localFileUrl = null; }
            const fileUrl = URL.createObjectURL(file);
            this._localFileUrl = fileUrl;

            // Pausar video actual
            video.pause();

            // Limpiar subtítulos anteriores al cambiar de medio
            this.cleanupSubtitles();

            // Cambiar source
            video.src = fileUrl;
            
            // Actualizar metadatos
            if (window.CURRENT_VIDEO) {
                window.CURRENT_VIDEO.title = title;
                window.CURRENT_VIDEO.desc = desc;
            }

            // Actualizar UI
            const navbarMeta = document.querySelector('#navbarMeta');
            if (navbarMeta) navbarMeta.textContent = `${isAudio ? '🎵' : '🎬'} ${title}`;

            document.title = `${title} — Trvzst`;

            this.currentVideoOverride = true;

            // Activar modo audio si es necesario (antes de cargar)
            if (isAudio) {
                const playerContainer = document.getElementById('playerContainer');
                if (playerContainer) {
                    playerContainer.classList.add('audio-only-interface');
                }
                
                // Preparar overlay de subtítulos para audio
                this.ensureSubtitleOverlayForAudio();
                
                // Activar modo audio en PlayerState si existe
                if (window.PlayerState) {
                    window.PlayerState.audioMode = true;
                }
                
                this.logResult(`🎵 Archivo de audio detectado: ${title}`);
            } else {
                const playerContainer = document.getElementById('playerContainer');
                if (playerContainer) {
                    playerContainer.classList.remove('audio-only-interface');
                }
                
                // Desactivar modo audio
                if (window.PlayerState) {
                    window.PlayerState.audioMode = false;
                }
            }

            // Reproducir
            video.load();
            video.play().catch((err) => {
                this.logResult(`⚠️ El ${isAudio ? 'audio' : 'video'} no pudo reproducirse automáticamente: ${err.message}`);
            });

            this.logResult(`✅ ${isAudio ? 'Audio' : 'Video'} cargado: ${title} (${this.formatFileSize(file.size)})`);

            // Notificación visual
            if (window.showTrvzstNotify) {
                window.showTrvzstNotify(
                    `${isAudio ? '🎵' : '🎬'} ${title} cargado`, 
                    'success', 
                    3000
                );
            }

            // Verificar metadata al cargar
            video.addEventListener('loadedmetadata', () => {
                // Para videos, verificar si tiene dimensiones (puede ser audio embebido en video)
                if (!isAudio && (video.videoWidth === 0 || video.videoHeight === 0)) {
                    this.logResult('🎵 Modo solo audio activado (sin dimensiones de video)');
                    const playerContainer = document.getElementById('playerContainer');
                    if (playerContainer) {
                        playerContainer.classList.add('audio-only-interface');
                    }
                    
                    // Preparar overlay para este caso
                    this.ensureSubtitleOverlayForAudio();
                    
                    if (window.PlayerState) {
                        window.PlayerState.audioMode = true;
                    }
                }
                
                // Log de información
                const duration = video.duration;
                const durationStr = this.formatDuration(duration);
                this.logResult(`ℹ️ Duración: ${durationStr}`);
                
                if (!isAudio && video.videoWidth > 0) {
                    this.logResult(`ℹ️ Resolución: ${video.videoWidth}×${video.videoHeight}`);
                }
                
                // Reinicializar sistema de subtítulos si existe PlayerControls
                if (window.PlayerControls?.resetSubtitles) {
                    window.PlayerControls.resetSubtitles({ fullReset: false });
                    this.logResult('🔄 Sistema de subtítulos reinicializado');
                }
            }, { once: true });

            // Manejar errores
            video.addEventListener('error', (e) => {
                const errorMsg = video.error ? 
                    `Error ${video.error.code}: ${this.getVideoErrorMessage(video.error.code)}` : 
                    'Error desconocido';
                this.logResult(`❌ Error al cargar: ${errorMsg}`);
            }, { once: true });

        } catch (error) {
            this.logResult(`❌ Error al cargar ${file.name}: ${error.message}`);
            if (window.showTrvzstNotify) {
                window.showTrvzstNotify('Error al cargar archivo', 'error', 3000);
            }
        }
    }

    getVideoErrorMessage(code) {
        const errors = {
            1: 'Carga abortada por el usuario',
            2: 'Error de red al cargar',
            3: 'Error al decodificar el archivo',
            4: 'Formato no soportado por el navegador'
        };
        return errors[code] || 'Error desconocido';
    }

    formatDuration(seconds) {
        if (!seconds || !isFinite(seconds)) return '00:00';
        const h = Math.floor(seconds / 3600);
        const m = Math.floor((seconds % 3600) / 60);
        const s = Math.floor(seconds % 60);
        
        if (h > 0) {
            return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
        }
        return `${m}:${String(s).padStart(2, '0')}`;
    }

    extractYouTubeID(url) {
        if (!url || typeof url !== 'string') return null;
        
        const patterns = [
            /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/|youtube\.com\/v\/)([^&\n?#]+)/,
            /^([a-zA-Z0-9_-]{11})$/ // Direct video ID
        ];
        
        for (const pattern of patterns) {
            const match = url.match(pattern);
            if (match && match[1]) {
                const id = match[1];
                // Validate ID length (typical YouTube IDs are 11 characters)
                if (id.length >= 10 && id.length <= 12) {
                    return id;
                }
            }
        }
        return null;
    }

    loadYouTubeVideo(url, title, desc) {
        const videoId = this.extractYouTubeID(url);
        if (!videoId) {
            this.logResult('❌ URL de YouTube inválida');
            return;
        }

        this.logResult(`🔍 ID de YouTube detectado: ${videoId}`);

        // Use PlayerState's YouTube integration
        if (window.PlayerState && window.PlayerState.loadYouTubeVideo) {
            window.PlayerState.loadYouTubeVideo(url);
            this.logResult(`✅ YouTube video cargado: ${videoId}`);
            this.currentVideoOverride = true;
        } else {
            this.logResult('❌ Integración de YouTube no disponible');
        }
    }

    loadExternalVideoUrl(url, title, desc) {
        const video = document.querySelector('#trvzst-video');
        if (!video) {
            this.logResult('❌ Video no encontrado');
            return;
        }

        try {
            // Detectar si es audio por la extensión de la URL
            const audioExtensions = ['.mp3', '.m4a', '.ogg', '.wav', '.flac', '.aac', '.opus', '.weba'];
            const isAudioUrl = audioExtensions.some(ext => url.toLowerCase().includes(ext));

            // Pausar video actual
            video.pause();

            // Limpiar subtítulos anteriores
            this.cleanupSubtitles();

            // Cambiar source
            video.src = url;
            
            // Actualizar metadatos
            if (window.CURRENT_VIDEO) {
                window.CURRENT_VIDEO.title = title;
                window.CURRENT_VIDEO.desc = desc;
            }

            // Actualizar UI
            const navbarMeta = document.querySelector('#navbarMeta');
            if (navbarMeta) navbarMeta.textContent = `${isAudioUrl ? '🎵' : '🎬'} ${title}`;

            document.title = `${title} — Trvzst`;

            this.currentVideoOverride = true;

            // Activar modo audio si es URL de audio
            if (isAudioUrl) {
                const playerContainer = document.getElementById('playerContainer');
                if (playerContainer) {
                    playerContainer.classList.add('audio-only-interface');
                }
                
                this.ensureSubtitleOverlayForAudio();
                
                if (window.PlayerState) {
                    window.PlayerState.audioMode = true;
                }
                
                this.logResult('🎵 URL de audio detectada');
            }

            // Reproducir
            video.load();
            video.play().catch((err) => {
                this.logResult(`⚠️ El ${isAudioUrl ? 'audio' : 'video'} no pudo reproducirse automáticamente: ${err.message}`);
            });

            this.logResult(`✅ ${isAudioUrl ? 'Audio' : 'Video'} cargado desde URL: ${title}`);

            // Notificación visual
            if (window.showTrvzstNotify) {
                window.showTrvzstNotify(
                    `${isAudioUrl ? '🎵' : '🎬'} ${title} cargado desde URL`, 
                    'success', 
                    3000
                );
            }

            // Detectar si es solo audio al cargar metadata
            video.addEventListener('loadedmetadata', () => {
                const isActuallyAudio = video.videoWidth === 0 || video.videoHeight === 0;
                
                if (isActuallyAudio) {
                    this.logResult('🎵 Modo solo audio confirmado (sin dimensiones de video)');
                    
                    const playerContainer = document.getElementById('playerContainer');
                    if (playerContainer) {
                        playerContainer.classList.add('audio-only-interface');
                    }
                    
                    this.ensureSubtitleOverlayForAudio();
                    
                    if (window.PlayerState) {
                        window.PlayerState.audioMode = true;
                    }
                } else {
                    this.logResult(`ℹ️ Resolución: ${video.videoWidth}×${video.videoHeight}`);
                }
                
                const duration = video.duration;
                const durationStr = this.formatDuration(duration);
                this.logResult(`ℹ️ Duración: ${durationStr}`);
                
                // Reinicializar sistema de subtítulos
                if (window.PlayerControls?.resetSubtitles) {
                    window.PlayerControls.resetSubtitles({ fullReset: false });
                    this.logResult('🔄 Sistema de subtítulos reinicializado');
                }
            }, { once: true });

            // Manejar errores
            video.addEventListener('error', (e) => {
                const errorMsg = video.error ? 
                    `Error ${video.error.code}: ${this.getVideoErrorMessage(video.error.code)}` : 
                    'Error desconocido';
                this.logResult(`❌ Error al cargar desde URL: ${errorMsg}`);
            }, { once: true });

        } catch (error) {
            this.logResult(`❌ Error al cargar desde URL: ${error.message}`);
            if (window.showTrvzstNotify) {
                window.showTrvzstNotify('Error al cargar desde URL', 'error', 3000);
            }
        }
    }

    cleanupSubtitles() {
        // Limpiar subtítulos personalizados antes de cargar nuevo medio
        if (this.currentSubtitleTrack) {
            try {
                // Revocar blob URL
                if (this.currentSubtitleTrack._blobUrl) {
                    URL.revokeObjectURL(this.currentSubtitleTrack._blobUrl);
                }
                
                // Deshabilitar track
                if (this.currentSubtitleTrack.track) {
                    this.currentSubtitleTrack.track.mode = 'disabled';
                }
                
                // Remover del DOM
                this.currentSubtitleTrack.remove();
                
                this.logResult('🧹 Subtítulos personalizados limpiados');
            } catch (e) {
                console.warn('Error limpiando subtítulos:', e);
            }
            
            this.currentSubtitleTrack = null;
        }
        
        // Limpiar overlay de subtítulos
        const overlay = document.querySelector('#subtitleOverlay');
        if (overlay) {
            overlay.innerHTML = '';
            overlay.classList.remove('visible');
        }
        
        // Resetear subtítulos en PlayerControls si existe
        if (window.PlayerControls) {
            window.PlayerControls.subtitlesEnabled = false;
            window.PlayerControls.currentSubtitleIndex = -1;
            window.PlayerControls.updateSubtitleButtons?.();
            window.PlayerControls._stopSubsPolling?.();
        }
    }

    restoreOriginal() {
        const video = document.querySelector('#trvzst-video');
        if (!video) {
            this.logResult('❌ Video no encontrado');
            return;
        }

        try {
            // Pausar video
            video.pause();

            // Limpiar subtítulos personalizados
            this.cleanupSubtitles();

            // Restaurar source original
            if (this.originalState.videoSrc) {
                video.src = this.originalState.videoSrc;
            }

            // Revocar la blob URL del archivo local (ya no es el source activo)
            if (this._localFileUrl) { URL.revokeObjectURL(this._localFileUrl); this._localFileUrl = null; }

            // Restaurar metadatos
            if (window.CURRENT_VIDEO) {
                window.CURRENT_VIDEO.title = this.originalState.videoTitle;
                window.CURRENT_VIDEO.desc = this.originalState.videoDesc;
            }

            // Restaurar tracks originales
            Array.from(video.querySelectorAll('track')).forEach(t => t.remove());
            
            this.originalState.subtitles.forEach(trackData => {
                const track = document.createElement('track');
                track.kind = trackData.kind;
                track.label = trackData.label;
                track.srclang = trackData.srclang;
                track.src = trackData.src;
                if (trackData.default) track.default = true;
                video.appendChild(track);
            });

            // Actualizar UI
            const navbarMeta = document.querySelector('#navbarMeta');
            if (navbarMeta) navbarMeta.textContent = this.originalState.videoTitle;

            document.title = `${this.originalState.videoTitle} — Trvzst`;

            this.currentVideoOverride = false;

            // Desactivar modo audio si estaba activado
            const playerContainer = document.getElementById('playerContainer');
            if (playerContainer) {
                playerContainer.classList.remove('audio-only-interface');
            }
            
            if (window.PlayerState) {
                window.PlayerState.audioMode = false;
            }

            // Recargar video
            video.load();

            this.logResult('✅ Estado original restaurado');
            
            // Notificación
            if (window.showTrvzstNotify) {
                window.showTrvzstNotify('Estado original restaurado', 'success', 2000);
            }
            
            // Reinicializar sistema de subtítulos con tracks originales
            if (window.PlayerControls?.resetSubtitles) {
                setTimeout(() => {
                    window.PlayerControls.resetSubtitles({ fullReset: true });
                    this.logResult('🔄 Subtítulos originales reinicializados');
                }, 200);
            }

        } catch (error) {
            this.logResult(`❌ Error al restaurar: ${error.message}`);
            if (window.showTrvzstNotify) {
                window.showTrvzstNotify('Error al restaurar estado original', 'error', 3000);
            }
        }
    }

    logResult(message) {
        const resultEl = document.querySelector('#testResult');
        if (resultEl) {
            const timestamp = new Date().toLocaleTimeString('es-ES', { 
                hour: '2-digit', 
                minute: '2-digit', 
                second: '2-digit' 
            });
            resultEl.innerHTML = `<span style="color:var(--text-dim)">[${timestamp}]</span> ${this.escapeHtml(message)}`;
        }
        console.log('[Testing Playground]', message);
    }

    formatFileSize(bytes) {
        if (bytes === 0) return '0 B';
        const k = 1024;
        const sizes = ['B', 'KB', 'MB', 'GB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
    }

    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }
    
    /**
     * Obtiene estadísticas de subtítulos activos
     */
    getSubtitleStats() {
        const video = document.querySelector('#trvzst-video, #trvzst-audio');
        if (!video) return null;
        
        const tracks = video.textTracks;
        const stats = {
            totalTracks: tracks.length,
            activeTracks: 0,
            totalCues: 0,
            activeCues: 0,
            formats: []
        };
        
        for (let i = 0; i < tracks.length; i++) {
            const track = tracks[i];
            if (track.mode === 'showing' || track.mode === 'hidden') {
                stats.activeTracks++;
            }
            if (track.cues) {
                stats.totalCues += track.cues.length;
                if (track.activeCues) {
                    stats.activeCues += track.activeCues.length;
                }
            }
        }
        
        return stats;
    }
    
    /**
     * Convierte contenido ASS del textarea a VTT
     */
    convertASSToVTT() {
        const textarea = document.querySelector('#testSubsContent');
        const content = textarea?.value?.trim();
        
        if (!content) {
            this.logResult('❌ No hay contenido para convertir');
            return;
        }
        
        // Verificar si es formato ASS
        if (!content.includes('[Script Info]') && !content.includes('[Events]')) {
            this.logResult('⚠️ El contenido no parece ser formato ASS/SSA');
            return;
        }
        
        if (!window.AdvancedSubtitleParser) {
            this.logResult('❌ Parser de subtítulos no disponible');
            return;
        }
        
        try {
            const vttContent = window.AdvancedSubtitleParser.convertToVTT(content);
            
            if (vttContent && vttContent.startsWith('WEBVTT')) {
                // Actualizar el textarea con el contenido VTT
                textarea.value = vttContent;
                
                // Contar cues
                const cueCount = (vttContent.match(/-->/g) || []).length;
                
                this.logResult(`✅ ASS convertido a VTT exitosamente (${cueCount} subtítulos)`);
                this.logResult('📝 Contenido VTT actualizado en el textarea. Puedes aplicarlo o editarlo.');
            } else {
                this.logResult('❌ Error al convertir: formato VTT no válido');
            }
        } catch (err) {
            this.logResult(`❌ Error al convertir ASS: ${err.message}`);
            console.error('Error converting ASS:', err);
        }
    }
    
    /**
     * Muestra información detallada del sistema de subtítulos
     */
    showSubtitleDebugInfo() {
        const stats = this.getSubtitleStats();
        const parser = window.AdvancedSubtitleParser;
        const video = document.querySelector('#trvzst-video, #trvzst-audio');
        
        let info = '📊 Estadísticas de Subtítulos:\n\n';
        
        if (stats) {
            info += `Total de tracks: ${stats.totalTracks}\n`;
            info += `Tracks activos: ${stats.activeTracks}\n`;
            info += `Total de cues: ${stats.totalCues}\n`;
            info += `Cues activos: ${stats.activeCues}\n\n`;
            
            // Información adicional sobre los tracks
            if (video && video.textTracks.length > 0) {
                info += '📋 Detalles de Tracks:\n';
                for (let i = 0; i < video.textTracks.length; i++) {
                    const track = video.textTracks[i];
                    const trackElement = video.querySelectorAll('track')[i];
                    const format = trackElement?.dataset?.originalFormat || 'vtt';
                    const label = track.label || trackElement?.label || 'Sin nombre';
                    const lang = track.language || trackElement?.srclang || 'unknown';
                    const mode = track.mode;
                    
                    info += `  • Track ${i + 1}: ${label} (${lang})\n`;
                    info += `    Formato: ${format.toUpperCase()} | Modo: ${mode} | Cues: ${track.cues?.length || 0}\n`;
                    
                    // Mostrar detalles ASS si es formato ASS
                    if (format === 'ass' || format === 'ssa') {
                        info += `    🎨 ASS Features: Estilos avanzados, colores inline, karaoke\n`;
                        
                        // Analizar cues para detectar características ASS
                        if (track.cues && track.cues.length > 0) {
                            let hasKaraoke = false;
                            let hasColors = false;
                            let hasFormatting = false;
                            
                            for (let j = 0; j < Math.min(track.cues.length, 20); j++) {
                                const cue = track.cues[j];
                                const text = cue.text || '';
                                
                                if (text.match(/\{\\[kK]\d*\}/)) hasKaraoke = true;
                                if (text.includes('<c.') || text.includes('color:')) hasColors = true;
                                if (text.match(/<[bius]>/)) hasFormatting = true;
                            }
                            
                            if (hasKaraoke) info += `    ✨ Detectado: Efectos de karaoke\n`;
                            if (hasColors) info += `    🎨 Detectado: Colores personalizados\n`;
                            if (hasFormatting) info += `    📝 Detectado: Formato de texto (negrita/cursiva)\n`;
                        }
                    }
                }
                info += '\n';
            }
        }
        
        if (parser) {
            const parserInfo = parser.getInfo();
            info += `🔧 Parser versión: ${parserInfo.version}\n`;
            info += `📦 Formatos soportados: ${parserInfo.totalFormats}\n\n`;
            info += `${parserInfo.formats}`;
        }
        
        this.logResult(info.replace(/\n/g, '<br>'));
        console.log(info);
        
        return { stats, parserInfo: parser?.getInfo() };
    }
    
    /**
     * Exporta subtítulos actuales como VTT
     */
    exportCurrentSubtitles() {
        const video = document.querySelector('#trvzst-video, #trvzst-audio');
        if (!video || !video.textTracks.length) {
            this.logResult('❌ No hay subtítulos para exportar');
            return;
        }
        
        const track = video.textTracks[0];
        if (!track.cues || track.cues.length === 0) {
            this.logResult('❌ El track no tiene cues');
            return;
        }
        
        // Construir VTT
        let vtt = 'WEBVTT\n\n';
        for (let i = 0; i < track.cues.length; i++) {
            const cue = track.cues[i];
            vtt += `${i + 1}\n`;
            vtt += `${this.formatVTTTime(cue.startTime)} --> ${this.formatVTTTime(cue.endTime)}\n`;
            vtt += `${cue.text}\n\n`;
        }
        
        // Descargar
        const blob = new Blob([vtt], { type: 'text/vtt' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'subtitles-export.vtt';
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        
        this.logResult(`✅ ${track.cues.length} subtítulos exportados como VTT`);
    }
    
    /**
     * Formatea tiempo para VTT (HH:MM:SS.mmm)
     */
    formatVTTTime(seconds) {
        const hours = Math.floor(seconds / 3600);
        const minutes = Math.floor((seconds % 3600) / 60);
        const secs = Math.floor(seconds % 60);
        const ms = Math.floor((seconds % 1) * 1000);
        
        return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
    }
    
    /**
     * Limpia recursos del testing playground
     */
    cleanup() {
        // Remover event listeners si es necesario
        if (this.currentSubtitleTrack) {
            this.currentSubtitleTrack = null;
        }
        
        this.logResult('🧹 Recursos limpiados');
    }
    
    /**
     * Forzar cambio de título y descripción del video actual
     */
    forceUpdateMetadata(title, description) {
        if (window.CURRENT_VIDEO) {
            window.CURRENT_VIDEO.title = title;
            window.CURRENT_VIDEO.desc = description;
            
            // Actualizar UI
            const titleEl = document.querySelector('#videoTitle');
            if (titleEl) titleEl.textContent = title;
            
            const descEl = document.querySelector('#videoDesc');
            if (descEl) descEl.textContent = description;
            
            // Actualizar navbar si existe
            const navTitle = document.querySelector('.video-title');
            if (navTitle) navTitle.textContent = title;
            
            this.logResult(`✅ Metadata actualizada:<br>Título: ${title}<br>Descripción: ${description}`);
            if (window.showTrvzstNotify) {
                window.showTrvzstNotify('📝 Metadata actualizada', 'success');
            }
        }
    }
    
    /**
     * Exportar configuración completa del video actual
     */
    exportVideoConfig() {
        const config = {
            version: '1.0',
            timestamp: new Date().toISOString(),
            video: {
                id: window.CURRENT_VIDEO ? window.CURRENT_VIDEO.id : null,
                src: window.CURRENT_VIDEO ? window.CURRENT_VIDEO.src : null,
                title: window.CURRENT_VIDEO ? window.CURRENT_VIDEO.title : null,
                desc: window.CURRENT_VIDEO ? window.CURRENT_VIDEO.desc : null,
                currentTime: window.PlayerState && window.PlayerState.video ? window.PlayerState.video.currentTime : 0,
                volume: window.PlayerState ? window.PlayerState.volume : 1,
                speed: window.PlayerState ? window.PlayerState.speed : 1,
                pitch: window.PlayerState ? window.PlayerState.pitch : 1
            },
            subtitles: this.originalState.subtitles,
            settings: {
                theme: localStorage.getItem('sz_theme'),
                accent: localStorage.getItem('sz_accent'),
                visualizer: localStorage.getItem('sz_visualizer'),
                videoSource: localStorage.getItem('sz_video_source')
            }
        };
        
        const json = JSON.stringify(config, null, 2);
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `trvzst-config-${Date.now()}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        
        this.logResult('✅ Configuración exportada');
    }
    
    /**
     * Importar configuración
     */
    async importVideoConfig(file) {
        try {
            const text = await file.text();
            const config = JSON.parse(text);
            
            if (config.video && config.video.src) {
                this.loadExternalVideoUrl(config.video.src, config.video.title, config.video.desc);
                
                // Restaurar tiempo
                setTimeout(() => {
                    if (window.PlayerState && window.PlayerState.video && config.video.currentTime) {
                        window.PlayerState.video.currentTime = config.video.currentTime;
                    }
                }, 1000);
            }
            
            // Aplicar configuraciones
            if (config.settings) {
                if (config.settings.theme && window.PlayerState && window.PlayerState.setTheme) {
                    window.PlayerState.setTheme(config.settings.theme);
                }
                if (config.settings.accent) {
                    document.documentElement.style.setProperty('--accent', config.settings.accent);
                }
            }
            
            this.logResult('✅ Configuración importada');
            if (window.showTrvzstNotify) {
                window.showTrvzstNotify('✅ Config importada', 'success');
            }
        } catch (e) {
            this.logResult(`❌ Error importando: ${e.message}`);
        }
    }
    
    /**
     * Debug mode auto-update al cargar video
     */
    enableDebugAutoUpdate() {
        if (!window.PlayerState) return;
        
        // Observer para detectar cambios en el video
        const observer = new MutationObserver(() => {
            if (window.TrvzstConfig && window.TrvzstConfig.debugMode) {
                this.updateDebugInfo();
            }
        });
        
        const video = window.PlayerState.video;
        if (video) {
            observer.observe(video, {
                attributes: true,
                attributeFilter: ['src']
            });
            
            video.addEventListener('loadedmetadata', () => {
                if (window.TrvzstConfig && window.TrvzstConfig.debugMode) {
                    this.updateDebugInfo();
                }
            });
        }
        
        this.logResult('✅ Debug auto-update activado');
    }
    
    updateDebugInfo() {
        const video = window.PlayerState ? window.PlayerState.video : null;
        if (!video) return;
        
        const info = {
            src: video.src || video.currentSrc,
            duration: video.duration,
            resolution: `${video.videoWidth}×${video.videoHeight}`,
            format: video.src ? video.src.split('.').pop().toUpperCase() : 'UNKNOWN',
            readyState: video.readyState,
            networkState: video.networkState,
            buffered: video.buffered.length > 0 ? 
                `${Math.round(video.buffered.end(0) / video.duration * 100)}%` : '0%'
        };
        
        console.log('[Debug Update]', info);
        
        // Actualizar UI de debug si existe
        const debugPanel = document.querySelector('#debugPanel');
        if (debugPanel) {
            debugPanel.innerHTML = `
                <strong>Video Debug Info:</strong><br>
                Source: ${info.src}<br>
                Duration: ${info.duration}s<br>
                Resolution: ${info.resolution}<br>
                Format: ${info.format}<br>
                Buffered: ${info.buffered}
            `;
        }
    }
}

// ══════════════════════════════════════════════════════════════
// INICIALIZACIÓN AUTOMÁTICA
// ══════════════════════════════════════════════════════════════

let testingPlaygroundInstance = null;

// Crear instancia cuando el DOM esté listo
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
        scheduleIdle(() => {
            testingPlaygroundInstance = new TestingPlayground();
            window.TestingPlayground = testingPlaygroundInstance;
            console.log('✅ Testing Playground v3.5 Extended inicializado');
        }, { timeout: 1500 });
    });
} else {
    scheduleIdle(() => {
        testingPlaygroundInstance = new TestingPlayground();
        window.TestingPlayground = testingPlaygroundInstance;
        console.log('✅ Testing Playground v3.5 Extended inicializado');
    }, { timeout: 1500 });
}

// ══════════════════════════════════════════════════════════════
// API PÚBLICA GLOBAL
// ══════════════════════════════════════════════════════════════

// Exponer métodos útiles globalmente
window.tpForceMetadata = (title, desc) => testingPlaygroundInstance?.forceUpdateMetadata(title, desc);
window.tpExportConfig = () => testingPlaygroundInstance?.exportVideoConfig();
window.tpEnableDebug = () => testingPlaygroundInstance?.enableDebugAutoUpdate();

console.log('✅ Testing Playground Extended API expuesta');
console.log('Usa: tpForceMetadata(), tpExportConfig(), tpEnableDebug()');
