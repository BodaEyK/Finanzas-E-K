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
})();
