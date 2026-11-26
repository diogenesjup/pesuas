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

- Entra quem é **colaborador ativo** em `/colaboradores`. Por enquanto **usuário e senha = celular** cadastrado (com DDD).
- A API não tem perfil de acesso. É **administrador** quem se encaixa em `CONFIG.AUTH`
  (cargo com supervisão/administração/encarregado/gerente/diretor/coordenação, setor Administração,
  ou celular listado em `ADMIN_TELEFONES`). Os demais são **operadores**.
- Ao abrir o app, o colaborador é conferido de novo; se foi desligado, o acesso cai.

| | Admin | Operador |
|---|---|---|
| Leituras / coletas | ✔ | ✔ |
| Cadastrar, editar e excluir peças | ✔ | — |
| Cadastrar peças “não cadastradas” (vermelho) | ✔ | — (só vê) |

## Como cada coisa fica na API

| No app | Na API |
|---|---|
| Cliente | `/clientes` (somente leitura) |
| Peça | `/leituras_pecas` com `etapa: "cadastro"`, `lote: "CADASTRO"`: `codigo` = etiqueta, `cliente_id`, `tipo_peca` e os dados da peça em `dados_extras.peca` |
| Coleta | `/leituras_pecas` com a etapa da operação (`entrada`, `lavagem`, `dobra`, `expedicao`, `entrega`, `inventario`) |
| Sessão | coletas com o mesmo `lote` (`SES-AAAAMMDD-HHMMSS-XXXX`); dados da sessão em `dados_extras.sessao` |
| Peça não cadastrada | coleta cujo `codigo` não tem cadastro — aparece em vermelho até um admin cadastrar |

O `/pecas` da API é um catálogo de preços (nome, peso médio, valor) e recusa etiqueta e cliente, por isso as
peças físicas ficam nas leituras. Se a empresa criar esses campos, só `js/api.js` precisa mudar.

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
  js/wchub.js         HTTP da API (GET/POST/PATCH/DELETE, cache, paginação)
  js/api.js           regras do app sobre a API (usuários, peças, sessões)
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
- Etiqueta sem cadastro: a coleta é registrada mesmo assim e fica em vermelho; o admin cadastra depois e as coletas antigas passam a ser reconhecidas.
- Uma etiqueta não pode estar em duas peças.

## Plugins opcionais

- Exportar CSV no app: `cordova-plugin-x-socialsharing` (sem ele, usa download do WebView).
- Imprimir: `cordova-plugin-printer` (sem ele, mostra um aviso).
- As fontes vêm do Google Fonts; offline o app usa a fonte do sistema.
