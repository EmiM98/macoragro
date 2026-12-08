'use strict';
// Aplicaciones fitosanitarias: carga de aplicaciones por cliente, sin señal.
// Los datos de los Excel entran con datos_app.json y los cambios salen en cambios_*.json.
// Todo queda guardado solo en este teléfono (localStorage).

const K = { datos: 'apl.datos', cambios: 'apl.cambios', cliente: 'apl.cliente' };
const UNIDADES = ['Litro', 'Kilogramo', 'Gramo', 'Unidad'];
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hoy = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const fFecha = s => { if (!s) return ''; const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s); return m ? `${m[3]}/${m[2]}/${m[1].slice(2)}` : s; };
const num = v => { if (v === null || v === undefined || v === '') return null; const n = parseFloat(String(v).replace(',', '.')); return isNaN(n) ? null : n; };
const r4 = n => n === null ? null : Math.round(n * 10000) / 10000;
const fNum = n => n === null || n === undefined ? '' : Number(n).toLocaleString('es-AR', { maximumFractionDigits: 3 });
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const corto = u => ({ Litro: 'L', Kilogramo: 'kg', Gramo: 'g', Unidad: 'u' }[u] || u || '');

let datos = load(K.datos, null);
let cambios = load(K.cambios, []);
let clienteId = localStorage.getItem(K.cliente) || null;
let vista = 'pend';

function load(k, def) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : def; } catch { return def; } }
function guardar() { localStorage.setItem(K.cambios, JSON.stringify(cambios)); }
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => t.hidden = true, 2600); }

// ---------- datos combinados (Excel + cambios del teléfono) ----------
function cliente() { return datos?.clientes.find(c => c.id === clienteId) || null; }
function keyOT(o) { return `${o.id_ot}|${o.id_lote}|${o.fila}`; }
function otsCliente(c = cliente()) {
  if (!c) return [];
  const ots = c.ots.map(o => ({ ...o, insumos: o.insumos.map(i => ({ ...i })) }));
  for (const ch of cambios.filter(x => x.cliente === c.id)) {
    if (ch.tipo === 'actualizar') {
      const o = ots.find(o => o.id_ot === ch.id_ot && o.id_lote === ch.id_lote && (o.fila === ch.fila || !ch.fila));
      if (!o) continue;
      for (const f of ['estado', 'fecha_real', 'sup_ot', 'caudal', 'pastilla']) if (ch[f] !== null && ch[f] !== undefined && ch[f] !== '') o[f] = ch[f];
      if (ch.obs) o.obs = [o.obs, ch.obs].filter(Boolean).join(' | ');
      if (ch.insumos) o.insumos = ch.insumos.map(i => ({ ...i }));
      o._cambio = ch;
    } else if (ch.tipo === 'nueva') {
      ots.push({ ...ch.ot, id_ot: 'nueva', fila: null, insumos: ch.ot.insumos.map(i => ({ ...i })), _cambio: ch });
    }
  }
  return ots;
}
function supLote(id) { const l = cliente()?.lotes.find(l => l.id === id); return l ? l.sup : null; }

// ---------- encabezado ----------
function pintarClientes() {
  const box = $('#clientes');
  if (!datos) { box.innerHTML = ''; $('#datosInfo').textContent = 'Sin datos: importá datos_app.json'; return; }
  if (!cliente()) clienteId = datos.clientes[0]?.id;
  box.innerHTML = datos.clientes.map(c => {
    const pend = otsCliente(c).filter(o => o.estado === 'Pendiente').length;
    return `<button data-c="${c.id}" class="${c.id === clienteId ? 'on' : ''}">${esc(nombreCorto(c.nombre))}<small>${pend} pend.</small></button>`;
  }).join('');
  const g = datos.generado ? new Date(datos.generado) : null;
  $('#datosInfo').textContent = g ? `Datos del ${g.toLocaleDateString('es-AR')} ${g.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })}` : '';
}
function nombreCorto(n) { return n.replace(/ (SRL|SA|CARLOS DANIEL|GUSTAVO JAVIER)$/i, ''); }
$('#clientes').addEventListener('click', e => {
  const b = e.target.closest('button[data-c]'); if (!b) return;
  clienteId = b.dataset.c; localStorage.setItem(K.cliente, clienteId); render();
});

