/**
 * Configuração global do app.
 * Todos os dados vêm da API da Water Clean (WC Hub); veja js/api.js.
 */
window.CONFIG = {
    APP_NAME: 'RFID-WC',
    VERSION: '1.1.0',

    // API da empresa (WC Hub · https://wchub.com.br/documentacao)
    // ATENÇÃO: a chave fica dentro do app instalado. Use uma chave exclusiva do app,
    // que possa ser revogada no WC Hub se o aparelho for perdido.
    WCHUB: {
        BASE_URL: 'https://wqtcxgedpelbvcasasuv.supabase.co/functions/v1/api',
        API_KEY: 'wc_f3d7b6c78af2133ab01f258dec7e76c19deac41a50c57bd65ab95f381b78f748',
        TIMEOUT_MS: 15000,
        CACHE_CLIENTES_MIN: 5
    },

    // Login (provisório): colaborador ativo da API, usuário e senha = celular cadastrado.
    // A API não tem perfil de acesso; é administrador quem se encaixar nestas regras.
    AUTH: {
        ADMIN_CARGOS: /supervis|administra|encarregad|gerente|diretor|coordena/i,
        ADMIN_SETORES: /administra/i,
        ADMIN_TELEFONES: []          // celulares extras com acesso de admin, ex.: ['67999990000']
    },

    // Leitor RFID
    RFID: {
        DEFAULT_MODE: 'hid',         // hid | simulated | ble | native
        DEFAULT_CAPTURE: 'campo',    // como o R12 (modo teclado) é capturado: campo | teclado | global
        HID_TERMINATOR: 'Enter',
        // Leitores em modo teclado digitam muito rápido: intervalo máximo entre teclas
        // de uma mesma leitura e tempo sem teclas para encerrar uma leitura sem Enter
        HID_MAX_GAP_MS: 80,
        HID_IDLE_FLUSH_MS: 150,
        HID_MIN_CHARS: 4,
        // UUIDs BLE a confirmar com o fabricante do leitor R12
        BLE_SERVICE_UUID: null,
        BLE_NOTIFY_CHAR_UUID: null
    },

    STORAGE_PREFIX: 'wc.'
};
