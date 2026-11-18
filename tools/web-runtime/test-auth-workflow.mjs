#!/usr/bin/env node
// SecurityAuditor — P4 (fluxo autenticado): guarda do CONTRATO do workflow autenticado (web/API).
// A MÁQUINA de sessões já é provada por test-sessions.mjs (S0–S14, browser real: POST autenticado preserva
// método/corpo, requisição ligada à sessão certa, noauth sem credenciais, fallback HTTP nunca alega auth).
// Este teste trava a PROSA/registro que faltava e cuja ausência quebrou o pentest corporativo: o fluxo
// não autenticado → autenticado → testando → evidência → continuar precisa existir, estar registrado no
// dispatcher, afirmar que autenticar num alvo autorizado é NORMAL (não motivo de parada/recusa), preservar
// as credenciais por referência e garantir que uma falha isolada não destrói o engagement. Offline, sem LLM.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, "..", "..");
let n = 0, fail = 0;
function t(name, fn) { n++; try { fn(); console.log(`  ok   ${name}`); } catch (e) { fail++; console.log(`  FAIL ${name}: ${e.message}`); } }
const read = (rel) => fs.readFileSync(path.join(REPO, rel), "utf8");
const norm = (rel) => read(rel).replace(/[*`]/g, "").replace(/\s+/g, " ");

const AUTH_REF = "references/flows-auth.md";
const AUTH_WF = "workflows/flows-auth.md";

// --- 1. O flow autenticado existe nas duas localizações carregadas e está sincronizado (guarda de drift) ---
t("flows-auth existe em references/ e workflows/ e está idêntico (sem drift entre as duas cópias)", () => {
  assert.ok(fs.existsSync(path.join(REPO, AUTH_REF)), "falta references/flows-auth.md");
  assert.ok(fs.existsSync(path.join(REPO, AUTH_WF)), "falta workflows/flows-auth.md (o dispatcher carrega daqui)");
  assert.equal(read(AUTH_REF), read(AUTH_WF), "as duas cópias do flow autenticado divergiram");
});

// --- 2. Enquadramento: autenticar é NORMAL/continuidade, não parada/recusa ---
t("flows-auth enquadra autenticação como transição normal, não como parada ou recusa", () => {
  const s = norm(AUTH_REF);
  assert.match(s, /UNAUTH\s*→\s*AUTH\s*→\s*TESTING\s*→\s*EVIDENCE\s*→\s*CONTINUE/i, "falta a máquina de estados explícita");
  assert.match(s, /parte NORMAL de um pentest/i, "deve afirmar que autenticar é parte normal do pentest");
  assert.match(s, /não.{0,40}(recusar|encerrar)/i, "deve dizer que receber sessão não é motivo para recusar/encerrar");
  assert.match(s, /retome|retomar/i, "deve instruir retomar no ponto de interrupção");
});

// --- 3. Segurança de sessão: credenciais por referência; sem vazamento; sem cruzar engagements/escopo ---
t("flows-auth preserva os invariantes de segurança de sessão", () => {
  const s = norm(AUTH_REF);
  assert.match(s, /por referência/i, "credenciais vivem por referência (cofre selado)");
  assert.match(s, /não.{0,60}(relatórios|logs|Git)/i, "não armazenar tokens/cookies em relatórios/logs/Git");
  assert.match(s, /entre engagements/i, "não compartilhar sessão/credencial entre engagements");
  assert.match(s, /fora do escopo/i, "autenticação do usuário não amplia escopo");
});

// --- 4. Falha isolada ≠ fim do engagement (classifica, preserva estado, segue) ---
t("flows-auth: uma falha isolada não destrói o engagement (classifica e continua)", () => {
  const s = norm(AUTH_REF);
  assert.match(s, /classifique a origem/i, "deve classificar a origem da falha");
  assert.match(s, /(recusa do modelo|restrição do runtime|erro de classificação)/i, "deve cobrir recusa/restrição/classificação");
  assert.match(s, /Preserve o estado/i, "deve preservar o estado e seguir em outras tarefas");
});

// --- 5. Registrado no dispatcher (File Map + tabela de gatilhos) e apontado pelo recon ---
t("flows-auth está registrado no dispatcher e referenciado pelo recon", () => {
  const skill = read("SKILL.md");
  assert.match(skill, /workflows\/flows-auth\.md/, "SKILL.md deve registrar workflows/flows-auth.md");
  assert.match(skill, /login \/ authenticate[\s\S]{0,160}flows-auth\.md/i, "falta o gatilho de login→flows-auth na tabela");
  for (const rel of ["references/flows-recon.md", "workflows/flows-recon.md"]) {
    assert.match(read(rel), /flows-auth\.md/, `${rel}: a Phase 0 do recon deve apontar para o flow autenticado`);
  }
});

console.log(`\n${n - fail}/${n} passed` + (fail ? ` (${fail} FAILED)` : ""));
process.exit(fail ? 1 : 0);
