/* ============================================================
   SNAPSHOT EDITOR — Editor de capturas avanzado
   · Herramientas: lápiz, resaltador, flecha, rectángulo, círculo, texto
   · Paleta de 12 colores + selector personalizado
   · Grosor ajustable: 1-20px
   · Historial: 50 niveles de deshacer/rehacer
   · Atajos de teclado y soporte táctil
   · Exportación como PNG
   ============================================================ */

class SnapshotEditor {
    constructor() {
        this.modal = null;
        this.canvas = null;
        this.ctx = null;
        this.originalImage = null;
        
        // Herramientas
        this.tools = {
            pencil: { name: 'Lápiz', icon: 'edit', key: 'P' },
            highlighter: { name: 'Resaltador', icon: 'highlight', key: 'H' },
            arrow: { name: 'Flecha', icon: 'arrow_forward', key: 'A' },
            rect: { name: 'Rectángulo', icon: 'crop_square', key: 'R' },
            circle: { name: 'Círculo', icon: 'circle', key: 'C' },
            text: { name: 'Texto', icon: 'text_fields', key: 'T' }
        };
        
        this.currentTool = 'pencil';
        this.currentColor = '#ff0000';
        this.lineWidth = 3;
        
        // Paleta de colores predefinidos
        this.colorPalette = [
            '#ff0000', '#ff6b00', '#ffd500', '#00ff00',
            '#00ffff', '#0066ff', '#6600ff', '#ff00ff',
            '#ffffff', '#808080', '#404040', '#000000'
        ];
        
        // Historial (máximo 50 niveles)
        this.history = [];
        this.historyIndex = -1;
        this.maxHistory = 50;
        
        // Estado de dibujo
        this.isDrawing = false;
        this.startX = 0;
        this.startY = 0;
        this.currentX = 0;
        this.currentY = 0;
        
        // Para almacenar formas temporales
        this.tempCanvas = null;
        this.tempCtx = null;
        
        this.init();
    }

    init() {
        this.createModal();
        this.attachEventListeners();
    }

