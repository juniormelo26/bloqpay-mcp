#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

import { criarCliente, lerConfig } from "./cliente-api.mjs";

/**
 * MCP da BloqPay: expõe a API de integração v1 como ferramentas para o Claude (Claude Code / Claude Desktop).
 * Roda NO COMPUTADOR de quem usa (stdio): as chamadas saem do IP dessa pessoa, que precisa estar em
 * "IPs autorizados" da chave. Tudo o que a API exige continua valendo (IP, escopos, conta, senha fora da API).
 */

if (process.argv[2] === "configurar") {
  const { configurarInterativo } = await import("./configuracao.mjs");
  await configurarInterativo({ testar: (dados) => criarCliente(lerConfig(dados, null))("GET", "/api/v1/eu", { conta: dados.BLOQPAY_CONTA }) });
  process.exit(process.exitCode ?? 0);
}

let config;
try {
  config = lerConfig();
} catch (e) {
  console.error(`[bloqpay-mcp] ${e.message}`);
  process.exit(1);
}
const chamar = criarCliente(config);

const id = z.string().min(6).max(64).regex(/^[A-Za-z0-9_-]+$/, "id inválido");
const conta = z.string().optional().describe("Opcional: id da conta (X-BP-Conta) quando a chave é de integrador com várias contas");

function texto(obj) {
  return { content: [{ type: "text", text: JSON.stringify(obj, null, 2) }] };
}

async function responder(promessa) {
  try {
    const r = await promessa;
    if (r.ok) return texto(r.dados);
    const erro = r.dados?.erro ?? r.dados;
    const dica =
      erro?.codigo === "IP_NAO_PERMITIDO"
        ? `Autorize o IP ${erro.ipDetectado ?? "deste computador"} em Configurações › Integrações › API de integração › IPs autorizados (pede senha e código).`
        : erro?.codigo === "API_NAO_LIBERADA"
          ? "A BloqPay ainda não liberou a API para esta conta."
          : undefined;
    return { ...texto({ status: r.status, erro, ...(dica ? { dica } : {}) }), isError: true };
  } catch (e) {
    return { ...texto({ erro: `Falha de conexão com a BloqPay: ${e instanceof Error ? e.message : String(e)}` }), isError: true };
  }
}

const server = new McpServer({ name: "bloqpay", version: "0.2.0" });

server.registerTool(
  "bloqpay_quem_sou",
  {
    title: "Conferir chave e conta",
    description: "Confere a chave da API: o nome da conta em que ela age (contaDetalhes.nome), o dono, o nome da chave, se é produção ou sandbox, as permissões e o IP visto pela BloqPay. Use primeiro para testar a conexão e mostre ao usuário o nome da conta.",
    inputSchema: { conta },
    annotations: { readOnlyHint: true },
  },
  async (a) => responder(chamar("GET", "/api/v1/eu", { conta: a.conta })),
);

server.registerTool(
  "bloqpay_listar_clientes",
  {
    title: "Listar clientes",
    description: "Lista clientes da conta. `busca` aceita parte do nome ou o CPF/CNPJ completo. Documento volta mascarado.",
    inputSchema: {
      busca: z.string().max(100).optional(),
      pagina: z.number().int().min(1).optional(),
      porPagina: z.number().int().min(1).max(100).optional(),
      conta,
    },
    annotations: { readOnlyHint: true },
  },
  async (a) => responder(chamar("GET", "/api/v1/clientes", { query: { busca: a.busca, pagina: a.pagina, porPagina: a.porPagina }, conta: a.conta })),
);

server.registerTool(
  "bloqpay_ver_cliente",
  {
    title: "Ver cliente",
    description: "Dados de um cliente da conta, incluindo se ele tem acesso ao portal (acessoPortal).",
    inputSchema: { clienteId: id, conta },
    annotations: { readOnlyHint: true },
  },
  async (a) => responder(chamar("GET", `/api/v1/clientes/${a.clienteId}`, { conta: a.conta })),
);

const camposCliente = {
  nome: z.string().min(2).max(200).optional(),
  razaoSocial: z.string().max(200).optional(),
  email: z.string().email().optional(),
  telefone: z.string().max(30).optional(),
  logradouro: z.string().max(200).optional(),
  numero: z.string().max(20).optional(),
  complemento: z.string().max(100).optional(),
  bairro: z.string().max(100).optional(),
  cep: z.string().max(10).optional(),
  cidade: z.string().max(100).optional(),
  estado: z.string().regex(/^[A-Za-z]{2}$/).optional(),
};

server.registerTool(
  "bloqpay_cadastrar_cliente",
  {
    title: "Cadastrar cliente",
    description:
      "Cadastra um cliente na conta (e no Asaas da conta, se criarNoAsaas=true, o padrão). Obrigatórios: cpfCnpj e nome. " +
      "Não cria o acesso ao portal: para isso use bloqpay_dar_acesso_portal depois. Confirme os dados com o usuário antes.",
    inputSchema: {
      ...camposCliente,
      nome: z.string().min(2).max(200),
      tipo: z.enum(["PF", "PJ"]).optional(),
      cpfCnpj: z.string().min(11).max(18).describe("CPF ou CNPJ, com ou sem pontuação"),
      criarNoAsaas: z.boolean().optional(),
      conta,
    },
  },
  async ({ conta: c, ...corpo }) => responder(chamar("POST", "/api/v1/clientes", { corpo, conta: c })),
);

