#!/usr/bin/env node
// Publica los borradores de las apps cuyo adelanto ya ha terminado (revealAt en catalog.json).
//
//   node scripts/reveal-releases.mjs --repo fergaschas/apps
//
// Lo lanza pages.yml antes de leer las releases. Necesita GITHUB_TOKEN con permiso para
// escribir en el repo. Solo toca borradores creados antes de revealAt: los posteriores son
// de una publicación en marcha.

import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

/** Borradores que ya toca publicar. */
export function draftsToReveal(config, releases, now = new Date()) {
  const due = config.apps.filter((a) => a.revealAt && new Date(a.revealAt) <= new Date(now));
  return releases.filter(
    (r) => r.draft && due.some((a) => new RegExp(`^${a.id}(-(android|windows|macos|linux))?-v\\d`).test(r.tag_name) && new Date(r.created_at) < new Date(a.revealAt)),
  );
}

async function main() {
  const { values: args } = parseArgs({ options: { repo: { type: "string" } } });
  if (!args.repo) throw new Error("Uso: node scripts/reveal-releases.mjs --repo <usuario>/<repo>");
  const config = JSON.parse(fs.readFileSync(path.join(ROOT, "catalog.json"), "utf8"));
  if (!config.apps.some((a) => a.revealAt && new Date(a.revealAt) <= new Date())) return;

  const api = async (url, options = {}) => {
    const res = await fetch(`https://api.github.com/repos/${args.repo}/${url}`, {
      ...options,
      headers: { "User-Agent": "apps-catalog", Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", Authorization: `Bearer ${process.env.GITHUB_TOKEN}` },
    });
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status} ${await res.text()}`);
    return res.json();
  };
  const releases = [];
  for (let page = 1; ; page++) {
    const batch = await api(`releases?per_page=100&page=${page}`);
    releases.push(...batch);
    if (batch.length < 100) break;
  }
  for (const r of draftsToReveal(config, releases)) {
    await api(`releases/${r.id}`, { method: "PATCH", body: JSON.stringify({ draft: false, make_latest: "false" }) });
    console.log(`Publicada ${r.tag_name}`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
