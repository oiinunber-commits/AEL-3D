import type { Post, Product, Store } from './types';

/**
 * Dados de demonstração LOCAL, usados só enquanto o Supabase não está
 * configurado (ou quando a loja do link ainda não existe).
 * Fica escrito na tela que é demonstração — nada aqui é cliente de verdade.
 *
 * Modelo 3D de demonstração: "Classic Cheeseburger" da Mint, licença CC0
 * (uso comercial permitido), https://mint.gg/free-3d-models/classic-cheeseburger
 * O arquivo fica em public/models/ e é servido pela própria origem do site:
 * o CDN da Mint não manda cabeçalho CORS e o navegador bloqueava o GLB
 * cross-origin (a câmera abria, mas o lanche 3D nunca aparecia).
 * A textura foi tratada (menos saturação/neon) para não parecer plástico —
 * a licença CC0 permite modificar. Cada loja troca pelo GLB escaneado do
 * produto real dela (campo model_url).
 */
// BASE_URL acompanha o subcaminho da hospedagem (ex.: /AEL-3D/ no GitHub Pages).
export const DEMO_MODEL_URL = `${import.meta.env.BASE_URL}models/classic-cheeseburger.glb`;
export const DEMO_MODEL_CREDIT = 'Modelo de demonstração: Mint (CC0)';

export const demoStore: Store = {
  id: 'demo-store',
  owner_id: 'demo-owner',
  slug: 'brasa-burger',
  name: 'Brasa Burger',
  segment: 'alimentacao',
  whatsapp: null,
  logo_url: null,
  accent_color: '#ff7900',
  accepting_orders: true,
  loyalty_enabled: true,
  loyalty_stamps_goal: 10,
  loyalty_prize: '1 item grátis da casa (prêmio de exemplo da demonstração)',
};

const img = (id: string) =>
  `https://images.unsplash.com/${id}?auto=format&fit=crop&w=900&q=70`;

export const demoProducts: Product[] = [
  {
    id: 'demo-smash',
    store_id: demoStore.id,
    name: 'Brasa Smash Duplo',
    description: 'Dois smash de 90g, queijo prato, picles e molho da casa no pão brioche.',
    ingredients: 'Pão brioche, Carne smash, Queijo, Picles, Molho da casa',
    category: 'Lanches',
    price_cents: 3490,
    image_url: img('photo-1568901346375-23c9450c58cd'),
    video_url: null,
    model_url: DEMO_MODEL_URL,
    real_size_cm: 12,
    active: true,
    sort_order: 1,
  },
  {
    id: 'demo-classico',
    store_id: demoStore.id,
    name: 'Clássico da Brasa',
    description: 'Blend 160g, alface, tomate, queijo e maionese defumada.',
    ingredients: 'Pão, Blend 160g, Queijo, Alface, Tomate, Maionese defumada',
    category: 'Lanches',
    price_cents: 2990,
    image_url: img('photo-1553979459-d2229ba7433b'),
    video_url: null,
    model_url: DEMO_MODEL_URL,
    real_size_cm: 12,
    active: true,
    sort_order: 2,
  },
  {
    id: 'demo-batata',
    store_id: demoStore.id,
    name: 'Batata frita rústica',
    description: 'Porção com páprica defumada e aioli.',
    ingredients: 'Batata, Páprica defumada, Aioli',
    category: 'Acompanhamentos',
    price_cents: 1890,
    image_url: img('photo-1573080496219-bb080dd4f877'),
    video_url: null,
    model_url: null,
    real_size_cm: 13,
    active: true,
    sort_order: 3,
  },
  {
    id: 'demo-coca',
    store_id: demoStore.id,
    name: 'Coca-Cola lata 350ml',
    description: 'Gelada, do jeito que tem que ser.',
    category: 'Bebidas',
    price_cents: 700,
    image_url: img('photo-1554866585-cd94860890b7'),
    video_url: null,
    model_url: null,
    real_size_cm: 6.6,
    active: true,
    sort_order: 4,
  },
  {
    id: 'demo-suco',
    store_id: demoStore.id,
    name: 'Suco de laranja 400ml',
    description: 'Feito na hora.',
    category: 'Bebidas',
    price_cents: 1200,
    image_url: img('photo-1600271886742-f049cd451bba'),
    video_url: null,
    model_url: null,
    real_size_cm: 7.2,
    active: true,
    sort_order: 5,
  },
  {
    id: 'demo-brownie',
    store_id: demoStore.id,
    name: 'Brownie com sorvete',
    description: 'Brownie quente de chocolate meio amargo.',
    ingredients: 'Chocolate meio amargo, Sorvete, Castanhas',
    category: 'Sobremesas',
    price_cents: 1690,
    image_url: img('photo-1564355808539-22fda35bed7e'),
    video_url: null,
    model_url: null,
    real_size_cm: 11,
    active: true,
    sort_order: 6,
  },
];

/** Feed nasce vazio de propósito: quem posta é o dono, com vídeo real dele. */
export const demoPosts: Post[] = [];
