#!/usr/bin/env node
// SecurityAuditor — Engagement/Caido operator CLI (pre-pilot).
//
// Thin wrapper over EXISTING capabilities (engagement.mjs helpers + the Bridge's caido.projects op).
// No new API/framework. Offline except `projects` (discovery, talks to Caido via the Bridge).
// Config auto-loads from <repo>/.env (native, environment wins); CAIDO_TOKEN loads only for `projects`, where the
// context allows it (env-loader.mjs). Values never printed.
//
// Usage:
//   node tools/workspace/cli.mjs init     --name <n> [--modality blackbox|graybox|whitebox] [--project-id <id>]
//   node tools/workspace/cli.mjs scope    --name <n> --file <scope.md>        # instala & valida scope.md
//   node tools/workspace/cli.mjs associate --name <n> --project-id <id> [--project-name <pn>] [--force]
//   node tools/workspace/cli.mjs use      --name <n>                           # SELECIONA engagement ativo (sessão)
//   node tools/workspace/cli.mjs bootstrap [--name <n>] [--runtime claude|claude-code|agents|antigravity|pi|both]  # restaura 9 dirs + docs operacionais (idempotente)
//   node tools/workspace/cli.mjs next      [--name <n>]                          # próxima tarefa runtime elegível (regra do Flow 11; somente-leitura)
//   node tools/workspace/cli.mjs active                                        # mostra a seleção ativa atual
//   node tools/workspace/cli.mjs clear                                         # limpa a seleção da sessão
//   node tools/workspace/cli.mjs select   [--name <n>]                         # resolve + mostra (fragmento do ctx)
//   node tools/workspace/cli.mjs show     [--name <n>]
//   node tools/workspace/cli.mjs list
//   node tools/workspace/cli.mjs projects                                      # descobre projetos Caido
// Engagement base dir = SA_ENGAGEMENT_ROOT (or --root). Active engagement resolves as:
//   --name (this command) > pointer (`use`), which SA_ENGAGEMENT must match > SA_ENGAGEMENT alone, only in a plain directory or at the harness root > NONE.
//   In an activated project SA_ENGAGEMENT never selects by itself: nothing tells it from one left over from another client.
// The session is bound to the activated project (or the central harness); elsewhere there is NO selection unless
// SA_SESSION_ID is explicit, and `use`/`clear` refuse. SA_SESSION_ID isolates concurrent sessions, per project.

import fs from "node:fs";
import path from "node:path";
import {
  initEngagement, loadEngagement, associateCaidoProject, selectEngagement,
  validateScope, resolveProjectId, sanitizeName, WorkspaceError,
  setActiveEngagement, getActiveEngagement, clearActiveEngagement, listEngagements,
  bootstrapEngagement, parseTasks, resolveSessionId, findActivatedProject, assertRootOutsideHarness, noContextHelp, engagementConflictHelp, engagementOverrideNote, cleanForDisplay,
} from "./engagement.mjs";
import { loadScopedEnv } from "../preflight/env-loader.mjs";
import { createBridge } from "../web-runtime/bridge.mjs";
import { statusActivation } from "../activation/activate.mjs";
import { clearMode } from "../modes/mode.mjs";

loadScopedEnv(); // populate process.env from <repo>/.env (environment wins; SA_SKIP_ENV_FILE=1 skips it, for hermetic automation/tests)

