/**
 * Histórico de sessões com filtros.
 */
Screens.register('historico', {
    title: 'Histórico',
    async render(el) {
        el.innerHTML = UI.skeleton(5);
        const snap = await Api.snapshot();
        const sessoes = snap.sessoes.filter(s => s.status !== 'em_andamento');
        const operadores = Array.from(new Set(sessoes.map(s => s.operadorNome))).sort();
        const st = Object.assign({ de: '', ate: '', cliente: '', operador: '', operacao: '', status: '', diverg: '' }, Store.read('filtroHist', {}));

        const nFiltros = () => Object.values(st).filter(Boolean).length;

        el.innerHTML = `
            ${Router.canGoBack ? Router.backLink() : ''}
            <div class="page-head">
                <div><h1>Histórico</h1><p id="hCount"></p></div>
                <button class="btn btn-ghost" id="hFilter">${Icon('filter')}<span>Filtros</span><span class="badge badge-count hidden" id="hN"></span></button>
            </div>
            <div class="filters" id="hChips"></div>
            <div id="hList"></div>`;

        const $ = s => el.querySelector(s);
        const cliName = id => (snap.idx.clientes.get(id) || {}).nome;

        function apply() {
            const de = st.de ? new Date(st.de + 'T00:00:00').getTime() : 0;
            const ate = st.ate ? new Date(st.ate + 'T23:59:59').getTime() : Infinity;
            return sessoes.filter(s =>
                s.inicio >= de && s.inicio <= ate &&
                (!st.cliente || s.clienteId === st.cliente || s.resumo.porCliente[st.cliente]) &&
                (!st.operador || s.operadorNome === st.operador) &&
                (!st.operacao || s.operacao === st.operacao) &&
                (!st.status || s.status === st.status) &&
                (!st.diverg || (st.diverg === 'com' ? s.resumo.temDivergencia : !s.resumo.temDivergencia)));
        }

        function draw() {
            Store.write('filtroHist', st);
            const n = nFiltros();
            $('#hN').textContent = n; $('#hN').classList.toggle('hidden', !n);
            const chips = [];
            if (st.de || st.ate) chips.push(['periodo', (st.de ? U.fmtDate(st.de + 'T00:00') : '…') + ' → ' + (st.ate ? U.fmtDate(st.ate + 'T00:00') : '…')]);
            if (st.cliente) chips.push(['cliente', cliName(st.cliente)]);
            if (st.operador) chips.push(['operador', st.operador]);
            if (st.operacao) chips.push(['operacao', DOMAIN.operacao(st.operacao).label]);
            if (st.status) chips.push(['status', DOMAIN.STATUS_SESSAO[st.status].label]);
            if (st.diverg) chips.push(['diverg', st.diverg === 'com' ? 'Com divergência' : 'Sem divergência']);
            $('#hChips').innerHTML = chips.map(([k, l]) => `<button class="chip active" data-k="${k}">${U.esc(l)}${Icon('x')}</button>`).join('');
            $('#hChips').style.display = chips.length ? '' : 'none';
            $('#hChips').querySelectorAll('[data-k]').forEach(b => b.onclick = () => {
                if (b.dataset.k === 'periodo') { st.de = ''; st.ate = ''; } else st[b.dataset.k] = '';
                draw();
            });

            const list = apply();
            $('#hCount').textContent = U.plural(list.length, 'sessão', 'sessões');
            if (!list.length) { $('#hList').innerHTML = UI.empty('history', 'Nenhuma sessão', 'Nenhuma sessão corresponde aos filtros.'); return; }

            const byDay = U.groupBy(list, s => U.startOfDay(s.inicio).getTime());
            $('#hList').innerHTML = Object.keys(byDay).sort((a, b) => b - a).map(d => `
                <div class="tl-day" style="margin:16px 0 8px;padding:0">${U.relDay(+d)}</div>
                <div class="list">${byDay[d].map(s => {
                const op = DOMAIN.operacao(s.operacao);
                const nomes = s.clienteId ? cliName(s.clienteId) : Object.keys(s.resumo.porCliente).map(cliName).join(', ');
                return `<button class="list-item" data-id="${s.id}">
                        <div class="li-main">
                            <div class="li-title">#${s.numero} · ${U.esc(op.label)}</div>
                            <div class="li-sub">${U.esc(DOMAIN.modo(s.modo).label)} · ${U.esc(s.operadorNome)} · ${U.fmtTime(s.inicio)}</div>
                            <div class="li-sub">${U.plural(s.resumo.reconhecidas.length, 'peça')}${s.resumo.semCadastro.length ? ' · <span style="color:var(--danger);font-weight:600">' + s.resumo.semCadastro.length + ' não cadastrada' + (s.resumo.semCadastro.length > 1 ? 's' : '') + '</span>' : ''} · ${U.plural(s.resumo.eventos, 'evento')}${nomes ? ' · ' + U.esc(nomes) : ''}</div>
                        </div>
                        <div class="li-end">${s.pendente ? '<span class="badge badge-warning">Envio pendente</span>' : UI.badgeSessao(s.status)}${s.resumo.temDivergencia && s.status === 'concluida' ? `<span class="badge badge-danger">${Icon('alert-triangle')}Divergência</span>` : ''}</div>
                    </button>`;
            }).join('')}</div>`).join('');
            el.querySelectorAll('[data-id]').forEach(b => b.onclick = () => Router.go('sessao', { id: b.dataset.id }));
        }

        $('#hFilter').onclick = () => {
            const sel = (id, opts, v) => `<select class="select" name="${id}">${opts.map(o => `<option value="${U.esc(o[0])}" ${o[0] === v ? 'selected' : ''}>${U.esc(o[1])}</option>`).join('')}</select>`;
            const content = U.h(`<form>
                <div class="form-grid">
                    <div class="field"><label>De</label><input class="input" type="date" name="de" value="${st.de}"></div>
                    <div class="field"><label>Até</label><input class="input" type="date" name="ate" value="${st.ate}"></div>
                </div>
                <div class="field"><label>Cliente</label>${sel('cliente', [['', 'Todos']].concat(snap.clientes.map(c => [c.id, c.nome])), st.cliente)}</div>
                <div class="field"><label>Operador</label>${sel('operador', [['', 'Todos']].concat(operadores.map(o => [o, o])), st.operador)}</div>
                <div class="field"><label>Operação</label>${sel('operacao', [['', 'Todas']].concat(DOMAIN.OPERACOES.map(o => [o.id, o.label])), st.operacao)}</div>
                <div class="form-grid">
                    <div class="field"><label>Situação</label>${sel('status', [['', 'Todas'], ['concluida', 'Concluída'], ['cancelada', 'Cancelada']], st.status)}</div>
                    <div class="field"><label>Divergências</label>${sel('diverg', [['', 'Todas'], ['com', 'Com divergência'], ['sem', 'Sem divergência']], st.diverg)}</div>
                </div>
            </form>`);
            const footer = U.h(`<div style="display:contents"><button class="btn btn-ghost" data-a="clear">Limpar</button><button class="btn btn-primary" data-a="apply">Aplicar filtros</button></div>`);
            const sh = UI.sheet({ title: 'Filtrar histórico', content, footer });
            footer.querySelector('[data-a="clear"]').onclick = () => { Object.keys(st).forEach(k => st[k] = ''); sh.close(); draw(); };
            footer.querySelector('[data-a="apply"]').onclick = () => { Object.assign(st, Object.fromEntries(new FormData(content).entries())); sh.close(); draw(); };
        };

        draw();
    }
});
