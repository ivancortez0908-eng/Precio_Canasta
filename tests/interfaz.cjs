// Prueba real de navegador con respuestas de tiendas simuladas.
// Requiere Playwright y Chromium instalados; no consulta comercios reales.
const { chromium } = require('playwright');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const raiz = path.join(__dirname, '..');
const leche = { nombre: 'Leche entera Salud 1 L', marca: 'Salud', q: 1000, u: 'ml', pu: 2, pl: 'L' };
const fila = (tienda, id, precio, extra = {}) => ({ ...leche, tienda, id, precio, url: 'https://tienda.test/' + id, ...extra });
const respuesta = { generado: '2026-10-17T12:00:00Z', tiendas: { Walmart: { ok: true, n: 1 }, 'Super Selectos': { ok: true, n: 1 }, 'Despensa de Don Juan': { ok: false }, 'Maxi Despensa': { ok: true, n: 0 }, Superea: { ok: true, n: 0 }, PriceSmart: { ok: true, n: 0 } },
  resultados: [fila('Walmart', '1', 2, { promo: '2 x $3.80', antes: 2.10, img: 'https://img.test/leche.png' }), fila('Super Selectos', '2', 1.75, { img: 'https://img.test/rota.png' })] };
// Fotos de productos: una imagen pequeña de prueba; «rota.png» no existe (debe quedar el recuadro de reemplazo)
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const fotos = route => route.request().url().includes('rota') ? route.fulfill({ status: 404, body: '' }) : route.fulfill({ contentType: 'image/png', body: PNG });
// Búsqueda por código de barras: el mismo producto en Walmart (por código) y su equivalente en Super Selectos (por nombre)
const respuestaCodigo = { generado: '2026-10-17T12:00:00Z', ean: '07441029556735', nombre: 'Leche entera Salud 1 L', tiendas: { Walmart: { ok: true, n: 1 }, 'Super Selectos': { ok: true, n: 1 } },
  resultados: [fila('Walmart', '1', 2, { porCodigo: true, ean: '07441029556735' }), fila('Super Selectos', '2', 1.75)] };
