// site/app.js en un DOM simulado, sobre la página generada con los ejemplos.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { JSDOM, ResourceLoader } from "jsdom";
import { buildCatalog } from "../scripts/catalog.mjs";
import { renderPage } from "../scripts/site.mjs";

const readJson = (file) => JSON.parse(fs.readFileSync(new URL(file, import.meta.url), "utf8"));
const config = readJson("../catalog.json");
const manifests = [
  readJson("../examples/releases/melomango-v0.14.0/manifest.json"),
  readJson("../examples/releases/melomango-android-v0.1.0/manifest.json"),
];
const html = renderPage(buildCatalog(config, manifests, { now: "2026-11-25T12:00:00Z" }).files["apps.json"], config);
const appJs = fs.readFileSync(new URL("../site/app.js", import.meta.url), "utf8");

const UA = {
  windows: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
  android: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36",
  macos: "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
  otro: "Mozilla/5.0 (PlayStation 5 7.00) AppleWebKit/605.1.15 (KHTML, like Gecko)",
};

/** Carga la página como la vería un visitante de `os` y ejecuta app.js. */
function visit(os) {
  const dom = new JSDOM(html, { resources: new ResourceLoader({ userAgent: UA[os] }), runScripts: "outside-only" });
  dom.window.eval(appJs);
  return dom.window.document;
}

const platformsOf = (doc) => doc.querySelector("#melomango .platforms");

for (const [os, other] of [["windows", "android"], ["android", "windows"]]) {
  test(`desde ${os}, su plataforma va primero y las demás en «Otras plataformas» plegado`, () => {
    const platforms = platformsOf(visit(os));
    const first = platforms.firstElementChild;
    assert.equal(first.dataset.os, os);
    assert.ok(first.classList.contains("current"));
    const others = platforms.querySelector(":scope > details.others");
    assert.ok(others, "falta el desplegable de otras plataformas");
    assert.equal(others.open, false);
    assert.equal(others.querySelector("summary").textContent, "Otras plataformas");
    assert.ok(others.querySelector(`.platform[data-os="${other}"]`));
  });
}

test("desde un sistema sin descarga, se ven todas las plataformas sin plegar", () => {
  const doc = visit("macos");
  assert.equal(doc.querySelector("details.others"), null);
  assert.deepEqual([...platformsOf(doc).children].map((el) => el.dataset.os), ["android", "windows"]);
  const shown = [...doc.querySelectorAll(".primary-none")].filter((p) => !p.hidden);
  assert.deepEqual(shown.map((p) => p.dataset.os), ["macos"]);
});

test("desde un sistema que no se reconoce, sale el mensaje genérico", () => {
  const shown = [...visit("otro").querySelectorAll(".primary-none")].filter((p) => !p.hidden);
  assert.deepEqual(shown.map((p) => p.dataset.os), [""]);
});

test("desde un sistema con descarga no sale ningún mensaje", () => {
  assert.equal([...visit("windows").querySelectorAll(".primary-none")].filter((p) => !p.hidden).length, 0);
});

test("sin JavaScript no hay desplegable de otras plataformas", () => {
  assert.doesNotMatch(html, /class="others"/);
});

test("en el índice se muestra la descarga del sistema del visitante", () => {
  const withGame = {
    ...config,
    apps: [...config.apps, { id: "castillito", name: "Castillito", description: "Un juego.", icon: "icons/castillito.svg", platforms: ["android"], kind: "game" }],
  };
  const page = renderPage(buildCatalog(withGame, manifests, { now: "2026-11-25T12:00:00Z" }).files["apps.json"], withGame);
  const dom = new JSDOM(page, { resources: new ResourceLoader({ userAgent: UA.windows }), runScripts: "outside-only" });
  dom.window.eval(appJs);
  const links = [...dom.window.document.querySelectorAll(".index-download")];
  assert.deepEqual(links.filter((a) => !a.hidden).map((a) => a.dataset.os), ["windows"]);
});
