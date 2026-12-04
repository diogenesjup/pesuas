# App GetHotLeads (Cordova)

App único para **cliente** e **profissional**. A mesma conta usa os dois modos; o botão
**"Cliente ▾ / Profissional ▾"** no topo (e a chave em *Conta*) troca o modo a qualquer momento.
Quem ainda não é profissional ativa o modo em 1 toque (CEP → serviços → área de atendimento).

## Uso sem conta (igual ao site)

O app abre direto no **Início**, sem pedir login. Dá para buscar, ver categorias, ver perfis de profissionais e
montar o pedido inteiro. O login/cadastro só aparece:

- ao tocar **Enviar pedido** (o pedido fica guardado e é enviado sozinho logo depois de entrar);
- ao abrir algo da conta (Meus pedidos, Avisos, Suporte, Favoritos, modo Profissional);
- ao tocar **Entrar** no topo ou na aba *Conta*.

O **X** da tela de entrada volta para onde a pessoa estava (o rascunho do pedido continua salvo por 24 h).

## Pagamentos e moedas (site e app separados)

Em **Admin > Sistema > Pagamentos e moedas** há uma chave para o **site** e outra para o **app**.

- **App desligado, "usa as moedas do saldo"** (recomendado para a Apple): o app não vende nada (some compra, pacotes,
  pagamentos e banners de compra), mas mostra saldo e custo e desconta as moedas compradas no site.
- **App desligado, "grátis no app"**: as moedas somem do app e desbloquear pelo app não custa nada.
- **Site desligado**: desbloquear fica grátis no site e as moedas somem do site e do painel web.

O app envia o cabeçalho `X-Client: app` em toda chamada; o servidor usa isso para aplicar a chave certa.
O app lê `/api/v1/config` (`payments_enabled` = pode comprar, `coins_enabled` = usa moedas) ao abrir e ao voltar
para ele: não precisa gerar nova versão.

## Servidor (stage / produção)

Arquivo `www/js/config.js`:

```js
env: 'stage',                       // 'stage' ou 'production'
environments: {
  stage:      { url: 'http://fabrica2/clonegetninjas/gethotleads/www' },
  production: { url: 'https://SEU-DOMINIO.com.br' }      // defina aqui
}
```

- O app usa `URL + /api/v1`.
- **Para gerar o APK/IPA use `env: 'production'` com HTTPS.** O endereço local só funciona no navegador do PC
  (o celular não enxerga `fabrica2` e o Android bloqueia HTTP).
- Em stage aparece a etiqueta vermelha **STAGE** no topo e o código de login de teste na tela do código.
  Tocar 5 vezes na versão (tela *Conta*) permite trocar o servidor sem gerar o app de novo.

## Testar no navegador

Abra `http://fabrica2/clonegetninjas/gethotleads/app/www/index.html` (de preferência no modo celular do DevTools).
O erro 404 de `cordova.js` no navegador é normal: esse arquivo só existe dentro do app gerado.

## Gerar o app

```bash
npm install
cordova platform add android
cordova build android
```

Ícones: gere no painel em **Admin > Site > Criador de ícones**, baixe o ZIP e copie os PNGs para
`www/assets/images/icones/` (mesmos nomes). Copie o `base.png` também para `res/android/1024x1024.png`
(ícone da splash nativa do Android). Os ícones atuais ainda são do app antigo.

## Estrutura

| Arquivo | O quê |
| --- | --- |
| `www/js/config.js` | Servidores stage/produção, nome e versão |
| `www/js/core.js` | Utilidades, chamadas à API (token Bearer), toasts, folhas, rotas |
| `www/js/app.js` | Cabeçalho, abas, troca de modo, ativar profissional, conta, avisos, suporte, páginas, inicialização |
| `www/js/auth.js` | Entrada por código (SMS/WhatsApp/e-mail), cadastro e senha |
| `www/js/client.js` | Início, categorias, pedido passo a passo, meus pedidos, favoritos, perfil do profissional |
| `www/js/explore.js` | Localização (CEP, cidade ou GPS), Perto de mim (mapa), Ofertas, Seja profissional e links de banners abertos dentro do app |
| `www/js/pro-extra.js` | Profissional: painel (resumo), cursos EAD com aulas, prova e certificado, ofertas e cupons, indique colegas |
| `www/js/pro.js` | Pedidos disponíveis, desbloqueio, contatos, carteira e pagamento, perfil, serviços, área, avaliações |
| `www/css/app.css` | Visual (modo cliente claro, modo profissional escuro) |

Ícones da interface: Lucide via jsDelivr (precisa de internet, como o resto do app).
