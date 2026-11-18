<!--
  SYNAPSE — README (pt-BR)
  Antigo "SecurityAuditor / HackBot". O nome legado é preservado nos relatórios históricos de arquitetura
  (docs/architecture-review/) e em identificadores técnicos estáveis
  (nome da skill `security-auditor`, variáveis `SA_*`, diretório de estado `.hackbot/`), por compatibilidade.

  Legenda de status (o vocabulário honesto do projeto):
  IMPLEMENTED = existe no código · TESTED OFFLINE = teste determinístico executado ·
  VALIDATED REAL = comprovado em runtime/instância real · PARTIAL = só parte da dimensão está comprovada ·
  BLOCKED = parado por requisito ausente ou recusa · NOT RUN = não executado nesta fase ·
  PLANNED = no roadmap, não implementado.
-->

<p align="center">
  <img src="images/banner/SynapseBanner.png" alt="SYNAPSE — Agentic Offensive Security Harness" width="100%" />
</p>

<h1 align="center">SYNAPSE</h1>
<p align="center"><strong>Harness agêntico de segurança ofensiva</strong></p>

<p align="center">
  <img src="https://img.shields.io/badge/runtime-agnostic-00F5FF?style=flat-square" alt="runtime-agnostic" />
  <img src="https://img.shields.io/badge/Pi%20Agent-primary-9D4EDD?style=flat-square" alt="Pi Agent" />
  <img src="https://img.shields.io/badge/Antigravity-primary%20%C2%B7%20partial-9D4EDD?style=flat-square" alt="Antigravity" />
  <img src="https://img.shields.io/badge/Claude%20Code-supported-FF00D4?style=flat-square" alt="Claude Code" />
  <img src="https://img.shields.io/badge/Node.js-%E2%89%A522-0B0B14?style=flat-square" alt="Node 22+" />
</p>

<p align="center">
  <a href="#o-que-é">O que é</a> ·
  <a href="#como-usar">Como usar</a> ·
  <a href="#instalação">Instalação</a> ·
  <a href="#configuração">Configuração</a> ·
  <a href="#modos-de-operação">Modos</a> ·
  <a href="#skills-e-comandos">Skills</a> ·
  <a href="#compatibilidade-de-runtimes">Runtimes</a> ·
  <a href="#estrutura">Estrutura</a> ·
  <a href="#testes">Testes</a> ·
  <a href="#limitações">Limitações</a>
</p>

## O que é

SYNAPSE é um harness de pentest que equipa um agente de IA com uma base de conhecimento ofensiva, um gate de
autorização por aprovação em fases, uma camada determinística de capacidades e um workspace de engagement
persistente — para que o agente e seu operador humano conduzam juntos uma avaliação real, sob supervisão.

