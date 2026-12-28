# AEL 3D — aplicativo standalone

App completo do AEL 3D, fora de qualquer plataforma fechada, para publicar
**nas suas contas**: código no seu GitHub (`oiinunber-commits/AEL-3D`), banco e
login no seu Supabase, site na sua Cloudflare Pages
(já publicado em https://ael-3d.pages.dev, por enquanto em modo demonstração).

O que o app faz:

- Abre **direto no app** (sem site institucional na frente), pelo link ou QR Code da mesa.
- **Feed de vídeos** estilo TikTok, postado pelo dono com vídeo real do produto.
- **Cardápio/catálogo/serviços** por segmento (alimentação, loja, serviços).
- **Produto em 3D na mesa**: câmera traseira em tela cheia, produto pousado,
  arrastar gira 360°, Menor/Maior, acompanhamentos (Coca, suco, batata, sobremesa).
- **Pedido para a mesa** (identificado pelo número da mesa do QR) e **pedido pelo WhatsApp**.
- **Login com e-mail e senha de verdade** (Supabase Auth): dono cria a conta,
  entra no painel da loja dele; cliente entra para curtir, comentar e se
  identificar. Navegar e pedir sem login continua possível. O botão
  "Continuar com Google" existe como opção secundária, se um dia você ativar.
- **QR Code dentro do app**: QR da loja e QR de cada mesa, plaquinha pronta para baixar/imprimir.
- Visual premium escuro/dourado, ícones SVG finos, mobile-first, leve para Android modesto.

> **Regra de ouro:** nunca compartilhe senha, código de verificação ou a chave
> `service_role` do Supabase com ninguém — nem comigo. Quem tiver isso controla
> o seu negócio. Ative a verificação em duas etapas (2FA) no Google, GitHub,
> Supabase e Cloudflare.

---

## Visão geral do caminho

1. Criar o projeto no **Supabase** (banco + login) — grátis para começar.
2. Conferir o **login por e-mail e senha** no Supabase (já vem ativado) e
   decidir a confirmação de e-mail.
3. Rodar o `supabase/schema.sql` (tabelas + segurança).
4. Pegar a **URL + chave anon** do projeto.
5. Preencher as variáveis na **Cloudflare Pages** e publicar de novo.
6. Testar tudo no celular.

O código já está no seu GitHub e o site já está na Cloudflare Pages
(https://ael-3d.pages.dev). Falta ligar o Supabase: sem isso, o app abre em
**modo demonstração** (loja fictícia, avisando na tela). O login **não é
simulado**: sem configuração, a tela explica o que falta em vez de fingir
que logou.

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

## 2. Login com e-mail e senha (caminho principal)

Não precisa de Google: a pessoa cria a conta no próprio app, com e-mail e
senha, e o Supabase guarda isso com segurança.

1. No projeto do Supabase, vá em **Authentication → Providers → Email**.
2. Confira se está **ativado** (Enabled). Normalmente já vem ativado.
3. **Confirmação de e-mail** (opção **Confirm email** nessa mesma tela):
   - **Ativada** (padrão): ao criar a conta, a pessoa recebe um link no
     e-mail e precisa tocar nele antes de entrar. É o certo para valer,
     porque prova que o e-mail é dela. O app avisa isso na tela.
   - **Desativada**: a conta já entra direto, sem confirmar. Útil **só para
     testar** no começo, para não travar no seu próprio teste. Antes de
     vender para comerciantes, volte aqui e **ative** de novo.
4. Vá em **Authentication → URL Configuration**:
   - **Site URL**: `https://ael-3d.pages.dev`
   - **Redirect URLs**: adicione as linhas:
     - `https://ael-3d.pages.dev/**`
     - `http://localhost:5173/**` (só se for testar no computador)

É esse endereço que o link de confirmação de e-mail usa para voltar ao app.

### Google (opcional, pode pular)

O botão "Continuar com Google" continua no app como opção secundária, mas
**só funciona se você configurar** — sem configurar, ele mostra erro e o
caminho que vale é o e-mail/senha. Se um dia quiser ativar:

1. Em https://console.cloud.google.com, crie um projeto `AEL 3D`, configure
   a tela de consentimento OAuth (Externo, nome `AEL 3D`) e crie um
   **ID do cliente OAuth** do tipo Aplicativo da Web, com:
   - Origens JavaScript autorizadas: `https://ael-3d.pages.dev`
   - URIs de redirecionamento: `https://SEU-PROJETO.supabase.co/auth/v1/callback`
2. No Supabase, **Authentication → Providers → Google**: ative e cole o
   Client ID e o Client Secret. Guarde o segredo, não compartilhe.

## 3. Criar as tabelas e a segurança

1. No Supabase, abra **SQL Editor → New query**.
2. Abra o arquivo [`supabase/schema.sql`](supabase/schema.sql) deste projeto,
   copie **inteiro**, cole no editor e clique em **Run**.
3. Deve terminar sem erro. Ele cria: perfis, lojas, produtos, posts do feed,
   curtidas, comentários, pedidos, itens, escaneamentos 3D, o bucket de
   arquivos `media` e **todas as regras de segurança (Row Level Security)**:
   - catálogo/feed são leitura pública;
   - só o dono autenticado escreve na própria loja — pessoa aleatória com
     conta **não** entra no painel de loja alheia;
   - cliente curte/comenta só como ele mesmo;
   - pedido de mesa pode ser feito sem login, mas o **preço é calculado no
     servidor** a partir do catálogo, e ninguém lê pedido alheio.

## 4. Código no seu GitHub (já feito)

Seu usuário: **oiinunber-commits** · repositório: `oiinunber-commits/AEL-3D`.

O código já está lá. Duas coisas para conferir quando puder:

- O repositório foi criado **público**. Para deixar privado: abra o
  repositório → **Settings** → role até **Danger Zone** →
  **Change visibility** → **Make private**. (A Cloudflare continua
  conseguindo publicar, porque o acesso dela é autorizado na sua conta.)
- Cada vez que o código novo for enviado para a branch `main`, a Cloudflare
  Pages publica o site de novo sozinha.

## 5. Ligar o Supabase na Cloudflare Pages

O site já está publicado em https://ael-3d.pages.dev. Agora é só entregar
para ele o endereço e a chave do seu Supabase:

1. No Supabase, **Project Settings → API**: copie a **Project URL** e a
   **anon / public key** (passo 1). Nunca a `service_role`.
2. Entre em https://dash.cloudflare.com → **Workers & Pages** → projeto
   **ael-3d** → **Settings** → **Environment variables**.
3. Adicione as três variáveis (ambiente **Production**):
   - `VITE_SUPABASE_URL` = Project URL do Supabase
     (ex.: `https://abcdefgh.supabase.co`)
   - `VITE_SUPABASE_ANON_KEY` = chave anon/public do Supabase
   - `VITE_PUBLIC_URL` = `https://ael-3d.pages.dev`
     (sem barra no final; é o endereço que vai dentro dos QR Codes)
4. Salve e publique de novo para as variáveis valerem: aba **Deployments** →
   no deploy mais recente, menu **⋯** → **Retry deployment**
   (ou envie qualquer mudança pequena para o GitHub, que ela republica).
5. Abra https://ael-3d.pages.dev: o aviso de **modo demonstração** tem que
   sumir. Se continuar, confira se digitou os nomes das variáveis exatamente
   como acima e se republicou depois de salvar.

> Domínio próprio (ex.: `ael3d.com.br`) é opcional e pago. Quando comprar,
> adicione em Cloudflare Pages → Custom domains, atualize `VITE_PUBLIC_URL`
> e os endereços no Supabase (passo 2), e gere os QR Codes de novo.

## 6. Testar de verdade (antes de mostrar para dono de comércio)

1. Abra o endereço do app no seu celular. Deve abrir direto na loja/demonstração,
   **sem** o aviso de modo demonstração depois de configurado.
2. **Conta do dono:** toque em "Sou o dono" → **Criar conta** → seu nome,
   e-mail e uma senha (mínimo 6 caracteres; use uma senha só deste app).
   Se a confirmação de e-mail estiver ativada, toque no link que chegar no
   seu e-mail e depois entre em **Já tenho conta**. Aí crie sua loja
   (nome, link, segmento, WhatsApp).
3. No painel: adicione produtos com foto e preço; poste um vídeo real no feed.
4. **QR Code:** aba QR Code → Mesa 4 → "Testar este QR". Deve abrir a loja com o
   selo **Mesa 4**. Faça um pedido para a mesa e confira no painel:
   "Mesa 4 · novo", com itens e total certos.
5. **Conta do cliente:** em outro navegador, crie outra conta com outro
   e-mail, curta e comente no feed. Confirme que essa conta **não** abre o
   painel da sua loja. Teste também errar a senha de propósito: a tela tem
   que avisar sem travar.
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

- 2FA nas contas GitHub/Supabase/Cloudflare e senhas diferentes em cada uma.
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
    supabase.ts            cliente Supabase + login e-mail/senha (Google opcional)
    demo.ts                loja de demonstração local (rotulada na tela)
    types.ts               tipos, preços em centavos, links/QR
supabase/schema.sql        tabelas + RLS + função de pedido + storage
```

Stack: Vite + React + TypeScript, Supabase (Auth e-mail/senha + Postgres +
Storage), deploy na Cloudflare Pages a partir do GitHub. Preços sempre em
centavos no banco para não dar erro de arredondamento.