function parse(argv) {
  const a = { cmd: argv[0] || "show", _: [] };
  for (let i = 1; i < argv.length; i++) {
    const t = argv[i];
    if (t.startsWith("--")) { const k = t.slice(2); const v = (argv[i + 1] && !argv[i + 1].startsWith("--")) ? argv[++i] : true; a[k] = v; }
    else a._.push(t);
  }
  return a;
}
const rootOf = (a) => a.root || process.env.SA_ENGAGEMENT_ROOT || null;
const sessionOf = () => resolveSessionId();
function die(msg, code = 2) { console.error(`erro: ${cleanForDisplay(msg)}`); process.exit(code); }
const c = cleanForDisplay; // manifest and state fields are data: each is cleaned where it prints
function needRoot(a) { const r = rootOf(a); if (!r) die("SA_ENGAGEMENT_ROOT não definido (ou passe --root) — diretório base dos engagements, FORA deste repo"); return assertRootOutsideHarness(r); }
// Resolve the engagement name for a read/show command: explicit --name, else the ACTIVE selection
// (session pointer, which SA_ENGAGEMENT must match > SA_ENGAGEMENT alone outside a project). NEVER guesses — dies with an actionable message if none.
function resolveName(a, root) {
  if (a.name && a.name !== true) return a.name;
  const active = getActiveEngagement({ root, sessionId: sessionOf() });
  if (active.conflict) die(engagementConflictHelp(active.conflict));
  if (active.source === "env" && !active.confirmed && !active.unresolved) console.error(engagementOverrideNote(active.name));
  if (active.name) return active.name;
  if (active.noContext) die(noContextHelp());
  const cands = listEngagements(root).map((e) => e.name);
  die(`nenhum engagement ativo selecionado — execute: node tools/workspace/cli.mjs use --name <n>` + (cands.length ? ` (disponíveis: ${cands.join(", ")})` : " (nenhum existe ainda; crie com: init --name <n>)"));
}

const USAGE = fs.readFileSync(new URL(import.meta.url), "utf8").split("\n").filter((l) => /^\/\/\s+node tools\/workspace\/cli\.mjs /.test(l)).map((l) => l.slice(3)).join("\n");

