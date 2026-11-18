#!/usr/bin/env node
// SecurityAuditor — P2 activation CLI (thin wrapper over activate.mjs; pure fs, offline, no LLM, no offensive ops).
//
// Usage:
//   node tools/activation/cli.mjs activate   [--project <dir>] [--home <central>] [--runtime claude-code|pi|antigravity|all] [--mcp] [--caido|--no-caido] [--force]
//   node tools/activation/cli.mjs deactivate [--project <dir>] [--home <central>] [--repair]
//   node tools/activation/cli.mjs status     [--project <dir>] [--home <central>]
// --caido opts this project in to CAIDO_TOKEN from the central .env (only for the commands that need it); kept across re-activation.
// The decision lives beside that .env, keyed by real path, not in the project (activate.mjs, CAIDO_OPT_INS).
// --project defaults to the current working directory. No global config is created/changed. Activation does
// NOT select an engagement or authorize any target.

import { activate, deactivate, statusActivation, auditRuntimeConfig, caidoGuidance, hackbotHome, cleanForDisplay, ActivationError, CAIDO_OPT_INS, MARKER } from "./activate.mjs";

const HELP = `Uso: cli.mjs activate|deactivate|status [--project <dir>] [--home <central>] [--runtime claude-code|pi|antigravity|all] [--mcp] [--caido|--no-caido] [--force] [--repair]

  activate    linka o harness central no projeto. Não seleciona engagement, não autoriza alvo.
  deactivate  remove apenas o que a ativação criou; os dados do engagement permanecem.
  status      mostra os links e a decisão Caido; exit 1 quando não ativado ou não saudável.

  --caido     permite que este projeto receba CAIDO_TOKEN do .env central, nos comandos que precisam dele. Uma decisão do operador:
              fica guardada em ${CAIDO_OPT_INS} ao lado daquele .env, por caminho real, nunca no projeto. Um projeto movido, renomeado ou copiado
              precisa de uma nova, e um campo caido num marker antigo não vale nada.
  --no-caido  revoga. deactivate também revoga; deactivate --project <caminho antigo> descarta o opt-in deixado por um projeto movido.
  --repair    com deactivate, para um marker inválido ou ausente: remove apenas os links deste harness e mantém seus arquivos,
              quaisquer *.hackbot-bak e o marker antigo como ${MARKER}.invalid. Depois rode activate de novo.
  --force     faz backup de conteúdo no caminho de um link (restaurado no deactivate).

Protege contra conteúdo do projeto, não contra um shell deste usuário, que pode ler o .env e aquele arquivo diretamente.`;

function parse(argv) {
  const a = { cmd: argv[0] || "status" };
  for (let i = 1; i < argv.length; i++) {
    const t = argv[i];
    if (t.startsWith("--")) { const k = t.slice(2); const v = (argv[i + 1] && !argv[i + 1].startsWith("--")) ? argv[++i] : true; a[k] = v; }
  }
  return a;
}
function die(msg, code = 2) { console.error(`erro: ${cleanForDisplay(msg)}`); process.exit(code); }
// Marker fields and project paths are project content: each value is cleaned, so none can draw a line of its own.
const safe = (strs, ...vals) => strs.reduce((out, s, i) => out + cleanForDisplay(vals[i - 1]) + s);
const list = (xs) => xs.join(", ");
function printRuntimeConfig(found) {
  if (!found.length) return;
  console.log(`  ⚠ config de runtime fornecida pelo projeto, não do SYNAPSE: revise antes de confiar neste projeto num runtime:`);
  for (const f of found) console.log(safe`      ${f.path}  [${f.kind}]`);
}

