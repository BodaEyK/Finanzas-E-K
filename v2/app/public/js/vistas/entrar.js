/* Pantalla de entrada: iniciar sesión o crear la cuenta (con código de invitación) */

import { postJSON } from '../api.js';
import { icono } from '../iconos.js';
import { conOjo } from '../ui.js';

export function vistaEntrar(cont, alEntrar) {
  let registro = false;

  cont.innerHTML = `
    <main class="entrar">
      <div class="entrar-caja">
        <div class="marca">
          <div class="marca-logo">${icono.logo(32)}</div>
          <div>
            <h1>Finanzas E&amp;K</h1>
            <p id="eSub">Las cuentas de la casa, en orden.</p>
          </div>
        </div>

        <section class="card" style="padding:20px">
          <form id="fEntrar" novalidate>
            <div id="eCamposReg" style="display:flex;flex-direction:column;gap:14px" hidden>
              <div class="campo">
                <label for="eCodigo">Código de invitación</label>
                <input id="eCodigo" class="entrada" type="password" autocomplete="off" />
              </div>
              <div class="campo">
                <label for="eNombre">Tu nombre</label>
                <input id="eNombre" class="entrada" maxlength="40" autocomplete="given-name" placeholder="Ej: Edgardo" />
              </div>
            </div>
            <div class="campo">
              <label for="eEmail">Correo</label>
              <input id="eEmail" class="entrada" type="email" inputmode="email" autocomplete="username" autocapitalize="none" spellcheck="false" />
            </div>
            <div class="campo">
              <label for="ePass">Contraseña</label>
              <input id="ePass" class="entrada" type="password" autocomplete="current-password" />
              <span id="ePassAyuda" class="ayuda" hidden>Mínimo 10 caracteres. Una frase fácil de recordar es más segura.</span>
            </div>
            <div id="eMsg" class="msg-error" role="alert"></div>
            <button type="submit" class="btn btn-primario btn-bloque" id="eBtn">Entrar</button>
          </form>
        </section>

        <button type="button" class="btn-texto" id="eModo" style="align-self:center">¿Primera vez? Crear mi cuenta</button>
      </div>
    </main>`;

  const $ = s => cont.querySelector(s);
  conOjo($('#eCodigo'));
  conOjo($('#ePass'));

  const pintarModo = () => {
    $('#eCamposReg').hidden = !registro;
    $('#ePassAyuda').hidden = !registro;
    $('#ePass').autocomplete = registro ? 'new-password' : 'current-password';
    $('#eBtn').textContent = registro ? 'Crear cuenta y entrar' : 'Entrar';
    $('#eModo').textContent = registro ? 'Ya tengo cuenta: entrar' : '¿Primera vez? Crear mi cuenta';
    $('#eSub').textContent = registro ? 'Crea tu cuenta con el código que te compartieron.' : 'Las cuentas de la casa, en orden.';
    $('#eMsg').textContent = '';
  };
  $('#eModo').addEventListener('click', () => { registro = !registro; pintarModo(); (registro ? $('#eCodigo') : $('#eEmail')).focus(); });

  $('#fEntrar').addEventListener('submit', async e => {
    e.preventDefault();
    const msg = $('#eMsg');
    if (!navigator.onLine) { msg.textContent = 'Necesitas conexión a internet para entrar.'; return; }
    const datos = { email: $('#eEmail').value.trim(), password: $('#ePass').value };
    if (registro) Object.assign(datos, { codigo: $('#eCodigo').value.trim(), nombre: $('#eNombre').value.trim() });

    if (!datos.email || !datos.password || (registro && (!datos.codigo || !datos.nombre))) {
      msg.textContent = 'Completa todos los campos.'; return;
    }
    if (registro && datos.password.length < 10) { msg.textContent = 'La contraseña debe tener al menos 10 caracteres.'; return; }

    const btn = $('#eBtn');
    btn.disabled = true;
    btn.textContent = registro ? 'Creando tu cuenta…' : 'Entrando…';
    msg.textContent = '';
    try {
      const u = await postJSON(registro ? '/api/registro' : '/api/login', datos);
      $('#fEntrar').reset();
      alEntrar(u);
    } catch (err) {
      msg.textContent = err.message || 'No se pudo entrar. Inténtalo de nuevo.';
      btn.disabled = false;
      btn.textContent = registro ? 'Crear cuenta y entrar' : 'Entrar';
    }
  });

  setTimeout(() => $('#eEmail').focus(), 100);
}
