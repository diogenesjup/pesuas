/**
 * Domínio: etapas, operações, modos de leitura e regras de resumo de sessão.
 */
window.DOMAIN = (function () {

    // Etapas (situação operacional) de uma peça, em ordem do fluxo da lavanderia
    const ETAPAS = [
        { id: 'cadastrada', label: 'Cadastrada', color: '#94a3b8' },
        { id: 'recebida', label: 'Recebida', color: '#0ea5e9' },
        { id: 'em_lavagem', label: 'Em lavagem', color: '#6366f1' },
        { id: 'finalizada', label: 'Finalizada', color: '#14b8a6' },
        { id: 'expedida', label: 'Expedida', color: '#f59e0b' },
        { id: 'entregue', label: 'Entregue', color: '#22c55e' }
    ];

    // Operações (etapa da lavanderia em que a sessão acontece) -> etapa resultante da peça
    const OPERACOES = [
        { id: 'recebimento', label: 'Recebimento', etapa: 'recebida', api: 'entrada' },
        { id: 'lavagem', label: 'Lavagem', etapa: 'em_lavagem', api: 'lavagem' },
        { id: 'finalizacao', label: 'Finalização', etapa: 'finalizada', api: 'dobra' },
        { id: 'expedicao', label: 'Expedição', etapa: 'expedida', api: 'expedicao' },
        { id: 'entrega', label: 'Entrega', etapa: 'entregue', api: 'entrega' },
        { id: 'inventario', label: 'Inventário', etapa: null, api: 'inventario' },
        // leitura avulsa (ex.: Calibração): registra que a peça foi vista, sem mudar a etapa
        { id: 'identificacao', label: 'Identificação', etapa: null, api: 'leitura' }
    ];

    // Valor do campo "etapa" das leituras na API -> situação da peça
    const ETAPA_API = {
        entrada: 'recebida', recebimento: 'recebida', lavagem: 'em_lavagem',
        dobra: 'finalizada', calandra: 'finalizada', finalizacao: 'finalizada',
        expedicao: 'expedida', entrega: 'entregue'
    };
    const operacaoPorApi = api => OPERACOES.find(o => o.api === api) || null;

    const MODOS = [
        { id: 'mista', label: 'Leitura mista', desc: 'Peças de vários clientes, agrupadas automaticamente por proprietário.', icon: 'shuffle' },
        { id: 'cliente', label: 'Conferência por cliente', desc: 'Peças de outros clientes aparecem como divergência.', icon: 'building' },
        { id: 'lote', label: 'Conferência por lote', desc: 'Compara com uma lista esperada: faltantes e extras.', icon: 'clipboard-check' },
        { id: 'inventario', label: 'Inventário', desc: 'Contagem física por setor ou local, com referência opcional.', icon: 'boxes' }
    ];

    const TIPOS = ['Lençol', 'Toalha', 'Fronha', 'Tapete', 'Uniforme', 'Cobertor', 'Edredom', 'Cortina', 'Outro'];
    const CONSERVACAO = ['Nova', 'Boa', 'Regular', 'Desgastada', 'Para descarte'];

    const STATUS_SESSAO = {
        em_andamento: { label: 'Em andamento', cls: 'info' },
        concluida: { label: 'Concluída', cls: 'success' },
        cancelada: { label: 'Cancelada', cls: 'muted' }
    };

    const etapa = id => ETAPAS.find(e => e.id === id) || ETAPAS[0];
    const operacao = id => OPERACOES.find(o => o.id === id) || OPERACOES[0];
    const modo = id => MODOS.find(m => m.id === id) || MODOS[0];

    /**
     * Consolida os eventos brutos de uma sessão.
     * @param {object} s sessão
     * @param {object} idx { byEpc: Map(epc -> peça), clientes: Map(id -> cliente) }
     */
    function summarize(s, idx) {
        const seen = new Map();
        let repetidas = 0, invalidos = 0, ultima = null;
        (s.eventos || []).forEach(ev => {
            if (!ultima || ev.ts > ultima) ultima = ev.ts;
            if (!ev.valid) { invalidos++; return; }
            if (seen.has(ev.epc)) { repetidas++; seen.get(ev.epc).count++; return; }
            seen.set(ev.epc, { epc: ev.epc, tid: ev.tid, ts: ev.ts, count: 1 });
        });

        const reconhecidas = [], semCadastro = [], divergentes = [];
        seen.forEach(r => {
            const p = idx.byEpc.get(r.epc);
            if (!p) { semCadastro.push(r); return; }
            const item = Object.assign({}, r, { peca: p });
            if (s.modo === 'cliente' && s.clienteId && p.clienteId !== s.clienteId) {
                item.divergencia = 'outro_cliente';
                divergentes.push(item);
            } else if (s.modo === 'lote' && s.esperadas && s.esperadas.indexOf(p.id) === -1) {
                item.divergencia = 'extra';
                divergentes.push(item);
            }
            reconhecidas.push(item);
        });

        let faltantes = [];
        if (s.modo === 'lote' && s.esperadas) {
            const lidas = new Set(reconhecidas.map(r => r.peca.id));
            faltantes = s.esperadas.filter(id => !lidas.has(id)).map(id => idx.byId.get(id)).filter(Boolean);
        }

        const porCliente = {};
        reconhecidas.forEach(r => {
            (porCliente[r.peca.clienteId] = porCliente[r.peca.clienteId] || []).push(r);
        });

        return {
            eventos: (s.eventos || []).length,
            unicas: seen.size,
            reconhecidas, semCadastro, divergentes, faltantes, porCliente,
            repetidas, invalidos, ultima,
            temDivergencia: divergentes.length > 0 || faltantes.length > 0 || semCadastro.length > 0
        };
    }

    return { ETAPAS, OPERACOES, MODOS, TIPOS, CONSERVACAO, STATUS_SESSAO, ETAPA_API, etapa, operacao, operacaoPorApi, modo, summarize };
})();
