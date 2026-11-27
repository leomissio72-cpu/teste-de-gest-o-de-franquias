// Dados contratuais e regras de RH (demonstração).
// ATENÇÃO: tabelas de INSS/IRRF são de referência e devem ser validadas pelo contador
// antes de uso real. Ficam centralizadas aqui para facilitar atualização anual.

export interface DadosContratuais {
  funcionarioId: string
  matricula: string
  admissao: string // YYYY-MM-DD
  salarioBase: number
  cargaMensal: number // horas/mês (CLT 44h = 220h)
  dependentes: number
  valeTransporte: number // custo mensal do VT (desconto limitado a 6% do salário)
  valeRefeicao: number // crédito mensal
  planoSaude: number // desconto mensal do colaborador
  contrato: 'CLT' | 'Estágio' | 'Intermitente'
  pin: string
  feriasGozadas: number // dias de férias já gozados antes do sistema
}

export const dadosContratuais: DadosContratuais[] = [
  { funcionarioId: 'f1', matricula: '0001', admissao: '2022-03-14', salarioBase: 1850, cargaMensal: 220, dependentes: 1, valeTransporte: 220, valeRefeicao: 550, planoSaude: 89.9, contrato: 'CLT', pin: '1111', feriasGozadas: 90 },
  { funcionarioId: 'f2', matricula: '0002', admissao: '2023-08-01', salarioBase: 1950, cargaMensal: 220, dependentes: 0, valeTransporte: 198, valeRefeicao: 550, planoSaude: 0, contrato: 'CLT', pin: '2222', feriasGozadas: 60 },
  { funcionarioId: 'f3', matricula: '0003', admissao: '2019-11-04', salarioBase: 3800, cargaMensal: 220, dependentes: 2, valeTransporte: 0, valeRefeicao: 750, planoSaude: 149.9, contrato: 'CLT', pin: '3333', feriasGozadas: 180 },
  { funcionarioId: 'f4', matricula: '0004', admissao: '2024-02-19', salarioBase: 2100, cargaMensal: 220, dependentes: 0, valeTransporte: 242, valeRefeicao: 550, planoSaude: 89.9, contrato: 'CLT', pin: '4444', feriasGozadas: 30 },
  { funcionarioId: 'f5', matricula: '0005', admissao: '2025-01-06', salarioBase: 1850, cargaMensal: 220, dependentes: 0, valeTransporte: 220, valeRefeicao: 550, planoSaude: 0, contrato: 'CLT', pin: '5555', feriasGozadas: 0 },
]

export function contratoDe(id: string): DadosContratuais | undefined {
  return dadosContratuais.find(d => d.funcionarioId === id)
}

// ---------- Tabelas de referência (configuráveis) ----------
export const TABELA_INSS = [
  { ate: 1518.0, aliquota: 0.075 },
  { ate: 2793.88, aliquota: 0.09 },
  { ate: 4190.83, aliquota: 0.12 },
  { ate: 8157.41, aliquota: 0.14 },
]

export const TABELA_IRRF = [
  { ate: 2428.8, aliquota: 0, deducao: 0 },
  { ate: 2826.65, aliquota: 0.075, deducao: 182.16 },
  { ate: 3751.05, aliquota: 0.15, deducao: 394.16 },
  { ate: 4664.68, aliquota: 0.225, deducao: 675.49 },
  { ate: Infinity, aliquota: 0.275, deducao: 908.73 },
]
export const DEDUCAO_DEPENDENTE = 189.59
export const DESCONTO_SIMPLIFICADO = 607.2
export const ADICIONAL_HE = 0.5 // 50%
export const TOLERANCIA_MIN = 10 // CLT art. 58 §1º: até 10 min/dia não são computados

export function calcINSS(base: number): number {
  let restante = base
  let anterior = 0
  let total = 0
  for (const faixa of TABELA_INSS) {
    if (restante <= 0) break
    const teto = faixa.ate - anterior
    const parcela = Math.min(restante, teto)
    total += parcela * faixa.aliquota
    restante -= parcela
    anterior = faixa.ate
  }
  return round2(total)
}

export function calcIRRF(baseBruta: number, inss: number, dependentes: number): number {
  const legal = baseBruta - inss - dependentes * DEDUCAO_DEPENDENTE
  const simplificada = baseBruta - DESCONTO_SIMPLIFICADO
  const base = Math.min(legal, simplificada) // usa o mais vantajoso
  const faixa = TABELA_IRRF.find(f => base <= f.ate)!
  return round2(Math.max(0, base * faixa.aliquota - faixa.deducao))
}

export function round2(n: number) {
  return Math.round(n * 100) / 100
}

export const brl = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

// ---------- Utilidades de horário ----------
export function toMin(h: string): number {
  const [hh, mm] = h.split(':').map(Number)
  return hh * 60 + mm
}

/** Duração em minutos entre dois horários, tratando virada de meia-noite. */
export function duracao(inicio: string, fim: string): number {
  let d = toMin(fim) - toMin(inicio)
  if (d < 0) d += 24 * 60
  return d
}

export function fmtHoras(min: number): string {
  const sinal = min < 0 ? '-' : ''
  const a = Math.abs(Math.round(min))
  return `${sinal}${Math.floor(a / 60)}h${String(a % 60).padStart(2, '0')}`
}

/** Dias de férias adquiridos: 30 por período aquisitivo completo de 12 meses. */
export function feriasAdquiridas(admissao: string, hoje = new Date()): number {
  const a = new Date(admissao + 'T12:00:00')
  const meses = (hoje.getFullYear() - a.getFullYear()) * 12 + (hoje.getMonth() - a.getMonth()) - (hoje.getDate() < a.getDate() ? 1 : 0)
  return Math.floor(meses / 12) * 30
}

/** Saldo de férias antes das solicitações aprovadas no sistema. */
export function saldoFeriasBase(c: DadosContratuais, hoje = new Date()): number {
  return feriasAdquiridas(c.admissao, hoje) - c.feriasGozadas
}
