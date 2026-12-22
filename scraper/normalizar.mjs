// Utilidades para entender tamaños y comparar nombres entre tiendas
export const norm = s => (s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

const RE = /(?<![\d.,])(?:(\d+)\s*[x×]\s*)?(\d+(?:[.,]\d+)?)\s*(kg|kilos?|grs?|gramos?|g|lbs?|libras?|floz|onzas?|oz|ml|lts?|litros?|l|gal(?:on(?:es)?)?)(?![a-z])/i;
const RE_UD = /(\d+)\s*(unidades|und|uds?|pzas?|piezas)(?![a-z])/i;

// Papel higiénico, toallas, servilletas: «24 Rollos», «6rollos», «24R» cuentan rollos; «2 Pack», paquetes;
// «48H» o «100 Hojas», hojas (solo si no dice rollos, unidades ni paquetes: «1000 Hojas - 4 Rollos» = 4 rollos)
const RE_ROLLO = /(\d+)(?:\s*rollos?|r)(?![a-z])/i;
const RE_PACK = /(\d+)\s*(?:pack|pk)(?![a-z])/i;
const RE_HOJAS = /(\d+)(?:\s*hojas|h)(?![a-z])/i;
// Cuántos envases dice el nombre: «2 Pack», «6pk», «pack 2 Uds», «3 unidades»
const cuantos = t => { const m = t.match(/(\d+)\s*-?\s*(?:pack|pk)(?![a-z])/i) || t.match(/\bpack\s*(\d+)\s*(?:uds?|unidades|und)(?![a-z])/i) || t.match(/(\d+)\s*(?:unidades|und|uds?)(?![a-z])/i); return m ? +m[1] : 0; };
function conv(v, u) {
  u = u.toLowerCase();
  if (/^(kg|kilos?)$/.test(u)) return v > 60 ? { q: v, u: "g" } : { q: v * 1000, u: "g" };   // "802 kg" en un quitamanchas es 802 g
  if (/^(g|grs?|gramos?)$/.test(u)) return { q: v, u: "g" };
  if (/^(lbs?|libras?)$/.test(u)) return { q: v * 453.592, u: "g" };
  if (/^(oz|onzas?)$/.test(u)) return { q: v * 28.3495, u: "g" };           // onza de peso
  if (u === "floz") return { q: v * 29.5735, u: "ml" };                    // onza líquida
  if (/^(l|lts?|litros?)$/.test(u)) return v > 50 ? { q: v, u: "ml" } : { q: v * 1000, u: "ml" };
  if (u === "ml") return { q: v, u: "ml" };
  if (/^gal/.test(u)) return { q: v * 3785.41, u: "ml" };
  return null;
}

// Superselectos escribe 1 816 g (miles con espacio): lo convertimos a 1816 g
export const limpiaTam = t => (t || "")
  // Onza líquida («fl oz», «fl. oz», «onzas líquidas», «oz líq») → «floz», que se convierte a ml; «oz» u «onzas» solas son de peso
  .replace(/(\d+(?:[.,]\d+)?)\s*(?:fl\.?\s*oz\.?|onzas?\s+l[ií]quidas?|oz\.?\s*l[ií]q(?:uidas?)?\.?)(?![a-z])/gi, "$1 floz")
  .replace(/(?<![\w.,])(\d{1,3})\s(\d{3})(?=\s*(?:g|gr|grs|gramos|ml)(?![a-z]))/gi, "$1$2")
  .replace(/(?<![\w.,])(\d{1,3}),(\d{3})(?=\s*(?:g|gr|grs|gramos|ml)(?![a-z]))/gi, "$1$2")   // 1,200 g -> 1200 g        // 1 816 g  -> 1816 g
  .replace(/(?<![\w.,])(\d{1,3})\s(\d{3})(?=\s*(?:kg|kilos?|lts?|litros?|l)(?![a-z]))/gi, "$1.$2") // 2 500 kg -> 2.500 kg
  .replace(/\s+/g, " ");

// "Frijol rojo 2 lb" -> { q: 907, u: "g" }; "Cerveza 6 x 355 ml" -> { q: 2130, u: "ml" }
export function parseTamano(nombre) {
  const t = limpiaTam(nombre).normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const mp = t.match(/(\d+)\s*(?:unidades|unidad|uds?|und)\s*\/\s*(\d+(?:[.,]\d+)?)\s*(kg|kilos?|grs?|gramos?|g|lbs?|libras?|floz|onzas?|oz|ml|lts?|litros?|l)(?![a-z])/i);
  if (mp) { const c = conv(parseFloat(mp[2].replace(",", ".")), mp[3]); if (c) return { q: Math.round(c.q * +mp[1]), u: c.u }; }
  const m = t.match(RE);
  if (m) {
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

// Precio por libra / litro / unidad, para comparar presentaciones distintas
export function precioUnitario(precio, q, u) {
  if (!q) return null;
  if (u === "g") return { pu: precio / (q / 453.592), pl: "lb" };
  if (u === "ml") return { pu: precio / (q / 1000), pl: "L" };
  return { pu: precio / q, pl: "ud" };
}

const VACIAS = new Set("de la el los las con en y para por del al un una bolsa caja paquete".split(" "));
// Clave para decidir si dos productos de tiendas distintas son "el mismo"
export function claveNombre(it) {
  if (!it.q) return null;
  const marca = norm(it.marca).replace(/[^a-z0-9]/g, "");
  const sinTam = norm(limpiaTam(it.nombre)).replace(RE, " ").replace(RE_ROLLO, " ").replace(RE_UD, " ").replace(/docena/g, " ");
  const toks = [...new Set(sinTam.replace(/[^a-z0-9ñ ]/g, " ").split(/\s+/)
    .filter(w => w && !VACIAS.has(w) && w !== marca && !(marca && marca.includes(w) && w.length > 2)))].sort();
  if (!marca && toks.length < 3) return null; // muy poco para asegurar equivalencia
  return `${marca}|${toks.join(" ")}|${it.q}${it.u}`;
}
