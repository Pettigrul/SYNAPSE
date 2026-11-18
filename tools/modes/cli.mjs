#!/usr/bin/env node
// SecurityAuditor — P3 /modo CLI (thin; pure state; offline; no LLM; no offensive ops; no new authorization).
//
// Usage:
//   node tools/modes/cli.mjs status
//   node tools/modes/cli.mjs copilot          # set the safe default mode
//   node tools/modes/cli.mjs autopilot        # set supervised autopilot (grants NOTHING; still gated)
//   node tools/modes/cli.mjs clear
// Mode belongs to the ACTIVE engagement + session (SA_SESSION_ID), never to global .env. Selecting a mode runs
// no operation and grants no capability.

import { getMode, setMode, clearMode, modeEnvelope, MODES, DEFAULT_MODE, BRIDGE_CAPABILITIES, ModeError } from "./mode.mjs";
import { getActiveEngagement, selectEngagement, resolveSessionId, noContextHelp, engagementConflictHelp, engagementOverrideNote, cleanForDisplay, WorkspaceError } from "../workspace/engagement.mjs";
import { loadScopedEnv } from "../preflight/env-loader.mjs";

loadScopedEnv();

const rootOf = () => process.env.SA_ENGAGEMENT_ROOT || null;
const sessionOf = () => resolveSessionId();
function die(msg, code = 2) { console.error(`erro: ${cleanForDisplay(msg)}`); process.exit(code); }

function resolveActive() {
  const root = rootOf();
  const active = getActiveEngagement({ root, sessionId: sessionOf() });
  if (!active.name) return { root, engagement: null, noContext: !!active.noContext, conflict: active.conflict || null };
  const sel = selectEngagement({ root, name: active.name, envProjectId: process.env.CAIDO_PROJECT_ID || null });
  return { root, engagement: { dir: sel.dir, name: sel.name }, sel, source: active.source, unconfirmedOverride: active.source === "env" && !active.confirmed };
}

function printStatus() {
  const { engagement, sel, source, noContext, conflict, unconfirmedOverride } = resolveActive();
  if (!engagement) {
    console.log(`modo: ${DEFAULT_MODE} (padrão) — NENHUM engagement ativo`);
    if (conflict) console.log(`  ${engagementConflictHelp(conflict)}`);
    if (noContext) console.log(`  ${noContextHelp()}`);
    console.log(`  o modo pertence à sessão de um engagement; selecione um: node tools/workspace/cli.mjs use --name <n>`);
    console.log(`  (status somente-leitura funciona sem seleção; o modo não pode ser DEFINIDO sem uma)`);
    return 0;
  }
  if (unconfirmedOverride) console.error(engagementOverrideNote(engagement.name));
  const m = getMode({ engagement, sessionId: sessionOf() });
  console.log(`modo: ${m.mode}  (${m.source}${m.stale ? "; modo do engagement anterior ignorado" : ""})`);
  console.log(`  engagement    ${engagement.name}  (via ${source})`);
  console.log(`  sessão        ${sessionOf() || "(nenhuma: selecionada por SA_ENGAGEMENT)"}`);
  console.log(`  projeto caido ${sel.caidoProjectId ? `${cleanForDisplay(sel.caidoProjectId)} (${sel.caidoProjectSource})` : "NENHUM — associe um"}`);
  console.log(`  scope.md      ${sel.scopePresent ? (sel.scopeValid ? "presente e válido" : "presente mas INVÁLIDO") : "AUSENTE"}`);
  console.log(`  dir evidências ${sel.evidenceDir}`);
  const e = m.envelope;
  const isAuto = m.mode === "autopilot";
  console.log(`\n  comportamento:`);
  if (e.posture) console.log(`    postura                 ${e.posture}`);
  console.log(`    planejamento autônomo   ${e.autonomousPlanning}`);
  console.log(`    pode propor ops ativas  ${e.mayProposeActiveOps}`);
  console.log(`    ops ativas espontâneas  ${e.spontaneousActiveOps}  ${isAuto ? "(só NÃO-destrutivas, em escopo)" : "(nunca)"}`);
  console.log(`    gate por ação para      ${e.gatedActionClasses.join(", ")}  (DoS/RCE/escrita — SEMPRE, em qualquer modo)`);
  console.log(`    concede capabilities    ${e.grantsCapabilities}  (nunca — definidas por-investigação pelo operador)`);
  console.log(`    ignora gates            ${e.bypassesGates}  (nunca — Scope Guard + Execution Context intactos)`);
  console.log(`    Whitebox automático     ${e.autoWhitebox}  (nunca)`);
  console.log(`\n  capabilities (concedidas POR-INVESTIGAÇÃO via o Execution Context, NÃO pelo modo):`);
  console.log(`    ${BRIDGE_CAPABILITIES.join(", ")}`);
  console.log(`\n  limitações / pendências:`);
  if (isAuto) {
    console.log(`    - Autopilot encadeia atividade ativa NÃO-destrutiva em escopo (leitura/enumeração/probes/exfil por leitura);`);
    console.log(`      DoS, RCE e ESCRITA (alteram estado) seguem exigindo Risk Card + aprovação por ação. Fora de escopo é recusado.`);
    console.log(`    - Toda op ativa é narrada e registrada; o modo não concede capability (quem concede é o Execution Context).`);
  } else {
    console.log(`    - Copilot: execução assistida do trabalho permitido (Class R); qualquer op ativa pedida passa pelo Approval Gate.`);
  }
  console.log(`    - Autopilot contínuo/durável/agendado é PÓS-MVP (sem daemon/scheduler; o agente é o loop na sessão).`);
  console.log(`    - Autopilot agêntico real: cadeia delimitada validada no Pi apenas com dados sintéticos; Antigravity headless BLOQUEADO por permissões de shell; alvos reais NÃO EXECUTADOS.`);
  return 0;
}

