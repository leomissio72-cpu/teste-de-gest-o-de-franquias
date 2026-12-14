import type { BillItem, ManualEntry } from "../types";
import { classifyExpense } from "./calculations";
import { rotuloConta } from "./contas";
import type { ContaReceber } from "./contasReceber";
import type { Solicitacao } from "./solicitacoes";
import { resumoCaixa, type VendaDiaria } from "./vendas";

/**
 * Agente de perguntas e respostas. Funciona sem chave de IA (modo do próprio sistema): entende
 * perguntas comuns em português, calcula com os dados que a pessoa enxerga e responde. Com a IA
 * ligada, o mesmo resumo de dados vai para a IA, que responde qualquer pergunta.
 */
export interface DadosAgente {
  hoje: string; // AAAA-MM-DD
  escopo: string;
  unidades: Array<{ id: string; nome: string }>;
  lancamentos: ManualEntry[];
  contas: BillItem[];
  receber: ContaReceber[];
  vendas: VendaDiaria[];
  solicitacoes: Solicitacao[];
  notasPendentes: number;
}
export interface Acao { rotulo: string; tela: string }
export interface RespostaAgente { texto: string; acoes: Acao[]; entendeu: boolean }

const brl = (v: number) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const pct = (v: number) => `${(Math.round(v * 10) / 10).toLocaleString("pt-BR")}%`;
const br = (d: string) => String(d || "").slice(0, 10).split("-").reverse().join("/");
const sem = (t: string) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const r2 = (v: number) => Math.round(v * 100) / 100;
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const MESES = ["janeiro", "fevereiro", "marco", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

/** Período citado na pergunta (padrão: este mês). */
export function periodoDaPergunta(q: string, hoje: string): { inicio: string; fim: string; nome: string } {
  const t = sem(q);
  const d = new Date(`${hoje}T12:00:00`);
  const a = d.getFullYear(), m = d.getMonth();
  if (/\bhoje\b/.test(t)) return { inicio: hoje, fim: hoje, nome: "hoje" };
  if (/\bontem\b/.test(t)) { const o = new Date(d); o.setDate(o.getDate() - 1); return { inicio: iso(o), fim: iso(o), nome: "ontem" }; }
  if (/semana passada/.test(t)) { const f = new Date(d); f.setDate(f.getDate() - f.getDay() - 1); const i = new Date(f); i.setDate(i.getDate() - 6); return { inicio: iso(i), fim: iso(f), nome: "na semana passada" }; }
  if (/(esta|essa|nesta|nessa) semana|\bsemana\b/.test(t)) { const i = new Date(d); i.setDate(i.getDate() - i.getDay()); return { inicio: iso(i), fim: hoje, nome: "nesta semana" }; }
  if (/mes passado|ultimo mes/.test(t)) return { inicio: iso(new Date(a, m - 1, 1)), fim: iso(new Date(a, m, 0)), nome: `em ${MESES[(m + 11) % 12]}` };
  if (/ultimos? 3 meses|trimestre/.test(t)) return { inicio: iso(new Date(a, m - 3, 1)), fim: hoje, nome: "nos últimos 3 meses" };
  if (/(este|esse|neste|nesse) ano|\bano\b/.test(t)) return { inicio: `${a}-01-01`, fim: hoje, nome: `em ${a}` };
  const mi = MESES.findIndex((n) => t.includes(n));
  if (mi >= 0) { const ano = mi > m ? a - 1 : a; return { inicio: iso(new Date(ano, mi, 1)), fim: iso(new Date(ano, mi + 1, 0)), nome: `em ${MESES[mi].replace("marco", "março")}/${ano}` }; }
  return { inicio: iso(new Date(a, m, 1)), fim: hoje, nome: "neste mês" };
}

/** Como fazer: respostas prontas sobre o uso do sistema. */
const FAQ: Array<{ chaves: RegExp; texto: string; acoes: Acao[] }> = [
  { chaves: /(lanc|agend|cadastr|cri).*(conta|boleto)|conta a pagar|pagar.*boleto|boleto/, texto: "Para lançar uma conta a pagar: Financeiro → Contas a Pagar → escolha a unidade, anexe o boleto em PDF (o sistema lê favorecido, valor e vencimento) ou preencha Favorecido, Descrição, Valor e Vencimento → Agendar conta. Para dar baixa, clique no status da conta e informe a data do pagamento.", acoes: [{ rotulo: "Abrir Contas a Pagar", tela: "rp" }] },
  { chaves: /receber|cliente.*deve|convenio|evento/, texto: "Contas a receber ficam em Financeiro → Contas a Receber: informe de quem, valor e quando. Ao receber, clique em Receber (vira entrada no caixa e no DRE). Se o dinheiro cair no extrato, a Conciliação dá a baixa sozinha.", acoes: [{ rotulo: "Abrir Contas a Receber", tela: "contas_receber" }] },
  { chaves: /concili|extrato|ofx|banco/, texto: "Conciliação: Financeiro → Conciliação Bancária → Selecionar base (OFX, Excel, CSV, PDF ou Word do banco). O sistema casa as linhas com as contas a pagar/receber (selo \"conciliado automaticamente\"), você revisa e aprova. Dá para editar, excluir, desfazer e remover duplicados.", acoes: [{ rotulo: "Abrir Conciliação", tela: "conciliation" }] },
  { chaves: /fechamento|fechar.*caixa|sangria|troco|quebra/, texto: "Fechamento de caixa: Financeiro → Fechamento de Caixa → unidade e dia (já vem hoje) → vendas por forma de pagamento → troco de abertura, pagamentos feitos com o dinheiro do caixa, sangria, dinheiro contado e troco para amanhã. O assistente confere a digitação e aponta quebra de caixa. Sangria é dinheiro retirado para depósito (não é despesa); pagamento do caixa vira despesa paga em dinheiro.", acoes: [{ rotulo: "Abrir Fechamento de Caixa", tela: "vendas_dia" }] },
  { chaves: /aprov|quem aprova|analista|reembolso|freelancer|diaria/, texto: "Fluxo de pagamentos: alguém pede (Freelancers ou Reembolsos) → quem tem nível Administrador Geral ou Administrador de Marca aprova em Aprovações e Pagamentos → vira conta a pagar → o analista fiscal (Equipe matriz) registra o pagamento com o comprovante. Para cadastrar quem aprova ou paga: Configurações & Gestão → Acessos e Logins → Novo acesso, escolhendo o nível.", acoes: [{ rotulo: "Abrir Aprovações", tela: "aprovacoes" }, { rotulo: "Abrir Acessos e Logins", tela: "users" }] },
  { chaves: /acesso|usuario|login|senha|permiss/, texto: "Acessos: Configurações & Gestão → Acessos e Logins → Novo acesso (nome, e-mail, login, senha, unidade e nível). Níveis: Administrador Geral (tudo), Equipe matriz (toda a rede), Administrador de Marca (uma marca), Franqueado (uma loja) e Operador (só consulta e digita). Esqueceu a senha? Na tela de entrada, \"Esqueci minha senha\" manda um link por e-mail.", acoes: [{ rotulo: "Abrir Acessos e Logins", tela: "users" }] },
  { chaves: /certificado|pfx|nota.*fiscal|nf-?e|sefaz|receita/, texto: "Notas fiscais: Financeiro → Notas Fiscais. Envie o certificado A1 (.pfx) de cada unidade com a senha; o sistema busca na Receita as notas contra o CNPJ da loja. Também dá para importar o XML. Valide a nota (de acordo / recusada) e ela vira conta a pagar.", acoes: [{ rotulo: "Abrir Notas Fiscais", tela: "notas_fiscais" }] },
  { chaves: /relatorio|exportar|pdf|excel|word|imprimir/, texto: "Relatórios: Financeiro → Central de Relatórios. Escolha o relatório (DRE, fluxo, despesas por categoria, contas a pagar/pagas/receber, lançamentos, caixa, pessoas, notas), a unidade e o período, e baixe em PDF, Word, Excel ou CSV (com marca d'água, se quiser).", acoes: [{ rotulo: "Abrir Central de Relatórios", tela: "relatorios" }] },
  { chaves: /taxa|maquininha|cartao|adquirente|cielo|stone/, texto: "Taxas: Financeiro → Taxas e Recebimentos. Cadastre a taxa e o prazo de cada forma (crédito, débito, PIX, vale). Para conferir se a adquirente cobrou a mais, abra o extrato dela (Excel/CSV) no quadro \"Taxa cobrada × taxa contratada\".", acoes: [{ rotulo: "Abrir Taxas e Recebimentos", tela: "fees" }] },
  { chaves: /notifica|celular|avis/, texto: "Notificações: Configurações & Gestão → Notificações → Ativar notificações (em cada aparelho). Você recebe contas vencendo (8h), pedidos para aprovar, quebra de caixa. No iPhone, primeiro adicione o sistema à Tela de Início.", acoes: [{ rotulo: "Abrir Notificações", tela: "notificacoes" }] },
  { chaves: /\bia\b|inteligencia|chave|mistral|cohere/, texto: "A IA completa liga em Configurações & Gestão → Inteligência Artificial: o Administrador Geral cola a chave da Mistral, Cohere ou Anthropic e clica em Testar e salvar. Sem a chave, eu já respondo as perguntas mais comuns com os dados do sistema.", acoes: [{ rotulo: "Abrir Inteligência Artificial", tela: "ia_config" }] },
  { chaves: /unidade|loja nova|clonar|franquia nova/, texto: "Unidades: cadastre em Configurações (Modelos & Marcas / Unidades). Para uma loja nova igual a outra, use Rede e Unidades → Clonar loja modelo (copia DRE, parâmetros, vale-transporte e contas fixas).", acoes: [{ rotulo: "Abrir Rede e Unidades", tela: "network" }] },
  { chaves: /primeiros passos|configurar|comecar|onboarding/, texto: "O roteiro de configuração está em Principal → Primeiros Passos: ele confere sozinho o que já foi feito e leva direto para cada passo.", acoes: [{ rotulo: "Abrir Primeiros Passos", tela: "primeiros_passos" }] },
  { chaves: /historico|quem alterou|quem apagou|quem excluiu/, texto: "Histórico de Alterações (menu Operacional) mostra quem criou, alterou ou excluiu cada lançamento ou conta, quando, e o que era antes e depois. Dentro de cada conta há o botão Histórico.", acoes: [{ rotulo: "Abrir Histórico", tela: "historico" }] },
];

const CONCEITOS: Array<{ chaves: RegExp; texto: string }> = [
  { chaves: /(o que|oq|oque) (e|eh|seria|significa|quer dizer)( o| a)? cmv|(significado|explica|explique|me explica|defin)\w*.*cmv|^cmv\??$/, texto: "CMV é o Custo da Mercadoria Vendida: tudo o que vira produto (alimentos, bebidas, embalagens, insumos). Em restaurante costuma ficar entre 28% e 35% do faturamento." },
  { chaves: /(o que|oq|oque) (e|eh|seria|significa|quer dizer)( o| a)? cmo|(significado|explica|explique|me explica|defin)\w*.*cmo|^cmo\??$/, texto: "CMO é o Custo de Mão de Obra: salários, encargos, freelancers, diárias, vale-transporte. Em restaurante costuma ficar entre 20% e 30% do faturamento." },
  { chaves: /(o que|oq|oque) (e|eh|seria|significa|quer dizer)( o| a)? dre|(significado|explica|explique|defin)\w*.*\bdre\b/, texto: "DRE é o Demonstrativo de Resultado: receita − CMV − CMO − impostos − despesas = resultado (lucro ou prejuízo) do período." },
  { chaves: /(o que|oq|oque) (e|eh|seria|significa|quer dizer)( o| a)? sangria|(significado|explica|explique|defin)\w*.*sangria/, texto: "Sangria é o dinheiro retirado do caixa durante o dia para depósito ou cofre. Não é despesa: só diminui o dinheiro que deveria estar na gaveta." },
  { chaves: /(o que|oq|oque) (e|eh|seria|significa|quer dizer)( o| a)? quebra|(significado|explica|explique|defin)\w*.*quebra/, texto: "Quebra de caixa é a diferença entre o dinheiro que deveria estar na gaveta (troco + vendas em dinheiro − pagamentos − sangria) e o que foi contado." },
];

/** Glossário: perguntas "o que é…", "o que seria…", "me explica…". */
const GLOSSARIO: Array<{ termo: RegExp; texto: string; tela?: Acao }> = [
  { termo: /fluxo de caixa/, texto: "Fluxo de caixa é o controle do dinheiro que entra e sai, dia a dia: o realizado (o que já entrou e saiu) e o previsto (contas a pagar e a receber dos próximos dias). Serve para saber se vai faltar dinheiro antes de faltar. No sistema: Resultados → Fluxo de Caixa (5 a 90 dias).", tela: { rotulo: "Abrir Fluxo de Caixa", tela: "fluxo_caixa" } },
  { termo: /faturamento|receita bruta/, texto: "Faturamento é tudo o que a loja vendeu no período (antes de tirar custos e despesas). No sistema, vem das entradas lançadas e do extrato conciliado.", tela: { rotulo: "Abrir Analítico", tela: "dashboard" } },
  { termo: /margem/, texto: "Margem é quanto sobra de cada R$ 100 vendidos: resultado ÷ faturamento. Ex.: margem de 12% = sobram R$ 12 a cada R$ 100. Em restaurante, uma margem saudável fica por volta de 8% a 15%." },
  { termo: /lucro|resultado/, texto: "Lucro (resultado) é o que sobra do faturamento depois de pagar CMV, CMO, impostos e as demais despesas. É a última linha do DRE.", tela: { rotulo: "Abrir DRE", tela: "dre" } },
  { termo: /ticket medio/, texto: "Ticket médio é o valor médio de cada venda: faturamento ÷ número de vendas (ou de clientes atendidos)." },
  { termo: /concilia/, texto: "Conciliação bancária é conferir o extrato do banco com o que foi lançado no sistema: cada entrada e saída do banco é casada com uma conta, venda ou despesa. Assim os números do sistema batem com o banco.", tela: { rotulo: "Abrir Conciliação", tela: "conciliation" } },
  { termo: /royalt/, texto: "Royalties são o valor que a unidade paga à franqueadora pelo uso da marca, normalmente um % do faturamento ou um valor fixo por mês." },
  { termo: /ponto de equilibrio/, texto: "Ponto de equilíbrio é o faturamento mínimo para não ter prejuízo: o quanto precisa vender para pagar todos os custos e despesas do mês." },
  { termo: /capital de giro/, texto: "Capital de giro é o dinheiro que a empresa precisa ter para funcionar entre pagar fornecedores e receber das vendas (cartões, por exemplo, caem dias depois)." },
  { termo: /contas? a pagar/, texto: "Contas a pagar são os compromissos com vencimento: fornecedores, aluguel, energia, boletos. No sistema ficam em Financeiro → Contas a Pagar, com farol de vencimento.", tela: { rotulo: "Abrir Contas a Pagar", tela: "rp" } },
  { termo: /contas? a receber/, texto: "Contas a receber são valores que outras pessoas ou empresas devem à loja (eventos, convênios, repasses). No sistema: Financeiro → Contas a Receber.", tela: { rotulo: "Abrir Contas a Receber", tela: "contas_receber" } },
  { termo: /intercompany|entre empresas/, texto: "Transferência entre empresas (intercompany) é dinheiro que passa de uma empresa sua para outra. Não é receita nem despesa, então fica fora do DRE." },
  { termo: /despesa operacional/, texto: "Despesas operacionais são os gastos para a loja funcionar que não são CMV nem CMO: aluguel, energia, internet, contabilidade, manutenção, marketing." },
];
const PERGUNTA_DEFINICAO = /(o que|oq|oque|que) (e|eh|é|seria|significa|quer dizer)|significado|me explica|explique|explica o|defin|para que serve/;

function somar(xs: Array<{ value?: number; valor?: number }>) { return r2(xs.reduce((t, x) => t + Math.abs(Number(x.value ?? x.valor) || 0), 0)); }

/** Responde sem IA, com os dados do sistema. */
export function responderLocal(pergunta: string, d: DadosAgente, compacto = false): RespostaAgente {
  const t = sem(pergunta).trim();
  if (!t) return { texto: "Escreva sua pergunta.", acoes: [], entendeu: false };
  if (/^(oi+|ola|olá|bom dia|boa tarde|boa noite|e ai|opa|hey|hello|tudo bem)\b/.test(t) && t.split(" ").length <= 4) {
    return { texto: "Olá! Sou o assistente do sistema. Posso te dizer quanto as lojas venderam, gastaram e lucraram, como está o CMV e o CMO, quais contas vencem, se tem pedido para aprovar, como está o caixa, e explicar como fazer qualquer coisa no sistema. O que você quer saber?", acoes: [], entendeu: true };
  }
  if (PERGUNTA_DEFINICAO.test(t)) {
    const g = GLOSSARIO.find((x) => x.termo.test(t));
    if (g && !/cmv|cmo/.test(t)) return { texto: g.texto, acoes: g.tela ? [g.tela] : [], entendeu: true };
  }
  const conceito = CONCEITOS.find((c) => c.chaves.test(t));
  // Conceito puro (sangria, quebra, DRE): só explica. CMV/CMO: explica e mostra os números do período.
  if (conceito && !/cmv|cmo/.test(t)) return { texto: conceito.texto, acoes: [], entendeu: true };

  // Unidade citada na pergunta.
  const unidade = d.unidades.find((u) => u.nome.length >= 3 && t.includes(sem(u.nome)));
  const naUnidade = (tid?: string) => !unidade || tid === unidade.id;
  const onde = unidade ? ` em ${unidade.nome}` : d.unidades.length > 1 ? ` (${d.escopo})` : "";
  let per = periodoDaPergunta(t, d.hoje);
  // Sem período na pergunta e o mês atual ainda vazio: usa o último mês com lançamentos.
  const explicito = per.nome !== "neste mês" || /(este|esse|neste|nesse) mes/.test(t);
  if (!explicito) {
    const temNoMes = d.lancamentos.some((x) => x.type === "entrada" && !x.isIntercompany && naUnidade(x.tenant) && String(x.date) >= per.inicio && String(x.date) <= per.fim);
    if (!temNoMes) {
      const ultimo = d.lancamentos.filter((x) => x.type === "entrada" && !x.isIntercompany && naUnidade(x.tenant) && String(x.date) <= d.hoje).map((x) => String(x.date).slice(0, 7)).sort().pop();
      if (ultimo) {
        const [a, m] = ultimo.split("-").map(Number);
        per = { inicio: `${ultimo}-01`, fim: iso(new Date(a, m, 0)), nome: `em ${MESES[m - 1].replace("marco", "março")}/${a} (último mês com lançamentos; este mês ainda está vazio)` };
      }
    }
  }
  const noPer = (x?: string) => { const s = String(x || "").slice(0, 10); return s >= per.inicio && s <= per.fim; };
  const lanc = d.lancamentos.filter((e) => !e.isIntercompany && !e.excludedFromDre && naUnidade(e.tenant) && noPer(e.date));
  const entradas = lanc.filter((e) => e.type === "entrada");
  const saidas = lanc.filter((e) => e.type !== "entrada");
  const fat = somar(entradas), desp = somar(saidas);
  // Período sem movimento: diz qual foi o último mês com entradas (para não parecer que "zerou").
  const dica = () => {
    if (fat > 0) return "";
    const meses = new Map<string, number>();
    for (const x of d.lancamentos) if (x.type === "entrada" && !x.isIntercompany && naUnidade(x.tenant) && String(x.date) <= d.hoje) meses.set(String(x.date).slice(0, 7), (meses.get(String(x.date).slice(0, 7)) || 0) + Math.abs(Number(x.value) || 0));
    const ultimo = [...meses.keys()].sort().pop();
    if (!ultimo) return " Ainda não há entradas lançadas.";
    const [a, m] = ultimo.split("-");
    return ` Ainda não há entradas lançadas ${per.nome}. O último mês com movimento foi ${MESES[Number(m) - 1].replace("marco", "março")}/${a}, com ${brl(meses.get(ultimo)!)} de entradas — pergunte, por exemplo, "lucro de ${MESES[Number(m) - 1].replace("marco", "março")}".`;
  };
  const perguntaComo = /^(como|onde|o que (eu )?faco|qual (o )?caminho|preciso (cadastrar|lancar)|ensina)/.test(t) || /\bcomo\b.*(faco|lanco|cadastro|vejo|ligo|ativo|dou baixa|importo|envio)/.test(t);

  if (perguntaComo) {
    const f = FAQ.find((x) => x.chaves.test(t));
    if (f) return { texto: f.texto, acoes: f.acoes, entendeu: true };
  }

  if (/(ranking|melhor|pior|mais vend|menos vend|compar).*(unidade|loja)|(unidade|loja).*(melhor|pior|mais|menos)/.test(t)) {
    const por = d.unidades.map((u) => ({ nome: u.nome, fat: somar(d.lancamentos.filter((e) => e.tenant === u.id && e.type === "entrada" && !e.isIntercompany && noPer(e.date))) })).sort((a, b) => b.fat - a.fat);
    if (!por.length || por.every((p) => p.fat === 0)) return { texto: `Nenhuma unidade tem entradas lançadas ${per.nome}.${dica().replace(/^ Ainda não há entradas lançadas[^.]*\./, "")}`, acoes: [{ rotulo: "Abrir Analítico", tela: "dashboard" }], entendeu: true };
    return { texto: `Faturamento por unidade ${per.nome}:\n${por.slice(0, 8).map((p, i) => `${i + 1}. ${p.nome}: ${brl(p.fat)}`).join("\n")}`, acoes: [{ rotulo: "Abrir Analítico", tela: "dashboard" }], entendeu: true };
  }
  if (/cmv|cmo|folha|mao de obra|custo/.test(t)) {
    const g = (k: string) => somar(saidas.filter((e) => classifyExpense({ catId: e.catId, catName: e.catName, desc: e.desc, dreGrupo: e.dreGrupo }) === k));
    const cmv = g("cmv"), cmo = g("cmo");
    const alerta = fat > 0 && (cmv > fat || cmo > fat) ? " ⚠ O custo passou do faturamento: provavelmente faltam vendas lançadas no período (as entradas vêm do extrato conciliado e dos lançamentos) ou há compras de outro mês lançadas neste. Confira a Conciliação." : "";
    const intro = conceito ? `${conceito.texto}\n\n` : "";
    return { texto: `${intro}${per.nome[0].toUpperCase()}${per.nome.slice(1)}${onde}: CMV ${brl(cmv)}${fat ? ` (${pct((cmv / fat) * 100)} do faturamento)` : ""} e CMO ${brl(cmo)}${fat ? ` (${pct((cmo / fat) * 100)})` : ""}. Faturamento: ${brl(fat)}. Referência de restaurante: CMV 28–35%, CMO 20–30%.${alerta}${dica()}`, acoes: [{ rotulo: "Ver comparação com o segmento", tela: "dashboard" }], entendeu: true };
  }
  if (/lucro|resultado|sobrou|prejuizo|margem/.test(t)) {
    const res = r2(fat - desp);
    return { texto: `Resultado ${per.nome}${onde}: entradas ${brl(fat)} − saídas ${brl(desp)} = ${brl(res)}${fat ? ` (margem ${pct((res / fat) * 100)})` : ""}. Pelo realizado (lançamentos e extrato conciliado).${dica()}`, acoes: [{ rotulo: "Abrir DRE", tela: "dre" }], entendeu: true };
  }
  if (/vend|fatur|receita|entrou|entrada/.test(t) && !/conta.*receber/.test(t)) {
    const caixa = d.vendas.filter((v) => naUnidade(v.tenantId) && noPer(v.data));
    const extra = caixa.length ? ` No Fechamento de Caixa foram digitados ${caixa.length} dia(s), somando ${brl(caixa.reduce((s, v) => s + (Number(v.total) || 0), 0))} em vendas.` : "";
    return { texto: `Entradas ${per.nome}${onde}: ${brl(fat)} em ${entradas.length} lançamento(s).${extra}${dica()}`, acoes: [{ rotulo: "Abrir Analítico", tela: "dashboard" }], entendeu: true };
  }
  if (/despes|gast|saiu|saida|paguei|pagamos/.test(t) && !/conta.*pagar|vencend|vencid/.test(t)) {
    const cats = new Map<string, number>();
    for (const e of saidas) cats.set(e.catName || "Sem categoria", r2((cats.get(e.catName || "Sem categoria") || 0) + Math.abs(Number(e.value) || 0)));
    const top = [...cats.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
    return { texto: `Saídas ${per.nome}${onde}: ${brl(desp)} em ${saidas.length} lançamento(s).${top.length ? `\nMaiores categorias:\n${top.map(([c, v]) => `• ${c}: ${brl(v)}`).join("\n")}` : ""}`, acoes: [{ rotulo: "Relatório de Despesas", tela: "relatorio_despesas" }], entendeu: true };
  }
  if (/conta.*receber|a receber|receber|atrasad.*cliente|me deve|devendo/.test(t)) {
    const ab = d.receber.filter((c) => c.status === "aberta" && naUnidade(c.tenantId));
    const atr = ab.filter((c) => c.vencimento < d.hoje);
    if (!ab.length) return { texto: `Nenhuma conta a receber em aberto${onde}.`, acoes: [{ rotulo: "Abrir Contas a Receber", tela: "contas_receber" }], entendeu: true };
    return { texto: `Contas a receber em aberto${onde}: ${ab.length} (${brl(somar(ab))}).${atr.length ? ` Atrasadas: ${atr.length} (${brl(somar(atr))}).` : ""}\n${ab.sort((a, b) => a.vencimento.localeCompare(b.vencimento)).slice(0, 5).map((c) => `• ${br(c.vencimento)} — ${c.cliente}: ${brl(c.valor)}`).join("\n")}`, acoes: [{ rotulo: "Abrir Contas a Receber", tela: "contas_receber" }], entendeu: true };
  }
  if (/conta|boleto|venc|pagar|fornecedor/.test(t)) {
    const ab = d.contas.filter((b) => b.status !== "paid" && naUnidade(b.tenantId));
    const vencidas = ab.filter((b) => String(b.vencimento).slice(0, 10) < d.hoje);
    const hojeV = ab.filter((b) => String(b.vencimento).slice(0, 10) === d.hoje);
    const lim = iso(new Date(new Date(`${d.hoje}T12:00:00`).getTime() + 7 * 86400000));
    const semana = ab.filter((b) => String(b.vencimento).slice(0, 10) > d.hoje && String(b.vencimento).slice(0, 10) <= lim);
    const lista = [...vencidas, ...hojeV, ...semana].sort((a, b) => String(a.vencimento).localeCompare(String(b.vencimento))).slice(0, 6);
    if (compacto) {
      const total = vencidas.length + hojeV.length + semana.length;
      const linhas = [
        `Contas a pagar${onde}`,
        `Vencidas · ${vencidas.length} · ${brl(somar(vencidas))}`,
        `Hoje · ${hojeV.length} · ${brl(somar(hojeV))}`,
        `Próximos 7 dias · ${semana.length} · ${brl(somar(semana))}`,
      ];
      if (lista.length) linhas.push("", "Primeiros vencimentos");
      for (const b of lista.slice(0, 3)) {
        const nome = String(b.favorecido || b.desc || "Sem descrição").replace(/\s+/g, " ").trim();
        linhas.push(`${br(String(b.vencimento))} · ${nome.length > 40 ? nome.slice(0, 39) + "…" : nome} · ${brl(Number(b.value))}`);
      }
      if (total > 3) linhas.push(`Mais ${total - 3} em Contas a Pagar.`);
      return { texto: linhas.join("\n"), acoes: [{ rotulo: "Abrir Contas a Pagar", tela: "rp" }], entendeu: true };
    }
    return { texto: `Contas a pagar${onde}: ${vencidas.length} vencida(s) em aberto (${brl(somar(vencidas))}), ${hojeV.length} vencendo hoje (${brl(somar(hojeV))}) e ${semana.length} nos próximos 7 dias (${brl(somar(semana))}).${lista.length ? `\n${lista.map((b) => `• ${br(String(b.vencimento))} — ${rotuloConta(b)}: ${brl(Number(b.value))}`).join("\n")}` : ""}`, acoes: [{ rotulo: "Abrir Contas a Pagar", tela: "rp" }], entendeu: true };
  }
  if (/aprov|pendente|pedido|reembolso|freelancer/.test(t)) {
    const ag = d.solicitacoes.filter((s) => s.status === "aguardando_aprovacao" && naUnidade(s.tenantId));
    const ap = d.solicitacoes.filter((s) => s.status === "aprovado" && naUnidade(s.tenantId));
    return { texto: `Pedidos${onde}: ${ag.length} aguardando aprovação (${brl(somar(ag))}) e ${ap.length} aprovado(s) aguardando pagamento (${brl(somar(ap))}).${ag.length ? `\n${ag.slice(0, 5).map((s) => `• ${s.solicitante}: ${s.descricao} — ${brl(s.valor)}`).join("\n")}` : ""}`, acoes: [{ rotulo: "Abrir Aprovações", tela: "aprovacoes" }], entendeu: true };
  }
  if (/caixa|quebra|sobra/.test(t)) {
    const dias = d.vendas.filter((v) => naUnidade(v.tenantId) && noPer(v.data) && v.caixa);
    const quebras = dias.map((v) => ({ v, dif: resumoCaixa(v.valores?.dinheiro || 0, v.caixa).diferenca })).filter((x) => x.dif != null && Math.abs(x.dif) >= 1);
    if (!dias.length) return { texto: `Nenhum fechamento de caixa ${per.nome}${onde}.`, acoes: [{ rotulo: "Abrir Fechamento de Caixa", tela: "vendas_dia" }], entendeu: true };
    return { texto: `Fechamentos de caixa ${per.nome}${onde}: ${dias.length} dia(s). ${quebras.length ? `Com diferença: ${quebras.length}\n${quebras.slice(0, 6).map((x) => `• ${br(x.v.data)} — ${d.unidades.find((u) => u.id === x.v.tenantId)?.nome || ""}: ${x.dif! < 0 ? "faltou" : "sobrou"} ${brl(Math.abs(x.dif!))}`).join("\n")}` : "Todos bateram (sem quebra)."}`, acoes: [{ rotulo: "Abrir Fechamento de Caixa", tela: "vendas_dia" }], entendeu: true };
  }
  if (/saldo|dinheiro em caixa|quanto tenho|fluxo/.test(t)) {
    const todos = d.lancamentos.filter((e) => !e.isIntercompany && naUnidade(e.tenant) && String(e.date).slice(0, 10) <= d.hoje);
    const saldo = r2(somar(todos.filter((e) => e.type === "entrada")) - somar(todos.filter((e) => e.type !== "entrada")));
    const ab = d.contas.filter((b) => b.status !== "paid" && naUnidade(b.tenantId));
    return { texto: `Saldo realizado até hoje${onde}: ${brl(saldo)} (todas as entradas − saídas lançadas). Contas a pagar em aberto: ${brl(somar(ab))}. Veja a previsão de 5 a 90 dias no Fluxo de Caixa.`, acoes: [{ rotulo: "Abrir Fluxo de Caixa", tela: "fluxo_caixa" }], entendeu: true };
  }
  if (/nota|nf/.test(t)) return { texto: `Há ${d.notasPendentes} nota(s) fiscal(is) pendente(s) de validação.`, acoes: [{ rotulo: "Abrir Notas Fiscais", tela: "notas_fiscais" }], entendeu: true };
  const f = FAQ.find((x) => x.chaves.test(t));
  if (f) return { texto: f.texto, acoes: f.acoes, entendeu: true };
  return {
    texto: "Ainda não entendi essa pergunta. Tente, por exemplo:\n• Quanto vendi este mês?\n• Quais contas vencem esta semana?\n• Qual foi o lucro do mês passado?\n• Como está o CMV?\n• Qual unidade vendeu mais?\n• Tem pedido para aprovar?\n• Como faço o fechamento de caixa?",
    acoes: [{ rotulo: "Abrir Manual de uso", tela: "instrucoes" }],
    entendeu: false,
  };
}

/** Resumo numérico do escopo para a IA completa (quando ligada). */
export function resumoParaIA(d: DadosAgente) {
  const mes = periodoDaPergunta("este mês", d.hoje);
  const passado = periodoDaPergunta("mês passado", d.hoje);
  const bloco = (p: { inicio: string; fim: string }) => {
    const l = d.lancamentos.filter((e) => !e.isIntercompany && !e.excludedFromDre && String(e.date) >= p.inicio && String(e.date) <= p.fim);
    const s = l.filter((e) => e.type !== "entrada");
    const g = (k: string) => somar(s.filter((e) => classifyExpense({ catId: e.catId, catName: e.catName, desc: e.desc, dreGrupo: e.dreGrupo }) === k));
    return { periodo: `${br(p.inicio)} a ${br(p.fim)}`, entradas: somar(l.filter((e) => e.type === "entrada")), saidas: somar(s), cmv: g("cmv"), cmo: g("cmo"), impostos: g("imposto"), porUnidade: d.unidades.map((u) => ({ unidade: u.nome, entradas: somar(l.filter((e) => e.tenant === u.id && e.type === "entrada")), saidas: somar(l.filter((e) => e.tenant === u.id && e.type !== "entrada")) })).filter((x) => x.entradas || x.saidas) };
  };
  const ab = d.contas.filter((b) => b.status !== "paid");
  return {
    hoje: d.hoje, escopo: d.escopo, unidades: d.unidades.map((u) => u.nome),
    esteMes: bloco(mes), mesPassado: bloco(passado),
    contasAPagar: { vencidas: ab.filter((b) => String(b.vencimento) < d.hoje).length, valorVencido: somar(ab.filter((b) => String(b.vencimento) < d.hoje)), proximas: ab.filter((b) => String(b.vencimento) >= d.hoje).sort((a, b) => String(a.vencimento).localeCompare(String(b.vencimento))).slice(0, 15).map((b) => ({ vencimento: b.vencimento, conta: rotuloConta(b), valor: b.value, unidade: d.unidades.find((u) => u.id === b.tenantId)?.nome })) },
    contasAReceber: d.receber.filter((c) => c.status === "aberta").slice(0, 15).map((c) => ({ vencimento: c.vencimento, cliente: c.cliente, valor: c.valor })),
    pedidosAguardando: d.solicitacoes.filter((s) => s.status === "aguardando_aprovacao").slice(0, 10).map((s) => ({ quem: s.solicitante, descricao: s.descricao, valor: s.valor })),
    fechamentosRecentes: d.vendas.slice().sort((a, b) => b.data.localeCompare(a.data)).slice(0, 10).map((v) => ({ dia: v.data, unidade: d.unidades.find((u) => u.id === v.tenantId)?.nome, total: v.total, diferencaCaixa: v.caixa ? resumoCaixa(v.valores?.dinheiro || 0, v.caixa).diferenca ?? null : null })),
    notasPendentes: d.notasPendentes,
    comoUsar: FAQ.map((f) => f.texto),
  };
}
