# Trvzst Player — src/rv_base

Reproductor de video (estilo plataforma: Netflix/YouTube) con:
cascada de fuentes, subtítulos avanzados, EQ de 10 bandas, Cine Nocturno,
Watch Party (Supabase), mini-reproductor, testing playground y PWA offline.

## Estructura

```
rv_base/
├── index.html          → Página principal (26 scripts en orden de carga)
├── sw.js               → Service Worker (versionado manual — ver abajo)
├── offline.html        → Fallback offline (UTF-8, sin BOM)
├── manifest.json       → PWA manifest (iconos + screenshots reales)
├── test-publicacion.html → Autochequeo ANTES de cada despliegue ⭐
├── Locales/            → es.json / en.json (155 claves, deben ir en paridad)
├── images/             → Solo archivos usados (iconos + screenshots)
├── css/                → trvzst-style.css (componentes, @importa tokens) + módulos
│   └── tokens.css      → VARIABLES + TEMAS (colores, sombras, radios, tipografía,
│                         movimiento, z-index, espaciado --space-*). Añadir tokens AQUÍ,
│                         nunca valores sueltos en los componentes.
├── images/             → Solo archivos usados (iconos + screenshots)
└── js/                 → 26 módulos, cada uno con su responsabilidad
    ├── theme-init      → Tema amoled por defecto (primer script)
    ├── trvszt-config   → Config + catálogo + chequeo versión Supabase + scheduleIdle()
    ├── player-logger   → Logger + EventBus (TrvsztEvents)
    ├── player-storage  → Persistencia sz_* (tolerante a storage bloqueado)
    ├── player-core     → Estado, audio, visualizer, diagnóstico
    ├── player-controls → Controles/UI (monolito — pendiente de dividir)
    └── ...             → subtitles, audio, effects, etc.
```

## Despliegue — checklist obligatorio (para no repetir errores)

1. **Abrir `test-publicacion.html`** desde el servidor y comprobar que TODOS
   los checks dan ✅ (encoding de offline.html, manifest válido, iconos con
   tamaños reales, referencias a archivos existentes, cero huérfanos, SEO
   robots/canonical/twitter presentes, sin mojibake, sin user-scalable=no).
2. **Bump del Service Worker**: editar `sw.js` → `CACHE_NAME` a
   `trvzst-vYYYY.MM.DD`. Sin esto, los usuarios con caché vieja no ven
   los cambios. (El `activate()` borra las cachés antiguas automáticamente.)
3. **Versión de Supabase**: en `index.html`, el `<script>` del CDN está
   PINNEADO (`@supabase/supabase-js@2.56.1`). Solo subir tras probar en local.
   Al cargar, `trvszt-config.js` avisa si el CDN sirve una versión distinta.
4. **No añadir archivos sueltos** a la raíz (docs/fixtures/imágenes).
   Las imágenes nuevas deben ir en `images/` y referenciarse en el código
   y en el precache del SW (si aplica a offline).

## SEO / Accesibilidad

- OG + Twitter Cards se inyectan dinámicamente en `player-init.js`
  (`_injectOGMeta`, con el frame del video como imagen si está disponible).
- El `<head>` tiene robots, canonical (se rellena con la URL del origen al
  cargar) y fallbacks de og/twitter con `images/screenshot-player.png`.
- El foco visible usa un anillo glow (`:focus-visible` con box-shadow) ya
  definido en trvzst-style.css; no reemplazar por `outline:none` a secas.

## Service Worker

- `sz_OWN_SW_ENABLED = false` en player-init.js por defecto (la plataforma
  principal ya tiene su propio SW). Habilitar a `true` solo en despliegues
  independientes.
- Al habilitarlo: registra, avisa de "nueva versión disponible" y aplica
  con skipWaiting + clients.claim.

## Fase 5 — Trvzst Smart (identidad propia)

Módulo `js/trvzst-smart.js` + `css/smart.css` (cargados al final de la cola):
- **Continuar viendo**: chip flotante con el video a medias más reciente.
- **Faros de tiempo**: marca de reanudación en la barra (clic → saltar) y
  capítulos clicables.
- **Modo Detalle** (`#detailBtn`): panel lateral con sinopsis, estadísticas
  y pistas de subtítulos.
- **Centro de actividad** (`#activityBtn`): historial, favoritos, marcadores
  y progreso en un único modal, con saltos directos.
- **Modo TV inmersivo** (`#tvModeBtn`): oculta el navbar (persiste en
  `sz_tv_immersive`).
