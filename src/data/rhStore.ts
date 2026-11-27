// Estado persistente (localStorage) compartilhado entre as telas de RH.
// Batidas e solicitações ficam salvas no navegador — nada que o usuário registra é perdido ao recarregar.
import { useEffect, useState } from 'react'
import { registrosPonto, RegistroPonto } from './mockData'

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

function save(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* armazenamento indisponível: segue só em memória */
  }
}

/** Hook de estado sincronizado com localStorage e entre componentes abertos. */
function usePersisted<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => load(key, initial))
  useEffect(() => {
    const onChange = (e: Event) => {
      if ((e as CustomEvent).detail === key) setValue(load(key, initial))
    }
    window.addEventListener('rh-store', onChange)
    return () => window.removeEventListener('rh-store', onChange)
  }, [key])
  const update = (fn: (prev: T) => T) => {
    setValue(prev => {
      const next = fn(prev)
      save(key, next)
      queueMicrotask(() => window.dispatchEvent(new CustomEvent('rh-store', { detail: key })))
      return next
    })
  }
  return [value, update] as const
}

// ---------- Batidas de ponto ----------
export interface Batida {
  entradaReal?: string | null
  intervaloInicio?: string | null
  intervaloFim?: string | null
  saidaReal?: string | null
  status?: RegistroPonto['status']
  observacao?: string
}
type MapaBatidas = Record<string, Batida> // chave: funcionarioId|data

export const chave = (fid: string, data: string) => `${fid}|${data}`

export interface PontoCompleto extends RegistroPonto {
  intervaloInicio?: string | null
  intervaloFim?: string | null
}

/** Registros base (mock) + batidas feitas pelo usuário sobrepostas. */
export function usePontos() {
  const [batidas, setBatidas] = usePersisted<MapaBatidas>('rh.batidas', {})
  const pontos: PontoCompleto[] = registrosPonto.map(p => {
    const b = batidas[chave(p.funcionarioId, p.data)]
    return b ? { ...p, ...b } as PontoCompleto : p
  })
  const registrar = (fid: string, data: string, patch: Batida) =>
    setBatidas(prev => ({ ...prev, [chave(fid, data)]: { ...prev[chave(fid, data)], ...patch } }))
  return { pontos, registrar }
}

// ---------- Solicitações (folga, férias, atestado, abono, troca) ----------
export type TipoSolicitacao = 'folga' | 'ferias' | 'atestado' | 'abono' | 'troca_turno'
export type StatusSolicitacao = 'pendente' | 'aprovada' | 'recusada'

export interface Solicitacao {
  id: string
  funcionarioId: string
  tipo: TipoSolicitacao
  inicio: string
  fim: string
  motivo: string
  status: StatusSolicitacao
  criadaEm: string
  respostaGestor?: string
}

function isoOffset(dias: number) {
  const d = new Date()
  d.setDate(d.getDate() + dias)
  return d.toISOString().split('T')[0]
}

const solicitacoesIniciais: Solicitacao[] = [
  { id: 's1', funcionarioId: 'f1', tipo: 'folga', inicio: isoOffset(5), fim: isoOffset(5), motivo: 'Consulta médica do filho', status: 'pendente', criadaEm: isoOffset(-1) },
  { id: 's2', funcionarioId: 'f3', tipo: 'ferias', inicio: isoOffset(20), fim: isoOffset(34), motivo: 'Férias programadas', status: 'aprovada', criadaEm: isoOffset(-10), respostaGestor: 'Aprovado. Bom descanso!' },
  { id: 's3', funcionarioId: 'f4', tipo: 'atestado', inicio: isoOffset(-3), fim: isoOffset(-3), motivo: 'Atestado médico (CID informado ao RH)', status: 'aprovada', criadaEm: isoOffset(-3) },
  { id: 's4', funcionarioId: 'f2', tipo: 'troca_turno', inicio: isoOffset(3), fim: isoOffset(3), motivo: 'Trocar tarde por manhã com Elena', status: 'pendente', criadaEm: isoOffset(0) },
]

export function useSolicitacoes() {
  const [lista, setLista] = usePersisted<Solicitacao[]>('rh.solicitacoes', solicitacoesIniciais)
  const criar = (s: Omit<Solicitacao, 'id' | 'status' | 'criadaEm'>) =>
    setLista(prev => [{ ...s, id: `s${Date.now()}`, status: 'pendente', criadaEm: isoOffset(0) }, ...prev])
  const responder = (id: string, status: StatusSolicitacao, respostaGestor?: string) =>
    setLista(prev => prev.map(s => (s.id === id ? { ...s, status, respostaGestor } : s)))
  const cancelar = (id: string) => setLista(prev => prev.filter(s => s.id !== id))
  return { lista, criar, responder, cancelar }
}

/** Solicitação aprovada que cobre a data (folga/férias/atestado/abono justificam ausência). */
export function ausenciaAprovada(lista: Solicitacao[], fid: string, data: string) {
  return lista.find(
    s => s.funcionarioId === fid && s.status === 'aprovada' && s.tipo !== 'troca_turno' && s.inicio <= data && data <= s.fim,
  )
}

export function diasEntre(inicio: string, fim: string) {
  return Math.round((new Date(fim + 'T12:00:00').getTime() - new Date(inicio + 'T12:00:00').getTime()) / 86400000) + 1
}