async function main() {
  const a = parse(process.argv.slice(2));
  if (process.argv.slice(2).some((x) => x === "--help" || x === "-h")) { console.log(USAGE); return; } // never run a subcommand for --help

  if (a.cmd === "init") {
    const root = needRoot(a); if (!a.name || a.name === true) die("--name obrigatório");
    const r = initEngagement({ root, name: a.name, modality: a.modality || undefined, caidoProjectId: a["project-id"] || null });
    console.log(`${r.alreadyExisted ? "existe" : "criado"}: ${r.dir}  [modality=${c(r.modality)}${r.caido && r.caido.projectId ? `, project=${c(r.caido.projectId)}` : ""}]`);
    if (!r.caido || !r.caido.projectId) console.log("próximo: adicione scope.md (scope --file ...) e associe um projeto Caido (associate --project-id ...)");
    return;
  }

  if (a.cmd === "scope") {
    const root = needRoot(a); if (!a.name || a.name === true) die("--name obrigatório");
    const eng = loadEngagement({ dir: path.join(root, sanitizeName(a.name)) });
    const dest = path.join(eng.dir, "scope.md");
    if (a.file && a.file !== true) {
      const v = validateScope(a.file); if (!v.ok) die(`scope.md inválido: ${v.errors.join("; ")}`);
      fs.copyFileSync(a.file, dest); console.log(`scope.md instalado → ${dest} (válido)`);
    } else {
      const present = fs.existsSync(dest); const v = present ? validateScope(dest) : { ok: false, errors: ["absent"] };
      console.log(`scope.md: ${present ? (v.ok ? "presente e válido" : `presente mas INVÁLIDO (${v.errors.join("; ")})`) : "AUSENTE — passe --file <scope.md>"}`);
    }
    return;
  }

  if (a.cmd === "associate") {
    const root = needRoot(a); if (!a.name || a.name === true) die("--name obrigatório");
    if (!a["project-id"] || a["project-id"] === true) die("--project-id obrigatório (descubra com: cli.mjs projects)");
    const eng = loadEngagement({ dir: path.join(root, sanitizeName(a.name)) });
    const r = associateCaidoProject(eng, { projectId: a["project-id"], projectName: a["project-name"] || null, operator: process.env.USER || null, force: !!a.force });
    console.log(`engagement '${a.name}' associado → projeto Caido ${c(r.caido.projectId)}${r.caido.projectName ? ` (${c(r.caido.projectName)})` : ""}`);
    return;
  }

  // Persist the active engagement for THIS session (dynamic selection, no .env edit needed).
  if (a.cmd === "use") {
    const root = needRoot(a);
    if (!sessionOf()) die(noContextHelp());
    if (!a.name || a.name === true) {
      const cands = listEngagements(root).map((e) => e.name);
      die(`--name obrigatório (nome exato do engagement; nunca adivinhado)` + (cands.length ? ` — disponíveis: ${cands.join(", ")}` : ""));
    }
    let r;
    try { r = setActiveEngagement({ root, name: a.name, sessionId: sessionOf(), operator: process.env.USER || null }); }
    catch (e) {
      if (e.code === "not-found") { const cands = listEngagements(root).map((c) => c.name); die(`nenhum engagement chamado '${a.name}' (correspondência exata exigida; sem adivinhar)` + (cands.length ? ` — disponíveis: ${cands.join(", ")}` : "")); }
      throw e;
    }
    console.log(`engagement ativo definido: ${r.name}  [${r.dir}]  (projeto: ${r.caidoProjectId ? `${c(r.caidoProjectId)} (${r.caidoProjectSource})` : "NENHUM — associe um"})`);
    const after = getActiveEngagement({ root, sessionId: sessionOf() });
    if (after.conflict) console.error(`⚠ SA_ENGAGEMENT=${cleanForDisplay(after.conflict.override)} está definido aqui e conflita com esta seleção, então os comandos recusarão até você removê-lo (unset).`);
    if (r.switched) {
      clearMode({ engagement: { dir: r.dir, name: r.name }, sessionId: sessionOf() }); // documented in /modo: a switch returns to Copilot
      console.log(`\n⚠ trocado de '${c(r.previous)}'. O contexto operacional do engagement anterior agora está invalidado para NOVAS operações.`);
      console.log(`  Este comando NÃO limpa nenhum histórico já carregado na sessão atual do LLM. Para realmente descartar o`);
      console.log(`  contexto do engagement anterior, inicie uma sessão LIMPA (ou reinicie o agente) antes de continuar.`);
    }
    return;
  }

  if (a.cmd === "active") {
    const root = rootOf(a);
    const active = getActiveEngagement({ root, sessionId: sessionOf() });
    if (active.conflict) { console.log(`nenhum engagement ativo: ${engagementConflictHelp(active.conflict)}`); return; } // reports; the commands that act refuse
    if (active.noContext) die(noContextHelp());
    if (!active.name) { console.log("nenhum engagement ativo (selecione um: use --name <n>; SA_ENGAGEMENT seleciona apenas fora de um projeto ativado)"); return; }
    console.log(`ativo: ${active.name}  (via ${active.source})${active.unresolved ? "  [NÃO RESOLVIDO — não encontrado sob a raiz]" : ""}`);
    if (active.source === "env" && !active.confirmed && !active.unresolved) console.error(engagementOverrideNote(active.name));
    return;
  }

  if (a.cmd === "clear") {
    const root = needRoot(a);
    if (!sessionOf()) die(noContextHelp());
    clearActiveEngagement({ root, sessionId: sessionOf() });
    console.log("engagement ativo limpo (sessão). SA_ENGAGEMENT, se definido, aplica-se apenas fora de um projeto ativado.");
    return;
  }

  // Deterministic operational bootstrap/resume (S1). Resolves the active engagement
  // (or --name), validates scope, then creates ONLY the missing nine dirs + operational
  // documents (never overwrites, never invents tasks/findings, never touches the manifest/
  // evidence). This is what /iniciar-pentest runs BEFORE any recon so the operator never
  // prepares documents by hand. Controlled failure (exit 2) on an existing-but-invalid scope.
  if (a.cmd === "bootstrap") {
    const root = needRoot(a);
    const name = resolveName(a, root);
    const sel = selectEngagement({ root, name, envProjectId: process.env.CAIDO_PROJECT_ID || null });
    // No flag: follow the activation marker of the cwd project (skills call plain `bootstrap`).
    const declared = statusActivation({ projectDir: findActivatedProject() || process.cwd() }).runtimes || [];
    const runtime = (a.runtime && a.runtime !== true) ? a.runtime : declared.length > 1 ? "both" : (declared[0] || "claude");
    const rep = bootstrapEngagement({ dir: sel.dir, name: sel.name }, { runtime, operator: process.env.USER || null });
    const isNew = rep.created.length > 0 || rep.dirsCreated.length > 0;
    console.log(`bootstrap ${isNew ? "preparado" : "verificado (já completo)"}: ${sel.name}  [${sel.dir}]`);
    if (rep.dirsCreated.length) console.log(`  dirs criados    ${rep.dirsCreated.join(", ")}`);
    if (rep.created.length)     console.log(`  arquivos criados ${rep.created.join(", ")}`);
    if (rep.selfHealed.length)  console.log(`  auto-reparado   ${rep.selfHealed.join(", ")} (preâmbulo NATIVE-TOOLING prefixado; conteúdo preservado)`);
    if (!isNew && !rep.selfHealed.length) console.log(`  (todos os ${rep.present.length} arquivos + 9 dirs já presentes — nada sobrescrito)`);
    // Resume orientation (Flow 8 Step 4): light read of persisted state — no new mechanism.
    // Strip HTML comments first so the template's commented-out EXAMPLES are not counted as real state.
    const count = (f, re) => { try { return ((fs.readFileSync(path.join(sel.dir, f), "utf8").replace(/<!--[\s\S]*?-->/g, "")).match(re) || []).length; } catch { return 0; } };
    const openTasks = count("toDoList.md", /^- \[ \] /gm);
    const userTasks = count("toDoList.md", /@user:/gm);
    const activeGadgets = count("ccGadgets.md", /^### GAD-\d/gm);
    const queuedLeads = count("ccLeads.md", /^### LEAD-\d/gm);
    console.log(`  scope.md       ${sel.scopePresent ? (sel.scopeValid ? "presente e válido" : "presente") : (rep.scope.created ? "criado (template — preencha ## In Scope)" : "AUSENTE")}`);
    console.log(`  projeto caido  ${sel.caidoProjectId ? `${c(sel.caidoProjectId)} (${sel.caidoProjectSource})` : "nenhum"}  (preservado; não modificado)`);
    console.log(`  estado (resume) tarefas abertas=${openTasks}, tarefas @user=${userTasks}, gadgets ativos=${activeGadgets}, leads na fila=${queuedLeads}`);
    console.log(`\nPronto para o pentest completo. Roteie ao dispatcher (carregar scope / status / retomar / o que falta) — NÃO inicie recon antes deste bootstrap.`);
    return;
  }

  // Deterministic "next task" selector over the EXISTING toDoList.md (Flow 11 rule). Read-only; selects,
  // does NOT execute. Supports skills-first "what next" (Copilot) and the supervised Autopilot loop's step
  // selection. @user tasks are surfaced but are NOT eligible runtime objectives.
  if (a.cmd === "next") {
    const root = needRoot(a);
    const sel = selectEngagement({ root, name: resolveName(a, root) });
    const tk = parseTasks({ dir: sel.dir });
    if (tk.nextRuntime) console.log(`próxima tarefa runtime: ${c(tk.nextRuntime.id)} [${c(tk.nextRuntime.priority)}] — ${c(tk.nextRuntime.text)}`);
    else console.log(`próxima tarefa runtime: (nenhuma) — critério de parada: nenhum trabalho runtime executável permitido na fila`);
    console.log(`  tarefas: runtime abertas=${tk.counts.openRuntime}, @user abertas=${tk.counts.openUser}, concluídas=${tk.counts.doneRuntime}, descartadas=${tk.counts.ruledOut}`);
    if (tk.counts.openUser) console.log(`  (tarefas @user NÃO são objetivos runtime elegíveis — apresente ao operador)`);
    return;
  }

  if (a.cmd === "select") {
    const root = needRoot(a);
    const sel = selectEngagement({ root, name: resolveName(a, root), envProjectId: process.env.CAIDO_PROJECT_ID || null });
    console.log(`engagement ativo: ${sel.name}  [${sel.dir}]`);
    console.log(`  modality      ${c(sel.modality)}`);
    console.log(`  scope.md      ${sel.scopePresent ? (sel.scopeValid ? "presente e válido" : "presente mas INVÁLIDO") : "AUSENTE"}`);
    console.log(`  projeto caido ${sel.caidoProjectId ? `${c(sel.caidoProjectId)} (${sel.caidoProjectSource})` : "NENHUM — associe um antes das ops Caido"}`);
    console.log(`  dir estado    ${sel.statePaths.dir}`);
    console.log(`  dir evidências ${sel.evidenceDir}  (evidência de auditoria persistente; criada na primeira escrita)`);
    console.log(`\nFragmento do Execution Context (o operador monta o ctx; projectId vem do engagement):`);
    console.log("  " + JSON.stringify({ [`eng:${sel.name}`]: { scope: { allowHosts: ["<hosts do ## In Scope do scope.md>"] }, allowedCapabilities: ["caido", "copilot", "investigation"], approvals: [], caido: { baseUrl: "<valor de CAIDO_BASE_URL>", token: "<valor de CAIDO_TOKEN: refs de env NÃO são expandidas>", projectId: sel.caidoProjectId || null }, evidenceDir: sel.evidenceDir } }));
    console.log(`\nTorne-o ativo para esta sessão:  node tools/workspace/cli.mjs use --name ${sel.name}`);
    console.log(`(automação fora de um projeto ativado: export SA_ENGAGEMENT=${sel.name})`);
    return;
  }

  if (a.cmd === "show") {
    const root = needRoot(a);
    const sel = selectEngagement({ root, name: resolveName(a, root), envProjectId: process.env.CAIDO_PROJECT_ID || null });
    console.log(JSON.stringify({ name: sel.name, dir: sel.dir, modality: sel.modality, kind: sel.kind, scopePresent: sel.scopePresent, scopeValid: sel.scopeValid, caidoProjectId: sel.caidoProjectId, caidoProjectSource: sel.caidoProjectSource, statePaths: sel.statePaths, evidenceDir: sel.evidenceDir }, null, 2));
    return;
  }

  if (a.cmd === "list") {
    const root = needRoot(a);
    const engs = listEngagements(root);
    if (!engs.length) { console.log(`(nenhum engagement em ${root})`); return; }
    const active = getActiveEngagement({ root, sessionId: sessionOf() });
    for (const e of engs) {
      const mark = active.name === e.name ? "*" : " ";
      console.log(` ${mark} ${cleanForDisplay(e.name).padEnd(24)} modality=${c(e.modality || "?")}  project=${e.caidoProjectId ? `${c(e.caidoProjectId)}(${e.caidoProjectSource})` : "none"}  kind=${e.kind}`);
    }
    if (active.conflict) console.log(`\n(${engagementConflictHelp(active.conflict)})`);
    else if (active.name) console.log(`\n(* = ativo, via ${active.source})`); else console.log(active.noContext ? `\n(${noContextHelp()})` : `\n(nenhum engagement ativo — selecione: use --name <n>)`);
    return;
  }

  if (a.cmd === "projects") {
    const envLoad = loadScopedEnv({ need: ["caido"] });
    const baseUrl = process.env.CAIDO_BASE_URL, token = process.env.CAIDO_TOKEN;
    if (!token && envLoad.withheld.includes("CAIDO_TOKEN")) die(`CAIDO_TOKEN retido: ${envLoad.caidoDenied} (ou exporte-o para este comando)`);
    if (!baseUrl || !token) die("CAIDO_BASE_URL e CAIDO_TOKEN obrigatórios (config da instância) — defina-os no .env");
    const bridge = createBridge();
    try {
      const investigationId = `discover-${Date.now()}`;
      // Discovery only: caido.projects is NOT association-gated and does not expose project data.
      bridge.openInvestigation({ investigationId, scope: { discovery: true }, allowedCapabilities: ["caido"], caido: { baseUrl, token, projectId: null } });
      const env = await bridge.invoke({ investigationId, op: "caido.projects" });
      if (!env.ok) die(`caido.projects falhou: ${env.error.code} — ${env.error.message}`, 1);
      const r = env.result;
      if (!r.available) { console.log(`listagem de projetos indisponível (${c(r.reason || "cloud-only")}); apenas o projeto atual:`); }
      for (const p of (r.projects || [])) console.log(`  ${c(p.id).padEnd(38)} ${c(p.name || "")}${p.readOnly ? " [somente-leitura]" : ""}`);
      if (!(r.projects || []).length) console.log("  (nenhum)");
      console.log(`\nAssocie um:  node tools/workspace/cli.mjs associate --name <engagement> --project-id <id>`);
    } finally { try { await bridge.shutdown(); } catch { /* ignore */ } }
    return;
  }

  die(`comando desconhecido: ${a.cmd} (init|scope|associate|use|active|clear|bootstrap|next|select|show|list|projects)`);
}

main().catch((e) => {
  if (e instanceof WorkspaceError) die(`${e.code}: ${e.message}`, 2);
  die(String(e && e.message || e), 1);
});
