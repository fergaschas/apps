import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { buildCatalog } from "../scripts/catalog.mjs";
import { esc, formatSize, renderAppPage, renderNotes, renderPage } from "../scripts/site.mjs";

const readJson = (file) => JSON.parse(fs.readFileSync(new URL(file, import.meta.url), "utf8"));
const desktop = readJson("../examples/releases/melomango-v0.14.0/manifest.json");
const android = readJson("../examples/releases/melomango-android-v0.1.0/manifest.json");
const config = readJson("../catalog.json");
const NOW = { now: "2026-11-25T12:00:00Z" };

/** La página de una app (por defecto, Melomango) generada con `cfg` y `manifests`. */
function appPage(cfg, manifests, id = "melomango") {
  const apps = buildCatalog(cfg, manifests, NOW).files["apps.json"];
  return renderAppPage(apps.apps.find((a) => a.id === id), cfg);
}

test("la página lista la app con sus descargas, el SHA-256 y el QR del APK", () => {
  const apps = buildCatalog(config, [desktop, android], NOW).files["apps.json"];
  const html = appPage(config, [desktop, android]);
  assert.match(html, /<h1>Melomango<\/h1>/);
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
  const html = appPage(config, [desktop, android]);
  const help = fs.readFileSync(new URL("../site/ayuda.html", import.meta.url), "utf8");
  const anchors = [...html.matchAll(/href="ayuda\.html#([a-z0-9-]+)"/g)].map((m) => m[1]);
  assert.ok(anchors.includes("windows") && anchors.includes("android") && anchors.includes("sha256"));
  for (const id of new Set(anchors)) assert.match(help, new RegExp(`id="${id}"`), `falta #${id} en ayuda.html`);
  for (const os of ["android", "windows", "macos", "linux"]) assert.match(help, new RegExp(`id="${os}" data-os="${os}"`));
});

/** catalog.json con Castillito reducido a lo mínimo de un juego (sin subtítulo ni imagen) y sin versiones. */
const withGame = {
  ...config,
  apps: [
    ...config.apps.filter((a) => a.id !== "castillito"),
    { id: "castillito", name: "Castillito", description: "Un juego de cartas.", icon: "icons/castillito.svg", platforms: ["android"], kind: "game" },
  ],
};

const meta = (html, attr, name) => html.match(new RegExp(`<meta ${attr}="${name}" content="([^"]*)">`))?.[1];

