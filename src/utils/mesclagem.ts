/**
 * Mesclagem para várias pessoas usando o sistema ao mesmo tempo.
 *
 * Cada item gravado pelo servidor recebe `_srvAt` (quando o servidor o criou ou alterou pela última vez).
 * Quem salva informa `base`: a versão dos dados (lastUpdated) que a tela dele tinha carregado.
 * Assim o servidor sabe a diferença entre:
 *  - item que a pessoa APAGOU (ela já tinha visto: `_srvAt` <= base) → sai;
 *  - item que OUTRA pessoa lançou depois (`_srvAt` > base) → fica.
 */

/** Seções que são listas de itens com `id` e passam pela mesclagem item a item. */
export const SECOES_LISTA = [
  "businesses", "franchises", "employees", "users", "manualEntries", "bills",
  "products", "suppliers", "intercompanyRules", "notasFiscais", "matrizFunds", "royaltyHistory", "paymentMethods",
  "planoContas", "atasReunioes", "chamados", "baseConhecimento", "relatoriosAgendados",
  // Gravados só pelos endpoints próprios (aprovação/pagamento), mas juntados item a item entre servidores.
  "freelancers", "solicitacoesPagamento", "vendasDiarias",
  // Contas a receber (endpoints próprios) e o histórico de alterações (só o servidor grava).
  "contasReceber", "historicoAlteracoes", "pushInscricoes",
  // RH, PDV e Segmentação PDV: juntados item a item (duas telas abertas não apagam o que a outra gravou).
  "rhColaboradores", "rhEscalas", "rhPontos", "rhOcorrencias", "pdvProdutos", "pdvComandas", "pdvConfig", "segConfig",
] as const;

/** Seções que são mapas por unidade/chave: cada pessoa só altera as chaves que enviou. */
export const SECOES_MAPA = ["dreParams", "vtConfigs", "restauranteParams", "royalties", "permissions"] as const;

const temId = (item: any) => item && typeof item === "object" && (typeof item.id === "string" || typeof item.id === "number");
const chave = (item: any) => String(item.id);
const semCarimbo = (item: any) => {
  if (!item || typeof item !== "object") return item;
  const { _srvAt, ...resto } = item;
  return resto;
};
const iguais = (a: any, b: any) => JSON.stringify(semCarimbo(a)) === JSON.stringify(semCarimbo(b));
const ts = (v: any) => (typeof v === "string" ? Date.parse(v) || 0 : 0);

export function ehListaComId(valor: any): valor is any[] {
  return Array.isArray(valor) && valor.every((item) => temId(item));
}

/**
 * Aplica a gravação de uma pessoa sobre a lista atual do servidor.
 * - item enviado novo ou alterado: entra com carimbo novo;
 * - item enviado igual ao do servidor: fica como está (mesmo carimbo);
 * - item que só existe no servidor: fica se foi criado/alterado depois da `base` da pessoa
 *   (ou se ela não informou base); senão foi apagado por ela.
 */
const CAMPOS_PAGAMENTO = ["status", "paidAt", "pagoPor", "baixaEm", "baixaPor"];
const pago = (i: any) => i?.status === "paid" || i?.status === "pago";

export function aplicarGravacao(atual: any[], recebida: any[], base: string | undefined, agora: string, removidos: Record<string, string> = {}, opcoes: { restaurando?: boolean } = {}): any[] {
  const atuais = new Map<string, any>();
  for (const item of Array.isArray(atual) ? atual : []) if (temId(item)) atuais.set(chave(item), item);
  const baseTs = ts(base);
  const enviados = new Set<string>();
  const resultado: any[] = [];
  for (const item of recebida) {
    const id = chave(item);
    // Sem duplicidade: o mesmo item (mesmo id) só entra uma vez.
    if (enviados.has(id)) continue;
    enviados.add(id);
    const anterior = atuais.get(id);
    // Excluído depois que esta tela carregou: a tela desatualizada não traz de volta.
    if (!anterior && removidos[id] && (!baseTs || ts(removidos[id]) > baseTs)) continue;
    // A tela tinha uma cópia antiga de um item que já foi excluído: não traz de volta (vale mesmo com base nova,
    // ex.: tela aberta que recebeu a versão nova de outra parte, mas ainda guardava a lista antiga).
    if (!anterior && removidos[id] && !opcoes.restaurando && item?._srvAt && ts(item._srvAt) <= ts(removidos[id])) continue;
    // Cópia antiga de uma conta que já foi paga depois: não volta a ficar "em aberto".
    // Só desfaz a baixa quem estava vendo a versão paga (mesmo carimbo); cópia sem carimbo ou mais antiga não desfaz.
    if (anterior && !iguais(anterior, item) && pago(anterior) && !pago(item) && (!item?._srvAt || ts(item._srvAt) < ts(anterior._srvAt))) {
      const comPagamento: any = { ...semCarimbo(item) };
      for (const c of CAMPOS_PAGAMENTO) if (anterior[c] !== undefined) comPagamento[c] = anterior[c];
      resultado.push({ ...comPagamento, _srvAt: agora });
      continue;
    }
    if (anterior && iguais(anterior, item)) resultado.push(anterior._srvAt ? { ...semCarimbo(item), _srvAt: anterior._srvAt } : semCarimbo(item));
    // A tela desta pessoa tinha uma versão antiga deste item e outra pessoa o alterou depois: vale a alteração mais nova.
    else if (anterior && baseTs && ts(anterior._srvAt) > baseTs && ts(item._srvAt) < ts(anterior._srvAt)) resultado.push(anterior);
    else resultado.push({ ...semCarimbo(item), _srvAt: agora });
  }
  const mantidos: any[] = [];
  for (const [id, item] of atuais) {
    if (enviados.has(id)) continue;
    // Sem base (tela antiga): nunca apaga o que a pessoa não enviou.
    if (!baseTs || ts(item._srvAt) > baseTs) mantidos.push(item);
  }
  return [...mantidos, ...resultado];
}

