---
name: interfaz-canasta
description: Guía de diseño de la interfaz de Canasta SV (solo modo claro) (index.html, app.js). Úsala antes de agregar o cambiar menús, pestañas, botones, tablas, cuadros, mensajes o estilos del sitio, para que todo siga la misma estructura, posiciones y textos.
---

# Interfaz de Canasta SV

<!-- No escribir el signo de dólar seguido de un número en este archivo: al usar /interfaz-canasta se reemplaza por el pedido. -->

Sitio estático, sin compilación ni librerías: los estilos viven en el `<style>` de `index.html` y el comportamiento en `app.js`. Antes de crear algo nuevo, **reutiliza un componente de esta guía**. Si de verdad falta uno, agrégalo aquí también.

## 1. Colores y apariencia

Usa siempre las variables de `:root`; nunca colores sueltos (salvo el amarillo de oferta aplicada).

**El sitio es solo de modo claro**, aunque el dispositivo esté en modo oscuro: `:root` y `<meta name="color-scheme">` declaran `light`. No agregues `@media (prefers-color-scheme:dark)` ni colores oscuros.

| Variable | Uso |
|---|---|
| `--bg` | fondo de la página y de campos de búsqueda |
| `--surf` | tarjetas, tablas, barra superior, cuadros |
| `--ink` / `--mute` | texto principal / secundario |
| `--line` | separadores de tabla y tarjetas |
| `--borde` | borde de campos (búsqueda, selectores, cantidad): contraste ≥ 3:1 |
| `--marca` / `--marcaHov` | verde de marca (`#0a6e37`, ≥ 4.5:1 sobre todos los fondos): logo, pestaña activa, foco, marcas de producto y fondo del botón principal `.pri` (texto blanco) / al pasar el mouse |
| `--btn` / `--hov` | botón normal / al pasar el mouse |
| `--best` / `--bestInk` | celda más barata |
| `--warn` | acciones que borran y avisos (`#b01433`, ≥ 4.5:1 también sobre botones grises) |
| `--v` `--a` `--r` | semáforo: verde, amarillo, rojo (decorativos: siempre acompañados de texto) |
| `--sh` | sombra de tarjetas |
| `--cCarnes`/`--cCarnesT` … `--cOtros`/`--cOtrosT` | categorías: fondo suave y texto oscuro (contraste ≥ 5.7:1). Se usan con `data-c="<categoría>"`, que define `--cf`/`--ct` |
| `--velo` | fondo opaco de la guía de uso (alrededor del elemento resaltado) |

- Todo texto nuevo debe tener contraste ≥ 4.5:1 con su fondo; compruébalo antes de elegir un color.
- Paleta propia de comparador (verde = ahorro), neutral frente a las tiendas: no uses el rojo de Selectos ni el azul y amarillo de Walmart como color de marca. El verde de marca va en navegación y botones; el verde claro `--best` con ✓ queda solo para el precio más barato.
- Letra: `system-ui`, 15 px (en celular, campos y selectores a 16 px para que Safari no haga zoom). Títulos de tarjeta `h2` 1.25rem; textos de apoyo `.msg` en `--mute`.
- Esquinas: tarjetas y tablas 8 px, botones 6 px, búsqueda y etiquetas redondas (999px).

## 2. Estructura de la página (no cambiar el orden)