// ---------- listas ----------
function filtra(o, q) {
  if (!q) return true; q = q.toLowerCase();
  return [o.id_lote, o.labor, o.id_ot, o.obs, ...o.insumos.map(i => i.producto)].some(s => String(s || '').toLowerCase().includes(q));
}
function tarjeta(o) {
  const prods = o.insumos.map(i => i.producto).join(' · ');
  const local = o._cambio ? `<span class="tag warn">${o._cambio.exportado ? 'enviado, falta pasar al Excel' : 'sin enviar'}</span>` : '';
  const fecha = o.estado === 'Realizada' ? (o.fecha_real || o.fecha) : o.fecha;
  const sup = o.sup_ot || o.sup_lote;
  return `<button class="ot" data-k="${esc(o._cambio?.tipo === 'nueva' ? 'n:' + o._cambio.uid : keyOT(o))}">
    <div class="row1"><span class="lote">${esc(o.id_lote || '—')}</span><span class="fecha">${fFecha(fecha)}</span></div>
    <div class="labor">${esc(o.labor || 'Sin descripción')}</div>
    <div>${o.id_ot !== 'nueva' ? `<span class="tag">${esc(o.id_ot || 's/n')}</span>` : ''}${sup ? `<span class="tag">${fNum(sup)} ha</span>` : ''}${local}</div>
    ${prods ? `<div class="prods">${esc(prods)}</div>` : ''}</button>`;
}
function pintarLista(estado, cont, q) {
  const el = $(cont);
  if (!datos) { el.innerHTML = `<div class="empty">Todavía no hay datos.<br><br><button class="btn" onclick="irA('sync')">Importar datos</button></div>`; return; }
  let ots = otsCliente().filter(o => estado === 'Pendiente' ? o.estado === 'Pendiente' : (o.estado === 'Realizada')).filter(o => filtra(o, q));
  if (estado === 'Pendiente') ots.sort((a, b) => (a.fecha || '9').localeCompare(b.fecha || '9'));
  else ots.sort((a, b) => (b.fecha_real || b.fecha || '').localeCompare(a.fecha_real || a.fecha || ''));
  if (!ots.length) { el.innerHTML = `<div class="empty">${estado === 'Pendiente' ? 'No hay aplicaciones pendientes.' : 'No hay aplicaciones realizadas.'}</div>`; return; }
  let html = '', mes = '';
  for (const o of ots.slice(0, 300)) {
    const f = (estado === 'Pendiente' ? o.fecha : (o.fecha_real || o.fecha)) || '';
    const m = /^\d{4}-\d{2}/.test(f) ? new Date(f + 'T12:00').toLocaleDateString('es-AR', { month: 'long', year: 'numeric' }) : 'Sin fecha';
    if (m !== mes) { html += `<div class="group">${m}</div>`; mes = m; }
    html += tarjeta(o);
  }
  el.innerHTML = html;
}
for (const id of ['#l-pend', '#l-real']) $(id).addEventListener('click', e => { const b = e.target.closest('.ot'); if (b) abrirOT(b.dataset.k); });
$('#q-pend').addEventListener('input', e => pintarLista('Pendiente', '#l-pend', e.target.value));
$('#q-real').addEventListener('input', e => pintarLista('Realizada', '#l-real', e.target.value));

function buscarOT(k) {
  const ots = otsCliente();
  if (k.startsWith('n:')) return ots.find(o => o._cambio?.uid === k.slice(2));
  return ots.find(o => keyOT(o) === k);
}

