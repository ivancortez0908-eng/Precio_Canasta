/* Exportación de una lista o de los resultados de búsqueda: tabla para imprimir (PDF) y archivo de Excel (.xlsx). Sin dependencias. */
(function (root) {
  const C = typeof module !== "undefined" && module.exports ? require("./comparador.js") : root.Canasta;
  const COL_CANTIDAD = 3;

  // Filas de la lista: producto, presentación, cantidad, precio por tienda y dónde conviene comprar.
  // Los precios son números; una tienda sin precio queda vacía, nunca en cero.
  function tablaLista(items, tiendas, presentacion = () => "") {
    const cabecera = ["Producto", "Marca", "Presentación", "Cantidad", ...tiendas, "Más barato en", "Subtotal", "Ofertas", "Fecha del precio"];
    const filas = items.map(f => {
      // La tienda más barata para la cantidad pedida, cada una con su propia oferta
      const ops = tiendas.filter(s => C.precioValido(f.t[s]?.p)).sort((a, b) => C.costo(f.t[a], f.cant) - C.costo(f.t[b], f.cant)), mejor = ops[0];
      const ofertas = tiendas.filter(s => C.precioValido(f.t[s]?.p) && C.leerPromo(f.t[s].promo)).map(s => `${s}: ${f.t[s].promo}`).join("; ");
      // Fecha más reciente y, aparte, las tiendas cuyo precio es de un día anterior (no se reconfirmó)
      const porDia = {};
      for (const s of tiendas) if (C.precioValido(f.t[s]?.p) && f.t[s].f) (porDia[C.dia(f.t[s].f)] ||= []).push(s);
      const dias = Object.keys(porDia).sort().reverse();
      return [f.n || "", f.m || "", presentacion(f), f.cant, ...tiendas.map(s => C.precioValido(f.t[s]?.p) ? f.t[s].p : ""),
        mejor || "Sin precio", mejor ? C.costo(f.t[mejor], f.cant) / 100 : "", ofertas,
        [dias[0] || "", ...dias.slice(1).map(d => `${porDia[d].join(", ")}: ${d}`)].join(" · ")];
    });
    const { res, mix, sinPrecio } = C.resumir(items, tiendas);
    const n = items.length;
    const pie = [
      ["Total por tienda", "", "", items.reduce((a, f) => a + f.cant, 0), ...res.map(r => r.faltan === n ? "" : r.total), "", "", "", ""],
      ["Productos con precio", "", "", "", ...res.map(r => `${n - r.faltan} de ${n}${r.faltan ? " (total parcial)" : ""}`), "", "", "", ""],
      ["Comprando cada producto donde es más barato", "", "", "", ...tiendas.map(() => ""), sinPrecio ? `Parcial: ${sinPrecio} sin precio` : "", mix, "", ""]
    ];
    return { cabecera, filas, pie };
  }

  // Precio por unidad como en pantalla (por ml o g si la presentación es chica); número con hasta 4 decimales
  const puExcel = x => { const v = C.puVisible(x); return v ? [+v.pu.toFixed(4), v.pl] : ["", ""]; };
  // Piezas y precio por pieza («8 pack» → 8); vacíos si es una sola pieza
  const ppExcel = x => { const v = C.porPieza(x); return v ? [v.n, +v.pp.toFixed(4)] : ["", ""]; };
  // Resultados del catálogo guardado (todos los que pasan la búsqueda y los filtros, no solo los visibles).
  // formatos: cómo se escribe cada columna en Excel ("" texto o número normal, "moneda", "pct").
  function tablaCatalogo(items, supers, presentacion = () => "", categoria = () => "") {
    const cabecera = ["Producto", "Marca", "Presentación", "Categoría", ...supers, "Más barato en", "Diferencia entre tiendas", "Precio por unidad", "Por", "Piezas", "Precio por pieza"];
    const filas = items.map(it => {
      const ps = it.t.map(e => e[1]), min = Math.min(...ps), max = Math.max(...ps);
      return [it.n || "", it.m || "", presentacion(it), categoria(it), ...supers.map((_, si) => it.t.find(e => e[0] === si)?.[1] ?? ""),
        it.t.length ? it.t.filter(e => e[1] === min).map(e => supers[e[0]]).join(", ") : "", it.t.length > 1 ? (max - min) / min : "",
        ...puExcel(it), ...ppExcel(it)];
    });
    const formatos = cabecera.map((_, i) => i >= 4 && i < 4 + supers.length ? "moneda" : i === cabecera.length - 5 ? "pct" : i === cabecera.length - 1 ? "moneda" : "");
    return { cabecera, filas, pie: [], formatos };
  }
  // Resultados de «Buscar en las tiendas»: una fila por producto y tienda, con oferta, precio anterior y enlace
  function tablaVivo(rs, presentacion = () => "", categoria = () => "") {
    const cabecera = ["Producto", "Marca", "Presentación", "Categoría", "Tienda", "Precio", "Precio anterior", "Oferta", "Precio por unidad", "Por", "Piezas", "Precio por pieza", "Coincide con la búsqueda", "Enlace"];
    const filas = rs.map(x => [x.nombre || "", x.marca || "", presentacion(x), categoria(x), x.tienda || "", C.precioValido(x.precio) ? x.precio : "",
      x.antes > x.precio ? x.antes : "", C.leerPromo(x.promo) ? x.promo : "", ...puExcel(x), ...ppExcel(x), x.coincide === false ? "No" : "Sí", x.url || ""]);
    return { cabecera, filas, pie: [], formatos: cabecera.map((c, i) => [5, 6, 11].includes(i) ? "moneda" : "") };
  }

  // ---------- Excel: libro mínimo en formato .xlsx (ZIP sin compresión) ----------
  const xml = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const columna = i => (i >= 26 ? columna(Math.floor(i / 26) - 1) : "") + String.fromCharCode(65 + (i % 26));
  // Estilos: 0 normal, 1 moneda, 2 negrita, 3 porcentaje
  function celda(v, fila, col, negrita, formatos) {
    const r = columna(col) + fila;
    const estilo = !formatos ? (col === COL_CANTIDAD ? 0 : 1) : formatos[col] === "moneda" ? 1 : formatos[col] === "pct" ? 3 : 0;
    if (typeof v === "number") return `<c r="${r}" s="${estilo}"><v>${v}</v></c>`;
    if (v === "" || v == null) return "";
    return `<c r="${r}" t="inlineStr"${negrita ? ' s="2"' : ""}><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
  }
  function hoja(titulo, nota, tabla) {
    const filas = [[titulo], [nota], [], tabla.cabecera, ...tabla.filas, [], ...tabla.pie];
    const negritas = new Set([1, 4, ...tabla.pie.map((_, i) => 6 + tabla.filas.length + i)]);
    // Ancho según el texto más largo de cada columna (entre 8 y 50 caracteres)
    const anchos = tabla.cabecera.map((_, i) => Math.min(50, Math.max(8, ...[tabla.cabecera, ...tabla.filas].map(f => typeof f[i] === "number" ? 10 : String(f[i] ?? "").length + 2))));
    // Autofiltro en el encabezado (fila 4) sobre las filas de datos, y el encabezado fijo al desplazarse
    const filtro = `A4:${columna(tabla.cabecera.length - 1)}${4 + Math.max(1, tabla.filas.length)}`;
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<sheetViews><sheetView workbookViewId="0"><pane ySplit="4" topLeftCell="A5" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
      `<cols>${anchos.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols><sheetData>` +
      filas.map((f, i) => `<row r="${i + 1}">${f.map((v, c) => celda(v, i + 1, c, negritas.has(i + 1) && (i + 1 === 4 || c === 0 || i === 0), tabla.formatos)).join("")}</row>`).join("") +
      `</sheetData><autoFilter ref="${filtro}"/></worksheet>`;
  }
  const ESTILOS = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<numFmts count="1"><numFmt numFmtId="164" formatCode="&quot;$&quot;#,##0.00"/></numFmts>' +
    '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
    '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
    '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
    '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
    '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
    '<xf numFmtId="10" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs>' +
    '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  function xlsx(titulo, nota, tabla) {
    const nombreHoja = xml(titulo.replace(/[\[\]:*?\/\\]/g, " ").trim().slice(0, 31) || "Lista");
    const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    return zip({
      "[Content_Types].xml": '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
      "_rels/.rels": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
      "xl/workbook.xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${R}"><sheets><sheet name="${nombreHoja}" sheetId="1" r:id="rId1"/></sheets>` +
        `<definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">'${nombreHoja.replace(/'/g, "''")}'!$A$4:$${columna(tabla.cabecera.length - 1)}$${4 + Math.max(1, tabla.filas.length)}</definedName></definedNames></workbook>`,
      "xl/_rels/workbook.xml.rels": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${R}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${R}/styles" Target="styles.xml"/></Relationships>`,
      "xl/styles.xml": ESTILOS,
      "xl/worksheets/sheet1.xml": hoja(titulo, nota, tabla)
    });
  }

  // ZIP sin compresión: suficiente para un libro pequeño y sin librerías externas
  const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc32 = b => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  function zip(archivos) {
    const enc = new TextEncoder(), partes = [], central = [];
    let pos = 0;
    const cabecera = (tam, campos) => { const b = new Uint8Array(tam), d = new DataView(b.buffer); campos.forEach(([o, v, n]) => n === 4 ? d.setUint32(o, v, true) : d.setUint16(o, v, true)); return b; };
    for (const [nombre, texto] of Object.entries(archivos)) {
      const n = enc.encode(nombre), datos = enc.encode(texto), crc = crc32(datos);
      // versión 20, UTF-8 en nombres (bit 11), sin compresión, fecha 1/1/2026
      const comun = [[0x0800, 2], [0, 2], [0, 2], [(46 << 9) | (1 << 5) | 1, 2], [crc, 4], [datos.length, 4], [datos.length, 4], [n.length, 2], [0, 2]];
      const local = cabecera(30, [[0, 0x04034b50, 4], [4, 20, 2], ...comun.map(([v, t], i) => [6 + [0, 2, 4, 6, 8, 12, 16, 20, 22][i], v, t])]);
      partes.push(local, n, datos);
      central.push(cabecera(46, [[0, 0x02014b50, 4], [4, 20, 2], [6, 20, 2], ...comun.map(([v, t], i) => [8 + [0, 2, 4, 6, 8, 12, 16, 20, 22][i], v, t]),
        [30, 0, 2], [32, 0, 2], [34, 0, 2], [36, 0, 2], [38, 0, 4], [42, pos, 4]]), n);
      pos += local.length + n.length + datos.length;
    }
    const tamCentral = central.reduce((a, b) => a + b.length, 0), cuenta = Object.keys(archivos).length;
    const fin = cabecera(22, [[0, 0x06054b50, 4], [4, 0, 2], [6, 0, 2], [8, cuenta, 2], [10, cuenta, 2], [12, tamCentral, 4], [16, pos, 4], [20, 0, 2]]);
    const todo = [...partes, ...central, fin], out = new Uint8Array(todo.reduce((a, b) => a + b.length, 0));
    let o = 0; for (const b of todo) { out.set(b, o); o += b.length; }
    return out;
  }

  const api = { tablaLista, tablaCatalogo, tablaVivo, xlsx };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Exportar = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
