import { useState } from 'react'
import { useRH } from './dados'
import { Badge, Btn, Card, Field, Input, Modal, Select, Titulo, td, th } from '../../lib/ui'
import { hojeISO, uid } from '../../lib/store'
import { confirmar, mostrar } from '../../lib/dialogo'
import { OCORRENCIA_LABEL, type Anexo, type TipoOcorrencia } from '../../lib/dominio'

const MAX_BYTES = 700 * 1024 // cabe num documento do Firestore (limite 1 MB)

function lerArquivo(f: File): Promise<Anexo> {
  return new Promise((res, rej) => {
    if (f.size > MAX_BYTES) return rej(new Error('Arquivo acima de 700 KB. Envie uma foto/PDF menor.'))
    const r = new FileReader()
    r.onload = () => res({ nome: f.name, tipo: f.type, tamanho: f.size, dataUrl: String(r.result) })
    r.onerror = () => rej(r.error)
    r.readAsDataURL(f)
  })
}

async function comprimirImagem(f: File): Promise<File> {
  if (!f.type.startsWith('image/') || f.size <= MAX_BYTES) return f
  const img = await createImageBitmap(f)
  const esc = Math.min(1, 1600 / Math.max(img.width, img.height))
  const cv = document.createElement('canvas'); cv.width = img.width * esc; cv.height = img.height * esc
  cv.getContext('2d')!.drawImage(img, 0, 0, cv.width, cv.height)
  const blob: Blob = await new Promise(r => cv.toBlob(b => r(b!), 'image/jpeg', 0.7))
  return new File([blob], f.name.replace(/\.\w+$/, '.jpg'), { type: 'image/jpeg' })
}

export function abrirAnexo(a: Anexo) {
  const blobUrl = () => {
    const [cab, b64] = a.dataUrl.split(',')
    const bin = atob(b64); const u8 = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i)
    return URL.createObjectURL(new Blob([u8], { type: cab.slice(5).split(';')[0] }))
  }
  mostrar(a.nome, a.tipo.startsWith('image/')
    ? <img src={a.dataUrl} alt={a.nome} style={{ maxWidth: '100%', borderRadius: 8 }} />
    : <div style={{ fontSize: 14 }}>📄 {a.nome} ({Math.round(a.tamanho / 1024)} KB) — <a href={blobUrl()} target="_blank" rel="noreferrer" style={{ color: 'var(--accent)' }}>abrir PDF</a></div>)
}

export function NovaOcorrencia({ inicial, onClose }: { inicial?: { colabId: string; data: string }; onClose: () => void }) {
  const { colabs, ocorrencias } = useRH()
  const [colabId, setColabId] = useState(inicial?.colabId || colabs.items[0]?.id || '')
  const [tipo, setTipo] = useState<TipoOcorrencia>('atestado')
  const [data, setData] = useState(inicial?.data || hojeISO())
  const [dataFim, setDataFim] = useState(inicial?.data || hojeISO())
  const [obs, setObs] = useState('')
  const [anexo, setAnexo] = useState<Anexo | undefined>()
  const [erro, setErro] = useState('')

  async function onFile(f?: File) {
    setErro('')
    if (!f) return setAnexo(undefined)
    try { setAnexo(await lerArquivo(await comprimirImagem(f))) } catch (e) { setErro((e as Error).message) }
  }
  function salvar() {
    if (!colabId) return setErro('Escolha o colaborador')
    if (dataFim < data) return setErro('Data final antes da inicial')
    ocorrencias.upsert({ id: uid('oc'), colabId, tipo, data, dataFim: dataFim !== data ? dataFim : undefined, obs: obs || undefined, anexo, criadoEm: new Date().toISOString() })
    onClose()
  }

  return (
    <Modal titulo="Registrar atestado / ocorrência" onClose={onClose}>
      <div style={{ display: 'grid', gap: 12 }}>
        <Field label="Colaborador"><Select value={colabId} onChange={e => setColabId(e.target.value)}>
          {colabs.items.map(c => <option key={c.id} value={c.id}>{c.nome} — {c.unidade}</option>)}
        </Select></Field>
        <Field label="Tipo"><Select value={tipo} onChange={e => setTipo(e.target.value as TipoOcorrencia)}>
          {(Object.keys(OCORRENCIA_LABEL) as TipoOcorrencia[]).map(k => <option key={k} value={k}>{OCORRENCIA_LABEL[k]}</option>)}
        </Select></Field>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <Field label="De"><Input type="date" value={data} onChange={e => { setData(e.target.value); if (dataFim < e.target.value) setDataFim(e.target.value) }} /></Field>
          <Field label="Até"><Input type="date" value={dataFim} onChange={e => setDataFim(e.target.value)} /></Field>
        </div>
        <Field label="Observação (CID, motivo…)"><Input value={obs} onChange={e => setObs(e.target.value)} placeholder="Opcional" /></Field>
        <Field label="Anexo (foto ou PDF do atestado)">
          <Input type="file" accept="image/*,application/pdf" capture="environment" onChange={e => onFile(e.target.files?.[0])} />
        </Field>
        {anexo && <div style={{ fontSize: 12, color: 'var(--green)' }}>📎 {anexo.nome} ({Math.round(anexo.tamanho / 1024)} KB)</div>}
        {erro && <div style={{ fontSize: 12, color: 'var(--red)' }}>{erro}</div>}
        <Btn onClick={salvar}>Salvar</Btn>
      </div>
    </Modal>
  )
}