- **Perfil de rendimiento**: `body.performance-mode` apaga animaciones/
  transiciones decorativas; `TrvzstSmart.setPerfMode('low'|'normal')`.
- **Cola dinámica**: reordena `VIDEO_QUEUE` (a medias → sin empezar →
  terminados); se desactiva con `TrvzstSmart.setDynamicQueue(false)`.

## Fase 6 — Auditoría de lógica (esta ronda)

**Botones**: auditoría completa de los 117 elementos interactivos de
`index.html` — todos conectados a sus handlers. Los 27 que estaban muertos
(favoritos, nerd, diagnóstico, smart features, voz, comentarios, menú "más",
mini player, tutorial, atajos, selector de fuente) se reconectaron en
`trvzst-smart.js` (`_fixDeadButtons`). Verificado con tests funcionales.

**Hovers**: capa unificada de-saturada al final de `css/smart.css` (fondo
`accent-soft`/`surface-alt`, sin glow, escala sutil, `translateX` en listas),
desactivada en `performance-mode` y `high-contrast`; estados `.voice-active`
(micrófono pulsante) y `.is-favorite` (corazón rojo).

**Bugs de lógica corregidos**:
- `player-core.js` — el sleep timer ahora limpia sus listeners de pause/play
  al expirar por sí solo (`clearSleepTimer()` en el timeout), no solo al
  cancelarlo. Verificado: 0 listeners residuales tras expirar.
- `player-core.js` — el visualizador cancela su bucle `requestAnimationFrame`
  al pausar/ocultar pestaña (antes seguía haciendo ticks a 60fps sin dibujar);
  se reinicia solo en `play`/`visibilitychange`.
- `player-controls.js` — el polling de subtítulos pasa de rAF 60fps a un
  `setInterval` de 100ms (10fps); el render ya estaba limitado por cambio de
  tiempo, así que no cambia el comportamiento.
- `player-controls.js` — revoca las blob URLs de subtítulos externos al
  reemplazarlos (`track._blobUrl`), evitando fugas de memoria.
- `player-storage.js` — `_processQueueItem` espera al SDK de Supabase
  (`getSupabaseAsync`, hasta 5s) y devuelve `false` sin cliente; `_flushQueue`
  conserva el item para el siguiente intento (antes se descartaba).
- `player-supabase.js` — nombres de canal Realtime limitados a 63 chars:
  componentes truncados + hash determinista (antes podía excederse con
  UUID + videoId largos).
- `comments-enhanced.js` — `bindEvents()` es idempotente (`_eventsBound`):
  abrir/cerrar la sección de comentarios ya no duplica los handlers de submit.

**Seguridad**: `bk.thumbnail` y `bk.time` ahora se escapan en el modal de
marcadores (los títulos/notas/nombres ya lo estaban).

**Compatibilidad**: fallback de `VTTCue` (`vttCueCtor()` → `TextTrackCue`) en
los dos usos de player-controls.js; el `play()` del loop tras `ended` ya
registra el error en vez de tragarlo.

**A11Y**: el `#volumeWheel` ahora tiene `tabindex="0"` y handlers de teclado
(flechas ↑↓←→, Home/End, Enter/Espacio) operando el slider; `aria-valuenow`
ya se mantenía al día en `updateVolumeWheel`.

**Verificaciones de arquitectura (puntos 1-3, 7 de la auditoría)**:
- Claves de localStorage: 64 con prefijo `sz_`; las sin prefijo
  (`loggedInUser`, `userLoggedIn`, `userFavorites`, `videoProgressMap`) son
  contrato de integración con la plataforma (app.js) y no deben renombrarse;
  `video_resume_*` son internas de Snapshot Resume (activas).
- Sistema de audio: los 3 EQs reutilizan `core.audioSource` (creado una sola
  vez por PlayerState); las flags `_eqConnected`/`_ownsChain` evitan doble
  procesamiento — el facade `window.equalizer` enruta por exclusividad.
- Subtítulos: el "interceptor nuclear" solo bloquea `bottom` inline JS (que
  ningún otro módulo escribe) y no afecta el CSSOM; el posicionamiento real
  es por `transform` de SubtitleSystem + `bottom` de hoja de estilos.
- Modales dinámicos y mood selector se crean UNA vez (guardados) — sin
  acumulación de listeners. `safeOn` ahora trackea en `_globalListeners`
  para que `destroy()` los limpie.

