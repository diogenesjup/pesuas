/**
 * Leitura RFID: configuração da sessão + sessão em andamento.
 */

/** Modal padrão quando o leitor não está conectado/pareado. Retorna true se conectou. */
window.ReaderGate = async function (msg) {
    const st = Reader.state;
    const isSim = st.mode === 'simulated';
    const actions = [];
    if (isSim) actions.push({ label: 'Conectar leitor simulado', value: 'connect', variant: 'primary', icon: 'plug' });
    actions.push({ label: 'Configurar leitor', value: 'config', variant: isSim ? 'ghost' : 'primary', icon: 'bluetooth' });
    actions.push({ label: 'Agora não', value: null, variant: 'ghost' });
    const r = await UI.modal({
        tone: 'warning', icon: 'bluetooth-off',
        title: 'Leitor não conectado/pareado',
        message: msg || 'Nenhum leitor RFID está conectado a este dispositivo. Conecte ou pareie o leitor para receber as leituras das etiquetas.',
        actions
    });
    if (r === 'config') { Router.go('leitor'); return false; }
    if (r === 'connect') {
        const l = UI.loading('Conectando ao leitor…');
        try { await Reader.connect(); l.close(); UI.toast('Leitor conectado.', 'success'); return true; }
        catch (e) { l.close(); UI.toast(UI.errorMessage(e), 'error'); return false; }
    }
    return false;
};

