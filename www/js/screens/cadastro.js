/**
 * Cadastrar peças (somente administradores).
 * O admin lê a etiqueta com o R12 e informa o que é a peça. Com o "cadastro rápido",
 * cada etiqueta lida já é cadastrada com o cliente/tipo/nome padrão (várias peças seguidas).
 */
Screens.register('cadastro', {
    title: 'Cadastrar peças',
    async render(el, params, ctx) {
        if (!Api.auth.isAdmin()) {
            el.innerHTML = `${Router.canGoBack ? Router.backLink() : ''}${UI.empty('lock', 'Acesso de administrador', 'Somente administradores podem cadastrar peças. Leituras de peças não cadastradas ficam registradas em vermelho.')}`;
            return;
        }
        el.innerHTML = UI.skeleton(3);
        const [clientes] = await Promise.all([Api.clientes.list(), Api.pecas.list()]);
        const cliMap = new Map(clientes.map(c => [c.id, c]));
        const pad = Store.read('cadastroPadrao', {});
        const st = {
            clienteId: params.clienteId || pad.clienteId || '',
            tipo: pad.tipo || DOMAIN.TIPOS[0],
            nome: pad.nome || '',
            rapido: !!pad.rapido
        };
        const feitos = [];   // { epc, status: 'novo'|'existe'|'erro', peca?, msg? }
        let ocupado = false;

        el.innerHTML = `
            ${Router.canGoBack ? Router.backLink() : ''}
            <div class="page-head"><div><h1>Cadastrar peças</h1><p>Aperte o gatilho do R12 perto da etiqueta. Peças que já existem são reconhecidas na hora.</p></div></div>

            <div class="card card-pad">
                <div class="card-title">${Icon('clipboard-check')}<h3>Dados padrão das próximas peças</h3></div>
                <div class="field"><label>Cliente <span class="req">*</span></label>
                    <select class="select" id="cdCli"><option value="">Selecione o cliente…</option>${clientes.filter(c => c.situacao === 'ativo').map(c => `<option value="${c.id}">${U.esc(c.nome)}</option>`).join('')}</select></div>
                <div class="form-grid">
                    <div class="field"><label>Tipo</label><select class="select" id="cdTipo">${DOMAIN.TIPOS.map(t => `<option>${t}</option>`).join('')}</select></div>
                    <div class="field"><label>Nome padrão</label><input class="input" id="cdNome" placeholder="Opcional"></div>
                </div>
                <label class="diag-toggle"><input type="checkbox" id="cdRapido"><span><b>Cadastro rápido</b><small>Cada etiqueta lida é cadastrada direto com estes dados, sem abrir o formulário. Ideal para várias peças do mesmo cliente.</small></span></label>
            </div>

            <div class="card card-pad mt-12 cad-scan" id="cdScan"></div>
            <div class="mt-12" id="cdCapBox">${Capture.html('cdCap')}</div>

            <div class="section-title"><h2>Nesta tela</h2><span class="muted" id="cdTot"></span></div>
            <div id="cdList"></div>
            <button class="btn btn-ghost btn-block mt-16" id="cdManual">${Icon('edit')}<span>Cadastrar sem ler etiqueta (manual)</span></button>
            <button class="btn btn-ghost btn-block mt-8" id="cdNao">${Icon('alert-triangle')}<span>Ver peças não cadastradas</span></button>`;

        const $ = s => el.querySelector(s);
        $('#cdCli').value = st.clienteId; $('#cdTipo').value = st.tipo; $('#cdNome').value = st.nome; $('#cdRapido').checked = st.rapido;
        const savePad = () => Store.write('cadastroPadrao', { clienteId: st.clienteId, tipo: st.tipo, nome: st.nome, rapido: st.rapido });
        $('#cdCli').onchange = e => { st.clienteId = e.target.value; e.target.classList.remove('invalid'); savePad(); renderScan(); };
        $('#cdTipo').onchange = e => { st.tipo = e.target.value; savePad(); };
        $('#cdNome').oninput = e => { st.nome = e.target.value; savePad(); };
        $('#cdRapido').onchange = e => { st.rapido = e.target.checked; savePad(); renderScan(); };
        $('#cdNao').onclick = () => Router.go('pecas', { aba: 'nao' }, { push: true });
        $('#cdManual').onclick = async () => {
            if (ocupado) return;
            ocupado = true;
            try {
                const r = await PecaForm.open({ clienteId: st.clienteId, tipo: st.tipo, nome: st.nome });
                if (r && r !== 'deleted') { feitos.unshift({ epc: r.epc || '—', ts: Date.now(), status: 'novo', peca: r }); renderList(); }
            } finally { ocupado = false; cap.refocus(); }
        };

        const cap = Capture.init(el, 'cdCap', ctx);

        // ---- leitor
        if (Reader.mode === 'hid' && !Reader.connected) { try { await Reader.connect(); } catch (e) { } }
        if (Reader.connected && !Reader.state.inventory) Reader.startInventory();
        ctx.onDestroy(() => { if (Reader.state.inventory) Reader.stopInventory(); });

        function renderScan() {
            const on = Reader.connected;
            $('#cdScan').innerHTML = `
                <div class="row-flex">
                    <div class="ch-radar small ${on ? 'on' : ''}">${Icon(on ? 'radio' : 'bluetooth-off')}</div>
                    <div class="grow">
                        <strong style="display:block;font-size:14.5px">${on ? (st.rapido ? 'Cadastro rápido ligado' : 'Pronto para ler') : 'Leitor não conectado/pareado'}</strong>
                        <small class="muted">${on ? (st.rapido ? 'Cada leitura vira uma peça de ' + U.esc((cliMap.get(st.clienteId) || {}).nome || '— escolha o cliente') : 'Ao ler uma etiqueta nova, abre o formulário da peça.') : 'Abra “Leitor” para conectar.'}</small>
                    </div>
                    ${Reader.mode === 'simulated' ? `<button class="btn btn-ghost btn-sm" id="cdSim">${Icon('zap')}<span>Simular</span></button>` : ''}
                    ${!on ? `<button class="btn btn-ghost btn-sm" id="cdConn">${Icon('plug')}<span>Conectar</span></button>` : ''}
                </div>`;
            const sim = $('#cdSim');
            if (sim) sim.onclick = () => { if (!Reader.state.inventory && Reader.connected) Reader.startInventory(); Reader.inject({ epc: 'E280699500005' + Date.now().toString(16).toUpperCase().slice(-11) }, 'simulated'); };
            const conn = $('#cdConn');
            if (conn) conn.onclick = async () => { if (await ReaderGate()) { Reader.startInventory(); renderScan(); } };
        }
        renderScan();
        ctx.onDestroy(Reader.on('status', renderScan));

        function renderList() {
            const novos = feitos.filter(f => f.status === 'novo').length;
            $('#cdTot').textContent = feitos.length ? U.plural(novos, 'cadastrada', 'cadastradas') + ' · ' + U.plural(feitos.length - novos, 'outra', 'outras') : '';
            $('#cdList').innerHTML = feitos.length ? `<div class="list">${feitos.map(f => `
                <div class="list-item">
                    <span class="issue-ico ${f.status === 'novo' ? 'ok' : f.status === 'existe' ? 'info' : 'red'}">${Icon(f.status === 'novo' ? 'check' : f.status === 'existe' ? 'tag' : 'alert-triangle')}</span>
                    <div class="li-main">
                        <div class="li-title">${f.peca ? U.esc(f.peca.nome) + ' · ' + U.esc(f.peca.tipo) : f.status === 'pulada' ? 'Não cadastrada' : 'Erro ao cadastrar'}</div>
                        <div class="li-sub">${f.peca ? U.esc((cliMap.get(f.peca.clienteId) || {}).nome || '') : U.esc(f.msg || '')}</div>
                        <div class="li-epc">${U.esc(f.epc)}</div>
                    </div>
                    <span class="badge ${f.status === 'novo' ? 'badge-success' : f.status === 'existe' ? 'badge-info' : 'badge-danger'}">${f.status === 'novo' ? 'Cadastrada' : f.status === 'existe' ? 'Já existia' : f.status === 'pulada' ? 'Pulada' : 'Erro'}</span>
                </div>`).join('')}</div>`
                : `<div class="card">${UI.empty('scan', 'Nenhuma etiqueta lida ainda', 'Escolha o cliente e aperte o gatilho do R12 perto da etiqueta.')}</div>`;
        }
        renderList();

        async function processar(epc) {
            if (ocupado) return UI.toast('Termine o cadastro aberto antes de ler outra etiqueta.', 'warning');
            if (feitos[0] && feitos[0].epc === epc && Date.now() - feitos[0].ts < 3000) return;   // leitura repetida
            ocupado = true;
            try {
                const existente = await Api.pecas.byEpc(epc, true);
                if (existente) {
                    feitos.unshift({ epc, ts: Date.now(), status: 'existe', peca: existente });
                    U.vibrate([10, 40, 10]);
                    UI.toast(existente.nome + ' já está cadastrada.', 'info');
                    return;
                }
                if (st.rapido) {
                    if (!st.clienteId) { $('#cdCli').classList.add('invalid'); UI.toast('Escolha o cliente para o cadastro rápido.', 'warning'); return; }
                    const peca = await Api.pecas.save({ epc, clienteId: st.clienteId, tipo: st.tipo, nome: st.nome.trim() || st.tipo });
                    feitos.unshift({ epc, ts: Date.now(), status: 'novo', peca });
                    U.vibrate(20);
                    return;
                }
                const r = await PecaForm.open({ epc, clienteId: st.clienteId, tipo: st.tipo, nome: st.nome });
                if (r && r !== 'deleted') feitos.unshift({ epc, ts: Date.now(), status: 'novo', peca: r });
                else feitos.unshift({ epc, ts: Date.now(), status: 'pulada', msg: 'Formulário fechado sem salvar' });
            } catch (e) {
                feitos.unshift({ epc, ts: Date.now(), status: 'erro', msg: UI.errorMessage(e) });
                UI.toast(UI.errorMessage(e), 'error');
            } finally {
                ocupado = false;
                if (ctx.alive) { renderList(); cap.refocus(); }
            }
        }

        ctx.onDestroy(Reader.on('tag', ev => {
            if (!ev.valid) return UI.toast('O código lido não é uma etiqueta RFID.', 'warning');
            processar(ev.epc);
        }));

        if (params.epc) processar(U.cleanEpc(params.epc));
    }
});
