import { useCollection } from '../lib/store'
import { seedProdutos, seedVendas, seedMesas, type Comanda, type Produto } from '../lib/dominio'

export function usePDV() {
  const produtos = useCollection<Produto>('pdvProdutos', seedProdutos)
  const comandas = useCollection<Comanda>('pdvComandas', seedVendas)
  const config = useCollection<{ id: string; quantidade: number }>('pdvConfig', seedMesas)
  return { produtos, comandas, qtdMesas: config.items[0]?.quantidade || 16, config }
}
