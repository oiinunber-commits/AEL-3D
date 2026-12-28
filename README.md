# AEL 3D — aplicativo standalone

App completo do AEL 3D, fora de qualquer plataforma fechada, para publicar
**nas suas contas**: código no seu GitHub, banco e login Google no seu
Supabase, site na sua Vercel.

O que o app faz:

- Abre **direto no app** (sem site institucional na frente), pelo link ou QR Code da mesa.
- **Feed de vídeos** estilo TikTok, postado pelo dono com vídeo real do produto.
- **Cardápio/catálogo/serviços** por segmento (alimentação, loja, serviços).
- **Produto em 3D na mesa**: câmera traseira em tela cheia, produto pousado,
  arrastar gira 360°, Menor/Maior, acompanhamentos (Coca, suco, batata, sobremesa).
- **Pedido para a mesa** (identificado pelo número da mesa do QR) e **pedido pelo WhatsApp**.
- **Login com Google de verdade** (Supabase Auth): dono entra no painel da loja dele;
  cliente entra para curtir, comentar e se identificar. Navegar e pedir sem login continua possível.
- **QR Code dentro do app**: QR da loja e QR de cada mesa, plaquinha pronta para baixar/imprimir.
- Visual premium escuro/dourado, ícones SVG finos, mobile-first, leve para Android modesto.

> **Regra de ouro:** nunca compartilhe senha, código de verificação ou a chave
> `service_role` do Supabase com ninguém — nem comigo. Quem tiver isso controla
> o seu negócio. Ative a verificação em duas etapas (2FA) no Google, GitHub,
> Supabase e Vercel.

---

## Visão geral do caminho

1. Criar o projeto no **Supabase** (banco + login) — grátis para começar.
2. Ativar o **login Google** (Google Cloud + Supabase).
3. Rodar o `supabase/schema.sql` (tabelas + segurança).
4. Subir o código para o **seu GitHub** (repositório privado `ael-3d`).
5. Importar na **Vercel** e preencher as variáveis.
6. Ajustar os endereços de retorno do login e testar tudo.

Sem os passos 1–5, o app abre em **modo demonstração** (loja fictícia,
avisando na tela). O login **não é simulado**: sem configuração, a tela
explica o que falta em vez de fingir que logou.

---

## 1. Criar o projeto no Supabase

1. Entre em https://supabase.com e crie a conta (pode entrar com o Google).
2. Clique em **New project**. Nome: `ael-3d`. Crie uma senha forte para o banco
   e guarde no seu cofre de senhas (você quase nunca vai usar essa senha).
3. Região: escolha a mais perto do Brasil (ex.: `South America (São Paulo)`), se aparecer.
4. Aguarde o projeto ficar pronto (alguns minutos).
5. Vá em **Project Settings → API** e anote:
   - **Project URL** (ex.: `https://abcdefgh.supabase.co`)
   - **anon / public key** (chave pública; quem protege os dados é a segurança do banco)
   - **Nunca** copie a `service_role` para o app ou para conversa alguma.

## 2. Ativar o login com Google

São duas metades que precisam se conhecer: o Google e o Supabase.

### 2a. No Google Cloud

1. Entre em https://console.cloud.google.com com a sua conta Google.
2. Crie um projeto chamado `AEL 3D`.
3. Menu **APIs e serviços → Tela de consentimento OAuth**:
   - Tipo: **Externo**. Nome do app: `AEL 3D`. E-mail de suporte: o seu.
   - Salve (não precisa preencher tudo; para publicar para qualquer pessoa,
     depois você clica em "Publicar app" nessa mesma tela).
4. Menu **APIs e serviços → Credenciais → Criar credenciais → ID do cliente OAuth**:
   - Tipo de aplicativo: **Aplicativo da Web**. Nome: `AEL 3D`.
   - **Origens JavaScript autorizadas**: adicione
     - `http://localhost:5173` (teste no computador)
     - o endereço final do app, quando existir (ex.: `https://ael-3d.vercel.app`)
   - **URIs de redirecionamento autorizados**: adicione o endereço de retorno do Supabase:
     - `https://SEU-PROJETO.supabase.co/auth/v1/callback`
     (troque `SEU-PROJETO` pelo código do seu Project URL do passo 1)
