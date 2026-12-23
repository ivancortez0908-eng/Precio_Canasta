# Canasta SV

Comparador de precios de supermercados de El Salvador. Descarga el catálogo completo de cada tienda en línea, agrupa los productos equivalentes y los muestra lado a lado, con precio por libra, litro o unidad.

## Cómo funciona
1. `scraper/catalogo.mjs` descarga todo el catálogo de cada tienda activa a `data/catalogo/<tienda>.json` (la base de productos).
2. `scraper/emparejar.mjs` agrupa los productos equivalentes entre tiendas y genera `data/productos.json`, que lee la página.
3. `scraper/historial.mjs` guarda en `data/historial.json` los precios que cambiaron (sin consultar las tiendas).
4. `scraper/ofertas.mjs` junta en `data/ofertas.json` las ofertas vigentes de cada tienda (sin consultar las tiendas).
5. Una GitHub Action ejecuta los cuatro pasos todos los días a las 6:00 a. m. de El Salvador (o a mano en **Actions → Actualizar precios → Run workflow**).

## Cómo se decide que dos productos son iguales
1. **Código de barras (EAN):** la señal más confiable. Solo se usa si su dígito de control es correcto y tiene al menos 8 cifras significativas (los códigos internos cortos de productos a granel no se usan).
2. **Marca + nombre + tamaño:** el tamaño se normaliza (1 lb = 454 g, 1 gal = 3785 ml…). La onza de peso («oz», «onzas») vale 28.35 g y la onza líquida («fl oz», «onzas líquidas») 29.57 ml: una lata de «12 fl oz» equivale a una de «355 ml». Si el tamaño o la marca difieren, no se agrupan.
3. **Manual:** `scraper/equivalencias.json` fuerza equivalencias que el algoritmo no detecta:
   ```json
   [[ {"tienda":"Walmart","id":"12345"}, {"tienda":"Super Selectos","id":"678"} ]]
   ```
Cada fila muestra marca, tamaño y la descripción de cada tienda (desplegable “Descripción”) y con qué criterio se unió. Lo que no se pudo emparejar aparece en una sola tienda (desmarca “Solo productos en 2 o más tiendas” para verlo).

## Marca y descripción
- **Walmart** entrega marca y descripción en su catálogo.
- **Super Selectos** no las trae en el listado: la marca se detecta dentro del nombre con la lista `marcas` de `scraper/canasta.json` (agrega ahí las que falten) y no tiene descripción más allá del nombre.

## Tiendas
Se configuran en `scraper/tiendas.mjs`.
- **Super Selectos:** su página entrega el HTML ya armado. El scraper lee páginas de búsqueda (una por cada término de `scraper/canasta.json`) y unas pocas categorías, con 3 segundos de pausa entre peticiones. No descarga todo el catálogo: su `robots.txt` rechaza la extracción masiva. Solo se lee la primera página de cada búsqueda.
- **Walmart**, **Despensa de Don Juan** y **Maxi Despensa:** tiendas VTEX del mismo grupo (Walmart Centroamérica); comparten muchos IDs de producto, pero cada una tiene sus propios precios. Si la consulta directa desde GitHub no devuelve productos, el scraper usa el Worker como puente.
- **Superea:** supermercado solo en línea. Se consulta el índice público de Algolia que usa su propio buscador (la clave de solo búsqueda que el sitio entrega a todo visitante), con la bodega predeterminada del sitio; solo entran productos con precio y existencia. El catálogo usa los términos de `scraper/canasta.json`.
- **Despensa Familiar:** no se incluye porque no tiene tienda en línea en El Salvador.
- **Dollarcity:** no se incluye: su sitio solo muestra departamentos y ubicaciones de tiendas, sin productos ni precios en línea.

Para ampliar la cobertura, agrega términos a `scraper/canasta.json`. Revisa términos de uso y `robots.txt` antes de activar cada tienda.

## Listas de favoritos
Marca la ☆ en un producto del catálogo o de la búsqueda en vivo: se abre **Guardar en una lista**, donde marcas en qué listas va o creas una nueva y confirmas con **Guardar** (**Cancelar** cierra sin cambiar nada). Un producto puede estar en varias listas y cada una guarda su propia cantidad y sus elecciones.

**Varios a la vez:** marca la casilla junto a cada producto (o la del encabezado para todos los que se ven) y usa **Agregar a una lista** en la barra de abajo. Puedes elegir varias listas o crear una nueva. Lo que ya estaba no se repite, y los precios de las demás tiendas se consultan uno por uno.

