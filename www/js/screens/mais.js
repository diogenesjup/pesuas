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
                <div style="flex:1;min-width:0"><strong>${U.esc(u.nome)}</strong><small>${U.esc([u.cargo, u.setor].filter(Boolean).join(' · '))}</small></div>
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
    async render(el, params, ctx) {
        const u = Api.auth.user();
        const maskCpf = v => { const d = String(v || '').replace(/\D/g, '').slice(0, 11); return d.replace(/^(\d{3})(\d)/, '$1.$2').replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3').replace(/\.(\d{3})(\d{1,2})$/, '.$1-$2'); };
        const maskCel = v => {
            const d = String(v || '').replace(/\D/g, '').slice(0, 11);
            if (d.length <= 2) return d ? '(' + d : '';
            if (d.length <= 6) return '(' + d.slice(0, 2) + ') ' + d.slice(2);
            if (d.length <= 10) return '(' + d.slice(0, 2) + ') ' + d.slice(2, 6) + '-' + d.slice(6);
            return '(' + d.slice(0, 2) + ') ' + d.slice(2, 7) + '-' + d.slice(7);
        };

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
                    <div class="ig"><small>Matrícula</small><span>${U.esc(u.matricula || '—')}</span></div>
                    <div class="ig"><small>Setor</small><span>${U.esc(u.setor || '—')}</span></div>
                    <div class="ig span-2"><small>Função</small><span>${U.esc(u.cargo || '—')}</span></div>
                    ${u.email ? `<div class="ig span-2"><small>E-mail</small><span>${U.esc(u.email)}</span></div>` : ''}
                </div>
            </div>

            <div class="section-title"><h2>Dados de acesso</h2></div>
            <div class="card card-pad" id="pfDados">${UI.skeleton(2)}</div>
`;

        // ---------------------------------------------------------------- CPF e celular
        const box = el.querySelector('#pfDados');
        let dados;
        try { dados = await Api.auth.meusDados(); }
        catch (e) {
            box.innerHTML = `<div class="alert-box alert-warning">${Icon('alert-triangle')}<p>${U.esc(UI.errorMessage(e))}</p></div>`;
            return;
        }
        if (!ctx.alive) return;
        box.innerHTML = `
            <p class="hint mb-12">Você entra no app com o CPF ou o celular abaixo. Ao alterar, passa a usar o novo dado no próximo login.</p>
            <div class="field"><label>CPF</label><input class="input" id="pfCpf" inputmode="numeric" placeholder="000.000.000-00" value="${U.esc(maskCpf(dados.cpf))}"><div class="field-hint" id="pfCpfMsg"></div></div>
            <div class="field"><label>Celular com DDD</label><input class="input" id="pfCel" inputmode="tel" placeholder="(67) 99999-9999" value="${U.esc(maskCel(dados.celular))}"><div class="field-hint" id="pfCelMsg"></div></div>
            <div id="pfDadosErr"></div>
            <button class="btn btn-primary btn-block" id="pfDadosSalvar">${Icon('check')}<span>Salvar CPF e celular</span></button>`;
        const cpfIn = box.querySelector('#pfCpf'), celIn = box.querySelector('#pfCel');
        const validar = () => {
            const cpf = cpfIn.value.replace(/\D/g, ''), cel = Api.normPhone(celIn.value);
            const cpfOk = !cpf || Api.cpfValido(cpf), celOk = !cel || cel.length >= 10;
            box.querySelector('#pfCpfMsg').innerHTML = !cpf ? 'Sem CPF você só entra pelo celular.' : cpfOk ? '<span style="color:var(--success)">CPF válido.</span>' : '<span style="color:var(--danger)">CPF inválido: confira os números.</span>';
            box.querySelector('#pfCelMsg').innerHTML = !cel ? 'Sem celular você só entra pelo CPF.' : celOk ? '<span style="color:var(--success)">Celular válido.</span>' : '<span style="color:var(--danger)">Informe DDD e número.</span>';
            cpfIn.classList.toggle('invalid', !cpfOk); celIn.classList.toggle('invalid', !celOk);
            return cpfOk && celOk;
        };
        cpfIn.oninput = () => { cpfIn.value = maskCpf(cpfIn.value); validar(); };
        celIn.oninput = () => { celIn.value = maskCel(celIn.value); validar(); };
        validar();
        box.querySelector('#pfDadosSalvar').onclick = async ev => {
            const errBox = box.querySelector('#pfDadosErr');
            errBox.innerHTML = '';
            if (!validar()) return;
            const btn = ev.currentTarget;
            const ok = await UI.confirm({
                tone: 'info', icon: 'user', title: 'Alterar seus dados de acesso?',
                message: 'No próximo login, use o CPF ou o celular novo. A senha continua a mesma.', confirm: 'Salvar'
            });
            if (!ok) return;
            await UI.busy(btn, async () => {
                try {
                    const r = await Api.auth.salvarMeusDados({ cpf: cpfIn.value, celular: celIn.value });
                    if (!r.mudou) return UI.toast('Nada foi alterado.', 'info');
                    UI.toast('Dados de acesso atualizados.', 'success');
                } catch (e) {
                    errBox.innerHTML = `<div class="field-error mb-12">${Icon('alert-circle')}<span>${U.esc(UI.errorMessage(e))}</span></div>`;
                }
            });
        };
    }
});
