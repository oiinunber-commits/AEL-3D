import { useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import type { OrderRow, Post, Product, Segment, Store } from '../lib/types';
import { brl, publicBaseUrl, storeLink } from '../lib/types';
import { IconQr, IconStore } from './icons';

interface Props {
  user: User;
  /** Loja da URL atual (pode ser de outra pessoa). */
  currentStore: Store | null;
  onStoreChanged: (store: Store) => void;
  onClose: () => void;
}

type Tab = 'pedidos' | 'produtos' | 'feed' | 'qr' | 'loja';

const STATUS_FLOW: OrderRow['status'][] = ['novo', 'preparando', 'pronto', 'entregue'];

function slugify(text: string): string {
  return text
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50);
}

export default function OwnerPanel({ user, currentStore, onStoreChanged, onClose }: Props) {
  const [myStores, setMyStores] = useState<Store[] | null>(null);
  const [store, setStore] = useState<Store | null>(null);
  const [tab, setTab] = useState<Tab>('pedidos');
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [posts, setPosts] = useState<Post[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Formulário de loja nova
  const [newName, setNewName] = useState('');
  const [newSlug, setNewSlug] = useState('');
  const [newSegment, setNewSegment] = useState<Segment>('alimentacao');
  const [newWhatsapp, setNewWhatsapp] = useState('');

  // Produto
  const [pName, setPName] = useState('');
  const [pPrice, setPPrice] = useState('');
  const [pCategory, setPCategory] = useState('Destaques');
  const [pDesc, setPDesc] = useState('');
  const [pImage, setPImage] = useState('');
  const [pModel, setPModel] = useState('');

  // Post
  const [postVideo, setPostVideo] = useState('');
  const [postCaption, setPostCaption] = useState('');
  const [postProduct, setPostProduct] = useState('');

  // QR
  const [qrTable, setQrTable] = useState<number | null>(1);
  const [qrDataUrl, setQrDataUrl] = useState('');

  const loadMyStores = useCallback(async () => {
    if (!supabase) return;
    const { data, error: err } = await supabase
      .from('stores').select('*').eq('owner_id', user.id).order('created_at');
    if (err) { setError(err.message); return; }
    const list = (data ?? []) as Store[];
    setMyStores(list);
    const preferred = list.find((s) => s.id === currentStore?.id) ?? list[0] ?? null;
    setStore(preferred);
  }, [user.id, currentStore?.id]);

  useEffect(() => { void loadMyStores(); }, [loadMyStores]);

  const loadStoreData = useCallback(async () => {
    if (!supabase || !store) return;
    const [o, p, f] = await Promise.all([
      supabase.from('orders')
        .select('id,store_id,customer_name,table_number,status,total_cents,created_at,order_items(id,name_snapshot,price_cents_snapshot,quantity)')
        .eq('store_id', store.id).order('created_at', { ascending: false }).limit(100),
      supabase.from('products').select('*').eq('store_id', store.id).order('sort_order'),
      supabase.from('posts').select('*').eq('store_id', store.id).order('created_at', { ascending: false }),
    ]);
    if (o.data) setOrders(o.data as unknown as OrderRow[]);
    if (p.data) setProducts(p.data as Product[]);
    if (f.data) setPosts(f.data as Post[]);
  }, [store]);

  useEffect(() => { void loadStoreData(); }, [loadStoreData]);

  // QR Code (gerado no aparelho, biblioteca qrcode)
  const qrUrl = useMemo(() => (store ? storeLink(store.slug, qrTable) : ''), [store, qrTable]);
  useEffect(() => {
    if (!qrUrl) return;
    let cancelled = false;
    import('qrcode')
      .then((mod) => mod.default.toDataURL(qrUrl, { width: 720, margin: 2, errorCorrectionLevel: 'M' }))
      .then((url) => { if (!cancelled) setQrDataUrl(url); })
      .catch(() => { if (!cancelled) setQrDataUrl(''); });
    return () => { cancelled = true; };
  }, [qrUrl]);

  const flash = (msg: string) => { setMessage(msg); setError(null); };
  const fail = (msg: string) => { setError(msg); setMessage(null); };

  const createStore = async () => {
    if (!supabase) return;
    const slug = slugify(newSlug || newName);
    if (newName.trim().length < 2 || slug.length < 3) {
      fail('Dê um nome para a loja (o link é gerado dele).');
      return;
    }
    setBusy(true);
    const { data, error: err } = await supabase.from('stores').insert({
      owner_id: user.id,
      name: newName.trim(),
      slug,
      segment: newSegment,
      whatsapp: newWhatsapp.replace(/\D/g, '') || null,
    }).select('*').single();
    setBusy(false);
    if (err) {
      fail(err.message.includes('duplicate') || err.message.includes('unique')
        ? 'Esse link de loja já existe. Escolha outro nome/link.'
        : err.message);
      return;
    }
    const created = data as Store;
    setMyStores((prev) => [...(prev ?? []), created]);
    setStore(created);
    onStoreChanged(created);
    flash(`Loja "${created.name}" criada. Link: ${storeLink(created.slug)}`);
  };

  const uploadMedia = async (file: File): Promise<string | null> => {
    if (!supabase || !store) return null;
    const okTypes = ['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm', 'model/gltf-binary'];
    const isGlb = file.name.toLowerCase().endsWith('.glb');
    if (!okTypes.includes(file.type) && !isGlb) {
      fail('Tipo de arquivo não aceito. Use foto (JPG/PNG/WebP), vídeo (MP4/WebM) ou modelo .glb.');
      return null;
    }
    if (file.size > 60 * 1024 * 1024) {
      fail('Arquivo muito grande (máximo 60 MB). Vídeo curto e leve funciona melhor no celular do cliente.');
      return null;
    }
    const ext = file.name.split('.').pop()?.toLowerCase() ?? 'bin';
    const path = `${store.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const { error: err } = await supabase.storage.from('media').upload(path, file, {
      contentType: isGlb ? 'model/gltf-binary' : file.type,
      upsert: false,
    });
    if (err) { fail(`Upload falhou: ${err.message}`); return null; }
    return supabase.storage.from('media').getPublicUrl(path).data.publicUrl;
  };

  const addProduct = async () => {
    if (!supabase || !store) return;
    const price = Math.round(parseFloat(pPrice.replace(',', '.')) * 100);
    if (!pName.trim() || Number.isNaN(price) || price < 0) {
      fail('Informe nome e preço do produto (ex.: 34,90).');
      return;
    }
    setBusy(true);
    const { error: err } = await supabase.from('products').insert({
      store_id: store.id,
      name: pName.trim(),
      description: pDesc.trim() || null,
      category: pCategory.trim() || 'Destaques',
      price_cents: price,
      image_url: pImage.trim() || null,
      model_url: pModel.trim() || null,
      sort_order: products.length + 1,
    });
    setBusy(false);
    if (err) { fail(err.message); return; }
    setPName(''); setPPrice(''); setPDesc(''); setPImage(''); setPModel('');
    flash('Produto adicionado ao catálogo.');
    void loadStoreData();
  };

  const deleteProduct = async (id: string) => {
    if (!supabase) return;
    await supabase.from('products').delete().eq('id', id);
    void loadStoreData();
  };

  const addPost = async () => {
    if (!supabase || !store) return;
    if (!postVideo.trim()) { fail('Cole o link do vídeo ou envie o arquivo do vídeo do produto.'); return; }
    setBusy(true);
    const { error: err } = await supabase.from('posts').insert({
      store_id: store.id,
      product_id: postProduct || null,
      video_url: postVideo.trim(),
      caption: postCaption.trim() || null,
    });
    setBusy(false);
    if (err) { fail(err.message); return; }
    setPostVideo(''); setPostCaption('');
    flash('Vídeo publicado no feed da loja.');
    void loadStoreData();
  };

  const deletePost = async (id: string) => {
    if (!supabase) return;
    await supabase.from('posts').delete().eq('id', id);
    void loadStoreData();
  };

  const advanceOrder = async (order: OrderRow) => {
    if (!supabase) return;
    const idx = STATUS_FLOW.indexOf(order.status);
    const next = STATUS_FLOW[Math.min(idx + 1, STATUS_FLOW.length - 1)];
    const { error: err } = await supabase.from('orders').update({ status: next }).eq('id', order.id);
    if (err) { fail(err.message); return; }
    void loadStoreData();
  };

  const cancelOrder = async (order: OrderRow) => {
    if (!supabase) return;
    await supabase.from('orders').update({ status: 'cancelado' }).eq('id', order.id);
    void loadStoreData();
  };

  const saveStoreSettings = async (patch: Partial<Store>) => {
    if (!supabase || !store) return;
    const { data, error: err } = await supabase
      .from('stores').update(patch).eq('id', store.id).select('*').single();
    if (err) { fail(err.message); return; }
    const updated = data as Store;
    setStore(updated);
    onStoreChanged(updated);
    flash('Loja atualizada.');
  };

  const downloadPlaque = async () => {
    if (!store || !qrDataUrl) return;
    const canvas = document.createElement('canvas');
    canvas.width = 900; canvas.height = 1200;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, 900, 1200);
    ctx.fillStyle = '#111111'; ctx.textAlign = 'center';
    ctx.font = '800 54px Arial'; ctx.fillText(store.name, 450, 110, 820);
    ctx.font = '600 38px Arial'; ctx.fillStyle = '#444444';
    ctx.fillText(qrTable ? `Mesa ${qrTable}` : 'Aponte a câmera', 450, 170);
    const img = new Image();
    await new Promise<void>((resolve) => { img.onload = () => resolve(); img.src = qrDataUrl; });
    ctx.drawImage(img, 110, 220, 680, 680);
    ctx.fillStyle = '#111111'; ctx.font = '600 34px Arial';
    ctx.fillText('Veja o produto em 3D na sua mesa', 450, 980, 820);
    ctx.fillStyle = '#8a6a25'; ctx.font = '800 34px Arial';
    ctx.fillText('A E L   3 D', 450, 1080);
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `ael3d-${store.slug}${qrTable ? `-mesa-${qrTable}` : ''}.png`;
    a.click();
  };

  const publicConfigured = Boolean(import.meta.env.VITE_PUBLIC_URL?.trim());

  if (myStores === null) {
    return <div className="section"><p className="muted">Carregando seu painel…</p></div>;
  }

  if (!store) {
    return (
      <div className="section">
        <h2><IconStore /> Criar minha loja</h2>
        <p className="muted">
          Você entrou com o Google. Crie a loja vinculada à sua conta: só você,
          dono dela, abre este painel. Outra pessoa logada no Google não entra aqui.
        </p>
        {error && <div className="notice error">{error}</div>}
        <div className="form-card" style={{ margin: '14px 0' }}>
          <label>Nome da loja</label>
          <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Ex.: Texano Hamburgueria" />
          <label>Link da loja (sem espaços)</label>
          <input value={newSlug} onChange={(e) => setNewSlug(slugify(e.target.value))} placeholder={slugify(newName) || 'texano-hamburgueria'} />
          <p className="muted">Cliente abre: {publicBaseUrl()}/?loja={slugify(newSlug || newName) || 'sua-loja'}</p>
          <label>Segmento</label>
          <select value={newSegment} onChange={(e) => setNewSegment(e.target.value as Segment)}>
            <option value="alimentacao">Alimentação (hamburgueria, pizzaria, açaí…)</option>
            <option value="loja">Loja (roupa, tênis, ótica, pet shop…)</option>
            <option value="servicos">Serviços (barbearia, salão, estética…)</option>
          </select>
          <label>WhatsApp de pedidos (DDD + número)</label>
          <input value={newWhatsapp} onChange={(e) => setNewWhatsapp(e.target.value)} inputMode="tel" placeholder="91999990000" />
          <div style={{ marginTop: 18 }}>
            <button className="btn primary" style={{ width: '100%' }} disabled={busy} onClick={() => void createStore()}>
              Criar minha loja
            </button>
          </div>
        </div>
        <button className="btn ghost" onClick={onClose}>Voltar para a loja</button>
      </div>
    );
  }

  const isCurrentStoreMine = currentStore?.id === store.id;

  return (
    <div>
      <div className="section" style={{ paddingBottom: 4 }}>
        <h2 style={{ marginBottom: 2 }}>Painel do dono</h2>
        <p className="muted">
          {store.name} · {storeLink(store.slug)}
          {!isCurrentStoreMine && ' (você está vendo a sua loja no painel)'}
        </p>
        {myStores.length > 1 && (
          <select
            value={store.id}
            onChange={(e) => setStore(myStores.find((s) => s.id === e.target.value) ?? store)}
            aria-label="Trocar de loja"
          >
            {myStores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        )}
      </div>

      <div className="panel-tabs">
        {(['pedidos', 'produtos', 'feed', 'qr', 'loja'] as Tab[]).map((t) => (
          <button key={t} className={`chip${tab === t ? ' on' : ''}`} onClick={() => setTab(t)}>
            {t === 'pedidos' ? `Pedidos${orders.filter((o) => o.status === 'novo').length ? ` (${orders.filter((o) => o.status === 'novo').length})` : ''}`
              : t === 'produtos' ? 'Produtos'
              : t === 'feed' ? 'Feed de vídeos'
              : t === 'qr' ? 'QR Code'
              : 'Loja'}
          </button>
        ))}
        <button className="chip" onClick={onClose}>Ver como cliente</button>
      </div>

      {message && <div className="notice">{message}</div>}
      {error && <div className="notice error">{error}</div>}

      {tab === 'pedidos' && (
        <div style={{ paddingTop: 12 }}>
          {orders.length === 0 && <p className="muted section">Nenhum pedido ainda. Quando o cliente pedir pela mesa, aparece aqui com o número da mesa.</p>}
          {orders.map((order) => (
            <div className="order-card" key={order.id}>
              <div className="order-head">
                <strong>{order.table_number ? `Mesa ${order.table_number}` : 'Balcão / retirada'}</strong>
                <span className={`status ${order.status}`}>{order.status}</span>
              </div>
              <p className="muted" style={{ margin: '6px 0' }}>
                {new Date(order.created_at).toLocaleString('pt-BR')}
                {order.customer_name ? ` · ${order.customer_name}` : ''}
              </p>
              {(order.order_items ?? []).map((item) => (
                <div key={item.id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, padding: '3px 0' }}>
                  <span>{item.quantity}× {item.name_snapshot}</span>
                  <span>{brl(item.price_cents_snapshot * item.quantity)}</span>
                </div>
              ))}
              <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, marginTop: 8 }}>
                <span>Total</span><span>{brl(order.total_cents)}</span>
              </div>
              {order.status !== 'entregue' && order.status !== 'cancelado' && (
                <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                  <button className="btn primary small" onClick={() => void advanceOrder(order)}>
                    {order.status === 'novo' ? 'Começar a preparar' : order.status === 'preparando' ? 'Marcar pronto' : 'Marcar entregue'}
                  </button>
                  <button className="btn small" onClick={() => void cancelOrder(order)}>Cancelar</button>
                </div>
              )}
            </div>
          ))}
          <div className="stack"><button className="btn" onClick={() => void loadStoreData()}>Atualizar pedidos</button></div>
        </div>
      )}

      {tab === 'produtos' && (
        <div style={{ paddingTop: 12 }}>
          <div className="form-card">
            <h3>Adicionar produto / serviço</h3>
            <label>Nome</label>
            <input value={pName} onChange={(e) => setPName(e.target.value)} placeholder="Ex.: Smash Duplo" />
            <div className="row2">
              <div><label>Preço (R$)</label><input value={pPrice} onChange={(e) => setPPrice(e.target.value)} inputMode="decimal" placeholder="34,90" /></div>
              <div><label>Categoria</label><input value={pCategory} onChange={(e) => setPCategory(e.target.value)} /></div>
            </div>
            <label>Descrição curta</label>
            <input value={pDesc} onChange={(e) => setPDesc(e.target.value)} />
            <label>Foto do produto (enviar arquivo ou colar link)</label>
            <input type="file" accept="image/*" onChange={async (e) => {
              const f = e.target.files?.[0]; if (!f) return;
              const url = await uploadMedia(f); if (url) setPImage(url);
            }} />
            <input style={{ marginTop: 8 }} value={pImage} onChange={(e) => setPImage(e.target.value)} placeholder="https://…/foto.jpg" />
            <label>Modelo 3D (.glb escaneado do produto real)</label>
            <input type="file" accept=".glb,model/gltf-binary" onChange={async (e) => {
              const f = e.target.files?.[0]; if (!f) return;
              const url = await uploadMedia(f); if (url) setPModel(url);
            }} />
            <input style={{ marginTop: 8 }} value={pModel} onChange={(e) => setPModel(e.target.value)} placeholder="https://…/produto.glb" />
            <p className="muted">
              Modelo realista vem do escaneamento do produto de verdade (30–40 fotos em volta dele,
              boa luz, fundo limpo) gerando o arquivo .glb. Sem .glb, a tela 3D mostra a foto.
            </p>
            <button className="btn primary" style={{ width: '100%' }} disabled={busy} onClick={() => void addProduct()}>
              Adicionar ao catálogo
            </button>
          </div>
          <div className="form-card">
            <h3>Catálogo atual ({products.length})</h3>
            {products.map((p) => (
              <div className="list-row" key={p.id}>
                {p.image_url ? <img src={p.image_url} alt="" /> : <span className="store-logo" style={{ width: 46, height: 46 }}>{p.name.slice(0, 1)}</span>}
                <div>
                  <div style={{ fontWeight: 700 }}>{p.name} {p.model_url && <span className="tag3d">3D</span>}</div>
                  <div className="muted">{p.category} · {brl(p.price_cents)}</div>
                </div>
                <span className="spacer" />
                <button className="btn small" onClick={() => void deleteProduct(p.id)}>Excluir</button>
              </div>
            ))}
            {products.length === 0 && <p className="muted">Nenhum produto ainda.</p>}
          </div>
        </div>
      )}

      {tab === 'feed' && (
        <div style={{ paddingTop: 12 }}>
          <div className="form-card">
            <h3>Postar vídeo do produto</h3>
            <p className="muted">Vídeo real da sua loja, vertical, curto. É ele que o cliente vê ao abrir o QR Code.</p>
            <label>Enviar vídeo (MP4/WebM, até 60 MB)</label>
            <input type="file" accept="video/mp4,video/webm" onChange={async (e) => {
              const f = e.target.files?.[0]; if (!f) return;
              const url = await uploadMedia(f); if (url) setPostVideo(url);
            }} />
            <label>Ou cole o link do vídeo</label>
            <input value={postVideo} onChange={(e) => setPostVideo(e.target.value)} placeholder="https://…/video.mp4" />
            <label>Produto do vídeo (para preço e botão de pedir)</label>
            <select value={postProduct} onChange={(e) => setPostProduct(e.target.value)}>
              <option value="">Sem produto vinculado</option>
              {products.map((p) => <option key={p.id} value={p.id}>{p.name} · {brl(p.price_cents)}</option>)}
            </select>
            <label>Legenda</label>
            <input value={postCaption} onChange={(e) => setPostCaption(e.target.value)} placeholder="Saindo da chapa agora…" maxLength={300} />
            <button className="btn primary" style={{ width: '100%', marginTop: 16 }} disabled={busy} onClick={() => void addPost()}>
              Publicar no feed
            </button>
          </div>
          <div className="form-card">
            <h3>Vídeos publicados ({posts.length})</h3>
            {posts.map((post) => (
              <div className="list-row" key={post.id}>
                <div>
                  <div style={{ fontWeight: 650 }}>{post.caption || 'Vídeo do produto'}</div>
                  <div className="muted">{new Date(post.created_at).toLocaleString('pt-BR')}</div>
                </div>
                <span className="spacer" />
                <button className="btn small" onClick={() => void deletePost(post.id)}>Excluir</button>
              </div>
            ))}
            {posts.length === 0 && <p className="muted">Feed vazio por enquanto — poste o primeiro vídeo.</p>}
          </div>
        </div>
      )}

      {tab === 'qr' && (
        <div style={{ paddingTop: 12 }}>
          {!publicConfigured && (
            <div className="notice">
              <strong>Atenção antes de imprimir:</strong> o endereço público final (VITE_PUBLIC_URL)
              ainda não foi configurado, então o QR usa o endereço onde o app está aberto agora
              ({publicBaseUrl()}). Configure o domínio final e gere de novo antes de imprimir plaquinhas.
            </div>
          )}
          <div className="section" style={{ paddingBottom: 8 }}>
            <h2 style={{ display: 'flex', gap: 8, alignItems: 'center' }}><IconQr /> QR Code da loja e das mesas</h2>
            <p className="muted">Cada mesa tem o seu QR: o pedido chega no painel já identificado com o número da mesa.</p>
          </div>
          <div className="chips">
            <button className={`chip${qrTable === null ? ' on' : ''}`} onClick={() => setQrTable(null)}>Loja (sem mesa)</button>
            {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => (
              <button key={n} className={`chip${qrTable === n ? ' on' : ''}`} onClick={() => setQrTable(n)}>
                Mesa {n}
              </button>
            ))}
          </div>
          <div className="qr-plaque">
            {qrDataUrl && <img src={qrDataUrl} alt={`QR Code ${store.name}${qrTable ? ` Mesa ${qrTable}` : ''}`} />}
            <div className="store">{store.name}</div>
            <div className="mesa">{qrTable ? `Mesa ${qrTable}` : 'Aponte a câmera'}</div>
            <div className="brand">AEL 3D</div>
          </div>
          <div className="section">
            <div className="link-box">{qrUrl}</div>
            <div style={{ display: 'grid', gap: 10, marginTop: 14 }}>
              <button className="btn primary" onClick={() => void downloadPlaque()}>Baixar plaquinha (PNG)</button>
              <button className="btn" onClick={() => window.print()}>Imprimir</button>
              <button className="btn" onClick={async () => {
                if (navigator.share) await navigator.share({ title: store.name, url: qrUrl }).catch(() => undefined);
                else await navigator.clipboard?.writeText(qrUrl).catch(() => undefined);
                flash('Link copiado/compartilhado.');
              }}>Compartilhar link</button>
              <a className="btn" href={qrUrl} target="_blank" rel="noreferrer">Testar este QR (abrir link)</a>
            </div>
          </div>
        </div>
      )}

      {tab === 'loja' && (
        <div style={{ paddingTop: 12 }}>
          <div className="form-card">
            <h3>Dados da loja</h3>
            <label>Nome</label>
            <input defaultValue={store.name} id="store-name" />
            <label>WhatsApp de pedidos (DDD + número, só números)</label>
            <input defaultValue={store.whatsapp ?? ''} id="store-whatsapp" inputMode="tel" placeholder="91999990000" />
            <label>Segmento</label>
            <select defaultValue={store.segment} id="store-segment">
              <option value="alimentacao">Alimentação</option>
              <option value="loja">Loja</option>
              <option value="servicos">Serviços</option>
            </select>
            <label>Logo da loja (enviar arquivo)</label>
            <input type="file" accept="image/*" onChange={async (e) => {
              const f = e.target.files?.[0]; if (!f) return;
              const url = await uploadMedia(f);
              if (url) void saveStoreSettings({ logo_url: url });
            }} />
            <label style={{ display: 'flex', gap: 10, alignItems: 'center', color: 'var(--text)', fontSize: 14 }}>
              <input type="checkbox" style={{ width: 'auto' }} defaultChecked={store.accepting_orders} id="store-accepting" />
              Aceitando pedidos agora
            </label>
            <button
              className="btn primary" style={{ width: '100%', marginTop: 14 }}
              onClick={() => {
                const name = (document.getElementById('store-name') as HTMLInputElement).value.trim();
                const whatsapp = (document.getElementById('store-whatsapp') as HTMLInputElement).value.replace(/\D/g, '');
                const segment = (document.getElementById('store-segment') as HTMLSelectElement).value as Segment;
                const accepting = (document.getElementById('store-accepting') as HTMLInputElement).checked;
                void saveStoreSettings({ name: name || store.name, whatsapp: whatsapp || null, segment, accepting_orders: accepting });
              }}
            >
              Salvar
            </button>
            <p className="muted" style={{ marginTop: 14 }}>
              Link público da loja:<br /><span className="link-box" style={{ display: 'block', marginTop: 6 }}>{storeLink(store.slug)}</span>
            </p>
          </div>
          <div className="form-card">
            <h3>Escanear produto em 3D</h3>
            <p className="muted">
              1. Coloque o produto real sobre mesa limpa, com boa luz.<br />
              2. Tire 30–40 fotos em volta dele, em alturas diferentes, sem mexer o produto.<br />
              3. Gere o modelo .glb a partir das fotos (fotogrametria) e envie o arquivo
              na aba Produtos, no campo “Modelo 3D”.<br />
              Um vídeo ou uma foto só alimenta o feed — o 3D realista precisa do conjunto de fotos.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