En la pestaña **Favoritos** eliges la lista que quieres ver y puedes crear otra, renombrarla o eliminarla. Para cada producto la página lo busca en todas las tiendas (usa el Worker de la búsqueda en vivo) y arma el comparativo: precio por tienda, cantidad (1 a 99) y total de la compra en cada tienda.
- Solo se asigna un producto automáticamente si coinciden marca, nombre/variante y presentación, y hay una sola opción en esa tienda. Si hay varias o ninguna segura, la celda ofrece **Elegir coincidencia**; con **Cambiar producto** eliges otra presentación o indicas que **no está en esta tienda** (ya no se vuelve a llenar sola).
- Si guardaste el producto desde una búsqueda por código de barras (o el producto del catálogo tiene código), al actualizar se consulta primero por código: las tiendas con una **equivalencia aprobada** (por ejemplo Superea o Selectos, que no publican códigos) se llenan aunque su nombre sea distinto.
- Si la primera búsqueda no encuentra el producto, se prueba con la marca y las palabras clave del nombre.
- **Ofertas por cantidad:** si una tienda publica una oferta clara («2 x $2.20», «Seleccione 2X$0.90», «2x1», «Paga 2 y lleva 3», «Segundo al 50%»), se muestra en su celda y se aplica **solo en esa tienda** al llevar la cantidad necesaria, por grupos completos (3 unidades con «2 x $2.20» = 2 en oferta + 1 a precio normal). Los descuentos no se acumulan y los textos que no siguen ese formato no se interpretan. También se muestra el precio anterior cuando la tienda lo publica. La tienda más barata de cada producto se elige según la cantidad pedida.
- Una tienda sin coincidencia o que no respondió no cuenta como $0: su total sale como **parcial** y no puede ganar la comparación.
- Se actualiza al abrir la pestaña o cambiar de lista si no se consultó hoy, con **Actualizar precios** o con **Consultar tiendas** en cada fila. Si la red falla se conservan los precios guardados con su fecha.
- Las listas se guardan en el navegador (no en GitHub). La primera vez, la lista anterior pasa a «Mi lista».

### Descargar los resultados
En **Buscar**, cada sección (catálogo y «En las tiendas ahora») tiene **Descargar Excel**. Descarga todos los resultados de la búsqueda y los filtros, no solo los que se ven, con el precio en cada tienda, el más barato, el precio por unidad y las ofertas. El archivo trae autofiltro en el encabezado.

### Respaldar o compartir la lista
En el menú **⋯** de Mi lista:
- **Guardar respaldo:** descarga un archivo `.canasta.json` con la lista, sus cantidades y elecciones.
- **Abrir respaldo:** agrega ese archivo como una lista nueva, por ejemplo en otro teléfono o computadora.
- **Compartir enlace:** crea un enlace con la lista adentro. Quien lo abre confirma si la agrega a sus listas. No se guarda en ningún servidor.

### Descargar la lista
- **Descargar Excel:** genera un archivo `.xlsx` con cada producto, su cantidad, el precio en cada tienda, dónde conviene comprarlo, la fecha del precio y los totales por tienda (marcados como parciales si faltan productos).
- **Descargar PDF:** abre la ventana de impresión del navegador con la misma tabla; elige **Guardar como PDF** como destino.

La interfaz está en `index.html` (diseño), `app.js` (comportamiento), `comparador.js` (reglas de equivalencia y totales) y `exportar.js` (Excel y tabla para PDF). Se publican juntos.

## Aportes de comparaciones (pregunta al pie de la página)
Cuando eliges o cambias a mano un producto en la tabla de precios de Favoritos, al pie aparece «¿Nos ayudas con las comparaciones que cambiaste? Sí / No». Si dice Sí, la persona ve qué se enviaría y puede **enviarlo al proyecto**. Las coincidencias automáticas nunca se envían.
- **Enviar al proyecto:** el Worker valida el aporte y crea una *issue* en GitHub con la lista y el JSON. Tú la revisas y le pones la etiqueta `aprobado`: el workflow `aplicar-aporte.yml` la une a `scraper/equivalencias.json` y la cierra con un comentario que dice qué aplicó. **Para descartar una comparación**, antes de poner la etiqueta edita la issue y borra su sección completa (el título «Comparación N» y su tabla): solo se aplican las que sigan en la issue y el JSON del final no se toca. Para rechazar el aporte entero, ciérralo como *not planned*. Si una equivalencia equivocada ya entró, se quita de `scraper/equivalencias.json` y desaparece en la siguiente actualización del catálogo. Nada entra a la base sin tu aprobación. Lo que ya aprobaste o descartaste (las comparaciones que borras de la issue quedan en `scraper/descartadas.json`) no se vuelve a preguntar ni a guardar: si alguien cambia una comparación que ya está en la base, no le sale la pregunta, y si agrega una tienda nueva, solo se envía esa tienda (unida a un producto ya aprobado). El emparejador usa esas equivalencias por id o por enlace y esos productos salen como «Equivalencia verificada».
- **Activarlo:** (1) crea un token fine-grained de GitHub solo para este repositorio con permiso *Issues: Read and write*; (2) en Cloudflare agrega el secreto `GITHUB_TOKEN_APORTES` y, si el repositorio no es `ivancortez0908-eng/Precio_Canasta`, la variable `GITHUB_REPO`; (3) crea en GitHub la etiqueta `aprobado`.

