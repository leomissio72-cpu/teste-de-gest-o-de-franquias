import React, { useState } from "react";
import { textoDaImagem } from "../api";
import { textoDoPdf } from "../utils/textoPdf";
import { reduzirImagem } from "../utils/imagem";

export async function extrairTextoArquivo(arquivo: File, unidade?: string) {
  if (arquivo.size > 20 * 1024 * 1024) throw new Error("Escolha um arquivo de até 20 MB.");
  const imagem = (img: { mime: string; base64: string }) => textoDaImagem(img, unidade);
  if (/\.pdf$/i.test(arquivo.name) || arquivo.type === "application/pdf") return textoDoPdf(arquivo, 10, imagem);
  if (/\.(txt|csv)$/i.test(arquivo.name) || arquivo.type.startsWith("text/")) return arquivo.text();
  if (/\.docx$/i.test(arquivo.name)) {
    const { default: JSZip } = await import("jszip");
    const zip = await JSZip.loadAsync(arquivo);
    const xml = await zip.file("word/document.xml")?.async("string");
    if (!xml) throw new Error("Não foi possível ler o documento. Salve outra cópia em DOCX ou PDF.");
    const doc = new DOMParser().parseFromString(xml, "application/xml");
    const ns = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
    return Array.from(doc.getElementsByTagNameNS(ns, "p"), p =>
      Array.from(p.getElementsByTagNameNS(ns, "t"), t => t.textContent).join("")).join("\n");
  }
  if (arquivo.type.startsWith("image/") || /\.(png|jpe?g|webp)$/i.test(arquivo.name)) return imagem(await reduzirImagem(arquivo));
  throw new Error("Escolha uma imagem, PDF, TXT, CSV ou DOCX.");
}

export function TextoDeArquivo({ arquivos, tenantId }: { arquivos?: File[]; tenantId?: string }) {
  const [file, setFile] = useState<File>();
  const [lendo, setLendo] = useState(false);
  const [resultado, setResultado] = useState("");
  const [aviso, setAviso] = useState("");
  const [copiado, setCopiado] = useState(false);
  const selecionados = arquivos ?? (file ? [file] : []);
  async function ler() {
    setLendo(true); setResultado(""); setAviso(""); setCopiado(false);
    const partes: string[] = [], erros: string[] = [];
    try {
      for (const f of selecionados) {
        try {
          const texto = (await extrairTextoArquivo(f, tenantId)).trim();
          if (!texto) throw new Error("Nenhum texto foi encontrado. Confira se o documento contém texto legível.");
          partes.push(selecionados.length > 1 ? f.name + "\n" + texto : texto);
        } catch (e) {
          const msg = e instanceof Error ? e.message : "";
          const amigavel = /^(Escolha|Divida|Envie|Nenhum|Sua sessão|Não foi|A IA|A imagem|A leitura|Para ler|O provedor|Limite|Gemini |Groq |Cohere |Mistral |Claude )/.test(msg) && !/[{}<>]/.test(msg);
          erros.push(f.name + " — " + (amigavel ? msg : "Não foi possível ler. Confira se o arquivo abre, se tem senha e se a imagem está legível."));
        }
      }
      setResultado(partes.join("\n\n")); setAviso(erros.join("\n"));
    } finally { setLendo(false); }
  }
  return <section className="space-y-2 rounded-xl border border-[#cfd8e8] bg-white p-3 text-sm" aria-label="Leitura de arquivos">
    <h3 className="font-bold">Extrair texto do arquivo</h3>
    {!arquivos && <input type="file" aria-label="Arquivo para transcrever" accept="image/*,.pdf,.txt,.csv,.docx" disabled={lendo} onChange={e => { setFile(e.target.files?.[0]); setResultado(""); setAviso(""); setCopiado(false); }} />}
    <p className="text-xs text-slate-600">Imagens, PDF de até 10 páginas, TXT, CSV ou DOCX. A leitura de fotos e páginas digitalizadas usa a IA configurada.</p>
    <button type="button" disabled={lendo || !selecionados.length} onClick={() => void ler()} className="rounded-lg bg-[#365aca] px-3 py-2 font-semibold text-white disabled:opacity-50">{lendo ? "Lendo arquivo…" : "Extrair texto"}</button>
    {aviso && <p role="alert" className="whitespace-pre-line text-amber-800">{aviso}</p>}
    {resultado && <div className="space-y-2"><label className="block font-semibold">Texto extraído<textarea readOnly value={resultado} rows={8} className="mt-1 block w-full rounded-lg border p-2 font-normal" /></label>
      <button type="button" className="font-semibold text-blue-700" onClick={async () => { try { await navigator.clipboard.writeText(resultado); setCopiado(true); } catch { setAviso("Selecione o texto acima e use a opção Copiar do seu aparelho."); } }}>{copiado ? "Texto copiado" : "Copiar texto"}</button></div>}
  </section>;
}
