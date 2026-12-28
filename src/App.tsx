import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { signInWithEmail, signInWithGoogle, signOut, signUpWithEmail, supabase, supabaseConfigured, userAvatar, userDisplayName } from './lib/supabase';
import { demoPosts, demoProducts, demoStore, DEMO_MODEL_CREDIT } from './lib/demo';
import type { CartCustomization, CartItem, OrderRow, Post, Product, Store } from './lib/types';
import { brl, cartItemKey, cartItemUnitPrice, customizationNote, productExtras, productIngredients, realSizeCm, SEGMENT_LABELS } from './lib/types';
import { burgerLayers, isBurgerProduct } from './lib/burgerLayers';
import Feed from './components/Feed';
import InstallApp from './components/InstallApp';
const OwnerPanel = lazy(() => import('./components/OwnerPanel'));
const Loyalty = lazy(() => import('./components/Loyalty'));
const ProductViewer = lazy(() => import('./components/ProductViewer'));
const CustomerAccount = lazy(() => import('./components/CustomerAccount'));
import OrderTracking from './components/OrderTracking';
import Welcome from './components/Welcome';
import SceneCanvas, { SCENE_MAX_SCALE, SCENE_MIN_SCALE, SIDES, type SideKey } from './components/SceneCanvas';
import CameraTable, { requestCameraStream } from './components/CameraTable';
import ModelState, { type ModelStatus } from './components/ModelState';
import { IconBag, IconCart, IconChevronL, IconChevronR, IconCube, IconGift, IconGoogle, IconHeart, IconLayers, IconMenu, IconPlay, IconRotateL, IconRotateR, IconUser, IconX } from './components/icons';

type View = 'feed' | 'catalogo' | '3d' | 'pedido' | 'fidelidade' | 'painel' | 'conta';

function readParams() {
  const params = new URLSearchParams(window.location.search);
  const loja = params.get('loja');
  const mesaRaw = params.get('mesa');
  const mesa = mesaRaw ? parseInt(mesaRaw, 10) : null;
  return { loja, mesa: mesa && mesa >= 1 && mesa <= 999 ? mesa : null };
}

