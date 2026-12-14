import { useEffect, useState, type ReactNode } from 'react'
import { Btn, Input, Modal } from './ui'

/** Diálogos dentro da página (substituem confirm/prompt/window.open, que são bloqueados em iframes). */
type Pedido =
  | { tipo: 'confirmar'; msg: string; res: (v: boolean) => void }
  | { tipo: 'texto'; msg: string; inicial: string; res: (v: string | null) => void }
  | { tipo: 'ver'; titulo: string; conteudo: ReactNode; res: () => void }

let abrir: ((p: Pedido) => void) | null = null

export const confirmar = (msg: string) => new Promise<boolean>(res => abrir ? abrir({ tipo: 'confirmar', msg, res }) : res(true))
export const pedirTexto = (msg: string, inicial = '') => new Promise<string | null>(res => abrir ? abrir({ tipo: 'texto', msg, inicial, res }) : res(null))
export const mostrar = (titulo: string, conteudo: ReactNode) => abrir?.({ tipo: 'ver', titulo, conteudo, res: () => {} })

export function DialogoHost() {
  const [p, setP] = useState<Pedido | null>(null)
  const [txt, setTxt] = useState('')
  useEffect(() => { abrir = x => { setP(x); if (x.tipo === 'texto') setTxt(x.inicial) }; return () => { abrir = null } }, [])
  if (!p) return null
  const fim = (v: unknown) => { (p.res as (v: unknown) => void)(v); setP(null) }
  if (p.tipo === 'ver') return <Modal titulo={p.titulo} onClose={() => fim(undefined)} largura={760}>{p.conteudo}</Modal>
  return (
    <Modal titulo={p.tipo === 'confirmar' ? 'Confirmar' : p.msg} onClose={() => fim(p.tipo === 'confirmar' ? false : null)} largura={400}>
      {p.tipo === 'confirmar'
        ? <p style={{ fontSize: 14, marginBottom: 16 }}>{p.msg}</p>
        : <Input autoFocus value={txt} onChange={e => setTxt(e.target.value)} onKeyDown={e => e.key === 'Enter' && fim(txt)} style={{ marginBottom: 16 }} />}
      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
        <Btn v="ghost" onClick={() => fim(p.tipo === 'confirmar' ? false : null)}>Cancelar</Btn>
        <Btn onClick={() => fim(p.tipo === 'confirmar' ? true : txt)}>OK</Btn>
      </div>
    </Modal>
  )
}