function main() {
  const a = parse(process.argv.slice(2));
  if (process.argv.slice(2).some((x) => x === "--help" || x === "-h")) { console.log(HELP); return 0; }
  const projectDir = (a.project && a.project !== true) ? a.project : process.cwd();
  const home = (a.home && a.home !== true) ? a.home : hackbotHome();
  const RUNTIMES = ["claude-code", "pi", "antigravity"];
  const raw = a.runtime ?? a.runtimes;
  if (raw === true) die("--runtime precisa de um valor (claude-code|pi|antigravity|all, separados por vírgula permitido)");
  const runtimes = raw === undefined ? null : raw === "all" ? RUNTIMES : [...new Set(String(raw).split(",").map((s) => s.trim()))]; // null = keep what the marker has
  for (const x of runtimes || []) if (!RUNTIMES.includes(x)) die(`runtime desconhecido '${x}' (válidos: ${RUNTIMES.join("|")}|all)`);

  if (a.cmd === "activate") {
    if (a.caido && a["no-caido"]) die("--caido e --no-caido se contradizem: escolha um");
    const r = activate({ projectDir, home, force: !!a.force, operator: process.env.USER || null, runtimes, mcp: !!a.mcp, caido: a["no-caido"] ? false : a.caido ? true : null });
    console.log(safe`ativado: ${r.projectDir}`);
    console.log(safe`  harness (central, linkado): ${r.hackbotHome}`);
    console.log(safe`  links: ${list(r.links)}`);
    if (r.backedUp.length) console.log(safe`  backup feito (restaurado no deactivate): ${list(r.backedUp)}`);
    console.log(`  mcp: ${r.mcp ? ".mcp.json escopado ao projeto linkado" : "não habilitado"}  |  runtimes: ${cleanForDisplay(list(r.runtimes))}`);
    console.log(`  credencial caido do .env central: ${r.caido ? `opt-in feito (registrado em ${r.optInFile})` : "retida (--caido para opt-in)"}`);
    if (r.caidoError) console.log(`  ⚠ ${r.caidoError}`);
    if (r.legacyCaidoDropped) console.log(`  ⚠ o marker deste projeto dizia caido:true. Esse campo não é mais honrado e foi removido, porque qualquer um que controle o projeto pode escrevê-lo. Se você confia neste projeto, rode de novo com --caido.`);
    printRuntimeConfig(r.runtimeConfig);
    console.log(`\nA ativação fornece o harness aqui; ela NÃO seleciona um engagement nem autoriza nenhum alvo.`);
    console.log(`Próximo: node tools/workspace/cli.mjs use --name <engagement>  então  /verificar-ambiente  →  /iniciar-pentest (Pi: /skill:<name>)`);
    if (r.runtimes.some((x) => x === "pi" || x === "antigravity")) {
      if (r.runtimes.includes("pi")) console.log(`\nPi: .pi/settings.json do projeto linkado (sem instalação global). \`pi -a\` (ou /trust) confia em TODOS os recursos locais do projeto, então revise-os primeiro, ou use o launch explícito -na do guia Pi; skills rodam como /skill:<name>.`);
      if (r.runtimes.includes("antigravity")) console.log(`\nAntigravity: AGENTS.md e .agents/skills linkados (sem instalação global). Rode \`agy\` a partir deste projeto; /skills os lista e /security-auditor carrega o dispatcher.`);
      console.log(`Ver handbook cap.18 §18.6 (matriz por-runtime).`);
    }
    return 0;
  }

  if (a.cmd === "deactivate") {
    const r = deactivate({ projectDir, home, repair: !!a.repair });
    if (r.notActivated) { console.log(`não ativado: ${cleanForDisplay(r.projectDir)}\n  removido o opt-in Caido registrado para este caminho`); return 0; }
    console.log(`${r.repaired ? "reparado" : "desativado"}: ${cleanForDisplay(r.projectDir)}`);
    console.log(`  links removidos: ${cleanForDisplay(list(r.removed) || "(nenhum)")}`);
    if (r.restored.length) console.log(safe`  pré-existentes restaurados: ${list(r.restored)}`);
    if (r.repaired) {
      if (r.markerKept) console.log(`  marker antigo mantido como: ${r.markerKept}`);
      if (r.markerLinkRemoved) console.log(`  o marker era um link simbólico: removido o link, seu alvo não foi tocado`);
      if (r.keptBackups.length) console.log(safe`  seus arquivos anteriores ainda estão em: ${list(r.keptBackups)} (sem um marker válido eles não são restaurados: renomeie-os de volta se os quiser)`);
      console.log(`  diretórios foram deixados no lugar. Para ativar de novo: tools/activation/cli.mjs activate --project ${cleanForDisplay(r.projectDir)}`);
    } else if (r.keptBackups.length) console.log(safe`  mantido (arquivo mais novo no caminho original, nada sobrescrito): ${list(r.keptBackups)}`);
    if (r.skipped.length) console.log(safe`  ⚠ deixados em paz, levam para fora do projeto: ${list(r.skipped)}`);
    if (r.caidoRevoked) console.log(`  caido opt-in: revogado`);
    if (r.caidoWarning) console.log(safe`  ⚠ caido opt-in pode permanecer: ${r.caidoWarning}`);
    console.log(`  dados de engagement/pentest preservados: ${r.dataPreserved}`);
    return 0;
  }

  if (a.cmd === "status") {
    const s = statusActivation({ projectDir, home });
    if (!s.activated) {
      console.log(`não ativado: ${cleanForDisplay(s.projectDir)}${s.corrupt ? ` (marker inválido: ${s.reason})` : ""}`);
      if (s.corrupt) console.log(safe`  ${s.help}`);
      return 1;
    }
    console.log(safe`ativado: ${s.projectDir}  →  ${s.hackbotHome}`);
    console.log(`  runtimes: ${s.runtimes.map(cleanForDisplay).join(", ")}  |  mcp: ${s.mcp}  |  caido opt-in: ${s.caido}  |  saudável: ${s.healthy}`);
    if (!s.caido && (s.caidoError || s.caidoGranted || s.legacyCaido)) console.log(safe`  ⚠ ${caidoGuidance(s)}`);
    for (const l of s.links) console.log(`  ${l.healthy ? "ok  " : "RUIM"} ${cleanForDisplay(l.rel)}`);
    printRuntimeConfig(auditRuntimeConfig({ projectDir }));
    return s.healthy ? 0 : 1;
  }

  die(`comando desconhecido: ${a.cmd} (activate|deactivate|status)`, 3);
}

try { process.exit(main()); }
catch (e) {
  if (e instanceof ActivationError) die(`${e.code}: ${e.message}`, 2);
  if (["EACCES", "EPERM", "EROFS"].includes(e && e.code)) die(`permissão negada (${e.code}) em ${e.path || "um caminho do projeto"}: corrija o dono ou o modo e rode de novo. Se links ficaram para trás: deactivate --repair`, 1);
  die(String(e && e.message || e), 1);
}
