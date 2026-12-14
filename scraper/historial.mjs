// Paso 3: historial de precios. No consulta ninguna tienda: solo lee los archivos que acaba de escribir emparejar.mjs
// (data/productos.json y data/productos-1.json) y agrega a data/historial.json el precio de cada producto por tienda
// cuando cambió desde la última actualización. Así el archivo crece poco: un punto por cambio de precio, no por día.
//   node scraper/historial.mjs          agrega la actualización actual
//   node scraper/historial.mjs --git    reconstruye el historial desde las versiones anteriores guardadas en git
import { readFile, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";

const ARCHIVO = "data/historial.json";
// Formato: { actualizado, fechas: ["AAAA-MM-DD", …], tiendas: [nombre, …], p: { "<n.º de tienda>|<id>": [fecha, precio, fecha, precio, …] } }
// donde fecha es la posición en «fechas». La misma clave en app.js (claveHist): ID del producto en la tienda; sin ID, el
// enlace sin dominio ni parámetros (en Selectos, su productId, porque el ?keyword= cambia según la búsqueda).
export const claveHist = (ti, id, url) => {
  if (id) return `${ti}|${id}`;
  const m = String(url || "").match(/productId=(\d+)/);
  const u = m ? "id:" + m[1] : String(url || "").replace(/^https?:\/\/[^/]+/, "").split("?")[0].replace(/\/+$/, "").toLowerCase();
  return u ? `${ti}|${u}` : "";
};

// Precios de una versión del catálogo: { clave: precio }; el n.º de tienda es su posición en h.tiendas
export function preciosDe(h, principal, resto) {
  const out = {};
  if (!principal || principal.ejemplo || !Array.isArray(principal.supers)) return out;
  for (const it of [...(principal.items || []), ...(resto?.items || [])]) for (const e of it.t || []) {
    const tienda = principal.supers[e[0]], p = e[1];
    if (!tienda || !(p > 0)) continue;
    if (!h.tiendas.includes(tienda)) h.tiendas.push(tienda);
    const k = claveHist(h.tiendas.indexOf(tienda), e[7], e[2]);
    if (!k) continue;
    out[k] = Math.round(p * 100) / 100;
  }
  return out;
}

// Agrega una fecha al historial; solo guarda el precio si es nuevo o cambió
export function agregar(h, fecha, precios) {
  if (!fecha || h.fechas.includes(fecha) && h.fechas.at(-1) !== fecha) return h;   // fechas anteriores a la última no se reescriben
  if (h.fechas.at(-1) !== fecha) h.fechas.push(fecha);
  const fi = h.fechas.length - 1;
  for (const [k, p] of Object.entries(precios)) {
    const s = (h.p[k] ??= []), n = s.length;
    if (n && s[n - 2] === fi) s[n - 1] = p;   // la misma fecha otra vez: se corrige su precio
    else if (!n || s[n - 1] !== p) s.push(fi, p);
  }
  h.actualizado = fecha;
  return h;
}

const nuevo = () => ({ actualizado: "", fechas: [], tiendas: [], p: {} });
const leer = async f => { try { return JSON.parse(await readFile(f, "utf8")); } catch { return null; } };

if (import.meta.url === `file://${process.argv[1]}`) {
  let h;
  if (process.argv.includes("--git")) {
    h = nuevo();
    const git = (...a) => execFileSync("git", a, { encoding: "utf8", maxBuffer: 1 << 28 });
    const commits = git("log", "--reverse", "--format=%H", "--", "data/productos.json").split("\n").filter(Boolean);
    for (const c of commits) {
      const ver = f => { try { return JSON.parse(git("show", `${c}:${f}`)); } catch { return null; } };
      const d = ver("data/productos.json");
      if (!d || d.ejemplo) continue;
      agregar(h, d.actualizado, preciosDe(h, d, d.resto ? ver(d.resto) : null));
    }
  } else {
    h = (await leer(ARCHIVO)) || nuevo();
    const d = await leer("data/productos.json");
    agregar(h, d?.actualizado, preciosDe(h, d, d?.resto ? await leer(d.resto) : null));
  }
  await writeFile(ARCHIVO, JSON.stringify(h));
  const cambios = Object.values(h.p).filter(s => s.length > 2).length;
  console.log(`Historial: ${h.fechas.length} fecha(s), ${Object.keys(h.p).length} productos por tienda, ${cambios} con cambios de precio.`);
}
