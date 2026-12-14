import { useUnidades } from '../lib/estado'
import { useEffect, useState } from 'react'
import { useRH } from './dados'
import { Badge, Btn, Card, Field, Select, grid } from '../lib/ui'
import { hojeISO, horaAgora, minutos } from '../lib/store'
import { TOLERANCIA_MIN, TURNOS, type Batida, type Colaborador } from '../lib/dominio'

const PROXIMA: Record<string, Batida['tipo'][]> = {
  '': ['entrada'], entrada: ['pausa', 'saida'], pausa: ['retorno'], retorno: ['pausa', 'saida'], saida: [],
}
const ROTULO: Record<Batida['tipo'], string> = { entrada: 'Entrada', pausa: 'Início intervalo', retorno: 'Fim intervalo', saida: 'Saída' }
const COR: Record<Batida['tipo'], string> = { entrada: '#22c55e', pausa: '#f59e0b', retorno: '#6366f1', saida: '#ef4444' }

export default function BaterPonto() {
  const UNIDADES = useUnidades()
  const { colabs, escalas, pontos } = useRH()
  const [unidade, setUnidade] = useState(UNIDADES[0])
  const [sel, setSel] = useState<Colaborador | null>(null)
  const [pin, setPin] = useState('')
  const [ok, setOk] = useState(false)
  const [erro, setErro] = useState('')
  const [msg, setMsg] = useState('')
  const [relogio, setRelogio] = useState('')
  const hoje = hojeISO()

  useEffect(() => {
    const t = () => setRelogio(new Date().toLocaleTimeString('pt-BR'))
    t(); const id = setInterval(t, 1000); return () => clearInterval(id)
  }, [])
  useEffect(() => { if (!msg) return; const id = setTimeout(reset, 3500); return () => clearTimeout(id) }, [msg])

  function reset() { setSel(null); setPin(''); setOk(false); setErro(''); setMsg('') }
  function digito(d: string) {
    if (!sel) return
    const n = (pin + d).slice(0, 4); setPin(n); setErro('')
    if (n.length === 4) {
      if (n === sel.pin) setOk(true)
      else { setErro('PIN incorreto'); setTimeout(() => setPin(''), 400) }
    }
  }
  function bater(tipo: Batida['tipo']) {
    if (!sel) return
    const id = `${sel.id}_${hoje}`
    const atual = pontos.items.find(p => p.id === id)
    const hora = horaAgora()
    pontos.upsert({ id, colabId: sel.id, data: hoje, batidas: [...(atual?.batidas || []), { tipo, hora }] })
    const esc = escalas.items.find(e => e.colabId === sel.id && e.data === hoje)
    let extra = ''
    if (tipo === 'entrada' && esc && esc.turno !== 'folga') {
      const d = minutos(hora) - minutos(esc.entrada)
      extra = d > TOLERANCIA_MIN ? ` — atraso de ${d} min` : ' — no horário'
    }
    setMsg(`${ROTULO[tipo]} registrada às ${hora}${extra}`)
  }

  const lista = colabs.items.filter(c => c.ativo && c.unidade === unidade)
  const pontoSel = sel && pontos.items.find(p => p.id === `${sel.id}_${hoje}`)
  const ultima = pontoSel?.batidas.slice(-1)[0]?.tipo || ''
  const escSel = sel && escalas.items.find(e => e.colabId === sel.id && e.data === hoje)

  return (
    <div style={{ maxWidth: 760, margin: '0 auto' }}>
      <Card style={{ textAlign: 'center', marginBottom: 16 }}>
        <div style={{ fontSize: 44, fontWeight: 800, fontFamily: 'monospace', letterSpacing: 2 }}>{relogio}</div>
        <div style={{ color: 'var(--muted)', fontSize: 13 }}>{new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' })}</div>
        <div style={{ marginTop: 10, display: 'flex', justifyContent: 'center' }}>
          <Field label="Terminal da unidade" style={{ width: 240 }}>
            <Select value={unidade} onChange={e => { setUnidade(e.target.value); reset() }}>{UNIDADES.map(u => <option key={u}>{u}</option>)}</Select>
          </Field>
        </div>
      </Card>

      {msg ? (
        <Card style={{ textAlign: 'center', padding: 40, borderColor: 'var(--green)' }}>
          <div style={{ fontSize: 48 }}>✅</div>
          <div style={{ fontSize: 18, fontWeight: 700, marginTop: 8 }}>{sel?.nome}</div>
          <div style={{ color: 'var(--muted)', marginTop: 6 }}>{msg}</div>
        </Card>
      ) : !sel ? (
        <>
          <p style={{ color: 'var(--muted)', fontSize: 13, marginBottom: 10 }}>Toque no seu nome:</p>
          <div style={grid(160)}>
            {lista.map(c => {
              const p = pontos.items.find(x => x.id === `${c.id}_${hoje}`)
              const ult = p?.batidas.slice(-1)[0]
              return (
                <Card key={c.id} onClick={() => setSel(c)} style={{ cursor: 'pointer', textAlign: 'center' }}>
                  <div style={{ width: 48, height: 48, borderRadius: '50%', margin: '0 auto 8px', background: 'linear-gradient(135deg,var(--accent),var(--accent2))', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700 }}>
                    {c.nome.split(' ').map(s => s[0]).slice(0, 2).join('')}
                  </div>
                  <div style={{ fontWeight: 600, fontSize: 14 }}>{c.nome}</div>
                  <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 6 }}>{c.cargo}</div>
                  {ult ? <Badge cor={COR[ult.tipo]}>{ROTULO[ult.tipo]} {ult.hora}</Badge> : <Badge cor="#94a3b8">Sem registro</Badge>}
                </Card>
              )
            })}
          </div>
          <p style={{ color: 'var(--muted)', fontSize: 11, marginTop: 12 }}>PIN de demonstração: 1111, 2222, 3333… (editável em Equipe)</p>
        </>
      ) : !ok ? (
        <Card style={{ maxWidth: 320, margin: '0 auto', textAlign: 'center' }}>
          <div style={{ fontWeight: 700, marginBottom: 4 }}>{sel.nome}</div>
          <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 14 }}>Digite seu PIN</div>
          <div style={{ display: 'flex', justifyContent: 'center', gap: 10, marginBottom: 8 }}>
            {[0, 1, 2, 3].map(i => <div key={i} style={{ width: 14, height: 14, borderRadius: '50%', background: pin.length > i ? 'var(--accent)' : 'var(--border)' }} />)}
          </div>
          <div style={{ color: 'var(--red)', fontSize: 12, height: 18 }}>{erro}</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 8 }}>
            {['1', '2', '3', '4', '5', '6', '7', '8', '9', '←', '0', '✕'].map(k => (
              <Btn key={k} v="soft" style={{ padding: 14, fontSize: 18 }}
                onClick={() => k === '←' ? setPin(p => p.slice(0, -1)) : k === '✕' ? reset() : digito(k)}>{k}</Btn>
            ))}
          </div>
        </Card>
      ) : (
        <Card style={{ maxWidth: 460, margin: '0 auto' }}>
          <div style={{ fontWeight: 700, fontSize: 17 }}>Olá, {sel.nome.split(' ')[0]}!</div>
          <div style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 14 }}>
            Escala de hoje: {escSel ? (escSel.turno === 'folga' ? 'Folga' : `${TURNOS[escSel.turno].nome} ${escSel.entrada}–${escSel.saida}`) : 'sem escala'}
          </div>
          {pontoSel && <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
            {pontoSel.batidas.map((b, i) => <Badge key={i} cor="#94a3b8">{ROTULO[b.tipo]} {b.hora}</Badge>)}
          </div>}
          <div style={{ display: 'grid', gap: 8 }}>
            {PROXIMA[ultima].map(t => <Btn key={t} style={{ padding: 16, fontSize: 15, background: COR[t] }} onClick={() => bater(t)}>Registrar {ROTULO[t]}</Btn>)}
            {!PROXIMA[ultima].length && <div style={{ color: 'var(--muted)', textAlign: 'center' }}>Jornada de hoje encerrada.</div>}
            <Btn v="ghost" onClick={reset}>Cancelar</Btn>
          </div>
        </Card>
      )}
    </div>
  )
}
