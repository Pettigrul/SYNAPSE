// SecurityAuditor — HackBot Doctor (H2d-F1).
//
// INFORMATIONAL environment diagnosis — facts only, NO verdict and NO gating (that is Preflight's job).
// Deterministic, offline, no LLM, no offensive ops. Helps an operator troubleshoot a Windows-corporate
// install by reporting what is detected and where. Node stdlib only.

import fs from "node:fs";
import path from "node:path";
import { collectEnv } from "./preflight.mjs";
import { statusActivation, auditRuntimeConfig, cleanForDisplay } from "../activation/activate.mjs";
import { resolveProjectContext, resolveSessionId, noContextHelp, engagementConflictHelp } from "../workspace/engagement.mjs";

// Discoverable operational skills = dirs under <root>/.claude/skills that carry a SKILL.md. INFORMATIONAL only
// (a troubleshooting aid for R5 — it does NOT prove Claude Code's live slash-command discovery, which happens
// at session start). Lets the operator confirm the skill exists and see the EXACT name (e.g. /modo, not /mode).
function claudeSkills(root) {
  try {
    const dir = path.join(root, ".claude", "skills");
    return fs.readdirSync(dir, { withFileTypes: true })
      .filter((d) => d.isDirectory() && fs.existsSync(path.join(dir, d.name, "SKILL.md")))
      .map((d) => d.name).sort();
  } catch { return []; }
}

export function runDoctor(env) {
  const skills = claudeSkills(env.root);
  const facts = {
    node: env.node, platform: env.platform, windows: !!env.windows, root: env.root,
    runtimes: Object.entries(env.runtimes).filter(([, v]) => v).map(([k]) => k),
    adapterDocs: env.adapters,
    activation: (() => { const s = statusActivation({ projectDir: process.cwd() }); return s.activated ? `${cleanForDisplay(s.projectDir)} (declarado: ${cleanForDisplay(s.runtimes.join(", "))}; saudável: ${s.healthy}; caido opt-in: ${s.caido})` : s.corrupt ? s.help : "(cwd não é um projeto ativado)"; })(),
    sessionContext: (() => { const c = resolveProjectContext(); let s = null; try { s = resolveSessionId(); } catch { /* unusable SA_SESSION_ID: no session */ } return `${c.kind}${c.dir ? ` ${c.dir}` : ""}; sessão ${s || "(nenhuma)"}`; })(),
    runtimeConfigReview: (() => { const f = auditRuntimeConfig({ projectDir: resolveProjectContext().dir || process.cwd() }); return f.length ? f.map((x) => x.path).join(", ") : "(nenhuma config de runtime fornecida pelo projeto encontrada)"; })(),
    bridgeByRuntime: "pi: ferramentas nativas (extensão, contextos de operador); antigravity: sem adaptador stateful, apenas adapters/cli.mjs http.*; claude-code: sem caminho de ferramenta nativo (ver adapters/)",
    claudeSkills: skills.length ? `${skills.length}: ${skills.join(", ")}` : "(nenhuma sob .claude/skills)",
    kb: { categories: env.kb.skillDirs, validator: env.kb.validator, manifest: env.kb.manifest },
    policies: env.policies,
    bridge: env.files.bridge,
    workspaceTool: env.workspace.tool,
    engagementRoot: env.workspace.engagementRoot || "(nenhum selecionado)",
    activeEngagement: env.engagement && env.engagement.selected ? `${env.engagement.name} (via ${env.engagement.source || "?"})${env.engagement.managed ? "" : " — NÃO gerenciado/encontrado"}` : "(nenhum — selecione com: workspace cli use --name <n>)",
    caidoProjectBinding: env.engagement && env.engagement.caidoProjectId ? `${cleanForDisplay(env.engagement.caidoProjectId)} (via ${env.engagement.caidoProjectSource})` : "(nenhum — associe um projeto)",
    browser: env.browser.playwright ? `playwright-core${env.browser.channel ? ` + canal ${env.browser.channel}` : " (canal auto-detectado em runtime)"}` : "nenhum (fallback HTTP)",
    caidoInstanceConfig: ["baseUrl", "token"].filter((k) => env.caido[k]),
    evidenceDir: env.evidence.dir
      ? `${env.evidence.dir} [${env.evidence.source}] (${env.evidence.writable ? "gravável" : "NÃO gravável"})`
      : "(nenhum — selecione um engagement; evidência persistente fica em <engagement>/evidence)",
    optionalMcp: ["github", "confluence", "atlassian", "stride"].filter((k) => env.mcp[k]),
    mcpServers: (env.mcp.servers || []), // NAMES only (from mcp-adapter.json); never any value. (Operators: a server NAME is surfaced here/in logs — do not embed a secret in a server's name.)
    orchestration: (() => {
      const o = env.orchestration || {};
      const parts = [];
      if (env.runtimes.claudeCode) parts.push(`claude-code:${o.claudeCode ? "native" : "none"}`);
      if (env.runtimes.pi) parts.push(`pi:${o.pi ? "pi-subagents" : "absent"}`);
      if (env.runtimes.antigravity) parts.push("antigravity:own-mechanism");
      return parts.length ? parts.join(", ") : "(nenhum runtime)";
    })(),
    agentsSkills: (() => { const a = env.agentsSkills || {}; return !a.present ? "(nenhuma)" : a.broken && a.broken.length ? `${a.broken.length}/${a.total} NÃO RESOLVIDOS (rode materialize-agents-skills.mjs): ${a.broken.join(", ")}` : `${a.total} resolvem`; })(),
    nativeWorkflows: "pós-MVP/V2 (opcional); offline F5a disponível",
  };
  return { schema: 1, kind: "doctor", facts, hints: hints(env), llmUsed: false, offensiveOps: false };
}