test("la página principal lleva Open Graph con URLs absolutas", () => {
  const html = renderPage(buildCatalog(config, [desktop, android], NOW).files["apps.json"], config);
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
  const html = appPage(config, [desktop, android]);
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
  const html = appPage(config, [desktop, android]);
  for (const [os, section] of sections(html)) assert.doesNotMatch(section, /ayuda\.html#(android|windows|macos|linux)/, os);
  assert.equal(html.match(/href="ayuda\.html#windows"/g)?.length, 1);
});

test("la portada lista cada app con icono, nombre y descripción, y enlaza a su página sin descargas", () => {
  const html = renderPage(buildCatalog(withGame, [desktop, android], NOW).files["apps.json"], withGame);
  const cards = [...html.matchAll(/<a class="app-card" href="([^"]+)">([\s\S]*?)<\/a>/g)];
  assert.deepEqual(cards.map((m) => m[1]), ["melomango.html", "castillito.html"]);
  assert.match(cards[0][2], /<img class="icon" src="icons\/melomango\.svg" width="88" height="88" alt="">/);
  assert.match(cards[0][2], /<h2>Melomango<\/h2>/);
  assert.ok(cards[0][2].includes(config.apps[0].description));
  assert.match(cards[1][2], /<h2>Castillito <span class="badge">Juego<\/span><\/h2>/);
  assert.doesNotMatch(html, /releases\/download|class="primary|<article/);
});

test("la página de una app lleva su título, vuelta a la portada y Open Graph propio", () => {
  const html = appPage(config, [desktop, android]);
  assert.match(html, /<title>Melomango · Mis apps<\/title>/);
  assert.match(html, /<a href="\.\/">← Mis apps<\/a>/);
  assert.equal(meta(html, "name", "description"), config.apps[0].description);
  assert.equal(meta(html, "property", "og:title"), "Melomango");
  assert.equal(meta(html, "property", "og:description"), config.apps[0].description);
  assert.equal(meta(html, "property", "og:url"), `${config.siteUrl}/melomango.html`);
  assert.equal(meta(html, "property", "og:image"), `${config.siteUrl}/icons/melomango.png`);
});

test("sin imagen propia, la página de una app comparte la de la web", () => {
  const html = appPage(withGame, [desktop, android], "castillito");
  assert.equal(meta(html, "property", "og:image"), `${config.siteUrl}/og.png`);
});

test("el subtítulo sale en la portada y en la página de la app", () => {
  const titled = { ...withGame, apps: withGame.apps.map((a) => (a.id === "castillito" ? { ...a, subtitle: "La leyenda del Rey Tahúr" } : a)) };
  const home = renderPage(buildCatalog(titled, [desktop, android], NOW).files["apps.json"], titled);
  assert.match(home, /<h2>Castillito <span class="badge">Juego<\/span><\/h2>\s*<p class="subtitle">La leyenda del Rey Tahúr<\/p>/);
  const page = appPage(titled, [desktop, android], "castillito");
  assert.match(page, /<h1>Castillito <span class="badge">Juego<\/span><\/h1>\s*<p class="subtitle">La leyenda del Rey Tahúr<\/p>/);
  assert.match(page, /<title>Castillito: La leyenda del Rey Tahúr · Mis apps<\/title>/);
});

test("los juegos llevan la etiqueta «Juego» en su página; las apps no", () => {
  assert.match(appPage(withGame, [desktop, android], "castillito"), /<span class="badge">Juego<\/span>/);
  assert.doesNotMatch(appPage(withGame, [desktop, android]), /class="badge"/);
});

test("una plataforma sin versión sale como Próximamente", () => {
  const apps = buildCatalog(config, [desktop], NOW).files["apps.json"];
  const html = appPage(config, [desktop]);
  assert.match(html, /<h3>Android<\/h3>\s*<p class="meta">Próximamente<\/p>/);
  assert.doesNotMatch(html, /Descargar para Android/);
});

test("la descarga principal de Windows es el .exe", () => {
  const apps = buildCatalog(config, [desktop], NOW).files["apps.json"];
  const primary = appPage(config, [desktop]).match(/<div class="primary" data-os="windows"[\s\S]*?<\/div>/)[0];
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
  const html = appPage(config, [long, android]);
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
  const html = appPage(config, [desktop, android]);
  assert.match(html, /<img src="qr\/[^"]+" width="132" height="132"/);
});

test("las capturas salen en la ficha tras la descarga principal, con su tamaño y carga diferida", () => {
  const withShots = structuredClone(config);
  withShots.apps[0].screenshots = [
    { src: "screenshots/melomango/inicio.webp", alt: "Pantalla de inicio", width: 1280, height: 800 },
    { src: "screenshots/melomango/movil.webp", alt: "Inicio en el móvil", width: 540, height: 1200 },
  ];
  const html = appPage(withShots, [desktop, android]);
  const article = html.match(/<article class="app" id="melomango">[\s\S]*?<\/article>/)[0];
  const shots = article.match(/<ul class="shots"[\s\S]*?<\/ul>/)?.[0];
  assert.ok(shots, "faltan las capturas");
  assert.ok(article.indexOf(shots) > article.lastIndexOf('class="primary"'), "las capturas van después de la descarga principal");
  assert.ok(article.indexOf(shots) < article.indexOf('class="platforms"'));
  assert.match(shots, /<img src="screenshots\/melomango\/inicio\.webp" alt="Pantalla de inicio" width="1280" height="800" loading="lazy" decoding="async">/);
  assert.match(shots, /alt="Inicio en el móvil" width="540" height="1200"/);
});

test("sin capturas no hay galería", () => {
  const html = appPage(config, [desktop, android]);
  assert.doesNotMatch(html, /class="shots"/);
});

const noneFor = (html, os) => html.match(new RegExp(`<p class="primary-none" data-os="${os}" hidden>([^<]*)</p>`))?.[1];

test("cada sistema sin descarga tiene su mensaje, con el QR como salida en escritorio", () => {
  const html = appPage(config, [desktop, android]);
  assert.equal(noneFor(html, "macos"), "Melomango no está disponible para macOS. Si tienes un móvil Android, escanea el código QR para descargarla allí. Estas son todas las descargas:");
  assert.equal(noneFor(html, "linux"), "Melomango no está disponible para Linux. Si tienes un móvil Android, escanea el código QR para descargarla allí. Estas son todas las descargas:");
  assert.equal(noneFor(html, "ios"), "Melomango no está disponible para iPhone ni iPad. Estas son todas las descargas:");
  assert.equal(noneFor(html, ""), "Melomango no está disponible para tu sistema. Estas son todas las descargas:");
  assert.equal(noneFor(html, "windows"), undefined);
  assert.equal(noneFor(html, "android"), undefined);
});

test("una plataforma prevista sin versión llega pronto, y sin APK no se ofrece el QR", () => {
  const planned = { ...config, apps: [{ ...config.apps[0], platforms: ["android", "windows", "macos"] }] };
  const html = appPage(planned, [desktop]);
  assert.equal(noneFor(html, "macos"), "Melomango para macOS llegará pronto. Estas son todas las descargas:");
  assert.equal(noneFor(html, "android"), "Melomango para Android llegará pronto. Estas son todas las descargas:");
  assert.equal(noneFor(html, "linux"), "Melomango no está disponible para Linux. Estas son todas las descargas:");
});

test("una app sin ninguna versión no lleva mensajes de sistema", () => {
  const html = appPage(config, []);
  assert.doesNotMatch(html, /class="primary-none"/);
});

test("un .zip de Windows se ofrece como portable cuando no hay instalador", () => {
  const zip = structuredClone(desktop);
  zip.platforms.windows.assets = [{ ...zip.platforms.windows.assets[0], type: "zip", file: `melomango-${zip.version}-windows-x64.zip` }];
  delete zip.platforms.windows.assets[0].updater;
  const html = appPage(config, [zip, android]);
  assert.match(html, /<a href="[^"]+windows-x64\.zip">Portable \(\.zip\) · x64<\/a>/);
  const primary = html.match(/<div class="primary" data-os="windows"[\s\S]*?<\/div>/)[0];
  assert.match(primary, /windows-x64\.zip"/);
});

test("la ayuda explica el .zip portable de Windows", () => {
  const help = fs.readFileSync(new URL("../site/ayuda.html", import.meta.url), "utf8");
  const windows = help.match(/<section class="help-section" id="windows"[\s\S]*?<\/section>/)[0];
  assert.match(windows, /<h3>Si es un \.zip \(portable\)<\/h3>/);
});

test("un APK solo para arm64 avisa de que hace falta un móvil de 64 bits", () => {
  const arm = structuredClone(android);
  arm.platforms.android.assets[0].arch = "arm64";
  const html = appPage(config, [desktop, arm]);
  assert.match(html, /Android 8\.0 o posterior, 64 bits/);
  assert.match(html, />APK · ARM64<\/a>/);
  assert.doesNotMatch(appPage(config, [desktop, android]), /64 bits/);
});

test("cada tarjeta lleva una portada con el color de su icono, difuminado, y una llamada a sus descargas", () => {
  const html = renderPage(buildCatalog(withGame, [desktop, android], NOW).files["apps.json"], withGame);
  const card = html.match(/<a class="app-card"[\s\S]*?<\/a>/)[0];
  assert.match(card, /<div class="cover">\s*<img class="glow" src="icons\/melomango\.svg" alt="" aria-hidden="true">\s*<img class="icon"/);
  assert.match(card, /<div class="card-body">[\s\S]*<h2>[\s\S]*<span class="go">Ver descargas <span aria-hidden="true">→<\/span><\/span>\s*<\/div>/);
});

test("la cabecera de la portada lleva la marca de Mis apps junto al título", () => {
  const html = renderPage(buildCatalog(withGame, [desktop, android], NOW).files["apps.json"], withGame);
  assert.match(html, /<header class="site-head">\s*<h1><img class="mark" src="favicon\.svg" width="44" height="44" alt="">Mis apps<\/h1>/);
});

test("la ficha de la app abre con la franja de su color y el icono grande montado encima", () => {
  const html = appPage(config, [desktop, android]);
  assert.match(html, /<article class="app" id="melomango">\s*<div class="cover app-cover">\s*<img class="glow" src="icons\/melomango\.svg" alt="" aria-hidden="true">\s*<\/div>\s*<header class="app-head">\s*<img class="icon" src="icons\/melomango\.svg" width="104" height="104" alt="">\s*<div>\s*<h1>Melomango<\/h1>\s*<\/div>\s*<p class="description">/);
});
