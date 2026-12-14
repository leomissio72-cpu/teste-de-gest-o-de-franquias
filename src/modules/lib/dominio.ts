import { isoDe, hojeISO, minutos } from './store'

export const UNIDADES = ['Unidade Centro', 'Unidade Norte', 'Unidade Sul']

/* ===================== RH ===================== */
export interface Colaborador {
  id: string; nome: string; cargo: string; unidade: string
  pin: string; valorHora: number; ativo: boolean; telefone?: string
}
export type TurnoId = 'manha' | 'tarde' | 'noite' | 'folga'
export const TURNOS: Record<TurnoId, { nome: string; entrada: string; saida: string; cor: string }> = {
  manha: { nome: 'Manhã', entrada: '08:00', saida: '14:00', cor: '#f59e0b' },
  tarde: { nome: 'Tarde', entrada: '14:00', saida: '20:00', cor: '#6366f1' },
  noite: { nome: 'Noite', entrada: '18:00', saida: '00:00', cor: '#8b5cf6' },
  folga: { nome: 'Folga', entrada: '', saida: '', cor: '#94a3b8' },
}
export interface Escala { id: string; colabId: string; data: string; turno: TurnoId; entrada: string; saida: string }
export interface Batida { tipo: 'entrada' | 'pausa' | 'retorno' | 'saida'; hora: string }
export interface Ponto { id: string; colabId: string; data: string; batidas: Batida[] }
export interface Anexo { nome: string; tipo: string; tamanho: number; dataUrl: string }
export type TipoOcorrencia = 'atestado' | 'falta_justificada' | 'falta' | 'abono' | 'atraso_justificado'
export const OCORRENCIA_LABEL: Record<TipoOcorrencia, string> = {
  atestado: 'Atestado médico', falta_justificada: 'Falta justificada', falta: 'Falta (sem justificativa)',
  abono: 'Abono', atraso_justificado: 'Atraso justificado',
}
export interface Ocorrencia {
  id: string; colabId: string; data: string; dataFim?: string; tipo: TipoOcorrencia
  obs?: string; anexo?: Anexo; criadoEm: string
}

export type StatusPresenca = 'presente' | 'atraso' | 'falta' | 'atestado' | 'justificada' | 'folga' | 'aguardando' | 'em_turno' | 'sem_escala'
export const STATUS_PRESENCA: Record<StatusPresenca, { label: string; cor: string }> = {
  presente: { label: 'Presente', cor: '#22c55e' },
  em_turno: { label: 'Em turno', cor: '#10b981' },
  atraso: { label: 'Atraso', cor: '#f59e0b' },
  falta: { label: 'Faltou', cor: '#ef4444' },
  atestado: { label: 'Atestado', cor: '#06b6d4' },
  justificada: { label: 'Justificada', cor: '#38bdf8' },
  folga: { label: 'Folga', cor: '#64748b' },
  aguardando: { label: 'Aguardando', cor: '#94a3b8' },
  sem_escala: { label: 'Sem escala', cor: '#334155' },
}
export const TOLERANCIA_MIN = 10

export function ocorrenciaNoDia(ocs: Ocorrencia[], colabId: string, data: string) {
  return ocs.find(o => o.colabId === colabId && data >= o.data && data <= (o.dataFim || o.data))
}

export function statusPresenca(
  esc: Escala | undefined, ponto: Ponto | undefined, oc: Ocorrencia | undefined, data: string,
): StatusPresenca {
  if (!esc) return 'sem_escala'
  if (esc.turno === 'folga') return 'folga'
  const entrada = ponto?.batidas.find(b => b.tipo === 'entrada')
  const saida = ponto?.batidas.find(b => b.tipo === 'saida')
  if (entrada) {
    if (oc && (oc.tipo === 'atraso_justificado' || oc.tipo === 'abono')) return 'justificada'
    const atraso = minutos(entrada.hora) - minutos(esc.entrada) > TOLERANCIA_MIN
    if (atraso) return 'atraso'
    return !saida && data === hojeISO() ? 'em_turno' : 'presente'
  }
  if (oc) return oc.tipo === 'atestado' ? 'atestado' : oc.tipo === 'falta' ? 'falta' : 'justificada'
  const hoje = hojeISO()
  if (data > hoje) return 'aguardando'
  if (data === hoje) {
    const agora = new Date().getHours() * 60 + new Date().getMinutes()
    return agora > minutos(esc.entrada) + 30 ? 'falta' : 'aguardando'
  }
  return 'falta'
}

