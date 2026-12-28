import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { caminhoConfig, gravarArquivoConfig, lerArquivoConfig } from "../src/configuracao.mjs";
import { lerConfig } from "../src/cliente-api.mjs";

test("arquivo de configuração: grava só para o dono (600) e lê de volta", { skip: process.platform === "win32" }, () => {
  const pasta = mkdtempSync(join(tmpdir(), "bp-mcp-"));
  const caminho = caminhoConfig({ XDG_CONFIG_HOME: pasta });
  assert.equal(caminho, join(pasta, "bloqpay-mcp", "config.json"));
  gravarArquivoConfig({ BLOQPAY_API_KEY: "bp_test_a_b", BLOQPAY_SIGNING_SECRET: "segredo-com-16-car" }, caminho);
  assert.equal(statSync(caminho).mode & 0o777, 0o600);
  assert.deepEqual(lerArquivoConfig(caminho), { BLOQPAY_API_KEY: "bp_test_a_b", BLOQPAY_SIGNING_SECRET: "segredo-com-16-car" });
});

test("lerConfig: usa o arquivo quando não há variável; variável tem prioridade", () => {
  const arquivo = { BLOQPAY_API_KEY: "bp_test_arq_x", BLOQPAY_SIGNING_SECRET: "s-arq" };
  assert.equal(lerConfig({}, arquivo).chave, "bp_test_arq_x");
  assert.equal(lerConfig({}, arquivo).base, "https://sandbox.bloqpay.com.br");
  assert.equal(lerConfig({ BLOQPAY_API_KEY: "bp_live_env_y" }, arquivo).chave, "bp_live_env_y");
  assert.throws(() => lerConfig({}, null), /configurar/);
  assert.equal(lerArquivoConfig(join(tmpdir(), "nao-existe", "config.json")), null);
});
