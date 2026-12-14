import type { CSSProperties, ReactNode, InputHTMLAttributes, SelectHTMLAttributes, ButtonHTMLAttributes } from 'react'

export function Card({ children, style, onClick }: { children: ReactNode; style?: CSSProperties; onClick?: () => void }) {
  return <div onClick={onClick} style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', padding: 16, ...style }}>{children}</div>
}

type BtnVar = 'primary' | 'ghost' | 'danger' | 'success' | 'soft'
export function Btn({ v = 'primary', children, style, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { v?: BtnVar }) {
  const bg: Record<BtnVar, string> = { primary: 'var(--accent)', ghost: 'transparent', danger: 'var(--red)', success: 'var(--green)', soft: 'var(--surface2)' }
  return (
    <button {...rest} style={{
      padding: '8px 14px', borderRadius: 8, fontSize: 13, fontWeight: 600, color: v === 'ghost' ? 'var(--muted)' : v === 'soft' ? 'var(--text)' : '#fff',
      background: bg[v], border: v === 'ghost' ? '1px solid var(--border)' : 'none',
      opacity: rest.disabled ? 0.45 : 1, cursor: rest.disabled ? 'not-allowed' : 'pointer', ...style,
    }}>{children}</button>
  )
}

const campo: CSSProperties = {
  background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 8, padding: '8px 10px',
  color: 'var(--text)', fontSize: 13, fontFamily: 'inherit', width: '100%',
}
export function Input(p: InputHTMLAttributes<HTMLInputElement>) { return <input {...p} style={{ ...campo, ...p.style }} /> }
export function Select(p: SelectHTMLAttributes<HTMLSelectElement>) { return <select {...p} style={{ ...campo, ...p.style }} /> }
export function Field({ label, children, style }: { label: string; children: ReactNode; style?: CSSProperties }) {
  return <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, color: 'var(--muted)', ...style }}>{label}{children}</label>
}

export function Badge({ cor, children }: { cor: string; children: ReactNode }) {
  return <span style={{ display: 'inline-block', padding: '2px 8px', borderRadius: 20, fontSize: 11, fontWeight: 600, background: cor + '26', color: cor, whiteSpace: 'nowrap' }}>{children}</span>
}

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: [T, string][] }) {
  return (
    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', background: 'var(--surface)', border: '1px solid var(--border)', padding: 4, borderRadius: 10, marginBottom: 20, width: 'fit-content' }}>
      {items.map(([k, l]) => (
        <button key={k} onClick={() => onChange(k)} style={{
          padding: '7px 14px', borderRadius: 7, fontSize: 13, fontWeight: 600,
          background: value === k ? 'var(--accent)' : 'transparent', color: value === k ? '#fff' : 'var(--muted)',
        }}>{l}</button>
      ))}
    </div>
  )
}

export function Titulo({ t, s, acoes }: { t: string; s?: string; acoes?: ReactNode }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 12, flexWrap: 'wrap', marginBottom: 20 }}>
      <div>
        <h1 style={{ fontSize: 22, fontWeight: 700, marginBottom: 4 }}>{t}</h1>
        {s && <p style={{ color: 'var(--muted)', fontSize: 14 }}>{s}</p>}
      </div>
      {acoes && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>{acoes}</div>}
    </div>
  )
}

export function Kpi({ label, valor, cor = 'var(--text)', sub }: { label: string; valor: ReactNode; cor?: string; sub?: string }) {
  return (
    <Card style={{ padding: 14 }}>
      <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 6 }}>{label}</div>
      <div style={{ fontSize: 24, fontWeight: 700, color: cor }}>{valor}</div>
      {sub && <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>{sub}</div>}
    </Card>
  )
}

export function Modal({ titulo, onClose, children, largura = 520 }: { titulo: string; onClose: () => void; children: ReactNode; largura?: number }) {
  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(2,6,23,.7)', zIndex: 200, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div onClick={e => e.stopPropagation()} style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, width: '100%', maxWidth: largura, maxHeight: '90vh', overflow: 'auto', padding: 20 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <h2 style={{ fontSize: 17, fontWeight: 700 }}>{titulo}</h2>
          <button onClick={onClose} aria-label="Fechar" style={{ background: 'transparent', color: 'var(--muted)', fontSize: 20 }}>×</button>
        </div>
        {children}
      </div>
    </div>
  )
}

export const th: CSSProperties = { textAlign: 'left', padding: '10px 12px', fontSize: 11, color: 'var(--muted)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.04em', borderBottom: '1px solid var(--border)', whiteSpace: 'nowrap' }
export const td: CSSProperties = { padding: '10px 12px', fontSize: 13, borderBottom: '1px solid var(--border)' }
export const grid = (min: number, gap = 12): CSSProperties => ({ display: 'grid', gridTemplateColumns: `repeat(auto-fill, minmax(${min}px, 1fr))`, gap })