export function horasTrabalhadas(p?: Ponto): number {
  if (!p) return 0
  let total = 0, inicio: number | null = null
  for (const b of p.batidas) {
    if (b.tipo === 'entrada' || b.tipo === 'retorno') inicio = minutos(b.hora)
    else if (inicio != null) {
      let d = minutos(b.hora) - inicio
      if (d < 0) d += 1440
      total += d; inicio = null
    }
  }
  return total / 60
}

export const seedColaboradores = (): Colaborador[] => [
  { id: 'c1', nome: 'Ana Souza', cargo: 'Atendente', unidade: 'Unidade Centro', pin: '1111', valorHora: 9.5, ativo: true },
  { id: 'c2', nome: 'Bruno Lima', cargo: 'Caixa', unidade: 'Unidade Centro', pin: '2222', valorHora: 9.5, ativo: true },
  { id: 'c3', nome: 'Carla Mendes', cargo: 'Supervisora', unidade: 'Unidade Centro', pin: '3333', valorHora: 15, ativo: true },
  { id: 'c4', nome: 'Diego Farias', cargo: 'Cozinheiro', unidade: 'Unidade Norte', pin: '4444', valorHora: 12, ativo: true },
  { id: 'c5', nome: 'Elena Costa', cargo: 'Garçonete', unidade: 'Unidade Norte', pin: '5555', valorHora: 9.5, ativo: true },
  { id: 'c6', nome: 'Felipe Rocha', cargo: 'Garçom', unidade: 'Unidade Sul', pin: '6666', valorHora: 9.5, ativo: true },
]

const rotacao: TurnoId[][] = [
  ['manha', 'manha', 'manha', 'manha', 'manha', 'manha', 'folga'],
  ['tarde', 'tarde', 'folga', 'tarde', 'tarde', 'tarde', 'tarde'],
  ['manha', 'manha', 'manha', 'manha', 'manha', 'folga', 'folga'],
  ['noite', 'noite', 'noite', 'folga', 'noite', 'noite', 'noite'],
  ['tarde', 'folga', 'tarde', 'tarde', 'tarde', 'tarde', 'tarde'],
  ['noite', 'noite', 'noite', 'noite', 'folga', 'noite', 'noite'],
]
function diaSemana(d: Date) { return (d.getDay() + 6) % 7 } // seg=0

export const seedEscalas = (): Escala[] => {
  const out: Escala[] = []
  const base = new Date(); base.setHours(12, 0, 0, 0)
  seedColaboradores().forEach((c, i) => {
    for (let k = -60; k <= 14; k++) {
      const d = new Date(base); d.setDate(d.getDate() + k)
      const t = rotacao[i][diaSemana(d)]
      const data = isoDe(d)
      out.push({ id: `${c.id}_${data}`, colabId: c.id, data, turno: t, entrada: TURNOS[t].entrada, saida: TURNOS[t].saida })
    }
  })
  return out
}

