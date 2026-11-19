# Water Clean · RFID-WC

App Cordova (HTML/CSS/JS puro, sem framework) para controle de peças de lavanderia via etiquetas RFID UHF.

## Rodar no navegador

```bash
python -m http.server 8174 --directory app/www
```

Abra `http://localhost:8174` com o DevTools em modo celular. `Esc` funciona como o botão voltar do Android.

## Acessos de demonstração (senha `123456`)

- carlos@waterclean.demo (Carlos Lima)
- ana@waterclean.demo (Ana Souza)

Não há perfis de acesso: todos os usuários têm as mesmas permissões.

A massa fake (4 clientes, 33 peças, 7 sessões, etiquetas sem vínculo) é gerada em `js/seed.js` com datas relativas a hoje e salva no `localStorage`. **Mais → Restaurar dados de demonstração** volta ao estado inicial.

## Estrutura

```
www/
  index.html          shell (splash, login, appbar, viewport, tabbar)
  css/app.css         design system + telas + transições
  js/config.js        DEMO_MODE, URL e endpoints da API, opções do leitor
  js/seed.js          DOMAIN (etapas, operações, modos, regras de resumo) + massa fake
  js/store.js         persistência local
  js/api.js           camada de dados: mock local OU HTTP real (mesma interface)
  js/rfid.js          Reader + drivers (simulado, HID, BLE, SDK nativo)
  js/ui.js            toasts, modais, bottom sheets, loading
  js/router.js        pilha de navegação com transições push/pop/fade
  js/screens/*.js     uma tela por arquivo
```

## Ligando a API real

1. Em `js/config.js`: `DEMO_MODE: false` e `API.BASE_URL`.
2. Ajuste os endpoints em `CONFIG.API.ENDPOINTS` e, se o contrato diferir, o objeto `remote` em `js/api.js` (o comentário no topo do arquivo descreve o contrato esperado).
3. O token retornado no login é enviado como `Authorization: Bearer`. Resposta 401 desloga o usuário.

As telas só chamam `Api.*`, então nada nelas precisa mudar.

## Leitor RFID

`Reader` expõe `connect / disconnect / startInventory / stopInventory / test` e emite `tag` e `status`. Cada modo é um driver em `js/rfid.js`:

- **simulated**: usado na demonstração (painel do simulador na sessão de leitura).
- **hid**: leitores que digitam o EPC + Enter. Já funciona.
- **ble**: estrutura pronta; falta `BLE_SERVICE_UUID` / protocolo do fabricante. Hoje responde "Leitor não conectado/pareado".
- **native**: espera um plugin Cordova `window.RfidR12` (`connect`, `startInventory(onTag)`, `stopInventory`, `disconnect`).

## API real (WC Hub)

`js/wchub.js` fala com https://wchub.com.br (config em `CONFIG.WCHUB`). Hoje o app usa a API para:

- **Clientes** (menu Clientes, seleção de cliente nas peças/sessões): somente leitura, com cache de 5 min e
  cópia offline. Na primeira carga, as peças/sessões de demonstração são redistribuídas entre clientes reais.
- **Calibração**: procura a etiqueta lida em `/leituras_pecas?codigo=` e em `/pecas` (nome/descrição).
  A API ainda não tem campo de etiqueta no cadastro de peças.

A chave fica dentro do app instalado: use uma chave exclusiva do app, que possa ser revogada no WC Hub.

## Leitor R12 (2D Wireless + UHF)

O R12 sai de fábrica em **USB HID Mode**: funciona como teclado. Cada etiqueta chega como uma rajada de
teclas rápidas + Enter. O driver `hid` em `js/rfid.js` separa leitor de digitação pela velocidade
(`HID_MAX_GAP_MS`) e encerra leituras sem Enter após `HID_IDLE_FLUSH_MS`.

1. Pareie o R12 no Bluetooth do Android (código “pairing” do manual) ou use o receptor USB com cabo OTG.
2. No manual: **USB HID Mode**, **Normal mode** e idioma **United States** / **Universal keyboard**.
3. No app: **Mais → Calibração do leitor** e aperte o gatilho perto de uma etiqueta.

EPC válido: hexadecimal de 16 a 64 caracteres em múltiplos de 4 (as etiquetas NXP U9 do kit usam 96 bits = 24).
O modo "Virtual serial port" do R12 exigiria um plugin de serial USB e não é usado.

## Regras de negócio implementadas

- A etapa da peça só muda ao **concluir** uma sessão (Recebimento → Recebida, Lavagem → Em lavagem, …). Inventário não altera a etapa.
- Conferência por cliente: peças de outro cliente são divergência e não são movimentadas.
- Conferência por lote: compara com a lista esperada (faltantes e extras).
- EPCs lidos sem cadastro vão para "Etiquetas sem vínculo" e podem ser vinculados a uma peça.
- Uma etiqueta não pode estar em duas peças; substituir a etiqueta de uma peça exige confirmação.

## Plugins opcionais

- Exportar CSV no app: `cordova-plugin-x-socialsharing` (sem ele, usa download do WebView).
- Imprimir: `cordova-plugin-printer` (sem ele, mostra um aviso).
- As fontes vêm do Google Fonts; offline o app usa a fonte do sistema.
