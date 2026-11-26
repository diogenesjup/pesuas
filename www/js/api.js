/**
 * Regras de dados do app sobre a API da Water Clean (WC Hub).
 *
 * Como cada conceito do app vive na API:
 *   Usuários   -> /colaboradores ativos. Login e senha = celular cadastrado (provisório).
 *                 Admin = regra de cargo/setor em CONFIG.AUTH (a API não tem perfil).
 *   Clientes   -> /clientes (somente leitura).
 *   Peças      -> /leituras_pecas com etapa "cadastro": código da etiqueta, cliente, tipo
 *                 e os dados da peça em dados_extras.peca. (O /pecas da API é um catálogo de
 *                 preços e não aceita etiqueta nem cliente.)
 *   Coletas    -> /leituras_pecas com a etapa da operação (entrada, lavagem, dobra…).
 *   Sessões    -> as coletas de uma sessão compartilham o mesmo "lote"; os dados da
 *                 sessão vão em dados_extras.sessao.
 *   Não cadastradas -> coletas cujo código não tem cadastro (aparecem em vermelho).
 *
 * As telas usam só `Api.*` e recebem os objetos no formato de sempre
 * (peça, sessão, cliente), então nada nelas depende do formato da API.
 */
window.Api = (function () {

    const APP = 'rfid-wc';
    const clone = o => o === undefined ? undefined : JSON.parse(JSON.stringify(o));

    class ApiError extends Error {
        constructor(message, status, code) { super(message); this.status = status; this.code = code; }
    }

    const listeners = {};
    const events = {
        on(ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); },
        emit(ev, data) { (listeners[ev] || []).forEach(fn => fn(data)); }
    };

    // ================================================================== usuários

    /** Celular só com dígitos, com DDD e o 9 na frente (11 dígitos), sem o 55. */
    function normPhone(s) {
        let d = String(s || '').replace(/\D/g, '');
        if ((d.length === 12 || d.length === 13) && d.startsWith('55')) d = d.slice(2);
        if (d.length === 10 && /[6-9]/.test(d[2])) d = d.slice(0, 2) + '9' + d.slice(2);
        return d;
    }

    const titleCase = s => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim()
        .replace(/(^|\s)(\S)/g, (m, sp, ch) => sp + ch.toUpperCase())
        .replace(/\s(De|Da|Do|Dos|Das|E)\s/g, m => m.toLowerCase());

    function isAdmin(c) {
        const A = CONFIG.AUTH;
        if (A.ADMIN_TELEFONES.map(normPhone).includes(normPhone(c.telefone))) return true;
        return A.ADMIN_CARGOS.test(c.cargo || '') || A.ADMIN_SETORES.test(c.setor || '');
    }

    function toUser(c) {
        const admin = isAdmin(c);
        return {
            id: c.id, nome: titleCase(c.nome), telefone: normPhone(c.telefone),
            cargo: titleCase(c.cargo), setor: c.setor || '', matricula: c.matricula || null,
            admin, perfil: admin ? 'Administrador' : 'Operador'
        };
    }

    const currentUser = () => { const a = Store.read('auth', null); return a ? a.user : null; };

    function requireAdmin() {
        const u = currentUser();
        if (!u || !u.admin) throw new ApiError('Somente administradores podem cadastrar ou alterar peças.', 403, 'forbidden');
        return u;
    }

    // ================================================================== peças (a partir das leituras)

    let lastIdx = { byEpc: new Map(), byId: new Map(), clientes: new Map() };
    let lastLeituras = [];

    const ts = l => Date.parse(l.lido_em || l.created_at) || 0;
    const ex = l => (l.dados_extras && typeof l.dados_extras === 'object') ? l.dados_extras : {};

    function pecaFromCadastro(l) {
        const x = ex(l), p = x.peca || {};
        const nome = p.nome || l.tipo_peca || 'Peça';
        return {
            id: l.id, epc: l.codigo, tid: x.tid || null,
            codigo: nome, nome,
            tipo: l.tipo_peca || 'Outro', clienteId: l.cliente_id || null,
            descricao: p.descricao || '', tamanho: p.tamanho || '', cor: p.cor || '', modelo: p.modelo || '',
            conservacao: p.conservacao || 'Boa', observacoes: l.observacoes || '',
            status: 'cadastrada', ultimaLeitura: null,
            criadoEm: ts(l), cadastradoPor: x.cadastradoPor ? x.cadastradoPor.nome : null
        };
    }

    function buildPecas(leituras) {
        const byEpc = new Map();
        leituras.filter(l => l.etapa === 'cadastro').sort((a, b) => ts(a) - ts(b))
            .forEach(l => byEpc.set(l.codigo, pecaFromCadastro(l)));
        leituras.filter(l => l.etapa !== 'cadastro').sort((a, b) => ts(a) - ts(b)).forEach(l => {
            const p = byEpc.get(l.codigo);
            if (!p) return;
            const st = DOMAIN.ETAPA_API[l.etapa];
            if (st) p.status = st;
            p.ultimaLeitura = ts(l);
        });
        const byId = new Map();
        byEpc.forEach(p => byId.set(p.id, p));
        return { byEpc, byId };
    }

    async function loadPecas(force) {
        const leituras = await WCHub.leituras(force);
        lastLeituras = leituras;
        const { byEpc, byId } = buildPecas(leituras);
        lastIdx = Object.assign({}, lastIdx, { byEpc, byId });
        return Array.from(byEpc.values());
    }

    const leitorNome = () => 'App RFID-WC · R12';

    // ================================================================== sessões

    const novoLote = () => {
        const d = new Date(), p = n => String(n).padStart(2, '0');
        return 'SES-' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds())
            + '-' + Math.random().toString(36).slice(2, 6).toUpperCase();
    };
    const numeroDe = lote => String(lote || '').split('-').pop().slice(-4).toUpperCase() || '—';
    const isoDate = t => { const d = new Date(t), p = n => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); };

    function sessionsFromLeituras(leituras) {
        const groups = new Map();
        leituras.filter(l => l.etapa !== 'cadastro').forEach(l => {
            const key = l.lote || ('DIA-' + (l.data || isoDate(ts(l))) + '-' + (l.etapa || 'leitura'));
            if (!groups.has(key)) groups.set(key, []);
            groups.get(key).push(l);
        });
        const list = [];
        groups.forEach((recs, lote) => {
            recs.sort((a, b) => ts(a) - ts(b));
            const meta = Object.assign({}, ...recs.map(r => ex(r).sessao || {}));
            const op = meta.operacao || (DOMAIN.operacaoPorApi(recs[0].etapa) || {}).id || 'inventario';
            const eventos = [];
            recs.forEach(r => {
                const n = 1 + (+ex(r).repeticoes || 0);
                for (let i = 0; i < n; i++) eventos.push({ epc: r.codigo, tid: null, ts: ts(r), valid: true });
            });
            for (let i = 0; i < (+meta.invalidos || 0); i++) eventos.push({ epc: '', ts: ts(recs[recs.length - 1]), valid: false });
            list.push({
                id: lote, numero: meta.numero || numeroDe(lote), lote,
                operacao: op, modo: meta.modo || 'mista',
                clienteId: meta.clienteId || null, esperadas: meta.esperadas || null, local: meta.local || null,
                operadorId: meta.operador ? meta.operador.id : null,
                operadorNome: meta.operador ? meta.operador.nome : (recs[0].leitor || 'Outro sistema'),
                inicio: meta.inicio || ts(recs[0]), fim: meta.fim || ts(recs[recs.length - 1]),
                status: 'concluida', observacoes: meta.observacoes || '',
                eventos,
                movimentos: recs.filter(r => ex(r).para && ex(r).de !== ex(r).para && ex(r).cadastrada)
                    .map(r => ({ pecaId: (lastIdx.byEpc.get(r.codigo) || {}).id || ex(r).pecaRef, de: ex(r).de, para: ex(r).para })),
                origem: ex(recs[0]).app === APP ? 'app' : 'api'
            });
        });
        return list;
    }

    // ---- fila offline: lotes de coletas que não puderam ser enviados
    const fila = () => Store.read('fila', []);
    async function enviarFila() {
        const q = fila();
        if (!q.length) return { enviados: 0, restantes: 0 };
        let enviados = 0;
        const restantes = [];
        for (const item of q) {
            try {
                await WCHub.post('leituras_pecas', item.registros);
                enviados++;
            } catch (e) {
                if (e.status === 409) { enviados++; continue; }   // já foi gravado antes
                restantes.push(item);
                if (e.offline) { restantes.push.apply(restantes, q.slice(q.indexOf(item) + 1)); break; }
            }
        }
        Store.write('fila', restantes);
        const pend = Store.read('sessoesPendentes', []).filter(s => restantes.some(r => r.lote === s.id));
        Store.write('sessoesPendentes', pend);
        if (enviados) { WCHub.invalidate('leituras'); events.emit('sincronizado', { enviados }); }
        return { enviados, restantes: restantes.length };
    }

    // ================================================================== API pública

    const Api = {
        ApiError, events, normPhone,

        auth: {
            async login(login, senha) {
                const tel = normPhone(login);
                if (tel.length < 10) throw new ApiError('Informe o celular com DDD.', 400);
                const colabs = await WCHub.colaboradores(true);
                const matches = colabs.filter(c => normPhone(c.telefone) === tel);
                if (!matches.length) throw new ApiError('Celular não encontrado no cadastro de colaboradores.', 401);
                const ativos = matches.filter(c => c.status === 'ativo');
                if (!ativos.length) throw new ApiError('Este colaborador não está ativo. Fale com o RH.', 401);
                if (ativos.length > 1) throw new ApiError('Mais de um colaborador usa este celular. Fale com o RH.', 409);
                if (normPhone(senha) !== tel) throw new ApiError('Senha incorreta. Por enquanto a senha é o próprio celular.', 401);
                const user = toUser(ativos[0]);
                Store.write('auth', { user, at: Date.now() });
                return user;
            },
            logout() { Store.write('auth', null); },
            user: () => currentUser(),
            isAdmin: () => !!(currentUser() || {}).admin,
            /** Confere se o colaborador continua ativo e atualiza o perfil. */
            async refresh() {
                const u = currentUser();
                if (!u) return null;
                try {
                    const c = (await WCHub.colaboradores(true)).find(x => x.id === u.id);
                    if (!c || c.status !== 'ativo') { events.emit('unauthorized'); return null; }
                    const user = toUser(c);
                    Store.write('auth', { user, at: Date.now() });
                    return user;
                } catch (e) { return u; }   // sem internet: mantém o login
            }
        },

        clientes: {
            async list(force) {
                const list = await WCHub.clientes(force);
                lastIdx.clientes = new Map(list.map(c => [c.id, c]));
                const counts = U.groupBy(Array.from(lastIdx.byEpc.values()), p => p.clienteId);
                return clone(list.map(c => Object.assign({}, c, { totalPecas: (counts[c.id] || []).length })));
            },
            async get(id) {
                const c = (await Api.clientes.list()).find(x => x.id === id);
                if (!c) throw new ApiError('Cliente não encontrado na API.', 404);
                return c;
            }
        },

        pecas: {
            async list(force) { return clone(await loadPecas(force)); },
            async get(id) {
                await loadPecas();
                const p = lastIdx.byId.get(id);
                if (!p) throw new ApiError('Peça não encontrada.', 404);
                return clone(p);
            },
            async byEpc(epc, force) {
                await loadPecas(force);
                return clone(lastIdx.byEpc.get(U.cleanEpc(epc)) || null);
            },
            /** Cadastra (sem id) ou edita (com id) uma peça. Só admin. */
            async save(d) {
                const u = requireAdmin();
                const peca = { nome: (d.nome || '').trim(), descricao: d.descricao || '', tamanho: d.tamanho || '', cor: d.cor || '', modelo: d.modelo || '', conservacao: d.conservacao || 'Boa' };
                if (d.id) {
                    await loadPecas(true);
                    const atual = lastLeituras.find(l => l.id === d.id);
                    if (!atual) throw new ApiError('Peça não encontrada.', 404);
                    const body = {
                        cliente_id: d.clienteId, tipo_peca: d.tipo, observacoes: d.observacoes || null,
                        dados_extras: Object.assign({}, ex(atual), { peca, editadoPor: { id: u.id, nome: u.nome }, editadoEm: new Date().toISOString() })
                    };
                    if (d.epc && U.cleanEpc(d.epc) !== atual.codigo) {
                        const outra = lastIdx.byEpc.get(U.cleanEpc(d.epc));
                        if (outra && outra.id !== d.id) throw new ApiError('Esta etiqueta já está cadastrada na peça ' + outra.nome + '.', 409);
                        body.codigo = U.cleanEpc(d.epc);
                    }
                    await WCHub.patch('leituras_pecas/' + d.id, body);
                } else {
                    const epc = U.cleanEpc(d.epc);
                    if (!U.isValidEpc(epc)) throw new ApiError('Leia a etiqueta da peça antes de cadastrar.', 400);
                    await loadPecas(true);
                    const ja = lastIdx.byEpc.get(epc);
                    if (ja) throw new ApiError('Esta etiqueta já está cadastrada: ' + ja.nome + '.', 409);
                    if (!d.clienteId) throw new ApiError('Selecione o cliente dono da peça.', 400);
                    const agora = new Date();
                    await WCHub.post('leituras_pecas', {
                        codigo: epc, etapa: 'cadastro', lote: 'CADASTRO', tipo_peca: d.tipo, cliente_id: d.clienteId,
                        lido_em: agora.toISOString(), data: isoDate(agora), quantidade: 1, leitor: leitorNome(),
                        observacoes: d.observacoes || null,
                        dados_extras: { app: APP, tipo: 'cadastro', peca, tid: d.tid || null, cadastradoPor: { id: u.id, nome: u.nome } }
                    });
                }
                WCHub.invalidate('leituras');
                await loadPecas(true);
                return clone(lastIdx.byEpc.get(U.cleanEpc(d.epc)) || lastIdx.byId.get(d.id));
            },
            /** Remove o cadastro. As coletas antigas desse código passam a "não cadastradas". */
            async remove(id) {
                requireAdmin();
                await WCHub.del('leituras_pecas/' + id);
                WCHub.invalidate('leituras');
                await loadPecas(true);
                return { ok: true };
            }
        },

        etiquetas: {
            /** Procura uma etiqueta na API: cadastro da peça + coletas já registradas. */
            async consultar(epc) {
                epc = U.cleanEpc(epc);
                const peca = await Api.pecas.byEpc(epc, true);
                const coletas = lastLeituras.filter(l => l.codigo === epc && l.etapa !== 'cadastro').sort((a, b) => ts(b) - ts(a));
                let cliente = null;
                const cid = peca ? peca.clienteId : (coletas[0] && coletas[0].cliente_id);
                if (cid) { try { cliente = (await Api.clientes.list()).find(c => c.id === cid) || null; } catch (e) { } }
                return {
                    encontrada: !!peca, origem: peca ? 'cadastro' : null,
                    peca, cliente, leitura: coletas[0] || null,
                    totalLeituras: coletas.reduce((n, l) => n + 1 + (+ex(l).repeticoes || 0), 0)
                };
            },

            /** Códigos coletados que ainda não têm cadastro de peça (aparecem em vermelho). */
            async semVinculo(force) {
                await loadPecas(force);
                const map = new Map();
                lastLeituras.filter(l => l.etapa !== 'cadastro' && !lastIdx.byEpc.has(l.codigo)).forEach(l => {
                    const t = ts(l), x = ex(l);
                    const e = map.get(l.codigo) || { epc: l.codigo, tid: null, primeiraLeitura: t, ultimaLeitura: t, leituras: 0, sessaoId: l.lote, clienteId: l.cliente_id || null, etapa: l.etapa };
                    e.leituras += 1 + (+x.repeticoes || 0);
                    if (t < e.primeiraLeitura) e.primeiraLeitura = t;
                    if (t >= e.ultimaLeitura) { e.ultimaLeitura = t; e.sessaoId = l.lote; e.etapa = l.etapa; e.clienteId = l.cliente_id || e.clienteId; }
                    map.set(l.codigo, e);
                });
                return Array.from(map.values()).sort((a, b) => b.ultimaLeitura - a.ultimaLeitura);
            }
        },

        sessoes: {
            async list(force) {
                await loadPecas(force);
                const remotas = sessionsFromLeituras(lastLeituras);
                const pend = Store.read('sessoesPendentes', []).map(s => Object.assign({}, s, { pendente: true }));
                return clone(pend.concat(remotas.filter(r => !pend.some(p => p.id === r.id))).sort((a, b) => b.inicio - a.inicio));
            },
            async get(id) {
                const a = Store.read('sessaoAtiva', null);
                if (a && a.id === id) return clone(a);
                const s = (await Api.sessoes.list()).find(x => x.id === id);
                if (!s) throw new ApiError('Sessão não encontrada.', 404);
                return s;
            },
            async ativa() { return clone(Store.read('sessaoAtiva', null)); },
            async criar(data) {
                const a = Store.read('sessaoAtiva', null);
                if (a) throw new ApiError('Já existe uma sessão em andamento (#' + a.numero + ').', 409, 'active_session');
                const u = currentUser();
                const lote = novoLote();
                const s = Object.assign({
                    id: lote, lote, numero: numeroDe(lote),
                    operadorId: u.id, operadorNome: u.nome,
                    inicio: Date.now(), fim: null, status: 'em_andamento', eventos: [], movimentos: []
                }, data);
                Store.write('sessaoAtiva', s);
                return clone(s);
            },
            async eventos(id, evs) {
                const s = Store.read('sessaoAtiva', null);
                if (!s || s.id !== id) throw new ApiError('Sessão não está em andamento.', 409);
                s.eventos.push.apply(s.eventos, evs);
                Store.write('sessaoAtiva', s);
                return { ok: true, total: s.eventos.length };
            },
            /** Conclui: envia uma coleta por etiqueta lida para a API (ou guarda na fila se estiver sem internet). */
            async concluir(id, observacoes) {
                const s = Store.read('sessaoAtiva', null);
                if (!s || s.id !== id) throw new ApiError('Sessão não encontrada.', 404);
                await loadPecas(true).catch(() => { });
                const sum = DOMAIN.summarize(s, lastIdx);
                const op = DOMAIN.operacao(s.operacao);
                s.fim = Date.now();
                s.status = 'concluida';
                if (observacoes !== undefined) s.observacoes = observacoes;
                const meta = {
                    numero: s.numero, operacao: s.operacao, modo: s.modo, clienteId: s.clienteId || null, local: s.local || null,
                    operador: { id: s.operadorId, nome: s.operadorNome }, inicio: s.inicio, fim: s.fim,
                    observacoes: s.observacoes || '', invalidos: sum.invalidos
                };
                const registros = [];
                s.movimentos = [];
                sum.reconhecidas.concat(sum.semCadastro).forEach(r => {
                    const p = r.peca || null;
                    const div = r.divergencia || (p ? null : 'nao_cadastrada');
                    const para = op.etapa && p && r.divergencia !== 'outro_cliente' ? op.etapa : null;
                    if (para && p.status !== para) s.movimentos.push({ pecaId: p.id, de: p.status, para });
                    registros.push({
                        codigo: r.epc, etapa: op.api, lote: s.lote,
                        lido_em: new Date(r.ts).toISOString(), data: isoDate(r.ts), quantidade: 1, leitor: leitorNome(),
                        tipo_peca: p ? p.tipo : null,
                        cliente_id: p ? p.clienteId : (s.clienteId || null),
                        dados_extras: {
                            app: APP, tipo: 'coleta', sessao: registros.length ? meta : Object.assign({ esperadas: s.esperadas || null }, meta),
                            repeticoes: Math.max(0, r.count - 1), cadastrada: !!p, divergencia: div,
                            de: p ? p.status : null, para, pecaRef: p ? p.id : null
                        }
                    });
                });
                Store.write('sessaoAtiva', null);
                if (!registros.length) return Object.assign(clone(s), { vazia: true });

                const pedacos = [];
                for (let i = 0; i < registros.length; i += 500) pedacos.push(registros.slice(i, i + 500));
                let pendente = false;
                for (let i = 0; i < pedacos.length; i++) {
                    try { await WCHub.post('leituras_pecas', pedacos[i]); }
                    catch (e) {
                        if (!e.offline) throw e;
                        Store.write('fila', fila().concat(pedacos.slice(i).map(r => ({ lote: s.lote, registros: r }))));
                        pendente = true;
                        break;
                    }
                }
                if (pendente) Store.write('sessoesPendentes', Store.read('sessoesPendentes', []).concat([s]));
                WCHub.invalidate('leituras');
                return Object.assign(clone(s), { pendente });
            },
            async cancelar() { Store.write('sessaoAtiva', null); return { ok: true }; },
            pendentes: () => fila().length,
            enviarPendentes: enviarFila
        },

        /** Índice síncrono do que já foi carregado (leitor em tempo real, simulador). */
        indexSync: () => lastIdx,

        /** Tudo que as telas de agregação precisam (início, relatórios, histórico). */
        async snapshot(force) {
            const [clientes, pecas, sessoes, semVinculo] = await Promise.all([
                Api.clientes.list(force), Api.pecas.list(force), Api.sessoes.list(), Api.etiquetas.semVinculo()
            ]);
            const byEpc = new Map(), byId = new Map(), cli = new Map();
            pecas.forEach(p => { byId.set(p.id, p); if (p.epc) byEpc.set(p.epc, p); });
            clientes.forEach(c => cli.set(c.id, c));
            const idx = { byEpc, byId, clientes: cli };
            sessoes.forEach(s => { s.resumo = DOMAIN.summarize(s, idx); });
            return { clientes, pecas, sessoes, semVinculo, idx };
        }
    };

    window.addEventListener('online', () => enviarFila().catch(() => { }));
    return Api;
})();
