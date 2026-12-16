import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { buildCatalog } from "../scripts/catalog.mjs";
import { esc, formatSize, renderNotes, renderPage } from "../scripts/site.mjs";

const readJson = (file) => JSON.parse(fs.readFileSync(new URL(file, import.meta.url), "utf8"));
const desktop = readJson("../examples/releases/melomango-v0.14.0/manifest.json");
const android = readJson("../examples/releases/melomango-android-v0.1.0/manifest.json");
const config = readJson("../catalog.json");
const NOW = { now: "2026-11-25T12:00:00Z" };

test("la página lista la app con sus descargas, el SHA-256 y el QR del APK", () => {
  const apps = buildCatalog(config, [desktop, android], NOW).files["apps.json"];
  const html = renderPage(apps, config);
  assert.match(html, /<h2>Melomango<\/h2>/);
  assert.match(html, /href="https:\/\/github\.com\/fergaschas\/apps\/releases\/download\/melomango-v0\.14\.0\/melomango-0\.14\.0-windows-x64\.exe"/);
  assert.match(html, /Descargar para Windows/);
  assert.match(html, /Descargar para Android/);
  assert.ok(html.includes(desktop.platforms.windows.assets[0].sha256));
  assert.match(html, /src="qr\/melomango-0\.1\.0-android\.apk\.svg"/);
  assert.match(html, /Android 8\.0 o posterior/);
  assert.match(html, /Windows 10 o posterior/);
  assert.match(html, /<strong>Emisoras:<\/strong>/);
});

test("los enlaces a la ayuda apuntan a secciones que existen", () => {
  const apps = buildCatalog(config, [desktop, android], NOW).files["apps.json"];
  const html = renderPage(apps, config);
  const help = fs.readFileSync(new URL("../site/ayuda.html", import.meta.url), "utf8");
  const anchors = [...html.matchAll(/href="ayuda\.html#([a-z0-9-]+)"/g)].map((m) => m[1]);
  assert.ok(anchors.includes("windows") && anchors.includes("android") && anchors.includes("sha256"));
  for (const id of new Set(anchors)) assert.match(help, new RegExp(`id="${id}"`), `falta #${id} en ayuda.html`);
  for (const os of ["android", "windows", "macos", "linux"]) assert.match(help, new RegExp(`id="${os}" data-os="${os}"`));
});

/** catalog.json con un segundo elemento: un juego todavía sin versiones. */
const withGame = {
  ...config,
  apps: [...config.apps, { id: "castillito", name: "Castillito", description: "Un juego de cartas.", icon: "icons/castillito.svg", platforms: ["android"], kind: "game" }],
};

const meta = (html, attr, name) => html.match(new RegExp(`<meta ${attr}="${name}" content="([^"]*)">`))?.[1];

test("la página principal lleva Open Graph con URLs absolutas", () => {
  const apps = buildCatalog(config, [desktop, android], NOW).files["apps.json"];
  const html = renderPage(apps, config);
  assert.equal(meta(html, "property", "og:type"), "website");
  assert.equal(meta(html, "property", "og:title"), "Mis apps");
  assert.equal(meta(html, "property", "og:description"), meta(html, "name", "description"));
  assert.equal(meta(html, "property", "og:url"), `${config.siteUrl}/`);
  assert.equal(meta(html, "property", "og:image"), `${config.siteUrl}/og.png`);
  assert.equal(meta(html, "property", "og:locale"), "es_ES");
  assert.equal(meta(html, "name", "twitter:card"), "summary");
});

test("la ayuda lleva Open Graph con su URL", () => {
  const help = fs.readFileSync(new URL("../site/ayuda.html", import.meta.url), "utf8");
  assert.equal(meta(help, "property", "og:url"), `${config.siteUrl}/ayuda.html`);
  assert.equal(meta(help, "property", "og:image"), `${config.siteUrl}/og.png`);
  assert.equal(meta(help, "property", "og:title"), "Cómo instalar");
});