/** Mapa por unidade: as chaves enviadas substituem; as outras continuam. */
export function aplicarGravacaoMapa(atual: any, recebido: any): any {
  const a = atual && typeof atual === "object" && !Array.isArray(atual) ? atual : {};
  const r = recebido && typeof recebido === "object" && !Array.isArray(recebido) ? recebido : {};
  return { ...a, ...r };
}

/** Chaves de IA: cada provedor fica com a versão mais nova (salva ou removida) das duas cópias; nada some por gravação atrasada. */
export function juntarChavesIA(a: any, b: any): any {
  if (!a && !b) return a;
  const x = a && typeof a === "object" ? a : {};
  const y = b && typeof b === "object" ? b : {};
  const quando = (r: any) => String(r?.salvaEm || r?.removidaEm || "");
  const out: any = { ...y, ...x };
  for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) {
    if (k === "preferido") continue;
    const ra = x[k], rb = y[k];
    if (ra && rb) out[k] = quando(rb) > quando(ra) ? rb : ra;
  }
  if (x.preferido === undefined && y.preferido !== undefined) out.preferido = y.preferido;
  return out;
}

/** Campos guardados inteiros no topo que não podem ser sobrescritos por uma cópia atrasada. */
function protegerSegredos(resultado: Record<string, any>, nossa: Record<string, any>, nuvem: Record<string, any>) {
  if (nossa.iaChaves || nuvem.iaChaves) resultado.iaChaves = juntarChavesIA(nossa.iaChaves, nuvem.iaChaves);
  // Configuração do e-mail (redefinição de senha): vale a mais nova das duas cópias (salva ou removida).
  if (nossa.emailConfig || nuvem.emailConfig) {
    const quando = (c: any) => String(c?.atualizadoEm || "");
    resultado.emailConfig = quando(nuvem.emailConfig) > quando(nossa.emailConfig) ? nuvem.emailConfig : (nossa.emailConfig || nuvem.emailConfig);
  }
  // O segredo que cifra as chaves é um só: vale o que já estava gravado na nuvem.
  if (nuvem.segredoChaves) resultado.segredoChaves = nuvem.segredoChaves;
  if (nuvem.segredoSessao) resultado.segredoSessao = nuvem.segredoSessao;
}

/**
 * Duas instâncias do servidor gravaram ao mesmo tempo: junta a versão da nuvem com a nossa.
 * `baseLida` é a versão da nuvem (lastUpdated) que esta instância tinha lido antes de alterar.
 */