5. Clique em criar e guarde o **Client ID** e o **Client Secret** (segredo: não compartilhe).

### 2b. No Supabase

1. No projeto, vá em **Authentication → Providers → Google**.
2. Ative (**Enable**) e cole o **Client ID** e o **Client Secret** do passo 2a.
3. Salve.
4. Vá em **Authentication → URL Configuration**:
   - **Site URL**: o endereço final do app (ex.: `https://ael-3d.vercel.app`).
     Enquanto testa local, pode ser `http://localhost:5173`.
   - **Redirect URLs**: adicione as duas linhas:
     - `http://localhost:5173/**`
     - `https://SEU-APP.vercel.app/**` (e depois o seu domínio, se comprar um)

## 3. Criar as tabelas e a segurança

1. No Supabase, abra **SQL Editor → New query**.
2. Abra o arquivo [`supabase/schema.sql`](supabase/schema.sql) deste projeto,
   copie **inteiro**, cole no editor e clique em **Run**.
3. Deve terminar sem erro. Ele cria: perfis, lojas, produtos, posts do feed,
   curtidas, comentários, pedidos, itens, escaneamentos 3D, o bucket de
   arquivos `media` e **todas as regras de segurança (Row Level Security)**:
   - catálogo/feed são leitura pública;
   - só o dono autenticado escreve na própria loja — pessoa aleatória logada
     no Google **não** entra no painel de loja alheia;
   - cliente curte/comenta só como ele mesmo;
   - pedido de mesa pode ser feito sem login, mas o **preço é calculado no
     servidor** a partir do catálogo, e ninguém lê pedido alheio.

## 4. Subir o código para o seu GitHub

Seu usuário: **oiinunber-commits**.

1. Entre em https://github.com e crie um repositório **privado** chamado `ael-3d`
   (sem README, sem .gitignore — já existem aqui).
2. Na pasta deste projeto, no computador:

```bash
git remote add origin https://github.com/oiinunber-commits/ael-3d.git
git branch -M main
git push -u origin main
```

O GitHub vai pedir login no navegador — faça você mesmo, sem passar senha para ninguém.

## 5. Publicar na Vercel

1. Entre em https://vercel.com (pode entrar com o GitHub).
2. **Add New → Project** e importe o repositório `ael-3d`.
3. Framework: a Vercel detecta **Vite** sozinha. Não mude build/output.
4. Em **Environment Variables**, adicione:
   - `VITE_SUPABASE_URL` = Project URL do passo 1
   - `VITE_SUPABASE_ANON_KEY` = chave anon/public do passo 1
   - `VITE_PUBLIC_URL` = endereço final do app, sem barra no final
     (ex.: `https://ael-3d.vercel.app`; é o endereço que vai dentro dos QR Codes)
5. Clique em **Deploy**. No fim, a Vercel mostra o endereço do app.
6. Volte e confira os endereços de retorno com o endereço real:
   - Google Cloud (passo 2a): origem JavaScript com o endereço da Vercel.
   - Supabase (passo 2b): Site URL e Redirect URLs com o endereço da Vercel.
   - Se o endereço final for diferente do que você colocou em `VITE_PUBLIC_URL`,
     corrija a variável na Vercel e faça **Redeploy** antes de imprimir QR Code.

> Domínio próprio (ex.: `ael3d.com.br`) é opcional e pago. Quando comprar,
> adicione em Vercel → Settings → Domains, atualize `VITE_PUBLIC_URL`,
> Google Cloud e Supabase com o novo endereço, e gere os QR Codes de novo.

## 6. Testar de verdade (antes de mostrar para dono de comércio)

1. Abra o endereço do app no seu celular. Deve abrir direto na loja/demonstração,
   **sem** o aviso de modo demonstração depois de configurado.
