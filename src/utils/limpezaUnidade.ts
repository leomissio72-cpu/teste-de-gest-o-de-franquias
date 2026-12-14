/**
 * Limpeza dos dados de unidades específicas (sem mexer no resto da rede).
 * A mesma regra é usada na tela (para mostrar quanto vai sair) e no servidor (que apaga de fato).
 */

export type ItemLimpeza = "lancamentos" | "contas" | "notas" | "funcionarios" | "parametros";

interface DefLista { id: ItemLimpeza; nome: string; secao: string; campo: string; data?: string }
interface DefMapa { id: ItemLimpeza; nome: string; mapas: string[] }

export const ITENS_LIMPEZA: Array<DefLista | DefMapa> = [
  { id: "lancamentos", nome: "Lançamentos (entradas, despesas e extratos importados)", secao: "manualEntries", campo: "tenant", data: "date" },
  { id: "contas", nome: "Contas a pagar", secao: "bills", campo: "tenantId", data: "vencimento" },
  { id: "notas", nome: "Notas fiscais", secao: "notasFiscais", campo: "tenantId", data: "dataEmissao" },
  { id: "funcionarios", nome: "Funcionários", secao: "employees", campo: "unidade" },
  { id: "parametros", nome: "Parâmetros da unidade (DRE, vale-transporte, restaurante)", mapas: ["dreParams", "vtConfigs", "restauranteParams"] },
];

export interface PedidoLimpeza {
  unitIds: string[];
  itens: ItemLimpeza[];
  /** Período opcional (AAAA-MM-DD); vale para lançamentos, contas e notas. */
  inicio?: string;
  fim?: string;
}

