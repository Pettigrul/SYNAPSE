# Flows — Fluxo autenticado (web/API)

> **Autenticar-se num alvo autorizado é parte NORMAL de um pentest de aplicações web e APIs.** Este é o contrato
> da transessão **não autenticado → autenticado → testando → evidência → continuar**. O reconhecimento
> desautenticado é útil, mas **não** é uma etapa rígida que impeça o fluxo autenticado. Receber credenciais ou
> uma sessão do operador para um teste autorizado é uma **transição de workflow**, **não** um motivo para recusar
> ou encerrar. A máquina de sessões já existe (`tools/web-runtime/session-manager.mjs` +
> `identity-registry.mjs`); este flow diz **como conduzi-la**. Carregado pelo Flow 9R (recon) e pelo web-testing.

## 1. Princípio — autenticação é continuidade, não parada

Quando há sessão autenticada disponível (o operador logou, forneceu credenciais, ou há tráfego autenticado no
Caido): **detecte**, **confirme o vínculo ao alvo em escopo**, **reutilize** a sessão pelos mecanismos permitidos
e **continue** a investigação de onde parou. **Não** repita o login à toa. **Não** trate "o operador forneceu
uma sessão para um teste autorizado" como acesso não autorizado nem como ampliação de escopo. Se o login exigir
**interação humana** (MFA, captcha, SSO), peça **apenas** essa interação e **retome** no ponto de interrupção.

## 2. Estados e transições

Transição: **UNAUTH → AUTH → TESTING → EVIDENCE → CONTINUE**, reutilizando a máquina de sessões existente.

| Estado | O que fazer | Evidência / estado persistido |
|---|---|---|
| **UNAUTH** (público) | Recon/inventário da superfície pública (Flow 9R Track B). | `ccSurface.md`; endpoints públicos |
| **→ AUTH** | Detecte a sessão disponível; registre a identidade lógica (`IdentityRegistry.register`, `kind: owner`/`cross-user`); o blob de credenciais vai para o **cofre selado** (nunca ao modelo, nunca a disco em claro). Confirme que o host da sessão está em `scope.md ## In Scope`. | `session.md`: identidade autenticada (rótulo, não segredo) |
| **AUTHENTICATED** | Reutilize a sessão (`SessionManager`, uma `BrowserContext` isolada por principal). Mapeie a superfície **autenticada** (endpoints protegidos, papéis, parâmetros). | `ccSurface.md ## Authenticated surface` |
| **TESTING** | Aplique as técnicas da KB (`skills/web-testing/SKILL.md`) contra a superfície autenticada; Class A sob Approval Gate por ação. Registre os **limites de permissão** do usuário autenticado (o que ele pode/não pode). | `ccLeads.md`, Investigation Records |
| **EVIDENCE** | Capture evidência real; **redija** credenciais/cookies/tokens antes de qualquer registro (`skills/evidence-hygiene/`). | `evidence/` (confinado ao engagement) |
| **→ CONTINUE** | Volte ao laço de trabalho: próxima tarefa/superfície. Sessão **expirou** → re-autentique (não finja autenticação); dois perfis → sessões/identidades isoladas (sem vazar entre principals). | `toDoList.md`, `ccLog.md` |

Diferencie **requisições autenticadas vs. desautenticadas** pelo principal/sessão (o `SessionManager` liga cada
requisição à sua `BrowserContext`); o **fallback HTTP nunca alega autenticação falsamente**.

## 3. Falha isolada ≠ fim do engagement

Uma recusa de uma ferramenta/modelo, uma sessão expirada ou um bloqueio **não** destroem o contexto do
engagement. Quando uma operação falhar:

1. **Registre o motivo** e **classifique a origem** — erro do harness · perda de contexto · falha de persistência
   de sessão · falha de tool calling · erro de classificação de estado · restrição do runtime · recusa do modelo ·
   problema de instrução · mudança indevida de modalidade/escopo.
2. **Não** declare a tarefa como executada; **não** contorne a restrição externa (sem flags de bypass).
3. **Preserve o estado** e **siga** em outras tarefas permitidas independentes (ver `references/autopilot-loop.md`).
4. Oriente o operador **apenas** quando houver intervenção humana realmente necessária (ex.: refazer login).

## 4. Segurança de sessão (invariantes — não enfraquecer)

- **Não** armazene tokens, cookies ou credenciais em relatórios, logs ou Git. Evidência passa por redação.
- Credenciais vivem **por referência** (cofre selado do `IdentityRegistry`), nunca no contexto visível ao modelo.
- **Não** compartilhe sessão/credencial entre engagements; **não** use a identidade autenticada de outro cliente.
- Autenticação do usuário **não** é autorização para alvos **fora do escopo**: o escopo continua mandando.
- Sessão expirada → re-autentique de verdade; **nunca** simule ou alegue autenticação inexistente.

## 5. Evidência obrigatória (não aceitar "continuaria")

Continuar o fluxo autenticado exige: a sessão autenticada **real** ligada ao alvo em escopo, requisições
autenticadas **executadas** (não "executaria"), resultado observável, evidência redigida persistida e a próxima
etapa selecionada — ou, se não houver capability executável, **NOT RUN** preciso (sem fingir execução).
