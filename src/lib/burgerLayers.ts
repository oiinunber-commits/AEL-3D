import type { Product } from './types';
import { productIngredients } from './types';

/**
 * Camadas do hambúrguer explodido (visualização de ingredientes).
 *
 * O GLB de demonstração é uma mesh única — não dá para separar as camadas
 * dele. Então a vista explodida é construída proceduralmente (SceneCanvas)
 * a partir dos ingredientes cadastrados do produto: cada ingrediente vira
 * uma camada com forma/cor próprias, na ordem clássica de montagem.
 * Sem ingredientes cadastrados, vale o padrão da referência
 * (pão brioche, alface, tomate, queijo, carne, base).
 * É ilustração dos ingredientes, não o scan do produto real da loja.
 */
export type BurgerLayerKind =
  | 'pao-topo'
  | 'alface'
  | 'tomate'
  | 'picles'
  | 'cebola'
  | 'queijo'
  | 'bacon'
  | 'ovo'
  | 'carne'
  | 'molho'
  | 'generico'
  | 'pao-base';

export interface BurgerLayer {
  kind: BurgerLayerKind;
  /** Rótulo mostrado ao lado da camada (nome do ingrediente cadastrado). */
  label: string;
  /** Cor do pontinho do rótulo / chip sincronizado. */
  color: string;
}

const norm = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/**
 * A vista explodida só faz sentido para hambúrguer/lanche.
 * Bebida, sobremesa, acompanhamento, roupa, serviço etc. não ganham o botão.
 */
export function isBurgerProduct(
  product: Pick<Product, 'name' | 'category' | 'description' | 'ingredients'>,
): boolean {
  const category = norm(product.category);
  if (/(bebida|sobremesa|acompanhamento|doce|suco|refrigerante)/.test(category)) return false;
  const text = norm(`${product.name} ${product.category}`);
  if (/(hamburguer|burger|smash|lanche|sanduiche|cheeseburger|x-)/.test(text)) return true;
  // Cadastro sem palavra-chave no nome, mas com pão + carne nos ingredientes.
  const ings = norm(product.ingredients ?? '');
  return ings.includes('pao') && /(carne|blend|smash|costela|frango|file|pernil)/.test(ings);
}

const KIND_COLORS: Record<BurgerLayerKind, string> = {
  'pao-topo': '#e08a2e',
  alface: '#58b368',
  tomate: '#e63946',
  picles: '#7fb069',
  cebola: '#cdb4db',
  queijo: '#ffb703',
  bacon: '#b23a48',
  ovo: '#ffcf56',
  carne: '#8a4b2a',
  molho: '#f4a259',
  generico: '#ff7900',
  'pao-base': '#d97c26',
};

/** Ordem clássica de montagem, de cima para baixo (como a referência). */
const KIND_ORDER: Record<BurgerLayerKind, number> = {
  'pao-topo': 0,
  alface: 1,
  tomate: 2,
  picles: 3,
  cebola: 4,
  queijo: 5,
  bacon: 6,
  ovo: 7,
  carne: 8,
  molho: 9,
  generico: 9.5,
  'pao-base': 10,
};

function kindOf(ingredient: string): BurgerLayerKind | 'pao' {
  const t = norm(ingredient);
  if (/(pao|brioche|bun)/.test(t)) return 'pao';
  if (/(alface|rucula|folha)/.test(t)) return 'alface';
  if (/tomate/.test(t)) return 'tomate';
  if (/(picles|pickles)/.test(t)) return 'picles';
  if (/cebola/.test(t)) return 'cebola';
  if (/(queijo|cheddar|prato|mussarela|mucarela|catupiry|gorgonzola|parmesao|provolone)/.test(t)) return 'queijo';
  if (/bacon/.test(t)) return 'bacon';
  if (/\bovo\b/.test(t)) return 'ovo';
  if (/(carne|blend|smash|hamburguer|file|frango|pernil|costela)/.test(t)) return 'carne';
  if (/(molho|maionese|aioli|barbecue|ketchup|mostarda|creme|cream)/.test(t)) return 'molho';
  return 'generico';
}

const layer = (kind: BurgerLayerKind, label: string): BurgerLayer => ({
  kind,
  label,
  color: KIND_COLORS[kind],
});

/** Padrão da referência, para lanche sem ingredientes cadastrados. */
const DEFAULT_LAYERS: BurgerLayer[] = [
  layer('pao-topo', 'Pão brioche'),
  layer('alface', 'Alface'),
  layer('tomate', 'Tomate'),
  layer('queijo', 'Queijo'),
  layer('carne', 'Carne grelhada'),
  layer('pao-base', 'Base do pão'),
];

/**
 * Camadas de cima para baixo, a partir dos ingredientes do produto.
 * O pão cadastrado vira topo + base; "duplo" no nome/descrição rende
 * duas carnes. Ingrediente desconhecido vira camada genérica rotulada
 * (nada some da lista que o dono cadastrou).
 */
export function burgerLayers(
  product: Pick<Product, 'name' | 'description' | 'ingredients'>,
  removed: string[] = [],
  extraNames: string[] = [],
): BurgerLayer[] {
  const removedSet = new Set(removed.map(norm));
  const allIngredients = productIngredients(product);
  const ingredients = allIngredients.filter((ing) => !removedSet.has(norm(ing)));
  if (allIngredients.length === 0 && extraNames.length === 0) return DEFAULT_LAYERS;
  // Pão tirado pelo cliente: sem camada de pão (não volta o padrão).
  const breadRemoved = allIngredients.some(
    (ing) => removedSet.has(norm(ing)) && kindOf(ing) === 'pao',
  );

  const layers: BurgerLayer[] = [];
  let breadLabel: string | null = null;
  for (const ing of ingredients) {
    const kind = kindOf(ing);
    if (kind === 'pao') {
      if (!breadLabel) breadLabel = ing;
      continue;
    }
    layers.push(layer(kind, ing));
  }

  const isDouble = /(duplo|dupla|double|2\s*x|dois)/.test(
    norm(`${product.name} ${product.description ?? ''}`),
  );
  const meatIndex = layers.findIndex((l) => l.kind === 'carne');
  if (isDouble && meatIndex >= 0 && layers.filter((l) => l.kind === 'carne').length === 1) {
    layers.splice(meatIndex + 1, 0, layer('carne', layers[meatIndex].label));
  }

  // Extras escolhidos viram camada própria, rotulada com "+".
  for (const extra of extraNames) {
    const kind = kindOf(extra);
    layers.push(layer(kind === 'pao' ? 'generico' : kind, `+ ${extra}`));
  }

  layers.sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind]);
  const bread = breadLabel ?? 'Pão brioche';
  return [
    ...(breadRemoved ? [] : [layer('pao-topo', bread)]),
    ...layers.slice(0, 8),
    ...(breadRemoved
      ? []
      : [layer('pao-base', `Base do ${norm(bread).includes('pao') ? 'pão' : bread.toLowerCase()}`)]),
  ];
}
