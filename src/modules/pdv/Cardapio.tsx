import { useState } from 'react'
import { usePDV } from './dados'
import { Badge, Btn, Card, Field, Input, Modal, Titulo, td, th } from '../../lib/ui'
import { brl, uid } from '../../lib/store'
import { confirmar } from '../../lib/dialogo'
import type { Produto } from '../../lib/dominio'

export default function Cardapio() {
  const { produtos, config, qtdMesas } = usePDV()
  const [edit, setEdit] = useState<Produto | null>(null)
  const lista = [...produtos.items].sort((a, b) => a.categoria.localeCompare(b.categoria) || a.nome.localeCompare(b.nome))
  return (
    <div>
      <Titulo t="Cardápio / referência de produtos" s="Produtos que aparecem no caixa"
        acoes={<>
          <Field label="Nº de mesas"><Input type="number" min={1} max={200} value={qtdMesas} style={{ width: 90 }}
            onChange={e => config.upsert({ id: 'mesas', quantidade: Math.max(1, Number(e.target.value)) })} /></Field>
          <Btn onClick={() => setEdit({ id: uid('p'), nome: '', categoria: lista[0]?.categoria || 'Geral', preco: 0, ativo: true })}>+ Produto</Btn>
        </>} />
      <Card style={{ padding: 0, overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead><tr><th style={th}>Código</th><th style={th}>Produto</th><th style={th}>Categoria</th><th style={th}>Preço</th><th style={th}>Status</th><th style={th}></th></tr></thead>
          <tbody>{lista.map(p => (
            <tr key={p.id}>
              <td style={{ ...td, fontFamily: 'monospace' }}>{p.codigo || '—'}</td><td style={td}><b>{p.nome}</b></td>
              <td style={td}>{p.categoria}</td><td style={td}>{brl(p.preco)}</td>
              <td style={td}><Badge cor={p.ativo ? '#22c55e' : '#64748b'}>{p.ativo ? 'Ativo' : 'Inativo'}</Badge></td>
              <td style={td}><Btn v="soft" style={{ padding: '4px 10px', fontSize: 12 }} onClick={() => setEdit(p)}>Editar</Btn></td>
            </tr>
          ))}</tbody>
        </table>
      </Card>
      {edit && <Form p={edit} onClose={() => setEdit(null)} onSalvar={p => { produtos.upsert(p); setEdit(null) }}
        onExcluir={async () => { if (await confirmar('Excluir produto?')) { produtos.remove(edit.id); setEdit(null) } }} />}
    </div>
  )
}

function Form({ p: ini, onClose, onSalvar, onExcluir }: { p: Produto; onClose: () => void; onSalvar: (p: Produto) => void; onExcluir: () => void }) {
  const [p, setP] = useState(ini)
  return (
    <Modal titulo={ini.nome ? 'Editar produto' : 'Novo produto'} onClose={onClose} largura={420}>
      <div style={{ display: 'grid', gap: 12 }}>
        <Field label="Nome"><Input value={p.nome} onChange={e => setP({ ...p, nome: e.target.value })} autoFocus /></Field>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <Field label="Categoria"><Input value={p.categoria} onChange={e => setP({ ...p, categoria: e.target.value })} /></Field>
          <Field label="Código"><Input value={p.codigo || ''} onChange={e => setP({ ...p, codigo: e.target.value })} /></Field>
          <Field label="Preço (R$)"><Input type="number" step="0.01" value={p.preco} onChange={e => setP({ ...p, preco: Number(e.target.value) })} /></Field>
        </div>
        <label style={{ display: 'flex', gap: 8, fontSize: 13 }}><input type="checkbox" checked={p.ativo} onChange={e => setP({ ...p, ativo: e.target.checked })} /> Ativo</label>
        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          {ini.nome ? <Btn v="danger" onClick={onExcluir}>Excluir</Btn> : <span />}
          <Btn disabled={!p.nome.trim() || p.preco <= 0} onClick={() => onSalvar(p)}>Salvar</Btn>
        </div>
      </div>
    </Modal>
  )
}
