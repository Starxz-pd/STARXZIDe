/**
 * ═══════════════════════════════════════════════════════════════════════════
 * SCRIPT DE VERIFICACIÓN AUTOMÁTICA - Trvzst Player v2.0
 * ═══════════════════════════════════════════════════════════════════════════
 * 
 * Copiar y pegar en la consola del navegador (F12) para verificar que todo
 * funcione correctamente.
 * 
 * @version 1.0.0
 * @date 2 Agosto 2026
 */

(async function TrvzstVerification() {
    'use strict';
    
    console.clear();
    console.log('%c╔═══════════════════════════════════════════════════════════════╗', 'color: #d7a75a; font-weight: bold;');
    console.log('%c║                                                               ║', 'color: #d7a75a; font-weight: bold;');
    console.log('%c║          TRVZST PLAYER v2.0 - VERIFICACIÓN AUTO              ║', 'color: #d7a75a; font-weight: bold;');
    console.log('%c║                                                               ║', 'color: #d7a75a; font-weight: bold;');
    console.log('%c╚═══════════════════════════════════════════════════════════════╝', 'color: #d7a75a; font-weight: bold;');
    console.log('');
    
    let totalTests = 0;
    let passedTests = 0;
    let failedTests = 0;
    
    const test = (name, condition, details = '') => {
        totalTests++;
        if (condition) {
            passedTests++;
            console.log(`✅ ${name}`, details ? `- ${details}` : '');
            return true;
        } else {
            failedTests++;
            console.error(`❌ ${name}`, details ? `- ${details}` : '');
            return false;
        }
    };
    
    console.log('%c🔍 VERIFICANDO MÓDULOS...', 'color: #06b6d4; font-weight: bold;');
    console.log('');
    
    // ═══════════════════════════════════════════════════════════
    // VERIFICACIÓN DE MÓDULOS
    // ═══════════════════════════════════════════════════════════
    
    console.group('📦 Módulos Cargados');
    
    test('VideoEffects existe', !!window.VideoEffects);
    test('AudioAdvanced existe', !!window.AudioAdvanced);
    test('AIFeatures existe', !!window.AIFeatures);
    test('SubtitleSystem existe', !!window.SubtitleSystem);
    test('PlayerControls existe', !!window.PlayerControls);
    test('PlayerState existe', !!window.PlayerState);
    
    console.groupEnd();
    console.log('');
    
    // ═══════════════════════════════════════════════════════════
    // VERIFICACIÓN DE INICIALIZACIÓN
    // ═══════════════════════════════════════════════════════════
    
    console.group('🚀 Estado de Inicialización');
    
    if (window.VideoEffects) {
        test('VideoEffects inicializado', window.VideoEffects._initialized === true);
    }
    
    if (window.AudioAdvanced) {
        test('AudioAdvanced inicializado', window.AudioAdvanced._initialized === true);
    }
    
    if (window.AIFeatures) {
        test('AIFeatures inicializado', window.AIFeatures._initialized === true);
    }
    
    if (window.SubtitleSystem) {
        test('SubtitleSystem inicializado', window.SubtitleSystem._initialized === true);
    }
    
    console.groupEnd();
    console.log('');
    
    // ═══════════════════════════════════════════════════════════
    // VERIFICACIÓN DE API
    // ═══════════════════════════════════════════════════════════
    
    console.group('⚙️ APIs Disponibles');
    
    if (window.VideoEffects) {
        test('VideoEffects.applyFilter()', typeof window.VideoEffects.applyFilter === 'function');
        test('VideoEffects.rotate()', typeof window.VideoEffects.rotate === 'function');
        test('VideoEffects.getCurrentEffects()', typeof window.VideoEffects.getCurrentEffects === 'function');
        test('VideoEffects.reset()', typeof window.VideoEffects.reset === 'function');
    }
    
    if (window.AudioAdvanced) {
        test('AudioAdvanced.setEQPreset()', typeof window.AudioAdvanced.setEQPreset === 'function');
        test('AudioAdvanced.setEQBand()', typeof window.AudioAdvanced.setEQBand === 'function');
        test('AudioAdvanced.setReverb()', typeof window.AudioAdvanced.setReverb === 'function');
        test('AudioAdvanced.getConfig()', typeof window.AudioAdvanced.getConfig === 'function');
    }
    
    if (window.AIFeatures) {
        test('AIFeatures.startSceneDetection()', typeof window.AIFeatures.startSceneDetection === 'function');
        test('AIFeatures.startAutoSubtitles()', typeof window.AIFeatures.startAutoSubtitles === 'function');
        test('AIFeatures.getStatus()', typeof window.AIFeatures.getStatus === 'function');
    }
    
    if (window.SubtitleSystem) {
        test('SubtitleSystem.getStats()', typeof window.SubtitleSystem.getStats === 'function');
        test('SubtitleSystem.forceCheck()', typeof window.SubtitleSystem.forceCheck === 'function');
    }
    
    console.groupEnd();
    console.log('');
    
    // ═══════════════════════════════════════════════════════════
    // VERIFICACIÓN DE ELEMENTOS DOM
    // ═══════════════════════════════════════════════════════════
    
    console.group('🎨 Elementos DOM');
    
    test('Video element existe', !!document.querySelector('#trvzst-video'));
    test('Player container existe', !!document.querySelector('#playerContainer'));
    test('Controls bar existe', !!document.querySelector('#controlsBar'));
    test('Subtitle overlay existe', !!document.querySelector('#subtitleOverlay'));
    test('Settings modal existe', !!document.querySelector('#settingsModal'));
    
    console.groupEnd();
    console.log('');
    
    // ═══════════════════════════════════════════════════════════
    // VERIFICACIÓN DE CONFIGURACIÓN
    // ═══════════════════════════════════════════════════════════
    
    console.group('📊 Configuración y Estado');
    
    if (window.VideoEffects) {
        const effects = window.VideoEffects.getCurrentEffects();
        console.log('VideoEffects config:', effects);
        test('VideoEffects tiene configuración válida', !!effects && typeof effects === 'object');
    }
    
    if (window.AudioAdvanced) {
        const audioConfig = window.AudioAdvanced.getConfig();
        console.log('AudioAdvanced config:', audioConfig);
        test('AudioAdvanced tiene configuración válida', !!audioConfig && typeof audioConfig === 'object');
    }
    
    if (window.AIFeatures) {
        const aiStatus = window.AIFeatures.getStatus();
        console.log('AIFeatures status:', aiStatus);
        test('AIFeatures tiene status válido', !!aiStatus && typeof aiStatus === 'object');
    }
    
    if (window.SubtitleSystem) {
        const subStats = window.SubtitleSystem.getStats();
        console.log('SubtitleSystem stats:', subStats);
        test('SubtitleSystem tiene stats válidos', !!subStats && typeof subStats === 'object');
    }
    
    console.groupEnd();
    console.log('');
    
    // ═══════════════════════════════════════════════════════════
    // TEST RÁPIDO DE FUNCIONALIDAD
    // ═══════════════════════════════════════════════════════════
    
    console.group('🧪 Tests Funcionales Rápidos');
    
    try {
        if (window.VideoEffects) {
            const initialFilter = window.VideoEffects.getCurrentEffects().filter;
            window.VideoEffects.applyFilter('sepia');
            const newFilter = window.VideoEffects.getCurrentEffects().filter;
            test('VideoEffects.applyFilter() funciona', newFilter === 'sepia');
            window.VideoEffects.applyFilter(initialFilter); // Restaurar
        }
    } catch (e) {
        test('VideoEffects.applyFilter() funciona', false, e.message);
    }
    
    try {
        if (window.AudioAdvanced) {
            window.AudioAdvanced.setEQPreset('flat');
            test('AudioAdvanced.setEQPreset() funciona', true);
        }
    } catch (e) {
        test('AudioAdvanced.setEQPreset() funciona', false, e.message);
    }
    
    try {
        if (window.AIFeatures) {
            const status = window.AIFeatures.getStatus();
            test('AIFeatures.getStatus() funciona', !!status);
        }
    } catch (e) {
        test('AIFeatures.getStatus() funciona', false, e.message);
    }
    
    try {
        if (window.SubtitleSystem) {
            const stats = window.SubtitleSystem.getStats();
            test('SubtitleSystem.getStats() funciona', !!stats);
        }
    } catch (e) {
        test('SubtitleSystem.getStats() funciona', false, e.message);
    }
    
    console.groupEnd();
    console.log('');
    
    // ═══════════════════════════════════════════════════════════
    // VERIFICACIÓN DE PERFORMANCE
    // ═══════════════════════════════════════════════════════════
    
    console.group('⚡ Performance');
    
    if (performance.memory) {
        const usedMB = (performance.memory.usedJSHeapSize / 1024 / 1024).toFixed(2);
        const totalMB = (performance.memory.jsHeapSizeLimit / 1024 / 1024).toFixed(2);
        console.log(`Memoria usada: ${usedMB} MB / ${totalMB} MB`);
        test('Uso de memoria aceptable', usedMB < 150, `${usedMB} MB`);
    } else {
        console.log('⚠️ Performance.memory no disponible en este navegador');
    }
    
    const timing = performance.timing;
    if (timing) {
        const loadTime = timing.loadEventEnd - timing.navigationStart;
        if (loadTime > 0) {
            console.log(`Tiempo de carga: ${loadTime} ms`);
            test('Tiempo de carga aceptable', loadTime < 3000, `${loadTime} ms`);
        }
    }
    
    console.groupEnd();
    console.log('');
    
    // ═══════════════════════════════════════════════════════════
    // VERIFICACIÓN DE ERRORES EN CONSOLA
    // ═══════════════════════════════════════════════════════════
    
    console.group('🐛 Errores en Consola');
    
    // Esta verificación es aproximada ya que no podemos capturar errores pasados fácilmente
    console.log('⚠️ Revisa manualmente si hay errores rojos en la consola arriba');
    console.log('✅ Si no hay errores rojos = Todo bien');
    console.log('❌ Si hay errores rojos = Revisar y corregir');
    
    console.groupEnd();
    console.log('');
    
    // ═══════════════════════════════════════════════════════════
    // RESUMEN FINAL
    // ═══════════════════════════════════════════════════════════
    
    console.log('%c═══════════════════════════════════════════════════════════════', 'color: #d7a75a; font-weight: bold;');
    console.log('%c                        RESUMEN                               ', 'color: #d7a75a; font-weight: bold;');
    console.log('%c═══════════════════════════════════════════════════════════════', 'color: #d7a75a; font-weight: bold;');
    console.log('');
    
    console.log(`Total de tests: ${totalTests}`);
    console.log(`%c✅ Pasados: ${passedTests}`, 'color: #10b981; font-weight: bold;');
    console.log(`%c❌ Fallados: ${failedTests}`, failedTests > 0 ? 'color: #ef4444; font-weight: bold;' : 'color: #6b7280;');
    
    const successRate = ((passedTests / totalTests) * 100).toFixed(1);
    console.log(`%cTasa de éxito: ${successRate}%`, successRate >= 90 ? 'color: #10b981; font-weight: bold;' : 'color: #f59e0b; font-weight: bold;');
    
    console.log('');
    
    if (failedTests === 0) {
        console.log('%c╔═══════════════════════════════════════════════════════════════╗', 'color: #10b981; font-weight: bold;');
        console.log('%c║                                                               ║', 'color: #10b981; font-weight: bold;');
        console.log('%c║                  ✅ TODOS LOS TESTS PASARON                  ║', 'color: #10b981; font-weight: bold;');
        console.log('%c║                                                               ║', 'color: #10b981; font-weight: bold;');
        console.log('%c║             ¡El sistema está funcionando correctamente!      ║', 'color: #10b981; font-weight: bold;');
        console.log('%c║                                                               ║', 'color: #10b981; font-weight: bold;');
        console.log('%c╚═══════════════════════════════════════════════════════════════╝', 'color: #10b981; font-weight: bold;');
    } else {
        console.log('%c╔═══════════════════════════════════════════════════════════════╗', 'color: #ef4444; font-weight: bold;');
        console.log('%c║                                                               ║', 'color: #ef4444; font-weight: bold;');
        console.log('%c║                  ⚠️ ALGUNOS TESTS FALLARON                   ║', 'color: #ef4444; font-weight: bold;');
        console.log('%c║                                                               ║', 'color: #ef4444; font-weight: bold;');
        console.log('%c║              Revisa los errores marcados arriba              ║', 'color: #ef4444; font-weight: bold;');
        console.log('%c║                                                               ║', 'color: #ef4444; font-weight: bold;');
        console.log('%c╚═══════════════════════════════════════════════════════════════╝', 'color: #ef4444; font-weight: bold;');
    }
    
    console.log('');
    console.log('%cPróximos pasos:', 'font-weight: bold; font-size: 14px;');
    console.log('1. Si todos los tests pasaron: Proceder con TESTING_GUIDE.md');
    console.log('2. Si hay errores: Revisar y corregir antes de continuar');
    console.log('3. Usar QUICK_COMMANDS.md para tests adicionales');
    console.log('');
    console.log('%cComandos útiles:', 'font-weight: bold;');
    console.log('• VideoEffects.applyFilter("sepia")');
    console.log('• AudioAdvanced.setEQPreset("rock")');
    console.log('• AIFeatures.startSceneDetection()');
    console.log('• SubtitleSystem.getStats()');
    console.log('');
    console.log('Documentación completa en: TESTING_GUIDE.md');
    
    // Retornar objeto con resultados
    return {
        total: totalTests,
        passed: passedTests,
        failed: failedTests,
        successRate: successRate,
        allPassed: failedTests === 0
    };
})();
