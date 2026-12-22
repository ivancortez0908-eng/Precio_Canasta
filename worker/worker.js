// Canasta SV · búsqueda en vivo (Cloudflare Worker)
// Recibe ?q=producto (o ?ean=código de barras), consulta ESA búsqueda en cada tienda (una petición por tienda, sin descargar catálogos)
// y devuelve los resultados en JSON. Guarda cada consulta 10 minutos en caché para no repetir peticiones.
const UA = "CanastaSV/1.0 (comparador de precios sin fines de lucro)";
const MAX = 12; // resultados por tienda
const VERSION = "2026-12-22"; // aparece en cada respuesta: sirve para saber qué código está desplegado

// ---- tamaños (misma lógica que scraper/normalizar.mjs) ----
const RE = /(?<![\d.,])(?:(\d+)\s*[x×]\s*)?(\d+(?:[.,]\d+)?)\s*(kg|kilos?|grs?|gramos?|g|mg|lbs?|libras?|floz|onzas?|oz|ml|lts?|litros?|l|gal(?:on(?:es)?)?)(?![a-z])/i;
const RE_UD = /(\d+)\s*(unidades|und|uds?|pzas?|piezas|tabletas|capsulas|cápsulas|tabs?|caps?)(?![a-z])/i;
// Papel higiénico, toallas, servilletas: «24 Rollos», «6rollos», «24R» cuentan rollos; «2 Pack», paquetes;
// «48H» o «100 Hojas», hojas (solo si no dice rollos, unidades ni paquetes: «1000 Hojas - 4 Rollos» = 4 rollos)
const RE_ROLLO = /(\d+)(?:\s*rollos?|r)(?![a-z])/i;
const RE_PACK = /(\d+)\s*(?:pack|pk)(?![a-z])/i;
const RE_HOJAS = /(\d+)(?:\s*hojas|h)(?![a-z])/i;
const limpia = t => (t || "")
  // Onza líquida («fl oz», «fl. oz», «onzas líquidas», «oz líq») → «floz», que se convierte a ml; «oz» u «onzas» solas son de peso
  .replace(/(\d+(?:[.,]\d+)?)\s*(?:fl\.?\s*oz\.?|onzas?\s+l[ií]quidas?|oz\.?\s*l[ií]q(?:uidas?)?\.?)(?![a-z])/gi, "$1 floz")
  .replace(/(?<![\w.,])(\d{1,3})\s(\d{3})(?=\s*(?:g|gr|grs|gramos|ml)(?![a-z]))/gi, "$1$2")
  .replace(/(?<![\w.,])(\d{1,3}),(\d{3})(?=\s*(?:g|gr|grs|gramos|ml)(?![a-z]))/gi, "$1$2")   // 1,200 g -> 1200 g
  .replace(/(?<![\w.,])(\d{1,3})\s(\d{3})(?=\s*(?:kg|kilos?|lts?|litros?|l)(?![a-z]))/gi, "$1.$2").replace(/\s+/g, " ");