test("la imagen de Open Graph es un PNG cuadrado de al menos 200 px", () => {
  const png = fs.readFileSync(new URL("../site/og.png", import.meta.url));
  assert.equal(png.subarray(1, 4).toString(), "PNG");
  const [width, height] = [png.readUInt32BE(16), png.readUInt32BE(20)];
  assert.equal(width, height);
  assert.ok(width >= 200, `mide ${width} px`);
});

const sections = (html) => [...html.matchAll(/<section class="platform" data-os="(\w+)">[\s\S]*?<\/section>/g)].map((m) => [m[1], m[0]]);

test("cada plataforma agrupa los SHA-256 en un solo «Detalles técnicos»", () => {
  const apps = buildCatalog(config, [desktop, android], NOW).files["apps.json"];
  const html = renderPage(apps, config);
  assert.doesNotMatch(html, /class="sha"/);
  for (const [os, section] of sections(html)) {
    const tech = section.match(/<details class="tech">[\s\S]*?<\/details>/g) ?? [];
    assert.equal(tech.length, 1, `${os}: un desplegable de detalles técnicos`);
    assert.match(tech[0], /<summary>Detalles técnicos<\/summary>/);
    for (const asset of apps.apps[0].platforms[os].assets.filter((a) => a.download !== false)) {
      assert.ok(tech[0].includes(asset.sha256), `${os}: falta el SHA-256 de ${asset.file}`);
      assert.ok(tech[0].includes(asset.file), `${os}: falta el nombre de ${asset.file}`);
    }
    assert.equal(tech[0].match(/href="ayuda\.html#sha256"/g)?.length, 1);
  }
});

