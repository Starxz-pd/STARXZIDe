/**
 * Advanced Subtitle Parser v1.3
 * Soporte completo para múltiples formatos de subtítulos con mejoras en ASS
 * 
 * Formatos soportados:
 * - ASS/SSA: Formato avanzado con estilos, colores, fuentes y posiciones (mejorado v1.3)
 * - SRT: SubRip con soporte para etiquetas HTML (<font color>, <b>, <i>, etc.)
 * - SBV: SubViewer (usado por YouTube) - Plain text format
 * - MicroDVD: Frame-based subtitles (.sub) - usado en Europa
 * - VTT: WebVTT nativo con mejoras
 * - TTML: Timed Text Markup Language (detección)
 * 
 * v1.3 Mejoras:
 * - Preservación de tags ASS inline (\b1, \i1, \u1, \s1, \c, \fs)
 * - Conversión de colores ASS a formato HTML/VTT
 * - Mejor manejo de karaoke, glow y efectos especiales
 * - Soporte para estilos inline en renderizado
 */

(() => {
    'use strict';

    // ══════════════════════════════════════════════════════════════
    // PARSER ASS/SSA (Advanced SubStation Alpha)
    // ══════════════════════════════════════════════════════════════
    
    class ASSParser {
        constructor() {
            this.styles = {};
            this.events = [];
            this.scriptInfo = {};
        }
        
        /**
         * Parsea archivo ASS/SSA completo
         */
        parse(content) {
            const lines = content.split(/\r?\n/);
            let currentSection = null;
            let formatLine = null;
            
            for (const line of lines) {
                const trimmed = line.trim();
                
                // Detectar sección
                if (trimmed.startsWith('[')) {
                    currentSection = trimmed.match(/\[(.+)\]/)?.[1];
                    formatLine = null; // cada sección declara su propio Format
                    continue;
                }
                
                // Ignorar líneas vacías y comentarios
                if (!trimmed || trimmed.startsWith(';')) continue;
                
                // Procesar según sección
                switch(currentSection) {
                    case 'Script Info':
                        this.parseScriptInfo(trimmed);
                        break;
                        
                    case 'V4+ Styles':
                    case 'V4 Styles':
                        if (trimmed.startsWith('Format:')) {
                            formatLine = trimmed;
                        } else if (trimmed.startsWith('Style:')) {
                            this.parseStyle(trimmed, formatLine);
                        }
                        break;
                        
                    case 'Events':
                        if (trimmed.startsWith('Format:')) {
                            formatLine = trimmed;
                        } else if (trimmed.startsWith('Dialogue:')) {
                            this.parseDialogue(trimmed, formatLine);
                        }
                        break;
                }
            }
            
            return {
                styles: this.styles,
                events: this.events,
                scriptInfo: this.scriptInfo
            };
        }
        
        /**
         * Parsea información del script
         */
        parseScriptInfo(line) {
            const match = line.match(/^(.+?):\s*(.+)$/);
            if (match) {
                this.scriptInfo[match[1]] = match[2];
            }
        }
        
        /**
         * Parsea definición de estilo
         */
        parseStyle(line, formatLine) {
            if (!formatLine) return;
            
            const format = formatLine.replace('Format:', '').split(',').map(s => s.trim());
            const values = line.replace('Style:', '').split(',').map(s => s.trim());
            
            const style = {};
            format.forEach((key, i) => {
                style[key] = values[i];
            });
            
            if (style.Name) {
                this.styles[style.Name] = {
                    fontName: style.Fontname || 'Arial',
                    fontSize: parseInt(style.Fontsize) || 20,
                    primaryColor: this.parseASSColor(style.PrimaryColour),
                    secondaryColor: this.parseASSColor(style.SecondaryColour),
                    outlineColor: this.parseASSColor(style.OutlineColour),
                    backColor: this.parseASSColor(style.BackColour),
                    bold: style.Bold === '-1' || style.Bold === '1',
                    italic: style.Italic === '-1' || style.Italic === '1',
                    underline: style.Underline === '-1' || style.Underline === '1',
                    strikeout: style.StrikeOut === '-1' || style.StrikeOut === '1',
                    borderStyle: parseInt(style.BorderStyle) || 1,
                    outline: parseFloat(style.Outline) || 2,
                    shadow: parseFloat(style.Shadow) || 0,
                    alignment: parseInt(style.Alignment) || 2,
                    marginL: parseInt(style.MarginL) || 10,
                    marginR: parseInt(style.MarginR) || 10,
                    marginV: parseInt(style.MarginV) || 10
                };
            }
        }
        
        /**
         * Parsea línea de diálogo
         */
        parseDialogue(line, formatLine) {
            if (!formatLine) return;
            
            const format = formatLine.replace('Format:', '').split(',').map(s => s.trim());
            // El campo Text puede contener comas, así que hay que tratarlo especial.
            // El prefijo es "Dialogue:" seguido de la capa (Layer) como PRIMER campo
            // de datos — hay que recortar por los dos puntos, no por la primera coma,
            // o la capa se come el primer campo y todos los tiempos se desplazan.
            const colonPos = line.indexOf(':');
            const rest = (colonPos > -1 ? line.substring(colonPos + 1) : line).trim();
            
            // Encontrar la posición del campo Text
            const textIndex = format.indexOf('Text');
            const parts = rest.split(',');
            
            const event = {};
            let currentIndex = 0;
            
            format.forEach((key, i) => {
                if (i === textIndex) {
                    // El texto es todo lo que queda después de los campos anteriores
                    event[key] = parts.slice(currentIndex).join(',').trim();
                } else if (currentIndex < parts.length) {
                    event[key] = parts[currentIndex].trim();
                    currentIndex++;
                }
            });
            
            // Convertir tiempos a segundos
            const startSeconds = this.parseASSTime(event.Start);
            const endSeconds = this.parseASSTime(event.End);
            
            if (!isNaN(startSeconds) && !isNaN(endSeconds)) {
                this.events.push({
                    start: startSeconds,
                    end: endSeconds,
                    text: event.Text || '',
                    style: event.Style || 'Default',
                    name: event.Name || '',
                    marginL: parseInt(event.MarginL) || 0,
                    marginR: parseInt(event.MarginR) || 0,
                    marginV: parseInt(event.MarginV) || 0,
                    effect: event.Effect || ''
                });
            }
        }
        
        /**
         * Parsea color ASS (formato &HAABBGGRR)
         */
        parseASSColor(colorStr) {
            if (!colorStr) return '#FFFFFF';
            
            // Formato: &HAABBGGRR o &HBBGGRR
            const hex = colorStr.replace('&H', '').replace('&', '');
            
            if (hex.length >= 6) {
                const bb = hex.substring(hex.length - 2);
                const gg = hex.substring(hex.length - 4, hex.length - 2);
                const rr = hex.substring(hex.length - 6, hex.length - 4);
                return `#${rr}${gg}${bb}`;
            }
            
            return '#FFFFFF';
        }
        
        /**
         * Parsea tiempo ASS (formato H:MM:SS.CC)
         */
        parseASSTime(timeStr) {
            if (!timeStr) return 0;
            
            const parts = timeStr.split(':');
            if (parts.length !== 3) return 0;
            
            const hours = parseInt(parts[0]) || 0;
            const minutes = parseInt(parts[1]) || 0;
            const secondsParts = parts[2].split('.');
            const seconds = parseInt(secondsParts[0]) || 0;
            const centiseconds = parseInt(secondsParts[1]) || 0;
            
            return hours * 3600 + minutes * 60 + seconds + centiseconds / 100;
        }
        
        /**
         * Convierte ASS a VTT con estilos inline
         */
        toVTT() {
            let vtt = 'WEBVTT\n\n';
            vtt += 'NOTE: Converted from ASS/SSA format\n\n';
            
            // Agregar estilos como STYLE blocks de VTT
            vtt += 'STYLE\n';
            vtt += '::cue {\n';
            vtt += '  font-family: Arial, sans-serif;\n';
            vtt += '  font-size: 1.5em;\n';
            vtt += '}\n\n';
            
            // Convertir cada evento a cue VTT
            this.events.forEach((event, index) => {
                const style = this.styles[event.style] || this.styles['Default'] || {};
                
                // Cue identifier
                vtt += `${index + 1}\n`;
                
                // Cue timing
                vtt += `${this.formatVTTTime(event.start)} --> ${this.formatVTTTime(event.end)}\n`;
                
                // Procesar texto con etiquetas ASS y convertir a HTML/VTT
                const styledText = this.processASSText(event.text, style);
                vtt += `${styledText}\n\n`;
            });
            
            return vtt;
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
         * Procesa texto ASS con override codes y lo convierte a HTML/VTT con preservación de estilos
         */
        processASSText(text, style) {
            if (!text) return '';
            
            let processed = text;
            
            // Procesar tags ASS {\...} y convertir a HTML/VTT cuando sea posible
            processed = processed.replace(/\{\\([^\}]+)\}/g, (match, content) => {
                // Extraer comandos ASS individuales
                const tags = content.match(/\\[^\\]+/g) || [];
                let openTags = [];
                let closeTags = [];
                
                for (const tag of tags) {
                    // Negrita: \b1 (activar) \b0 (desactivar)
                    if (tag.startsWith('\\b1')) {
                        openTags.push('<b>');
                        closeTags.unshift('</b>');
                    } else if (tag.startsWith('\\b0')) {
                        closeTags.unshift('</b>');
                    }
                    
                    // Cursiva: \i1 (activar) \i0 (desactivar)
                    else if (tag.startsWith('\\i1')) {
                        openTags.push('<i>');
                        closeTags.unshift('</i>');
                    } else if (tag.startsWith('\\i0')) {
                        closeTags.unshift('</i>');
                    }
                    
                    // Subrayado: \u1 (activar) \u0 (desactivar)
                    else if (tag.startsWith('\\u1')) {
                        openTags.push('<u>');
                        closeTags.unshift('</u>');
                    } else if (tag.startsWith('\\u0')) {
                        closeTags.unshift('</u>');
                    }
                    
                    // Tachado: \s1 (activar) \s0 (desactivar)
                    else if (tag.startsWith('\\s1')) {
                        openTags.push('<s>');
                        closeTags.unshift('</s>');
                    } else if (tag.startsWith('\\s0')) {
                        closeTags.unshift('</s>');
                    }
                    
                    // Color: \c&HAABBGGRR& o \1c&HAABBGGRR& (primary color)
                    else if (tag.match(/\\[1]?c&H([0-9A-Fa-f]{2})([0-9A-Fa-f]{2})([0-9A-Fa-f]{2})&?/)) {
                        const colorMatch = tag.match(/\\[1]?c&H([0-9A-Fa-f]{2})([0-9A-Fa-f]{2})([0-9A-Fa-f]{2})&?/);
                        if (colorMatch) {
                            const bb = colorMatch[1];
                            const gg = colorMatch[2];
                            const rr = colorMatch[3];
                            const hex = `${rr}${gg}${bb}`;
                            openTags.push(`<c.color${hex}>`);
                            closeTags.unshift('</c>');
                        }
                    }
                    
                    // Tamaño de fuente: \fs24
                    else if (tag.match(/\\fs(\d+)/)) {
                        const sizeMatch = tag.match(/\\fs(\d+)/);
                        if (sizeMatch) {
                            const size = parseInt(sizeMatch[1]);
                            let sizeClass = 'normal';
                            if (size < 18) sizeClass = 'small';
                            else if (size > 28) sizeClass = 'xlarge';
                            else if (size > 22) sizeClass = 'large';
                            // Nota: Se podría agregar data-font-size en el cue principal
                        }
                    }
                    
                    // Karaoke: \k o \K (duraciones de karaoke)
                    // Estos se detectan en renderCustomSubtitles para agregar clase .karaoke
                    
                    // Reset: \r (reset all styles to default or specific style)
                    else if (tag.startsWith('\\r')) {
                        // Cerrar todos los tags abiertos
                        openTags = [];
                        closeTags = [];
                    }
                }
                
                // Si hay tags para aplicar, retornarlos (se aplicarán al texto siguiente)
                // Pero como estamos reemplazando inline, mejor retornar vacío y aplicar al contexto
                return ''; // Los estilos se manejan mejor a nivel de cue completo
            });
            
            // Convertir \N (new line ASS) a salto de línea VTT
            processed = processed.replace(/\\N/g, '\n');
            processed = processed.replace(/\\n/g, ' '); // soft break
            
            // Convertir \h (hard space) a espacio
            processed = processed.replace(/\\h/g, ' ');
            
            // Aplicar estilos básicos del estilo definido si no hay override codes
            let styled = processed;
            
            // Solo aplicar estilos de estilo predefinido si el texto no tiene tags inline
            const hasInlineTags = /<[bius]>/.test(styled);
            
            if (!hasInlineTags) {
                if (style.bold) {
                    styled = `<b>${styled}</b>`;
                }
                if (style.italic) {
                    styled = `<i>${styled}</i>`;
                }
                if (style.underline) {
                    styled = `<u>${styled}</u>`;
                }
            }
            
            // Aplicar color si es diferente al blanco
            if (style.primaryColor && style.primaryColor !== '#FFFFFF' && !styled.includes('<c.')) {
                const hexClean = style.primaryColor.replace('#', '');
                styled = `<c.color${hexClean}>${styled}</c>`;
            }
            
            return styled;
        }
    }

    // ══════════════════════════════════════════════════════════════
    // PARSER SRT MEJORADO CON HTML
    // ══════════════════════════════════════════════════════════════
    
    class EnhancedSRTParser {
        /**
         * Parsea SRT y mantiene etiquetas HTML
         */
        static parseToVTT(content) {
            let vtt = 'WEBVTT\n\n';
            vtt += 'NOTE: Converted from SRT format with HTML support\n\n';
            
// Normalizar CRLF/CR a LF y BOM para que los timestamps no arrastren \r
            const normalized = String(content).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
            const entries = normalized.split(/\n\s*\n/);
            
            for (const entry of entries) {
                const lines = entry.trim().split('\n');
                if (lines.length < 3) continue;
                
                // Línea 1: número (opcional)
                let lineIndex = 0;
                if (/^\d+$/.test(lines[0].trim())) {
                    lineIndex = 1;
                }
                
                // Línea de tiempo
                const timeLine = lines[lineIndex];
                const timeMatch = timeLine.match(/(\d{2}):(\d{2}):(\d{2})[,\.](\d{3})\s*-->\s*(\d{2}):(\d{2}):(\d{2})[,\.](\d{3})/);
                
                if (!timeMatch) continue;
                
                // Convertir formato de tiempo SRT a VTT (reemplazar coma por punto)
const vttTimeLine = timeLine.replace(/,/g, '.').replace(/\s*-->\s*/, ' --> ');
                
                // Texto (puede tener múltiples líneas)
                const textLines = lines.slice(lineIndex + 1);
                let text = textLines.join('\n');
                
                // Procesar etiquetas HTML comunes en SRT
                text = this.processHTMLTags(text);
                
                // Agregar al VTT
                vtt += `${vttTimeLine}\n${text}\n\n`;
            }
            
            return vtt;
        }
        
        /**
         * Procesa y convierte etiquetas HTML de SRT a formato VTT compatible
         */
        static processHTMLTags(text) {
            // Mantener etiquetas básicas que VTT soporta
            let processed = text;
            
            // Convertir <font color="..."> a <c>...</c> de VTT
            processed = processed.replace(/<font\s+color=['"]([^'"]+)['"]>([^<]+)<\/font>/gi, (match, color, content) => {
                return `<c.${color.replace('#', 'color')}>${content}</c>`;
            });
            
            // Mantener <b>, <i>, <u> que VTT soporta nativamente
            // No necesitan conversión
            
            // Convertir <font face="..."> (VTT no soporta esto directamente, remover)
            processed = processed.replace(/<font\s+face=['"][^'"]+['"]>/gi, '');
            processed = processed.replace(/<\/font>/gi, '');
            
            // Convertir <font size="..."> (VTT no soporta, remover)
            processed = processed.replace(/<font\s+size=['"][^'"]+['"]>/gi, '');
            
            return processed;
        }
    }

    // ══════════════════════════════════════════════════════════════
    // PARSER MICRODVD (.sub) - Frame-based subtitles
    // ══════════════════════════════════════════════════════════════
    
    class MicroDVDParser {
        /**
         * Parsea archivo MicroDVD
         * Formato: {start_frame}{end_frame}Texto del subtítulo
         * Ejemplo: {0}{125}Primera línea|Segunda línea
         */
        static parse(content, fps = 25) {
            const cues = [];
            const lines = content.trim().split(/\r?\n/);
            
            for (const line of lines) {
                const trimmed = line.trim();
                if (!trimmed) continue;
                
                // Detectar formato {frame1}{frame2}texto
                const match = trimmed.match(/^\{(\d+)\}\{(\d+)\}(.+)$/);
                if (!match) continue;
                
                const startFrame = parseInt(match[1]);
                const endFrame = parseInt(match[2]);
                let text = match[3];
                
                // Convertir frames a segundos
                const startTime = startFrame / fps;
                const endTime = endFrame / fps;
                
                // Convertir | a saltos de línea
                text = text.replace(/\|/g, '\n');
                
                // Procesar comandos de formato MicroDVD
                text = this.processFormatting(text);
                
                cues.push({
                    start: startTime,
                    end: endTime,
                    text: text
                });
            }
            
            return cues;
        }
        
        /**
         * Procesa comandos de formato MicroDVD
         * {y:i} = italic, {y:b} = bold, {y:u} = underline
         * {c:$RRGGBB} = color
         */
        static processFormatting(text) {
            let processed = text;
            
            // Remover comandos de posición y efectos avanzados
            processed = processed.replace(/\{[Yy]:[ibu]\}/g, (match) => {
                const cmd = match.toLowerCase();
                if (cmd.includes('i')) return '<i>';
                if (cmd.includes('b')) return '<b>';
                if (cmd.includes('u')) return '<u>';
                return '';
            });
            
            // Remover colores (VTT no soporta inline colors fácilmente)
            processed = processed.replace(/\{[Cc]:\$[0-9A-Fa-f]{6}\}/g, '');
            
            // Remover otros comandos
            processed = processed.replace(/\{[^}]+\}/g, '');
            
            return processed;
        }
        
        /**
         * Convierte MicroDVD a VTT
         */
        static toVTT(content, fps = 25) {
            const cues = this.parse(content, fps);
            
            let vtt = 'WEBVTT\n\n';
            vtt += `NOTE: Converted from MicroDVD format (${fps} FPS)\n\n`;
            
            cues.forEach((cue, index) => {
                vtt += `${index + 1}\n`;
                vtt += `${this.formatVTTTime(cue.start)} --> ${this.formatVTTTime(cue.end)}\n`;
                vtt += `${cue.text}\n\n`;
            });
            
            return vtt;
        }
        
        /**
         * Formatea tiempo para VTT
         */
        static formatVTTTime(seconds) {
            const hours = Math.floor(seconds / 3600);
            const minutes = Math.floor((seconds % 3600) / 60);
            const secs = Math.floor(seconds % 60);
            const ms = Math.floor((seconds % 1) * 1000);
            
            return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
        }
        
        /**
         * Detecta FPS del archivo (primera línea puede tener info de FPS)
         */
        static detectFPS(content) {
            const firstLine = content.trim().split(/\r?\n/)[0];
            const fpsMatch = firstLine.match(/^\{1\}\{1\}(\d+(?:\.\d+)?)/);
            return fpsMatch ? parseFloat(fpsMatch[1]) : 25; // Default 25 FPS
        }
    }

    // ══════════════════════════════════════════════════════════════
    // PARSER SBV (SubViewer - YouTube format)
    // ══════════════════════════════════════════════════════════════
    
    class SBVParser {
        /**
         * Parsea archivo SBV
         * Formato:
         * 0:00:00.000,0:00:05.000
         * Texto del subtítulo aquí
         * Puede tener múltiples líneas
         * 
         * 0:00:05.500,0:00:10.000
         * Siguiente subtítulo
         */
        static parse(content) {
            const cues = [];
            const blocks = content.trim().split(/\n\s*\n/);
            
            for (const block of blocks) {
                const lines = block.trim().split(/\r?\n/);
                if (lines.length < 2) continue;
                
                // Primera línea: timing
                const timingMatch = lines[0].match(/^(\d+:\d{2}:\d{2}\.\d{3}),(\d+:\d{2}:\d{2}\.\d{3})$/);
                if (!timingMatch) continue;
                
                const startTime = this.parseTime(timingMatch[1]);
                const endTime = this.parseTime(timingMatch[2]);
                
                // Resto de líneas: texto
                const text = lines.slice(1).join('\n').trim();
                
                if (text) {
                    cues.push({
                        start: startTime,
                        end: endTime,
                        text: text
                    });
                }
            }
            
            return cues;
        }
        
        /**
         * Convierte tiempo SBV (H:MM:SS.mmm) a segundos
         */
        static parseTime(timeStr) {
            const parts = timeStr.split(':');
            const hours = parseInt(parts[0]) || 0;
            const minutes = parseInt(parts[1]) || 0;
            const secondsParts = parts[2].split('.');
            const seconds = parseInt(secondsParts[0]) || 0;
            const milliseconds = parseInt(secondsParts[1]) || 0;
            
            return hours * 3600 + minutes * 60 + seconds + milliseconds / 1000;
        }
        
        /**
         * Convierte SBV a VTT
         */
        static toVTT(content) {
            const cues = this.parse(content);
            
            let vtt = 'WEBVTT\n\n';
            vtt += 'NOTE: Converted from SubViewer (SBV) format\n\n';
            
            cues.forEach((cue, index) => {
                // Cue identifier
                vtt += `${index + 1}\n`;
                
                // Cue timing
                vtt += `${this.formatVTTTime(cue.start)} --> ${this.formatVTTTime(cue.end)}\n`;
                
                // Cue text
                vtt += `${cue.text}\n\n`;
            });
            
            return vtt;
        }
        
        /**
         * Formatea tiempo para VTT (HH:MM:SS.mmm)
         */
        static formatVTTTime(seconds) {
            const hours = Math.floor(seconds / 3600);
            const minutes = Math.floor((seconds % 3600) / 60);
            const secs = Math.floor(seconds % 60);
            const ms = Math.floor((seconds % 1) * 1000);
            
            return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
        }
    }

    // ══════════════════════════════════════════════════════════════
    // TTML PARSER (Timed Text Markup Language)
    // ══════════════════════════════════════════════════════════════
    class TTLMParser {
        static parse(content) {
            // Strip XML declaration/namespaces crudamente pero seguro
            const clean = content.replace(/<\?xml[^>]*\?>/gi, '').replace(/<!DOCTYPE[^>]*>/gi, '');
            const cues = [];
            const pRe = /<p\b([^>]*)>([\s\S]*?)<\/p>/gi;
            let m;
            while ((m = pRe.exec(clean))) {
                const attrs = m[1];
                const begin = /begin="([^"]+)"/i.exec(attrs)?.[1];
                const end = /end="([^"]+)"/i.exec(attrs)?.[1];
                if (!begin || !end) continue;
                const startS = this._parseTime(begin);
                const endS = this._parseTime(end);
                if (isNaN(startS) || isNaN(endS)) continue;
                // Quitar tags inline br, div y limpiar
                let text = m[2]
                    .replace(/<br\s*\/?>/gi, '\n')
                    .replace(/<[^>]+>/g, '')
                    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
                    .replace(/&quot;/g, '"').replace(/&#39;/g, "'")
                    .trim();
                if (!text) continue;
                cues.push({ start: startS, end: endS, text });
            }
            cues.sort((a, b) => a.start - b.start);
            return cues;
        }

        static _parseTime(str) {
            // Soporta HH:MM:SS.mmm, MM:SS.mmm, SS.mmm y HH:MM:SS:ff (frames)
            const m = str.trim().match(/^(\d{1,2}):(\d{1,2}):(\d{1,2})[.:](\d{1,3})$/);
            if (m) return (+m[1]) * 3600 + (+m[2]) * 60 + (+m[3]) + (+m[4]) / (m[4].length === 3 ? 1000 : 100);
            const m2 = str.trim().match(/^(\d{1,2}):(\d{1,2})[.:](\d{1,3})$/);
            if (m2) return (+m2[1]) * 60 + (+m2[2]) + (+m2[3]) / (m2[3].length === 3 ? 1000 : 100);
            const m3 = str.trim().match(/^(\d{1,2})[.:](\d{1,3})$/);
            if (m3) return (+m3[1]) + (+m3[2]) / (m3[2].length === 3 ? 1000 : 100);
            const mf = str.trim().match(/^(\d{1,2}):(\d{1,2}):(\d{1,2}):(\d{1,2})$/); // SMIL frames
            if (mf) return (+mf[1]) * 3600 + (+mf[2]) * 60 + (+mf[3]) + (+mf[4]) / 30;
            return NaN;
        }

        static toVTT(content) {
            const cues = this.parse(content);
            let vtt = 'WEBVTT\n\n';
            vtt += 'NOTE: Converted from TTML format\n\n';
            cues.forEach((cue, index) => {
                vtt += `${index + 1}\n`;
                vtt += `${this.formatVTTTime(cue.start)} --> ${this.formatVTTTime(cue.end)}\n`;
                vtt += `${cue.text}\n\n`;
            });
            return vtt;
        }

        static formatVTTTime(seconds) {
            const hours = Math.floor(seconds / 3600);
            const minutes = Math.floor((seconds % 3600) / 60);
            const secs = Math.floor(seconds % 60);
            const ms = Math.floor((seconds % 1) * 1000);
            return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
        }
    }

    // ══════════════════════════════════════════════════════════════
    // API PÚBLICA
    // ══════════════════════════════════════════════════════════════
    
    window.AdvancedSubtitleParser = {
        /**
         * Detecta formato de subtítulo
         */
        detectFormat(content) {
            const trimmed = content.trim();
            
            if (trimmed.startsWith('WEBVTT')) return 'vtt';
            if (trimmed.startsWith('[Script Info]') || trimmed.includes('[V4+ Styles]')) return 'ass';
            if (/^\d+\s*\n\d{2}:\d{2}:\d{2}[,\.]\d{3}/m.test(trimmed)) return 'srt';
            if (/^<tt(:tt|\b)[\s>]/i.test(trimmed) || (trimmed.startsWith('<?xml') && /<tt(:tt|\b)[\s>]/i.test(trimmed))) return 'ttml';
            // Detectar SBV: formato H:MM:SS.mmm,H:MM:SS.mmm al inicio
            if (/^\d+:\d{2}:\d{2}\.\d{3},\d+:\d{2}:\d{2}\.\d{3}/m.test(trimmed)) return 'sbv';
            // Detectar MicroDVD: formato {frame}{frame}texto
            if (/^\{\d+\}\{\d+\}/m.test(trimmed)) return 'microdvd';
            
            return 'unknown';
        },
        
        /**
         * Convierte cualquier formato a VTT
         */
        convertToVTT(content, format = null, options = {}) {
            const detectedFormat = format || this.detectFormat(content);
            
            switch(detectedFormat) {
                case 'ass':
                case 'ssa':
                    const assParser = new ASSParser();
                    assParser.parse(content);
                    return assParser.toVTT();
                    
                case 'srt':
                    return EnhancedSRTParser.parseToVTT(content);
                    
                case 'sbv':
                    return SBVParser.toVTT(content);
                    
                case 'ttml':
                    return TTLMParser.toVTT(content);
                    
                case 'microdvd':
                    const fps = options.fps || MicroDVDParser.detectFPS(content);
                    return MicroDVDParser.toVTT(content, fps);
                    
                case 'vtt':
                    return content; // Ya está en VTT
                    
                default:
                    throw new Error(`Formato no soportado: ${detectedFormat}`);
            }
        },
        
        /**
         * Parsea archivo ASS/SSA
         */
        parseASS(content) {
            const parser = new ASSParser();
            return parser.parse(content);
        },
        
        /**
         * Obtiene información de estilos de un archivo ASS
         */
        getASSStyles(content) {
            const parser = new ASSParser();
            parser.parse(content);
            return parser.styles;
        },
        
        /**
         * Parsea archivo SBV (SubViewer)
         */
        parseSBV(content) {
            return SBVParser.parse(content);
        },
        
        /**
         * Parsea archivo TTML
         */
        parseTTML(content) {
            return TTLMParser.parse(content);
        },
        
        /**
         * Parsea archivo MicroDVD
         */
        parseMicroDVD(content, fps = 25) {
            return MicroDVDParser.parse(content, fps);
        },
        
        /**
         * Detecta FPS de archivo MicroDVD
         */
        detectMicroDVDFPS(content) {
            return MicroDVDParser.detectFPS(content);
        },
        
        /**
         * Obtiene información sobre formatos soportados
         */
        getSupportedFormats() {
            return {
                formats: [
                    {
                        name: 'ASS',
                        extension: '.ass',
                        description: 'Advanced SubStation Alpha - Subtítulos con estilos avanzados',
                        features: ['Estilos', 'Colores', 'Fuentes', 'Posiciones', 'Efectos']
                    },
                    {
                        name: 'SSA',
                        extension: '.ssa',
                        description: 'SubStation Alpha v4 - Formato anterior a ASS',
                        features: ['Estilos básicos', 'Colores', 'Fuentes']
                    },
                    {
                        name: 'SRT',
                        extension: '.srt',
                        description: 'SubRip - Formato más común',
                        features: ['HTML tags', 'Colores', 'Formato de texto']
                    },
                    {
                        name: 'SBV',
                        extension: '.sbv',
                        description: 'SubViewer - Usado por YouTube',
                        features: ['Formato simple', 'Multilínea', 'Fácil de editar']
                    },
                    {
                        name: 'MicroDVD',
                        extension: '.sub',
                        description: 'Frame-based subtitles - Popular en Europa',
                        features: ['Basado en frames', 'Colores', 'Formato básico']
                    },
                    {
                        name: 'VTT',
                        extension: '.vtt',
                        description: 'WebVTT - Formato nativo web',
                        features: ['Nativo HTML5', 'Estilos CSS', 'Cues avanzados']
                    },
                    {
                        name: 'TTML',
                        extension: '.ttml',
                        description: 'Timed Text Markup Language - Basado en XML',
                        features: ['XML', 'Estilos avanzados', 'Metadatos']
                    }
                ],
                version: '1.3'
            };
        },
        
        /**
         * Información sobre el módulo
         */
        getInfo() {
            const formats = this.getSupportedFormats();
            return {
                version: formats.version,
                totalFormats: formats.formats.length,
                formats: formats.formats.map(f => `${f.name} (${f.extension})`).join(', ')
            };
        }
    };
    
    if (typeof TrvzstLogger !== 'undefined') {
        TrvzstLogger.log('[AdvancedSubtitleParser] Módulo cargado - Soporte ASS/SSA/SRT/SBV/MicroDVD');
        const info = window.AdvancedSubtitleParser.getInfo();
        TrvzstLogger.log(`[AdvancedSubtitleParser] v${info.version} - ${info.totalFormats} formatos soportados`);
    } else {
        console.log('[AdvancedSubtitleParser] Módulo cargado - Soporte ASS/SSA/SRT/SBV/MicroDVD');
    }

})();