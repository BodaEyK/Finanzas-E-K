/* Tema elegido en este celular: 'auto' (sigue al sistema), 'claro' u 'oscuro'.
   Se carga antes que la hoja de estilos para que la app no parpadee. */
(function () {
  var CLAVE = 'finanzas-ek:tema';
  var FONDO = { claro: '#FBF7F2', oscuro: '#17120F' };
  var sistema = window.matchMedia('(prefers-color-scheme: light)');

  function leer() {
    try { var t = localStorage.getItem(CLAVE); return t === 'claro' || t === 'oscuro' ? t : 'auto'; }
    catch (e) { return 'auto'; }
  }

  function aplicar(tema) {
    var raiz = document.documentElement;
    if (tema === 'auto') raiz.removeAttribute('data-tema'); else raiz.setAttribute('data-tema', tema);
    var efectivo = tema === 'auto' ? (sistema.matches ? 'claro' : 'oscuro') : tema;
    document.querySelectorAll('meta[name="theme-color"]').forEach(function (m) {
      m.setAttribute('content', FONDO[efectivo]);
      m.removeAttribute('media');
    });
    barras(efectivo);
  }

  /* App Android: la hora, la batería y los botones del celular siguen el tema de la app
     (si no, con el celular en oscuro y la app en claro quedan blancos sobre blanco). */
  function barras(efectivo) {
    try {
      var c = window.Capacitor;
      if (!c || !c.isNativePlatform || !c.isNativePlatform()) return;
      var p = c.Plugins && c.Plugins.SystemBars;
      if (p) Promise.resolve(p.setStyle({ style: efectivo === 'oscuro' ? 'DARK' : 'LIGHT' })).catch(function () {});
    } catch (e) { /* sin la función: quedan como las pone el celular */ }
  }

  window.temaApp = {
    actual: leer,
    elegir: function (tema) {
      try { if (tema === 'auto') localStorage.removeItem(CLAVE); else localStorage.setItem(CLAVE, tema); } catch (e) { /* sin almacenamiento: solo esta sesión */ }
      aplicar(tema);
    },
  };

  sistema.addEventListener('change', function () { aplicar(leer()); });
  aplicar(leer());
  window.addEventListener('load', function () { aplicar(leer()); });   // por si el puente de Android llega después
})();