test("la ayuda de instalación se enlaza bajo el botón principal, no en cada tarjeta", () => {
  const apps = buildCatalog(config, [desktop, android], NOW).files["apps.json"];
  const html = renderPage(apps, config);
  for (const [os, section] of sections(html)) assert.doesNotMatch(section, /ayuda\.html#(android|windows|macos|linux)/, os);
  assert.equal(html.match(/href="ayuda\.html#windows"/g)?.length, 1);
});

test("con una sola app no hay índice", () => {
  const apps = buildCatalog(config, [desktop, android], NOW).files["apps.json"];
  assert.doesNotMatch(renderPage(apps, config), /class="app-index"/);
});

test("con varias apps, un índice arriba enlaza a cada ficha y ofrece la descarga de cada sistema", () => {
  const apps = buildCatalog(withGame, [desktop, android], NOW).files["apps.json"];
  const html = renderPage(apps, withGame);
  const index = html.match(/<nav class="app-index"[^>]*>[\s\S]*?<\/nav>/)?.[0];
  assert.ok(index, "falta el índice");
  assert.ok(html.indexOf(index) < html.indexOf('<article class="app"'), "el índice va antes de las fichas");
  assert.match(index, /href="#melomango"/);
  assert.match(index, /href="#castillito"/);
  assert.match(index, /<img class="icon" src="icons\/castillito\.svg"/);
  assert.match(index, /class="index-download" data-os="windows" href="[^"]+melomango-0\.14\.0-windows-x64\.exe" hidden/);
  assert.match(index, /class="index-download" data-os="android" href="[^"]+melomango-0\.1\.0-android\.apk" hidden/);
});

test("los juegos llevan la etiqueta «Juego» en el índice y en su ficha", () => {
  const apps = buildCatalog(withGame, [desktop, android], NOW).files["apps.json"];
  const html = renderPage(apps, withGame);
  assert.equal(html.match(/<span class="badge">Juego<\/span>/g)?.length, 2);
  const melomango = html.match(/<article class="app" id="melomango">[\s\S]*?<\/article>/)[0];
  assert.doesNotMatch(melomango, /badge/);
});

test("una plataforma sin versión sale como Próximamente", () => {
  const apps = buildCatalog(config, [desktop], NOW).files["apps.json"];
  const html = renderPage(apps, config);
  assert.match(html, /<h3>Android<\/h3>\s*<p class="meta">Próximamente<\/p>/);
  assert.doesNotMatch(html, /Descargar para Android/);
});

test("la descarga principal de Windows es el .exe", () => {
  const apps = buildCatalog(config, [desktop], NOW).files["apps.json"];
  const primary = renderPage(apps, config).match(/<div class="primary" data-os="windows"[\s\S]*?<\/div>/)[0];
  assert.match(primary, /windows-x64\.exe"/);
  assert.match(primary, /3,9 MB/);
});

test("las notas no pueden inyectar HTML", () => {
  const html = renderNotes('Hola <script>alert(1)</script> [x](javascript:alert(1)) [ok](https://a.b/c) **bien** `x<y`');
  assert.doesNotMatch(html, /<script>/);
  assert.doesNotMatch(html, /href="javascript:/);
  assert.match(html, /<a href="https:\/\/a\.b\/c" rel="noopener">ok<\/a>/);
  assert.match(html, /<strong>bien<\/strong>/);
  assert.match(html, /<code>x&lt;y<\/code>/);
});

test("las notas convierten listas y párrafos", () => {
  assert.equal(renderNotes("Uno:\n\n- a\n- **b**"), "<p>Uno:</p>\n<ul><li>a</li><li><strong>b</strong></li></ul>");
});

test("las notas convierten en lista los puntos que siguen a un título sin línea en blanco", () => {
  assert.equal(renderNotes("Novedades:\n- a\n- b"), "<p>Novedades:</p>\n<ul><li>a</li><li>b</li></ul>");
});

test("las notas anidan los puntos con sangría dentro del punto anterior", () => {
  assert.equal(
    renderNotes("- Inicio:\n  - a\n  - b\n- c"),
    "<ul><li>Inicio:<ul><li>a</li><li>b</li></ul></li><li>c</li></ul>",
  );
  assert.equal(renderNotes("- a\n\t- b\n\t\t- c"), "<ul><li>a<ul><li>b<ul><li>c</li></ul></li></ul></li></ul>");
});

test("las notas vuelven a párrafo con el texto que sigue a una lista", () => {
  assert.equal(renderNotes("- a\nY nada más."), "<ul><li>a</li></ul>\n<p>Y nada más.</p>");
});

const MORE = (rest) => `<details class="more"><summary>Ver todas las novedades</summary>\n${rest}\n</details>`;

test("las notas largas muestran las primeras líneas y pliegan el resto", () => {
  assert.equal(renderNotes("- a\n- b\n- c\n- d\n- e", { limit: 3 }), `<ul><li>a</li><li>b</li><li>c</li></ul>\n${MORE("<ul><li>d</li><li>e</li></ul>")}`);
});

test("el corte no parte un punto con sus subpuntos, y al menos se ve el primero", () => {
  assert.equal(
    renderNotes("- a\n  - a1\n  - a2\n- b\n- c", { limit: 2 }),
    `<ul><li>a<ul><li>a1</li><li>a2</li></ul></li></ul>\n${MORE("<ul><li>b</li><li>c</li></ul>")}`,
  );
});

test("los párrafos cuentan como líneas y lo que sigue al corte también se pliega", () => {
  assert.equal(renderNotes("Hola.\n\n- a\n- b\n\nAdiós.", { limit: 2 }), `<p>Hola.</p>\n<ul><li>a</li></ul>\n${MORE("<ul><li>b</li></ul>\n<p>Adiós.</p>")}`);
});

test("no se pliega una sola línea", () => {
  assert.equal(renderNotes("- a\n- b\n- c\n- d", { limit: 3 }), "<ul><li>a</li><li>b</li><li>c</li><li>d</li></ul>");
});

test("la página resume las notas largas", () => {
  const long = structuredClone(desktop);
  long.notes = Array.from({ length: 12 }, (_, i) => `- Punto ${i + 1}`).join("\n");
  const html = renderPage(buildCatalog(config, [long, android], NOW).files["apps.json"], config);
  const windows = sections(html).find(([os]) => os === "windows")[1];
  assert.match(windows, /<li>Punto 8<\/li><\/ul>\n<details class="more">/);
});

test("esc escapa comillas para los atributos", () => {
  assert.equal(esc(`"'<>&`), "&quot;&#39;&lt;&gt;&amp;");
});

test("formatSize", () => {
  assert.equal(formatSize(4125492), "3,9 MB");
  assert.equal(formatSize(2048), "2 KB");
});

test("el QR declara el tamaño con que se pinta", () => {
  const html = renderPage(buildCatalog(config, [desktop, android], NOW).files["apps.json"], config);
  assert.match(html, /<img src="qr\/[^"]+" width="132" height="132"/);
});

test("las capturas salen en la ficha tras la descarga principal, con su tamaño y carga diferida", () => {
  const withShots = structuredClone(config);
  withShots.apps[0].screenshots = [
    { src: "screenshots/melomango/inicio.webp", alt: "Pantalla de inicio", width: 1280, height: 800 },
    { src: "screenshots/melomango/movil.webp", alt: "Inicio en el móvil", width: 540, height: 1200 },
  ];
  const html = renderPage(buildCatalog(withShots, [desktop, android], NOW).files["apps.json"], withShots);
  const article = html.match(/<article class="app" id="melomango">[\s\S]*?<\/article>/)[0];
  const shots = article.match(/<ul class="shots"[\s\S]*?<\/ul>/)?.[0];
  assert.ok(shots, "faltan las capturas");
  assert.ok(article.indexOf(shots) > article.lastIndexOf('class="primary"'), "las capturas van después de la descarga principal");
  assert.ok(article.indexOf(shots) < article.indexOf('class="platforms"'));
  assert.match(shots, /<img src="screenshots\/melomango\/inicio\.webp" alt="Pantalla de inicio" width="1280" height="800" loading="lazy" decoding="async">/);
  assert.match(shots, /alt="Inicio en el móvil" width="540" height="1200"/);
});

test("sin capturas no hay galería", () => {
  const html = renderPage(buildCatalog(config, [desktop, android], NOW).files["apps.json"], config);
  assert.doesNotMatch(html, /class="shots"/);
});

const noneFor = (html, os) => html.match(new RegExp(`<p class="primary-none" data-os="${os}" hidden>([^<]*)</p>`))?.[1];

test("cada sistema sin descarga tiene su mensaje, con el QR como salida en escritorio", () => {
  const html = renderPage(buildCatalog(config, [desktop, android], NOW).files["apps.json"], config);
  assert.equal(noneFor(html, "macos"), "Melomango no está disponible para macOS. Si tienes un móvil Android, escanea el código QR para descargarla allí. Estas son todas las descargas:");
  assert.equal(noneFor(html, "linux"), "Melomango no está disponible para Linux. Si tienes un móvil Android, escanea el código QR para descargarla allí. Estas son todas las descargas:");
  assert.equal(noneFor(html, "ios"), "Melomango no está disponible para iPhone ni iPad. Estas son todas las descargas:");
  assert.equal(noneFor(html, ""), "Melomango no está disponible para tu sistema. Estas son todas las descargas:");
  assert.equal(noneFor(html, "windows"), undefined);
  assert.equal(noneFor(html, "android"), undefined);
});

test("una plataforma prevista sin versión llega pronto, y sin APK no se ofrece el QR", () => {
  const planned = { ...config, apps: [{ ...config.apps[0], platforms: ["android", "windows", "macos"] }] };
  const html = renderPage(buildCatalog(planned, [desktop], NOW).files["apps.json"], planned);
  assert.equal(noneFor(html, "macos"), "Melomango para macOS llegará pronto. Estas son todas las descargas:");
  assert.equal(noneFor(html, "android"), "Melomango para Android llegará pronto. Estas son todas las descargas:");
  assert.equal(noneFor(html, "linux"), "Melomango no está disponible para Linux. Estas son todas las descargas:");
});

test("una app sin ninguna versión no lleva mensajes de sistema", () => {
  const html = renderPage(buildCatalog(config, [], NOW).files["apps.json"], config);
  assert.doesNotMatch(html, /class="primary-none"/);
});
