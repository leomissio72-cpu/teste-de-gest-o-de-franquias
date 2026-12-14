import { useUnidades } from '../lib/estado'
import { useState } from 'react'
import { useRH } from './dados'
import { Badge, Btn, Card, Field, Input, Modal, Select, Titulo, td, th } from '../lib/ui'
import { brl, uid } from '../lib/store'
import { type Colaborador } from '../lib/dominio'

export default function Equipe() {
  const UNIDADES = useUnidades()
  const { colabs } = useRH()
  const [edit, setEdit] = useState<Colaborador | null>(null)
  const novo = (): Colaborador => ({ id: uid('c'), nome: '', cargo: '', unidade: UNIDADES[0], pin: String(Math.floor(1000 + Math.random() * 9000)), valorHora: 10, ativo: true })
  return (
    <div>
      <Titulo t="Equipe" s="Cadastro de colaboradores, PIN do ponto e custo/hora (usado na Segmentação)" acoes={<Btn onClick={() => setEdit(novo())}>+ Colaborador</Btn>} />
      <Card style={{ padding: 0, overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead><tr><th style={th}>Nome</th><th style={th}>Cargo</th><th style={th}>Unidade</th><th style={th}>PIN</th><th style={th}>Valor/hora</th><th style={th}>Status</th><th style={th}></th></tr></thead>
          <tbody>{colabs.items.map(c => (
            <tr key={c.id}>
              <td style={td}><b>{c.nome}</b></td><td style={td}>{c.cargo}</td><td style={td}>{c.unidade}</td>
              <td style={{ ...td, fontFamily: 'monospace' }}>{c.pin}</td><td style={td}>{brl(c.valorHora)}</td>
              <td style={td}><Badge cor={c.ativo ? '#22c55e' : '#64748b'}>{c.ativo ? 'Ativo' : 'Inativo'}</Badge></td>
              <td style={td}><Btn v="soft" style={{ padding: '4px 10px', fontSize: 12 }} onClick={() => setEdit(c)}>Editar</Btn></td>
            </tr>
          ))}</tbody>
        </table>
      </Card>
      {edit && <Form inicial={edit} onClose={() => setEdit(null)} onSalvar={c => { colabs.upsert(c); setEdit(null) }} />}
    </div>
  )
}

function Form({ inicial, onClose, onSalvar }: { inicial: Colaborador; onClose: () => void; onSalvar: (c: Colaborador) => void }) {
  const UNIDADES = useUnidades()
  const [c, setC] = useState(inicial)
  const set = <K extends keyof Colaborador>(k: K, v: Colaborador[K]) => setC({ ...c, [k]: v })
  const valido = c.nome.trim() && /^\d{4}$/.test(c.pin)
  return (
    <Modal titulo={inicial.nome ? 'Editar colaborador' : 'Novo colaborador'} onClose={onClose}>
      <div style={{ display: 'grid', gap: 12 }}>
        <Field label="Nome"><Input value={c.nome} onChange={e => set('nome', e.target.value)} autoFocus /></Field>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <Field label="Cargo"><Input value={c.cargo} onChange={e => set('cargo', e.target.value)} /></Field>
          <Field label="Unidade"><Select value={c.unidade} onChange={e => set('unidade', e.target.value)}>{UNIDADES.map(u => <option key={u}>{u}</option>)}</Select></Field>
          <Field label="PIN (4 dígitos)"><Input value={c.pin} maxLength={4} inputMode="numeric" onChange={e => set('pin', e.target.value.replace(/\D/g, ''))} /></Field>
          <Field label="Valor/hora (R$)"><Input type="number" step="0.5" value={c.valorHora} onChange={e => set('valorHora', Number(e.target.value))} /></Field>
        </div>
        <label style={{ display: 'flex', gap: 8, fontSize: 13, alignItems: 'center' }}>
          <input type="checkbox" checked={c.ativo} onChange={e => set('ativo', e.target.checked)} /> Ativo
        </label>
        <Btn disabled={!valido} onClick={() => onSalvar({ ...c, nome: c.nome.trim() })}>Salvar</Btn>
      </div>
    </Modal>
  )
}