    createModal() {
        // Crear modal flotante
        const modal = document.createElement('div');
        modal.className = 'snapshot-editor-modal';
        modal.id = 'snapshotEditorModal';
        modal.hidden = true;
        modal.setAttribute('role', 'dialog');
        modal.setAttribute('aria-modal', 'true');
        modal.setAttribute('aria-labelledby', 'snapshotEditorTitle');
        
        modal.innerHTML = `
            <div class="modal-backdrop" style="background:rgba(0,0,0,0.85);"></div>
            <div class="modal-panel glass" style="max-width:90vw;max-height:90vh;display:flex;flex-direction:column;">
                <div class="modal-header">
                    <h3 id="snapshotEditorTitle">
                        <span class="material-icons-round">photo_camera</span> Editor de captura
                    </h3>
                    <button class="modal-close" id="snapshotEditorClose" aria-label="Cerrar">
                        <span class="material-icons-round">close</span>
                    </button>
                </div>
                
                <!-- Toolbar -->
                <div class="snapshot-toolbar">
                    <!-- Herramientas -->
                    <div class="snapshot-tools-group">
                        ${Object.entries(this.tools).map(([id, tool]) => `
                            <button class="snapshot-tool-btn ${id === 'pencil' ? 'active' : ''}" 
                                    data-tool="${id}" 
                                    title="${tool.name} (${tool.key})"
                                    aria-label="${tool.name}">
                                <span class="material-icons-round">${tool.icon}</span>
                            </button>
                        `).join('')}
                    </div>
                    
                    <!-- Paleta de colores -->
                    <div class="snapshot-color-group">
                        ${this.colorPalette.map(color => `
                            <button class="snapshot-color-btn ${color === this.currentColor ? 'active' : ''}" 
                                    data-color="${color}"
                                    style="background:${color};"
                                    title="${color}"
                                    aria-label="Color ${color}"></button>
                        `).join('')}
                        <input type="color" id="snapshotColorPicker" value="${this.currentColor}" 
                               class="snapshot-color-picker" title="Color personalizado">
                    </div>
                    
                    <!-- Grosor -->
                    <div class="snapshot-width-group">
                        <label style="font-size:0.75rem;color:var(--text-dim);">Grosor:</label>
                        <input type="range" id="snapshotLineWidth" min="1" max="20" value="3" 
                               style="width:100px;" aria-label="Grosor de línea">
                        <span id="snapshotWidthValue" style="font-size:0.75rem;min-width:30px;">3px</span>
                    </div>
                    
                    <!-- Acciones -->
                    <div class="snapshot-actions-group">
                        <button class="chip-btn" id="snapshotUndo" title="Deshacer (Ctrl+Z)" aria-label="Deshacer">
                            <span class="material-icons-round">undo</span>
                        </button>
                        <button class="chip-btn" id="snapshotRedo" title="Rehacer (Ctrl+Y)" aria-label="Rehacer">
                            <span class="material-icons-round">redo</span>
                        </button>
                        <button class="chip-btn" id="snapshotClear" title="Limpiar todo" aria-label="Limpiar">
                            <span class="material-icons-round">delete</span>
                        </button>
                        <button class="chip-btn" id="snapshotDownload" 
                                style="background:var(--accent);color:var(--on-accent);"
                                title="Descargar PNG" aria-label="Descargar">
                            <span class="material-icons-round">download</span>
                        </button>
                    </div>
                </div>
                
                <!-- Canvas container -->
                <div class="snapshot-canvas-container" style="flex:1;overflow:auto;background:#000;position:relative;">
                    <canvas id="snapshotEditorCanvas" style="display:block;max-width:100%;height:auto;margin:auto;"></canvas>
                </div>
            </div>
        `;
        
        document.body.appendChild(modal);
        this.modal = modal;
        this.canvas = modal.querySelector('#snapshotEditorCanvas');
        this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
        
        // Canvas temporal para preview de formas
        this.tempCanvas = document.createElement('canvas');
        this.tempCtx = this.tempCanvas.getContext('2d');
        
        // Añadir estilos
        this.addStyles();
    }

    addStyles() {
        if (document.getElementById('snapshotEditorStyles')) return;
        
        const style = document.createElement('style');
        style.id = 'snapshotEditorStyles';
        style.textContent = `
            .snapshot-editor-modal .modal-panel {
                width: 90vw;
                max-width: 1200px;
            }
            
            .snapshot-toolbar {
                display: flex;
                align-items: center;
                gap: 1rem;
                padding: 0.75rem;
                border-bottom: 1px solid var(--border);
                flex-wrap: wrap;
                background: var(--surface-solid);
            }
            
            .snapshot-tools-group,
            .snapshot-color-group,
            .snapshot-width-group,
            .snapshot-actions-group {
                display: flex;
                align-items: center;
                gap: 0.5rem;
            }
            
            .snapshot-tool-btn {
                width: 36px;
                height: 36px;
                border-radius: var(--r-sm);
                background: transparent;
                border: 1px solid var(--border);
                color: var(--text);
                cursor: pointer;
                display: flex;
                align-items: center;
                justify-content: center;
                transition: all 0.18s ease;
            }
            
            .snapshot-tool-btn:hover {
                background: var(--accent-soft);
                border-color: var(--accent);
                color: var(--accent);
                transform: scale(1.05);
            }
            
            .snapshot-tool-btn.active {
                background: var(--accent);
                color: var(--on-accent);
                border-color: var(--accent);
            }
            
            .snapshot-color-btn {
                width: 28px;
                height: 28px;
                border-radius: 50%;
                border: 2px solid var(--border);
                cursor: pointer;
                transition: all 0.18s ease;
                box-shadow: 0 2px 4px rgba(0,0,0,0.2);
            }
            
            .snapshot-color-btn:hover {
                transform: scale(1.15);
                box-shadow: 0 3px 8px rgba(0,0,0,0.3);
            }
            
            .snapshot-color-btn.active {
                border-color: var(--accent);
                border-width: 3px;
                transform: scale(1.1);
            }
            
            .snapshot-color-picker {
                width: 36px;
                height: 28px;
                border-radius: var(--r-sm);
                border: 1px solid var(--border);
                cursor: pointer;
                background: transparent;
            }
            
            .snapshot-canvas-container {
                display: flex;
                align-items: center;
                justify-content: center;
            }
            
            .snapshot-canvas-container canvas {
                cursor: crosshair;
                box-shadow: 0 4px 24px rgba(0,0,0,0.4);
            }
        `;
        
        document.head.appendChild(style);
    }

