/**
 * Camada de acesso a dados.
 *
 * Todas as telas usam somente `Api.*` (sempre assíncrono). Em DEMO_MODE as
 * chamadas são atendidas pelo mock local (Store + massa fake); caso contrário
 * vão para a API REST definida em CONFIG.API.
 *
 * Contrato esperado da API real (sugestão — ajustar quando for definida):
 *   POST {LOGIN}            { email, senha }        -> { token, user: { id, nome, email } }
 *   POST {FORGOT}           { email }               -> { ok }
 *   GET  {ME} / PUT {ME}                            -> user
 *   GET  {CLIENTES}  POST/PUT {CLIENTES}/:id        -> cliente[] / cliente
 *   GET  {PECAS}     POST/PUT/DELETE {PECAS}/:id    -> peca[] / peca
 *   GET  {SESSOES}   POST {SESSOES}                 -> sessao[] / sessao
 *   POST {SESSOES}/:id/eventos  { eventos: [] }
 *   POST {SESSOES}/:id/concluir | /cancelar
 *   GET  {ETIQUETAS_SEM_VINCULO}
 *   POST {VINCULOS}  { pecaId, epc, tid, substituir }
 */
window.Api = (function () {

    const E = CONFIG.API.ENDPOINTS;
    const clone = o => o === undefined ? undefined : JSON.parse(JSON.stringify(o));

    class ApiError extends Error {
        constructor(message, status, code) { super(message); this.status = status; this.code = code; }
    }

    // ------------------------------------------------------------------ HTTP real
    async function http(method, path, body) {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), CONFIG.API.TIMEOUT_MS);
        const auth = Store.read('auth', null);
        try {
            const res = await fetch(CONFIG.API.BASE_URL + path, {
                method,
                headers: Object.assign(
                    { 'Content-Type': 'application/json', 'Accept': 'application/json' },
                    auth && auth.token ? { 'Authorization': 'Bearer ' + auth.token } : {}
                ),
                body: body ? JSON.stringify(body) : undefined,
                signal: ctrl.signal
            });
            const data = await res.json().catch(() => ({}));
            if (res.status === 401) { Api.events.emit('unauthorized'); }
            if (!res.ok) throw new ApiError(data.message || 'Erro ao comunicar com o servidor.', res.status, data.code);
            return data;
        } catch (e) {
            if (e instanceof ApiError) throw e;
            if (e.name === 'AbortError') throw new ApiError('O servidor demorou para responder.', 0, 'timeout');
            throw new ApiError('Sem conexão com o servidor.', 0, 'network');
        } finally { clearTimeout(timer); }
    }

    const qs = o => {
        const p = Object.entries(o || {}).filter(([, v]) => v !== undefined && v !== null && v !== '');
        return p.length ? '?' + p.map(([k, v]) => encodeURIComponent(k) + '=' + encodeURIComponent(v)).join('&') : '';
    };

    // ------------------------------------------------------------------ Mock
    const latency = () => U.sleep(U.rand(CONFIG.MOCK_LATENCY[0], CONFIG.MOCK_LATENCY[1]));
    const db = () => Store.db;
    const persist = () => Store.save();

    function currentUser() { const a = Store.read('auth', null); return a ? a.user : null; }

    function addUnlinked(epc, tid, ts, sessaoId) {
        const list = db().etiquetasSemVinculo;
        const ex = list.find(x => x.epc === epc);
        if (ex) { ex.ultimaLeitura = ts; ex.leituras++; ex.sessaoId = sessaoId; }
        else list.unshift({ epc, tid: tid || null, primeiraLeitura: ts, ultimaLeitura: ts, sessaoId, leituras: 1 });
    }

    const mock = {
        // ---- auth
        async login(email, senha) {
            await latency();
            const u = db().users.find(x => x.email.toLowerCase() === String(email).trim().toLowerCase());
            if (!u || u.senha !== senha) throw new ApiError('E-mail ou senha inválidos.', 401, 'invalid_credentials');
            const user = { id: u.id, nome: u.nome, email: u.email };
            return { token: 'demo.' + U.uid('tk'), user };
        },
        async forgot(email) {
            await latency();
            return { ok: true, message: 'Se o e-mail estiver cadastrado, você receberá as instruções em instantes.' };
        },
        async updateMe(data) {
            await latency();
            const me = currentUser();
            const u = db().users.find(x => x.id === me.id);
            if (u) { u.nome = data.nome; persist(); }
            return { id: me.id, nome: data.nome, email: me.email };
        },

        // ---- clientes
        async clientes() {
            await latency();
            const counts = U.groupBy(db().pecas, p => p.clienteId);
            return clone(db().clientes.map(c => Object.assign({}, c, { totalPecas: (counts[c.id] || []).length })));
        },
        async cliente(id) {
            await latency();
            const c = db().clientes.find(x => x.id === id);
            if (!c) throw new ApiError('Cliente não encontrado.', 404);
            return clone(c);
        },
        async saveCliente(data) {
            await latency();
            const list = db().clientes;
            if (list.some(c => c.codigo.toUpperCase() === data.codigo.toUpperCase() && c.id !== data.id))
                throw new ApiError('Já existe um cliente com o código ' + data.codigo + '.', 409);
            let c;
            if (data.id) { c = list.find(x => x.id === data.id); Object.assign(c, data); }
            else { c = Object.assign({ id: U.uid('c'), criadoEm: Date.now() }, data); list.push(c); }
            persist();
            return clone(c);
        },

        // ---- peças
        async pecas() { await latency(); return clone(db().pecas); },
        async peca(id) {
            await latency();
            const p = db().pecas.find(x => x.id === id);
            if (!p) throw new ApiError('Peça não encontrada.', 404);
            return clone(p);
        },
        async savePeca(data) {
            await latency();
            const list = db().pecas;
            if (list.some(p => p.codigo.toUpperCase() === data.codigo.toUpperCase() && p.id !== data.id))
                throw new ApiError('Já existe uma peça com o código ' + data.codigo + '.', 409);
            let p;
            if (data.id) { p = list.find(x => x.id === data.id); Object.assign(p, data, { atualizadoEm: Date.now() }); }
            else { p = Object.assign({ id: U.uid('p'), epc: null, tid: null, criadoEm: Date.now(), atualizadoEm: Date.now() }, data); list.push(p); }
            persist();
            return clone(p);
        },
        async removePeca(id) {
            await latency();
            db().pecas = db().pecas.filter(p => p.id !== id);
            persist();
            return { ok: true };
        },

        // ---- etiquetas
        async etiquetasSemVinculo() {
            await latency();
            const linked = new Set(db().pecas.filter(p => p.epc).map(p => p.epc));
            db().etiquetasSemVinculo = db().etiquetasSemVinculo.filter(x => !linked.has(x.epc));
            return clone(db().etiquetasSemVinculo);
        },
        async vincular({ pecaId, epc, tid, substituir }) {
            await latency();
            const p = db().pecas.find(x => x.id === pecaId);
            if (!p) throw new ApiError('Peça não encontrada.', 404);
            const outra = db().pecas.find(x => x.epc === epc && x.id !== pecaId);
            if (outra) throw new ApiError('Esta etiqueta já está vinculada à peça ' + outra.codigo + '.', 409, 'tag_in_use');
            if (p.epc && p.epc !== epc && !substituir) throw new ApiError('A peça já possui etiqueta.', 409, 'piece_has_tag');
            const anterior = p.epc;
            p.epc = epc; p.tid = tid || null; p.atualizadoEm = Date.now();
            db().etiquetasSemVinculo = db().etiquetasSemVinculo.filter(x => x.epc !== epc);
            const u = currentUser();
            db().vinculos.unshift({ id: U.uid('v'), pecaId, epc, tid: tid || null, anterior, ts: Date.now(), operadorNome: u ? u.nome : '' });
            persist();
            return clone(p);
        },

        // ---- sessões
        async sessoes() { await latency(); return clone(db().sessoes.slice().sort((a, b) => b.inicio - a.inicio)); },
        async sessao(id) {
            await latency();
            const s = db().sessoes.find(x => x.id === id);
            if (!s) throw new ApiError('Sessão não encontrada.', 404);
            return clone(s);
        },
        async sessaoAtiva() {
            const id = db().activeSessionId;
            if (!id) return null;
            const s = db().sessoes.find(x => x.id === id && x.status === 'em_andamento');
            return s ? clone(s) : null;
        },
        async criarSessao(data) {
            await latency();
            if (db().activeSessionId) {
                const ativa = db().sessoes.find(x => x.id === db().activeSessionId && x.status === 'em_andamento');
                if (ativa) throw new ApiError('Já existe uma sessão em andamento (#' + ativa.numero + ').', 409, 'active_session');
            }
            const u = currentUser();
            db().seq.sessao++;
            const s = Object.assign({
                id: U.uid('s'), numero: db().seq.sessao,
                operadorId: u.id, operadorNome: u.nome,
                inicio: Date.now(), fim: null, status: 'em_andamento',
                eventos: [], movimentos: []
            }, data);
            db().sessoes.push(s);
            db().activeSessionId = s.id;
            persist();
            return clone(s);
        },
        async registrarEventos(id, eventos) {
            const s = db().sessoes.find(x => x.id === id);
            if (!s || s.status !== 'em_andamento') throw new ApiError('Sessão não está em andamento.', 409);
            s.eventos.push.apply(s.eventos, eventos);
            persist();
            return { ok: true, total: s.eventos.length };
        },
        async concluirSessao(id, observacoes) {
            await latency();
            const s = db().sessoes.find(x => x.id === id);
            if (!s) throw new ApiError('Sessão não encontrada.', 404);
            const idx = Store.index();
            const sum = DOMAIN.summarize(s, idx);
            const alvo = DOMAIN.operacao(s.operacao).etapa;
            s.movimentos = [];
            if (alvo) {
                sum.reconhecidas.forEach(r => {
                    if (r.divergencia === 'outro_cliente') return;
                    const p = idx.byId.get(r.peca.id);
                    if (p.status !== alvo) {
                        s.movimentos.push({ pecaId: p.id, de: p.status, para: alvo });
                        p.status = alvo; p.atualizadoEm = Date.now();
                    }
                });
            }
            sum.semCadastro.forEach(r => addUnlinked(r.epc, r.tid, r.ts, s.id));
            s.status = 'concluida'; s.fim = Date.now();
            if (observacoes !== undefined) s.observacoes = observacoes;
            db().activeSessionId = null;
            persist();
            return clone(s);
        },
        async cancelarSessao(id) {
            await latency();
            const s = db().sessoes.find(x => x.id === id);
            if (s) { s.status = 'cancelada'; s.fim = Date.now(); }
            db().activeSessionId = null;
            persist();
            return { ok: true };
        }
    };

    // ------------------------------------------------------------------ Remoto
    const remote = {
        login: (email, senha) => http('POST', E.LOGIN, { email, senha }),
        forgot: email => http('POST', E.FORGOT, { email }),
        updateMe: data => http('PUT', E.ME, data),
        clientes: () => http('GET', E.CLIENTES),
        cliente: id => http('GET', E.CLIENTES + '/' + id),
        saveCliente: d => d.id ? http('PUT', E.CLIENTES + '/' + d.id, d) : http('POST', E.CLIENTES, d),
        pecas: f => http('GET', E.PECAS + qs(f)),
        peca: id => http('GET', E.PECAS + '/' + id),
        savePeca: d => d.id ? http('PUT', E.PECAS + '/' + d.id, d) : http('POST', E.PECAS, d),
        removePeca: id => http('DELETE', E.PECAS + '/' + id),
        etiquetasSemVinculo: () => http('GET', E.ETIQUETAS_SEM_VINCULO),
        vincular: d => http('POST', E.VINCULOS, d),
        sessoes: f => http('GET', E.SESSOES + qs(f)),
        sessao: id => http('GET', E.SESSOES + '/' + id),
        sessaoAtiva: () => http('GET', E.SESSOES + '/ativa').catch(() => null),
        criarSessao: d => http('POST', E.SESSOES, d),
        registrarEventos: (id, eventos) => http('POST', E.SESSOES + '/' + id + '/eventos', { eventos }),
        concluirSessao: (id, observacoes) => http('POST', E.SESSOES + '/' + id + '/concluir', { observacoes }),
        cancelarSessao: id => http('POST', E.SESSOES + '/' + id + '/cancelar')
    };

    const impl = () => CONFIG.DEMO_MODE ? mock : remote;

    // Pequeno event bus para avisos globais (ex.: token expirado)
    const listeners = {};
    const events = {
        on(ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); },
        emit(ev, data) { (listeners[ev] || []).forEach(fn => fn(data)); }
    };

    const Api = {
        ApiError, events,
        auth: {
            async login(email, senha) {
                const res = await impl().login(email, senha);
                Store.write('auth', { token: res.token, user: res.user, at: Date.now() });
                return res.user;
            },
            forgot: email => impl().forgot(email),
            logout() { Store.write('auth', null); },
            user: () => currentUser(),
            async updateMe(data) {
                const user = await impl().updateMe(data);
                const a = Store.read('auth', {}); a.user = user; Store.write('auth', a);
                return user;
            }
        },
        clientes: {
            // Clientes vêm da API real (WC Hub), somente leitura; totalPecas conta as peças do app
            async list(force) {
                if (!CONFIG.WCHUB.CLIENTES_REAIS) return impl().clientes();
                const list = await WCHub.clientes(force);
                const counts = U.groupBy(Store.db.pecas, p => p.clienteId);
                return clone(list.map(c => Object.assign({}, c, { totalPecas: (counts[c.id] || []).length })));
            },
            async get(id) {
                if (!CONFIG.WCHUB.CLIENTES_REAIS) return impl().cliente(id);
                const c = (await Api.clientes.list()).find(x => x.id === id);
                if (!c) throw new ApiError('Cliente não encontrado na API.', 404);
                return c;
            },
            save: d => CONFIG.WCHUB.CLIENTES_REAIS
                ? Promise.reject(new ApiError('Clientes são cadastrados no sistema da Water Clean (WC Hub).', 405))
                : impl().saveCliente(d)
        },
        pecas: {
            list: f => impl().pecas(f),
            get: id => impl().peca(id),
            save: d => impl().savePeca(d),
            remove: id => impl().removePeca(id)
        },
        etiquetas: {
            semVinculo: () => impl().etiquetasSemVinculo(),
            vincular: d => impl().vincular(d)
        },
        sessoes: {
            list: f => impl().sessoes(f),
            get: id => impl().sessao(id),
            ativa: () => impl().sessaoAtiva(),
            criar: d => impl().criarSessao(d),
            eventos: (id, evs) => impl().registrarEventos(id, evs),
            concluir: (id, obs) => impl().concluirSessao(id, obs),
            cancelar: id => impl().cancelarSessao(id)
        },

        /** Carrega tudo que telas de agregação precisam (dashboard, relatórios, histórico). */
        async snapshot() {
            const [clientes, pecas, sessoes, semVinculo] = await Promise.all([
                Api.clientes.list(), Api.pecas.list(), Api.sessoes.list(), Api.etiquetas.semVinculo()
            ]);
            const byEpc = new Map(), byId = new Map(), cli = new Map();
            pecas.forEach(p => { byId.set(p.id, p); if (p.epc) byEpc.set(p.epc, p); });
            clientes.forEach(c => cli.set(c.id, c));
            const idx = { byEpc, byId, clientes: cli };
            sessoes.forEach(s => { s.resumo = DOMAIN.summarize(s, idx); });
            return { clientes, pecas, sessoes, semVinculo, idx };
        }
    };

    return Api;
})();
