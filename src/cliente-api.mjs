import { createHash, createHmac, randomUUID } from "node:crypto";

import { lerArquivoConfig } from "./configuracao.mjs";

/**
 * Cliente da API de integração da BloqPay (v1). Assina toda chamada (HMAC, igual ao servidor:
 * METODO\ncaminho+query\ntimestamp\nnonce\nsha256(corpo) → "v1=" + hex) e manda Idempotency-Key nas escritas.
 * A chave e o segredo nunca saem daqui: não vão para o modelo, nem para logs, nem para as respostas.
 */

export function textoAssinado({ metodo, caminho, timestamp, nonce, corpo }) {
  const hashCorpo = createHash("sha256").update(corpo, "utf8").digest("hex");
  return [metodo.toUpperCase(), caminho, timestamp, nonce, hashCorpo].join("\n");
}

export function assinar(segredo, texto) {
  return "v1=" + createHmac("sha256", segredo).update(texto, "utf8").digest("hex");
}

/**
 * Chave de idempotência estável para a mesma escrita: se o assistente repetir a chamada (erro de rede, nova tentativa),
 * o servidor devolve a primeira resposta em vez de criar de novo (ex.: não duplica cobrança).
 */
export function chaveIdempotencia(metodo, caminho, corpo) {
  return "mcp-" + createHash("sha256").update(`${metodo} ${caminho} ${corpo}`).digest("hex").slice(0, 40);
}

/**
 * Configuração: variáveis de ambiente têm prioridade; sem elas, usa o arquivo gravado por `bloqpay-mcp configurar`
 * (recomendado: a chave não passa pela conversa com o Claude).
 */
export function lerConfig(env = process.env, arquivo = env === process.env ? lerArquivoConfig() : null) {
  const valor = (nome) => (env[nome]?.trim() || (typeof arquivo?.[nome] === "string" ? arquivo[nome].trim() : "")) || undefined;
  const chave = valor("BLOQPAY_API_KEY");
  const segredo = valor("BLOQPAY_SIGNING_SECRET");
  const faltando = [!chave && "BLOQPAY_API_KEY", !segredo && "BLOQPAY_SIGNING_SECRET"].filter(Boolean);
  if (faltando.length) {
    throw new Error(`Falta ${faltando.join(" e ")}. Rode no terminal: npx -y github:juniormelo26/bloqpay-mcp configurar`);
  }
  if (!/^bp_(live|test)_/.test(chave)) throw new Error("BLOQPAY_API_KEY precisa começar com bp_live_ ou bp_test_.");
  const padrao = chave.startsWith("bp_test_") ? "https://sandbox.bloqpay.com.br" : "https://app.bloqpay.com.br";
  const base = (valor("BLOQPAY_BASE_URL") || padrao).replace(/\/+$/, "");
  if (!base.startsWith("https://") && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(base)) {
    throw new Error("BLOQPAY_BASE_URL precisa ser https.");
  }
  return { chave, segredo, base, conta: valor("BLOQPAY_CONTA") || null };
}

export function criarCliente(config, fetchImpl = fetch) {
  return async function chamar(metodo, caminho, { query, corpo, conta } = {}) {
    const qs = query
      ? Object.entries(query).filter(([, v]) => v !== undefined && v !== null && v !== "")
          .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`).join("&")
      : "";
    const caminhoCompleto = qs ? `${caminho}?${qs}` : caminho;
    const texto = corpo === undefined ? "" : JSON.stringify(corpo);
    const timestamp = String(Math.floor(Date.now() / 1000));
    const nonce = randomUUID();
    const headers = {
      Authorization: `Bearer ${config.chave}`,
      "X-BP-Timestamp": timestamp,
      "X-BP-Nonce": nonce,
      "X-BP-Signature": assinar(config.segredo, textoAssinado({ metodo, caminho: caminhoCompleto, timestamp, nonce, corpo: texto })),
      "User-Agent": "bloqpay-mcp/0.2",
    };
    const contaAlvo = conta || config.conta;
    if (contaAlvo) headers["X-BP-Conta"] = contaAlvo;
    if (metodo !== "GET") {
      headers["Content-Type"] = "application/json";
      headers["Idempotency-Key"] = chaveIdempotencia(metodo, `${contaAlvo ?? ""}${caminhoCompleto}`, texto);
    }
    const r = await fetchImpl(config.base + caminhoCompleto, { method: metodo, headers, body: metodo === "GET" ? undefined : texto });
    const bruto = await r.text();
    let dados;
    try {
      dados = bruto ? JSON.parse(bruto) : null;
    } catch {
      dados = { texto: bruto.slice(0, 500) };
    }
    return { status: r.status, ok: r.ok, dados };
  };
}
