import { useUnidades } from '../lib/estado'
import { useMemo, useState } from 'react'
import { useRH } from './dados'
import { Badge, Btn, Card, Field, Input, Modal, Select, Titulo, td, th } from '../lib/ui'
import { hojeISO, isoDe } from '../lib/store'
import { confirmar } from '../lib/dialogo'
import {
  STATUS_PRESENCA, TURNOS, ocorrenciaNoDia, statusPresenca, type Escala, type TurnoId,
} from '../lib/dominio'

const DIAS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom']

function segundaDe(offset: number) {
  const d = new Date(); d.setHours(12, 0, 0, 0)
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + offset * 7)
  return d
}

export default function EscalasEditor() {
  const UNIDADES = useUnidades()
  const { colabs, escalas, pontos, ocorrencias } = useRH()
  const [off, setOff] = useState(0)
  const [unidade, setUnidade] = useState('todas')
  const [turnoPincel, setTurnoPincel] = useState<TurnoId>('manha')
  const [edit, setEdit] = useState<{ colabId: string; data: string } | null>(null)

  const dias = useMemo(() => {
    const s = segundaDe(off)
    return Array.from({ length: 7 }, (_, i) => { const d = new Date(s); d.setDate(d.getDate() + i); return d })
  }, [off])
  const lista = colabs.items.filter(c => c.ativo && (unidade === 'todas' || c.unidade === unidade))
  const hoje = hojeISO()

  function aplicar(colabId: string, data: string, turno: TurnoId, entrada?: string, saida?: string) {
    escalas.upsert({ id: `${colabId}_${data}`, colabId, data, turno, entrada: entrada ?? TURNOS[turno].entrada, saida: saida ?? TURNOS[turno].saida })
  }
  function limpar(colabId: string, data: string) { escalas.remove(`${colabId}_${data}`) }

  async function copiarSemanaAnterior() {
    if (!await confirmar('Copiar a escala da semana anterior para esta semana? Dias já preenchidos serão substituídos.')) return
    lista.forEach(c => dias.forEach(d => {
      const ant = new Date(d); ant.setDate(ant.getDate() - 7)
      const e = escalas.items.find(x => x.colabId === c.id && x.data === isoDe(ant))
      if (e) aplicar(c.id, isoDe(d), e.turno, e.entrada, e.saida)
    }))
  }

  const cobertura = dias.map(d => {
    const ds = isoDe(d)
    const n = { manha: 0, tarde: 0, noite: 0 }
    lista.forEach(c => { const e = escalas.items.find(x => x.colabId === c.id && x.data === ds); if (e && e.turno !== 'folga') n[e.turno]++ })
    return n
  })

  const atual = edit && escalas.items.find(e => e.colabId === edit.colabId && e.data === edit.data)

  return (
    <div>
      <Titulo t="Escalas" s="Clique num dia para aplicar o turno selecionado. Clique com o botão direito (ou em ✎) para horário personalizado."
        acoes={<>
          <Field label="Unidade"><Select value={unidade} onChange={e => setUnidade(e.target.value)}>
            <option value="todas">Todas</option>{UNIDADES.map(u => <option key={u}>{u}</option>)}
          </Select></Field>
          <Btn v="ghost" onClick={copiarSemanaAnterior}>Copiar semana anterior</Btn>
        </>} />

      <Card style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 14 }}>
        <span style={{ fontSize: 12, color: 'var(--muted)' }}>Turno a aplicar:</span>
        {(Object.keys(TURNOS) as TurnoId[]).map(t => (
          <button key={t} onClick={() => setTurnoPincel(t)} style={{
            padding: '6px 12px', borderRadius: 8, fontSize: 12, fontWeight: 600, color: turnoPincel === t ? '#fff' : 'var(--text)',
            background: turnoPincel === t ? TURNOS[t].cor : 'var(--surface2)',
            outline: turnoPincel === t ? '2px solid #fff3' : 'none',
          }}>{TURNOS[t].nome}{TURNOS[t].entrada && ` ${TURNOS[t].entrada}–${TURNOS[t].saida}`}</button>
        ))}
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 6, alignItems: 'center' }}>
          <Btn v="soft" onClick={() => setOff(o => o - 1)}>‹</Btn>
          <span style={{ fontSize: 13, minWidth: 150, textAlign: 'center' }}>
            {dias[0].toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })} – {dias[6].toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })}
          </span>
          <Btn v="soft" onClick={() => setOff(o => o + 1)}>›</Btn>
          {off !== 0 && <Btn v="ghost" onClick={() => setOff(0)}>Hoje</Btn>}
        </div>
      </Card>

      <Card style={{ padding: 0, overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 820 }}>
          <thead><tr>
            <th style={th}>Colaborador</th>
            {dias.map((d, i) => (
              <th key={i} style={{ ...th, textAlign: 'center', color: isoDe(d) === hoje ? 'var(--accent)' : undefined }}>
                {DIAS[i]} {d.getDate()}
              </th>
            ))}
          </tr></thead>
          <tbody>
            {lista.map(c => (
              <tr key={c.id}>
                <td style={td}><b>{c.nome}</b><div style={{ fontSize: 11, color: 'var(--muted)' }}>{c.cargo}</div></td>
                {dias.map(d => {
                  const ds = isoDe(d)
                  const e = escalas.items.find(x => x.colabId === c.id && x.data === ds)
                  const st = e && ds <= hoje ? statusPresenca(e, pontos.items.find(p => p.colabId === c.id && p.data === ds), ocorrenciaNoDia(ocorrencias.items, c.id, ds), ds) : null
                  return (
                    <td key={ds} style={{ ...td, padding: 4, textAlign: 'center' }}>
                      <div
                        onClick={() => aplicar(c.id, ds, turnoPincel)}
                        onContextMenu={ev => { ev.preventDefault(); setEdit({ colabId: c.id, data: ds }) }}
                        title="Clique: aplicar turno · Botão direito: editar"
                        style={{
                          position: 'relative', cursor: 'pointer', borderRadius: 8, padding: '6px 4px', minHeight: 48,
                          background: e ? TURNOS[e.turno].cor + '22' : 'var(--bg)',
                          border: `1px solid ${e ? TURNOS[e.turno].cor + '66' : 'var(--border)'}`,
                        }}>
                        {e ? <>
                          <div style={{ fontSize: 12, fontWeight: 700, color: TURNOS[e.turno].cor }}>{TURNOS[e.turno].nome}</div>
                          {e.turno !== 'folga' && <div style={{ fontSize: 10, color: 'var(--muted)' }}>{e.entrada}–{e.saida}</div>}
                          {st && st !== 'folga' && <div style={{ marginTop: 3 }}><Badge cor={STATUS_PRESENCA[st].cor}>{STATUS_PRESENCA[st].label}</Badge></div>}
                        </> : <span style={{ fontSize: 18, color: 'var(--border)' }}>+</span>}
                        <button onClick={ev => { ev.stopPropagation(); setEdit({ colabId: c.id, data: ds }) }}
                          style={{ position: 'absolute', top: 2, right: 4, background: 'transparent', color: 'var(--muted)', fontSize: 11 }}>✎</button>
                      </div>
                    </td>
                  )
                })}
              </tr>
            ))}
            <tr>
              <td style={{ ...td, color: 'var(--muted)', fontSize: 12 }}>Cobertura (M / T / N)</td>
              {cobertura.map((n, i) => (
                <td key={i} style={{ ...td, textAlign: 'center', fontSize: 12, color: 'var(--muted)' }}>
                  {n.manha} / {n.tarde} / {n.noite}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </Card>

      {edit && (
        <EditarDia key={edit.colabId + edit.data} atual={atual || undefined}
          nome={colabs.items.find(c => c.id === edit.colabId)?.nome || ''} data={edit.data}
          onClose={() => setEdit(null)}
          onSalvar={(t, en, sa) => { aplicar(edit.colabId, edit.data, t, en, sa); setEdit(null) }}
          onLimpar={() => { limpar(edit.colabId, edit.data); setEdit(null) }} />
      )}
    </div>
  )
}

function EditarDia({ atual, nome, data, onClose, onSalvar, onLimpar }: {
  atual?: Escala; nome: string; data: string; onClose: () => void
  onSalvar: (t: TurnoId, e: string, s: string) => void; onLimpar: () => void
}) {
  const [t, setT] = useState<TurnoId>(atual?.turno || 'manha')
  const [en, setEn] = useState(atual?.entrada || TURNOS.manha.entrada)
  const [sa, setSa] = useState(atual?.saida || TURNOS.manha.saida)
  return (
    <Modal titulo={`${nome} — ${new Date(data + 'T12:00').toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit' })}`} onClose={onClose} largura={420}>
      <div style={{ display: 'grid', gap: 12 }}>
        <Field label="Turno"><Select value={t} onChange={e => { const v = e.target.value as TurnoId; setT(v); setEn(TURNOS[v].entrada); setSa(TURNOS[v].saida) }}>
          {(Object.keys(TURNOS) as TurnoId[]).map(k => <option key={k} value={k}>{TURNOS[k].nome}</option>)}
        </Select></Field>
        {t !== 'folga' && <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <Field label="Entrada"><Input type="time" value={en} onChange={e => setEn(e.target.value)} /></Field>
          <Field label="Saída"><Input type="time" value={sa} onChange={e => setSa(e.target.value)} /></Field>
        </div>}
        <div style={{ display: 'flex', gap: 8, justifyContent: 'space-between' }}>
          {atual ? <Btn v="danger" onClick={onLimpar}>Remover escala</Btn> : <span />}
          <Btn onClick={() => onSalvar(t, en, sa)}>Salvar</Btn>
        </div>
      </div>
    </Modal>
  )
}
