#!/usr/bin/env node
// SecurityAuditor — P2 (Autopilot de verdade): guarda de regressão do CONTRATO DE CONTINUIDADE nas superfícies
// operador (skills + referências). O substrato mecânico já é provado por tools/workspace/test-autopilot.mjs
// (encadeamento Class R, replan, retomada sem repetir, Class A bloqueada sem aprovação, continuar tarefa
// independente, critérios de parada, NOT RUN honesto). Este teste trava a PROSA que o agente lê: a regra de
// continuidade precisa estar presente, as frases que induziam passividade (stale) precisam estar ausentes, e o
// invariante de segurança (Class A exige aprovação por ação) precisa continuar afirmado. Offline, sem LLM.
//
// Escopo: SOMENTE arquivos .md do caminho de autopilot (não toca em saída de CLI — essa é a frente P1).

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, "..", "..");
let n = 0, fail = 0;
function t(name, fn) { n++; try { fn(); console.log(`  ok   ${name}`); } catch (e) { fail++; console.log(`  FAIL ${name}: ${e.message}`); } }
const read = (rel) => fs.readFileSync(path.join(REPO, rel), "utf8");
// Normaliza para casar frases independentemente de marcadores de ênfase markdown (**, *, `) e quebras de linha.
const norm = (rel) => read(rel).replace(/[*`]/g, "").replace(/\s+/g, " ");

const LOOP = "references/autopilot-loop.md";
const FLUID = "references/operational-fluidity.md";
const INICIAR = ".claude/skills/iniciar-pentest/SKILL.md";
const MODO = ".claude/skills/modo/SKILL.md";

// Frases que induziam passividade / estavam desatualizadas (S2/S3 já entregues). Nenhuma pode voltar.
const STALE = [
  "Não presuma execução autônoma contínua",
  "inalterado nesta rodada",
  /continuidade agêntica[^.]*trabalho\s+de\s+S2/i,
  /trabalho\s+de\s+S2\s*\(ver backlog/i,
];

// --- 1. O loop afirma explicitamente a regra anti-passividade ---
t("autopilot-loop afirma: não perguntar 'devo continuar?' e não encerrar só com plano", () => {
  const s = norm(LOOP);
  assert.match(s, /não interrompa[\s\S]{0,80}devo continuar/i, "falta a regra 'não interrompa... devo continuar?'");
  assert.match(s, /não encerre apenas[\s\S]{0,40}plano/i, "falta 'não encerre apenas apresentando um plano'");
});

// --- 2. iniciar-pentest carrega o contrato de continuidade por modo ---
t("iniciar-pentest: continuidade (copilot executa; autopilot encadeia; não pergunta à toa)", () => {
  const s = read(INICIAR);
  assert.match(s, /devo continuar/i, "falta a instrução anti-'devo continuar?' na skill de entrada");
  assert.match(s, /encade/i, "falta a instrução de encadear atividades Class R");
  assert.match(s, /autopilot-loop\.md/, "deve apontar para o contrato do loop");
});

// --- 3. Contrato do gate de autopilot (decisão do operador): o gate POR AÇÃO é só para DESTRUTIVAS
//        (DoS/RCE/escrita); a atividade ativa NÃO-destrutiva em escopo é ENCADEADA. Piso destrutivo preservado. ---
t("gate de autopilot: DoS/RCE/escrita sob aprovação por ação; não-destrutivas encadeiam", () => {
  for (const rel of [LOOP, INICIAR, MODO]) {
    const s = norm(rel);
    assert.match(s, /DoS/i, `${rel}: deve nomear DoS no conjunto destrutivo gated`);
    assert.match(s, /RCE/i, `${rel}: deve nomear RCE no conjunto destrutivo gated`);
    assert.match(s, /escrita/i, `${rel}: deve nomear escrita/estado no conjunto destrutivo gated`);
    assert.match(s, /(autoriza(ção|r)|aprovação)\s+por\s+ação|Approval Gate/i, `${rel}: destrutivas exigem aprovação por ação`);
    assert.match(s, /encade/i, `${rel}: deve afirmar o encadeamento das atividades permitidas (não-destrutivas)`);
    assert.match(s, /n[ãa]o-destrutiv/i, `${rel}: deve distinguir a atividade ativa NÃO-destrutiva encadeável`);
  }
});

// --- 4. Nenhuma frase stale/passiva voltou a nenhum arquivo do caminho de autopilot ---
t("ausência das frases stale/passivas no caminho de autopilot", () => {
  for (const rel of [LOOP, FLUID, INICIAR, MODO]) {
    const s = read(rel);
    for (const pat of STALE) {
      if (pat instanceof RegExp) assert.ok(!pat.test(s), `${rel}: frase stale reapareceu: ${pat}`);
      else assert.ok(!s.includes(pat), `${rel}: frase stale reapareceu: "${pat}"`);
    }
  }
});

// --- 5. Honestidade preservada, mas reenquadrada: a limitação é sobre ALVO REAL, não sobre o loop ---
t("limite honesto reenquadrado: validação pendente é contra alvo real (não 'autopilot não encadeia')", () => {
  for (const rel of [LOOP, INICIAR, MODO]) {
    const s = read(rel);
    assert.match(s, /alvo\s+real/i, `${rel}: a limitação honesta deve ser enquadrada como 'alvo real'`);
  }
});

console.log(`\n${n - fail}/${n} passed` + (fail ? ` (${fail} FAILED)` : ""));
process.exit(fail ? 1 : 0);
