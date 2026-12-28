import { useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { supabase, supabaseConfigured, userAvatar, userDisplayName } from '../lib/supabase';
import type { CustomerOrder, FavoriteRow, OrderRow, Product, Store } from '../lib/types';
import { brl, ORDER_STATUS_LABELS, storeLink } from '../lib/types';
import Loyalty from './Loyalty';
import OrderTracking from './OrderTracking';
import {
  IconBag, IconComment, IconCube, IconGift, IconHeart, IconReceipt, IconRefresh, IconUser,
} from './icons';

interface Props {
  store: Store;
  user: User | null;
  demoMode: boolean;
  products: Product[];
  favoriteIds: Set<string>;
  onToggleFavorite: (p: Product) => void;
  onRequireLogin: (mode?: 'entrar' | 'criar') => void;
  onOpen3d: (p: Product) => void;
  onAddToCart: (p: Product) => void;
  onReorder: (items: { product: Product; quantity: number }[]) => void;
  onOpenCatalog: () => void;
  onSignOut: () => void;
  onShowWelcome: () => void;
}

interface MyComment {
  id: string;
  body: string;
  created_at: string;
  posts?: { caption: string | null; stores?: { name: string } | null } | null;
}

const BENEFITS = [
  { icon: <IconReceipt />, title: 'Acompanhar o pedido', text: 'Veja se já foi recebido, está preparando, ficou pronto ou foi entregue.' },
  { icon: <IconGift />, title: 'Fidelidade guardada', text: 'Seus carimbos e seu código ficam na sua conta, loja por loja.' },
  { icon: <IconHeart size={22} />, title: 'Favoritos', text: 'Salve os produtos que você ama e peça de novo em dois toques.' },
  { icon: <IconBag />, title: 'Pedir de novo', text: 'Repita um pedido antigo sem montar tudo outra vez.' },
];

function demoOrders(products: Product[], store: Store): CustomerOrder[] {
  const pick = (i: number, qty: number) => {
    const p = products[i % Math.max(1, products.length)];
    return p ? [{
      id: `demo-item-${i}`, product_id: p.id, name_snapshot: p.name,
      price_cents_snapshot: p.price_cents, quantity: qty,
    }] : [];
  };
  const mk = (
    id: string, status: OrderRow['status'], daysAgo: number, table: number,
    items: CustomerOrder['order_items'],
  ): CustomerOrder => ({
    id,
    store_id: store.id,
    customer_id: null,
    customer_name: 'Cliente de demonstração',
    table_number: table,
    status,
    total_cents: (items ?? []).reduce((s, i) => s + i.price_cents_snapshot * i.quantity, 0),
    created_at: new Date(Date.now() - daysAgo * 86400000).toISOString(),
    order_items: items,
    stores: { name: store.name, slug: store.slug },
  });
  return [
    mk('demo-order-1', 'preparando', 0, 4, [...pick(0, 1), ...pick(4, 1)]),
    mk('demo-order-2', 'entregue', 6, 2, [...pick(1, 2), ...pick(2, 1)]),
  ];
}

/**
 * Área do cliente: perfil, pedidos (com acompanhamento), favoritos,
 * fidelidade e atividade (comentários/curtidas).
 * Segurança: toda leitura é filtrada por auth.uid() aqui E garantida por
 * RLS no banco (orders/favorites/profiles) — cliente nunca vê pedido alheio.
 */
export default function CustomerAccount({
  store, user, demoMode, products, favoriteIds, onToggleFavorite,
  onRequireLogin, onOpen3d, onAddToCart, onReorder, onOpenCatalog, onSignOut, onShowWelcome,
}: Props) {
  const [orders, setOrders] = useState<CustomerOrder[]>([]);
  const [favorites, setFavorites] = useState<FavoriteRow[]>([]);
  const [comments, setComments] = useState<MyComment[]>([]);
  const [likeCount, setLikeCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [profileName, setProfileName] = useState('');
  const [savingName, setSavingName] = useState(false);
  const [nameMessage, setNameMessage] = useState<string | null>(null);
  const [reorderMessage, setReorderMessage] = useState<string | null>(null);

  const displayName = demoMode
    ? (profileName || 'Cliente de demonstração')
    : userDisplayName(user);

  useEffect(() => {
    setProfileName(demoMode ? 'Cliente de demonstração' : userDisplayName(user));
  }, [demoMode, user]);

  const load = useCallback(async () => {
    if (demoMode || !supabase || !user) return;
    setLoading(true);
    setError(null);
    const [ordersRes, favRes, commentsRes, likesRes, profileRes] = await Promise.all([
      supabase
        .from('orders')
        .select('id,store_id,customer_id,customer_name,table_number,status,total_cents,created_at,stores(name,slug),order_items(id,product_id,name_snapshot,price_cents_snapshot,quantity,customization)')
        .eq('customer_id', user.id)
        .order('created_at', { ascending: false })
        .limit(50),
      supabase
        .from('favorites')
        .select('user_id,product_id,created_at,products(*,stores(name,slug))')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(100),
      supabase
        .from('comments')
        .select('id,body,created_at,posts(caption,stores(name))')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(20),
      supabase
        .from('likes')
        .select('post_id', { count: 'exact', head: true })
        .eq('user_id', user.id),
      supabase.from('profiles').select('display_name').eq('id', user.id).maybeSingle(),
    ]);
    setLoading(false);
    if (ordersRes.error) {
      setError('Não consegui carregar seus pedidos agora. Toque em Atualizar para tentar de novo.');
    } else {
      setOrders((ordersRes.data ?? []) as unknown as CustomerOrder[]);
    }
    if (!favRes.error) setFavorites((favRes.data ?? []) as unknown as FavoriteRow[]);
    if (!commentsRes.error) setComments((commentsRes.data ?? []) as unknown as MyComment[]);
    setLikeCount(likesRes.count ?? 0);
    const savedName = (profileRes.data as { display_name?: string | null } | null)?.display_name;
    if (savedName) setProfileName(savedName);
  }, [demoMode, user]);

  useEffect(() => { void load(); }, [load]);

  // Status do pedido ao vivo (Realtime respeita a RLS: só os próprios).
  // Se o Realtime não estiver ligado no projeto, o botão Atualizar resolve.
  useEffect(() => {
    if (demoMode || !supabase || !user) return;
    const client = supabase;
    const channel = client
      .channel(`meus-pedidos-${user.id}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'orders', filter: `customer_id=eq.${user.id}` },
        () => { void load(); },
      )
      .subscribe();
    const onVisible = () => { if (document.visibilityState === 'visible') void load(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      void client.removeChannel(channel);
    };
  }, [demoMode, user, load]);

  const shownOrders = demoMode ? demoOrders(products, store) : orders;
  const activeOrders = shownOrders.filter((o) => o.status !== 'entregue' && o.status !== 'cancelado');

  const favoriteProducts = useMemo(() => {
    if (demoMode) {
      return products
        .filter((p) => favoriteIds.has(p.id))
        .map((p) => ({ product: p, storeName: store.name, storeSlug: store.slug }));
    }
    const fromDb = favorites
      .filter((f) => f.products)
      .map((f) => ({
        product: f.products as Product,
        storeName: f.products?.stores?.name ?? '',
        storeSlug: f.products?.stores?.slug ?? '',
      }));
    // Favorito recém-marcado nesta loja ainda pode não ter voltado da consulta.
    const known = new Set(fromDb.map((f) => f.product.id));
    products
      .filter((p) => favoriteIds.has(p.id) && !known.has(p.id))
      .forEach((p) => fromDb.unshift({ product: p, storeName: store.name, storeSlug: store.slug }));
    return fromDb.filter((f) => favoriteIds.has(f.product.id) || f.storeSlug !== store.slug);
  }, [demoMode, favorites, favoriteIds, products, store]);

  const saveName = async () => {
    const name = profileName.trim().slice(0, 80);
    if (!name) { setNameMessage('Digite um nome para salvar.'); return; }
    if (demoMode || !supabase || !user) {
      setNameMessage('Demonstração: nome alterado só nesta tela, nada foi salvo de verdade.');
      return;
    }
    setSavingName(true);
    setNameMessage(null);
    const [authRes, profileRes] = await Promise.all([
      supabase.auth.updateUser({ data: { full_name: name } }),
      supabase.from('profiles').upsert({ id: user.id, display_name: name }),
    ]);
    setSavingName(false);
    setNameMessage(
      authRes.error || profileRes.error
        ? 'Não consegui salvar o nome agora. Tente de novo em instantes.'
        : 'Nome salvo na sua conta.',
    );
  };

  const reorder = (order: CustomerOrder) => {
    const items: { product: Product; quantity: number }[] = [];
    let missing = 0;
    (order.order_items ?? []).forEach((item) => {
      const product = products.find((p) => p.id === item.product_id)
        ?? products.find((p) => p.name === item.name_snapshot);
      if (product && order.store_id === store.id) items.push({ product, quantity: item.quantity });
      else missing += 1;
    });
    if (items.length === 0) {
      setReorderMessage('Esses itens não estão mais no cardápio desta loja.');
      return;
    }
    onReorder(items);
    setReorderMessage(
      missing > 0
        ? 'Coloquei no seu pedido o que ainda está no cardápio (alguns itens saíram).'
        : 'Pedido recolocado no carrinho. Confira na aba Pedido.',
    );
  };

  const deleteComment = async (id: string) => {
    if (!supabase || !user) return;
    const { error: err } = await supabase
      .from('comments').delete().eq('id', id).eq('user_id', user.id);
    if (!err) setComments((prev) => prev.filter((c) => c.id !== id));
  };

  // ---------------------------------------------------------- sem login
  if (!demoMode && !user) {
    return (
      <div>
        <div className="section" style={{ paddingBottom: 4 }}>
          <h2 style={{ display: 'flex', gap: 8, alignItems: 'center' }}><IconUser /> Minha conta</h2>
          <p className="muted">
            Sua conta no AEL 3D guarda seus pedidos, carimbos e favoritos.
            Navegar e pedir sem login continua possível — a conta é para você
            acompanhar tudo e voltar fácil.
          </p>
        </div>
        <div className="account-benefits">
          {BENEFITS.map((b) => (
            <div className="account-benefit" key={b.title}>
              <span className="account-benefit-icon">{b.icon}</span>
              <div>
                <strong>{b.title}</strong>
                <p className="muted" style={{ margin: '2px 0 0' }}>{b.text}</p>
              </div>
            </div>
          ))}
        </div>
        <div className="stack" style={{ marginTop: 16 }}>
          <button className="btn cta" onClick={() => onRequireLogin('entrar')}>Entrar com e-mail e senha</button>
          <button className="btn" onClick={() => onRequireLogin('criar')}>Criar minha conta</button>
          <p className="muted" style={{ textAlign: 'center', margin: 0 }}>
            Também dá para continuar com Google na tela de entrada.
          </p>
          <button className="btn ghost" onClick={onShowWelcome}>Ver a tela de boas-vindas de novo</button>
        </div>
      </div>
    );
  }

  // ------------------------------------------------- com login / demonstração
  return (
    <div>
      <div className="section" style={{ paddingBottom: 4 }}>
        <h2 style={{ display: 'flex', gap: 8, alignItems: 'center' }}><IconUser /> Minha conta</h2>
      </div>

      {demoMode && (
        <div className="notice">
          <strong>Demonstração:</strong> perfil, pedidos e favoritos de exemplo,
          só para você ver como a área do cliente fica. Nada aqui é conta de
          verdade{!supabaseConfigured ? ' — o login liga quando o Supabase for configurado' : ''}.
          Os favoritos marcados aqui ficam salvos só neste aparelho.
        </div>
      )}
      {error && <div className="notice error">{error}</div>}
      {reorderMessage && <div className="notice">{reorderMessage}</div>}

      <section className="account-card" aria-label="Seu perfil">
        <div className="account-profile-head">
          {!demoMode && user && userAvatar(user)
            ? <img className="account-avatar" src={userAvatar(user)!} alt="" />
            : <span className="account-avatar fallback">{displayName.slice(0, 1).toUpperCase()}</span>}
          <div style={{ minWidth: 0 }}>
            <div className="account-name">{displayName}</div>
            <div className="muted">{demoMode ? 'conta de exemplo da demonstração' : user?.email}</div>
          </div>
        </div>
        <label htmlFor="profile-name">Seu nome</label>
        <div className="inline-form" style={{ marginTop: 0 }}>
          <input
            id="profile-name"
            value={profileName}
            onChange={(e) => setProfileName(e.target.value)}
            maxLength={80}
            placeholder="Como te chamamos?"
          />
          <button className="btn primary" disabled={savingName} onClick={() => void saveName()}>
            {savingName ? 'Salvando…' : 'Salvar'}
          </button>
        </div>
        {nameMessage && <p className="muted">{nameMessage}</p>}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
          <button className="btn ghost" onClick={onShowWelcome}>Ver a tela de boas-vindas de novo</button>
          {!demoMode && (
            <button className="btn ghost" onClick={onSignOut}>Sair da conta</button>
          )}
        </div>
      </section>

      <section className="section" aria-label="Meus pedidos" style={{ paddingBottom: 4 }}>
        <div className="account-section-head">
          <h3><IconReceipt size={20} /> Meus pedidos</h3>
          {!demoMode && (
            <button className="btn small" onClick={() => void load()} disabled={loading}>
              <IconRefresh size={16} /> {loading ? 'Atualizando…' : 'Atualizar'}
            </button>
          )}
        </div>
        {activeOrders.length > 0 && (
          <p className="muted" style={{ marginTop: 0 }}>
            Você tem {activeOrders.length} {activeOrders.length === 1 ? 'pedido em andamento' : 'pedidos em andamento'}.
          </p>
        )}
      </section>
      {shownOrders.length === 0 ? (
        <div className="section" style={{ paddingTop: 0 }}>
          <p className="muted">
            Nenhum pedido na sua conta ainda. Pedidos feitos logado aparecem aqui
            para acompanhar — pedido de mesa sem login não fica vinculado à conta.
          </p>
          <button className="btn primary" onClick={onOpenCatalog}>Ver o cardápio</button>
        </div>
      ) : shownOrders.map((order) => (
        <article className="order-card" key={order.id}>
          <div className="order-head">
            <div>
              <strong>{order.stores?.name ?? store.name}</strong>
              <div className="muted">
                {new Date(order.created_at).toLocaleString('pt-BR', {
                  day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
                })}
                {order.table_number ? ` · Mesa ${order.table_number}` : ''}
                {demoMode ? ' · exemplo' : ''}
              </div>
            </div>
            <span className={`status ${order.status}`}>{ORDER_STATUS_LABELS[order.status]}</span>
          </div>
          <OrderTracking status={order.status} />
          <div className="account-order-items">
            {(order.order_items ?? []).map((item) => (
              <div className="account-order-item" key={item.id}>
                <span>{item.quantity}x {item.name_snapshot}{item.customization ? ` (${item.customization})` : ''}</span>
                <span>{brl(item.price_cents_snapshot * item.quantity)}</span>
              </div>
            ))}
            <div className="account-order-item total">
              <span>Total</span><span>{brl(order.total_cents)}</span>
            </div>
          </div>
          {order.store_id === store.id ? (
            <button className="btn small" style={{ marginTop: 10 }} onClick={() => reorder(order)}>
              Pedir de novo
            </button>
          ) : order.stores?.slug ? (
            <a className="btn small" style={{ marginTop: 10 }} href={storeLink(order.stores.slug)}>
              Abrir a loja para pedir de novo
            </a>
          ) : null}
        </article>
      ))}

      <section className="section" aria-label="Favoritos" style={{ paddingBottom: 4 }}>
        <h3 className="account-h3"><IconHeart size={20} /> Favoritos</h3>
      </section>
      {favoriteProducts.length === 0 ? (
        <p className="muted section" style={{ paddingTop: 0 }}>
          Nenhum favorito ainda. Toque no coração de um produto no cardápio,
          no feed ou na tela 3D para salvar aqui.
        </p>
      ) : (
        <div className="account-favorites">
          {favoriteProducts.map(({ product, storeName, storeSlug }) => (
            <article className="account-favorite" key={product.id}>
              {product.image_url && <img src={product.image_url} alt="" />}
              <div style={{ flex: 1, minWidth: 0 }}>
                <strong>{product.name}</strong>
                <div className="muted">
                  {storeName && storeSlug !== store.slug ? `${storeName} · ` : ''}{brl(product.price_cents)}
                </div>
                <div className="account-favorite-actions">
                  {storeSlug === store.slug || demoMode ? (
                    <>
                      <button className="btn small primary" onClick={() => onAddToCart(product)}>Pedir</button>
                      <button className="btn small" onClick={() => onOpen3d(product)}>
                        <IconCube size={15} /> 3D
                      </button>
                    </>
                  ) : (
                    <a className="btn small" href={storeLink(storeSlug)}>Abrir a loja</a>
                  )}
                  <button
                    className="btn small ghost fav-remove"
                    onClick={() => onToggleFavorite(product)}
                    aria-label={`Remover ${product.name} dos favoritos`}
                  >
                    <IconHeart size={16} filled /> Remover
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      <section aria-label="Fidelidade na sua conta">
        <Loyalty
          store={store}
          user={user}
          demoMode={demoMode}
          onRequireLogin={() => onRequireLogin('entrar')}
          embedded
        />
      </section>

      {!demoMode && (
        <section className="section" aria-label="Sua atividade">
          <h3 className="account-h3"><IconComment size={20} /> Sua atividade</h3>
          <p className="muted" style={{ marginTop: 0 }}>
            Você curtiu {likeCount} {likeCount === 1 ? 'vídeo' : 'vídeos'} e fez{' '}
            {comments.length} {comments.length === 1 ? 'comentário recente' : 'comentários recentes'}.
          </p>
          {comments.map((c) => (
            <div className="list-row" key={c.id}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 650 }}>{c.body}</div>
                <div className="muted">
                  {c.posts?.stores?.name ?? 'Loja'} ·{' '}
                  {new Date(c.created_at).toLocaleDateString('pt-BR')}
                </div>
              </div>
              <button className="btn small ghost" onClick={() => void deleteComment(c.id)}>
                Apagar
              </button>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