2. **Login do dono:** toque em "Sou o dono" → "Continuar com Google" → crie sua loja
   (nome, link, segmento, WhatsApp).
3. No painel: adicione produtos com foto e preço; poste um vídeo real no feed.
4. **QR Code:** aba QR Code → Mesa 4 → "Testar este QR". Deve abrir a loja com o
   selo **Mesa 4**. Faça um pedido para a mesa e confira no painel:
   "Mesa 4 · novo", com itens e total certos.
5. **Login do cliente:** em outro navegador/conta, entre com o Google, curta e
   comente no feed. Confirme que essa conta **não** abre o painel da sua loja.
6. **Câmera/3D:** aba 3D → "Abrir câmera e colocar na mesa" → Permitir.
   O produto deve pousar na mesa, girar com o dedo e aceitar acompanhamentos.
7. Só depois disso imprima plaquinhas e mostre para comerciantes.

## Rodar no computador (opcional, para testar antes)

```bash
cp .env.example .env   # preencha com URL e chave anon do seu Supabase
npm install
npm run dev            # http://localhost:5173
```

Sem preencher o `.env`, ele roda em modo demonstração local.

## Modelo 3D do produto

- Cada produto tem o campo **Modelo 3D (.glb)** no painel: envie o arquivo
  escaneado do produto real (30–40 fotos em volta dele → fotogrametria → `.glb`)
  ou cole um link `.glb`. Sem modelo, a tela 3D mostra a foto do produto.
- A demonstração usa o modelo "Classic Cheeseburger" da Mint, licença **CC0**
  (uso comercial permitido): https://mint.gg/free-3d-models/classic-cheeseburger
  O crédito aparece na tela 3D da demonstração. Troque pelo modelo real de cada loja.
- Acompanhamentos (Coca/suco/batata/sobremesa) são desenhos 3D simples gerados
  no código, em escala coerente com o produto, para montar a cena na mesa.

## Segurança — o que já está protegido e o que depende de você

Já no código/banco:

- RLS em todas as tabelas; painel só do dono da loja; cliente só age como ele mesmo.
- Preço e total do pedido calculados no servidor; tela do cliente não manda valor.
- Upload só do dono, na pasta da loja dele, com tipo/tamanho validados no app.
- Nenhum segredo no código; `.env` fora do Git; chave `service_role` nunca no navegador.
- Câmera só é pedida no toque, com erro claro e saída — nunca tela travada.

Depende de você:

- 2FA nas contas Google/GitHub/Supabase/Vercel e senhas diferentes em cada uma.
- Nunca compartilhar senha, código ou `service_role`.
- Backup: o Supabase faz backup do banco nos planos pagos; no gratuito, exporte
  de vez em quando (Database → Backups / ou copie os dados importantes).
- Moderação: comentários podem ser apagados pelo dono da loja (regra já no banco);
  pausar pedidos é o interruptor "Aceitando pedidos" na aba Loja do painel.

Nenhum app é "100% seguro": revise as regras quando adicionar pagamento,
novos papéis ou novas telas. Pagamento (Pix/cartão) **não** está neste app —
pedido é para a mesa ou WhatsApp, sem guardar cartão de ninguém.

## Estrutura

```
src/
  App.tsx                  app do cliente (feed, catálogo, 3D, pedido) + login
  components/
    Feed.tsx               feed de vídeos, curtidas, comentários
    SceneCanvas.tsx        cena 3D (three.js sob demanda)
    CameraTable.tsx        câmera em tela cheia com o produto na mesa
    OwnerPanel.tsx         painel do dono (pedidos, produtos, feed, QR, loja)
  lib/
    supabase.ts            cliente Supabase + login Google (sem botão falso)
    demo.ts                loja de demonstração local (rotulada na tela)
    types.ts               tipos, preços em centavos, links/QR
supabase/schema.sql        tabelas + RLS + função de pedido + storage
```

Stack: Vite + React + TypeScript, Supabase (Auth Google + Postgres + Storage),
deploy na Vercel. Preços sempre em centavos no banco para não dar erro de arredondamento.
