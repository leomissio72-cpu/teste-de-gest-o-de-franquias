import { useCollection } from '../lib/store'
import {
  seedColaboradores, seedEscalas, seedPontos,
  type Colaborador, type Escala, type Ponto, type Ocorrencia,
} from '../lib/dominio'

export function useRH() {
  const colabs = useCollection<Colaborador>('rhColaboradores', seedColaboradores)
  const escalas = useCollection<Escala>('rhEscalas', seedEscalas)
  const pontos = useCollection<Ponto>('rhPontos', seedPontos)
  const ocorrencias = useCollection<Ocorrencia>('rhOcorrencias', () => [])
  return { colabs, escalas, pontos, ocorrencias }
}
