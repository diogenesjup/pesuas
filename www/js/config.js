/**
 * Configuração global do app.
 *
 * Quando a API real existir:
 *   1. Defina API.BASE_URL
 *   2. Mude DEMO_MODE para false
 * Todas as telas consomem dados via `Api` (js/api.js), que decide entre
 * o mock local (Store + massa fake) e as chamadas HTTP reais.
 */
window.CONFIG = {
    APP_NAME: 'RFID-WC',
    VERSION: '1.0.0',

    // true  = usa massa de dados fake salva no dispositivo (localStorage)
    // false = consome a API real definida em API.BASE_URL
    DEMO_MODE: true,

    API: {
        BASE_URL: 'https://api.waterclean.com.br/v1',
        TIMEOUT_MS: 15000,
        // Endpoints esperados (ajustar quando o contrato da API for definido)
        ENDPOINTS: {
            LOGIN: '/auth/login',
            FORGOT: '/auth/forgot-password',
            ME: '/me',
            CLIENTES: '/clientes',
            PECAS: '/pecas',
            SESSOES: '/sessoes',
            ETIQUETAS_SEM_VINCULO: '/etiquetas/sem-vinculo',
            VINCULOS: '/etiquetas/vinculos'
        }
    },

    // API real da empresa (WC Hub · https://wchub.com.br/documentacao)
    // Hoje usada para: clientes (somente leitura) e consulta de etiquetas na Calibração.
    // ATENÇÃO: a chave fica dentro do app instalado. Use uma chave exclusiva do app,
    // que possa ser revogada no WC Hub se o aparelho for perdido.
    WCHUB: {
        BASE_URL: 'https://wqtcxgedpelbvcasasuv.supabase.co/functions/v1/api',
        API_KEY: 'wc_f3d7b6c78af2133ab01f258dec7e76c19deac41a50c57bd65ab95f381b78f748',
        TIMEOUT_MS: 15000,
        CLIENTES_REAIS: true,          // menu Clientes lê da API (somente leitura)
        CACHE_CLIENTES_MIN: 5          // reaproveita a lista por alguns minutos
    },

    // Latência simulada do mock (ms), para os loaders aparecerem como no real
    MOCK_LATENCY: [120, 320],

    // Leitor RFID
    RFID: {
        DEFAULT_MODE: 'hid',         // simulated | hid | ble | native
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
