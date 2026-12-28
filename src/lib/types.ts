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
  /**
   * Extras que o cliente pode adicionar, formato "Nome:centavos;Nome:centavos"
   * (preço opcional: "Nome" sem preço = a loja cobra na hora, nunca inventamos).
   */
  extras?: string | null;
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
    /** Observação da personalização: "sem picles, +bacon" (opcional). */
    customization?: string | null;
  }[];
}

/** Personalização escolhida pelo cliente num item do pedido. */
export interface CartCustomization {
  /** Ingredientes tirados (ex.: ["Picles"]). */
  removed: string[];
  /** Extras adicionados, com o preço cadastrado (null = sem preço cadastrado). */
  extras: { name: string; price_cents: number | null }[];
}

export interface CartItem {
  product: Product;
  quantity: number;
  customization?: CartCustomization;
}

/** Extra cadastrado pelo dono para um produto. */
export interface ProductExtra {
  name: string;
  /** null = dono não cadastrou preço (não inventamos preço). */
  price_cents: number | null;
}

/** Extras do produto a partir do campo texto "Nome:centavos;Nome;...". */
export function productExtras(product: Pick<Product, 'extras'>): ProductExtra[] {
  if (!product.extras) return [];
  return product.extras
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean)
    .slice(0, 12)
    .map((part) => {
      const idx = part.lastIndexOf(':');
      if (idx > 0) {
        const cents = parseInt(part.slice(idx + 1).trim(), 10);
        if (!Number.isNaN(cents) && cents >= 0) {
          return { name: part.slice(0, idx).trim(), price_cents: cents };
        }
      }
      return { name: part, price_cents: null };
    })
    .filter((e) => e.name.length > 0);
}

/** Observação do item para a cozinha: "sem picles, +bacon, +queijo extra". */
export function customizationNote(c?: CartCustomization): string {
  if (!c) return '';
  return [
    ...c.removed.map((r) => `sem ${r.toLowerCase()}`),
    ...c.extras.map((e) => `+${e.name.toLowerCase()}`),
  ].join(', ');
}

/** Preço unitário do item já com extras de preço cadastrado. */
export function cartItemUnitPrice(item: CartItem): number {
  const extras = (item.customization?.extras ?? [])
    .reduce((sum, e) => sum + (e.price_cents ?? 0), 0);
  return item.product.price_cents + extras;
}

/** Chave do item no carrinho: mesmo produto com personalização diferente é outra linha. */
export function cartItemKey(item: CartItem): string {
  return `${item.product.id}|${customizationNote(item.customization)}`;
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