    attachEventListeners() {
        if (!this.modal) return;
        
        // Cerrar modal
        this.modal.querySelector('#snapshotEditorClose').addEventListener('click', () => this.close());
        this.modal.querySelector('.modal-backdrop').addEventListener('click', () => this.close());
        
        // Herramientas
        this.modal.querySelectorAll('.snapshot-tool-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const tool = btn.dataset.tool;
                this.setTool(tool);
            });
        });
        
        // Colores
        this.modal.querySelectorAll('.snapshot-color-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                this.setColor(btn.dataset.color);
            });
        });
        
        const colorPicker = this.modal.querySelector('#snapshotColorPicker');
        colorPicker.addEventListener('input', (e) => {
            this.setColor(e.target.value);
        });
        
        // Grosor
        const widthSlider = this.modal.querySelector('#snapshotLineWidth');
        const widthValue = this.modal.querySelector('#snapshotWidthValue');
        widthSlider.addEventListener('input', (e) => {
            this.lineWidth = parseInt(e.target.value);
            widthValue.textContent = `${this.lineWidth}px`;
        });
        
        // Acciones
        this.modal.querySelector('#snapshotUndo').addEventListener('click', () => this.undo());
        this.modal.querySelector('#snapshotRedo').addEventListener('click', () => this.redo());
        this.modal.querySelector('#snapshotClear').addEventListener('click', () => this.clear());
        this.modal.querySelector('#snapshotDownload').addEventListener('click', () => this.download());
        
        // Canvas - eventos de ratón
        this.canvas.addEventListener('mousedown', (e) => this.onMouseDown(e));
        this.canvas.addEventListener('mousemove', (e) => this.onMouseMove(e));
        this.canvas.addEventListener('mouseup', (e) => this.onMouseUp(e));
        this.canvas.addEventListener('mouseleave', (e) => this.onMouseUp(e));
        
        // Canvas - eventos táctiles
        this.canvas.addEventListener('touchstart', (e) => this.onTouchStart(e), { passive: false });
        this.canvas.addEventListener('touchmove', (e) => this.onTouchMove(e), { passive: false });
        this.canvas.addEventListener('touchend', (e) => this.onTouchEnd(e));
        
        // Atajos de teclado
        document.addEventListener('keydown', (e) => this.onKeyDown(e));
    }

    open(imageDataURL) {
        if (!imageDataURL) return;
        
        // Cargar imagen
        const img = new Image();
        img.onload = () => {
            this.originalImage = img;
            
            // Configurar canvas con el tamaño de la imagen
            this.canvas.width = img.width;
            this.canvas.height = img.height;
            this.tempCanvas.width = img.width;
            this.tempCanvas.height = img.height;
            
            // Dibujar imagen inicial
            this.ctx.drawImage(img, 0, 0);
            
            // Guardar estado inicial en historial
            this.saveState();
            
            // Mostrar modal
            this.modal.hidden = false;
        };
        
        img.onerror = () => {
            console.error('[SnapshotEditor] Error al cargar imagen');
            if (window.showTrvzstNotify) {
                window.showTrvzstNotify('Error al cargar la imagen', 'error', 3000);
            }
        };
        
        img.src = imageDataURL;
    }

    close() {
        this.modal.hidden = true;
        this.reset();
    }

    reset() {
        this.history = [];
        this.historyIndex = -1;
        this.isDrawing = false;
        if (this.ctx) {
            this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        }
    }

    setTool(tool) {
        if (!this.tools[tool]) return;
        
        this.currentTool = tool;
        
        // Actualizar UI
        this.modal.querySelectorAll('.snapshot-tool-btn').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.tool === tool);
        });
        
        // Cambiar cursor según herramienta
        if (tool === 'text') {
            this.canvas.style.cursor = 'text';
        } else {
            this.canvas.style.cursor = 'crosshair';
        }
    }

    setColor(color) {
        this.currentColor = color;
        
        // Actualizar color picker
        const colorPicker = this.modal.querySelector('#snapshotColorPicker');
        if (colorPicker) colorPicker.value = color;
        
        // Actualizar UI de botones
        this.modal.querySelectorAll('.snapshot-color-btn').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.color === color);
        });
    }

    // ── Eventos de dibujo (ratón) ──

    onMouseDown(e) {
        const rect = this.canvas.getBoundingClientRect();
        this.startX = (e.clientX - rect.left) * (this.canvas.width / rect.width);
        this.startY = (e.clientY - rect.top) * (this.canvas.height / rect.height);
        this.currentX = this.startX;
        this.currentY = this.startY;
        this.isDrawing = true;
        
        if (this.currentTool === 'text') {
            this.drawText();
        } else if (this.currentTool === 'pencil' || this.currentTool === 'highlighter') {
            this.ctx.beginPath();
            this.ctx.moveTo(this.startX, this.startY);
        }
    }

    onMouseMove(e) {
        if (!this.isDrawing) return;
        
        const rect = this.canvas.getBoundingClientRect();
        this.currentX = (e.clientX - rect.left) * (this.canvas.width / rect.width);
        this.currentY = (e.clientY - rect.top) * (this.canvas.height / rect.height);
        
        if (this.currentTool === 'pencil' || this.currentTool === 'highlighter') {
            this.drawLine(this.currentX, this.currentY);
        } else {
            this.drawPreview();
        }
    }

    onMouseUp(e) {
        if (!this.isDrawing) return;
        this.isDrawing = false;
        
        if (this.currentTool === 'pencil' || this.currentTool === 'highlighter') {
            // Ya dibujado en tiempo real
        } else if (this.currentTool !== 'text') {
            this.drawShape();
        }
        
        this.saveState();
    }

    // ── Eventos táctiles ──

    onTouchStart(e) {
        e.preventDefault();
        if (e.touches.length !== 1) return;
        
        const touch = e.touches[0];
        const rect = this.canvas.getBoundingClientRect();
        this.startX = (touch.clientX - rect.left) * (this.canvas.width / rect.width);
        this.startY = (touch.clientY - rect.top) * (this.canvas.height / rect.height);
        this.currentX = this.startX;
        this.currentY = this.startY;
        this.isDrawing = true;
        
        if (this.currentTool === 'text') {
            this.drawText();
        } else if (this.currentTool === 'pencil' || this.currentTool === 'highlighter') {
            this.ctx.beginPath();
            this.ctx.moveTo(this.startX, this.startY);
        }
    }

    onTouchMove(e) {
        e.preventDefault();
        if (!this.isDrawing || e.touches.length !== 1) return;
        
        const touch = e.touches[0];
        const rect = this.canvas.getBoundingClientRect();
        this.currentX = (touch.clientX - rect.left) * (this.canvas.width / rect.width);
        this.currentY = (touch.clientY - rect.top) * (this.canvas.height / rect.height);
        
        if (this.currentTool === 'pencil' || this.currentTool === 'highlighter') {
            this.drawLine(this.currentX, this.currentY);
        } else {
            this.drawPreview();
        }
    }

    onTouchEnd(e) {
        if (!this.isDrawing) return;
        this.isDrawing = false;
        
        if (this.currentTool !== 'pencil' && this.currentTool !== 'highlighter' && this.currentTool !== 'text') {
            this.drawShape();
        }
        
        this.saveState();
    }

    // ── Métodos de dibujo ──

    drawLine(x, y) {
        this.ctx.strokeStyle = this.currentColor;
        this.ctx.lineWidth = this.lineWidth;
        this.ctx.lineCap = 'round';
        this.ctx.lineJoin = 'round';
        
        if (this.currentTool === 'highlighter') {
            this.ctx.globalAlpha = 0.4;
        } else {
            this.ctx.globalAlpha = 1;
        }
        
        this.ctx.lineTo(x, y);
        this.ctx.stroke();
    }

    drawPreview() {
        // Restaurar última imagen guardada
        const lastState = this.history[this.historyIndex];
        if (lastState) {
            this.ctx.putImageData(lastState, 0, 0);
        }
        
        // Dibujar preview temporal
        this.ctx.strokeStyle = this.currentColor;
        this.ctx.fillStyle = this.currentColor;
        this.ctx.lineWidth = this.lineWidth;
        this.ctx.globalAlpha = 1;
        this.ctx.setLineDash([]);
        
        const width = this.currentX - this.startX;
        const height = this.currentY - this.startY;
        
        switch (this.currentTool) {
            case 'rect':
                this.ctx.strokeRect(this.startX, this.startY, width, height);
                break;
            case 'circle':
                const radius = Math.sqrt(width * width + height * height);
                this.ctx.beginPath();
                this.ctx.arc(this.startX, this.startY, radius, 0, Math.PI * 2);
                this.ctx.stroke();
                break;
            case 'arrow':
                this.drawArrowPreview(this.startX, this.startY, this.currentX, this.currentY);
                break;
        }
    }

    drawShape() {
        this.ctx.strokeStyle = this.currentColor;
        this.ctx.fillStyle = this.currentColor;
        this.ctx.lineWidth = this.lineWidth;
        this.ctx.globalAlpha = 1;
        this.ctx.setLineDash([]);
        
        const width = this.currentX - this.startX;
        const height = this.currentY - this.startY;
        
        switch (this.currentTool) {
            case 'rect':
                this.ctx.strokeRect(this.startX, this.startY, width, height);
                break;
            case 'circle':
                const radius = Math.sqrt(width * width + height * height);
                this.ctx.beginPath();
                this.ctx.arc(this.startX, this.startY, radius, 0, Math.PI * 2);
                this.ctx.stroke();
                break;
            case 'arrow':
                this.drawArrow(this.startX, this.startY, this.currentX, this.currentY);
                break;
        }
    }

    drawArrow(fromX, fromY, toX, toY) {
        const headLength = Math.max(10, this.lineWidth * 3);
        const angle = Math.atan2(toY - fromY, toX - fromX);
        
        // Línea principal
        this.ctx.beginPath();
        this.ctx.moveTo(fromX, fromY);
        this.ctx.lineTo(toX, toY);
        this.ctx.stroke();
        
        // Cabeza de la flecha
        this.ctx.beginPath();
        this.ctx.moveTo(toX, toY);
        this.ctx.lineTo(
            toX - headLength * Math.cos(angle - Math.PI / 6),
            toY - headLength * Math.sin(angle - Math.PI / 6)
        );
        this.ctx.lineTo(
            toX - headLength * Math.cos(angle + Math.PI / 6),
            toY - headLength * Math.sin(angle + Math.PI / 6)
        );
        this.ctx.closePath();
        this.ctx.fill();
    }

    drawArrowPreview(fromX, fromY, toX, toY) {
        this.drawArrow(fromX, fromY, toX, toY);
    }

    drawText() {
        const text = prompt('Escribe el texto:', '');
        if (!text) return;
        
        this.ctx.font = `${this.lineWidth * 8}px Arial`;
        this.ctx.fillStyle = this.currentColor;
        this.ctx.globalAlpha = 1;
        this.ctx.fillText(text, this.startX, this.startY);
        
        this.saveState();
    }

    // ── Historial ──

    saveState() {
        // Eliminar estados futuros si estamos en medio del historial
        if (this.historyIndex < this.history.length - 1) {
            this.history = this.history.slice(0, this.historyIndex + 1);
        }
        
        // Guardar estado actual
        const imageData = this.ctx.getImageData(0, 0, this.canvas.width, this.canvas.height);
        this.history.push(imageData);
        
        // Limitar historial a maxHistory estados (shift baja el índice 1)
        if (this.history.length > this.maxHistory) {
            this.history.shift();
        }
        
        // Apuntar siempre al estado más reciente (evita índice fuera de rango)
        this.historyIndex = this.history.length - 1;
        
        this.updateHistoryButtons();
    }

    undo() {
        if (this.historyIndex > 0) {
            this.historyIndex--;
            const state = this.history[this.historyIndex];
            this.ctx.putImageData(state, 0, 0);
            this.updateHistoryButtons();
        }
    }

    redo() {
        if (this.historyIndex < this.history.length - 1) {
            this.historyIndex++;
            const state = this.history[this.historyIndex];
            this.ctx.putImageData(state, 0, 0);
            this.updateHistoryButtons();
        }
    }

    updateHistoryButtons() {
        const undoBtn = this.modal.querySelector('#snapshotUndo');
        const redoBtn = this.modal.querySelector('#snapshotRedo');
        
        if (undoBtn) {
            undoBtn.disabled = this.historyIndex <= 0;
            undoBtn.style.opacity = this.historyIndex <= 0 ? '0.3' : '1';
        }
        
        if (redoBtn) {
            redoBtn.disabled = this.historyIndex >= this.history.length - 1;
            redoBtn.style.opacity = this.historyIndex >= this.history.length - 1 ? '0.3' : '1';
        }
    }

    clear() {
        if (!confirm('¿Limpiar todas las anotaciones?')) return;
        
        // Redibujar imagen original
        if (this.originalImage) {
            this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
            this.ctx.drawImage(this.originalImage, 0, 0);
            this.saveState();
        }
    }

    download() {
        try {
            const dataURL = this.canvas.toDataURL('image/png');
            const link = document.createElement('a');
            const timestamp = new Date().toISOString().replace(/:/g, '-').split('.')[0];
            link.download = `snapshot-edited-${timestamp}.png`;
            link.href = dataURL;
            document.body.appendChild(link);
            link.click();
            link.remove();
            
            if (window.showTrvzstNotify) {
                window.showTrvzstNotify('Captura descargada', 'success', 2000);
            }
        } catch (error) {
            console.error('[SnapshotEditor] Error al descargar:', error);
            if (window.showTrvzstNotify) {
                window.showTrvzstNotify('Error al descargar', 'error', 3000);
            }
        }
    }

    // ── Atajos de teclado ──

    onKeyDown(e) {
        // Solo procesar si el modal está abierto
        if (this.modal.hidden) return;
        
        // Ignorar si está escribiendo en un input
        if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
        
        const key = e.key.toUpperCase();
        
        // Ctrl+Z: Deshacer
        if (e.ctrlKey && key === 'Z') {
            e.preventDefault();
            this.undo();
            return;
        }
        
        // Ctrl+Y: Rehacer
        if (e.ctrlKey && key === 'Y') {
            e.preventDefault();
            this.redo();
            return;
        }
        
        // Herramientas
        for (const [toolId, tool] of Object.entries(this.tools)) {
            if (key === tool.key) {
                e.preventDefault();
                this.setTool(toolId);
                return;
            }
        }
    }
}

// Inicialización automática
if (typeof window !== 'undefined') {
    window.SnapshotEditor = SnapshotEditor;
    
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => {
            scheduleIdle(() => { window.snapshotEditorInstance = new SnapshotEditor(); });
        });
    } else {
        scheduleIdle(() => { window.snapshotEditorInstance = new SnapshotEditor(); });
    }
}

// Export para módulos
if (typeof module !== 'undefined' && module.exports) {
    module.exports = SnapshotEditor;
}
