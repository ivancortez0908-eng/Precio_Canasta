const $ = id => document.getElementById(id);
const norm = s => (s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const esc = s => (s || "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const fmt = n => "$" + n.toFixed(2);
const fpu = n => "$" + n.toFixed(n < 0.01 ? 4 : n < 0.1 ? 3 : 2);
const puDe = x => (x.pu > 0 ? x.pu : 1e9);   // para ordenar: sin precio por unidad conocido, al final
// Precio por unidad en pantalla: por ml o g si la presentación es menor que 1 L o 1 lb (se ordena siempre por el valor en L o lb)
// Por ml o g los valores son pequeños: una cifra más para distinguir $0.501 de $0.509
const fpv = v => v.pl === "ml" || v.pl === "g" ? "$" + v.pu.toFixed(v.pu < 0.01 ? 4 : v.pu < 1 ? 3 : 2) : fpu(v.pu);
const puTexto = (x, chica, pre = h => h) => { const v = puVisible(x, chica); return v ? `${pre(fpv(v))}<small>por ${esc(v.pl)}</small>` : "—"; };
// Precio por pieza (columna «Por pieza»): solo si el nombre dice cuántas trae («8 pack», «6 unidades»)
const ppDe = x => porPieza(x)?.pp ?? null;
const ppTexto = x => { const v = porPieza(x); return v ? `${fpu(v.pp)}<small>por pieza (${v.n})</small>` : "—"; };
const ppCorto = x => { const v = porPieza(x); return v ? ` · ${fpu(v.pp)} por pieza` : ""; };
const puCorto = (x, chica) => { const v = puVisible(x, chica); return v ? `${fpv(v)} por ${esc(v.pl)}` : ""; };
const TAG = { ean: "Mismo código de barras", nombre: "Coincide por nombre y tamaño", manual: "Equivalencia verificada" };
let CAT = "";   // categoría elegida en #cats ("" = todas)
// Filtros dentro de los resultados (#ffiltro): «contiene» / «no contiene» un texto; se cumplen todos a la vez.
// Sin tildes, mayúsculas ni signos: «coca-cola» = «Coca Cola». Aplican al catálogo y a los resultados de las tiendas.
let FILTROS = [];   // { no: true si es «no contiene», t: texto normalizado, txt: como se escribió }
const normFiltro = s => " " + norm(s).replace(/[^a-z0-9ñ]+/g, " ").trim() + " ";
const pasaFiltros = texto => { if (!FILTROS.length) return true; const h = normFiltro(texto); return FILTROS.every(f => h.includes(f.t) !== f.no); };
let D, limite = 60, RV = [], fechaRV = "", busquedaRV = "", codigoRV = "", ctl, actualizando = false, porGuardar = null, abierto = null, verTodos = false;
const tiendasConocidas = new Set();
let ultimoVivo = [];   // resultados de las tiendas tal como se muestran (filtrados y ordenados), para descargarlos
// Consultas y opciones por favorito (el objeto, porque un producto puede estar en varias listas)
const pendientes = new Map();
const { equivalente, precioValido, resumir, leerPromo, costo, detalleOferta, palabrasBusqueda, coincideBusqueda, dia, gtin, categoria, NOMBRES_CATEGORIA, reducirAporte, ordenarOpciones, puVisible, esChica, porPieza } = Canasta;
// Oferta y precio anterior que reporta cada tienda; solo valen para esa tienda
const oferta = x => ({ promo: x.promo || null, antes: x.antes > x.precio ? x.antes : null });

// ---------- Tablas: ordenar con clic en el encabezado y ajustar el ancho de cada columna ----------
// 1.er clic: números de mayor a menor y textos de la A a la Z; 2.º clic: al revés. Los vacíos van siempre al final.
// El orden se aplica a todos los resultados antes de mostrar los primeros (no solo a la página visible).
// El ancho se cambia arrastrando el borde derecho del encabezado; doble clic lo devuelve a automático. Todo queda en este navegador.
const CLAVE_TABLAS = "canasta-sv-tablas-v1";
let TABLAS = {};
try { TABLAS = JSON.parse(localStorage.getItem(CLAVE_TABLAS)) || {}; } catch { TABLAS = {}; }
const guardarTablas = () => { try { localStorage.setItem(CLAVE_TABLAS, JSON.stringify(TABLAS)); } catch { /* sin espacio: no se guarda */ } };
const estTabla = id => (TABLAS[id] ??= { anchos: {} }, TABLAS[id].anchos ??= {}, TABLAS[id]);
// Encabezado ordenable; tipo "n" (número) o "t" (texto). Sin tipo: solo se puede ajustar el ancho. antes: casilla de «seleccionar todos».
const enc = (tabla, col, texto, tipo, antes = "") => {
  const o = estTabla(tabla), act = tipo && o.col === col;
  const baja = act && (tipo === "n") !== !!o.inv;   // flecha hacia abajo = de mayor a menor (o de la Z a la A al revés)
  const orden = !act ? "none" : (tipo === "n") === !o.inv ? "descending" : "ascending";
  const cuerpo = tipo ? `<button type="button" class="ordbtn" data-tabla="${tabla}" data-col="${esc(col)}" data-tipo="${tipo}">${esc(texto)}<span class="flecha" aria-hidden="true">${act ? (baja ? "▼" : "▲") : "↕"}</span></button>` : esc(texto);
  return `<th data-col="${esc(col)}"${tipo ? ` aria-sort="${orden}"` : ""}>${antes ? `<span class="thsel">${antes}${cuerpo}</span>` : cuerpo}<span class="asa" aria-hidden="true" title="Arrastra para cambiar el ancho; doble clic: automático"></span></th>`;
};
const vacioOrden = v => v == null || v === "" || (typeof v === "number" && !isFinite(v));
function ordenarTabla(tabla, filas, valor) {
  const o = TABLAS[tabla];
  if (!o?.col) return filas;
  const vs = new Map(filas.map(r => [r, valor(r, o.col)]));
  return [...filas].sort((a, b) => {
    const x = vs.get(a), y = vs.get(b), vx = vacioOrden(x), vy = vacioOrden(y);
    if (vx || vy) return vx - vy;
    const c = typeof x === "number" && typeof y === "number" ? y - x : String(x).localeCompare(String(y), "es", { sensitivity: "base", numeric: true });
    return o.inv ? -c : c;
  });
}
// Anchos guardados: una hoja de estilo por tabla, por la posición actual de cada columna (las tiendas pueden cambiar)
function aplicarAnchos(tabla) {
  const t = $(tabla), o = estTabla(tabla);
  if (!t?.querySelectorAll || !document.head) return;
  let hoja = document.getElementById("anchos-" + tabla);
  if (!hoja) { hoja = document.createElement("style"); hoja.id = "anchos-" + tabla; document.head.appendChild(hoja); }
  hoja.textContent = [...t.querySelectorAll("thead th")].map((th, i) => {
    const w = o.anchos[th.dataset.col];
    return w ? `#${tabla} tr>:nth-child(${i + 1}){width:${w}px;min-width:${w}px;max-width:${w}px;white-space:normal;overflow-wrap:anywhere}` : "";
  }).join("");
}
const REPINTAR = { tabla: () => render(), tv: () => pintarVivo(), tfav: () => pintarFav(), thist: () => { hlimite = 60; pintarHistorial(); } };
document.addEventListener?.("click", e => {
  const b = e.target.closest?.("button.ordbtn"); if (!b) return;
  const o = estTabla(b.dataset.tabla), col = b.dataset.col;
  if (o.col === col) o.inv = !o.inv; else { o.col = col; o.inv = false; }
  if (b.dataset.tabla === "tabla") limite = 60;
  guardarTablas(); REPINTAR[b.dataset.tabla]?.();
  document.querySelector?.(`#${b.dataset.tabla} button.ordbtn[data-col="${CSS.escape(col)}"]`)?.focus();
});
document.addEventListener?.("pointerdown", e => {
  const asa = e.target.closest?.(".asa"); if (!asa) return;
  e.preventDefault();
  const th = asa.parentElement, tabla = th.closest("table").id, o = estTabla(tabla), x0 = e.clientX, w0 = th.getBoundingClientRect().width;
  document.body.classList.add("ajustando");
  const mover = ev => { o.anchos[th.dataset.col] = Math.max(48, Math.round(w0 + ev.clientX - x0)); aplicarAnchos(tabla); };
  const soltar = () => { document.removeEventListener("pointermove", mover); document.body.classList.remove("ajustando"); guardarTablas(); };
  document.addEventListener("pointermove", mover);
  document.addEventListener("pointerup", soltar, { once: true });
});
document.addEventListener?.("dblclick", e => {
  const asa = e.target.closest?.(".asa"); if (!asa) return;
  const th = asa.parentElement, tabla = th.closest("table").id;
  delete estTabla(tabla).anchos[th.dataset.col]; guardarTablas(); aplicarAnchos(tabla);
});

// ---------- Listas de favoritos (se guardan en este navegador) ----------
// Cada tienda de un favorito: { p, url, nom, ref, id, f, manual, cambio, src: "cat" | "auto" }.
// manual: elegido por la persona; cambio: elegido en la tabla de comparación; f.sin marca tiendas descartadas.
const CLAVE = "canasta-sv-listas-v1", CLAVE_ANTERIOR = "canasta-sv-favoritos-v1";
const limpiar = items => (Array.isArray(items) ? items : []).filter(f => f && typeof f.id === "string" && f.t && typeof f.t === "object").map(f => ({
  ...f, estado: "Precios guardados. Actualiza para consultar las tiendas.", cant: Math.max(1, Math.min(99, parseInt(f.cant) || 1)),
  // src "man" viene de una versión anterior de la página: equivale a una elección manual
  t: Object.fromEntries(Object.entries(f.t).filter(([, v]) => v && precioValido(v.p)).map(([s, v]) => [s, v.src === "man" ? { ...v, manual: true } : v]))
}));
let LISTAS = [], ACTIVA;
try {
  const d = JSON.parse(localStorage.getItem(CLAVE) || "null");
  if (d && Array.isArray(d.listas)) {
    LISTAS = d.listas.filter(l => l && typeof l.id === "string").map(l => ({ id: l.id, nombre: String(l.nombre || "Mi lista").slice(0, 40), items: limpiar(l.items) }));
    ACTIVA = LISTAS.find(l => l.id === d.activa);
  }
} catch {}
if (!LISTAS.length) {   // primera vez: los favoritos de la versión de una sola lista pasan a «Mi lista»
  let previos = [];
  try { previos = JSON.parse(localStorage.getItem(CLAVE_ANTERIOR) || "[]"); } catch {}
  LISTAS = [{ id: "l1", nombre: "Mi lista", items: limpiar(previos) }];
}
ACTIVA = ACTIVA || LISTAS[0];
let FAV = ACTIVA.items;   // favoritos de la lista que se está viendo
const todos = () => LISTAS.flatMap(l => l.items);
const guardado = f => LISTAS.some(l => l.items.includes(f));
const contar = () => { $("nf").textContent = FAV.length; };
const guardar = () => { try { localStorage.setItem(CLAVE, JSON.stringify({ activa: ACTIVA.id, listas: LISTAS })); } catch {} contar(); };
function crearLista(nombre) {
  const l = { id: "l" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), nombre: nombre.trim().slice(0, 40) || "Lista", items: [] };
  LISTAS.push(l); guardar(); return l;
}
function activar(l) { ACTIVA = l; FAV = l.items; guardar(); }

// Fechas en la hora del dispositivo (las consultas se guardan en UTC)
const hoy = () => dia(new Date().toISOString());
const fecha = f => (f ? dia(f).slice(8, 10) + "/" + dia(f).slice(5, 7) : "");
const MESES = "enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre".split(" ");
const fechaLarga = f => (f ? `${+f.slice(8, 10)} de ${MESES[+f.slice(5, 7) - 1]}` : "");
const idGrupo = it => "g:" + norm(it.n) + "|" + (it.q || "") + (it.u || "");
const idVivo = x => x.ref || (String(x.id || "").startsWith("v:") ? x.id : "v:" + x.tienda + ":" + (x.id || x.url));
const pidDe = x => String(x.pid ?? (String(x.id || "").startsWith("v:") ? "" : x.id || ""));
// Un producto elegido a mano en la tabla (cambio) puede ser otra presentación: no identifica al favorito
const favoritoVivo = (x, items = todos()) => items.find(f => f.id === idVivo(x) || Object.entries(f.t).some(([s, v]) =>
  s === x.tienda && !v.cambio && (v.ref === idVivo(x) || (v.url === x.url && !/[?&]q=/.test(x.url || "")))));
const favoritoItem = (it, items = todos()) => items.find(f => f.id === it.fid || it.t.some(e =>
  Object.values(f.t).some(v => !v.cambio && v.url && v.url === e[2] && !/[?&]q=/.test(v.url))));
function cancelar(f) { pendientes.get(f)?.abort(); pendientes.delete(f); }
// ean: código de barras del producto; al actualizar se consulta también por código para traer las equivalencias aprobadas
const favDeItem = it => ({ id: it.fid, n: it.n, m: it.m, q: it.q, u: it.u, pl: it.pl, ean: it.b?.[0], img: fotoOk(it.img) ? it.img : undefined,
  t: Object.fromEntries(it.t.map(e => [D.supers[e[0]], { p: e[1], url: e[2], nom: e[4] || it.n, id: e[7] || "", f: D.actualizado, src: "cat" }])) });
// El producto marcado en la búsqueda en vivo lo eligió la persona: queda como elección manual
const favDeVivo = x => ({ id: x.id, n: x.nombre, m: x.marca, q: x.q, u: x.u, pl: x.pl, busqueda: busquedaRV,
  ean: codigoRV && (x.porCodigo || x.porEquivalencia) ? codigoRV : undefined, img: fotoOk(x.img) ? x.img : undefined,
  t: { [x.tienda]: { p: x.precio, url: x.url, nom: x.nombre, ref: idVivo(x), id: pidDe(x), f: fechaRV || hoy(), manual: true, ...oferta(x) } } });
// El precio más barato no se indica solo con color: ✓ visible y texto para lectores de pantalla
const barato = html => `<span class="ok" aria-hidden="true">✓</span>${html}<span class="vh"> (más barato)</span>`;
// Etiqueta «Tienda $precio» de las listas compactas del celular (enlace a la tienda si hay URL)
function chip(tienda, precio, mejor, extra = "", url = "") {
  const dentro = `${mejor ? `<span class="ok" aria-hidden="true">✓</span>` : ""}${esc(tienda)} <b>${fmt(precio)}</b>${extra}${mejor ? `<span class="vh"> (más barato)</span>` : ""}`;
  return url ? `<a class="chip${mejor ? " best" : ""}" href="${esc(url)}" target="_blank" rel="noopener">${dentro}</a>` : `<span class="chip${mejor ? " best" : ""}">${dentro}</span>`;
}
// Botón que copia el enlace del producto en su tienda (junto al precio en los resultados)
const ICONO_COPIAR = `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/></svg>`;
const botonCopiar = (url, nombre, tienda) => url ? `<button type="button" class="copiar" data-url="${esc(url)}" title="Copiar enlace" aria-label="Copiar enlace de ${esc(nombre)} en ${esc(tienda)}">${ICONO_COPIAR}</button>` : "";
// Devuelve true si el clic fue en un botón de copiar. Al copiar, el ícono cambia a ✓ un momento y #copiaest lo anuncia.
function copiarEnlace(e) {
  const b = e.target.closest(".copiar");
  if (!b) return false;
  const url = b.dataset.url;
  (async () => {
    try { await navigator.clipboard.writeText(url); }
    catch { prompt("Copia este enlace del producto:", url); return; }
    b.innerHTML = `<span aria-hidden="true">✓</span>`; b.classList.add("si"); b.title = "Enlace copiado";
    $("copiaest").textContent = "Enlace copiado";
    clearTimeout(b.espera);
    b.espera = setTimeout(() => { b.innerHTML = ICONO_COPIAR; b.classList.remove("si"); b.title = "Copiar enlace"; $("copiaest").textContent = ""; }, 1500);
  })();
  return true;
}
const estrella = (attr, on) => `<button class="star" ${attr} aria-pressed="${on}" aria-label="${on ? "Guardado en una lista; cambiar listas" : "Guardar en una lista"}">${on ? "★" : "☆"}</button>`;

// Agrega o quita un producto de una lista. Cada lista guarda su propia copia (cantidad y elecciones).
function alternar(f, lista = ACTIVA) {
  const i = lista.items.findIndex(x => x.id === f.id);
  let nuevo;
  if (i >= 0) cancelar(lista.items.splice(i, 1)[0]);
  else { nuevo = { ...JSON.parse(JSON.stringify(f)), cant: 1 }; lista.items.push(nuevo); }
  guardar(); pintarFav();
  if (nuevo) completarFavorito(nuevo);
}
function mezclarCatalogo(f) {
  if (!D) return;
  for (const it of D.items) {
    const enlazado = it.fid === f.id || it.t.some(e => Object.values(f.t).some(v => !v.cambio && v.url && v.url === e[2] && !/[?&]q=/.test(v.url)));
    if (!enlazado && !equivalente(f, it)) {
      // Lo elegido a mano en la tabla solo actualiza su propio precio, sin llenar las demás tiendas
      for (const e of it.t) {
        const s = D.supers[e[0]], v = f.t[s];
        if (v?.cambio && v.url === e[2] && precioValido(e[1]) && (D.actualizado || "") > (v.f || "")) f.t[s] = { ...v, p: e[1], f: D.actualizado, promo: null, antes: null };
      }
      continue;
    }
    if (!fotoOk(f.img) && fotoOk(it.img)) f.img = it.img;   // favoritos guardados antes de las fotos
    for (const e of it.t) {
      const s = D.supers[e[0]], previo = f.t[s];
      if (f.sin?.[s] || (previo?.manual && previo.url !== e[2])) continue;
      if (precioValido(e[1]) && (!previo || (D.actualizado || "") > (previo.f || "")))
        f.t[s] = { ...previo, p: e[1], url: e[2], nom: e[4] || it.n, id: e[7] || previo?.id || "", f: D.actualizado, src: previo?.manual ? previo.src : "cat", promo: null, antes: null };
    }
  }
}
// El mismo producto de la tienda: por referencia, por ID de la tienda o por enlace (no de búsqueda)
// Mismo código de barras o equivalencia aprobada: seguros solo si la consulta fue por el código del favorito
const marcarSeguros = (f, lista, cod) => cod && cod === f.ean ? lista.map(x => x.porCodigo || x.porEquivalencia ? { ...x, seguro: true } : x) : lista;
const confiable = (f, x) => x.seguro || equivalente(f, x);
const coincideCon = (previo, x) => previo && (previo.ref === idVivo(x) || (!!previo.id && String(previo.id) === pidDe(x)) || (previo.url === x.url && !/[?&]q=/.test(x.url || "")));
function aplicarResultados(f, resultados, generado) {
  const porTienda = new Map();
  for (const x of resultados) {
    if (!precioValido(x.precio)) continue;
    const opciones = porTienda.get(x.tienda) || [];
    opciones.push(x); porTienda.set(x.tienda, opciones);
  }
  for (const [s, opciones] of porTienda) {
    const previo = f.t[s];
    const exacto = opciones.find(x => coincideCon(previo, x));
    const seguros = opciones.some(x => x.seguro) ? opciones.filter(x => x.seguro) : opciones.filter(x => equivalente(f, x));
    // Varias coincidencias en una tienda requieren revisión; una tienda descartada no se vuelve a llenar sola.
    const elegido = exacto || (!previo && !f.sin?.[s] && seguros.length === 1 ? seguros[0] : null);
    if (elegido && !previo?.cambio && !fotoOk(f.img) && fotoOk(elegido.img)) f.img = elegido.img;
    if (elegido && (!previo || (generado || hoy()) >= (previo.f || ""))) f.t[s] = { p: elegido.precio, url: elegido.url, nom: elegido.nombre,
      ref: idVivo(elegido), id: pidDe(elegido) || previo?.id || "", f: generado || hoy(), manual: previo?.manual || false, ...oferta(elegido),
      ...(exacto && previo.cambio ? { cambio: true } : {}), src: exacto ? previo.src || "auto" : "auto" };
  }
  // Opciones para elegir a mano: se guardan con el favorito (sobreviven al recargar) y las nuevas van primero
  for (const [s, opciones] of porTienda) {
    const nuevas = opciones.filter(x => confiable(f, x) || coincideBusqueda(f.n, `${x.nombre} ${x.marca || ""}`))
      .map(x => ({ k: idVivo(x), tienda: s, nombre: x.nombre, marca: x.marca || "", precio: x.precio, url: x.url, id: pidDe(x), q: x.q, u: x.u, promo: x.promo || null, antes: x.antes || null }));
    if (!nuevas.length) continue;
    const ks = new Set(nuevas.map(x => x.k));
    // Se guardan las más parecidas (misma presentación primero), no simplemente las primeras que llegaron
    f.opc = { ...f.opc, [s]: ordenarOpciones(f, [...nuevas, ...(f.opc?.[s] || []).filter(x => !ks.has(x.k))]).slice(0, MAX_OPC) };
  }
}
const MAX_OPC = 8;
// Productos del catálogo parecidos a un favorito (se calcula una vez por favorito)
const catParecidos = new Map();
function delCatalogo(f) {
  if (!D) return [];
  const k = f.id + "|" + f.n;
  if (!catParecidos.has(k)) catParecidos.set(k, D.items.filter(it => it.fid === f.id || equivalente(f, it) || coincideBusqueda(f.n, it.n + " " + (it.m || ""))).slice(0, 40));
  return catParecidos.get(k);
}
// Opciones para «Cambiar producto» en una tienda: las consultadas y las del catálogo, las equivalentes primero
function opcionesDe(f, s) {
  const out = new Map();
  for (const x of f.opc?.[s] || []) out.set(x.k, x);
  for (const it of delCatalogo(f)) for (const e of it.t) if (D.supers[e[0]] === s && precioValido(e[1])) {
    const x = { tienda: s, nombre: e[4] || it.n, marca: it.m || "", precio: e[1], url: e[2], id: e[7] || "", q: it.q, u: it.u, cat: true };
    x.k = idVivo(x);
    if (!out.has(x.k)) out.set(x.k, x);
  }
  return ordenarOpciones(f, [...out.values()]).slice(0, 15);
}
// Textos de búsqueda: el original y, como respaldo, la marca con las palabras clave del nombre
const PARASITAS = new Set("de la el los las con en y para por del al un una bolsa caja paquete pack unidades unidad ud uds g gr kg lb lbs ml l lt oz".split(" "));
const toks = t => norm(t).replace(/\d+([.,]\d+)?/g, " ").replace(/[^a-zñ ]/g, " ").split(/\s+/).filter(w => w.length > 1 && !PARASITAS.has(w));
function consultas(f) {
  const marca = norm(f.m || "").trim(), mw = marca.split(" ");
  const nom = [...new Set(toks(f.n))].filter(w => !mw.includes(w));
  const a = [marca, ...nom.slice(0, 3)].filter(Boolean).join(" ").slice(0, 60), b = nom.slice(0, 2).join(" ");
  // También el nombre completo: trae la misma presentación («24 rollos») aunque se haya buscado con menos palabras
  return [...new Set([(f.busqueda || f.n || "").trim().slice(0, 60), (f.n || "").trim().slice(0, 60), a, b])].filter(q => q.length >= 2);
}
// completo: hace todas las búsquedas aunque ya haya coincidencias, para reunir más opciones
async function completarFavorito(f, completo = false) {
  if (!f || pendientes.has(f)) return;
  mezclarCatalogo(f);
  aplicarResultados(f, marcarSeguros(f, RV, codigoRV), fechaRV);
  if (!window.API_VIVO) {
    f.estado = "Sin conexión configurada para consultar las demás tiendas.";
    guardar(); pintarFav(true); return;
  }
  const control = new AbortController();
  pendientes.set(f, control);
  f.estado = "Consultando precios en las demás tiendas…";
  guardar(); pintarFav(true);
  const timeout = setTimeout(() => control.abort(), 25000);
  const sigue = () => !control.signal.aborted && guardado(f);
  try {
    const tiendas = {}, resultados = [], vistos = new Set();
    let generado = "", error;
    // Con código de barras, primero por código (trae las equivalencias aprobadas) y luego por nombre
    for (const [tipo, q] of [...(f.ean ? [["ean", f.ean]] : []), ...consultas(f).map(q => ["q", q])]) {
      let d;
      try {
        const r = await fetch(`${window.API_VIVO}?${tipo}=${encodeURIComponent(q)}`, { signal: control.signal });
        d = await r.json();
        if (!r.ok) throw new Error(d.error || "Error " + r.status);
        if (!Array.isArray(d.resultados) || !d.tiendas) throw new Error("Respuesta inválida del buscador");
      } catch (e) {
        if (e.name === "AbortError" || !sigue()) throw e;
        error = e; continue;
      }
      if (!sigue()) return;
      generado = generado || d.generado;
      for (const [s, v] of Object.entries(d.tiendas)) if (!tiendas[s]?.ok) tiendas[s] = v;
      for (const x of tipo === "ean" ? marcarSeguros(f, d.resultados, f.ean) : d.resultados) if (!vistos.has(idVivo(x))) { vistos.add(idVivo(x)); resultados.push(x); }
      // Basta con que cada tienda que respondió tenga una coincidencia segura o el producto ya guardado
      const listas = Object.entries(tiendas).filter(([, v]) => v.ok).map(([s]) => s);
      if (!completo && listas.every(s => resultados.some(x => x.tienda === s && (coincideCon(f.t[s], x) || confiable(f, x))))) break;
    }
    if (!sigue()) return;
    if (!Object.keys(tiendas).length) throw error || new Error("Sin respuesta del buscador");
    Object.keys(tiendas).forEach(s => tiendasConocidas.add(s));
    f.tiendas = Object.keys(tiendas);
    f.consultado = generado;
    f.fallos = Object.entries(tiendas).filter(([, v]) => !v.ok).map(([s]) => s);
    aplicarResultados(f, resultados, generado);
    f.estado = "Consulta terminada. Revisa las opciones donde falte una coincidencia.";
  } catch (e) {
    if (guardado(f)) f.estado = e.name === "AbortError" ? "La consulta tardó demasiado. Puedes reintentar." : "No se pudo actualizar: " + e.message;
  } finally {
    clearTimeout(timeout);
    if (pendientes.get(f) === control) pendientes.delete(f);
    guardar(); pintarFav(true); pintarVivo(); render();
  }
}
// Procesar en serie evita disparar todas las tiendas por cada favorito a la vez.
async function actualizarItems(items) {
  if (actualizando || !items.length) return;
  actualizando = true; $("favrefresh").disabled = true;
  try {
    for (let i = 0; i < items.length; i++) if (guardado(items[i])) {
      $("favest").textContent = `Consultando las tiendas… (${i + 1} de ${items.length})`;
      await completarFavorito(items[i]);
    }
  } finally { actualizando = false; $("favest").textContent = ""; pintarFav(true); }
}
const actualizarViejos = () => { if (window.API_VIVO) actualizarItems(FAV.filter(f => dia(f.consultado) !== hoy())); };
// Al cargar datos nuevos, actualiza los precios de los favoritos (por producto o por enlace de tienda)
function refrescarFavs() {
  todos().forEach(mezclarCatalogo);
  guardar(); refrescarGrupos();
}

// ---------- Catálogo ----------
const tam = it => !it.q ? "" : it.u === "g" ? `${Math.round(it.q)} g (${(it.q / 453.592).toFixed(it.q % 454 < 3 ? 0 : 1)} lb)` : it.u === "ml" ? (it.q >= 1000 ? `${+(it.q / 1000).toFixed(2)} L` : `${it.q} ml`) : `${it.q} ud`;
// Descripciones: en un archivo aparte que se descarga la primera vez que se abre una (un catálogo anterior las trae dentro)
let DESC = null, cargandoDesc = null;
const textoDesc = e => e[6] || DESC?.[e[0] + "#" + e[7]] || "";
const cuerpoDesc = it => `<summary>Descripción</summary>` + it.t.filter(e => e[4]).map(e =>
  `<p><b>${esc(D.supers[e[0]])}:</b> ${esc(e[4])}${e[5] ? ` · Marca: ${esc(e[5])}` : ""}${textoDesc(e) ? `. ${esc(textoDesc(e))}` : ""}</p>`).join("") +
  (D.descripciones && !DESC ? `<p class="msg">${cargandoDesc ? "Cargando la descripción…" : ""}</p>` : "");
const desc = it => (it.t.some(e => e[4]) ? `<details class="desc" data-i="${it.i}">${cuerpoDesc(it)}</details>` : "");
document.addEventListener?.("toggle", e => {
  const d = e.target;
  if (!d?.matches?.("details.desc") || !d.open || DESC || !D?.descripciones) return;
  const llenar = () => document.querySelectorAll("details.desc").forEach(x => { const it = D.items[+x.dataset.i]; if (it) x.innerHTML = cuerpoDesc(it); });
  cargandoDesc ??= fetch(D.descripciones, { cache: "no-cache" }).then(r => (r.ok ? r.json() : null))
    .then(x => { DESC = x && x.actualizado === D.actualizado && x.d && typeof x.d === "object" ? x.d : {}; }).catch(() => { DESC = {}; }).finally(llenar);
  llenar();
}, true);
// Precio en el tiempo: data/historial.json (lo arma scraper/historial.mjs con cada actualización, sin consultas extra).
// Se descarga la primera vez que se abre «Precio en el tiempo». Misma clave que claveHist en scraper/historial.mjs.
let HIST = null, cargandoHist = null;
const claveHist = (ti, id, url) => {
  if (id) return `${ti}|${id}`;
  const m = String(url || "").match(/productId=(\d+)/);
  const u = m ? "id:" + m[1] : String(url || "").replace(/^https?:\/\/[^/]+/, "").split("?")[0].replace(/\/+$/, "").toLowerCase();
  return u ? `${ti}|${u}` : "";
};
// Serie de una tienda: [[fecha, precio], …] (solo los cambios)
const serieHist = (tienda, id, url) => {
  const ti = HIST?.tiendas?.indexOf(tienda) ?? -1, s = ti < 0 ? null : HIST.p[claveHist(ti, id, url)];
  const out = [];
  for (let i = 0; s && i < s.length; i += 2) out.push([HIST.fechas[s[i]], s[i + 1], s[i]]);
  return out;
};
// Línea pequeña en escalones: eje horizontal = todas las fechas del historial
function lineaHist(s) {
  const W = 120, H = 26, n = HIST.fechas.length - 1 || 1, ps = s.map(x => x[1]), lo = Math.min(...ps), hi = Math.max(...ps);
  const X = fi => (fi / n * W).toFixed(1), Y = p => (hi === lo ? H / 2 : 3 + (hi - p) / (hi - lo) * (H - 6)).toFixed(1);
  let d = `M${X(s[0][2])} ${Y(s[0][1])}`;
  for (let i = 1; i < s.length; i++) d += ` H${X(s[i][2])} V${Y(s[i][1])}`;
  return `<svg class="linea" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true"><path d="${d} H${W}"/></svg>`;
}
// Una línea por tienda: «$2.75 (17/10) → $2.60 (11/12) · bajó 5.5 %», o «sin cambios desde el 17/10»
function textoHist(tiendas) {
  if (!HIST) return `<p class="msg">${cargandoHist ? "Cargando el historial…" : ""}</p>`;
  const filas = tiendas.map(([t, id, url]) => [t, serieHist(t, id, url)]).filter(([, s]) => s.length);
  if (!filas.length) return `<p>Aún no hay historial de este producto.</p>`;
  return filas.map(([t, s]) => {
    const a = s[0], b = s.at(-1), cambio = (b[1] - a[1]) / a[1] * 100;
    const tx = s.length < 2 ? `${fmt(b[1])} sin cambios desde el ${fecha(a[0])}`
      : `${fmt(a[1])} (${fecha(a[0])}) → ${fmt(b[1])} (${fecha(b[0])}) · ${Math.abs(cambio) < 0.05 ? "igual que al inicio" : `${cambio < 0 ? "bajó" : "subió"} ${Math.abs(cambio).toFixed(1)} %`}${s.length > 2 ? ` · ${s.length - 1} cambios` : ""}`;
    return `<p class="hfila"><b>${esc(t)}:</b> ${s.length > 1 ? lineaHist(s) : ""}<span>${tx}</span></p>`;
  }).join("");
}
const tiendasItem = it => it.t.map(e => [D.supers[e[0]], e[7], e[2]]);
const tiendasFavHist = f => Object.entries(f.t).map(([s, v]) => [s, pidDe(v), v.url]);
// Los abiertos siguen abiertos aunque la tabla se vuelva a pintar (p. ej. al llegar precios)
const histAbiertos = new Set();
const hist = (tipo, clave, ts) => {
  const k = tipo + ":" + clave, open = histAbiertos.has(k);
  return `<details class="hist" data-tipo="${tipo}" data-k="${esc(String(clave))}"${open ? " open" : ""}><summary>Precio en el tiempo</summary>${open ? textoHist(ts) : ""}</details>`;
};
function llenarHist() {
  document.querySelectorAll?.("details.hist[open]").forEach(x => {
    const it = x.dataset.tipo === "item" ? D?.items[+x.dataset.k] : null, f = x.dataset.tipo === "fav" ? FAV.find(y => y.id === x.dataset.k) : null;
    const ts = it ? tiendasItem(it) : f ? tiendasFavHist(f) : [];
    x.innerHTML = `<summary>Precio en el tiempo</summary>${textoHist(ts)}`;
  });
}
document.addEventListener?.("toggle", e => {
  const d = e.target;
  if (!d?.matches?.("details.hist")) return;
  histAbiertos[d.open ? "add" : "delete"](d.dataset.tipo + ":" + d.dataset.k);
  if (!d.open) return;
  cargarHist();
  llenarHist();
}, true);
// Descarga data/historial.json una sola vez (al abrir «Precio en el tiempo» o la pestaña Historial)
function cargarHist() {
  return cargandoHist ??= fetch("data/historial.json", { cache: "no-cache" }).then(r => (r.ok ? r.json() : null))
    .then(x => { HIST = x && Array.isArray(x.fechas) && x.p ? x : { fechas: [], tiendas: [], p: {} }; })
    .catch(() => { HIST = { fechas: [], tiendas: [], p: {} }; }).finally(() => { llenarHist(); pintarHistorial(); });
}

// ---------- Pestaña Historial: cómo cambió el precio de cada producto en cada tienda ----------
// Una fila por producto y tienda del catálogo actual que tiene historial (data/historial.json). No hace consultas nuevas.
// Los productos que ya no están en el catálogo no se muestran: el historial solo guarda su clave, sin nombre.
let HFILAS = null, HSELLO = "", hlimite = 60;
const miles = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
function filasHist() {
  const sello = `${D.actualizado}|${D.items.length}|${HIST.actualizado}|${HIST.fechas.length}`;
  if (HFILAS && HSELLO === sello) return HFILAS;
  const out = [], vistas = new Set();
  for (const it of D.items) for (const e of it.t) {
    const tienda = D.supers[e[0]], ti = HIST.tiendas.indexOf(tienda);
    const k = ti < 0 ? "" : claveHist(ti, e[7], e[2]), s = k && !vistas.has(k) ? HIST.p[k] : null;
    if (!s?.length) continue;
    vistas.add(k);
    const pts = [];
    for (let i = 0; i < s.length; i += 2) pts.push([HIST.fechas[s[i]], s[i + 1], s[i]]);
    const ps = pts.map(x => x[1]), antes = ps[0], ahora = ps.at(-1);
    out.push({ it, e, tienda, s: pts, antes, ahora, pct: (ahora - antes) / antes * 100, n: pts.length - 1, min: Math.min(...ps), max: Math.max(...ps) });
  }
  HFILAS = out; HSELLO = sello;
  return out;
}
const HCOLS = { prod: r => r.it.n, tienda: r => r.tienda, antes: r => r.antes, ahora: r => r.ahora, pct: r => r.pct, n: r => r.n };
// «▲ subió 5.5 %» / «▼ bajó 3.0 %» / «igual que al inicio» (flecha y texto: no depende solo del color)
const cambioHist = r => Math.abs(r.pct) < 0.05 ? `<span class="higual">${r.n ? "igual que al inicio" : "sin cambios"}</span>`
  : `<span class="${r.pct > 0 ? "hsube" : "hbaja"}"><span aria-hidden="true">${r.pct > 0 ? "▲" : "▼"}</span> ${r.pct > 0 ? "subió" : "bajó"} ${Math.abs(r.pct).toFixed(1)} %</span>`;
const fechasHist = r => r.s.length < 2 ? "" : `<details class="hfechas"><summary>Ver fechas</summary><ol>${r.s.map(([f, p]) => `<li>${fecha(f)}: ${fmt(p)}</li>`).join("")}</ol></details>`;
function pintarHistorial() {
  if ($("tab4").getAttribute("aria-selected") !== "true") return;   // solo con la pestaña abierta (descarga el historial)
  const limpiar = msg => { $("hmsg").textContent = msg; $("hcount").textContent = $("thist").innerHTML = $("mhist").innerHTML = ""; $("hmas").hidden = true; $("hsec").hidden = true; };
  if (!D) return limpiar("Cargando el catálogo…");
  if (!HIST) { cargarHist(); return limpiar("Cargando el historial…"); }
  if (!HIST.fechas.length) return limpiar("Aún no hay historial de precios. Se arma solo con cada actualización del catálogo.");
  const todas = filasHist();
  $("hsec").hidden = false;
  const conCambio = todas.filter(r => r.n > 0).length;
  $("hmsg").textContent = `${HIST.fechas.length} lecturas, del ${fechaLarga(HIST.fechas[0])} al ${fechaLarga(HIST.fechas.at(-1))}. ${miles(conCambio)} de ${miles(todas.length)} precios cambiaron en ese tiempo.`;
  // Tiendas: las del historial que están en el catálogo; se conserva la elegida
  const ts = [...new Set(todas.map(r => r.tienda))], sel = $("htienda"), elegida = sel.value;
  const ops = `<option value="">Todas las tiendas</option>` + ts.map(t => `<option value="${esc(t)}">${esc(t)}</option>`).join("");
  if (sel.innerHTML !== ops) { sel.innerHTML = ops; sel.value = ts.includes(elegida) ? elegida : ""; }
  const q = norm($("hq").value).split(/\s+/).filter(Boolean), tienda = sel.value, ver = $("hver").value, ord = $("hord").value;
  let r = todas.filter(x => (!tienda || x.tienda === tienda) && q.every(t => x.it.s.includes(t) || norm(x.tienda).includes(t))
    && (ver === "todos" || (ver === "sube" ? x.pct >= 0.05 : ver === "baja" ? x.pct <= -0.05 : x.n > 0)));
  if (ord === "pct") r.sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct) || b.n - a.n);
  if (ord === "n") r.sort((a, b) => b.n - a.n || Math.abs(b.pct) - Math.abs(a.pct));
  if (ord === "nom") r.sort((a, b) => a.it.n.localeCompare(b.it.n, "es"));
  r = ordenarTabla("thist", r, (x, col) => HCOLS[col]?.(x));
  $("htit").textContent = ver === "sube" ? "Precios que subieron" : ver === "baja" ? "Precios que bajaron" : ver === "todos" ? "Todos los precios" : "Precios que cambiaron";
  $("hcount").textContent = r.length ? `${miles(r.length)} producto(s) por tienda${r.length > hlimite ? `; se muestran los primeros ${hlimite}` : ""}.`
    : "Ningún precio coincide. Prueba con otra palabra, otra tienda o «Todos».";
  const vis = r.slice(0, hlimite);
  const nom = x => `${esc(x.it.n)}<small>${x.it.m ? `<span class="marca">${esc(x.it.m)}</span>` : "Marca no indicada"}${tam(x.it) ? " · " + tam(x.it) : ""}</small>`;
  const precio = (x, p) => /^https?:/.test(x.e[2] || "") ? `<a href="${esc(x.e[2])}" target="_blank" rel="noopener">${fmt(p)}</a>` : fmt(p);
  const rango = x => x.min === x.max ? "—" : `${fmt(x.min)} – ${fmt(x.max)}`;
  $("thist").innerHTML = !vis.length ? "" : `<thead><tr>${enc("thist", "prod", "Producto", "t")}${enc("thist", "tienda", "Tienda", "t")}${enc("thist", "antes", "Primer precio", "n")}${enc("thist", "ahora", "Precio actual", "n")}${enc("thist", "pct", "Cambio", "n")}${enc("thist", "n", "Cambios", "n")}${enc("thist", "rango", "Más bajo – más alto")}${enc("thist", "linea", "Evolución")}</tr></thead><tbody>` +
    vis.map(x => `<tr><td><div class="pfila">${foto(x.it.img, x.it.c)}<div>${nom(x)}${fechasHist(x)}</div></div></td>` +
      `<td><span class="store">${esc(x.tienda)}</span></td>` +
      `<td>${fmt(x.antes)}<small class="f">al ${fecha(x.s[0][0])}</small></td>` +
      `<td>${precio(x, x.ahora)}<small class="f">desde el ${fecha(x.s.at(-1)[0])}</small></td>` +
      `<td>${cambioHist(x)}</td><td>${x.n}</td><td>${rango(x)}</td><td>${x.s.length > 1 ? lineaHist(x.s) : ""}</td></tr>`).join("") + "</tbody>";
  aplicarAnchos("thist");
  $("mhist").innerHTML = vis.map(x => `<article class="mitem"><div class="mfila confoto">${foto(x.it.img, x.it.c)}<span class="mnom">${nom(x)}</span>` +
    `<span class="mprecios">${chip(x.tienda, x.ahora, false)}${x.s.length > 1 ? lineaHist(x.s) : ""}</span>` +
    `<span class="mpu"><small>${fmt(x.antes)} (${fecha(x.s[0][0])}) → ${fmt(x.ahora)} (${fecha(x.s.at(-1)[0])}) · ${cambioHist(x)}${x.n > 1 ? ` · ${x.n} cambios` : ""}</small>${fechasHist(x)}</span></div></article>`).join("");
  $("hmas").hidden = r.length <= hlimite;
  if ($("guia").open) guiaColocar();   // la guía señala la tabla cuando termina de cargar
}
const dif = it => { const v = it.t.map(x => x[1]); return it.t.length > 1 ? (Math.max(...v) - Math.min(...v)) / Math.min(...v) : -1; };

