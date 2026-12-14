import crypto from "node:crypto";
import http from "node:http";
import https from "node:https";
import tls from "node:tls";
import zlib from "node:zlib";
import forge from "node-forge";

/**
 * Integração gratuita com o serviço oficial "NF-e Distribuição DF-e" do
 * Ambiente Nacional. Com o certificado A1 da empresa, devolve os resumos
 * (e, quando houver, o XML completo) das notas emitidas contra o CNPJ.
 */

export const SEFAZ_DIST_URLS = {
  producao: "https://www1.nfe.fazenda.gov.br/NFeDistribuicaoDFe/NFeDistribuicaoDFe.asmx",
  homologacao: "https://hom1.nfe.fazenda.gov.br/NFeDistribuicaoDFe/NFeDistribuicaoDFe.asmx",
};

const UF_CODES: Record<string, string> = {
  RO: "11", AC: "12", AM: "13", RR: "14", PA: "15", AP: "16", TO: "17", MA: "21", PI: "22", CE: "23", RN: "24",
  PB: "25", PE: "26", AL: "27", SE: "28", BA: "29", MG: "31", ES: "32", RJ: "33", SP: "35", PR: "41", SC: "42",
  RS: "43", MS: "50", MT: "51", GO: "52", DF: "53",
};

export function ufCode(uf?: string): string {
  return UF_CODES[String(uf || "").trim().toUpperCase()] || "35";
}

const onlyDigits = (v: unknown) => String(v ?? "").replace(/\D/g, "");

// ── Certificado ──────────────────────────────────────────────────────────────

export interface CertificadoInfo {
  titular: string;
  cnpj: string;
  validade: string;
}

/**
 * Credenciais TLS a partir do .pfx. Muitos certificados A1 brasileiros usam a criptografia antiga
 * (RC2-40), que o OpenSSL 3 do Node não abre ("Unsupported PKCS12 PFX data"). Nesse caso o .pfx é
 * lido pelo node-forge e convertido para chave + certificado (PEM), que o Node aceita.
 */
export function credenciaisTls(pfx: Buffer, senha: string): { pfx: Buffer; passphrase: string } | { key: string; cert: string; ca?: string[] } {
  try {
    tls.createSecureContext({ pfx, passphrase: senha });
    return { pfx, passphrase: senha };
  } catch (err: any) {
    const msg = String(err?.message || "");
    if (/mac verify|bad decrypt|invalid password/i.test(msg)) throw new Error("Senha do certificado incorreta.");
    return pfxParaPem(pfx, senha);
  }
}

function pfxParaPem(pfx: Buffer, senha: string): { key: string; cert: string; ca?: string[] } {
  let p12: forge.pkcs12.Pkcs12Pfx;
  try {
    const asn1 = forge.asn1.fromDer(forge.util.createBuffer(pfx.toString("binary")));
    p12 = forge.pkcs12.pkcs12FromAsn1(asn1, false, senha);
  } catch (err: any) {
    const msg = String(err?.message || "");
    const comDetalhe = (texto: string) => Object.assign(new Error(texto), { detalhe: `node-forge: ${msg}` });
    if (/mac|password|decrypt/i.test(msg)) throw comDetalhe("Senha do certificado incorreta.");
    throw comDetalhe("Arquivo de certificado inválido: não é um .pfx/.p12 do certificado A1 (o A3, de cartão ou token, não serve).");
  }
  const chaves = [
    ...(p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag })[forge.pki.oids.pkcs8ShroudedKeyBag] || []),
    ...(p12.getBags({ bagType: forge.pki.oids.keyBag })[forge.pki.oids.keyBag] || []),
  ];
  const certs = p12.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag] || [];
  const key = chaves.find((b) => b.key)?.key;
  if (!key || !certs.length) throw new Error("O arquivo não traz a chave e o certificado juntos. Peça ao contador o .pfx completo do certificado A1.");
  // O certificado do titular é o que combina com a chave; os demais são a cadeia.
  const pub = forge.pki.setRsaPublicKey((key as any).n, (key as any).e);
  const pubPem = forge.pki.publicKeyToPem(pub);
  const doTitular = certs.find((b) => b.cert && forge.pki.publicKeyToPem(b.cert.publicKey) === pubPem) || certs[0];
  return {
    key: forge.pki.privateKeyToPem(key),
    cert: forge.pki.certificateToPem(doTitular.cert!),
    ca: certs.filter((b) => b !== doTitular && b.cert).map((b) => forge.pki.certificateToPem(b.cert!)),
  };
}

