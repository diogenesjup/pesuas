/**
 * Persistência local (localStorage).
 * Os dados vêm da API (WC Hub). Aqui ficam só:
 *   - preferências (modo do leitor, filtros…)
 *   - a sessão de leitura em andamento (enviada à API ao concluir)
 *   - a fila de envios que falharam por falta de internet
 *   - cópias para uso offline (clientes, peças)
 */
window.Store = (function () {
    const P = CONFIG.STORAGE_PREFIX;

    function read(key, fallback) {
        try {
            const v = localStorage.getItem(P + key);
            return v ? JSON.parse(v) : fallback;
        } catch (e) { return fallback; }
    }
    function write(key, value) {
        try {
            if (value === null || value === undefined) localStorage.removeItem(P + key);
            else localStorage.setItem(P + key, JSON.stringify(value));
        } catch (e) { console.warn('Store.write', e); }
    }

    /** Índice síncrono das peças já carregadas da API (usado por leitor/sessão em tempo real). */
    function index() { return Api.indexSync(); }

    // limpa o banco fake de versões anteriores do app
    try { localStorage.removeItem(P + 'db'); } catch (e) { }

    return { read, write, index };
})();