Screens.register('leitura', {
    title: 'Leitura',
    async render(el, params, ctx) {
        el.innerHTML = UI.skeleton(3);
        const [ativa, clientes, pecas] = await Promise.all([Api.sessoes.ativa(), Api.clientes.list(), Api.pecas.list()]);
        const ativos = clientes.filter(c => c.situacao === 'ativo');

        const f = Object.assign({ modo: 'mista', operacao: 'recebimento', clienteId: '', loteEtapa: '', local: '', observacoes: '' }, params.preset || {});

        el.innerHTML = `
            ${Router.canGoBack ? Router.backLink() : ''}
            <div class="page-head">
                <div><h1>Leitura RFID</h1><p>Configure e inicie uma sessão de leitura.</p></div>
            </div>
            ${ativa ? `
            <div class="alert-box alert-info mb-12">${Icon('radio')}
                <div><p><b>Sessão #${ativa.numero} em andamento.</b> Conclua ou cancele antes de iniciar outra.</p>
                <button class="btn btn-primary btn-sm" id="lrGoActive">Abrir sessão em andamento</button></div>
            </div>` : ''}
            <div id="lrReader"></div>

            <div class="card card-pad mt-12">
                <div class="field">
                    <label>Modo de operação</label>
                    <div class="mode-cards">
                        ${DOMAIN.MODOS.map(m => `
                        <button class="mode-card" data-modo="${m.id}">
                            <span class="mc-ico">${Icon(m.icon)}</span>
                            <span><strong>${m.label}</strong><small>${m.desc}</small></span>
                            <span class="mc-check">${Icon('check')}</span>
                        </button>`).join('')}
                    </div>
                </div>

                <div class="field" id="lrClienteF">
                    <label>Cliente <span class="req">*</span></label>
                    <select class="select" id="lrCliente">
                        <option value="">Selecione o cliente…</option>
                        ${ativos.map(c => `<option value="${c.id}">${U.esc(c.nome)}</option>`).join('')}
                    </select>
                </div>

                <div class="field" id="lrLoteF">
                    <label>Lista esperada</label>
                    <select class="select" id="lrLoteEtapa">
                        <option value="">Todas as peças do cliente</option>
                        ${DOMAIN.ETAPAS.map(e => `<option value="${e.id}">Peças na etapa “${e.label}”</option>`).join('')}
                    </select>
                    <div class="field-hint" id="lrLoteInfo"></div>
                </div>

                <div class="field" id="lrLocalF">
                    <label>Setor / local</label>
                    <div class="input-wrap has-left"><span class="input-ico">${Icon('map-pin')}</span>
                    <input class="input" id="lrLocal" placeholder="Ex.: Estoque · Prateleira A"></div>
                </div>

                <div class="field" id="lrOpF">
                    <label>Etapa da lavanderia</label>
                    <select class="select" id="lrOp">
                        ${DOMAIN.OPERACOES.filter(o => o.id !== 'inventario' && o.id !== 'identificacao').map(o => `<option value="${o.id}">${o.label}</option>`).join('')}
                    </select>
                    <div class="field-hint" id="lrOpHint"></div>
                </div>

                <div class="field">
                    <label>Observações</label>
                    <textarea class="textarea" id="lrObs" placeholder="Opcional"></textarea>
                </div>

                <button class="btn btn-primary btn-block btn-lg" id="lrStart" ${ativa ? 'disabled' : ''}>${Icon('play')}<span>Iniciar sessão</span></button>
            </div>`;

        const $ = s => el.querySelector(s);
        if (ativa) $('#lrGoActive').onclick = () => Router.go('sessao-ativa', { id: ativa.id });

        // ---- status do leitor
        const renderReader = () => {
            const st = Reader.state;
            const box = $('#lrReader');
            if (!box) return;
            if (st.status === 'connected') {
                box.innerHTML = `<div class="alert-box alert-success">${Icon('radio')}<div><p><b>${U.esc(st.deviceName || 'Leitor')}</b> conectado e pronto para ler.</p></div></div>`;
            } else if (st.status === 'connecting') {
                box.innerHTML = `<div class="alert-box alert-info">${Icon('refresh')}<div><p>Conectando ao leitor…</p></div></div>`;
            } else {
                box.innerHTML = `<div class="alert-box alert-warning">${Icon('bluetooth-off')}
                    <div><p><b>Leitor não conectado/pareado.</b> Você pode criar a sessão e conectar depois.</p>
                    <button class="btn btn-ghost btn-sm" id="lrConnect">${Icon('plug')}<span>Conectar leitor</span></button></div></div>`;
                box.querySelector('#lrConnect').onclick = () => ReaderGate();
            }
        };
        renderReader();
        ctx.onDestroy(Reader.on('status', renderReader));

        // ---- estado do formulário
        $('#lrCliente').value = f.clienteId;
        $('#lrLoteEtapa').value = f.loteEtapa;
        $('#lrOp').value = f.operacao;

        const sync = () => {
            el.querySelectorAll('.mode-card').forEach(b => b.classList.toggle('active', b.dataset.modo === f.modo));
            const needCli = f.modo === 'cliente' || f.modo === 'lote';
            $('#lrClienteF').classList.toggle('hidden', !needCli);
            $('#lrLoteF').classList.toggle('hidden', f.modo !== 'lote');
            $('#lrLocalF').classList.toggle('hidden', f.modo !== 'inventario');
            $('#lrOpF').classList.toggle('hidden', f.modo === 'inventario');
            const op = DOMAIN.operacao(f.operacao);
            $('#lrOpHint').textContent = f.modo === 'inventario' ? '' :
                'Ao concluir, as peças lidas passam para “' + DOMAIN.etapa(op.etapa).label + '”.';
            if (f.modo === 'lote') {
                const esp = esperadas();
                $('#lrLoteInfo').innerHTML = f.clienteId ? `${Icon('clipboard-check')} <b>${esp.length}</b> peça(s) esperada(s) neste lote.` : 'Selecione o cliente para montar a lista.';
                Icon.hydrate($('#lrLoteInfo'));
            }
        };
        const esperadas = () => pecas.filter(p => p.clienteId === f.clienteId && (!f.loteEtapa || p.status === f.loteEtapa)).map(p => p.id);

        el.querySelectorAll('.mode-card').forEach(b => b.onclick = () => { f.modo = b.dataset.modo; U.vibrate(6); sync(); });
        $('#lrCliente').onchange = e => { f.clienteId = e.target.value; e.target.classList.remove('invalid'); sync(); };
        $('#lrLoteEtapa').onchange = e => { f.loteEtapa = e.target.value; sync(); };
        $('#lrOp').onchange = e => { f.operacao = e.target.value; sync(); };
        sync();

        $('#lrStart').onclick = async ev => {
            if ((f.modo === 'cliente' || f.modo === 'lote') && !f.clienteId) {
                $('#lrCliente').classList.add('invalid');
                $('#lrCliente').scrollIntoView({ behavior: 'smooth', block: 'center' });
                return UI.toast('Selecione o cliente da conferência.', 'warning');
            }
            const data = {
                simulada: Reader.mode === 'simulated',   // leitor simulado: a sessão não grava na API
                modo: f.modo,
                operacao: f.modo === 'inventario' ? 'inventario' : f.operacao,
                clienteId: (f.modo === 'cliente' || f.modo === 'lote') ? f.clienteId : null,
                esperadas: f.modo === 'lote' ? esperadas() : null,
                local: f.modo === 'inventario' ? ($('#lrLocal').value.trim() || null) : null,
                observacoes: $('#lrObs').value.trim()
            };
            if (f.modo === 'lote' && !data.esperadas.length) return UI.toast('A lista esperada está vazia para esse filtro.', 'warning');
            await UI.busy(ev.currentTarget, async () => {
                try {
                    const s = await Api.sessoes.criar(data);
                    UI.toast('Sessão #' + s.numero + ' criada.', 'success');
                    Router.go('sessao-ativa', { id: s.id });
                } catch (e) { UI.toast(UI.errorMessage(e), 'error'); }
            });
        };
    }
});


