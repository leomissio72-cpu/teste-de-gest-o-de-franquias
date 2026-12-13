import { useCollection } from '../../lib/store'
import { seedProdutos, seedVendas, seedMesas, type Comanda, type Produto } from '../../lib/dominio'

export function usePDV() {
  const produtos = useCollection<Produto>('pdv_produtos', seedProdutos)
  const comandas = useCollection<Comanda>('pdv_comandas', seedVendas)
  const config = useCollection<{ id: string; quantidade: number }>('pdv_config', seedMesas)
  return { produtos, comandas, qtdMesas: config.items[0]?.quantidade || 16, config }
}