// Un texto de solo cifras con dígito de control válido es un código de barras
const codigoDe = q => (/^\d{8,14}$/.test(q.trim()) ? gtin(q) : "");
function filtrar() {
  const cod = codigoDe($("q").value);
  if (cod) return D.items.filter(it => it.b?.includes(cod));
  const ts = norm($("q").value).split(/\s+/).filter(Boolean), c = $("comp").checked, o = $("ord").value;
  const r = D.items.filter(it => ts.every(t => it.s.includes(t)) && (!c || it.t.length > 1) && (!CAT || it.c === CAT) && pasaFiltros(it.s));
  if (o === "pu") r.sort((a, b) => puDe(a) - puDe(b));
  if (o === "dif") r.sort((a, b) => dif(b) - dif(a));
  if (o === "n") r.sort((a, b) => a.n.localeCompare(b.n, "es"));
  return r;
}

// Foto del producto (viene de la tienda): solo enlaces https. Sin foto, o si no carga, un recuadro del tono de su categoría.
// Mientras el catálogo publicado no traiga fotos (se agregan en la siguiente «Actualizar precios»), no se muestran recuadros vacíos.
const fotoOk = u => typeof u === "string" && /^https:\/\/[^\s"'<>]+$/.test(u) && u.length < 400;
const foto = (u, c) => fotoOk(u)
  ? `<img class="foto" src="${esc(u)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" width="48" height="48" data-c="${c || "otros"}">`
  : `<span class="foto sin" data-c="${c || "otros"}" aria-hidden="true"></span>`;
document.addEventListener?.("error", e => {
  const im = e.target;
  if (!im?.matches?.("img.foto")) return;
  const s = document.createElement("span");
  s.className = "foto sin"; s.dataset.c = im.dataset.c; s.setAttribute("aria-hidden", "true");
  im.replaceWith(s);
}, true);
let catConFotos = false;
// Etiqueta de categoría con su tono suave («Otros» no se marca)
const etqCat = c => c && c !== "otros" ? `<span class="cat" data-c="${c}">${NOMBRES_CATEGORIA[c]}</span>` : "";
function pintarCats() {
  const hay = new Set(D.items.map(it => it.c));
  const orden = Object.keys(NOMBRES_CATEGORIA).filter(c => hay.has(c));
  $("cats").innerHTML = [["", "Todo"], ...orden.map(c => [c, NOMBRES_CATEGORIA[c]])]
    .map(([c, n]) => `<button type="button" data-c="${c}" aria-pressed="${c === CAT}">${n}</button>`).join("");
  $("cats").hidden = false; $("ffiltro").hidden = false;
}
// Resultados del catálogo en el orden de la pantalla (orden por encabezado si se eligió); los usa también «Descargar Excel»
const resultadosCatalogo = () => ordenarTabla("tabla", filtrar(), (it, c) => c === "n" ? it.n : c === "pu" ? (it.pu > 0 ? it.pu : null) : c === "pp" ? ppDe(it) : it.t.find(x => D.supers[x[0]] === c.slice(2))?.[1]);
function render() {
  if (!D) return;
  const S = D.supers;
  // Orden por encabezado (si se eligió): se aplica a todo el resultado, antes de mostrar los primeros
  const r = resultadosCatalogo();
  const q = $("q").value.trim();
  // Con la búsqueda vacía se ven las mayores diferencias del catálogo
  $("cattit").textContent = q ? "En el catálogo guardado" : $("ord").value === "dif" ? "Mayores diferencias entre tiendas" : "Todo el catálogo";
  const faltan = D.resto && (q || !$("comp").checked) ? " · cargando los productos de una sola tienda…" : "";
  $("count").textContent = (r.length ? `${r.length} producto(s)` : "") + (FILTROS.length ? ` con ${FILTROS.length} filtro(s)` : "") + faltan;
  // Si ya se buscó en las tiendas y el catálogo no tiene nada, la sección vacía no se muestra
  $("seccat").hidden = !r.length && !$("secvivo").hidden;
  $("expcat").hidden = !r.length;
  const vis = r.slice(0, limite);
  visiblesSel.tabla = vis.map(x => ({ tipo: "item", x }));
  const conPiezas = vis.some(porPieza);   // la columna «Por pieza» solo aparece si algún producto trae varias piezas
  let h = `<thead><tr>${enc("tabla", "n", "Producto", "t", vis.length ? casillaTodos("tabla", vis.map(x => claveSel("item", x))) : "")}${S.map(s => enc("tabla", "s:" + s, s, "n")).join("")}${enc("tabla", "pu", "Por unidad", "n")}${conPiezas ? enc("tabla", "pp", "Por pieza", "n") : ""}${enc("tabla", "fav", "Fav.")}</tr></thead><tbody>`;
  const vacio = CAT ? `No hay productos de «${NOMBRES_CATEGORIA[CAT]}»${q ? " con esa búsqueda" : ""} en el catálogo guardado. Toca «Todo» para ver las demás categorías.`
    : `No hay resultados en el catálogo guardado.${q.length > 1 ? " Usa «Buscar en las tiendas» para consultarlo en el momento." : ""}`;
  if (!r.length) h += `<tr><td colspan="${S.length + 3 + conPiezas}">${vacio}</td></tr>`;
  for (const it of r.slice(0, limite)) {
    const min = Math.min(...it.t.map(x => x[1]));
    h += `<tr${SEL.has(claveSel("item", it)) ? ` class="elegida"` : ""}><td><div class="pfila">${casillaSel("item", it, it.n)}${catConFotos ? foto(it.img, it.c) : ""}<div>${esc(it.n)}<small>${it.m ? `<span class="marca">${esc(it.m)}</span>` : "Marca no indicada"}${tam(it) ? " · " + tam(it) : ""}${etqCat(it.c)}${it.k ? `<span class="tag">${TAG[it.k]}</span>` : ""}</small>${desc(it)}${hist("item", it.i, tiendasItem(it))}</div></div></td>` +
      S.map((_, si) => {
        const e = it.t.find(x => x[0] === si);
        if (!e) return `<td class="na">—</td>`;
        const p = fmt(e[1]), v = e[2] ? `<a href="${esc(e[2])}" target="_blank" rel="noopener">${p}</a>` : p, copia = botonCopiar(e[2], it.n, S[si]);
        return e[1] === min && it.t.length > 1 ? `<td class="best">${barato(v)}${copia}</td>` : `<td>${v}${copia}</td>`;
      }).join("") +
      `<td>${puTexto(it)}</td>` + (conPiezas ? `<td>${ppTexto(it)}</td>` : "") +
      `<td>${estrella(`data-i="${it.i}"`, !!favoritoItem(it))}</td></tr>`;
  }
  $("tabla").innerHTML = h + "</tbody>"; aplicarAnchos("tabla");
  // Celular: nombre, precios con su tienda (el más barato primero), precio por unidad y ☆
  $("mcat").innerHTML = !r.length ? `<p class="msg">${vacio}</p>` : r.slice(0, limite).map(it => {
    const min = Math.min(...it.t.map(x => x[1]));
    return `<article class="mitem"><div class="mfila${catConFotos ? " confoto" : ""}">${catConFotos ? foto(it.img, it.c) : ""}<span class="mnom">${esc(it.n)}<small>${it.m ? `<span class="marca">${esc(it.m)}</span>` : "Marca no indicada"}${tam(it) ? " · " + tam(it) : ""}${etqCat(it.c)}</small></span>` +
      `<span class="macc">${casillaSel("item", it, it.n)}${estrella(`data-i="${it.i}"`, !!favoritoItem(it))}</span>` +
      `<span class="mprecios">${[...it.t].sort((a, b) => a[1] - b[1]).map(e => chip(S[e[0]], e[1], e[1] === min && it.t.length > 1, "", e[2])).join("")}</span>` +
      (it.pu > 0 || porPieza(it) ? `<small class="mpu">${puCorto(it)}${it.pu > 0 ? ppCorto(it) : ppCorto(it).slice(3)}</small>` : "") + "</div></article>";
  }).join("");
  $("mas").hidden = r.length <= limite;
  pintarOfertas();
}

// Precio anterior con su % de descuento y oferta de una tienda: si se cumple con la cantidad pedida, muestra el subtotal; si no, cuántas faltan
function notaOferta(v, cant) {
  const pr = leerPromo(v.promo), dto = v.antes > v.p ? Math.round((1 - v.p / v.antes) * 100) : 0,
    antes = v.antes > v.p ? `<small class="antes"><s>antes ${fmt(v.antes)}</s>${dto >= 1 ? ` <b><span class="vh">descuento: </span>−${dto} %</b>` : ""}</small>` : "";
  if (!pr) return antes;
  const txt = pr.total != null ? `${pr.n} x ${fmt(pr.total)}` : pr.segundo != null ? `2.ª unidad al ${pr.segundo}% de descuento` : `${pr.n}x${pr.paga}`;
  if (!(costo(v, pr.n) < Math.round(v.p * 100) * pr.n)) return antes;
  if (cant == null) return `${antes}<small class="promo">Oferta ${txt}</small>`;
  return `${antes}<small class="promo${cant >= pr.n ? " si" : ""}">Oferta ${txt}${cant >= pr.n ? ` · aplicada: ${fmt(costo(v, cant) / 100)} por ${cant}` : ` · lleva ${pr.n} para aplicarla`}</small>`;
}

// ---------- Ofertas vigentes (slides en Buscar) ----------
// data/ofertas.json lo arma la lectura diaria (scraper/ofertas.mjs) con la oferta y el precio anterior que publica cada tienda.
// Se ve con el buscador vacío; la categoría y los filtros de texto también lo filtran.
// Cada oferta es de UNA tienda. Las que traen fecha de fin y ya terminaron no se muestran.
let OF = null, cargandoOf = null, OSELLO = "";
const OMAX = 60;   // slides dibujadas a la vez; el resto se ve eligiendo una tienda o un tipo de oferta
const hoyLocal = () => dia(new Date().toISOString());
function cargarOfertas() {
  return cargandoOf ??= fetch("data/ofertas.json", { cache: "no-cache" }).then(r => (r.ok ? r.json() : null)).then(x => {
    if (!x || !Array.isArray(x.items) || !Array.isArray(x.supers)) { OF = { items: [], supers: [], fechas: [] }; return; }
    const hoy = hoyLocal();
    x.items = x.items.filter(o => x.supers[o.t] && precioValido(o.p) && !(o.h && o.h < hoy)).map(o => {
      const d = detalleOferta({ p: o.p, promo: o.o, antes: o.a });
      return d && { ...o, tienda: x.supers[o.t], fecha: x.fechas?.[o.t] || x.actualizado, d, c: categoria(o.n), s: `${o.n} ${o.m || ""}`,
        u: /^https:\/\//.test(o.u || "") ? o.u : "", img: fotoOk(o.img) ? o.img : "" };
    }).filter(Boolean).sort((a, b) => b.d.pct - a.d.pct || a.n.localeCompare(b.n, "es"));
    OF = x;
    $("otienda").innerHTML = `<option value="">Todas las tiendas</option>` + [...new Set(x.items.map(o => o.tienda))].sort((a, b) => a.localeCompare(b, "es"))
      .map(t => `<option value="${esc(t)}">${esc(t)}</option>`).join("");
  }).catch(() => { OF = { items: [], supers: [], fechas: [] }; }).finally(() => pintarOfertas());
}
const ofertasVisibles = () => {
  const tipo = $("otipo").value, tienda = $("otienda").value;
  return (OF?.items || []).filter(o => (!tipo || o.d.tipos.includes(tipo)) && (!tienda || o.tienda === tienda) && (!CAT || o.c === CAT) && pasaFiltros(o.s));
};
function slideOferta(o, i, n) {
  const nom = o.u ? `<a class="onom" href="${esc(o.u)}" target="_blank" rel="noopener">${esc(o.n)}</a>` : `<span class="onom">${esc(o.n)}</span>`;
  const antes = o.a > o.p ? ` <small class="antes"><s>antes ${fmt(o.a)}</s></small>` : "";
  const ahorro = o.d.pct >= 1 ? ` · <b>ahorras ${Math.round(o.d.pct)} %</b>` : "";
  return `<article class="slide" role="group" aria-roledescription="slide" aria-label="Oferta ${i + 1} de ${n}">` +
    `<div class="ocab"><span class="oetq">${esc(o.d.etiqueta)}</span><span class="store">${esc(o.tienda)}</span></div>` +
    `<div class="ofila">${foto(o.img, o.c)}<div>${nom}<small>${o.m ? `<span class="marca">${esc(o.m)}</span>` : ""}${etqCat(o.c)}</small></div></div>` +
    `<p class="oprecio"><b>${fmt(o.p)}</b>${antes}</p>` +
    `<small class="otxt">${esc(o.d.texto)}${ahorro}</small>` +
    `<small class="f">al ${fecha(o.fecha)}${o.h ? ` · hasta el ${fecha(o.h)}` : ""}</small></article>`;
}
function pintarOfertas() {
  const sec = $("secofertas");
  if (!sec) return;
  const ver = !!OF?.items.length && !$("q").value.trim();
  if (!ver) { sec.hidden = true; return; }
  sec.hidden = false;
  const r = ofertasVisibles(), vis = r.slice(0, OMAX);
  const sello = vis.map(o => o.t + "|" + o.id).join(",") + "|" + r.length;
  const fechas = [...new Set(r.map(o => o.fecha))].sort();
  $("ocount").textContent = !r.length ? "" : `${r.length} oferta(s)${r.length > OMAX ? `, se muestran las ${OMAX} de mayor ahorro` : ""} · lectura del ${fecha(fechas.at(-1))}`;
  if (sello === OSELLO) return pagOfertas();
  OSELLO = sello;
  const filtrado = $("otipo").value || $("otienda").value || CAT || FILTROS.length;
  $("oslides").innerHTML = !r.length ? `<p class="msg">No hay ofertas${filtrado ? " con estos filtros. Elige «Todas las ofertas», «Todas las tiendas» o «Todo» para ver las demás." : " vigentes en la última lectura."}</p>`
    : vis.map((o, i) => slideOferta(o, i, vis.length)).join("") +
      (r.length > OMAX ? `<article class="slide omas" role="group" aria-roledescription="slide" aria-label="Más ofertas">Hay ${r.length - OMAX} oferta(s) más. Elige una tienda o un tipo de oferta para verlas.</article>` : "");
  if ($("oslides").scrollTo) $("oslides").scrollTo({ left: 0, behavior: "instant" });
  pagOfertas();
}
// «1–4 de 40» según lo que se ve en el recuadro; ‹ y › se apagan en los extremos
function pagOfertas() {
  const w = $("oslides"), n = w.querySelectorAll?.(".slide:not(.omas)").length ?? 0;
  if (!n) { $("opag").textContent = ""; $("oprev").disabled = $("onext").disabled = true; return; }
  const ancho = w.querySelector(".slide")?.getBoundingClientRect().width || 1, paso = ancho + 12;
  const desde = Math.min(n, Math.round((w.scrollLeft || 0) / paso) + 1), cuantas = Math.max(1, Math.floor(((w.clientWidth || ancho) + 12) / paso));
  $("opag").textContent = `${desde}${cuantas > 1 ? "–" + Math.min(n, desde + cuantas - 1) : ""} de ${n}`;
  $("oprev").disabled = (w.scrollLeft || 0) <= 2;
  $("onext").disabled = (w.scrollLeft || 0) + (w.clientWidth || 0) >= (w.scrollWidth || 0) - 2;
}
const moverOfertas = dir => { const w = $("oslides"); w.scrollBy?.({ left: dir * Math.max(1, w.clientWidth - 24), behavior: lento() ? "smooth" : "instant" }); };
$("oprev").onclick = () => moverOfertas(-1);
$("onext").onclick = () => moverOfertas(1);
$("oslides").onkeydown = e => { if (e.key === "ArrowRight" || e.key === "ArrowLeft") { e.preventDefault(); moverOfertas(e.key === "ArrowRight" ? 1 : -1); } };
let oTimer;
$("oslides").onscroll = () => { clearTimeout(oTimer); oTimer = setTimeout(pagOfertas, 80); };
$("otipo").onchange = $("otienda").onchange = () => pintarOfertas();

// ---------- Búsqueda en vivo ----------
// Hay resultados, pero ninguno de la categoría elegida
const sinCat = () => `Ningún resultado de «${NOMBRES_CATEGORIA[CAT]}» en esta búsqueda. Toca «Todo» para verlos todos.`;
function pintarVivo() {
  // Solo los resultados que contienen al menos 2 palabras de la búsqueda, salvo que la persona pida ver todos
  let o = $("ordv").value, visibles = RV.filter(x => verTodos || x.coincide), r = visibles.filter(x => (!CAT || x.c === CAT) && pasaFiltros(`${x.nombre} ${x.marca || ""}`)), ocultos = RV.length - RV.filter(x => x.coincide).length;
  $("ocultos").hidden = !ocultos;
  const motivo = codigoRV ? "no son el mismo producto ni uno equivalente" : "no coinciden con 2 palabras de tu búsqueda";
  $("ocultostxt").textContent = verTodos ? `Se muestran también ${ocultos} resultado(s) que ${motivo}. ` : `Se ocultaron ${ocultos} resultado(s) de otros productos (${motivo}). `;
  $("vertodos").textContent = verTodos ? "Ocultar los que no coinciden" : "Mostrar todos";
  // Con código: primero el mismo producto, luego las equivalencias aprobadas y después las de nombre y tamaño
  const rango = x => x.porCodigo ? 2 : x.porEquivalencia ? 1 : 0;
  r.sort((a, b) => rango(b) - rango(a) || (o === "pu" ? puDe(a) - puDe(b) : a.precio - b.precio));
  r = ordenarTabla("tv", r, (x, c) => c === "n" ? x.nombre : c === "tienda" ? x.tienda : c === "precio" ? x.precio : c === "pp" ? ppDe(x) : x.pu > 0 ? x.pu : null);
  const etq = x => x.porCodigo ? `<span class="tag">${TAG.ean}</span>` : x.porEquivalencia ? `<span class="tag">${TAG.manual}</span>` : codigoRV && x.coincide ? `<span class="tag">${TAG.nombre}</span>` : "";
  const min = r.length ? Math.min(...r.map(x => x.precio)) : 0, conFotos = RV.some(x => fotoOk(x.img));
  visiblesSel.tv = r.map(x => ({ tipo: "vivo", x }));
  ultimoVivo = r; $("expvivo").hidden = !r.length;
  const conPiezas = r.some(porPieza);
  $("tv").innerHTML = r.length
    ? `<thead><tr>${enc("tv", "n", "Producto", "t", casillaTodos("tv", r.map(x => claveSel("vivo", x))))}${enc("tv", "tienda", "Tienda", "t")}${enc("tv", "precio", "Precio", "n")}${enc("tv", "pu", "Por unidad", "n")}${conPiezas ? enc("tv", "pp", "Por pieza", "n") : ""}${enc("tv", "fav", "Fav.")}</tr></thead><tbody>` + r.map(x => `<tr${SEL.has(claveSel("vivo", x)) ? ` class="elegida"` : ""}>
        <td><div class="pfila">${casillaSel("vivo", x, x.nombre)}${conFotos ? foto(x.img, x.c) : ""}<div>${esc(x.nombre)}<small>${x.marca ? `<span class="marca">${esc(x.marca)}</span>` : "Marca no indicada"}${tam(x) ? " · " + tam(x) : ""}${etqCat(x.c)}${etq(x)}</small></div></div></td>
        <td><span class="store">${esc(x.tienda)}</span></td>
        <td class="${x.precio === min && r.length > 1 ? "best" : ""}">${(x.precio === min && r.length > 1 ? barato : h => h)(`<a href="${esc(x.url)}" target="_blank" rel="noopener">${fmt(x.precio)}</a>`)}${botonCopiar(x.url, x.nombre, x.tienda)}${notaOferta({ p: x.precio, ...oferta(x) })}</td>
        <td>${puTexto(x)}</td>${conPiezas ? `<td>${ppTexto(x)}</td>` : ""}
        <td>${estrella(`data-id="${esc(x.id)}"`, !!favoritoVivo(x))}</td></tr>`).join("") + "</tbody>"
    : visibles.length ? `<tbody><tr><td>${sinCat()}</td></tr></tbody>` : "";
  aplicarAnchos("tv");
  // Celular: un renglón por resultado con su tienda, precio, oferta y ☆
  $("mvivo").innerHTML = r.map(x => `<article class="mitem"><div class="mfila${conFotos ? " confoto" : ""}">${conFotos ? foto(x.img, x.c) : ""}<span class="mnom">${esc(x.nombre)}<small>${x.marca ? `<span class="marca">${esc(x.marca)}</span>` : "Marca no indicada"}${tam(x) ? " · " + tam(x) : ""}${etqCat(x.c)}${etq(x)}</small></span>` +
    `<span class="macc">${casillaSel("vivo", x, x.nombre)}${estrella(`data-id="${esc(x.id)}"`, !!favoritoVivo(x))}</span>` +
    `<span class="mprecios">${chip(x.tienda, x.precio, x.precio === min && r.length > 1, leerPromo(x.promo) ? "<i>oferta</i>" : "", x.url)}${botonCopiar(x.url, x.nombre, x.tienda)}</span>` +
    `<span class="mpu">${x.pu > 0 || porPieza(x) ? `<small>${puCorto(x)}${x.pu > 0 ? ppCorto(x) : ppCorto(x).slice(3)}</small>` : ""}${notaOferta({ p: x.precio, ...oferta(x) })}</span></div></article>`).join("") + (!r.length && visibles.length ? `<p class="msg">${sinCat()}</p>` : "");
}
// Estado de la búsqueda: el detalle va en el panel «!»; a la vista solo lo que pide hacer algo (buscando, error, sin resultados)
function estadoVivo(detalle, breve = "") {
  $("estv").textContent = detalle;
  $("estvb").textContent = breve; $("estvb").hidden = !breve;
}
const panelVivo = abrir => { $("infopanel").hidden = !abrir; $("infov").setAttribute("aria-expanded", abrir); };
async function vivo(q) {
  $("secvivo").hidden = false; render();
  if (!window.API_VIVO) { const t = "La búsqueda en vivo aún no está configurada. Mira el README, sección “Búsqueda en vivo”."; estadoVivo(t, t); return; }
  ctl?.abort(); ctl = new AbortController();
  RV = [];
  estadoVivo(`Buscando “${q}” en las tiendas…`, `Buscando “${q}” en las tiendas…`); $("tv").innerHTML = ""; $("mvivo").innerHTML = "";
  try {
    // Un código de barras se busca por código; las demás tiendas, con el nombre que encuentre
    const cod = codigoDe(q);
    const r = await fetch(`${window.API_VIVO}?${cod ? "ean" : "q"}=${encodeURIComponent(q)}`, { signal: ctl.signal });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || "Error " + r.status);
    const ref = cod && d.resultados.find(x => x.porCodigo);
    // Con código: se muestran el mismo producto (mismo código) y sus equivalentes por marca, nombre y tamaño
    RV = d.resultados.map(x => ({ ...x, pid: String(x.id ?? ""), id: idVivo(x), c: categoria(x.nombre),
      coincide: cod ? !!x.porCodigo || !!x.porEquivalencia || (!!ref && equivalente(ref, x)) : coincideBusqueda(q, `${x.nombre} ${x.marca || ""}`) }));
    verTodos = false;
    fechaRV = d.generado;
    busquedaRV = ref ? ref.nombre : q;
    codigoRV = cod;
    Object.keys(d.tiendas).forEach(s => tiendasConocidas.add(s));
    const est = Object.entries(d.tiendas).map(([t, v]) => v.ok ? `${t}: ${RV.filter(x => x.tienda === t && x.coincide).length} resultado(s)` : `${t}: no respondió`).join(" · ");
    const n = RV.filter(x => x.coincide).length;
    const hora = `Consultado ${new Date(d.generado).toLocaleTimeString("es-SV", { hour: "2-digit", minute: "2-digit" })}`.replace(/\.?$/, ".");
    if (cod && !ref) { const t = `No encontramos el código ${q} en Walmart, Despensa de Don Juan ni Maxi Despensa (las tiendas que publican códigos de barras). Busca el producto por su nombre.`; estadoVivo(`${t} ${est}. ${hora}`, t); }
    else if (cod) estadoVivo(`Código ${q}: ${ref.nombre}. ${est}. ${hora}`);
    else if (n) estadoVivo(`${est}. ${hora}`);
    else {
      estadoVivo(`Sin resultados que coincidan con “${q}”. ${est}. ${hora}`, `Sin resultados que coincidan con “${q}”. Prueba con otras palabras${RV.length ? " o abre «!» y usa «Mostrar todos»" : ""}.`);
    }
    pintarVivo();
  } catch (e) { if (e.name !== "AbortError") { const t = "No se pudo consultar: " + e.message + ". Puedes reintentar."; estadoVivo(t, t); } }
}

// ---------- Selección de varios productos (catálogo y resultados de las tiendas) ----------
// La casilla de cada producto lo agrega a la selección; la barra #selbar ofrece «Agregar a una lista» (crear una o elegir varias).
const SEL = new Map();   // clave → { tipo: "item" | "vivo", x }
const claveSel = (tipo, x) => (tipo === "item" ? "i:" + x.i : "v:" + x.id);
const casillaSel = (tipo, x, nombre) => { const k = claveSel(tipo, x);
  return `<input type="checkbox" class="sel" data-sel="${esc(k)}"${SEL.has(k) ? " checked" : ""} aria-label="Seleccionar ${esc(nombre)}">`; };
// Casilla del encabezado: selecciona o quita todos los que se ven en esa tabla
const casillaTodos = (tabla, claves) => { const n = claves.filter(k => SEL.has(k)).length;
  return `<input type="checkbox" class="sel todos" data-tabla="${tabla}"${n && n === claves.length ? " checked" : ""} aria-label="Seleccionar todos los que se ven">`; };
const visiblesSel = { tabla: [], tv: [] };   // [{ tipo, x }] de lo que se ve en cada tabla
function pintarSel() {
  const n = SEL.size;
  $("selbar").hidden = !n;
  $("selnum").textContent = `${n} producto(s) seleccionado(s)`;
}
function cambiarSel(e) {
  const c = e.target;
  if (!c?.matches?.("input.sel")) return false;
  if (c.classList.contains("todos")) {
    for (const o of visiblesSel[c.dataset.tabla] || []) { const k = claveSel(o.tipo, o.x); if (c.checked) SEL.set(k, o); else SEL.delete(k); }
  } else {
    const k = c.dataset.sel, [tipo] = k.split(":");
    const x = tipo === "i" ? D?.items[+k.slice(2)] : RV.find(r => r.id === k.slice(2));
    if (c.checked && x) SEL.set(k, { tipo: tipo === "i" ? "item" : "vivo", x }); else SEL.delete(k);
  }
  render(); pintarVivo(); pintarSel();
  return true;
}

// ---------- Grupos de variantes (pestaña Grupos) ----------
// Un grupo reúne el mismo producto en sus variantes, aunque sean de marcas o presentaciones distintas (p. ej. «Leche entera 1 L»
// de Salud, Australian y Dos Pinos), para ver cuál conviene. Se arma con los productos seleccionados en Buscar. No consulta
// tiendas: los precios del catálogo se actualizan solos con cada catálogo nuevo; los de «Buscar en las tiendas» guardan su fecha.
const CLAVE_GRUPOS = "canasta-sv-grupos-v1";
let GRUPOS = [], GACTIVO = null;
try {
  const d = JSON.parse(localStorage.getItem(CLAVE_GRUPOS) || "null");
  if (d && Array.isArray(d.grupos)) GRUPOS = d.grupos.filter(g => g && typeof g.id === "string" && Array.isArray(g.items))
    .map(g => ({ id: g.id, nombre: String(g.nombre || "Grupo").slice(0, 40), items: g.items.filter(v => v && v.k && precioValido(v.precio)) }));
  GACTIVO = GRUPOS.find(g => g.id === d?.activo) || GRUPOS[0] || null;
} catch {}
const guardarGrupos = () => { try { localStorage.setItem(CLAVE_GRUPOS, JSON.stringify({ activo: GACTIVO?.id, grupos: GRUPOS })); } catch {} $("ng").textContent = GRUPOS.length; };
// Variantes de un producto seleccionado: del catálogo, una por tienda; de las tiendas, la del resultado
function variantesDe(o) {
  if (o.tipo === "item") return o.x.t.map(e => ({ k: `c:${D.supers[e[0]]}|${e[7] || e[2]}`, tienda: D.supers[e[0]], id: e[7] || "", nombre: e[4] || o.x.n, marca: o.x.m || e[5] || "",
    q: o.x.q, u: o.x.u, precio: e[1], pu: e[3] > 0 ? e[3] : null, pl: o.x.pl || "", url: e[2] || "", img: o.x.img || "", f: D.actualizado, src: "cat" }));
  const x = o.x;
  return [{ k: "v:" + x.id, tienda: x.tienda, id: x.pid || "", nombre: x.nombre, marca: x.marca || "", q: x.q, u: x.u, precio: x.precio, pu: x.pu > 0 ? x.pu : null,
    pl: x.pl || "", url: x.url || "", img: x.img || "", f: fechaRV, src: "vivo", promo: x.promo || null }];
}
// Nombre sugerido: las palabras que tienen en común todos los seleccionados (sin marcas), o el inicio del primero
function nombreSugerido(xs) {
  const nombres = xs.map(o => o.tipo === "item" ? o.x.n : o.x.nombre), marcas = new Set(xs.map(o => norm(o.tipo === "item" ? o.x.m : o.x.marca)));
  const palabras = nombres.map(n => n.split(/\s+/));
  const comunes = palabras[0].filter(w => !marcas.has(norm(w)) && palabras.every(p => p.some(y => norm(y) === norm(w))));
  return (comunes.length ? comunes.join(" ") : palabras[0].slice(0, 3).join(" ")).slice(0, 40);
}
// Con cada catálogo nuevo, las variantes del catálogo toman el precio de ese día (por tienda e ID o enlace)
function refrescarGrupos() {
  if (!D || D.ejemplo) return;
  const por = new Map();
  for (const it of D.items) for (const e of it.t) por.set(`c:${D.supers[e[0]]}|${e[7] || e[2]}`, e);
  for (const g of GRUPOS) for (const v of g.items) {
    const e = v.src === "cat" && por.get(v.k);
    if (e && (!v.f || v.f <= D.actualizado)) Object.assign(v, { precio: e[1], pu: e[3] > 0 ? e[3] : v.pu, f: D.actualizado });
  }
  guardarGrupos();
}
let porAgrupar = null;
function abrirGrupo(xs) {
  porAgrupar = xs;
  const n = xs.reduce((a, o) => a + variantesDe(o).length, 0);
  $("dgprod").textContent = `${xs.length} producto(s) seleccionado(s)${n > xs.length ? ` (${n} precios por tienda)` : ""}. Elige un grupo o crea uno nuevo.`;
  // «Grupo nuevo» va primero y elegido: el nombre se escribe de una vez, en el mismo cuadro
  $("dgopts").innerHTML = `<label><input type="radio" name="dgr" value="" checked><span>Grupo nuevo</span></label>` +
    GRUPOS.map(g => `<label><input type="radio" name="dgr" value="${esc(g.id)}"><span>Agregar a «${esc(g.nombre)}» <small>(${g.items.length})</small></span></label>`).join("");
  $("dgnombre").value = nombreSugerido(xs);
  mostrarNombreGrupo();
  const d = $("dgrupo");
  if (d.showModal) { if (!d.open) d.showModal(); } else d.setAttribute("open", "");
  $("dgnombre").focus?.(); $("dgnombre").select?.();
}
function mostrarNombreGrupo() { $("dgnuevo").hidden = !nuevoElegido(); $("dgguardar").textContent = nuevoElegido() ? "Crear grupo" : "Agregar al grupo"; }
$("dgopts").onchange = () => { mostrarNombreGrupo(); if (nuevoElegido()) { $("dgnombre").focus?.(); $("dgnombre").select?.(); } };
$("dgnombre").onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); $("dgguardar").onclick(); } };
const nuevoElegido = () => ($("dgopts").querySelector?.("input:checked")?.value || "") === "";
$("dgcancelar").onclick = () => { porAgrupar = null; $("dgrupo").close?.(); };
$("dgrupo").onclose = () => { porAgrupar = null; };
$("dgguardar").onclick = () => {
  if (!porAgrupar) return;
  let g;
  if (nuevoElegido()) {
    const nombre = $("dgnombre").value.trim();
    if (!nombre) { $("dgnombre").focus(); return; }
    g = { id: "g" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), nombre: nombre.slice(0, 40), items: [] };
    GRUPOS.push(g);
  } else g = GRUPOS.find(x => x.id === $("dgopts").querySelector("input:checked").value);
  if (!g) return;
  const ks = new Set(g.items.map(v => v.k));
  for (const o of porAgrupar) for (const v of variantesDe(o)) if (precioValido(v.precio) && !ks.has(v.k)) { g.items.push(v); ks.add(v.k); }
  GACTIVO = g; guardarGrupos();
  porAgrupar = null; $("dgrupo").close?.();
  SEL.clear(); pintarSel(); render(); pintarVivo();
  pestana(3);
};
// Vista del grupo: lo más barato por unidad, el precio más bajo y lo más barato en cada tienda; tabla de variantes
function pintarGrupos() {
  $("ng").textContent = GRUPOS.length;
  $("gsel").innerHTML = GRUPOS.map(g => `<option value="${esc(g.id)}"${g === GACTIVO ? " selected" : ""}>${esc(g.nombre)} (${g.items.length})</option>`).join("");
  $("gsel").disabled = !GRUPOS.length;
  $("grenombrar").hidden = $("gborrar").hidden = !GRUPOS.length;
  const g = GACTIVO, vs = g ? [...g.items] : [];
  $("gres").hidden = !vs.length;
  if (!g) { $("gmsg").textContent = "Aún no tienes grupos. En Buscar, marca la casilla de las variantes de un producto (de cualquier marca), toca «Agrupar variantes» y escribe el nombre del grupo. También puedes crearlo vacío con «⋯ › Nuevo grupo»."; $("tgrupo").innerHTML = $("mgrupo").innerHTML = ""; return; }
  $("gmsg").textContent = vs.length ? `${vs.length} variante(s) en «${g.nombre}».` : `«${g.nombre}» está vacío. Agrega variantes desde Buscar.`;
  // El precio por unidad solo se compara entre variantes con la misma unidad (la más común del grupo)
  const cuenta = {}; vs.forEach(v => { if (v.pu > 0) cuenta[v.pl] = (cuenta[v.pl] || 0) + 1; });
  const pl = Object.keys(cuenta).sort((a, b) => cuenta[b] - cuenta[a])[0];
  const comparable = v => v.pu > 0 && v.pl === pl;
  // Todo el grupo en la misma unidad: por ml o g si alguna variante comparable es menor que 1 L o 1 lb
  const chica = vs.some(v => comparable(v) && esChica(v)), plv = puVisible({ pu: 1, pl }, chica)?.pl || pl;
  const pv = v => puVisible(v, comparable(v) ? chica : undefined);
  vs.sort((a, b) => (comparable(b) - comparable(a)) || (comparable(a) ? a.pu - b.pu : 0) || a.precio - b.precio);
  const minPu = Math.min(...vs.filter(comparable).map(v => v.pu)), minP = Math.min(...vs.map(v => v.precio));
  const nom = v => `${esc(v.nombre)}${v.marca ? ` <span class="marca">${esc(v.marca)}</span>` : ""}`;
  const porTienda = {};
  for (const v of vs) { const a = porTienda[v.tienda]; if (!a || (comparable(v) && (!comparable(a) || v.pu < a.pu)) || (!comparable(a) && !comparable(v) && v.precio < a.precio)) porTienda[v.tienda] = v; }
  const mpu = vs.find(v => comparable(v) && v.pu === minPu), mp = vs.find(v => v.precio === minP);
  $("gresumen").innerHTML = (mpu ? `<p class="gmejor">Más barato por ${esc(plv)}: <b>${nom(mpu)}</b> en ${esc(mpu.tienda)}, ${fpv(pv(mpu))} por ${esc(plv)} (${fmt(mpu.precio)}).</p>` : "") +
    (mp && mp !== mpu ? `<p>Precio más bajo: ${nom(mp)} en ${esc(mp.tienda)}, ${fmt(mp.precio)}.</p>` : "") +
    `<p class="msg">En cada tienda: ${Object.entries(porTienda).map(([t, v]) => `${esc(t)} ${comparable(v) ? `${fpv(pv(v))} por ${esc(plv)}` : fmt(v.precio)} (${esc(v.marca || v.nombre)})`).join(" · ")}</p>`;
  const conPiezasG = vs.some(porPieza);
  const precio = v => v.url ? `<a href="${esc(v.url)}" target="_blank" rel="noopener">${fmt(v.precio)}</a>` : fmt(v.precio);
  $("tgrupo").innerHTML = `<thead><tr><th>Variante</th><th>Tienda</th><th>Precio</th><th>Por unidad</th>${conPiezasG ? "<th>Por pieza</th>" : ""}<th>Fecha</th><th><span class="vh">Acciones</span></th></tr></thead><tbody>` +
    vs.map(v => `<tr><td><div class="pfila">${foto(v.img, categoria(v.nombre))}<div>${esc(v.nombre)}<small>${v.marca ? `<span class="marca">${esc(v.marca)}</span>` : "Marca no indicada"}${tam(v) ? " · " + tam(v) : ""}</small></div></div></td>` +
      `<td><span class="store">${esc(v.tienda)}</span></td>` +
      `<td class="${v.precio === minP && vs.length > 1 ? "best" : ""}">${v.precio === minP && vs.length > 1 ? barato(precio(v)) : precio(v)}</td>` +
      `<td class="${comparable(v) && v.pu === minPu && vs.length > 1 ? "best" : ""}">${puTexto(v, comparable(v) ? chica : undefined, comparable(v) && v.pu === minPu && vs.length > 1 ? barato : h => h)}</td>` + (conPiezasG ? `<td>${ppTexto(v)}</td>` : "") +
      `<td><small class="f">${v.f ? "al " + fecha(v.f) : ""}${v.src === "cat" ? " · catálogo" : ""}</small></td>` +
      `<td><button class="rm" data-a="gquitar" data-k="${esc(v.k)}" aria-label="Quitar ${esc(v.nombre)} de ${esc(v.tienda)} del grupo">Quitar</button></td></tr>`).join("") + "</tbody>";
  $("mgrupo").innerHTML = vs.map(v => `<article class="mitem"><div class="mfila confoto">${foto(v.img, categoria(v.nombre))}<span class="mnom">${esc(v.nombre)}<small>${v.marca ? `<span class="marca">${esc(v.marca)}</span>` : "Marca no indicada"}${tam(v) ? " · " + tam(v) : ""}</small></span>` +
    `<button class="rm" data-a="gquitar" data-k="${esc(v.k)}" aria-label="Quitar ${esc(v.nombre)} de ${esc(v.tienda)} del grupo">Quitar</button>` +
    `<span class="mprecios">${chip(v.tienda, v.precio, (comparable(v) ? v.pu === minPu : v.precio === minP) && vs.length > 1, "", v.url)}</span>` +
    `<span class="mpu">${v.pu > 0 || porPieza(v) ? `<small>${puCorto(v, comparable(v) ? chica : undefined)}${v.pu > 0 ? ppCorto(v) : ppCorto(v).slice(3)}</small>` : ""}<small class="f">${v.f ? "al " + fecha(v.f) : ""}</small></span></div></article>`).join("");
}
$("tgrupo").onclick = e => {
  const b = e.target.closest("button[data-a=gquitar]"); if (!b || !GACTIVO) return;
  GACTIVO.items = GACTIVO.items.filter(v => v.k !== b.dataset.k); guardarGrupos(); pintarGrupos();
};
$("mgrupo").onclick = e => $("tgrupo").onclick(e);
$("gsel").onchange = e => { GACTIVO = GRUPOS.find(g => g.id === e.target.value) || GACTIVO; guardarGrupos(); pintarGrupos(); };
const menuGrupo = abrir => { $("gacciones").hidden = !abrir; $("gmenu").setAttribute("aria-expanded", abrir); if (abrir) $("gacciones").querySelector("button")?.focus(); };
$("gmenu").onclick = () => menuGrupo($("gacciones").hidden);
$("gacciones").onkeydown = e => { if (e.key === "Escape") { menuGrupo(false); $("gmenu").focus(); } };
document.addEventListener?.("click", e => { if (!$("gacciones").hidden && !e.target.closest?.("#gmenu, #gacciones")) menuGrupo(false); });
$("gnuevo").onclick = () => {
  menuGrupo(false);
  const n = prompt("Nombre del grupo nuevo:");
  if (!n || !n.trim()) return;
  GACTIVO = { id: "g" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), nombre: n.trim().slice(0, 40), items: [] };
  GRUPOS.push(GACTIVO); guardarGrupos(); pintarGrupos();
};
$("grenombrar").onclick = () => { menuGrupo(false); const n = GACTIVO && prompt("Nuevo nombre del grupo:", GACTIVO.nombre); if (n && n.trim()) { GACTIVO.nombre = n.trim().slice(0, 40); guardarGrupos(); pintarGrupos(); } };
$("gborrar").onclick = () => {
  menuGrupo(false);
  if (!GACTIVO || !confirm(`¿Eliminar el grupo «${GACTIVO.nombre}»?`)) return;
  GRUPOS = GRUPOS.filter(g => g !== GACTIVO); GACTIVO = GRUPOS[0] || null; guardarGrupos(); pintarGrupos();
};
$("selagrupar").onclick = () => { if (SEL.size) abrirGrupo([...SEL.values()]); };

