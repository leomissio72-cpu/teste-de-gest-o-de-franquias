import { useUnidades } from '../lib/estado'
import { useMemo, useState } from 'react'
import { usePDV } from './dados'
import { Badge, Card, Field, Input, Kpi, Select, Titulo, grid, td, th } from '../lib/ui'
import { brl, hojeISO } from '../lib/store'
import { FORMAS, totalComanda, type FormaPagamento } from '../lib/dominio'
import { rotulo } from './Caixa'

export default function Vendas() {
  const UNIDADES = useUnidades()
  const { comandas } = usePDV()
  const [data, setData] = useState(hojeISO())
  const [unidade, setUnidade] = useState('todas')
  const lista = comandas.items.filter(c => c.data === data && c.status !== 'aberta' && (unidade === 'todas' || c.unidade === unidade))
  const fechadas = lista.filter(c => c.status === 'fechada')
  const total = fechadas.reduce((s, c) => s + totalComanda(c), 0)
  const porForma = useMemo(() => {
    const m: Partial<Record<FormaPagamento, number>> = {}
    fechadas.forEach(c => c.pagamentos.forEach(p => { m[p.forma] = (m[p.forma] || 0) + p.valor }))
    return m
  }, [fechadas])
  const top = useMemo(() => {
    const m = new Map<string, { q: number; v: number }>()
    fechadas.forEach(c => c.itens.forEach(i => { const x = m.get(i.nome) || { q: 0, v: 0 }; x.q += i.qtd; x.v += i.qtd * i.preco; m.set(i.nome, x) }))
    return [...m.entries()].sort((a, b) => b[1].v - a[1].v).slice(0, 8)
  }, [fechadas])
  const taxa = fechadas.reduce((s, c) => s + (c.taxaServico ? c.itens.reduce((a, i) => a + i.preco * i.qtd, 0) * 0.1 : 0), 0)

  return (
    <div>
      <Titulo t="Vendas & fechamento de caixa" s="Resumo do dia por forma de pagamento, produtos mais vendidos e histórico"
        acoes={<>
          <Field label="Data"><Input type="date" value={data} onChange={e => setData(e.target.value)} /></Field>
          <Field label="Unidade"><Select value={unidade} onChange={e => setUnidade(e.target.value)}><option value="todas">Todas</option>{UNIDADES.map(u => <option key={u}>{u}</option>)}</Select></Field>
        </>} />
      <div style={{ ...grid(160), marginBottom: 16 }}>
        <Kpi label="Faturamento" valor={brl(total)} cor="var(--green)" />
        <Kpi label="Vendas" valor={fechadas.length} />
        <Kpi label="Ticket médio" valor={brl(fechadas.length ? total / fechadas.length : 0)} />
        <Kpi label="Taxa de serviço" valor={brl(taxa)} />
        <Kpi label="Canceladas" valor={lista.length - fechadas.length} cor="var(--red)" />
      </div>
      <div style={{ ...grid(300, 14), marginBottom: 16 }}>
        <Card>
          <h3 style={{ fontSize: 14, marginBottom: 10 }}>Por forma de pagamento</h3>
          {(Object.keys(FORMAS) as FormaPagamento[]).map(f => (
            <div key={f} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid var(--border)', fontSize: 13 }}>
              <span>{FORMAS[f]}</span><b>{brl(porForma[f] || 0)}</b>
            </div>
          ))}
        </Card>
        <Card>
          <h3 style={{ fontSize: 14, marginBottom: 10 }}>Mais vendidos</h3>
          {top.map(([n, x]) => (
            <div key={n} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid var(--border)', fontSize: 13 }}>
              <span>{x.q}× {n}</span><b>{brl(x.v)}</b>
            </div>
          ))}
          {!top.length && <div style={{ color: 'var(--muted)', fontSize: 13 }}>Sem vendas.</div>}
        </Card>
      </div>
      <Card style={{ padding: 0, overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead><tr><th style={th}>Hora</th><th style={th}>Origem</th><th style={th}>Unidade</th><th style={th}>Itens</th><th style={th}>Pagamento</th><th style={th}>Total</th><th style={th}>Status</th></tr></thead>
          <tbody>
            {[...lista].sort((a, b) => (b.fechadaEm || '').localeCompare(a.fechadaEm || '')).slice(0, 200).map(c => (
              <tr key={c.id}>
                <td style={td}>{c.fechadaEm ? new Date(c.fechadaEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '—'}</td>
                <td style={td}>{rotulo(c)}</td><td style={td}>{c.unidade}</td>
                <td style={{ ...td, fontSize: 12, color: 'var(--muted)', maxWidth: 260 }}>{c.itens.map(i => `${i.qtd}× ${i.nome}`).join(', ')}</td>
                <td style={td}>{c.pagamentos.map(p => FORMAS[p.forma]).join(' + ') || '—'}</td>
                <td style={td}><b>{brl(totalComanda(c))}</b></td>
                <td style={td}><Badge cor={c.status === 'fechada' ? '#22c55e' : '#ef4444'}>{c.status}</Badge></td>
              </tr>
            ))}
            {!lista.length && <tr><td style={{ ...td, color: 'var(--muted)' }} colSpan={7}>Nenhuma venda nesta data.</td></tr>}
          </tbody>
        </table>
      </Card>
    </div>
  )
}
