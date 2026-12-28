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

export function brl(cents: number): string {
  return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export function publicBaseUrl(): string {
  const configured = import.meta.env.VITE_PUBLIC_URL?.trim();
  if (configured) return configured.replace(/\/$/, '');
  return window.location.origin;
}

export function storeLink(slug: string, table?: number | null): string {
  const params = new URLSearchParams({ loja: slug });
  if (table) params.set('mesa', String(table));
  return `${publicBaseUrl()}/?${params.toString()}`;
}
