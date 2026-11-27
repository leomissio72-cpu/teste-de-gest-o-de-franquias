import { useState } from 'react'
import { funcionarios } from '../data/mockData'
import { usePontos, useSolicitacoes } from '../data/rhStore'
import { calcularHolerite, mesesDisponiveis, nomeMes } from '../data/folha'
import { brl, contratoDe, fmtHoras } from '../data/rhData'
import { Btn, FuncSelect, PageHeader, Stat, fmtData, inputStyle } from './ui'

export default function HoleriteView() {
  const { pontos } = usePontos()
  const { lista } = useSolicitacoes()
  const meses = mesesDisponiveis()
  const [fid, setFid] = useState(funcionarios[0].id)
  const [mes, setMes] = useState(meses.find(m => m < new Date().toISOString().slice(0, 7)) ?? meses[0])

  const f = funcionarios.find(x => x.id === fid)!
  const c = contratoDe(fid)!
  const h = calcularHolerite(fid, mes, pontos, lista)
  if (!h) return <p>Colaborador sem dados contratuais.</p>

  const linhas = [
    ...h.proventos.map(p => ({ ...p, tipo: 'p' as const })),
    ...h.descontos.map(d => ({ ...d, tipo: 'd' as const })),
  ]

  return (
    <div>
      <PageHeader
        title="Holerite"
        subtitle="Demonstrativo de pagamento calculado a partir do ponto, ausências e contrato"
        actions={<>
          <FuncSelect value={fid} onChange={setFid} />
          <select value={mes} onChange={e => setMes(e.target.value)} style={{ ...inputStyle, width: 'auto' }}>
            {meses.map(m => <option key={m} value={m}>{nomeMes(m)}</option>)}
          </select>
          <Btn onClick={() => window.print()}>🖨 Imprimir / PDF</Btn>
        </>}
      />

      <div className="no-print" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 14, marginBottom: 20 }}>
        <Stat label="Líquido a receber" value={brl(h.liquido)} color="#22c55e" />
        <Stat label="Horas trabalhadas" value={fmtHoras(h.resumo.trabalhadoMin)} />
        <Stat label="Horas extras" value={fmtHoras(h.resumo.extraMin)} color="#0ea5e9" />
        <Stat label="Faltas / justificadas" value={`${h.resumo.faltas} / ${h.resumo.justificadas}`} color={h.resumo.faltas ? '#ef4444' : 'var(--text)'} />
        <Stat label="Atrasos" value={fmtHoras(h.resumo.atrasoMin)} color={h.resumo.atrasoMin ? '#f59e0b' : 'var(--text)'} />
      </div>

      {h.parcial && (
        <div className="no-print" style={{ background: '#f59e0b22', border: '1px solid #f59e0b', color: '#fbbf24', borderRadius: 10, padding: '10px 14px', fontSize: 13, marginBottom: 16 }}>
          Mês em andamento — valores parciais, recalculados conforme novas batidas.
        </div>
      )}

      {/* Documento do holerite (fundo claro, pronto para impressão) */}
      <div className="holerite" style={{ background: '#fff', color: '#0f172a', borderRadius: 'var(--radius)', padding: 28, maxWidth: 820, margin: '0 auto', fontSize: 13 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '2px solid #0f172a', paddingBottom: 12, marginBottom: 12, gap: 12, flexWrap: 'wrap' }}>
          <div>
            <div style={{ fontWeight: 800, fontSize: 16 }}>Rede de Franquias — {f.unidade}</div>
            <div style={{ color: '#475569', fontSize: 12 }}>Recibo de pagamento de salário</div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontWeight: 700 }}>{nomeMes(mes)}</div>
            <div style={{ color: '#475569', fontSize: 12 }}>Folha mensal</div>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8, marginBottom: 16, fontSize: 12 }}>
          <Info k="Matrícula" v={c.matricula} />
          <Info k="Colaborador" v={f.nome} />
          <Info k="Cargo" v={f.cargo} />
          <Info k="Admissão" v={fmtData(c.admissao)} />
          <Info k="Contrato" v={c.contrato} />
          <Info k="Dependentes IR" v={String(c.dependentes)} />
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 520 }}>
            <thead>
              <tr style={{ background: '#e2e8f0', textAlign: 'left' }}>
                {['Cód.', 'Descrição', 'Referência', 'Proventos', 'Descontos'].map((t, i) => (
                  <th key={t} style={{ padding: '7px 8px', fontSize: 11, textTransform: 'uppercase', textAlign: i >= 3 ? 'right' : 'left' }}>{t}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {linhas.map(l => (
                <tr key={l.codigo + l.descricao} style={{ borderBottom: '1px solid #e2e8f0' }}>
                  <td style={td}>{l.codigo}</td>
                  <td style={td}>{l.descricao}</td>
                  <td style={td}>{l.referencia}</td>
                  <td style={{ ...td, textAlign: 'right' }}>{l.tipo === 'p' ? brl(l.valor) : ''}</td>
                  <td style={{ ...td, textAlign: 'right', color: '#b91c1c' }}>{l.tipo === 'd' ? brl(l.valor) : ''}</td>
                </tr>
              ))}
              <tr style={{ fontWeight: 700 }}>
                <td style={td} colSpan={3}>Totais</td>
                <td style={{ ...td, textAlign: 'right' }}>{brl(h.totalProventos)}</td>
                <td style={{ ...td, textAlign: 'right', color: '#b91c1c' }}>{brl(h.totalDescontos)}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }}>
          <div style={{ background: '#0f172a', color: '#fff', padding: '10px 18px', borderRadius: 8, fontWeight: 700 }}>
            Valor líquido: {brl(h.liquido)}
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 8, marginTop: 16, fontSize: 12, borderTop: '1px solid #cbd5e1', paddingTop: 12 }}>
          <Info k="Salário base" v={brl(c.salarioBase)} />
          <Info k="Base INSS" v={brl(h.baseINSS)} />
          <Info k="Base FGTS" v={brl(h.baseFGTS)} />
          <Info k="FGTS do mês (8%)" v={brl(h.fgts)} />
          <Info k="Base IRRF" v={brl(h.baseIRRF)} />
          <Info k="Vale-refeição (crédito)" v={brl(c.valeRefeicao)} />
        </div>

        <p style={{ fontSize: 10, color: '#64748b', marginTop: 16 }}>
          Documento gerado pelo sistema para conferência. Tabelas INSS/IRRF de referência configuradas em src/data/rhData.ts — valide com a contabilidade antes do pagamento.
        </p>
      </div>
    </div>
  )
}

const td = { padding: '7px 8px', fontSize: 12 }

function Info({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <div style={{ color: '#64748b', fontSize: 10, textTransform: 'uppercase' }}>{k}</div>
      <div style={{ fontWeight: 600 }}>{v}</div>
    </div>
  )
}
