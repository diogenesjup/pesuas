/**
 * Mais + Meu perfil.
 */
Screens.register('mais', {
    title: 'Mais',
    render(el) {
        const u = Api.auth.user();
        el.innerHTML = `
            <div class="page-head"><div><h1>Mais</h1></div></div>
            <button class="card profile-card" style="width:100%;text-align:left" data-to="perfil">
                <span class="avatar">${U.esc(U.initials(u.nome))}</span>
                <div style="flex:1"><strong>${U.esc(u.nome)}</strong><small>${U.esc(u.email)}</small></div>
                <span class="li-chev">${Icon('chevron-right')}</span>
            </button>
            <div class="list mt-16">
                ${[
                ['historico', 'history', 'Histórico', 'Sessões de leitura realizadas'],
                ['relatorios', 'bar-chart', 'Relatórios', 'Indicadores, movimentações e divergências'],
                ['vincular', 'link', 'Vincular etiqueta', 'Associar EPC a uma peça'],
                ['calibracao', 'scan', 'Calibração do leitor', 'Testar o R12 e procurar etiquetas na API'],
                ['leitor', 'bluetooth', 'Leitor', 'Conexão e modo de integração'],
                ['perfil', 'user-circle', 'Meu perfil', 'Dados da conta']
            ].map(([to, ic, t, s]) => `
                <button class="list-item" data-to="${to}">
                    <span class="li-ico">${Icon(ic)}</span>
                    <div class="li-main"><div class="li-title">${t}</div><div class="li-sub">${s}</div></div>
                    <span class="li-chev">${Icon('chevron-right')}</span>
                </button>`).join('')}
            </div>
            ${CONFIG.DEMO_MODE ? `
            <div class="list mt-16">
                <button class="list-item" id="mReset">
                    <span class="li-ico" style="background:var(--warning-bg);color:var(--warning)">${Icon('refresh')}</span>
                    <div class="li-main"><div class="li-title">Restaurar dados de demonstração</div><div class="li-sub">Volta a massa fake ao estado inicial</div></div>
                </button>
            </div>` : ''}
            <button class="btn btn-ghost btn-block btn-lg mt-16" id="mOut">${Icon('log-out')}<span>Sair</span></button>
            <div class="app-version">Water Clean · ${CONFIG.APP_NAME} v${CONFIG.VERSION}${CONFIG.DEMO_MODE ? ' · demonstração' : ''}</div>`;

        el.querySelectorAll('[data-to]').forEach(b => b.onclick = () => Router.go(b.dataset.to));
        el.querySelector('#mOut').onclick = () => App.logout();
        const r = el.querySelector('#mReset');
        if (r) r.onclick = async () => {
            const ok = await UI.confirm({ tone: 'warning', icon: 'refresh', title: 'Restaurar dados?', message: 'Todas as peças, clientes e sessões criadas neste dispositivo serão substituídas pela massa de demonstração original.', confirm: 'Restaurar' });
            if (!ok) return;
            Store.reset();
            UI.toast('Dados de demonstração restaurados.', 'success');
        };
    }
});

Screens.register('perfil', {
    tab: 'mais',
    title: 'Meu perfil',
    render(el) {
        const u = Api.auth.user();
        el.innerHTML = `
            ${Router.backLink()}
            <div class="page-head"><div><h1>Meu perfil</h1></div></div>
            <div class="card card-pad">
                <div class="row-flex mb-12">
                    <span class="avatar lg" id="pfAv">${U.esc(U.initials(u.nome))}</span>
                    <div class="grow">
                        <div style="font-weight:700">${U.esc(u.nome)}</div>
                        <div class="muted" style="word-break:break-all;font-size:13px">${U.esc(u.email)}</div>
                    </div>
                </div>
                <div class="field"><label>Nome</label><input class="input" id="pfNome" value="${U.esc(u.nome)}"></div>
                <button class="btn btn-primary" id="pfSave">${Icon('check')}<span>Salvar</span></button>
                <p class="hint mt-16">Alteração de senha ficará disponível com a autenticação real no servidor.</p>
            </div>`;
        const nome = el.querySelector('#pfNome');
        nome.oninput = () => { el.querySelector('#pfAv').textContent = U.initials(nome.value) || '?'; nome.classList.remove('invalid'); };
        el.querySelector('#pfSave').onclick = async ev => {
            const v = nome.value.trim();
            if (v.length < 3) { nome.classList.add('invalid'); return UI.toast('Informe seu nome completo.', 'warning'); }
            await UI.busy(ev.currentTarget, async () => {
                try { await Api.auth.updateMe({ nome: v }); UI.toast('Perfil atualizado.', 'success'); }
                catch (e) { UI.toast(UI.errorMessage(e), 'error'); }
            });
        };
    }
});
