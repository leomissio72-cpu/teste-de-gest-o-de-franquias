// Cálculos de espelho de ponto, banco de horas e holerite a partir das batidas.
import { escalas } from './mockData'
import { PontoCompleto, Solicitacao, ausenciaAprovada } from './rhStore'
import {
  ADICIONAL_HE, TOLERANCIA_MIN, calcINSS, calcIRRF, contratoDe, duracao, round2, toMin,
} from './rhData'

export interface LinhaEspelho {
  data: string
  previsto: number // minutos
  trabalhado: number
  saldo: number
  atrasoMin: number
  situacao: 'normal' | 'falta' | 'justificada' | 'folga' | 'aberto' | 'futuro'
  ponto?: PontoCompleto
  justificativa?: string
}

const hojeISO = () => new Date().toISOString().split('T')[0]

export function espelhoMensal(fid: string, mes: string, pontos: PontoCompleto[], sols: Solicitacao[]): LinhaEspelho[] {
  const hoje = hojeISO()
  return escalas
    .filter(e => e.funcionarioId === fid && e.data.startsWith(mes))
    .sort((a, b) => a.data.localeCompare(b.data))
    .map(e => {
      const p = pontos.find(x => x.funcionarioId === fid && x.data === e.data)
      const just = ausenciaAprovada(sols, fid, e.data)
      const previsto = e.folga ? 0 : duracao(e.entrada, e.saida)
      const base = { data: e.data, previsto, ponto: p, atrasoMin: 0 }
      if (e.folga || p?.status === 'folga') return { ...base, previsto: 0, trabalhado: 0, saldo: 0, situacao: 'folga' as const }
      if (just) return { ...base, trabalhado: previsto, saldo: 0, situacao: 'justificada' as const, justificativa: just.tipo }
      if (e.data > hoje) return { ...base, trabalhado: 0, saldo: 0, situacao: 'futuro' as const }
      if (!p?.entradaReal) {
        if (e.data === hoje) return { ...base, trabalhado: 0, saldo: 0, situacao: 'aberto' as const }
        return { ...base, trabalhado: 0, saldo: -previsto, situacao: 'falta' as const }
      }
      if (!p.saidaReal) return { ...base, trabalhado: 0, saldo: 0, situacao: 'aberto' as const }
      const intervalo = p.intervaloInicio && p.intervaloFim ? duracao(p.intervaloInicio, p.intervaloFim) : 0
      const trabalhado = duracao(p.entradaReal, p.saidaReal) - intervalo
      let saldo = trabalhado - previsto
      if (Math.abs(saldo) <= TOLERANCIA_MIN) saldo = 0
      const atraso = toMin(p.entradaReal) - toMin(e.entrada)
      return { ...base, trabalhado, saldo, atrasoMin: atraso > TOLERANCIA_MIN && atraso < 12 * 60 ? atraso : 0, situacao: 'normal' as const }
    })
}

export interface ItemHolerite { codigo: string; descricao: string; referencia: string; valor: number }
export interface Holerite {
  proventos: ItemHolerite[]
  descontos: ItemHolerite[]
  totalProventos: number
  totalDescontos: number
  liquido: number
  baseINSS: number
  baseFGTS: number
  fgts: number
  baseIRRF: number
  parcial: boolean
  resumo: { faltas: number; justificadas: number; atrasoMin: number; extraMin: number; trabalhadoMin: number }
}