// Cuántos envases dice el nombre: «2 Pack», «6pk», «pack 2 Uds», «3 unidades»
const cuantos = t => { const m = t.match(/(\d+)\s*-?\s*(?:pack|pk)(?![a-z])/i) || t.match(/\bpack\s*(\d+)\s*(?:uds?|unidades|und)(?![a-z])/i) || t.match(/(\d+)\s*(?:unidades|und|uds?)(?![a-z])/i); return m ? +m[1] : 0; };
function conv(v, u) {
  u = u.toLowerCase();
  if (/^(kg|kilos?)$/.test(u)) return v > 60 ? { q: v, u: "g" } : { q: v * 1000, u: "g" };
  if (/^(g|grs?|gramos?)$/.test(u)) return { q: v, u: "g" };
  if (/^(lbs?|libras?)$/.test(u)) return { q: v * 453.592, u: "g" };
  if (/^(oz|onzas?)$/.test(u)) return { q: v * 28.3495, u: "g" };           // onza de peso
  if (u === "floz") return { q: v * 29.5735, u: "ml" };                    // onza líquida
  if (/^(l|lts?|litros?)$/.test(u)) return v > 50 ? { q: v, u: "ml" } : { q: v * 1000, u: "ml" };
  if (u === "ml") return { q: v, u: "ml" };
  if (/^gal/.test(u)) return { q: v * 3785.41, u: "ml" };
  return null; // mg: concentración de medicamentos, no tamaño de empaque
}
function tamano(nombre) {
  const t = limpia(nombre).normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const mp = t.match(/(\d+)\s*(?:unidades|unidad|uds?|und)\s*\/\s*(\d+(?:[.,]\d+)?)\s*(kg|kilos?|grs?|gramos?|g|lbs?|libras?|floz|onzas?|oz|ml|lts?|litros?|l)(?![a-z])/i);
  if (mp) { const c = conv(parseFloat(mp[2].replace(",", ".")), mp[3]); if (c) return { q: Math.round(c.q * +mp[1]), u: c.u }; }
  for (const m of t.matchAll(new RegExp(RE.source, "gi"))) {
    const c = conv(parseFloat(m[2].replace(",", ".")), m[3]);
    if (c) {
      let q = c.q * (m[1] ? +m[1] : 1);
      const pk = t.slice(m.index + m[0].length).match(/(\d+)\s*pack\b/i); // "250 mL 6 Pack" = 6 envases
      if (pk && !m[1]) q *= +pk[1];
      // «2 Pack 750 ml cada uno» o «6 Pack 200 mL c/u»: el tamaño es de cada envase
      else if (!m[1] && /^\s*(?:cada\s*un[oa]|c\/u)(?![a-z])/i.test(t.slice(m.index + m[0].length))) { const n = cuantos(t); if (n > 1) q *= n; }
      return { q: Math.round(q), u: c.u };
    }
  }
  if (/\bgalon\b/i.test(t)) return { q: 3785, u: "ml" };
  if (/docena/i.test(t)) return { q: 12, u: "ud" };
  const ud = t.match(RE_ROLLO) || t.match(RE_UD) || t.match(RE_PACK) || t.match(RE_HOJAS);
  return ud && +ud[1] > 0 ? { q: +ud[1], u: "ud" } : null;
}
function porUnidad(precio, tam) {
  if (!tam) return {};
  const [pu, pl] = tam.u === "g" ? [precio / (tam.q / 453.592), "lb"] : tam.u === "ml" ? [precio / (tam.q / 1000), "L"] : [precio / tam.q, "ud"];
  return { pu: +pu.toFixed(3), pl };
}
const fila = (tienda, x) => {
  const tam = tamano(x.nombre);
  return { tienda, ...x, q: tam?.q ?? null, u: tam?.u ?? null, ...porUnidad(x.precio, tam) };
};

// ---- utilidades de HTML ----
const ENT = { amp: "&", quot: '"', lt: "<", gt: ">", nbsp: " ", apos: "'" };
const deco = s => s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e) =>
  e[0] === "#" ? String.fromCodePoint(e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : +e.slice(1)) : (ENT[e.toLowerCase()] ?? m));
