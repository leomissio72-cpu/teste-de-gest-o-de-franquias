import { useUnidades } from '../lib/estado'
import { useMemo, useState } from 'react'
import { useCollection, brl, isoDe } from '../lib/store'
import { Btn, Card, Field, Input, Kpi, Select, Titulo, grid } from '../lib/ui'
import {
  LINHAS, SEGMENTOS, avaliar, horasTrabalhadas, seedConfigUnidades, totalComanda,
  type ConfigUnidade, type Faixas, type Linha,
} from '../lib/dominio'
import { usePDV } from '../pdv/dados'
import { useRH } from '../rh/dados'

const PERIODOS: Record<string, { nome: string; faixa: () => [string, string] }> = {
  '30d': { nome: 'Últimos 30 dias', faixa: () => { const f = new Date(); const i = new Date(); i.setDate(i.getDate() - 29); return [isoDe(i), isoDe(f)] } },
  mes: { nome: 'Este mês', faixa: () => { const f = new Date(); return [isoDe(new Date(f.getFullYear(), f.getMonth(), 1)), isoDe(f)] } },
  passado: { nome: 'Mês passado', faixa: () => { const f = new Date(); return [isoDe(new Date(f.getFullYear(), f.getMonth() - 1, 1)), isoDe(new Date(f.getFullYear(), f.getMonth(), 0))] } },
  '60d': { nome: 'Últimos 60 dias', faixa: () => { const f = new Date(); const i = new Date(); i.setDate(i.getDate() - 59); return [isoDe(i), isoDe(f)] } },
}
const COR_AVAL = { bom: '#22c55e', ok: '#6366f1', atencao: '#ef4444', sem: '#64748b' }
const TXT_AVAL = { bom: 'Melhor que o mercado', ok: 'Dentro da faixa', atencao: 'Atenção', sem: 'Sem dados' }