// ---------- Cuadro «Guardar en una lista» (se abre con la ☆) ----------
// Las casillas y las listas nuevas quedan pendientes: «Guardar» las aplica; «Cancelar» o Esc cierran sin cambiar nada.
const buscarEn = (lista, o) => o.tipo === "item" ? favoritoItem(o.x, lista.items) : favoritoVivo(o.x, lista.items);
const nuevoDe = o => o.tipo === "item" ? favDeItem(o.x) : favDeVivo(o.x);
let elegidas = new Map(), nuevas = [];   // id de lista → marcada; listas por crear { id, nombre, on }
function pintarDialogo() {
  const o = porGuardar; if (!o) return;
  // Varios seleccionados: las casillas empiezan vacías y solo agregan (lo que ya está en una lista no se repite ni se quita)
  if (o.tipo === "varios") {
    $("dlprod").textContent = `${o.xs.length} producto(s) seleccionado(s). Marca las listas donde agregarlos o crea una nueva; los que ya estén en una lista no se repiten.`;
    $("dlopts").innerHTML = LISTAS.map(l => `<label><input type="checkbox" data-l="${esc(l.id)}"${elegidas.get(l.id) ? " checked" : ""}><span>${esc(l.nombre)} <small>(${l.items.length}${o.xs.some(x => buscarEn(l, x)) ? `, ya tiene ${o.xs.filter(x => buscarEn(l, x)).length} de estos` : ""})</small></span></label>`).join("") +
      nuevas.map(n => `<label><input type="checkbox" data-l="${esc(n.id)}"${n.on ? " checked" : ""}><span>${esc(n.nombre)} <small>(nueva)</small></span></label>`).join("");
    return;
  }
  $("dlprod").textContent = o.tipo === "item" ? o.x.n : `${o.x.nombre} · ${o.x.tienda}`;
  const casilla = (id, nombre, n, on) => `<label><input type="checkbox" data-l="${esc(id)}"${on ? " checked" : ""}><span>${esc(nombre)} <small>(${n})</small></span></label>`;
  $("dlopts").innerHTML = LISTAS.map(l => casilla(l.id, l.nombre, l.items.length, elegidas.has(l.id) ? elegidas.get(l.id) : !!buscarEn(l, o))).join("") +
    nuevas.map(n => casilla(n.id, n.nombre, "nueva", n.on)).join("");
}
function abrirListas(o) {
  porGuardar = o; elegidas = new Map(); nuevas = []; pintarDialogo();
  const d = $("dlista");
  if (d.showModal) { if (!d.open) d.showModal(); } else d.setAttribute("open", "");
  $("dlopts").querySelector("input")?.focus();
}
const trasCambio = () => { pintarDialogo(); render(); pintarVivo(); };
$("dlopts").onchange = e => {
  const id = e.target.dataset.l, n = nuevas.find(x => x.id === id);
  if (n) n.on = e.target.checked; else if (LISTAS.some(l => l.id === id)) elegidas.set(id, e.target.checked);
};
$("dlnueva").onsubmit = e => {
  e.preventDefault();
  const nombre = $("dlnombre").value.trim(); if (!nombre || !porGuardar) return;
  $("dlnombre").value = "";
  nuevas.push({ id: "n" + nuevas.length, nombre: nombre.slice(0, 40), on: true });
  pintarDialogo();
};
// Agrega varios productos a una lista sin repetir; los precios de las demás tiendas se consultan después, uno a la vez
function agregarVarios(xs, lista) {
  const nuevos = [];
  for (const o of xs) if (!buscarEn(lista, o)) { const f = { ...JSON.parse(JSON.stringify(nuevoDe(o))), cant: 1 }; lista.items.push(f); nuevos.push(f); }
  return nuevos;
}
$("dlguardar").onclick = () => {
  const o = porGuardar; if (!o) return;
  if (o.tipo === "varios") {
    const destino = [...LISTAS.filter(l => elegidas.get(l.id)), ...nuevas.filter(n => n.on).map(n => crearLista(n.nombre))];
    if (!destino.length) { $("dlprod").textContent = "Marca una lista o crea una nueva para agregar los productos."; return; }
    const nuevos = destino.flatMap(l => agregarVarios(o.xs, l));
    guardar(); SEL.clear(); pintarSel(); cerrarListas(); pintarFav(); render(); pintarVivo();
    actualizarItems(nuevos);
    return;
  }
  for (const l of [...LISTAS]) {
    const ya = buscarEn(l, o);
    if (elegidas.has(l.id) && !!ya !== elegidas.get(l.id)) alternar(ya || nuevoDe(o), l);
  }
  for (const n of nuevas) if (n.on) alternar(nuevoDe(o), crearLista(n.nombre));
  cerrarListas(); render(); pintarVivo();
};
function cerrarListas() { porGuardar = null; elegidas = new Map(); nuevas = []; $("dlista").close?.(); }
$("dlcancelar").onclick = cerrarListas;
$("dlista").onclose = () => { porGuardar = null; elegidas = new Map(); nuevas = []; };

