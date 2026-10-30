/**
 * Domínio (constantes e regras) + massa de dados fake para o modo demonstração.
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
        { id: 'recebimento', label: 'Recebimento', etapa: 'recebida' },
        { id: 'lavagem', label: 'Lavagem', etapa: 'em_lavagem' },
        { id: 'finalizacao', label: 'Finalização', etapa: 'finalizada' },
        { id: 'expedicao', label: 'Expedição', etapa: 'expedida' },
        { id: 'entrega', label: 'Entrega', etapa: 'entregue' },
        { id: 'inventario', label: 'Inventário', etapa: null }
    ];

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

    return { ETAPAS, OPERACOES, MODOS, TIPOS, CONSERVACAO, STATUS_SESSAO, etapa, operacao, modo, summarize };
})();


window.SEED = (function () {

    const epcOf = n => 'E28011' + String(n).padStart(18, '0');
    const tidOf = n => 'E2003412' + (0x1A2B3C00 + n * 7919).toString(16).toUpperCase().padStart(16, '0').slice(-16);

    function build() {
        const now = new Date();
        const day = (offset, h, m) => {
            const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset, h, m || 0, 0);
            return d.getTime();
        };

        // ---------------- Usuários (virão da API) ----------------
        const users = [
            { id: 'u1', nome: 'Carlos Lima', email: 'carlos@waterclean.demo', senha: '123456' },
            { id: 'u2', nome: 'Ana Souza', email: 'ana@waterclean.demo', senha: '123456' }
        ];

        // ---------------- Clientes ----------------
        const clientes = [
            { id: 'c1', codigo: 'CLI-001', nome: 'Hotel Horizonte', razao: 'Hotel Horizonte Ltda.', documento: '12.345.678/0001-90', contato: 'Juliana Ribeiro', telefone: '(11) 98888-1001', email: 'governanca@hotelhorizonte.com.br', cidade: 'São Paulo/SP', situacao: 'ativo', criadoEm: day(120, 9) },
            { id: 'c2', codigo: 'CLI-002', nome: 'Clínica Vida', razao: 'Clínica Vida Serviços Médicos S/A', documento: '23.456.789/0001-01', contato: 'Dr. Paulo Mendes', telefone: '(11) 97777-2002', email: 'compras@clinicavida.com.br', cidade: 'Santo André/SP', situacao: 'ativo', criadoEm: day(90, 10) },
            { id: 'c3', codigo: 'CLI-003', nome: 'Restaurante Central', razao: 'Central Gastronomia ME', documento: '34.567.890/0001-12', contato: 'Fernanda Costa', telefone: '(11) 96666-3003', email: 'adm@restcentral.com.br', cidade: 'São Paulo/SP', situacao: 'ativo', criadoEm: day(60, 14) },
            { id: 'c4', codigo: 'CLI-004', nome: 'Pousada Mar Azul', razao: 'Pousada Mar Azul Eireli', documento: '45.678.901/0001-23', contato: 'Roberto Alves', telefone: '(13) 95555-4004', email: 'contato@maraazul.com.br', cidade: 'Santos/SP', situacao: 'inativo', criadoEm: day(200, 11) }
        ];

        // ---------------- Peças ----------------
        const ciclo = ['recebida', 'em_lavagem', 'finalizada', 'expedida', 'entregue', 'cadastrada'];
        const modelos = {
            c1: [['HH', 'Lençol', 'Lençol casal 400 fios', 'Casal', 'Branco'], ['HH', 'Lençol', 'Lençol solteiro', 'Solteiro', 'Branco'], ['HH', 'Toalha', 'Toalha de banho', '70x140', 'Branco'], ['HH', 'Toalha', 'Toalha de rosto', '50x80', 'Branco'], ['HH', 'Fronha', 'Fronha padrão', '50x70', 'Branco'], ['HH', 'Tapete', 'Piso de banheiro', '45x70', 'Cinza']],
            c2: [['CV', 'Uniforme', 'Jaleco branco', 'M', 'Branco'], ['CV', 'Uniforme', 'Pijama cirúrgico', 'G', 'Verde'], ['CV', 'Lençol', 'Lençol hospitalar', 'Solteiro', 'Azul'], ['CV', 'Fronha', 'Fronha hospitalar', '50x70', 'Azul']],
            c3: [['RC', 'Uniforme', 'Dólmã de chef', 'G', 'Branco'], ['RC', 'Outro', 'Avental de cozinha', 'Único', 'Preto'], ['RC', 'Toalha', 'Pano de prato', '40x60', 'Xadrez']]
        };
        const qtd = { c1: 14, c2: 11, c3: 8 };
        const conserv = ['Boa', 'Boa', 'Nova', 'Regular', 'Boa', 'Desgastada'];
        const pecas = [];
        let n = 0;
        ['c1', 'c2', 'c3'].forEach(cid => {
            for (let i = 1; i <= qtd[cid]; i++) {
                const m = modelos[cid][(i - 1) % modelos[cid].length];
                n++;
                const semEtiqueta = (cid === 'c3' && i === 8) || (cid === 'c2' && i === 11);
                pecas.push({
                    id: 'p' + n,
                    codigo: m[0] + '-' + String(i).padStart(4, '0'),
                    clienteId: cid,
                    tipo: m[1], descricao: m[2], tamanho: m[3], cor: m[4], modelo: '',
                    conservacao: conserv[n % conserv.length],
                    status: ciclo[(n - 1) % ciclo.length],
                    epc: semEtiqueta ? null : epcOf(n),
                    tid: semEtiqueta ? null : tidOf(n),
                    observacoes: '',
                    criadoEm: day(30 - (n % 20), 9, n % 60),
                    atualizadoEm: day(n % 6, 10, n % 60)
                });
            }
        });

        const byCode = c => pecas.find(p => p.codigo === c);

        // ---------------- Sessões ----------------
        const mkEvents = (codes, start, extra) => {
            const evs = [];
            let t = start + 60000;
            codes.forEach(c => {
                const p = byCode(c);
                if (!p || !p.epc) return;
                evs.push({ epc: p.epc, tid: p.tid, ts: t, valid: true });
                t += 60000;
            });
            (extra || []).forEach(e => { evs.push(Object.assign({ ts: t, valid: true }, e)); t += 60000; });
            return evs;
        };

        const defs = [
            { numero: 1, op: 'recebimento', modo: 'mista', d: 6, h: 8, m: 10, dur: 22, user: 'u2', codes: ['HH-0001', 'HH-0007', 'HH-0013', 'CV-0005', 'RC-0006', 'HH-0002', 'CV-0002', 'RC-0001', 'CV-0006', 'HH-0008'] },
            { numero: 2, op: 'lavagem', modo: 'lote', d: 5, h: 9, m: 30, dur: 25, user: 'u2', clienteId: 'c1', esperadas: ['HH-0002', 'HH-0008', 'HH-0014', 'HH-0003'], codes: ['HH-0002', 'HH-0008', 'HH-0014'], obs: 'HH-0003 não veio no carrinho de lavagem.' },
            { numero: 3, op: 'finalizacao', modo: 'mista', d: 4, h: 14, m: 0, dur: 20, user: 'u1', codes: ['HH-0003', 'HH-0009', 'CV-0001', 'CV-0007', 'RC-0002', 'RC-0007'] },
            { numero: 4, op: 'inventario', modo: 'inventario', d: 3, h: 10, m: 0, dur: 35, user: 'u2', local: 'Estoque · Prateleira A', codes: ['HH-0006', 'HH-0012', 'CV-0004', 'CV-0010', 'RC-0005'] },
            { numero: 5, op: 'entrega', modo: 'cliente', d: 2, h: 16, m: 40, dur: 15, user: 'u1', clienteId: 'c1', codes: ['HH-0005', 'HH-0011'] },
            { numero: 6, op: 'recebimento', modo: 'mista', d: 1, h: 8, m: 10, dur: 18, user: 'u2', codes: ['HH-0001', 'HH-0007', 'HH-0013', 'CV-0005', 'CV-0011', 'RC-0006', 'HH-0002', 'CV-0006', 'RC-0001', 'HH-0008'] },
            { numero: 7, op: 'expedicao', modo: 'cliente', d: 1, h: 15, m: 0, dur: 20, user: 'u1', clienteId: 'c2', codes: ['CV-0001', 'CV-0002', 'CV-0003', 'CV-0004', 'CV-0005', 'HH-0003'], unknown: ['E28011FF0000000000009003'], obs: 'Uma peça do Hotel Horizonte apareceu misturada.' }
        ];

        const sessoes = defs.map(df => {
            const inicio = day(df.d, df.h, df.m);
            const eventos = mkEvents(df.codes, inicio, (df.unknown || []).map(epc => ({ epc, tid: null })));
            const op = DOMAIN.operacao(df.op);
            const s = {
                id: 's' + df.numero, numero: df.numero, operacao: df.op, modo: df.modo,
                clienteId: df.clienteId || null,
                esperadas: df.esperadas ? df.esperadas.map(c => byCode(c).id) : null,
                local: df.local || null,
                operadorId: df.user, operadorNome: users.find(u => u.id === df.user).nome,
                inicio, fim: inicio + df.dur * 60000,
                status: 'concluida', observacoes: df.obs || '',
                eventos, movimentos: []
            };
            // Movimentações coerentes com a situação atual das peças
            if (op.etapa) {
                df.codes.forEach(c => {
                    const p = byCode(c);
                    if (!p) return;
                    if (s.modo === 'cliente' && p.clienteId !== s.clienteId) return;
                    if (p.status === op.etapa) {
                        const idx = DOMAIN.ETAPAS.findIndex(e => e.id === op.etapa);
                        s.movimentos.push({ pecaId: p.id, de: DOMAIN.ETAPAS[Math.max(0, idx - 1)].id, para: op.etapa });
                    }
                });
            }
            return s;
        });

        const etiquetasSemVinculo = [
            { epc: 'E28011FF0000000000009003', tid: null, primeiraLeitura: day(1, 15, 7), ultimaLeitura: day(1, 15, 7), sessaoId: 's7', leituras: 1 }
        ];

        return {
            version: 2,
            seq: { sessao: sessoes.length },
            users, clientes, pecas, sessoes, etiquetasSemVinculo,
            vinculos: [],
            activeSessionId: null
        };
    }

    return { build, epcOf };
})();
