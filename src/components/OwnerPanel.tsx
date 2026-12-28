import { useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import type { LoyaltyRedemption, LoyaltyStamp, OrderRow, Post, Product, Segment, Store } from '../lib/types';
import { brl, loyaltyEnabled, loyaltyGoal, loyaltyPrize, publicBaseUrl, storeLink } from '../lib/types';
import { IconGift, IconQr, IconStore } from './icons';

interface Props {
  user: User;
  /** Loja da URL atual (pode ser de outra pessoa). */
  currentStore: Store | null;
  onStoreChanged: (store: Store) => void;
  onClose: () => void;
}

type Tab = 'resumo' | 'pedidos' | 'produtos' | 'feed' | 'fidelidade' | 'qr' | 'loja';

interface FoundCustomer {
  customer_id: string;
  display_name: string | null;
  stamps_available: number;
  stamps_goal: number;
  prize_text: string;
  loyalty_enabled?: boolean;
}

const STATUS_FLOW: OrderRow['status'][] = ['novo', 'preparando', 'pronto', 'entregue'];

function slugify(text: string): string {
  return text
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50);
}

/** Retângulo arredondado no canvas da plaquinha (sem depender de roundRect). */
function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Quebra o texto em no máximo maxLines linhas que cabem em maxWidth. */
function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth || !line) {
      line = candidate;
    } else {
      lines.push(line);
      line = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (line && lines.length < maxLines) {
    // Se sobrou palavra fora da última linha, marca com reticências.
    const used = lines.join(' ').split(/\s+/).filter(Boolean).length + line.split(/\s+/).length;
    lines.push(used < words.length ? `${line}…` : line);
  }
  return lines.length ? lines : [text];
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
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
  const [pIngredients, setPIngredients] = useState('');
  const [pExtras, setPExtras] = useState('');
  const [pImage, setPImage] = useState('');
  const [pModel, setPModel] = useState('');
  const [pRealSize, setPRealSize] = useState('');

  // Post
  const [postVideo, setPostVideo] = useState('');
  const [postCaption, setPostCaption] = useState('');
  const [postProduct, setPostProduct] = useState('');

  // QR
  const [qrTable, setQrTable] = useState<number | null>(1);
  const [qrDataUrl, setQrDataUrl] = useState('');

  // Fidelidade
  const [loyaltyStamps, setLoyaltyStamps] = useState<LoyaltyStamp[]>([]);
  const [loyaltyRedemptions, setLoyaltyRedemptions] = useState<LoyaltyRedemption[]>([]);
  const [loyaltyError, setLoyaltyError] = useState<string | null>(null);
  const [customerCode, setCustomerCode] = useState('');
  const [foundCustomer, setFoundCustomer] = useState<FoundCustomer | null>(null);

  // Resumo honesto: só contagens reais do banco, nenhum número de exemplo.
  const [metrics, setMetrics] = useState<{
    views: number; likes: number; comments: number; favorites: number; stamps: number;
  } | null>(null);
  const [metricsError, setMetricsError] = useState<string | null>(null);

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
        .select('id,store_id,customer_name,table_number,status,total_cents,created_at,order_items(id,name_snapshot,price_cents_snapshot,quantity,customization)')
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
      .then((mod) => mod.default.toDataURL(qrUrl, { width: 1000, margin: 2, errorCorrectionLevel: 'M' }))
      .then((url) => { if (!cancelled) setQrDataUrl(url); })
      .catch(() => { if (!cancelled) setQrDataUrl(''); });
    return () => { cancelled = true; };
  }, [qrUrl]);

  const loadLoyalty = useCallback(async () => {
    if (!supabase || !store) return;
    const [s, r] = await Promise.all([
      supabase.from('loyalty_stamps')
        .select('id,store_id,customer_id,created_at,redeemed_at,profiles(display_name)')
        .eq('store_id', store.id).order('created_at', { ascending: false }).limit(500),
      supabase.from('loyalty_redemptions')
        .select('id,store_id,customer_id,prize_text,stamps_used,created_at,profiles(display_name)')
        .eq('store_id', store.id).order('created_at', { ascending: false }).limit(50),
    ]);
    if (s.error || r.error) {
      setLoyaltyError(
        'Não consegui carregar a fidelidade. Se ela acabou de ser criada, rode de novo ' +
        'o supabase/schema.sql atualizado no SQL Editor do Supabase (ele cria as tabelas novas sem apagar nada).',
      );
      return;
    }
    setLoyaltyError(null);
    setLoyaltyStamps((s.data ?? []) as unknown as LoyaltyStamp[]);
    setLoyaltyRedemptions((r.data ?? []) as unknown as LoyaltyRedemption[]);
  }, [store]);

  useEffect(() => {
    if (tab === 'fidelidade') void loadLoyalty();
  }, [tab, loadLoyalty]);

  const loadMetrics = useCallback(async () => {
    if (!supabase || !store) return;
    const postIds = posts.map((p) => p.id);
    const productIds = products.map((p) => p.id);
    const count = async (q: PromiseLike<{ count: number | null; error: unknown }>) => {
      const r = await q;
      return r.error ? null : (r.count ?? 0);
    };
    const [views, likes, comments, favorites, stamps] = await Promise.all([
      count(supabase.from('store_views').select('id', { count: 'exact', head: true }).eq('store_id', store.id)),
      postIds.length
        ? count(supabase.from('likes').select('post_id', { count: 'exact', head: true }).in('post_id', postIds))
        : Promise.resolve(0),
      postIds.length
        ? count(supabase.from('comments').select('id', { count: 'exact', head: true }).in('post_id', postIds))
        : Promise.resolve(0),
      productIds.length
        ? count(supabase.from('favorites').select('product_id', { count: 'exact', head: true }).in('product_id', productIds))
        : Promise.resolve(0),
      count(supabase.from('loyalty_stamps').select('id', { count: 'exact', head: true }).eq('store_id', store.id)),
    ]);
    if ([views, likes, comments, favorites, stamps].some((v) => v === null)) {
      setMetricsError(
        'Algum número não carregou. Se o banco acabou de ser criado, rode de novo o ' +
        'supabase/schema.sql atualizado — ele cria as tabelas de métricas sem apagar nada. ' +
        'Nenhum número aqui é inventado: sem dado real, mostramos o erro em vez de chutar.',
      );
    } else {
      setMetricsError(null);
    }
    setMetrics({
      views: views ?? 0, likes: likes ?? 0, comments: comments ?? 0,
      favorites: favorites ?? 0, stamps: stamps ?? 0,
    });
  }, [store, posts, products]);

  useEffect(() => {
    if (tab === 'resumo') void loadMetrics();
  }, [tab, loadMetrics]);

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
    const realSize = pRealSize.trim() ? parseFloat(pRealSize.replace(',', '.')) : null;
    if (realSize !== null && (Number.isNaN(realSize) || realSize < 1 || realSize > 200)) {
      fail('Tamanho real inválido: informe a largura/diâmetro em cm (ex.: 12 para um hambúrguer), ou deixe vazio.');
      return;
    }
    // Extras em linguagem simples ("Bacon 6,00; Ovo 3,00; Molho extra")
    // viram o formato guardado "Bacon:600;Ovo:300;Molho extra".
    // Sem preço escrito, fica sem preço — o app não inventa valor.
    const extrasStored = pExtras.split(';').map((part) => part.trim()).filter(Boolean)
      .map((part) => {
        const m = part.match(/^(.*?)\s+(\d+(?:[.,]\d{1,2})?)$/);
        if (!m) return part.slice(0, 60);
        const cents = Math.round(parseFloat(m[2].replace(',', '.')) * 100);
        return `${m[1].trim().slice(0, 60)}:${cents}`;
      }).join(';').slice(0, 500);
    setBusy(true);
    const { error: err } = await supabase.from('products').insert({
      store_id: store.id,
      name: pName.trim(),
      description: pDesc.trim() || null,
      // Só envia se preenchido: banco antigo sem a coluna continua aceitando.
      ...(pIngredients.trim() ? { ingredients: pIngredients.trim().slice(0, 500) } : {}),
      ...(extrasStored ? { extras: extrasStored } : {}),
      category: pCategory.trim() || 'Destaques',
      price_cents: price,
      image_url: pImage.trim() || null,
      model_url: pModel.trim() || null,
      real_size_cm: realSize,
      sort_order: products.length + 1,
    });
    setBusy(false);
    if (err) { fail(err.message); return; }
    setPName(''); setPPrice(''); setPDesc(''); setPIngredients(''); setPExtras(''); setPImage(''); setPModel(''); setPRealSize('');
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

  // --- Fidelidade: só o dono lança carimbo/resgate (funções no servidor) ---
  const findCustomer = async () => {
    if (!supabase || !store) return;
    const code = customerCode.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    if (code.length !== 8) {
      fail('Digite o código de 8 caracteres que o cliente mostrou no celular dele (aba Fidelidade).');
      return;
    }
    setBusy(true);
    const { data, error: err } = await supabase.rpc('find_loyalty_customer', {
      p_store_id: store.id,
      p_code: code,
    });
    setBusy(false);
    if (err) { fail(err.message); setFoundCustomer(null); return; }
    setFoundCustomer(data as FoundCustomer);
    setError(null);
  };

  const giveStamp = async (target: { code?: string; customerId?: string; name?: string | null }) => {
    if (!supabase || !store) return;
    setBusy(true);
    const { data, error: err } = await supabase.rpc('give_loyalty_stamp', {
      p_store_id: store.id,
      p_code: target.code ?? null,
      p_customer_id: target.customerId ?? null,
    });
    setBusy(false);
    if (err) { fail(err.message); return; }
    const result = data as FoundCustomer;
    const who = result.display_name || target.name || 'Cliente';
    flash(
      result.stamps_available >= result.stamps_goal
        ? `Carimbo lançado para ${who}: cartão completo (${result.stamps_available}/${result.stamps_goal})! Prêmio: ${result.prize_text}.`
        : `Carimbo lançado para ${who}: ${result.stamps_available} de ${result.stamps_goal}.`,
    );
    setFoundCustomer(null);
    setCustomerCode('');
    void loadLoyalty();
  };

  const redeemPrize = async (customerId: string, name: string | null) => {
    if (!supabase || !store) return;
    const who = name || 'este cliente';
    if (!window.confirm(`Marcar o prêmio "${loyaltyPrize(store)}" como resgatado para ${who}? Os ${loyaltyGoal(store)} carimbos serão consumidos.`)) {
      return;
    }
    setBusy(true);
    const { data, error: err } = await supabase.rpc('redeem_loyalty_prize', {
      p_store_id: store.id,
      p_customer_id: customerId,
    });
    setBusy(false);
    if (err) { fail(err.message); return; }
    const result = data as { prize_text: string; stamps_available: number };
    flash(`Prêmio resgatado para ${who}: ${result.prize_text}. Sobraram ${result.stamps_available} carimbos no cartão.`);
    void loadLoyalty();
  };

  // Clientes da fidelidade, quem está mais perto do prêmio primeiro.
  const loyaltyCustomers = useMemo(() => {
    const map = new Map<string, { customerId: string; name: string | null; available: number; total: number; lastAt: string }>();
    for (const stamp of loyaltyStamps) {
      const entry = map.get(stamp.customer_id) ?? {
        customerId: stamp.customer_id,
        name: stamp.profiles?.display_name ?? null,
        available: 0,
        total: 0,
        lastAt: stamp.created_at,
      };
      entry.total += 1;
      if (!stamp.redeemed_at) entry.available += 1;
      if (stamp.created_at > entry.lastAt) entry.lastAt = stamp.created_at;
      map.set(stamp.customer_id, entry);
    }
    return Array.from(map.values()).sort(
      (a, b) => b.available - a.available || b.lastAt.localeCompare(a.lastAt),
    );
  }, [loyaltyStamps]);

  // --- Plaquinha de mesa pronta para imprimir (1200×1800 = 10×15 cm) ---
  const buildPlaqueCanvas = async (): Promise<HTMLCanvasElement | null> => {
    if (!store || !qrDataUrl) return null;
    const W = 1200;
    const H = 1800;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const accent = '#ff7900';
    const accentDark = '#f96d00';
    const cream = '#ffffff';
    const muted = 'rgba(255,255,255,0.62)';

    // Fundo escuro premium com brilho laranja suave no topo.
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#1b1b20');
    bg.addColorStop(0.55, '#0e0e11');
    bg.addColorStop(1, '#09090b');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    const glow = ctx.createRadialGradient(W / 2, 190, 40, W / 2, 190, 560);
    glow.addColorStop(0, 'rgba(255,121,0,0.20)');
    glow.addColorStop(1, 'rgba(255,121,0,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, 760);

    // Moldura laranja dupla.
    ctx.strokeStyle = 'rgba(255,121,0,0.85)';
    ctx.lineWidth = 3;
    roundedRect(ctx, 36, 36, W - 72, H - 72, 44);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,121,0,0.28)';
    ctx.lineWidth = 1.5;
    roundedRect(ctx, 54, 54, W - 108, H - 108, 36);
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Logo da loja (ou monograma laranja com as iniciais).
    const logoCx = W / 2;
    const logoCy = 205;
    const logoR = 84;
    const logoImg = store.logo_url ? await loadImage(store.logo_url) : null;
    ctx.save();
    ctx.beginPath();
    ctx.arc(logoCx, logoCy, logoR, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();
    if (logoImg) {
      const scale = Math.max((logoR * 2) / logoImg.width, (logoR * 2) / logoImg.height);
      const w = logoImg.width * scale;
      const h = logoImg.height * scale;
      ctx.drawImage(logoImg, logoCx - w / 2, logoCy - h / 2, w, h);
    } else {
      const grad = ctx.createLinearGradient(logoCx - logoR, logoCy - logoR, logoCx + logoR, logoCy + logoR);
      grad.addColorStop(0, accent);
      grad.addColorStop(1, accentDark);
      ctx.fillStyle = grad;
      ctx.fillRect(logoCx - logoR, logoCy - logoR, logoR * 2, logoR * 2);
      const initials = store.name.split(' ').slice(0, 2).map((w) => w[0]).join('').toUpperCase();
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 64px Manrope, Arial, sans-serif';
      ctx.fillText(initials, logoCx, logoCy + 2);
    }
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,121,0,0.7)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(logoCx, logoCy, logoR, 0, Math.PI * 2);
    ctx.stroke();

    // Nome da loja (até 2 linhas).
    ctx.fillStyle = cream;
    ctx.font = '800 70px Manrope, Arial, sans-serif';
    const nameLines = wrapLines(ctx, store.name, 960, 2);
    let y = 352;
    for (const line of nameLines) {
      ctx.fillText(line, W / 2, y);
      y += 78;
    }

    // Chamada principal.
    const headline = 'Aponte a câmera';
    const subline = store.segment === 'alimentacao'
      ? 'e veja seu lanche em 3D na mesa'
      : store.segment === 'loja'
        ? 'e veja o produto em 3D'
        : 'e veja preços e agende seu horário';
    ctx.fillStyle = cream;
    ctx.font = '750 60px Manrope, Arial, sans-serif';
    ctx.fillText(headline, W / 2, y + 26);
    ctx.fillStyle = accent;
    ctx.font = '650 42px Manrope, Arial, sans-serif';
    ctx.fillText(subline, W / 2, y + 92);

    // QR grande sobre cartão branco (contraste máximo para ler de longe).
    const qrImg = await loadImage(qrDataUrl);
    if (!qrImg) return null;
    const cardSize = 740;
    const cardX = (W - cardSize) / 2;
    const cardY = y + 150;
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = 36;
    ctx.shadowOffsetY = 14;
    ctx.fillStyle = '#ffffff';
    roundedRect(ctx, cardX, cardY, cardSize, cardSize, 40);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.drawImage(qrImg, cardX + 36, cardY + 36, cardSize - 72, cardSize - 72);

    // Selo da mesa (ou balcão).
    const pillY = cardY + cardSize + 34;
    const pillText = qrTable ? `MESA ${qrTable}` : 'BALCÃO';
    ctx.font = '800 46px Manrope, Arial, sans-serif';
    const pillW = Math.max(360, ctx.measureText(pillText).width + 130);
    const pillGrad = ctx.createLinearGradient(W / 2 - pillW / 2, pillY, W / 2 + pillW / 2, pillY + 92);
    pillGrad.addColorStop(0, accent);
    pillGrad.addColorStop(1, accentDark);
    ctx.fillStyle = pillGrad;
    roundedRect(ctx, W / 2 - pillW / 2, pillY, pillW, 92, 46);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillText(pillText, W / 2, pillY + 48);

    // Passos curtinhos.
    const steps = store.segment === 'alimentacao'
      ? '1 · Aponte    2 · Veja em 3D    3 · Peça pela mesa'
      : '1 · Aponte    2 · Veja o catálogo    3 · Peça pelo app';
    ctx.fillStyle = muted;
    ctx.font = '600 33px Manrope, Arial, sans-serif';
    ctx.fillText(steps, W / 2, pillY + 150);

    // Marca discreta + endereço para digitar se a câmera falhar.
    ctx.fillStyle = accent;
    ctx.font = '800 38px Manrope, Arial, sans-serif';
    ctx.fillText('A E L   3 D', W / 2, H - 128);
    ctx.fillStyle = muted;
    ctx.font = '500 27px Manrope, Arial, sans-serif';
    ctx.fillText(qrUrl.replace(/^https?:\/\//, ''), W / 2, H - 82, 1000);

    return canvas;
  };

  const plaqueFileName = () =>
    `plaquinha-ael3d-${store?.slug ?? 'loja'}${qrTable ? `-mesa-${qrTable}` : '-balcao'}.png`;

  const downloadPlaque = async () => {
    const canvas = await buildPlaqueCanvas();
    if (!canvas) { fail('Não consegui gerar a plaquinha agora. Tente de novo.'); return; }
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = plaqueFileName();
    a.click();
    flash('Plaquinha baixada (PNG 1200×1800, tamanho 10×15 cm). Imprima em papel firme e teste o QR antes de plastificar.');
  };

  const sharePlaque = async () => {
    const canvas = await buildPlaqueCanvas();
    if (!canvas) { fail('Não consegui gerar a plaquinha agora. Tente de novo.'); return; }
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (blob && navigator.share) {
      const file = new File([blob], plaqueFileName(), { type: 'image/png' });
      const nav = navigator as Navigator & { canShare?: (data: { files: File[] }) => boolean };
      if (!nav.canShare || nav.canShare({ files: [file] })) {
        await navigator.share({ title: `Plaquinha ${store?.name ?? ''}`, files: [file] }).catch(() => undefined);
        return;
      }
    }
    await downloadPlaque();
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
          Você entrou na sua conta. Crie a loja vinculada a ela: só você,
          dono dela, abre este painel. Outra pessoa com conta não entra aqui.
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
        {(['resumo', 'pedidos', 'produtos', 'feed', 'fidelidade', 'qr', 'loja'] as Tab[]).map((t) => (
          <button key={t} className={`chip${tab === t ? ' on' : ''}`} onClick={() => setTab(t)}>
            {t === 'resumo' ? 'Resumo'
              : t === 'pedidos' ? `Pedidos${orders.filter((o) => o.status === 'novo').length ? ` (${orders.filter((o) => o.status === 'novo').length})` : ''}`
              : t === 'produtos' ? 'Produtos'
              : t === 'feed' ? 'Feed de vídeos'
              : t === 'fidelidade' ? 'Fidelidade'
              : t === 'qr' ? 'QR Code'
              : 'Loja'}
          </button>
        ))}
        <button className="chip" onClick={onClose}>Ver como cliente</button>
      </div>

      {message && <div className="notice">{message}</div>}
      {error && <div className="notice error">{error}</div>}

      {tab === 'resumo' && (
        <div style={{ paddingTop: 12 }}>
          <p className="muted section" style={{ paddingTop: 0, paddingBottom: 0 }}>
            Números reais da sua loja, direto do banco. Nada de exemplo aqui:
            se ninguém abriu a loja ainda, o número é zero mesmo.
            Você abrindo a própria loja não conta como visualização.
          </p>
          {metricsError && <div className="notice error">{metricsError}</div>}
          <div className="metrics-grid">
            {[
              { label: 'Aberturas da loja', value: metrics?.views, hint: 'vezes que clientes abriram sua loja' },
              { label: 'Pedidos recebidos', value: orders.length, hint: 'pedidos de mesa/balcão no sistema' },
              {
                label: 'Valor em pedidos',
                value: brl(orders.filter((o) => o.status !== 'cancelado').reduce((sum, o) => sum + o.total_cents, 0)),
                hint: 'soma dos pedidos não cancelados',
              },
              { label: 'Curtidas nos vídeos', value: metrics?.likes, hint: 'curtidas reais de clientes logados' },
              { label: 'Comentários', value: metrics?.comments, hint: 'comentários reais nos seus vídeos' },
              { label: 'Favoritos', value: metrics?.favorites, hint: 'vezes que salvaram seus produtos' },
              { label: 'Carimbos de fidelidade', value: metrics?.stamps, hint: 'carimbos lançados por você no caixa' },
            ].map((m) => (
              <div className="metric-card" key={m.label}>
                <div className="metric-value">{m.value === undefined ? '…' : m.value}</div>
                <div className="metric-label">{m.label}</div>
                <div className="muted">{m.hint}</div>
              </div>
            ))}
          </div>
          <div className="stack">
            <button className="btn" onClick={() => { void loadStoreData(); void loadMetrics(); }}>
              Atualizar números
            </button>
          </div>
        </div>
      )}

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
                  <span>{item.quantity}× {item.name_snapshot}{item.customization ? <span style={{ color: 'var(--accent)', fontWeight: 750 }}> ({item.customization})</span> : null}</span>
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
            <label>Ingredientes (separados por vírgula, opcional)</label>
            <input value={pIngredients} onChange={(e) => setPIngredients(e.target.value)} placeholder="Ex.: Pão brioche, Carne, Queijo, Bacon" maxLength={500} />
            <p className="muted" style={{ marginTop: 6 }}>Aparecem em chips na tela do produto em 3D. O cliente pode tocar para tirar um ingrediente (ex.: sem picles).</p>
            <label>Extras que o cliente pode adicionar (opcional)</label>
            <input value={pExtras} onChange={(e) => setPExtras(e.target.value)} placeholder="Ex.: Bacon 6,00; Queijo extra 4,00; Ovo 3,00" maxLength={500} />
            <p className="muted" style={{ marginTop: 6 }}>Separe com ponto e vírgula e escreva o preço de cada extra. Extra sem preço aparece como "preço na loja".</p>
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
            <label>Tamanho real do produto em cm (largura/diâmetro, opcional)</label>
            <input value={pRealSize} onChange={(e) => setPRealSize(e.target.value)} inputMode="decimal" placeholder="Ex.: 12 (hambúrguer), 30 (pizza)" />
            <p className="muted" style={{ marginTop: 6 }}>
              É esse tamanho que o produto abre na mesa, ao lado da lata de 350 ml
              como referência. Sem preencher, usamos um padrão pelo tipo de item
              (hambúrguer ≈ 12 cm). Meça com régua para ficar mais fiel.
            </p>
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
                  <div className="muted">{p.category} · {brl(p.price_cents)}{p.real_size_cm ? ` · ${String(p.real_size_cm).replace('.', ',')} cm` : ''}</div>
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

      {tab === 'fidelidade' && (
        <div style={{ paddingTop: 12 }}>
          <div className="section" style={{ paddingBottom: 8 }}>
            <h2 style={{ display: 'flex', gap: 8, alignItems: 'center' }}><IconGift /> Fidelidade</h2>
            <p className="muted">
              O cliente junta carimbos e ganha prêmio — e volta mais vezes.
              Quem lança o carimbo é você, no caixa: o cliente mostra o código
              dele (aba Fidelidade no celular dele) e você confirma aqui.
              Cliente não consegue se dar carimbo sozinho.
            </p>
          </div>
          {loyaltyError && <div className="notice error">{loyaltyError}</div>}

          <div className="form-card">
            <h3>Dar carimbo</h3>
            <label>Código do cliente (8 caracteres, na aba Fidelidade dele)</label>
            <div className="inline-form" style={{ marginTop: 0 }}>
              <input
                value={customerCode}
                onChange={(e) => { setCustomerCode(e.target.value.toUpperCase()); setFoundCustomer(null); }}
                placeholder="Ex.: K7M2QX4P"
                maxLength={10}
                autoCapitalize="characters"
                autoCorrect="off"
              />
              <button className="btn primary" disabled={busy} onClick={() => void findCustomer()}>
                Buscar
              </button>
            </div>
            {foundCustomer && (
              <div style={{ marginTop: 14 }}>
                <p style={{ margin: '0 0 10px', fontSize: 15 }}>
                  <strong>{foundCustomer.display_name || 'Cliente sem nome'}</strong>
                  {' · '}{foundCustomer.stamps_available} de {foundCustomer.stamps_goal} carimbos
                  {foundCustomer.stamps_available >= foundCustomer.stamps_goal
                    ? ` · cartão completo! Prêmio: ${foundCustomer.prize_text}`
                    : ''}
                </p>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    className="btn primary"
                    disabled={busy || foundCustomer.loyalty_enabled === false}
                    onClick={() => void giveStamp({ code: customerCode, name: foundCustomer.display_name })}
                  >
                    Dar carimbo
                  </button>
                  {foundCustomer.stamps_available >= foundCustomer.stamps_goal && (
                    <button
                      className="btn"
                      disabled={busy}
                      onClick={() => void redeemPrize(foundCustomer.customer_id, foundCustomer.display_name)}
                    >
                      Resgatar prêmio
                    </button>
                  )}
                </div>
                {foundCustomer.loyalty_enabled === false && (
                  <p className="muted" style={{ marginTop: 10 }}>
                    A fidelidade está desligada na configuração abaixo — ligue para carimbar.
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="form-card" key={`loyalty-config-${store.id}`}>
            <h3>Prêmio e meta</h3>
            <label style={{ display: 'flex', gap: 10, alignItems: 'center', color: 'var(--text)', fontSize: 14 }}>
              <input type="checkbox" style={{ width: 'auto' }} defaultChecked={loyaltyEnabled(store)} id="loyalty-enabled" />
              Fidelidade ligada nesta loja
            </label>
            <div className="row2">
              <div>
                <label>Carimbos para o prêmio</label>
                <input id="loyalty-goal" type="number" min={2} max={50} defaultValue={loyaltyGoal(store)} inputMode="numeric" />
              </div>
              <div>
                <label>Prêmio</label>
                <input id="loyalty-prize" defaultValue={loyaltyPrize(store)} maxLength={120} placeholder="Ex.: 1 item grátis da casa" />
              </div>
            </div>
            <button
              className="btn primary" style={{ width: '100%', marginTop: 14 }} disabled={busy}
              onClick={() => {
                const enabled = (document.getElementById('loyalty-enabled') as HTMLInputElement).checked;
                const goalRaw = parseInt((document.getElementById('loyalty-goal') as HTMLInputElement).value, 10);
                const prize = (document.getElementById('loyalty-prize') as HTMLInputElement).value.trim();
                void saveStoreSettings({
                  loyalty_enabled: enabled,
                  loyalty_stamps_goal: Number.isNaN(goalRaw) ? 10 : Math.min(50, Math.max(2, goalRaw)),
                  loyalty_prize: prize || '1 item grátis da casa',
                });
              }}
            >
              Salvar fidelidade
            </button>
          </div>

          <div className="form-card">
            <h3>Clientes no cartão ({loyaltyCustomers.length})</h3>
            <p className="muted" style={{ marginTop: 0 }}>Quem está mais perto do prêmio aparece primeiro.</p>
            {loyaltyCustomers.map((c) => (
              <div className="list-row" key={c.customerId}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 700 }}>{c.name || 'Cliente sem nome'}</div>
                  <div className="muted">
                    {c.available} de {loyaltyGoal(store)} carimbos
                    {c.available >= loyaltyGoal(store) ? ' · prêmio pronto' : ''}
                    {' · último em '}{new Date(c.lastAt).toLocaleDateString('pt-BR')}
                  </div>
                </div>
                <span className="spacer" />
                <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                  <button className="btn small" disabled={busy} onClick={() => void giveStamp({ customerId: c.customerId, name: c.name })}>
                    Dar carimbo
                  </button>
                  {c.available >= loyaltyGoal(store) && (
                    <button className="btn small primary" disabled={busy} onClick={() => void redeemPrize(c.customerId, c.name)}>
                      Resgatar prêmio
                    </button>
                  )}
                </span>
              </div>
            ))}
            {loyaltyCustomers.length === 0 && !loyaltyError && (
              <p className="muted">Nenhum carimbo ainda. Quando o cliente mostrar o código no caixa, lance o primeiro aqui em cima.</p>
            )}
            <button className="btn" style={{ width: '100%', marginTop: 12 }} onClick={() => void loadLoyalty()}>
              Atualizar lista
            </button>
          </div>

          {loyaltyRedemptions.length > 0 && (
            <div className="form-card">
              <h3>Prêmios resgatados</h3>
              {loyaltyRedemptions.map((r) => (
                <div className="list-row" key={r.id}>
                  <div>
                    <div style={{ fontWeight: 700 }}>{r.prize_text}</div>
                    <div className="muted">
                      {r.profiles?.display_name || 'Cliente'} · {new Date(r.created_at).toLocaleString('pt-BR')} · {r.stamps_used} carimbos
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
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
            <h2 style={{ display: 'flex', gap: 8, alignItems: 'center' }}><IconQr /> Plaquinha da mesa</h2>
            <p className="muted">
              Cada mesa tem a sua plaquinha com QR próprio: o cliente aponta a câmera,
              vê o produto em 3D na mesa e o pedido chega no painel já com o número da mesa.
              Baixe o PNG (10×15 cm), imprima em papel firme e teste o QR antes de plastificar.
            </p>
          </div>
          <div className="chips">
            <button className={`chip${qrTable === null ? ' on' : ''}`} onClick={() => setQrTable(null)}>Balcão (sem mesa)</button>
            {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => (
              <button key={n} className={`chip${qrTable === n ? ' on' : ''}`} onClick={() => setQrTable(n)}>
                Mesa {n}
              </button>
            ))}
          </div>
          <div className="section" style={{ paddingTop: 0, paddingBottom: 12 }}>
            <label style={{ marginTop: 0 }}>Outra mesa (número)</label>
            <div className="inline-form" style={{ marginTop: 0 }}>
              <input
                type="number" min={1} max={999} inputMode="numeric" placeholder="Ex.: 20"
                id="qr-custom-table"
              />
              <button
                className="btn"
                onClick={() => {
                  const value = parseInt((document.getElementById('qr-custom-table') as HTMLInputElement).value, 10);
                  if (!Number.isNaN(value) && value >= 1 && value <= 999) setQrTable(value);
                  else fail('Digite um número de mesa entre 1 e 999.');
                }}
              >
                Usar esta mesa
              </button>
            </div>
          </div>
          <div className="qr-plaque">
            {store.logo_url
              ? <img className="plaque-logo" src={store.logo_url} alt="" />
              : <span className="plaque-logo">{store.name.split(' ').slice(0, 2).map((w) => w[0]).join('').toUpperCase()}</span>}
            <div className="store">{store.name}</div>
            <div className="plaque-headline">Aponte a câmera</div>
            <div className="plaque-sub">
              {store.segment === 'alimentacao'
                ? 'e veja seu lanche em 3D na mesa'
                : store.segment === 'loja'
                  ? 'e veja o produto em 3D'
                  : 'e veja preços e agende seu horário'}
            </div>
            <div className="plaque-qr">
              {qrDataUrl && <img src={qrDataUrl} alt={`QR Code ${store.name}${qrTable ? ` Mesa ${qrTable}` : ' Balcão'}`} />}
            </div>
            <div className="mesa">{qrTable ? `Mesa ${qrTable}` : 'Balcão'}</div>
            <div className="plaque-steps">
              {store.segment === 'alimentacao'
                ? '1 · Aponte    2 · Veja em 3D    3 · Peça pela mesa'
                : '1 · Aponte    2 · Veja o catálogo    3 · Peça pelo app'}
            </div>
            <div className="brand">AEL 3D</div>
          </div>
          <div className="section">
            <div className="link-box">{qrUrl}</div>
            <div style={{ display: 'grid', gap: 10, marginTop: 14 }}>
              <button className="btn primary" onClick={() => void downloadPlaque()}>Baixar plaquinha para imprimir (PNG)</button>
              <button className="btn" onClick={() => void sharePlaque()}>Compartilhar plaquinha</button>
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
