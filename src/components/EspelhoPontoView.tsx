import { useState } from 'react'
import { funcionarios } from '../data/mockData'
import { usePontos, useSolicitacoes } from '../data/rhStore'
import { LinhaEspelho, espelhoMensal, mesesDisponiveis, nomeMes } from '../data/folha'
import { fmtHoras } from '../data/rhData'
import { Badge, Btn, Card, FuncSelect, PageHeader, Stat, fmtDataCurta, inputStyle } from './ui'
import { tipoLabel } from './FolgasView'

const situacaoInfo: Record<LinhaEspelho['situacao'], { label: string; color: string }> = {
  normal: { label: 'Normal', color: '#22c55e' },
  falta: { label: 'Falta', color: '#ef4444' },
  justificada: { label: 'Justificada', color: '#0ea5e9' },
  folga: { label: 'Folga', color: '#6366f1' },
  aberto: { label: 'Em aberto', color: '#f59e0b' },
  futuro: { label: '—', color: '#94a3b8' },
}

export default function EspelhoPontoView() {
  const { pontos } = usePontos()
  const { lista } = useSolicitacoes()
  const meses = mesesDisponiveis()
  const [fid, setFid] = useState(funcionarios[0].id)
  const [mes, setMes] = useState(new Date().toISOString().slice(0, 7))

  const linhas = espelhoMensal(fid, mes, pontos, lista)
  const tot = linhas.reduce((a, l) => ({ prev: a.prev + l.previsto, trab: a.trab + l.trabalhado, saldo: a.saldo + l.saldo, atraso: a.atraso + l.atrasoMin }), { prev: 0, trab: 0, saldo: 0, atraso: 0 })
  // Banco de horas acumulado em todos os meses disponíveis
  const banco = meses.reduce((s, m) => s + espelhoMensal(fid, m, pontos, lista).reduce((t, l) => t + l.saldo, 0), 0)

  const bancoEquipe = funcionarios.map(f => ({
    f, saldo: meses.reduce((s, m) => s + espelhoMensal(f.id, m, pontos, lista).reduce((t, l) => t + l.saldo, 0), 0),
  }))

  return (
    <div>
      <PageHeader
        title="Espelho de Ponto e Banco de Horas"
        subtitle="Jornada prevista x realizada, saldo diário e acumulado"
        actions={<>
          <FuncSelect value={fid} onChange={setFid} />
          <select value={mes} onChange={e => setMes(e.target.value)} style={{ ...inputStyle, width: 'auto' }}>
            {meses.map(m => <option key={m} value={m}>{nomeMes(m)}</option>)}
          </select>
          <Btn onClick={() => window.print()}>🖨 Imprimir</Btn>
        </>}
      />

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 14, marginBottom: 20 }}>
        <Stat label="Horas previstas" value={fmtHoras(tot.prev)} />
        <Stat label="Horas trabalhadas" value={fmtHoras(tot.trab)} />
        <Stat label="Saldo do mês" value={fmtHoras(tot.saldo)} color={tot.saldo < 0 ? '#ef4444' : '#22c55e'} />
        <Stat label="Banco de horas total" value={fmtHoras(banco)} color={banco < 0 ? '#ef4444' : '#22c55e'} hint="Soma de todos os meses" />
        <Stat label="Atrasos no mês" value={fmtHoras(tot.atraso)} color={tot.atraso ? '#f59e0b' : 'var(--text)'} />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 280px', gap: 20, alignItems: 'start' }} className="grid-2">
        <Card style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, minWidth: 640 }}>
              <thead>
                <tr style={{ background: 'var(--surface2)', color: 'var(--muted)', textAlign: 'left' }}>
                  {['Dia', 'Entrada', 'Intervalo', 'Saída', 'Previsto', 'Trabalhado', 'Saldo', 'Situação'].map(t => (
                    <th key={t} style={{ padding: '10px 12px', fontSize: 11, textTransform: 'uppercase', fontWeight: 600 }}>{t}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {linhas.map(l => {
                  const s = situacaoInfo[l.situacao]
                  const p = l.ponto
                  return (
                    <tr key={l.data} style={{ borderTop: '1px solid var(--border)', opacity: l.situacao === 'futuro' ? 0.45 : 1 }}>
                      <td style={cell}>{fmtDataCurta(l.data)}</td>
                      <td style={cell}>{p?.entradaReal ?? '—'}</td>
                      <td style={cell}>{p?.intervaloInicio ? `${p.intervaloInicio}–${p.intervaloFim ?? '…'}` : '—'}</td>
                      <td style={cell}>{p?.saidaReal ?? '—'}</td>
                      <td style={cell}>{l.previsto ? fmtHoras(l.previsto) : '—'}</td>
                      <td style={cell}>{l.trabalhado ? fmtHoras(l.trabalhado) : '—'}</td>
                      <td style={{ ...cell, fontWeight: 600, color: l.saldo < 0 ? '#ef4444' : l.saldo > 0 ? '#22c55e' : 'var(--muted)' }}>
                        {l.saldo ? fmtHoras(l.saldo) : '0h00'}
                      </td>
                      <td style={cell}>
                        <Badge color={s.color}>{l.justificativa ? tipoLabel[l.justificativa as keyof typeof tipoLabel] : s.label}</Badge>
                        {l.atrasoMin > 0 && <span style={{ marginLeft: 6 }}><Badge color="#f59e0b">atraso {l.atrasoMin}min</Badge></span>}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </Card>

        <Card title="Banco de horas da equipe" style={{ }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {bancoEquipe.map(({ f, saldo }) => (
              <button key={f.id} onClick={() => setFid(f.id)} style={{
                display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 10px', borderRadius: 8,
                background: f.id === fid ? 'var(--surface2)' : 'transparent', color: 'var(--text)', fontSize: 13, textAlign: 'left',
              }}>
                <span>{f.nome}</span>
                <strong style={{ color: saldo < 0 ? '#ef4444' : '#22c55e', fontVariantNumeric: 'tabular-nums' }}>{fmtHoras(saldo)}</strong>
              </button>
            ))}
          </div>
          <p style={{ fontSize: 11, color: 'var(--muted)', marginTop: 12 }}>Tolerância de 10 min/dia (CLT art. 58 §1º). Ausências aprovadas não geram débito.</p>
        </Card>
      </div>
    </div>
  )
}

const cell = { padding: '9px 12px', whiteSpace: 'nowrap' as const }
