import { useUnidades } from '../lib/estado'
import { useMemo, useState } from 'react'
import { usePDV } from './dados'
import { Badge, Btn, Card, Field, Input, Modal, Select } from '../lib/ui'
import { brl, hojeISO, horaAgora, uid } from '../lib/store'
import { confirmar, pedirTexto } from '../lib/dialogo'
import { FORMAS, subtotal, totalComanda, type Comanda, type FormaPagamento, type Produto } from '../lib/dominio'

const CAIXAS = ['PDV 1', 'PDV 2', 'PDV 3']

function minutosAberta(c: Comanda) {
  return Math.max(0, Math.round((Date.now() - new Date(c.abertaEm).getTime()) / 60000))
}
export function rotulo(c: Comanda) {
  return c.tipo === 'mesa' ? `Mesa ${c.mesa}` : c.tipo === 'balcao' ? `Balcão #${c.numero}` : `Comanda ${c.numero}`
}

export default function Caixa() {
  const UNIDADES = useUnidades()
  const { produtos, comandas, qtdMesas } = usePDV()
  const [unidade, setUnidade] = useState(UNIDADES[0])
  const [caixa, setCaixa] = useState('todos')
  const [selId, setSelId] = useState<string | null>(null)
  const [nova, setNova] = useState(false)
  const [fechar, setFechar] = useState<Comanda | null>(null)
  const [busca, setBusca] = useState('')
  const [cat, setCat] = useState('Todas')

  const abertas = comandas.items
    .filter(c => c.status === 'aberta' && c.unidade === unidade && (caixa === 'todos' || c.caixa === caixa))
    .sort((a, b) => a.abertaEm.localeCompare(b.abertaEm))
  const sel = comandas.items.find(c => c.id === selId && c.status === 'aberta') || null
  const mesasOcupadas = new Map(comandas.items.filter(c => c.status === 'aberta' && c.unidade === unidade && c.tipo === 'mesa').map(c => [c.mesa!, c]))
  const ativos = produtos.items.filter(p => p.ativo)
  const cats = ['Todas', ...Array.from(new Set(ativos.map(p => p.categoria)))]
  const visiveis = ativos.filter(p => (cat === 'Todas' || p.categoria === cat) &&
    (!busca || p.nome.toLowerCase().includes(busca.toLowerCase()) || p.codigo === busca))

  const proximoNumero = () => comandas.items.reduce((m, c) => Math.max(m, c.numero), 0) + 1

  function abrir(dados: Partial<Comanda>) {
    const agora = new Date()
    const c: Comanda = {
      id: uid('cmd'), numero: proximoNumero(), tipo: 'comanda', unidade, caixa: caixa === 'todos' ? CAIXAS[0] : caixa,
      itens: [], status: 'aberta', abertaEm: agora.toISOString(), data: hojeISO(), desconto: 0, taxaServico: false, pagamentos: [], ...dados,
    }
    comandas.upsert(c); setSelId(c.id); return c
  }
  function addProduto(p: Produto) {
    const alvo = sel || abrir({ tipo: 'balcao' })
    const ex = alvo.itens.find(i => i.produtoId === p.id && !i.obs)
    const itens = ex
      ? alvo.itens.map(i => (i === ex ? { ...i, qtd: i.qtd + 1 } : i))
      : [...alvo.itens, { id: uid('it'), produtoId: p.id, nome: p.nome, preco: p.preco, qtd: 1, hora: horaAgora() }]
    comandas.upsert({ ...alvo, itens })
  }
  function setQtd(itemId: string, d: number) {
    if (!sel) return
    comandas.upsert({ ...sel, itens: sel.itens.map(i => i.id === itemId ? { ...i, qtd: i.qtd + d } : i).filter(i => i.qtd > 0) })
  }
  async function setObs(itemId: string) {
    if (!sel) return
    const it = sel.itens.find(i => i.id === itemId); const obs = await pedirTexto('Observação do item (ex.: sem cebola)', it?.obs || '')
    if (obs === null) return
    comandas.upsert({ ...sel, itens: sel.itens.map(i => i.id === itemId ? { ...i, obs: obs || undefined } : i) })
  }
  async function cancelar() {
    if (!sel || !await confirmar(`Cancelar ${rotulo(sel)}?`)) return
    comandas.upsert({ ...sel, status: 'cancelada', fechadaEm: new Date().toISOString() }); setSelId(null)
  }

  const totalAberto = abertas.reduce((s, c) => s + totalComanda(c), 0)

  return (
    <div>
      {/* barra superior */}
      <Card style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: 14 }}>
        <Field label="Unidade" style={{ width: 180 }}><Select value={unidade} onChange={e => { setUnidade(e.target.value); setSelId(null) }}>{UNIDADES.map(u => <option key={u}>{u}</option>)}</Select></Field>
        <Field label="Caixa / PDV" style={{ width: 140 }}><Select value={caixa} onChange={e => setCaixa(e.target.value)}>
          <option value="todos">Todos (visão única)</option>{CAIXAS.map(c => <option key={c}>{c}</option>)}
        </Select></Field>
        <div style={{ fontSize: 13, color: 'var(--muted)', paddingBottom: 8 }}>
          <b style={{ color: 'var(--text)' }}>{abertas.length}</b> abertas · <b style={{ color: 'var(--text)' }}>{brl(totalAberto)}</b> em aberto
        </div>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
          <Btn v="soft" onClick={() => setNova(true)}>+ Mesa / comanda</Btn>
          <Btn v="success" onClick={() => abrir({ tipo: 'balcao' })}>⚡ Venda rápida</Btn>
        </div>
      </Card>

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1.1fr) minmax(0,1fr)', gap: 14 }} className="pdv-grid">
        {/* ESQUERDA: todas as comandas abertas + mapa de mesas */}
        <div>
          <div style={{ fontSize: 12, color: 'var(--muted)', fontWeight: 600, marginBottom: 8 }}>MESAS</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(64px,1fr))', gap: 6, marginBottom: 16 }}>
            {Array.from({ length: qtdMesas }, (_, i) => i + 1).map(m => {
              const c = mesasOcupadas.get(m)
              return (
                <button key={m} onClick={() => c ? setSelId(c.id) : abrir({ tipo: 'mesa', mesa: m })}
                  title={c ? `${brl(totalComanda(c))} · ${minutosAberta(c)} min` : 'Livre — clique para abrir'}
                  style={{
                    padding: '10px 4px', borderRadius: 8, fontWeight: 700, fontSize: 14, color: c ? '#fff' : 'var(--text)',
                    background: c ? (c.id === selId ? 'var(--accent)' : '#d97706') : 'var(--surface2)',
                    border: `1px solid ${c ? '#f59e0b' : 'var(--border)'}`,
                  }}>
                  {m}
                  {c && <div style={{ fontSize: 10, fontWeight: 500 }}>{brl(totalComanda(c)).replace('R$', '').trim()}</div>}
                </button>
              )
            })}
          </div>

          <div style={{ fontSize: 12, color: 'var(--muted)', fontWeight: 600, marginBottom: 8 }}>COMANDAS ABERTAS (todas na mesma tela)</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(170px,1fr))', gap: 8 }}>
            {abertas.map(c => (
              <Card key={c.id} onClick={() => setSelId(c.id)} style={{
                padding: 12, cursor: 'pointer', borderColor: c.id === selId ? 'var(--accent)' : 'var(--border)',
                boxShadow: c.id === selId ? '0 0 0 1px var(--accent)' : undefined,
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <b style={{ fontSize: 14 }}>{rotulo(c)}</b>
                  <span style={{ fontSize: 11, color: minutosAberta(c) > 90 ? 'var(--red)' : 'var(--muted)' }}>{minutosAberta(c)} min</span>
                </div>
                {c.cliente && <div style={{ fontSize: 11, color: 'var(--muted)' }}>{c.cliente}</div>}
                <div style={{ fontSize: 11, color: 'var(--muted)', margin: '4px 0' }}>{c.itens.reduce((s, i) => s + i.qtd, 0)} itens · {c.caixa}</div>
                <div style={{ fontSize: 17, fontWeight: 700 }}>{brl(totalComanda(c))}</div>
                <Btn v="success" style={{ width: '100%', marginTop: 8, padding: 6, fontSize: 12 }} disabled={!c.itens.length}
                  onClick={e => { e.stopPropagation(); setFechar(c) }}>Fechar</Btn>
              </Card>
            ))}
            {!abertas.length && <Card style={{ color: 'var(--muted)', fontSize: 13 }}>Nenhuma comanda aberta. Clique numa mesa, em “+ Mesa / comanda” ou em “Venda rápida”.</Card>}
          </div>
        </div>

        {/* DIREITA: comanda selecionada + cardápio */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <Card>
            {sel ? <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <div><b style={{ fontSize: 16 }}>{rotulo(sel)}</b> {sel.cliente && <span style={{ color: 'var(--muted)', fontSize: 12 }}>· {sel.cliente}</span>}</div>
                <Badge cor="#f59e0b">aberta {new Date(sel.abertaEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</Badge>
              </div>
              <div style={{ maxHeight: 220, overflowY: 'auto' }}>
                {sel.itens.map(i => (
                  <div key={i.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 0', borderBottom: '1px solid var(--border)' }}>
                    <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                      <Btn v="soft" style={{ padding: '2px 8px' }} onClick={() => setQtd(i.id, -1)}>−</Btn>
                      <b style={{ minWidth: 20, textAlign: 'center', fontSize: 13 }}>{i.qtd}</b>
                      <Btn v="soft" style={{ padding: '2px 8px' }} onClick={() => setQtd(i.id, 1)}>+</Btn>
                    </div>
                    <div style={{ flex: 1, fontSize: 13, cursor: 'pointer' }} onClick={() => setObs(i.id)} title="Clique para observação">
                      {i.nome}{i.obs && <div style={{ fontSize: 11, color: 'var(--yellow)' }}>↳ {i.obs}</div>}
                    </div>
                    <div style={{ fontSize: 13, fontWeight: 600 }}>{brl(i.preco * i.qtd)}</div>
                  </div>
                ))}
                {!sel.itens.length && <div style={{ color: 'var(--muted)', fontSize: 13, padding: 8 }}>Toque nos produtos abaixo para lançar.</div>}
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 10, fontSize: 18, fontWeight: 700 }}>
                <span>Total</span><span>{brl(subtotal(sel))}</span>
              </div>
              <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                <Btn v="ghost" onClick={cancelar}>Cancelar</Btn>
                <Btn v="ghost" onClick={() => setSelId(null)}>Soltar</Btn>
                <Btn v="success" style={{ flex: 1 }} disabled={!sel.itens.length} onClick={() => setFechar(sel)}>Fechar conta</Btn>
              </div>
            </> : <div style={{ color: 'var(--muted)', fontSize: 13 }}>Selecione uma comanda — ou toque num produto para iniciar uma <b>venda rápida</b> de balcão.</div>}
          </Card>

          <Card>
            <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
              <Input placeholder="Buscar produto ou código…" value={busca} onChange={e => setBusca(e.target.value)} />
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
              {cats.map(c => (
                <button key={c} onClick={() => setCat(c)} style={{ padding: '4px 10px', borderRadius: 20, fontSize: 12, fontWeight: 600, background: cat === c ? 'var(--accent)' : 'var(--surface2)', color: cat === c ? '#fff' : 'var(--text)' }}>{c}</button>
              ))}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(120px,1fr))', gap: 6, maxHeight: 340, overflowY: 'auto' }}>
              {visiveis.map(p => (
                <button key={p.id} onClick={() => addProduto(p)} style={{
                  textAlign: 'left', padding: 10, borderRadius: 8, background: 'var(--bg)', border: '1px solid var(--border)', color: 'var(--text)',
                }}>
                  <div style={{ fontSize: 12, fontWeight: 600, minHeight: 30 }}>{p.nome}</div>
                  <div style={{ fontSize: 13, color: 'var(--green)', fontWeight: 700 }}>{brl(p.preco)}</div>
                </button>
              ))}
            </div>
          </Card>
        </div>
      </div>

      {nova && <NovaComanda qtdMesas={qtdMesas} ocupadas={mesasOcupadas} onClose={() => setNova(false)}
        onAbrir={d => { abrir(d); setNova(false) }} />}
      {fechar && <Fechamento comanda={fechar} onClose={() => setFechar(null)} onConfirmar={c => {
        comandas.upsert(c); setFechar(null); if (selId === c.id) setSelId(null)
      }} />}
    </div>
  )
}

function NovaComanda({ qtdMesas, ocupadas, onClose, onAbrir }: {
  qtdMesas: number; ocupadas: Map<number, Comanda>; onClose: () => void; onAbrir: (d: Partial<Comanda>) => void
}) {
  const [tipo, setTipo] = useState<Comanda['tipo']>('mesa')
  const livres = Array.from({ length: qtdMesas }, (_, i) => i + 1).filter(m => !ocupadas.has(m))
  const [mesa, setMesa] = useState(livres[0] || 1)
  const [cliente, setCliente] = useState('')
  const [garcom, setGarcom] = useState('')
  return (
    <Modal titulo="Abrir mesa / comanda" onClose={onClose} largura={420}>
      <div style={{ display: 'grid', gap: 12 }}>
        <Field label="Tipo"><Select value={tipo} onChange={e => setTipo(e.target.value as Comanda['tipo'])}>
          <option value="mesa">Mesa</option><option value="comanda">Comanda individual (cartão/ficha)</option><option value="balcao">Balcão / viagem</option>
        </Select></Field>
        {tipo === 'mesa' && <Field label="Mesa"><Select value={mesa} onChange={e => setMesa(Number(e.target.value))}>
          {livres.map(m => <option key={m} value={m}>Mesa {m}</option>)}
        </Select></Field>}
        <Field label="Cliente (opcional)"><Input value={cliente} onChange={e => setCliente(e.target.value)} /></Field>
        <Field label="Garçom (opcional)"><Input value={garcom} onChange={e => setGarcom(e.target.value)} /></Field>
        <Btn disabled={tipo === 'mesa' && !livres.length} onClick={() => onAbrir({ tipo, mesa: tipo === 'mesa' ? mesa : undefined, cliente: cliente || undefined, garcom: garcom || undefined })}>Abrir</Btn>
      </div>
    </Modal>
  )
}

function Fechamento({ comanda, onClose, onConfirmar }: { comanda: Comanda; onClose: () => void; onConfirmar: (c: Comanda) => void }) {
  const UNIDADES = useUnidades()
  const [taxa, setTaxa] = useState(comanda.tipo === 'mesa')
  const [desconto, setDesconto] = useState(0)
  const [pags, setPags] = useState<{ forma: FormaPagamento; valor: number }[]>([])
  const [forma, setForma] = useState<FormaPagamento>('pix')
  const [pessoas, setPessoas] = useState(1)
  const c = { ...comanda, taxaServico: taxa, desconto }
  const total = totalComanda(c)
  const pago = pags.reduce((s, p) => s + p.valor, 0)
  const falta = Math.max(0, +(total - pago).toFixed(2))
  const troco = Math.max(0, +(pago - total).toFixed(2))
  const [valor, setValor] = useState('')
  const sugestao = useMemo(() => (falta / Math.max(1, pessoas)).toFixed(2), [falta, pessoas])

  function addPag() {
    const v = Number((valor || sugestao).replace(',', '.'))
    if (!v || v <= 0) return
    setPags([...pags, { forma, valor: v }]); setValor('')
  }
  function confirmar() {
    const pagamentos = troco > 0
      ? pags.map((p, i) => (i === pags.length - 1 ? { ...p, valor: +(p.valor - troco).toFixed(2) } : p))
      : pags
    onConfirmar({ ...c, pagamentos, status: 'fechada', fechadaEm: new Date().toISOString(), data: hojeISO() })
  }

  return (
    <Modal titulo={`Fechar ${rotulo(comanda)}`} onClose={onClose} largura={480}>
      <div style={{ display: 'grid', gap: 10, fontSize: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Subtotal</span><b>{brl(subtotal(comanda))}</b></div>
        <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span><input type="checkbox" checked={taxa} onChange={e => setTaxa(e.target.checked)} /> Taxa de serviço 10%</span>
          <span>{brl(taxa ? subtotal(comanda) * 0.1 : 0)}</span>
        </label>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <span>Desconto (R$)</span><Input type="number" step="0.01" value={desconto || ''} onChange={e => setDesconto(Number(e.target.value))} style={{ width: 120 }} />
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 20, fontWeight: 800, borderTop: '1px solid var(--border)', paddingTop: 10 }}>
          <span>Total</span><span>{brl(total)}</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--muted)' }}>
          Dividir por <Input type="number" min={1} value={pessoas} onChange={e => setPessoas(Math.max(1, Number(e.target.value)))} style={{ width: 70 }} /> pessoas → {brl(Number(sugestao))} cada
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {(Object.keys(FORMAS) as FormaPagamento[]).map(f => (
            <button key={f} onClick={() => setForma(f)} style={{ padding: '6px 10px', borderRadius: 8, fontSize: 12, fontWeight: 600, color: forma === f ? '#fff' : 'var(--text)', background: forma === f ? 'var(--accent)' : 'var(--surface2)' }}>{FORMAS[f]}</button>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <Input placeholder={sugestao} value={valor} onChange={e => setValor(e.target.value)} onKeyDown={e => e.key === 'Enter' && addPag()} />
          <Btn onClick={addPag} disabled={falta <= 0}>Adicionar</Btn>
        </div>
        {pags.map((p, i) => (
          <div key={i} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
            <span>{FORMAS[p.forma]}</span>
            <span>{brl(p.valor)} <button onClick={() => setPags(pags.filter((_, j) => j !== i))} style={{ background: 'transparent', color: 'var(--red)', marginLeft: 6 }}>×</button></span>
          </div>
        ))}
        <div style={{ display: 'flex', justifyContent: 'space-between', color: falta > 0 ? 'var(--yellow)' : 'var(--green)', fontWeight: 700 }}>
          <span>{falta > 0 ? 'Falta pagar' : troco > 0 ? 'Troco' : 'Quitado'}</span><span>{brl(falta > 0 ? falta : troco)}</span>
        </div>
        <Btn v="success" style={{ padding: 12 }} disabled={falta > 0} onClick={confirmar}>Confirmar e fechar venda</Btn>
      </div>
    </Modal>
  )
}
