import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildCatalog, splitByReveal, validateSchema } from "../scripts/catalog.mjs";
import { renderPage } from "../scripts/site.mjs";
import { draftsToReveal } from "../scripts/reveal-releases.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const base = JSON.parse(fs.readFileSync(path.join(ROOT, "catalog.json"), "utf8"));
const REVEAL = "2027-01-06T00:00:00+01:00";
const BEFORE = "2027-01-05T22:59:59Z";
const AFTER = "2027-01-05T23:00:00Z";
const secret = {
  id: "secreta", name: "Nombre Secreto", description: "Descripción secreta.", icon: "icons/castillito.svg", image: "icons/castillito.png",
  platforms: ["android"], revealAt: REVEAL, teaser: { title: "¿?", description: "Algo se acerca." },
};
const config = { ...base, apps: [...base.apps.filter((a) => !a.revealAt), secret] };
const manifest = {
  ...JSON.parse(fs.readFileSync(path.join(ROOT, "examples/releases/melomango-android-v0.1.0/manifest.json"), "utf8")),
  app: "secreta", version: "1.0.0", tag: "secreta-v1.0.0",
};

test("revealAt y teaser van juntos en catalog.json", () => {
  assert.deepEqual(validateSchema("catalog", config), []);
  const { teaser, ...withoutTeaser } = secret;
  assert.notDeepEqual(validateSchema("catalog", { ...config, apps: [withoutTeaser] }), []);
  const { revealAt, ...withoutDate } = secret;
  assert.notDeepEqual(validateSchema("catalog", { ...config, apps: [withoutDate] }), []);
});

test("antes de su fecha, ni el catálogo ni los avisos nombran la app", () => {
  const { files, warnings } = buildCatalog(config, [manifest], { now: BEFORE });
  assert.doesNotMatch(JSON.stringify(files) + warnings.join(), /secret/i);
  assert.equal(files["secreta/latest.json"], undefined);
});

test("desde su fecha sale como cualquier otra, sin restos del adelanto", () => {
  const { files } = buildCatalog(config, [manifest], { now: AFTER });
  const app = files["apps.json"].apps.find((a) => a.id === "secreta");
  assert.equal(app.name, "Nombre Secreto");
  assert.equal(app.platforms.android.version, "1.0.0");
  assert.equal(app.teaser, undefined);
  assert.equal(app.revealAt, undefined);
  assert.deepEqual(validateSchema("apps", files["apps.json"]), []);
  assert.deepEqual(splitByReveal(config, AFTER).teasers, []);
});

test("la portada enseña el adelanto con su fecha, sin enlace ni nombre", () => {
  const { teasers } = splitByReveal(config, BEFORE);
  const html = renderPage(buildCatalog(config, [], { now: BEFORE }).files["apps.json"], config, teasers);
  const card = html.match(/<div class="app-card teaser">[\s\S]*?<\/li>/)[0];
  assert.match(card, /<h2>¿\?/);
  assert.match(card, /Próximamente/);
  assert.match(card, /<time datetime="2027-01-06T00:00:00\+01:00">6 de enero<\/time>/);
  assert.match(card, /class="countdown" data-until="2027-01-06T00:00:00\+01:00" hidden/);
  assert.doesNotMatch(card, /<a /);
  assert.doesNotMatch(html, /secret/i);
});

test("la web generada antes de la fecha no contiene la página, el icono ni el nombre", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "teaser-"));
  try {
    const cfg = path.join(dir, "catalog.json");
    fs.writeFileSync(cfg, JSON.stringify(config));
    const build = (now) => {
      const out = path.join(dir, "web");
      execFileSync(process.execPath, [path.join(ROOT, "scripts/build-site.mjs"), "--config", cfg, "--manifests", path.join(ROOT, "examples/releases"), "--out", out, "--now", now], { stdio: "ignore" });
      return fs.readdirSync(out, { recursive: true }).map((f) => f.replaceAll("\\", "/"));
    };
    // Castillito comparte icono con la secreta en esta prueba: se quita para ver que el icono desaparece.
    fs.writeFileSync(cfg, JSON.stringify({ ...config, apps: config.apps.filter((a) => a.id !== "castillito") }));
    const before = build(BEFORE);
    assert.ok(!before.some((f) => /secreta|castillito/.test(f)), before.join());
    const after = build(AFTER);
    assert.ok(after.includes("secreta.html") && after.includes("icons/castillito.svg") && after.includes("icons/castillito.png"));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("al llegar la fecha se publican solo los borradores de esa app hechos antes", () => {
  const release = (tag_name, created_at, draft = true) => ({ tag_name, created_at, draft });
  const releases = [
    release("secreta-v1.0.0", "2026-12-31T03:00:00Z"),
    release("secreta-android-v0.9.0", "2026-12-30T03:00:00Z"),
    release("secreta-v0.8.0", "2026-12-29T03:00:00Z", false),
    release("secreta-v1.1.0", "2027-01-07T03:00:00Z"),
    release("melomango-v9.0.0", "2026-12-31T03:00:00Z"),
    release("secretaria-v1.0.0", "2026-12-31T03:00:00Z"),
  ];
  assert.deepEqual(draftsToReveal(config, releases, BEFORE), []);
  assert.deepEqual(draftsToReveal(config, releases, AFTER).map((r) => r.tag_name), ["secreta-v1.0.0", "secreta-android-v0.9.0"]);
});
