-- =====================================================================
-- AEL 3D — schema do banco (Supabase / Postgres)
-- Rode este arquivo inteiro no SQL Editor do seu projeto Supabase.
-- Pode rodar de novo: ele usa "if not exists" / "or replace" onde dá.
--
-- Modelo de segurança (skill seguranca_de_apps):
--  * Row Level Security LIGADA em todas as tabelas. Sem política = sem acesso.
--  * Leitura pública só do catálogo/feed (lojas, produtos ativos, posts,
--    curtidas, comentários, perfis públicos).
--  * Escrita de loja/produto/post: só o dono autenticado (owner_id = auth.uid())
--    e somente na própria loja. Pessoa logada no Google NÃO entra em loja alheia.
--  * Cliente autenticado curte/comenta apenas como ele mesmo (user_id = auth.uid()).
--  * Pedido de mesa pode ser criado SEM login, mas só pela função create_order,
--    que calcula preço/total NO SERVIDOR a partir do catálogo (nunca aceita
--    valor vindo da tela). Ninguém lê pedido alheio: só o dono da loja e,
--    se logado, o próprio cliente.
--  * Fidelidade: carimbo NÃO é auto-concedido. Cliente só lê os próprios
--    carimbos; lançar carimbo e resgatar prêmio só pelas funções
--    give_loyalty_stamp / redeem_loyalty_prize, que conferem no servidor
--    se quem chama é o dono daquela loja. Sem política de escrita direta.
--  * Área do cliente: favoritos e pedidos só do próprio cliente
--    (user_id/customer_id = auth.uid()). Acompanhamento sem login só com o
--    token secreto do pedido (get_order_tracking), guardado no aparelho de
--    quem pediu — saber o número da mesa não revela pedido de ninguém.
--  * A chave service_role nunca vai para o navegador; o app usa só a anon key.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- Perfis públicos (nome/foto vindos do Google)
-- ---------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (char_length(display_name) <= 80),
  avatar_url text check (char_length(avatar_url) <= 500),
  created_at timestamptz not null default now()
);

-- Cria/atualiza o perfil quando a pessoa entra com o Google.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name, avatar_url)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name'),
    new.raw_user_meta_data ->> 'avatar_url'
  )
  on conflict (id) do update
    set display_name = excluded.display_name,
        avatar_url = excluded.avatar_url;
  -- Código curto da fidelidade (tabela/função definidas mais abaixo;
  -- o gatilho só roda em cadastro novo, depois do schema inteiro).
  insert into public.loyalty_codes (customer_id, code)
  values (new.id, public.generate_loyalty_code())
  on conflict (customer_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------
-- Lojas
-- ---------------------------------------------------------------------
create table if not exists public.stores (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$'),
  name text not null check (char_length(name) between 1 and 80),
  segment text not null default 'alimentacao'
    check (segment in ('alimentacao', 'loja', 'servicos')),
  whatsapp text check (whatsapp ~ '^[0-9]{10,15}$'),
  logo_url text check (char_length(logo_url) <= 500),
  accent_color text not null default '#d4a94e' check (accent_color ~ '^#[0-9a-fA-F]{6}$'),
  accepting_orders boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists stores_owner_idx on public.stores (owner_id);

-- Verdadeiro se o usuário logado é o dono da loja indicada.
-- security definer evita recursão de RLS nas políticas das outras tabelas.
create or replace function public.is_store_owner(p_store_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.stores s
    where s.id = p_store_id and s.owner_id = auth.uid()
  );
$$;

-- ---------------------------------------------------------------------
-- Produtos / serviços do catálogo
-- ---------------------------------------------------------------------
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 100),
  description text check (char_length(description) <= 400),
  category text not null default 'Destaques' check (char_length(category) <= 50),
  price_cents integer not null check (price_cents >= 0 and price_cents <= 10000000),
  image_url text check (char_length(image_url) <= 500),
  video_url text check (char_length(video_url) <= 500),
  model_url text check (char_length(model_url) <= 500), -- GLB do produto escaneado
  real_size_cm numeric(5,1) check (real_size_cm is null or real_size_cm between 1 and 200),
  ingredients text check (char_length(ingredients) <= 500), -- separados por vírgula
  extras text check (char_length(extras) <= 500), -- "Nome:centavos;Nome:centavos"
  active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists products_store_idx on public.products (store_id, sort_order);

-- Tamanho real (largura/diâmetro em cm) para escalar o 3D na mesa;
-- coluna nova em banco que já existia.
alter table public.products
  add column if not exists real_size_cm numeric(5,1)
    check (real_size_cm is null or real_size_cm between 1 and 200);

-- Ingredientes (separados por vírgula) exibidos em chips na tela do produto;
-- a RLS de products já cobre a coluna (leitura pública, escrita só do dono).
alter table public.products
  add column if not exists ingredients text
    check (char_length(ingredients) <= 500);

-- Extras que o cliente pode adicionar ("Bacon:600;Queijo extra:400";
-- sem preço = "Nome", cobrado na loja). RLS de products já cobre.
alter table public.products
  add column if not exists extras text
    check (char_length(extras) <= 500);

-- ---------------------------------------------------------------------
-- Feed de vídeos do dono
-- ---------------------------------------------------------------------
create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores (id) on delete cascade,
  product_id uuid references public.products (id) on delete set null,
  video_url text check (char_length(video_url) <= 500),
  image_url text check (char_length(image_url) <= 500),
  caption text check (char_length(caption) <= 300),
  created_at timestamptz not null default now(),
  check (video_url is not null or image_url is not null)
);