// ---------- Vista de favoritos: listas, cantidades, quitar y comparación de la compra ----------
const tiendasFav = () => [...new Set([...(D ? D.supers : []), ...tiendasConocidas, ...FAV.flatMap(f => [...Object.keys(f.t), ...(f.tiendas || [])])])];
let repintar = false;
// fondo: lo pide una consulta de precios, no la persona. Redibujar cerraría el selector de «Cambiar producto»
// que se está usando (visible en pantalla), así que se espera a que lo suelte. Agregar, quitar o cambiar siempre redibuja.
function pintarFav(fondo = false) {
  const foco = document.activeElement;
  if (fondo && foco?.matches?.("select[data-fav]") && foco.isConnected && foco.offsetParent !== null) { repintar = true; return; }
  repintar = false;
  const abiertos = new Set([...(document.querySelectorAll?.("details.opciones[open]") || [])].map(x => x.dataset.fav + "|" + x.dataset.store));
  const S = tiendasFav();
  $("lsel").innerHTML = LISTAS.map(l => `<option value="${esc(l.id)}"${l === ACTIVA ? " selected" : ""}>${esc(l.nombre)} (${l.items.length})</option>`).join("");
  const fallan = [...new Set(FAV.flatMap(f => f.fallos || []))];
  $("favmsg").textContent = (AVISO ? AVISO + " " : "") + (FAV.length ? `${FAV.length} producto(s) en «${ACTIVA.nombre}».` +
    (fallan.length ? ` No respondieron: ${fallan.join(", ")}. Usa «Actualizar precios» para reintentar.` : "") : `«${ACTIVA.nombre}» está vacía. Marca la ☆ en Buscar y elige esta lista.`);
  $("favresumen").hidden = !FAV.length;
  for (const id of ["favclear", "favres", "favrefresh", "ldescargas", "lcompartir", "lrespaldo"]) $(id).hidden = !FAV.length;
  $("favrefresh").disabled = actualizando || pendientes.size > 0;
  // En celular se ve la versión corta; el nombre completo queda para lectores de pantalla
  $("favrefresh").innerHTML = pendientes.size ? `Consultando<span class="larga"> ${pendientes.size} producto(s)</span>…` : `Actualizar<span class="larga"> precios</span>`;
  $("favrefresh").setAttribute("aria-label", pendientes.size ? `Consultando ${pendientes.size} producto(s)…` : "Actualizar precios");
  if (!FAV.length) { $("tfav").innerHTML = $("mfav").innerHTML = ""; pintarAyuda(); return; }
  // Contenido de cada producto y tienda; lo usan la tabla (computadora) y la lista compacta (celular)
  const conFotos = FAV.some(f => fotoOk(f.img));
  let filas = FAV.map(f => {
    const ps = Object.values(f.t).map(v => costo(v, f.cant)), min = Math.min(...ps), id = esc(f.id), consultando = pendientes.has(f);
    const info = `<small>${f.m ? `<span class="marca">${esc(f.m)}</span>` : "Marca no indicada"}${tam(f) ? " · " + tam(f) : ""}</small>${Object.keys(f.t).length ? hist("fav", f.id, tiendasFavHist(f)) : ""}`, nombre = esc(f.n) + info;
    const img = conFotos ? foto(f.img, categoria(f.n)) : "";
    const acciones = `<small class="consulta">${esc(consultando ? "Consultando las tiendas…" : f.estado || "Precios guardados. Actualiza para consultar las tiendas.")}</small><span class="filafav"><span class="stp"><button data-a="menos" data-id="${id}" aria-label="Menos">−</button><input class="qty" type="number" min="1" max="99" value="${f.cant}" data-id="${id}" aria-label="Cantidad de ${esc(f.n)}"><button data-a="mas" data-id="${id}" aria-label="Más">+</button></span>` +
      `<button class="rm" data-a="rm" data-id="${id}">Quitar</button></span><button class="retry" data-a="refresh" data-id="${id}" ${consultando ? "disabled" : ""}>Consultar tiendas</button>`;
    const celdas = S.map(s => {
      const v = f.t[s], opciones = opcionesDe(f, s);
      const actual = x => v && (v.ref === x.k || (v.url && v.url === x.url));
      const lista = opciones.length ? `<label>Producto en ${esc(s)}<select data-fav="${id}" data-store="${esc(s)}" aria-label="Producto equivalente en ${esc(s)}"><option value="">Selecciona marca y presentación</option>${opciones.map(x => `<option value="${esc(x.k)}">${esc(x.nombre)} · ${fmt(x.precio)}${actual(x) ? " (actual)" : x.cat ? " · catálogo" : ""}</option>`).join("")}${v ? `<option value="ninguno">No está en esta tienda</option>` : ""}</select></label><small>Se usará esta presentación para calcular tu compra.</small>`
        : `<small>Aún no hay opciones de ${esc(s)} para este producto.</small>${v ? `<button class="retry" data-a="ninguno" data-id="${id}" data-store="${esc(s)}">No está en esta tienda</button>` : ""}`;
      const selector = `<details class="opciones" data-fav="${id}" data-store="${esc(s)}"${abiertos.has(f.id + "|" + s) ? " open" : ""}><summary>${v ? "Cambiar producto" : opciones.length ? `Elegir coincidencia (${opciones.length})` : "Buscar coincidencia"}</summary>${lista}` +
        `<button class="retry" data-a="opciones" data-id="${id}" ${consultando ? "disabled" : ""}>${consultando ? "Buscando opciones…" : "Buscar más opciones"}</button></details>`;
      if (!v) return { s, cls: "na", html: `<span>${consultando ? "Consultando…" : f.fallos?.includes(s) ? "Tienda sin respuesta" : f.sin?.[s] ? "Descartado por ti" : "Sin coincidencia"}</span>`, sel: selector };
      const p = v.url ? `<a href="${esc(v.url)}" target="_blank" rel="noopener">${fmt(v.p)}</a>` : fmt(v.p), mejor = costo(v, f.cant) === min && ps.length > 1;
      return { s, v, mejor, cls: mejor ? "best" : "", html: `${mejor ? barato(p) : p}${notaOferta(v, f.cant)}<small class="product-source">${esc(v.nom || f.n)}</small>${v.f ? `<small class="f">al ${fecha(v.f)}${v.manual ? " · Elegido por ti" : ""}</small>` : ""}`, sel: selector };
    });
    return { f, id, nombre, info, acciones, celdas, img };
  });
  filas = ordenarTabla("tfav", filas, (r, c) => c === "n" ? r.f.n : r.f.t[c.slice(2)] ? costo(r.f.t[c.slice(2)], r.f.cant) : null);
  $("tfav").innerHTML = `<thead><tr>${enc("tfav", "n", "Producto y cantidad", "t")}${S.map(s => enc("tfav", "s:" + s, s, "n")).join("")}</tr></thead><tbody>` +
    filas.map(r => `<tr><td><div class="pfila">${r.img}<div>${r.nombre}${r.acciones}</div></div></td>${r.celdas.map(c => `<td class="${c.cls}">${c.html}${c.sel}</td>`).join("")}</tr>`).join("") + "</tbody>";
  aplicarAnchos("tfav");
  // Celular: nombre, cantidad y precios con su tienda (de más barato a más caro); al tocar se abre el detalle, uno a la vez
  if (!filas.some(r => r.f.id === abierto)) abierto = null;
  $("mfav").innerHTML = filas.map(r => {
    const con = r.celdas.filter(c => c.v).sort((a, b) => costo(a.v, r.f.cant) - costo(b.v, r.f.cant)), sin = r.celdas.length - con.length, open = r.f.id === abierto;
    return `<article class="mitem${open ? " abierto" : ""}"><button class="mcab${conFotos ? " confoto" : ""}" data-a="abrir" data-id="${r.id}" aria-expanded="${open}">` +
      `${r.img}<span class="mnom">${esc(r.f.n)}</span><span class="mcant">× ${r.f.cant}</span><span class="mprecios">` +
      con.map(c => chip(c.s, c.v.p, c.mejor, leerPromo(c.v.promo) ? "<i>oferta</i>" : "")).join("") +
      (sin ? `<span class="chip na">${sin} sin precio</span>` : "") + `</span></button>` +
      (open ? `<div class="mdet"><div class="mprod">${r.info}${r.acciones}</div>${r.celdas.map(c => `<div class="mtienda ${c.cls}"><b class="mts">${esc(c.s)}</b><div>${c.html}</div><div class="msel">${c.sel}</div></div>`).join("")}</div>` : "") + "</article>";
  }).join("");
  const { res, mix, por, sinPrecio } = resumir(FAV, S);
  const ok = res.filter(r => !r.faltan), min = ok.length ? Math.min(...ok.map(r => r.total)) : null;
  // Semáforo: verde hasta 2 % sobre la más barata, amarillo hasta 10 %, rojo si es más cara o está incompleta
  const nivel = r => {
    if (r.faltan) return ["r", `Faltan ${r.faltan}: total parcial`];
    const p = (r.total - min) / min * 100;
    return p < 0.005 ? ["v", "La compra completa más barata"] : [p <= 2 ? "v" : p <= 10 ? "a" : "r", `+${fmt(r.total - min)} (${p.toFixed(1)} %) vs. la más barata`];
  };
  $("favtot").innerHTML = res.map(r => { const [n, t] = nivel(r); return `<div class="tot ${n}"><span class="dot"></span><span class="tn">${esc(r.s)}</span><b>${r.faltan === FAV.length ? "—" : fmt(r.total)}</b>` +
    `<span class="tl">${FAV.length - r.faltan} de ${FAV.length} productos</span><span class="tl${r.faltan ? " warn" : ""}">${t}</span></div>`; }).join("");
  const gan = ok.find(r => r.total === min);
  // Resumen arriba de la tabla: lo que la persona viene a saber, sin bajar hasta los totales
  $("favresumen").innerHTML = (gan ? `Compra completa más barata: <b>${esc(gan.s)} ${fmt(min)}</b>` : "Ninguna tienda tiene todos los productos") +
    ` · Combinando tiendas: <b>${fmt(mix)}</b>${sinPrecio ? " (parcial)" : ""} · <a href="#favres">Ver detalle</a>`;
  $("favmix").textContent = `Comprando cada producto donde es más barato: ${fmt(mix)} (${Object.entries(por).map(([s, n]) => `${n} unidad(es) en ${s}`).join(", ")})` +
    (sinPrecio ? `. Total parcial: ${sinPrecio} producto(s) sin precio.` : "") +
    (gan && mix < min - 0.004 ? `. Ahorras ${fmt(min - mix)} frente a comprar todo en ${gan.s}.` : ".");
  pintarAyuda();
}
function descartar(f, s) { f.sin = { ...f.sin, [s]: true }; delete f.t[s]; }

