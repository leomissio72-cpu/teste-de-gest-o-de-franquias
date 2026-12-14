/**
 * Junta "o que eu mudei" com "a versão mais nova", a partir da versão em que a tela se baseou.
 * Assim, uma tela que montou a lista a partir de uma cópia antiga não desfaz o que outra ação
 * (ou outra pessoa) já salvou: só as mudanças desta tela são aplicadas por cima do mais novo.
 */
const ordenar = (v: any): any => {
  if (Array.isArray(v)) return v.map(ordenar);
  if (v && typeof v === "object") return Object.fromEntries(Object.keys(v).sort().map((k) => [k, ordenar(v[k])]));
  return v;
};
export const iguais = (a: any, b: any) => JSON.stringify(ordenar(a)) === JSON.stringify(ordenar(b));
const temId = (i: any) => i && typeof i === "object" && (typeof i.id === "string" || typeof i.id === "number");
const listaComId = (v: any): v is any[] => Array.isArray(v) && v.every(temId);
const objeto = (v: any) => v && typeof v === "object" && !Array.isArray(v);

export function rebase3(original: any, meu: any, novo: any): any {
  if (iguais(meu, original)) return novo === undefined ? meu : novo; // não mexi: vale o mais novo
  if (novo === undefined || iguais(novo, original)) return meu;      // ninguém mais mexeu: vale o meu
  if (listaComId(original) && listaComId(meu) && listaComId(novo)) {
    const orig = new Map(original.map((i) => [String(i.id), i]));
    const mine = new Map(meu.map((i) => [String(i.id), i]));
    const out: any[] = [];
    const vistos = new Set<string>();
    for (const item of novo) {
      const id = String(item.id);
      vistos.add(id);
      if (orig.has(id) && !mine.has(id)) continue; // eu excluí
      out.push(mine.has(id) ? rebase3(orig.get(id), mine.get(id), item) : item);
    }
    for (const item of meu) {
      const id = String(item.id);
      if (vistos.has(id)) continue;
      if (orig.has(id)) { if (!iguais(item, orig.get(id))) out.push(item); continue; } // outro excluiu: só volta se eu alterei
      out.push(item); // novo, criado por mim
    }
    return out;
  }
  if (objeto(original) && objeto(meu) && objeto(novo)) {
    const out: any = { ...novo };
    for (const k of new Set([...Object.keys(original), ...Object.keys(meu)])) {
      if (!(k in meu)) { if (iguais(novo[k], original[k])) delete out[k]; continue; } // eu tirei a chave
      const r = rebase3(original[k], meu[k], novo[k]);
      if (r === undefined) delete out[k]; else out[k] = r;
    }
    return out;
  }
  return meu; // conflito no mesmo campo: vale o que a pessoa acabou de fazer
}

/** A versão em que a tela se baseou: a mais recente em que os itens enviados têm o mesmo carimbo do servidor. */
export function acharBase<T extends { lastUpdated?: string }>(historico: T[], secao: string, dados: any): T | null {
  if (!historico.length) return null;
  if (listaComId(dados)) {
    const comCarimbo = dados.filter((i: any) => i._srvAt);
    for (const st of historico) {
      const lista = (st as any)[secao];
      if (!Array.isArray(lista)) continue;
      const porId = new Map(lista.map((i: any) => [String(i?.id), i?._srvAt]));
      if (comCarimbo.every((i: any) => porId.get(String(i.id)) === i._srvAt)) return st;
    }
    return null;
  }
  if (objeto(dados)) {
    let melhor: T | null = null; let pontos = -1;
    for (const st of historico) {
      const v = (st as any)[secao];
      if (!objeto(v)) continue;
      const p = Object.keys(dados).filter((k) => iguais(dados[k], v[k])).length;
      if (p > pontos) { pontos = p; melhor = st; }
    }
    return melhor;
  }
  return null;
}