const server = http.createServer((req, res) => {
  req.url = req.url.split('?')[0];   // los scripts llevan ?v= de versión
  const archivos = { '/': 'index.html', '/app.js': 'app.js', '/comparador.js': 'comparador.js', '/exportar.js': 'exportar.js' };
  if (req.url === '/data/historial.json') { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ actualizado: '2026-10-17', fechas: ['2026-10-02', '2026-10-09', '2026-10-17'], tiendas: ['Super Selectos', 'Walmart'], p: { '1|a1': [0, 0.95, 2, 0.89], '0|a2': [0, 0.85] } })); return; }
  // Ofertas vigentes: 6 para que las slides se deslicen (las precios son ficticios)
  if (req.url === '/data/ofertas.json') { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ actualizado: '2026-10-17', supers: ['Super Selectos', 'Walmart'], fechas: ['2026-10-17', '2026-10-17'],
    items: [['2x1', 2], ['Segundo al 50%', 3.25], ['2 x $2.20', 1.33], ['3x2', 1.1], [null, .9, 1.2], [null, 2.5, 3]].map(([o, p, a], i) => ({ t: i % 2, id: 'o' + i, n: `Producto en oferta ${i + 1}`, m: 'Marca', p,
      ...(o ? { o } : {}), ...(a ? { a } : {}), u: 'https://t.test/o' + i, img: i ? 'https://img.test/o.png' : 'https://img.test/rota.png' })) })); return; }
  if (req.url === '/scraper/descartadas.json') { res.setHeader('Content-Type', 'application/json'); res.end('[]'); return; }
  if (req.url === '/scraper/equivalencias.json') { res.setHeader('Content-Type', 'application/json'); res.end('[]'); return; }
  if (req.url === '/config.js') { res.setHeader('Content-Type', 'text/javascript'); res.end('window.API_VIVO="https://worker.test";'); return; }
  if (req.url === '/data/productos.json') { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ supers: ['Walmart', 'Super Selectos'], actualizado: '2026-10-17', items: [{ n: 'Arroz Blanco Precisa 1 lb', m: 'Precisa', q: 454, u: 'g', pl: 'lb', pu: .85, k: 'ean', img: 'https://img.test/arroz.png',
    t: [[0, .89, 'https://t.test/a1', .89, 'Arroz Blanco Precisa 1 lb', 'Precisa', '', 'a1'], [1, .85, 'https://t.test/a2', .85, 'Arroz Precisa 1 lb', 'Precisa', '', 'a2']] }] })); return; }
  const archivo = archivos[req.url];
  if (!archivo) { res.writeHead(404); res.end(); return; }
  res.setHeader('Content-Type', archivo.endsWith('.js') ? 'text/javascript' : 'text/html');
  res.end(fs.readFileSync(path.join(raiz, archivo)));
});
(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } });
    const errores = [];
    page.on('pageerror', e => errores.push(e.message));
    await page.route('https://worker.test/**', route => route.fulfill({ json: route.request().url().includes('ean=') ? respuestaCodigo : respuesta }));
    await page.route('https://img.test/**', fotos);
    const url = 'http://127.0.0.1:' + server.address().port;
    // La impresión real abriría un cuadro del sistema; se registra la llamada
    await page.addInitScript(() => { window.print = () => { window.impreso = (window.impreso || 0) + 1; }; });
    await page.goto(url);
    // «Espere…» al centro mientras carga el catálogo; se quita al terminar
    await page.locator('#cargando').waitFor({ state: 'hidden' });
    // Accesibilidad: título principal, pestañas ligadas a sus paneles y solo la activa en el orden de Tab; catálogo por «Mayor diferencia»
    assert.equal(await page.getByRole('heading', { level: 1, name: 'Canasta SV', exact: true }).count(), 1);
    assert.deepEqual(await page.evaluate(() => [1, 2].map(i => [document.querySelector('#tab' + i).getAttribute('aria-controls'), document.querySelector('#tab' + i).tabIndex,
      document.querySelector('#p' + i).getAttribute('role')])), [['p1', 0, 'tabpanel'], ['p2', -1, 'tabpanel']]);
    // Página principal: un solo buscador, sugerencias y mayores diferencias; fecha del catálogo junto al buscador
    assert.deepEqual((await page.getByRole('tab').allInnerTexts()).map(t => t.replace(/\s+/g, ' ')), ['Buscar', 'Mi lista 0', 'Grupos 0', 'Historial']);
    // Página principal sin texto de más: sin sugerencias ni tarjeta de la lista
    assert.equal(await page.locator('#sug, #ilista').count(), 0);
    assert.equal(await page.locator('#secvivo').isVisible(), false);
    assert.equal(await page.locator('#cattit').innerText(), 'Mayores diferencias entre tiendas');
    // Categorías: solo las que tienen productos; filtran el catálogo y cada producto lleva su etiqueta de color
    assert.deepEqual(await page.locator('#cats button').allInnerTexts(), ['Todo', 'Abarrotes']);
    assert.equal(await page.locator('#cats button[aria-pressed=true]').innerText(), 'Todo');
    assert.equal(await page.locator('#tabla .cat').first().innerText(), 'Abarrotes');
    assert.equal(await page.locator('#tabla img.foto').count(), 1);   // foto del catálogo
    await page.locator('#cats').getByRole('button', { name: 'Abarrotes' }).click();
    assert.equal(await page.locator('#cats button[aria-pressed=true]').innerText(), 'Abarrotes');
    assert.equal(await page.locator('#tabla tbody tr').count(), 1);
    await page.locator('#cats').getByRole('button', { name: 'Todo' }).click();
    // Ofertas vigentes: slides que se deslizan dentro de su recuadro, mayor ahorro primero; ‹ y › las mueven
    await page.locator('#oslides .slide').first().waitFor();
    assert.equal(await page.locator('#secofertas').isVisible(), true);
    assert.equal(await page.locator('#oslides .slide').count(), 6);
    assert.equal(await page.locator('#oslides .slide .oetq').first().innerText(), '2x1');
    assert.match(await page.locator('#ocount').innerText(), /6 oferta\(s\) · lectura del 17\/10/);
    assert.equal(await page.locator('#oprev').isDisabled(), true);
    assert.match(await page.locator('#opag').innerText(), /^1–4 de 6$/);
    await page.locator('#onext').click();
    await page.waitForFunction(() => document.querySelector('#oslides').scrollLeft > 0);
    await page.waitForFunction(() => !document.querySelector('#oprev').disabled);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.locator('#otipo').selectOption('segundo');
    assert.equal(await page.locator('#oslides .slide').count(), 1);
    await page.locator('#otipo').selectOption('');
    if (process.env.CANASTA_CAPTURAS) { fs.mkdirSync(process.env.CANASTA_CAPTURAS, { recursive: true }); await page.screenshot({ path: path.join(process.env.CANASTA_CAPTURAS, 'ofertas-escritorio.png') }); }
    // Al escribir en el buscador las slides se quitan para dejar los resultados
    await page.locator('#q').fill('arroz');
    assert.equal(await page.locator('#secofertas').isVisible(), false);
    await page.locator('#q').fill('');
    assert.equal(await page.locator('#secofertas').isVisible(), true);
    // Precio en el tiempo: se descarga al abrirlo; una línea por tienda con su cambio
    await page.locator('#tabla details.hist summary').first().click();
    await page.locator('#tabla details.hist .hfila').first().waitFor();
    const historial = await page.locator('#tabla details.hist').first().innerText();
    assert.match(historial, /Walmart:\s*\$0\.95 \(02\/10\) → \$0\.89 \(17\/10\) · bajó 6\.3 %/);
    assert.match(historial, /Super Selectos:\s*\$0.85 sin cambios desde el 02\/10/);
    assert.equal(await page.locator('#tabla details.hist svg.linea').count(), 1);
    await page.locator('#tabla details.hist summary').first().click();
    // Pestaña Historial: una fila por producto y tienda con su primer precio, el actual y el cambio (flecha y texto); filtros de tienda y de qué ver
    await page.getByRole('tab', { name: 'Historial' }).click();
    await page.locator('#thist tbody tr').first().waitFor();
    assert.match(await page.locator('#hmsg').innerText(), /^3 lecturas, del 2 de octubre al 17 de octubre\. 1 de 2 precios cambiaron/);
    assert.equal(await page.locator('#thist tbody tr').count(), 1);
    assert.match(await page.locator('#thist tbody tr').innerText(), /Arroz Blanco Precisa 1 lb[^]*Walmart[^]*\$0\.95[^]*al 02\/10[^]*\$0\.89[^]*desde el 17\/10[^]*▼ bajó 6\.3 %/);
    assert.equal(await page.locator('#thist tbody svg.linea').count(), 1);
    assert.equal(await page.locator('#thist .hbaja').evaluate(n => getComputedStyle(n).color), 'rgb(10, 110, 55)');
    await page.locator('#thist details.hfechas summary').click();
    assert.match(await page.locator('#thist details.hfechas').innerText(), /02\/10: \$0\.95[^]*17\/10: \$0\.89/);
    await page.locator('#hver').selectOption('todos');
    assert.equal(await page.locator('#thist tbody tr').count(), 2);
    await page.locator('#htienda').selectOption('Super Selectos');
    assert.match(await page.locator('#thist tbody tr').innerText(), /Super Selectos[^]*sin cambios/);
    await page.locator('#hver').selectOption('sube');
    assert.match(await page.locator('#hcount').innerText(), /Ningún precio coincide/);
    await page.locator('#hver').selectOption('cambio'); await page.locator('#htienda').selectOption('');
    await page.locator('#hq').fill('arroz walmart');
    assert.equal(await page.locator('#thist tbody tr').count(), 1);
    await page.locator('#hq').fill('');
    if (process.env.CANASTA_CAPTURAS) { fs.mkdirSync(process.env.CANASTA_CAPTURAS, { recursive: true }); await page.screenshot({ path: path.join(process.env.CANASTA_CAPTURAS, 'historial-escritorio.png') }); }
    // Ventanas medianas: las cuatro pestañas caben en la barra superior sin salirse ni desplazar la página
    for (const w of [720, 820, 870, 1000, 1110]) {
      await page.setViewportSize({ width: w, height: 900 });
      assert.deepEqual(await page.evaluate(() => { const n = document.querySelector('.tabs'), b = [...n.querySelectorAll('button')].map(x => x.getBoundingClientRect()), g = document.querySelector('#guiabtn').getBoundingClientRect();
        return [n.scrollWidth <= n.clientWidth + 1, document.documentElement.scrollWidth <= innerWidth, b.at(-1).right <= g.left, b[0].left >= document.querySelector('.brand').getBoundingClientRect().right]; }), [true, true, true, true], 'ancho ' + w);
    }
    await page.setViewportSize({ width: 1440, height: 1100 });
    await page.getByRole('tab', { name: /Buscar/ }).click();
    // Descargar los resultados del catálogo en Excel (todos los que pasan la búsqueda y los filtros)
    const [xcat] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Descargar Excel de los resultados del catálogo' }).click()]);
    assert.match(xcat.suggestedFilename(), /^resultados-catalogo-todo-\d{4}-\d{2}-\d{2}\.xlsx$/);
    if (process.env.CANASTA_CAPTURAS) fs.mkdirSync(process.env.CANASTA_CAPTURAS, { recursive: true }), fs.copyFileSync(await xcat.path(), path.join(process.env.CANASTA_CAPTURAS, 'resultados-catalogo.xlsx'));
    // Filtros dentro de los resultados: «No contiene arroz» deja el catálogo vacío; la etiqueta ✕ lo quita
    await page.getByRole('combobox', { name: 'Tipo de filtro' }).selectOption('no');
    await page.getByRole('textbox', { name: 'Palabra para filtrar los resultados' }).fill('Arróz');
    await page.getByRole('button', { name: 'Agregar filtro' }).click();
    assert.equal(await page.locator('#tabla tbody tr td[colspan]').count(), 1);
    await page.getByRole('combobox', { name: 'Tipo de filtro' }).selectOption('si');
    await page.getByRole('textbox', { name: 'Palabra para filtrar los resultados' }).fill('precisa');
    await page.getByRole('button', { name: 'Agregar filtro' }).click();
    assert.equal(await page.locator('#fchips .fchip').count(), 3);   // 2 filtros + «Quitar filtros»
    await page.getByRole('button', { name: 'Quitar filtro: no contiene Arróz' }).click();
    assert.equal(await page.locator('#tabla tbody tr').count(), 1);
    assert.match(await page.locator('#count').innerText(), /1 producto\(s\) con 1 filtro\(s\)/);
    if (process.env.CANASTA_CAPTURAS) { fs.mkdirSync(process.env.CANASTA_CAPTURAS, { recursive: true }); await page.screenshot({ path: path.join(process.env.CANASTA_CAPTURAS, 'filtros-escritorio.png') }); }
    await page.getByRole('button', { name: 'Quitar filtro: contiene precisa' }).click();
    assert.equal(await page.locator('#fchips .fchip').count(), 0);
    assert.match(await page.locator('#fecha').innerText(), /^Catálogo actualizado al 17 de octubre\.$/);
    if (process.env.CANASTA_CAPTURAS) { fs.mkdirSync(process.env.CANASTA_CAPTURAS, { recursive: true }); await page.screenshot({ path: path.join(process.env.CANASTA_CAPTURAS, 'inicio-escritorio.png') }); }
    // Guía de uso: botón arriba a la derecha; cada paso resalta su elemento y la guía no cambia las listas
    const listasAntes = await page.evaluate(() => localStorage.getItem('canasta-sv-listas-v1'));
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.getByRole('button', { name: 'Cómo funciona' }).click();
    const guia = page.locator('#guia');
    const pasos = await page.evaluate(() => GUIA.length);
    for (let i = 0; i < pasos; i++) {
      const p = await page.evaluate(() => { const el = GUIA[guiaPaso].el?.(), l = $('guialuz').style, c = $('guiacard').getBoundingClientRect();
        const e = visible(el) ? el.getBoundingClientRect() : null;
        return { t: GUIA[guiaPaso].t, id: el?.id, q: $('q').value, dlista: $('dlista').open, centro: !e,
          rodea: !e || (parseFloat(l.left) <= Math.max(4, e.left) && parseFloat(l.top) <= Math.max(4, e.top) && parseFloat(l.left) + parseFloat(l.width) >= Math.min(innerWidth - 4, e.right)),
          dentro: c.left >= 0 && c.top >= 0 && c.right <= innerWidth && c.bottom <= innerHeight }; });
      assert.ok(p.rodea && p.dentro, JSON.stringify(p));
      if (p.t === 'Mira las ofertas vigentes') assert.deepEqual([p.id, p.centro, p.q], ['secofertas', false, '']);
      if (p.t === 'Busca un producto') assert.equal(p.q, 'arroz');
      if (p.t === 'Consulta las tiendas en el momento') assert.equal(p.id, 'buscarbtn');   // el botón «Buscar», no el del escáner
      if (p.t === 'O escanea el código de barras') assert.equal(p.id, 'escanear');
      if (p.t === 'Elige la lista') assert.equal(p.dlista, true);
      if (p.t === 'Cantidades y precios por tienda') assert.equal(p.centro, true);   // lista vacía: explica al centro
      if (i === 1 && process.env.CANASTA_CAPTURAS) await page.screenshot({ path: path.join(process.env.CANASTA_CAPTURAS, 'guia-escritorio.png') });
      await guia.getByRole('button', { name: i === pasos - 1 ? 'Terminar' : 'Siguiente' }).click();
    }
    assert.deepEqual(await page.evaluate(() => [$('guia').open, $('dlista').open, $('q').value, $('p1').hidden, $('dlnombre').value]), [false, false, '', false, '']);
    assert.equal(await page.evaluate(() => localStorage.getItem('canasta-sv-listas-v1')), listasAntes);
    // Esc también sale de la guía
    await page.getByRole('button', { name: 'Cómo funciona' }).click();
    await page.keyboard.press('Escape');
    assert.equal(await guia.evaluate(d => d.open), false);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.getByRole('searchbox', { name: 'Buscar producto' }).fill('arroz');
    assert.match(await page.locator('#tabla').innerText(), /Arroz Blanco Precisa/);
    assert.equal(await page.locator('#ord').inputValue(), 'dif');
    assert.equal(await page.getAttribute('#estvb', 'aria-live'), 'polite');
    // Solo modo claro: aunque el dispositivo esté en modo oscuro, el fondo y las tarjetas siguen claros
    await page.emulateMedia({ colorScheme: 'dark' });
    assert.deepEqual(await page.evaluate(() => [getComputedStyle(document.body).backgroundColor, getComputedStyle(document.querySelector('.controls')).backgroundColor]),
      ['rgb(244, 246, 245)', 'rgb(255, 255, 255)']);
    await page.getByRole('searchbox', { name: 'Buscar producto' }).fill('leche salud');
    await page.getByRole('button', { name: 'Buscar en las tiendas' }).click();
    // El más barato no se indica solo con color
    assert.match(await page.locator('#tv td.best').innerText(), /✓[^]*\$1\.75[^]*\(más barato\)/);
    // Copiar el enlace del producto: en la tabla de las tiendas y en la del catálogo, sin abrir el cuadro de listas
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: url });
    for (const t of ['#tv', '#tabla']) {
      if (!await page.locator(t + ' .copiar').count()) { await page.evaluate(() => { $('q').value = ''; render(); }); }
      const b = page.locator(t + ' .copiar').first(), enlace = await b.locator('xpath=../a').getAttribute('href');
      await b.click();
      await page.locator(t + ' .copiar.si').waitFor();
      assert.equal(await page.evaluate(() => navigator.clipboard.readText()), enlace);
      assert.equal(await page.locator('#copiaest').textContent(), 'Enlace copiado');
      if (process.env.CANASTA_CAPTURAS) await page.screenshot({ path: path.join(process.env.CANASTA_CAPTURAS, 'copiar-' + t.slice(1) + '.png') });
    }
    await page.evaluate(() => { $('q').value = 'leche salud'; render(); });
    assert.equal(await page.evaluate(() => $('dlista').open), false);
    // Precio anterior y descuento en la misma línea: de $2.10 a $2.00 = 5 %
    assert.match(await page.locator('#tv small.antes').innerText(), /antes \$2\.10[^]*−5 %/);
    // Fotos: la de Walmart carga; la de Selectos no existe y queda el recuadro de su categoría. El catálogo también lleva foto.
    await page.waitForFunction(() => document.querySelectorAll('#tv .foto.sin').length === 1 && document.querySelector('#tv img.foto')?.naturalWidth > 0);
    assert.equal(await page.locator('#tv img.foto').getAttribute('referrerpolicy'), 'no-referrer');
    if (process.env.CANASTA_CAPTURAS) await page.locator('#secvivo').screenshot({ path: path.join(process.env.CANASTA_CAPTURAS, 'envivo-escritorio.png') });
    const [xviv] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Descargar Excel de los resultados de las tiendas' }).click()]);
    assert.match(xviv.suggestedFilename(), /^resultados-tiendas-leche-salud-\d{4}-\d{2}-\d{2}\.xlsx$/);
    if (process.env.CANASTA_CAPTURAS) fs.copyFileSync(await xviv.path(), path.join(process.env.CANASTA_CAPTURAS, 'resultados-tiendas.xlsx'));
    await page.locator('#tv .star').first().click();
    // La ☆ abre el cuadro para elegir o crear listas
    const cuadro = page.getByRole('dialog', { name: 'Guardar en una lista' });
    await cuadro.getByRole('checkbox', { name: /Mi lista/ }).check();
    await cuadro.getByRole('textbox', { name: 'Nombre de la nueva lista' }).fill('Mensual');
    await cuadro.getByRole('button', { name: 'Crear y agregar' }).click();
    await cuadro.getByRole('checkbox', { name: /Mensual/ }).waitFor();
    assert.equal(await cuadro.getByRole('checkbox', { name: /Mensual/ }).isChecked(), true);
    if (process.env.CANASTA_CAPTURAS) {
      fs.mkdirSync(process.env.CANASTA_CAPTURAS, { recursive: true });
      await page.screenshot({ path: path.join(process.env.CANASTA_CAPTURAS, 'guardar-en-lista.png') });
    }
    await cuadro.getByRole('button', { name: 'Guardar' }).click();
    await page.getByRole('tab', { name: /Mi lista/ }).click();
    assert.match(await page.getByRole('combobox', { name: 'Lista' }).innerText(), /Mi lista \(1\)[^]*Mensual \(1\)/);
    await page.getByRole('button', { name: 'Actualizar precios', exact: true }).waitFor();
    assert.equal(await page.locator('#tfav tbody tr').count(), 1);
    assert.match(await page.locator('#favtot').innerText(), /\$1.75/);
    assert.match(await page.locator('#favtot').innerText(), /total parcial/);
    await page.getByRole('button', { name: 'Más', exact: true }).click();
    assert.match(await page.locator('#favtot').innerText(), /\$3.50/);
    // La oferta de Walmart se aplica al llevar 2, solo en Walmart
    assert.match(await page.locator('#favtot').innerText(), /\$3.80/);
    assert.match(await page.locator('#tfav').innerText(), /aplicada: \$3\.80 por 2/);
    assert.equal(await page.locator('#entrena').count(), 0);
    // Resumen arriba de la tabla
    assert.match(await page.locator('#favresumen').innerText(), /Compra completa más barata: Super Selectos \$3\.50 · Combinando tiendas: \$3\.50/);
    // Zonas táctiles de al menos 24 px en computadora
    assert.ok(Math.min(...await page.locator('#tfav summary').evaluateAll(es => es.map(e => e.getBoundingClientRect().height))) >= 24);
    // Con seis tiendas en una ventana angosta, cantidad y Quitar siguen a la vista y la tabla se desplaza hasta la última tienda
    await page.setViewportSize({ width: 1000, height: 900 });
    const enPantalla = async l => { const b = await l.boundingBox(); return !!b && b.x >= 0 && b.x + b.width <= 1000; };
    assert.equal(await enPantalla(page.getByRole('button', { name: 'Quitar', exact: true })), true);
    assert.equal(await enPantalla(page.getByRole('button', { name: 'Más', exact: true })), true);
    const tabla = page.locator('#tfav').locator('xpath=..');
    assert.equal(await tabla.evaluate(w => { w.scrollLeft = w.scrollWidth; return w.scrollLeft > 0 && getComputedStyle(w).overflowX === 'auto'; }), true);
    assert.equal(await enPantalla(page.locator('#tfav th', { hasText: 'PriceSmart' })), true);
    assert.equal(await enPantalla(page.getByRole('button', { name: 'Quitar', exact: true })), true);
    if (process.env.CANASTA_CAPTURAS) await page.screenshot({ path: path.join(process.env.CANASTA_CAPTURAS, 'favoritos-1000px.png') });
    await tabla.evaluate(w => { w.scrollLeft = 0; });
    await page.setViewportSize({ width: 1440, height: 1100 });
    // En pantallas anchas la tabla usa todo el ancho disponible (margen de 16 px por lado)
    const ancho = await page.locator('#tfav').locator('xpath=..').evaluate(w => w.getBoundingClientRect().width);
    assert.ok(ancho >= 1440 - 32 - 20, `la tabla mide ${ancho}px`);
    if (process.env.CANASTA_CAPTURAS) await page.screenshot({ path: path.join(process.env.CANASTA_CAPTURAS, 'favoritos-escritorio.png'), fullPage: true });
    // Encabezados: 1.er clic ordena de mayor a menor (▼), 2.º al revés (▲); queda guardado en el navegador
    const thSel = page.locator('#tfav th', { hasText: 'Super Selectos' });
    await thSel.getByRole('button').click();
    assert.equal(await thSel.getAttribute('aria-sort'), 'descending');
    assert.match(await thSel.innerText(), /▼/);
    await page.locator('#tfav th', { hasText: 'Super Selectos' }).getByRole('button').click();
    assert.equal(await page.locator('#tfav th', { hasText: 'Super Selectos' }).getAttribute('aria-sort'), 'ascending');
    assert.deepEqual(await page.evaluate(() => { const t = JSON.parse(localStorage.getItem('canasta-sv-tablas-v1')).tfav; return [t.col, t.inv]; }), ['s:Super Selectos', true]);
    // Ancho: arrastrar el borde del encabezado lo cambia y se guarda; doble clic vuelve a automático
    const thW = page.locator('#tfav th', { hasText: 'Walmart' }), asa = thW.locator('.asa');
    const w0 = (await thW.boundingBox()).width, ba = await asa.boundingBox();
    await page.mouse.move(ba.x + ba.width / 2, ba.y + ba.height / 2); await page.mouse.down();
    await page.mouse.move(ba.x + ba.width / 2 + 80, ba.y + ba.height / 2, { steps: 4 }); await page.mouse.up();
    const w1 = (await thW.boundingBox()).width;
    assert.ok(w1 > w0 + 60, `el ancho pasó de ${w0} a ${w1}`);
    assert.ok(await page.evaluate(() => JSON.parse(localStorage.getItem('canasta-sv-tablas-v1')).tfav.anchos['s:Walmart'] > 0));
    await asa.dblclick();
    assert.ok(Math.abs((await thW.boundingBox()).width - w0) < 2);
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('canasta-sv-tablas-v1')).tfav.anchos['s:Walmart']), undefined);
    // Descargas: Excel como archivo .xlsx y PDF con la impresión del navegador
    // Menú «⋯»: acciones de la lista agrupadas, las que borran al final; teclado, Esc y tocar fuera lo cierran
    const menu = page.getByRole('button', { name: 'Más opciones de la lista' });
    await menu.click();
    assert.equal(await menu.getAttribute('aria-expanded'), 'true');
    assert.deepEqual(await page.getByRole('menuitem').allInnerTexts(), ['Nueva lista', 'Renombrar lista', 'Descargar PDF', 'Descargar Excel', 'Compartir enlace', 'Guardar respaldo', 'Abrir respaldo', 'Vaciar lista', 'Eliminar lista']);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'lnueva');
    await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowUp');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'lborrar');
    await page.keyboard.press('Escape');
    assert.deepEqual([await page.locator('#lacciones').isVisible(), await page.evaluate(() => document.activeElement.id)], [false, 'lmenu']);
    await menu.click(); await page.locator('#favmsg').click();
    assert.equal(await page.locator('#lacciones').isVisible(), false);
    await menu.click();
    const [descarga] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: 'Descargar Excel' }).click()]);
    assert.equal(await page.locator('#lacciones').isVisible(), false);
    assert.match(descarga.suggestedFilename(), /^mi-lista-\d{4}-\d{2}-\d{2}\.xlsx$/);
    const libro = fs.readFileSync(await descarga.path());
    assert.equal(libro.readUInt32LE(0), 0x04034b50);
    await menu.click();
    await page.getByRole('menuitem', { name: 'Descargar PDF' }).click();
    assert.equal(await page.evaluate(() => window.impreso), 1);
    await page.emulateMedia({ media: 'print' });
    assert.equal(await page.locator('#imprimir table').isVisible(), true);
    assert.equal(await page.locator('#tfav').isVisible(), false);
    assert.match(await page.locator('#imprimir').innerText(), /Mi lista[^]*Total por tienda[^]*\$3\.50/);
    if (process.env.CANASTA_CAPTURAS) await page.screenshot({ path: path.join(process.env.CANASTA_CAPTURAS, 'pdf.png'), fullPage: true });
    await page.emulateMedia({ media: 'screen' });
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    // Celular: botones, campos y opciones de al menos 44 px de alto
    const bajos = await page.evaluate(() => [...document.querySelectorAll('#p2 button, #p2 select, #p2 input, #p2 summary')].filter(e => e.getBoundingClientRect().height)
      .map(e => [e.id || e.className || e.tagName, Math.round(e.getBoundingClientRect().height)]).filter(([, h]) => h < 44));
    assert.deepEqual(bajos, []);
    // Celular: cada barra en una sola fila
    // misma fila = centros verticales a menos de 6 px entre sí
    const filas = async ids => { const c = await Promise.all(ids.map(id => page.locator(id).evaluate(b => { const r = b.getBoundingClientRect(); return r.top + r.height / 2; })));
      return Math.max(...c) - Math.min(...c) < 6 ? 1 : 2; };
    assert.equal(await filas(['#lsel', '#favrefresh', '#lmenu']), 1);
    // El menú abierto cabe en la pantalla y sus opciones miden al menos 44 px
    await page.getByRole('button', { name: 'Más opciones de la lista' }).click();
    const caja = await page.locator('#lacciones').boundingBox();
    assert.ok(caja.x >= 0 && caja.x + caja.width <= 390, JSON.stringify(caja));
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#lacciones button')].filter(b => b.getBoundingClientRect().height && b.getBoundingClientRect().height < 44).map(b => b.id)), []);
    if (process.env.CANASTA_CAPTURAS) await page.screenshot({ path: path.join(process.env.CANASTA_CAPTURAS, 'menu-movil.png') });
    await page.keyboard.press('Escape');
    // Lista compacta: nombre y precios con su supermercado (el más barato primero); el detalle se abre al tocar
    assert.equal(await page.locator('#tfav').isVisible(), false);
    const producto = page.locator('#mfav .mcab').first();
    assert.match(await producto.innerText(), /Leche entera Salud 1 L[^]*Super Selectos\s*\$1\.75[^]*Walmart\s*\$2\.00[^]*4 sin precio/);
    assert.equal(await page.getByRole('spinbutton').count(), 0);
    await producto.click();
    assert.equal(await producto.getAttribute('aria-expanded'), 'true');
    // El producto abierto se distingue de los demás: franja verde a la izquierda
    assert.equal(await page.locator('#mfav .mitem.abierto').evaluate(n => getComputedStyle(n).borderLeftColor), 'rgb(10, 110, 55)');
    assert.match(await page.locator('#mfav .mdet').innerText(), /Walmart[^]*Oferta 2 x \$3\.80[^]*Cambiar producto/);
    // «Cambiar producto» en celular: selector a todo el ancho del renglón, con opciones y «Buscar más opciones»
    await page.locator('#mfav .mtienda').first().getByText('Cambiar producto').click();
    const sel = page.locator('#mfav details.opciones[open] select');
    assert.ok((await sel.boundingBox()).width > 300);
    assert.match((await sel.locator('option').allInnerTexts()).join('|'), /Leche entera Salud 1 L · \$2\.00 \(actual\)/);
    assert.equal(await page.locator('#mfav details.opciones[open]').getByRole('button', { name: 'Buscar más opciones' }).count(), 1);
    if (process.env.CANASTA_CAPTURAS) await page.screenshot({ path: path.join(process.env.CANASTA_CAPTURAS, 'favoritos-movil.png'), fullPage: true });
    await page.reload();
    await page.getByRole('tab', { name: /Mi lista/ }).click();
    await page.locator('#mfav .mcab').first().click();
    assert.equal(await page.getByRole('spinbutton').inputValue(), '2');
    await page.getByRole('button', { name: 'Quitar', exact: true }).click();
    assert.match(await page.locator('#favmsg').innerText(), /está vacía/);
    // La otra lista conserva el producto con su propia cantidad
    await page.getByRole('combobox', { name: 'Lista' }).selectOption({ label: 'Mensual (1)' });
    if (!(await page.getByRole('spinbutton').count())) await page.locator('#mfav .mcab').first().click();
    assert.equal(await page.getByRole('spinbutton').inputValue(), '1');
    // Celular: Historial en lista compacta, con la barra en una sola fila, zonas de 44 px y sin desplazar la página
    await page.getByRole('tab', { name: 'Historial' }).click();
    await page.locator('#mhist .mitem').first().waitFor();
    assert.equal(await page.locator('#thist').isVisible(), false);
    assert.match(await page.locator('#mhist .mitem').first().innerText(), /Arroz Blanco Precisa 1 lb[^]*Walmart\s*\$0\.89[^]*\$0\.95 \(02\/10\) → \$0\.89 \(17\/10\)[^]*bajó 6\.3 %/);
    assert.equal(await filas(['#hq', '#htienda']), 1);
    assert.equal(await filas(['#hver', '#hord']), 1);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#p4 button, #p4 select, #p4 input, #p4 summary')].filter(e => e.getBoundingClientRect().height)
      .map(e => [e.id || e.className || e.tagName, Math.round(e.getBoundingClientRect().height)]).filter(([, h]) => h < 44)), []);
    if (process.env.CANASTA_CAPTURAS) await page.screenshot({ path: path.join(process.env.CANASTA_CAPTURAS, 'historial-movil.png'), fullPage: true });
    // Celular: catálogo y resultados de las tiendas también en lista compacta, con la tienda junto a cada precio y sin desplazar la página
    await page.getByRole('tab', { name: /Buscar/ }).click();
    // Celular: pestañas fijas abajo; filtros del catálogo compactos, en una fila y sin ocupar todo el ancho
    assert.equal(await page.locator('.tabs').evaluate(n => Math.round(n.getBoundingClientRect().bottom) === innerHeight), true);
    const filtros = await page.evaluate(() => [document.querySelector('#comp').parentElement, document.querySelector('#ord')].map(e => e.getBoundingClientRect()));
    assert.ok(Math.abs(filtros[0].top - filtros[1].top) < 6 && filtros[1].right <= 390 - 16 && filtros[1].width < 250, JSON.stringify(filtros));
    // También en un teléfono de 360 px (Android)
    await page.setViewportSize({ width: 360, height: 800 });
    const f360 = await page.evaluate(() => [document.querySelector('#comp').parentElement, document.querySelector('#ord')].map(e => e.getBoundingClientRect()));
    assert.ok(Math.abs(f360[0].top - f360[1].top) < 6 && f360[1].right <= 360 - 16, JSON.stringify(f360));
    if (process.env.CANASTA_CAPTURAS) await page.screenshot({ path: path.join(process.env.CANASTA_CAPTURAS, 'catalogo-360.png') });
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(await page.locator('#tabla').isVisible(), false);
    assert.match(await page.locator('#mcat .mitem').first().innerText(), /Arroz Blanco Precisa 1 lb[^]*✓\s*Super Selectos\s*\$0\.85[^]*Walmart\s*\$0\.89[^]*\$0\.85 por lb/);
    if (process.env.CANASTA_CAPTURAS) await page.screenshot({ path: path.join(process.env.CANASTA_CAPTURAS, 'catalogo-movil.png') });
    // Celular: las ofertas se deslizan dentro de su recuadro (una slide y la orilla de la siguiente) sin mover la página
    await page.getByRole('searchbox', { name: 'Buscar producto' }).fill('');
    await page.locator('#oslides .slide').first().waitFor();
    const slideMovil = await page.locator('#oslides .slide').first().boundingBox();
    assert.ok(slideMovil.width > 390 * .6 && slideMovil.x + slideMovil.width <= 390, JSON.stringify(slideMovil));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#secofertas button, #secofertas select')].filter(e => e.getBoundingClientRect().height)
      .map(e => [e.id, Math.round(e.getBoundingClientRect().height)]).filter(([, h]) => h < 44)), []);
    if (process.env.CANASTA_CAPTURAS) await page.screenshot({ path: path.join(process.env.CANASTA_CAPTURAS, 'ofertas-movil.png') });
    await page.getByRole('searchbox', { name: 'Buscar producto' }).fill('leche salud');
    await page.getByRole('button', { name: 'Buscar en las tiendas' }).click();
    await page.locator('#mvivo .mitem').first().waitFor();
    assert.equal(await page.locator('#tv').isVisible(), false);
    const copiaMovil = page.locator('#mvivo .copiar').first(), cajaCopia = await copiaMovil.boundingBox();
    assert.ok(cajaCopia.width >= 44 && cajaCopia.height >= 44 && cajaCopia.x + cajaCopia.width <= 390, JSON.stringify(cajaCopia));
    await copiaMovil.click();
    await page.locator('#mvivo .copiar.si').waitFor();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), await page.locator('#mvivo a.chip').first().getAttribute('href'));
    if (process.env.CANASTA_CAPTURAS) await page.screenshot({ path: path.join(process.env.CANASTA_CAPTURAS, 'copiar-movil.png') });
    const vivoMovil = await page.locator('#mvivo').innerText();
    assert.match(vivoMovil, /✓\s*Super Selectos\s*\$1\.75/);
    assert.match(vivoMovil, /Walmart\s*\$2\.00\s*oferta[^]*antes \$2\.10[^]*−5 %[^]*Oferta 2 x \$3\.80/);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    if (process.env.CANASTA_CAPTURAS) await page.screenshot({ path: path.join(process.env.CANASTA_CAPTURAS, 'envivo-movil.png') });
    await page.mouse.move(0, 0);
    // Colores con contraste suficiente (verde de marca, botón principal relleno y rojo de acciones que borran) y bordes visibles en los campos
    assert.deepEqual(await page.evaluate(() => [getComputedStyle(document.querySelector('.brand')).color, getComputedStyle(document.querySelector('#favclear')).color,
      getComputedStyle(document.querySelector('#q')).borderTopColor, getComputedStyle(document.querySelector('#fbuscar button.pri')).backgroundColor]),
      ['rgb(10, 110, 55)', 'rgb(176, 20, 51)', 'rgb(124, 132, 128)', 'rgb(10, 110, 55)']);
    // Celular: campos de 16 px para que Safari no haga zoom al tocarlos
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('main input, main select')].filter(e => e.getBoundingClientRect().height)
      .filter(e => getComputedStyle(e).fontSize !== '16px').map(e => e.id || e.className || e.type)), []);
    // Código de barras escrito a mano (este Chromium no trae lector de códigos: lo explica y deja escribirlo)
    await page.getByRole('button', { name: 'Escanear código de barras' }).click();
    const escaner = page.getByRole('dialog', { name: 'Escanear código de barras' });
    assert.match(await escaner.locator('#scanest').innerText(), /no puede leer códigos con la cámara/);
    await escaner.getByRole('textbox', { name: 'Código de barras' }).fill('7441029556736');
    await escaner.getByRole('button', { name: 'Buscar código' }).click();
    assert.match(await escaner.locator('#scanest').innerText(), /no es válido/);
    await escaner.getByRole('textbox', { name: 'Código de barras' }).fill('7441029556735');
    await escaner.getByRole('button', { name: 'Buscar código' }).click();
    await page.locator('#mvivo .mitem').first().waitFor();
    assert.equal(await escaner.isVisible(), false);
    assert.equal(await page.locator('#q').inputValue(), '7441029556735');
    // Solo se ven los productos con sus precios; el detalle de la búsqueda queda detrás del botón «!»
    assert.deepEqual([await page.locator('#infopanel').isVisible(), await page.locator('#estvb').isVisible(), await page.locator('#seccat').isVisible()], [false, false, false]);
    await page.getByRole('button', { name: 'Detalles de la búsqueda' }).click();
    assert.equal(await page.getByRole('button', { name: 'Detalles de la búsqueda' }).getAttribute('aria-expanded'), 'true');
    assert.match(await page.locator('#estv').innerText(), /^Código 7441029556735: Leche entera Salud 1 L\./);
    const info = await page.getByRole('button', { name: 'Detalles de la búsqueda' }).boundingBox();
    assert.ok(info.height >= 44 && info.x + info.width <= 390, JSON.stringify(info));
    if (process.env.CANASTA_CAPTURAS) await page.screenshot({ path: path.join(process.env.CANASTA_CAPTURAS, 'codigo-detalle.png') });
    await page.getByRole('button', { name: 'Detalles de la búsqueda' }).click();
    assert.equal(await page.locator('#infopanel').isVisible(), false);
    assert.match(await page.locator('#mvivo').innerText(), /Mismo código de barras[^]*Walmart\s*\$2\.00[^]*Coincide por nombre y tamaño[^]*Super Selectos\s*\$1\.75/);
    if (process.env.CANASTA_CAPTURAS) await page.screenshot({ path: path.join(process.env.CANASTA_CAPTURAS, 'codigo-movil.png') });
    // Con cámara (simulada, como en Chrome de Android): lee el código, cierra la cámara y busca
    const cam = await browser.newPage({ viewport: { width: 390, height: 844 } });
    cam.on('pageerror', e => errores.push(e.message));
    await cam.route('https://worker.test/**', route => route.fulfill({ json: route.request().url().includes('ean=') ? respuestaCodigo : respuesta }));
    await cam.addInitScript(() => {
      window.BarcodeDetector = class { static async getSupportedFormats() { return ['ean_13', 'qr_code']; } async detect() { return (window.lecturas = (window.lecturas || 0) + 1) > 2 ? [{ rawValue: '7441029556735' }] : []; } };
      navigator.mediaDevices.getUserMedia = async () => { const c = document.createElement('canvas'); c.getContext('2d').fillRect(0, 0, 10, 10); window.camara = c.captureStream(); return window.camara; };
    });
    await cam.goto(url);
    await cam.getByRole('button', { name: 'Escanear código de barras' }).click();
    await cam.locator('#mvivo .mitem').first().waitFor();
    assert.deepEqual(await cam.evaluate(() => [$('dscan').open, $('q').value, window.camara.getTracks().every(t => t.readyState === 'ended')]), [false, '7441029556735', true]);
    await cam.close();
    // Selección de varios: casilla del encabezado → barra «Agregar a una lista» → crear lista nueva con los 2 resultados
    const pv = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    pv.on('pageerror', e => errores.push(e.message));
    await pv.route('https://worker.test/**', route => route.fulfill({ json: respuesta }));
    await pv.route('https://img.test/**', fotos);
    await pv.goto(url);
    await pv.locator('#q').fill('leche salud');
    await pv.getByRole('button', { name: 'Buscar en las tiendas' }).click();
    await pv.locator('#tv tbody tr').first().waitFor();
    assert.equal(await pv.locator('#selbar').isVisible(), false);
    await pv.locator('#tv').getByRole('checkbox', { name: 'Seleccionar todos los que se ven' }).check();
    assert.equal(await pv.locator('#selnum').innerText(), '2 producto(s) seleccionado(s)');
    assert.equal(await pv.locator('#tv tr.elegida').count(), 2);
    await pv.locator('#tv').getByRole('checkbox', { name: /^Seleccionar Leche/ }).first().uncheck();
    assert.equal(await pv.locator('#selnum').innerText(), '1 producto(s) seleccionado(s)');
    await pv.locator('#tv').getByRole('checkbox', { name: 'Seleccionar todos los que se ven' }).check();
    if (process.env.CANASTA_CAPTURAS) await pv.screenshot({ path: path.join(process.env.CANASTA_CAPTURAS, 'seleccion-escritorio.png') });
    await pv.getByRole('button', { name: 'Agregar a una lista' }).click();
    const dsel = pv.getByRole('dialog', { name: 'Guardar en una lista' });
    assert.match(await dsel.innerText(), /2 producto\(s\) seleccionado\(s\)/);
    await dsel.getByRole('textbox', { name: 'Nombre de la nueva lista' }).fill('Semanal');
    await dsel.getByRole('button', { name: 'Crear y agregar' }).click();
    await dsel.getByRole('button', { name: 'Guardar' }).click();
    assert.equal(await pv.locator('#selbar').isVisible(), false);
    const guardadas = await pv.evaluate(() => JSON.parse(localStorage.getItem('canasta-sv-listas-v1')).listas.map(l => [l.nombre, l.items.length]));
    assert.deepEqual(guardadas.find(l => l[0] === 'Semanal'), ['Semanal', 2]);
    // Agrupar variantes: los mismos resultados forman un grupo con lo más barato por unidad y en cada tienda
    await pv.getByRole('tab', { name: /Buscar/ }).click();
    await pv.locator('#tv').getByRole('checkbox', { name: 'Seleccionar todos los que se ven' }).check();
    await pv.getByRole('button', { name: 'Agrupar variantes' }).click();
    const dg = pv.getByRole('dialog', { name: 'Agrupar variantes' });
    const dgn = dg.getByRole('textbox', { name: 'Nombre del grupo nuevo' });
    assert.equal(await dgn.inputValue(), 'Leche entera 1 L');
    assert.equal(await dg.getByRole('radio', { name: 'Grupo nuevo' }).isChecked(), true);
    // El nombre se escribe de una vez: el campo ya tiene el foco y el texto sugerido seleccionado
    assert.equal(await dgn.evaluate(e => e === document.activeElement && e.selectionStart === 0 && e.selectionEnd === e.value.length), true);
    await pv.keyboard.type('Leches de 1 litro');
    await pv.keyboard.press('Enter');
    assert.equal(await pv.locator('#gsel option:checked').innerText(), 'Leches de 1 litro (2)');
    assert.equal(await pv.getByRole('tab', { name: /Grupos/ }).getAttribute('aria-selected'), 'true');
    assert.equal(await pv.locator('#tgrupo tbody tr').count(), 2);
    assert.match(await pv.locator('#gresumen').innerText(), /Más barato por L: Leche entera Salud 1 L Salud en Super Selectos, \$2\.00 por L \(\$1\.75\)/);
    assert.match(await pv.locator('#gresumen').innerText(), /En cada tienda: Super Selectos[^]*Walmart/);
    assert.match(await pv.locator('#ng').innerText(), /^1$/);
    if (process.env.CANASTA_CAPTURAS) await pv.screenshot({ path: path.join(process.env.CANASTA_CAPTURAS, 'grupos-escritorio.png') });
    await pv.locator('#tgrupo').getByRole('button', { name: /Quitar .* de Walmart del grupo/ }).click();
    assert.equal(await pv.locator('#tgrupo tbody tr').count(), 1);
    assert.equal(await pv.evaluate(() => JSON.parse(localStorage.getItem('canasta-sv-grupos-v1')).grupos[0].items.length), 1);
    // Agregar a un grupo existente oculta el nombre; «⋯ › Nuevo grupo» crea uno vacío con su nombre
    await pv.getByRole('tab', { name: /Buscar/ }).click();
    await pv.locator('#tv').getByRole('checkbox', { name: 'Seleccionar todos los que se ven' }).check();
    await pv.getByRole('button', { name: 'Agrupar variantes' }).click();
    await dg.getByRole('radio', { name: /Agregar a «Leches de 1 litro»/ }).check();
    assert.equal(await dgn.isVisible(), false);
    await dg.getByRole('button', { name: 'Agregar al grupo' }).click();
    assert.equal(await pv.locator('#tgrupo tbody tr').count(), 2);
    pv.once('dialog', d => d.accept('Arroz'));
    await pv.getByRole('button', { name: 'Más opciones del grupo' }).click();
    await pv.getByRole('menuitem', { name: 'Nuevo grupo' }).click();
    assert.equal(await pv.locator('#gsel option:checked').innerText(), 'Arroz (0)');
    assert.match(await pv.locator('#ng').innerText(), /^2$/);
    await pv.close();
    // Respaldar y compartir: guardar el archivo, abrirlo en otro navegador y abrir el enlace #lista=…
    const lista = { activa: 'l1', listas: [{ id: 'l1', nombre: 'Compras', items: [{ id: 'v:Walmart:1', n: 'Leche entera Salud 1 L', m: 'Salud', q: 1000, u: 'ml', cant: 3,
      t: { Walmart: { p: 2, url: 'https://tienda.test/1', id: '1', f: '2026-10-17T12:00:00Z' } }, opc: { Walmart: [{ k: 'x', nombre: 'otra', precio: 1 }] } }] }] };
    const rs = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    rs.on('pageerror', e => errores.push(e.message));
    await rs.route('https://worker.test/**', route => route.fulfill({ json: respuesta }));
    await rs.addInitScript(l => { if (!localStorage.getItem('canasta-sv-listas-v1')) localStorage.setItem('canasta-sv-listas-v1', l); }, JSON.stringify(lista));
    await rs.goto(url);
    await rs.getByRole('tab', { name: /Mi lista/ }).click();
    await rs.getByRole('button', { name: 'Más opciones de la lista' }).click();
    const [resp] = await Promise.all([rs.waitForEvent('download'), rs.getByRole('menuitem', { name: 'Guardar respaldo' }).click()]);
    assert.match(resp.suggestedFilename(), /^compras-\d{4}-\d{2}-\d{2}\.canasta\.json$/);
    const archivoResp = await resp.path(), datosResp = JSON.parse(fs.readFileSync(archivoResp, 'utf8'));
    assert.equal(datosResp.formato, 'canasta-sv-lista');
    assert.equal(datosResp.items[0].cant, 3);
    assert.equal(datosResp.items[0].opc, undefined);   // las opciones consultadas no viajan
    await rs.locator('#larchivo').setInputFiles(archivoResp);
    await rs.getByText(/Se agregó «Compras \(2\)» con 1 producto/).waitFor();
    assert.match(await rs.getByRole('combobox', { name: 'Lista' }).innerText(), /Compras \(1\)[^]*Compras \(2\) \(1\)/);
    // Enlace: la lista va comprimida en la dirección; se pregunta antes de agregarla y se quita de la dirección
    const enlace = await rs.evaluate(async () => location.href.split('#')[0] + '#lista=' + await codificarLista(LISTAS[0]));
    assert.match(enlace, /#lista=z\./);
    const otro = await browser.newPage({ viewport: { width: 390, height: 844 } });
    otro.on('pageerror', e => errores.push(e.message));
    await otro.route('https://worker.test/**', route => route.fulfill({ json: respuesta }));
    let pregunta = '';
    otro.on('dialog', d => { pregunta = d.message(); d.accept(); });
    await otro.goto(enlace);
    await otro.getByText(/Se agregó «Compras» con 1 producto/).waitFor();
    assert.match(pregunta, /¿Agregar la lista «Compras» \(1 producto\(s\)\) a tus listas\?/);
    assert.equal(await otro.evaluate(() => location.hash), '');
    assert.equal(await otro.evaluate(() => JSON.parse(localStorage.getItem('canasta-sv-listas-v1')).listas.find(l => l.nombre === 'Compras').items[0].cant), 3);
    await rs.close(); await otro.close();
    assert.deepEqual(errores, []);
    console.log('Interfaz verificada: búsqueda → guardar en dos listas → cantidades → Excel y PDF → móvil → persistencia → quitar → cambiar de lista.');
  } finally {
    await browser?.close();
    await new Promise(resolve => server.close(resolve));
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