// ---------- Descargar la lista: PDF (impresión del navegador) o Excel ----------
const archivo = () => (norm(ACTIVA.nombre).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "lista") + "-" + hoy();
const nota = () => `Canasta SV · ${new Date().toLocaleDateString("es-SV", { day: "numeric", month: "long", year: "numeric" })} · Precios en USD de las tiendas en línea; pueden variar en sala. Una tienda sin precio no cuenta como $0.`;
function descargar(nombre, datos, tipo) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([datos], { type: tipo })); a.download = nombre;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
$("favxlsx").onclick = () => descargar(archivo() + ".xlsx", Exportar.xlsx(ACTIVA.nombre, nota(), Exportar.tablaLista(FAV, tiendasFav(), tam)),
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
// Resultados de la búsqueda: todos los que pasan la búsqueda y los filtros (no solo los que se ven), en el mismo orden
const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const nombreBusqueda = q => (norm(q).replace(/[^a-z0-9ñ]+/g, "-").replace(/^-|-$/g, "") || "todo").slice(0, 40);
const filtrosTexto = () => [CAT ? `Categoría: ${NOMBRES_CATEGORIA[CAT]}` : "", ...FILTROS.map(f => `${f.no ? "no contiene" : "contiene"} «${f.txt}»`)].filter(Boolean).join(" · ");
$("expcat").onclick = () => {
  if (!D) return;
  const q = $("q").value.trim(), r = resultadosCatalogo();
  const nota = `Canasta SV · catálogo del ${fechaLarga(D.actualizado)} · ${q ? `búsqueda «${q}»` : "sin búsqueda"}${filtrosTexto() ? " · " + filtrosTexto() : ""}${$("comp").checked ? " · solo en 2 o más tiendas" : ""} · ${r.length} producto(s). Precios en USD de las tiendas en línea.`;
  descargar(`resultados-catalogo-${nombreBusqueda(q)}-${hoy()}.xlsx`, Exportar.xlsx("Resultados del catálogo", nota, Exportar.tablaCatalogo(r, D.supers, tam, it => NOMBRES_CATEGORIA[it.c] || "")), XLSX);
};
$("expvivo").onclick = () => {
  const r = ultimoVivo;
  const nota = `Canasta SV · consultado en las tiendas ${fechaRV ? new Date(fechaRV).toLocaleString("es-SV", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }) : ""} · búsqueda «${busquedaRV}»${filtrosTexto() ? " · " + filtrosTexto() : ""} · ${r.length} resultado(s). Precios en USD; pueden variar en sala.`;
  descargar(`resultados-tiendas-${nombreBusqueda(busquedaRV)}-${hoy()}.xlsx`, Exportar.xlsx("Resultados de las tiendas", nota, Exportar.tablaVivo(r, tam, x => NOMBRES_CATEGORIA[x.c] || "")), XLSX);
};
// ---------- Respaldar o compartir una lista ----------
// Respaldo: archivo .json con la lista (sin las opciones consultadas, que se vuelven a pedir). Enlace: la misma lista
// comprimida en la dirección (#lista=…); quien lo abre decide si la agrega a sus listas. Nada pasa por un servidor.
const FORMATO_LISTA = "canasta-sv-lista";
const paraCompartir = l => ({ formato: FORMATO_LISTA, version: 1, nombre: l.nombre,
  items: l.items.map(f => { const { opc, estado, fallos, ...resto } = f; return JSON.parse(JSON.stringify(resto)); }) });
const b64url = bytes => { let s = ""; for (const b of bytes) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
const deB64url = t => Uint8Array.from(atob(t.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
const flujo = async (bytes, Clase) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new Clase("deflate-raw"))).arrayBuffer());
// «z.» = comprimido (deflate-raw); «j.» = sin comprimir, para navegadores sin CompressionStream
async function codificarLista(l) {
  const bytes = new TextEncoder().encode(JSON.stringify(paraCompartir(l)));
  return typeof CompressionStream === "function" ? "z." + b64url(await flujo(bytes, CompressionStream)) : "j." + b64url(bytes);
}
async function decodificarLista(t) {
  const [tipo, datos] = [t.slice(0, 2), t.slice(2)];
  const bytes = tipo === "z." ? await flujo(deB64url(datos), DecompressionStream) : deB64url(datos);
  return JSON.parse(new TextDecoder().decode(bytes));
}
// Agrega una lista recibida como lista nueva (si el nombre ya existe, «Nombre (2)»); no consulta tiendas hasta que se abra
function importarLista(d) {
  if (!d || d.formato !== FORMATO_LISTA || !Array.isArray(d.items)) throw new Error("El archivo no es una lista de Canasta SV");
  const items = limpiar(d.items).slice(0, 200);
  if (!items.length) throw new Error("La lista no tiene productos");
  const base = String(d.nombre || "Lista compartida").trim().slice(0, 34) || "Lista compartida";
  let nombre = base;
  for (let i = 2; LISTAS.some(l => l.nombre === nombre); i++) nombre = `${base} (${i})`;
  const l = crearLista(nombre);
  l.items.push(...items.map(f => ({ ...f, consultado: f.consultado || "" })));
  activar(l);
  return l;
}
// Aviso de respaldo o enlace: se muestra al inicio de #favmsg hasta que se cambie de lista o se abra el menú
let AVISO = "";
const avisoLista = t => { AVISO = t; pintarFav(); };
$("lrespaldo").onclick = () => descargar(archivo() + ".canasta.json", JSON.stringify(paraCompartir(ACTIVA), null, 1), "application/json");
$("labrir").onclick = () => $("larchivo").click();
$("larchivo").onchange = async e => {
  const a = e.target.files?.[0]; e.target.value = "";
  if (!a) return;
  try {
    if (a.size > 2e6) throw new Error("El archivo es demasiado grande");
    const l = importarLista(JSON.parse(await a.text()));
    pintarFav(); render(); pintarVivo();
    avisoLista(`Se agregó «${l.nombre}» con ${l.items.length} producto(s). Usa «Actualizar precios» para consultar las tiendas.`);
  } catch (err) { avisoLista(`No se pudo abrir el respaldo: ${err.message}.`); }
};
$("lcompartir").onclick = async () => {
  const url = location.href.split("#")[0] + "#lista=" + await codificarLista(ACTIVA);
  const texto = `Lista «${ACTIVA.nombre}» de Canasta SV (${ACTIVA.items.length} productos)`;
  try {
    if (navigator.share) { await navigator.share({ title: texto, url }); return; }
    await navigator.clipboard.writeText(url);
    avisoLista(`Enlace de «${ACTIVA.nombre}» copiado. Quien lo abra podrá agregar la lista a las suyas.`);
  } catch (err) {
    if (err?.name !== "AbortError") prompt("Copia este enlace para compartir la lista:", url);
  }
};
// Al abrir un enlace con #lista=…, se pregunta antes de agregarla y luego se quita de la dirección
async function abrirEnlaceLista() {
  const m = String(globalThis.location?.hash || "").match(/^#lista=([^&]+)/);
  if (!m) return;
  history.replaceState?.(null, "", location.pathname + location.search);
  try {
    const d = await decodificarLista(m[1]);
    if (!confirm(`¿Agregar la lista «${d?.nombre || "Lista compartida"}» (${d?.items?.length || 0} producto(s)) a tus listas?`)) return;
    const l = importarLista(d);
    pestana(2); pintarFav(); render(); pintarVivo();
    avisoLista(`Se agregó «${l.nombre}» con ${l.items.length} producto(s).`);
  } catch (err) { pestana(2); avisoLista(`No se pudo abrir la lista compartida: ${err.message}.`); }
}
$("favpdf").onclick = () => {
  const t = Exportar.tablaLista(FAV, tiendasFav(), tam);
  const celda = (v, i) => typeof v === "number" && i !== 3 ? fmt(v) : esc(String(v));
  const filas = (lista, etq) => lista.map(f => `<tr>${f.map((v, i) => `<${etq}>${celda(v, i)}</${etq}>`).join("")}</tr>`).join("");
  $("imprimir").innerHTML = `<h1>${esc(ACTIVA.nombre)}</h1><p>${esc(nota())}</p><table><thead>${filas([t.cabecera], "th")}</thead><tbody>${filas(t.filas, "td")}</tbody><tfoot>${filas(t.pie, "td")}</tfoot></table>`;
  // El título de la página es el nombre que el navegador propone para el PDF
  const titulo = document.title;
  document.title = archivo();
  window.addEventListener("afterprint", () => { document.title = titulo; }, { once: true });
  window.print();
};

// ---------- Pregunta al pie: compartir las comparaciones que cambiaste en la tabla ----------
// Solo entran grupos con al menos un producto elegido en la tabla; junto a él van los del catálogo o elegidos por ti.
// Un enlace de búsqueda no identifica un producto.
function equivalenciasLocal() {
  const out = new Map();
  for (const f of todos()) {
    const es = Object.entries(f.t).filter(([, v]) => (v.manual || v.src === "cat") && (v.id || (v.url && !/[?&]q=/.test(v.url))));
    if (es.length < 2 || !es.some(([, v]) => v.cambio)) continue;
    const g = es.map(([s, v]) => ({ tienda: s, id: v.id ? String(v.id) : "", url: v.url || "", nombre: v.nom || "" }));
    out.set(claveGrupo(g), g);
  }
  return [...out.values()];
}
const claveGrupo = g => g.map(x => x.tienda + "#" + (x.id || x.url)).sort().join("|");
const ENVK = "canasta-sv-aportes-v1";
let ENV = {}, graciasHasta = 0;
try { ENV = JSON.parse(localStorage.getItem(ENVK) || "{}"); } catch {}
if (!ENV || typeof ENV !== "object" || Array.isArray(ENV)) ENV = {};
const guardarEnv = () => { try { localStorage.setItem(ENVK, JSON.stringify(ENV)); } catch {} };
// Equivalencias ya aprobadas (el mismo archivo que usa el catálogo): no se pregunta por ellas y de un grupo se envía solo lo nuevo.
// Si no se pueden leer, se pregunta por todo, como antes.
let APROBADAS = [], DESCARTADAS = [];
fetch("scraper/equivalencias.json", { cache: "no-cache" }).then(r => (r.ok ? r.json() : [])).then(d => { APROBADAS = Array.isArray(d) ? d : []; pintarAyuda(); }).catch(() => {});
// Comparaciones que borraste de una issue al aplicarla: tampoco se vuelve a preguntar por ellas
fetch("scraper/descartadas.json", { cache: "no-cache" }).then(r => (r.ok ? r.json() : [])).then(d => { DESCARTADAS = Array.isArray(d) ? d : []; pintarAyuda(); }).catch(() => {});
const aportesPendientes = () => {
  const out = new Map();
  // Lo ya aprobado o descartado no se pregunta; tampoco lo que este navegador ya envió o rechazó (con o sin reducir)
  for (const g of equivalenciasLocal()) { const n = reducirAporte(g, [...APROBADAS, ...DESCARTADAS]); if (n && !ENV[claveGrupo(n)] && !ENV[claveGrupo(g)]) out.set(claveGrupo(n), n); }
  return [...out.values()];   // ENV[clave] = "enviado" | "no"
};
function pintarAyuda() {
  const p = window.API_VIVO ? aportesPendientes() : [];
  $("ayuda").hidden = !p.length && Date.now() > graciasHasta;
  if (!p.length) return;
  if ($("ayudadet").hidden) $("ayudamsg").textContent = `Cambiaste ${p.length} comparación(es) en la tabla de precios. Si las compartes, mejoran la base para todos.`;
  $("ayudalista").innerHTML = p.map(g => `<li><b>${esc(g[0].nombre)}</b> — ${g.map(x => esc(x.tienda)).join(" ↔ ")}</li>`).join("");
}
const cerrarAyuda = () => { $("ayudadet").hidden = true; $("ayudasn").hidden = false; };
$("ayudasi").onclick = () => { $("ayudadet").hidden = false; $("ayudasn").hidden = true; $("aest").textContent = ""; $("ayudamsg").textContent = "Esto es lo que se enviaría:"; };
$("ayudano").onclick = () => { for (const g of aportesPendientes()) ENV[claveGrupo(g)] = "no"; guardarEnv(); pintarAyuda(); };
$("acancel").onclick = () => { cerrarAyuda(); pintarAyuda(); };
$("aenviar").onclick = async () => {
  const p = aportesPendientes(); $("aest").textContent = "Enviando…";
  try {
    const r = await fetch(window.API_VIVO, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ grupos: p }) });
    const j = await r.json(); if (!r.ok) throw new Error(j.error || "Error " + r.status);
    p.forEach(g => { ENV[claveGrupo(g)] = "enviado"; }); guardarEnv();
    cerrarAyuda(); graciasHasta = Date.now() + 8000; $("ayudamsg").textContent = "¡Gracias! Tu aporte se envió" + (j.numero ? ` (#${j.numero})` : "") + " y será revisado.";
    setTimeout(pintarAyuda, 8100);
  } catch (e) { $("aest").textContent = "No se pudo enviar: " + e.message + ". Puedes intentarlo más tarde."; }
};

