export type Segment = 'alimentacao' | 'loja' | 'servicos';

export interface Store {
  id: string;
  owner_id: string;
  slug: string;
  name: string;
  segment: Segment;
  whatsapp: string | null;
  logo_url: string | null;
  accent_color: string;
  accepting_orders: boolean;
  /** Fidelidade (colunas novas; opcionais p/ banco ainda sem schema atualizado). */
  loyalty_enabled?: boolean | null;
  loyalty_stamps_goal?: number | null;
  loyalty_prize?: string | null;
}

export const LOYALTY_DEFAULT_GOAL = 10;
export const LOYALTY_DEFAULT_PRIZE = '1 item grátis da casa';

export function loyaltyGoal(store: Store | null | undefined): number {
  const goal = store?.loyalty_stamps_goal ?? LOYALTY_DEFAULT_GOAL;
  return Math.min(50, Math.max(2, goal));
}

export function loyaltyPrize(store: Store | null | undefined): string {
  return store?.loyalty_prize?.trim() || LOYALTY_DEFAULT_PRIZE;
}

export function loyaltyEnabled(store: Store | null | undefined): boolean {
  return store?.loyalty_enabled !== false;
}

/** Carimbo de fidelidade (só o dono lança, via função no servidor). */
export interface LoyaltyStamp {
  id: string;
  store_id: string;
  customer_id: string;
  created_at: string;
  redeemed_at: string | null;
  profiles?: { display_name: string | null } | null;
}

export interface LoyaltyRedemption {
  id: string;
  store_id: string;
  customer_id: string;
  prize_text: string;
  stamps_used: number;
  created_at: string;
  profiles?: { display_name: string | null } | null;
}

export interface Product {
  id: string;
  store_id: string;
  name: string;
  description: string | null;
  category: string;
  price_cents: number;
  image_url: string | null;
  video_url: string | null;
  model_url: string | null;
  /** Largura/diâmetro real do produto em cm (opcional; escala o 3D na mesa). */
  real_size_cm?: number | null;
  /** Ingredientes separados por vírgula (opcional; chips na tela do produto). */
  ingredients?: string | null;
  active: boolean;
  sort_order: number;
}

export interface Post {
  id: string;
  store_id: string;
  product_id: string | null;
  video_url: string | null;
  image_url: string | null;
  caption: string | null;
  created_at: string;
}

export interface CommentRow {
  id: string;
  post_id: string;
  user_id: string;
  body: string;
  created_at: string;
  profiles?: { display_name: string | null; avatar_url: string | null } | null;
}

export interface OrderRow {
  id: string;
  store_id: string;
  customer_name: string | null;
  table_number: number | null;
  status: 'novo' | 'preparando' | 'pronto' | 'entregue' | 'cancelado';
  total_cents: number;
  created_at: string;
  order_items?: {
    id: string;
    product_id?: string | null;
    name_snapshot: string;
    price_cents_snapshot: number;
    quantity: number;
  }[];
}

export interface CartItem {
  product: Product;
  quantity: number;
}

export const SEGMENT_LABELS: Record<
  Segment,
  { catalog: string; order: string; tableOrder: string }
> = {
  alimentacao: { catalog: 'Cardápio', order: 'Pedir agora', tableOrder: 'Pedir para a mesa' },
  loja: { catalog: 'Catálogo', order: 'Comprar', tableOrder: 'Reservar na loja' },
  servicos: { catalog: 'Serviços', order: 'Agendar', tableOrder: 'Agendar no local' },
};

/**
 * Tamanho real usado para escalar o modelo 3D na mesa (largura/diâmetro, cm).
 * O dono pode informar o tamanho exato do produto no painel; sem isso, vale
 * um padrão sensato pelo tipo de item (hambúrguer ≈ 12 cm, lata 350 ml ≈
 * 6,6 cm de diâmetro — é a referência de escala ao lado do produto).
 * É aproximação visual sobre a câmera, não medição garantida.
 */
export function realSizeCm(product: Pick<Product, 'name' | 'category' | 'real_size_cm'>): number {
  const configured = product.real_size_cm;
  if (configured && configured >= 1 && configured <= 200) return configured;
  const text = `${product.name} ${product.category}`.toLowerCase();
  if (text.includes('pizza')) return 30;
  if (text.includes('sushi') || text.includes('combinado')) return 24;
  if (text.includes('tênis') || text.includes('tenis') || text.includes('sapato')) return 28;
  if (text.includes('óculos') || text.includes('oculos')) return 14;
  if (text.includes('açaí') || text.includes('acai')) return 14;
  if (text.includes('batata') || text.includes('frita')) return 13;
  if (text.includes('coca') || text.includes('lata') || text.includes('refrigerante')) return 6.6;
  if (text.includes('suco') || text.includes('copo')) return 7.2;
  if (text.includes('brownie') || text.includes('sobremesa') || text.includes('sorvete')) return 11;
  if (
    text.includes('hambúrguer') || text.includes('hamburguer') || text.includes('burger')
    || text.includes('smash') || text.includes('lanche') || text.includes('sanduíche')
    || text.includes('sanduiche')
  ) return 12;
  return 15;
}

/** Ingredientes do produto como lista (campo texto separado por vírgula). */
export function productIngredients(product: Pick<Product, 'ingredients'>): string[] {
  if (!product.ingredients) return [];
  return product.ingredients
    .split(/[,;•]/)
    .map((i) => i.trim())
    .filter(Boolean)
    .slice(0, 12);
}

export function brl(cents: number): string {
  return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export function publicBaseUrl(): string {
  const configured = import.meta.env.VITE_PUBLIC_URL?.trim();
  if (configured) return configured.replace(/\/$/, '');
  // Sem VITE_PUBLIC_URL, usa o endereço atual INCLUINDO o subcaminho
  // (ex.: /AEL-3D no GitHub Pages), senão o QR apontaria para a raiz errada.
  return `${window.location.origin}${import.meta.env.BASE_URL}`.replace(/\/$/, '');
}

export function storeLink(slug: string, table?: number | null): string {
  const params = new URLSearchParams({ loja: slug });
  if (table) params.set('mesa', String(table));
  return `${publicBaseUrl()}/?${params.toString()}`;
}

/** Favorito do cliente (produto salvo na conta; RLS: só o próprio). */
export interface FavoriteRow {
  user_id: string;
  product_id: string;
  created_at: string;
  products?: (Product & { stores?: { name: string; slug: string } | null }) | null;
}

/** Pedido na área do cliente (todas as lojas, com itens e nome da loja). */
export interface CustomerOrder extends OrderRow {
  customer_id: string | null;
  stores?: { name: string; slug: string } | null;
}

export const ORDER_STATUS_LABELS: Record<OrderRow['status'], string> = {
  novo: 'Recebido',
  preparando: 'Preparando',
  pronto: 'Pronto',
  entregue: 'Entregue',
  cancelado: 'Cancelado',
};
