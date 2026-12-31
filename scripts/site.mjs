// Genera el HTML de la web a partir del catálogo. La página sale ya renderizada
// (funciona sin JavaScript); site/app.js solo destaca la descarga del sistema del
// visitante y añade los botones de copiar.

const PLATFORM_LABEL = { android: "Android", windows: "Windows", macos: "macOS", linux: "Linux" };
const TYPE_LABEL = {
  apk: "APK",
  exe: "Instalador (.exe)",
  msi: "Instalador MSI (.msi)",
  zip: "Portable (.zip)",
  dmg: "Imagen de disco (.dmg)",
  AppImage: "AppImage",
  deb: "Paquete .deb",
  "app.tar.gz": "Paquete del actualizador",
};
const ARCH_LABEL = { x64: "x64", arm64: "ARM64", universal: "" };
// Qué archivo se ofrece como descarga principal en cada plataforma.
const PREFERRED = { android: ["apk"], windows: ["exe", "msi", "zip"], macos: ["dmg"], linux: ["AppImage", "deb"] };

/** Líneas de las notas que se ven antes de «Ver todas las novedades». */
const NOTES_LIMIT = 8;

const ANDROID_API = { 21: "5.0", 22: "5.1", 23: "6", 24: "7.0", 25: "7.1", 26: "8.0", 27: "8.1", 28: "9", 29: "10", 30: "11", 31: "12", 32: "12L", 33: "13", 34: "14", 35: "15", 36: "16" };

/** Escapa texto para HTML (contenido y atributos). */
export function esc(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

const inlineMarkdown = (s) =>
  esc(s)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/g, '<a href="$2" rel="noopener">$1</a>');

const LIST_ITEM = /^(\s*)[-*] (.*)$/;

/** Árbol de una lista: cada punto con más sangría que el primero cuelga del anterior. */
function parseList(lines) {
  const base = lines[0].indent;
  const items = [];
  for (let i = 0; i < lines.length; ) {
    const { text } = lines[i++];
    const children = [];
    while (i < lines.length && lines[i].indent > base) children.push(lines[i++]);
    items.push({ text, children: children.length ? parseList(children) : [] });
  }
  return items;
}

/**
 * Las notas como una secuencia de párrafos y puntos de lista de primer nivel:
 * { p: [líneas] } o { li: { text, children } }, con `list` para saber qué
 * puntos seguidos forman la misma lista.
 */
function parseNotes(markdown) {
  const units = [];
  let list = 0;
  for (const block of markdown.replace(/\r\n/g, "\n").trim().split(/\n{2,}/)) {
    const runs = [];
    for (const line of block.split("\n")) {
      const match = LIST_ITEM.exec(line);
      const kind = match ? "list" : "text";
      if (runs.at(-1)?.kind !== kind) runs.push({ kind, lines: [] });
      runs.at(-1).lines.push(match ? { indent: match[1].replace(/\t/g, "    ").length, text: match[2] } : line);
    }
    for (const run of runs) {
      if (run.kind === "text") units.push({ p: run.lines });
      else {
        list++;
        for (const li of parseList(run.lines)) units.push({ li, list });
      }
    }
  }
  return units;
}

/** Líneas que ocupa un párrafo o un punto con todos sus subpuntos. */
const unitSize = (u) => (u.p ? u.p.length : 1 + u.li.children.reduce((n, li) => n + unitSize({ li }), 0));

const renderItems = (items) => `<ul>${items.map((li) => `<li>${inlineMarkdown(li.text)}${li.children.length ? renderItems(li.children) : ""}</li>`).join("")}</ul>`;

/** Une los puntos seguidos de la misma lista en un solo <ul>. */
function renderUnits(units) {
  const html = [];
  for (let i = 0; i < units.length; ) {
    if (units[i].p) {
      html.push(`<p>${units[i++].p.map(inlineMarkdown).join("<br>")}</p>`);
      continue;
    }
    const items = [];
    const { list } = units[i];
    while (i < units.length && units[i].list === list) items.push(units[i++].li);
    html.push(renderItems(items));
  }
  return html.join("\n");
}

/**
 * Markdown mínimo y seguro para las notas: párrafos, listas con sublistas, **negrita**,
 * `código` y enlaces https. Con `limit`, muestra unas `limit` líneas (sin partir un
 * punto, y al menos el primero) y pliega el resto en «Ver todas las novedades».
 */
