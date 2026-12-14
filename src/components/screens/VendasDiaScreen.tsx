import React, { useEffect, useMemo, useRef, useState } from "react";
import { LeituraFechamentoCard } from "./LeituraFechamentoCard";
import type { LeituraFechamento } from "../../utils/leituraFechamento";
import toast from "react-hot-toast";
import { AlertTriangle, Bot, CheckCircle2, CircleMinus, HandCoins, Landmark, Plus, Save, Store, Trash2, Wallet } from "lucide-react";
import type { Business, CloudState, FranchiseUnit, ManualEntry, PaymentMethod } from "../../types";
import { escopoAtual, noEscopo } from "../../utils/escopo";
import { CATEGORIAS_PAGAMENTO_CAIXA, MOTIVOS_NAO_ENTROU, MOTIVOS_RETIRADA, PLATAFORMAS_DELIVERY, centavosDelivery, conferirDiferencaPdv, validarTaxaServicoNaoPaga, type PlataformaDelivery, FORMAS_VENDA, conflitoFechamento, fechamentoAnterior, conferenciaPorDiaLancado, conferirCaixa, conferirDigitacao, estatisticasVendas, farolDoMes, FAROL_INFO, lerValor, naoEntrouDoDia, nomeMotivoFarol, resumoCaixa, somaVenda, totalRetiradas, valoresIlegiveis, type FechamentoCaixa, type FormaVenda, type VendaDiaria } from "../../utils/vendas";
import { analisarFechamentoIA, excluirFechamentoAPI, salvarVendaAPI } from "../../api";
import { AssistenteIA } from "../AssistenteIA";
import { FarolCaixaCard } from "../comum/FarolCaixaCard";
import { EstatisticasVendasCard } from "../comum/EstatisticasVendasCard";

interface Props {
  franchises: FranchiseUnit[];
  businesses: Business[];
  currentTenantId: string;
  currentBusinessId: string;
  vendas: VendaDiaria[];
  manualEntries: ManualEntry[];
  paymentMethods: PaymentMethod[];
  onState: (s: CloudState) => void;
}

const brl = (v: number) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const br = (d: string) => d.split("-").reverse().join("/");
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const hoje = () => iso(new Date());
const campo = "w-full rounded-lg border bg-white px-3 py-2 text-sm font-semibold text-[#152238] focus:border-[#3c63da] focus:outline-none";
const rot = "mb-1 block text-[10px] font-extrabold uppercase tracking-wide text-[#69778c]";
/** Entradas que vieram do extrato do banco (importação / conciliação). */
const doExtrato = (e: ManualEntry) => e.type === "entrada" && Boolean(e.sourceFile || e.pay === "Importação" || e.conciliationStatus);

