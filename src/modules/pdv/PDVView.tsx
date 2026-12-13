import { useState } from 'react'
import { Tabs } from '../../lib/ui'
import Caixa from './Caixa'
import Vendas from './Vendas'
import Cardapio from './Cardapio'

type Aba = 'caixa' | 'vendas' | 'cardapio'
export default function PDVView() {
  const [aba, setAba] = useState<Aba>('caixa')
  return (
    <div>
      <Tabs value={aba} onChange={setAba} items={[['caixa', 'Caixa / Comandas'], ['vendas', 'Vendas & fechamento'], ['cardapio', 'Cardápio (produtos)']]} />
      {aba === 'caixa' && <Caixa />}
      {aba === 'vendas' && <Vendas />}
      {aba === 'cardapio' && <Cardapio />}
    </div>
  )
}