export function renderNotes(markdown, { limit } = {}) {
  const units = parseNotes(markdown);
  const total = units.reduce((n, u) => n + unitSize(u), 0);
  if (!limit || total <= limit + 1) return renderUnits(units);
  let shown = 0;
  let used = 0;
  while (shown < units.length && (shown === 0 || used + unitSize(units[shown]) <= limit)) used += unitSize(units[shown++]);
  if (shown === units.length) return renderUnits(units);
  return `${renderUnits(units.slice(0, shown))}\n<details class="more"><summary>Ver todas las novedades</summary>\n${renderUnits(units.slice(shown))}\n</details>`;
}

const sizeFormat = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 1 });
export const formatSize = (bytes) =>
  bytes >= 1024 * 1024 ? `${sizeFormat.format(bytes / 1024 / 1024)} MB` : `${sizeFormat.format(Math.max(1, Math.round(bytes / 1024)))} KB`;

const dateFormat = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Madrid" });
export const formatDate = (iso) => dateFormat.format(new Date(iso));

/** Ruta del QR de un archivo dentro de la web. */
export const qrPath = (asset) => `qr/${asset.file}.svg`;

function requirement(platform, data) {
  if (platform === "android") {
    const version = ANDROID_API[data.minSdk];
    const base = version ? `Android ${version} o posterior` : `Android con API ${data.minSdk} o posterior`;
    // Un APK solo para arm64 no se instala en móviles de 32 bits.
    return data.assets.every((a) => a.arch === "arm64") ? `${base}, 64 bits` : base;
  }
  return data.minOsVersion ? `${PLATFORM_LABEL[platform]} ${data.minOsVersion} o posterior` : "";
}

const downloadable = (data) => data.assets.filter((a) => a.download !== false);

function mainAsset(platform, data) {
  const assets = downloadable(data);
  for (const type of PREFERRED[platform]) {
    const found = assets.find((a) => a.type === type);
    if (found) return found;
  }
  return assets[0];
}

function assetLabel(asset) {
  return [TYPE_LABEL[asset.type], ARCH_LABEL[asset.arch]].filter(Boolean).join(" · ");
}

function renderPrimary(app, platform, data) {
  const asset = mainAsset(platform, data);
  if (!asset) return "";
  return `
      <div class="primary" data-os="${platform}" hidden>
        <a class="button" href="${esc(asset.url)}">
          <span>Descargar para ${PLATFORM_LABEL[platform]}</span>
          <small>${esc(app.name)} ${esc(data.version)} · ${formatSize(asset.size)}</small>
        </a>
        <a class="help-link" href="ayuda.html#${platform}">¿Cómo se instala en ${PLATFORM_LABEL[platform]}?</a>
      </div>`;
}

function renderAsset(asset, platform) {
  return `
            <li class="file">
              <a href="${esc(asset.url)}">${esc(assetLabel(asset))}</a>
              <span class="meta">${formatSize(asset.size)}</span>
              ${
                platform === "android"
                  ? `<figure class="qr">
                <img src="${esc(qrPath(asset))}" width="132" height="132" alt="Código QR del enlace de descarga del APK">
                <figcaption>Escanéalo con el móvil para descargarlo allí.</figcaption>
              </figure>`
                  : ""
              }
            </li>`;
}

function renderPlatform(platform, data) {
  if (!data) {
    return `
        <section class="platform soon" data-os="${platform}">
          <h3>${PLATFORM_LABEL[platform]}</h3>
          <p class="meta">Próximamente</p>
        </section>`;
  }
  const req = requirement(platform, data);
  return `
        <section class="platform" data-os="${platform}">
          <h3>${PLATFORM_LABEL[platform]} <span class="version">${esc(data.version)}</span></h3>
          <p class="meta"><time datetime="${esc(data.date)}">${formatDate(data.date)}</time>${req ? ` · ${esc(req)}` : ""}</p>
          <ul class="files">${downloadable(data).map((a) => renderAsset(a, platform)).join("")}
          </ul>
          <details class="notes">
            <summary>Novedades de la ${esc(data.version)}</summary>
            ${renderNotes(data.notes, { limit: NOTES_LIMIT })}
          </details>${renderTech(data)}
        </section>`;
}