// ---------- Pestañas y eventos ----------
function pestana(n) {
  for (const i of [1, 2, 3, 4]) { $("p" + i).hidden = i !== n; $("tab" + i).setAttribute("aria-selected", i === n); $("tab" + i).tabIndex = i === n ? 0 : -1; }
  if (n === 1) { render(); pintarVivo(); }
  // Al abrir Mi lista se consultan los productos que no se actualizaron hoy
  if (n === 2) { pintarFav(); actualizarViejos(); }
  if (n === 3) pintarGrupos();
  if (n === 4) { hlimite = 60; pintarHistorial(); }
}
$("tab1").onclick = () => pestana(1);
$("tab2").onclick = () => pestana(2);
$("tab3").onclick = () => pestana(3);
$("tab4").onclick = () => pestana(4);
document.querySelector(".tabs").onkeydown = e => {
  if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
  e.preventDefault();
  const actual = [1, 2, 3, 4].find(i => $("tab" + i).getAttribute("aria-selected") === "true");
  const siguiente = e.key === "Home" ? 1 : e.key === "End" ? 4 : e.key === "ArrowRight" ? actual % 4 + 1 : (actual + 2) % 4 + 1;
  pestana(siguiente); $("tab" + siguiente).focus();
};
$("q").oninput = $("comp").onchange = () => { limite = 60; render(); };
// Elegir un orden en la lista deja sin efecto el orden por encabezado
$("ord").onchange = () => { if (TABLAS.tabla?.col) { delete TABLAS.tabla.col; guardarTablas(); } limite = 60; render(); };
// Categorías: una a la vez; filtra el catálogo y los resultados de las tiendas
$("cats").onclick = e => {
  const b = e.target.closest("button[data-c]"); if (!b) return;
  CAT = b.dataset.c; limite = 60;
  $("cats").querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", x === b));
  render(); pintarVivo();
};
$("mas").onclick = () => { limite += 60; render(); };
// Historial: filtrar por texto y tienda, qué precios ver y orden. Elegir un orden en la lista deja sin efecto el del encabezado.
$("hq").oninput = $("htienda").onchange = $("hver").onchange = () => { hlimite = 60; pintarHistorial(); };
$("hord").onchange = () => { if (TABLAS.thist?.col) { delete TABLAS.thist.col; guardarTablas(); } hlimite = 60; pintarHistorial(); };
$("hmas").onclick = () => { hlimite += 60; pintarHistorial(); };
// Filtros: «Agregar filtro» suma uno; cada etiqueta lo quita; «Quitar filtros» los quita todos
function pintarFiltros() {
  $("fchips").innerHTML = FILTROS.map((f, i) => `<button type="button" class="fchip${f.no ? " no" : ""}" data-f="${i}" aria-label="Quitar filtro: ${f.no ? "no contiene" : "contiene"} ${esc(f.txt)}">${f.no ? "No contiene" : "Contiene"} «${esc(f.txt)}» <span aria-hidden="true">✕</span></button>`).join("") +
    (FILTROS.length > 1 ? `<button type="button" class="fchip todos" data-f="todos">Quitar filtros</button>` : "");
}
const aplicarFiltros = () => { limite = 60; pintarFiltros(); render(); pintarVivo(); };
$("ffiltro").onsubmit = e => {
  e.preventDefault();
  const txt = $("ftexto").value.trim().slice(0, 40), t = normFiltro(txt).trim(), no = $("ftipo").value === "no";
  if (!t) { $("ftexto").focus?.(); return; }
  if (!FILTROS.some(f => f.t === t && f.no === no)) FILTROS.push({ no, t, txt });
  $("ftexto").value = "";
  aplicarFiltros();
};
$("fchips").onclick = e => {
  const b = e.target.closest("button[data-f]"); if (!b) return;
  if (b.dataset.f === "todos") FILTROS = []; else FILTROS.splice(+b.dataset.f, 1);
  aplicarFiltros(); $("ftexto").focus?.();
};
$("tabla").onclick = e => {
  if (copiarEnlace(e)) return;
  const b = e.target.closest(".star");
  if (b) abrirListas({ tipo: "item", x: D.items[+b.dataset.i] });
};
$("mcat").onclick = e => $("tabla").onclick(e);
for (const id of ["tabla", "mcat", "tv", "mvivo"]) $(id).onchange = cambiarSel;
$("selagregar").onclick = () => { if (SEL.size) abrirListas({ tipo: "varios", xs: [...SEL.values()] }); };
$("selquitar").onclick = () => { SEL.clear(); pintarSel(); render(); pintarVivo(); };
// ---------- Código de barras: escanear con la cámara (BarcodeDetector, sin librerías) o escribirlo ----------
let scanStream = null, scanTimer = null;
function pararEscaner() {
  clearTimeout(scanTimer); scanStream?.getTracks().forEach(t => t.stop()); scanStream = null;
  if ($("scanvideo").srcObject) $("scanvideo").srcObject = null;
}
function cerrarEscaner() { pararEscaner(); if ($("dscan").open) $("dscan").close(); }
const sinCamara = txt => { pararEscaner(); $("scancaja").hidden = true; $("scanest").textContent = txt; $("scancod").focus(); };
async function abrirEscaner() {
  $("scancod").value = ""; $("scancaja").hidden = false;
  $("dscan").showModal();
  if (!("BarcodeDetector" in window) || !navigator.mediaDevices?.getUserMedia)
    return sinCamara("Este navegador no puede leer códigos con la cámara. Escribe los números que aparecen debajo de las barras.");
  try {
    const formatos = (await BarcodeDetector.getSupportedFormats()).filter(f => ["ean_13", "ean_8", "upc_a"].includes(f));
    if (!formatos.length) return sinCamara("Este navegador no lee códigos de productos. Escribe los números que aparecen debajo de las barras.");
    const lector = new BarcodeDetector({ formats: formatos });
    $("scanest").textContent = "Abriendo la cámara…";
    scanStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
    if (!$("dscan").open) return pararEscaner();
    const v = $("scanvideo"); v.srcObject = scanStream; await v.play();
    $("scanest").textContent = "Apunta la cámara al código de barras del producto.";
    const leer = async () => {
      if (!scanStream) return;
      try {
        const c = (await lector.detect(v)).map(x => x.rawValue.replace(/\D/g, "")).find(x => gtin(x));
        if (c) { cerrarEscaner(); buscarCodigo(c); return; }
      } catch {}
      scanTimer = setTimeout(leer, 250);
    };
    leer();
  } catch (e) {
    sinCamara(e.name === "NotAllowedError" ? "No hay permiso para usar la cámara. Puedes escribir el código." : "No se pudo abrir la cámara. Puedes escribir el código.");
  }
}
// Muestra el producto del catálogo con ese código y lo busca por código en las tiendas
function buscarCodigo(c) {
  if ($("p1").hidden) pestana(1);
  $("q").value = c; limite = 60; render(); vivo(c);
}
$("escanear").onclick = abrirEscaner;
$("dscan").onclose = pararEscaner;
$("scancerrar").onclick = cerrarEscaner;
$("scanform").onsubmit = e => {
  e.preventDefault();
  const c = $("scancod").value.replace(/\D/g, "");
  if (!gtin(c)) { $("scanest").textContent = "Ese código no es válido: revisa los números (8, 12, 13 o 14 cifras)."; $("scancod").focus(); return; }
  cerrarEscaner(); buscarCodigo(c);
};