export default function SegmentacaoView() {
  const UNIDADES = useUnidades()
  const cfgs = useCollection<ConfigUnidade>('segConfig', seedConfigUnidades)
  const { comandas } = usePDV()
  const { colabs, pontos } = useRH()
  const [unidade, setUnidade] = useState(UNIDADES[0])
  const [periodo, setPeriodo] = useState('30d')
  const [editFaixas, setEditFaixas] = useState(false)

  const cfg = cfgs.items.find(c => c.id === unidade) || { ...seedConfigUnidades()[0], id: unidade }
  const seg = SEGMENTOS[cfg.segmento] || SEGMENTOS.restaurante
  const faixas: Faixas = { ...seg.faixas, ...(cfg.faixasCustom || {}) } as Faixas
  const salvar = (p: Partial<ConfigUnidade>) => cfgs.upsert({ ...cfg, ...p })

  const r = useMemo(() => {
    const [ini, fim] = PERIODOS[periodo].faixa()
    const dias = Math.round((new Date(fim).getTime() - new Date(ini).getTime()) / 864e5) + 1
    const meses = dias / 30
    const fat = comandas.items.filter(c => c.status === 'fechada' && c.unidade === unidade && c.data >= ini && c.data <= fim)
      .reduce((s, c) => s + totalComanda(c), 0)
    const equipe = colabs.items.filter(c => c.unidade === unidade)
    const horas = pontos.items.filter(p => p.data >= ini && p.data <= fim)
      .reduce((s, p) => { const c = equipe.find(x => x.id === p.colabId); return c ? s + horasTrabalhadas(p) * c.valorHora : s }, 0)
    const v: Record<Linha, number> = {
      cmv: fat * cfg.cmvPct / 100,
      cmo: horas * (1 + cfg.encargosPct / 100),
      ocupacao: cfg.aluguelMes * meses,
      impostos: fat * cfg.impostosPct / 100,
      outras: cfg.outrasMes * meses,
      resultado: 0,
    }
    v.resultado = fat - v.cmv - v.cmo - v.ocupacao - v.impostos - v.outras
    const pct = Object.fromEntries((Object.keys(v) as Linha[]).map(k => [k, fat ? (v[k] / fat) * 100 : null])) as Record<Linha, number | null>
    return { fat, v, pct, ini, fim, folha: horas }
  }, [comandas.items, colabs.items, pontos.items, unidade, periodo, cfg])

  const avals = (Object.keys(LINHAS) as Linha[]).map(l => avaliar(l, r.pct[l], faixas[l]))
  const nAtencao = avals.filter(a => a === 'atencao').length

  // Ranking de unidades (mesmo segmento)
  const ranking = UNIDADES.map(u => {
    const fat = comandas.items.filter(c => c.status === 'fechada' && c.unidade === u && c.data >= r.ini && c.data <= r.fim).reduce((s, c) => s + totalComanda(c), 0)
    const n = comandas.items.filter(c => c.status === 'fechada' && c.unidade === u && c.data >= r.ini && c.data <= r.fim).length
    return { u, fat, ticket: n ? fat / n : 0, seg: SEGMENTOS[cfgs.items.find(c => c.id === u)?.segmento || 'restaurante']?.rotulo }
  }).sort((a, b) => b.fat - a.fat)

  return (
    <div>
      <Titulo t="Segmentação" s="Compare custos e resultado da unidade com as faixas de referência do segmento (% do faturamento)"
        acoes={<>
          <Field label="Unidade"><Select value={unidade} onChange={e => setUnidade(e.target.value)}>{UNIDADES.map(u => <option key={u}>{u}</option>)}</Select></Field>
          <Field label="Segmento"><Select value={cfg.segmento} onChange={e => salvar({ segmento: e.target.value, faixasCustom: undefined })}>
            {Object.entries(SEGMENTOS).map(([k, s]) => <option key={k} value={k}>{s.rotulo}</option>)}
          </Select></Field>
          <Field label="Período"><Select value={periodo} onChange={e => setPeriodo(e.target.value)}>
            {Object.entries(PERIODOS).map(([k, p]) => <option key={k} value={k}>{p.nome}</option>)}
          </Select></Field>
        </>} />

      <div style={{ ...grid(170), marginBottom: 16 }}>
        <Kpi label="Faturamento (PDV)" valor={brl(r.fat)} cor="var(--green)" sub={`${new Date(r.ini + 'T12:00').toLocaleDateString('pt-BR')} a ${new Date(r.fim + 'T12:00').toLocaleDateString('pt-BR')}`} />
        <Kpi label="Folha (ponto × valor/hora)" valor={brl(r.v.cmo)} sub={`base ${brl(r.folha)} + ${cfg.encargosPct}% encargos`} />
        <Kpi label="Resultado estimado" valor={brl(r.v.resultado)} cor={r.v.resultado >= 0 ? 'var(--green)' : 'var(--red)'} sub={r.pct.resultado != null ? `${r.pct.resultado.toFixed(1)}% do faturamento` : ''} />
        <Kpi label="Indicadores em atenção" valor={nAtencao} cor={nAtencao ? 'var(--red)' : 'var(--green)'} sub={`segmento ${seg.rotulo}`} />
      </div>

      <Card style={{ marginBottom: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
          <h3 style={{ fontSize: 15 }}>Comparação com o segmento</h3>
          <Btn v="ghost" onClick={() => setEditFaixas(v => !v)}>{editFaixas ? 'Concluir' : 'Ajustar faixas de referência'}</Btn>
        </div>
        <div style={grid(280)}>
          {(Object.keys(LINHAS) as Linha[]).map((l, i) => {
            const f = faixas[l]; const pct = r.pct[l]; const a = avals[i]
            const escala = Math.max(60, f.max * 1.6, (pct || 0) * 1.1)
            return (
              <div key={l} style={{ background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 10, padding: 12 }}>
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>{LINHAS[l]}</div>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, margin: '4px 0 8px' }}>
                  <span style={{ fontSize: 22, fontWeight: 800, color: COR_AVAL[a] }}>{pct != null ? pct.toFixed(1) + '%' : '—'}</span>
                  <span style={{ fontSize: 12, color: 'var(--muted)' }}>{brl(r.v[l])}</span>
                </div>
                {/* régua: faixa de referência + marcador */}
                <div style={{ position: 'relative', height: 10, background: 'var(--surface2)', borderRadius: 5 }}>
                  <div style={{ position: 'absolute', left: `${(Math.max(0, f.min) / escala) * 100}%`, width: `${((f.max - f.min) / escala) * 100}%`, top: 0, bottom: 0, background: '#6366f155', borderRadius: 5 }} />
                  {pct != null && <div style={{ position: 'absolute', left: `calc(${Math.min(100, Math.max(0, pct / escala * 100))}% - 2px)`, top: -3, width: 4, height: 16, background: COR_AVAL[a], borderRadius: 2 }} />}
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--muted)', marginTop: 6 }}>
                  <span>Mercado: {f.min}% – {f.max}%</span><span style={{ color: COR_AVAL[a], fontWeight: 600 }}>{TXT_AVAL[a]}</span>
                </div>
                {editFaixas && <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
                  <Input type="number" value={f.min} onChange={e => salvar({ faixasCustom: { ...(cfg.faixasCustom || {}), [l]: { ...f, min: Number(e.target.value) } } })} />
                  <Input type="number" value={f.max} onChange={e => salvar({ faixasCustom: { ...(cfg.faixasCustom || {}), [l]: { ...f, max: Number(e.target.value) } } })} />
                </div>}
              </div>
            )
          })}
        </div>
        <p style={{ fontSize: 11, color: 'var(--muted)', marginTop: 10 }}>
          Faturamento vem das vendas fechadas no PDV; mão de obra vem das horas batidas no ponto (RH) × valor/hora. As faixas são referências de mercado do segmento{cfg.faixasCustom ? ', ajustadas para esta unidade' : ''}.
        </p>
      </Card>

      <div style={grid(320, 14)}>
        <Card>
          <h3 style={{ fontSize: 15, marginBottom: 12 }}>Premissas da unidade</h3>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <Field label="CMV (% do faturamento)"><Input type="number" value={cfg.cmvPct} onChange={e => salvar({ cmvPct: Number(e.target.value) })} /></Field>
            <Field label="Impostos (%)"><Input type="number" value={cfg.impostosPct} onChange={e => salvar({ impostosPct: Number(e.target.value) })} /></Field>
            <Field label="Aluguel + condomínio + IPTU (R$/mês)"><Input type="number" value={cfg.aluguelMes} onChange={e => salvar({ aluguelMes: Number(e.target.value) })} /></Field>
            <Field label="Outras despesas (R$/mês)"><Input type="number" value={cfg.outrasMes} onChange={e => salvar({ outrasMes: Number(e.target.value) })} /></Field>
            <Field label="Encargos sobre folha (%)"><Input type="number" value={cfg.encargosPct} onChange={e => salvar({ encargosPct: Number(e.target.value) })} /></Field>
          </div>
        </Card>
        <Card>
          <h3 style={{ fontSize: 15, marginBottom: 12 }}>Ranking das unidades no período</h3>
          {ranking.map((x, i) => (
            <div key={x.u} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid var(--border)', fontSize: 13, fontWeight: x.u === unidade ? 700 : 400 }}>
              <span>{i + 1}. {x.u} <span style={{ color: 'var(--muted)', fontSize: 11 }}>· {x.seg}</span></span>
              <span>{brl(x.fat)} <span style={{ color: 'var(--muted)', fontSize: 11 }}>· ticket {brl(x.ticket)}</span></span>
            </div>
          ))}
        </Card>
      </div>
    </div>
  )
}
