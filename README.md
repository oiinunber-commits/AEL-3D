# AEL 3D — aplicativo standalone

App completo do AEL 3D, fora de qualquer plataforma fechada, para publicar
**nas suas contas**: código no seu GitHub (`oiinunber-commits/AEL-3D`), banco e
login no seu Supabase, site hospedado no **GitHub Pages**
(https://oiinunber-commits.github.io/AEL-3D/, por enquanto em modo demonstração).

O que o app faz:

- Abre **direto no app** (sem site institucional na frente), pelo link ou QR Code da mesa.
- **Feed de vídeos** estilo TikTok, postado pelo dono com vídeo real do produto.
- **Cardápio/catálogo/serviços** por segmento (alimentação, loja, serviços).
  Tocando na foto, ela abre em tela cheia: **pinça aproxima/afasta**, com zoom
  dá para arrastar a foto, toque duplo alterna o zoom e **arrastar para o
  lado (ou as setas) troca de item** sem voltar para a lista.
- **Produto em 3D na mesa**: câmera traseira em tela cheia, produto pousado
  no **tamanho aproximado do real** (hambúrguer ≈ 12 cm, com a lata de
  350 ml ao lado como referência de escala — o dono pode informar o tamanho
  exato em cm no painel), arrastar gira 360°, **pinça aumenta/diminui**
  a partir desse padrão, com limite (botões Menor/Maior continuam),
  acompanhamentos (Coca, suco, batata, sobremesa). Na tela 3D, as setas dos
  lados trocam de item. É sobreposição sobre a câmera, sem ancoragem AR
  real: tamanho aproximado, não medição garantida.
- **Pedido para a mesa** (identificado pelo número da mesa do QR) e **pedido pelo WhatsApp**.
- **Login com e-mail e senha de verdade** (Supabase Auth): dono cria a conta,
  entra no painel da loja dele; cliente entra para curtir, comentar e se
  identificar. Navegar e pedir sem login continua possível. O botão
  "Continuar com Google" existe como opção secundária, se um dia você ativar.
- **QR Code dentro do app**: plaquinha de mesa desenhada (escura/dourada, com
  logo da loja e número da mesa) pronta para baixar em PNG e imprimir, além da
  versão de balcão.
- **Fidelidade com prêmio**: o cliente junta carimbos (ex.: 10) e ganha um
  prêmio que o dono escolhe. Quem lança o carimbo é o dono/caixa, pelo código
  que o cliente mostra — cliente não consegue se dar carimbo sozinho.
- Visual premium escuro/dourado, ícones SVG finos, mobile-first, leve para Android modesto.
- **Instalável como aplicativo (PWA)**: no celular, o botão **Instalar app**
  (topo da tela) coloca o AEL 3D na tela inicial com ícone próprio, abrindo
  em tela cheia igual a um app da loja. Se o botão só mostrar a instrução,
  é pelo menu **⋮** do Chrome → **Instalar app**. Não precisa de Play Store.

> **Regra de ouro:** nunca compartilhe senha, código de verificação ou a chave
> `service_role` do Supabase com ninguém — nem comigo. Quem tiver isso controla
> o seu negócio. Ative a verificação em duas etapas (2FA) no Google, GitHub,
> Supabase.

---

## Visão geral do caminho

1. Criar o projeto no **Supabase** (banco + login) — grátis para começar.
2. Conferir o **login por e-mail e senha** no Supabase (já vem ativado) e
   decidir a confirmação de e-mail.
3. Rodar o `supabase/schema.sql` (tabelas + segurança).
4. Pegar a **URL + chave anon** do projeto.
5. Cadastrar as variáveis no **GitHub Actions** e publicar de novo (passo 5).
6. Testar tudo no celular.

O código e o site ficam no seu GitHub: cada envio para a branch `main`
publica o site sozinho no GitHub Pages
(https://oiinunber-commits.github.io/AEL-3D/). Falta ligar o Supabase: sem
isso, o app abre em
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
   - **Site URL**: `https://oiinunber-commits.github.io/AEL-3D/`
   - **Redirect URLs**: adicione as linhas:
     - `https://oiinunber-commits.github.io/AEL-3D/**`
     - `http://localhost:5173/**` (só se for testar no computador)

É esse endereço que o link de confirmação de e-mail usa para voltar ao app.

### Google (opcional, pode pular)

O botão "Continuar com Google" continua no app como opção secundária, mas
**só funciona se você configurar** — sem configurar, ele mostra erro e o
caminho que vale é o e-mail/senha. Se um dia quiser ativar:

1. Em https://console.cloud.google.com, crie um projeto `AEL 3D`, configure
   a tela de consentimento OAuth (Externo, nome `AEL 3D`) e crie um
   **ID do cliente OAuth** do tipo Aplicativo da Web, com:
   - Origens JavaScript autorizadas: `https://oiinunber-commits.github.io`
   - URIs de redirecionamento: `https://SEU-PROJETO.supabase.co/auth/v1/callback`
2. No Supabase, **Authentication → Providers → Google**: ative e cole o
   Client ID e o Client Secret. Guarde o segredo, não compartilhe.

## 3. Criar as tabelas e a segurança

1. No Supabase, abra **SQL Editor → New query**.
2. Abra o arquivo [`supabase/schema.sql`](supabase/schema.sql) deste projeto,
   copie **inteiro**, cole no editor e clique em **Run**.
3. Deve terminar sem erro. Ele cria: perfis, lojas, produtos, posts do feed,
   curtidas, comentários, pedidos, itens, escaneamentos 3D, a **fidelidade**
   (códigos, carimbos e resgates), o bucket de arquivos `media` e **todas as
   regras de segurança (Row Level Security)**:
   - catálogo/feed são leitura pública;
   - só o dono autenticado escreve na própria loja — pessoa aleatória com
     conta **não** entra no painel de loja alheia;
   - cliente curte/comenta só como ele mesmo;
   - pedido de mesa pode ser feito sem login, mas o **preço é calculado no
     servidor** a partir do catálogo, e ninguém lê pedido alheio;
   - carimbo de fidelidade só o dono da loja lança (o banco confere), e o
     cliente só enxerga os próprios carimbos.

> Já tinha rodado o `schema.sql` antes? Rode o arquivo novo inteiro de novo
> no SQL Editor: ele foi feito para poder rodar outra vez sem apagar dados —
> é assim que as tabelas da fidelidade entram num banco que já existe.

## 4. Código no seu GitHub (já feito)

Seu usuário: **oiinunber-commits** · repositório: `oiinunber-commits/AEL-3D`.

O código já está lá, e é ele que vira o site:

- **O repositório precisa ficar público.** No plano grátis do GitHub, o
  GitHub Pages só hospeda site de repositório público — se deixar privado,
  o site sai do ar. Isso quer dizer que qualquer pessoa pode **ver o
  código**, mas não mexer nele: só você, logado na sua conta, altera.
  Por isso a regra de ouro acima importa: nenhum segredo vai no código
  (senha e chave `service_role` nunca; a chave `anon` do Supabase é
  pública por design e quem protege os dados é o banco).
- Cada vez que o código novo for enviado para a branch `main`, o GitHub
  publica o site de novo sozinho (aba **Actions** do repositório mostra
  a publicação acontecendo).

## 5. Hospedagem no GitHub Pages + ligar o Supabase

O site é hospedado pelo próprio GitHub, de graça, no endereço
**https://oiinunber-commits.github.io/AEL-3D/**. Funciona assim: o arquivo
`.github/workflows/deploy-pages.yml` deste projeto manda o GitHub gerar o
site e publicar toda vez que código novo chega na branch `main` (dá para
acompanhar na aba **Actions** do repositório). Não precisa pagar nada nem
instalar nada — mas, no plano grátis, o repositório tem que ficar
**público** (passo 4) e o Pages precisa estar ligado uma vez:
repositório → **Settings** → **Pages** → em **Build and deployment**,
**Source: GitHub Actions**.

Para sair do modo demonstração, entregue ao site o endereço e a chave do
seu Supabase. No GitHub isso não vai num arquivo: vai nas **variáveis do
Actions**, que o robô de publicação lê na hora de gerar o site.

1. No Supabase, **Project Settings → API**: copie a **Project URL** e a
   **anon / public key** (passo 1). Nunca a `service_role`.
2. No GitHub, abra o repositório → **Settings** → **Secrets and variables**
   → **Actions**.
3. Na aba **Variables**, clique em **New repository variable** e cadastre:
   - `VITE_SUPABASE_URL` = Project URL do Supabase
     (ex.: `https://abcdefgh.supabase.co`)
   - `VITE_SUPABASE_ANON_KEY` = chave anon/public do Supabase
     (ela é pública por design; se preferir, pode cadastrar na aba
     **Secrets** com o mesmo nome — o workflow lê dos dois lugares)
   - `VITE_PUBLIC_URL` = `https://oiinunber-commits.github.io/AEL-3D`
     (sem barra no final; é o endereço que vai dentro dos QR Codes.
     Se não cadastrar, o app usa esse mesmo endereço como padrão.)
4. Publique de novo para as variáveis valerem: aba **Actions** →
   **Publicar no GitHub Pages** → **Run workflow** (ou envie qualquer
   mudança pequena para a `main`, que republica sozinho).
5. Abra https://oiinunber-commits.github.io/AEL-3D/: o aviso de **modo
   demonstração** tem que sumir. Se continuar, confira se digitou os nomes
   das variáveis exatamente como acima e se republicou depois de salvar.

> Domínio próprio (ex.: `ael3d.com.br`) é opcional e pago. Quando comprar,
> ele pode apontar para o GitHub Pages (Settings → Pages → Custom domain)
> ou para outra hospedagem (Cloudflare Pages, por exemplo, continua sendo
> uma alternativa futura). Aí atualize `VITE_PUBLIC_URL` e os endereços no
> Supabase (passo 2), e gere os QR Codes de novo.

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
   "Mesa 4 · novo", com itens e total certos. Baixe a plaquinha e confira a
   imagem: logo, nome da loja, QR grande e "Mesa 4" têm que estar legíveis.
5. **Conta do cliente:** em outro navegador, crie outra conta com outro
   e-mail, curta e comente no feed. Confirme que essa conta **não** abre o
   painel da sua loja. Teste também errar a senha de propósito: a tela tem
   que avisar sem travar.
6. **Câmera/3D:** aba 3D → "Abrir câmera e colocar na mesa" → Permitir.
   O produto deve pousar na mesa em tamanho aproximado do real (compare com
   uma lata de 350 ml de verdade ao lado do celular), girar com o dedo,
   aceitar pinça para ajustar o tamanho e acompanhamentos. Toque na foto de
   um item do cardápio e teste a pinça para aproximar e o arrasto para o
   lado para trocar de item.
7. **Fidelidade:** com a conta do cliente, abra a aba **Fidelidade** e anote o
   código de 8 caracteres. Volte para a conta do dono → painel → aba
   **Fidelidade** → digite o código → **Buscar** → confira o nome →
   **Dar carimbo**. Na conta do cliente, o cartão tem que mostrar 1 carimbo.
   Para testar o prêmio sem carimbar 10 vezes, baixe a meta para 2 na
   configuração, dê o segundo carimbo e toque em **Resgatar prêmio**.
   Confirme também que, logado como cliente, não existe botão para se dar
   carimbo — quem carimba é só o dono.
8. Só depois disso imprima plaquinhas e mostre para comerciantes.

## Fidelidade — como funciona no dia a dia

- **Dono configura** (painel → aba Fidelidade): liga/desliga, quantos
  carimbos valem o prêmio (padrão 10) e qual é o prêmio
  (ex.: "1 item grátis da casa" — troque pelo prêmio real da loja).
- **Cliente participa** com conta (e-mail e senha): na aba **Fidelidade**
  ele vê o cartão de carimbos, quanto falta e o **código dele** de
  8 caracteres. Sem login, a tela explica e convida a entrar.
- **Dar carimbo**: no caixa, o cliente mostra o código; o dono digita no
  painel, confere o nome que aparece e toca em **Dar carimbo**. Também dá
  para carimbar direto da lista de clientes da aba. O banco só aceita
  carimbo vindo do dono daquela loja — código vazado não vira carimbo,
  porque quem lança é sempre o dono logado.
- **Resgatar**: com o cartão completo, o dono toca em **Resgatar prêmio**
  (na busca pelo código ou na lista). Os carimbos da meta são consumidos,
  o que sobrar continua valendo, e o resgate fica no histórico dos dois.
- Na **demonstração** (sem Supabase), a aba mostra um cartão de exemplo
  rotulado, sem salvar nada.

## Plaquinha de mesa — como imprimir

1. Painel do dono → aba **QR Code** → escolha a mesa (ou **Balcão**;
   para mesa acima de 12, digite o número em "Outra mesa").
2. Toque em **Baixar plaquinha para imprimir (PNG)** — sai uma imagem
   1200×1800, tamanho **10×15 cm**, com logo/nome da loja, a frase
   "Aponte a câmera e veja seu lanche em 3D na mesa", QR grande e o
   número da mesa. Ou use **Compartilhar plaquinha** para mandar para a
   gráfica pelo WhatsApp.
3. Imprima em papel firme (ou plastifique / coloque em suporte de acrílico).
   **Antes de imprimir todas**, aponte a câmera de outro celular para a
   primeira: tem que abrir a loja já com o selo da mesa certa.
4. Se um dia trocar o endereço do site (domínio próprio), gere e imprima
   as plaquinhas de novo — QR antigo continua apontando para o endereço
   antigo. E confira o aviso na tela: sem o endereço público final
   configurado (`VITE_PUBLIC_URL`), não imprima ainda.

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
- Ao lado, o campo **Tamanho real em cm** (largura/diâmetro, ex.: 12 para um
  hambúrguer, 30 para uma pizza) faz o modelo abrir na mesa nesse tamanho,
  proporcional à lata de 350 ml. Sem preencher, vale o padrão pelo tipo de
  item. Produto já cadastrado sem tamanho: exclua e cadastre de novo com o
  tamanho, ou rode o `schema.sql` atualizado e preencha nos próximos.
- A demonstração usa scan de fotogrametria de hambúrguer real:
  "CBJ Handy Size Burger - DSLR (Final)" por Recreate AR Labs, licença
  **CC BY 4.0** (uso comercial permitido com crédito):
  https://sketchfab.com/3d-models/3dcafb3039c44209bbd7e62b30eac2c4
  O crédito aparece na tela 3D da demonstração, como a licença exige, e
  também está embutido no arquivo .glb. O modelo foi otimizado para
  celular (malha simplificada, textura fotográfica de 1024px). Troque
  pelo modelo real de cada loja — o escaneado do produto de verdade é o
  que vende.
- Acompanhamentos (Coca/suco/batata/sobremesa) são desenhos 3D simples gerados
  no código, em escala coerente com o produto, para montar a cena na mesa.

## Segurança — o que já está protegido e o que depende de você

Já no código/banco:

- RLS em todas as tabelas; painel só do dono da loja; cliente só age como ele mesmo.
- Fidelidade: carimbo e resgate só pelas funções do servidor que conferem o
  dono da loja; cliente só lê os próprios carimbos e o código dele não
  funciona como senha (conhecer o código não dá carimbo nem prêmio).
- Preço e total do pedido calculados no servidor; tela do cliente não manda valor.
- Upload só do dono, na pasta da loja dele, com tipo/tamanho validados no app.
- Nenhum segredo no código; `.env` fora do Git; chave `service_role` nunca no navegador.
- Câmera só é pedida no toque, com erro claro e saída — nunca tela travada.

Depende de você:

- 2FA nas contas GitHub/Supabase e senhas diferentes em cada uma.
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
  App.tsx                  app do cliente (feed, catálogo, 3D, pedido, fidelidade) + login
  components/
    Feed.tsx               feed de vídeos, curtidas, comentários
    ProductViewer.tsx      foto em tela cheia (pinça, arrastar, trocar de item)
    Loyalty.tsx            cartão de fidelidade do cliente (carimbos + código)
    SceneCanvas.tsx        cena 3D (three.js sob demanda, pinça p/ tamanho)
    CameraTable.tsx        câmera em tela cheia com o produto na mesa
    OwnerPanel.tsx         painel do dono (pedidos, produtos, feed, fidelidade, QR/plaquinha, loja)
  lib/
    supabase.ts            cliente Supabase + login e-mail/senha (Google opcional)
    demo.ts                loja de demonstração local (rotulada na tela)
    types.ts               tipos, preços em centavos, links/QR
supabase/schema.sql        tabelas + RLS + função de pedido + storage
```

Stack: Vite + React + TypeScript, Supabase (Auth e-mail/senha + Postgres +
Storage), hospedagem no GitHub Pages (workflow em
`.github/workflows/deploy-pages.yml`, endereço
https://oiinunber-commits.github.io/AEL-3D/). Preços sempre em
centavos no banco para não dar erro de arredondamento.
