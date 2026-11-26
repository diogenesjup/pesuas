/**
 * Detalhe de uma sessão concluída/cancelada.
 */
Screens.register('sessao', {
    tab: 'mais',
    title: 'Sessão',
    async render(el, params) {
        el.innerHTML = UI.skeleton(4);
        const snap = await Api.snapshot();
        const s = snap.sessoes.find(x => x.id === params.id);
        if (!s) throw new Error('Sessão não encontrada.');
        if (s.status === 'em_andamento') { Router.go('sessao-ativa', { id: s.id }, { replace: true }); return; }

        const sum = s.resumo;
        const op = DOMAIN.operacao(s.operacao);
        const md = DOMAIN.modo(s.modo);
        const cli = id => snap.idx.clientes.get(id);
        const clientesNomes = Object.keys(sum.porCliente).map(id => (cli(id) || {}).nome).filter(Boolean);

        el.innerHTML = `
            ${params.fromActive ? '' : Router.backLink()}
            <div class="page-head">
                <div>
                    <h1>Sessão #${s.numero}</h1>
                    <p>${U.esc(op.label)} · ${U.esc(md.label)}</p>
                </div>
                ${s.pendente ? '<span class="badge badge-warning">Envio pendente</span>' : UI.badgeSessao(s.status)}
            </div>
            ${s.pendente ? `<div class="alert-box alert-warning mb-12">${Icon('wifi-off')}<p><b>Coletas ainda não enviadas.</b> Ficaram salvas neste aparelho e vão para a API assim que houver internet.</p></div>` : ''}
            <div class="btn-row no-print mb-12">
                <button class="btn btn-ghost btn-sm" id="ssCsv">${Icon('download')}<span>CSV</span></button>
                <button class="btn btn-ghost btn-sm" id="ssPrint">${Icon('printer')}<span>Imprimir</span></button>
                ${params.fromActive ? `<button class="btn btn-soft btn-sm" id="ssNew">${Icon('scan')}<span>Nova leitura</span></button>` : ''}
            </div>

            ${sum.temDivergencia && s.status === 'concluida' ? `
            <div class="alert-box alert-danger mb-12">${Icon('alert-triangle')}<div><p><b>Sessão com divergência.</b>
                ${[sum.divergentes.length ? U.plural(sum.divergentes.length, 'peça divergente', 'peças divergentes') : '',
                    sum.faltantes.length ? U.plural(sum.faltantes.length, 'faltante') : '',
                    sum.semCadastro.length ? U.plural(sum.semCadastro.length, 'peça não cadastrada', 'peças não cadastradas') : ''].filter(Boolean).join(' · ')}</p></div></div>` : ''}

            <div class="card card-pad">
                <div class="info-grid">
                    <div class="ig"><small>Operador</small><span>${U.esc(s.operadorNome)}</span></div>
                    <div class="ig"><small>Duração</small><span>${s.fim ? U.fmtDuration(s.fim - s.inicio) : '—'}</span></div>
                    <div class="ig"><small>Início</small><span>${U.fmtDateTime(s.inicio)}</span></div>
                    <div class="ig"><small>Término</small><span>${U.fmtDateTime(s.fim)}</span></div>
                    <div class="ig span-2"><small>${s.clienteId ? 'Cliente conferido' : 'Clientes'}</small><span>${U.esc(s.clienteId ? (cli(s.clienteId) || {}).nome : (clientesNomes.join(', ') || '—'))}</span></div>
                    ${s.local ? `<div class="ig span-2"><small>Local</small><span>${U.esc(s.local)}</span></div>` : ''}
                    <div class="ig span-2"><small>Movimentação</small><span>${op.etapa ? U.plural(s.movimentos.length, 'peça movimentada', 'peças movimentadas') + ' para “' + DOMAIN.etapa(op.etapa).label + '”' : 'Inventário (sem alteração de etapa)'}</span></div>
                    ${s.observacoes ? `<div class="ig span-2"><small>Observações</small><span>${U.esc(s.observacoes)}</span></div>` : ''}
                </div>
            </div>

            <div class="kpis">
                <div class="kpi hero"><div class="kpi-label">Peças reconhecidas</div><div class="kpi-value">${sum.reconhecidas.length}</div></div>
                <div class="kpi ${sum.semCadastro.length ? 'danger' : ''}"><div class="kpi-label">Não cadastradas</div><div class="kpi-value">${sum.semCadastro.length}</div></div>
                <div class="kpi"><div class="kpi-label">Eventos recebidos</div><div class="kpi-value">${sum.eventos}</div></div>
                <div class="kpi"><div class="kpi-label">Leituras repetidas</div><div class="kpi-value">${sum.repetidas}</div></div>
                <div class="kpi"><div class="kpi-label">Inválidos</div><div class="kpi-value">${sum.invalidos}</div></div>
                <div class="kpi"><div class="kpi-label">Última leitura</div><div class="kpi-value small">${sum.ultima ? U.fmtTime(sum.ultima, true) : '—'}</div></div>
            </div>

            <div class="section-title"><h2>Peças lidas</h2></div>
            <div id="ssGroups"></div>`;

        let html = '';
        const groups = Object.entries(sum.porCliente).sort((a, b) => {
            if (s.clienteId) return (a[0] === s.clienteId ? -1 : 1) - (b[0] === s.clienteId ? -1 : 1);
            return b[1].length - a[1].length;
        });
        groups.forEach(([cid, items]) => {
            const c = cli(cid);
            const isDiv = s.modo === 'cliente' && s.clienteId && cid !== s.clienteId;
            html += `<div class="card group-card ${isDiv ? 'diverg' : ''}" style="margin-bottom:12px">
                <div class="group-head"><strong>${U.esc(c ? c.nome : 'Cliente removido')}</strong><span class="gh-right">${isDiv ? `<span class="diverg-tag">${Icon('alert-triangle')}Divergência</span>` : ''}<span class="badge badge-count">${items.length}</span></span></div>
                ${items.map(r => `
                <button class="read-item" style="width:100%;text-align:left" data-peca="${r.peca.id}">
                    <div class="li-main">
                        <div class="li-title">${U.esc(r.peca.codigo)} · ${U.esc(r.peca.tipo)}</div>
                        <div class="li-sub">${U.esc(r.peca.descricao)}</div>
                        <div class="li-epc">${U.esc(r.epc)}</div>
                    </div>
                    <div class="li-end">
                        ${r.divergencia === 'outro_cliente' ? `<span class="diverg-tag">${Icon('alert-triangle')}Pertence a ${U.esc((cli(r.peca.clienteId) || {}).nome || '')}</span>`
                    : r.divergencia === 'extra' ? `<span class="diverg-tag">${Icon('alert-triangle')}Fora do lote</span>` : UI.badgeEtapa(r.peca.status)}
                        <small>${U.fmtTime(r.ts, true)}</small>
                    </div>
                </button>`).join('')}
            </div>`;
        });
        if (sum.semCadastro.length) {
            const admin = Api.auth.isAdmin();
            html += `<div class="card group-card diverg" style="margin-bottom:12px">
                <div class="group-head"><strong>Peças não cadastradas</strong><span class="badge badge-danger">${sum.semCadastro.length}</span></div>
                ${sum.semCadastro.map(r => `<div class="read-item nao-cad"><div class="li-main"><div class="li-epc">${U.esc(r.epc)}</div><div class="li-sub">Coleta registrada · ${admin ? 'cadastre para reconhecer a peça' : 'aguardando cadastro por um administrador'}</div></div>
                    <div class="li-end">${admin ? `<button class="btn btn-soft btn-sm" data-vinc="${U.esc(r.epc)}">${Icon('plus')}<span>Cadastrar</span></button>` : '<span class="badge badge-danger">Não cadastrada</span>'}<small>${U.fmtTime(r.ts, true)}</small></div></div>`).join('')}
            </div>`;
        }
        if (sum.faltantes.length) {
            html += `<div class="card group-card diverg" style="margin-bottom:12px">
                <div class="group-head"><strong>Faltantes do lote</strong><span class="badge badge-danger">${sum.faltantes.length}</span></div>
                ${sum.faltantes.map(p => `<div class="read-item"><div class="li-main"><div class="li-title">${U.esc(p.codigo)} · ${U.esc(p.tipo)}</div><div class="li-sub">${U.esc(p.descricao)}</div></div><div class="li-end">${UI.badgeEtapa(p.status)}</div></div>`).join('')}
            </div>`;
        }
        el.querySelector('#ssGroups').innerHTML = html || UI.empty('radio', 'Nenhuma peça lida', 'Esta sessão não recebeu leituras válidas.');

        el.querySelectorAll('[data-peca]').forEach(b => b.onclick = () => PecaForm.open({ id: b.dataset.peca }).then(r => { if (r) Router.refresh(); }));
        el.querySelectorAll('[data-vinc]').forEach(b => b.onclick = () => PecaForm.open({ epc: b.dataset.vinc, clienteId: s.clienteId || '' }).then(r => { if (r) Router.refresh(); }));
        const nb = el.querySelector('#ssNew');
        if (nb) nb.onclick = () => Router.tab('leitura');

        el.querySelector('#ssCsv').onclick = () => {
            const rows = [['Sessão', 'Operação', 'Modo', 'Cliente da peça', 'Código', 'Tipo', 'Descrição', 'EPC', 'Hora', 'Leituras', 'Divergência']];
            sum.reconhecidas.forEach(r => rows.push(['#' + s.numero, op.label, md.label, (cli(r.peca.clienteId) || {}).nome, r.peca.codigo, r.peca.tipo, r.peca.descricao, r.epc, U.fmtDateTime(r.ts), r.count, r.divergencia || '']));
            sum.semCadastro.forEach(r => rows.push(['#' + s.numero, op.label, md.label, '', '', '', 'Etiqueta sem cadastro', r.epc, U.fmtDateTime(r.ts), r.count, 'sem_cadastro']));
            sum.faltantes.forEach(p => rows.push(['#' + s.numero, op.label, md.label, (cli(p.clienteId) || {}).nome, p.codigo, p.tipo, p.descricao, p.epc || '', '', 0, 'faltante']));
            U.exportFile('sessao-' + s.numero + '.csv', U.csv(rows));
            UI.toast('Arquivo sessao-' + s.numero + '.csv gerado.', 'success');
        };
        el.querySelector('#ssPrint').onclick = () => {
            if (!U.printPage()) UI.alert({ tone: 'info', icon: 'printer', title: 'Impressão indisponível', message: 'A impressão direta ficará disponível com o plugin de impressão instalado no app. Por enquanto, exporte o CSV.' });
        };
    }
});