/** Abre o .pfx com a senha (falha se a senha estiver errada) e lê titular, CNPJ e validade. */
export function lerCertificado(pfx: Buffer, senha: string): CertificadoInfo {
  const cred = credenciaisTls(pfx, senha);
  let context: tls.SecureContext;
  try {
    context = tls.createSecureContext("pfx" in cred ? cred : { key: cred.key, cert: cred.cert });
  } catch {
    throw new Error("Arquivo de certificado inválido (envie o .pfx ou .p12 do certificado A1).");
  }
  const cert: any = new tls.TLSSocket(null as any, { secureContext: context }).getCertificate();
  const cn = String(cert?.subject?.CN || "");
  const cnpj = onlyDigits(cn.split(":").pop()).slice(-14);
  return {
    titular: cn.split(":")[0] || cn,
    cnpj: cnpj.length === 14 ? cnpj : "",
    validade: cert?.valid_to ? new Date(cert.valid_to).toISOString() : "",
  };
}

/** Chave para guardar o certificado: só variável de ambiente (nunca fica no código). */
export function chaveCertificados(): Buffer | null {
  const secret = [process.env.NFE_CERT_SECRET, process.env.FRANQUIAS_SESSION_SECRET, process.env.FRANQUIAS_VAULT_SECRET].find((v) => (v || "").length >= 32) || "";
  if (secret.length < 32) return null;
  return crypto.createHash("sha256").update("gestao-franquias-nfe-cert:v1\0").update(secret).digest();
}

export function cifrar(payload: unknown, key: Buffer): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([cipher.update(JSON.stringify(payload), "utf8"), cipher.final()]);
  return `c1.${iv.toString("base64url")}.${cipher.getAuthTag().toString("base64url")}.${data.toString("base64url")}`;
}

