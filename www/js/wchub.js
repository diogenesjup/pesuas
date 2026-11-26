/**
 * Cliente HTTP da API da empresa (WC Hub).
 * Documentação: https://wchub.com.br/documentacao
 *
 * Só transporte e cache: as regras do app (peças, sessões, perfis) ficam em js/api.js.
 */
window.WCHub = (function () {
    const cfg = CONFIG.WCHUB;
    const mem = {};   // cache em memória: { chave: { at, data } }

    class WCHubError extends Error {
        constructor(message, status, code, detalhes) { super(message); this.status = status; this.code = code; this.detalhes = detalhes; }
        get offline() { return this.code === 'network' || this.code === 'timeout'; }
    }

    const qs = params => Object.entries(params || {})
        .filter(([, v]) => v !== undefined && v !== null && v !== '')
        .map(([k, v]) => encodeURIComponent(k) + '=' + encodeURIComponent(v)).join('&');

    async function request(method, path, params, body) {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), cfg.TIMEOUT_MS);
        const q = qs(params);
        try {
            const res = await fetch(cfg.BASE_URL + '/' + path + (q ? '?' + q : ''), {
                method,
                headers: Object.assign({ 'x-api-key': cfg.API_KEY, 'Accept': 'application/json' },
                    body !== undefined ? { 'Content-Type': 'application/json' } : {}),
                body: body !== undefined ? JSON.stringify(body) : undefined,
                signal: ctrl.signal
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || data.error) {
                const e = data.error || {};
                const msg = res.status === 401 ? 'Chave da API inválida ou revogada.'
                    : (e.detalhes && e.detalhes.length ? e.mensagem + ': ' + e.detalhes.join('; ') : e.mensagem) || 'Erro ' + res.status + ' na API.';
                throw new WCHubError(msg, res.status, e.codigo, e.detalhes);
            }
            return data;
        } catch (e) {
            if (e instanceof WCHubError) throw e;
            if (e.name === 'AbortError') throw new WCHubError('A API demorou para responder.', 0, 'timeout');
            throw new WCHubError('Sem conexão com a API da Water Clean.', 0, 'network');
        } finally { clearTimeout(timer); }
    }

    const get = (path, params) => request('GET', path, params);
    const post = (path, body) => request('POST', path, null, body);
    const patch = (path, body) => request('PATCH', path, null, body);
    const del = path => request('DELETE', path);

    /** Busca todas as páginas de um recurso. */
    async function all(path, params) {
        const list = [];
        for (let offset = 0; offset < 50000;) {
            const r = await get(path, Object.assign({ limit: 1000 }, params, { offset }));
            list.push.apply(list, r.data);
            offset += r.data.length;
            if (!r.data.length || offset >= r.total) break;
        }
        return list;
    }

    /**
     * Lista com cache: usa a memória por `ttlMin` minutos e, sem internet,
     * a última cópia salva no aparelho (marcada como offline).
     */
    async function cached(key, ttlMin, loader, force) {
        const m = mem[key];
        if (!force && m && Date.now() - m.at < ttlMin * 60000) return m.data;
        try {
            const data = await loader();
            mem[key] = { at: Date.now(), data, offline: false };
            Store.write('cache.' + key, { at: Date.now(), data });
            return data;
        } catch (e) {
            const saved = Store.read('cache.' + key, null);
            if (!saved || !(e instanceof WCHubError) || !e.offline) throw e;
            mem[key] = { at: saved.at, data: saved.data, offline: true, erro: e.message };
            return saved.data;
        }
    }
    const cacheInfo = key => mem[key] ? { at: mem[key].at, offline: !!mem[key].offline, erro: mem[key].erro } : null;
    const invalidate = key => { delete mem[key]; };

    // ---------------------------------------------------------------- recursos usados pelo app

    function mapCliente(c) {
        return {
            id: c.id, codigo: '', nome: (c.nome || '').trim(), razao: '',
            tipo: c.tipo || '', contato: c.contato || '', endereco: c.endereco || '',
            situacao: c.status === 'ativo' ? 'ativo' : 'inativo', statusApi: c.status,
            modoPrecificacao: c.modo_precificacao || null,
            valorKg: c.valor_venda_kg, valorPeca: c.valor_venda_peca, pesoPeca: c.peso_peca,
            criadoEm: c.created_at ? Date.parse(c.created_at) : null,
            atualizadoEm: c.updated_at ? Date.parse(c.updated_at) : null,
            origem: 'api'
        };
    }

    const clientes = force => cached('clientes', cfg.CACHE_CLIENTES_MIN, async () =>
        (await all('clientes', { order: 'nome.asc' })).map(mapCliente), force);

    const colaboradores = force => cached('colaboradores', 10, () =>
        all('colaboradores', { select: 'id,nome,cargo,setor,telefone,status,matricula' }), force);

    /** Todas as leituras de peças (cadastros + coletas). */
    const leituras = force => cached('leituras', 1, () =>
        all('leituras_pecas', { order: 'created_at.asc' }), force);

    async function ping() {
        const t0 = performance.now();
        const h = await get('health');
        return Object.assign({ ms: Math.round(performance.now() - t0) }, h);
    }

    return {
        WCHubError, get, post, patch, del, all,
        clientes, colaboradores, leituras, ping, mapCliente,
        cacheInfo, invalidate,
        clientesInfo: () => cacheInfo('clientes')
    };
})();