```
header.top (fija, 56 px; 52 px en celular)
 ├─ h1.brand  logo (canasta en SVG) + «Canasta SV» (único h1)
 ├─ nav.tabs  [ícono] Buscar | [ícono] Mi lista [.badge n] | [ícono] Grupos [.badge n] | [ícono] Historial   ← centradas; en celular, barra fija abajo
 └─ .sp > button#guiabtn.guiabtn  «Cómo funciona» (en celular «Guía»), arriba a la derecha
main (todo el ancho, 16 px de margen lateral)
 ├─ p.msg.intro   una línea que explica el sitio
 ├─ #p1 Buscar (página principal):
 │    form#fbuscar.controls (#q · button#escanear.scanbtn (código de barras) · «Buscar en las tiendas» button#buscarbtn.pri) → #fecha («Catálogo actualizado al 22 de octubre.», nada más)
 │    → div#cats.cats (role=group «Filtrar por categoría»): «Todo» + las categorías con productos; filtra el catálogo y los resultados de las tiendas
 │    → form#ffiltro.cfiltros: filtros «Contiene / No contiene» + palabra; se suman y aplican al catálogo y a las tiendas
 │    → section#secofertas.ofertas, solo con el buscador vacío y si hay data/ofertas.json: .subbarra (h2 «Ofertas vigentes» · .filtros: #otipo · #otienda) → #ocount
 │         → div#oslides.slides (carrusel: article.slide, se desliza de lado dentro del recuadro) → .opag (‹ #oprev · #opag «1–4 de N» · › #onext)
 │    → section#secvivo, tras buscar en las tiendas: .subbarra (.titulo: h2 «En las tiendas ahora» + button#infov.infobtn «!» · #ordv) → #estvb (solo buscando, error o sin resultados)
 │         → #infopanel plegable (#estv con tiendas, resultados y hora · #ocultos con «Mostrar todos» · aviso) → .wrap>table#tv / #mvivo
 │    → section#seccat: .subbarra (h2#cattit · .filtros: casilla #comp «2 o más tiendas» / «2+ tiendas» en celular · #ord, por defecto «Mayor diferencia») → #count → .wrap>table#tabla / #mcat → «Mostrar más»
 ├─ #p2 Mi lista:  .controls.listas (#lsel · «Actualizar precios» .pri · .menu «⋯») → #favmsg → #favresumen → #favest → .wrap.solo-escritorio>table#tfav
                    → #mfav (lista compacta, solo celular) → section.cart#favres
 ├─ #p3 Grupos: .controls.listas (#gsel · .menu «⋯» Renombrar | Eliminar) → #gmsg → section.cart#gres (lo más barato) → .wrap.solo-escritorio>table#tgrupo → #mgrupo
 └─ #p4 Historial: .controls#hctl (#hq · #htienda) → #hmsg (lecturas y cuántos precios cambiaron) → section#hsec: .subbarra (h2#htit · #hver Con cambios/Subieron/Bajaron/Todos · #hord) → #hcount → .wrap.solo-escritorio>table#thist / #mhist → «Mostrar más» #hmas
section#ayuda.ayuda   pregunta de aportes, al pie, solo cuando aplica
footer#foot           fecha y origen de los datos
dialog#dlista         «Guardar en una lista»
dialog#dscan          «Escanear código de barras»: cámara (.scancaja con video y línea roja), estado #scanest y campo para escribir el código
dialog#guia.guia      guía de uso por pasos (pantalla completa, encima de todo)
section#imprimir      hoja para PDF; solo visible al imprimir
```

- Un solo buscador: al escribir filtra el catálogo; Enter o «Buscar en las tiendas» consulta cada tienda (`vivo`). No vuelvas a separar Catálogo y En vivo en pestañas.
- Pestañas: ícono SVG en línea (`stroke: currentColor`, `aria-hidden`) + una o dos palabras; nada de emojis. Hay cuatro pestañas (Buscar, Mi lista, Grupos, Historial), el máximo: en celular no caben más en la barra de abajo. Una pestaña nueva iría **al final** de `nav.tabs`, con su panel `#pN` y `hidden`. Actualiza `pestana()`, las flechas del teclado (`onkeydown` de `.tabs`) y deja `role="tab"`/`aria-selected`.
- No agregues menús desplegables a la barra superior: cuatro pestañas como máximo; lo demás va dentro del panel.
- Títulos de sección dentro de un panel: `.subbarra` con `h2` (1rem, seminegrita: nunca más grande que «Canasta SV») a la izquierda y sus filtros a la derecha, compactos: `label.chk` y `select` como etiquetas redondas con borde, de ancho automático (en celular, en una fila bajo el título, 44 px de alto y 16 px de letra). Opciones de orden en dos o tres palabras.
- La página principal lleva poco texto: sin sugerencias ni tarjetas extra; lo que hay que explicar va en la guía de uso. Si se buscó en las tiendas y el catálogo no tiene resultados, la sección del catálogo se oculta.

