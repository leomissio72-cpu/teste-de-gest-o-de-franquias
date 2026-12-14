import { useState } from 'react'
import RegistroPontoView from './components/RegistroPontoView'
import DashboardGestor from './components/DashboardGestor'
import EscalaView from './components/EscalaView'
import RHView from './modules/rh/RHView'
import PDVView from './modules/pdv/PDVView'
import SegmentacaoView from './modules/segmentacao/SegmentacaoView'
import { firebaseAtivo } from './lib/firebase'
import { DialogoHost } from './lib/dialogo'

type View = 'registro' | 'dashboard' | 'escala' | 'rh' | 'pdv' | 'segmentacao'

export default function App() {
  const [view, setView] = useState<View>(() => (location.hash.slice(1) as View) || 'rh')

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg)' }}>
      <header style={{
        background: 'var(--surface)',
        borderBottom: '1px solid var(--border)',
        padding: '8px 24px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: 8,
        minHeight: 60,
        position: 'sticky',
        top: 0,
        zIndex: 100,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{
            width: 36, height: 36, borderRadius: 8,
            background: 'linear-gradient(135deg, var(--accent), var(--accent2))',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontWeight: 700, fontSize: 14, color: '#fff',
          }}>GP</div>
          <span style={{ fontWeight: 700, fontSize: 15 }}>Gestão de Franquias</span>
          <span style={{
            fontSize: 11, background: 'var(--accent)', color: '#fff',
            padding: '2px 8px', borderRadius: 20, fontWeight: 600,
          }}>BETA</span>
          <span title={firebaseAtivo ? 'Dados sincronizados no Firebase Firestore' : 'Modo teste: dados salvos neste navegador'} style={{
            fontSize: 11, padding: '2px 8px', borderRadius: 20, fontWeight: 600,
            background: firebaseAtivo ? '#f59e0b26' : '#64748b26', color: firebaseAtivo ? '#f59e0b' : 'var(--muted)',
          }}>{firebaseAtivo ? '● Firebase' : '● Local'}</span>
        </div>

        <nav style={{ display: 'flex', gap: 4, overflowX: 'auto', maxWidth: '100%' }}>
          {([
            ['rh', 'RH'],
            ['pdv', 'PDV'],
            ['segmentacao', 'Segmentação'],
            ['registro', 'Registrar Ponto'],
            ['dashboard', 'Dashboard'],
            ['escala', 'Escala'],
          ] as [View, string][]).map(([v, label]) => (
            <button
              key={v}
              onClick={() => { setView(v); location.hash = v }}
              style={{
                padding: '6px 14px',
                borderRadius: 8,
                fontSize: 13,
                fontWeight: 500,
                background: view === v ? 'var(--accent)' : 'transparent',
                color: view === v ? '#fff' : 'var(--muted)',
                transition: 'all .15s',
                whiteSpace: 'nowrap',
              }}
            >{label}</button>
          ))}
        </nav>
      </header>

      <main style={{ maxWidth: view === 'pdv' || view === 'rh' ? 1360 : 1100, margin: '0 auto', padding: '32px 16px' }}>
        {view === 'registro' && <RegistroPontoView />}
        {view === 'dashboard' && <DashboardGestor />}
        {view === 'escala' && <EscalaView />}
        {view === 'rh' && <RHView />}
        {view === 'pdv' && <PDVView />}
        {view === 'segmentacao' && <SegmentacaoView />}
      </main>
      <DialogoHost />
    </div>
  )
}