const texto = h => deco(h.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
const sinAcento = s => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
// Selectos y Maxi no encuentran nada con acentos («atún» → 0, «atun» → resultados). Se quitan tildes y se conserva la ñ.
const sinTilde = s => s.normalize("NFD").replace(/[\u0300-\u0302\u0304-\u036f]/g, "").normalize("NFC");
// Promociones por cantidad con texto claro: «2 x $2.20», «Seleccione 2X$0.90», «3x2». Otras no se interpretan.
const PROMO = /^(?:seleccione\s+)?\d+\s*[x×]\s*(?:\$\s*\d+(?:[.,]\d{1,2})?|\d+)$/i;
const promoDe = textos => textos.map(t => String(t || "").replace(/\s+/g, " ").trim()).find(t => PROMO.test(t)) || null;
// Walmart, Maxi y Despensa de Don Juan publican sus ofertas con nombres internos (verificado el 2026-10-21):
//   «Promo,1.1x2,2026-09-17-2026-12-31-… TYPE_PROMO_GPP»            = $1.10 c/u llevando 2 → «2 x $2.20»
//   «PromoCombinaEnFijo,0.5x3,2026-10-05-2027-01-05-… TYPE_PROMO_CMF» = 3 por $1.50 (la tienda deja combinar
//   productos de la promoción; aquí solo se aplica al mismo producto). Fuera de sus fechas no valen.
function promoVtex(t, hoy) {
  const nombre = t.Name ?? t["<Name>k__BackingField"];
  const cond = t.Conditions ?? t["<Conditions>k__BackingField"] ?? {};
  const minimo = cond.MinimumQuantity ?? cond["<MinimumQuantity>k__BackingField"];
  const m = String(nombre || "").match(/^Promo(?:CombinaEnFijo)?,(\d+(?:\.\d+)?)x(\d+),(\d{4}-\d{2}-\d{2})-(\d{4}-\d{2}-\d{2})/);
  if (!m) return promoDe([nombre]);
  const n = +m[2];
  if (n < 2 || (minimo != null && +minimo !== n) || hoy < m[3] || hoy > m[4]) return null;
  return `${n} x $${(Math.round(+m[1] * n * 100) / 100).toFixed(2)}`;
}

// Código de barras (EAN/UPC/GTIN): misma regla que scraper/emparejar.mjs y comparador.js. Dígito de control correcto
// y al menos 8 cifras significativas; se devuelve con 14 cifras para comparar sin importar los ceros a la izquierda.
const gtin = s => {
  const d = String(s || "").replace(/\D/g, "");
  if (!/^(?:\d{8}|\d{12,14})$/.test(d) || d.replace(/^0+/, "").length < 8) return "";
  let suma = 0;
  for (let i = d.length - 2, w = 3; i >= 0; i--, w = 4 - w) suma += +d[i] * w;
  return (10 - suma % 10) % 10 === +d.at(-1) ? d.padStart(14, "0") : "";
};

async function pedir(url, accept, init = {}) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), 8000);
  try {
    const r = await fetch(url, { method: init.method, body: init.body, headers: { "user-agent": UA, accept, ...(init.headers || {}) }, signal: c.signal, ...(init.cf ? { cf: init.cf } : {}) });
    if (!r.ok) throw new Error("HTTP " + r.status);
    return r;
  } finally { clearTimeout(t); }
}