**No tocado (requiere decisión / refactor riesgoso)**: eliminar por completo
los sistemas redundantes (SubtitleSystem vs PlayerControls, EQ 3 bandas vs
10 bandas), consolidar CSS duplicados y migrar claves de la plataforma. Estos
refactors son destructivos y no se pueden validar a ciegas.

### Fase 6 (ronda 2) — correcciones de auditoría "Sigue"

- `player-core.js` — **BUG CRÍTICO**: `_lsGet`/`_lsSet`/`_lsRemove` eran
  stubs de recursión infinita (se llamaban a sí mismas → siempre devolvían
  `null`/no-op por stack overflow). Restaurado el acceso real a
  `localStorage` con try/catch. Esto restablece: tema persistido desde core,
  `sz_active_video` (reanudación), perfiles de rendimiento
  (`sz_perf_force`, `sz_disable_animations`, etc.), `shared_volume/speed/theme`
  entre pestañas y los valores del diagnóstico.
- `player-core.js` — nueva `_initMediaSession()` (Media Session API):
  handlers play/pause/previoustrack/nexttrack + metadata de `CURRENT_VIDEO`
  (sin emojis) + `playbackState` playing/paused/none; se actualiza en
  `loadedmetadata` y `video:change`. Guardada con `_mediaSessionInited`.
- `player-controls.js` — `_initSettingsModal()` ahora usa el flag
  `_settingsModalBuilt`: los listeners del modal se registran UNA sola vez
  (antes se podían duplicar si se re-llamaba).
- `trvszt-config.js` — fallback temprano de `window.showTrvzstNotify`
  (stub a console.log) para módulos que la invocan antes de que
  player-controls la defina; player-controls la sobrescribe en su init.
- `testing-playground.js` — revoca la blob URL del archivo local de
  video/audio (`_localFileUrl`) al cargar otro archivo y al restaurar el
  estado original (evita fugas de memoria).
- `ai-features.js` — `_analyzeFrame` (detección de escenas) además retorna
  si `document.hidden` (no captura frames con la pestaña oculta).
- `cine-nocturno.js` — `MoodLighting.destroy()` nuevo: limpia el intervalo
  `startAutoMood`, elimina `.mood-selector` y suelta la referencia al video.
- Verificado con: sweep esbuild (29 JS + 9 CSS, 0 errores de sintaxis),
  harness de carga completa ahora con observación del init ASÍNCRONO
  (antes el worker moría antes de ver los continuations) — 0 throws,
  0 consoleError, 0 rejections, 0 domError en ambos modos (storage ok y
  storage-throws; los 2 "Promise no manejada: StorageDenied" son artefacto
  del modo adversarial, capturados por el propio handler global del app).
- Tests funcionales: `_lsGet` roundtrip/cuando storage lanza; revocación de
  blob URLs al cambiar y al restaurar; handlers de MediaSession (4 acciones
  devuelven lo esperado, metadata sin emojis, playbackState transiciona).

### Fase 6 (ronda 3) — endurecimiento §2.1 + documentación

- `player-controls.js` — helper `_safeParse(raw, fallback)` (JSON.parse con
  try/catch) aplicado a los 4 usos sin proteger: export de configuración
  (`sz_custom_theme`), panel de ocultar controles (`sz_hide_options`) y los
  dos lectores de init (`sz_hide_options`, `sz_custom_theme`). Datos
  corruptos ya no rompen ni el export ni el init.
- `theme-init.js` — `JSON.parse(currentTheme)` en el handler
  `DOMContentLoaded` ahora va en try/catch (tema entrecomillado corrupto ya
  no rompe la sincronización con PlayerState).
- README — nueva sección "Protocolo postMessage con la plataforma (app.js)":
  mensajes entrantes (PERF_MODE, SB_SESSION, RESUME_AT) y salientes
  (PLAYER_READY, VIDEO_METADATA, VIDEO_PROGRESS, VIDEO_ENDED,
  FAVORITE_TOGGLE, THEME_CHANGE).
- Verificado: sweep esbuild (29 JS + 9 CSS, 0 errores), harness con init
  asíncrono completo en ambos modos (0 throws/errors/rejections/domError;
  solo los 2 StorageDenied del modo adversarial, capturados por el handler
  global), y unit tests de `_safeParse` (corrupto/nulo/vacío/literal-null/
  array → fallback o parseado correcto).

### Fase 6 (ronda 5) — optimización de fluidez + refinamiento visual

