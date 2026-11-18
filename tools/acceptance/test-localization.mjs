#!/usr/bin/env node
// SecurityAuditor — P1 (idioma): guarda de regressão da localização pt-BR das CLIs operador.
// Roda as CLIs internas e verifica: (a) âncoras pt-BR presentes; (b) prosa operador em inglês ausente.
// NÃO trata termos técnicos/identificadores como falha (Scope Guard, Autopilot, runtime, playwright-core,
// verdict/status em --json, flags, nomes de comando permanecem). Hermético, offline, sem LLM.

import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, "..", "..");
let n = 0, fail = 0;
function t(name, fn) { n++; try { fn(); console.log(`  ok   ${name}`); } catch (e) { fail++; console.log(`  FAIL ${name}: ${e.message}`); } }

// Hermetic run: no inherited .env (SA_SKIP_ENV_FILE), no engagement selected → deterministic "nenhum" paths.
function run(rel, args = []) {
  const r = spawnSync(process.execPath, [path.join(REPO, rel), ...args], {
    cwd: REPO, encoding: "utf8",
    env: { PATH: process.env.PATH, HOME: process.env.HOME, SA_SKIP_ENV_FILE: "1" },
  });
  return (r.stdout || "") + (r.stderr || "");
}

// Each surface: the CLI + args, pt-BR anchors that MUST appear, English prose that must NOT.
const SURFACES = [
  { cli: "tools/preflight/cli.mjs", args: ["doctor"],
    present: ["fatos do ambiente", "Dicas:"], absent: ["environment facts", "Hints:"] },
  { cli: "tools/preflight/cli.mjs", args: ["preflight", "--profile", "core-lab"],
    present: ["veredito:"], absent: ["verdict:", "no LLM, no offensive"] },
  { cli: "tools/modes/cli.mjs", args: ["status"],
    present: ["modo:"], absent: ["no active engagement", "mode belongs to an engagement"] },
  { cli: "tools/workspace/cli.mjs", args: ["active"],
    present: ["nenhum engagement"], absent: ["no active engagement", "select one"] },
  { cli: "tools/workspace/cli.mjs", args: ["list"],
    present: ["não definido"], absent: ["not set", "not defined", "outside this repo"] },
  { cli: "tools/activation/cli.mjs", args: ["--help"],
    present: ["Uso:"], absent: ["Usage:"] },
];

for (const s of SURFACES) {
  const label = `${path.basename(path.dirname(s.cli))} ${s.args.join(" ")}`;
  const out = run(s.cli, s.args);
  t(`pt-BR presente: ${label}`, () => {
    for (const p of s.present) assert.ok(out.includes(p), `âncora pt-BR ausente: "${p}"`);
  });
  t(`sem prosa inglesa: ${label}`, () => {
    for (const a of s.absent) assert.ok(!out.includes(a), `prosa inglesa reapareceu: "${a}"`);
  });
}

// --json preserva os identificadores estruturais em inglês (contrato de máquina — NÃO localizar).
t("--json preserva chaves/enums estruturais (verdict/checks/status)", () => {
  const j = run("tools/preflight/cli.mjs", ["preflight", "--profile", "core-lab", "--json"]);
  const o = JSON.parse(j);
  assert.ok(["READY", "DEGRADED", "BLOCKED"].includes(o.verdict), "verdict enum estrutural preservado");
  assert.ok(Array.isArray(o.checks) && o.checks.every((c) => typeof c.id === "string"), "ids de checks preservados");
});

console.log(`\n${n - fail}/${n} passed` + (fail ? ` (${fail} FAILED)` : ""));
process.exit(fail ? 1 : 0);
