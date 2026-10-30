/**
 * Início (dashboard).
 */
Screens.register('inicio', {
    title: 'Início',
    async render(el) {
        const user = Api.auth.user();
        el.innerHTML = `
            <div class="hello">
                <h1>Olá, ${U.esc(user.nome.split(' ')[0])}</h1>
                <p>Resumo operacional da Water Clean</p>
            </div>
            <div id="hmActive"></div>
            <div class="kpis">${'<div class="sk sk-block"></div>'.repeat(6)}</div>`;

        const snap = await Api.snapshot();
        const ativa = await Api.sessoes.ativa();
        const { clientes, pecas, sessoes, semVinculo } = snap;

        const hoje = sessoes.filter(s => U.isToday(s.inicio));
        const epcsHoje = new Set();
        let eventosHoje = 0;
        hoje.forEach(s => { s.eventos.forEach(e => { eventosHoje++; if (e.valid) epcsHoje.add(e.epc); }); });
        const comDiverg = sessoes.filter(s => s.status === 'concluida' && s.resumo.temDivergencia).length;
        const ativos = clientes.filter(c => c.situacao === 'ativo').length;
        const semEtiqueta = pecas.filter(p => !p.epc).length;

        const porEtapa = DOMAIN.ETAPAS.map(e => ({ e, n: pecas.filter(p => p.status === e.id).length }));
        const max = Math.max(1, ...porEtapa.map(x => x.n));
        const recentes = sessoes.filter(s => s.status !== 'em_andamento').slice(0, 3);

        el.innerHTML = `
            <div class="hello">
                <h1>Olá, ${U.esc(user.nome.split(' ')[0])}</h1>
                <p>Resumo operacional da Water Clean</p>
            </div>
            ${ativa ? `
            <button class="active-session" data-go="sessao-ativa">
                <span class="pulse-dot"></span>
                <span><strong>Sessão #${ativa.numero} em andamento</strong><small>${U.esc(DOMAIN.operacao(ativa.operacao).label)} · ${U.esc(DOMAIN.modo(ativa.modo).label)} · ${U.plural(new Set(ativa.eventos.filter(e => e.valid).map(e => e.epc)).size, 'peça lida', 'peças lidas')}</small></span>
                ${Icon('chevron-right')}
            </button>` : ''}

            <div class="kpis stagger">
                <button class="kpi" data-go="pecas">
                    <div class="kpi-label">Peças cadastradas</div><span class="kpi-ico">${Icon('package')}</span>
                    <div class="kpi-value">${pecas.length}</div>
                    ${semEtiqueta ? `<div class="kpi-foot">${semEtiqueta} sem etiqueta</div>` : ''}
                </button>
                <button class="kpi" data-go="clientes">
                    <div class="kpi-label">Clientes ativos</div><span class="kpi-ico">${Icon('users')}</span>
                    <div class="kpi-value">${ativos}</div>
                </button>
                <div class="kpi">
                    <div class="kpi-label">Peças únicas lidas hoje</div><span class="kpi-ico">${Icon('scan')}</span>
                    <div class="kpi-value">${epcsHoje.size}</div>
                    <div class="kpi-foot">${U.plural(eventosHoje, 'evento')} de leitura recebidos</div>
                </div>
                <button class="kpi" data-go="historico">
                    <div class="kpi-label">Sessões hoje</div><span class="kpi-ico">${Icon('activity')}</span>
                    <div class="kpi-value">${hoje.length}</div>
                </button>
                <button class="kpi warn" data-go="relatorios" data-tab-r="semvinculo">
                    <div class="kpi-label">Etiquetas sem vínculo</div><span class="kpi-ico">${Icon('tag')}</span>
                    <div class="kpi-value">${semVinculo.length}</div>
                    <div class="kpi-foot">Detectadas em leituras</div>
                </button>
                <button class="kpi ${comDiverg ? 'danger' : ''}" data-go="relatorios" data-tab-r="divergencias">
                    <div class="kpi-label">Sessões com divergência</div><span class="kpi-ico">${Icon('alert-triangle')}</span>
                    <div class="kpi-value">${comDiverg}</div>
                </button>
            </div>

            <div class="section-title"><h2>Ações rápidas</h2></div>
            <div class="quick">
                <button class="primary" data-go="leitura">${Icon('scan')}<span>${ativa ? 'Continuar leitura' : 'Iniciar leitura'}</span></button>
                <button data-act="nova-peca">${Icon('package-plus')}<span>Cadastrar peça</span></button>
                <button data-go="vincular">${Icon('link')}<span>Vincular etiqueta</span></button>
                <button data-go="clientes">${Icon('building')}<span>Consultar cliente</span></button>
                <button class="full" data-go="leitor">${Icon('bluetooth')}<span>Leitor RFID</span></button>
            </div>

            <div class="section-title"><h2>Sessões recentes</h2><button class="link" data-go="historico">Ver histórico</button></div>
            ${recentes.length ? `<div class="list">${recentes.map(s => sessionRow(s)).join('')}</div>`
                : UI.empty('history', 'Nenhuma sessão ainda', 'As sessões de leitura concluídas aparecem aqui.')}

            <div class="section-title"><h2>Peças por etapa</h2></div>
            <div class="card stage-bars">
                ${porEtapa.map(x => `
                    <div class="stage-row">
                        <div class="row-top"><span>${x.e.label}</span><b>${x.n}</b></div>
                        <div class="bar"><span style="--c:${x.e.color}" data-w="${(x.n / max) * 100}"></span></div>
                    </div>`).join('')}
                <p class="hint">A etapa só muda quando uma sessão é concluída — uma leitura não comprova lavagem ou entrega.</p>
            </div>`;

        requestAnimationFrame(() => setTimeout(() => el.querySelectorAll('.bar > span').forEach(b => b.style.width = b.dataset.w + '%'), 60));

        el.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => {
            const go = b.dataset.go;
            if (go === 'leitura' && ativa) return Router.go('sessao-ativa', { id: ativa.id });
            if (go === 'sessao-ativa') return Router.go('sessao-ativa', { id: ativa.id });
            if (go === 'relatorios') return Router.go('relatorios', { tab: b.dataset.tabR });
            if (Router.TABS.includes(go)) return Router.tab(go);
            Router.go(go);
        }));
        el.querySelectorAll('[data-sessao]').forEach(b => b.addEventListener('click', () => Router.go('sessao', { id: b.dataset.sessao })));
        el.querySelector('[data-act="nova-peca"]').onclick = () => PecaForm.open({}).then(p => { if (p) Router.refresh(); });

        function sessionRow(s) {
            const op = DOMAIN.operacao(s.operacao);
            return `<button class="list-item" data-sessao="${s.id}">
                <div class="li-main">
                    <div class="li-title">#${s.numero} · ${U.esc(op.label)}</div>
                    <div class="li-sub">${U.esc(DOMAIN.modo(s.modo).label)} · ${U.fmtDateTime(s.inicio)}</div>
                </div>
                <div class="li-end">
                    ${s.resumo.temDivergencia && s.status === 'concluida' ? `<span class="badge badge-danger">${Icon('alert-triangle')}Divergência</span>` : UI.badgeSessao(s.status)}
                    <small>${U.plural(s.resumo.reconhecidas.length, 'peça')}</small>
                </div>
            </button>`;
        }
    }
});
