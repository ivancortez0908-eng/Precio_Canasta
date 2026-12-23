// Paso 4: ofertas vigentes. No consulta ninguna tienda: lee data/catalogo/*.json (que ya traen la oferta y el precio anterior
// de cada producto, si la tienda los publica) y escribe data/ofertas.json para las slides «Ofertas vigentes» de la página.
//   node scraper/ofertas.mjs
// Las mismas reglas de lectura que el Worker (worker/worker.js): ofertas VTEX vigentes y que cuadran con MinimumQuantity, y las
// imágenes tipoPromoMM de Selectos según los filtros oficiales de /special-deals. Una oferta solo cuenta si de verdad abarata
// (leerPromo y costo de comparador.js, las mismas funciones de la página).
import { readFile, readdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
const { leerPromo, costo } = createRequire(import.meta.url)("../comparador.js");

// Fecha de El Salvador (UTC−6), la misma que usa el Worker para las fechas de las ofertas VTEX
export const hoySV = (ms = Date.now()) => new Date(ms - 6 * 36e5).toISOString().slice(0, 10);

// Promociones por cantidad con texto claro: «2 x $2.20», «Seleccione 2X$0.90», «3x2». Otras no se interpretan.
const PROMO = /^(?:seleccione\s+)?\d+\s*[x×]\s*(?:\$\s*\d+(?:[.,]\d{1,2})?|\d+)$/i;
export const promoDe = textos => textos.map(t => String(t || "").replace(/\s+/g, " ").trim()).find(t => PROMO.test(t)) || null;

// Walmart, Maxi y Despensa de Don Juan (VTEX): «Promo,1.1x2,2026-09-17-2026-12-31-…» = $1.10 c/u llevando 2 → «2 x $2.20»;
// «PromoCombinaEnFijo,0.5x3,…» = 3 por $1.50. Fuera de sus fechas o si no cuadra con MinimumQuantity no vale.
// Devuelve { promo, hasta } (hasta = último día de la oferta, si la tienda lo dice) o null.
export function promoVtex(t, hoy) {
  const nombre = t.Name ?? t["<Name>k__BackingField"];
  const cond = t.Conditions ?? t["<Conditions>k__BackingField"] ?? {};
  const minimo = cond.MinimumQuantity ?? cond["<MinimumQuantity>k__BackingField"];
  const m = String(nombre || "").match(/^Promo(?:CombinaEnFijo)?,(\d+(?:\.\d+)?)x(\d+),(\d{4}-\d{2}-\d{2})-(\d{4}-\d{2}-\d{2})/);
  if (!m) { const p = promoDe([nombre]); return p ? { promo: p, hasta: null } : null; }
  const n = +m[2];
  if (n < 2 || (minimo != null && +minimo !== n) || hoy < m[3] || hoy > m[4]) return null;
  return { promo: `${n} x $${(Math.round(+m[1] * n * 100) / 100).toFixed(2)}`, hasta: m[4] };
}
// Oferta y precio anterior de una oferta comercial VTEX (commertialOffer); solo los campos que existen
export function ofertaVtex(o, hoy) {
  const pr = [...(o.PromotionTeasers || []), ...(o.Teasers || [])].map(t => promoVtex(t || {}, hoy)).find(Boolean);
  return { ...(pr ? { promo: pr.promo, ...(pr.hasta ? { hasta: pr.hasta } : {}) } : {}), ...(o.ListPrice > o.Price ? { antes: o.ListPrice } : {}) };
}

// Selectos marca muchas ofertas con una imagen tipoPromoMM/<código>.png (verificado el 2026-10-21 en /special-deals).
// COMBO y «otras» no dicen cuánto se paga: no se interpretan.
export const PROMO_SELECTOS = { "2-1": "2x1", "2-3": "3x2", "3-4": "4x3", "4-5": "5x4", "4-6": "6x4", "5-6": "6x5", "6-7": "7x6", "8-12": "12x8",
  "2-40": "Segundo al 40%", "2-50": "Segundo al 50%", "2-75": "Segundo al 75%" };
// Del HTML de un producto de Selectos (lo que va entre el producto anterior y su nombre): la viñeta «Seleccione 2X$0.90»,
// la imagen tipoPromoMM y el precio «Antes:» (span.antes). textoPlano = el mismo tramo sin etiquetas.
export function ofertaSelectos(crudo, textoPlano, precio) {
  const viñeta = textoPlano.match(/Seleccione\s*\d+\s*X\s*\$\s*[\d.,]*\d/i)?.[0];
  const imagen = [...crudo.matchAll(/tipoPromoMM\/(\d+-\d+)\.png/gi)].at(-1)?.[1];
  const promo = promoDe([viñeta]) || PROMO_SELECTOS[imagen] || null;
  const a = crudo.match(/class="[^"]*\bantes\b[^"]*"[^>]*>\s*\$\s*(\d{1,3}(?:,\d{3})*\.\d{2})/i);
  const antes = a ? parseFloat(a[1].replace(",", "")) : null;
  return { ...(promo ? { promo } : {}), ...(antes > precio ? { antes } : {}) };
}

// ¿La oferta de verdad abarata? Una promoción que no baja el precio o un «antes» que no es mayor no cuentan.
export function vale(x) {
  const pr = leerPromo(x.promo), v = { p: x.precio, promo: x.promo };
  const promo = pr && costo(v, pr.n) < Math.round(x.precio * 100) * pr.n;
  return { promo: promo ? x.promo : null, antes: x.antes > x.precio ? x.antes : null };
}

// Catálogos → ofertas. Una tienda cuyo catálogo es de más de 3 días antes que el más nuevo no entra (su lectura falló y
// sus ofertas pueden haber terminado). Las ofertas con fecha de fin ya pasada tampoco.
// Formato: { actualizado, supers: [tienda…], fechas: [fecha del catálogo de cada tienda], items: [{ t, id, n, m, p, o?, a?, h?, u, img? }] }
//   t = n.º de tienda en supers, p = precio, o = oferta («2 x $2.20», «2x1», «Segundo al 50%»), a = precio anterior, h = último día, u = enlace
export function armarOfertas(catalogos, hoy = hoySV()) {
  const validos = catalogos.filter(c => c && c.tienda && c.fecha && Array.isArray(c.items));
  const nueva = validos.map(c => c.fecha).sort().at(-1) || "";
  const limite = nueva ? new Date(Date.parse(nueva) - 3 * 864e5).toISOString().slice(0, 10) : "";
  const supers = [], fechas = [], items = [];
  for (const c of [...validos].sort((a, b) => a.tienda.localeCompare(b.tienda, "es"))) {
    if (c.fecha < limite) { console.log(`[ofertas] ${c.tienda}: catálogo del ${c.fecha}, muy antiguo; se omiten sus ofertas`); continue; }
    let ti = -1, n = 0;
    const vistos = new Set();
    for (const x of c.items) {
      if (!(x.precio > 0) || vistos.has(x.id)) continue;
      const { promo, antes } = vale(x.hasta && x.hasta < hoy ? { ...x, promo: null } : x);   // oferta que ya terminó
      if (!promo && !antes) continue;
      if (ti < 0) { ti = supers.push(c.tienda) - 1; fechas.push(c.fecha); }
      vistos.add(x.id); n++;
      items.push({ t: ti, id: String(x.id), n: x.nombre, m: x.marca || "", p: +(+x.precio).toFixed(2),
        ...(promo ? { o: promo } : {}), ...(antes ? { a: +(+antes).toFixed(2) } : {}), ...(promo && x.hasta ? { h: x.hasta } : {}),
        u: x.url || "", ...(x.img ? { img: x.img } : {}) });
    }
    console.log(`[ofertas] ${c.tienda}: ${n} oferta(s)`);
  }
  return { actualizado: nueva, supers, fechas, items };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const archivos = (await readdir("data/catalogo")).filter(f => f.endsWith(".json")).sort();
  const catalogos = [];
  for (const f of archivos) { try { catalogos.push(JSON.parse(await readFile(`data/catalogo/${f}`, "utf8"))); } catch (e) { console.error(`[ofertas] ${f}: ${e.message}`); } }
  const d = armarOfertas(catalogos);
  await writeFile("data/ofertas.json", JSON.stringify(d));
  console.log(`Ofertas: ${d.items.length} en ${d.supers.length} tienda(s).`);
}