export function decifrar<T = any>(value: unknown, key: Buffer): T | null {
  try {
    const [v, iv, tag, data] = String(value || "").split(".");
    if (v !== "c1") return null;
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return JSON.parse(Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8"));
  } catch {
    return null;
  }
}

// ── Mensagens SOAP ───────────────────────────────────────────────────────────

export function montarPedido(opts: { tpAmb: "1" | "2"; cUF: string; cnpj: string; ultNSU?: string; chave?: string }): string {
  const consulta = opts.chave
    ? `<consChNFe><chNFe>${onlyDigits(opts.chave)}</chNFe></consChNFe>`
    : `<distNSU><ultNSU>${onlyDigits(opts.ultNSU || "0").padStart(15, "0")}</ultNSU></distNSU>`;
  return `<?xml version="1.0" encoding="utf-8"?>`
    + `<soap12:Envelope xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:soap12="http://www.w3.org/2003/05/soap-envelope">`
    + `<soap12:Body><nfeDistDFeInteresse xmlns="http://www.portalfiscal.inf.br/nfe/wsdl/NFeDistribuicaoDFe"><nfeDadosMsg>`
    + `<distDFeInt xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.01">`
    + `<tpAmb>${opts.tpAmb}</tpAmb><cUFAutor>${opts.cUF}</cUFAutor><CNPJ>${onlyDigits(opts.cnpj)}</CNPJ>${consulta}`
    + `</distDFeInt></nfeDadosMsg></nfeDistDFeInteresse></soap12:Body></soap12:Envelope>`;
}

const tag = (xml: string, name: string) => {
  const m = xml.match(new RegExp(`<(?:\\w+:)?${name}[^>]*>([\\s\\S]*?)</(?:\\w+:)?${name}>`));
  return m ? m[1].trim() : "";
};

export interface ItemRecebido {
  chave_nfe: string;
  nome_emitente: string;
  documento_emitente: string;
  cnpj_destinatario: string;
  valor_total: string;
  data_emissao: string;
  situacao: "autorizada" | "denegada" | "cancelada";
  xml?: string;
}

export interface RespostaDistribuicao {
  cStat: string;
  xMotivo: string;
  ultNSU: string;
  maxNSU: string;
  notas: ItemRecebido[];
  cancelamentos: string[];
}

/** Lê a resposta da Receita, descompacta cada documento e separa notas e cancelamentos. */
export function lerResposta(xml: string, cnpjInteressado: string): RespostaDistribuicao {
  const ret = tag(xml, "retDistDFeInt") || xml;
  const notas: ItemRecebido[] = [];
  const cancelamentos: string[] = [];
  const docs = Array.from(ret.matchAll(/<(?:\w+:)?docZip([^>]*)>([^<]+)<\/(?:\w+:)?docZip>/g));
  for (const [, attrs, b64] of docs) {
    const schema = (attrs.match(/schema="([^"]+)"/) || [])[1] || "";
    let doc = "";
    try { doc = zlib.gunzipSync(Buffer.from(b64.trim(), "base64")).toString("utf8"); } catch { continue; }
    if (/^resNFe/i.test(schema)) {
      const sit = tag(doc, "cSitNFe");
      notas.push({
        chave_nfe: tag(doc, "chNFe"),
        nome_emitente: tag(doc, "xNome"),
        documento_emitente: tag(doc, "CNPJ") || tag(doc, "CPF"),
        cnpj_destinatario: cnpjInteressado,
        valor_total: tag(doc, "vNF"),
        data_emissao: tag(doc, "dhEmi"),
        situacao: sit === "3" ? "cancelada" : sit === "2" ? "denegada" : "autorizada",
      });
    } else if (/^procNFe/i.test(schema)) {
      const emit = tag(doc, "emit");
      const dest = tag(doc, "dest");
      const id = (doc.match(/Id="NFe(\d{44})"/) || [])[1] || tag(doc, "chNFe");
      notas.push({
        chave_nfe: id,
        nome_emitente: tag(emit, "xNome"),
        documento_emitente: tag(emit, "CNPJ") || tag(emit, "CPF"),
        cnpj_destinatario: tag(dest, "CNPJ") || cnpjInteressado,
        valor_total: tag(tag(doc, "ICMSTot"), "vNF") || tag(doc, "vNF"),
        data_emissao: tag(doc, "dhEmi") || tag(doc, "dEmi"),
        situacao: "autorizada",
        xml: doc,
      });
    } else if (/Evento/i.test(schema)) {
      const tipo = tag(doc, "tpEvento");
      if (tipo === "110111") cancelamentos.push(tag(doc, "chNFe"));
    }
  }
  return { cStat: tag(ret, "cStat"), xMotivo: tag(ret, "xMotivo"), ultNSU: tag(ret, "ultNSU"), maxNSU: tag(ret, "maxNSU"), notas, cancelamentos };
}

const ERROS_DE_CADEIA = new Set(["UNABLE_TO_GET_ISSUER_CERT_LOCALLY", "UNABLE_TO_VERIFY_LEAF_SIGNATURE", "SELF_SIGNED_CERT_IN_CHAIN", "CERT_UNTRUSTED"]);

/**
 * Envia o pedido à Receita com o certificado do cliente (TLS mútuo).
 * Se o servidor da Receita usar uma cadeia (ICP-Brasil) fora da lista padrão
 * do Node, informe-a em SEFAZ_CA_PEM; a verificação nunca é desligada.
 */
export async function enviarPedido(url: string, corpo: string, pfx: Buffer, senha: string, timeoutMs = 30000): Promise<string> {
  try {
    return await enviarUmaVez(url, corpo, pfx, senha, timeoutMs);
  } catch (err: any) {
    if (ERROS_DE_CADEIA.has(err?.code)) {
      throw new Error("o servidor da Receita usa a cadeia de certificados ICP-Brasil, que precisa ser cadastrada na variável SEFAZ_CA_PEM da Vercel");
    }
    throw err;
  }
}

function enviarUmaVez(url: string, corpo: string, pfx: Buffer, senha: string, timeoutMs: number): Promise<string> {
  const ca = process.env.SEFAZ_CA_PEM ? process.env.SEFAZ_CA_PEM.replace(/\\n/g, "\n") : undefined;
  return new Promise((resolve, reject) => {
    const alvo = new URL(url);
    const isHttps = alvo.protocol === "https:";
    const options: https.RequestOptions = {
      method: "POST",
      hostname: alvo.hostname,
      port: alvo.port || (isHttps ? 443 : 80),
      path: alvo.pathname + alvo.search,
      headers: {
        "Content-Type": 'application/soap+xml; charset=utf-8; action="http://www.portalfiscal.inf.br/nfe/wsdl/NFeDistribuicaoDFe/nfeDistDFeInteresse"',
        "Content-Length": Buffer.byteLength(corpo),
      },
      timeout: timeoutMs,
      ...(isHttps ? (() => {
        const cred = credenciaisTls(pfx, senha);
        const base = "pfx" in cred ? { pfx: cred.pfx, passphrase: cred.passphrase } : { key: cred.key, cert: cred.cert };
        return { ...base, ...(ca ? { ca: [...tls.rootCertificates, ca] } : {}) };
      })() : {}),
    };
    const req = (isHttps ? https : http).request(options, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => {
        const body = Buffer.concat(chunks).toString("utf8");
        if ((res.statusCode || 0) >= 400) reject(new Error(`A Receita respondeu ${res.statusCode}: ${tag(body, "Text") || tag(body, "faultstring") || "erro"}`));
        else resolve(body);
      });
    });
    req.on("timeout", () => req.destroy(new Error("A Receita demorou para responder. Tente de novo em alguns minutos.")));
    req.on("error", (err) => reject(err));
    req.end(corpo);
  });
}

/** Texto amigável para os códigos de retorno da Distribuição DF-e. */
export function explicarStatus(cStat: string, xMotivo: string): string {
  switch (cStat) {
    case "138": return "Notas encontradas.";
    case "137": return "Nenhuma nota nova na Receita.";
    case "656": return "A Receita pediu uma pausa (consultas demais). O sistema tenta de novo em 1 hora.";
    case "593": case "594": return "O CNPJ do certificado é diferente do CNPJ consultado. Envie o certificado desta unidade.";
    case "632": return "Esta chave não pertence a uma nota destinada a este CNPJ.";
    case "640": return "A consulta por chave só funciona para notas destinadas a este CNPJ.";
    default: return `${cStat ? `${cStat} - ` : ""}${xMotivo || "Resposta inesperada da Receita."}`;
  }
}
