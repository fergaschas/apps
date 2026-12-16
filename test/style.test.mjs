import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const css = fs.readFileSync(new URL("../site/style.css", import.meta.url), "utf8");

/** Variables de color del primer bloque `:root { … }` que aparece a partir de `from`. */
function palette(from = 0) {
  const start = css.indexOf(":root {", from);
  const body = css.slice(start, css.indexOf("}", start));
  return Object.fromEntries([...body.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})/gi)].map((m) => [m[1], m[2]]));
}

const light = palette();
const dark = { ...light, ...palette(css.indexOf("prefers-color-scheme: dark")) };

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

// WCAG AA para texto normal: 4,5:1.
const PAIRS = [
  ...["text", "muted", "accent", "accent-hover"].flatMap((fg) => ["bg", "surface", "surface-2"].map((bg) => [fg, bg])),
  ["on-accent", "accent"],
  ["on-accent", "accent-hover"],
];

for (const [name, colors] of [["claro", light], ["oscuro", dark]]) {
  test(`el texto de la paleta en tema ${name} tiene contraste AA`, () => {
    for (const [fg, bg] of PAIRS) {
      const ratio = contrast(colors[fg], colors[bg]);
      assert.ok(ratio >= 4.5, `--${fg} ${colors[fg]} sobre --${bg} ${colors[bg]}: ${ratio.toFixed(2)}:1`);
    }
  });
}

test("el atributo hidden oculta aunque una clase cambie el display", () => {
  assert.match(css, /\[hidden\]\s*\{\s*display:\s*none\s*!important;?\s*\}/);
});

/** Cuerpo de la regla cuyo selector es exactamente `selector`. */
const rule = (selector) => css.match(new RegExp(`(?:^|\\n)${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\{([^}]*)\\}`))?.[1] ?? "";

test("los desplegables y los enlaces sueltos tienen zona de toque de 24 px", () => {
  assert.match(rule("summary"), /padding-block:\s*3px/);
  const links = rule(".help-link,\nfooter a");
  assert.match(links, /display:\s*inline-block/);
  assert.match(links, /padding-block:\s*[2-9]px/);
});

test("el QR mide lo mismo en el HTML y en el CSS", () => {
  assert.match(rule(".qr img"), /width:\s*132px;[\s\S]*height:\s*132px/);
});

test("en el móvil la descripción de la ficha ocupa todo el ancho, bajo el icono y el nombre", () => {
  const mobile = css.slice(css.lastIndexOf("@media (max-width: 520px)"));
  // Primera regla cuya lista de selectores empieza por `selector`.
  const block = (selector) => mobile.match(new RegExp(`${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[^{]*\\{([^}]*)\\}`))?.[1] ?? "";
  assert.match(block(".app-head"), /display:\s*grid/);
  assert.match(block(".app-head > div"), /display:\s*contents/);
  assert.match(block(".app-head p"), /grid-column:\s*1\s*\/\s*-1/);
  assert.match(block(".app-head .icon"), /width:\s*48px/);
});

test("el párrafo de la cabecera no parte sus enlaces ni deja una palabra sola", () => {
  assert.match(rule(".site-head p"), /text-wrap:\s*pretty/);
  assert.match(rule(".site-head p a"), /white-space:\s*nowrap/);
});

test("el favicon usa el acento de la paleta clara", () => {
  const favicon = fs.readFileSync(new URL("../site/favicon.svg", import.meta.url), "utf8");
  assert.ok(favicon.includes(`fill="${light.accent}"`), `el favicon no usa ${light.accent}`);
});

test("la descripción de la ficha va en gris y pegada al nombre", () => {
  assert.match(rule(".app-head p"), /margin:\s*4px 0 0;[\s\S]*color:\s*var\(--muted\)/);
  assert.match(rule(".homepage"), /display:\s*inline-block/);
});

test("el enlace de vuelta de la página de una app deja aire arriba", () => {
  assert.match(rule("main > .back"), /padding-top:\s*\d+px/);
});

test("la portada de cada tarjeta difumina el icono para teñirse de su color", () => {
  assert.match(rule(".cover"), /position:\s*relative/);
  assert.match(rule(".cover"), /overflow:\s*hidden/);
  assert.match(rule(".cover .glow"), /filter:\s*blur\(\d+px\)/);
});

test("la tarjeta se eleva al pasar por encima, salvo con movimiento reducido", () => {
  assert.match(rule(".app-card:hover"), /transform:\s*translateY\(-\d+px\)/);
  assert.match(css, /prefers-reduced-motion: reduce\)\s*\{[^@]*\.app-card[^{]*\{[^}]*transform:\s*none/);
});