/* ======================================================================
   Sessão em andamento
   ====================================================================== */
Screens.register('sessao-ativa', {
    tab: 'leitura',
    title: 'Sessão',
    async render(el, params, ctx) {
        el.innerHTML = UI.skeleton(3);
        const [sessao, clientes] = await Promise.all([Api.sessoes.get(params.id), Api.clientes.list(), Api.pecas.list()]);
        if (sessao.status !== 'em_andamento') { Router.go('sessao', { id: sessao.id }, { replace: true }); return; }

        const cliMap = new Map(clientes.map(c => [c.id, c]));
        let idx = Api.indexSync();
        const admin = Api.auth.isAdmin();
        let capture = null;
        let lastNewEpc = null;
        const op = DOMAIN.operacao(sessao.operacao);
        const md = DOMAIN.modo(sessao.modo);
        const cli = sessao.clienteId ? cliMap.get(sessao.clienteId) : null;

        if (sessao.esperadas) Reader.simPool = sessao.esperadas.map(id => (idx.byId.get(id) || {}).epc).filter(Boolean);
        else if (sessao.clienteId) Reader.simPool = Array.from(idx.byEpc.values()).filter(p => p.clienteId === sessao.clienteId).map(p => p.epc);
        else Reader.simPool = null;
        ctx.onDestroy(() => { Reader.simPool = null; });

        el.innerHTML = `
            <div class="session-hero">
                <div class="sh-top">
                    <div>
                        <h2>Sessão #${sessao.numero}</h2>
                        <div class="sh-sub">${U.esc(op.label)} · ${U.esc(md.label)}${cli ? ' · ' + U.esc(cli.nome) : ''}${sessao.local ? ' · ' + U.esc(sessao.local) : ''}</div>
                    </div>
                    <div id="saRing"></div>
                </div>
                <div class="mt-12"><span class="timer">${Icon('clock')}<span id="saTimer">00:00</span></span></div>
                <div class="sh-counters">
                    <div><b id="cUnicas">0</b><small>Únicas</small></div>
                    <div><b id="cEventos">0</b><small>Eventos</small></div>
                    <div><b id="cRep">0</b><small>Repetidas</small></div>
                    <div><b id="cSem">0</b><small>Sem cad.</small></div>
                </div>
            </div>

            <div class="scan-zone">
                <button class="scan-btn" id="saScan"></button>
                <div class="scan-caption" id="saCaption"></div>
            </div>

            <div id="saTools"></div>
            <div id="saLists" class="mt-16"></div>

            <div class="sticky-actions">
                <button class="btn btn-danger-ghost" id="saCancel">${Icon('x')}<span>Encerrar</span></button>
                <button class="btn btn-primary" id="saFinish">${Icon('check')}<span>Concluir sessão</span></button>
            </div>`;

        const $ = s => el.querySelector(s);

        // ---- cronômetro
        const tick = () => { const t = $('#saTimer'); if (t) t.textContent = U.fmtDuration(Date.now() - sessao.inicio); };
        tick();
        const timer = setInterval(tick, 1000);
        ctx.onDestroy(() => clearInterval(timer));

        // ---- botão de leitura
        const renderScan = () => {
            const st = Reader.state;
            const b = $('#saScan');
            if (!b) return;
            if (st.status !== 'connected') {
                b.className = 'scan-btn off';
                b.innerHTML = Icon(st.status === 'connecting' ? 'refresh' : 'bluetooth-off') + '<span>' + (st.status === 'connecting' ? 'Conectando…' : 'Leitor offline') + '</span>';
            } else if (st.inventory) {
                b.className = 'scan-btn reading';
                b.innerHTML = Icon('pause') + '<span>Pausar</span>';
            } else {
                b.className = 'scan-btn';
                b.innerHTML = Icon('scan') + '<span>Iniciar leitura</span>';
            }
            if (!$('#saCaption').dataset.last) {
                $('#saCaption').textContent = st.status !== 'connected' ? 'Toque para conectar o leitor.' :
                    st.inventory ? 'Aproxime o leitor das peças…' : 'Pronto. Toque para começar a ler.';
            }
        };
        $('#saScan').onclick = async () => {
            U.vibrate(12);
            if (!Reader.connected) { if (await ReaderGate()) renderScan(); return; }
            if (Reader.state.inventory) Reader.stopInventory(); else Reader.startInventory();
        };

        // ---- ferramentas (simulador / captura HID)
        const renderTools = () => {
            const box = $('#saTools');
            if (!box) return;
            const mode = Reader.mode;
            if (mode === 'simulated') {
                box.innerHTML = `
                <div class="card card-pad sim-panel">
                    <div class="card-title">${Icon('zap')}<h3>Painel do simulador</h3></div>
                    <div class="sim-grid">
                        <button class="btn btn-ghost" data-sim="one">${Icon('tag')}<span>Ler 1 peça</span></button>
                        <button class="btn btn-ghost" data-sim="five">${Icon('layers')}<span>Ler 5 peças</span></button>
                        <button class="btn btn-ghost" data-sim="unknown">${Icon('alert-circle')}<span>Sem cadastro</span></button>
                        <button class="btn btn-ghost" data-sim="repeat">${Icon('refresh')}<span>Repetir última</span></button>
                        ${sessao.modo === 'cliente' ? `<button class="btn btn-ghost" data-sim="other">${Icon('shuffle')}<span>Outro cliente</span></button>` : ''}
                        <button class="btn btn-ghost" data-sim="invalid">${Icon('x-circle')}<span>Leitura inválida</span></button>
                    </div>
                    <p class="hint mt-12">Simula etiquetas chegando do leitor. Com a leitura contínua ativa, o simulador também gera leituras sozinho.</p>
                </div>`;
                box.querySelectorAll('[data-sim]').forEach(b => b.onclick = () => simulate(b.dataset.sim));
            } else if (mode === 'hid') {
                // o driver do R12 lê este campo sozinho (forma de captura escolhida na tela Leitor)
                box.innerHTML = Capture.html('saHid') + `<p class="hint mt-8">Se as leituras não aparecerem, toque no campo e aperte o gatilho de novo. Problemas? Use Mais → Calibração do leitor.</p>`;
                capture = Capture.init(box, 'saHid', ctx);
            } else box.innerHTML = '';
        };

        async function simulate(kind) {
            if (!Reader.connected) { await ReaderGate(); return; }
            const known = Array.from(idx.byEpc.values());
            if (kind === 'one') Reader.inject(Reader.randomTag(true), 'simulated');
            if (kind === 'five') for (let i = 0; i < 5; i++) { Reader.inject(Reader.randomTag(true), 'simulated'); await U.sleep(140); }
            if (kind === 'unknown') Reader.inject({ epc: 'E28011FF' + U.pad(U.rand(0, 99999999), 8) + '0000' + U.rand(1000, 9999) }, 'simulated');
            if (kind === 'repeat') {
                const lastValid = sessao.eventos.filter(e => e.valid).slice(-1)[0];
                if (!lastValid) return UI.toast('Ainda não há leitura para repetir.', 'info');
                Reader.inject({ epc: lastValid.epc, tid: lastValid.tid }, 'simulated');
            }
            if (kind === 'other') {
                const p = U.pick(known.filter(x => x.clienteId !== sessao.clienteId));
                if (p) Reader.inject({ epc: p.epc, tid: p.tid }, 'simulated');
            }
            if (kind === 'invalid') Reader.inject({ epc: '??' + U.rand(100, 999) + '-ERR' }, 'simulated');
        }

        // ---- recebimento das leituras
        const pending = [];
        let flushT = null;
        const flush = () => {
            flushT = null;
            const evs = pending.splice(0);
            if (evs.length) Api.sessoes.eventos(sessao.id, evs).catch(e => UI.toast(UI.errorMessage(e), 'error'));
        };
        let naoPerguntar = false;   // admin pediu para não ser avisado de novo nesta sessão
        const onTag = ev => {
            const isNew = ev.valid && !sessao.eventos.some(e => e.valid && e.epc === ev.epc);
            const rec = { epc: ev.epc, tid: ev.tid, ts: ev.ts, valid: ev.valid };
            sessao.eventos.push(rec);
            pending.push(rec);
            if (!flushT) flushT = setTimeout(flush, 250);
            // toda etiqueta nova é registrada na API na hora (cadastrada ou não)
            if (isNew) Api.sessoes.registrarLeitura(sessao.id, ev);
            lastNewEpc = isNew ? ev.epc : null;
            const p = idx.byEpc.get(ev.epc);
            const cap = $('#saCaption');
            if (cap) {
                cap.dataset.last = '1';
                cap.innerHTML = !ev.valid ? `<span style="color:var(--danger)">Leitura inválida descartada</span>` :
                    p ? `<b>${U.esc(p.codigo)}</b> · ${U.esc(p.tipo)}${isNew ? '' : ' <span class="muted">(repetida)</span>'}` :
                        `<span style="color:var(--danger)"><b>Peça não cadastrada</b> · leitura registrada em vermelho</span> <span class="mono">${U.esc(ev.epc.slice(-8))}</span>`;
            }
            U.vibrate(isNew ? (ev.valid && !p ? [30, 60, 30] : 10) : 4);
            renderLists();
            if (isNew && !p && admin) avisarAdmin(ev.epc);
        };

        /** Admin: avisa na hora que a peça não está cadastrada e oferece cadastrar. */
        async function avisarAdmin(epc) {
            if (naoPerguntar || UI.hasOverlay) return;   // com outro aviso aberto, fica só em vermelho na lista
            const r = await UI.modal({
                tone: 'danger', icon: 'tag', title: 'Peça não cadastrada',
                message: 'A leitura já foi registrada e fica <b>em vermelho</b> até a peça ser cadastrada. Quer cadastrar agora?',
                content: `<div class="match-epc mono">${U.esc(epc)}</div>`,
                actions: [
                    { label: 'Cadastrar agora', value: 'cadastrar', variant: 'primary', icon: 'plus' },
                    { label: 'Deixar em vermelho', value: 'depois', variant: 'ghost' },
                    { label: 'Não perguntar mais nesta sessão', value: 'nunca', variant: 'ghost' }
                ]
            });
            if (r === 'nunca') { naoPerguntar = true; UI.toast('Peças não cadastradas ficarão em vermelho na lista.', 'info'); }
            if (r === 'cadastrar' && ctx.alive) {
                const peca = await PecaForm.open({ epc, clienteId: sessao.clienteId || '' });
                if (peca && ctx.alive) { idx = Api.indexSync(); renderLists(); }
            }
            if (capture && ctx.alive) capture.refocus();
        }
        ctx.onDestroy(Reader.on('tag', onTag));
        ctx.onDestroy(() => { flush(); if (Reader.state.inventory) Reader.stopInventory(); });

        const statusHandler = () => { renderScan(); };
        ctx.onDestroy(Reader.on('status', statusHandler));

        // ---- listas
        let prevCounts = {};
        function renderLists() {
            const sum = DOMAIN.summarize(sessao, idx);
            const counts = { cUnicas: sum.unicas, cEventos: sum.eventos, cRep: sum.repetidas, cSem: sum.semCadastro.length };
            Object.entries(counts).forEach(([id, v]) => {
                const n = $('#' + id); if (!n) return;
                n.textContent = v;
                if (prevCounts[id] !== undefined && prevCounts[id] !== v) { n.classList.remove('bump'); void n.offsetWidth; n.classList.add('bump'); }
            });
            prevCounts = counts;

            if (sessao.modo === 'lote' && sessao.esperadas) {
                const tot = sessao.esperadas.length;
                const ok = tot - sum.faltantes.length;
                $('#saRing').innerHTML = `<div class="progress-ring" style="--p:${tot ? Math.round(ok / tot * 100) : 0}"><span>${ok}/${tot}</span></div>`;
            }

            const box = $('#saLists');
            if (!box) return;
            if (!sum.eventos) {
                box.innerHTML = UI.empty('radio', 'Aguardando leituras', 'As peças lidas aparecem aqui, agrupadas por cliente.');
                return;
            }
            let html = '';
            const groups = Object.entries(sum.porCliente).sort((a, b) => {
                if (sessao.clienteId) return (a[0] === sessao.clienteId ? -1 : 1) - (b[0] === sessao.clienteId ? -1 : 1);
                return b[1].length - a[1].length;
            });
            groups.forEach(([cid, items]) => {
                const c = cliMap.get(cid);
                const isDiv = sessao.modo === 'cliente' && sessao.clienteId && cid !== sessao.clienteId;
                html += `<div class="card group-card ${isDiv ? 'diverg' : ''}" style="margin-bottom:12px">
                    <div class="group-head"><strong>${U.esc(c ? c.nome : 'Cliente removido')}</strong>
                        <span class="gh-right">${isDiv ? `<span class="diverg-tag">${Icon('alert-triangle')}Divergência</span>` : ''}<span class="badge badge-count">${items.length}</span></span></div>
                    ${items.slice().sort((a, b) => b.ts - a.ts).map(r => readItem(r)).join('')}
                </div>`;
            });
            if (sum.semCadastro.length) {
                html += `<div class="card group-card diverg" style="margin-bottom:12px">
                    <div class="group-head"><strong>Peças não cadastradas</strong><span class="badge badge-danger">${sum.semCadastro.length}</span></div>
                    ${sum.semCadastro.map(r => `<div class="read-item nao-cad ${r.epc === lastNewEpc ? 'new' : ''}">
                        <div class="li-main"><div class="li-epc">${U.esc(r.epc)}</div><div class="li-sub">${admin ? 'Leitura registrada em vermelho. Cadastre para reconhecer a peça.' : 'Leitura registrada em vermelho até um administrador cadastrar.'}</div></div>
                        <div class="li-end">${admin ? `<button class="btn btn-soft btn-sm" data-cad="${U.esc(r.epc)}">${Icon('plus')}<span>Cadastrar</span></button>` : ''}<small>${U.fmtTime(r.ts, true)}</small></div></div>`).join('')}
                </div>`;
            }
            if (sum.faltantes.length) {
                html += `<div class="card group-card diverg" style="margin-bottom:12px">
                    <div class="group-head"><strong>Faltantes do lote</strong><span class="badge badge-danger">${sum.faltantes.length}</span></div>
                    ${sum.faltantes.map(p => `<div class="read-item"><div class="li-main"><div class="li-title">${U.esc(p.codigo)} · ${U.esc(p.tipo)}</div><div class="li-sub">${U.esc(p.descricao)}</div></div><div class="li-end">${UI.badgeEtapa(p.status)}</div></div>`).join('')}
                </div>`;
            }
            box.innerHTML = html;
            box.querySelectorAll('[data-cad]').forEach(b => b.onclick = async () => {
                const r = await PecaForm.open({ epc: b.dataset.cad, clienteId: sessao.clienteId || '' });
                idx = Api.indexSync();
                renderLists();
                if (r && capture) capture.refocus();
            });
        }

        function readItem(r) {
            const p = r.peca;
            const div = r.divergencia === 'outro_cliente' ? `<span class="diverg-tag">${Icon('alert-triangle')}Outro cliente</span>` :
                r.divergencia === 'extra' ? `<span class="diverg-tag">${Icon('alert-triangle')}Fora do lote</span>` : UI.badgeEtapa(p.status);
            return `<div class="read-item ${r.epc === lastNewEpc ? 'new' : ''}">
                <div class="li-main">
                    <div class="li-title">${U.esc(p.codigo)} · ${U.esc(p.tipo)}</div>
                    <div class="li-sub">${U.esc(p.descricao)}</div>
                    <div class="li-epc">${U.esc(r.epc)}</div>
                </div>
                <div class="li-end">${div}<small>${U.fmtTime(r.ts, true)}</small>${r.count > 1 ? `<span class="read-count">${r.count}× lida</span>` : ''}</div>
            </div>`;
        }

        // Com o R12 a leitura começa pelo gatilho do aparelho: já deixamos o app recebendo
        if (Reader.mode === 'hid' && Reader.connected && !Reader.state.inventory) Reader.startInventory();
        renderScan();
        renderTools();
        renderLists();
        let toolsMode = Reader.mode;
        ctx.onDestroy(Reader.on('status', () => { if (Reader.mode !== toolsMode) { toolsMode = Reader.mode; renderTools(); } }));

        // ---- concluir / cancelar
        $('#saFinish').onclick = async () => {
            if (Reader.state.inventory) Reader.stopInventory();
            flush();
            const sum = DOMAIN.summarize(sessao, idx);
            if (!sum.eventos) {
                const ok = await UI.confirm({ tone: 'warning', title: 'Nenhuma leitura registrada', message: 'Esta sessão não recebeu leituras. Deseja concluir mesmo assim?', confirm: 'Concluir vazia' });
                if (!ok) return;
            }
            const alvo = op.etapa ? DOMAIN.etapa(op.etapa) : null;
            const mov = alvo ? sum.reconhecidas.filter(r => r.divergencia !== 'outro_cliente' && r.peca.status !== alvo.id).length : 0;
            const content = U.h(`<div>
                <div class="summary-list">
                    <div><span>Peças reconhecidas</span><b>${sum.reconhecidas.length}</b></div>
                    ${alvo ? `<div><span>Passarão para “${alvo.label}”</span><b>${mov}</b></div>` : ''}
                    <div><span>Divergências</span><b style="color:${sum.divergentes.length ? 'var(--danger)' : 'inherit'}">${sum.divergentes.length}</b></div>
                    ${sessao.modo === 'lote' ? `<div><span>Faltantes do lote</span><b style="color:${sum.faltantes.length ? 'var(--danger)' : 'inherit'}">${sum.faltantes.length}</b></div>` : ''}
                    <div><span>Não cadastradas (ficam em vermelho)</span><b style="color:${sum.semCadastro.length ? 'var(--danger)' : 'inherit'}">${sum.semCadastro.length}</b></div>
                </div>
                <div class="field mt-16" style="margin-bottom:0"><label>Observações</label><textarea class="textarea" id="finObs" placeholder="Opcional">${U.esc(sessao.observacoes || '')}</textarea></div>
            </div>`);
            const ok = await UI.modal({
                tone: sum.temDivergencia ? 'warning' : 'success', icon: 'clipboard-check',
                title: 'Concluir sessão #' + sessao.numero + '?',
                message: 'As leituras já foram registradas na API. ' + (alvo ? 'Concluir fecha a sessão e confirma a etapa das peças.' : 'Inventário não altera a etapa das peças.'),
                content,
                actions: [{ label: 'Voltar', value: false, variant: 'ghost' }, { label: 'Concluir', value: true, variant: 'primary' }]
            });
            if (!ok) return;
            const l = UI.loading('Enviando coletas para a API…');
            try {
                const r = await Api.sessoes.concluir(sessao.id, content.querySelector('#finObs').value.trim());
                l.close();
                if (r.simulada) {
                    UI.toast('Sessão de teste com leitor simulado: nada foi enviado para a API.', 'info');
                    return Router.tab('leitura');
                }
                if (r.vazia) {
                    UI.toast('Sessão sem leituras: nada foi enviado.', 'info');
                    return Router.tab('leitura');
                }
                if (r.pendente) UI.toast('Sem internet: as coletas ficaram salvas no aparelho e serão enviadas assim que houver conexão.', 'warning', { title: 'Sessão #' + sessao.numero + ' concluída', duration: 6000 });
                else UI.toast('Sessão #' + sessao.numero + ' enviada para a API.', 'success', { title: mov ? U.plural(mov, 'peça movimentada', 'peças movimentadas') : undefined });
                Router.go('sessao', { id: sessao.id, fromActive: true }, { replace: true });
            } catch (e) { l.close(); UI.toast(UI.errorMessage(e), 'error'); }
        };

        $('#saCancel').onclick = async () => {
            const ok = await UI.confirm({ tone: 'warning', icon: 'x', title: 'Encerrar sem concluir?', message: 'As leituras feitas <b>continuam registradas</b> (as peças não cadastradas ficam em vermelho). A sessão só é encerrada, sem as observações finais.', confirm: 'Encerrar', cancel: 'Continuar lendo' });
            if (!ok) return;
            if (Reader.state.inventory) Reader.stopInventory();
            await Api.sessoes.cancelar(sessao.id);
            UI.toast('Sessão #' + sessao.numero + ' encerrada. As leituras continuam registradas.', 'info');
            Router.tab('leitura');
        };
    }
});
