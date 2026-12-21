# Controle Financeiro

Aplicação web para acompanhar contas, cartões, investimentos, metas e hábitos. O painel separa o que já movimentou dinheiro do que está previsto. O extrato e o resumo anual ajudam a conferir de onde veio cada valor.

[Início local](#início-local) · [Primeiro uso](#primeiro-uso) · [Arquitetura](#arquitetura) · [Testes](#testes) · [Operação](#operação) · [Licença](LICENSE)

## Como ler os números

Imagine uma conta com **R$ 1.000** e uma meta de viagem com **R$ 200** reservados nessa conta. O saldo continua em R$ 1.000. O valor disponível para outros usos passa a R$ 800. Ao transferir R$ 100 livres para outra conta sua, os saldos ficam em R$ 900 e R$ 100. O caixa consolidado continua em R$ 1.000.

| Pergunta | Onde conferir | O que observar |
| --- | --- | --- |
| Quanto tenho hoje? | Dashboard e Minhas Contas | Saldos, investimentos avaliados e contas ativas ou arquivadas. |
| Quanto entrou e saiu? | Extrato | Data, conta, origem, transferências e distinção entre previsto e realizado. |
| O que consumi no cartão? | Cartões de Crédito | Compras, parcelas, estornos, vencimentos, pagamentos e limite disponível. A compra registra consumo. Pagar a fatura movimenta caixa sem repetir esse consumo. |
| Quanto ainda posso reservar? | Metas e Investimentos | Fonte da reserva, disponibilidade, aportes e avaliações. Uma reserva já está contida no ativo de origem. |
| Como acompanhar o mês? | Planejamento, Hábitos e Resumo Anual | Previsões, vencimentos, progresso e comparação entre períodos. |

**Cobertura parcial** indica que os registros conhecidos podem representar só parte do período. Ao exportar o extrato, confira as abas **Resumo**, **Movimentações**, **Cartões**, **Cobertura** e **Dados completos**. As duas últimas ajudam a identificar lacunas e conferir os efeitos individuais no caixa.

## Início local

Use **JDK 21**, **Node.js 24** com npm, **Docker** com contêineres Linux e **PowerShell 7**. Os exemplos partem da raiz do repositório em dois terminais novos, sem configurações de produção herdadas. O [Maven Wrapper](controle-financeiro-backend/.mvn/wrapper/maven-wrapper.properties) baixa o Maven na primeira execução.

### 1. Banco e API

O exemplo cria um PostgreSQL 17 descartável com porta restrita à máquina local. A senha e a chave JWT são aleatórias e ficam no ambiente do terminal. Mantenha esse terminal aberto para reiniciar a API com o mesmo banco. **Parar o contêiner apaga o banco de demonstração.** Use exclusivamente dados fictícios.

```powershell
Set-Location controle-financeiro-backend
$env:DB_HOST = '127.0.0.1'
$env:DB_PORT = '55432'
$env:DB_NAME = 'financas_demo'
$env:DB_USERNAME = 'financas_demo'
$env:DB_PASSWORD = node -p "require('node:crypto').randomBytes(32).toString('hex')"
$env:POSTGRES_PASSWORD = $env:DB_PASSWORD

docker run --detach --rm --name cf-demo-pg --publish 127.0.0.1:55432:5432 --env POSTGRES_USER=financas_demo --env POSTGRES_DB=financas_demo --env POSTGRES_PASSWORD postgres:17-alpine
if ($LASTEXITCODE) { throw 'Não foi possível criar o banco de demonstração' }
docker exec cf-demo-pg pg_isready -h 127.0.0.1 -U financas_demo -d financas_demo
```

Aguarde a mensagem `accepting connections` do último comando. Execute novamente apenas o `docker exec` se o servidor ainda estiver iniciando. No mesmo terminal, execute o trecho abaixo. O perfil padrão aplica as [migrações Flyway](controle-financeiro-backend/src/main/resources/db/migration) ao banco vazio e o Hibernate valida o esquema.

```powershell
$env:JWT_SECRET = node -p "require('node:crypto').randomBytes(48).toString('hex')"
$env:SERVER_ADDRESS = '127.0.0.1'
$env:SERVER_PORT = '8080'
$env:FRONT_URL = 'http://127.0.0.1:3000'
$env:APP_OPERATIONS_WRITERS_ENABLED = 'true'
$env:APP_OPERATIONS_JOBS_ENABLED = 'false'
$env:BRAPI_TOKEN = 'demo-local'
$env:RESEND_API_KEY = 'demo-local'
$env:EMAIL_RESEND = 'demo@example.invalid'
$env:RESEND_SINGLE_DELIVERY = 'true'
$env:RESEND_ALLOWED_RECIPIENT = $null
.\mvnw.cmd spring-boot:run
```

Os valores de demonstração permitem iniciar sem credenciais dos provedores. Cotações externas e recuperação por e-mail ficam fora deste roteiro. Em Linux ou macOS, use as mesmas variáveis exportadas no shell e `sh ./mvnw spring-boot:run`.

### 2. Interface web

No segundo terminal, confira a prontidão da API e inicie o Next.js.

```powershell
Invoke-RestMethod http://127.0.0.1:8080/ops/health/readiness
Set-Location controle-financeiro-frontend
$env:BACKEND_API_URL = 'http://127.0.0.1:8080'
npm ci
npm run dev -- --hostname 127.0.0.1 --port 3000
```

Abra [a tela de acesso](http://127.0.0.1:3000/auth). Use o mesmo endereço durante todo o teste para manter a origem e os cookies consistentes.

### Primeiro uso

1. Crie uma conta de teste. Na configuração inicial, cadastre os saldos de duas contas e confirme o resumo.
2. Registre uma transferência sem taxa e confira os dois lados no extrato. O caixa consolidado deve permanecer igual.
3. Crie uma meta, reserve parte do saldo e compare o disponível com o saldo da conta.
4. Exporte o período, confira as cinco abas e entre novamente para verificar a persistência.

Para encerrar, pressione Ctrl+C nos dois terminais. Quando quiser descartar os dados da demonstração, execute `docker stop cf-demo-pg` e feche os terminais.

## Arquitetura

```mermaid
flowchart LR
    UI["Navegador · React"] -->|"Mesma origem · /api/*"| BFF["Next.js · BFF"]
    BFF -->|"Bearer da sessão"| API["Spring Boot · API"]
    API -->|"JPA e JDBC"| PG[("PostgreSQL")]
    API -.->|"Cotações"| BRAPI["BRAPI"]
    API -.->|"E-mail"| Resend["Resend"]
    Flyway["Flyway"] -->|"Migrações versionadas"| PG
```

| Camada | Responsabilidade | Pontos de entrada |
| --- | --- | --- |
| Interface | Next.js 16, React 19, TypeScript e Tailwind CSS 4. Telas, filtros, formulários e estado da experiência de uso. | [Telas](controle-financeiro-frontend/src/screens) · [Componentes](controle-financeiro-frontend/src/components) |
| BFF | Intermedia a comunicação com a API. Usa o cookie de sessão HTTP-only e encaminha o token de autenticação. | [Rotas](controle-financeiro-frontend/src/app/api) · [Sessão](controle-financeiro-frontend/src/actions/authActions.ts) |
| API | Java 21 e Spring Boot 4. Autoriza operações, aplica as regras financeiras e coordena as transações. | [Controladores](controle-financeiro-backend/src/main/java/com/controlefinanceiro/api/controller) · [Serviços](controle-financeiro-backend/src/main/java/com/controlefinanceiro/api/service) |
| Persistência | PostgreSQL, Flyway e Hibernate. O esquema evolui por scripts versionados. | [Configuração padrão](controle-financeiro-backend/src/main/resources/application.yml) · [Migrações](controle-financeiro-backend/src/main/resources/db/migration) |

A referência de calendário é `America/Sao_Paulo`. Ao alterar filtros de data, parcelas ou exportações, valide também viradas de mês e o comportamento em outros fusos.

## Testes

Execute os comandos na pasta indicada. Para os testes integrados, use bancos isolados e deixe o Docker disponível. Alguns testes Java coordenam o navegador e exigem a preparação descrita no fluxo de CI.

| Pasta | Comando | Verificação |
| --- | --- | --- |
| `controle-financeiro-frontend` | `npm run lint` e `npm run typecheck` | Análise estática e tipos |
| `controle-financeiro-frontend` | `npm run test:unit` | Contratos unitários e temporais |
| `controle-financeiro-frontend` | `npm run test:component` | Componentes com Vitest e Testing Library |
| `controle-financeiro-frontend` | `npm run build` | Compilação de produção |
| `controle-financeiro-backend` | `.\mvnw.cmd -Dtest=DateUtilTest test` | Exemplo de teste Java isolado |
| Raiz | `node --test .github/scripts/required.test.mjs` | Agregação dos resultados obrigatórios |

Em **Actions → CI integrated gates → Run workflow**, selecione a referência e o modo. O [workflow](.github/workflows/ci.yml) define os caminhos que disparam a validação em PRs e na main.

- **smoke** cobre os testes principais e as jornadas rápidas.
- **expanded** inclui os cenários adicionais de integração e navegador. Use este modo para conferir uma versão candidata.
- **diagnostic** ajuda a investigar falhas específicas. O aceite depende das verificações obrigatórias do modo de entrega.

Consulte o [executor](.github/scripts/ci.mjs) para reproduzir a preparação de dependências, o isolamento dos artefatos e a seleção por plataforma.

## Operação

### Publicação

1. Confira a revisão testada e o hash do JAR. A [receita de release](controle-financeiro-backend/Dockerfile.release) descreve o empacotamento do artefato.
2. Preserve um backup recuperável e teste a restauração em um banco isolado. Aplique as migrações com um executor dedicado e valide os checksums.
3. No [perfil adoption](controle-financeiro-backend/src/main/resources/application-adoption.yml), a API inicia com Flyway e inicialização SQL desativados, Hibernate em `validate`, escritas e rotinas agendadas fechadas. Verifique também as variáveis externas, que podem sobrescrever o arquivo.
4. Configure `FRONT_URL` com a origem autorizada. Na Vercel, restrinja `BACKEND_API_URL` e `BFF_UPSTREAM_ACCESS_KEY` ao ambiente Production. A chave do BFF identifica a aplicação na borda da API. O JWT identifica o usuário. Mantenha ambos fora dos logs e a chave de serviço fora do cliente.
5. Confira o destino efetivo do domínio, o bloqueio direto da API e o isolamento dos previews. Libere escritas com `APP_OPERATIONS_WRITERS_ENABLED=true` só após validar as permissões de banco e a conectividade privada. Teste login, persistência e exportação por HTTPS com dados sintéticos.

### Diagnóstico rápido

| Sintoma | Conferência |
| --- | --- |
| Liveness 200 e readiness 503 | `/ops/health/liveness` verifica o processo. `/ops/health/readiness` exige escrita liberada, aplicação pronta e conexão válida com o banco. Em manutenção, 503 é esperado. |
| A página abre, mas a API retorna 403 em HTML | Confira o deployment associado ao domínio e a configuração de origem do BFF. Um domínio antigo pode servir outra versão da interface. Preserve o bloqueio na borda. |
| Rotinas automáticas paradas | Verifique `APP_OPERATIONS_JOBS_ENABLED`, a liberação de escritas e as permissões do ShedLock. Avalie as cotas da BRAPI antes de ativar cotações recorrentes. |
| E-mails não chegam | Confira o remetente e as restrições do Resend. Com `RESEND_SINGLE_DELIVERY=true` e destinatário permitido vazio, os envios ficam bloqueados, inclusive a recuperação de senha. |

Guarde credenciais, backups, planilhas e evidências com dados pessoais fora do Git. Antes de reverter uma versão, confira a compatibilidade com o esquema atual e reconcilie as operações posteriores ao último backup.

## Licença

Distribuído sob a [licença MIT](LICENSE).

## Agendamentos pessoais

Os agendamentos ficam desligados por padrão em todos os perfis. Cada rotina requer `APP_OPERATIONS_WRITERS_ENABLED=true`, `APP_OPERATIONS_JOBS_ENABLED=true` e a opção individual correspondente. Antes da ativação, conferir o acesso do papel da aplicação à tabela de locks, o orçamento da BRAPI e o destinatário permitido.

| Opção individual | Agenda no horário de São Paulo |
| --- | --- |
| `CF_JOBS_QUOTES_ENABLED` | A cada hora após a última execução, até 15 consultas por rodada |
| `CF_JOBS_WEEKLY_SUMMARY_ENABLED` | Segunda às 8h, semana anterior completa, com caixa realizado |
| `CF_JOBS_REMINDERS_ENABLED` | Diariamente às 8h para pagamentos pendentes de amanhã com valor positivo |
| `CF_JOBS_INVOICES_ENABLED` | Fechamento diário de faturas às 00h05 |
| `CF_JOBS_HABITS_ENABLED` | Virada de hábitos às 00h05 |

Todas começam em `false`. Os avisos exigem a preferência do titular ativa, `RESEND_ALLOWED_RECIPIENT` com um único endereço correspondente e modo de entrega única desligado. O mesmo transporte atende mensagens transacionais. Conferir essa consequência antes da liberação. Sem cobertura integral, o resumo não é enviado. As chaves de idempotência por titular, data e rotina complementam o lock entre réplicas, dentro da janela de deduplicação do provedor.

**Limites operacionais**

- Cotações usam uma consulta por símbolo para posições abertas. Uma avaliação manual tem prioridade no mesmo dia. A data gravada não distingue a ordem entre duas cotações do mesmo dia. O rodízio acima de 15 símbolos recomeça ao reiniciar a API.
- O resumo considera a semana anterior de segunda a domingo. Exclui previsões e transferências internas e inclui as taxas realizadas.
- Cada envio agendado aguarda a resposta por até 15 segundos. Falhas não entram em uma fila de reenvio. A aceitação pelo provedor não comprova entrega. Confira também as mensagens transacionais antes de desativar `RESEND_SINGLE_DELIVERY`.
- Para suspender uma rotina, desative sua opção e reinicie a réplica de forma controlada. Confira os registros e os bloqueios no banco antes de retomar.

## Publicação automática após a CI

Um push na main que altera o frontend, o backend ou .github executa smoke e expanded. O job publish exige required aprovado, a variável de repositório CF_AUTO_DEPLOY=true e o ambiente Production restrito à branch main. Pull requests e disparos manuais não publicam. Deixe os gatilhos de publicação direta dos provedores desligados.

No ambiente Production, configure RAILWAY_TOKEN do projeto, VERCEL_TOKEN da equipe e BFF_UPSTREAM_ACCESS_KEY. Na Vercel, limite a chave sensível do BFF e BACKEND_API_URL a Production. Nunca inclua valores no repositório.

O fluxo verifica os dois destinos antes de escrever. Compara a árvore de cada serviço com sua versão ativa. Uma alteração só na CI verifica os acessos sem reiniciar versões idênticas. O Railway recebe o JAR da expanded da própria execução, verificado no build e na inicialização. A árvore das migrations V17 é fixa até nova revisão. A Vercel compila o frontend da revisão testada e troca somente o alias protegido após conferir o SSO e o redirecionamento antigo.

As duas publicações não são atômicas. Mantenha compatibilidade com o frontend anterior. Se a promoção falhar, o fluxo tenta devolver o alias ao destino anterior quando ainda controla a troca. Em caso de falha parcial ou cancelamento, desative CF_AUTO_DEPLOY, confira IDs, imagens e aliases ativos e restaure a versão anterior do serviço afetado se necessário. Não reverta o banco automaticamente. Uma revisão ativa desconhecida bloqueia a publicação até reconciliação.