const noPeriodo = (valor: any, inicio?: string, fim?: string) => {
  if (!inicio && !fim) return true;
  const d = String(valor || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  return (!inicio || d >= inicio) && (!fim || d <= fim);
};

/** O que sai de cada seção (itens) e quais chaves de parâmetros são apagadas. */
export function selecionarParaApagar(estado: Record<string, any>, pedido: PedidoLimpeza): { listas: Record<string, any[]>; mapas: Record<string, string[]> } {
  const unidades = new Set(pedido.unitIds.map(String));
  const listas: Record<string, any[]> = {};
  const mapas: Record<string, string[]> = {};
  for (const def of ITENS_LIMPEZA) {
    if (!pedido.itens.includes(def.id)) continue;
    if ("secao" in def) {
      const lista = Array.isArray(estado[def.secao]) ? estado[def.secao] : [];
      const sai = lista.filter((item: any) => unidades.has(String(item?.[def.campo] ?? "")) && (!def.data || noPeriodo(item?.[def.data], pedido.inicio, pedido.fim)));
      if (sai.length) listas[def.secao] = sai;
    } else if (!pedido.inicio && !pedido.fim) {
      for (const mapa of def.mapas) {
        const chaves = Object.keys(estado[mapa] || {}).filter((k) => unidades.has(k));
        if (chaves.length) mapas[mapa] = chaves;
      }
    }
  }
  return { listas, mapas };
}

export function contarSelecao(sel: { listas: Record<string, any[]>; mapas: Record<string, string[]> }): number {
  return Object.values(sel.listas).reduce((s, l) => s + l.length, 0) + Object.values(sel.mapas).reduce((s, l) => s + l.length, 0);
}

/**
 * O que uma cópia de segurança tem e o sistema não tem mais, para as unidades escolhidas
 * (null = todas). Nunca substitui nada que existe: só devolve o que falta.
 */
export function itensParaRestaurar(copia: Record<string, any>, atual: Record<string, any>, unitIds: string[] | null) {
  const todas = !unitIds || !unitIds.length;
  const alvo = new Set((unitIds || []).map(String));
  const naUnidade = (v: any) => todas || alvo.has(String(v ?? ""));
  // O que a pessoa excluiu DE PROPÓSITO depois desta cópia não volta (só volta o que saiu junto com a cópia,
  // ex.: a cópia "antes de excluir" devolve o que aquela exclusão tirou).
  const removidos: Record<string, string> = atual.removidos && typeof atual.removidos === "object" ? atual.removidos : {};
  const copiaEm = Date.parse(String(copia.lastUpdated || "")) || 0;
  const excluidoDepois = (secao: string, id: unknown) => {
    const r = Date.parse(String(removidos[`${secao}:${String(id)}`] || ""));
    return Number.isFinite(r) && r > copiaEm + 15 * 60 * 1000;
  };
  let ignorados = 0;
  const faltam = (secao: string, filtro: (i: any) => boolean) => {
    const existentes = new Set((Array.isArray(atual[secao]) ? atual[secao] : []).map((i: any) => String(i?.id)));
    return (Array.isArray(copia[secao]) ? copia[secao] : []).filter((i: any) => {
      if (!i || i.id === undefined || existentes.has(String(i.id)) || !filtro(i)) return false;
      if (excluidoDepois(secao, i.id)) { ignorados++; return false; }
      return true;
    });
  };
  const listas: Record<string, any[]> = {};
  const unidades = faltam("franchises", (f) => naUnidade(f.id));
  if (unidades.length) listas.franchises = unidades;
  const marcasUsadas = new Set([...(Array.isArray(copia.franchises) ? copia.franchises : []).filter((f: any) => naUnidade(f.id)).map((f: any) => String(f.businessId || ""))]);
  const marcas = faltam("businesses", (b) => todas || marcasUsadas.has(String(b.id)));
  if (marcas.length) listas.businesses = marcas;
  for (const def of ITENS_LIMPEZA) {
    if (!("secao" in def)) continue;
    const l = faltam(def.secao, (i) => naUnidade(i?.[def.campo]));
    if (l.length) listas[def.secao] = l;
  }
  if (todas) {
    for (const secao of ["products", "suppliers"]) { const l = faltam(secao, () => true); if (l.length) listas[secao] = l; }
  }
  const mapas: Record<string, Record<string, any>> = {};
  for (const mapa of ["dreParams", "vtConfigs", "restauranteParams", ...(todas ? ["royalties", "permissions"] : [])]) {
    const daCopia = copia[mapa] && typeof copia[mapa] === "object" ? copia[mapa] : {};
    const atuais = atual[mapa] && typeof atual[mapa] === "object" ? atual[mapa] : {};
    const voltam = Object.fromEntries(Object.entries(daCopia).filter(([k]) => naUnidade(k) && !(k in atuais)));
    if (Object.keys(voltam).length) mapas[mapa] = voltam;
  }
  const total = Object.values(listas).reduce((s, l) => s + l.length, 0) + Object.values(mapas).reduce((s, m) => s + Object.keys(m).length, 0);
  return { listas, mapas, total, ignorados };
}

const semCarimbo = (i: any) => { if (!i || typeof i !== "object") return i; const { _srvAt, ...r } = i; void _srvAt; return r; };
const mesmo = (a: any, b: any) => JSON.stringify(semCarimbo(a)) === JSON.stringify(semCarimbo(b));

/**
 * "Voltar como estava nesta cópia": tudo o que a cópia tem (nas unidades escolhidas) volta exatamente
 * como estava — inclusive contas pagas/abertas, excluídos e alterados. O que foi criado DEPOIS da cópia
 * continua (nada novo é apagado). Antes de aplicar, o servidor guarda uma cópia do estado atual (dá para desfazer).
 */
export function itensParaVoltar(copia: Record<string, any>, atual: Record<string, any>, unitIds: string[] | null) {
  const todas = !unitIds || !unitIds.length;
  const alvo = new Set((unitIds || []).map(String));
  const naUnidade = (v: any) => todas || alvo.has(String(v ?? ""));
  const secoes: Array<[string, string | null]> = [
    ["franchises", "id"], ["manualEntries", "tenant"], ["bills", "tenantId"], ["notasFiscais", "tenantId"], ["employees", "unidade"],
    ["contasReceber", "tenantId"], ["vendasDiarias", "tenantId"], ["solicitacoesPagamento", "tenantId"], ["freelancers", "tenantId"],
  ];
  if (todas) for (const s of ["businesses", "products", "suppliers", "planoContas", "paymentMethods", "intercompanyRules"]) secoes.push([s, null]);
  const listas: Record<string, any[]> = {};
  let novos = 0, alterados = 0;
  for (const [secao, campo] of secoes) {
    const daCopia: any[] = Array.isArray(copia[secao]) ? copia[secao] : [];
    const porId = new Map((Array.isArray(atual[secao]) ? atual[secao] : []).map((i: any) => [String(i?.id), i]));
    const voltam = daCopia.filter((i: any) => i && i.id !== undefined && (campo === null || naUnidade(i[campo])) && !mesmo(i, porId.get(String(i.id))));
    for (const i of voltam) { if (porId.has(String(i.id))) alterados++; else novos++; }
    if (voltam.length) listas[secao] = voltam.map(semCarimbo);
  }
  // Marca das unidades que voltam (sem ela as unidades ficam órfãs).
  if (!todas && listas.franchises) {
    const marcas = new Set(listas.franchises.map((f: any) => String(f.businessId || "")));
    const existentes = new Set((atual.businesses || []).map((b: any) => String(b.id)));
    const faltam = (copia.businesses || []).filter((b: any) => marcas.has(String(b.id)) && !existentes.has(String(b.id)));
    if (faltam.length) { listas.businesses = faltam.map(semCarimbo); novos += faltam.length; }
  }
  const mapas: Record<string, Record<string, any>> = {};
  for (const mapa of ["dreParams", "vtConfigs", "restauranteParams", ...(todas ? ["royalties", "permissions"] : [])]) {
    const daCopia = copia[mapa] && typeof copia[mapa] === "object" ? copia[mapa] : {};
    const atuais = atual[mapa] && typeof atual[mapa] === "object" ? atual[mapa] : {};
    const voltam: Record<string, any> = {};
    for (const [k, v] of Object.entries(daCopia)) {
      if (!(todas || naUnidade(k)) || mesmo(v, atuais[k])) continue;
      // Objeto dentro do mapa (ex.: perfis): volta o que a cópia tinha, sem apagar o que foi criado depois.
      voltam[k] = v && typeof v === "object" && !Array.isArray(v) && atuais[k] && typeof atuais[k] === "object" && !Array.isArray(atuais[k]) ? { ...atuais[k], ...v } : v;
    }
    if (Object.keys(voltam).length) { mapas[mapa] = voltam; alterados += Object.keys(voltam).length; }
  }
  return { listas, mapas, total: novos + alterados, novos, alterados };
}

/** Aplica o "voltar como estava": troca pelo id o que mudou e devolve o que falta. Não apaga nada. */
export function aplicarVolta(atual: Record<string, any>, r: ReturnType<typeof itensParaVoltar>) {
  for (const [secao, lista] of Object.entries(r.listas)) {
    const troca = new Map(lista.map((i: any) => [String(i.id), i]));
    const existentes = (Array.isArray(atual[secao]) ? atual[secao] : []).map((i: any) => troca.get(String(i?.id)) || i);
    const ids = new Set(existentes.map((i: any) => String(i?.id)));
    atual[secao] = [...lista.filter((i: any) => !ids.has(String(i.id))), ...existentes];
  }
  for (const [mapa, valores] of Object.entries(r.mapas)) atual[mapa] = { ...(atual[mapa] || {}), ...valores };
}
