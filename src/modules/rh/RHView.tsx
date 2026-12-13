import { useState } from 'react'
import { Tabs } from '../../lib/ui'
import PainelPresenca from './PainelPresenca'
import EscalasEditor from './EscalasEditor'
import BaterPonto from './BaterPonto'
import Ocorrencias from './Ocorrencias'
import Equipe from './Equipe'

type Aba = 'presenca' | 'escalas' | 'ponto' | 'ocorrencias' | 'equipe'

export default function RHView() {
  const [aba, setAba] = useState<Aba>('presenca')
  return (
    <div>
      <Tabs value={aba} onChange={setAba} items={[
        ['presenca', 'Quem veio / quem faltou'], ['escalas', 'Escalas'], ['ponto', 'Bater ponto'],
        ['ocorrencias', 'Atestados & ocorrências'], ['equipe', 'Equipe'],
      ]} />
      {aba === 'presenca' && <PainelPresenca />}
      {aba === 'escalas' && <EscalasEditor />}
      {aba === 'ponto' && <BaterPonto />}
      {aba === 'ocorrencias' && <Ocorrencias />}
      {aba === 'equipe' && <Equipe />}
    </div>
  )
}