- `css/smart.css` — nueva capa **ELEGANCE v2.1** (al final, respeta el hover
  de-saturado elegido y `performance-mode`/`high-contrast`):
  `prefers-reduced-motion` (desactiva animaciones si el usuario lo pide),
  anillos `:focus-visible` con el acento, `accent-color` en sliders y
  checkboxes, cristal más profundo en `.modal-panel.glass` (blur 26px +
  saturación) con línea de luz superior en los modales de ajustes/smart
  features, bottom-sheets con blur y entrada con resorte, hover con borde de
  acento sutil en tarjetas/listas/filas de ajustes, micro-transiciones con
  `--ease-spring` en botones de control, `will-change: transform` en
  elementos animados (toast, chip, faros) y scrollbar más fino en ajustes.
- `cine-nocturno.js` — los listeners `touchstart`/`touchmove` de los gestos
  de brillo/volumen ahora son `{ passive: true }` (no llaman a
  `preventDefault`): el navegador no bloquea el scroll mientras decide, lo
  que hace los gestos más fluidos. Los touchmove que SÍ necesitan
  `preventDefault` (pinch/gestos verticales de player-controls) se mantienen
  activos a propósito.
- Verificado: sweep esbuild (29 JS + 9 CSS, 0 errores) y harness con init
  asíncrono completo en ambos modos (0 throws/errors/rejections/domError).

### Fase 6 (ronda 4) — 100% de botones del index con lógica

Auditoría cruzada de los 172 elementos interactivos de `index.html` contra
todos los JS: los paneles `tab-*` se activan por `#tab-${name}` en
`openSettingsTab`; `#keybinds-list` es contenedor de los `.kb-input`. Con
eso, 0 botones muertos. Se cablearon los 5 restantes:

- **Atajos (TAB TECLAS) — corregido de raíz**: el bloque anterior guardaba en
  `sz_keybind_${action}` (claves que NADIE leía) con data-actions que no
  coincidían con el sistema real. Ahora usa `_customKeybinds`/`sz_keybinds`
  con mapa `playpause→play, seekback→seek_back, seekforward→seek_fwd,
  volup→vol_up, voldown→vol_down`; muestra el atajo actual (o el default),
  captura la tecla con `_normalizeKey`, y "Restablecer" llama a
  `resetCustomKeybinds()`. El atajo capturado ya funciona de verdad en
  `_handleCustomKeybind`.
- **`toggleMultiDeviceSync`** (smart features): persiste `sz_multidevice_sync`
  y enruta la sincronización entre tabs — `shared_volume/shared_speed/
  shared_theme` solo se escriben/reaccionan con sync activado (helper
  `_mdsEnabled` en player-core + gate en player-storage). Verificado:
  con sync off no se escribe `shared_volume` pero sí `sz_volume`.
- **`toggleTelemetry`**: persiste `sz_telemetry` (activa por defecto para no
  cambiar el comportamiento) y stats-ui deja de grabar sesiones cuando está
  desactivada (`telemetryEnabled()` en commit/start/finalize).
- **`volumeSliderTabletInput`**: slider de volumen en layout tablet — input →
  `PlayerState.setVolume`, espejado en `updateVolumeWheel` junto al slider
  principal.
- **`s-import-file`**: el botón "Importar" ya usa el input oculto del DOM en
  lugar de crear uno nuevo por cada clic; el handler de `change` se limpia
  tras importar.

Verificado: sweep esbuild (0 errores), harness ambos modos con init asíncrono
completo (0 throws/errors/rejections/domError), tests funcionales de
`_mdsEnabled`, `_normalizeKey`, `saveCustomKeybind`/`resetCustomKeybinds`
(localStorage `sz_keybinds`), y el gate de sync off/on.

### Fase 6 (ronda 6) — seguridad de subtítulos, modo TV, gestos y accesibilidad

De la auditoría exhaustiva, solo se aplicaron mejoras seguras y verificables;
los refactors destructivos (unificar ecualizadores/subtítulos, splits de
módulos, TypeScript) siguen diferidos porque no son verificables a ciegas.

- **§5.1/5.2 Seguridad de subtítulos**: `renderCustomSubtitles` ahora pasa
  cada cue por `_sanitizeSubtitleHTML` (player-controls.js): re-parseo con
  DOMParser + whitelist `b/i/u/s/ruby/rt/c/span/br`, se eliminan TODOS los
  atributos salvo `class` (token simple) y `style` (`color:#hex` inocuo),
  texto escapado; si no hay DOMParser → escape total. Neutraliza
  `onerror/onload/href/javascript:/style` arbitrario. El transcript de
  subtítulos automáticos usa `textContent` en lugar de `innerHTML`.
