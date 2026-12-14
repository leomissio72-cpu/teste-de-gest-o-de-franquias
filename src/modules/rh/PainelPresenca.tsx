import { useUnidades } from '../lib/estado'
import { useMemo, useState } from 'react'
import { useRH } from './dados'
import { Badge, Card, Field, Input, Kpi, Select, Titulo, grid, td, th, Btn } from '../lib/ui'
import { hojeISO, isoDe } from '../lib/store'
import {
  STATUS_PRESENCA, TURNOS, horasTrabalhadas, ocorrenciaNoDia, statusPresenca, type StatusPresenca,
} from '../lib/dominio'
import { NovaOcorrencia } from './Ocorrencias'

export default function PainelPresenca() {
  const UNIDADES = useUnidades()
  const { colabs, escalas, pontos, ocorrencias } = useRH()
  const [data, setData] = useState(hojeISO())
  const [unidade, setUnidade] = useState('todas')
  const [modal, setModal] = useState<{ colabId: string; data: string } | null>(null)

  const linhas = useMemo(() => colabs.items
    .filter(c => c.ativo && (unidade === 'todas' || c.unidade === unidade))
    .map(c => {
      const esc = escalas.items.find(e => e.colabId === c.id && e.data === data)
      const ponto = pontos.items.find(p => p.colabId === c.id && p.data === data)
      const oc = ocorrenciaNoDia(ocorrencias.items, c.id, data)
      return { c, esc, ponto, oc, st: statusPresenca(esc, ponto, oc, data) }
    }), [colabs.items, escalas.items, pontos.items, ocorrencias.items, data, unidade])

  const cont = (s: StatusPresenca[]) => linhas.filter(l => s.includes(l.st)).length
  const escalados = linhas.filter(l => l.st !== 'folga' && l.st !== 'sem_escala').length

  // Resumo 30 dias (assiduidade)
  const resumo = useMemo(() => {
    const fim = new Date(data + 'T12:00'); const ini = new Date(fim); ini.setDate(ini.getDate() - 29)
    const dias: string[] = []
    for (const d = new Date(ini); d <= fim; d.setDate(d.getDate() + 1)) dias.push(isoDe(d))
    return linhas.map(({ c }) => {
      let f = 0, a = 0, at = 0, p = 0, h = 0
      dias.forEach(dia => {
        const esc = escalas.items.find(e => e.colabId === c.id && e.data === dia)
        const pt = pontos.items.find(x => x.colabId === c.id && x.data === dia)
        const st = statusPresenca(esc, pt, ocorrenciaNoDia(ocorrencias.items, c.id, dia), dia)
        if (st === 'falta') f++; else if (st === 'atraso') a++; else if (st === 'atestado') at++
        else if (st === 'presente' || st === 'em_turno' || st === 'justificada') p++
        h += horasTrabalhadas(pt)
      })
      const base = p + a + f + at
      return { c, f, a, at, p, h, assid: base ? Math.round(((p + a) / base) * 100) : 100 }
    })
  }, [linhas, escalas.items, pontos.items, ocorrencias.items, data])

  return (
    <div>
      <Titulo t="Controle de presença" s="Quem foi, quem não foi, atrasos e atestados do dia"
        acoes={<>
          <Field label="Data"><Input type="date" value={data} onChange={e => setData(e.target.value)} /></Field>
          <Field label="Unidade"><Select value={unidade} onChange={e => setUnidade(e.target.value)}>
            <option value="todas">Todas</option>{UNIDADES.map(u => <option key={u}>{u}</option>)}
          </Select></Field>
        </>} />

      <div style={{ ...grid(150), marginBottom: 20 }}>
        <Kpi label="Escalados" valor={escalados} />
        <Kpi label="Vieram" valor={cont(['presente', 'em_turno', 'atraso', 'justificada'])} cor="var(--green)" />
        <Kpi label="Atrasos" valor={cont(['atraso'])} cor="var(--yellow)" />
        <Kpi label="Faltaram" valor={cont(['falta'])} cor="var(--red)" />
        <Kpi label="Atestados" valor={cont(['atestado'])} cor="#06b6d4" />
        <Kpi label="Folga" valor={cont(['folga'])} cor="var(--muted)" />
      </div>

      <Card style={{ padding: 0, overflowX: 'auto', marginBottom: 24 }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead><tr>
            <th style={th}>Colaborador</th><th style={th}>Turno</th><th style={th}>Previsto</th>
            <th style={th}>Batidas</th><th style={th}>Horas</th><th style={th}>Status</th><th style={th}></th>
          </tr></thead>
          <tbody>
            {linhas.map(({ c, esc, ponto, oc, st }) => (
              <tr key={c.id}>
                <td style={td}><b>{c.nome}</b><div style={{ fontSize: 11, color: 'var(--muted)' }}>{c.cargo} · {c.unidade}</div></td>
                <td style={td}>{esc ? <Badge cor={TURNOS[esc.turno].cor}>{TURNOS[esc.turno].nome}</Badge> : '—'}</td>
                <td style={td}>{esc && esc.turno !== 'folga' ? `${esc.entrada}–${esc.saida}` : '—'}</td>
                <td style={{ ...td, fontSize: 12, fontFamily: 'monospace' }}>
                  {ponto?.batidas.map(b => `${b.tipo[0].toUpperCase()} ${b.hora}`).join(' · ') || '—'}
                </td>
                <td style={td}>{ponto ? horasTrabalhadas(ponto).toFixed(1) + 'h' : '—'}</td>
                <td style={td}>
                  <Badge cor={STATUS_PRESENCA[st].cor}>{STATUS_PRESENCA[st].label}</Badge>
                  {oc?.anexo && <span title={oc.anexo.nome} style={{ marginLeft: 6 }}>📎</span>}
                </td>
                <td style={td}>
                  {(st === 'falta' || st === 'atraso') && (
                    <Btn v="soft" style={{ padding: '4px 10px', fontSize: 12 }} onClick={() => setModal({ colabId: c.id, data })}>
                      Justificar / atestado
                    </Btn>
                  )}
                </td>
              </tr>
            ))}
            {!linhas.length && <tr><td style={td} colSpan={7}>Nenhum colaborador.</td></tr>}
          </tbody>
        </table>
      </Card>

      <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 10 }}>Assiduidade — últimos 30 dias</h3>
      <Card style={{ padding: 0, overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead><tr>
            <th style={th}>Colaborador</th><th style={th}>Presenças</th><th style={th}>Atrasos</th>
            <th style={th}>Faltas</th><th style={th}>Atestados</th><th style={th}>Horas</th><th style={th}>Assiduidade</th>
          </tr></thead>
          <tbody>{resumo.map(r => (
            <tr key={r.c.id}>
              <td style={td}>{r.c.nome}</td><td style={td}>{r.p}</td>
              <td style={{ ...td, color: r.a ? 'var(--yellow)' : undefined }}>{r.a}</td>
              <td style={{ ...td, color: r.f ? 'var(--red)' : undefined }}>{r.f}</td>
              <td style={td}>{r.at}</td><td style={td}>{r.h.toFixed(0)}h</td>
              <td style={td}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <div style={{ flex: 1, height: 6, background: 'var(--bg)', borderRadius: 3, minWidth: 60 }}>
                    <div style={{ width: `${r.assid}%`, height: '100%', borderRadius: 3, background: r.assid >= 95 ? 'var(--green)' : r.assid >= 85 ? 'var(--yellow)' : 'var(--red)' }} />
                  </div>
                  <span style={{ fontSize: 12 }}>{r.assid}%</span>
                </div>
              </td>
            </tr>
          ))}</tbody>
        </table>
      </Card>

      {modal && <NovaOcorrencia inicial={modal} onClose={() => setModal(null)} />}
    </div>
  )
}