server.registerTool(
  "bloqpay_editar_cliente",
  {
    title: "Editar cliente",
    description: "Altera contato/endereço de um cliente (tipo e CPF/CNPJ não mudam). Atualiza também no Asaas.",
    inputSchema: { clienteId: id, ...camposCliente, conta },
  },
  async ({ clienteId, conta: c, ...corpo }) => responder(chamar("PATCH", `/api/v1/clientes/${clienteId}`, { corpo, conta: c })),
);

server.registerTool(
  "bloqpay_dar_acesso_portal",
  {
    title: "Dar acesso ao portal do cliente",
    description:
      "Cria o login do cliente no portal (onde ele vê as faturas). A senha nunca passa por aqui: o cliente cria a dele pelo link " +
      "\"crie sua senha\". envio: 'nenhum' (padrão, não manda nada — use quando uma mensagem automática não for segura), " +
      "'email' (manda o link) ou 'whatsapp' (link por e-mail + aviso pelo WhatsApp da conta). Pergunte ao usuário qual envio usar.",
    inputSchema: {
      clienteId: id,
      email: z.string().email().optional().describe("Login do portal; sem ele usa o e-mail do cadastro"),
      envio: z.enum(["nenhum", "email", "whatsapp"]).optional(),
      conta,
    },
  },
  async ({ clienteId, conta: c, ...corpo }) => responder(chamar("POST", `/api/v1/clientes/${clienteId}/acesso-portal`, { corpo, conta: c })),
);

server.registerTool(
  "bloqpay_criar_cobranca",
  {
    title: "Criar cobrança",
    description:
      "Cria uma cobrança avulsa REAL no banco da conta (Asaas ou Efí). valor em reais (mínimo 5), dataVencimento AAAA-MM-DD " +
      "(de hoje até 1 ano). Repetir a mesma chamada não duplica. Confirme valor, vencimento e cliente com o usuário antes.",
    inputSchema: {
      clienteId: id,
      valor: z.number().min(5).max(1_000_000),
      dataVencimento: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      formaPagamento: z.enum(["PIX", "BOLETO", "CREDIT_CARD", "UNDEFINED"]).optional(),
      descricao: z.string().max(500).optional(),
      banco: z.enum(["ASAAS", "EFI"]).optional(),
      conta,
    },
  },
  async ({ conta: c, ...corpo }) => responder(chamar("POST", "/api/v1/cobrancas", { corpo, conta: c })),
);

server.registerTool(
  "bloqpay_listar_faturas",
  {
    title: "Listar faturas",
    description: "Lista faturas da conta (vencimento mais recente primeiro). Filtros opcionais: situacao, clienteId.",
    inputSchema: {
      situacao: z.string().max(30).optional().describe("ex.: PENDING, OVERDUE, RECEIVED"),
      clienteId: id.optional(),
      pagina: z.number().int().min(1).optional(),
      porPagina: z.number().int().min(1).max(100).optional(),
      conta,
    },
    annotations: { readOnlyHint: true },
  },
  async (a) =>
    responder(chamar("GET", "/api/v1/faturas", {
      query: { situacao: a.situacao, clienteId: a.clienteId, pagina: a.pagina, porPagina: a.porPagina },
      conta: a.conta,
    })),
);

server.registerTool(
  "bloqpay_ver_fatura",
  {
    title: "Ver fatura",
    description: "Uma fatura (link de pagamento, linha digitável, Pix).",
    inputSchema: { faturaId: id, conta },
    annotations: { readOnlyHint: true },
  },
  async (a) => responder(chamar("GET", `/api/v1/faturas/${a.faturaId}`, { conta: a.conta })),
);

server.registerTool(
  "bloqpay_segunda_via",
  {
    title: "Segunda via",
    description: "Gera 2ª via de uma fatura em aberto ou vencida. novoVencimento (AAAA-MM-DD) é opcional.",
    inputSchema: { faturaId: id, novoVencimento: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), conta },
  },
  async ({ faturaId, conta: c, ...corpo }) => responder(chamar("POST", `/api/v1/faturas/${faturaId}/segunda-via`, { corpo, conta: c })),
);

server.registerTool(
  "bloqpay_resumo_financeiro",
  {
    title: "Resumo financeiro",
    description: "Recebido, a receber e vencido no período.",
    inputSchema: {
      inicio: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      fim: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      conta,
    },
    annotations: { readOnlyHint: true },
  },
  async (a) => responder(chamar("GET", "/api/v1/financeiro/resumo", { query: { inicio: a.inicio, fim: a.fim }, conta: a.conta })),
);

server.registerTool(
  "bloqpay_inadimplentes",
  {
    title: "Inadimplentes",
    description: "Clientes com faturas vencidas (até 500).",
    inputSchema: { conta },
    annotations: { readOnlyHint: true },
  },
  async (a) => responder(chamar("GET", "/api/v1/financeiro/inadimplentes", { conta: a.conta })),
);

await server.connect(new StdioServerTransport());
console.error(`[bloqpay-mcp] conectado a ${config.base}`);