export default function Ocorrencias() {
  const { colabs, ocorrencias } = useRH()
  const [novo, setNovo] = useState(false)
  const [filtro, setFiltro] = useState('todos')
  const lista = [...ocorrencias.items]
    .filter(o => filtro === 'todos' || o.tipo === filtro)
    .sort((a, b) => b.data.localeCompare(a.data))
  const nome = (id: string) => colabs.items.find(c => c.id === id)?.nome || '—'
  const fmt = (d: string) => new Date(d + 'T12:00').toLocaleDateString('pt-BR')

  return (
    <div>
      <Titulo t="Atestados & ocorrências" s="Anexe atestados, justifique faltas e atrasos. Elas ajustam automaticamente o controle de presença."
        acoes={<>
          <Select value={filtro} onChange={e => setFiltro(e.target.value)} style={{ width: 200 }}>
            <option value="todos">Todos os tipos</option>
            {(Object.keys(OCORRENCIA_LABEL) as TipoOcorrencia[]).map(k => <option key={k} value={k}>{OCORRENCIA_LABEL[k]}</option>)}
          </Select>
          <Btn onClick={() => setNovo(true)}>+ Nova ocorrência</Btn>
        </>} />
      <Card style={{ padding: 0, overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead><tr><th style={th}>Período</th><th style={th}>Colaborador</th><th style={th}>Tipo</th><th style={th}>Observação</th><th style={th}>Anexo</th><th style={th}></th></tr></thead>
          <tbody>
            {lista.map(o => (
              <tr key={o.id}>
                <td style={td}>{fmt(o.data)}{o.dataFim && ` → ${fmt(o.dataFim)}`}</td>
                <td style={td}>{nome(o.colabId)}</td>
                <td style={td}><Badge cor={o.tipo === 'atestado' ? '#06b6d4' : o.tipo === 'falta' ? '#ef4444' : '#38bdf8'}>{OCORRENCIA_LABEL[o.tipo]}</Badge></td>
                <td style={{ ...td, color: 'var(--muted)' }}>{o.obs || '—'}</td>
                <td style={td}>{o.anexo ? <Btn v="soft" style={{ padding: '4px 10px', fontSize: 12 }} onClick={() => abrirAnexo(o.anexo!)}>📎 Ver</Btn> : '—'}</td>
                <td style={td}><Btn v="ghost" style={{ padding: '4px 10px', fontSize: 12 }} onClick={async () => (await confirmar('Excluir esta ocorrência?')) && ocorrencias.remove(o.id)}>Excluir</Btn></td>
              </tr>
            ))}
            {!lista.length && <tr><td style={{ ...td, color: 'var(--muted)' }} colSpan={6}>Nenhuma ocorrência registrada.</td></tr>}
          </tbody>
        </table>
      </Card>
      {novo && <NovaOcorrencia onClose={() => setNovo(false)} />}
    </div>
  )
}
