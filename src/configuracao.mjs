import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";

/**
 * Onde a chave fica guardada quando a pessoa usa `bloqpay-mcp configurar`: na pasta de configuração DELA, fora de
 * qualquer projeto (não vai para o Git) e só ela lê (permissão 600). Assim a chave nunca passa pela conversa com o Claude.
 */
export function caminhoConfig(env = process.env) {
  const base = process.platform === "win32"
    ? env.APPDATA || join(homedir(), "AppData", "Roaming")
    : env.XDG_CONFIG_HOME || join(homedir(), ".config");
  return join(base, "bloqpay-mcp", "config.json");
}

/** Lê o arquivo de configuração (ou null). Variáveis de ambiente têm prioridade — ver lerConfig. */
export function lerArquivoConfig(caminho = caminhoConfig()) {
  if (!existsSync(caminho)) return null;
  try {
    const j = JSON.parse(readFileSync(caminho, "utf8"));
    return j && typeof j === "object" ? j : null;
  } catch {
    return null;
  }
}

export function gravarArquivoConfig(dados, caminho = caminhoConfig()) {
  const pasta = join(caminho, "..");
  mkdirSync(pasta, { recursive: true, mode: 0o700 });
  writeFileSync(caminho, JSON.stringify(dados, null, 2) + "\n", { mode: 0o600 });
  try {
    chmodSync(caminho, 0o600);
  } catch {
    // Windows: permissões de arquivo não seguem o modelo POSIX; a pasta do usuário já é só dele.
  }
}

/**
 * Leitor de respostas. No terminal (TTY): modo cru, caractere a caractere, sem eco quando `oculto` (a chave e o segredo
 * nunca aparecem na tela). Fora do terminal (entrada por pipe): lê linha a linha, sem eco nenhum.
 */
function criarLeitor() {
  const stdin = process.stdin;
  if (!stdin.isTTY) {
    const linhas = createInterface({ input: stdin, terminal: false })[Symbol.asyncIterator]();
    return {
      async perguntar(texto) {
        process.stdout.write(texto);
        const r = await linhas.next();
        process.stdout.write("\n");
        return r.done ? "" : String(r.value).trim();
      },
      fechar() {
        stdin.pause();
      },
    };
  }
  return {
    perguntar(texto, { oculto = false } = {}) {
      return new Promise((resolve) => {
        process.stdout.write(texto);
        let valor = "";
        stdin.setRawMode(true);
        stdin.resume();
        stdin.setEncoding("utf8");
        const aoDigitar = (pedaco) => {
          for (const c of pedaco) {
            if (c === "\u0003") {
              stdin.setRawMode(false);
              process.stdout.write("\n");
              process.exit(130);
            }
            if (c === "\r" || c === "\n") {
              stdin.setRawMode(false);
              stdin.pause();
              stdin.off("data", aoDigitar);
              process.stdout.write("\n");
              resolve(valor.trim());
              return;
            }
            if (c === "\u007f" || c === "\b") {
              if (valor) {
                valor = valor.slice(0, -1);
                if (!oculto) process.stdout.write("\b \b");
              }
              continue;
            }
            valor += c;
            if (!oculto) process.stdout.write(c);
          }
        };
        stdin.on("data", aoDigitar);
      });
    },
    fechar() {
      stdin.pause();
    },
  };
}

/** Fluxo interativo: pede chave e segredo no terminal (sem mostrar), grava e testa a conexão. */
export async function configurarInterativo({ testar }) {
  const leitor = criarLeitor();
  try {
    console.log("Configurar o conector da BloqPay\n");
    console.log("Cole a chave e o segredo que você recebeu da BloqPay. O que você digitar não aparece na tela.\n");
    const chave = await leitor.perguntar("Chave da API (bp_live_… ou bp_test_…): ", { oculto: true });
    if (!/^bp_(live|test)_/.test(chave)) throw new Error("A chave precisa começar com bp_live_ ou bp_test_.");
    const segredo = await leitor.perguntar("Segredo de assinatura: ", { oculto: true });
    if (segredo.length < 16) throw new Error("Segredo de assinatura muito curto: confira se copiou inteiro.");
    const conta = await leitor.perguntar("Id da conta (X-BP-Conta) — deixe em branco se não souber: ");
    const dados = { BLOQPAY_API_KEY: chave, BLOQPAY_SIGNING_SECRET: segredo, ...(conta ? { BLOQPAY_CONTA: conta } : {}) };
    gravarArquivoConfig(dados);
    console.log(`\nGuardado em ${caminhoConfig()} (só você lê).`);
    const r = await testar(dados);
    if (r.ok) {
      const nome = r.dados?.contaDetalhes?.nome ?? r.dados?.conta;
      console.log(`Conexão OK: conta ${nome}${r.dados?.ambiente ? ` (${r.dados.ambiente})` : ""}.`);
      console.log("Pronto. Volte ao Claude Code e peça: \"confira a conexão com a BloqPay\".");
    } else {
      const e = r.dados?.erro ?? r.dados;
      console.log(`A BloqPay respondeu ${r.status}: ${e?.codigo ?? ""} ${e?.mensagem ?? ""}`.trim());
      if (e?.codigo === "IP_NAO_PERMITIDO") {
        console.log(`Autorize o IP ${e.ipDetectado ?? "deste computador"} em Configurações › Integrações › API de integração › IPs autorizados.`);
      }
      process.exitCode = 1;
    }
  } finally {
    leitor.fechar();
  }
}
