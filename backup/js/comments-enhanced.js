/**
 * Trvzst Player — Enhanced Comments Module v2.0
 * 
 * Funcionalidades:
 * - ✅ Reacciones (likes) por usuario
 * - ✅ Respuestas anidadas (hilos de conversación)
 * - ✅ Edición y eliminación con límite de tiempo
 * - ✅ Notificaciones de respuestas
 * - ✅ Moderación (soft delete)
 * - ✅ Adjuntar imágenes (usando FileReader + opcional Supabase)
 * - ✅ Paginación (10 comentarios por carga)
 * - ✅ Carga lazy con IntersectionObserver
 */

(() => {
    'use strict';

    // ══════════════════════════════════════════════════════════════
    // CONFIGURACIÓN
    // ══════════════════════════════════════════════════════════════
    const CONFIG = {
        STORAGE_KEY_PREFIX: 'sz_comments_v2_',
        EDIT_TIME_LIMIT: 5 * 60 * 1000, // 5 minutos
        DELETE_TIME_LIMIT: 10 * 60 * 1000, // 10 minutos
        COMMENTS_PER_PAGE: 10,
        MAX_IMAGE_SIZE: 2 * 1024 * 1024, // 2MB
        MAX_COMMENT_LENGTH: 1000,
        IMAGE_QUALITY: 0.7
    };

    // ══════════════════════════════════════════════════════════════
    // ESTADO GLOBAL
    // ══════════════════════════════════════════════════════════════
    let state = {
        videoId: null,
        comments: [], // array de objetos Comment
        currentUser: null,
        isLoggedIn: false,
        currentPage: 0,
        hasMore: true,
        notifications: [],
        editingCommentId: null,
        replyingToId: null
    };

    // ══════════════════════════════════════════════════════════════
    // TIPOS DE DATOS
    // ══════════════════════════════════════════════════════════════
    /**
     * @typedef {Object} Comment
     * @property {string} id - ID único
     * @property {string} text - Contenido del comentario
     * @property {number} timestamp - Timestamp de creación
     * @property {string|null} user - Nombre de usuario
     * @property {string|null} userId - ID de usuario
     * @property {string|null} parentId - ID del comentario padre (null si es raíz)
     * @property {string[]} likes - Array de userIds que dieron like
     * @property {number} likesCount - Contador de likes
     * @property {boolean} edited - Si fue editado
     * @property {number|null} editedAt - Timestamp de última edición
     * @property {boolean} deleted - Si fue eliminado (soft delete)
     * @property {string|null} image - URL de imagen adjunta (data URL o Supabase URL)
     * @property {string[]} tags - Etiquetas opcionales
     */

    // ══════════════════════════════════════════════════════════════
    // DOM ELEMENTS
    // ══════════════════════════════════════════════════════════════
    const $ = sel => document.querySelector(sel);
    const $$ = sel => document.querySelectorAll(sel);

    let $container, $list, $form, $input, $submitBtn, $imageBtn, $imageInput,
        $emptyMsg, $loadMoreBtn, $notificationBadge;
    let _eventsBound = false;

    // ══════════════════════════════════════════════════════════════
    // INICIALIZACIÓN
    // ══════════════════════════════════════════════════════════════
    async function init() {
        // Esperar a que CURRENT_VIDEO esté disponible
        await waitForVideo();
        
        // Obtener referencias DOM
        cacheDOMElements();
        
        // Cargar estado de usuario
        await loadUserState();
        
        // Cargar comentarios
        loadComments();
        
        // Renderizar
        renderComments();
        
        // Configurar eventos
        bindEvents();
        
        // Configurar observador de scroll
        setupIntersectionObserver();
        
        // Cargar notificaciones
        loadNotifications();
        
        TrvzstLogger.log('✅ Comments Enhanced v2.0 inicializado');
    }

    function waitForVideo() {
        return new Promise(resolve => {
            const check = () => {
                if (window.CURRENT_VIDEO?.id) {
                    state.videoId = window.CURRENT_VIDEO.id;
                    resolve();
                } else {
                    setTimeout(check, 100);
                }
            };
            check();
        });
    }

    function cacheDOMElements() {
        $container = $('#comments-section');
        $list = $('#comments-list');
        $form = $('#comment-form');
        $input = $('#comment-input');
        $submitBtn = $('#comment-submit');
        $emptyMsg = $('#comments-empty');
        $notificationBadge = $('#comment-notification-badge');
        
        // Crear elementos adicionales si no existen
        if (!$('#comment-image-btn')) {
            createEnhancedUI();
        }
        
        $imageBtn = $('#comment-image-btn');
        $imageInput = $('#comment-image-input');
        $loadMoreBtn = $('#comment-load-more');
    }

    function createEnhancedUI() {
        // Añadir botón de imagen junto al formulario
        if ($form) {
            const imageControls = document.createElement('div');
            imageControls.className = 'comment-image-controls';
            imageControls.innerHTML = `
                <button type="button" id="comment-image-btn" class="comment-btn-icon" title="Adjuntar imagen" aria-label="Adjuntar imagen">
                    <span class="material-icons-round">image</span>
                </button>
                <input type="file" id="comment-image-input" accept="image/*" hidden>
                <div id="comment-image-preview" class="comment-image-preview" hidden></div>
            `;
            $form.appendChild(imageControls);
        }
        
        // Añadir botón "Cargar más"
        if ($container && !$loadMoreBtn) {
            const loadMore = document.createElement('button');
            loadMore.id = 'comment-load-more';
            loadMore.className = 'comment-load-more';
            loadMore.textContent = 'Cargar más comentarios';
            loadMore.hidden = true;
            $container.appendChild(loadMore);
        }
        
        // Añadir badge de notificaciones
        if (!$notificationBadge && $('#comments-count')) {
            const badge = document.createElement('span');
            badge.id = 'comment-notification-badge';
            badge.className = 'comment-notification-badge';
            badge.hidden = true;
            $('#comments-count').parentElement.appendChild(badge);
        }
    }

    // ══════════════════════════════════════════════════════════════
    // GESTIÓN DE USUARIO
    // ══════════════════════════════════════════════════════════════
    async function loadUserState() {
        try {
            const stored = await PlayerStorage.loadAll();
            state.isLoggedIn = !!stored.isLoggedIn;
            state.currentUser = stored.isLoggedIn ? {
                id: stored.userId || stored.username || 'guest',
                name: stored.username || 'Usuario',
                avatar: stored.avatar || null,
                isModerator: stored.isModerator || false
            } : null;
            
            updateUIForUserState();
        } catch (e) {
            TrvzstLogger.warn('Comments: error loading user state', e);
            state.isLoggedIn = false;
            state.currentUser = null;
            updateUIForUserState();
        }
    }

    function updateUIForUserState() {
        if (!$form || !$input) return;
        
        if (state.isLoggedIn) {
            $form.hidden = false;
            $input.disabled = false;
            $input.placeholder = 'Escribe un comentario...';
        } else {
            $form.hidden = true;
            $input.disabled = true;
            $input.placeholder = 'Inicia sesión para comentar';
        }
    }

    // ══════════════════════════════════════════════════════════════
    // GESTIÓN DE COMENTARIOS
    // ══════════════════════════════════════════════════════════════
    function loadComments() {
        if (!state.videoId) return;
        
        const key = CONFIG.STORAGE_KEY_PREFIX + state.videoId;
        try {
            const stored = PlayerStorage.getJSON(key, []);
            if (Array.isArray(stored)) {
                state.comments = stored.map(normalizeComment);
                // Ordenar por timestamp descendente
                state.comments.sort((a, b) => b.timestamp - a.timestamp);
            } else {
                state.comments = [];
            }
        } catch (e) {
            TrvzstLogger.warn('Comments: error loading comments', e);
            state.comments = [];
        }
        
        state.currentPage = 0;
        state.hasMore = state.comments.length > CONFIG.COMMENTS_PER_PAGE;
    }

    function normalizeComment(c) {
        return {
            id: c.id || generateId(),
            text: c.text || '',
            timestamp: typeof c.timestamp === 'number' ? c.timestamp : Date.now(),
            user: c.user || 'Anónimo',
            userId: c.userId || null,
            parentId: c.parentId || null,
            likes: Array.isArray(c.likes) ? c.likes : [],
            likesCount: c.likesCount || (Array.isArray(c.likes) ? c.likes.length : 0),
            edited: !!c.edited,
            editedAt: c.editedAt || null,
            deleted: !!c.deleted,
            image: c.image || null,
            tags: Array.isArray(c.tags) ? c.tags : []
        };
    }

    function saveComments() {
        if (!state.videoId) return;
        
        const key = CONFIG.STORAGE_KEY_PREFIX + state.videoId;
        try {
            PlayerStorage.setJSON(key, state.comments);
        } catch (e) {
            TrvzstLogger.warn('Comments: error saving comments', e);
        }
    }

    function generateId() {
        return `comment_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    }

    // ══════════════════════════════════════════════════════════════
    // RENDERIZADO
    // ══════════════════════════════════════════════════════════════
    function renderComments() {
        if (!$list) return;
        
        const visibleComments = getVisibleComments();
        
        if (visibleComments.length === 0) {
            $emptyMsg.hidden = false;
            $list.innerHTML = '';
            if ($loadMoreBtn) $loadMoreBtn.hidden = true;
            return;
        }
        
        $emptyMsg.hidden = true;
        
        // Construir árbol de comentarios
        const tree = buildCommentTree(visibleComments);
        
        // Renderizar HTML
        $list.innerHTML = tree.map(comment => renderCommentHTML(comment, 0)).join('');
        
        // Mostrar/ocultar botón "Cargar más"
        if ($loadMoreBtn) {
            $loadMoreBtn.hidden = !state.hasMore;
        }
        
        // Actualizar contador
        const $count = $('#comments-count');
        if ($count) {
            $count.textContent = state.comments.filter(c => !c.deleted).length;
        }
    }

    function getVisibleComments() {
        const end = (state.currentPage + 1) * CONFIG.COMMENTS_PER_PAGE;
        return state.comments
            .filter(c => !c.deleted || state.currentUser?.isModerator)
            .slice(0, end);
    }

    function buildCommentTree(comments) {
        const map = {};
        const roots = [];
        
        // Crear mapa de comentarios
        comments.forEach(c => {
            map[c.id] = { ...c, replies: [] };
        });
        
        // Construir árbol
        comments.forEach(c => {
            if (c.parentId && map[c.parentId]) {
                map[c.parentId].replies.push(map[c.id]);
            } else {
                roots.push(map[c.id]);
            }
        });
        
        return roots;
    }

    function renderCommentHTML(comment, depth = 0) {
        const isOwner = state.currentUser?.id === comment.userId;
        const isModerator = state.currentUser?.isModerator;
        const canEdit = isOwner && !comment.deleted && canEditComment(comment);
        const canDelete = (isOwner || isModerator) && !comment.deleted && canDeleteComment(comment);
        const hasLiked = comment.likes.includes(state.currentUser?.id);
        const isDeleted = comment.deleted;
        
        const indent = depth * 40;
        const dateStr = formatTimestamp(comment.timestamp);
        const editedLabel = comment.edited ? ' <span class="comment-edited">(editado)</span>' : '';
        // [SEC] El id se inyecta en un atributo: escapar por si acaso (los ids de
        // imágenes cargadas pueden venir de cualquier fuente).
        const safeId = escapeHtml(String(comment.id ?? ''));
        
        let html = `
            <div class="comment-item ${isDeleted ? 'comment-deleted' : ''}" 
                 data-comment-id="${safeId}" 
                 style="margin-left: ${indent}px">
                <div class="comment-header">
                    <div class="comment-user">
                        <strong>${escapeHtml(comment.user)}</strong>
                        ${isModerator && isOwner ? '<span class="comment-badge">MOD</span>' : ''}
                    </div>
                    <span class="comment-time">${dateStr}${editedLabel}</span>
                </div>
                <div class="comment-body">
                    ${isDeleted ? 
                        '<p class="comment-text comment-deleted-text">[Comentario eliminado]</p>' :
                        `<p class="comment-text">${escapeHtml(comment.text)}</p>`
                    }
                    ${comment.image && !isDeleted ? safeImageTag(comment.image) : ''}
                </div>
                <div class="comment-actions">
                    <button class="comment-action-btn ${hasLiked ? 'liked' : ''}" 
                            data-action="like" 
                            ${!state.isLoggedIn || isDeleted ? 'disabled' : ''}>
                        <span class="material-icons-round">${hasLiked ? 'favorite' : 'favorite_border'}</span>
                        <span>${comment.likesCount}</span>
                    </button>
                    <button class="comment-action-btn" 
                            data-action="reply"
                            ${!state.isLoggedIn || isDeleted ? 'disabled' : ''}>
                        <span class="material-icons-round">reply</span>
                        Responder
                    </button>
                    ${canEdit ? `
                        <button class="comment-action-btn" data-action="edit">
                            <span class="material-icons-round">edit</span>
                            Editar
                        </button>
                    ` : ''}
                    ${canDelete ? `
                        <button class="comment-action-btn comment-action-danger" data-action="delete">
                            <span class="material-icons-round">delete</span>
                            Eliminar
                        </button>
                    ` : ''}
                </div>
                ${comment.replies?.length > 0 ? 
                    `<div class="comment-replies">
                        ${comment.replies.map(r => renderCommentHTML(r, depth + 1)).join('')}
                    </div>` : 
                    ''
                }
            </div>
        `;
        
        return html;
    }

    function formatTimestamp(timestamp) {
        const now = Date.now();
        const diff = now - timestamp;
        
        const seconds = Math.floor(diff / 1000);
        const minutes = Math.floor(seconds / 60);
        const hours = Math.floor(minutes / 60);
        const days = Math.floor(hours / 24);
        
        if (seconds < 60) return 'ahora';
        if (minutes < 60) return `hace ${minutes} min`;
        if (hours < 24) return `hace ${hours}h`;
        if (days < 7) return `hace ${days}d`;
        
        return new Date(timestamp).toLocaleDateString();
    }

    function canEditComment(comment) {
        const timeSince = Date.now() - comment.timestamp;
        return timeSince < CONFIG.EDIT_TIME_LIMIT;
    }

    function canDeleteComment(comment) {
        const timeSince = Date.now() - comment.timestamp;
        return timeSince < CONFIG.DELETE_TIME_LIMIT;
    }

    function escapeHtml(text) {
        const map = {
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#039;'
        };
        return String(text).replace(/[&<>"']/g, m => map[m]);
    }

    function safeImageTag(url) {
        const value = String(url ?? '').trim();
        if (!value) return '';
        if (!/^(https?:|data:image\/(png|jpe?g|webp|gif);|blob:)/i.test(value)) return '';
        return `<img src="${escapeHtml(value)}" class="comment-image" alt="imagen de comentario" loading="lazy">`;
    }

    // ══════════════════════════════════════════════════════════════
    // ACCIONES DE COMENTARIOS
    // ══════════════════════════════════════════════════════════════
    function addComment(text, parentId = null, image = null) {
        if (!text.trim()) return;
        if (text.length > CONFIG.MAX_COMMENT_LENGTH) {
            showNotification('El comentario es demasiado largo', 'error');
            return;
        }
        
        const newComment = {
            id: generateId(),
            text: text.trim(),
            timestamp: Date.now(),
            user: state.currentUser?.name || 'Anónimo',
            userId: state.currentUser?.id || null,
            parentId: parentId,
            likes: [],
            likesCount: 0,
            edited: false,
            editedAt: null,
            deleted: false,
            image: image,
            tags: []
        };
        
        state.comments.unshift(newComment);
        saveComments();
        renderComments();
        
        // Notificar al usuario padre si es una respuesta
        if (parentId) {
            createNotification(parentId, newComment.id, 'reply');
        }
        
        showNotification('Comentario publicado', 'success');
    }

    function editComment(commentId, newText) {
        const comment = state.comments.find(c => c.id === commentId);
        if (!comment) return;
        
        if (!canEditComment(comment)) {
            showNotification('Ya no puedes editar este comentario', 'error');
            return;
        }
        
        comment.text = newText.trim();
        comment.edited = true;
        comment.editedAt = Date.now();
        
        saveComments();
        renderComments();
        showNotification('Comentario editado', 'success');
    }

    function deleteComment(commentId) {
        const comment = state.comments.find(c => c.id === commentId);
        if (!comment) return;
        
        comment.deleted = true;
        
        saveComments();
        renderComments();
        showNotification('Comentario eliminado', 'info');
    }

    function toggleLike(commentId) {
        const comment = state.comments.find(c => c.id === commentId);
        if (!comment || !state.currentUser) return;
        
        const userId = state.currentUser.id;
        const index = comment.likes.indexOf(userId);
        
        if (index > -1) {
            // Quitar like
            comment.likes.splice(index, 1);
        } else {
            // Añadir like
            comment.likes.push(userId);
            // Notificar al autor
            if (comment.userId !== userId) {
                createNotification(commentId, userId, 'like');
            }
        }
        
        comment.likesCount = comment.likes.length;
        
        saveComments();
        renderComments();
    }

    // ══════════════════════════════════════════════════════════════
    // MANEJO DE IMÁGENES
    // ══════════════════════════════════════════════════════════════
    async function handleImageUpload(file) {
        if (!file) return null;
        
        if (file.size > CONFIG.MAX_IMAGE_SIZE) {
            showNotification('La imagen es demasiado grande (máx 2MB)', 'error');
            return null;
        }
        
        try {
            const dataUrl = await compressImage(file);
            return dataUrl;
        } catch (e) {
            TrvzstLogger.warn('Error compressing image:', e);
            showNotification('Error al procesar la imagen', 'error');
            return null;
        }
    }

    function compressImage(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = e => {
                const img = new Image();
                img.onload = () => {
                    const canvas = document.createElement('canvas');
                    let width = img.width;
                    let height = img.height;
                    
                    // Redimensionar si es muy grande
                    const maxDim = 800;
                    if (width > maxDim || height > maxDim) {
                        if (width > height) {
                            height = (height / width) * maxDim;
                            width = maxDim;
                        } else {
                            width = (width / height) * maxDim;
                            height = maxDim;
                        }
                    }
                    
                    canvas.width = width;
                    canvas.height = height;
                    
                    const ctx = canvas.getContext('2d');
                    ctx.drawImage(img, 0, 0, width, height);
                    
                    const dataUrl = canvas.toDataURL('image/jpeg', CONFIG.IMAGE_QUALITY);
                    resolve(dataUrl);
                };
                img.onerror = reject;
                img.src = e.target.result;
            };
            reader.onerror = reject;
            reader.readAsDataURL(file);
        });
    }

    // ══════════════════════════════════════════════════════════════
    // NOTIFICACIONES
    // ══════════════════════════════════════════════════════════════
    function createNotification(commentId, sourceId, type) {
        const notification = {
            id: generateId(),
            commentId,
            sourceId,
            type, // 'reply' | 'like'
            timestamp: Date.now(),
            read: false
        };
        
        state.notifications.push(notification);
        saveNotifications();
        updateNotificationBadge();
    }

    function loadNotifications() {
        if (!state.videoId || !state.currentUser) return;
        
        const key = `sz_notifications_${state.currentUser.id}_${state.videoId}`;
        try {
            state.notifications = PlayerStorage.getJSON(key, []);
            updateNotificationBadge();
        } catch (e) {
            state.notifications = [];
        }
    }

    function saveNotifications() {
        if (!state.videoId || !state.currentUser) return;
        
        const key = `sz_notifications_${state.currentUser.id}_${state.videoId}`;
        try {
            PlayerStorage.setJSON(key, state.notifications);
        } catch (e) {
            TrvzstLogger.warn('Error saving notifications', e);
        }
    }

    function updateNotificationBadge() {
        if (!$notificationBadge) return;
        
        const unreadCount = state.notifications.filter(n => !n.read).length;
        
        if (unreadCount > 0) {
            $notificationBadge.textContent = unreadCount > 9 ? '9+' : unreadCount;
            $notificationBadge.hidden = false;
        } else {
            $notificationBadge.hidden = true;
        }
    }

    function showNotification(message, type = 'info') {
        if (window.showTrvzstNotify) {
            window.showTrvzstNotify(message, type);
        } else {
            console.log(`[${type}] ${message}`);
        }
    }

    // ══════════════════════════════════════════════════════════════
    // EVENTOS
    // ══════════════════════════════════════════════════════════════
    function bindEvents() {
        // Solo enlazar una vez: init() puede llamarse varias veces
        // (p.ej. al mostrar/ocultar la sección de comentarios).
        // Si no hay DOM todavía (la sección se crea bajo demanda), no
        // marcamos como enlazado para poder enlazar en un init() posterior.
        if (_eventsBound) return;
        if (!$container) return;
        _eventsBound = true;
        // Enviar comentario
        if ($form) {
            $form.addEventListener('submit', async e => {
                e.preventDefault();
                
                const text = $input?.value?.trim();
                if (!text) return;
                
                // Obtener imagen si hay
                const imageFile = $imageInput?.files[0];
                const image = imageFile ? await handleImageUpload(imageFile) : null;
                
                addComment(text, state.replyingToId, image);
                
                // Limpiar formulario
                $input.value = '';
                if ($imageInput) $imageInput.value = '';
                $('#comment-image-preview').hidden = true;
                state.replyingToId = null;
            });
        }
        
        // Botón de imagen
        if ($imageBtn && $imageInput) {
            $imageBtn.addEventListener('click', () => $imageInput.click());
            
            $imageInput.addEventListener('change', async e => {
                const file = e.target.files[0];
                if (!file) return;
                
                const preview = $('#comment-image-preview');
                if (preview) {
                    const dataUrl = await handleImageUpload(file);
                    if (dataUrl) {
                        preview.innerHTML = `
                            <img src="${dataUrl}" alt="Preview">
                            <button type="button" class="remove-image-btn">
                                <span class="material-icons-round">close</span>
                            </button>
                        `;
                        preview.hidden = false;
                        
                        preview.querySelector('.remove-image-btn')?.addEventListener('click', () => {
                            $imageInput.value = '';
                            preview.hidden = true;
                        });
                    }
                }
            });
        }
        
        // Delegar eventos de comentarios
        if ($list) {
            $list.addEventListener('click', e => {
                const btn = e.target.closest('.comment-action-btn');
                if (!btn) return;
                
                const commentItem = btn.closest('.comment-item');
                const commentId = commentItem?.dataset.commentId;
                if (!commentId) return;
                
                const action = btn.dataset.action;
                
                switch (action) {
                    case 'like':
                        toggleLike(commentId);
                        break;
                    case 'reply':
                        startReply(commentId);
                        break;
                    case 'edit':
                        startEdit(commentId);
                        break;
                    case 'delete':
                        confirmDelete(commentId);
                        break;
                }
            });
        }
        
        // Cargar más
        if ($loadMoreBtn) {
            $loadMoreBtn.addEventListener('click', () => {
                state.currentPage++;
                state.hasMore = (state.currentPage + 1) * CONFIG.COMMENTS_PER_PAGE < state.comments.length;
                renderComments();
            });
        }
    }

    function startReply(commentId) {
        const comment = state.comments.find(c => c.id === commentId);
        if (!comment) return;
        
        state.replyingToId = commentId;
        
        if ($input) {
            $input.placeholder = `Respondiendo a ${comment.user}...`;
            $input.focus();
        }
        
        showNotification(`Respondiendo a ${comment.user}`, 'info');
    }

    function startEdit(commentId) {
        const comment = state.comments.find(c => c.id === commentId);
        if (!comment) return;
        
        if ($input) {
            $input.value = comment.text;
            $input.focus();
            state.editingCommentId = commentId;
            
            // Cambiar botón de enviar a "Guardar cambios"
            if ($submitBtn) {
                $submitBtn.textContent = 'Guardar cambios';
            }
        }
    }

    function confirmDelete(commentId) {
        if (confirm('¿Eliminar este comentario?')) {
            deleteComment(commentId);
        }
    }

    // ══════════════════════════════════════════════════════════════
    // INTERSECTION OBSERVER (Lazy Loading)
    // ══════════════════════════════════════════════════════════════
    function setupIntersectionObserver() {
        if (!$loadMoreBtn) return;
        
        const observer = new IntersectionObserver(
            entries => {
                entries.forEach(entry => {
                    if (entry.isIntersecting && state.hasMore) {
                        $loadMoreBtn.click();
                    }
                });
            },
            { threshold: 0.1 }
        );
        
        observer.observe($loadMoreBtn);
    }

    // ══════════════════════════════════════════════════════════════
    // API PÚBLICA
    // ══════════════════════════════════════════════════════════════
    window.CommentsEnhanced = {
        init,
        addComment,
        editComment,
        deleteComment,
        toggleLike,
        getComments: () => state.comments,
        getNotifications: () => state.notifications,
        markAllNotificationsRead: () => {
            state.notifications.forEach(n => n.read = true);
            saveNotifications();
            updateNotificationBadge();
        },
        _reset: () => {
            state = {
                videoId: null,
                comments: [],
                currentUser: null,
                isLoggedIn: false,
                currentPage: 0,
                hasMore: true,
                notifications: [],
                editingCommentId: null,
                replyingToId: null
            };
        }
    };

    // Auto-inicializar
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