// ---- tiendas: cada una recibe el texto buscado y devuelve [{id,nombre,marca,precio,url,img}] ----
// img: foto del producto en la tienda, solo enlaces https (la misma regla que scraper/tiendas.mjs); en VTEX, miniatura 96×96
const foto = u => (typeof u === "string" && /^https:\/\/[^\s"'<>]+$/.test(u) && u.length < 400 ? u : "");
const fotoVtex = u => foto(String(u || "").replace(/\/arquivos\/ids\/(\d+)(?:-\d+-\d+)?\//, "/arquivos/ids/$1-96-96/").replace(/\?.*$/, ""));
// Las tiendas VTEX (Walmart, Despensa de Don Juan, Maxi) publican el código de barras: con «ean» buscan por código.
const vtex = base => Object.assign(async (q, env, ean) => {
  const filtro = ean ? `fq=alternateIds_Ean:${encodeURIComponent(ean)}` : `ft=${encodeURIComponent(sinTilde(q))}`;
  const r = await pedir(`${base}/api/catalog_system/pub/products/search?${filtro}&_from=0&_to=${MAX - 1}`, "application/json");
  const out = [], hoy = new Date(Date.now() - 6 * 36e5).toISOString().slice(0, 10);   // fecha de El Salvador (UTC−6)
  for (const it of await r.json()) {
    const o = it.items?.[0]?.sellers?.[0]?.commertialOffer;
    if (!o || !(o.Price > 0) || !(o.AvailableQuantity > 0)) continue;
    const promo = [...(o.PromotionTeasers || []), ...(o.Teasers || [])].map(t => promoVtex(t || {}, hoy)).find(Boolean) || null;
    out.push({ id: String(it.productId), nombre: it.productName, marca: it.brand || "", precio: o.Price, url: it.link || `${base}/${it.linkText}/p`,
      promo, antes: o.ListPrice > o.Price ? o.ListPrice : null, img: fotoVtex(it.items?.[0]?.images?.[0]?.imageUrl),
      ...(gtin(it.items?.[0]?.ean) ? { ean: gtin(it.items[0].ean) } : {}) });
  }
  return out;
}, { porCodigo: true });

// Selectos marca muchas ofertas con una imagen tipoPromoMM/<código>.png. Significado tomado de los filtros
// oficiales de /special-deals (verificado el 2026-10-21): el orden de los números no es siempre el mismo.
const PROMO_SELECTOS = { "2-1": "2x1", "2-3": "3x2", "3-4": "4x3", "4-5": "5x4", "4-6": "6x4", "5-6": "6x5", "6-7": "7x6", "8-12": "12x8",
  "2-40": "Segundo al 40%", "2-50": "Segundo al 50%", "2-75": "Segundo al 75%" };   // COMBO y «otras» no dicen cuánto se paga

async function selectos(q) {
  const SS = "https://www.superselectos.com";
  const html = await (await pedir(`${SS}/products?keyword=${encodeURIComponent(sinTilde(q))}`, "text/html")).text();
  // marcas: el filtro "Marcas" de la página lista las de estos resultados
  const hit = html.match(/>\s*Marcas\s*</i);
  const fin = html.search(/<h1[\s>]/i);
  const marcas = !hit ? [] : html.slice(hit.index + 1, fin > hit.index ? fin : hit.index + 20000).split(/<[^>]*>/)
    .map(x => deco(x).replace(/\s+/g, " ").trim())
    .filter(x => x.length >= 3 && x.length <= 30 && /[a-zñ]/i.test(x) && !/[$\d]/.test(x) &&
      !/^(marcas|close|filter_list|filtros|mas filtros|ofertas.*|rango.*|categor.*)$/i.test(x))
    .sort((a, b) => b.length - a.length);
  const marcaDe = n => { const s = ` ${sinAcento(n).replace(/[^a-z0-9ñ]+/g, " ")} `;
    return marcas.find(m => s.includes(` ${sinAcento(m).replace(/[^a-z0-9ñ]+/g, " ")} `)) || ""; };

  const h = fin >= 0 ? html.slice(fin) : html;      // la lista real va después del título "Resultado…"
  const re = /<a\b[^>]*href="([^"]*productId=(\d+)[^"]*)"[^>]*>([\s\S]*?)<\/a>/gi;
  const out = [], fotos = {}; let ult = 0, m;
  while ((m = re.exec(h)) && out.length < MAX) {
    const nombre = texto(m[3]);
    if (nombre.length < 3) {                        // enlace de la imagen: va antes del nombre del mismo producto
      const src = m[3].match(/<img\b[^>]*\bsrc="([^"]+)"/i)?.[1];
      if (src) fotos[m[2]] = foto(deco(src));
      continue;
    }
    const crudo = h.slice(ult, m.index), tramo = texto(crudo), oferta = tramo.match(/Seleccione\s*\d+\s*X\s*\$\s*[\d.,]*\d/i);
    const imagen = [...crudo.matchAll(/tipoPromoMM\/(\d+-\d+)\.png/gi)].at(-1)?.[1];   // la de este producto, junto a su nombre
    const antes = tramo.replace(/Seleccione\s*\d+\s*X\s*\$\s*[\d.,]+/gi, "");
    ult = m.index + m[0].length;
    const pr = antes.match(/\$\s*(\d{1,3}(?:,\d{3})*\.\d{2})/);
    if (!pr) continue;
    const href = deco(m[1]);
    out.push({ id: m[2], nombre, marca: marcaDe(nombre), precio: parseFloat(pr[1].replace(",", "")), promo: promoDe([oferta?.[0]]) || PROMO_SELECTOS[imagen] || null,
               url: href.startsWith("http") ? href : SS + (href.startsWith("/") ? "" : "/") + href, img: fotos[m[2]] || "" });
  }
  return out;
}

// PriceSmart: usa un buscador externo (Bloomreach). La clave pública del sitio va en la variable PRICESMART_KEY del Worker.
// Solo para consultas puntuales (búsqueda en vivo). Si responde 403, no se insiste ni se disimula el origen.
async function pricesmart(q, env) {
  const pagina = `https://www.pricesmart.com/es-sv/busqueda?q=${encodeURIComponent(q)}`;
  const cuerpo = [{ account_id: "7024", auth_key: env.PRICESMART_KEY, domain_key: "pricesmart_bloomreach_io_es",
    fl: "pid,title,brand,slug,currency,fractionDigits,availability_SV,price_SV,inventory_SV,thumb_image",
    fq: [], q, request_id: Date.now(), rows: MAX, search_type: "keyword", start: 0, url: pagina, view_id: "SV" }];
  const r = await pedir("https://www.pricesmart.com/api/br_discovery/getProductsByKeyword", "application/json",
    { method: "POST", body: JSON.stringify(cuerpo), headers: { "content-type": "application/json" } });
  const j = await r.json(), o = Array.isArray(j) ? j[0] : j;
  return (o?.response?.docs || [])
    .filter(d => String(d.availability_SV) === "true" && Number(d.price_SV) > 0)
    .map(d => ({ id: String(d.pid), nombre: d.title, marca: d.brand || "", precio: Number(d.price_SV) / 10 ** (d.fractionDigits ?? 2), url: pagina, img: foto(d.thumb_image) }));
}

// Superea: su propio buscador usa Algolia con la clave pública de solo búsqueda que el sitio entrega a todo visitante.
// Bodega 1 es la que el sitio usa cuando no hay dirección elegida; el tamaño viene aparte en "grammage".
const SUPEREA = { app: "0L9N281WRT", clave: "6d8f296718166bdcfd63f9983931d63d", indice: "prod_SV_articles", bodega: 1 };
async function superea(q) {
  const p = new URLSearchParams({ query: q, hitsPerPage: String(MAX), filters: `visible_in_wh_ids:${SUPEREA.bodega}`,
    attributesToRetrieve: "id,name,slug,brand_name,final_price,available_balance,is_always_available,grammage,image_url" });
  const r = await pedir(`https://${SUPEREA.app.toLowerCase()}-dsn.algolia.net/1/indexes/${SUPEREA.indice}?${p}`, "application/json",
    { headers: { "x-algolia-application-id": SUPEREA.app, "x-algolia-api-key": SUPEREA.clave } });
  return ((await r.json()).hits || [])
    .filter(h => Number(h.final_price) > 0 && (Number(h.is_always_available) === 1 || Number(h.available_balance) > 0) && h.slug)
    .map(h => ({ id: String(h.id ?? h.objectID), nombre: !tamano(h.name) && h.grammage ? `${h.name} ${h.grammage}` : h.name,
      marca: h.brand_name || "", precio: Number(h.final_price), url: `https://superea.sv/productos/${encodeURIComponent(h.slug)}`, img: foto(h.image_url) }));
}

// Equivalencias aprobadas (scraper/equivalencias.json en GitHub): al buscar por código, el producto exacto de cada tienda
// que la persona confirmó. Se guardan 10 minutos; si no se pueden leer, se sigue sin ellas.
const EQUIVALENCIAS = "https://raw.githubusercontent.com/ivancortez0908-eng/Precio_Canasta/main/scraper/equivalencias.json";
async function equivalencias(env) {
  try {
    const r = await pedir(env.EQUIVALENCIAS_URL || EQUIVALENCIAS, "application/json", { cf: { cacheTtl: 600 } });
    const j = await r.json();
    return Array.isArray(j) ? j.filter(g => Array.isArray(g)) : [];
  } catch { return []; }
}
// Selectos cambia el ?keyword= según la búsqueda: se compara por productId; en las demás, el enlace sin parámetros
const normUrl = u => { const m = String(u || "").match(/productId=(\d+)/); return m ? "id:" + m[1] : String(u || "").split("?")[0].replace(/\/+$/, "").toLowerCase(); };
const mismoProducto = (m, x) => (!!m.id && String(m.id) === String(x.id)) || (!!m.url && normUrl(m.url) === normUrl(x.url));
// Walmart, Despensa de Don Juan y Maxi Despensa comparten catálogo: el mismo ID es el mismo producto en las tres
const VTEX = new Set(["Walmart", "Despensa de Don Juan", "Maxi Despensa"]);
const mismaTienda = (a, b) => a === b || (VTEX.has(a) && VTEX.has(b));

// Para agregar una farmacia u otra tienda: escribe una función igual a las de arriba y agrégala aquí.
const TIENDAS = { "Walmart": vtex("https://www.walmart.com.sv"), "Despensa de Don Juan": vtex("https://www.ladespensadedonjuan.com.sv"),
  "Maxi Despensa": vtex("https://www.maxidespensa.com.sv"), "Super Selectos": selectos, "Superea": superea, "PriceSmart": pricesmart };

// ---- aportes: el sitio envía comparaciones confirmadas y se crea una issue en GitHub para revisarlas ----
const limpio = (t, n) => String(t ?? "").replace(/[\u0000-\u001f`<>@|\\\[\]]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
function validar(grupos) {
  if (!Array.isArray(grupos) || !grupos.length || grupos.length > 10) return null;
  const out = [];
  for (const g of grupos) {
    if (!Array.isArray(g) || g.length < 2 || g.length > 6) return null;
    const grp = [];
    for (const x of g) {
      if (!x || !Object.keys(TIENDAS).includes(x.tienda)) return null;
      const id = limpio(x.id, 40), url = /^https:\/\/[\w./?=&%:#~+-]{3,300}$/.test(x.url || "") ? x.url : "";
      if (!id && !url) return null;
      grp.push({ tienda: x.tienda, id, url, nombre: limpio(x.nombre, 150) });
    }
    out.push(grp);
  }
  return out;
}
async function aporte(req, env, ctx, salida) {
  if (!env.GITHUB_TOKEN_APORTES) return salida({ error: "Los aportes no están activados." }, 501);
  if (env.ORIGEN_PERMITIDO && env.ORIGEN_PERMITIDO !== "*" && req.headers.get("Origin") !== env.ORIGEN_PERMITIDO) return salida({ error: "Origen no permitido" }, 403);
  const texto = await req.text();
  if (texto.length > 20000) return salida({ error: "Aporte demasiado grande." }, 413);
  let grupos; try { grupos = validar(JSON.parse(texto)?.grupos); } catch { grupos = null; }
  if (!grupos) return salida({ error: "Formato de aporte no válido." }, 400);
  const llave = new Request("https://canasta.cache/aporte/" + (req.headers.get("CF-Connecting-IP") || "?"));
  const hayCache = typeof caches !== "undefined";
  if (hayCache && await caches.default.match(llave)) return salida({ error: "Espera unos minutos antes de enviar otro aporte." }, 429);
  const tabla = (g, i) => [`### Comparación ${i + 1}`, "", "| Tienda | Producto | Enlace |", "|---|---|---|",
    ...g.map(x => `| ${x.tienda} | ${x.nombre || x.id} | ${x.url ? `[ver producto](${x.url})` : "—"} |`), ""].join("\n");
  const cuerpo = ["Aporte enviado desde el sitio.", "",
    "**Para aplicarlo a la base:** revisa que cada tabla sea el mismo producto y agrega la etiqueta `aprobado`.",
    "**Para descartar una comparación:** antes de poner la etiqueta, edita la issue y borra su sección completa (el título «Comparación N» y su tabla). Solo se aplican las que sigan en la issue; el JSON del final no se toca.",
    "**Para rechazarlo todo:** ciérralo como *not planned*.", "",
    ...grupos.map(tabla), "<details><summary>JSON (lo usa la automatización)</summary>", "", "```json", JSON.stringify(grupos, null, 1), "```", "", "</details>"].join("\n");
  const r = await fetch(`https://api.github.com/repos/${env.GITHUB_REPO || "ivancortez0908-eng/Precio_Canasta"}/issues`, {
    method: "POST",
    headers: { authorization: `Bearer ${env.GITHUB_TOKEN_APORTES}`, accept: "application/vnd.github+json", "user-agent": UA, "x-github-api-version": "2022-11-28", "content-type": "application/json" },
    body: JSON.stringify({ title: `Aporte de equivalencias (${grupos.length}) ${new Date().toISOString().slice(0, 10)}`, body: cuerpo })
  });
  if (!r.ok) return salida({ error: "GitHub respondió " + r.status }, 502);
  const i = await r.json();
  if (hayCache) ctx.waitUntil(caches.default.put(llave, new Response("1", { headers: { "cache-control": "max-age=600" } })));
  return salida({ ok: true, numero: i.number, url: i.html_url });
}

// ---- servidor ----
export default {
  async fetch(req, env, ctx) {
    const permitido = env.ORIGEN_PERMITIDO || "*";   // en Cloudflare: Settings → Variables → ORIGEN_PERMITIDO
    const origen = req.headers.get("Origin");
    const cors = { "access-control-allow-origin": permitido === "*" ? "*" : permitido, "vary": "Origin" };
    const salida = (obj, status = 200, extra = {}) => new Response(JSON.stringify(obj),
      { status, headers: { "content-type": "application/json; charset=utf-8", ...cors, ...extra } });

    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...cors, "access-control-allow-methods": "GET, POST", "access-control-allow-headers": "content-type" } });
    if (permitido !== "*" && origen && origen !== permitido) return salida({ error: "Origen no permitido" }, 403);
    if (req.method === "POST") return aporte(req, env, ctx, salida);

    const params = new URL(req.url).searchParams;
    const crudo = (params.get("ean") || "").replace(/\D/g, ""), ean = params.has("ean") ? gtin(crudo) : "";
    if (params.has("ean") && !ean) return salida({ error: "El código de barras no es válido: revisa los números." }, 400);
    let q = (params.get("q") || "").replace(/\s+/g, " ").trim();
    if (!ean && (q.length < 2 || q.length > 60)) return salida({ error: "Escribe entre 2 y 60 caracteres." }, 400);

    const solo = (params.get("tiendas") || "").split(",").map(x => x.trim()).filter(Boolean);
    const nombres = Object.keys(TIENDAS).filter(n => (!solo.length || solo.includes(n)) && (n !== "PriceSmart" || env.PRICESMART_KEY));
    const fresco = params.has("fresh");   // ?fresh=1 salta la caché (para diagnosticar)
    const hayCache = typeof caches !== "undefined";
    const llave = new Request("https://canasta.cache/" + (ean ? "ean/" + ean : encodeURIComponent(sinAcento(q))) + "/" + nombres.join(","));
    if (hayCache && !fresco) { const hit = await caches.default.match(llave); if (hit) return salida(await hit.json(), 200, { "x-cache": "HIT" }); }

    // Consulta varias tiendas a la vez; una que falla no detiene a las demás
    const tiendas = {}, resultados = [];
    const correr = async (lista, f, extra = {}) => (await Promise.allSettled(lista.map(async n => {
      const t0 = Date.now();
      try { return { v: await f(n), ms: Date.now() - t0 }; }
      catch (e) { e.ms = Date.now() - t0; throw e; }
    }))).forEach((r, i) => {
      if (r.status === "fulfilled") { tiendas[lista[i]] = { ok: true, n: r.value.v.length, ms: r.value.ms }; r.value.v.forEach(x => resultados.push({ ...fila(lista[i], x), ...extra })); }
      else tiendas[lista[i]] = { ok: false, error: String(r.reason?.message || r.reason).slice(0, 80), ms: r.reason?.ms };
    });
    let nombre = null;
    if (ean) {
      // 1) Por código en las tiendas que lo publican (con 13 cifras si se escaneó un UPC de 12)
      const conCodigo = nombres.filter(n => TIENDAS[n].porCodigo);
      await correr(conCodigo, async n => {
        const v = await TIENDAS[n]("", env, crudo);
        return v.length || crudo.length >= 13 ? v : TIENDAS[n]("", env, crudo.padStart(13, "0"));
      }, { porCodigo: true });
      nombre = resultados[0]?.nombre || null;
      // 2) Equivalencias aprobadas de ese producto: en cada tienda se busca el producto exacto que la persona confirmó
      const porCodigo = resultados.filter(x => x.porCodigo);
      const confirmados = (porCodigo.length ? await equivalencias(env) : [])
        .filter(g => g.some(m => porCodigo.some(x => mismaTienda(x.tienda, m.tienda) && (x.tienda === m.tienda ? mismoProducto(m, x) : !!m.id && String(m.id) === String(x.id))))).flat()
        .filter(m => m && nombres.includes(m.tienda) && !resultados.some(x => x.tienda === m.tienda));
      const conEquiv = [...new Set(confirmados.map(m => m.tienda))];
      if (conEquiv.length) await correr(conEquiv, async n => {
        const out = [];
        for (const m of confirmados.filter(m => m.tienda === n)) {
          let clave = ""; try { clave = new URL(m.url).searchParams.get("keyword") || ""; } catch {}
          const busca = sinTilde(clave || m.nombre || "").replace(/\s+/g, " ").trim().slice(0, 60);
          const x = busca.length >= 2 ? (await TIENDAS[n](busca, env)).find(x => mismoProducto(m, x)) : null;
          if (x && !out.some(o => o.id === x.id)) out.push(x);
        }
        return out;
      }, { porEquivalencia: true });
      // 3) Con el nombre encontrado, en las demás tiendas y en las que no tenían el código ni una equivalencia
      q = nombre ? sinTilde(nombre).replace(/\s+/g, " ").trim().slice(0, 60) : crudo;
      const resto = nombres.filter(n => !resultados.some(x => x.tienda === n));
      if (nombre && resto.length) {
        resto.forEach(n => delete tiendas[n]);
        await correr(resto, n => TIENDAS[n](q, env));
      }
    } else await correr(nombres, n => TIENDAS[n](q, env));
    const omitidas = Object.keys(TIENDAS).filter(n => !nombres.includes(n) && !solo.length).map(n => n + (n === "PriceSmart" ? " (falta la variable PRICESMART_KEY)" : ""));
    const cuerpo = { version: VERSION, q, ...(ean ? { ean, nombre } : {}), generado: new Date().toISOString(), tiendas, omitidas, resultados };
    // Solo se guarda en caché si TODAS las tiendas respondieron: un fallo pasajero no debe repetirse 10 minutos
    if (hayCache && resultados.length && Object.values(tiendas).every(t => t.ok)) ctx.waitUntil(caches.default.put(llave,
      new Response(JSON.stringify(cuerpo), { headers: { "content-type": "application/json", "cache-control": "max-age=600" } })));
    return salida(cuerpo, 200, { "x-cache": "MISS", "x-version": VERSION });
  }
};