/** Nombre y SHA-256 de cada archivo de una plataforma, plegados. */
function renderTech(data) {
  const hashes = downloadable(data)
    .map(
      (a) => `
              <dt>${esc(a.file)}</dt>
              <dd><code>${esc(a.sha256)}</code> <button type="button" class="copy" data-copy="${esc(a.sha256)}" hidden>Copiar</button></dd>`,
    )
    .join("");
  return `
          <details class="tech">
            <summary>Detalles técnicos</summary>
            <dl class="hashes">${hashes}
            </dl>
            <a class="help-link" href="ayuda.html#sha256">Cómo comprobar el SHA-256</a>
          </details>`;
}

/** Plataformas en el orden de catalog.json, y después las que tengan versión sin estar en él. */
const platformOrder = (app, wanted) => [...wanted, ...Object.keys(app.platforms).filter((p) => !wanted.includes(p))];

const badge = (app) => (app.kind === "game" ? ` <span class="badge">Juego</span>` : "");

const VISITOR_LABEL = { ...PLATFORM_LABEL, ios: "iPhone ni iPad", "": "tu sistema" };

/**
 * Un mensaje por cada sistema del visitante sin descarga (y uno genérico, data-os="",
 * para un sistema que no se reconoce). app.js muestra el que toca.
 */
function renderUnavailable(app, wanted, available) {
  if (!available.length) return "";
  const qr = available.includes("android") ? " Si tienes un móvil Android, escanea el código QR para descargarla allí." : "";
  return Object.keys(VISITOR_LABEL)
    .filter((os) => !available.includes(os))
    .map((os) => {
      const label = VISITOR_LABEL[os];
      const why = wanted.includes(os) ? `${app.name} para ${label} llegará pronto.` : `${app.name} no está disponible para ${label}.`;
      const hint = ["windows", "macos", "linux"].includes(os) ? qr : "";
      return `
      <p class="primary-none" data-os="${os}" hidden>${esc(why + hint)} Estas son todas las descargas:</p>`;
    })
    .join("");
}

/** Capturas de la ficha, en una fila que se desliza en horizontal. */
function renderShots(app) {
  if (!app.screenshots?.length) return "";
  const items = app.screenshots.map(
    (shot) => `
        <li><img src="${esc(shot.src)}" alt="${esc(shot.alt)}" width="${shot.width}" height="${shot.height}" loading="lazy" decoding="async"></li>`,
  );
  return `
      <ul class="shots" aria-label="Capturas de ${esc(app.name)}">${items.join("")}
      </ul>`;
}

/** Nombre (con la etiqueta de juego) y subtítulo, para la portada (h2) y la página de la app (h1). */
function appTitle(app, tag) {
  return `<${tag}>${esc(app.name)}${badge(app)}</${tag}>${app.subtitle ? `
          <p class="subtitle">${esc(app.subtitle)}</p>` : ""}`;
}

function renderApp(app, wanted) {
  const order = platformOrder(app, wanted);
  const available = order.filter((p) => app.platforms[p]);
  return `
    <article class="app" id="${esc(app.id)}">
      <div class="cover app-cover">
        <img class="glow" src="${esc(app.icon)}" alt="" aria-hidden="true">
      </div>
      <header class="app-head">
        <img class="icon" src="${esc(app.icon)}" width="104" height="104" alt="">
        <div>
          ${appTitle(app, "h1")}
        </div>
        <p class="description">${esc(app.description)}</p>${app.homepage ? `
        <a class="homepage" href="${esc(app.homepage)}" rel="noopener">Página del proyecto</a>` : ""}
      </header>
      ${available.map((p) => renderPrimary(app, p, app.platforms[p])).join("")}${renderShots(app)}
${renderUnavailable(app, wanted, available)}
      <div class="platforms">${order.map((p) => renderPlatform(p, app.platforms[p])).join("")}
      </div>
    </article>`;
}

/** Tarjeta de la portada: icono, nombre y descripción, que lleva a la página de la app. */
function renderCard(app) {
  return `
      <li>
        <a class="app-card" href="${esc(app.id)}.html">
          <div class="cover">
            <img class="glow" src="${esc(app.icon)}" alt="" aria-hidden="true">
            <img class="icon" src="${esc(app.icon)}" width="88" height="88" alt="">
          </div>
          <div class="card-body">
            ${appTitle(app, "h2")}
            <p>${esc(app.description)}</p>
            <span class="go">Ver descargas <span aria-hidden="true">→</span></span>
          </div>
        </a>
      </li>`;
}