export const VendasDiaScreen: React.FC<Props> = ({ franchises, businesses, currentTenantId, currentBusinessId, vendas, manualEntries, paymentMethods, onState }) => {
  const escopo = useMemo(() => escopoAtual(currentTenantId, currentBusinessId, franchises, (id) => businesses.find((b) => b.id === id)?.name), [currentTenantId, currentBusinessId, franchises, businesses]);
  const nome = (id: string) => franchises.find((f) => f.id === id)?.name || id;
  const [tenantId, setTenantId] = useState(escopo.unidade?.id || (escopo.unidades.length === 1 ? escopo.unidades[0].id : ""));
  // O fechamento é do dia de hoje (dá para trocar a data se for lançar um dia que ficou para trás).
  const [data, setData] = useState(hoje());
  const [turno, setTurno] = useState<VendaDiaria["turno"]>();
  const [valores, setValores] = useState<Record<string, string>>({});
  const [delivery, setDelivery] = useState<Partial<Record<PlataformaDelivery, string>>>({});
  const deliveryNumerico = Object.fromEntries(PLATAFORMAS_DELIVERY.map(p => [p, lerValor(delivery[p])]));
  const subtotalDelivery = centavosDelivery(deliveryNumerico);
  const [totalPdv, setTotalPdv] = useState("");
  const [valorTaxaServico, setValorTaxaServico] = useState("");
  const [justificativaTaxaServico, setJustificativaTaxaServico] = useState("");
  const limparTaxaServico = () => { setValorTaxaServico(""); setJustificativaTaxaServico(""); };
  const [observacao, setObservacao] = useState("");
  const [editId, setEditId] = useState<string | undefined>();
  const [salvando, setSalvando] = useState(false);
  const [dias, setDias] = useState(30);
  // Fechamento do caixa: só para negócios que não são self-service.
  type PagLinha = { id: string; descricao: string; categoria: string; valor: string };
  const [fundoInicial, setFundoInicial] = useState("");
  const [pagamentos, setPagamentos] = useState<PagLinha[]>([]);
  // Retiradas do caixa (sangria), cada uma com o motivo; e os valores que não entraram, com a justificativa.
  type RetLinha = { id: string; valor: string; motivo: string; descricao: string };
  type NaoEntrouLinha = { id: string; valor: string; motivo: string; descricao: string; daFalta: boolean };
  const [retiradas, setRetiradas] = useState<RetLinha[]>([]);
  const [naoEntrou, setNaoEntrou] = useState<NaoEntrouLinha[]>([]);
  const [contado, setContado] = useState("");
  const [fundoProximo, setFundoProximo] = useState("");
  const [ia, setIa] = useState<{ chave: string; resumo: string; alertas: Array<{ nivel: string; campo: string; mensagem: string }>; modelo?: string } | null>(null);
  const [iaDesligada, setIaDesligada] = useState(false);
  const [iaCarregando, setIaCarregando] = useState(false);
  const [iaAviso, setIaAviso] = useState("");
  const unidadeSel = franchises.find((f) => f.id === tenantId);
  const marcaSel = businesses.find((b) => b.id === unidadeSel?.businessId);
  const mostrarCaixa = Boolean(unidadeSel) && marcaSel?.segmento !== "self-service";
  // Troco de abertura: o que ficou no caixa no último dia lançado da loja.
  useEffect(() => {
    if (!tenantId || editId || fundoInicial) return;
    const anterior = fechamentoAnterior({ tenantId, data, turno }, vendas);
    if (anterior) setFundoInicial(String(anterior.caixa!.fundoProximoDia).replace(".", ","));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenantId, data, turno, editId]);

  // Preenche o formulário com o que a IA (ou a mensagem do dono) leu; nada é salvo até a pessoa conferir e salvar.
  const aplicarLeitura = (l: LeituraFechamento) => {
    const f = (n: number) => String(n.toFixed(2)).replace(".", ",");
    if (l.data && l.data !== data) {
      setData(l.data);
      setEditId(undefined);
      limparTaxaServico();
    }
    const importados = Object.fromEntries(Object.entries(l.valores).map(([k, n]) => [k, f(n || 0)]));
    if (l.valores.delivery != null) {
      const restante = Math.round(l.valores.delivery * 100) - subtotalDelivery;
      if (Number.isFinite(restante) && restante >= 0) importados.delivery = f(restante / 100);
      else {
        delete importados.delivery;
        toast.error("Confira o delivery do documento e os valores já digitados por plataforma.");
      }
    }
    setValores(v => ({ ...v, ...importados }));
    if (l.totalPdv != null) setTotalPdv(f(l.totalPdv));
    if (l.fundoInicial != null) setFundoInicial(f(l.fundoInicial));
    // A sangria lida vira uma retirada (o motivo a pessoa escolhe); com várias retiradas digitadas, só avisa.
    if (l.sangria != null) {
      const lida = l.sangria;
      if (retiradas.length > 1) {
        const soma = retiradas.reduce((t, r) => t + (lerValor(r.valor) || 0), 0);
        if (Math.abs(soma - lida) >= 0.01) toast.error(`O documento mostra sangria de ${brl(lida)} e as retiradas somam ${brl(soma)}: confira.`);
      } else if (retiradas.length === 1) setRetiradas([{ ...retiradas[0], valor: f(lida) }]);
      else if (lida > 0) setRetiradas([{ id: `r${Date.now()}`, valor: f(lida), motivo: "", descricao: "" }]);
    }
    if (l.observacao) setObservacao((o) => (o ? o : l.observacao!));
  };
  const numeros = useMemo(() => Object.fromEntries(FORMAS_VENDA.map((f) => [f.id, f.id === "delivery" ? (Math.round(lerValor(valores.delivery) * 100) + subtotalDelivery) / 100 : lerValor(valores[f.id] || "")])) as Record<FormaVenda, number>, [valores, subtotalDelivery]);
  const total = somaVenda(numeros);
  const pdvDigitado = totalPdv.trim() ? lerValor(totalPdv) : undefined;
  const textoTaxa = valorTaxaServico.trim();
  const formatoTaxaValido = !textoTaxa || /^(?:\d+(?:[,.]\d{1,2})?|\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?)$/.test(textoTaxa);
  const { taxa: taxaServicoNaoPaga, erro: erroTaxaServico } = validarTaxaServicoNaoPaga({
    valor: formatoTaxaValido ? lerValor(textoTaxa) : NaN,
    justificativa: justificativaTaxaServico.trim(),
  });
  const taxaConferida = taxaServicoNaoPaga?.valor ?? 0;
  // Texto que não é valor ("kk", "12,3,4"): erro no campo, e não "nenhum valor digitado".
  const ilegiveis = valoresIlegiveis([
    ...FORMAS_VENDA.map((f) => ({ nome: f.nome, texto: valores[f.id] || "", campo: f.id })),
    ...PLATAFORMAS_DELIVERY.map(p => ({ nome: p, texto: delivery[p] || "", campo: "delivery" as const })),
    { nome: "Total do PDV", texto: totalPdv, campo: "totalPdv" as const },
    ...(mostrarCaixa ? [
      { nome: "Troco de abertura", texto: fundoInicial }, { nome: "Dinheiro contado", texto: contado }, { nome: "Troco para amanhã", texto: fundoProximo },
      ...pagamentos.map((p, i) => ({ nome: `Pagamento ${i + 1}${p.descricao ? ` (${p.descricao})` : ""}`, texto: p.valor })),
      ...retiradas.map((r, i) => ({ nome: `Retirada ${i + 1}${r.motivo ? ` (${r.motivo})` : ""}`, texto: r.valor })),
      ...naoEntrou.map((x, i) => ({ nome: `Valor que não entrou ${i + 1}`, texto: x.valor })),
    ] : []),
  ]);
  const camposIlegiveis = new Set(ilegiveis.map((a) => a.campo).filter(Boolean));
  const retiradasNum = retiradas.map((r) => ({ id: r.id, valor: lerValor(r.valor) || 0, motivo: r.motivo, ...(r.descricao.trim() ? { descricao: r.descricao.trim() } : {}) }));
  const caixaNum: FechamentoCaixa | undefined = mostrarCaixa ? {
    fundoInicial: lerValor(fundoInicial) || 0,
    pagamentos: pagamentos.map((p) => ({ id: p.id, descricao: p.descricao, categoria: p.categoria, valor: lerValor(p.valor) || 0 })),
    sangria: totalRetiradas({ sangria: 0, retiradas: retiradasNum }),
    retiradas: retiradasNum,
    naoEntrou: naoEntrou.map((x) => ({ id: x.id, valor: lerValor(x.valor) || 0, motivo: x.motivo, ...(x.descricao.trim() ? { descricao: x.descricao.trim() } : {}), ...(x.daFalta ? { daFalta: true } : {}) })),
    ...(contado.trim() ? { dinheiroContado: lerValor(contado) } : {}),
    ...(fundoProximo.trim() ? { fundoProximoDia: lerValor(fundoProximo) } : {}),
  } : undefined;
  const resumo = resumoCaixa(numeros.dinheiro || 0, caixaNum);
  // O que não entrou no dia (justificativas + falta da gaveta); a parte "fora da gaveta" explica a diferença com o PDV.
  const ne = naoEntrouDoDia(numeros.dinheiro || 0, caixaNum);
  const conferenciaPdv = conferirDiferencaPdv(pdvDigitado, total, ne.foraDaGaveta, taxaConferida);
  const avisosBrutos = useMemo(() => (tenantId ? conferirDigitacao({ id: editId || "novo", tenantId, data, turno, valores: numeros, totalPdv: pdvDigitado, taxaServicoNaoPaga }, vendas, hoje(), ne.foraDaGaveta) : []), [tenantId, data, turno, numeros, pdvDigitado, vendas, editId, ne.foraDaGaveta, taxaConferida]);
  const avisos = [...ilegiveis.filter((a) => a.campo), ...avisosBrutos.filter((a) => !(a.campo && camposIlegiveis.has(a.campo) && /não é um valor/.test(a.msg)))];
  const avisosCaixa = useMemo(() => (tenantId && caixaNum ? conferirCaixa({ id: editId || "novo", tenantId, data, turno, valores: numeros, caixa: caixaNum }, vendas) : []), [tenantId, data, turno, numeros, JSON.stringify(caixaNum), vendas, editId]);
  const todosAvisos = [...avisos, ...ilegiveis.filter((a) => !a.campo), ...avisosCaixa];
  const chaveIa = JSON.stringify([tenantId, data, turno, numeros, totalPdv, caixaNum, taxaConferida]);
  const iaAtual = ia && ia.chave === chaveIa ? ia : null;
  const pedirIA = async (): Promise<typeof ia> => {
    if (!tenantId) return null;
    setIaCarregando(true); setIaAviso("");
    try {
      const r = await analisarFechamentoIA({ id: editId, tenantId, data, turno, valores: numeros, totalPdv: pdvDigitado, caixa: caixaNum, taxaServicoNaoPaga, ilegiveis: ilegiveis.map((a) => a.msg) });
      const novo = { chave: chaveIa, ...r };
      setIa(novo);
      return novo;
    } catch (e: any) { setIaAviso(e?.message || "A IA não respondeu agora."); if (e?.naoConfigurada) setIaDesligada(true); return null; }
    finally { setIaCarregando(false); }
  };
  // A IA confere sozinha uns segundos depois que a pessoa para de digitar.
  const pedirIARef = useRef(pedirIA);
  pedirIARef.current = pedirIA;
  useEffect(() => {
    if (!tenantId || total <= 0 || ilegiveis.length || iaDesligada || iaAtual) return;
    const t = window.setTimeout(() => { void pedirIARef.current(); }, 4000);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chaveIa, iaDesligada]);
  // Passo a passo do fechamento (o assistente diz o que falta).
  const passos = [
    { feito: Boolean(tenantId), texto: "Escolher a unidade" },
    { feito: data === hoje(), texto: data === hoje() ? "Dia: hoje" : `Dia: ${br(data)} (não é hoje — confira)` },
    { feito: total > 0 && !ilegiveis.some((a) => FORMAS_VENDA.some((f) => f.id === a.campo)), texto: "Digitar as vendas por forma de pagamento" },
    ...(mostrarCaixa ? [
      { feito: fundoInicial.trim() !== "", texto: "Informar o troco de abertura" },
      { feito: pagamentos.every((p) => p.descricao.trim() && lerValor(p.valor) > 0), texto: pagamentos.length ? "Descrever e dar valor a cada pagamento do caixa" : "Lançar pagamentos feitos com o dinheiro do caixa (se houve)" },
      { feito: retiradasNum.every((r) => !(r.valor > 0) || (r.motivo.trim() && (r.motivo !== "Outro" || r.descricao))), texto: retiradas.length ? "Dizer o motivo de cada retirada (sangria)" : "Lançar as retiradas do caixa com o motivo (se houve)" },
      { feito: contado.trim() !== "" && Number.isFinite(lerValor(contado)), texto: "Contar o dinheiro da gaveta" },
      { feito: ne.faltaSemJustificativa < 1 && naoEntrou.every((x) => !(lerValor(x.valor) > 0) || (x.motivo && (x.motivo !== "outro" || x.descricao.trim()))), texto: ne.faltaSemJustificativa >= 1 ? `Justificar a falta de ${brl(ne.faltaSemJustificativa)} no caixa` : "Justificar o que não entrou no caixa (se houve)" },
      { feito: fundoProximo.trim() !== "", texto: "Informar o troco que fica para amanhã" },
    ] : []),
  ];
  const proximo = passos.find((p) => !p.feito);
  const erros = todosAvisos.filter((a) => a.nivel === "erro");
  const avisoDe = (c: string) => avisos.find((a) => a.campo === c);
  // Farol do mês da loja, já contando o fechamento que está na tela (no lugar do salvo, se for edição).
  const mesDoForm = data.slice(0, 7);
  const chaveCaixa = JSON.stringify(caixaNum);
  const farolMes = useMemo(() => {
    if (!mostrarCaixa || !tenantId || !/^\d{4}-\d{2}$/.test(mesDoForm)) return null;
    const naTela: VendaDiaria = { id: editId || "novo", tenantId, data, turno, valores: numeros, total, caixa: caixaNum };
    return farolDoMes([...vendas.filter((v) => v.id !== editId), naTela], mesDoForm, [tenantId]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mostrarCaixa, tenantId, mesDoForm, editId, data, turno, numeros, total, chaveCaixa, vendas]);
  const motivoNoAssistente = (id: string) => nomeMotivoFarol(id);
  const estatisticasParaIA = () => {
    if (!tenantId) return undefined;
    const e = estatisticasVendas(vendas, mesDoForm, [tenantId]);
    return { mes: e.mes, diasComVenda: e.dias, diasSemVenda: e.diasSemVenda, total: e.total, mediaPorDia: e.media, mediana: e.mediana, variacaoEntreDiasPct: e.variacaoPct, melhorDia: e.melhor, piorDia: e.pior, mesAnterior: e.mesAnterior, mediaPorDiaDaSemana: e.porDiaSemana.filter((d) => d.dias).map((d) => ({ dia: d.nome, media: d.media })), formasDePagamentoPct: e.porForma.map((f) => ({ forma: f.nome, pct: f.pct })), deliveryPct: e.delivery.pct, caixa: e.caixa };
  };

  const carregar = (v: VendaDiaria) => {
    setEditId(v.id); setTenantId(v.tenantId); setData(v.data); setTurno(v.turno);
    setValores(Object.fromEntries(Object.entries(v.valores || {}).map(([k, x]) => [k, String(x).replace(".", ",")])));
    const detalhes = v.deliveryPorPlataforma || {};
    setDelivery(Object.fromEntries(Object.entries(detalhes).map(([p, valor]) => [p, String(valor).replace(".", ",")])));
    const restante = Math.round((v.valores.delivery || 0) * 100) - centavosDelivery(detalhes);
    setValores(atual => ({ ...atual, delivery: restante ? String(restante / 100).replace(".", ",") : "" }));
    setTotalPdv(v.totalPdv ? String(v.totalPdv).replace(".", ",") : ""); setObservacao(v.observacao || "");
    const c = v.caixa; const t = (n?: number) => (n != null ? String(n).replace(".", ",") : "");
    setValorTaxaServico(t(v.taxaServicoNaoPaga?.valor));
    setJustificativaTaxaServico(v.taxaServicoNaoPaga?.justificativa ?? "");
    setFundoInicial(t(c?.fundoInicial)); setContado(t(c?.dinheiroContado)); setFundoProximo(t(c?.fundoProximoDia));
    setPagamentos((c?.pagamentos || []).map((p) => ({ id: p.id, descricao: p.descricao, categoria: p.categoria, valor: t(p.valor) })));
    // Fechamento antigo (só o total da sangria): vira uma retirada sem motivo, para a pessoa dizer o porquê.
    setRetiradas(c?.retiradas?.length ? c.retiradas.map((r) => ({ id: r.id, valor: t(r.valor), motivo: r.motivo || "", descricao: r.descricao || "" }))
      : c?.sangria ? [{ id: `r${Date.now()}`, valor: t(c.sangria), motivo: "", descricao: "" }] : []);
    setNaoEntrou((c?.naoEntrou || []).map((x) => ({ id: x.id, valor: t(x.valor), motivo: x.motivo || "", descricao: x.descricao || "", daFalta: Boolean(x.daFalta) })));
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  // Trocou loja/dia: se já existe lançamento, abre ele para editar (evita lançar o mesmo dia duas vezes).
  const existente = conflitoFechamento({ id: editId || "novo", tenantId, data, turno }, vendas);

  const excluir = async (v: VendaDiaria) => {
    if (salvando || !window.confirm(`Excluir o fechamento de ${nome(v.tenantId)} em ${br(v.data)} (${v.turno || "dia inteiro"})? O fechamento e suas despesas de caixa serão arquivados.`)) return;
    setSalvando(true);
    try {
      onState(await excluirFechamentoAPI(v.id, v.atualizadoEm));
      if (editId === v.id) {
        setEditId(undefined); setValores({}); setDelivery({}); setTotalPdv(""); setObservacao(""); limparTaxaServico();
        setFundoInicial(""); setPagamentos([]); setRetiradas([]); setNaoEntrou([]); setContado(""); setFundoProximo(""); setIa(null);
      }
      toast.success("Fechamento arquivado.");
    } catch (e: any) { toast.error(e?.message || "Não foi possível excluir."); }
    finally { setSalvando(false); }
  };
  const salvar = async (semVenda = false) => {
    if (erroTaxaServico) {
      toast.error(erroTaxaServico);
      const campoInvalido = lerValor(valorTaxaServico) > 0 && !justificativaTaxaServico.trim()
        ? "justificativa-taxa-nao-paga"
        : "valor-taxa-nao-paga";
      document.getElementById(campoInvalido)?.focus();
      return;
    }
    if (semVenda && taxaServicoNaoPaga) { toast.error("Um fechamento sem venda não pode ter taxa de serviço não paga."); return; }
    if (semVenda && (total !== 0 || lerValor(totalPdv || 0) !== 0)) { toast.error("Confira os valores de vendas e do PDV antes de marcar sem venda."); return; }
    if (semVenda && !window.confirm(`Registrar sem venda em ${br(data)} para ${nome(tenantId)} (${turno || "dia inteiro"})?`)) return;
    if (!tenantId) { toast.error("Escolha a unidade."); return; }
    if (PLATAFORMAS_DELIVERY.some(p => deliveryNumerico[p] < 0) || lerValor(valores.delivery) < 0) {
      toast.error("Informe valores positivos para as vendas de delivery."); return;
    }
    if (ilegiveis.length) { toast.error(`Corrija antes de salvar: ${ilegiveis[0].msg}`); return; }
    if (avisos.some((a) => a.campo === "data" && a.nivel === "erro" && /já foi lançado/.test(a.msg))) { toast.error("Este dia já foi lançado: abra o lançamento existente."); return; }
    // A IA confere o fechamento antes de salvar (se estiver ligada); se não responder, valem as regras.
    let analise = iaAtual;
    if (mostrarCaixa && !semVenda && !analise) analise = await pedirIA();
    const iaProblemas = (analise?.alertas || []).filter((a) => a.nivel !== "ok").map((a) => `• [IA] ${a.mensagem}`);
    const errosDoFechamento = erros.filter(a => !(semVenda && a.campo === "total"));
    if ((errosDoFechamento.length || iaProblemas.length) && !window.confirm(`Antes de salvar, confira:\n\n${[...errosDoFechamento.map((e) => "• " + e.msg), ...iaProblemas].join("\n")}\n\nSalvar mesmo assim?`)) return;
    const atencao = todosAvisos.filter((a) => a.nivel === "atencao" && !erros.length && !iaProblemas.length);
    if (atencao.length && !erros.length && !window.confirm(`Confira antes de salvar:\n\n${atencao.map((e) => "• " + e.msg).join("\n")}\n\nEstá tudo certo?`)) return;
    setSalvando(true);
    try {
      const r = await salvarVendaAPI({ semVenda, id: editId, tenantId, data, turno: turno || "", deliveryPorPlataforma: deliveryNumerico, valores: numeros, totalPdv: pdvDigitado, taxaServicoNaoPaga: taxaServicoNaoPaga ?? null, observacao, ...(caixaNum ? { caixa: caixaNum } : {}) });
      onState(r.state);
      toast.success(`Vendas de ${br(data)} salvas: ${brl(total)}.`);
      setEditId(r.venda.id);
    } catch (e: any) { toast.error(e?.message || "Não foi possível salvar."); }
    finally { setSalvando(false); }
  };

  // Conferência com o banco
  const fim = hoje();
  const inicio = (() => { const d = new Date(); d.setDate(d.getDate() - dias); return iso(d); })();
  const vendasEscopo = vendas.filter((v) => noEscopo(v.tenantId, escopo, franchises));
  const unidadesConferidas = escopo.unidade ? [escopo.unidade.id] : escopo.unidades.map((u) => u.id);
  // Uma linha por dia lançado: todas as vendas da loja entram no cálculo (as antigas também caem nos dias de crédito).
  const linhas = useMemo(() => unidadesConferidas.flatMap((u) => conferenciaPorDiaLancado(
    vendasEscopo.filter((v) => v.tenantId === u),
    manualEntries.filter((e) => e.tenant === u && doExtrato(e)).map((e) => ({ date: e.date, value: Number(e.value) || 0 })),
    paymentMethods.map((m) => ({ id: m.id, fee: m.fee, prazoDias: m.prazoDias })), fim, inicio, fim,
  ).map((l) => ({ ...l, unidade: u }))).sort((a, b) => a.data.localeCompare(b.data) || nome(a.unidade).localeCompare(nome(b.unidade))), [vendasEscopo, manualEntries, paymentMethods, inicio, fim, unidadesConferidas.join(",")]);
  const divergencias = linhas.filter((l) => l.status === "faltou" || l.status === "sobrou");
  const cor = { ok: "bg-emerald-50 text-emerald-700", em_dia: "bg-emerald-50 text-emerald-700", faltou: "bg-red-50 text-red-700", sobrou: "bg-amber-50 text-amber-800", aguardando_extrato: "bg-blue-50 text-blue-700", a_receber: "bg-slate-50 text-slate-500" } as const;
  const rotulo = { ok: "Conferido", em_dia: "Em dia (falta cair)", faltou: "Faltou no banco", sobrou: "Entrou a mais", aguardando_extrato: "Aguardando extrato", a_receber: "A receber" } as const;
  const rotuloParte = { caiu: "caiu", faltou: "faltou no banco", sobrou: "entrou a mais no dia", aguardando_extrato: "aguardando extrato", a_receber: "a receber" } as const;

  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs font-bold uppercase tracking-widest text-[#2563eb]">Financeiro</p>
        <h2 className="flex items-center gap-2 text-xl font-extrabold text-[#0f2240]"><Store className="h-5 w-5" /> Vendas do dia e fechamento de caixa</h2>
        <p className="mt-1 text-sm text-[#4b5e7a]">{escopo.rotulo} · a loja digita o fechamento do caixa; o assistente confere a digitação e, depois da conciliação, o que caiu no banco.</p>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-3 rounded-2xl border border-[#e5eaf1] bg-white p-4 lg:col-span-2" aria-label="Vendas do dia">
          <LeituraFechamentoCard tenantId={tenantId} onAplicar={aplicarLeitura} />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label><span className={rot}>Unidade *</span><select value={tenantId} onChange={(e) => { setTenantId(e.target.value); setEditId(undefined); limparTaxaServico(); }} className={`${campo} border-[#e5eaf1]`} aria-label="Unidade das vendas"><option value="">Escolha a unidade…</option>{escopo.unidades.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
            <label><span className={rot}>Turno do caixa</span><select value={turno || ""} onChange={e => setTurno((e.target.value || undefined) as VendaDiaria["turno"])} className={`${campo} border-[#e5eaf1]`}>
              <option value="">Dia inteiro</option><option>Almoço</option><option>Jantar</option>
            </select></label>
            <label><span className={rot}>Dia das vendas *</span><input type="date" value={data} max={hoje()} onChange={(e) => { setData(e.target.value); setEditId(undefined); limparTaxaServico(); }} className={`${campo} ${avisoDe("data")?.nivel === "erro" ? "border-red-400" : "border-[#e5eaf1]"}`} aria-label="Dia das vendas" /></label>
            <label><span className={rot}>Total do PDV / caixa</span><input inputMode="decimal" value={totalPdv} onChange={(e) => setTotalPdv(e.target.value)} placeholder="opcional, para conferir" className={`${campo} ${avisoDe("totalPdv")?.nivel === "erro" ? "border-red-400" : avisoDe("totalPdv") ? "border-amber-400" : "border-[#e5eaf1]"}`} aria-label="Total do PDV" /></label>
          </div>
          {editId && <button type="button" className="text-xs font-bold text-[#3c63da]" onClick={() => {
            setEditId(undefined); setTurno(turno === "Almoço" ? "Jantar" : "Almoço");
            setValores({}); setDelivery({}); setTotalPdv(""); setObservacao(""); limparTaxaServico(); setFundoInicial(""); setPagamentos([]);
            setRetiradas([]); setNaoEntrou([]); setContado(""); setFundoProximo(""); setIa(null);
          }}>Abrir novo fechamento</button>}
          {existente && existente.id !== editId && <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">Já existe fechamento de {existente.turno || "dia inteiro"} ({brl(existente.total)} por {existente.digitadoPor}). <button type="button" onClick={() => carregar(existente)} className="rounded-md bg-amber-600 px-2 py-1 font-bold text-white">Abrir para editar</button></div>}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {FORMAS_VENDA.map((f) => {
              if (f.id === "delivery") return (
                <div key={f.id} className="col-span-2 sm:col-span-4">
                  <h3 className="text-sm font-bold text-[#152238]">Delivery <span className="ml-1 text-[#3c63da]">{brl(numeros.delivery || 0)}</span></h3>
                  <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {PLATAFORMAS_DELIVERY.map(p => <label key={p}><span className={rot}>{p}</span>
                      <input className={campo} inputMode="decimal" placeholder="0,00" value={delivery[p] || ""} onChange={e => setDelivery({ ...delivery, [p]: e.target.value })} />
                    </label>)}
                    <label><span className={rot}>Sem plataforma informada</span>
                      <input className={campo} inputMode="decimal" placeholder="0,00" value={valores.delivery || ""} onChange={e => setValores({ ...valores, delivery: e.target.value })} />
                    </label>
                  </div>
                  {avisoDe("delivery") && <p className="text-xs text-amber-800">{avisoDe("delivery")?.msg}</p>}
                </div>
              );
              const a = avisoDe(f.id);
              return (
                <label key={f.id} className="block">
                  <span className={rot}>{f.nome}</span>
                  <input inputMode="decimal" value={valores[f.id] || ""} onChange={(e) => setValores({ ...valores, [f.id]: e.target.value })} placeholder="0,00" aria-label={`Vendas em ${f.nome}`} className={`${campo} ${a ? (a.nivel === "erro" ? "border-red-400 bg-red-50" : "border-amber-400 bg-amber-50") : "border-[#e5eaf1]"}`} />
                  {a?.sugestao != null && <button type="button" onClick={() => setValores({ ...valores, [f.id]: String(a.sugestao).replace(".", ",") })} className="mt-0.5 text-[10px] font-bold text-amber-700 underline">Usar {brl(a.sugestao)}</button>}
                </label>
              );
            })}
            <div className="flex flex-col justify-end"><span className={rot}>Total do dia</span><b className="text-xl text-[#152238]" aria-label="Total do dia">{brl(total)}</b></div>
          </div>
          <section aria-labelledby="titulo-diferenca-pdv" className="space-y-3 rounded-xl border border-[#dbe5f5] bg-[#f8fafd] p-3">
            <h3 id="titulo-diferenca-pdv" className="text-sm font-bold text-[#152238]">Diferença do PDV</h3>
            <dl className="grid grid-cols-2 gap-3" aria-live="polite">
              <div>
                <dt className={rot}>PDV menos pagamentos</dt>
                <dd className="text-base font-bold text-[#152238]">{conferenciaPdv ? brl(conferenciaPdv.diferenca) : "—"}</dd>
              </div>
              <div>
                <dt className={rot}>Diferença a conferir</dt>
                <dd className={`text-base font-bold ${!conferenciaPdv ? "text-[#69778c]" : conferenciaPdv.pendente === 0 ? "text-emerald-700" : "text-amber-800"}`}>{conferenciaPdv ? brl(conferenciaPdv.pendente) : "—"}</dd>
              </div>
            </dl>
            {!conferenciaPdv && <p className="text-xs text-[#4b5e7a]">Informe o total do PDV / caixa para calcular a diferença.</p>}
            {conferenciaPdv && conferenciaPdv.taxaAplicada > 0 && <p className="text-xs text-[#4b5e7a]">{brl(conferenciaPdv.taxaAplicada)} da diferença explicados pela taxa de serviço.</p>}
            {conferenciaPdv && taxaConferida > conferenciaPdv.taxaAplicada && <p className="text-xs text-[#4b5e7a]">A parcela da caixinha que excede a diferença fica registrada separadamente.</p>}
            <label className="block sm:max-w-xs">
              <span className={rot}>Taxa de serviço não paga (caixinha)</span>
              <input id="valor-taxa-nao-paga" inputMode="decimal" value={valorTaxaServico} onChange={(e) => setValorTaxaServico(e.target.value)} placeholder="0,00" className={`${campo} border-[#e5eaf1]`} />
            </label>
            <label className="block">
              <span className={rot}>Por que a taxa de serviço não foi paga?{lerValor(valorTaxaServico) > 0 ? " *" : ""}</span>
              <textarea id="justificativa-taxa-nao-paga" rows={3} maxLength={500} required={lerValor(valorTaxaServico) > 0} value={justificativaTaxaServico} onChange={(e) => setJustificativaTaxaServico(e.target.value)} placeholder="Ex.: cliente optou por pagar só o consumo." className={`${campo} border-[#e5eaf1]`} />
            </label>
            {erroTaxaServico && <p className="text-xs text-amber-800">{erroTaxaServico}</p>}
          </section>
          <label className="block"><span className={rot}>Observação</span><input value={observacao} onChange={(e) => setObservacao(e.target.value)} className={`${campo} border-[#e5eaf1]`} placeholder="Ex.: estorno de cartão, troca de operador do caixa…" aria-label="Observação das vendas" /></label>
          <button type="button" disabled={salvando || !tenantId || total !== 0} onClick={() => void salvar(true)} className="rounded-lg border px-3 py-2 text-xs font-bold disabled:opacity-50">SEM VENDA</button>
          <button type="button" disabled={salvando || !tenantId} onClick={() => void salvar()} className="inline-flex items-center gap-1.5 rounded-lg bg-[#3c63da] px-4 py-2 text-xs font-bold text-white disabled:opacity-50"><Save className="h-3.5 w-3.5" />{salvando ? "Salvando…" : editId ? "Salvar alterações" : "Salvar vendas do dia"}</button>
        </div>

        <div className="space-y-4">
        <div className="space-y-2 rounded-2xl border border-[#e5eaf1] bg-white p-4" aria-label="Assistente de conferência">
          <h3 className="flex items-center gap-2 text-sm font-bold text-[#152238]"><Bot className="h-4 w-4 text-[#3c63da]" />Assistente de conferência</h3>
          <p className="text-[11px] text-[#69778c]">Confere enquanto você digita: texto no lugar de número, casas decimais, valor fora do normal da loja, soma × total do PDV, quebra de caixa, dia repetido e data.</p>
          <ol className="space-y-0.5 rounded-lg bg-[#f8fafd] px-3 py-2 text-[11px]" aria-label="Passo a passo do fechamento">
            {passos.map((p, i) => <li key={i} className={p.feito ? "text-emerald-700" : p === proximo ? "font-bold text-[#152238]" : "text-[#8ea1be]"}>{p.feito ? "✓" : p === proximo ? "→" : "○"} {p.texto}</li>)}
          </ol>
          {!tenantId && <p className="text-xs text-[#8ea1be]">Escolha a unidade para começar.</p>}
          {tenantId && !todosAvisos.length && total > 0 && <p className="flex items-center gap-1.5 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800"><CheckCircle2 className="h-4 w-4" />Tudo certo com a digitação.</p>}
          <ul className="space-y-1.5">
            {todosAvisos.map((a, i) => <li key={i} className={`flex gap-1.5 rounded-lg px-3 py-2 text-xs ${a.nivel === "erro" ? "bg-red-50 text-red-800" : "bg-amber-50 text-amber-900"}`} role="alert"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />{a.msg}</li>)}
          </ul>
          {tenantId && (
            <div className="mt-2 space-y-1.5 border-t border-[#f0f4f9] pt-2" aria-label="Análise da IA">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#3c63da]">Análise da IA</span>
                <button type="button" disabled={iaCarregando || total <= 0} onClick={() => void pedirIA()} className="rounded-lg border border-[#b6c6f0] px-2 py-1 text-[11px] font-bold text-[#3c63da] hover:bg-[#edf2ff] disabled:opacity-50">{iaCarregando ? "Analisando…" : iaAtual ? "Analisar de novo" : "Pedir análise da IA"}</button>
              </div>
              {!iaAtual && !iaAviso && !iaCarregando && <p className="text-[11px] text-[#69778c]">{ilegiveis.length ? "Corrija os campos em vermelho para a IA conferir." : "A IA confere sozinha quando você para de digitar e de novo antes de salvar."}</p>}
              {iaAviso && <p className="rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-600">{iaAviso}</p>}
              {iaAtual && <>
                {iaAtual.resumo && <p className="text-[11px] italic text-[#152238]">{iaAtual.resumo}</p>}
                <ul className="space-y-1.5">{iaAtual.alertas.map((a, i) => <li key={i} className={`flex gap-1.5 rounded-lg px-3 py-2 text-xs ${a.nivel === "erro" ? "bg-red-50 text-red-800" : a.nivel === "atencao" ? "bg-amber-50 text-amber-900" : "bg-emerald-50 text-emerald-800"}`}>{a.nivel === "ok" ? <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" /> : <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />}{a.mensagem}</li>)}</ul>
              </>}
            </div>
          )}
        </div>
        <AssistenteIA
          tela="fechamento"
          tenantId={tenantId || undefined}
          sugestoes={["O que falta para fechar o caixa?", "Meu caixa não bateu, o que conferir?", "Os valores de hoje estão normais para a loja?", "O que é sangria e o que é pagamento do caixa?", "Como está o farol do caixa este mês?"]}
          contexto={() => ({
            dia: data, unidade: unidadeSel?.name,
            digitado: { vendas: valores, totalPdv, troco: fundoInicial, contado, trocoAmanha: fundoProximo, pagamentos: pagamentos.map((p) => ({ descricao: p.descricao, categoria: p.categoria, valor: p.valor })), retiradasDoCaixa: retiradas.map((r) => ({ valor: r.valor, motivo: r.motivo || "sem motivo", detalhe: r.descricao })), valoresQueNaoEntraram: naoEntrou.map((x) => ({ valor: x.valor, motivo: motivoNoAssistente(x.motivo), porque: x.descricao, explicaFaltaDaGaveta: x.daFalta })) },
            totalDoDia: total,
            caixa: mostrarCaixa ? { ...resumo, naoEntrouNoDia: { total: ne.total, justificado: ne.justificado, faltaSemJustificativa: ne.faltaSemJustificativa } } : "loja self-service: sem fechamento de caixa",
            farolDoMes: farolMes ? { nivel: FAROL_INFO[farolMes.nivel].nome, totalQueNaoEntrou: farolMes.total, semJustificativa: farolMes.semJustificativa, porMotivo: Object.fromEntries(Object.entries(farolMes.porMotivo).map(([k, v]) => [motivoNoAssistente(k), v])), escala: "Normal < R$ 100 · Atenção R$ 100–199 · Alerta ≥ R$ 200 · Crítico ≥ R$ 500" } : undefined,
            estatisticasDoMes: estatisticasParaIA(),
            passosQueFaltam: passos.filter((x) => !x.feito).map((x) => x.texto), alertas: todosAvisos.map((a) => a.msg),
          })}
        />
        </div>
      </div>

      {mostrarCaixa && (
        <div className="space-y-3 rounded-2xl border border-[#e5eaf1] bg-white p-4" aria-label="Fechamento do caixa">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-bold text-[#152238]"><Wallet className="h-4 w-4 text-[#3c63da]" />Fechamento do caixa — {unidadeSel?.name} · {br(data)}</h3>
            <span className="text-[11px] text-[#69778c]">Pagamentos feitos com o dinheiro do caixa viram despesas (pagas em dinheiro).</span>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <label><span className={rot}>Troco de abertura</span><input inputMode="decimal" value={fundoInicial} onChange={(e) => setFundoInicial(e.target.value)} placeholder="0,00" className={`${campo} border-[#e5eaf1]`} aria-label="Troco de abertura" /></label>
            <label><span className={rot}>Vendas em dinheiro</span><div className="px-1 py-2 text-sm font-bold text-[#152238]">{brl(numeros.dinheiro || 0)}</div></label>
            <div><span className={rot}>Retiradas (sangria)</span><div className="px-1 py-2 text-sm font-bold text-[#152238]" aria-label="Total das retiradas">{brl(resumo.sangria)}</div><span className="block text-[10px] text-[#69778c]">{retiradas.length ? `${retiradas.length} retirada(s), detalhe abaixo` : "lance abaixo, com o motivo"}</span></div>
            <label><span className={rot}>Dinheiro contado na gaveta</span><input inputMode="decimal" value={contado} onChange={(e) => setContado(e.target.value)} placeholder="contar no fim do dia" className={`${campo} ${resumo.diferenca != null && Math.abs(resumo.diferenca) >= 1 ? (resumo.diferenca < 0 && ne.daFalta > 0 && ne.faltaSemJustificativa < 1 ? "border-amber-400 bg-amber-50" : "border-red-400 bg-red-50") : "border-[#e5eaf1]"}`} aria-label="Dinheiro contado" /></label>
          </div>
          <div className="space-y-2">
            <span className={rot}>Pagamentos feitos pelo caixa</span>
            {pagamentos.map((p, i) => (
              <div key={p.id} className="grid grid-cols-12 gap-2">
                <input value={p.descricao} onChange={(e) => setPagamentos(pagamentos.map((x, j) => (j === i ? { ...x, descricao: e.target.value } : x)))} placeholder="Para quem / o quê (ex.: Cauê diária, gelo)" className={`${campo} col-span-12 border-[#e5eaf1] sm:col-span-5`} aria-label={`Descrição do pagamento ${i + 1}`} />
                <select value={p.categoria} onChange={(e) => setPagamentos(pagamentos.map((x, j) => (j === i ? { ...x, categoria: e.target.value } : x)))} className={`${campo} col-span-7 border-[#e5eaf1] sm:col-span-4`} aria-label={`Categoria do pagamento ${i + 1}`}>{CATEGORIAS_PAGAMENTO_CAIXA.map((c) => <option key={c}>{c}</option>)}</select>
                <input inputMode="decimal" value={p.valor} onChange={(e) => setPagamentos(pagamentos.map((x, j) => (j === i ? { ...x, valor: e.target.value } : x)))} placeholder="0,00" className={`${campo} col-span-4 border-[#e5eaf1] sm:col-span-2`} aria-label={`Valor do pagamento ${i + 1}`} />
                <button type="button" onClick={() => setPagamentos(pagamentos.filter((_, j) => j !== i))} className="col-span-1 flex items-center justify-center text-red-600" aria-label={`Tirar pagamento ${i + 1}`}><Trash2 className="h-4 w-4" /></button>
              </div>
            ))}
            <button type="button" onClick={() => setPagamentos([...pagamentos, { id: `p${Date.now()}`, descricao: "", categoria: CATEGORIAS_PAGAMENTO_CAIXA[0], valor: "" }])} className="inline-flex items-center gap-1 rounded-lg border border-[#3c63da] px-3 py-1.5 text-xs font-bold text-[#3c63da]"><Plus className="h-3.5 w-3.5" />Adicionar pagamento do caixa</button>
            <p className="text-[10px] text-[#69778c]">No DRE: fornecedor, compras do dia e insumos entram no CMV; freelancer, vale de funcionário e transporte/motoboy entram no CMO.</p>
          </div>
          <div className="space-y-2" aria-label="Retiradas do caixa">
            <span className={rot}>Retiradas do caixa (sangria) — por que o dinheiro saiu?</span>
            {retiradas.map((r, i) => {
              const v = lerValor(r.valor);
              const semMotivo = v > 0 && !r.motivo;
              const semDetalhe = v > 0 && r.motivo === "Outro" && !r.descricao.trim();
              const muda = (x: Partial<RetLinha>) => setRetiradas(retiradas.map((y, j) => (j === i ? { ...y, ...x } : y)));
              return (
                <div key={r.id} className="grid grid-cols-12 gap-2">
                  <input inputMode="decimal" value={r.valor} onChange={(e) => muda({ valor: e.target.value })} placeholder="0,00" className={`${campo} col-span-4 border-[#e5eaf1] sm:col-span-2`} aria-label={`Valor da retirada ${i + 1}`} />
                  <select value={r.motivo} onChange={(e) => muda({ motivo: e.target.value })} className={`${campo} col-span-7 sm:col-span-4 ${semMotivo ? "border-red-400 bg-red-50" : "border-[#e5eaf1]"}`} aria-label={`Motivo da retirada ${i + 1}`}>
                    <option value="">Por quê? Escolha o motivo…</option>
                    {MOTIVOS_RETIRADA.map((m) => <option key={m}>{m}</option>)}
                    {r.motivo && !MOTIVOS_RETIRADA.includes(r.motivo) && <option>{r.motivo}</option>}
                  </select>
                  <input value={r.descricao} onChange={(e) => muda({ descricao: e.target.value })} placeholder={r.motivo === "Outro" ? "Escreva o porquê (obrigatório)" : "Detalhe (opcional): banco, envelope, quem levou…"} className={`${campo} col-span-11 sm:col-span-5 ${semDetalhe ? "border-red-400 bg-red-50" : "border-[#e5eaf1]"}`} aria-label={`Detalhe da retirada ${i + 1}`} />
                  <button type="button" onClick={() => setRetiradas(retiradas.filter((_, j) => j !== i))} className="col-span-1 flex items-center justify-center text-red-600" aria-label={`Tirar retirada ${i + 1}`}><Trash2 className="h-4 w-4" /></button>
                </div>
              );
            })}
            <button type="button" onClick={() => setRetiradas([...retiradas, { id: `r${Date.now()}`, valor: "", motivo: "", descricao: "" }])} className="inline-flex items-center gap-1 rounded-lg border border-[#3c63da] px-3 py-1.5 text-xs font-bold text-[#3c63da]"><HandCoins className="h-3.5 w-3.5" />Adicionar retirada</button>
            <p className="text-[10px] text-[#69778c]">Retirada não é despesa: é dinheiro que saiu da gaveta para depósito, cofre, sócio ou outra unidade.</p>
          </div>
          <div className="space-y-2" aria-label="Valores que não entraram">
            <span className={rot}>Valores que não entraram — justificativa</span>
            <p className="text-[10px] text-[#69778c]">Venda que não virou dinheiro (cortesia, cancelamento, cliente que não pagou…) ou falta na gaveta (erro de troco, nota falsa…). Tudo entra no farol do mês.</p>
            {naoEntrou.map((x, i) => {
              const v = lerValor(x.valor);
              const semMotivo = v > 0 && !x.motivo;
              const semPorque = v > 0 && x.motivo === "outro" && !x.descricao.trim();
              const muda = (y: Partial<NaoEntrouLinha>) => setNaoEntrou(naoEntrou.map((z, j) => (j === i ? { ...z, ...y } : z)));
              return (
                <div key={x.id} className="grid grid-cols-12 items-center gap-2">
                  <input inputMode="decimal" value={x.valor} onChange={(e) => muda({ valor: e.target.value })} placeholder="0,00" className={`${campo} col-span-4 border-[#e5eaf1] sm:col-span-2`} aria-label={`Valor que não entrou ${i + 1}`} />
                  <select value={x.motivo} onChange={(e) => { const m = MOTIVOS_NAO_ENTROU.find((k) => k.id === e.target.value); muda({ motivo: e.target.value, ...(m?.tipo === "caixa" && ne.falta > 0 ? { daFalta: true } : {}) }); }} className={`${campo} col-span-7 sm:col-span-3 ${semMotivo ? "border-red-400 bg-red-50" : "border-[#e5eaf1]"}`} aria-label={`Motivo do valor que não entrou ${i + 1}`}>
                    <option value="">Motivo…</option>
                    <optgroup label="A venda não virou dinheiro">{MOTIVOS_NAO_ENTROU.filter((m) => m.tipo === "venda").map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}</optgroup>
                    <optgroup label="Faltou na gaveta">{MOTIVOS_NAO_ENTROU.filter((m) => m.tipo === "caixa").map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}</optgroup>
                  </select>
                  <input value={x.descricao} onChange={(e) => muda({ descricao: e.target.value })} placeholder={x.motivo === "outro" ? "Escreva o porquê (obrigatório)" : "Por quê? Ex.: mesa 4 saiu sem pagar"} className={`${campo} col-span-11 sm:col-span-4 ${semPorque ? "border-red-400 bg-red-50" : "border-[#e5eaf1]"}`} aria-label={`Por que não entrou ${i + 1}`} />
                  <button type="button" onClick={() => setNaoEntrou(naoEntrou.filter((_, j) => j !== i))} className="col-span-1 flex items-center justify-center text-red-600 sm:order-last" aria-label={`Tirar valor que não entrou ${i + 1}`}><Trash2 className="h-4 w-4" /></button>
                  {(ne.falta > 0 || x.daFalta) ? <label className="col-span-11 flex items-center gap-1.5 text-[11px] text-[#4b5e7a] sm:col-span-2"><input type="checkbox" checked={x.daFalta} onChange={(e) => muda({ daFalta: e.target.checked })} aria-label={`Explica a falta da gaveta ${i + 1}`} />explica a falta da gaveta</label> : <span className="hidden sm:col-span-2 sm:block" />}
                </div>
              );
            })}
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setNaoEntrou([...naoEntrou, { id: `n${Date.now()}`, valor: "", motivo: "", descricao: "", daFalta: false }])} className="inline-flex items-center gap-1 rounded-lg border border-[#3c63da] px-3 py-1.5 text-xs font-bold text-[#3c63da]"><CircleMinus className="h-3.5 w-3.5" />Adicionar valor que não entrou</button>
              {ne.faltaSemJustificativa >= 1 && <button type="button" onClick={() => setNaoEntrou([...naoEntrou, { id: `n${Date.now()}`, valor: String(ne.faltaSemJustificativa.toFixed(2)).replace(".", ","), motivo: "", descricao: "", daFalta: true }])} className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-bold text-white">Justificar a falta de {brl(ne.faltaSemJustificativa)}</button>}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 rounded-xl bg-[#f8fafd] p-3 text-xs sm:grid-cols-5" aria-label="Resumo do caixa">
            <div><span className="block text-[10px] font-bold uppercase text-[#69778c]">Troco + dinheiro</span><b>{brl(resumo.fundo + (numeros.dinheiro || 0))}</b></div>
            <div><span className="block text-[10px] font-bold uppercase text-[#69778c]">Pagamentos</span><b className="text-red-700">− {brl(resumo.pagos)}</b></div>
            <div><span className="block text-[10px] font-bold uppercase text-[#69778c]">Retiradas</span><b>− {brl(resumo.sangria)}</b></div>
            <div><span className="block text-[10px] font-bold uppercase text-[#69778c]">Deveria ter na gaveta</span><b aria-label="Esperado no caixa">{brl(resumo.esperado)}</b></div>
            <div><span className="block text-[10px] font-bold uppercase text-[#69778c]">Diferença</span><b aria-label="Diferença do caixa" className={resumo.diferenca == null ? "text-[#8ea1be]" : Math.abs(resumo.diferenca) < 1 ? "text-emerald-700" : "text-red-700"}>{resumo.diferenca == null ? "conte a gaveta" : Math.abs(resumo.diferenca) < 1 ? "Caixa batido ✓" : `${resumo.diferenca < 0 ? "Falta" : "Sobra"} ${brl(Math.abs(resumo.diferenca))}`}</b></div>
          </div>
          {ne.total > 0 && <p className={`rounded-lg px-3 py-2 text-xs ${ne.faltaSemJustificativa >= 1 ? "bg-red-50 text-red-800" : "bg-amber-50 text-amber-900"}`} aria-label="Não entrou no dia">Não entrou no dia: <b>{brl(ne.total)}</b> · justificado {brl(ne.justificado)}{ne.faltaSemJustificativa > 0 ? ` · sem justificativa ${brl(ne.faltaSemJustificativa)}` : ""}</p>}
          <label className="block max-w-xs"><span className={rot}>Troco deixado para amanhã</span><input inputMode="decimal" value={fundoProximo} onChange={(e) => setFundoProximo(e.target.value)} placeholder="0,00" className={`${campo} border-[#e5eaf1]`} aria-label="Troco para amanhã" /></label>
        </div>
      )}

      {farolMes && <FarolCaixaCard farol={farolMes} titulo={unidadeSel?.name || ""} observacao={`Inclui o fechamento que está na tela${editId ? " (no lugar do que estava salvo)" : ""}. Escala: até ${brl(farolMes.faixas.amarelo - 0.01)} normal; a partir de ${brl(farolMes.faixas.vermelho)} o sistema avisa o dono.`} />}

      <div className="space-y-3 rounded-2xl border border-[#e5eaf1] bg-white p-4" aria-label="Conferência com o banco">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm font-bold text-[#152238]"><Landmark className="h-4 w-4 text-[#3c63da]" />Conferência com o banco (extrato conciliado)</h3>
          <select value={dias} onChange={(e) => setDias(Number(e.target.value))} className="rounded-lg border border-[#e5eaf1] px-2 py-1 text-xs" aria-label="Período da conferência"><option value={7}>Vendas dos últimos 7 dias</option><option value={15}>Últimos 15 dias</option><option value={30}>Últimos 30 dias</option><option value={60}>Últimos 60 dias</option></select>
        </div>
        <p className="text-[11px] text-[#69778c]">Uma linha por dia lançado. Lançado = vendas em PIX, débito, crédito e vale, menos a taxa de cada forma; cada forma cai no banco no seu prazo (Taxas e Recebimentos). Já caiu = o que entrou no extrato importado. Dinheiro e delivery não entram nesta conta. Passe o mouse na linha para ver quando cai cada forma.</p>
        {divergencias.length > 0 && <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-800">⚠ {divergencias.length} dia(s) com divergência entre o declarado e o banco. Confira a digitação das vendas e a conciliação desses dias.</div>}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-xs">
            <thead className="bg-[#f8fafd] text-[10px] uppercase text-[#4b5e7a]"><tr><th className="px-3 py-2 text-left">Dia lançado</th><th className="px-3 py-2 text-left">Unidade</th><th className="px-3 py-2 text-right">Lançado</th><th className="px-3 py-2 text-right">Já caiu no banco</th><th className="px-3 py-2 text-right">A receber</th><th className="px-3 py-2 text-right">Diferença</th><th className="px-3 py-2 text-left">Situação</th></tr></thead>
            <tbody className="divide-y divide-[#f0f4f9]">
              {!linhas.length && <tr><td colSpan={7} className="px-3 py-5 text-center text-[#8ea1be]">Nenhuma venda lançada no período.</td></tr>}
              {linhas.map((l) => {
                const temDevido = l.partes.some((p) => p.situacao === "caiu" || p.situacao === "faltou" || p.situacao === "sobrou");
                return (
                  <tr key={`${l.unidade}-${l.data}`} title={l.partes.map((p) => `${p.forma} ${brl(p.valor)} · cai em ${br(p.diaCredito)} · ${rotuloParte[p.situacao]}`).join("\n")}>
                    <td className="px-3 py-2 font-semibold">{br(l.data)}</td>
                    <td className="px-3 py-2">{nome(l.unidade)}</td>
                    <td className="px-3 py-2 text-right font-mono">{brl(l.lancado)}</td>
                    <td className="px-3 py-2 text-right font-mono">{temDevido ? brl(l.jaCaiu) : "—"}</td>
                    <td className="px-3 py-2 text-right font-mono">{l.aReceber > 0 ? brl(l.aReceber) : "—"}</td>
                    <td className={`px-3 py-2 text-right font-mono font-bold ${l.diferenca < 0 ? "text-red-700" : ""}`}>{temDevido ? brl(l.diferenca) : "—"}</td>
                    <td className="px-3 py-2"><span className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${cor[l.status]}`}>{rotulo[l.status]}</span></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <EstatisticasVendasCard key={`${tenantId || "escopo"}-${mesDoForm}`} vendas={vendas} tenantIds={tenantId ? [tenantId] : unidadesConferidas} titulo={unidadeSel?.name || escopo.rotulo} mesInicial={/^\d{4}-\d{2}$/.test(mesDoForm) ? mesDoForm : hoje().slice(0, 7)} />

      <div className="space-y-2">
        <h3 className="text-sm font-bold text-[#152238]">Dias lançados</h3>
        <div className="overflow-x-auto rounded-2xl border border-[#e5eaf1] bg-white">
          <table className="w-full min-w-[640px] text-xs">
            <thead className="bg-[#f8fafd] text-[10px] uppercase text-[#4b5e7a]"><tr><th className="px-3 py-2 text-left">Dia</th><th className="px-3 py-2 text-left">Unidade</th><th className="px-3 py-2 text-right">Total</th><th className="px-3 py-2 text-left">Caixa</th><th className="px-3 py-2 text-left">Digitado por</th><th className="px-3 py-2 text-left">Alterações</th><th className="px-3 py-2"></th></tr></thead>
            <tbody className="divide-y divide-[#f0f4f9]">
              {!vendasEscopo.length && <tr><td colSpan={7} className="px-3 py-5 text-center text-[#8ea1be]">Nenhum dia lançado.</td></tr>}
              {[...vendasEscopo].sort((a, b) => b.data.localeCompare(a.data)).slice(0, 60).map((v) => {
                const rc = v.caixa ? resumoCaixa(Number(v.valores?.dinheiro) || 0, v.caixa) : undefined;
                const nd = v.caixa ? naoEntrouDoDia(Number(v.valores?.dinheiro) || 0, v.caixa) : undefined;
                return (
                <tr key={v.id}>
                  <td className="px-3 py-2 font-semibold">{br(v.data)} · {v.turno || "Dia inteiro"}</td>
                  <td className="px-3 py-2">{nome(v.tenantId)}</td>
                  <td className="px-3 py-2 text-right font-mono font-bold">{v.semVenda ? "Sem venda" : brl(v.total)}</td>
                  <td className="px-3 py-2 text-[10px]">{!rc ? <span className="text-[#8ea1be]">—</span> : <>
                    <span className={rc.diferenca == null ? "text-[#8ea1be]" : Math.abs(rc.diferenca) < 1 ? "font-bold text-emerald-700" : rc.diferenca < 0 ? "font-bold text-red-700" : "font-bold text-amber-700"}>{rc.diferenca == null ? "não contado" : Math.abs(rc.diferenca) < 1 ? "Batido ✓" : `${rc.diferenca < 0 ? "Falta" : "Sobra"} ${brl(Math.abs(rc.diferenca))}`}</span>
                    {nd && nd.total > 0 && <span className="block text-[#69778c]">não entrou {brl(nd.total)}{nd.faltaSemJustificativa > 0 ? ` (${brl(nd.faltaSemJustificativa)} sem justificativa)` : ""}</span>}
                    {rc.sangria > 0 && <span className="block text-[#69778c]">retiradas {brl(rc.sangria)}</span>}
                  </>}
                    {v.taxaServicoNaoPaga && <div className="mt-1 max-w-xs break-words text-[#4b5e7a]">
                      <span className="block font-semibold">Caixinha não paga · {brl(v.taxaServicoNaoPaga.valor)}</span>
                      {v.taxaServicoNaoPaga.justificativa}
                    </div>}
                  </td>
                  <td className="px-3 py-2">{v.digitadoPor}</td>
                  <td className="px-3 py-2 text-[10px] text-[#69778c]">{(v.alteracoes || []).slice(-2).map((a) => `${new Date(a.quando).toLocaleDateString("pt-BR")} ${a.quem}: ${brl(a.antes)} → ${brl(a.depois)}`).join(" · ") || "—"}</td>
                  <td className="px-3 py-2 text-right"><button type="button" onClick={() => carregar(v)} className="font-bold text-[#3c63da]">Editar</button><button type="button" disabled={salvando} onClick={() => void excluir(v)} className="ml-3 font-bold text-red-700">Excluir</button></td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
