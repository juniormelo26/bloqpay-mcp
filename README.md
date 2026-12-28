# BloqPay MCP

Conector MCP (Model Context Protocol) da **API de integração da BloqPay**. Com ele o Claude (Claude Code ou Claude Desktop)
cadastra clientes, dá acesso ao portal, gera cobranças e consulta o financeiro da sua conta, sem você montar chamadas de API.

Ele roda **no seu computador**. A chave fica só no seu computador e as chamadas saem da sua internet. Por isso o IP da sua
internet precisa estar em **IPs autorizados** da chave.

## Antes de começar

1. A BloqPay precisa **liberar a API** para a sua conta e gerar a sua chave. Você recebe a **chave** (`bp_live_…`) e o
   **segredo de assinatura** uma vez só: guarde num lugar seguro.
2. No painel, abra **Configurações › Integrações › API de integração › IPs autorizados**, clique em **Editar** e em
   **Usar meu IP atual**. Confirme com a sua senha e o código que chega por WhatsApp ou e-mail.
3. Tenha o **Node.js 20 ou mais novo** instalado.

## Instalar no Claude Code (recomendado)

**1. Guarde a chave no seu computador** — abra o **Terminal** (no Windows, o "Prompt de Comando" ou "PowerShell") e rode:

```bash
npx -y github:juniormelo26/bloqpay-mcp#v0.2.0 configurar
```

Cole a chave e o segredo quando ele pedir (o que você digita **não aparece na tela**). Ele guarda numa pasta só sua e
testa a conexão. Assim a chave **não passa pela conversa com o Claude**.

**2. Ligue o conector no Claude Code:**

```bash
claude mcp add bloqpay -- npx -y github:juniormelo26/bloqpay-mcp#v0.2.0
```

Depois, no Claude Code, peça: *"confira a conexão com a BloqPay"*. O Claude usa `bloqpay_quem_sou` e mostra o nome da conta.

> **Sempre use a versão fixa** (`#v0.2.0`): assim o conector só muda quando você trocar o número de propósito.

## Instalar no Claude Desktop

Rode o passo 1 acima e, em **Configurações › Desenvolvedor › Editar configuração**, acrescente:

```json
{
  "mcpServers": {
    "bloqpay": {
      "command": "npx",
      "args": ["-y", "github:juniormelo26/bloqpay-mcp#v0.2.0"]
    }
  }
}
```

## Configuração

Os valores vêm das variáveis de ambiente abaixo; sem elas, do arquivo gravado por `configurar`
(`~/.config/bloqpay-mcp/config.json`, ou `%APPDATA%\\bloqpay-mcp\\config.json` no Windows, permissão só do dono).

| Variável | Obrigatória | O que é |
|---|---|---|
| `BLOQPAY_API_KEY` | sim | chave `bp_live_…` (produção) ou `bp_test_…` (sandbox) |
| `BLOQPAY_SIGNING_SECRET` | sim | segredo de assinatura da chave |
| `BLOQPAY_CONTA` | não | id da conta (`X-BP-Conta`), para quem integra várias contas |
| `BLOQPAY_BASE_URL` | não | padrão: produção para `bp_live_`, sandbox para `bp_test_` |

## Ferramentas

| Ferramenta | O que faz |
|---|---|
| `bloqpay_quem_sou` | confere a chave: nome da conta, dono, produção ou sandbox, permissões e IP visto |
| `bloqpay_listar_clientes` / `bloqpay_ver_cliente` | consulta clientes (documento mascarado) |
| `bloqpay_cadastrar_cliente` / `bloqpay_editar_cliente` | cadastra e edita (também no Asaas) |
| `bloqpay_dar_acesso_portal` | cria o login do cliente no portal; a senha nunca passa por aqui |
| `bloqpay_criar_cobranca` | cobrança **real** no banco da conta; repetir não duplica |
| `bloqpay_listar_faturas` / `bloqpay_ver_fatura` / `bloqpay_segunda_via` | faturas e 2ª via |
| `bloqpay_resumo_financeiro` / `bloqpay_inadimplentes` | financeiro |

## Testar a API sem o Claude (VS Code)

O arquivo [`exemplos/bloqpay.http`](exemplos/bloqpay.http) tem todas as chamadas da API prontas para a extensão
**REST Client** do VS Code: preencha a chave e a conta no topo e clique em **Send Request**.

## Segurança

- Com `configurar`, a chave e o segredo ficam só num arquivo do seu computador (só você lê) e **nunca passam pela conversa com o Claude**. O conector também nunca os devolve nas respostas.
- Toda chamada é assinada (HMAC). Escritas levam `Idempotency-Key` estável: se o Claude repetir, a BloqPay não cria de novo.
- Tudo o que a API exige continua valendo: IP autorizado, permissões da chave e isolamento da conta.
- **Acesso ao portal:** o envio padrão é `nenhum`. Use `email` ou `whatsapp` só quando for seguro avisar o cliente.
- IP mudou? A ferramenta responde `IP_NAO_PERMITIDO` com o IP detectado. Inclua esse IP em **IPs autorizados**.

## Testes

```bash
npm install
npm test
```