function somaMin(h: string, m: number) {
  let t = minutos(h) + m; t = ((t % 1440) + 1440) % 1440
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`
}
export const seedPontos = (): Ponto[] => {
  const hoje = hojeISO()
  let s = 7
  const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280 }
  return seedEscalas()
    .filter(e => e.turno !== 'folga' && e.data <= hoje)
    .flatMap(e => {
      const r = rnd()
      const agora = new Date().getHours() * 60 + new Date().getMinutes()
      if (e.data === hoje && agora < minutos(e.entrada)) return [] // turno de hoje ainda não começou
      if (r < 0.08) return [] // falta
      const atraso = r > 0.85 ? 15 + Math.floor(rnd() * 25) : Math.floor(rnd() * 12) - 5
      if (e.data === hoje && agora < minutos(e.saida) + (minutos(e.saida) < minutos(e.entrada) ? 1440 : 0)) {
        return [{ id: `${e.colabId}_${e.data}`, colabId: e.colabId, data: e.data, batidas: [{ tipo: 'entrada', hora: somaMin(e.entrada, atraso) }] as Batida[] }]
      }
      return [{
        id: `${e.colabId}_${e.data}`, colabId: e.colabId, data: e.data,
        batidas: [
          { tipo: 'entrada', hora: somaMin(e.entrada, atraso) },
          { tipo: 'pausa', hora: somaMin(e.entrada, 180) },
          { tipo: 'retorno', hora: somaMin(e.entrada, 195) },
          { tipo: 'saida', hora: somaMin(e.saida, Math.floor(rnd() * 15) - 3) },
        ] as Batida[],
      }]
    })
}

/* ===================== PDV ===================== */
export interface Produto { id: string; nome: string; categoria: string; preco: number; ativo: boolean; codigo?: string }
export interface ItemComanda { id: string; produtoId: string; nome: string; preco: number; qtd: number; obs?: string; hora: string }
export type FormaPagamento = 'dinheiro' | 'pix' | 'credito' | 'debito' | 'vale'
export const FORMAS: Record<FormaPagamento, string> = {
  dinheiro: 'Dinheiro', pix: 'PIX', credito: 'Crédito', debito: 'Débito', vale: 'Vale-refeição',
}
export interface Pagamento { forma: FormaPagamento; valor: number }
export interface Comanda {
  id: string; numero: number; tipo: 'mesa' | 'comanda' | 'balcao'
  mesa?: number; cliente?: string; garcom?: string; unidade: string; caixa: string
  itens: ItemComanda[]; status: 'aberta' | 'fechada' | 'cancelada'
  abertaEm: string; fechadaEm?: string; data: string
  desconto: number; taxaServico: boolean; pagamentos: Pagamento[]
}
export const subtotal = (c: Comanda) => c.itens.reduce((s, i) => s + i.preco * i.qtd, 0)
export const totalComanda = (c: Comanda) => {
  const sub = subtotal(c)
  return Math.max(0, sub + (c.taxaServico ? sub * 0.1 : 0) - (c.desconto || 0))
}

export const seedProdutos = (): Produto[] => [
  ['Hambúrguer Clássico', 'Lanches', 32.9], ['Hambúrguer Bacon', 'Lanches', 38.9], ['X-Salada', 'Lanches', 27.9],
  ['Batata Frita P', 'Porções', 14.9], ['Batata Frita G', 'Porções', 24.9], ['Onion Rings', 'Porções', 22.9],
  ['Prato Executivo', 'Pratos', 34.9], ['Parmegiana', 'Pratos', 49.9], ['Salada Caesar', 'Pratos', 29.9],
  ['Refrigerante Lata', 'Bebidas', 6.5], ['Suco Natural', 'Bebidas', 9.9], ['Água', 'Bebidas', 4.5],
  ['Cerveja Long Neck', 'Bebidas', 11.9], ['Café Espresso', 'Bebidas', 5.5],
  ['Petit Gâteau', 'Sobremesas', 22.9], ['Pudim', 'Sobremesas', 12.9], ['Sorvete 2 bolas', 'Sobremesas', 14.9],
].map(([nome, categoria, preco], i) => ({ id: `p${i + 1}`, codigo: String(100 + i), nome: nome as string, categoria: categoria as string, preco: preco as number, ativo: true }))

export const seedVendas = (): Comanda[] => {
  const prods = seedProdutos()
  const out: Comanda[] = []
  let s = 3, n = 1
  const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280 }
  const base = new Date(); base.setHours(12, 0, 0, 0)
  for (let k = -30; k < 0; k++) {
    const d = new Date(base); d.setDate(d.getDate() + k)
    const data = isoDe(d)
    UNIDADES.forEach((u, ui) => {
      const qtd = 8 + Math.floor(rnd() * 4) - ui
      for (let j = 0; j < qtd; j++) {
        const itens: ItemComanda[] = Array.from({ length: 2 + Math.floor(rnd() * 4) }, (_, x) => {
          const p = prods[Math.floor(rnd() * prods.length)]
          return { id: `i${n}_${x}`, produtoId: p.id, nome: p.nome, preco: p.preco, qtd: 1 + Math.floor(rnd() * 3), hora: '12:00' }
        })
        const c: Comanda = {
          id: `v${n}`, numero: n, tipo: rnd() > 0.4 ? 'mesa' : 'balcao', mesa: 1 + Math.floor(rnd() * 12),
          unidade: u, caixa: 'PDV 1', itens, status: 'fechada', abertaEm: `${data}T12:00`, fechadaEm: `${data}T13:00`, data,
          desconto: 0, taxaServico: false, pagamentos: [],
        }
        const formas: FormaPagamento[] = ['pix', 'credito', 'debito', 'dinheiro', 'vale']
        c.pagamentos = [{ forma: formas[Math.floor(rnd() * formas.length)], valor: totalComanda(c) }]
        out.push(c); n++
      }
    })
  }
  return out
}

/* ===================== Segmentação ===================== */
export type Linha = 'cmv' | 'cmo' | 'ocupacao' | 'impostos' | 'outras' | 'resultado'
export const LINHAS: Record<Linha, string> = {
  cmv: 'CMV (mercadorias e insumos)', cmo: 'CMO / folha (mão de obra)',
  ocupacao: 'Ocupação (aluguel, condomínio, IPTU)', impostos: 'Impostos',
  outras: 'Outras despesas operacionais', resultado: 'Resultado (lucro)',
}
export type Faixas = Record<Linha, { min: number; max: number }>
export const SEGMENTOS: Record<string, { rotulo: string; faixas: Faixas }> = {
  restaurante: { rotulo: 'Restaurante', faixas: { cmv: { min: 28, max: 35 }, cmo: { min: 20, max: 30 }, ocupacao: { min: 6, max: 10 }, impostos: { min: 6, max: 12 }, outras: { min: 10, max: 18 }, resultado: { min: 8, max: 15 } } },
  'self-service': { rotulo: 'Self-service', faixas: { cmv: { min: 30, max: 38 }, cmo: { min: 18, max: 28 }, ocupacao: { min: 6, max: 10 }, impostos: { min: 6, max: 12 }, outras: { min: 10, max: 18 }, resultado: { min: 7, max: 14 } } },
  varejo: { rotulo: 'Varejo', faixas: { cmv: { min: 45, max: 60 }, cmo: { min: 8, max: 15 }, ocupacao: { min: 5, max: 10 }, impostos: { min: 6, max: 14 }, outras: { min: 8, max: 15 }, resultado: { min: 5, max: 12 } } },
  servicos: { rotulo: 'Serviços', faixas: { cmv: { min: 5, max: 20 }, cmo: { min: 30, max: 45 }, ocupacao: { min: 5, max: 12 }, impostos: { min: 8, max: 16 }, outras: { min: 10, max: 20 }, resultado: { min: 10, max: 20 } } },
  lavanderia: { rotulo: 'Lavanderia', faixas: { cmv: { min: 3, max: 8 }, cmo: { min: 0, max: 15 }, ocupacao: { min: 8, max: 15 }, impostos: { min: 4, max: 10 }, outras: { min: 25, max: 40 }, resultado: { min: 15, max: 30 } } },
  academia: { rotulo: 'Academia', faixas: { cmv: { min: 0, max: 5 }, cmo: { min: 25, max: 40 }, ocupacao: { min: 15, max: 25 }, impostos: { min: 4, max: 10 }, outras: { min: 12, max: 22 }, resultado: { min: 10, max: 25 } } },
  beleza: { rotulo: 'Beleza / estética', faixas: { cmv: { min: 8, max: 15 }, cmo: { min: 35, max: 50 }, ocupacao: { min: 8, max: 15 }, impostos: { min: 4, max: 10 }, outras: { min: 8, max: 15 }, resultado: { min: 10, max: 20 } } },
  educacao: { rotulo: 'Educação', faixas: { cmv: { min: 3, max: 8 }, cmo: { min: 35, max: 50 }, ocupacao: { min: 10, max: 18 }, impostos: { min: 4, max: 10 }, outras: { min: 8, max: 15 }, resultado: { min: 10, max: 20 } } },
  saude: { rotulo: 'Saúde', faixas: { cmv: { min: 5, max: 12 }, cmo: { min: 30, max: 45 }, ocupacao: { min: 8, max: 15 }, impostos: { min: 6, max: 14 }, outras: { min: 8, max: 15 }, resultado: { min: 12, max: 25 } } },
}
export function avaliar(l: Linha, pct: number | null, f: { min: number; max: number }) {
  if (pct == null || !isFinite(pct)) return 'sem'
  if (l === 'resultado') return pct < f.min ? 'atencao' : pct > f.max ? 'bom' : 'ok'
  return pct > f.max ? 'atencao' : pct < f.min ? 'bom' : 'ok'
}
export interface ConfigUnidade {
  id: string // = nome da unidade
  segmento: string
  cmvPct: number; impostosPct: number
  aluguelMes: number; outrasMes: number; encargosPct: number
  faixasCustom?: Partial<Faixas>
}
export const seedConfigUnidades = (): ConfigUnidade[] => UNIDADES.map((u, i) => ({
  id: u, segmento: 'restaurante', cmvPct: 31 + i * 2, impostosPct: 8,
  aluguelMes: [4500, 3500, 3000][i], outrasMes: [7000, 5500, 4500][i], encargosPct: 70,
}))
export const seedMesas = () => [{ id: 'mesas', quantidade: 16 }]
export { hojeISO }