- Los `id` que usa `app.js` no se renombran sin cambiar también `app.js` y las pruebas.

## 3. Posiciones dentro de cada panel

Siempre de arriba abajo: **controles → estado → tabla → resumen**.

- **Barra de controles** (`.controls`, tarjeta en fila que se acomoda en móvil): primero lo que se escribe o elige (búsqueda, selector), después los botones.
- **Orden de botones** en una barra: lo que se elige a la izquierda, luego la acción principal (`.pri`, la única rellena de verde) y al final el menú «⋯» con las secundarias; dentro del menú, las que borran (`.rm`, rojas) van en el último grupo. Ejemplo real (Mi lista): «[lista] · Actualizar precios · ⋯» con «Nueva lista · Renombrar lista | Descargar PDF · Descargar Excel | Vaciar lista · Eliminar lista».
- Si una barra pasa de 3 botones, las acciones secundarias van al menú «⋯»; no las partas en dos barras.
- **Estado** (`p.msg` con `id`): justo debajo de la barra; dice qué pasó, en una frase («Buscando “leche” en las tiendas…», «No respondieron: …. Puedes reintentar.»).
- **Resumen** (`section.cart` con `h2`): debajo de la tabla, como la «Comparación de tu compra».
- Acciones de una fila van **en la primera columna** (fija), bajo el nombre: cantidad `.stp` (− número +), «Quitar» (`.rm`) y «Consultar tiendas» (`.retry`). Así se ven aunque haya muchas tiendas.

## 4. Componentes

