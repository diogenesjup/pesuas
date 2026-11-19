/**
 * Vincular etiqueta (associa um EPC já existente a uma peça). Nada é gravado na etiqueta.
 */
Screens.register('vincular', {
    title: 'Vincular etiqueta',
    async render(el, params, ctx) {
        el.innerHTML = UI.skeleton(4);
        let [clientes, pecas, semVinculo] = await Promise.all([Api.clientes.list(), Api.pecas.list(), Api.etiquetas.semVinculo()]);
        const ativos = clientes.filter(c => c.situacao === 'ativo');

        const st = { clienteId: params.clienteId || '', pecaId: params.pecaId || '', epc: params.epc || '', tid: '' };
        if (st.pecaId && !st.clienteId) { const p = pecas.find(x => x.id === st.pecaId); if (p) st.clienteId = p.clienteId; }

        el.innerHTML = `
            ${Router.canGoBack ? Router.backLink() : ''}
            <div class="page-head"><div><h1>Vincular etiqueta</h1><p>Associa um identificador já existente à peça. Nada é gravado na etiqueta.</p></div></div>

            <div class="card card-pad step" id="st1">
                <div class="step-head"><span class="step-num">1</span><h3>Cliente</h3></div>
                <select class="select" id="vCli"><option value="">Selecione o cliente…</option>${ativos.map(c => `<option value="${c.id}">${U.esc(c.nome)}</option>`).join('')}</select>
            </div>

            <div class="card card-pad step" id="st2">
                <div class="step-head"><span class="step-num">2</span><h3>Peça</h3></div>
                <div class="row-flex">
                    <select class="select grow" id="vPeca"></select>
                    <button class="btn btn-ghost" id="vNova">${Icon('plus')}<span>Nova</span></button>
                </div>
                <div id="vPecaInfo"></div>
            </div>

            <div class="card card-pad step" id="st3">
                <div class="step-head"><span class="step-num">3</span><h3>Capturar etiqueta</h3></div>
                <div class="field">
                    <label style="display:flex;gap:8px;align-items:center">${Icon('keyboard')} Campo de captura do leitor (modo teclado)</label>
                    <div class="capture" id="vCapWrap">
                        <span class="input-ico" style="position:absolute;left:14px;top:15px;color:var(--muted)">${Icon('scan')}</span>
                        <textarea class="input input-mono capture-area" rows="1" data-hid-capture="1" inputmode="none" autocomplete="off" autocorrect="off" autocapitalize="characters" spellcheck="false" id="vCap" placeholder="Toque aqui e dispare o leitor"></textarea>
                    </div>
                </div>
                <button class="btn btn-ghost btn-block" id="vRead">${Icon('radio')}<span>Ler com o leitor RFID</span></button>
                <div id="vUnlinked" class="mt-16"></div>
                <div class="field mt-16"><label>Identificador da etiqueta (EPC)</label>
                    <input class="input input-mono" id="vEpc" placeholder="Ex.: E28011000000000000000034" autocapitalize="characters"></div>
                <div class="field" style="margin-bottom:0"><label>TID (se informado pelo leitor)</label>
                    <input class="input input-mono" id="vTid" placeholder="Opcional" autocapitalize="characters">
                    <div class="field-hint">Deixe vazio se o leitor não forneceu.</div></div>
            </div>

            <div class="card card-pad step" id="st4">
                <div class="step-head"><span class="step-num">4</span><h3>Verificar e confirmar</h3></div>
                <div id="vVerify"></div>
            </div>

            <button class="btn btn-ghost btn-block mt-8" id="vCancel">Cancelar</button>`;

        const $ = s => el.querySelector(s);
        $('#vCli').value = st.clienteId;
        $('#vEpc').value = st.epc;

        const peca = () => pecas.find(p => p.id === st.pecaId);

        function fillPecas() {
            const list = pecas.filter(p => p.clienteId === st.clienteId).sort((a, b) => a.codigo.localeCompare(b.codigo));
            $('#vPeca').innerHTML = `<option value="">${st.clienteId ? 'Selecione a peça…' : 'Escolha o cliente primeiro'}</option>` +
                list.map(p => `<option value="${p.id}">${U.esc(p.codigo)} · ${U.esc(p.tipo)}${p.epc ? ' (já possui etiqueta)' : ''}</option>`).join('');
            if (!list.some(p => p.id === st.pecaId)) st.pecaId = '';
            $('#vPeca').value = st.pecaId;
        }

        function renderUnlinked() {
            const used = new Set(pecas.filter(p => p.epc).map(p => p.epc));
            const list = semVinculo.filter(x => !used.has(x.epc));
            $('#vUnlinked').innerHTML = list.length ? `
                <div class="hint" style="margin-bottom:8px">Etiquetas sem cadastro detectadas em sessões:</div>
                <div class="btn-row" style="gap:8px">${list.map(x => `<button class="chip chip-mono ${x.epc === st.epc ? 'active' : ''}" data-epc="${U.esc(x.epc)}">${U.esc(x.epc)}</button>`).join('')}</div>` : '';
            $('#vUnlinked').querySelectorAll('[data-epc]').forEach(b => b.onclick = () => { setEpc(b.dataset.epc, null); U.vibrate(6); });
        }

        function setEpc(epc, tid) {
            st.epc = U.cleanEpc(epc);
            $('#vEpc').value = st.epc;
            if (tid !== undefined) { st.tid = tid ? U.cleanEpc(tid) : ''; $('#vTid').value = st.tid; }
            update();
        }

        function update() {
            const p = peca();
            const s1 = !!st.clienteId, s2 = !!p, s3 = !!st.epc;
            $('#st1').classList.toggle('done', s1);
            $('#st2').classList.toggle('locked', !s1); $('#st2').classList.toggle('done', s2);
            $('#st3').classList.toggle('locked', !s2); $('#st3').classList.toggle('done', s2 && s3 && U.isValidEpc(st.epc));
            $('#st4').classList.toggle('locked', !(s2 && s3));
            ['#st1', '#st2', '#st3'].forEach((id, i) => {
                const n = $(id + ' .step-num');
                n.innerHTML = $(id).classList.contains('done') ? Icon('check') : String(i + 1);
            });

            $('#vPecaInfo').innerHTML = p && p.epc ? `<div class="alert-box alert-warning mt-12">${Icon('alert-triangle')}<p>Esta peça já possui a etiqueta <span class="mono">${U.esc(p.epc)}</span>. Vincular outra exigirá confirmação.</p></div>`
                : p ? `<div class="field-hint mt-8">${U.esc(p.descricao)} · ${UI.badgeEtapa(p.status)}</div>` : '';
            renderUnlinked();

            const v = $('#vVerify');
            if (!(s2 && s3)) { v.innerHTML = `<p class="muted">Capture uma etiqueta para verificar.</p>`; return; }

            const checks = [];
            const valid = U.isValidEpc(st.epc);
            checks.push(valid ? ['ok', 'check-circle', 'Formato do EPC válido (' + (st.epc.length * 4) + ' bits).'] : ['err', 'x-circle', 'EPC inválido: use apenas hexadecimal (0-9, A-F), de 16 a 64 caracteres, em múltiplos de 4.']);
            const outra = pecas.find(x => x.epc === st.epc && x.id !== p.id);
            if (outra) checks.push(['err', 'x-circle', 'Etiqueta já vinculada à peça ' + outra.codigo + '.']);
            else if (p.epc === st.epc) checks.push(['warn', 'info', 'Esta já é a etiqueta atual da peça.']);
            else checks.push(['ok', 'check-circle', 'Etiqueta livre, não vinculada a outra peça.']);
            if (p.epc && p.epc !== st.epc) checks.push(['warn', 'alert-triangle', 'A etiqueta atual (' + p.epc.slice(-8) + ') será substituída.']);
            if (semVinculo.some(x => x.epc === st.epc)) checks.push(['ok', 'check-circle', 'Etiqueta detectada anteriormente em sessão de leitura.']);
            const blocked = !valid || !!outra || p.epc === st.epc;

            v.innerHTML = `
                <div class="row-flex mb-12" style="background:var(--surface-2);padding:12px;border-radius:12px">
                    <span class="li-ico" style="width:40px;height:40px">${Icon('package')}</span>
                    <div class="grow"><div style="font-weight:700">${U.esc(p.codigo)} · ${U.esc(p.tipo)}</div><div class="li-epc" style="white-space:normal;word-break:break-all">${U.esc(st.epc)}</div></div>
                </div>
                ${checks.map(c => `<div class="verify-row ${c[0]}">${Icon(c[1])}<span>${U.esc(c[2])}</span></div>`).join('')}
                <button class="btn btn-primary btn-block btn-lg mt-16" id="vConfirm" ${blocked ? 'disabled' : ''}>${Icon('link')}<span>Confirmar vínculo</span></button>`;
            const cb = $('#vConfirm');
            if (cb) cb.onclick = confirm;
        }

        async function confirm(ev) {
            const p = peca();
            const btn = ev.currentTarget;
            let substituir = false;
            if (p.epc && p.epc !== st.epc) {
                substituir = await UI.confirm({
                    tone: 'warning', icon: 'tag', title: 'Substituir etiqueta?',
                    message: `A peça <b>${U.esc(p.codigo)}</b> deixará de ser reconhecida pela etiqueta <span class="mono">${U.esc(p.epc)}</span>.`,
                    confirm: 'Substituir'
                });
                if (!substituir) return;
            }
            await UI.busy(btn, async () => {
                try {
                    await Api.etiquetas.vincular({ pecaId: p.id, epc: st.epc, tid: $('#vTid').value.trim() || null, substituir });
                    U.vibrate([20, 40, 20]);
                    const next = await UI.modal({
                        tone: 'success', icon: 'link', title: 'Etiqueta vinculada!',
                        message: `<b>${U.esc(p.codigo)}</b> agora é reconhecida pela etiqueta <span class="mono">${U.esc(st.epc)}</span>.`,
                        actions: [{ label: 'Concluir', value: 'done', variant: 'ghost' }, { label: 'Vincular outra', value: 'again', variant: 'primary' }]
                    });
                    if (next === 'again') Router.go('vincular', { clienteId: st.clienteId }, { replace: true, anim: 'fade' });
                    else Router.canGoBack ? Router.back() : Router.tab('inicio');
                } catch (e) { UI.toast(UI.errorMessage(e), 'error'); }
            });
        }

        // ---- eventos
        $('#vCli').onchange = e => { st.clienteId = e.target.value; e.target.classList.remove('invalid'); fillPecas(); update(); };
        $('#vPeca').onchange = e => { st.pecaId = e.target.value; update(); };
        $('#vNova').onclick = async () => {
            if (!st.clienteId) { $('#vCli').classList.add('invalid'); return UI.toast('Selecione o cliente primeiro.', 'warning'); }
            const p = await PecaForm.open({ clienteId: st.clienteId, noLinkPrompt: true });
            if (p && p.id) {
                pecas = await Api.pecas.list();
                st.pecaId = p.id; fillPecas(); update();
            }
        };
        $('#vEpc').addEventListener('input', U.debounce(e => { st.epc = U.cleanEpc(e.target.value); update(); }, 250));
        $('#vTid').addEventListener('input', e => { st.tid = e.target.value; });

        const cap = $('#vCap');
        cap.onfocus = () => $('#vCapWrap').classList.add('listening');
        cap.onblur = () => $('#vCapWrap').classList.remove('listening');
        // Leituras do R12 (modo teclado) chegam como eventos 'raw', esteja ou não o campo focado
        ctx.onDestroy(Reader.on('raw', r => {
            if (Reader.state.inventory) return;   // o botão "Ler com o leitor" já está tratando
            if (!st.pecaId) return UI.toast('Selecione a peça antes de ler a etiqueta.', 'warning');
            setEpc(Reader.extractEpc(r.raw), null);
            UI.toast('Etiqueta capturada: …' + st.epc.slice(-8), 'success');
        }));

        $('#vRead').onclick = async ev => {
            if (!st.pecaId) return UI.toast('Selecione a peça antes de capturar.', 'warning');
            if (!Reader.connected && !(await ReaderGate())) return;
            const btn = ev.currentTarget;
            await UI.busy(btn, () => new Promise(resolve => {
                const timeout = setTimeout(() => { off(); Reader.stopInventory(); UI.toast('Nenhuma etiqueta lida. Aproxime o leitor e tente de novo.', 'warning'); resolve(); }, 8000);
                const off = Reader.on('tag', t => {
                    if (!t.valid) return;
                    clearTimeout(timeout); off(); Reader.stopInventory();
                    setEpc(t.epc, t.tid);
                    UI.toast('Etiqueta lida: …' + t.epc.slice(-8), 'success');
                    resolve();
                });
                ctx.onDestroy(() => { clearTimeout(timeout); off(); });
                if (Reader.mode === 'simulated') {
                    // simula uma etiqueta nova (ainda não cadastrada)
                    setTimeout(() => Reader.inject({ epc: 'E28011' + U.pad(U.rand(0, 99999), 5) + 'A' + Date.now().toString(16).toUpperCase().slice(-12), tid: 'E2003412' + Date.now().toString(16).toUpperCase().padStart(16, '0').slice(-16) }, 'simulated'), 900);
                } else {
                    try { Reader.startInventory(); } catch (e) { clearTimeout(timeout); off(); UI.toast(e.message, 'error'); resolve(); }
                }
            }));
        };

        $('#vCancel').onclick = () => Router.canGoBack ? Router.back() : Router.tab('inicio');

        fillPecas();
        update();
    }
});