function setActive(mode) {
  const { engagement, noContext, conflict, unconfirmedOverride } = resolveActive();
  if (conflict) die(`não é possível definir o modo '${mode}': ${engagementConflictHelp(conflict)}`);
  if (noContext) die(`não é possível definir o modo '${mode}': ${noContextHelp()}`);
  if (unconfirmedOverride) console.error(engagementOverrideNote(engagement.name));
  if (!engagement) die(`não é possível definir o modo '${mode}': nenhum engagement ativo (o modo pertence à sessão de um engagement) — execute: node tools/workspace/cli.mjs use --name <n>`);
  const r = setMode({ engagement, sessionId: sessionOf(), mode, operator: process.env.USER || null });
  console.log(`modo definido: ${r.mode}${r.switched ? ` (era ${cleanForDisplay(r.previous)})` : ""}  [engagement ${r.engagementId}, sessão ${sessionOf() || "default"}]`);
  if (mode === "autopilot") {
    console.log(`\n⚠ Autopilot é SUPERVISIONADO. Selecioná-lo NÃO concede capability e NÃO autoriza nenhum alvo.`);
    console.log(`  Encadeia atividade ativa NÃO-destrutiva EM ESCOPO (leitura/enumeração/probes/exfil por leitura), narrando e`);
    console.log(`  registrando cada op. DoS, RCE e ESCRITA (alteram estado) seguem exigindo Risk Card + aprovação POR AÇÃO.`);
    console.log(`  Scope Guard, Execution Context e capabilities permanecem o piso; fora de escopo é recusado. Sem daemon/execução contínua.`);
    console.log(`  Esta seleção NÃO iniciou nenhuma operação.`);
  }
  return 0;
}

function main() {
  const cmd = process.argv[2] || "status";
  if (process.argv.includes("--help") || process.argv.includes("-h")) { console.log("Uso: cli.mjs status|copilot|autopilot|clear"); return 0; } // never change mode for --help
  if (cmd === "status") return printStatus();
  if (MODES.includes(cmd)) return setActive(cmd);
  if (cmd === "clear") { const { engagement, conflict } = resolveActive(); if (conflict) die(engagementConflictHelp(conflict)); if (!engagement) die("nenhum engagement ativo"); clearMode({ engagement, sessionId: sessionOf() }); console.log(`modo limpo → padrão (${DEFAULT_MODE})`); return 0; }
  die(`comando desconhecido: ${cmd} (status|${MODES.join("|")}|clear)`, 3);
}

try { process.exit(main()); }
catch (e) { if (e instanceof ModeError || e instanceof WorkspaceError) die(`${e.code}: ${e.message}`, 2); die(String(e && e.message || e), 1); }