create index if not exists posts_store_idx on public.posts (store_id, created_at desc);

-- ---------------------------------------------------------------------
-- Curtidas e comentários (cliente logado, como ele mesmo)
-- ---------------------------------------------------------------------
create table if not exists public.likes (
  post_id uuid not null references public.posts (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create table if not exists public.comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 500),
  created_at timestamptz not null default now()
);

create index if not exists comments_post_idx on public.comments (post_id, created_at);

-- ---------------------------------------------------------------------
-- Pedidos (mesa / balcão). Criação só via create_order (preço no servidor).
-- ---------------------------------------------------------------------
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores (id) on delete cascade,
  customer_id uuid references auth.users (id) on delete set null,
  customer_name text check (char_length(customer_name) <= 80),
  table_number integer check (table_number between 1 and 999),
  status text not null default 'novo'
    check (status in ('novo', 'preparando', 'pronto', 'entregue', 'cancelado')),
  total_cents integer not null check (total_cents >= 0),
  created_at timestamptz not null default now()
);

create index if not exists orders_store_idx on public.orders (store_id, created_at desc);
create index if not exists orders_customer_idx on public.orders (customer_id, created_at desc);

-- Token secreto de acompanhamento: quem fez o pedido (mesmo sem login)
-- guarda este token no aparelho e consulta o status por ele. É aleatório
-- (uuid) e nunca aparece em listagem pública.
alter table public.orders
  add column if not exists tracking_token uuid not null default gen_random_uuid();
create unique index if not exists orders_tracking_token_idx
  on public.orders (tracking_token);

create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  product_id uuid references public.products (id) on delete set null,
  name_snapshot text not null,
  price_cents_snapshot integer not null check (price_cents_snapshot >= 0),
  quantity integer not null check (quantity between 1 and 50),
  customization text check (char_length(customization) <= 300) -- "sem picles, +bacon"
);

alter table public.order_items
  add column if not exists customization text
    check (char_length(customization) <= 300);

create index if not exists order_items_order_idx on public.order_items (order_id);

