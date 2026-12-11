# Water Clean · RFID-WC

App Cordova (HTML/CSS/JS puro, sem framework) para controle de peças de lavanderia via etiquetas RFID UHF.
Todos os dados vêm da API da Water Clean (WC Hub · https://wchub.com.br/documentacao). Não há dados fictícios.

## Rodar no navegador

```bash
python -m http.server 8174 --directory app/www
```

Abra `http://localhost:8174` com o DevTools em modo celular. `Esc` funciona como o botão voltar do Android.

> Atenção: no navegador o app grava de verdade na API (cadastros e coletas).

## Login e perfis

- Login na API (`POST /login`) com **CPF, celular ou e-mail** + senha. Contas novas que não são Admin usam a
  senha padrão da empresa; Admin usa senha própria. O token é renovado sozinho (`POST /refresh`) e vai no
  cabeçalho `x-usuario-token` (obrigatório para gravar leituras).
- É **administrador** quem tiver um perfil (`data.usuario.perfis`) que combine com `CONFIG.AUTH.ADMIN_PERFIS`
  (padrão `/admin/i`). Os demais são **operadores** (hoje vêm com `perfis: []`).
- **Meu perfil**: o próprio usuário altera **CPF e celular** (gravados em `/colaboradores/{id}`, usados no login).
  O app confere CPF pelos dígitos e recusa CPF/celular que já sejam de outra pessoa.
- **Senha**: não é alterada pelo app. O Admin cria e redefine senhas no painel (tela Usuários).

| | Admin | Operador |
|---|---|---|
| Leituras / coletas | ✔ | ✔ |
| Cadastrar (com etiqueta ou manual), editar, transferir e excluir peças | ✔ | — |
| Cadastrar peças “não cadastradas” (vermelho) | ✔ | — (só vê) |
| Alterar o próprio CPF e celular | ✔ | ✔ |

## Como cada coisa fica na API

| No app | Na API |
|---|---|
| Cliente | `/clientes` (somente leitura) |
| Peça | `/pecas`: nome, `cliente_id` (obrigatório), tipo, descrição, peso médio |
| Etiqueta da peça | `/pecas` não tem campo de etiqueta: o vínculo é uma leitura em `/leituras_pecas` com `codigo` + `peca_id` e `etapa: "cadastro"`. Vale o vínculo mais recente de cada código |
| Coleta | `/leituras_pecas` com a etapa da operação (`entrada`, `lavagem`, `dobra`, `expedicao`, `entrega`, `inventario`), `id` único (UUID) e `peca_id` quando a etiqueta é conhecida (a API herda cliente e tipo). O operador vem do token |
| Sessão | coletas com o mesmo `lote` (`SES-AAAAMMDD-HHMMSS-XXXX`); dados da sessão em `dados_extras.sessao` |
| Peça não cadastrada | coleta cujo `codigo` não tem vínculo — aparece em vermelho até um admin cadastrar a peça com essa etiqueta |

Sem internet, as coletas de uma sessão concluída ficam numa fila no aparelho e são enviadas quando a conexão
volta (ou em **Mais → Enviar agora**). A chave da API fica dentro do app: use uma chave exclusiva, revogável.

## Estrutura

```
www/
  index.html          shell (splash, login, appbar, viewport, tabbar)
  css/app.css         design system + telas + transições
  js/config.js        API, regras de admin, opções do leitor
  js/domain.js        etapas, operações, modos e regras de resumo de sessão
  js/store.js         preferências, sessão em andamento e fila offline
  js/wchub.js         HTTP da API (tokens + renovação, GET/POST/PATCH/DELETE, cache, paginação)
  js/api.js           regras do app sobre a API (login, peças, vínculos, sessões, meus dados)
  js/rfid.js          Reader + drivers (R12 modo teclado, simulado, BLE, SDK) + Capture
  js/ui.js            toasts, modais, bottom sheets, loading
  js/router.js        pilha de navegação com transições push/pop/fade
  js/screens/*.js     uma tela por arquivo (cadastro.js = cadastro de peças do admin)
```

## Leitor R12 (2D Wireless + UHF)

O R12 sai de fábrica em **USB HID Mode**: funciona como teclado. Cada etiqueta chega como uma rajada de
teclas rápidas + Enter.

1. Pareie o R12 no Bluetooth do Android (código “pairing” do manual) ou use o receptor USB com cabo OTG.
2. No manual: **USB HID Mode**, **Normal mode** e idioma **United States** / **Universal keyboard**.
3. No app: **Mais → Calibração do leitor** e aperte o gatilho perto de uma etiqueta.

Em **Leitor → Forma de captura** escolhe-se como o texto é recebido em todas as telas:
*Campo sem teclado* (padrão), *Campo com teclado* ou *Sem campo*, além do *Modo tolerante*.
A **Calibração → Diagnóstico** testa as três formas, mostra cada evento recebido e salva a que funcionar.

EPC válido: hexadecimal de 16 a 64 caracteres em múltiplos de 4 (as etiquetas NXP U9 do kit usam 96 bits = 24).

## Regras de negócio

- A etapa da peça muda ao **concluir** uma sessão (Recebimento → Recebida, Lavagem → Em lavagem, …). Inventário não altera a etapa.
- Conferência por cliente: peças de outro cliente são divergência e não são movimentadas.
- Conferência por lote: compara com a lista esperada (faltantes e extras).
- **Toda leitura é gravada na hora** em que a etiqueta é lida (sessão de leitura e Calibração), não só ao concluir.
  "Encerrar" uma sessão sem concluir mantém as leituras; "Concluir" só completa os dados da sessão.
- **Peça não cadastrada**: a leitura é gravada mesmo assim e fica **em vermelho** (Peças → Não cadastradas, Início,
  Relatórios) até um admin cadastrar a peça com essa etiqueta; aí as leituras antigas passam a ser reconhecidas.
  - **Admin**: ao ler, recebe o aviso “Peça não cadastrada” com *Cadastrar agora*, *Deixar em vermelho* ou
    *Não perguntar mais nesta sessão*.
  - **Operador**: não recebe aviso de cadastro; vê a leitura em vermelho na lista.
- **Calibração**: cada leitura é gravada como *Identificação* (etapa `leitura`, lote `IDENT-AAAAMMDD-…`), sem mudar a etapa.
- **Leituras de teste não vão para a API**: sessão com leitor simulado e o Teste 4 (teclas falsas) da Calibração.
- Reenvio da mesma coleta (mesmo `id`) é recusado pela API com 409 e o app trata como já enviado.
- Uma etiqueta não pode estar em duas peças.

## Plugins opcionais

- Exportar CSV no app: `cordova-plugin-x-socialsharing` (sem ele, usa download do WebView).
- Imprimir: `cordova-plugin-printer` (sem ele, mostra um aviso).
- As fontes vêm do Google Fonts; offline o app usa a fonte do sistema.
