/**
 * Cliente da API real da empresa (WC Hub).
 * Documentação: https://wchub.com.br/documentacao
 *
 * Por enquanto o app usa a API para:
 *   - clientes (somente leitura)
 *   - consultar se uma etiqueta lida já existe na API (tela de Calibração)
 */
window.WCHub = (function () {
    const cfg = CONFIG.WCHUB;
    let mem = null; // { at, list }

    class WCHubError extends Error {
        constructor(message, status, code) { super(message); this.status = status; this.code = code; }
    }

    async function get(path, params) {
        const qs = Object.entries(params || {})
            .filter(([, v]) => v !== undefined && v !== null && v !== '')
            .map(([k, v]) => encodeURIComponent(k) + '=' + encodeURIComponent(v)).join('&');
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), cfg.TIMEOUT_MS);
        try {
            const res = await fetch(cfg.BASE_URL + '/' + path + (qs ? '?' + qs : ''), {
                headers: { 'x-api-key': cfg.API_KEY, 'Accept': 'application/json' },
                signal: ctrl.signal
            });
            const body = await res.json().catch(() => ({}));
            if (!res.ok || body.error) {
                const msg = res.status === 401 ? 'Chave da API inválida ou revogada.' : (body.error && body.error.mensagem) || 'Erro ' + res.status + ' na API.';
                throw new WCHubError(msg, res.status, body.error && body.error.codigo);
            }
            return body;
        } catch (e) {
            if (e instanceof WCHubError) throw e;
            if (e.name === 'AbortError') throw new WCHubError('A API demorou para responder.', 0, 'timeout');
            throw new WCHubError('Sem conexão com a API da Water Clean.', 0, 'network');
        } finally { clearTimeout(timer); }
    }

    /** Converte o cliente da API para o formato usado nas telas do app. */
    function mapCliente(c) {
        return {
            id: c.id,
            codigo: '',
            nome: (c.nome || '').trim(),
            razao: '',
            tipo: c.tipo || '',
            contato: c.contato || '',
            endereco: c.endereco || '',
            situacao: c.status === 'ativo' ? 'ativo' : 'inativo',
            statusApi: c.status,
            modoPrecificacao: c.modo_precificacao || null,
            valorKg: c.valor_venda_kg,
            valorPeca: c.valor_venda_peca,
            pesoPeca: c.peso_peca,
            criadoEm: c.created_at ? Date.parse(c.created_at) : null,
            atualizadoEm: c.updated_at ? Date.parse(c.updated_at) : null,
            origem: 'api'
        };
    }

    /** Lista completa de clientes. Usa cache em memória e, sem internet, a última cópia salva. */
    async function clientes(force) {
        const ttl = cfg.CACHE_CLIENTES_MIN * 60000;
        if (!force && mem && Date.now() - mem.at < ttl) return mem.list;
        try {
            const list = [];
            for (let offset = 0; offset < 10000;) {
                const r = await get('clientes', { limit: 1000, offset, order: 'nome.asc' });
                r.data.forEach(c => list.push(mapCliente(c)));
                offset += r.data.length;
                if (!r.data.length || offset >= r.total) break;
            }
            mem = { at: Date.now(), list, offline: false };
            Store.write('wchub.clientes', mem);
        } catch (e) {
            const cached = Store.read('wchub.clientes', null);
            if (!cached) throw e;
            mem = Object.assign({}, cached, { offline: true, erro: e.message });
        }
        Store.remapDemoClientes(mem.list);
        return mem.list;
    }

    function clientesInfo() { return mem ? { at: mem.at, offline: !!mem.offline, erro: mem.erro } : null; }

    /**
     * Procura uma etiqueta (EPC) na API.
     * A API ainda não tem um campo de etiqueta no cadastro de peças, então procuramos:
     *   1. leituras já enviadas com esse código (/leituras_pecas?codigo=)
     *   2. peças cujo nome ou descrição contenha o código (caso a empresa registre assim)
     */
    async function consultarEtiqueta(epc) {
        const [leituras, porNome, porDesc] = await Promise.all([
            get('leituras_pecas', { codigo: epc, limit: 5, order: 'created_at.desc' }),
            get('pecas', { nome__ilike: '%' + epc + '%', limit: 1 }).catch(() => ({ data: [] })),
            get('pecas', { descricao__ilike: '%' + epc + '%', limit: 1 }).catch(() => ({ data: [] }))
        ]);
        const leitura = leituras.data[0] || null;
        let peca = porNome.data[0] || porDesc.data[0] || null;
        if (!peca && leitura && leitura.peca_id) {
            try { peca = (await get('pecas/' + leitura.peca_id)).data; } catch (e) { /* peça removida */ }
        }
        let cliente = null;
        const clienteId = leitura && leitura.cliente_id;
        if (clienteId) {
            try { cliente = (await clientes()).find(c => c.id === clienteId) || null; } catch (e) { /* sem clientes */ }
        }
        return {
            encontrada: !!(leitura || peca),
            origem: peca ? 'cadastro' : leitura ? 'leitura' : null,
            peca, leitura, cliente,
            totalLeituras: leituras.total || 0
        };
    }

    async function ping() {
        const t0 = performance.now();
        const h = await get('health');
        return Object.assign({ ms: Math.round(performance.now() - t0) }, h);
    }

    return { get, clientes, clientesInfo, consultarEtiqueta, ping, mapCliente, WCHubError };
})();
