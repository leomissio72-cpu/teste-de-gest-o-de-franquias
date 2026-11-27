import { FormEvent, useState } from 'react'
import { funcionarios } from '../data/mockData'
import { useSolicitacoes, TipoSolicitacao, StatusSolicitacao, diasEntre } from '../data/rhStore'
import { contratoDe, saldoFeriasBase } from '../data/rhData'
import { Avatar, Badge, Btn, Card, Field, FuncSelect, PageHeader, Stat, fmtData, inputStyle } from './ui'

export const tipoLabel: Record<TipoSolicitacao, string> = {
  folga: 'Folga', ferias: 'Férias', atestado: 'Atestado médico', abono: 'Abono de falta', troca_turno: 'Troca de turno',
}
const tipoColor: Record<TipoSolicitacao, string> = {
  folga: '#6366f1', ferias: '#0ea5e9', atestado: '#ef4444', abono: '#22c55e', troca_turno: '#f59e0b',
}
const statusColor: Record<StatusSolicitacao, string> = { pendente: '#f59e0b', aprovada: '#22c55e', recusada: '#ef4444' }

const hoje = () => new Date().toISOString().split('T')[0]

export default function FolgasView() {
  const { lista, criar, responder, cancelar } = useSolicitacoes()
  const [filtroStatus, setFiltroStatus] = useState<'todas' | StatusSolicitacao>('todas')
  const [form, setForm] = useState({ funcionarioId: funcionarios[0].id, tipo: 'folga' as TipoSolicitacao, inicio: hoje(), fim: hoje(), motivo: '' })
  const [erro, setErro] = useState('')

  const feriasUsadas = (fid: string) =>
    lista.filter(s => s.funcionarioId === fid && s.tipo === 'ferias' && s.status === 'aprovada').reduce((t, s) => t + diasEntre(s.inicio, s.fim), 0)
  const saldoFerias = (fid: string) => { const c = contratoDe(fid); return c ? saldoFeriasBase(c) - feriasUsadas(fid) : 0 }

  function enviar(e: FormEvent) {
    e.preventDefault()
    if (form.fim < form.inicio) return setErro('A data final deve ser igual ou posterior à inicial.')
    if (!form.motivo.trim()) return setErro('Informe o motivo.')
    const dias = diasEntre(form.inicio, form.fim)
    if (form.tipo === 'ferias') {
      if (dias < 5) return setErro('Período de férias mínimo: 5 dias corridos (CLT art. 134).')
      if (dias > saldoFerias(form.funcionarioId)) return setErro(`Saldo de férias insuficiente (${saldoFerias(form.funcionarioId)} dias).`)
    }
    criar({ ...form, motivo: form.motivo.trim() })
    setForm(f => ({ ...f, motivo: '' }))
    setErro('')
  }

  const filtradas = lista.filter(s => filtroStatus === 'todas' || s.status === filtroStatus)
  const pendentes = lista.filter(s => s.status === 'pendente').length
  const ausentesHoje = lista.filter(s => s.status === 'aprovada' && s.tipo !== 'troca_turno' && s.inicio <= hoje() && hoje() <= s.fim).length

  return (
    <div>
      <PageHeader title="Folgas, Férias e Ausências" subtitle="Solicitações dos colaboradores e aprovação do gestor" />

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 14, marginBottom: 24 }}>
        <Stat label="Aguardando aprovação" value={pendentes} color="#f59e0b" />
        <Stat label="Ausentes hoje (justificado)" value={ausentesHoje} color="#6366f1" />
        <Stat label="Aprovadas" value={lista.filter(s => s.status === 'aprovada').length} color="#22c55e" />
        <Stat label="Total de solicitações" value={lista.length} />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 340px', gap: 20, alignItems: 'start' }} className="grid-2">
        <Card title="Solicitações">
          <div style={{ display: 'flex', gap: 6, marginBottom: 14, flexWrap: 'wrap' }}>
            {(['todas', 'pendente', 'aprovada', 'recusada'] as const).map(s => (
              <button key={s} onClick={() => setFiltroStatus(s)} style={{
                padding: '5px 12px', borderRadius: 20, fontSize: 12, textTransform: 'capitalize',
                background: filtroStatus === s ? 'var(--accent)' : 'var(--surface2)', color: filtroStatus === s ? '#fff' : 'var(--muted)',
              }}>{s}</button>
            ))}
          </div>
          {filtradas.length === 0 && <p style={{ color: 'var(--muted)', fontSize: 13 }}>Nenhuma solicitação.</p>}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {filtradas.map(s => {
              const f = funcionarios.find(x => x.id === s.funcionarioId)
              const dias = diasEntre(s.inicio, s.fim)
              return (
                <div key={s.id} style={{ background: 'var(--surface2)', borderRadius: 10, padding: 14, display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                  <Avatar fid={s.funcionarioId} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 4 }}>
                      <strong style={{ fontSize: 14 }}>{f?.nome}</strong>
                      <Badge color={tipoColor[s.tipo]}>{tipoLabel[s.tipo]}</Badge>
                      <Badge color={statusColor[s.status]}>{s.status}</Badge>
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                      {fmtData(s.inicio)}{s.fim !== s.inicio && ` → ${fmtData(s.fim)}`} · {dias} dia{dias > 1 ? 's' : ''}
                    </div>
                    <div style={{ fontSize: 13, marginTop: 6 }}>{s.motivo}</div>
                    {s.respostaGestor && <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4, fontStyle: 'italic' }}>Gestor: {s.respostaGestor}</div>}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {s.status === 'pendente' ? (
                      <>
                        <Btn variant="success" onClick={() => responder(s.id, 'aprovada', 'Aprovado')}>Aprovar</Btn>
                        <Btn variant="danger" onClick={() => {
                          const motivo = window.prompt('Motivo da recusa (opcional):') ?? ''
                          responder(s.id, 'recusada', motivo || 'Recusado')
                        }}>Recusar</Btn>
                        <Btn variant="ghost" onClick={() => window.confirm('Cancelar esta solicitação?') && cancelar(s.id)}>Cancelar</Btn>
                      </>
                    ) : (
                      <Btn variant="ghost" onClick={() => responder(s.id, 'pendente')}>Reabrir</Btn>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </Card>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <Card title="Nova solicitação">
            <form onSubmit={enviar} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <Field label="Colaborador"><FuncSelect value={form.funcionarioId} onChange={v => setForm(f => ({ ...f, funcionarioId: v }))} /></Field>
              <Field label="Tipo">
                <select style={inputStyle} value={form.tipo} onChange={e => setForm(f => ({ ...f, tipo: e.target.value as TipoSolicitacao }))}>
                  {Object.entries(tipoLabel).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </Field>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <Field label="Início"><input type="date" style={inputStyle} value={form.inicio} onChange={e => setForm(f => ({ ...f, inicio: e.target.value, fim: f.fim < e.target.value ? e.target.value : f.fim }))} /></Field>
                <Field label="Fim"><input type="date" style={inputStyle} value={form.fim} onChange={e => setForm(f => ({ ...f, fim: e.target.value }))} /></Field>
              </div>
              <Field label="Motivo / observação">
                <textarea rows={3} style={{ ...inputStyle, resize: 'vertical' }} value={form.motivo} onChange={e => setForm(f => ({ ...f, motivo: e.target.value }))} />
              </Field>
              {erro && <p style={{ color: 'var(--red)', fontSize: 12 }}>{erro}</p>}
              <Btn type="submit">Enviar solicitação</Btn>
            </form>
          </Card>

          <Card title="Saldo de férias">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {funcionarios.map(f => {
                const saldo = saldoFerias(f.id)
                return (
                  <div key={f.id} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <Avatar fid={f.id} size={28} />
                    <span style={{ flex: 1, fontSize: 13 }}>{f.nome}</span>
                    <Badge color={saldo > 30 ? '#ef4444' : saldo > 0 ? '#22c55e' : '#94a3b8'}>{saldo} dias</Badge>
                  </div>
                )
              })}
            </div>
            <p style={{ fontSize: 11, color: 'var(--muted)', marginTop: 12 }}>Vermelho: mais de 30 dias acumulados — risco de férias vencidas (pagamento em dobro).</p>
          </Card>
        </div>
      </div>
    </div>
  )
}