-- Cria o pedido calculando tudo a partir do catálogo salvo.
-- p_items: [{"product_id": "...", "quantity": 2,
--            "customization": {"removed": ["Picles"], "extras": ["Bacon"]}}]
-- Personalização é validada contra ingredientes/extras cadastrados e o
-- preço dos extras vem do cadastro — o cliente não inventa preço.
-- Funciona sem login (cliente da mesa) e logado (grava customer_id).
-- Devolve {"order_id": ..., "tracking_token": ...} para acompanhamento.
drop function if exists public.create_order(text, integer, text, jsonb);
create function public.create_order(
  p_store_slug text,
  p_table_number integer,
  p_customer_name text,
  p_items jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_store public.stores%rowtype;
  v_order_id uuid;
  v_tracking_token uuid;
  v_total integer := 0;
  v_item jsonb;
  v_product public.products%rowtype;
  v_qty integer;
  v_count integer := 0;
  v_custom jsonb;
  v_removed text[];
  v_extras text[];
  v_note text;
  v_unit_price integer;
  v_extra_name text;
  v_extra_part text;
  v_extra_price integer;
  v_found_extra boolean;
begin
  select * into v_store from public.stores where slug = p_store_slug;
  if not found then
    raise exception 'Loja não encontrada.';
  end if;
  if not v_store.accepting_orders then
    raise exception 'Esta loja não está aceitando pedidos agora.';
  end if;
  if p_table_number is not null and (p_table_number < 1 or p_table_number > 999) then
    raise exception 'Número de mesa inválido.';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 50 then
    raise exception 'Pedido sem itens ou com itens demais.';
  end if;

  insert into public.orders (store_id, customer_id, customer_name, table_number, total_cents)
  values (v_store.id, auth.uid(), nullif(left(coalesce(p_customer_name, ''), 80), ''),
          p_table_number, 0)
  returning id into v_order_id;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := coalesce((v_item ->> 'quantity')::integer, 1);
    if v_qty < 1 or v_qty > 50 then
      raise exception 'Quantidade inválida.';
    end if;
    select * into v_product from public.products
     where id = (v_item ->> 'product_id')::uuid
       and store_id = v_store.id and active = true;
    if not found then
      raise exception 'Produto inválido para esta loja.';
    end if;

    -- Personalização: tirar ingrediente / adicionar extra.
    v_custom := v_item -> 'customization';
    v_removed := '{}';
    v_extras := '{}';
    v_note := null;
    v_unit_price := v_product.price_cents;
    if v_custom is not null and jsonb_typeof(v_custom) = 'object' then
      if jsonb_typeof(v_custom -> 'removed') = 'array' then
        select coalesce(array_agg(left(x, 60)), '{}') into v_removed
          from jsonb_array_elements_text(v_custom -> 'removed') as x;
      end if;
      if jsonb_typeof(v_custom -> 'extras') = 'array' then
        select coalesce(array_agg(left(x, 60)), '{}') into v_extras
          from jsonb_array_elements_text(v_custom -> 'extras') as x;
      end if;
      if coalesce(array_length(v_removed, 1), 0) > 12
         or coalesce(array_length(v_extras, 1), 0) > 12 then
        raise exception 'Personalização com itens demais.';
      end if;
      -- Ingrediente tirado precisa existir no cadastro do produto.
      foreach v_extra_name in array v_removed loop
        if not exists (
          select 1 from unnest(string_to_array(coalesce(v_product.ingredients, ''), ',')) as ing
           where lower(trim(ing)) = lower(trim(v_extra_name))
        ) then
          raise exception 'Ingrediente inválido para este produto.';
        end if;
      end loop;
      -- Extra precisa estar cadastrado; preço vem do cadastro.
      foreach v_extra_name in array v_extras loop
        v_found_extra := false;
        foreach v_extra_part in array string_to_array(coalesce(v_product.extras, ''), ';') loop
          if lower(trim(split_part(v_extra_part, ':', 1))) = lower(trim(v_extra_name)) then
            v_found_extra := true;
            v_extra_price := nullif(trim(split_part(v_extra_part, ':', 2)), '')::integer;
            v_unit_price := v_unit_price + coalesce(v_extra_price, 0);
          end if;
        end loop;
        if not v_found_extra then
          raise exception 'Extra inválido para este produto.';
        end if;
      end loop;
      select nullif(string_agg(part, ', ' order by ord), '') into v_note from (
        select 'sem ' || lower(trim(x)) as part, 1 as ord from unnest(v_removed) as x
        union all
        select '+' || lower(trim(x)), 2 from unnest(v_extras) as x
      ) parts;
    end if;

    insert into public.order_items (order_id, product_id, name_snapshot, price_cents_snapshot, quantity, customization)
    values (v_order_id, v_product.id, v_product.name, v_unit_price, v_qty, left(v_note, 300));
    v_total := v_total + v_unit_price * v_qty;
    v_count := v_count + 1;
  end loop;

  if v_count = 0 then
    raise exception 'Pedido sem itens.';
  end if;

  update public.orders set total_cents = v_total where id = v_order_id
    returning tracking_token into v_tracking_token;
  return jsonb_build_object(
    'order_id', v_order_id,
    'tracking_token', v_tracking_token
  );
end;
$$;

revoke all on function public.create_order(text, integer, text, jsonb) from public;
grant execute on function public.create_order(text, integer, text, jsonb) to anon, authenticated;

-- Acompanhamento do pedido pelo token secreto de quem pediu.
-- Sem o token exato, não devolve nada (nem confirma que o pedido existe).
create or replace function public.get_order_tracking(
  p_order_id uuid,
  p_tracking_token uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
  v_store_name text;
begin
  if p_order_id is null or p_tracking_token is null then
    return null;
  end if;
  select * into v_order from public.orders o
   where o.id = p_order_id and o.tracking_token = p_tracking_token;
  if not found then
    return null;
  end if;
  select s.name into v_store_name from public.stores s where s.id = v_order.store_id;
  return jsonb_build_object(
    'order_id', v_order.id,
    'status', v_order.status,
    'table_number', v_order.table_number,
    'total_cents', v_order.total_cents,
    'created_at', v_order.created_at,
    'store_name', v_store_name,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'name', oi.name_snapshot,
        'quantity', oi.quantity,
        'price_cents', oi.price_cents_snapshot,
        'customization', oi.customization
      ) order by oi.id)
      from public.order_items oi where oi.order_id = v_order.id
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.get_order_tracking(uuid, uuid) from public;
grant execute on function public.get_order_tracking(uuid, uuid) to anon, authenticated;

-- ---------------------------------------------------------------------
-- Favoritos do cliente (área do cliente). Só o próprio vê/mexe.
-- ---------------------------------------------------------------------
create table if not exists public.favorites (
  user_id uuid not null references auth.users (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, product_id)
);

create index if not exists favorites_user_idx
  on public.favorites (user_id, created_at desc);

-- ---------------------------------------------------------------------
-- Escaneamento 3D do produto real (fotos -> modelo). Só o dono vê.
-- ---------------------------------------------------------------------
create table if not exists public.product_scans (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores (id) on delete cascade,
  product_id uuid references public.products (id) on delete set null,
  status text not null default 'aguardando_fotos'
    check (status in ('aguardando_fotos', 'processando', 'pronto', 'erro')),
  photo_urls text[] not null default '{}',
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Fidelidade: cliente volta, junta carimbos e ganha prêmio.
-- Configuração por loja (prêmio e meta editáveis pelo dono no painel).
-- ---------------------------------------------------------------------
alter table public.stores
  add column if not exists loyalty_enabled boolean not null default true;
alter table public.stores
  add column if not exists loyalty_stamps_goal integer not null default 10
    check (loyalty_stamps_goal between 2 and 50);
alter table public.stores
  add column if not exists loyalty_prize text not null default '1 item grátis da casa'
    check (char_length(loyalty_prize) between 1 and 120);

-- Código curto que o cliente mostra no caixa (ex.: K7M2QX4P).
-- É só um identificador para o dono achar o cliente: conhecer o código
-- não dá carimbo nem prêmio — quem lança é sempre o dono autenticado.
create table if not exists public.loyalty_codes (
  customer_id uuid primary key references auth.users (id) on delete cascade,
  code text not null unique check (code ~ '^[A-Z0-9]{8}$'),
  created_at timestamptz not null default now()
);

-- Resgates de prêmio (histórico; quem marcou foi o dono).
create table if not exists public.loyalty_redemptions (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores (id) on delete cascade,
  customer_id uuid not null references auth.users (id) on delete cascade,
  prize_text text not null check (char_length(prize_text) between 1 and 120),
  stamps_used integer not null check (stamps_used between 2 and 50),
  redeemed_by uuid not null references auth.users (id),
  created_at timestamptz not null default now()
);

create index if not exists loyalty_redemptions_store_idx
  on public.loyalty_redemptions (store_id, created_at desc);

-- Carimbos. redeemed_at/redemption_id preenchidos quando viram prêmio.
create table if not exists public.loyalty_stamps (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores (id) on delete cascade,
  customer_id uuid not null references auth.users (id) on delete cascade,
  created_by uuid not null references auth.users (id),
  redemption_id uuid references public.loyalty_redemptions (id) on delete set null,
  redeemed_at timestamptz,
  created_at timestamptz not null default now(),
  check ((redeemed_at is null) = (redemption_id is null))
);

create index if not exists loyalty_stamps_store_customer_idx
  on public.loyalty_stamps (store_id, customer_id, redeemed_at, created_at);

-- Gera código de 8 caracteres sem letras/números confusos (sem I, L, O, 0, 1).
create or replace function public.generate_loyalty_code()
returns text
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_code text;
  i integer;
begin
  loop
    v_code := '';
    for i in 1..8 loop
      v_code := v_code || substr(
        v_alphabet,
        1 + (get_byte(gen_random_bytes(1), 0) % length(v_alphabet)),
        1
      );
    end loop;
    exit when not exists (select 1 from public.loyalty_codes lc where lc.code = v_code);
  end loop;
  return v_code;
end;
$$;

revoke all on function public.generate_loyalty_code() from public, anon, authenticated;

-- Devolve (criando se faltar) o código do cliente logado.
-- Cobre contas criadas antes da fidelidade existir.
create or replace function public.ensure_loyalty_code()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text;
  v_try integer := 0;
begin
  if auth.uid() is null then
    raise exception 'Entre na sua conta para ver seu código de fidelidade.';
  end if;
  select lc.code into v_code from public.loyalty_codes lc where lc.customer_id = auth.uid();
  if v_code is not null then
    return v_code;
  end if;
  while v_try < 5 loop
    v_try := v_try + 1;
    begin
      insert into public.loyalty_codes (customer_id, code)
      values (auth.uid(), public.generate_loyalty_code())
      on conflict (customer_id) do nothing
      returning code into v_code;
      if v_code is null then
        select lc.code into v_code from public.loyalty_codes lc where lc.customer_id = auth.uid();
      end if;
      return v_code;
    exception when unique_violation then
      -- código sorteado colidiu com outro cliente: tenta de novo
    end;
  end loop;
  raise exception 'Não consegui gerar seu código agora. Tente de novo.';
end;
$$;

revoke all on function public.ensure_loyalty_code() from public, anon;
grant execute on function public.ensure_loyalty_code() to authenticated;

-- Dono procura o cliente pelo código mostrado no caixa (conferir antes
-- de carimbar). Só o dono da loja indicada pode chamar.
create or replace function public.find_loyalty_customer(p_store_id uuid, p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_store public.stores%rowtype;
  v_customer_id uuid;
  v_name text;
  v_available bigint;
begin
  if not public.is_store_owner(p_store_id) then
    raise exception 'Só o dono desta loja pode consultar a fidelidade dela.';
  end if;
  select * into v_store from public.stores s where s.id = p_store_id;
  select lc.customer_id, p.display_name into v_customer_id, v_name
    from public.loyalty_codes lc
    left join public.profiles p on p.id = lc.customer_id
   where lc.code = upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  if v_customer_id is null then
    raise exception 'Código não encontrado. Confira os 8 caracteres que o cliente mostrou.';
  end if;
  select count(*) into v_available from public.loyalty_stamps ls
   where ls.store_id = p_store_id and ls.customer_id = v_customer_id
     and ls.redeemed_at is null;
  return jsonb_build_object(
    'customer_id', v_customer_id,
    'display_name', v_name,
    'stamps_available', v_available,
    'stamps_goal', v_store.loyalty_stamps_goal,
    'prize_text', v_store.loyalty_prize,
    'loyalty_enabled', v_store.loyalty_enabled
  );
end;
$$;

revoke all on function public.find_loyalty_customer(uuid, text) from public, anon;
grant execute on function public.find_loyalty_customer(uuid, text) to authenticated;

-- Dono lança 1 carimbo: pelo código que o cliente mostrou no caixa
-- (p_code) ou direto da lista de clientes do painel (p_customer_id).
-- Cliente NUNCA se auto-carimba: sem ser dono da loja, a função recusa.
create or replace function public.give_loyalty_stamp(
  p_store_id uuid,
  p_code text default null,
  p_customer_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_store public.stores%rowtype;
  v_customer_id uuid;
  v_name text;
  v_available bigint;
begin
  if not public.is_store_owner(p_store_id) then
    raise exception 'Só o dono desta loja pode dar carimbo nela.';
  end if;
  select * into v_store from public.stores s where s.id = p_store_id;
  if not v_store.loyalty_enabled then
    raise exception 'A fidelidade desta loja está desligada. Ligue na aba Fidelidade do painel.';
  end if;
  if (p_code is null) = (p_customer_id is null) then
    raise exception 'Informe o código do cliente ou escolha o cliente na lista.';
  end if;
  select lc.customer_id, p.display_name into v_customer_id, v_name
    from public.loyalty_codes lc
    left join public.profiles p on p.id = lc.customer_id
   where (p_customer_id is not null and lc.customer_id = p_customer_id)
      or (p_code is not null
          and lc.code = upper(regexp_replace(p_code, '[^A-Za-z0-9]', '', 'g')));
  if v_customer_id is null then
    raise exception 'Cliente não encontrado. Confira os 8 caracteres que ele mostrou.';
  end if;
  if v_customer_id = auth.uid() then
    raise exception 'O dono não pode dar carimbo para si mesmo.';
  end if;
  -- Trava contra toque duplo / lançamento repetido sem querer.
  if exists (
    select 1 from public.loyalty_stamps ls
     where ls.store_id = p_store_id and ls.customer_id = v_customer_id
       and ls.created_at > now() - interval '10 seconds'
  ) then
    raise exception 'Um carimbo acabou de ser lançado para este cliente. Aguarde alguns segundos se for outro mesmo.';
  end if;
  insert into public.loyalty_stamps (store_id, customer_id, created_by)
  values (p_store_id, v_customer_id, auth.uid());
  select count(*) into v_available from public.loyalty_stamps ls
   where ls.store_id = p_store_id and ls.customer_id = v_customer_id
     and ls.redeemed_at is null;
  return jsonb_build_object(
    'customer_id', v_customer_id,
    'display_name', v_name,
    'stamps_available', v_available,
    'stamps_goal', v_store.loyalty_stamps_goal,
    'prize_text', v_store.loyalty_prize
  );
end;
$$;

revoke all on function public.give_loyalty_stamp(uuid, text, uuid) from public, anon;
grant execute on function public.give_loyalty_stamp(uuid, text, uuid) to authenticated;

-- Dono marca o prêmio como resgatado: consome os carimbos mais antigos
-- (meta da loja) e guarda o histórico. Sobras continuam valendo.
create or replace function public.redeem_loyalty_prize(p_store_id uuid, p_customer_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_store public.stores%rowtype;
  v_stamp_ids uuid[];
  v_redemption_id uuid;
  v_available bigint;
begin
  if not public.is_store_owner(p_store_id) then
    raise exception 'Só o dono desta loja pode resgatar prêmio nela.';
  end if;
  select * into v_store from public.stores s where s.id = p_store_id;
  select array_agg(t.id) into v_stamp_ids from (
    select ls.id from public.loyalty_stamps ls
     where ls.store_id = p_store_id and ls.customer_id = p_customer_id
       and ls.redeemed_at is null
     order by ls.created_at
     limit v_store.loyalty_stamps_goal
     for update
  ) t;
  if v_stamp_ids is null or array_length(v_stamp_ids, 1) < v_store.loyalty_stamps_goal then
    raise exception 'Este cliente ainda não completou os % carimbos do prêmio.',
      v_store.loyalty_stamps_goal;
  end if;
  insert into public.loyalty_redemptions
    (store_id, customer_id, prize_text, stamps_used, redeemed_by)
  values (p_store_id, p_customer_id, v_store.loyalty_prize,
          v_store.loyalty_stamps_goal, auth.uid())
  returning id into v_redemption_id;
  update public.loyalty_stamps
     set redeemed_at = now(), redemption_id = v_redemption_id
   where id = any (v_stamp_ids);
  select count(*) into v_available from public.loyalty_stamps ls
   where ls.store_id = p_store_id and ls.customer_id = p_customer_id
     and ls.redeemed_at is null;
  return jsonb_build_object(
    'redemption_id', v_redemption_id,
    'prize_text', v_store.loyalty_prize,
    'stamps_used', v_store.loyalty_stamps_goal,
    'stamps_available', v_available
  );
end;
$$;

revoke all on function public.redeem_loyalty_prize(uuid, uuid) from public, anon;
grant execute on function public.redeem_loyalty_prize(uuid, uuid) to authenticated;

-- =====================================================================
-- Row Level Security
-- =====================================================================
alter table public.profiles enable row level security;
alter table public.stores enable row level security;
alter table public.products enable row level security;
alter table public.posts enable row level security;
alter table public.likes enable row level security;
alter table public.comments enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.product_scans enable row level security;
alter table public.loyalty_codes enable row level security;
alter table public.loyalty_stamps enable row level security;
alter table public.loyalty_redemptions enable row level security;
alter table public.favorites enable row level security;

-- Perfis: leitura pública (nome/foto no comentário); escrita só do próprio.
drop policy if exists "profiles_select" on public.profiles;
create policy "profiles_select" on public.profiles for select using (true);
drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own" on public.profiles for insert
  with check (id = auth.uid());
drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles for update
  using (id = auth.uid()) with check (id = auth.uid());

-- Lojas: leitura pública; criar/editar/apagar só o dono, na própria loja.
drop policy if exists "stores_select" on public.stores;
create policy "stores_select" on public.stores for select using (true);
drop policy if exists "stores_insert_own" on public.stores;
create policy "stores_insert_own" on public.stores for insert
  with check (owner_id = auth.uid());
drop policy if exists "stores_update_own" on public.stores;
create policy "stores_update_own" on public.stores for update
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
drop policy if exists "stores_delete_own" on public.stores;
create policy "stores_delete_own" on public.stores for delete
  using (owner_id = auth.uid());

-- Produtos: público vê os ativos; dono vê e mexe em todos os da loja dele.
drop policy if exists "products_select" on public.products;
create policy "products_select" on public.products for select
  using (active = true or public.is_store_owner(store_id));
drop policy if exists "products_write_owner" on public.products;
create policy "products_write_owner" on public.products for all
  using (public.is_store_owner(store_id))
  with check (public.is_store_owner(store_id));

-- Posts do feed: leitura pública; escrita só do dono da loja.
drop policy if exists "posts_select" on public.posts;
create policy "posts_select" on public.posts for select using (true);
drop policy if exists "posts_write_owner" on public.posts;
create policy "posts_write_owner" on public.posts for all
  using (public.is_store_owner(store_id))
  with check (public.is_store_owner(store_id));

-- Curtidas: leitura pública (contador); curtir/descurtir só como si mesmo.
drop policy if exists "likes_select" on public.likes;
create policy "likes_select" on public.likes for select using (true);
drop policy if exists "likes_insert_own" on public.likes;
create policy "likes_insert_own" on public.likes for insert
  with check (user_id = auth.uid());
drop policy if exists "likes_delete_own" on public.likes;
create policy "likes_delete_own" on public.likes for delete
  using (user_id = auth.uid());

-- Comentários: leitura pública; comentar como si mesmo;
-- apagar: o autor ou o dono da loja do post (moderação).
drop policy if exists "comments_select" on public.comments;
create policy "comments_select" on public.comments for select using (true);
drop policy if exists "comments_insert_own" on public.comments;
create policy "comments_insert_own" on public.comments for insert
  with check (user_id = auth.uid());
drop policy if exists "comments_delete_author_or_owner" on public.comments;
create policy "comments_delete_author_or_owner" on public.comments for delete
  using (
    user_id = auth.uid()
    or exists (
      select 1 from public.posts p
      where p.id = comments.post_id and public.is_store_owner(p.store_id)
    )
  );

-- Pedidos: SEM política de insert direto (só pela função create_order).
-- Leitura: dono da loja ou o cliente logado dono do pedido.
-- Atualizar status: só o dono da loja.
drop policy if exists "orders_select_owner_or_customer" on public.orders;
create policy "orders_select_owner_or_customer" on public.orders for select
  using (public.is_store_owner(store_id) or customer_id = auth.uid());
drop policy if exists "orders_update_owner" on public.orders;
create policy "orders_update_owner" on public.orders for update
  using (public.is_store_owner(store_id))
  with check (public.is_store_owner(store_id));

-- Itens do pedido: leitura junto com o pedido; sem escrita direta.
drop policy if exists "order_items_select" on public.order_items;
create policy "order_items_select" on public.order_items for select
  using (exists (
    select 1 from public.orders o
    where o.id = order_items.order_id
      and (public.is_store_owner(o.store_id) or o.customer_id = auth.uid())
  ));

-- Escaneamentos: só o dono da loja, em tudo.
drop policy if exists "scans_owner_all" on public.product_scans;
create policy "scans_owner_all" on public.product_scans for all
  using (public.is_store_owner(store_id))
  with check (public.is_store_owner(store_id));

-- Fidelidade: código só o próprio cliente lê (o dono acha o cliente pela
-- função find_loyalty_customer, sem listar códigos de todo mundo).
-- Carimbos/resgates: leitura do próprio cliente ou do dono da loja.
-- SEM política de insert/update/delete: escrita só pelas funções
-- give_loyalty_stamp / redeem_loyalty_prize (dono conferido no servidor).
drop policy if exists "loyalty_codes_select_own" on public.loyalty_codes;
create policy "loyalty_codes_select_own" on public.loyalty_codes for select
  using (customer_id = auth.uid());

drop policy if exists "loyalty_stamps_select" on public.loyalty_stamps;
create policy "loyalty_stamps_select" on public.loyalty_stamps for select
  using (customer_id = auth.uid() or public.is_store_owner(store_id));

drop policy if exists "loyalty_redemptions_select" on public.loyalty_redemptions;
create policy "loyalty_redemptions_select" on public.loyalty_redemptions for select
  using (customer_id = auth.uid() or public.is_store_owner(store_id));

-- Favoritos: leitura/escrita só do próprio cliente. Ao favoritar, o
-- produto precisa estar ativo (não dá para sondar produto oculto/alheio).
drop policy if exists "favorites_select_own" on public.favorites;
create policy "favorites_select_own" on public.favorites for select
  using (user_id = auth.uid());
drop policy if exists "favorites_insert_own" on public.favorites;
create policy "favorites_insert_own" on public.favorites for insert
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.products p
      where p.id = favorites.product_id and p.active = true
    )
  );
drop policy if exists "favorites_delete_own" on public.favorites;
create policy "favorites_delete_own" on public.favorites for delete
  using (user_id = auth.uid());

-- Visualizações da loja: evento REAL registrado quando alguém abre a loja.
-- O dono abrindo a própria loja NÃO conta (conferido no servidor).
-- Sem política de insert direto: só pela função record_store_view.
create table if not exists public.store_views (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores (id) on delete cascade,
  viewer_id uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists store_views_store_idx
  on public.store_views (store_id, created_at desc);
alter table public.store_views enable row level security;
drop policy if exists "store_views_select_owner" on public.store_views;
create policy "store_views_select_owner" on public.store_views for select
  using (public.is_store_owner(store_id));

create or replace function public.record_store_view(p_store_slug text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_store public.stores%rowtype;
begin
  select * into v_store from public.stores where slug = p_store_slug;
  if not found then return; end if;
  -- Dono não conta como cliente na própria loja.
  if auth.uid() is not null and auth.uid() = v_store.owner_id then return; end if;
  -- Cliente logado: no máximo 1 visualização a cada 30 minutos por loja.
  if auth.uid() is not null and exists (
    select 1 from public.store_views sv
    where sv.store_id = v_store.id and sv.viewer_id = auth.uid()
      and sv.created_at > now() - interval '30 minutes'
  ) then return; end if;
  insert into public.store_views (store_id, viewer_id)
  values (v_store.id, auth.uid());
end;
$$;
revoke all on function public.record_store_view(text) from public;
grant execute on function public.record_store_view(text) to anon, authenticated;

-- Realtime do status do pedido (área do cliente). A RLS continua valendo:
-- cada cliente só recebe eventos dos próprios pedidos. Idempotente.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public' and tablename = 'orders'
  ) then
    alter publication supabase_realtime add table public.orders;
  end if;
exception when undefined_object then
  -- Projeto sem a publicação do Realtime: o botão Atualizar cobre.
  null;
end;
$$;

-- =====================================================================
-- Storage: bucket público "media" (vídeos/fotos/logo/modelos GLB)
-- Leitura pública; upload/edição só do dono, dentro da pasta da loja dele:
-- caminho do arquivo = <store_id>/<arquivo>
-- =====================================================================
insert into storage.buckets (id, name, public)
values ('media', 'media', true)
on conflict (id) do nothing;

drop policy if exists "media_public_read" on storage.objects;
create policy "media_public_read" on storage.objects for select
  using (bucket_id = 'media');

drop policy if exists "media_owner_write" on storage.objects;
create policy "media_owner_write" on storage.objects for insert
  with check (
    bucket_id = 'media'
    and public.is_store_owner(((storage.foldername(name))[1])::uuid)
  );

drop policy if exists "media_owner_update" on storage.objects;
create policy "media_owner_update" on storage.objects for update
  using (
    bucket_id = 'media'
    and public.is_store_owner(((storage.foldername(name))[1])::uuid)
  );

drop policy if exists "media_owner_delete" on storage.objects;
create policy "media_owner_delete" on storage.objects for delete
  using (
    bucket_id = 'media'
    and public.is_store_owner(((storage.foldername(name))[1])::uuid)
  );
