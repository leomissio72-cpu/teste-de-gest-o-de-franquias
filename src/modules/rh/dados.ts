import { useCollection } from '../../lib/store'
import {
  seedColaboradores, seedEscalas, seedPontos,
  type Colaborador, type Escala, type Ponto, type Ocorrencia,
} from '../../lib/dominio'

export function useRH() {
  const colabs = useCollection<Colaborador>('rh_colaboradores', seedColaboradores)
  const escalas = useCollection<Escala>('rh_escalas', seedEscalas)
  const pontos = useCollection<Ponto>('rh_pontos', seedPontos)
  const ocorrencias = useCollection<Ocorrencia>('rh_ocorrencias', () => [])
  return { colabs, escalas, pontos, ocorrencias }
}