## Tablas
En computadora, las tablas del catálogo, de la búsqueda en las tiendas y de Mi lista se ordenan con un clic en el encabezado (el primero de mayor a menor o de la A a la Z, el segundo al revés; los vacíos siempre al final). El ancho de cada columna se cambia arrastrando el borde de su encabezado y el doble clic lo deja automático. El orden y los anchos se guardan en el navegador.

## Precio en el tiempo
Cada producto del catálogo y de Mi lista tiene el desplegable **Precio en el tiempo**, que muestra cómo cambió su precio en cada tienda. No hace consultas nuevas. Después de cada actualización, `scraper/historial.mjs` compara los precios recién descargados con los anteriores y guarda en `data/historial.json` solo los que cambiaron. Para rehacer el historial completo desde las versiones guardadas en git: `node scraper/historial.mjs --git`.

La pestaña **Historial** junta todo en una tabla: cada producto del catálogo en cada tienda con su primer precio, el precio actual, el cambio (▲ subió / ▼ bajó, en %), cuántas veces cambió, el más bajo y el más alto y una línea con su evolución; **Ver fechas** lista cada cambio. Filtra por producto o marca y por tienda, y elige **Con cambios**, **Subieron**, **Bajaron** o **Todos**. Los productos que ya no están en el catálogo no aparecen. Tampoco hace consultas nuevas.

## Ofertas vigentes
Con el buscador vacío, la página **Buscar** muestra **Ofertas vigentes**: una slide por oferta, que se desliza de lado (o con ‹ y ›), primero las de mayor ahorro. Cada slide dice la oferta («2x1», «2.ª al 50 %», «2 x $2.20», «−20 %»), la tienda, el precio, el precio anterior si la tienda lo publica, cuánto se ahorra y hasta cuándo vale si la tienda lo dice. Se filtra por tipo (**2x1, 3x2 y más**, **2.ª con descuento**, **Precio rebajado**), por tienda y con las categorías y los filtros de texto de la página. Cada oferta vale solo en su tienda.

La lectura diaria guarda con cada producto la oferta y el precio anterior que publica la tienda (las mismas reglas que la búsqueda en vivo): Walmart, Despensa de Don Juan y Maxi Despensa con sus ofertas internas vigentes y su precio de lista; Super Selectos con «Seleccione 2X$…», las imágenes de 2x1 y segundo con descuento y el precio «Antes». Superea no publica ofertas en los datos que se leen. Después, `scraper/ofertas.mjs` escribe `data/ofertas.json` con las que de verdad abaratan; las que ya terminaron o las de una tienda cuya lectura tiene más de 3 días no entran.

## Grupos de variantes
Un grupo junta el mismo producto en sus variantes, aunque sean de marcas o presentaciones distintas. Por ejemplo, «Leche entera 1 L» de varias marcas sirve para ver cuál conviene. En **Buscar**, marca la casilla de cada variante y toca **Agrupar variantes**: «Grupo nuevo» viene elegido y escribes su nombre ahí mismo (Enter crea el grupo), o eliges un grupo que ya tienes para agregarlas. También puedes crear un grupo vacío con **⋯ › Nuevo grupo** en la pestaña Grupos. En la pestaña **Grupos** ves lo más barato por libra, litro o unidad, el precio más bajo y lo más barato en cada tienda. No hace consultas nuevas: los precios del catálogo se actualizan con cada catálogo y los de la búsqueda en tiendas guardan su fecha.

## Filtros dentro de los resultados
Debajo de las categorías elige **Contiene** o **No contiene**, escribe una palabra y toca **Agregar filtro**. Puedes sumar varios, por ejemplo «Contiene leche» y «No contiene light», y se cumplen todos a la vez en el catálogo y en los resultados de las tiendas. No importan tildes, mayúsculas ni guiones. Toca la etiqueta de un filtro para quitarlo.