export default function App() {
  const [{ loja: lojaParam, mesa: mesaParam }] = useState(readParams);
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(!supabaseConfigured);
  const [store, setStore] = useState<Store | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [posts, setPosts] = useState<Post[]>([]);
  const [demoMode, setDemoMode] = useState(!supabaseConfigured);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [view, setView] = useState<View>('feed');
  const [category, setCategory] = useState('Tudo');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [selected3d, setSelected3d] = useState<Product | null>(null);
  const [sides, setSides] = useState<SideKey[]>([]);
  const [scale3d, setScale3d] = useState(1);
  const [qty3d, setQty3d] = useState(1);
  const [spin, setSpin] = useState(0);
  const [exploded, setExploded] = useState(false);
  // Personalização do lanche na tela 3D: ingredientes tirados e extras.
  const [removedIngs, setRemovedIngs] = useState<string[]>([]);
  const [selectedExtras, setSelectedExtras] = useState<string[]>([]);
  const [modelStatus, setModelStatus] = useState<ModelStatus>('loading');
  const [modelRetry, setModelRetry] = useState(0);
  const [camera, setCamera] = useState<{ stream: Promise<MediaStream> } | null>(null);
  const [loginSheet, setLoginSheet] = useState<null | 'cliente' | 'dono'>(null);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loginMode, setLoginMode] = useState<'entrar' | 'criar'>('entrar');
  const [loginName, setLoginName] = useState('');
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginSuccess, setLoginSuccess] = useState<string | null>(null);
  const [customerName, setCustomerName] = useState('');
  const [tableNumber, setTableNumber] = useState<number | null>(mesaParam);
  const [orderMessage, setOrderMessage] = useState<string | null>(null);
  const [sendingOrder, setSendingOrder] = useState(false);
  const [allStores, setAllStores] = useState<Store[]>([]);
  const [favoriteIds, setFavoriteIds] = useState<Set<string>>(new Set());
  const [favoriteMessage, setFavoriteMessage] = useState<string | null>(null);
  // Último pedido enviado neste aparelho (acompanhamento com token secreto).
  const [lastOrder, setLastOrder] = useState<{
    id: string; token: string | null; status: OrderRow['status'];
    totalCents: number; tableNumber: number | null; demo: boolean;
  } | null>(() => {
    try {
      const raw = localStorage.getItem('ael3d-last-order');
      return raw ? JSON.parse(raw) : null;
    } catch { return null; }
  });
  const [photoViewer, setPhotoViewer] = useState<{ list: Product[]; index: number } | null>(null);
  // Boas-vindas: só na primeira abertura sem login. Quem vem do QR da mesa
  // (?loja=&mesa=) entra direto na loja, sem tela no caminho.
  const [showWelcome, setShowWelcome] = useState<boolean>(() => {
    if (mesaParam) return false;
    try { return localStorage.getItem('ael3d-welcome-seen') !== '1'; } catch { return true; }
  });
  const dismissWelcome = useCallback(() => {
    setShowWelcome(false);
    try { localStorage.setItem('ael3d-welcome-seen', '1'); } catch { /* ok */ }
  }, []);

  // Quem já logou (inclusive voltando do Google) não vê as boas-vindas de novo.
  useEffect(() => { if (user) dismissWelcome(); }, [user, dismissWelcome]);

  // Sessão do Supabase Auth (e-mail/senha ou Google)
  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => {
      setUser(data.session?.user ?? null);
      setAuthReady(true);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
      setAuthReady(true);
    });
    return () => listener.subscription.unsubscribe();
  }, []);

  // Carrega a loja do link (?loja=slug). Sem Supabase ou loja inexistente:
  // demonstração local claramente rotulada.
  const loadStore = useCallback(async (slug: string | null) => {
    if (!supabase) {
      setStore(demoStore);
      setProducts(demoProducts);
      setPosts(demoPosts);
      setDemoMode(true);
      return;
    }
    if (!slug) {
      const { data } = await supabase.from('stores').select('*').order('created_at').limit(50);
      const list = (data ?? []) as Store[];
      setAllStores(list);
      if (list.length === 1) {
        await loadStore(list[0].slug);
        return;
      }
      if (list.length === 0) {
        setStore(demoStore);
        setProducts(demoProducts);
        setPosts(demoPosts);
        setDemoMode(true);
        setLoadError('Nenhuma loja criada ainda neste banco. Mostrando a loja de demonstração — crie sua conta com e-mail e senha e monte a sua loja no painel do dono.');
      }
      return;
    }
    const { data: storeRow, error } = await supabase
      .from('stores').select('*').eq('slug', slug).maybeSingle();
    if (error || !storeRow) {
      setStore(demoStore);
      setProducts(demoProducts);
      setPosts(demoPosts);
      setDemoMode(true);
      setLoadError(`A loja "${slug}" ainda não existe neste banco. Mostrando a demonstração.`);
      return;
    }
    const found = storeRow as Store;
    setStore(found);
    setDemoMode(false);
    setLoadError(null);
    const [p, f] = await Promise.all([
      supabase.from('products').select('*').eq('store_id', found.id).eq('active', true).order('sort_order'),
      supabase.from('posts').select('*').eq('store_id', found.id).order('created_at', { ascending: false }).limit(60),
    ]);
    setProducts((p.data ?? []) as Product[]);
    setPosts((f.data ?? []) as Post[]);
  }, []);

  useEffect(() => { void loadStore(lojaParam); }, [loadStore, lojaParam]);

  // Visualização real da loja (métrica honesta do painel): registra 1x por
  // sessão neste aparelho; o servidor não conta o dono na própria loja.
  useEffect(() => {
    if (!supabase || demoMode || !store || !authReady) return;
    if (user && user.id === store.owner_id) return;
    const key = `ael3d-viewed-${store.slug}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, '1');
    } catch { /* sem sessionStorage: registra mesmo assim, servidor limita logado */ }
    void supabase.rpc('record_store_view', { p_store_slug: store.slug });
  }, [demoMode, store, authReady, user]);

  // Favoritos: conta real no banco (RLS só os próprios) ou, na
  // demonstração, salvos só neste aparelho e rotulados como exemplo.
  useEffect(() => {
    if (demoMode) {
      try {
        const raw = localStorage.getItem('ael3d-demo-favorites');
        setFavoriteIds(new Set(raw ? JSON.parse(raw) : []));
      } catch { setFavoriteIds(new Set()); }
      return;
    }
    if (!supabase || !user) { setFavoriteIds(new Set()); return; }
    let cancelled = false;
    supabase.from('favorites').select('product_id').eq('user_id', user.id).limit(200)
      .then(({ data, error }) => {
        if (cancelled) return;
        if (!error && data) {
          setFavoriteIds(new Set(data.map((r: { product_id: string }) => r.product_id)));
        }
      });
    return () => { cancelled = true; };
  }, [demoMode, user]);

  const toggleFavorite = useCallback(async (product: Product) => {
    const isFav = favoriteIds.has(product.id);
    const apply = (next: Set<string>) => {
      setFavoriteIds(next);
      if (demoMode) {
        try { localStorage.setItem('ael3d-demo-favorites', JSON.stringify([...next])); } catch { /* aparelho sem espaço */ }
      }
    };
    if (demoMode) {
      const next = new Set(favoriteIds);
      if (isFav) next.delete(product.id); else next.add(product.id);
      apply(next);
      setFavoriteMessage(isFav
        ? `${product.name} saiu dos favoritos (demonstração, salvo só neste aparelho).`
        : `${product.name} salvo nos favoritos (demonstração, salvo só neste aparelho). Veja em Minha conta.`);
      return;
    }
    if (!user || !supabase) { requireLoginRef.current(); return; }
    const next = new Set(favoriteIds);
    if (isFav) next.delete(product.id); else next.add(product.id);
    apply(next);
    const { error } = isFav
      ? await supabase.from('favorites').delete().eq('user_id', user.id).eq('product_id', product.id)
      : await supabase.from('favorites').insert({ user_id: user.id, product_id: product.id });
    if (error) {
      apply(favoriteIds);
      setFavoriteMessage('Não consegui salvar o favorito agora. Se a loja acabou de ativar, pode faltar atualizar o banco (rodar o supabase/schema.sql novo).');
    } else {
      setFavoriteMessage(isFav ? `${product.name} saiu dos seus favoritos.` : `${product.name} salvo nos seus favoritos. Veja em Minha conta.`);
    }
  }, [demoMode, favoriteIds, user]);

  // Acompanhamento do último pedido: o token secreto (só neste aparelho)
  // autoriza ler o status mesmo sem login, sem expor pedido de ninguém.
  const refreshLastOrder = useCallback(async () => {
    if (!lastOrder || lastOrder.demo || !lastOrder.token || !supabase) return;
    const { data, error } = await supabase.rpc('get_order_tracking', {
      p_order_id: lastOrder.id,
      p_tracking_token: lastOrder.token,
    });
    if (error || !data) return;
    const status = (data as { status?: OrderRow['status'] }).status;
    if (status && status !== lastOrder.status) {
      const updated = { ...lastOrder, status };
      setLastOrder(updated);
      try { localStorage.setItem('ael3d-last-order', JSON.stringify(updated)); } catch { /* ok */ }
    }
  }, [lastOrder]);

  useEffect(() => { void refreshLastOrder(); }, [refreshLastOrder]);

  const labels = SEGMENT_LABELS[store?.segment ?? 'alimentacao'];
  const categories = useMemo(
    () => ['Tudo', ...Array.from(new Set(products.map((p) => p.category)))],
    [products],
  );
  const visibleProducts = category === 'Tudo' ? products : products.filter((p) => p.category === category);
  const cartCount = cart.reduce((sum, i) => sum + i.quantity, 0);
  const cartTotal = cart.reduce((sum, i) => sum + cartItemUnitPrice(i) * i.quantity, 0);
  const product3d = selected3d && products.some((p) => p.id === selected3d.id)
    ? selected3d
    : products.find((p) => p.model_url) ?? products[0] ?? null;
  // Camadas explodidas só para hambúrguer/lanche (bebida, sobremesa,
  // acompanhamento e outros segmentos não ganham o botão).
  const layers3d = useMemo(
    () => (product3d && isBurgerProduct(product3d)
      ? burgerLayers(product3d, removedIngs, selectedExtras)
      : []),
    [product3d, removedIngs, selectedExtras],
  );
  const extras3d = useMemo(
    () => (product3d ? productExtras(product3d) : []),
    [product3d],
  );
  const customization3d: CartCustomization = useMemo(() => ({
    removed: removedIngs,
    extras: extras3d.filter((e) => selectedExtras.includes(e.name)),
  }), [removedIngs, extras3d, selectedExtras]);
  const extrasTotal3d = customization3d.extras
    .reduce((sum, e) => sum + (e.price_cents ?? 0), 0);
  const unitPrice3d = (product3d?.price_cents ?? 0) + extrasTotal3d;

  const sideProduct = useCallback((key: SideKey): Product | null => {
    const side = SIDES.find((s) => s.key === key)!;
    return products.find((p) => p.name.toLowerCase().includes(side.search)) ?? null;
  }, [products]);

  const sidesTotal = sides.reduce((sum, key) => {
    const p = sideProduct(key);
    return sum + (p ? p.price_cents : SIDES.find((s) => s.key === key)!.fallbackPrice);
  }, 0);

  const addToCart = useCallback((product: Product, qty = 1, customization?: CartCustomization) => {
    const clean = customization
      && (customization.removed.length > 0 || customization.extras.length > 0)
      ? customization
      : undefined;
    const key = cartItemKey({ product, quantity: qty, customization: clean });
    setCart((prev) => {
      const existing = prev.find((i) => cartItemKey(i) === key);
      if (existing) {
        return prev.map((i) => cartItemKey(i) === key ? { ...i, quantity: i.quantity + qty } : i);
      }
      return [...prev, { product, quantity: qty, customization: clean }];
    });
  }, []);

  const toggleSide = (key: SideKey) =>
    setSides((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));

  const selectProduct3d = (product: Product) => {
    setSelected3d(product);
    setExploded(false);
    setRemovedIngs([]);
    setSelectedExtras([]);
    setModelStatus('loading');
  };

  const open3d = (product: Product) => {
    selectProduct3d(product);
    setQty3d(1);
    setView('3d');
  };

  const requireLogin = (who: 'cliente' | 'dono' = 'cliente', mode: 'entrar' | 'criar' = 'entrar') => {
    setLoginError(null);
    setLoginSuccess(null);
    setLoginPassword('');
    setLoginMode(mode);
    setLoginSheet(who);
  };
  const requireLoginRef = { current: () => requireLogin('cliente') };

  const switchLoginMode = (mode: 'entrar' | 'criar') => {
    setLoginMode(mode);
    setLoginError(null);
    setLoginSuccess(null);
  };

  // Login principal: e-mail e senha no Supabase Auth.
  const doEmailLogin = async () => {
    const email = loginEmail.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setLoginError('Digite um e-mail válido (ex.: nome@email.com).');
      return;
    }
    if (loginPassword.length < 6) {
      setLoginError('A senha precisa ter pelo menos 6 caracteres.');
      return;
    }
    setLoginBusy(true);
    setLoginError(null);
    setLoginSuccess(null);
    const result = loginMode === 'criar'
      ? await signUpWithEmail(email, loginPassword, loginName)
      : await signInWithEmail(email, loginPassword);
    setLoginBusy(false);
    if (result.error) {
      setLoginError(result.error);
      return;
    }
    setLoginPassword('');
    if (result.needsEmailConfirmation) {
      setLoginMode('entrar');
      setLoginSuccess(
        'Conta criada! Enviamos um link de confirmação para o seu e-mail. ' +
        'Abra a caixa de entrada (e o spam), toque no link e depois entre aqui com e-mail e senha.',
      );
      return;
    }
    // Sessão ativa: o listener de auth atualiza o usuário.
    const wasOwner = loginSheet === 'dono';
    setLoginSheet(null);
    dismissWelcome();
    if (wasOwner) setView('painel');
  };

  const doGoogleLogin = async () => {
    const { error } = await signInWithGoogle();
    if (error) setLoginError(error);
    // Sem erro: o navegador redireciona para o Google e volta logado.
  };

  const openOwnerPanel = () => {
    if (!supabaseConfigured) { requireLogin('dono'); return; }
    if (!user) { requireLogin('dono'); return; }
    setView('painel');
  };

  const addSceneToOrder = () => {
    if (!product3d) return;
    addToCart(product3d, qty3d, customization3d);
    sides.forEach((key) => {
      const p = sideProduct(key);
      if (p && p.id !== product3d.id) addToCart(p);
    });
    setCamera(null);
    setView('pedido');
  };

  const sendTableOrder = async () => {
    if (!store || cart.length === 0) return;
    if (demoMode || !supabase) {
      setOrderMessage(
        `Demonstração: pedido ${tableNumber ? `da Mesa ${tableNumber} ` : ''}registrado só nesta tela (${brl(cartTotal)}). ` +
        'Com o Supabase configurado, ele cai no painel do dono identificado pela mesa.',
      );
      const demoOrder = {
        id: `demo-${Date.now()}`, token: null, status: 'preparando' as OrderRow['status'],
        totalCents: cartTotal, tableNumber, demo: true,
      };
      setLastOrder(demoOrder);
      try { localStorage.setItem('ael3d-last-order', JSON.stringify(demoOrder)); } catch { /* ok */ }
      setCart([]);
      return;
    }
    setSendingOrder(true);
    setOrderMessage(null);
    // Preço/total são calculados no servidor (função create_order).
    const { data: created, error } = await supabase.rpc('create_order', {
      p_store_slug: store.slug,
      p_table_number: tableNumber,
      p_customer_name: customerName.trim() || (user ? userDisplayName(user) : null),
      p_items: cart.map((i) => ({
        product_id: i.product.id,
        quantity: i.quantity,
        customization: i.customization
          ? {
            removed: i.customization.removed,
            extras: i.customization.extras.map((e) => e.name),
          }
          : undefined,
      })),
    });
    setSendingOrder(false);
    if (error) {
      setOrderMessage(`Não consegui enviar: ${error.message}`);
      return;
    }
    setOrderMessage(
      tableNumber
        ? `Pedido enviado para a cozinha · Mesa ${tableNumber}. Total ${brl(cartTotal)}.`
        : `Pedido enviado. Total ${brl(cartTotal)}.`,
    );
    // Schema novo devolve { order_id, tracking_token }; banco antigo, só o id.
    const createdObj = (created && typeof created === 'object')
      ? created as { order_id?: string; tracking_token?: string }
      : null;
    const orderId = createdObj?.order_id ?? (typeof created === 'string' ? created : null);
    if (orderId) {
      const sent = {
        id: orderId, token: createdObj?.tracking_token ?? null,
        status: 'novo' as OrderRow['status'],
        totalCents: cartTotal, tableNumber, demo: false,
      };
      setLastOrder(sent);
      try { localStorage.setItem('ael3d-last-order', JSON.stringify(sent)); } catch { /* ok */ }
    }
    setCart([]);
  };

  const whatsappLink = () => {
    if (!store?.whatsapp) return null;
    const lines = cart.map((i) => {
      const note = customizationNote(i.customization);
      return `${i.quantity}x ${i.product.name}${note ? ` (${note})` : ''} — ${brl(cartItemUnitPrice(i) * i.quantity)}`;
    });
    const text = [
      `Olá, ${store.name}! Quero pedir pelo AEL 3D:`,
      ...lines,
      `Total: ${brl(cartTotal)}`,
      tableNumber ? `Mesa ${tableNumber}` : '',
      customerName.trim() ? `Nome: ${customerName.trim()}` : '',
    ].filter(Boolean).join('\n');
    return `https://wa.me/${store.whatsapp}?text=${encodeURIComponent(text)}`;
  };

  const initials = (store?.name ?? 'AEL')
    .split(' ').slice(0, 2).map((w) => w[0]).join('').toUpperCase();

  // Seletor de lojas (link sem ?loja= e mais de uma loja no banco)
  if (supabaseConfigured && !lojaParam && allStores.length > 1 && !store) {
    return (
      <div className="app">
        <div className="section">
          <h2>AEL 3D</h2>
          <p className="muted">Escolha a loja:</p>
          <div className="stack" style={{ padding: 0 }}>
            {allStores.map((s) => (
              <a key={s.id} className="btn" href={`${import.meta.env.BASE_URL}?loja=${s.slug}`}>{s.name}</a>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="app">
      <header className="topbar">
        <div className="store-id">
          {store?.logo_url
            ? <img className="store-logo" src={store.logo_url} alt={store.name} />
            : <span className="store-logo">{initials}</span>}
          <div style={{ minWidth: 0 }}>
            <div className="store-name">{store?.name ?? 'AEL 3D'}</div>
            <div className="store-sub">AEL 3D{demoMode ? ' · demonstração' : ''}</div>
          </div>
        </div>
        {tableNumber && <span className="badge table">Mesa {tableNumber}</span>}
        <InstallApp />
        <button
          className={`btn small account-btn${view === 'conta' ? ' primary' : ''}`}
          onClick={() => setView('conta')}
          aria-label="Minha conta"
        >
          {user && userAvatar(user)
            ? <img className="avatar account-avatar-top" src={userAvatar(user)!} alt="" />
            : <IconUser size={17} />}
          <span className="account-label">Minha conta</span>
        </button>
        <button className="btn small ghost owner-btn" onClick={openOwnerPanel}>
          {user ? 'Painel do dono' : 'Sou o dono'}
        </button>
      </header>

      {!supabaseConfigured && (
        <div className="notice">
          <strong>Modo demonstração.</strong> Login ainda não configurado neste
          endereço (falta o projeto no Supabase — passo a passo no README).
        </div>
      )}
      {loadError && supabaseConfigured && <div className="notice">{loadError}</div>}
      {favoriteMessage && (
        <div className="notice" role="status">
          {favoriteMessage}{' '}
          <button className="notice-link" onClick={() => { setFavoriteMessage(null); setView('conta'); }}>
            Abrir Minha conta
          </button>
          <button className="notice-link" onClick={() => setFavoriteMessage(null)} aria-label="Fechar aviso">✕</button>
        </div>
      )}

      <main>
        {view === 'painel' && user && supabaseConfigured ? (
          <Suspense fallback={<div className="section"><p className="muted">Abrindo o painel…</p></div>}>
          <OwnerPanel
            user={user}
            currentStore={demoMode ? null : store}
            onStoreChanged={(s) => { void loadStore(s.slug); }}
            onClose={() => setView('feed')}
          />
          </Suspense>
        ) : view === 'feed' && store ? (
          <Feed
            store={store}
            posts={posts}
            products={products}
            user={user}
            demoMode={demoMode}
            onRequireLogin={() => requireLogin('cliente')}
            onOpen3d={open3d}
            onAddToCart={(p) => { addToCart(p); setView('pedido'); }}
            favoriteIds={favoriteIds}
            onToggleFavorite={(p) => void toggleFavorite(p)}
          />
        ) : view === 'catalogo' ? (
          <div>
            <div className="section" style={{ paddingBottom: 4 }}>
              <h2>{labels.catalog}</h2>
            </div>
            <div className="chips">
              {categories.map((c) => (
                <button key={c} className={`chip${category === c ? ' on' : ''}`} onClick={() => setCategory(c)}>{c}</button>
              ))}
            </div>
            <div className="grid">
              {visibleProducts.map((p, i) => (
                <article className="card" key={p.id}>
                  {p.image_url && (
                    <button
                      className="card-photo"
                      onClick={() => setPhotoViewer({ list: visibleProducts, index: i })}
                      aria-label={`Ampliar foto de ${p.name} (pinça para aproximar)`}
                    >
                      <img src={p.image_url} alt={p.name} loading="lazy" />
                    </button>
                  )}
                  <div className="card-body">
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                      <span className="name">{p.name}</span>
                      {p.model_url && <span className="tag3d">3D</span>}
                    </div>
                    {p.description && <div className="desc">{p.description}</div>}
                    <div className="card-row">
                      <span className="price">{brl(p.price_cents)}</span>
                      <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                        <button
                          className={`fav-btn${favoriteIds.has(p.id) ? ' on' : ''}`}
                          onClick={() => void toggleFavorite(p)}
                          aria-label={favoriteIds.has(p.id) ? `Remover ${p.name} dos favoritos` : `Salvar ${p.name} nos favoritos`}
                          aria-pressed={favoriteIds.has(p.id)}
                        >
                          <IconHeart size={19} filled={favoriteIds.has(p.id)} />
                        </button>
                        <button className="btn small" onClick={() => open3d(p)} aria-label={`Ver ${p.name} em 3D`}>
                          <IconCube size={16} /> 3D
                        </button>
                        <button className="add-btn" onClick={() => addToCart(p)} aria-label={`Adicionar ${p.name}`}>+</button>
                      </span>
                    </div>
                  </div>
                </article>
              ))}
            </div>
            {visibleProducts.length === 0 && <p className="muted section">Nenhum item nesta categoria ainda.</p>}
          </div>
        ) : view === '3d' ? (
          <div>
            <div className="section" style={{ paddingBottom: 8 }}>
              <h2>Produto em 3D</h2>
              <p className="muted">Gire com o dedo, aproxime com a pinça e veja na sua mesa pela câmera.</p>
            </div>
            <div className="chips">
              {products.map((p) => (
                <button
                  key={p.id}
                  className={`chip${product3d?.id === p.id ? ' on' : ''}`}
                  onClick={() => selectProduct3d(p)}
                >
                  {p.name}
                </button>
              ))}
            </div>
            {product3d && (
              <>
                <div className={`viewer${exploded ? ' exploded' : ''}`}>
                  <span className="badge-360">{exploded ? 'Ingredientes · 360°' : '3D · 360°'}</span>
                  <SceneCanvas
                    key={`${product3d.id}-${modelRetry}`}
                    closeUp
                    exploded={exploded}
                    layers={layers3d}
                    product={product3d}
                    sides={sides}
                    scale={scale3d}
                    spin={spin}
                    onScaleChange={setScale3d}
                    onModelLoading={() => setModelStatus('loading')}
                    onModelReady={() => setModelStatus('ready')}
                    onModelError={() => setModelStatus('failed')}
                  />
                  {!exploded && (
                  <ModelState
                    status={modelStatus}
                    hasModel={Boolean(product3d.model_url)}
                    onRetry={() => { setModelStatus('loading'); setModelRetry((v) => v + 1); }}
                    onViewPhoto={product3d.image_url
                      ? () => setPhotoViewer({ list: products, index: Math.max(0, products.findIndex((p) => p.id === product3d.id)) })
                      : undefined}
                  />
                  )}
                  {layers3d.length > 0 && (
                    <>
                      <div className={`layer-labels${exploded ? ' on' : ''}`} aria-hidden={!exploded}>
                        {layers3d.map((l, i) => (
                          <span
                            className="layer-label"
                            key={`${l.kind}-${i}`}
                            style={{ transitionDelay: exploded ? `${i * 70}ms` : '0ms' }}
                          >
                            <span className="layer-dot" style={{ background: l.color }} />
                            {l.label}
                          </span>
                        ))}
                      </div>
                      <button
                        className={`explode-btn${exploded ? ' on' : ''}`}
                        aria-pressed={exploded}
                        onClick={() => setExploded((v) => !v)}
                      >
                        <IconLayers size={18} />
                        {exploded ? 'Montar o lanche' : 'Ver ingredientes'}
                      </button>
                    </>
                  )}
                  {products.length > 1 && (
                    <>
                      <button
                        className="viewer-arrow left"
                        aria-label="Item anterior"
                        onClick={() => {
                          const i = products.findIndex((p) => p.id === product3d.id);
                          const prev = products[(i - 1 + products.length) % products.length];
                          selectProduct3d(prev);
                        }}
                      >
                        <IconChevronL />
                      </button>
                      <button
                        className="viewer-arrow right"
                        aria-label="Próximo item"
                        onClick={() => {
                          const i = products.findIndex((p) => p.id === product3d.id);
                          const next = products[(i + 1) % products.length];
                          selectProduct3d(next);
                        }}
                      >
                        <IconChevronR />
                      </button>
                    </>
                  )}
                  <div className="viewer-hint">
                    {exploded
                      ? 'Camadas dos ingredientes · arraste para girar · pinça aproxima'
                      : `${product3d.name} · ${brl(unitPrice3d)} · ≈${String(realSizeCm(product3d)).replace('.', ',')} cm · arraste o lanche para mover · fundo gira · pinça aproxima`}
                  </div>
                </div>
                <div className="product-detail">
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
                    <div className="pname" style={{ flex: 1, minWidth: 0 }}>{product3d.name}</div>
                    <button
                      className={`fav-btn big${favoriteIds.has(product3d.id) ? ' on' : ''}`}
                      onClick={() => void toggleFavorite(product3d)}
                      aria-label={favoriteIds.has(product3d.id) ? 'Remover dos favoritos' : 'Salvar nos favoritos'}
                      aria-pressed={favoriteIds.has(product3d.id)}
                    >
                      <IconHeart size={22} filled={favoriteIds.has(product3d.id)} />
                    </button>
                  </div>
                  {productIngredients(product3d).length > 0 && (
                    <>
                      <div className="ingredients-title">
                        Ingredientes
                        {demoMode && <span className="example-tag">exemplo da demonstração</span>}
                      </div>
                      <p className="muted" style={{ margin: '0 0 8px', fontSize: 13 }}>
                        Toque num ingrediente para tirar do lanche. Toque de novo para colocar de volta.
                      </p>
                      <div className="ingredients" aria-label="Ingredientes">
                        {productIngredients(product3d).map((ing) => {
                          const removed = removedIngs.includes(ing);
                          const layerColor = layers3d.find((l) => l.label === ing)?.color;
                          return (
                            <button
                              type="button"
                              className={`ingredient${exploded && !removed ? ' on' : ''}${removed ? ' removed' : ''}`}
                              key={ing}
                              aria-pressed={removed}
                              aria-label={removed ? `Colocar ${ing} de volta` : `Tirar ${ing}`}
                              onClick={() => setRemovedIngs((prev) => (
                                prev.includes(ing) ? prev.filter((r) => r !== ing) : [...prev, ing]
                              ))}
                            >
                              <span
                                className="dot"
                                style={exploded && layerColor && !removed
                                  ? { background: layerColor, color: '#fff' }
                                  : undefined}
                              >
                                {removed ? '✕' : ing.slice(0, 1).toUpperCase()}
                              </span>
                              {removed ? `sem ${ing.toLowerCase()}` : ing}
                            </button>
                          );
                        })}
                      </div>
                      {extras3d.length > 0 && (
                        <>
                          <div className="ingredients-title" style={{ marginTop: 14 }}>
                            Adicionar extra
                            {demoMode && <span className="example-tag">exemplo da demonstração</span>}
                          </div>
                          <div className="ingredients" aria-label="Extras">
                            {extras3d.map((extra) => {
                              const on = selectedExtras.includes(extra.name);
                              return (
                                <button
                                  type="button"
                                  className={`ingredient extra${on ? ' on' : ''}`}
                                  key={extra.name}
                                  aria-pressed={on}
                                  onClick={() => setSelectedExtras((prev) => (
                                    prev.includes(extra.name)
                                      ? prev.filter((n) => n !== extra.name)
                                      : [...prev, extra.name]
                                  ))}
                                >
                                  <span className="dot">{on ? '✓' : '+'}</span>
                                  {extra.name}
                                  <span className="extra-price">
                                    {extra.price_cents !== null
                                      ? `+${brl(extra.price_cents)}`
                                      : 'preço na loja'}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </>
                      )}
                      {customizationNote(customization3d) && (
                        <p className="custom-note">
                          Seu lanche: {customizationNote(customization3d)}
                        </p>
                      )}
                      {exploded && (
                        <p className="muted" style={{ margin: '2px 0 0' }}>
                          Camadas ilustrativas dos ingredientes cadastrados — o modelo na mesa é o produto montado.
                        </p>
                      )}
                    </>
                  )}
                  {product3d.description && <div className="pdesc" style={{ marginTop: 12 }}>{product3d.description}</div>}
                </div>
                <div className="qty-price-row">
                  <div className="qty-pill" aria-label="Quantidade">
                    <button aria-label="Diminuir quantidade" onClick={() => setQty3d((v) => Math.max(1, v - 1))}>−</button>
                    <strong>{qty3d}</strong>
                    <button aria-label="Aumentar quantidade" onClick={() => setQty3d((v) => Math.min(99, v + 1))}>+</button>
                  </div>
                  <span className="big-price">{brl(unitPrice3d * qty3d + sidesTotal)}</span>
                </div>
                <div className="chips" style={{ paddingTop: 14 }}>
                  {SIDES.map((s) => (
                    <button key={s.key} className={`chip${sides.includes(s.key) ? ' on' : ''}`} onClick={() => toggleSide(s.key)}>
                      {s.label}
                    </button>
                  ))}
                </div>
                <div className="controls-row">
                  <button className="btn small" onClick={() => setSpin((v) => v - 1)}><IconRotateL /> Girar</button>
                  <button className="btn small" onClick={() => setScale3d((v) => Math.max(SCENE_MIN_SCALE, +(v - 0.12).toFixed(2)))}>Menor</button>
                  <button className="btn small" onClick={() => setScale3d((v) => Math.min(SCENE_MAX_SCALE, +(v + 0.12).toFixed(2)))}>Maior</button>
                  <button className="btn small" onClick={() => setSpin((v) => v + 1)}>Girar <IconRotateR /></button>
                </div>
                <div className="stack" style={{ marginTop: 14 }}>
                  <button
                    className="btn cta"
                    onClick={() => {
                      // getUserMedia direto neste toque, antes de qualquer outra coisa.
                      const stream = requestCameraStream();
                      setCamera({ stream });
                    }}
                  >
                    Abrir câmera e colocar na mesa
                  </button>
                  <button className="btn cta" onClick={addSceneToOrder}>
                    <IconCart size={19} /> Adicionar ao carrinho · {brl(unitPrice3d * qty3d + sidesTotal)}
                  </button>
                </div>
                {demoMode && <p className="credit">{DEMO_MODEL_CREDIT} · cada loja usa o modelo escaneado do produto real dela</p>}
              </>
            )}
          </div>
        ) : view === 'conta' && store ? (
          <Suspense fallback={<div className="section"><p className="muted">Abrindo sua conta…</p></div>}>
            <CustomerAccount
              store={store}
              user={user}
              demoMode={demoMode}
              products={products}
              favoriteIds={favoriteIds}
              onToggleFavorite={(p) => void toggleFavorite(p)}
              onRequireLogin={(mode) => requireLogin('cliente', mode ?? 'entrar')}
              onOpen3d={open3d}
              onAddToCart={(p) => { addToCart(p); setView('pedido'); }}
              onReorder={(items) => {
                items.forEach(({ product, quantity }) => addToCart(product, quantity));
                setView('pedido');
              }}
              onOpenCatalog={() => setView('catalogo')}
              onSignOut={() => { void signOut(); setView('feed'); }}
              onShowWelcome={() => setShowWelcome(true)}
            />
          </Suspense>
        ) : view === 'fidelidade' && store ? (
          <Suspense fallback={<div className="section"><p className="muted">Abrindo sua fidelidade…</p></div>}>
            <Loyalty
              store={store}
              user={user}
              demoMode={demoMode}
              onRequireLogin={() => requireLogin('cliente')}
            />
          </Suspense>
        ) : view === 'pedido' ? (
          <div>
            <div className="section" style={{ paddingBottom: 4 }}>
              <h2>Seu pedido</h2>
              {tableNumber
                ? <p className="muted">Você está na <strong>Mesa {tableNumber}</strong> (veio do QR Code da mesa).</p>
                : <p className="muted">Sem mesa identificada. Se estiver no local, leia o QR Code da sua mesa.</p>}
            </div>
            {orderMessage && <div className="notice">{orderMessage}</div>}
            {lastOrder && (
              <div className="order-card" style={{ marginTop: 12 }}>
                <div className="order-head">
                  <div>
                    <strong>Acompanhar seu pedido</strong>
                    <div className="muted">
                      {lastOrder.tableNumber ? `Mesa ${lastOrder.tableNumber} · ` : ''}
                      Total {brl(lastOrder.totalCents)}
                      {lastOrder.demo ? ' · exemplo da demonstração' : ''}
                    </div>
                  </div>
                  {!lastOrder.demo && lastOrder.token && (
                    <button className="btn small" onClick={() => void refreshLastOrder()}>Atualizar</button>
                  )}
                </div>
                <OrderTracking status={lastOrder.status} />
                <p className="muted" style={{ margin: '8px 0 0' }}>
                  {lastOrder.demo
                    ? 'Na demonstração o status é de exemplo. Com a loja de verdade, ele muda quando o dono avança o pedido no painel dele.'
                    : user
                      ? 'Este pedido também fica em Minha conta, com o histórico completo.'
                      : 'Guarde esta tela para acompanhar. Entrando na sua conta antes de pedir, o pedido fica no seu histórico.'}
                </p>
                <button className="btn small" style={{ marginTop: 10 }} onClick={() => setView('conta')}>
                  Abrir Minha conta
                </button>
              </div>
            )}
            {cart.length === 0 ? (
              <div className="section">
                <p className="muted">Pedido vazio por enquanto.</p>
                <button className="btn primary" onClick={() => setView('catalogo')}>Ver {labels.catalog.toLowerCase()}</button>
              </div>
            ) : (
              <>
                {cart.map((item) => (
                  <div className="cart-item" key={cartItemKey(item)}>
                    {item.product.image_url && <img src={item.product.image_url} alt="" />}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 700 }}>{item.product.name}</div>
                      {customizationNote(item.customization) && (
                        <div className="custom-note">{customizationNote(item.customization)}</div>
                      )}
                      <div className="muted">{brl(cartItemUnitPrice(item))} cada</div>
                    </div>
                    <div className="qty">
                      <button
                        aria-label="Diminuir"
                        onClick={() => setCart((prev) => prev
                          .map((i) => cartItemKey(i) === cartItemKey(item) ? { ...i, quantity: i.quantity - 1 } : i)
                          .filter((i) => i.quantity > 0))}
                      >−</button>
                      <strong>{item.quantity}</strong>
                      <button aria-label="Aumentar" onClick={() => addToCart(item.product, 1, item.customization)}>+</button>
                    </div>
                    <strong style={{ minWidth: 76, textAlign: 'right' }}>{brl(cartItemUnitPrice(item) * item.quantity)}</strong>
                  </div>
                ))}
                <div className="total-row"><span>Total</span><span>{brl(cartTotal)}</span></div>
                <div className="stack">
                  <div>
                    <label style={{ marginTop: 0 }}>Seu nome (opcional{user ? ` — logado como ${userDisplayName(user)}` : ''})</label>
                    <input value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="Como te chamamos?" maxLength={80} />
                  </div>
                  <div>
                    <label>Número da mesa (se estiver no local)</label>
                    <input
                      inputMode="numeric"
                      value={tableNumber ?? ''}
                      onChange={(e) => {
                        const n = parseInt(e.target.value, 10);
                        setTableNumber(Number.isNaN(n) ? null : Math.min(999, Math.max(1, n)));
                      }}
                      placeholder="Ex.: 4"
                    />
                  </div>
                  <button className="btn cta" disabled={sendingOrder} onClick={() => void sendTableOrder()}>
                    {sendingOrder ? 'Enviando…' : labels.tableOrder}
                  </button>
                  {whatsappLink() ? (
                    <a className="btn" href={whatsappLink()!} target="_blank" rel="noreferrer">
                      Pedir pelo WhatsApp
                    </a>
                  ) : (
                    <p className="muted">WhatsApp da loja ainda não cadastrado no painel do dono.</p>
                  )}
                  {!user && supabaseConfigured && (
                    <button className="btn" onClick={() => requireLogin('cliente')}>
                      Entrar para acompanhar este pedido na sua conta (opcional)
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        ) : null}
      </main>

      <nav className="bottomnav" aria-label="Navegação do app">
        <button className={`navitem${view === 'feed' ? ' on' : ''}`} onClick={() => setView('feed')}>
          <IconPlay /> Vídeos
        </button>
        <button className={`navitem${view === 'catalogo' ? ' on' : ''}`} onClick={() => setView('catalogo')}>
          <IconMenu /> {labels.catalog}
        </button>
        <button className="nav3d" onClick={() => setView('3d')} aria-label="Produto em 3D na mesa">
          <span><IconCube size={24} /><br />3D</span>
        </button>
        <button className={`navitem${view === 'pedido' ? ' on' : ''}`} onClick={() => setView('pedido')}>
          <IconBag /> Pedido
          {cartCount > 0 && <span className="count">{cartCount}</span>}
        </button>
        <button className={`navitem${view === 'fidelidade' ? ' on' : ''}`} onClick={() => setView('fidelidade')}>
          <IconGift /> Fidelidade
        </button>
      </nav>

      {photoViewer && (
        <Suspense fallback={null}>
          <ProductViewer
            products={photoViewer.list}
            index={photoViewer.index}
            onIndexChange={(index) => setPhotoViewer((prev) => (prev ? { ...prev, index } : prev))}
            onClose={() => setPhotoViewer(null)}
            onAddToCart={(p) => { addToCart(p); setPhotoViewer(null); setView('pedido'); }}
            onOpen3d={(p) => { setPhotoViewer(null); open3d(p); }}
          />
        </Suspense>
      )}

      {camera && product3d && (
        <CameraTable
          product={product3d}
          sides={sides}
          onToggleSide={toggleSide}
          totalCents={unitPrice3d * qty3d + sidesTotal}
          onAddToOrder={addSceneToOrder}
          onClose={() => setCamera(null)}
          onViewPhoto={() => {
            setCamera(null);
            setPhotoViewer({ list: products, index: Math.max(0, products.findIndex((p) => p.id === product3d.id)) });
          }}
          initialStream={camera.stream}
        />
      )}

      {showWelcome && authReady && !user && !loginSheet && (
        <Welcome
          storeName={store && !demoMode ? store.name : null}
          demoMode={demoMode}
          heroProduct={products.find((p) => p.model_url) ?? products[0] ?? null}
          onLogin={(mode) => requireLogin('cliente', mode)}
          onSkip={dismissWelcome}
          onOwner={() => { dismissWelcome(); openOwnerPanel(); }}
        />
      )}

      {loginSheet && (
        <div className="sheet-backdrop" onClick={() => setLoginSheet(null)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <h3>{loginSheet === 'dono' ? 'Entrar como dono da loja' : 'Entrar no AEL 3D'}</h3>
              <button className="round-btn" style={{ background: 'var(--surface-2)' }} onClick={() => setLoginSheet(null)} aria-label="Fechar">
                <IconX size={18} />
              </button>
            </div>
            {supabaseConfigured ? (
              <>
                <p className="muted">
                  {loginSheet === 'dono'
                    ? 'Entre com o e-mail e a senha da sua loja. O painel só abre para o dono da loja: outra pessoa com conta não entra no seu painel.'
                    : 'Entre com e-mail e senha para curtir, comentar, juntar carimbos de fidelidade e se identificar no pedido. Navegar e pedir sem login continua possível.'}
                </p>
                <div className="chips" style={{ padding: '6px 0 2px' }} role="tablist" aria-label="Entrar ou criar conta">
                  <button
                    className={`chip${loginMode === 'entrar' ? ' on' : ''}`}
                    onClick={() => switchLoginMode('entrar')}
                    disabled={loginBusy}
                  >
                    Já tenho conta
                  </button>
                  <button
                    className={`chip${loginMode === 'criar' ? ' on' : ''}`}
                    onClick={() => switchLoginMode('criar')}
                    disabled={loginBusy}
                  >
                    Criar conta
                  </button>
                </div>
                {loginError && <div className="notice error" style={{ margin: '10px 0' }}>{loginError}</div>}
                {loginSuccess && <div className="notice" style={{ margin: '10px 0' }}>{loginSuccess}</div>}
                <form
                  onSubmit={(e) => { e.preventDefault(); void doEmailLogin(); }}
                >
                  {loginMode === 'criar' && (
                    <>
                      <label htmlFor="login-name">Seu nome (opcional)</label>
                      <input
                        id="login-name"
                        value={loginName}
                        onChange={(e) => setLoginName(e.target.value)}
                        placeholder="Como te chamamos?"
                        autoComplete="name"
                        maxLength={80}
                        disabled={loginBusy}
                      />
                    </>
                  )}
                  <label htmlFor="login-email">E-mail</label>
                  <input
                    id="login-email"
                    type="email"
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    placeholder="nome@email.com"
                    autoComplete="email"
                    inputMode="email"
                    required
                    disabled={loginBusy}
                  />
                  <label htmlFor="login-password">Senha</label>
                  <input
                    id="login-password"
                    type="password"
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder={loginMode === 'criar' ? 'Crie uma senha (mín. 6 caracteres)' : 'Sua senha'}
                    autoComplete={loginMode === 'criar' ? 'new-password' : 'current-password'}
                    minLength={6}
                    required
                    disabled={loginBusy}
                  />
                  <button
                    type="submit"
                    className="btn primary"
                    style={{ width: '100%', marginTop: 16, padding: 14 }}
                    disabled={loginBusy}
                  >
                    {loginBusy
                      ? (loginMode === 'criar' ? 'Criando sua conta…' : 'Entrando…')
                      : (loginMode === 'criar' ? 'Criar conta' : 'Entrar')}
                  </button>
                </form>
                <p className="muted" style={{ textAlign: 'center', margin: '14px 0 0' }}>ou</p>
                <button
                  className="btn google"
                  style={{ width: '100%', marginTop: 10, padding: 14 }}
                  onClick={() => void doGoogleLogin()}
                  disabled={loginBusy}
                >
                  <IconGoogle /> Continuar com Google
                </button>
                {!authReady && <p className="muted">Verificando sessão…</p>}
              </>
            ) : (
              <>
                <p className="muted">
                  O login com e-mail e senha é de verdade neste código, mas ainda falta
                  configurar as contas: criar o projeto no Supabase, rodar o
                  supabase/schema.sql e preencher as variáveis de ambiente
                  (VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY). O passo a passo completo
                  está no README do projeto. Sem isso, nenhum botão aqui finge que logou —
                  você está no modo demonstração.
                </p>
                {loginError && <div className="notice error" style={{ margin: '10px 0' }}>{loginError}</div>}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
