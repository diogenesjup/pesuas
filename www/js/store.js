/**
 * Persistência local (localStorage).
 * No modo demonstração é o "banco de dados" do app. Com a API real, pode
 * continuar servindo como cache offline e para a sessão de leitura em andamento.
 */
window.Store = (function () {
    const P = CONFIG.STORAGE_PREFIX;
    const DB_KEY = P + 'db';
    let db = null;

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

    function load() {
        if (db) return db;
        try { db = JSON.parse(localStorage.getItem(DB_KEY)); } catch (e) { db = null; }
        if (!db || db.version !== 2) { db = SEED.build(); save(); }
        return db;
    }
    function save() {
        try { localStorage.setItem(DB_KEY, JSON.stringify(db)); } catch (e) { console.warn('Store.save', e); }
    }
    function reset() { db = SEED.build(); save(); return db; }

    function index() {
        const d = load();
        const byEpc = new Map(), byId = new Map(), clientes = new Map();
        d.pecas.forEach(p => { byId.set(p.id, p); if (p.epc) byEpc.set(p.epc, p); });
        d.clientes.forEach(c => clientes.set(c.id, c));
        return { byEpc, byId, clientes };
    }

    return {
        get db() { return load(); },
        load, save, reset, read, write, index
    };
})();