// ---------- detalle de una OT ----------
function abrirOT(k) {
  const o = buscarOT(k); if (!o) return;
  const sup = o.sup_ot || o.sup_lote;
  const filas = o.insumos.map(i => `<tr><td>${esc(i.producto)}</td><td class="n">${fNum(i.dosis)} ${corto(i.unidad)}/ha</td><td class="n">${fNum(i.total)} ${corto(i.unidad)}</td></tr>`).join('');
  const esNueva = o._cambio?.tipo === 'nueva';
  abrirDlg(`<div class="dlg-head"><div><h2>${esc(o.id_lote)}</h2><div class="muted">${esc(o.id_ot === 'nueva' ? 'Nueva (sin número todavía)' : o.id_ot)} · ${esc(o.estado)}</div></div><button class="x" data-cerrar>×</button></div>
    <dl class="kv">
      <dt>Labor</dt><dd>${esc(o.labor || '—')}</dd>
      <dt>Fecha plan.</dt><dd>${fFecha(o.fecha) || '—'}</dd>
      ${o.fecha_real ? `<dt>Realizada</dt><dd>${fFecha(o.fecha_real)}</dd>` : ''}
      <dt>Superficie</dt><dd>${fNum(sup)} ha${o.sup_lote && o.sup_ot && o.sup_lote !== o.sup_ot ? ` (lote ${fNum(o.sup_lote)} ha)` : ''}</dd>
      ${o.caudal ? `<dt>Caudal</dt><dd>${fNum(o.caudal)} L/ha</dd>` : ''}
      ${o.pastilla ? `<dt>Pastilla</dt><dd>${esc(o.pastilla)}</dd>` : ''}
      ${o.obs ? `<dt>Obs.</dt><dd>${esc(o.obs)}</dd>` : ''}
    </dl>
    ${filas ? `<table class="tab"><thead><tr><th>Producto</th><th class="n">Dosis</th><th class="n">Total</th></tr></thead><tbody>${filas}</tbody></table>` : '<p class="muted">Sin insumos cargados.</p>'}
    <div class="btns">
      ${o.estado === 'Pendiente' && !esNueva ? `<button class="btn full" data-a="realizar">Registrar aplicación</button>` : ''}
      ${esNueva ? `<button class="btn full" data-a="editarNueva">Editar</button>` : ''}
      <button class="btn ghost" data-a="modelo">Usar de modelo</button>
      <button class="btn ghost" data-a="compartir">Compartir</button>
      ${o.estado === 'Pendiente' && !esNueva ? `<button class="btn danger full" data-a="cancelar">Marcar como cancelada</button>` : ''}
      ${o._cambio && !o._cambio.exportado ? `<button class="btn danger full" data-a="deshacer">Deshacer cambio del teléfono</button>` : ''}
    </div>`);
  $('#dlgBody').onclick = e => {
    const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
    if (a === 'realizar') formRealizar(o);
    if (a === 'modelo') { cerrarDlg(); formNueva({ ...o, estado: 'Realizada', fecha_real: null, obs: null, _cambio: null }); }
    if (a === 'editarNueva') { cerrarDlg(); formNueva(o, o._cambio); }
    if (a === 'compartir') compartirOT(o);
    if (a === 'cancelar') { if (confirm('¿Marcar esta OT como cancelada?')) { registrar({ tipo: 'actualizar', fila: o.fila, id_ot: o.id_ot, id_lote: o.id_lote, estado: 'Cancelada' }); cerrarDlg(); toast('OT cancelada'); } }
    if (a === 'deshacer') { if (confirm('¿Deshacer lo cargado en el teléfono para esta OT?')) { cambios = cambios.filter(c => c !== o._cambio && c.uid !== o._cambio.uid); guardar(); cerrarDlg(); render(); } }
  };
}

function compartirOT(o) {
  const sup = o.sup_ot || o.sup_lote;
  const t = [`${cliente().nombre}`, `Lote: ${o.id_lote}  (${fNum(sup)} ha)`, `Labor: ${o.labor || ''}`, o.fecha_real ? `Fecha: ${fFecha(o.fecha_real)}` : (o.fecha ? `Fecha plan.: ${fFecha(o.fecha)}` : ''),
    o.caudal ? `Caudal: ${fNum(o.caudal)} L/ha` : '', o.pastilla ? `Pastilla: ${o.pastilla}` : '', '',
    ...o.insumos.map(i => `• ${i.producto}: ${fNum(i.dosis)} ${corto(i.unidad)}/ha → ${fNum(i.total)} ${corto(i.unidad)}`), o.obs ? `\nObs.: ${o.obs}` : ''].filter((x, i, a) => x !== '' || a[i - 1] !== '').join('\n');
  if (navigator.share) navigator.share({ text: t }).catch(() => {});
  else navigator.clipboard?.writeText(t).then(() => toast('Copiado'));
}