function hints(env) {
  const h = [];
  if (!env.runtimes.claudeCode && !env.runtimes.pi && !env.runtimes.antigravity) h.push("Nenhum runtime de agente detectado — instale/aponte um entre Pi, Claude Code ou Antigravity (ver adapters/).");
  if (!env.browser.playwright) h.push("Sem playwright-core — Browser Runtime visual indisponível; apenas fallback HTTP. Chrome/Edge precisam estar instalados; o runtime nunca baixa um browser.");
  if (!env.caido.baseUrl || !env.caido.token) h.push("Instância Caido não totalmente configurada — defina CAIDO_BASE_URL / CAIDO_TOKEN (guarde o PAT em uma variável de ambiente ou um arquivo de usuário restrito por ACL, nunca no repo).");
  if (!env.workspace.engagementRoot) h.push("Sem dir base de engagement — defina SA_ENGAGEMENT_ROOT para um diretório FORA deste repo.");
  if (env.engagement && env.engagement.conflict) h.push(engagementConflictHelp(env.engagement.conflict));
  else if (env.workspace.engagementRoot && env.engagement && env.engagement.noContext) h.push(`Sem contexto de projeto aqui: ${noContextHelp()}. Uma seleção nunca se mantém entre projetos.`);
  else if (env.workspace.engagementRoot && !(env.engagement && env.engagement.selected)) h.push("Nenhum engagement ativo — selecione um para esta sessão: node tools/workspace/cli.mjs use --name <name> (listar: cli.mjs list). SA_ENGAGEMENT seleciona apenas fora de um projeto ativado.");
  if (env.engagement && env.engagement.selected && !env.engagement.caidoProjectId) h.push(`Engagement ativo '${env.engagement.name}' sem projeto Caido — associe um: node tools/workspace/cli.mjs associate --name ${env.engagement.name} --project-id <id> (descubra com: cli.mjs projects).`);
  if (env.evidence.source === "engagement" && !env.evidence.writable) h.push(`Dir do engagement não gravável — não é possível criar ${env.evidence.dir}; corrija as permissões do diretório do engagement.`);
  if (!env.evidence.dir) h.push("Sem destino de evidências — evidência persistente (screenshots, capturas) exige um engagement ativo; selecione um: node tools/workspace/cli.mjs use --name <name>.");
  if (env.evidence.source === "legacy-env") h.push("Usando SA_EVIDENCE_DIR legado (nenhum engagement ativo) — prefira evidência por-engagement selecionando um engagement; SA_EVIDENCE_DIR nunca sobrepõe um engagement ativo.");
  if (env.agentsSkills && env.agentsSkills.present && env.agentsSkills.broken && env.agentsSkills.broken.length) h.push(".agents/skills tem entradas não resolvidas (típico num checkout Windows com core.symlinks=false — o Git materializa os symlinks rastreados como arquivos de texto de 1 linha). Materialize-as: node tools/activation/materialize-agents-skills.mjs (idempotente; --check apenas reporta).");
  if (env.runtimes.pi && env.orchestration && !env.orchestration.pi) h.push("Pi presente mas a extensão pi-subagents não foi detectada — a orquestração de subagentes degrada para agente único. Instale/habilite pi-subagents para os flows delegarem (contrato: references/subagent-orchestration.md).");
  if (env.runtimes.pi) h.push("Pi: skills rodam como /skill:<name> (ex.: /skill:modo). O .pi/settings.json do projeto é gated por confiança: `pi -a` ou /trust carregam TODOS os recursos locais do projeto, inclusive extensões executáveis, então revise-os primeiro (ver runtimeConfigReview) ou use o launch explícito `-na` do guia Pi.");
  if (env.runtimes.antigravity) h.push("Antigravity: rode `agy` a partir de um projeto ativado; AGENTS.md e .agents/skills carregam de lá, /skills os lista e /security-auditor carrega o dispatcher.");
  if (env.runtimes.claudeCode) h.push("Slash commands usam o nome EXATO de cada skill (ex.: /modo, /iniciar-pentest). O Claude Code descobre .claude/skills/ no INÍCIO DA SESSÃO — se uma skill faltar, inicie uma sessão nova para atualizar a descoberta (o fato 'claudeSkills' lista o que está instalado).");
  return h;
}

export function doctor(opts = {}) { return runDoctor(collectEnv(opts.envOpts || {})); }
