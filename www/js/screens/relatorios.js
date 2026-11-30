/**
 * Relatórios (redesenhado): período, indicadores, gráficos e abas temáticas.
 */
Screens.register('relatorios', {
    title: 'Relatórios',
    async render(el, params) {
        el.innerHTML = UI.skeleton(4);
        const snap = await Api.snapshot();
        const { clientes, pecas, semVinculo, idx } = snap;
        const concluidas = snap.sessoes.filter(s => s.status === 'concluida');
        const cliName = id => (idx.clientes.get(id) || {}).nome || '—';

        const st = { periodo: Store.read('relPeriodo', '7'), tab: params.tab || 'geral' };

        el.innerHTML = `
            ${Router.canGoBack ? Router.backLink() : ''}
            <div class="page-head">
                <div><h1>Relatórios</h1><p>Gerado em ${U.fmtDateTime(Date.now())}</p></div>
                <div class="row-flex no-print">
                    <button class="icon-btn" id="rCsv" aria-label="Exportar CSV" style="background:var(--surface);border:1px solid var(--border)">${Icon('download')}</button>
                    <button class="icon-btn" id="rPrint" aria-label="Imprimir" style="background:var(--surface);border:1px solid var(--border)">${Icon('printer')}</button>
                </div>
            </div>
            <div class="period">
                <button data-p="7">7 dias</button><button data-p="30">30 dias</button><button data-p="all">Tudo</button>
            </div>
            <div id="rHero"></div>
            <div class="seg-tabs" id="rTabs"></div>
            <div id="rPane"></div>`;

        const $ = s => el.querySelector(s);

        function inPeriod() {
            if (st.periodo === 'all') return concluidas;
            const from = U.startOfDay(Date.now() - (+st.periodo - 1) * 86400000).getTime();
            return concluidas.filter(s => s.inicio >= from);
        }

        function compute() {
            const ss = inPeriod();
            const unicas = new Set(), porDia = {};
            let eventos = 0;
            ss.forEach(s => {
                eventos += s.resumo.eventos;
                s.resumo.reconhecidas.forEach(r => unicas.add(r.epc));
                const d = U.startOfDay(s.inicio).getTime();
                porDia[d] = (porDia[d] || 0) + s.resumo.reconhecidas.length;
            });
            const diverg = ss.filter(s => s.resumo.temDivergencia);
            const movs = [];
            ss.forEach(s => s.movimentos.forEach(m => movs.push(Object.assign({ s }, m))));
            return { ss, unicas, eventos, diverg, movs, porDia };
        }

        function hero(c) {
            const days = [];
            for (let i = 6; i >= 0; i--) {
                const d = U.startOfDay(Date.now() - i * 86400000);
                days.push({ d, n: c.porDia[d.getTime()] || 0 });
            }
            const max = Math.max(1, ...days.map(x => x.n));
            const wd = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
            $('#rHero').innerHTML = `
                <div class="r-hero">
                    <small>Peças lidas · ${st.periodo === 'all' ? 'todo o período' : 'últimos ' + st.periodo + ' dias'}</small>
                    <div class="big">${c.unicas.size}<span>de ${pecas.length} cadastradas</span></div>
                    <div class="r-hero-row">
                        <div><b>${c.ss.length}</b><span>Sessões</span></div>
                        <div><b>${c.movs.length}</b><span>Movimentações</span></div>
                        <div><b>${c.diverg.length}</b><span>Com divergência</span></div>
                    </div>
                    <div class="spark">${days.map((x, i) => `<div><i class="${x.n ? '' : 'zero'}" style="height:${Math.max(4, x.n / max * 100)}%;animation-delay:${i * 50}ms"></i><span>${wd[x.d.getDay()]}</span></div>`).join('')}</div>
                </div>`;
        }

        function tabs(c) {
            const t = [
                ['geral', 'pie-chart', 'Visão geral'],
                ['clientes', 'building', 'Por cliente'],
                ['movs', 'activity', 'Movimentações'],
                ['diverg', 'alert-triangle', 'Divergências', c.diverg.length],
                ['semvinculo', 'tag', 'Não cadastradas', semVinculo.length]
            ];
            if (st.tab === 'divergencias') st.tab = 'diverg';
            $('#rTabs').innerHTML = t.map(([id, ic, l, n]) => `<button data-t="${id}" class="${st.tab === id ? 'active' : ''}">${Icon(ic)}${l}${n ? `<span class="n">${n}</span>` : ''}</button>`).join('');
            $('#rTabs').querySelectorAll('[data-t]').forEach(b => b.onclick = () => {
                st.tab = b.dataset.t; U.vibrate(5);
                $('#rTabs').querySelectorAll('button').forEach(x => x.classList.toggle('active', x === b));
                b.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
                pane(c);
            });
        }

        // ---------------------------------------------------------------- panes
        function pane(c) {
            const fn = { geral: paneGeral, clientes: paneClientes, movs: paneMovs, diverg: paneDiverg, semvinculo: paneSemVinculo }[st.tab] || paneGeral;
            $('#rPane').innerHTML = `<div class="tab-pane">${fn(c)}</div>`;
            Icon.hydrate($('#rPane'));
            requestAnimationFrame(() => setTimeout(() => {
                $('#rPane').querySelectorAll('[data-w]').forEach(b => b.style.width = b.dataset.w + '%');
                $('#rPane').querySelectorAll('circle[data-dash]').forEach(ci => ci.setAttribute('stroke-dasharray', ci.dataset.dash));
            }, 40));
            $('#rPane').querySelectorAll('[data-sessao]').forEach(b => b.onclick = () => Router.go('sessao', { id: b.dataset.sessao }));
            $('#rPane').querySelectorAll('[data-vinc]').forEach(b => b.onclick = () => PecaForm.open({ epc: b.dataset.vinc, clienteId: b.dataset.cli || '' }).then(r => { if (r) Router.refresh(); }));
            $('#rPane').querySelectorAll('[data-cli]').forEach(b => b.onclick = () => Router.go('cliente', { id: b.dataset.cli }));
        }

        function donut(items, total, label) {
            const R = 52, C = 2 * Math.PI * R;
            let off = 0;
            const arcs = items.filter(x => x.n).map(x => {
                const len = x.n / total * C;
                const gap = items.filter(y => y.n).length > 1 ? 2 : 0;
                const a = `<circle r="${R}" cx="66" cy="66" stroke="${x.color}" stroke-dasharray="0 ${C}" data-dash="${Math.max(0, len - gap)} ${C}" stroke-dashoffset="${-off}"></circle>`;
                off += len;
                return a;
            }).join('');
            return `<div class="donut"><svg viewBox="0 0 132 132"><circle r="${R}" cx="66" cy="66" stroke="#edf1f6"></circle>${arcs}</svg>
                <div class="center"><b>${total}</b><small>${label}</small></div></div>`;
        }

        function paneGeral(c) {
            const etapas = DOMAIN.ETAPAS.map(e => ({ label: e.label, color: e.color, n: pecas.filter(p => p.status === e.id).length }));
            const tipos = DOMAIN.TIPOS.map(t => ({ t, n: pecas.filter(p => p.tipo === t).length })).filter(x => x.n).sort((a, b) => b.n - a.n);
            const maxT = Math.max(1, ...tipos.map(x => x.n));
            const ops = DOMAIN.OPERACOES.map(o => ({ o, n: c.ss.filter(s => s.operacao === o.id).length })).filter(x => x.n);
            const semTag = pecas.filter(p => !p.epc).length;
            return `
                <div class="card card-pad">
                    <div class="card-title"><h3>Peças por etapa</h3></div>
                    <div class="donut-wrap">${donut(etapas, pecas.length, 'peças')}
                        <div class="legend">${etapas.map(e => `<div style="--c:${e.color}"><i></i><span>${e.label}</span><b>${e.n}</b></div>`).join('')}</div>
                    </div>
                    <p class="hint mt-16">Situação atual de todas as peças cadastradas, independente do período.</p>
                </div>

                <div class="card card-pad">
                    <div class="card-title"><h3>Por tipo de peça</h3></div>
                    ${tipos.map(x => `<div class="hbar-row"><div class="lbl">${Icon(x.t === 'Uniforme' ? 'shirt' : 'package')}${U.esc(x.t)}</div><div class="bar"><span data-w="${x.n / maxT * 100}">${x.n}</span></div></div>`).join('')}
                </div>

                <div class="card card-pad">
                    <div class="card-title"><h3>Sessões por operação</h3></div>
                    ${ops.length ? `<div class="summary-list">${ops.map(x => `<div><span>${x.o.label}</span><b>${x.n}</b></div>`).join('')}</div>` : '<p class="muted">Nenhuma sessão no período.</p>'}
                </div>

                <div class="kpis">
                    <div class="kpi"><div class="kpi-label">Eventos de leitura</div><div class="kpi-value">${c.eventos}</div><div class="kpi-foot">no período</div></div>
                    <div class="kpi ${semTag ? 'warn' : ''}"><div class="kpi-label">Peças sem etiqueta</div><div class="kpi-value">${semTag}</div><div class="kpi-foot">de ${pecas.length} cadastradas</div></div>
                </div>`;
        }

        function paneClientes(c) {
            return `<div class="card">${clientes.filter(cl => cl.totalPecas || cl.situacao === 'ativo').map(cl => {
                const ps = pecas.filter(p => p.clienteId === cl.id);
                const et = DOMAIN.ETAPAS.map(e => ({ e, n: ps.filter(p => p.status === e.id).length }));
                const sess = c.ss.filter(s => s.resumo.porCliente[cl.id]);
                const lidas = new Set(); sess.forEach(s => s.resumo.porCliente[cl.id].forEach(r => lidas.add(r.epc)));
                return `<div class="client-report">
                    <button class="cr-head" data-cli="${cl.id}" style="width:100%;text-align:left">
                        <span class="li-ico">${Icon('building')}</span>
                        <span><strong>${U.esc(cl.nome)}</strong><small>${U.plural(sess.length, 'sessão', 'sessões')} · ${U.plural(lidas.size, 'peça lida', 'peças lidas')}</small></span>
                        <span class="total"><b>${ps.length}</b><small class="muted">peças</small></span>
                    </button>
                    <div class="stack-bar">${et.filter(x => x.n).map(x => `<i style="--c:${x.e.color};flex-grow:${x.n}"></i>`).join('') || '<i style="--c:#e2e8f0;flex-grow:1"></i>'}</div>
                    <div class="mini-stats">${et.map(x => `<div style="--c:${x.e.color}"><b>${x.n}</b><span>${x.e.label}</span></div>`).join('')}</div>
                </div>`;
            }).join('')}</div>`;
        }

        function paneMovs(c) {
            const ss = c.ss.filter(s => s.movimentos.length);
            if (!ss.length) return UI.empty('activity', 'Sem movimentações', 'Nenhuma peça mudou de etapa no período.');
            const byDay = U.groupBy(ss, s => U.startOfDay(s.inicio).getTime());
            return `<div class="timeline">${Object.keys(byDay).sort((a, b) => b - a).map(d => `
                <div class="tl-day">${U.relDay(+d)}</div>
                ${byDay[d].map(s => {
                const alvo = DOMAIN.etapa(DOMAIN.operacao(s.operacao).etapa);
                const de = U.groupBy(s.movimentos, m => m.de);
                return `<div class="tl-item" style="--c:${alvo.color}"><button class="tl-card" data-sessao="${s.id}">
                        <div class="tl-top"><strong>#${s.numero} · ${U.esc(DOMAIN.operacao(s.operacao).label)}</strong><small>${U.fmtTime(s.inicio)}</small></div>
                        <small>${U.esc(s.operadorNome)} · ${U.plural(s.movimentos.length, 'peça movimentada', 'peças movimentadas')}</small>
                        <div class="tl-flow">${Object.keys(de).map(k => `${UI.badgeEtapa(k)}<span class="muted" style="font-size:12px;font-weight:700">${de[k].length}×</span>`).join('')}${Icon('arrow-right')}${UI.badgeEtapa(alvo.id)}</div>
                    </button></div>`;
            }).join('')}`).join('')}</div>`;
        }

        function paneDiverg(c) {
            const items = [];
            c.diverg.forEach(s => {
                s.resumo.divergentes.forEach(r => items.push({ s, ico: 'shuffle', cls: 'red', t: r.peca.codigo + ' · ' + r.peca.tipo, d: r.divergencia === 'outro_cliente' ? 'Pertence a ' + cliName(r.peca.clienteId) + ', lida na conferência de ' + cliName(s.clienteId) + '.' : 'Lida fora da lista esperada do lote.' }));
                s.resumo.faltantes.forEach(p => items.push({ s, ico: 'minus', cls: 'red', t: p.codigo + ' · ' + p.tipo, d: 'Esperada no lote e não lida.' }));
                s.resumo.semCadastro.forEach(r => items.push({ s, ico: 'tag', cls: 'amber', t: 'Etiqueta sem cadastro', d: r.epc, mono: true }));
            });
            if (!items.length) return UI.empty('check-circle', 'Nenhuma divergência', 'Todas as sessões do período bateram com o esperado.');
            const bySess = U.groupBy(items, x => x.s.id);
            return Object.keys(bySess).map(id => {
                const s = bySess[id][0].s;
                return `<div class="card group-card" style="margin-bottom:12px">
                    <button class="group-head" data-sessao="${s.id}" style="width:100%;text-align:left">
                        <span><strong>#${s.numero} · ${U.esc(DOMAIN.operacao(s.operacao).label)}</strong><br><small class="muted">${U.fmtDateTime(s.inicio)} · ${U.esc(s.operadorNome)}</small></span>
                        <span class="gh-right"><span class="badge badge-danger">${bySess[id].length}</span>${Icon('chevron-right')}</span>
                    </button>
                    ${bySess[id].map(x => `<div class="issue"><span class="issue-ico ${x.cls}">${Icon(x.ico)}</span><div style="min-width:0"><strong>${U.esc(x.t)}</strong><p class="${x.mono ? 'mono' : ''}" style="word-break:break-all">${U.esc(x.d)}</p></div></div>`).join('')}
                </div>`;
            }).join('');
        }

        function paneSemVinculo() {
            if (!semVinculo.length) return UI.empty('check-circle', 'Tudo cadastrado', 'Todas as etiquetas coletadas já têm cadastro de peça.');
            return `<div class="alert-box alert-danger mb-12">${Icon('alert-triangle')}<p>Etiquetas coletadas que ainda não têm cadastro de peça. ${Api.auth.isAdmin() ? 'Cadastre-as para que passem a ser reconhecidas.' : 'Um administrador precisa cadastrá-las.'}</p></div>
                <div class="list">${semVinculo.map(x => `
                <div class="list-item">
                    <span class="issue-ico red">${Icon('tag')}</span>
                    <div class="li-main"><div class="li-epc" style="font-size:13px">${U.esc(x.epc)}</div>
                    <div class="li-sub">Vista ${U.relDay(x.ultimaLeitura).toLowerCase()} às ${U.fmtTime(x.ultimaLeitura)} · ${U.plural(x.leituras, 'leitura')}</div></div>
                    ${Api.auth.isAdmin() ? `<button class="btn btn-soft btn-sm" data-vinc="${U.esc(x.epc)}" data-cli="${U.esc(x.clienteId || '')}">${Icon('plus')}<span>Cadastrar</span></button>` : '<span class="badge badge-danger">Não cadastrada</span>'}
                </div>`).join('')}</div>`;
        }

        // ---------------------------------------------------------------- export
        function exportCsv(c) {
            let rows, name;
            if (st.tab === 'clientes') {
                rows = [['Cliente', 'Código', 'Total'].concat(DOMAIN.ETAPAS.map(e => e.label))];
                clientes.forEach(cl => { const ps = pecas.filter(p => p.clienteId === cl.id); rows.push([cl.nome, cl.codigo, ps.length].concat(DOMAIN.ETAPAS.map(e => ps.filter(p => p.status === e.id).length))); });
                name = 'relatorio-clientes';
            } else if (st.tab === 'movs') {
                rows = [['Sessão', 'Data', 'Operador', 'Peça', 'Cliente', 'De', 'Para']];
                c.movs.forEach(m => { const p = idx.byId.get(m.pecaId); rows.push(['#' + m.s.numero, U.fmtDateTime(m.s.inicio), m.s.operadorNome, p ? p.codigo : m.pecaId, p ? cliName(p.clienteId) : '', DOMAIN.etapa(m.de).label, DOMAIN.etapa(m.para).label]); });
                name = 'relatorio-movimentacoes';
            } else if (st.tab === 'diverg') {
                rows = [['Sessão', 'Data', 'Tipo', 'Peça/EPC', 'Detalhe']];
                c.diverg.forEach(s => {
                    s.resumo.divergentes.forEach(r => rows.push(['#' + s.numero, U.fmtDateTime(s.inicio), r.divergencia, r.peca.codigo, cliName(r.peca.clienteId)]));
                    s.resumo.faltantes.forEach(p => rows.push(['#' + s.numero, U.fmtDateTime(s.inicio), 'faltante', p.codigo, '']));
                    s.resumo.semCadastro.forEach(r => rows.push(['#' + s.numero, U.fmtDateTime(s.inicio), 'sem_cadastro', r.epc, '']));
                });
                name = 'relatorio-divergencias';
            } else if (st.tab === 'semvinculo') {
                rows = [['EPC', 'TID', 'Primeira leitura', 'Última leitura', 'Leituras']];
                semVinculo.forEach(x => rows.push([x.epc, x.tid || '', U.fmtDateTime(x.primeiraLeitura), U.fmtDateTime(x.ultimaLeitura), x.leituras]));
                name = 'relatorio-etiquetas-sem-vinculo';
            } else {
                rows = [['Peça', 'Cliente', 'Tipo', 'Descrição', 'Etapa', 'Etiqueta (EPC)', 'Peso médio (kg)']];
                pecas.forEach(p => rows.push([p.codigo, cliName(p.clienteId), p.tipo, p.descricao, DOMAIN.etapa(p.status).label, p.epc || '', p.pesoMedio == null ? '' : p.pesoMedio]));
                name = 'relatorio-pecas';
            }
            U.exportFile(name + '.csv', U.csv(rows));
            UI.toast(name + '.csv gerado.', 'success');
        }

        // ---------------------------------------------------------------- init
        function all() {
            Store.write('relPeriodo', st.periodo);
            el.querySelectorAll('.period [data-p]').forEach(b => b.classList.toggle('active', b.dataset.p === st.periodo));
            const c = compute();
            hero(c); tabs(c); pane(c);
            return c;
        }
        let cur = all();
        el.querySelectorAll('.period [data-p]').forEach(b => b.onclick = () => { st.periodo = b.dataset.p; U.vibrate(5); cur = all(); });
        $('#rCsv').onclick = () => exportCsv(cur);
        $('#rPrint').onclick = () => {
            if (!U.printPage()) UI.alert({ tone: 'info', icon: 'printer', title: 'Impressão indisponível', message: 'A impressão direta ficará disponível com o plugin de impressão instalado no app. Por enquanto, exporte o CSV.' });
        };
    }
});