// ---------- registrar una OT pendiente como realizada ----------
function formRealizar(o) {
  const sup0 = o.sup_ot || o.sup_lote || '';
  abrirDlg(`<div class="dlg-head"><div><h2>Registrar aplicación</h2><div class="muted">${esc(o.id_lote)} · ${esc(o.labor || '')}</div></div><button class="x" data-cerrar>×</button></div>
  <form class="dlg-form" id="fr">
    <div class="grid2"><label>Fecha de aplicación<input type="date" name="fecha_real" value="${hoy()}" required></label>
    <label>Superficie aplicada (ha)<input name="sup_ot" inputmode="decimal" value="${fNumIn(sup0)}" required></label></div>
    <div class="grid2"><label>Caudal (L/ha)<input name="caudal" inputmode="decimal" value="${fNumIn(o.caudal)}"></label>
    <label>Pastilla<input name="pastilla" value="${esc(o.pastilla || '')}"></label></div>
    <label>Insumos (podés corregir la dosis real)</label>
    <div class="insumos" id="insR"></div>
    <button type="button" class="btn ghost small" id="addR">+ Agregar producto</button>
    <label>Observaciones<textarea name="obs" rows="2" placeholder="Viento, malezas, aplicador…"></textarea></label>
    <button class="btn">Guardar como realizada</button>
  </form>`);
  const box = $('#insR');
  const supF = () => num($('#fr [name=sup_ot]').value);
  o.insumos.forEach(i => box.append(filaInsumo(i, supF)));
  $('#addR').onclick = () => box.append(filaInsumo({}, supF));
  $('#fr [name=sup_ot]').addEventListener('input', () => box.querySelectorAll('.ins').forEach(r => r.recalc('dosis')));
  $('#fr').onsubmit = e => {
    e.preventDefault();
    const f = new FormData(e.target), ins = leerInsumos(box);
    const orig = JSON.stringify(o.insumos.map(i => [i.producto, i.dosis]));
    const cambiaron = JSON.stringify(ins.map(i => [i.producto, i.dosis])) !== orig;
    registrar({ tipo: 'actualizar', fila: o.fila, id_ot: o.id_ot, id_lote: o.id_lote, estado: 'Realizada', fecha_real: f.get('fecha_real'),
      sup_ot: num(f.get('sup_ot')), caudal: num(f.get('caudal')), pastilla: f.get('pastilla').trim() || null, obs: f.get('obs').trim() || null,
      insumos: cambiaron || num(f.get('sup_ot')) !== num(sup0) ? ins : null });
    cerrarDlg(); toast('Aplicación registrada');
  };
}
const fNumIn = n => n === null || n === undefined || n === '' ? '' : String(r4(Number(n))).replace('.', ',');

