// ==UserScript==
// @name         SIAP - Autocompletar Harina/Aceite de Pescado
// @namespace    siap-autofill
// @version      4.2
// @description  Autocompleta campos repetitivos del formulario de producción (Harina/Aceite de Pescado) a partir del Peso Total. Nunca envía el formulario automáticamente: eso siempre lo hace la persona.
// @match        https://siap.aciis.services/*
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_addStyle
// @run-at       document-idle
// ==/UserScript==

(function () {
  'use strict';

  // El formulario puede vivir dentro de un <iframe>. Este script se inyecta en
  // TODOS los frames de siap.aciis.services, así que primero verifica que este
  // frame en particular realmente tenga el campo del formulario antes de armar
  // el panel. Si no lo tiene (ej. la página contenedora), no hace nada.
  function hasProduccionFormInDoc(doc) {
    return !!(doc.getElementById('TXT_NUM_LOTE') || doc.getElementById('TXT_FEC_PRO'));
  }

  function isFrameReady() {
    return hasProduccionFormInDoc(document) || !!findProductosProcesadosSearchInDoc(document);
  }

  function getFramePriority() {
    if (hasProduccionFormInDoc(document)) return 2;
    if (findProductosProcesadosSearchInDoc(document)) return 1;
    return 0;
  }

  function removeAllPanels() {
    getSearchRoots().forEach((root) => {
      walkDocuments(root, (doc) => {
        doc.querySelectorAll('#siap-panel').forEach((el) => el.remove());
      });
    });
  }

  function claimPanelOwnership() {
    const priority = getFramePriority();
    if (priority === 0) return false;
    try {
      const top = window.top;
      const current = top.__siapPanelOwner;
      if (current && current.win !== window) {
        const otherPanel = current.win?.document?.getElementById('siap-panel');
        if (otherPanel && current.priority >= priority) return false;
      }
      top.__siapPanelOwner = { win: window, priority };
      return true;
    } catch (e) {
      return true;
    }
  }

  function waitForFormReady(timeoutMs) {
    return new Promise((resolve, reject) => {
      const start = Date.now();
      (function check() {
        if (isFrameReady()) return resolve(true);
        if (Date.now() - start > timeoutMs) return reject(new Error('form not in this frame'));
        requestAnimationFrame(check);
      })();
    });
  }

  function walkDocuments(doc, visit) {
    if (!doc || !doc.body) return;
    visit(doc);
    doc.querySelectorAll('iframe').forEach((frame) => {
      try {
        walkDocuments(frame.contentDocument, visit);
      } catch (e) { /* frame externo */ }
    });
  }

  function getSearchRoots() {
    const roots = new Set();
    try { roots.add(window.top.document); } catch (e) { /* noop */ }
    roots.add(document);
    return [...roots];
  }

  function isBuscarParametroInput(el) {
    if (!el || el.tagName !== 'INPUT') return false;
    const type = (el.type || 'text').toLowerCase();
    if (['hidden', 'checkbox', 'radio', 'button', 'submit', 'file'].includes(type)) return false;
    const ph = (el.getAttribute('placeholder') || '').toLowerCase();
    if (ph.includes('buscar por cualquier otro') || ph.includes('buscar por cualquier')) return true;
    const aria = (el.getAttribute('aria-label') || '').toLowerCase();
    if (aria.includes('buscar')) return true;
    const near = el.closest('div, td, tr, label, span');
    if (near && /buscar por cualquier otro/i.test(near.textContent)) return true;
    return false;
  }

  function findProductosProcesadosSection(doc) {
    let best = null;
    let bestScore = Infinity;
    const candidates = doc.querySelectorAll('label, span, h1, h2, h3, h4, th, td, p, strong, b');
    for (const el of candidates) {
      const t = el.textContent.trim().replace(/\s+/g, ' ');
      if (!/PRODUCTOS\s+PROCESADOS/i.test(t)) continue;
      const score = t.length + (el.querySelector('input, textarea') ? 500 : 0);
      if (score < bestScore) {
        best = el;
        bestScore = score;
      }
    }
    return best;
  }

  function findProductosProcesadosSearchInDoc(doc) {
    const allSearch = Array.from(doc.querySelectorAll('input')).filter(isBuscarParametroInput);
    if (!allSearch.length) return null;

    const section = findProductosProcesadosSection(doc);
    if (section) {
      const afterSection = allSearch.filter(
        (inp) => section.compareDocumentPosition(inp) & Node.DOCUMENT_POSITION_FOLLOWING
      );
      if (afterSection.length) return afterSection[0];
    }

    if (allSearch.length >= 2) return allSearch[1];
    return allSearch[0];
  }

  function getProductosProcesadosSearchInput() {
    let found = null;
    getSearchRoots().forEach((root) => {
      walkDocuments(root, (doc) => {
        if (found) return;
        found = findProductosProcesadosSearchInDoc(doc);
      });
    });
    return found;
  }

  function queryAllDocuments(selector) {
    const found = [];
    getSearchRoots().forEach((root) => {
      walkDocuments(root, (doc) => {
        doc.querySelectorAll(selector).forEach((el) => found.push(el));
      });
    });
    return found;
  }

  function getProduccionFormDoc() {
    let found = null;
    getSearchRoots().forEach((root) => {
      walkDocuments(root, (doc) => {
        if (found) return;
        if (hasProduccionFormInDoc(doc)) found = doc;
      });
    });
    return found;
  }

  function waitForProduccionFormDoc(timeoutMs) {
    return new Promise((resolve) => {
      const start = Date.now();
      (function check() {
        const doc = getProduccionFormDoc();
        if (doc) return resolve(doc);
        if (Date.now() - start > timeoutMs) return resolve(null);
        requestAnimationFrame(check);
      })();
    });
  }

  function getAllFechaFields() {
    const formDoc = getProduccionFormDoc();
    if (formDoc) {
      return [
        ...formDoc.querySelectorAll('#TXT_FEC_PRO'),
        ...formDoc.querySelectorAll('[clone-origin="TXT_FEC_DIN"]'),
      ];
    }
    const fijas = queryAllDocuments('#TXT_FEC_PRO');
    const din = queryAllDocuments('[clone-origin="TXT_FEC_DIN"]');
    return [...fijas, ...din];
  }

  function waitForFechaFields(timeoutMs) {
    return new Promise((resolve) => {
      const start = Date.now();
      (function check() {
        const todos = getAllFechaFields();
        if (todos.length) return resolve(todos);
        if (Date.now() - start > timeoutMs) return resolve([]);
        requestAnimationFrame(check);
      })();
    });
  }

  function waitForProductosProcesadosInput(timeoutMs) {
    return new Promise((resolve) => {
      const start = Date.now();
      (function check() {
        const el = getProductosProcesadosSearchInput();
        if (el) return resolve(el);
        if (Date.now() - start > timeoutMs) return resolve(null);
        requestAnimationFrame(check);
      })();
    });
  }

  function triggerProductosProcesadosSearch(el) {
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
    el.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
    const container = el.closest('div, td, tr, form, li') || el.parentElement;
    if (!container) return;
    const btn = container.querySelector(
      'button, a[role="button"], [onclick*="buscar"], [onclick*="Buscar"], .fa-search, .glyphicon-search, i[class*="search"]'
    );
    if (btn) btn.click();
  }

  // ======================================================
  //  CONFIGURACIÓN - EDITA AQUÍ LOS VALORES QUE CAMBIAN POCO
  // ======================================================
  const LOTE_DEFAULT = 'S0100726'; // <-- cambia este valor cuando cambie el N° de Lote

  // Estos 3 totales son los mismos que B30 (Total Harina), B31 (Total Aceite) y
  // B32 (Total Materia Prima) de tu Excel. El rendimiento se calcula a partir de
  // ellos exactamente igual que las fórmulas =+B30/B32 y =+B31/B32, así el
  // resultado siempre coincide con Excel al 100%, sin errores de redondeo.
  // Actualiza estos 3 valores cuando cambien los totales del periodo (mensual).
  const TOTAL_HARINA_DEFAULT = 867867;
  const TOTAL_ACEITE_DEFAULT = 96420;
  const TOTAL_MP_DEFAULT = 2236792;

  // ======================================================
  //  MAPA DE CAMPOS
  //  "first" = 1ª tarjeta (Harina, campos con id fijo)
  //  "last"  = 2ª tarjeta en adelante (Aceite, generada dinámicamente,
  //            los id cambian cada vez pero el atributo clone-origin no)
  // ======================================================
  const FIRST_IDS = {
    lote: 'TXT_NUM_LOTE',
    fecha: 'TXT_FEC_PRO',
    estado: 'CMB_ESTADO',
    producto: 'CMB_PROD',
    presenta: 'TXT_PRESENTA',
    pesoNeto: 'TXT_PESO_N',
    pesoCarne: 'TXT_PESO_C',
    cantidad: 'TXT_CANT_PRO',
    descripcion: 'TXT_DESCR',
  };

  const CLONE_ORIGINS = {
    lote: 'TXT_DIN_LOTE',
    fecha: 'TXT_FEC_DIN',
    estado: 'CMB_DYNAMIC',
    producto: 'CMB_DIN_PROD',
    presenta: 'CMB_DIN_PRES',
    pesoNeto: 'TXT_DIN_PNET',
    pesoCarne: 'TXT_DIN_CARN',
    cantidad: 'TXT_DIN_CNTP',
    descripcion: 'TXT_DIN_DESC',
  };

  function getField(key, which) {
    const formDoc = getProduccionFormDoc();
    if (!formDoc) return null;

    if (which === 'first') {
      const id = FIRST_IDS[key];
      return id ? formDoc.getElementById(id) : null;
    }
    const cloneOrigin = CLONE_ORIGINS[key];
    if (!cloneOrigin) return null;
    const els = formDoc.querySelectorAll(`[clone-origin="${cloneOrigin}"]`);
    return els.length ? els[els.length - 1] : null;
  }

  function secondCardExists() {
    const formDoc = getProduccionFormDoc();
    return formDoc
      ? formDoc.querySelectorAll(`[clone-origin="${CLONE_ORIGINS.lote}"]`).length > 0
      : false;
  }

  // ---------- Helpers para setear valores respetando frameworks basados en eventos ----------
  function fireChangeEvents(el) {
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('keyup', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.dispatchEvent(new Event('blur', { bubbles: true }));
    const frameWin = el.ownerDocument.defaultView;
    if (frameWin && frameWin.jQuery) {
      try { frameWin.jQuery(el).trigger('change').trigger('input'); } catch (e) { /* noop */ }
    }
  }

  function setNativeValue(element, value) {
    const proto = Object.getPrototypeOf(element);
    const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
    if (descriptor && descriptor.set) {
      descriptor.set.call(element, value);
    } else {
      element.value = value;
    }
    fireChangeEvents(element);
  }

  function setSelectByText(select, text) {
    const target = Array.from(select.options).find(
      (o) => o.textContent.trim().toUpperCase() === text.trim().toUpperCase()
    );
    if (!target) return false;
    select.value = target.value;
    fireChangeEvents(select);
    return true;
  }

  // Espera a que la opción con el texto dado exista en el select (re-consulta el
  // campo en cada intento, por si el sitio reemplaza/repuebla el nodo tras un cascade).
  function waitForOptionText(key, which, text, timeoutMs) {
    return new Promise((resolve, reject) => {
      const start = Date.now();
      (function check() {
        const el = getField(key, which);
        if (el && el.options) {
          const has = Array.from(el.options).some(
            (o) => o.textContent.trim().toUpperCase() === text.trim().toUpperCase()
          );
          if (has) {
            setSelectByText(el, text);
            return resolve(el);
          }
        }
        if (Date.now() - start > timeoutMs) return reject(new Error('timeout: ' + key));
        requestAnimationFrame(check);
      })();
    });
  }

  function parsePeso(str) {
    if (!str) return NaN;
    return parseFloat(str.toString().trim().replace(',', '.'));
  }

  function calcCantidad(pesoTotal, rendimientoFraccion) {
    const raw = pesoTotal * rendimientoFraccion;
    // Excel redondea el resultado a 2 decimales al mostrarlo en la celda,
    // y recién sobre ESE número redondeado se trunca el entero para el formulario web.
    const roundedTo2 = Math.round(raw * 100) / 100;
    return Math.trunc(roundedTo2);
  }

  // ---------- Persistencia entre recargas ----------
  const STORE_KEYS = {
    lote: 'siap_lote',
    peso: 'siap_peso',
    fecha: 'siap_fecha',
    guia: 'siap_guia',
    collapsed: 'siap_collapsed',
    th: 'siap_total_harina',
    ta: 'siap_total_aceite',
    tmp: 'siap_total_mp',
  };

  function saveState() {
    GM_setValue(STORE_KEYS.lote, document.getElementById('siap-lote').value);
    GM_setValue(STORE_KEYS.peso, document.getElementById('siap-peso').value);
    GM_setValue(STORE_KEYS.fecha, document.getElementById('siap-fecha').value);
    GM_setValue(STORE_KEYS.guia, document.getElementById('siap-guia').value);
    GM_setValue(STORE_KEYS.th, document.getElementById('siap-total-h').value);
    GM_setValue(STORE_KEYS.ta, document.getElementById('siap-total-a').value);
    GM_setValue(STORE_KEYS.tmp, document.getElementById('siap-total-mp').value);
  }

  function loadState() {
    document.getElementById('siap-lote').value = GM_getValue(STORE_KEYS.lote, LOTE_DEFAULT);
    document.getElementById('siap-peso').value = GM_getValue(STORE_KEYS.peso, '');
    document.getElementById('siap-fecha').value = GM_getValue(STORE_KEYS.fecha, '');
    document.getElementById('siap-guia').value = GM_getValue(STORE_KEYS.guia, '');
    document.getElementById('siap-total-h').value = GM_getValue(STORE_KEYS.th, TOTAL_HARINA_DEFAULT);
    document.getElementById('siap-total-a').value = GM_getValue(STORE_KEYS.ta, TOTAL_ACEITE_DEFAULT);
    document.getElementById('siap-total-mp').value = GM_getValue(STORE_KEYS.tmp, TOTAL_MP_DEFAULT);
  }

  function clearState() {
    GM_setValue(STORE_KEYS.lote, LOTE_DEFAULT);
    GM_setValue(STORE_KEYS.peso, '');
    GM_setValue(STORE_KEYS.th, TOTAL_HARINA_DEFAULT);
    GM_setValue(STORE_KEYS.ta, TOTAL_ACEITE_DEFAULT);
    GM_setValue(STORE_KEYS.tmp, TOTAL_MP_DEFAULT);
    loadState();
    updatePreview();
  }

  // ---------- UI ----------
  GM_addStyle(`
    #siap-panel {
      position: fixed; bottom: 16px; left: 16px; width: 252px;
      background: #fff; border: 1px solid #d1d5db; border-radius: 10px;
      box-shadow: 0 4px 16px rgba(0,0,0,.12); font-family: system-ui, Segoe UI, Arial, sans-serif;
      font-size: 13px; line-height: 1.4; z-index: 999999; padding: 0; color: #1f2937;
      -webkit-font-smoothing: antialiased;
    }
    #siap-panel.siap-collapsed { width: auto; min-width: 148px; }
    #siap-panel.siap-collapsed #siap-body { display: none; }
    #siap-panel h3 {
      margin: 0; padding: 8px 10px; font-size: 14px; font-weight: 700; letter-spacing: .02em;
      color: #fff; background: linear-gradient(135deg, #1aaec4 0%, #128a9e 100%);
      border-radius: 9px 9px 0 0; cursor: move;
      display: flex; align-items: center; justify-content: space-between; gap: 8px;
      user-select: none;
    }
    #siap-panel.siap-collapsed h3 { border-radius: 9px; }
    #siap-toggle {
      flex-shrink: 0; width: 26px; height: 26px; padding: 0; margin: 0; border: none;
      border-radius: 6px; background: rgba(255,255,255,.22); color: #fff;
      font-size: 16px; line-height: 1; cursor: pointer; font-weight: 700;
      transition: background .15s;
    }
    #siap-toggle:hover { background: rgba(255,255,255,.38); }
    #siap-body { padding: 10px 12px 12px; }
    #siap-panel label {
      display: block; margin: 6px 0 3px 0; font-size: 12px; font-weight: 600;
      color: #1f2937; letter-spacing: .01em;
    }
    #siap-panel label:first-child { margin-top: 0; }
    #siap-panel input {
      width: 100%; box-sizing: border-box; padding: 6px 8px; margin: 0 0 5px 0;
      font-size: 14px; border: 1px solid #d1d5db; border-radius: 6px; background: #fff;
      color: #111827; transition: border-color .15s, box-shadow .15s;
    }
    #siap-panel input::placeholder { color: #9ca3af; font-size: 13px; }
    #siap-panel input:focus {
      outline: none; border-color: #2563eb;
      box-shadow: 0 0 0 3px rgba(37,99,235,.15);
    }
    #siap-panel .peso-input {
      font-size: 15px; font-weight: 700; padding: 7px 8px;
      border-color: #9ca3af; background: #fff;
    }
    #siap-grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 5px 8px; }
    #siap-grid-2 > div:last-child:nth-child(odd) { grid-column: 1 / -1; }
    #siap-panel .total-input { background: #eef2f4; color: #4b5563; font-size: 13px; }
    #siap-panel .siap-field-row { display: flex; gap: 6px; align-items: flex-end; margin-bottom: 6px; }
    #siap-panel .siap-field-row > div:first-child { flex: 1; }
    #siap-panel .siap-field-row input { margin-bottom: 0; }
    #siap-panel .siap-field-row button {
      width: auto; margin: 0; padding: 6px 10px; font-size: 13px;
      background: #5c6670; color: #fff; border: none; border-radius: 6px;
      cursor: pointer; white-space: nowrap; font-weight: 600; flex-shrink: 0;
      transition: background .15s;
    }
    #siap-panel .siap-field-row button:hover { background: #4a535c; }
    #siap-preview {
      display: flex; align-items: center; justify-content: center; gap: 12px;
      margin: 8px 0 10px; background: #f3f4f6; border: 1px solid #9ca3af;
      border-radius: 6px; padding: 8px 10px; font-size: 13px; color: #111827;
    }
    #siap-preview b { color: #1d4ed8; font-size: 16px; font-weight: 700; }
    #siap-preview .siap-prev-sep {
      width: 2px; height: 20px; background: #4b5563; border-radius: 1px;
      flex-shrink: 0; display: block;
    }
    #siap-actions { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
    #siap-panel button.action-btn {
      width: 100%; margin: 0; padding: 8px 6px; border: none; border-radius: 6px;
      color: #fff; font-weight: 700; font-size: 13px; cursor: pointer;
      transition: filter .15s, transform .1s;
    }
    #siap-panel button.action-btn:active { transform: scale(.98); }
    #siap-btn-harina { background: #d4a017; }
    #siap-btn-harina:hover { filter: brightness(.93); }
    #siap-btn-aceite { background: #17a2b8; }
    #siap-btn-aceite:hover { filter: brightness(.93); }
    #siap-btn-clear {
      width: 100%; margin: 6px 0 0; padding: 5px; border: none; border-radius: 6px;
      background: #c4c9ce; color: #fff; font-weight: 600; font-size: 12px;
      cursor: pointer; transition: background .15s;
    }
    #siap-btn-clear:hover { background: #adb3b9; }
    #siap-msg { margin-top: 6px; font-size: 12px; min-height: 14px; line-height: 1.4; }
    .siap-highlight { outline: 2px solid #ff4d4f !important; animation: siap-pulse 1s ease-out 4; }
    @keyframes siap-pulse {
      0% { box-shadow: 0 0 0 0 rgba(255,77,79,.7); }
      70% { box-shadow: 0 0 0 6px rgba(255,77,79,0); }
      100% { box-shadow: 0 0 0 0 rgba(255,77,79,0); }
    }
  `);

  async function init() {
  if (document.getElementById('siap-panel') || window.__siapPanelInitializing) return;
  window.__siapPanelInitializing = true;

  try {
    await waitForFormReady(8000);
  } catch (e) {
    window.__siapPanelInitializing = false;
    return;
  }

  if (!isFrameReady() || !claimPanelOwnership()) {
    window.__siapPanelInitializing = false;
    return;
  }

  removeAllPanels();
  if (document.getElementById('siap-panel')) {
    window.__siapPanelInitializing = false;
    return;
  }

  const panel = document.createElement('div');
  panel.id = 'siap-panel';
  panel.innerHTML = `
    <h3><span>🐟 SIAP</span><button id="siap-toggle" type="button" title="Minimizar panel">−</button></h3>
    <div id="siap-body">
      <label for="siap-guia">N° Guía</label>
      <div class="siap-field-row">
        <div><input id="siap-guia" type="text" placeholder="00012345"></div>
        <button id="siap-btn-guia" type="button">Aplicar</button>
      </div>

      <label for="siap-lote">N° Lote</label>
      <input id="siap-lote" type="text" placeholder="S0100726">

      <label for="siap-fecha">Fecha prod.</label>
      <div class="siap-field-row">
        <div><input id="siap-fecha" type="text" placeholder="dd/mm/aaaa"></div>
        <button id="siap-btn-fecha" type="button">Aplicar</button>
      </div>

      <label for="siap-peso">Peso Total</label>
      <input id="siap-peso" class="peso-input" type="text" placeholder="1090,32">

      <div id="siap-grid-2">
        <div>
          <label for="siap-total-h">Tot. Harina</label>
          <input id="siap-total-h" class="total-input" type="text">
        </div>
        <div>
          <label for="siap-total-a">Tot. Aceite</label>
          <input id="siap-total-a" class="total-input" type="text">
        </div>
      </div>
      <input id="siap-total-mp" type="text" style="display:none;">

      <div id="siap-preview">
        <span>Harina <b id="siap-prev-h">-</b></span>
        <span class="siap-prev-sep" aria-hidden="true"></span>
        <span>Aceite <b id="siap-prev-a">-</b></span>
      </div>

      <div id="siap-actions">
        <button id="siap-btn-harina" class="action-btn" type="button">Harina 1ª</button>
        <button id="siap-btn-aceite" class="action-btn" type="button">Aceite 2ª</button>
      </div>
      <button id="siap-btn-clear" type="button">Restablecer</button>
      <div id="siap-msg"></div>
    </div>
  `;
  document.body.appendChild(panel);

  function setCollapsed(collapsed) {
    panel.classList.toggle('siap-collapsed', collapsed);
    document.getElementById('siap-toggle').textContent = collapsed ? '+' : '−';
    document.getElementById('siap-toggle').title = collapsed ? 'Expandir panel' : 'Minimizar panel';
    GM_setValue(STORE_KEYS.collapsed, collapsed);
  }

  document.getElementById('siap-toggle').addEventListener('click', (e) => {
    e.stopPropagation();
    setCollapsed(!panel.classList.contains('siap-collapsed'));
  });
  setCollapsed(GM_getValue(STORE_KEYS.collapsed, false));

  function updatePreview() {
    const peso = parsePeso(document.getElementById('siap-peso').value);
    const th = parseFloat(document.getElementById('siap-total-h').value);
    const ta = parseFloat(document.getElementById('siap-total-a').value);
    const tmp = parseFloat(document.getElementById('siap-total-mp').value);
    const prevH = document.getElementById('siap-prev-h');
    const prevA = document.getElementById('siap-prev-a');
    if (!isNaN(peso) && !isNaN(th) && !isNaN(ta) && !isNaN(tmp) && tmp !== 0) {
      prevH.textContent = calcCantidad(peso, th / tmp);
      prevA.textContent = calcCantidad(peso, ta / tmp);
    } else {
      prevH.textContent = '-';
      prevA.textContent = '-';
    }
  }

  ['siap-peso', 'siap-total-h', 'siap-total-a', 'siap-total-mp', 'siap-lote', 'siap-fecha', 'siap-guia'].forEach((id) => {
    document.getElementById(id).addEventListener('input', () => {
      updatePreview();
      saveState();
    });
  });

  document.getElementById('siap-btn-clear').addEventListener('click', clearState);

  // ---- Aplicar guía al buscador de Productos Procesados (Hoja de Movimiento) ----
  async function applyGuia() {
    resetMsgs();
    const raw = document.getElementById('siap-guia').value.trim();
    if (!raw) return showMsg('Ingresa el N° Guía primero.', false);

    const el = await waitForProductosProcesadosInput(4000);
    if (!el) {
      return showMsg('No se encontró el buscador de Productos Procesados. Abre "Administrar Hojas de Movimiento".', false);
    }

    setNativeValue(el, raw);
    triggerProductosProcesadosSearch(el);
    saveState();
    highlightField(el);
    showMsg(`✅ N° Guía ${raw} aplicado en Productos Procesados.`, true);
  }

  document.getElementById('siap-btn-guia').addEventListener('click', applyGuia);

  // ---- Aplicar fecha a todos los campos de fecha visibles en la página ----
  async function applyFecha() {
    resetMsgs();
    const raw = document.getElementById('siap-fecha').value.trim();
    if (!/^\d{2}\/\d{2}\/\d{4}$/.test(raw)) {
      return showMsg('Formato de fecha inválido. Usa dd/mm/aaaa (ej. 10/07/2026).', false);
    }

    const todos = await waitForFechaFields(4000);
    if (!todos.length) {
      return showMsg('No se encontró ningún campo de fecha. Abre el formulario de producción.', false);
    }

    todos.forEach((el) => setNativeValue(el, raw));

    saveState();
    highlightField(todos[0]);
    showMsg(`✅ Fecha ${raw} aplicada a ${todos.length} campo(s).`, true);
  }

  document.getElementById('siap-btn-fecha').addEventListener('click', applyFecha);

  let currentMsgs = [];
  function resetMsgs() {
    currentMsgs = [];
    renderMsgs();
  }
  function renderMsgs() {
    const el = document.getElementById('siap-msg');
    el.innerHTML = currentMsgs
      .map((m) => `<div style="color:${m.ok ? '#198754' : '#b02a00'}">${m.text}</div>`)
      .join('');
  }
  function showMsg(text, ok) {
    currentMsgs.push({ text, ok });
    renderMsgs();
  }

  function highlightField(el) {
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.classList.remove('siap-highlight');
    void el.offsetWidth; // reinicia la animación si ya se había aplicado antes
    el.classList.add('siap-highlight');
    setTimeout(() => el.classList.remove('siap-highlight'), 4000);
  }

  async function fillCommonFields(which, nombreProd) {
    const lote = document.getElementById('siap-lote').value.trim();
    const loteInput = getField('lote', which);
    if (lote && loteInput) setNativeValue(loteInput, lote);

    try {
      await waitForOptionText('estado', which, 'HARINAS, BALANCEADOS Y RESIDUOS', 4000);
    } catch (e) {
      showMsg('⚠ No se pudo seleccionar "Categoría/Estado" a tiempo, hazlo a mano.', false);
    }

    try {
      await waitForOptionText('producto', which, nombreProd, 5000);
    } catch (e) {
      showMsg(`⚠ No cargó "Producto" a tiempo: selecciona a mano "${nombreProd}".`, false);
    }

    try {
      await waitForOptionText('presenta', which, 'Al Granel', 5000);
    } catch (e) {
      showMsg('⚠ No cargó "Presentación" a tiempo: selecciónala a mano (Al Granel).', false);
    }

    const pesoN = getField('pesoNeto', which);
    const pesoC = getField('pesoCarne', which);
    if (pesoN) setNativeValue(pesoN, '1000');
    if (pesoC) setNativeValue(pesoC, '1000');
  }

  async function fillProducto(tipo) {
    resetMsgs();
    const peso = parsePeso(document.getElementById('siap-peso').value);
    const th = parseFloat(document.getElementById('siap-total-h').value);
    const ta = parseFloat(document.getElementById('siap-total-a').value);
    const tmp = parseFloat(document.getElementById('siap-total-mp').value);

    if (isNaN(peso)) return showMsg('Ingresa el Peso Total primero.', false);
    if (isNaN(th) || isNaN(ta) || isNaN(tmp) || tmp === 0) {
      return showMsg('Revisa los 3 totales (Harina/Aceite/Materia Prima).', false);
    }

    const formDoc = await waitForProduccionFormDoc(4000);
    if (!formDoc) {
      return showMsg('No se encontró el formulario de producción. Abre la pantalla de registro.', false);
    }

    const which = tipo === 'harina' ? 'first' : 'last';

    if (tipo === 'aceite' && !secondCardExists()) {
      return showMsg('Aún no existe la 2ª tarjeta. Haz clic primero en "Agregar Nuevo Producto" en la página.', false);
    }

    let cantidad, nombreProd, descripcion;
    if (tipo === 'harina') {
      cantidad = calcCantidad(peso, th / tmp);
      nombreProd = 'Harina de Pescado';
      descripcion = 'PROCESAMIENTO DE HARINA DE PESCADO';
    } else {
      cantidad = calcCantidad(peso, ta / tmp);
      nombreProd = 'Aceite de Pescado';
      descripcion = 'PROCESAMIENTO DE ACEITE DE PESCADO';
    }

    await fillCommonFields(which, nombreProd);

    const descField = getField('descripcion', which);
    const cantField = getField('cantidad', which);
    if (!cantField) {
      return showMsg(`No se encontró el campo Cantidad en la ${which === 'first' ? '1ª' : '2ª'} tarjeta.`, false);
    }

    if (descField) setNativeValue(descField, descripcion);
    setNativeValue(cantField, String(cantidad));

    saveState();
    highlightField(cantField);
    showMsg(`✅ Listo: ${nombreProd} (${which === 'first' ? '1ª' : '2ª'} tarjeta) → Cantidad = ${cantidad}. Aplica la fecha y revisa antes de enviar.`, true);
  }

  document.getElementById('siap-btn-harina').addEventListener('click', () => fillProducto('harina'));
  document.getElementById('siap-btn-aceite').addEventListener('click', () => fillProducto('aceite'));

  // Panel arrastrable (solo desde el título, no el botón minimizar)
  (function makeDraggable() {
    const header = panel.querySelector('h3');
    let dragging = false, offX = 0, offY = 0;
    header.addEventListener('mousedown', (e) => {
      if (e.target.closest('#siap-toggle')) return;
      dragging = true;
      offX = e.clientX - panel.offsetLeft;
      offY = e.clientY - panel.offsetTop;
    });
    document.addEventListener('mousemove', (e) => {
      if (!dragging) return;
      panel.style.left = (e.clientX - offX) + 'px';
      panel.style.top = (e.clientY - offY) + 'px';
      panel.style.right = 'auto';
      panel.style.bottom = 'auto';
    });
    document.addEventListener('mouseup', () => (dragging = false));
  })();

  loadState();
  updatePreview();
  window.__siapPanelInitializing = false;
  } // fin init()

  init();
})();