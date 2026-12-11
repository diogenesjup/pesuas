/**
 * Regras de dados do app sobre a API da Water Clean (WC Hub · v1.2).
 *
 * Como cada conceito do app vive na API:
 *   Login      -> POST /login { identificador (e-mail, CPF ou celular), senha } + POST /refresh.
 *                 Admin = algum perfil do usuário combina com CONFIG.AUTH.ADMIN_PERFIS.
 *   Clientes   -> /clientes (somente leitura).
 *   Peças      -> /pecas (nome, cliente_id, tipo, descrição, peso médio…). Só Admin cadastra/edita.
 *   Etiqueta   -> /pecas não tem campo de etiqueta: a etiqueta é ligada à peça por uma leitura
 *                 em /leituras_pecas com codigo + peca_id e etapa "cadastro" (vínculo).
 *                 Vale o vínculo mais recente de cada código.
 *   Coletas    -> /leituras_pecas com a etapa da operação (entrada, lavagem, dobra…), peca_id
 *                 quando a etiqueta é conhecida e o operador vindo do token. Cada etiqueta nova é
 *                 gravada NA HORA em que é lida (não só ao concluir), para nada se perder.
 *   Identificação -> leitura avulsa (Calibração), etapa "leitura": registra sem mudar a etapa.
 *   Sessões    -> coletas com o mesmo "lote"; dados da sessão em dados_extras.sessao.
 *   Não cadastradas -> coletas cujo código não tem vínculo com peça (aparecem em vermelho).
 *   Meus dados -> CPF e celular ficam em /colaboradores/{id} (são usados no login).
 *
 * As telas usam só `Api.*` e recebem os objetos no formato de sempre (peça, sessão, cliente).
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
    WCHub.events.on('sessao_expirada', () => events.emit('unauthorized'));

    const uuid = () => (window.crypto && crypto.randomUUID) ? crypto.randomUUID()
        : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); });

    // ================================================================== usuários

    /** Celular só com dígitos, com DDD e o 9 (11 dígitos), sem o 55. */
    function normPhone(s) {
        let d = String(s || '').replace(/\D/g, '');
        if ((d.length === 12 || d.length === 13) && d.startsWith('55')) d = d.slice(2);
        if (d.length === 10 && /[6-9]/.test(d[2])) d = d.slice(0, 2) + '9' + d.slice(2);
        return d;
    }

    function cpfValido(s) {
        const c = String(s || '').replace(/\D/g, '');
        if (c.length !== 11 || /^(\d)\1{10}$/.test(c)) return false;
        const dv = n => { let t = 0; for (let i = 0; i < n; i++) t += +c[i] * (n + 1 - i); const r = (t * 10) % 11; return r === 10 ? 0 : r; };
        return dv(9) === +c[9] && dv(10) === +c[10];
    }

    const titleCase = s => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim()
        .replace(/(^|\s)(\S)/g, (m, sp, ch) => sp + ch.toUpperCase())
        .replace(/\s(De|Da|Do|Dos|Das|E)\s/g, m => m.toLowerCase());

    function toUser(u) {
        u = u || {};
        const col = u.colaborador || {};
        let perfis = u.perfis || [];
        if (!Array.isArray(perfis)) perfis = [perfis];
        perfis = perfis.map(p => typeof p === 'object' && p ? (p.nome || p.name || p.perfil || JSON.stringify(p)) : String(p));
        const admin = perfis.some(p => CONFIG.AUTH.ADMIN_PERFIS.test(p));
        const nome = titleCase(u.nome || col.nome || u.email || 'Operador');
        return {
            id: u.id, nome, email: /@colaborador\.wchub/.test(u.email || '') ? '' : (u.email || ''),
            perfis, admin, perfil: admin ? 'Administrador' : 'Operador',
            colaboradorId: col.id || null, matricula: col.matricula || null,
            setor: col.setor || '', cargo: titleCase(col.funcao || '')
        };
    }

    const currentUser = () => { const s = WCHub.sessao(); return s && s.usuario ? toUser(s.usuario) : null; };

    function requireAdmin() {
        const u = currentUser();
        if (!u || !u.admin) throw new ApiError('Somente administradores podem cadastrar ou alterar peças.', 403, 'forbidden');
        return u;
    }

    // ================================================================== peças + etiquetas

    let lastIdx = { byEpc: new Map(), byId: new Map(), clientes: new Map() };
    let lastLeituras = [];
    let lastPecas = [];

    const ts = l => Date.parse(l.lido_em || l.created_at) || 0;
    const ex = l => (l.dados_extras && typeof l.dados_extras === 'object') ? l.dados_extras : {};
    const isVinculo = l => l.etapa === 'cadastro';

    function pecaFromApi(p) {
        return {
            id: p.id, nome: p.nome || 'Peça', codigo: p.nome || 'Peça',
            clienteId: p.cliente_id || null, tipo: p.tipo || 'Outro', descricao: p.descricao || '',
            pesoMedio: p.peso_medio, valorPeca: p.valor_peca, statusApi: p.status || null,
            epc: null, status: 'cadastrada', ultimaLeitura: null,
            criadoEm: Date.parse(p.created_at) || null, atualizadoEm: Date.parse(p.updated_at) || null
        };
    }

    /** Monta as peças com a etiqueta atual e a etapa da última coleta. */
    function montar(pecasApi, leituras) {
        const byId = new Map();
        pecasApi.forEach(p => byId.set(p.id, pecaFromApi(p)));
        const ord = leituras.slice().sort((a, b) => ts(a) - ts(b));

        // código -> peça (vale o vínculo mais recente; coletas com peca_id também contam)
        const pecaDoCodigo = new Map();
        ord.forEach(l => { if (l.peca_id && byId.has(l.peca_id)) pecaDoCodigo.set(l.codigo, { id: l.peca_id, t: ts(l) }); });
        // etiqueta atual de cada peça = código mais recente que aponta para ela
        pecaDoCodigo.forEach((v, codigo) => {
            const p = byId.get(v.id);
            if (!p._epcT || v.t >= p._epcT) { p.epc = codigo; p._epcT = v.t; }
        });

        // etapa da peça = última coleta reconhecida
        ord.filter(l => !isVinculo(l)).forEach(l => {
            const ref = l.peca_id || (pecaDoCodigo.get(l.codigo) || {}).id;
            const p = ref && byId.get(ref);
            if (!p) return;
            const st = DOMAIN.ETAPA_API[l.etapa];
            if (st) p.status = st;
            p.ultimaLeitura = ts(l);
        });

        const byEpc = new Map();
        pecaDoCodigo.forEach((v, codigo) => byEpc.set(codigo, byId.get(v.id)));
        byId.forEach(p => { delete p._epcT; });
        return { byEpc, byId };
    }

    async function carregar(force) {
        const [pecasApi, leituras] = await Promise.all([WCHub.pecas(force), WCHub.leituras(force)]);
        lastPecas = pecasApi; lastLeituras = leituras;
        const { byEpc, byId } = montar(pecasApi, leituras);
        lastIdx = Object.assign({}, lastIdx, { byEpc, byId });
        return Array.from(byId.values());
    }
    const invalidar = () => { WCHub.invalidate('pecas'); WCHub.invalidate('leituras'); };

    const leitorNome = () => 'App RFID-WC · R12';

    /** Grava o vínculo etiqueta -> peça (uma leitura com etapa "cadastro"). */
    async function vincularEtiqueta(epc, pecaId, u) {
        await WCHub.post('leituras_pecas', {
            id: uuid(), codigo: epc, peca_id: pecaId, etapa: 'cadastro', lote: 'CADASTRO',
            lido_em: new Date().toISOString(), quantidade: 1, leitor: leitorNome(),
            dados_extras: { app: APP, tipo: 'vinculo', por: u ? u.nome : null }
        });
    }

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
        leituras.filter(l => !isVinculo(l)).forEach(l => {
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
                operadorId: recs[0].usuario_id || null,
                operadorNome: titleCase(recs[0].usuario_nome || (meta.operador && meta.operador.nome) || recs[0].leitor || 'Outro sistema'),
                inicio: meta.inicio || ts(recs[0]), fim: meta.fim || ts(recs[recs.length - 1]),
                status: 'concluida', observacoes: meta.observacoes || '',
                eventos,
                movimentos: recs.filter(r => ex(r).para && ex(r).de !== ex(r).para && (r.peca_id || ex(r).cadastrada))
                    .map(r => ({ pecaId: r.peca_id || (lastIdx.byEpc.get(r.codigo) || {}).id, de: ex(r).de, para: ex(r).para })),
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
        for (let i = 0; i < q.length; i++) {
            const item = q[i];
            try {
                await WCHub.post('leituras_pecas', item.registros);
                enviados++;
            } catch (e) {
                if (e.status === 409) { enviados++; continue; }   // já gravado antes (mesmos ids)
                restantes.push(item);
                if (e.offline) { restantes.push.apply(restantes, q.slice(i + 1)); break; }
            }
        }
        Store.write('fila', restantes);
        Store.write('sessoesPendentes', Store.read('sessoesPendentes', []).filter(s => restantes.some(r => r.lote === s.id)));
        if (enviados) { invalidar(); events.emit('sincronizado', { enviados }); }
        return { enviados, restantes: restantes.length };
    }

    // ---- envio imediato: cada etiqueta nova vai para a API em ~1 s (em lote, com id único)
    let aEnviar = [], timerEnvio = null;
    function agendarEnvio(reg, lote) {
        aEnviar.push({ reg, lote });
        clearTimeout(timerEnvio);
        timerEnvio = setTimeout(() => { enviarAgora().catch(() => { }); }, 1000);
    }
    async function enviarAgora() {
        clearTimeout(timerEnvio); timerEnvio = null;
        const itens = aEnviar.splice(0);
        if (!itens.length) return { enviados: 0 };
        const registros = itens.map(x => x.reg);
        try {
            await WCHub.post('leituras_pecas', registros);
        } catch (e) {
            if (e.status !== 409) {
                // guarda no aparelho e reenvia depois (os mesmos ids: a API recusa duplicado com 409)
                Store.write('fila', fila().concat([{ lote: itens[0].lote, registros }]));
                events.emit('envio_pendente', { offline: !!e.offline, erro: e.message });
                return { pendente: true };
            }
        }
        invalidar();
        events.emit('leituras_enviadas', { total: registros.length });
        return { enviados: registros.length };
    }

    /** Monta a leitura de uma etiqueta para a API, com a situação da peça no momento da leitura. */
    function montarRegistro(epc, t, { opId, lote, meta, clienteId, modo }) {
        const op = DOMAIN.operacao(opId);
        const p = lastIdx.byEpc.get(epc) || null;
        const outroCliente = !!(p && modo === 'cliente' && clienteId && p.clienteId !== clienteId);
        const para = op.etapa && p && !outroCliente ? op.etapa : null;
        const reg = {
            id: uuid(), codigo: epc, etapa: op.api, lote,
            lido_em: new Date(t).toISOString(), quantidade: 1, leitor: leitorNome(),
            dados_extras: {
                app: APP, tipo: opId === 'identificacao' ? 'identificacao' : 'coleta', sessao: meta,
                cadastrada: !!p, divergencia: p ? (outroCliente ? 'outro_cliente' : null) : 'nao_cadastrada',
                de: p ? p.status : null, para
            }
        };
        // peça conhecida: a API herda cliente e tipo do cadastro (e recusa cliente diferente)
        if (p) reg.peca_id = p.id;
        else if (clienteId) reg.cliente_id = clienteId;
        return { reg, peca: p };
    }

    const metaSessao = s => ({
        numero: s.numero, operacao: s.operacao, modo: s.modo, clienteId: s.clienteId || null,
        local: s.local || null, inicio: s.inicio
    });

    // ================================================================== API pública

    const Api = {
        ApiError, events, normPhone, cpfValido,

        auth: {
            /** identificador = e-mail, CPF ou celular (com ou sem máscara). */
            async login(identificador, senha) {
                const id = String(identificador || '').trim();
                if (!id) throw new ApiError('Informe seu CPF, celular ou e-mail.', 400);
                try {
                    const data = await WCHub.login(id, senha);
                    return toUser(data.usuario);
                } catch (e) {
                    if (e.code === 'login_recusado') throw new ApiError('CPF, celular ou senha incorretos.', 401, e.code);
                    if (e.status === 409) throw new ApiError('Este CPF ou celular aparece em mais de um cadastro. Entre pelo outro dado ou fale com o RH.', 409, e.code);
                    if (e.status === 403) throw new ApiError(e.message || 'Seu acesso não está ativo. Fale com o RH.', 403, e.code);
                    throw e;
                }
            },
            logout() { Store.write('auth', null); },
            user: () => currentUser(),
            isAdmin: () => !!(currentUser() || {}).admin,
            /** Renova a sessão ao abrir o app. Sem internet, mantém o login. */
            async refresh() {
                if (!currentUser()) return null;
                try {
                    const ok = await WCHub.renovar();
                    if (!ok) { events.emit('unauthorized'); return null; }
                    return currentUser();
                } catch (e) { return currentUser(); }
            },
            /** Dados de acesso do próprio colaborador (CPF e celular usados no login). */
            async meusDados() {
                const u = currentUser();
                if (!u || !u.colaboradorId) throw new ApiError('Sua conta não está ligada a um cadastro de colaborador.', 404);
                const r = await WCHub.get('colaboradores/' + u.colaboradorId);
                const c = r.data || {};
                return { cpf: String(c.cpf || '').replace(/\D/g, ''), celular: normPhone(c.telefone), email: c.email || '' };
            },
            /** Altera CPF e/ou celular do próprio cadastro. Confere formato e se já são de outra pessoa. */
            async salvarMeusDados({ cpf, celular }) {
                const u = currentUser();
                if (!u || !u.colaboradorId) throw new ApiError('Sua conta não está ligada a um cadastro de colaborador.', 404);
                const atual = await Api.auth.meusDados();
                const body = {};
                const c = String(cpf || '').replace(/\D/g, ''), t = normPhone(celular);
                if (c && c !== atual.cpf) {
                    if (!cpfValido(c)) throw new ApiError('CPF inválido.', 400);
                    body.cpf = c;
                }
                if (t && t !== atual.celular) {
                    if (t.length < 10) throw new ApiError('Celular inválido: informe DDD e número.', 400);
                    body.telefone = t.length === 11 ? `${t.slice(0, 2)} ${t.slice(2, 7)}-${t.slice(7)}` : `${t.slice(0, 2)} ${t.slice(2, 6)}-${t.slice(6)}`;
                }
                if (!Object.keys(body).length) return { mudou: false };
                const outros = await WCHub.all('colaboradores', { select: 'id,nome,cpf,telefone' });
                const dono = outros.find(x => x.id !== u.colaboradorId && ((body.cpf && String(x.cpf || '').replace(/\D/g, '') === body.cpf) || (body.telefone && normPhone(x.telefone) === t)));
                if (dono) throw new ApiError((body.cpf && String(dono.cpf || '').replace(/\D/g, '') === body.cpf ? 'Este CPF' : 'Este celular') + ' já está no cadastro de outra pessoa. Fale com o RH.', 409);
                await WCHub.patch('colaboradores/' + u.colaboradorId, body);
                return { mudou: true, campos: Object.keys(body) };
            }
        },

        clientes: {
            async list(force) {
                const list = await WCHub.clientes(force);
                lastIdx.clientes = new Map(list.map(c => [c.id, c]));
                const counts = U.groupBy(Array.from(lastIdx.byId.values()), p => p.clienteId);
                return clone(list.map(c => Object.assign({}, c, { totalPecas: (counts[c.id] || []).length })));
            },
            async get(id) {
                const c = (await Api.clientes.list()).find(x => x.id === id);
                if (!c) throw new ApiError('Cliente não encontrado na API.', 404);
                return c;
            }
        },

        pecas: {
            async list(force) { return clone(await carregar(force)); },
            async get(id) {
                await carregar();
                const p = lastIdx.byId.get(id);
                if (!p) throw new ApiError('Peça não encontrada.', 404);
                return clone(p);
            },
            async byEpc(epc, force) {
                await carregar(force);
                return clone(lastIdx.byEpc.get(U.cleanEpc(epc)) || null);
            },
            /**
             * Cadastra (sem id) ou edita (com id) uma peça. Só Admin.
             * d: { id?, nome, clienteId, tipo, descricao, pesoMedio, epc? }
             * A etiqueta é opcional no cadastro manual; quando informada, grava o vínculo.
             */
            async save(d) {
                const u = requireAdmin();
                await carregar(true);
                const epc = d.epc ? U.cleanEpc(d.epc) : null;
                if (epc) {
                    if (!U.isValidEpc(epc)) throw new ApiError('A etiqueta lida não é um código RFID válido.', 400);
                    const dona = lastIdx.byEpc.get(epc);
                    if (dona && dona.id !== d.id) throw new ApiError('Esta etiqueta já está na peça ' + dona.nome + '.', 409);
                }
                if (!d.nome || !String(d.nome).trim()) throw new ApiError('Informe o nome da peça.', 400);
                if (!d.clienteId) throw new ApiError('Selecione o cliente dono da peça.', 400);
                const corpo = {
                    nome: String(d.nome).trim(), cliente_id: d.clienteId,
                    tipo: d.tipo || null, descricao: d.descricao || null,
                    peso_medio: d.pesoMedio === '' || d.pesoMedio == null ? null : Number(d.pesoMedio)
                };
                let id = d.id;
                if (id) {
                    const atual = lastPecas.find(p => p.id === id);
                    if (!atual) throw new ApiError('Peça não encontrada.', 404);
                    const patch = {};
                    Object.keys(corpo).forEach(k => { if (String(corpo[k] ?? '') !== String(atual[k] ?? '')) patch[k] = corpo[k]; });
                    if (Object.keys(patch).length) await WCHub.patch('pecas/' + id, patch);
                } else {
                    Object.keys(corpo).forEach(k => { if (corpo[k] === null) delete corpo[k]; });
                    const r = await WCHub.post('pecas', corpo);
                    id = (Array.isArray(r.data) ? r.data[0] : r.data).id;
                }
                const atualEpc = (lastIdx.byId.get(id) || {}).epc;
                if (epc && epc !== atualEpc) await vincularEtiqueta(epc, id, u);
                invalidar();
                await carregar(true);
                return clone(lastIdx.byId.get(id));
            },
            /** Exclui a peça na API (pode ser recusado se ela já tiver leituras). */
            async remove(id) {
                requireAdmin();
                try { await WCHub.del('pecas/' + id); }
                catch (e) {
                    if (e.status === 409) throw new ApiError('A API não deixou excluir: esta peça já tem leituras registradas.', 409);
                    throw e;
                }
                invalidar();
                await carregar(true);
                return { ok: true };
            }
        },

        etiquetas: {
            /** Procura uma etiqueta: peça vinculada + coletas já registradas. */
            async consultar(epc) {
                epc = U.cleanEpc(epc);
                const peca = await Api.pecas.byEpc(epc, true);
                const coletas = lastLeituras.filter(l => l.codigo === epc && !isVinculo(l)).sort((a, b) => ts(b) - ts(a));
                let cliente = null;
                const cid = peca ? peca.clienteId : (coletas[0] && coletas[0].cliente_id);
                if (cid) { try { cliente = (await Api.clientes.list()).find(c => c.id === cid) || null; } catch (e) { } }
                return {
                    encontrada: !!peca, origem: peca ? 'cadastro' : null,
                    peca, cliente, leitura: coletas[0] || null,
                    totalLeituras: coletas.reduce((n, l) => n + 1 + (+ex(l).repeticoes || 0), 0)
                };
            },
            /** Códigos coletados que ainda não têm peça vinculada (aparecem em vermelho). */
            async semVinculo(force) {
                await carregar(force);
                const map = new Map();
                lastLeituras.filter(l => !isVinculo(l) && !l.peca_id && !lastIdx.byEpc.has(l.codigo)).forEach(l => {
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
                await carregar(force);
                const ativa = Store.read('sessaoAtiva', null);
                const remotas = sessionsFromLeituras(lastLeituras).filter(s => !ativa || s.id !== ativa.lote);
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
            /**
             * Registra na API, na hora, uma etiqueta lida pela primeira vez nesta sessão.
             * Peça não cadastrada também é gravada (sem peca_id) e fica em vermelho até alguém cadastrar.
             */
            registrarLeitura(id, ev) {
                const s = Store.read('sessaoAtiva', null);
                if (!s || s.id !== id || !ev.valid) return null;
                if (s.simulada) return { simulada: true, peca: lastIdx.byEpc.get(ev.epc) || null };   // teste: não grava
                s.enviados = s.enviados || {};
                if (s.enviados[ev.epc]) return { repetida: true, peca: lastIdx.byEpc.get(ev.epc) || null };
                const primeira = !Object.keys(s.enviados).length;
                const meta = Object.assign(metaSessao(s), primeira && s.esperadas ? { esperadas: s.esperadas } : {});
                const { reg, peca } = montarRegistro(ev.epc, ev.ts, { opId: s.operacao, lote: s.lote, meta, clienteId: s.clienteId, modo: s.modo });
                s.enviados[ev.epc] = { id: reg.id, extras: reg.dados_extras };
                Store.write('sessaoAtiva', s);
                agendarEnvio(reg, s.lote);
                return { peca, registroId: reg.id };
            },
            async eventos(id, evs) {
                const s = Store.read('sessaoAtiva', null);
                if (!s || s.id !== id) throw new ApiError('Sessão não está em andamento.', 409);
                s.eventos.push.apply(s.eventos, evs);
                Store.write('sessaoAtiva', s);
                return { ok: true, total: s.eventos.length };
            },
            /** Conclui: envia uma coleta por etiqueta lida (ou guarda na fila se estiver sem internet). */
            async concluir(id, observacoes) {
                const s = Store.read('sessaoAtiva', null);
                if (!s || s.id !== id) throw new ApiError('Sessão não encontrada.', 404);
                await carregar(true).catch(() => { });
                const sum = DOMAIN.summarize(s, lastIdx);
                const op = DOMAIN.operacao(s.operacao);
                s.fim = Date.now();
                s.status = 'concluida';
                if (observacoes !== undefined) s.observacoes = observacoes;
                if (s.simulada) {   // sessão de teste com leitor simulado: nada vai para a API
                    Store.write('sessaoAtiva', null);
                    return Object.assign(clone(s), { simulada: true });
                }
                s.enviados = s.enviados || {};
                s.movimentos = [];
                // garante que toda etiqueta lida foi registrada (as leituras normalmente já foram na hora)
                sum.reconhecidas.concat(sum.semCadastro).forEach(r => {
                    const p = r.peca || null;
                    const para = op.etapa && p && r.divergencia !== 'outro_cliente' ? op.etapa : null;
                    if (para && p.status !== para) s.movimentos.push({ pecaId: p.id, de: p.status, para });
                    if (!s.enviados[r.epc]) {
                        const { reg } = montarRegistro(r.epc, r.ts, { opId: s.operacao, lote: s.lote, meta: metaSessao(s), clienteId: s.clienteId, modo: s.modo });
                        s.enviados[r.epc] = { id: reg.id, extras: reg.dados_extras };
                        agendarEnvio(reg, s.lote);
                    }
                });
                Store.write('sessaoAtiva', null);
                const ids = Object.keys(s.enviados);
                if (!ids.length) return Object.assign(clone(s), { vazia: true });
                await enviarAgora();

                // completa os dados da sessão (término, observações, repetições) — melhor esforço
                const pendente = fila().some(f => f.lote === s.lote);
                if (!pendente) {
                    const fim = { fim: s.fim, observacoes: s.observacoes || '', invalidos: sum.invalidos };
                    const ajustes = [];
                    const primeira = s.enviados[ids[0]];
                    ajustes.push({ id: primeira.id, extras: Object.assign({}, primeira.extras, { sessao: Object.assign({}, primeira.extras.sessao, fim) }) });
                    sum.reconhecidas.concat(sum.semCadastro).forEach(r => {
                        const e = s.enviados[r.epc];
                        if (e && r.count > 1) {
                            const a = ajustes.find(x => x.id === e.id);
                            if (a) a.extras.repeticoes = r.count - 1;
                            else ajustes.push({ id: e.id, extras: Object.assign({}, e.extras, { repeticoes: r.count - 1 }) });
                        }
                    });
                    for (let i = 0; i < ajustes.length; i += 5) {
                        await Promise.all(ajustes.slice(i, i + 5).map(a => WCHub.patch('leituras_pecas/' + a.id, { dados_extras: a.extras }).catch(() => { })));
                    }
                } else {
                    Store.write('sessoesPendentes', Store.read('sessoesPendentes', []).concat([s]));
                }
                invalidar();
                return Object.assign(clone(s), { pendente });
            },
            /** Encerra sem concluir. As leituras já feitas continuam registradas na API. */
            async cancelar() {
                await enviarAgora().catch(() => { });
                Store.write('sessaoAtiva', null);
                return { ok: true };
            },
            pendentes: () => fila().length,
            enviarPendentes: enviarFila
        },

        coletas: {
            /**
             * Leitura avulsa (Calibração): registra na API que a etiqueta foi vista, sem mudar a etapa.
             * Peça não cadastrada fica em vermelho até um admin cadastrar.
             */
            async identificar(epc, t) {
                await carregar().catch(() => { });
                const u = currentUser() || {};
                const hoje = isoDate(Date.now()).replace(/-/g, '');
                const lote = 'IDENT-' + hoje + '-' + String(u.id || 'APP').replace(/-/g, '').slice(0, 6).toUpperCase();
                const meta = { numero: 'ID-' + hoje.slice(6) + '/' + hoje.slice(4, 6), operacao: 'identificacao', modo: 'mista', clienteId: null, local: 'Calibração do leitor', inicio: U.startOfDay(Date.now()).getTime() };
                const { reg, peca } = montarRegistro(U.cleanEpc(epc), t || Date.now(), { opId: 'identificacao', lote, meta });
                agendarEnvio(reg, lote);
                return { peca: clone(peca), registroId: reg.id };
            },
            enviarAgora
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