// Enter o «Buscar en las tiendas»: consulta cada tienda con lo que se escribió
$("fbuscar").onsubmit = e => { e.preventDefault(); const q = $("q").value.trim(); if (q.length >= 2) vivo(q); else $("q").focus(); };
$("ordv").onchange = () => { if (TABLAS.tv?.col) { delete TABLAS.tv.col; guardarTablas(); } pintarVivo(); };
$("mvivo").onclick = e => $("tv").onclick(e);
$("vertodos").onclick = () => { verTodos = !verTodos; pintarVivo(); };
$("infov").onclick = () => panelVivo($("infopanel").hidden);
$("tv").onclick = e => {
  if (copiarEnlace(e)) return;
  const b = e.target.closest(".star"), x = b && RV.find(r => r.id === b.dataset.id);
  if (x) abrirListas({ tipo: "vivo", x });
};
$("tfav").onclick = e => {
  const b = e.target.closest("button"), f = b && FAV.find(x => x.id === b.dataset.id); if (!f) return;
  if (b.dataset.a === "refresh") { completarFavorito(f); return; }
  if (b.dataset.a === "opciones") { completarFavorito(f, true); return; }
  if (b.dataset.a === "ninguno") { descartar(f, b.dataset.store); guardar(); pintarFav(); pintarVivo(); render(); return; }
  if (b.dataset.a === "rm") { cancelar(f); FAV.splice(FAV.indexOf(f), 1); }
  else f.cant = Math.max(1, Math.min(99, f.cant + (b.dataset.a === "mas" ? 1 : -1)));
  guardar(); pintarFav(); pintarVivo(); render();
};
$("tfav").onchange = e => {
  if (e.target.matches("select[data-fav]")) {
    const f = FAV.find(x => x.id === e.target.dataset.fav), s = e.target.dataset.store; if (!f) return;
    if (e.target.value === "ninguno") descartar(f, s);
    else {
      const x = e.target.value !== "" && opcionesDe(f, s).find(o => o.k === e.target.value);
      if (!x) return;
      f.t[s] = { p: x.precio, url: x.url, nom: x.nombre, ref: x.k, id: pidDe(x), f: x.cat ? D.actualizado : f.consultado || fechaRV || hoy(), manual: true, cambio: true, ...(x.cat ? { src: "cat" } : {}), ...oferta(x) };
      if (f.sin) delete f.sin[s];
    }
    guardar(); pintarFav(); pintarVivo(); render();
    return;
  }
  const f = e.target.classList.contains("qty") && FAV.find(x => x.id === e.target.dataset.id);
  if (f) { f.cant = Math.max(1, Math.min(99, parseInt(e.target.value) || 1)); guardar(); pintarFav(); }
};
// Lista compacta del celular: tocar un producto abre su detalle y cierra el anterior; el resto, igual que la tabla
$("mfav").onclick = e => {
  const b = e.target.closest("[data-a]");
  if (b?.dataset.a === "abrir") { abierto = abierto === b.dataset.id ? null : b.dataset.id; pintarFav(); return; }
  $("tfav").onclick(e);
};
$("mfav").onchange = e => $("tfav").onchange(e);
// Al soltar un selector de «Cambiar producto» se muestra lo que llegó mientras tanto
document.addEventListener?.("focusout", e => { if (repintar && e.target.matches?.("select[data-fav]")) setTimeout(() => pintarFav(), 0); });
$("lsel").onchange = e => { AVISO = ""; const l = LISTAS.find(x => x.id === e.target.value); if (l) { activar(l); pintarFav(); actualizarViejos(); } };
$("lnueva").onclick = () => { const n = prompt("Nombre de la nueva lista:"); if (n && n.trim()) { activar(crearLista(n)); pintarFav(); } };
$("lrenombrar").onclick = () => { const n = prompt("Nuevo nombre de la lista:", ACTIVA.nombre); if (n && n.trim()) { ACTIVA.nombre = n.trim().slice(0, 40); guardar(); pintarFav(); } };
$("lborrar").onclick = () => {
  if (!confirm(`¿Eliminar la lista «${ACTIVA.nombre}» y sus ${FAV.length} producto(s)?`)) return;
  FAV.forEach(cancelar);
  LISTAS.splice(LISTAS.indexOf(ACTIVA), 1);
  if (!LISTAS.length) LISTAS.push({ id: "l1", nombre: "Mi lista", items: [] });
  activar(LISTAS[0]); pintarFav(); pintarVivo(); render();
};
$("favclear").onclick = () => { if (confirm(`¿Vaciar la lista «${ACTIVA.nombre}»?`)) { FAV.forEach(cancelar); FAV.length = 0; guardar(); pintarFav(); pintarVivo(); render(); } };
$("favrefresh").onclick = () => actualizarItems([...FAV]);
// Menú «⋯» de la lista: se cierra al elegir, con Esc o tocando fuera; flechas para moverse
function menuLista(abrir, enfocar = true) {
  $("lacciones").hidden = !abrir; $("lmenu").setAttribute("aria-expanded", abrir);
  if (abrir && enfocar) $("lacciones").querySelector("button:not([hidden])")?.focus();
}
const itemsMenu = () => [...$("lacciones").querySelectorAll("button")].filter(visible);
$("lmenu").onclick = () => { AVISO = ""; menuLista($("lacciones").hidden); };
$("lacciones").addEventListener?.("click", e => { if (e.target.closest("button")) menuLista(false, false); });
$("lacciones").onkeydown = e => {
  const its = itemsMenu(), i = its.indexOf(document.activeElement);
  if (e.key === "Escape") { menuLista(false); $("lmenu").focus(); }
  else if (["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) {
    e.preventDefault();
    its[e.key === "Home" ? 0 : e.key === "End" ? its.length - 1 : (i + (e.key === "ArrowDown" ? 1 : its.length - 1)) % its.length]?.focus();
  } else if (e.key === "Tab") menuLista(false, false);
};
// (los toques dentro de la guía de uso no cuentan: la guía abre el menú para mostrarlo)
document.addEventListener?.("click", e => { if (!$("lacciones").hidden && !e.target.closest?.(".menu, #guia")) menuLista(false, false); });

// ---------- Guía de uso: pasos con el elemento resaltado; simula la búsqueda y el cuadro de listas sin cambiar las listas ----------
const visible = el => !!el && el.getClientRects().length > 0;
const primero = (...sel) => sel.map(x => document.querySelector(x)).find(visible) || null;
const conLista = (si, no) => () => FAV.length ? si : no;
const GUIA = [
  { t: "Así funciona Canasta SV", tab: 1, x: "Compara los precios de los supermercados de El Salvador. En unos pasos verás cómo buscar un producto, guardarlo en una lista y comparar tu compra. La guía no cambia tus listas." },
  { t: "Mira las ofertas vigentes", tab: 1, el: () => $("secofertas"), x: "Con el buscador vacío ves las ofertas de cada tienda: 2x1, la 2.ª unidad con descuento y precios rebajados, primero las de mayor ahorro. Desliza o usa ‹ y ›, y elige un tipo de oferta o una tienda. Cada oferta vale solo en su tienda." },
  { t: "Busca un producto", tab: 1, q: true, escribir: true, el: () => $("q"), x: "Escribe un producto o una marca. Los resultados del catálogo aparecen mientras escribes." },
  { t: "Filtra por categoría", tab: 1, q: true, el: () => $("cats"), x: "Toca una categoría, como Carnes o Bebidas, para ver solo esos productos. Cada producto lleva una etiqueta del color de su categoría. «Todo» los muestra de nuevo." },
  { t: "Consulta las tiendas en el momento", tab: 1, q: true, el: () => $("buscarbtn"), x: "Si no lo encuentras o quieres el precio de hoy, toca el botón verde «Buscar»: se consulta cada supermercado al instante." },
  { t: "O escanea el código de barras", tab: 1, q: true, el: () => $("escanear"), x: "El botón con rayas, junto al buscador, abre la cámara para leer el código del producto (o escribes sus números). Verás el mismo producto en cada tienda y sus equivalentes." },
  { t: "Compara los precios", tab: 1, q: true, el: () => primero("#tabla tbody tr", "#mcat .mitem"), x: "Cada producto muestra su precio en cada tienda. El más barato lleva ✓ y fondo verde; también ves el precio por libra, litro o unidad." },
  { t: "Guárdalo en una lista", tab: 1, q: true, el: () => primero("#tabla tbody .star", "#mcat .star"), x: "Toca la ☆ del producto para guardarlo como favorito." },
  { t: "Elige la lista", tab: 1, q: true, dlg: true, el: () => $("dlopts"), x: "Marca una o varias listas. Cada lista guarda su propia cantidad y tus elecciones." },
  { t: "O crea una lista nueva", tab: 1, q: true, dlg: true, nombre: true, el: () => $("dlnueva"), x: "Escribe un nombre, por ejemplo «Compras del mes», y toca «Crear y agregar»." },
  { t: "Termina con «Guardar»", tab: 1, q: true, dlg: true, el: () => $("dlguardar"), x: "«Guardar» aplica lo que marcaste y la página busca el producto en las demás tiendas para compararlo. «Cancelar» cierra sin cambiar nada." },
  { t: "Abre tus listas", tab: 1, q: true, el: () => $("tab2"), x: "Aquí ves tus listas. El número indica cuántos productos tiene la lista que estás viendo." },
  { t: "Elige la lista y actualiza", tab: 2, el: () => $("lsel").closest(".controls"),
    x: conLista("Elige la lista que quieres ver. «Actualizar precios» vuelve a consultar las tiendas.", "Elige la lista que quieres ver. Cuando tenga productos, «Actualizar precios» volverá a consultar las tiendas.") },
  { t: "Más opciones en ⋯", tab: 2, menu: true, el: () => primero("#lacciones", "#lmenu"),
    x: conLista("Aquí creas una lista nueva, le cambias el nombre, la descargas en PDF o Excel, la vacías o la eliminas.", "Aquí creas una lista nueva, le cambias el nombre o la eliminas. Con productos también podrás descargarla en PDF o Excel y vaciarla.") },
  { t: "Cantidades y precios por tienda", tab: 2, el: () => primero("#tfav tbody tr", "#mfav .mitem"),
    x: conLista("Ajusta la cantidad con − y +. Cada tienda muestra su precio y su fecha; con «Cambiar producto» eliges otra presentación si no es la correcta.", "Cuando agregues productos, cada uno mostrará su cantidad (− y +) y el precio de cada tienda con su fecha. Con «Cambiar producto» eliges otra presentación si no es la correcta.") },
  { t: "Compara tu compra", tab: 2, el: () => primero("#favtot"),
    x: conLista("Verde: la tienda más barata para toda la lista (o hasta 2 % más). Amarillo: hasta 10 % más cara. Rojo: más cara o le faltan productos. También ves cuánto pagas combinando tiendas.", "Con productos en la lista verás el total en cada tienda: verde la más barata, amarillo hasta 10 % más cara y rojo más cara o con productos faltantes.") },
  { t: "Mira cómo cambian los precios", tab: 4, el: () => primero("#thist tbody tr", "#mhist .mitem", "#tab4"),
    x: "En Historial ves cada producto con el precio que tenía al inicio, el de ahora y cuántas veces cambió. Filtra por tienda o elige «Subieron» o «Bajaron»." },
  { t: "¡Listo!", el: () => $("guiabtn"), x: "Vuelve a ver esta guía cuando quieras con este botón." }
];
let guiaPaso = 0, guiaPrevio = null, guiaTimer = null, guiaDemo = "";
const lento = () => !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
function guiaBuscar(q, escribir) {
  clearInterval(guiaTimer);
  if ($("q").value === q) return;
  const poner = v => { $("q").value = v; limite = 60; render(); guiaColocar(); };
  if (!escribir || !lento()) { poner(q); return; }
  let i = 0; poner("");
  guiaTimer = setInterval(() => { poner(q.slice(0, ++i)); if (i >= q.length) clearInterval(guiaTimer); }, 90);
}
function guiaEstado(p) {
  if (p.tab && $("p" + p.tab).hidden) pestana(p.tab);
  if (p.tab) guiaBuscar(p.q ? guiaDemo : guiaPrevio.q, p.escribir);
  $("dlnombre").value = p.nombre ? "Compras del mes" : "";
  menuLista(!!p.menu, false);
  if (!p.dlg && $("dlista").open) $("dlista").close();
  const item = D && (filtrar()[0] || D.items[0]);
  if (p.dlg && !$("dlista").open && item) {
    abrirListas({ tipo: "item", x: item });
    // el cuadro de listas se abrió encima: la guía vuelve al frente
    $("guia").close(); $("guia").showModal();
  }
}
function guiaIr(n) {
  guiaPaso = Math.max(0, Math.min(GUIA.length - 1, n));
  const p = GUIA[guiaPaso];
  guiaEstado(p);
  $("guiapaso").textContent = `Paso ${guiaPaso + 1} de ${GUIA.length}`;
  $("guiatit").textContent = p.t;
  $("guiatxt").textContent = typeof p.x === "function" ? p.x() : p.x;
  $("guiaant").hidden = guiaPaso === 0;
  $("guiasig").textContent = guiaPaso === GUIA.length - 1 ? "Terminar" : "Siguiente";
  const el = p.el?.();
  if (visible(el)) el.scrollIntoView({ block: "center", inline: "nearest" });
  guiaColocar();
  $("guiasig").focus();
}
// Resalta el elemento del paso y pone la ventanita debajo (o encima) señalándolo; sin elemento, al centro
function guiaColocar() {
  if (!guiaPrevio) return;
  const el = GUIA[guiaPaso].el?.(), luz = $("guialuz"), card = $("guiacard"), fl = $("guiaflecha");
  const W = innerWidth, H = innerHeight, m = 16, w = card.offsetWidth, h = card.offsetHeight;
  const px = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Math.round(v) + "px"]));
  if (!visible(el)) {
    Object.assign(luz.style, px({ left: W / 2, top: H / 2, width: 0, height: 0 }));
    luz.classList.add("centro"); fl.hidden = true;
    Object.assign(card.style, px({ left: (W - w) / 2, top: Math.max(m, (H - h) / 2) }));
    return;
  }
  const r = el.getBoundingClientRect(), L = Math.max(4, r.left - 6), T = Math.max(4, r.top - 6), R = Math.min(W - 4, r.right + 6), B = Math.min(H - 4, r.bottom + 6);
  Object.assign(luz.style, px({ left: L, top: T, width: R - L, height: B - T }));
  luz.classList.remove("centro");
  let top, lado = "arriba";
  if (B + 14 + h <= H - 8) top = B + 14;
  else if (T - 14 - h >= 8) { top = T - 14 - h; lado = "abajo"; }
  else { top = H - h - m; lado = ""; }
  const left = Math.min(Math.max(m, (L + R) / 2 - w / 2), W - w - m);
  Object.assign(card.style, px({ left, top }));
  fl.hidden = !lado; fl.className = "guia-flecha " + lado;
  fl.style.left = Math.round(Math.min(Math.max(14, (L + R) / 2 - left - 7), w - 28)) + "px";
}
function guiaFin() {
  if (!guiaPrevio) return;
  const prev = guiaPrevio; guiaPrevio = null;
  clearInterval(guiaTimer);
  window.removeEventListener("resize", guiaColocar); window.removeEventListener("scroll", guiaColocar, true);
  if ($("guia").open) $("guia").close();
  if ($("dlista").open) $("dlista").close();
  $("dlnombre").value = "";
  menuLista(false, false);
  if ($("q").value !== prev.q) { $("q").value = prev.q; limite = 60; render(); }
  if ($("p" + prev.tab).hidden) pestana(prev.tab);
  window.scrollTo(0, prev.y);
  $("guiabtn").focus();
}
$("guiabtn").onclick = () => {
  if (guiaPrevio) return;
  guiaPrevio = { q: $("q").value, tab: [1, 2, 3, 4].find(i => !$("p" + i).hidden) || 1, y: window.scrollY };
  guiaDemo = ["leche", "arroz", "frijol", "huevos"].find(w => D?.items.some(it => it.s.includes(w))) || "leche";
  window.addEventListener("resize", guiaColocar); window.addEventListener("scroll", guiaColocar, true);
  $("guia").showModal();
  guiaIr(0);
};
$("guiasig").onclick = () => guiaPaso === GUIA.length - 1 ? guiaFin() : guiaIr(guiaPaso + 1);
$("guiaant").onclick = () => guiaIr(guiaPaso - 1);
$("guiasalir").onclick = guiaFin;
$("guia").oncancel = e => { e.preventDefault(); guiaFin(); };
// Al volver la guía al frente se cierra y se abre de nuevo: solo termina si de verdad quedó cerrada
$("guia").onclose = () => { if (!$("guia").open) guiaFin(); };

