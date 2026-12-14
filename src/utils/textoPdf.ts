/** Extrai o texto de um PDF no navegador (linha a linha), para ler boleto e nota. */
export async function textoDoPdf(file: File | Blob, maxPaginas = 3, transcreverPagina?: (imagem: { mime: string; base64: string }) => Promise<string>): Promise<string> {
  const pdfjsLib: any = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjsLib.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/legacy/build/pdf.worker.mjs", import.meta.url).toString();
  const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  try {
    if (transcreverPagina && pdf.numPages > maxPaginas) throw new Error(`Divida o PDF em arquivos de até ${maxPaginas} páginas.`);
    const partes: string[] = [];
    for (let n = 1; n <= Math.min(pdf.numPages, maxPaginas); n++) {
      const page = await pdf.getPage(n);
      const content = await page.getTextContent();
      // Junta por linha (mesma altura na página).
      const linhas = new Map<number, string[]>();
      for (const it of content.items as any[]) {
        const y = Math.round((it.transform?.[5] ?? 0) / 3);
        linhas.set(y, [...(linhas.get(y) || []), it.str]);
      }
      const texto = [...linhas.entries()].sort((a, b) => b[0] - a[0]).map(([, l]) => l.join(" ").replace(/\s+/g, " ").trim()).filter(Boolean).join("\n");
      if (!texto.trim() && transcreverPagina) {
        const base = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: 1600 / Math.max(base.width, base.height) });
        const canvas = document.createElement("canvas");
        canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("Não foi possível abrir a página do PDF.");
        await page.render({ canvasContext: ctx, canvas, viewport }).promise;
        const base64 = canvas.toDataURL("image/jpeg", 0.78).split(",")[1];
        partes.push(await transcreverPagina({ mime: "image/jpeg", base64 }));
      } else partes.push(texto);
      page.cleanup();
    }
    return partes.join("\n");
  } finally { await pdf.destroy(); }
}
