// Componentes visuais reutilizáveis das telas de RH (seguem os tokens de src/index.css).
import { CSSProperties, ReactNode } from 'react'
import { funcionarios } from '../data/mockData'

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="no-print" style={{ marginBottom: 24, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 16, flexWrap: 'wrap' }}>
      <div>
        <h1 style={{ fontSize: 22, fontWeight: 700, marginBottom: 4 }}>{title}</h1>
        {subtitle && <p style={{ color: 'var(--muted)', fontSize: 14 }}>{subtitle}</p>}
      </div>
      {actions && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{actions}</div>}
    </div>
  )
}

export function Card({ children, style, title }: { children: ReactNode; style?: CSSProperties; title?: string }) {
  return (
    <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', padding: 20, ...style }}>
      {title && <h2 style={{ fontSize: 13, fontWeight: 600, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 14 }}>{title}</h2>}
      {children}
    </div>
  )
}

export function Badge({ color, children }: { color: string; children: ReactNode }) {
  return (
    <span style={{ fontSize: 11, fontWeight: 600, color, background: color + '22', padding: '3px 9px', borderRadius: 20, whiteSpace: 'nowrap' }}>
      {children}
    </span>
  )
}

export function Stat({ label, value, color = 'var(--text)', hint }: { label: string; value: ReactNode; color?: string; hint?: string }) {
  return (
    <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', padding: '16px 18px' }}>
      <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 6 }}>{label}</div>
      <div style={{ fontSize: 24, fontWeight: 700, color, fontVariantNumeric: 'tabular-nums' }}>{value}</div>
      {hint && <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>{hint}</div>}
    </div>
  )
}

export function Avatar({ fid, size = 32 }: { fid: string; size?: number }) {
  const f = funcionarios.find(x => x.id === fid)
  return (
    <div style={{
      width: size, height: size, borderRadius: '50%', flexShrink: 0,
      background: 'linear-gradient(135deg, var(--accent), var(--accent2))',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      fontSize: size * 0.34, fontWeight: 700, color: '#fff',
    }}>{f?.foto}</div>
  )
}

export const inputStyle: CSSProperties = {
  width: '100%', padding: '9px 12px', borderRadius: 8, fontSize: 13,
  background: 'var(--surface2)', color: 'var(--text)', border: '1px solid var(--border)', fontFamily: 'inherit',
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, color: 'var(--muted)' }}>
      {label}
      {children}
    </label>
  )
}

export function Btn({ children, onClick, variant = 'primary', disabled, type = 'button' }: {
  children: ReactNode; onClick?: () => void; variant?: 'primary' | 'ghost' | 'success' | 'danger'; disabled?: boolean; type?: 'button' | 'submit'
}) {
  const bg = { primary: 'var(--accent)', ghost: 'var(--surface)', success: '#16a34a', danger: '#dc2626' }[variant]
  return (
    <button type={type} onClick={onClick} disabled={disabled} style={{
      padding: '8px 14px', borderRadius: 8, fontSize: 13, fontWeight: 600,
      background: bg, color: variant === 'ghost' ? 'var(--text)' : '#fff',
      border: variant === 'ghost' ? '1px solid var(--border)' : 'none',
      opacity: disabled ? 0.5 : 1, cursor: disabled ? 'not-allowed' : 'pointer',
    }}>{children}</button>
  )
}

export function FuncSelect({ value, onChange, todos }: { value: string; onChange: (v: string) => void; todos?: boolean }) {
  return (
    <select value={value} onChange={e => onChange(e.target.value)} style={{ ...inputStyle, width: 'auto', minWidth: 180 }}>
      {todos && <option value="todos">Todos os colaboradores</option>}
      {funcionarios.map(f => <option key={f.id} value={f.id}>{f.nome}</option>)}
    </select>
  )
}

export const fmtData = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })
export const fmtDataCurta = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' })