| Necesito… | Usa |
|---|---|
| tarjeta con controles | `div.controls` (o `form.controls` si hay búsqueda con Enter) |
| tarjeta con título | `section.cart` + `h2` |
| tabla | `div.wrap > table`: encabezado y primera columna fijos, desplazamiento horizontal dentro del recuadro. Compacta (no se estira, números centrados). Encabezados con `enc(tabla, col, texto, tipo)` en `app.js`: clic ordena (`tipo` «n» o «t»; vacíos al final) y el borde `.asa` ajusta el ancho (doble clic = automático); filas con `ordenarTabla` antes de cortar la página y `aplicarAnchos(tabla)` después de pintar |
| botón principal (uno por barra) / normal / que borra / pequeño de fila | `button.pri` / `button` / `button.rm` / `button.retry` |
| texto solo para lectores de pantalla | `span.vh` |
| etiqueta tienda + precio (celular) | `chip(tienda, precio, mejor, extra, url)` en `app.js` |
| renglón compacto (celular) | `article.mitem > button.mcab[data-a=abrir][aria-expanded]` con `.mnom`, `.mcant`, `.mprecios > .chip` y, abierto, `.mdet` |
| cantidad | `span.stp` con `button[data-a=menos]`, `input.qty`, `button[data-a=mas]` (1 a 99) |
| seleccionar varios | `input.sel` con `casillaSel()` junto al nombre (en celular, dentro de `.macc` con la ☆); `casillaTodos()` en el encabezado selecciona lo visible; fila `tr.elegida`. Barra `div#selbar.selbar` fija abajo (en celular, sobre las pestañas): «N seleccionado(s) · Quitar selección · Agregar a una lista · Agrupar variantes (`.pri`)»; la lista abre `dialog#dlista` en modo varios (solo agrega) y agrupar abre `dialog#dgrupo`: «Grupo nuevo» primero y elegido, con el campo de nombre ya enfocado y el nombre sugerido seleccionado (Enter = «Crear grupo»); luego «Agregar a «grupo»» por cada grupo (oculta el nombre y el botón dice «Agregar al grupo»). El menú «⋯» de Grupos: «Nuevo grupo · Renombrar grupo | Eliminar grupo» |
| descargar resultados | `button.expbtn` «Descargar Excel» (en celular «Excel», con `aria-label` completo) al final de los filtros de la `.subbarra`, con aspecto de etiqueta redonda; oculto si no hay resultados |
| filtros de texto | `form#ffiltro.cfiltros` debajo de `#cats`: `select#ftipo` (Contiene / No contiene) + `input#ftexto` + «Agregar filtro»; cada filtro es `button.fchip` (`.no` en rojo para «no contiene») con ✕ y `aria-label` «Quitar filtro: …». En celular, en una sola fila |
| copiar enlace del producto | `botonCopiar(url, nombre, tienda)` en `app.js`: `button.copiar` de solo ícono junto al precio (tablas de Buscar y `#mvivo` en celular). El clic lo atiende `copiarEnlace(e)`: cambia a ✓ y `#copiaest` anuncia «Enlace copiado». Sin enlace no se dibuja |
| favorito | `button.star` con `aria-pressed` y ☆/★; abre `dialog#dlista` |
| contador en pestaña | `span.badge` (verde, texto blanco) |
| foto de producto | `foto(url, categoría)` en `app.js`: `img.foto` de 48 px (52 px en celular), fondo blanco, borde `--line`, `object-fit:contain`, `alt=""` (el nombre va al lado), `loading="lazy"`, `referrerpolicy="no-referrer"`. Sin foto o si falla: `span.foto.sin` del tono de su categoría. En tablas, dentro de `.pfila` a la izquierda del nombre; en celular, primera columna de `.mfila.confoto` / `.mcab.confoto` |
| etiqueta pequeña | `.tag` (criterio de unión), `.store` (nombre de tienda), `.marca` (marca, verde), `.cat[data-c]` (categoría con su tono suave; «Otros» no se marca) |
| filtro por categoría | `div#cats.cats > button[data-c][aria-pressed]` con el tono de la categoría; la elegida lleva borde del color del texto y «✓» (no solo color). Una a la vez; «Todo» (`data-c=""`) con borde gris. En celular, una fila que se desliza de lado (44 px de alto) |
| precio más barato | `td.best` con `barato(html)` (✓ visible + «(más barato)» en `.vh`); nunca solo el color verde |
| sin dato | `td.na` con texto («Sin coincidencia», «Tienda sin respuesta», «Descartado por ti»); nunca cero dólares |
| oferta | `small.promo` («Oferta 2 x … · lleva 2 para aplicarla»), `small.promo.si` cuando ya se aplica, `small.antes`: precio anterior tachado (`<s>`) y al lado el descuento en verde («−20 %», redondeado; se omite si es menor de 1 %) |
| fecha y origen | `small.f` («al 20/10 · Elegido por ti») y `small.product-source` |
| elegir otra opción | `details.opciones[data-fav][data-store] > summary + select` + `button.retry[data-a=opciones]` «Buscar más opciones»; en la tabla dentro de la celda, en celular en `.msel` a todo el renglón. Sigue abierto aunque lleguen precios, y la lista no se redibuja mientras el selector tiene el foco |
| semáforo | `.totals > .tot.v|.a|.r` con `.dot`, `.tn`, `b`, `.tl` y la `.leyenda` |
| menú de acciones | `.menu > button.menubtn#…[aria-haspopup=menu][aria-expanded]` (tres puntos en SVG, `aria-label`) + `div.menu-lista[role=menu]` con `.grupo[role=group]` y `button[role=menuitem]`; abre hacia abajo alineado a la derecha; se cierra al elegir, con Esc (vuelve el foco al botón), tocando fuera o con Tab; flechas, Inicio y Fin para moverse. Grupos vacíos se ocultan (`hidden`) |
| código de barras | `button.scanbtn` (ícono de barras, `aria-label`) abre `dialog#dscan`; la cámara se apaga al leer, al cerrar o al salir. Sin lector (`BarcodeDetector`) o sin permiso, se explica y se ofrece escribir el código. En los resultados, `.tag` «Mismo código de barras» o «Coincide por nombre y tamaño» |
| detalles plegables | `button.infobtn` «!» (círculo discreto de 24 px, borde verde fino; abierto, relleno; en celular, área táctil de 44 px con borde transparente) con `aria-expanded`/`aria-controls` y `aria-label` «Detalles de la búsqueda» → `div.infopanel[hidden]`. A la vista quedan solo los resultados; el detalle técnico (tiendas, conteos, hora, ocultos, avisos) va en el panel |
| carga del catálogo | `div#cargando.cargando` (`role="status"`) fijo al centro de la pantalla: círculo giratorio `.giro` (quieto con movimiento reducido) + «Espere…» y «Cargando el catálogo»; no bloquea la página y se oculta al cargar o fallar |
| cuadro emergente | `<dialog>` con `h2`, contenido y botón «Listo» al final; `showModal()`. Si el cuadro cambia datos (p. ej. «Guardar en una lista»), los cambios quedan pendientes y al final, a la derecha, van «Cancelar» y «Guardar» (`.pri`); Esc equivale a Cancelar |
| texto plegable | `details > summary` |
| guía de uso | `GUIA` en `app.js`: cada paso con título `t`, texto `x`, elemento `el()` y estado (`tab`, `q` búsqueda de ejemplo, `dlg` cuadro de listas, `nombre`). `dialog#guia` con `.guia-luz` (hueco con sombra `--velo` sobre el elemento) y `.guia-tarjeta` con `.guia-flecha` que lo señala; sin elemento visible, al centro. «Salir de la guía · Anterior · Siguiente/Terminar»; Esc sale. La guía solo muestra: no marca casillas ni crea listas, y al salir deja la búsqueda, la pestaña y el desplazamiento como estaban. Si agregas una parte importante a la página, agrega su paso |
| slides | `div.slides` (grid en columna con ancho fijo por slide (`max(210px, …/4)`: con `minmax` las columnas se encogen y caben todas), `overflow-x:auto`, `scroll-snap`; 4 a la vista en escritorio, 82 % del ancho en celular para que se vea la orilla de la siguiente) con `article.slide[role=group][aria-roledescription=slide]`; debajo `.opag` con ‹ ›, que se apagan en los extremos, y la posición. Sin cambio automático de slide. Oferta: `.oetq` (amarillo de oferta, texto negro) + `.store`, foto, nombre con enlace, `.oprecio` con `small.antes`, `small.otxt` («Lleva 2 por … · ahorras 17 %») y `small.f` con la fecha |
| aviso al pie | `section.ayuda` (borde izquierdo verde) con botones «Sí / No» |
| cambio de precio | `cambioHist(r)` en `app.js`: `.hsube` (`--warn`, «▲ subió 5.5 %») / `.hbaja` (`--marca`, «▼ bajó 3.0 %») / `.higual`; flecha y texto, nunca solo el color. Evolución con `lineaHist(serie)` (línea en escalones) y las fechas en `details.hfechas` |