export function juntarVersoes(nossa: Record<string, any>, nuvem: Record<string, any>, baseLida: string | undefined): Record<string, any> {
  const baseTs = ts(baseLida);
  const resultado: Record<string, any> = { ...nuvem, ...nossa };
  // Registro de exclusões: vale o das duas versões.
  const removidos: Record<string, string> = { ...(nuvem.removidos || {}) };
  for (const [k, v] of Object.entries(nossa.removidos || {})) if (!removidos[k] || String(v) > removidos[k]) removidos[k] = String(v);
  resultado.removidos = removidos;
  for (const secao of SECOES_LISTA) {
    const n = nossa[secao];
    const c = nuvem[secao];
    if (!ehListaComId(n) || !ehListaComId(c)) continue;
    const daNuvem = new Map(c.map((i) => [chave(i), i]));
    const nossos = new Map(n.map((i) => [chave(i), i]));
    const lista: any[] = [];
    for (const [id, item] of daNuvem) {
      const meu = nossos.get(id);
      if (meu) lista.push(ts(item._srvAt) > ts(meu._srvAt) ? item : meu);
      else if (ts(item._srvAt) > baseTs) lista.push(item); // outra instância lançou
      // senão: nós apagamos
    }
    for (const [id, item] of nossos) {
      if (daNuvem.has(id)) continue;
      if (ts(item._srvAt) > baseTs) lista.push(item); // nós lançamos
      // senão: a outra instância apagou
    }
    resultado[secao] = lista.filter((i) => { const r = removidos[`${secao}:${chave(i)}`]; return !r || ts(i._srvAt) > ts(r); });
  }
  for (const secao of SECOES_MAPA) {
    if (nuvem[secao] && nossa[secao]) resultado[secao] = aplicarGravacaoMapa(nuvem[secao], nossa[secao]);
  }
  if (Array.isArray(nuvem.auditLogs) && Array.isArray(nossa.auditLogs)) {
    const vistos = new Set<string>();
    resultado.auditLogs = [...nossa.auditLogs, ...nuvem.auditLogs]
      .filter((l: any) => { const k = String(l?.id ?? JSON.stringify(l)); if (vistos.has(k)) return false; vistos.add(k); return true; })
      .sort((a: any, b: any) => ts(b?.timestamp) - ts(a?.timestamp))
      .slice(0, 2000);
  }
  protegerSegredos(resultado, nossa, nuvem);
  resultado.lastUpdated = [nossa.lastUpdated, nuvem.lastUpdated].sort().pop();
  return resultado;
}

/**
 * Recuperação: itens que existem numa cópia (navegador ou Firebase) e não existem no servidor.
 * Não decide sozinho: a tela mostra a lista e a pessoa confirma.
 */
export function itensQueFaltam(servidor: Record<string, any>, copia: Record<string, any> | null | undefined, secoes: readonly string[]): Record<string, any[]> {
  const faltam: Record<string, any[]> = {};
  if (!copia) return faltam;
  for (const secao of secoes) {
    const s = servidor[secao];
    const c = copia[secao];
    if (!ehListaComId(c) || !c.length) continue;
    const ids = new Set((Array.isArray(s) ? s : []).filter(temId).map(chave));
    const lista = c.filter((i) => !ids.has(chave(i)));
    if (lista.length) faltam[secao] = lista;
  }
  return faltam;
}

/**
 * Junta duas versões completas sem perder nada (usado quando a nuvem volta depois de ficar fora):
 * listas viram a união por id (vale a alteração mais recente), mapas são somados, exclusões registradas
 * nas duas valem. `a` é a versão que estava em uso (tem prioridade em empate).
 */
export function unirVersoes(a: Record<string, any>, b: Record<string, any>): Record<string, any> {
  const resultado: Record<string, any> = { ...b, ...a };
  const removidos: Record<string, string> = { ...(b.removidos || {}) };
  for (const [k, v] of Object.entries(a.removidos || {})) if (!removidos[k] || String(v) > removidos[k]) removidos[k] = String(v);
  resultado.removidos = removidos;
  for (const secao of SECOES_LISTA) {
    const la = a[secao];
    const lb = b[secao];
    if (!ehListaComId(la) || !ehListaComId(lb)) { if (!ehListaComId(la) && ehListaComId(lb)) resultado[secao] = lb; continue; }
    const porId = new Map<string, any>();
    for (const item of lb) porId.set(chave(item), item);
    for (const item of la) {
      const outro = porId.get(chave(item));
      porId.set(chave(item), !outro || ts(item._srvAt) >= ts(outro._srvAt) ? item : outro);
    }
    resultado[secao] = [...porId.values()].filter((i) => { const r = removidos[`${secao}:${chave(i)}`]; return !r || ts(i._srvAt) > ts(r); });
  }
  for (const secao of SECOES_MAPA) {
    if (b[secao] || a[secao]) resultado[secao] = aplicarGravacaoMapa(b[secao], a[secao]);
  }
  if (Array.isArray(a.auditLogs) || Array.isArray(b.auditLogs)) {
    const vistos = new Set<string>();
    resultado.auditLogs = [...(a.auditLogs || []), ...(b.auditLogs || [])]
      .filter((l: any) => { const k = String(l?.id ?? JSON.stringify(l)); if (vistos.has(k)) return false; vistos.add(k); return true; })
      .sort((x: any, y: any) => ts(y?.timestamp) - ts(x?.timestamp))
      .slice(0, 2000);
  }
  protegerSegredos(resultado, a, b);
  resultado.lastUpdated = [a.lastUpdated, b.lastUpdated].filter(Boolean).sort().pop();
  return resultado;
}