export function calcularHolerite(fid: string, mes: string, pontos: PontoCompleto[], sols: Solicitacao[]): Holerite | null {
  const c = contratoDe(fid)
  if (!c) return null
  const linhas = espelhoMensal(fid, mes, pontos, sols)
  const valorHora = c.salarioBase / c.cargaMensal
  const valorDia = c.salarioBase / 30

  const faltas = linhas.filter(l => l.situacao === 'falta')
  const justificadas = linhas.filter(l => l.situacao === 'justificada').length
  const atrasoMin = linhas.reduce((s, l) => s + l.atrasoMin, 0)
  const extraMin = linhas.reduce((s, l) => s + Math.max(0, l.saldo), 0)
  const trabalhadoMin = linhas.reduce((s, l) => s + l.trabalhado, 0)

  // DSR perdido: 1 dia por semana com falta injustificada
  const semanasComFalta = new Set(faltas.map(f => {
    const d = new Date(f.data + 'T12:00:00')
    d.setDate(d.getDate() - d.getDay())
    return d.toISOString().split('T')[0]
  })).size

  const proventos: ItemHolerite[] = [
    { codigo: '001', descricao: 'Salário base', referencia: `${c.cargaMensal}h`, valor: c.salarioBase },
  ]
  const valorHE = round2((extraMin / 60) * valorHora * (1 + ADICIONAL_HE))
  if (valorHE > 0) proventos.push({ codigo: '010', descricao: `Horas extras ${ADICIONAL_HE * 100}%`, referencia: fmtRef(extraMin), valor: valorHE })

  const descontosPonto: ItemHolerite[] = []
  if (faltas.length) descontosPonto.push({ codigo: '201', descricao: 'Faltas injustificadas', referencia: `${faltas.length}d`, valor: round2(faltas.length * valorDia) })
  if (semanasComFalta) descontosPonto.push({ codigo: '202', descricao: 'DSR s/ faltas', referencia: `${semanasComFalta}d`, valor: round2(semanasComFalta * valorDia) })
  if (atrasoMin) descontosPonto.push({ codigo: '203', descricao: 'Atrasos', referencia: fmtRef(atrasoMin), valor: round2((atrasoMin / 60) * valorHora) })

  const totalProventos = round2(proventos.reduce((s, p) => s + p.valor, 0))
  const descPonto = descontosPonto.reduce((s, d) => s + d.valor, 0)
  const baseINSS = round2(Math.max(0, totalProventos - descPonto))
  const inss = calcINSS(baseINSS)
  const irrf = calcIRRF(baseINSS, inss, c.dependentes)
  const vt = c.valeTransporte > 0 ? round2(Math.min(c.valeTransporte, c.salarioBase * 0.06)) : 0

  const descontos: ItemHolerite[] = [
    ...descontosPonto,
    { codigo: '301', descricao: 'INSS', referencia: 'Tabela progressiva', valor: inss },
  ]
  if (irrf > 0) descontos.push({ codigo: '302', descricao: 'IRRF', referencia: `${c.dependentes} dep.`, valor: irrf })
  if (vt > 0) descontos.push({ codigo: '401', descricao: 'Vale-transporte', referencia: '6%', valor: vt })
  if (c.planoSaude > 0) descontos.push({ codigo: '402', descricao: 'Plano de saúde', referencia: 'Coparticipação', valor: c.planoSaude })

  const totalDescontos = round2(descontos.reduce((s, d) => s + d.valor, 0))
  return {
    proventos, descontos, totalProventos, totalDescontos,
    liquido: round2(totalProventos - totalDescontos),
    baseINSS, baseFGTS: baseINSS, fgts: round2(baseINSS * 0.08),
    baseIRRF: round2(baseINSS - inss),
    parcial: mes === hojeISO().slice(0, 7),
    resumo: { faltas: faltas.length, justificadas, atrasoMin, extraMin, trabalhadoMin },
  }
}

function fmtRef(min: number) {
  return `${Math.floor(min / 60)}:${String(Math.round(min % 60)).padStart(2, '0')}`
}

/** Meses disponíveis nos dados (YYYY-MM), mais recente primeiro. */
export function mesesDisponiveis(): string[] {
  return [...new Set(escalas.map(e => e.data.slice(0, 7)))].sort().reverse()
}

export const nomeMes = (mes: string) => {
  const t = new Date(mes + '-15T12:00:00').toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })
  return t.charAt(0).toUpperCase() + t.slice(1)
}