## Categorías
Debajo del buscador hay una fila de categorías (Carnes, Lácteos y huevos, Frutas y verduras, Panadería y cereales, Abarrotes, Bebidas, Limpieza y hogar, Cuidado personal, Bebé, Otros). Al tocar una, el catálogo y los resultados de las tiendas muestran solo esa categoría; «Todo» las muestra de nuevo. Cada producto lleva una etiqueta de color suave con su categoría.

La categoría se deduce del nombre del producto con reglas de `comparador.js` (`categoria`): no viene de las tiendas, así que algún producto raro puede quedar en otra categoría o en «Otros». Para corregir un caso, agrega la palabra a la lista de su categoría.

## Fotos de los productos
Cada producto muestra una foto pequeña tomada de la tienda (Walmart, Despensa de Don Juan, Maxi Despensa, Super Selectos y Superea; PriceSmart si la entrega). Se cargan solo cuando se ven en pantalla. Si una tienda no tiene foto o no carga, aparece un recuadro del color de la categoría. Las fotos del catálogo llegan con la siguiente **Actualizar precios**; las de «Buscar en las tiendas», en cuanto se publica el Worker.

## Búsqueda en vivo (producto específico)
La pestaña **Buscar en vivo** consulta un solo producto en el momento en cada tienda, sin descargar catálogos. Solo se muestran los resultados que contienen **al menos 2 palabras** de la búsqueda (o la única, si se escribe una): «gaseosa cocacola» muestra las Coca Cola y oculta embutidos o papel. No cuentan artículos, números ni medidas; singular y plural son iguales y no importan acentos ni espacios («cocacola» = «Coca-Cola»). El botón **Mostrar todos** enseña también los ocultos. Como el navegador no puede leer otras tiendas directamente, se usa un Worker gratuito de Cloudflare (`worker/worker.js`) que hace una petición por tienda y guarda cada consulta 10 minutos en caché.

**Publicación automática:** al unir a `main` un cambio en `worker/worker.js` (o `worker/wrangler.toml`), la acción **Publicar Worker** corre las pruebas, publica el Worker `canasta-busqueda` en Cloudflare y comprueba que responda con la nueva `version`. También se puede lanzar a mano en **Actions → Publicar Worker → Run workflow**. Necesita dos secretos del repositorio (Settings → Secrets and variables → Actions):
- `CLOUDFLARE_API_TOKEN`: token de Cloudflare (My Profile → API Tokens) con permisos *Account · Workers Scripts · Edit* y *Account · Account Settings · Read*.
- `CLOUDFLARE_ACCOUNT_ID`: el Account ID que aparece en Workers & Pages.

`worker/wrangler.toml` conserva las variables y secretos definidos en el panel (`ORIGEN_PERMITIDO`, `PRICESMART_KEY`, `GITHUB_TOKEN_APORTES`).

**Instalación desde cero (solo si se crea otra cuenta):** crea en Cloudflare un Worker llamado `canasta-busqueda`, agrega la variable `ORIGEN_PERMITIDO` con la dirección de tu sitio (`https://TU_USUARIO.github.io`, sin barra final), guarda los dos secretos de arriba en GitHub, corre **Publicar Worker** y pega la dirección del Worker en `config.js`: `window.API_VIVO = "https://canasta-busqueda.TU-SUBDOMINIO.workers.dev";`

**PriceSmart (opcional):** en Cloudflare, **Settings → Variables and Secrets → Add**, tipo **Secret**, nombre `PRICESMART_KEY`, valor = el `auth_key` público de su buscador. Sin esa variable, el Worker no consulta PriceSmart. Solo se usa en la búsqueda en vivo, nunca en la descarga programada.

**Agregar una farmacia o tienda:** en `worker/worker.js` escribe una función como `walmart` o `selectos` (recibe el texto buscado y devuelve `[{id, nombre, marca, precio, url}]`) y agrégala al objeto `TIENDAS`.

## Probar localmente
Cada PR (y cada cambio de código en `main`) corre estas pruebas en **Actions → Pruebas**; si fallan, el PR lo muestra en rojo antes de unirlo.
```bash
node scraper/catalogo.mjs && node scraper/emparejar.mjs   # Node 20+
python3 -m http.server                                    # abre http://localhost:8000
node --test tests/canasta.test.cjs                        # reglas y flujo de favoritos
node tests/interfaz.cjs                                   # en Chromium (requiere Playwright)
```
