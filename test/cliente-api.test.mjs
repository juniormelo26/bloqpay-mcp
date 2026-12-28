import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";

import { assinar, chaveIdempotencia, criarCliente, lerConfig, textoAssinado } from "../src/cliente-api.mjs";

// Mesma conta do servidor (bloqpay: src/lib/api-chaves/assinatura.ts).
function esperado(segredo, metodo, caminho, ts, nonce, corpo) {
  const h = createHash("sha256").update(corpo, "utf8").digest("hex");
  return "v1=" + createHmac("sha256", segredo).update([metodo, caminho, ts, nonce, h].join("\n"), "utf8").digest("hex");
}

test("assinatura igual à do servidor", () => {
  const t = textoAssinado({ metodo: "post", caminho: "/api/v1/clientes?x=1", timestamp: "1700000000", nonce: "n1", corpo: '{"a":1}' });
  assert.equal(assinar("seg", t), esperado("seg", "POST", "/api/v1/clientes?x=1", "1700000000", "n1", '{"a":1}'));
});

test("config: exige chave e segredo; sandbox para bp_test_; só https", () => {
  assert.throws(() => lerConfig({}), /BLOQPAY_API_KEY/);
  assert.throws(() => lerConfig({ BLOQPAY_API_KEY: "xyz", BLOQPAY_SIGNING_SECRET: "s" }), /bp_live_/);
  assert.equal(lerConfig({ BLOQPAY_API_KEY: "bp_test_a_b", BLOQPAY_SIGNING_SECRET: "s" }).base, "https://sandbox.bloqpay.com.br");
  assert.equal(lerConfig({ BLOQPAY_API_KEY: "bp_live_a_b", BLOQPAY_SIGNING_SECRET: "s" }).base, "https://app.bloqpay.com.br");
  assert.throws(() => lerConfig({ BLOQPAY_API_KEY: "bp_live_a_b", BLOQPAY_SIGNING_SECRET: "s", BLOQPAY_BASE_URL: "http://evil.com" }), /https/);
});

test("chamada assinada com cabeçalhos certos; escrita leva Idempotency-Key estável", async () => {
  const vistos = [];
  const fakeFetch = async (url, init) => {
    vistos.push({ url, init });
    return new Response(JSON.stringify({ ok: 1 }), { status: 201 });
  };
  const config = { chave: "bp_live_k_s", segredo: "seg", base: "https://app.bloqpay.com.br", conta: "conta1" };
  const chamar = criarCliente(config, fakeFetch);
  const r = await chamar("POST", "/api/v1/clientes", { corpo: { nome: "Maria" } });
  await chamar("POST", "/api/v1/clientes", { corpo: { nome: "Maria" } });
  assert.equal(r.status, 201);
  const h = vistos[0].init.headers;
  assert.equal(h.Authorization, "Bearer bp_live_k_s");
  assert.equal(h["X-BP-Conta"], "conta1");
  assert.equal(h["X-BP-Signature"], esperado("seg", "POST", "/api/v1/clientes", h["X-BP-Timestamp"], h["X-BP-Nonce"], '{"nome":"Maria"}'));
  assert.equal(h["Idempotency-Key"], vistos[1].init.headers["Idempotency-Key"]);
  assert.equal(h["Idempotency-Key"], chaveIdempotencia("POST", "conta1/api/v1/clientes", '{"nome":"Maria"}'));
  assert.match(h["Idempotency-Key"], /^[A-Za-z0-9_.:-]{8,100}$/);
});

test("leitura com query entra na assinatura e não manda Idempotency-Key", async () => {
  let visto;
  const chamar = criarCliente({ chave: "bp_live_k_s", segredo: "seg", base: "https://b", conta: null }, async (url, init) => {
    visto = { url, init };
    return new Response("{}", { status: 200 });
  });
  await chamar("GET", "/api/v1/clientes", { query: { busca: "Edélcia Sousa", pagina: 1, vazio: "" } });
  assert.equal(visto.url, "https://b/api/v1/clientes?busca=Ed%C3%A9lcia%20Sousa&pagina=1");
  const h = visto.init.headers;
  assert.equal(h["Idempotency-Key"], undefined);
  assert.equal(h["X-BP-Signature"], esperado("seg", "GET", "/api/v1/clientes?busca=Ed%C3%A9lcia%20Sousa&pagina=1", h["X-BP-Timestamp"], h["X-BP-Nonce"], ""));
});