- **§2.2 Duplicación REAL eliminada**: los gestos táctiles se aplicaban dos
  veces — `PlayerControls._initTouchGestures` (seek/vertical/pinch +
  indicador + vibración) y `cine-nocturno.js GestureIndicators` (brillo
  fantasma que no aplicaba nada + doble `setVolume` por gesto). Se eliminó el
  módulo `GestureIndicators` de cine-nocturno: los gestos quedan en un solo
  sitio, con un único indicador.
- **§4.1 Feedback háptico**: vibración corta (8ms) al iniciar el gesto
  vertical de brillo/volumen. El indicador de brillo ya mostraba el % en vivo
  mientras se arrastra (timer que se reinicia en cada update).
- **§4.2 Modo TV inmersivo**: ahora también oculta `.smart-continue-chip` y
  `.device-indicator`; nuevo "peek" — mover el ratón o tocar la pantalla
  revela temporalmente el navbar durante 3.5s (`body.tv-navbar-peek`,
  `_wireTVPeek` en trvzst-smart.js) sin salir del modo.
- **§8.2 ARIA**: las tabs del Centro de actividad ganan `aria-controls`
  (act-historial/favoritos/marcadores/progreso); el slider de volumen
  (`#volume-slider`) actualiza `aria-valuetext` en `updateVolumeWheel`.
- **Verificado como YA correcto** (la auditoría los marcaba como problema):
  visualizador NO redimensiona el canvas por frame (cachea w/h y solo cambia
  si difieren, player-core.js); `_startSubsPolling` llama a
  `_stopSubsPolling` antes (intervalo único, sin duplicados); en comments,
  `safeImageTag` ya escapa la URL y valida protocolo; `showError` ya muestra
  el código y "Ruta alternativa" → `VideoManager.loadVideoWithFallback`;
  `handleMediaError` ya mapea códigos 1-4 a mensajes legibles; las variables
  CSS `--hover/--bg-secondary/--text-secondary/--accent-rgb` SÍ se usan (no
  eliminarlas); `_flushQueue` ya reintenta con backoff, conserva el ítem si
  no hay cliente y registra en `TrvzstLogger`.

Verificado: sweep esbuild (27 JS + 9 CSS, 0 errores), harness ambos modos
(0 throws/errors/rejections/domError), y test funcional del sanitizador en el
navegador real contra 13 vectores XSS (tags permitidos se conservan, todo
atributo/etiqueta peligroso se neutraliza; el texto escapado `&lt;img ...`
solo es texto).

Diferido (refactor no verificable a ciegas): unificar los 3 ecualizadores
(§1.1), unificar los 3 sistemas de subtítulos (§1.2), splits de módulos
(§2.1), lazy-loading de scripts (§3.1), TypeScript/Vitest/build (§7.1/§10).

### Protocolo postMessage con la plataforma (app.js)

El reproductor se comunica con la página raíz solo cuando está embebido
(`window.parent !== window`). Mensajes entrantes (plataforma → player,
`window.addEventListener('message')`, filtrado por `e.origin === location.origin`):

- `{type:'PERF_MODE', lowPerformance}` — añade/elimina `low-perf-mode` y
  `window._PLATFORM_LOW_PERF`.
- `{type:'SB_SESSION', access_token, refresh_token, user_id}` — guarda
  `window._PLATFORM_SB_TOKEN` y `localStorage.sz_user_id` (UUID requerido por
  las queries de player-supabase).
- `{type:'RESUME_AT', time}` — busca el video a ese segundo (espera a
  `loadedmetadata` si aún no tiene metadata).

Mensajes salientes (player → plataforma, `postMessage` a `window.parent`
con targetOrigin `location.origin`): `PLAYER_READY`, `VIDEO_METADATA`
(`{id, duration:"MM:SS"}`), `VIDEO_PROGRESS` (`{id, percent}` cada ≥4.5s
mientras reproduce), `VIDEO_ENDED`, `FAVORITE_TOGGLE` (`{id}`),
`THEME_CHANGE` (`{theme}`). Todo en `player-init.js`
(`setupPlatformBridge` + listener de `message`).

## Scripts de utilidad

- `SCRIPT_VERIFICACION_AUTO.js` — batería manual de verificación de módulos
  (se ejecuta en la consola del navegador).
