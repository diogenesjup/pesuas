/**
 * Mais + Meu perfil.
 */
Screens.register('mais', {
    title: 'Mais',
    render(el) {
        const u = Api.auth.user();
        const pend = Api.sessoes.pendentes();
        const itens = [
            ['historico', 'history', 'Histórico', 'Sessões de leitura realizadas'],
            ['relatorios', 'bar-chart', 'Relatórios', 'Indicadores, movimentações e peças não cadastradas'],
            u.admin ? ['cadastro', 'package-plus', 'Cadastrar peças', 'Ler etiquetas e cadastrar peças na API'] : null,
            ['calibracao', 'scan', 'Calibração do leitor', 'Testar o R12 e procurar etiquetas na API'],
            ['leitor', 'bluetooth', 'Leitor', 'Modo de conexão e forma de captura'],
            ['perfil', 'user-circle', 'Meu perfil', 'Dados do seu cadastro']
        ].filter(Boolean);
        el.innerHTML = `
            <div class="page-head"><div><h1>Mais</h1></div></div>
            <button class="card profile-card" style="width:100%;text-align:left" data-to="perfil">
                <span class="avatar">${U.esc(U.initials(u.nome))}</span>
                <div style="flex:1;min-width:0"><strong>${U.esc(u.nome)}</strong><small>${U.esc(u.cargo || u.setor || '')}</small></div>
                <span class="badge ${u.admin ? 'badge-info' : 'badge-muted'}">${U.esc(u.perfil)}</span>
            </button>
            ${pend ? `
            <div class="alert-box alert-warning mt-12">${Icon('wifi-off')}<div><p><b>${U.plural(pend, 'envio pendente', 'envios pendentes')}.</b> Coletas feitas sem internet aguardam para ir à API.</p>
                <button class="btn btn-ghost btn-sm" id="mSync">${Icon('refresh')}<span>Enviar agora</span></button></div></div>` : ''}
            <div class="list mt-16">
                ${itens.map(([to, ic, t, s]) => `
                <button class="list-item" data-to="${to}">
                    <span class="li-ico">${Icon(ic)}</span>
                    <div class="li-main"><div class="li-title">${t}</div><div class="li-sub">${s}</div></div>
                    <span class="li-chev">${Icon('chevron-right')}</span>
                </button>`).join('')}
            </div>
            <button class="btn btn-ghost btn-block btn-lg mt-16" id="mOut">${Icon('log-out')}<span>Sair</span></button>
            <div class="app-version">Water Clean · ${CONFIG.APP_NAME} v${CONFIG.VERSION}</div>`;

        el.querySelectorAll('[data-to]').forEach(b => b.onclick = () => Router.go(b.dataset.to));
        el.querySelector('#mOut').onclick = () => App.logout();
        const sync = el.querySelector('#mSync');
        if (sync) sync.onclick = () => UI.busy(sync, async () => {
            const r = await Api.sessoes.enviarPendentes();
            if (r.restantes) UI.toast('Ainda sem conexão com a API. Tente de novo mais tarde.', 'warning');
            Router.refresh();
        });
    }
});

Screens.register('perfil', {
    tab: 'mais',
    title: 'Meu perfil',
    render(el) {
        const u = Api.auth.user();
        const tel = u.telefone.length === 11 ? '(' + u.telefone.slice(0, 2) + ') ' + u.telefone.slice(2, 7) + '-' + u.telefone.slice(7) : u.telefone;
        el.innerHTML = `
            ${Router.backLink()}
            <div class="page-head"><div><h1>Meu perfil</h1></div></div>
            <div class="card card-pad">
                <div class="row-flex mb-12">
                    <span class="avatar lg">${U.esc(U.initials(u.nome))}</span>
                    <div class="grow">
                        <div style="font-weight:700">${U.esc(u.nome)}</div>
                        <span class="badge ${u.admin ? 'badge-info' : 'badge-muted'} mt-8">${U.esc(u.perfil)}</span>
                    </div>
                </div>
                <div class="info-grid mt-12">
                    <div class="ig"><small>Celular</small><span>${U.esc(tel)}</span></div>
                    <div class="ig"><small>Matrícula</small><span>${U.esc(u.matricula || '—')}</span></div>
                    <div class="ig"><small>Cargo</small><span>${U.esc(u.cargo || '—')}</span></div>
                    <div class="ig"><small>Setor</small><span>${U.esc(u.setor || '—')}</span></div>
                </div>
                <div class="api-source mt-16">${Icon('shield-check')}<span>Dados do cadastro de colaboradores · altere com o RH</span></div>
                <p class="hint mt-16">${u.admin
                ? 'Como administrador, você pode cadastrar peças, editar e cadastrar as peças que aparecem como não cadastradas.'
                : 'Você pode fazer leituras e coletas. Peças novas são cadastradas por um administrador.'}</p>
            </div>`;
    }
});
