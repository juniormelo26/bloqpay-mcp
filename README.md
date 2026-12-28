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

## Instalar no Claude Code

```bash
claude mcp add bloqpay \
  -e BLOQPAY_API_KEY=bp_live_SUA_CHAVE \
  -e BLOQPAY_SIGNING_SECRET=SEU_SEGREDO \
  -- node /caminho/para/bloqpay-mcp/src/index.mjs
```

Depois, no Claude Code, peça: *"confira a conexão com a BloqPay"*. O Claude usa `bloqpay_quem_sou` e mostra a conta.

## Instalar no Claude Desktop

Em **Configurações › Desenvolvedor › Editar configuração**, acrescente:

```json
{
  "mcpServers": {
    "bloqpay": {
      "command": "node",
      "args": ["/caminho/para/bloqpay-mcp/src/index.mjs"],
      "env": {
        "BLOQPAY_API_KEY": "bp_live_SUA_CHAVE",
        "BLOQPAY_SIGNING_SECRET": "SEU_SEGREDO"
      }
    }
  }
}
```

## Configuração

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

- O conector guarda a chave e o segredo só na configuração do seu computador e nunca os devolve nas respostas. Se você colar a chave na conversa para o Claude instalar, ela passa pela conversa: por isso a chave só funciona de um IP autorizado por você.
- Toda chamada é assinada (HMAC). Escritas levam `Idempotency-Key` estável: se o Claude repetir, a BloqPay não cria de novo.
- Tudo o que a API exige continua valendo: IP autorizado, permissões da chave e isolamento da conta.
- **Acesso ao portal:** o envio padrão é `nenhum`. Use `email` ou `whatsapp` só quando for seguro avisar o cliente.
- IP mudou? A ferramenta responde `IP_NAO_PERMITIDO` com o IP detectado. Inclua esse IP em **IPs autorizados**.

## Testes

```bash
npm install
npm test
```
