/**
 * Cliente HTTP da API da empresa (WC Hub).
 * Documentação: https://wchub.com.br/documentacao
 *
 * Só transporte, sessão do operador e cache: as regras do app ficam em js/api.js.
 *   x-api-key        chave da integração (toda chamada)
 *   x-usuario-token  token do operador logado (obrigatório para gravar leituras)
 */
window.WCHub = (function () {
    const cfg = CONFIG.WCHUB;
    const mem = {};   // cache em memória: { chave: { at, data } }

    class WCHubError extends Error {
        constructor(message, status, code, detalhes) { super(message); this.status = status; this.code = code; this.detalhes = detalhes; }
        get offline() { return this.code === 'network' || this.code === 'timeout'; }
    }

    const listeners = {};
    const events = {
        on(ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); },
        emit(ev, data) { (listeners[ev] || []).forEach(fn => fn(data)); }
    };

    const qs = params => Object.entries(params || {})
        .filter(([, v]) => v !== undefined && v !== null && v !== '')
        .map(([k, v]) => encodeURIComponent(k) + '=' + encodeURIComponent(v)).join('&');

    // ---------------------------------------------------------------- sessão do operador
    const sessao = () => Store.read('auth', null);

    function guardarSessao(data) {
        const atual = sessao() || {};
        Store.write('auth', Object.assign({}, atual, {
            access_token: data.access_token,
            refresh_token: data.refresh_token || atual.refresh_token,
            expires_at: data.expires_at || (data.expires_in ? Math.floor(Date.now() / 1000) + data.expires_in : null),
            usuario: data.usuario || atual.usuario,
            at: Date.now()
        }));
    }

    let renovando = null;
    /** Renova o token com o refresh_token. Retorna false se a sessão não puder ser renovada. */
    function renovar() {
        if (renovando) return renovando;
        const s = sessao();
        if (!s || !s.refresh_token) return Promise.resolve(false);
        renovando = request('POST', 'refresh', null, { refresh_token: s.refresh_token }, { semToken: true, semRenovar: true })
            .then(r => { guardarSessao(r.data); return true; })
            .catch(e => { if (e.offline) throw e; return false; })
            .finally(() => { renovando = null; });
        return renovando;
    }

    async function tokenValido() {
        const s = sessao();
        if (!s || !s.access_token) return null;
        if (s.expires_at && s.expires_at - Date.now() / 1000 < 60) {
            try { if (!(await renovar())) { events.emit('sessao_expirada'); return null; } }
            catch (e) { return s.access_token; }   // sem internet: tenta com o token atual
        }
        return sessao().access_token;
    }

    // ---------------------------------------------------------------- requisição
    async function request(method, path, params, body, opts) {
        opts = opts || {};
        const token = opts.semToken ? null : await tokenValido();
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), cfg.TIMEOUT_MS);
        const q = qs(params);
        try {
            const headers = { 'x-api-key': cfg.API_KEY, 'Accept': 'application/json' };
            if (token) headers['x-usuario-token'] = token;
            if (body !== undefined && body !== null) headers['Content-Type'] = 'application/json';
            const res = await fetch(cfg.BASE_URL + '/' + path + (q ? '?' + q : ''), {
                method, headers,
                body: body !== undefined && body !== null ? JSON.stringify(body) : undefined,
                signal: ctrl.signal
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || data.error) {
                const e = data.error || {};
                // token vencido: renova uma vez e repete
                if (res.status === 401 && token && !opts.semRenovar && /sessao_expirada|token|nao_autenticado/.test(e.codigo || '')) {
                    clearTimeout(timer);
                    if (await renovar()) return request(method, path, params, body, Object.assign({}, opts, { semRenovar: true }));
                    events.emit('sessao_expirada');
                }
                const msg = res.status === 401 && !token && !opts.semToken ? 'Entre novamente para continuar.'
                    : (e.detalhes && e.detalhes.length ? (e.mensagem || 'Erro') + ': ' + e.detalhes.join('; ') : e.mensagem) || 'Erro ' + res.status + ' na API.';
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

    /** Cadastro de peças (cada peça pertence a um cliente). */
    const pecas = force => cached('pecas', 1, () => all('pecas', { order: 'nome.asc' }), force);

    /** Todas as leituras de peças (vínculos de etiqueta + coletas). */
    const leituras = force => cached('leituras', 1, () => all('leituras_pecas', { order: 'created_at.asc' }), force);

    async function ping() {
        const t0 = performance.now();
        const h = await get('health');
        return Object.assign({ ms: Math.round(performance.now() - t0) }, h);
    }

    // ---------------------------------------------------------------- login
    async function login(identificador, senha) {
        const r = await request('POST', 'login', null, { identificador, senha }, { semToken: true, semRenovar: true });
        Store.write('auth', null);
        guardarSessao(r.data);
        return r.data;
    }

    return {
        WCHubError, events, get, post, patch, del, all,
        clientes, pecas, leituras, ping, mapCliente,
        login, renovar, sessao, guardarSessao,
        cacheInfo, invalidate,
        clientesInfo: () => cacheInfo('clientes')
    };
})();