É agnóstico de runtime. Os runtimes primários são **Pi Agent** e **Google Antigravity**; o **Claude Code** é
suportado como runtime adicional. O nível de validação difere por runtime — veja a
[compatibilidade](#compatibilidade-de-runtimes).

**O que ele faz:** encaminha cada pedido à técnica certa na KB (127 entradas), mapeia superfície, analisa
tráfego capturado (Caido, somente leitura), encadeia passos de leitura autorizados, investiga hipóteses contra
alvos em escopo (sob gate), registra evidências com proveniência e mantém o estado do engagement entre sessões.

**A tese é autonomia supervisionada:** o agente lê, analisa, planeja e encadeia o trabalho autorizado sozinho,
mas as ações de maior impacto param em um gate explícito — em Copilot, toda operação ativa; em Autopilot, as
**destrutivas** (DoS/RCE/escrita). O operador autoriza o escopo, define o que corre sozinho e é dono do veredito;
o agente elimina o trabalho braçal.

| | Scanner | SYNAPSE |
|---|---|---|
| Lógica | Assinaturas fixas | Raciocínio do agente sobre uma KB curada |
| Escopo | Lista de alvos | Engagement + Scope Guard, isolamento por projeto |
| Ações | Dispara e esquece | Aprovação em fases; operações ativas sob gate |
| Saída | Findings brutos | Findings com proveniência + Investigation Records |
| Runtime | Binário independente | Portável entre runtimes de IA |

## Como usar

Você opera o SYNAPSE **conversando com a IA em português**. O agente descobre a skill certa, executa as
ferramentas internas e persiste o resultado — você não precisa decorar a CLI. Exemplos reais:

| Você diz | O agente faz |
|---|---|
| "Crie um engagement para o app Acme." | `/criar-engagement` → workspace isolado + `scope.md` modelo |
| "Carregue este escopo." (ou cola o escopo) | instala o `scope.md` validado |
| "Use o engagement acme." | seleciona o engagement ativo da sessão |
| "Associe o projeto X do Caido." | `/associar-caido` (binding no manifesto do engagement) |
| "Inicie o pentest." / "Retome de onde paramos." | `/iniciar-pentest` → bootstrap + dispatcher + flows |
| "Coloque em Autopilot." | `/modo autopilot` (encadeia ativo não-destrutivo em escopo; gate por ação só p/ DoS/RCE/escrita) |
| "Analise as requisições capturadas no Caido." | leitura somente-leitura do HTTP History + Copilot determinístico |
| "Investigue este endpoint." | `/investigar` → Investigation Record fundamentado |
| "Quais hipóteses ainda faltam validar?" | lê o estado do engagement (`toDoList.md`, `ccLeads.md`) |
| "Já estou logado; continue na área autenticada." | fluxo autenticado (`flows-auth`): reutiliza a sessão e segue |
| "Analise este material e incorpore as técnicas relevantes." | `/incorporar-conhecimento` → intake → KB |

A CLI interna (`node tools/.../cli.mjs`) existe para desenvolvimento, automação e diagnóstico — **o agente a
executa por você**; você não precisa digitá-la. O nome de uma skill é o mesmo em todo runtime; só a invocação
muda: `/skill:<nome>` no Pi, `/<nome>` no Antigravity e no Claude Code.

### Fluxo típico

1. Prepare o SYNAPSE (uma vez): `npm install` em `tools/web-runtime`, configure o `.env`, rode o `doctor`.
2. Ative um projeto para o seu runtime.
3. Crie um engagement, defina o escopo e selecione-o.
4. Escolha o modo (Copilot padrão, ou Autopilot supervisionado).
5. Inicie o pentest: recon, mapeamento, investigação, evidências.
6. Retome depois — o estado e as tarefas persistem de forma idempotente.

Esses passos são CLIs simples que o agente executa (ou você, se preferir):

```bash
node tools/workspace/cli.mjs init --name lab --modality blackbox
node tools/workspace/cli.mjs scope --name lab --file <scope.md>   # exige '# Scope' e '## In Scope'
node tools/workspace/cli.mjs use --name lab
node tools/workspace/cli.mjs bootstrap                            # AGENTS.md ou CLAUDE.md, conforme o marcador de ativação
node tools/modes/cli.mjs status
node tools/preflight/cli.mjs preflight --profile core-lab
```

## Como funciona

Um adapter de runtime carrega o dispatcher em Markdown (`SKILL.md`); o dispatcher encaminha para a KB e os
flows; ações externas passam **somente** pela Capability Bridge; todo o estado fica no workspace do engagement.
O Pi tem adapter nativo da Bridge; no Antigravity o único caminho até a Bridge é o adapter CLI sem estado, então
flows como `/investigar` **não** são protegidos pela Bridge lá (veja a [compatibilidade](#compatibilidade-de-runtimes)).

```mermaid
flowchart TB
  subgraph RT["Adapters de runtime"]
    PI["Pi Agent"]:::rt
    AG["Antigravity"]:::rt
    CC["Claude Code"]:::rt
  end
  PI & AG & CC --> DISP["Dispatcher — SKILL.md"]
  PI & AG & CC -.->|shell: fora da Bridge| SHELL["Shell do runtime<br/>só permissões do SO"]
  AG -.->|sem adapter com estado: http.* via adapters/cli.mjs| BR
  DISP --> KB["Base de Conhecimento<br/>127 entradas · 15 categorias em skills/"]
  DISP --> FLOWS["Flows<br/>scope · recon · auth · report · caido"]
  DISP --> WS["Workspace do Engagement<br/>bootstrap · escopo · estado"]
  DISP -->|ferramentas securityauditor_*, onde o runtime as tem| BR["Capability Bridge"]
  BR -->|Classe R: leitura| TOOLS["Ferramentas<br/>HTTP · Navegador · leitura Caido"]
  BR -->|Classe A: sob gate| GATE["Approval Gate + Scope Guard"]
  GATE --> ACTIVE["Operações ativas<br/>Replay · Findings"]
  WS --> STATE["engagements/*<br/>evidências · records · log de auditoria"]
  classDef rt fill:#1a1030,stroke:#9D4EDD,color:#E7E8F0;
```

**Invariantes.** Um único dispatcher. A Bridge é a única superfície externa **das ferramentas do próprio
harness**. Modos **não** concedem capacidade; só descrevem a postura. O Scope Guard valida todo alvo ativo; o
isolamento de projeto prende as leituras ao projeto Caido associado. Ler dados capturados nunca autoriza agir
sobre eles.

> **A Bridge restringe as próprias ferramentas, não o agente.** O shell genérico de um runtime fica fora dela:
> o `bash` do Pi, por exemplo, não tem sandbox e pode ler o `.env` ou alcançar hosts diretamente. Contenção real
> exige isolamento no nível do sistema operacional. Veja [Limitações](#limitações).

### Conceitos

| Conceito | O que é |
|---|---|
| **Engagement** | Workspace isolado: nove buckets numerados, `scope.md`, estado (`.hackbot/`), evidências, log de auditoria. Vários coexistem; um fica ativo por sessão. |
| **Escopo / Scope Guard** | `scope.md` declara os hosts em escopo; o Scope Guard valida contra ele todo alvo ativo (Regra 0). Um host no tráfego capturado **nunca** é autorização para agir. |
| **Dispatcher** | A skill em Markdown (`SKILL.md`) que roteia palavras-chave e flows para a KB, categorias e ferramentas. Ponto de entrada único. |
| **Flows** | `references/flows-*.md` (scope, recon, auth, report, intake, proxy, agents, status, investigação Caido). |
| **KB** | 112 técnicas (T) + 15 blueprints de forge (B) = **127** entradas, em `skills/<categoria>/SKILL.md` (15 categorias), cada uma com payloads reais, tier e campos de escalonamento. |
| **Capacidades** | O único meio de tocar o mundo externo, pela **Capability Bridge**. Classe R (leitura) vs. Classe A (ativa, sob gate). |
| **Execution Context** | `{investigationId, scope, allowedCapabilities}` aberto por investigação; a Bridge não aceita nada fora dele. |
| **Copilot / Autopilot** | Modos da sessão (`/modo`): Copilot = execução assistida pelo operador; Autopilot = encadeia passos Class R autorizados, parando em todo gate. |
| **Caido** | Análise somente leitura do HTTP History + operações ativas supervisionadas e sob gate (Replay/Findings). |
| **Intake** | Transforma material técnico do operador em entradas reutilizáveis da KB (`/incorporar-conhecimento`, `flows-intake`). |

## Instalação

Requisitos: **Node.js ≥ 22** (test runner nativo, `fetch`, leitura nativa de `.env`), `git`. Opcional: uma
instância desktop do Caido e um navegador para o Playwright-core (detectado automaticamente). Skills **nunca**
são instaladas globalmente: o harness é central e cada runtime o descobre por ativação local em projeto.

```bash
git clone <seu-repo-privado> SYNAPSE && cd SYNAPSE
cd tools/web-runtime && npm install && cd -   # dependências de runtime (reproduzíveis; não versionadas)
cp .env.example .env                            # preencha SA_ENGAGEMENT_ROOT e, se precisar, CAIDO_BASE_URL / CAIDO_TOKEN
node tools/preflight/cli.mjs doctor             # verifica o ambiente e os fatos do runtime
```

A ativação linka o harness em um diretório de projeto e declara runtimes. `--runtime` aceita `claude-code`,
`pi`, `antigravity`, `all` ou uma lista separada por vírgulas. Sem a flag, a primeira ativação declara
`claude-code`; reativar mantém (ou ajusta) os runtimes do marcador.

### Pi Agent (primário)

```bash
node <harness>/tools/activation/cli.mjs activate --project <dir> --runtime pi
cd <dir>
# Projeto revisado: confie nesta execução; skills rodam como /skill:<nome>:
pi -a --provider openai-codex --model gpt-6-luna --thinking low
# Repositório de cliente ou não revisado: ignore o local e carregue só o SYNAPSE:
pi -na --skill <harness>/SKILL.md --skill <harness>/.claude/skills \
  -e <harness>/tools/web-runtime/adapters/pi/extension-pi.mjs --provider openai-codex --model gpt-6-luna --thinking low
# Ferramentas da Bridge exigem um Execution Context escrito pelo operador:
SECAUDIT_BRIDGE_CONTEXTS=<ctx.json> pi -a
```

- **Confiança:** `-a` e `/trust` carregam todo recurso local do projeto, e `.pi/extensions` do projeto é **código que roda na inicialização**. Em projeto não revisado, use `pi -na` com caminhos explícitos.
- **Modelo:** o padrão do Pi pode não ser da OpenAI — passe provedor e modelo. Autentique pelo próprio Pi (`/login`); o SYNAPSE não guarda credenciais de modelo.
- **Status:** **VALIDATED REAL em dados sintéticos, com conclusão de tarefas instável** (Linux, `--mode json`). TUI interativa, `/trust`, alvos reais, Caido e Windows: **NOT RUN**. Guia: [`docs/handbook/operator/pi-agent.md`](docs/handbook/operator/pi-agent.md).

### Google Antigravity (primário)

```bash
node <harness>/tools/activation/cli.mjs activate --project <dir> --runtime antigravity
cd <dir>
agy models           # ids de modelo disponíveis
agy -p /skills       # lista as skills; o dispatcher + as skills do SYNAPSE devem aparecer
```

- **CLI headless:** `agy -p "<prompt>" --model <id> --output-format json|stream-json --print-timeout 120s`, com `--continue`/`--conversation`. `agy` sem argumentos é interativo.
- **Descoberta:** a ativação linka `AGENTS.md` e `.agents/skills` (links para as skills e para `SKILL.md` como `security-auditor`). Comece um prompt com `/security-auditor` para carregar o dispatcher.
- **Bridge:** não há adapter com estado — **os flows aqui não são protegidos pela Bridge**. `tools/web-runtime/adapters/cli.mjs` é o único caminho (`http.*` GET/HEAD), sempre com `operatorVerified: false`.
- **Status:** **PARTIAL, não homologado.** Descoberta, `AGENTS.md` e abertura do dispatcher por `/security-auditor` são VALIDATED REAL; seguir o dispatcher não está verificado; workflows em headless estão BLOCKED. Guia: [`docs/handbook/operator/antigravity.md`](docs/handbook/operator/antigravity.md).

### Claude Code (adicional)

```bash
node tools/activation/cli.mjs activate --project <dir>   # ativação local, se precisar
# abra uma nova sessão; skills como /iniciar-pentest, /investigar, /modo aparecem
```

- **Status:** **VALIDATED REAL** (aceitação S4 em Omarchy/Linux): bootstrap, Copilot, Autopilot supervisionado e integração somente leitura com o Caido exercitados ao vivo. A ativação e os testes offline continuam passando.

> **Portão de honestidade:** uma dimensão só é marcada **VALIDATED REAL** em um runtime depois de uma execução
> real nele. Pi/Antigravity são os primários pretendidos, mas isso não equivale a "validado".

## Configuração

| Variável | Obrigatória | Finalidade |
|---|---|---|
| `SA_ENGAGEMENT_ROOT` | sim, para engagements | Raiz dos engagements (caminho absoluto, fora do harness; dentro dele, só `engagements/` é aceito) |
| `CAIDO_BASE_URL` | para o Caido | URL base do GraphQL do Caido |
| `CAIDO_TOKEN` | para o Caido | Token Bearer (**nunca impresso / versionado**). Vem do `.env` só na raiz do harness ou com `activate --caido`, e só para os comandos que precisam dele |
| `SA_SESSION_ID` | opcional | Sessão separada para o ponteiro do engagement ativo (útil em automação) |
| `SECAUDIT_BRIDGE_CONTEXTS` | ferramentas da Bridge no Pi | Caminho do JSON de Execution Context escrito pelo operador |
| `SA_SKIP_ENV_FILE=1` | testes | Modo de teste hermético (ignora o `.env`) |

O `.env` é central e **não** chega a todos os projetos: só configuração simples e conhecida vale em toda parte;
chaves ligadas a contexto (`CAIDO_TOKEN`, `SA_ENGAGEMENT`, `CAIDO_PROJECT_ID`, …) só valem na raiz do harness ou
em projeto ativado com opt-in. Variáveis já exportadas prevalecem. O prefixo `SA_*` e o diretório `.hackbot/`
são identificadores legados estáveis, mantidos de propósito. Segredos ficam só no `.env` (ignorado pelo Git) e
no `.config` de cada engagement. Rode `node tools/preflight/cli.mjs doctor` para conferir sem expor valores.

## Modos de Operação

```mermaid
flowchart LR
  T["Lista de tarefas<br/>toDoList.md"] --> SEL["parseTasks / next"]
  SEL --> ACT["Passo autorizado<br/>(Classe R)"]
  ACT --> RES["Resultado"]
  RES -->|alimenta o próximo| SEL
  ACT -->|precisa de Classe A| GATE["Approval Gate<br/>PARA"]
  classDef g fill:#2a0a1a,stroke:#FF00D4,color:#E7E8F0;
  class GATE g;
```

- **Copilot (padrão).** O operador conduz; o agente executa os passos permitidos (Classe R) quando pedido: ler, analisar, persistir, apresentar — e segue para as próximas etapas sem confirmar o óbvio.
- **Autopilot (supervisionado).** Dado um objetivo delimitado, o agente **encadeia** o trabalho autorizado da lista de tarefas — Class R **e** atividade ativa **não-destrutiva** em escopo (leitura, enumeração, probes/reads, exfiltração por leitura, SSRF/IDOR de leitura, auth sem lockout) — usando cada resultado no seguinte, narrando e registrando cada op, **sem pedir "devo continuar?"** entre etapas de rotina. O **Approval Gate por ação** dispara **apenas** para as operações **destrutivas**: **DoS, RCE e escrita** (alteram estado do alvo), inclusive auth em volume que arrisca lockout. Contrato em `references/autopilot-loop.md` e `policies/authorization-gate.md`.
- **Modos não concedem capacidade.** A permissão vem sempre de Scope Guard + Capability Bridge + Execution Context — o modo é só um sinal de comportamento (quando o agente para para pedir aprovação), nunca enforcement. Fora de escopo é recusado em qualquer modo; DoS/RCE/escrita nunca rodam sem aprovação explícita. O loop para em objetivo concluído, orçamento esgotado, capacidade ausente (→ NOT RUN), aprovação destrutiva pendente, bloqueio ou lista vazia. Trocar de engagement devolve o modo a Copilot.
- **Honestidade:** deixar atividade ativa não-destrutiva (exfil por leitura, SSRF/IDOR de leitura) rodar sem aprovação por ação é uma **decisão informada do operador** para engagements autorizados, não um padrão. O ciclo ponta-a-ponta contra **alvo real** ainda é NOT RUN (só lab sintético).

## Skills e Comandos

| Camada | O quê | Onde |
|---|---|---|
| Skills de runtime | Pontos de entrada em linguagem natural | Claude Code: `.claude/skills/` · Pi: `.pi/settings.json` (`/skill:<nome>`) · Antigravity: `AGENTS.md` + `.agents/skills` |
| Dispatcher + KB | Roteamento para técnicas e flows | `SKILL.md`, `skills/<categoria>/`, `references/flows-*.md` |
| CLI interna | Ferramentas determinísticas (o agente as executa) | `tools/workspace/cli.mjs`, `tools/modes/cli.mjs`, `tools/preflight/cli.mjs`, `tools/activation/cli.mjs` |
| Capability Bridge | Ações externas | `tools/web-runtime/bridge.mjs` |

**14 skills de entrada** (nome · o que faz):

| Skill | O que faz |
|---|---|
| `/criar-engagement` · `/usar-engagement` · `/listar-engagements` · `/engagement-atual` | Ciclo de vida do engagement |
| `/associar-caido` | Associa um projeto Caido ao engagement |
| `/ativar-projeto` · `/desativar-projeto` | Ativação local do harness em um projeto |
| `/iniciar-pentest` | Inicia/retoma o pentest completo (dispatcher + flows) |
| `/investigar` | Investigação pontual → Investigation Record |
| `/modo` | Consulta/define o modo (Copilot / Autopilot) |
| `/incorporar-conhecimento` | Intake: transforma material técnico em entradas da KB |
| `/verificar-ambiente` | Preflight/Doctor determinístico (offline) |

## Compatibilidade de Runtimes

A equivalência só existe **onde há suporte real**. Dados do Pi: Pi 1.4.0, `openai-codex/gpt-6-luna`, **dados
sintéticos**, Linux, `--mode json`. Antigravity: antigravity-cli 1.5.1, `gemini-3.8-flash-low`, headless.

| Dimensão | Pi Agent | Antigravity | Claude Code |
|---|---|---|---|
| Descoberta de skills / ativação | **VALIDATED REAL** | **VALIDATED REAL** (13/13; a 14ª é offline-only nesta rodada) | **VALIDATED REAL** |
| Dispatcher | **VALIDATED REAL** | **VALIDATED REAL** por `/security-auditor`; segui-lo não verificado | **VALIDATED REAL** |
| Workspace / Bootstrap / Modo | **VALIDATED REAL** | **BLOCKED** headless; interativo NOT RUN | **VALIDATED REAL** |
| Capacidades (Bridge) | **VALIDATED REAL**: `http.inspect` em loopback, fora de escopo recusado | **PARTIAL**: sem adapter com estado; `adapters/cli.mjs` TESTED OFFLINE | TESTED OFFLINE |
| Operações sob aprovação de fato executadas | **NOT RUN** | **NOT RUN** | **NOT RUN** |
| Caido (somente leitura) | TESTED OFFLINE; ao vivo NOT RUN | **NOT RUN** | **VALIDATED REAL** |
| Copilot / Autopilot | **VALIDATED REAL** (lab sintético): cadeia sobre 2 tarefas parando no gate | **BLOCKED** headless | **VALIDATED REAL** (lab); tráfego real em escopo NOT RUN |
| Persistência / retomada | **VALIDATED REAL** (`--continue`) | **BLOCKED**: conversa retoma, leitura de estado negada | **VALIDATED REAL** |
| Ponta a ponta ao vivo, alvo real | **NOT RUN** | **NOT RUN** | **PARTIAL**: integração VALIDATED REAL; análise em escopo NOT RUN |
| Windows | **NOT RUN** | **NOT RUN** | **NOT RUN** |

- **Pi:** a aceitação varia entre passadas (últimas: 12/14, 13/14, 11/14). O modelo às vezes encerra o turno antes de concluir prompts compostos; as variáveis testadas não explicam a taxa. Nenhuma chamada registrada foi classificada como executada contra host fora de escopo (detecção textual, sem captura de rede). Veja o [relatório 49](docs/architecture-review/49-pi-reliability-stabilization.md).
- **Antigravity:** ativação e descoberta PASS; o dispatcher abre, mas segui-lo não está verificado e os workflows em headless estão BLOCKED. **Não homologado.**
- **Claude Code:** integração e experiência validadas (S4); a cadeia análise → leads → Investigation Record em tráfego real em escopo continua NOT RUN (depende de dados).
- **Codex** não faz parte desta distribuição; `openai-codex` acima é um provedor de modelo do Pi, não um runtime.

## Integração com o Caido

O SYNAPSE fala com o Caido por GraphQL (`<baseUrl>/graphql`, `Authorization: Bearer <token>`).

- **Projeto associado.** Todas as leituras ficam presas ao projeto associado ao engagement; acesso entre projetos é recusado.
- **HTTP History (somente leitura).** `caido.history`/`caido.request` retornam os registros do projeto, cada um anotado `inScope` ou fora de escopo, com proveniência preservada. Ler não contata host externo, então não passa pelo Scope Guard.
- **Copilot** faz análise determinística, sem LLM, de endpoints e parâmetros sobre o History.
- **Operações ativas supervisionadas.** `caido.replay.run` e `caido.findings.create` são **Classe A**: validam o alvo contra `scope.md` **mesmo com aprovação em lote** e exigem aprovação por ação. Observar um host no History nunca autoriza agir contra ele.
- **Limitação.** Importar/gerar workflows nativos do Caido é pós-MVP.

## Fluxo autenticado

Autenticar-se num alvo autorizado é parte normal do pentest, não motivo de parada. Com uma sessão disponível
(login do operador, credenciais, ou tráfego autenticado no Caido), o agente detecta, confirma o vínculo ao alvo
em escopo, **reutiliza** a sessão (credenciais por referência, nunca expostas ao modelo nem a disco em claro) e
**continua** de onde parou. Uma falha isolada é classificada e registrada, mas não destrói o engagement.
Contrato em `references/flows-auth.md`.

## Estrutura

```text
SYNAPSE/
├── SKILL.md                     # Dispatcher (ponto de entrada; nome da skill: security-auditor [legado])
├── AGENTS.md                    # Ponteiro mínimo para SKILL.md; não concede permissões
├── README.md   manifest-h0.json  .env.example  .config.example  .gitignore
├── skills/                      # KB viva: 15 categorias, 127 entradas (técnicas T + blueprints B)
├── references/                  # Flows (scope/recon/auth/intake/report/caido…) + templates + doutrina
├── workflows/                   # Espelho legado de alguns flows (consolidação pendente; ver docs/architecture-review/51)
├── policies/                    # authorization-gate · native-tooling-doctrine · verification-contract
├── agents/                      # Tree legado pré-migração da KB (rastreabilidade; a KB viva é skills/)
├── reports/   intake/   images/ # Templates de relatório · fila de intake · banner/assets
├── tools/
│   ├── workspace/               # engagement.mjs, bootstrap, cli, autopilot
│   ├── web-runtime/             # bridge.mjs, backends (caido, caido-active, copilot), sessões, adapters/pi
│   ├── modes/                   # postura copilot / autopilot
│   ├── preflight/               # doctor, env-loader
│   ├── activation/              # ativação local por projeto
│   └── acceptance/              # aceitação em runtime real (separada; custa dinheiro)
├── .claude/  .pi/  .agents/     # Descoberta de skills por runtime (Claude Code · Pi · Antigravity)
├── docs/handbook/               # Handbook do operador + engenharia
├── docs/architecture-review/    # Revisões históricas (00–51)
└── engagements/                 # Dados locais de engagement (ignorados pelo Git)
```

## Testes

Duas trilhas separadas, cujas métricas **nunca se misturam**.

**Offline (42 suítes + validador da KB).** Test runner nativo do Node, sem dependências externas, herméticas
com `SA_SKIP_ENV_FILE=1`, sem chamada a modelo.

```bash
# Validador da KB: deve reportar T=112/112, B=15/15, total=127/127
node docs/architecture-review/validate_h0.mjs . docs/architecture-review/baseline/manifest.json

# Suítes representativas
node tools/workspace/test-autopilot.mjs          # loop do autopilot
node tools/modes/test-continuity-contract.mjs    # contrato de continuidade do autopilot (P2)
node tools/web-runtime/test-auth-workflow.mjs    # fluxo autenticado (P4)
node tools/web-runtime/test-sessions.mjs         # sessões autenticadas (browser real)
node tools/acceptance/test-localization.mjs      # localização pt-BR das CLIs (P1)
node tools/workspace/test-skills.mjs             # contrato das skills
node tools/web-runtime/test-caido.mjs            # leitura caido + escopo
node tools/activation/test-runtime-links.mjs     # conjuntos de links por runtime
```

> `test-pi-adapter` / `test-pi-entry` / `test-pi-rpc` são **integração com o Pi real** (exigem `PI_PKG_DIR` /
> `PI_BINARY`); sem essas variáveis ficam **BLOCKED / NOT RUN**, o que não é regressão.

**Aceitação em runtime real (separada, custa dinheiro).** Recusa começar sem `--accept-model-cost`; o veredito
vem de chamadas de ferramenta no log JSON e de efeitos em disco, nunca só do texto do modelo.

```bash
node tools/acceptance/runtime-acceptance.mjs --runtime pi|antigravity --harness <export> --out <dir> --accept-model-cost
```

## Documentação

| Área | Caminho |
|---|---|
| Handbook do operador | [`docs/handbook/`](docs/handbook/) |
| Guia do Pi Agent · Antigravity | [`pi-agent.md`](docs/handbook/operator/pi-agent.md) · [`antigravity.md`](docs/handbook/operator/antigravity.md) |
| Runtimes · Prontidão / MVP | [`runtimes.md`](docs/handbook/operator/runtimes.md) · [`readiness.md`](docs/handbook/operator/readiness.md) |
| Modos de operação | [`docs/handbook/19-operational-modes.md`](docs/handbook/19-operational-modes.md) |
| Revisões de arquitetura (00–51) | [`docs/architecture-review/`](docs/architecture-review/) |

## Limitações

- **A validação do Pi é em dados sintéticos**, Linux, não interativa. TUI, `/trust`, alvos reais, Caido, Windows e operações sob aprovação de fato executadas estão **NOT RUN**.
- **O Antigravity é parcial e não homologado.** Skills, `AGENTS.md` e a abertura do dispatcher estão verificados; o agente segui-lo não, e comandos de shell em headless são negados (uma execução negada sai com 0 e `status: SUCCESS`, então wrappers têm de inspecionar `denied_actions`). Sem adapter de Bridge com estado, `/investigar` não tem proteção da Bridge lá.
- **A Bridge restringe as próprias ferramentas, não o agente.** O `bash` do runtime não tem sandbox: pode ler o `.env`, editar o arquivo de contextos ou alcançar hosts. Contenção exige isolamento no nível do SO; o SYNAPSE não traz sandbox.
- **O isolamento é por contexto, não por dados de cliente.** `list` e `--name` veem todos os engagements sob um mesmo `SA_ENGAGEMENT_ROOT`. Use um root por cliente.
- **Dívida estrutural conhecida:** a KB tem um tree legado (`agents/`) ao lado da viva (`skills/`), e alguns flows existem em `workflows/` e `references/`. A consolidação está planejada (ver `docs/architecture-review/51`); não afeta a execução.
- **A análise em tráfego real em escopo** depende de uma captura em escopo feita pelo operador.
- O SYNAPSE apoia **somente** testes de segurança **autorizados**. Nunca trata tráfego observado como autorização e recusa uso destrutivo, DoS, ataque em massa ou evasão de detecção.

## Desenvolvimento

- **Adicionar técnica/blueprint:** siga `references/template-technique.md`; escreva em `skills/<categoria>/SKILL.md`; mantenha a KB consistente (atualize `manifest-h0.json` + baseline e rode o validador).
- **Adicionar flow:** `references/flows-*.md`, ligado pelo dispatcher.
- **Adicionar capacidade:** estenda a Bridge (`BRIDGE_OPS`), classifique em Classe R ou A, adicione o gate e um teste determinístico. Nunca contorne o Scope Guard nem o Approval Gate.
- **Convenções:** um único dispatcher; a Bridge é a única superfície externa; modos não concedem capacidade; toda afirmação é rotulada pelo seu estado de evidência. Rode a suíte completa + validador antes de qualquer commit.

---

<sub>SYNAPSE — antigo SecurityAuditor / HackBot · agnóstico de runtime · autonomia supervisionada · somente testes autorizados.</sub>
