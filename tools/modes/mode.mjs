// SecurityAuditor — P3: Operational Modes (Copilot / Supervised Autopilot). Pure state + behavioral envelope.
//
// The MODE is a per-engagement, per-session BEHAVIORAL hint consumed at the existing prompt-level entry points
// (/iniciar-pentest, /investigar). It is NOT an authorization mechanism: selecting a mode grants NO capability,
// bypasses NO gate, authorizes NO target, and never reaches the Capability Bridge (whose only authority is the
// operator-provided allowedCapabilities + Execution Context approvals). No new dispatcher/coordinator/DB/durable
// execution. State persists with the EXISTING per-engagement pattern (<engagement>/.hackbot/, confined).

import fs from "node:fs";
import path from "node:path";
import { STATE_DIR, assertInsideEngagement, sanitizeName, WorkspaceError } from "../workspace/engagement.mjs";

export class ModeError extends Error { constructor(code, msg) { super(msg); this.code = code; this.name = "ModeError"; } }

export const MODES = Object.freeze(["copilot", "autopilot"]);
export const DEFAULT_MODE = "copilot"; // safe default

// PISO DESTRUTIVO (vale em QUALQUER modo): operações que exigem SEMPRE aprovação por ação, nunca encadeadas.
//   dos   — negação de disponibilidade / exaustão de recurso (inclui auth em volume que causa lockout);
//   rce   — execução de código/comando arbitrário no alvo (e equivalentes: deserialização/SSTI/upload→exec);
//   write — qualquer operação que ALTERA estado do alvo (POST/PUT/PATCH/DELETE com efeito, escrita de
//           arquivo/BD/config, criação/remoção de conta, persistência, defacement, envio de mensagem, transação).
// Decisão do operador (SYNAPSE rodada operacional): em Autopilot, o gate por ação é SÓ para estas classes;
// atividade ativa NÃO-destrutiva em escopo (leitura, enumeração, probes/reads, exfiltração por leitura, SSRF
// de leitura, IDOR de leitura, teste de auth sem lockout) é ENCADEADA. Scope Guard, Capability Bridge,
// Execution Context e Rule 6 permanecem intactos; toda op ativa segue NARRADA e registrada (trilha de auditoria).
export const GATED_ACTION_CLASSES = Object.freeze(["dos", "rce", "write"]);

// Honest behavioral envelope. Pisos verdadeiros em AMBOS os modos: o modo NÃO concede capability, NÃO ignora
// gates (Scope Guard + Bridge + aprovação das destrutivas), NÃO aciona Whitebox. O que muda entre os modos é
// QUANDO o agente para para pedir aprovação — não o mecanismo de enforcement (esse vive no Execution Context).
export function modeEnvelope(mode) {
  const base = { grantsCapabilities: false, bypassesGates: false, autoWhitebox: false, gatedActionClasses: GATED_ACTION_CLASSES };
  if (mode === "autopilot") return { mode, autonomousPlanning: true, mayProposeActiveOps: true,
    // Encadeia atividade ativa NÃO-destrutiva em escopo (spontaneousActiveOps); NÃO para para toda ativa
    // (requiresApprovalForActiveOps=false), mas as destrutivas (gatedActionClasses) seguem exigindo aprovação por
    // ação. continuousAutopilot=false: NÃO há daemon/execução durável/background — o agente é o loop na sessão.
    spontaneousActiveOps: true, requiresApprovalForActiveOps: false, continuousAutopilot: false,
    posture: "supervisionado: encadeia atividade ativa NÃO-destrutiva em escopo; aprovação por ação só para DoS/RCE/escrita", ...base };
  return { mode: "copilot", autonomousPlanning: false, mayProposeActiveOps: false,
    // Copilot é execução assistida de trabalho Class R pedido; nunca inicia ativa espontaneamente, e qualquer
    // ativa pedida passa pelo Approval Gate (comportamento inalterado nesta frente).
    spontaneousActiveOps: false, requiresApprovalForActiveOps: true, continuousAutopilot: false,
    posture: "execução assistida: faz o trabalho permitido (read-only/discovery/análise/registro) que o operador pedir; nunca inicia Class A espontaneamente", ...base };
}

function modeFile(engagement, sessionId) {
  const name = sessionId ? `mode-${sanitizeName(String(sessionId))}.json` : "mode.json"; // same key as the active pointer
  return assertInsideEngagement(engagement.dir, path.join(STATE_DIR, name)); // confined to the engagement
}

// Resolve the mode for the active engagement+session. Absent OR stale (belongs to another engagement) → default.
export function getMode({ engagement, sessionId = null } = {}) {
  if (!engagement || !engagement.dir) throw new ModeError("no-engagement", "mode belongs to an engagement session — none active");
  const engId = engagement.name || path.basename(engagement.dir);
  const f = modeFile(engagement, sessionId);
  if (!fs.existsSync(f)) return { mode: DEFAULT_MODE, source: "default", engagementId: engId, envelope: modeEnvelope(DEFAULT_MODE) };
  let st; try { st = JSON.parse(fs.readFileSync(f, "utf8")); } catch { return { mode: DEFAULT_MODE, source: "default", engagementId: engId, corrupt: true, envelope: modeEnvelope(DEFAULT_MODE) }; }
  if (st.engagementId && st.engagementId !== engId) return { mode: DEFAULT_MODE, source: "default", stale: true, engagementId: engId, previousEngagement: st.engagementId, envelope: modeEnvelope(DEFAULT_MODE) };
  const mode = MODES.includes(st.mode) ? st.mode : DEFAULT_MODE;
  return { mode, source: "session", engagementId: engId, updated: st.updated || null, sessionId: sessionId || null, envelope: modeEnvelope(mode) };
}

// Set the mode for the active engagement+session. EXACT mode only; no "authorization" argument is accepted.
export function setMode({ engagement, sessionId = null, mode, operator = null } = {}) {
  if (!engagement || !engagement.dir) throw new ModeError("no-engagement", "cannot set a mode without an active engagement");
  if (!MODES.includes(mode)) throw new ModeError("bad-mode", `unknown mode '${mode}' (valid: ${MODES.join(", ")})`);
  const engId = engagement.name || path.basename(engagement.dir);
  const prev = getMode({ engagement, sessionId });
  const f = modeFile(engagement, sessionId);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, JSON.stringify({ version: 1, engagementId: engId, mode, sessionId: sessionId || null, operator: operator || null, updated: new Date().toISOString() }, null, 2) + "\n");
  // Selecting a mode performs NO operation: no investigation starts, no capability is granted, nothing is sent.
  return { mode, previous: prev.mode, switched: prev.mode !== mode, engagementId: engId, envelope: modeEnvelope(mode) };
}

export function clearMode({ engagement, sessionId = null } = {}) {
  if (!engagement || !engagement.dir) throw new ModeError("no-engagement", "no active engagement");
  const f = modeFile(engagement, sessionId);
  if (fs.existsSync(f)) fs.unlinkSync(f);
  return { mode: DEFAULT_MODE, cleared: true };
}

// Re-export so a mode status view can show the TRUE capability set (granted per-investigation, not by the mode).
export { BRIDGE_CAPABILITIES } from "../web-runtime/bridge.mjs";
export { WorkspaceError };
