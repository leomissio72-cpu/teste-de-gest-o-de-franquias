import { useEffect, useSyncExternalStore } from 'react'
import { getFirestoreLazy } from './firebase'

/**
 * Camada de dados única: coleções reativas compartilhadas entre telas.
 * - Sem Firebase: persiste em localStorage (chave "gf:<colecao>").
 * - Com Firebase: sincroniza em tempo real com o Firestore (coleção "<colecao>").
 */
export interface Doc { id: string }

type Listener = () => void
interface Col<T extends Doc> { items: T[]; listeners: Set<Listener>; started: boolean; seed: () => T[] }

const cols = new Map<string, Col<Doc>>()
const LS = (n: string) => `gf:${n}`

function limpar<T>(o: T): T {
  // Firestore não aceita undefined
  return JSON.parse(JSON.stringify(o))
}

function getCol<T extends Doc>(name: string, seed: () => T[]): Col<T> {
  let c = cols.get(name) as Col<T> | undefined
  if (!c) {
    let items: T[] | null = null
    try {
      const raw = localStorage.getItem(LS(name))
      if (raw) items = JSON.parse(raw)
    } catch { /* ignora */ }
    if (!items) {
      items = seed()
      try { localStorage.setItem(LS(name), JSON.stringify(items)) } catch { /* cota */ }
    }
    c = { items, listeners: new Set(), started: false, seed }
    cols.set(name, c as unknown as Col<Doc>)
  }
  return c
}

function emit(name: string) {
  const c = cols.get(name)
  if (!c) return
  try { localStorage.setItem(LS(name), JSON.stringify(c.items)) } catch (e) {
    console.warn('localStorage cheio', e)
  }
  c.listeners.forEach(l => l())
}

async function startRemote(name: string) {
  const c = cols.get(name)
  if (!c || c.started) return
  c.started = true
  const f = await getFirestoreLazy()
  if (!f) return
  const { db, fs: { collection, doc, onSnapshot, writeBatch } } = f
  let primeiro = true
  onSnapshot(collection(db, name), snap => {
    if (primeiro && snap.empty && c.items.length) {
      // Primeira vez no Firestore: envia os dados locais/seed
      for (let i = 0; i < c.items.length; i += 400) {
        const b = writeBatch(db)
        c.items.slice(i, i + 400).forEach(it => b.set(doc(db, name, it.id), limpar(it)))
        b.commit().catch(console.error)
      }
      primeiro = false
      return
    }
    primeiro = false
    c.items = snap.docs.map(d => ({ ...(d.data() as Doc), id: d.id }))
    emit(name)
  }, err => console.error('Firestore', name, err))
}

export function upsert<T extends Doc>(name: string, item: T) {
  const c = cols.get(name)
  if (!c) return
  const i = c.items.findIndex(x => x.id === item.id)
  c.items = i >= 0 ? c.items.map(x => (x.id === item.id ? item : x)) : [...c.items, item]
  emit(name)
  getFirestoreLazy().then(f => f && f.fs.setDoc(f.fs.doc(f.db, name, item.id), limpar(item))).catch(console.error)
}

export function remove(name: string, id: string) {
  const c = cols.get(name)
  if (!c) return
  c.items = c.items.filter(x => x.id !== id)
  emit(name)
  getFirestoreLazy().then(f => f && f.fs.deleteDoc(f.fs.doc(f.db, name, id))).catch(console.error)
}

export function useCollection<T extends Doc>(name: string, seed: () => T[] = () => []) {
  const c = getCol<T>(name, seed)
  const items = useSyncExternalStore(
    l => { c.listeners.add(l); return () => { c.listeners.delete(l) } },
    () => c.items,
  )
  useEffect(() => { startRemote(name) }, [name])
  return {
    items,
    upsert: (it: T) => upsert<T>(name, it),
    remove: (id: string) => remove(name, id),
  }
}

export function uid(prefix = '') {
  return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 7)
}

export const hojeISO = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
export const isoDe = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
export const horaAgora = () => {
  const d = new Date()
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}
export const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
export const minutos = (h: string) => { const [a, b] = h.split(':').map(Number); return a * 60 + b }