// Fila de un insumo: producto, dosis/ha, unidad, total. Dosis y total se calculan uno del otro con la superficie.
function filaInsumo(i, supF) {
  const d = document.createElement('div'); d.className = 'ins';
  d.dataset.fila = i.fila ?? ''; d.dataset.pa = i.pa ?? '';
  const uni = [...new Set([...UNIDADES, i.unidad].filter(Boolean))];
  d.innerHTML = `<div class="prod"><input name="p" list="dlProd" placeholder="Producto" value="${esc(i.producto || '')}"><button type="button" title="Quitar">×</button></div>
    <div class="nums"><label>Dosis/ha<input name="d" inputmode="decimal" value="${fNumIn(i.dosis)}"></label>
    <label>Unidad<select name="u">${uni.map(u => `<option ${u === (i.unidad || 'Litro') ? 'selected' : ''}>${esc(u)}</option>`).join('')}</select></label>
    <label>Total<input name="t" inputmode="decimal" value="${fNumIn(i.total)}"></label></div>`;
  const D = $('[name=d]', d), T = $('[name=t]', d);
  d.recalc = from => {
    const s = supF();
    if (!s) return;
    if (from === 'dosis' && num(D.value) !== null) T.value = fNumIn(num(D.value) * s);
    if (from === 'total' && num(T.value) !== null) D.value = fNumIn(num(T.value) / s);
  };
  D.addEventListener('input', () => d.recalc('dosis'));
  T.addEventListener('input', () => d.recalc('total'));
  $('[name=p]', d).addEventListener('change', e => { const p = productos().find(p => p.nombre === e.target.value); if (p?.unidad) $('[name=u]', d).value = p.unidad; });
  $('.prod button', d).onclick = () => d.remove();
  return d;
}
function leerInsumos(box) {
  return [...box.querySelectorAll('.ins')].map(r => ({ fila: num(r.dataset.fila), producto: $('[name=p]', r).value.trim(), dosis: r4(num($('[name=d]', r).value)),
    unidad: $('[name=u]', r).value, total: r4(num($('[name=t]', r).value)), pa: r.dataset.pa || null })).filter(i => i.producto);
}
function productos() {
  const m = new Map();
  for (const c of datos?.clientes || []) for (const p of c.productos) if (!m.has(p.nombre)) m.set(p.nombre, p);
  for (const ch of cambios) for (const i of (ch.ot?.insumos || ch.insumos || [])) if (!m.has(i.producto)) m.set(i.producto, { nombre: i.producto, unidad: i.unidad });
  return [...m.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
}

// ---------- nueva aplicación ----------
function formNueva(base = {}, editando = null) {
  irA('nueva', false);
  const c = cliente(); const f = $('#f-nueva');
  if (!c) { f.innerHTML = '<div class="empty">Primero importá los datos.</div>'; return; }
  const estado = base.estado || 'Realizada';
  const lotes = c.lotes.slice().sort((a, b) => a.id.localeCompare(b.id, 'es'));
  const enLista = lotes.some(l => l.id === base.id_lote);
  f.innerHTML = `
    <div class="card" style="margin:0"><b>${esc(c.nombre)}</b>${editando ? ' · editando una aplicación sin enviar' : ''}${base.id_ot && base.id_ot !== 'nueva' && !editando ? `<div class="muted">Modelo: ${esc(base.id_ot)} ${esc(base.labor || '')}</div>` : ''}</div>
    <div class="seg" id="segEstado"><button type="button" data-e="Realizada" class="${estado === 'Realizada' ? 'on' : ''}">Ya aplicada</button><button type="button" data-e="Pendiente" class="${estado === 'Pendiente' ? 'on' : ''}">Planificar</button></div>
    <label>Lote<select name="lote" required><option value="">Elegí el lote…</option>${lotes.map(l => `<option value="${esc(l.id)}" ${l.id === base.id_lote ? 'selected' : ''}>${esc(l.id)}${l.sup ? ` · ${fNum(l.sup)} ha` : ''}${l.cultivo ? ` · ${esc(l.cultivo)}` : ''}</option>`).join('')}
      <option value="__otro" ${base.id_lote && !enLista ? 'selected' : ''}>Otro / varios lotes…</option></select></label>
    <label id="otroBox" ${base.id_lote && !enLista ? '' : 'hidden'}>Escribí el lote o los lotes<input name="otro" value="${esc(!enLista ? base.id_lote || '' : '')}" placeholder="Ej.: DON JOSE1 + DON PEDRO2"></label>
    <div class="grid2"><label id="lblFecha">${estado === 'Realizada' ? 'Fecha de aplicación' : 'Fecha planificada'}<input type="date" name="fecha" value="${(estado === 'Realizada' ? base.fecha_real : base.fecha) || hoy()}" required></label>
    <label>Superficie (ha)<input name="sup" inputmode="decimal" value="${fNumIn(base.sup_ot || base.sup_lote)}" required></label></div>
    <label>Labor / motivo<input name="labor" value="${esc(base.labor || '')}" placeholder="Ej.: Barbecho químico a soja" required></label>
    <div class="grid2"><label>Caudal (L/ha)<input name="caudal" inputmode="decimal" value="${fNumIn(base.caudal)}"></label>
    <label>Pastilla<input name="pastilla" value="${esc(base.pastilla || '')}"></label></div>
    <label>Insumos</label><div class="insumos" id="insN"></div>
    <button type="button" class="btn ghost small" id="addN">+ Agregar producto</button>
    <p class="calc">Cargá la dosis por ha y se calcula el total con la superficie, o al revés.</p>
    <label>Observaciones<textarea name="obs" rows="2">${esc(base.obs || '')}</textarea></label>
    <button class="btn">${editando ? 'Guardar cambios' : 'Guardar aplicación'}</button>
    ${editando ? '<button type="button" class="btn danger" id="borrarN">Borrar esta aplicación</button>' : ''}`;
  let est = estado;
  const box = $('#insN'); const supF = () => num(f.sup.value);
  (base.insumos?.length ? base.insumos : [{}]).forEach(i => box.append(filaInsumo({ ...i, fila: null, total: i.dosis !== null && i.dosis !== undefined && supF() ? r4(i.dosis * supF()) : i.total }, supF)));
  $('#addN').onclick = () => box.append(filaInsumo({}, supF));
  $('#segEstado').onclick = e => { const b = e.target.closest('button'); if (!b) return; est = b.dataset.e; $('#segEstado').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); $('#lblFecha').firstChild.textContent = est === 'Realizada' ? 'Fecha de aplicación' : 'Fecha planificada'; };
  f.lote.onchange = () => { $('#otroBox').hidden = f.lote.value !== '__otro'; const s = supLote(f.lote.value); if (s) { f.sup.value = fNumIn(s); box.querySelectorAll('.ins').forEach(r => r.recalc('dosis')); } };
  f.sup.oninput = () => box.querySelectorAll('.ins').forEach(r => r.recalc('dosis'));
  if (editando) $('#borrarN').onclick = () => { if (confirm('¿Borrar esta aplicación del teléfono?')) { cambios = cambios.filter(x => x.uid !== editando.uid); guardar(); toast('Borrada'); irA('pend'); } };
  f.onsubmit = e => {
    e.preventDefault();
    const lote = f.lote.value === '__otro' ? f.otro.value.trim().toUpperCase() : f.lote.value;
    if (!lote) { toast('Elegí el lote'); return; }
    const ins = leerInsumos(box);
    if (!ins.length && !confirm('No cargaste productos. ¿Guardar igual?')) return;
    const ot = { id_lote: lote, fecha: f.fecha.value, labor: f.labor.value.trim(), sup_lote: supLote(lote), sup_ot: num(f.sup.value), estado: est,
      fecha_real: est === 'Realizada' ? f.fecha.value : null, obs: f.obs.value.trim() || null, caudal: num(f.caudal.value), pastilla: f.pastilla.value.trim() || null,
      insumos: ins.map(({ fila, ...i }) => i) };
    if (editando) { const ch = cambios.find(x => x.uid === editando.uid); if (ch) { ch.ot = ot; ch.exportado = false; ch.modificado = new Date().toISOString(); guardar(); } }
    else registrar({ tipo: 'nueva', ot }, false);
    toast(est === 'Realizada' ? 'Aplicación guardada' : 'Aplicación planificada');
    irA(est === 'Realizada' ? 'real' : 'pend');
  };
}

