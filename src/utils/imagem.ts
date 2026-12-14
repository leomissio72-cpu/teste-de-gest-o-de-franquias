/** Reduz a foto (celular tem 5 MB+) para caber no envio: lado maior 1600 px, JPEG. Devolve só o base64. */
export async function reduzirImagem(file: File, ladoMax = 1600, qualidade = 0.82): Promise<{ mime: "image/jpeg"; base64: string }> {
  const bmp = await createImageBitmap(file);
  const escala = Math.min(1, ladoMax / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * escala); c.height = Math.round(bmp.height * escala);
  const ctx = c.getContext("2d"); if (!ctx) throw new Error("Não consegui preparar a foto.");
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  let q = qualidade; let url = c.toDataURL("image/jpeg", q);
  while (url.length > 1_500_000 && q > 0.4) { q -= 0.1; url = c.toDataURL("image/jpeg", q); }
  if (url.length > 1_700_000) throw new Error("A foto ficou grande demais. Tire outra mais de perto.");
  return { mime: "image/jpeg", base64: url.split(",")[1] };
}