const dayFormat = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "long", timeZone: "Europe/Madrid" });

/** Tarjeta de una app que aún no se puede enseñar: sin nombre ni enlace. app.js pone la cuenta atrás. */
function renderTeaser(teaser) {
  const until = esc(teaser.revealAt);
  return `
      <li>
        <div class="app-card teaser">
          <div class="cover">
            <img class="glow" src="icons/misterio.svg" alt="" aria-hidden="true">
            <img class="icon" src="icons/misterio.svg" width="88" height="88" alt="">
          </div>
          <div class="card-body">
            <h2>${esc(teaser.title)} <span class="badge">Próximamente</span></h2>
            <p>${esc(teaser.description)}</p>
            <p class="reveal"><span>Se desvela el <time datetime="${until}">${dayFormat.format(new Date(teaser.revealAt))}</time></span><span class="countdown" data-until="${until}" hidden></span></p>
          </div>
        </div>
      </li>`;
}

const SITE_DESCRIPTION = "Descargas de mis apps para Android y escritorio.";

/** El <head> de las dos páginas generadas. `path` es la ruta de la página dentro de la web. */
function renderHead(config, { title, ogTitle, description, path, image }) {
  return `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; base-uri 'none'; form-action 'none'">
  <meta name="color-scheme" content="light dark">
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="Mis apps">
  <meta property="og:title" content="${esc(ogTitle)}">
  <meta property="og:description" content="${esc(description)}">
  <meta property="og:url" content="${esc(config.siteUrl)}/${esc(path)}">
  <meta property="og:image" content="${esc(config.siteUrl)}/${esc(image?.src ?? "og.png")}">
  <meta property="og:image:alt" content="${esc(image?.alt ?? "Icono de Mis apps: cuatro apps en cuadrícula")}">
  <meta property="og:locale" content="es_ES">
  <meta name="twitter:card" content="summary">
  <link rel="icon" href="favicon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="style.css">
  <script src="app.js" defer></script>
</head>`;
}

function renderFooter(config, generated) {
  const repoUrl = `https://github.com/${config.repo}`;
  return `
  <footer>
    <p>El código de estas apps está en repositorios privados; aquí solo se publican las versiones. Comprueba el SHA-256 si descargas desde otro sitio.</p>
    <p><a href="ayuda.html">Cómo instalar</a> · <a href="${repoUrl}">Repositorio</a> · <a href="apps.json">apps.json</a> · Actualizada el <time datetime="${esc(generated)}">${formatDate(generated)}</time></p>
  </footer>
</body>
</html>
`;
}

/** Portada: una tarjeta por app de apps.json, en su orden, que lleva a la página de la app, y al final los adelantos. */
export function renderPage(apps, config, teasers = []) {
  const repoUrl = `https://github.com/${config.repo}`;
  return `${renderHead(config, { title: "Mis apps", ogTitle: "Mis apps", description: SITE_DESCRIPTION, path: "" })}
<body>
  <main>
    <header class="site-head">
      <h1><img class="mark" src="favicon.svg" width="44" height="44" alt="">Mis apps</h1>
      <p>Descargas para Android y escritorio. Las versiones se publican en <a href="${repoUrl}/releases">GitHub Releases</a> y esta página se actualiza sola.</p>
    </header>
    <ul class="app-list">${apps.apps.map(renderCard).join("")}${teasers.map(renderTeaser).join("")}
    </ul>
  </main>${renderFooter(config, apps.generated)}`;
}

/**
 * Página de una app (`<id>.html`), con sus descargas. `app` es su entrada de apps.json y
 * `config` es catalog.json (de él sale el orden de las plataformas y las que aún no tienen
 * versión, que salen como «Próximamente»).
 */
export function renderAppPage(app, config, { generated = new Date().toISOString() } = {}) {
  const wanted = config.apps.find((a) => a.id === app.id)?.platforms ?? [];
  const name = app.subtitle ? `${app.name}: ${app.subtitle}` : app.name;
  const head = renderHead(config, {
    title: `${name} · Mis apps`,
    ogTitle: name,
    description: app.description,
    path: `${app.id}.html`,
    image: app.image && { src: app.image, alt: `Icono de ${app.name}` },
  });
  return `${head}
<body>
  <main>
    <p class="back"><a href="./">← Mis apps</a></p>
${renderApp(app, wanted)}
  </main>${renderFooter(config, generated)}`;
}
