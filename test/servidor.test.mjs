import { test } from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

test("servidor sobe por stdio e lista as ferramentas", async () => {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: ["src/index.mjs"],
    env: { ...process.env, BLOQPAY_API_KEY: "bp_test_x_y", BLOQPAY_SIGNING_SECRET: "s", BLOQPAY_BASE_URL: "http://127.0.0.1:9" },
  });
  const client = new Client({ name: "teste", version: "0" });
  await client.connect(transport);
  const { tools } = await client.listTools();
  const nomes = tools.map((t) => t.name).sort();
  assert.deepEqual(nomes, [
    "bloqpay_cadastrar_cliente", "bloqpay_criar_cobranca", "bloqpay_dar_acesso_portal", "bloqpay_editar_cliente",
    "bloqpay_inadimplentes", "bloqpay_listar_clientes", "bloqpay_listar_faturas", "bloqpay_quem_sou",
    "bloqpay_resumo_financeiro", "bloqpay_segunda_via", "bloqpay_ver_cliente", "bloqpay_ver_fatura",
  ]);
  // Sem servidor no ar: erro de conexão vira resposta de erro (não derruba o MCP) e não vaza a chave.
  const r = await client.callTool({ name: "bloqpay_quem_sou", arguments: {} });
  assert.equal(r.isError, true);
  assert.doesNotMatch(JSON.stringify(r), /bp_test_x_y/);
  await client.close();
});

test("sem chave configurada o servidor sai com mensagem clara", async () => {
  const { spawnSync } = await import("node:child_process");
  const { mkdtempSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  // Pasta de configuração vazia: não depende de quem roda o teste já ter configurado.
  const vazia = mkdtempSync(join(tmpdir(), "bp-mcp-vazio-"));
  const r = spawnSync(process.execPath, ["src/index.mjs"], { env: { PATH: process.env.PATH, XDG_CONFIG_HOME: vazia, APPDATA: vazia }, encoding: "utf8" });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /BLOQPAY_API_KEY/);
});
