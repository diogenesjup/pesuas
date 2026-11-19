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

    /**
     * A massa de demonstração foi criada com clientes fictícios (c1, c2, c3…).
     * Quando os clientes passam a vir da API, as peças e sessões de demonstração
     * são redistribuídas entre clientes reais, para as telas continuarem coerentes.
     */
    function remapDemoClientes(apiClientes) {
        const d = load();
        if (d.clientesRemapeados || !apiClientes || !apiClientes.length) return;
        const ativos = apiClientes.filter(c => c.situacao === 'ativo');
        const usados = new Set();
        const escolher = re => {
            const c = ativos.find(x => !usados.has(x.id) && re.test(x.nome + ' ' + x.tipo)) || ativos.find(x => !usados.has(x.id));
            if (c) usados.add(c.id);
            return c;
        };
        const mapa = {
            c1: escolher(/hotel|ibis|novotel|pousada/i),
            c2: escolher(/hospital|cl[ií]nica|humap|sa[uú]de/i),
            c3: escolher(/restaurante|buffet|goma|ind[uú]stria/i)
        };
        const prefixo = nome => {
            const p = String(nome).normalize('NFD').replace(/[^A-Za-z0-9 ]/g, '').trim().split(/\s+/).filter(Boolean);
            return ((p[0] || 'X')[0] + ((p[1] || p[0] || 'X')[p[1] ? 0 : 1] || 'X')).toUpperCase();
        };
        const prefixos = {}, emUso = new Set();
        Object.keys(mapa).forEach(k => {
            if (!mapa[k]) return;
            let pf = prefixo(mapa[k].nome), n = 2;
            while (emUso.has(pf)) pf = pf.slice(0, 2) + n++;
            emUso.add(pf); prefixos[k] = pf;
        });
        d.pecas.forEach(p => {
            const c = mapa[p.clienteId];
            if (!c) return;
            p.codigo = p.codigo.replace(/^[A-Z0-9]+-/, prefixos[p.clienteId] + '-');
            p.clienteId = c.id;
        });
        d.sessoes.forEach(s => { if (mapa[s.clienteId]) s.clienteId = mapa[s.clienteId].id; });
        d.clientesRemapeados = true;
        save();
    }

    return {
        get db() { return load(); },
        load, save, reset, read, write, index, remapDemoClientes
    };
})();