function registrar(ch, rend = true) {
  ch.uid = uid(); ch.cliente = clienteId; ch.creado = new Date().toISOString(); ch.exportado = false;
  // Un solo cambio pendiente por OT: el nuevo reemplaza al anterior sin enviar
  if (ch.tipo === 'actualizar') cambios = cambios.filter(x => !(x.tipo === 'actualizar' && !x.exportado && x.cliente === ch.cliente && x.id_ot === ch.id_ot && x.id_lote === ch.id_lote && x.fila === ch.fila));
  cambios.push(ch); guardar(); if (rend) render(); else pintarBadges();
}

// ---------- sincronizar ----------
function pintarSync() {
  $('#syncDatos').textContent = datos ? `Generados en la PC el ${new Date(datos.generado).toLocaleString('es-AR')}. ${datos.clientes.map(c => `${nombreCorto(c.nombre)}: ${c.ots.length} OT`).join(' · ')}` : 'Todavía no importaste datos.';
  const sin = cambios.filter(c => !c.exportado), env = cambios.filter(c => c.exportado);
  $('#syncCambios').innerHTML = `<b>${sin.length}</b> sin enviar${env.length ? ` · ${env.length} enviados (se borran solos cuando importes datos nuevos que ya los incluyan)` : ''}`;
  $('#btnExport').disabled = !sin.length; $('#btnExport').style.opacity = sin.length ? 1 : .5;
  $('#btnReexport').hidden = !env.length;
  $('#listaCambios').innerHTML = cambios.slice().reverse().map(c => {
    const cl = datos?.clientes.find(x => x.id === c.cliente); const n = cl ? nombreCorto(cl.nombre) : c.cliente;
    const txt = c.tipo === 'nueva' ? `${n} · nueva: ${c.ot.id_lote} ${c.ot.labor || ''}` : `${n} · ${c.id_ot} ${c.id_lote} → ${c.estado}${c.fecha_real ? ' ' + fFecha(c.fecha_real) : ''}`;
    return `<div><span>${esc(txt)}${c.exportado ? ' <span class="tag">enviado</span>' : ''}</span><button data-u="${c.uid}">borrar</button></div>`;
  }).join('');
}
$('#listaCambios').addEventListener('click', e => {
  const u = e.target.dataset.u; if (!u) return;
  if (confirm('¿Borrar este cambio del teléfono? Si ya lo pasaste a la PC no pasa nada.')) { cambios = cambios.filter(c => c.uid !== u); guardar(); render(); }
});
$('#fileDatos').addEventListener('change', async e => {
  const file = e.target.files[0]; e.target.value = ''; if (!file) return;
  try {
    const d = JSON.parse((await file.text()).replace(/^﻿/, ''));
    if (!d.clientes) throw new Error('El archivo no es datos_app.json');
    datos = d; localStorage.setItem(K.datos, JSON.stringify(d));
    const proc = new Set(d.procesados || []); const antes = cambios.length;
    cambios = cambios.filter(c => !proc.has(c.uid)); guardar();
    toast(`Datos importados${antes !== cambios.length ? ` · ${antes - cambios.length} cambios ya estaban en el Excel` : ''}`);
    render();
  } catch (err) { alert('No se pudo leer el archivo: ' + err.message); }
});
async function exportar(todos) {
  const lista = cambios.filter(c => todos || !c.exportado); if (!lista.length) return;
  const n = new Date(); const p = x => String(x).padStart(2, '0');
  const nombre = `cambios_${n.getFullYear()}${p(n.getMonth() + 1)}${p(n.getDate())}_${p(n.getHours())}${p(n.getMinutes())}.json`;
  const blob = new Blob([JSON.stringify({ app: 'aplicaciones', version: 1, exportado: n.toISOString(), cambios: lista }, null, 1)], { type: 'application/json' });
  const file = new File([blob], nombre, { type: 'application/json' });
  let ok = false;
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: nombre }); ok = true; } catch (err) { if (err.name === 'AbortError') return; }
  }
  if (!ok) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nombre; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
  lista.forEach(c => c.exportado = true); guardar(); render(); toast('Cambios exportados');
}
$('#btnExport').onclick = () => exportar(false);
$('#btnReexport').onclick = () => exportar(true);

