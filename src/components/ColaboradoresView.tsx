import { useState } from 'react'
import { funcionarios } from '../data/mockData'
import { useSolicitacoes, diasEntre } from '../data/rhStore'
import { brl, contratoDe, saldoFeriasBase } from '../data/rhData'
import { Avatar, Badge, Card, PageHeader, Stat, fmtData, inputStyle } from './ui'

function tempoDeCasa(admissao: string) {
  const a = new Date(admissao + 'T12:00:00')
  const h = new Date()
  let meses = (h.getFullYear() - a.getFullYear()) * 12 + (h.getMonth() - a.getMonth())
  if (h.getDate() < a.getDate()) meses--
  const anos = Math.floor(meses / 12)
  const m = meses % 12
  return `${anos ? `${anos}a ` : ''}${m}m`
}

export default function ColaboradoresView() {
  const { lista } = useSolicitacoes()
  const [busca, setBusca] = useState('')
  const [unidade, setUnidade] = useState('todas')
  const unidades = [...new Set(funcionarios.map(f => f.unidade))]

  const visiveis = funcionarios.filter(f =>
    (unidade === 'todas' || f.unidade === unidade) &&
    (f.nome + f.cargo).toLowerCase().includes(busca.toLowerCase()))

  const folhaTotal = funcionarios.reduce((s, f) => s + (contratoDe(f.id)?.salarioBase ?? 0), 0)
  const encargos = folhaTotal * 0.08 // FGTS
  const beneficios = funcionarios.reduce((s, f) => { const c = contratoDe(f.id); return s + (c ? c.valeRefeicao + c.valeTransporte : 0) }, 0)

  return (
    <div>
      <PageHeader
        title="Colaboradores"
        subtitle="Cadastro, contrato, benefícios e situação de cada colaborador"
        actions={<>
          <input placeholder="Buscar nome ou cargo…" value={busca} onChange={e => setBusca(e.target.value)} style={{ ...inputStyle, width: 220 }} />
          <select value={unidade} onChange={e => setUnidade(e.target.value)} style={{ ...inputStyle, width: 'auto' }}>
            <option value="todas">Todas as unidades</option>
            {unidades.map(u => <option key={u}>{u}</option>)}
          </select>
        </>}
      />

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 14, marginBottom: 24 }}>
        <Stat label="Colaboradores ativos" value={funcionarios.length} />
        <Stat label="Folha bruta mensal" value={brl(folhaTotal)} />
        <Stat label="FGTS mensal (8%)" value={brl(encargos)} />
        <Stat label="Benefícios (VR + VT)" value={brl(beneficios)} />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 16 }}>
        {visiveis.map(f => {
          const c = contratoDe(f.id)!
          const usadas = lista.filter(s => s.funcionarioId === f.id && s.tipo === 'ferias' && s.status === 'aprovada').reduce((t, s) => t + diasEntre(s.inicio, s.fim), 0)
          const saldo = saldoFeriasBase(c) - usadas
          const hoje = new Date().toISOString().split('T')[0]
          const ausente = lista.find(s => s.funcionarioId === f.id && s.status === 'aprovada' && s.tipo !== 'troca_turno' && s.inicio <= hoje && hoje <= s.fim)
          const pend = lista.filter(s => s.funcionarioId === f.id && s.status === 'pendente').length
          return (
            <Card key={f.id}>
              <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 14 }}>
                <Avatar fid={f.id} size={44} />
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 700 }}>{f.nome}</div>
                  <div style={{ fontSize: 12, color: 'var(--muted)' }}>{f.cargo} · {f.unidade}</div>
                </div>
                {ausente ? <Badge color="#6366f1">Ausente</Badge> : <Badge color="#22c55e">Ativo</Badge>}
              </div>
              <dl style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px 12px', fontSize: 12 }}>
                <Item k="Matrícula" v={c.matricula} />
                <Item k="Contrato" v={`${c.contrato} · ${c.cargaMensal}h/mês`} />
                <Item k="Admissão" v={fmtData(c.admissao)} />
                <Item k="Tempo de casa" v={tempoDeCasa(c.admissao)} />
                <Item k="Salário base" v={brl(c.salarioBase)} />
                <Item k="Turno" v={f.turno} />
                <Item k="Vale-refeição" v={brl(c.valeRefeicao)} />
                <Item k="Vale-transporte" v={c.valeTransporte ? brl(c.valeTransporte) : 'Não optante'} />
                <Item k="Plano de saúde" v={c.planoSaude ? brl(c.planoSaude) : 'Não aderiu'} />
                <Item k="Dependentes" v={String(c.dependentes)} />
              </dl>
              <div style={{ display: 'flex', gap: 6, marginTop: 14, flexWrap: 'wrap' }}>
                <Badge color={saldo > 30 ? '#ef4444' : '#0ea5e9'}>Férias: {saldo} dias</Badge>
                {pend > 0 && <Badge color="#f59e0b">{pend} solicitação(ões) pendente(s)</Badge>}
              </div>
            </Card>
          )
        })}
      </div>
    </div>
  )
}

function Item({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <dt style={{ color: 'var(--muted)', fontSize: 10, textTransform: 'uppercase', marginBottom: 2 }}>{k}</dt>
      <dd style={{ fontWeight: 500, textTransform: k === 'Turno' ? 'capitalize' : 'none' }}>{v}</dd>
    </div>
  )
}