contar();
pintarFav(); $("ng").textContent = GRUPOS.length;
pintarFav();
abrirEnlaceLista();
// «Espere…» al centro (está en index.html) hasta que el catálogo carga o falla
// no-cache: el navegador pregunta siempre si hay un catálogo más nuevo (si no cambió, la respuesta es corta)
// El catálogo viene en partes: productos.json (en 2 o más tiendas, lo primero que se ve), «resto» (en una sola tienda, se carga
// después) y «descripciones» (al abrir «Descripción»). Los enlaces llegan sin el dominio de su tienda (bases). Un catálogo
// anterior, en un solo archivo y con enlaces completos, sigue funcionando.
function prepararItems(items, desde) {
  items.forEach((it, j) => {
    it.i = desde + j; it.fid = idGrupo(it); it.c = categoria(it.n);
    if (it.img && !fotoOk(it.img)) delete it.img;
    for (const e of it.t) if (typeof e[2] === "string" && e[2].startsWith("/") && D.bases?.[e[0]]) e[2] = D.bases[e[0]] + e[2];
    it.s = norm(it.n + " " + it.m + " " + it.t.map(e => (e[4] || "") + " " + (e[5] || "")).join(" "));
  });
}
function cargarResto() {
  fetch(D.resto, { cache: "no-cache" }).then(r => (r.ok ? r.json() : null)).then(x => {
    if (!x || !Array.isArray(x.items) || x.actualizado !== D.actualizado) return;   // de otra actualización: no se mezclan
    prepararItems(x.items, D.items.length);
    D.items.push(...x.items);
    catParecidos.clear(); catConFotos = D.items.some(it => it.img);
    refrescarFavs(); pintarCats(); render(); pintarFav();
  }).catch(() => {}).finally(() => { D.resto = null; render(); pintarHistorial(); });
}
fetch("data/productos.json", { cache: "no-cache" }).then(r => { if (!r.ok) throw 0; return r.json(); }).then(d => {
  D = d;
  prepararItems(D.items, 0);
  refrescarFavs();
  $("fecha").textContent = D.ejemplo ? "Catálogo de ejemplo (no son precios reales)." : `Catálogo actualizado al ${fechaLarga(D.actualizado)}.`;
  $("foot").textContent = D.ejemplo
    ? "Datos de ejemplo (no son precios reales). Ejecuta la acción “Actualizar precios” en GitHub para cargar los reales."
    : `Catálogo del ${fechaLarga(D.actualizado)}. En Mi lista, cada precio lleva la fecha en que se consultó. Precios en USD de las tiendas en línea; pueden diferir de los precios en sala.`;
  if (D.supers.length < 2) { $("comp").checked = false; $("comp").disabled = true; $("comp").parentElement.title = "Se activa cuando haya 2 o más tiendas con datos"; }
  catConFotos = D.items.some(it => it.img);
  pintarCats(); render(); pintarFav(); pintarHistorial();
  cargarOfertas();
  if (D.resto) cargarResto();
}).catch(() => { $("fecha").textContent = "No se pudo cargar el catálogo."; $("tabla").innerHTML = "<tr><td>No se pudieron cargar los precios. Si abriste el archivo directo, usa GitHub Pages o un servidor local (python3 -m http.server).</td></tr>"; pintarFav(); }).finally(() => { $("cargando").hidden = true; });