## 5. Textos

- Español de El Salvador, tuteo («Marca la ☆…», «Puedes reintentar»). Frases cortas, sin tecnicismos ni inglés.
- Botones con verbo + objeto: «Actualizar precios», «Descargar Excel», «Crear y agregar». Nada de «OK» o «Enviar» a secas.
- Precios con `fmt()` (signo de dólar y 2 decimales); por unidad con `fpu()`; fechas cortas `dd/mm` con `fecha()`.
- Todo texto que venga de una tienda o del usuario pasa por `esc()` antes de ir a `innerHTML`.
- Explica los estados vacíos y los errores con qué hacer después («Aún no tienes favoritos. Marca la ☆…»).

## 6. Móvil y accesibilidad

**Celular (hasta 700 px) = versión compacta:**
- Cada barra de controles va **en una sola fila**: «[selector de lista] · Actualizar · ⋯». Los filtros de una sección también, también a 360 px (teléfonos Android): textos cortos con `.larga`/`.corta` y el `select` puede encogerse.
- En celular los botones muestran una versión corta: la parte larga del texto va en `<span class="larga">` (se oculta) y el botón lleva `aria-label` con el nombre completo («Descargar PDF»). Si el texto lo cambia `app.js`, actualiza también el `aria-label`.
- **Las pestañas van en una barra fija abajo** (60 px + zona segura), con ícono arriba y texto abajo; la activa lleva borde superior verde. El `body` reserva ese espacio con `padding-bottom`. La barra superior queda solo con el logo y el nombre.
- **Ninguna pestaña muestra tablas en el celular** (`.solo-escritorio`): el catálogo usa `#mcat` y los resultados de las tiendas `#mvivo` (`.mlista`, renglones `.mitem > .mfila` con nombre, marca y tamaño, ☆, etiquetas «Tienda $precio» con el más barato primero y precio por unidad).
- Favoritos usa `#mfav`: cada producto es un renglón (`.mitem`) con nombre, cantidad y precios como etiquetas `.chip` **con el nombre de la tienda** y el más barato primero y en verde; las tiendas sin precio se resumen («4 sin precio»).
- Al tocar un renglón se abre su detalle (`.mdet`): marca y presentación, cantidad, Quitar, Consultar tiendas y una fila por tienda (`.mtienda`) con el mismo contenido de la celda de la tabla. El producto abierto (`.mitem.abierto`) lleva franja verde a la izquierda (`--marca`, 5 px), más sombra y más espacio, para que se vea dónde terminan sus tiendas. **Solo un producto abierto a la vez** (`abierto` en `app.js`); tocar el abierto lo cierra. La tabla y la lista compacta salen de los mismos datos (`filas` en `pintarFav`): no dupliques reglas.
- Se oculta la frase de introducción y los totales van en 2 columnas.