// ---------- navegación ----------
function irA(v, limpiar = true) {
  vista = v;
  document.querySelectorAll('.view').forEach(s => s.hidden = s.id !== 'v-' + v);
  document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
  if (v === 'nueva' && limpiar) formNueva();
  else render(false);
  window.scrollTo(0, 0);
}
window.irA = irA;
$('.tabs').addEventListener('click', e => { const b = e.target.closest('button[data-v]'); if (b) irA(b.dataset.v); });
function abrirDlg(html) { $('#dlgBody').innerHTML = html; const d = $('#dlg'); if (!d.open) d.showModal(); }
function cerrarDlg() { const d = $('#dlg'); if (d.open) d.close(); render(); }
$('#dlg').addEventListener('click', e => { if (e.target.closest('[data-cerrar]') || e.target === $('#dlg')) cerrarDlg(); });
function pintarBadges() {
  const pend = otsCliente().filter(o => o.estado === 'Pendiente').length;
  $('#bPend').textContent = pend || '';
  $('#bSync').textContent = cambios.filter(c => !c.exportado).length || '';
}
function render(conNueva = true) {
  pintarClientes();
  let dl = $('#dlProd'); if (!dl) { dl = document.createElement('datalist'); dl.id = 'dlProd'; document.body.append(dl); }
  dl.innerHTML = productos().map(p => `<option value="${esc(p.nombre)}">`).join('');
  if (vista === 'pend') pintarLista('Pendiente', '#l-pend', $('#q-pend').value);
  if (vista === 'real') pintarLista('Realizada', '#l-real', $('#q-real').value);
  if (vista === 'sync') pintarSync();
  if (vista === 'nueva' && conNueva && !$('#f-nueva').innerHTML) formNueva();
  pintarBadges();
}

if (!datos) vista = 'sync';
irA(vista);
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
