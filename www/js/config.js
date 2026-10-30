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

    // Latência simulada do mock (ms), para os loaders aparecerem como no real
    MOCK_LATENCY: [120, 320],

    // Leitor RFID
    RFID: {
        DEFAULT_MODE: 'simulated',   // simulated | hid | ble | native
        HID_TERMINATOR: 'Enter',
        // UUIDs BLE a confirmar com o fabricante do leitor R12
        BLE_SERVICE_UUID: null,
        BLE_NOTIFY_CHAR_UUID: null
    },

    STORAGE_PREFIX: 'wc.'
};