- Sin desplazamiento horizontal de la página: las tablas se desplazan dentro de `.wrap`; mantén `min-width:0` en los hijos de `main` y de los paneles.
- En menos de 700 px el botón de búsqueda se acorta a «Buscar» y «Cómo funciona» a «Guía» (`.larga` / `.corta`, con `aria-label` completo).
- Botones de al menos ~32 px de alto; nada que dependa solo del color (el semáforo también dice el texto).
- Todo campo o botón de solo ícono lleva `aria-label`; las pestañas, `role="tab"` y `aria-selected`; mensajes que cambian solos (`#count`, `#estv`, `#favest`, `#favresumen`), `aria-live="polite"`.
- Respeta `:focus-visible` (contorno verde de marca); no lo quites.
- Zonas táctiles: al menos 44 px de alto en celular (botones, campos, selectores, `summary`, ☆) y 24 px en computadora.
- Pestañas: `aria-controls` hacia su panel, paneles con `role="tabpanel"` y `aria-labelledby`; solo la pestaña activa tiene `tabindex="0"`.
- Avisos que no se repiten por fila: lo que vale para toda la lista (p. ej. «No respondieron: …») va una vez en el mensaje de la barra.

## 7. Antes de terminar un cambio de interfaz

1. `node --test tests/canasta.test.cjs`, `node --check app.js`, `node --check comparador.js`, `node --check exportar.js`.
2. `CANASTA_CAPTURAS=<carpeta> node tests/interfaz.cjs` y mira las capturas: escritorio (1440 px), ventana mediana (1000 px) y móvil (390 px).
3. Si cambiaste algo visible, agrega o ajusta una comprobación en `tests/interfaz.cjs`.
4. Revisa que todo siga en modo claro con el dispositivo en modo oscuro, y la hoja de impresión (Descargar PDF) si tocaste colores o tablas.
5. Anota el cambio en `BITACORA.md`.
