# Seat Analyst

Chat com gráficos clicáveis sobre o uso de IA do time (Claude Code e LAD Code), lido do ClickHouse de telemetria. Responde:

- quem usa pouco a IA;
- cujo assento pode ser cortado ou rebaixado de premium para standard;
- quantas horas cada pessoa gastou (tempo ativo do Claude Code);
- custo estimado e tokens consumidos.

O custo é uma estimativa a preço de tabela da API, não a fatura. As horas contam só o tempo ativo do Claude Code; quem usa apenas o LAD Code (`lad_code.prompt.count > 0`) conta como quem usou IA.

## Rede interna

O app roda somente em máquina na rede interna, com acesso ao ClickHouse de telemetria. Não há autenticação além da checagem de mesma origem (`app/api/request-context.ts`): não publique o app fora da rede interna.

## Como rodar

Precisa de Node 26 (`.nvmrc`), [uv/uvx](https://docs.astral.sh/uv/) no `PATH` (o app sobe o servidor MCP do ClickHouse com `uvx mcp-clickhouse`) e acesso à rede interna.

```bash
nvm use && npm ci
cp .env.example .env    # preencha os segredos
npm run check-db        # confere a conexão e as 5 tabelas de telemetria
npm run dev             # http://localhost:3000
```

Variáveis do `.env` (só segredos; o resto fica em `config.ts`):

| Variável | O que é |
| --- | --- |
| `ANTHROPIC_API_KEY` | chave virtual do LiteLLM (ou chave da API da Anthropic) |
| `ANTHROPIC_BASE_URL` | URL do LiteLLM terminando em `/v1`; vazia usa a API da Anthropic direto |
| `CLICKHOUSE_URL` | URL HTTP do ClickHouse de telemetria, ex.: `http://clickhouse.interno:8123` |
| `CLICKHOUSE_USER` | usuário com leitura no banco `telemetry` |
| `CLICKHOUSE_PASSWORD` | senha desse usuário |
| `PSEUDONYM_SECRET` | segredo do HMAC dos apelidos de pessoas |

Gere o `PSEUDONYM_SECRET` com `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"`. Trocar esse valor muda todos os apelidos: conversas antigas deixam de mostrar os e-mails.

## Privacidade

O modelo nunca recebe e-mails nem caminhos de usuário.

- Cada pessoa vira um apelido `u-` + 8 caracteres hexadecimais (HMAC-SHA256 com `PSEUDONYM_SECRET`). O apelido é estável, então o modelo consegue seguir a mesma pessoa entre perguntas.
- Tudo o que entra no modelo passa por `forModel`: e-mails viram apelidos, e os campos `workspace.host_paths` e `error` são removidos. Isso vale para resultados de ferramentas, histórico, mensagens digitadas e cliques nos gráficos.
- O SQL livre (`run_query`) recusa `host_paths` e `['error']`, e aceita apelidos, que o servidor troca pelo e-mail antes de executar.
- A tela mostra o e-mail completo: o navegador carrega o mapa apelido para e-mail em `/api/people` e o aplica só na renderização.
- O banco é só leitura e as consultas têm tempo máximo de execução.

## Horários e custo

Os dias de `metrics_daily` já são dias em BRT (`America/Sao_Paulo`), e os gráficos diários dizem isso no rodapé. Horários com precisão de hora são convertidos para BRT no SQL.

Classificação de assentos, por janela de 30 dias (valores em `config.ts`): inativo (sem uso de IA), pouco uso (menos de 5 horas), rebaixar (premium com menos de 20 horas e menos de US$ 100 de custo estimado) e ok. A economia em dinheiro só aparece quando `config.seats` tem os preços dos assentos; sem eles, a tela mostra "preço do assento não configurado".

## Comandos

```bash
npm run dev          # servidor de desenvolvimento
npm run build        # build de produção
npm test             # preflight do banco + todos os testes (sem LLM)
npm run check-db     # conexão e tabelas de telemetria
npm run typecheck    # tsc --noEmit
npm run lint         # oxlint + oxfmt --check (lint:fix aplica)
```

Os testes `*.e2e.test.ts` consultam o ClickHouse real e precisam da rede interna; os demais são unitários.

## Mais detalhes

Arquitetura e convenções do código em [CLAUDE.md](./CLAUDE.md).
