/**
 * Calibração do leitor: recebe leituras do R12, mostra exatamente o que chegou
 * e consulta na API da Water Clean se a etiqueta já existe (tela de match).
 */
Screens.register('calibracao', {
    tab: 'mais',
    title: 'Calibração',
    async render(el, params, ctx) {
        const hist = [];          // { epc, raw, valid, ts, meta, count, status, result, error }
        const stats = { total: 0, found: 0, notFound: 0 };
        let apiOk = null;

        el.innerHTML = `
            ${Router.canGoBack ? Router.backLink() : ''}
            <div class="page-head"><div><h1>Calibração do leitor</h1><p>Aperte o gatilho do R12 apontando para uma etiqueta. O app mostra o que foi lido e procura a peça na API.</p></div></div>

            <div class="calib-hero" id="cbHero"></div>

            <div class="capture mt-12" id="cbCapWrap">
                <span class="input-ico" style="position:absolute;left:14px;top:15px;color:var(--muted)">${Icon('keyboard')}</span>
                <input class="input" id="cbCap" data-hid-capture="1" inputmode="none" autocomplete="off" placeholder="Toque aqui se as leituras não aparecerem">
            </div>
            <div id="cbSim"></div>

            <div class="section-title"><h2>Última leitura</h2></div>
            <div id="cbLast"></div>

            <div class="section-title"><h2>Histórico desta calibração</h2><button class="link" id="cbClear">Limpar</button></div>
            <div id="cbHist"></div>

            <details class="card card-pad mt-16 calib-help" id="cbHelp">
                <summary><span>${Icon('info')}</span><b>Como conectar o R12 ao celular</b>${Icon('chevron-down', 'chev')}</summary>
                <ol class="steps mt-12">
                    <li><b>Bluetooth:</b> ligue o R12, leia o código <i>“pairing”</i> do manual e pareie o aparelho nas configurações de Bluetooth do Android. Ele aparece como um teclado.</li>
                    <li><b>Ou receptor USB:</b> conecte o receptor sem fio do R12 ao celular com um cabo/adaptador OTG.</li>
                    <li>No manual, deixe o R12 em <b>USB HID Mode</b> e <b>Normal mode</b> (são os padrões de fábrica, marcados com **).</li>
                    <li>Em <i>Language settings</i>, use <b>United States</b> ou <b>Universal keyboard</b> para os códigos chegarem sem caracteres trocados.</li>
                    <li>Volte para esta tela e aperte o gatilho perto de uma etiqueta.</li>
                </ol>
                <div class="spec-box">
                    <strong>Etiquetas do kit</strong>
                    UHF RFID Laundry Tag · modelo 10-Laundry7015 · chip NXP U9. O código lido (EPC) normalmente tem 24 caracteres hexadecimais (96 bits).
                </div>
            </details>`;

        const $ = s => el.querySelector(s);

        // ---------------------------------------------------------- leitor
        if (Reader.mode === 'hid' && !Reader.connected) { try { await Reader.connect(); } catch (e) { } }
        if (Reader.connected && !Reader.state.inventory) Reader.startInventory();
        ctx.onDestroy(() => { if (Reader.state.inventory) Reader.stopInventory(); });

        const renderHero = () => {
            const st = Reader.state;
            const drv = Reader.drivers.find(d => d.id === st.mode);
            const on = st.status === 'connected';
            const ago = hist[0] ? Math.round((Date.now() - hist[0].ts) / 1000) : null;
            $('#cbHero').innerHTML = `
                <div class="ch-top">
                    <div class="ch-radar ${on ? 'on' : ''}">${Icon(on ? 'radio' : 'bluetooth-off')}</div>
                    <div class="ch-txt">
                        <strong>${on ? (hist.length ? 'Recebendo leituras' : 'Aguardando a primeira leitura…') : 'Leitor não conectado/pareado'}</strong>
                        <small>${U.esc(drv ? drv.label : '')}${ago !== null ? ' · última há ' + (ago < 60 ? ago + 's' : Math.round(ago / 60) + ' min') : ''}</small>
                    </div>
                    <button class="btn btn-sm ch-btn" id="cbMode">${Icon('bluetooth')}<span>Leitor</span></button>
                </div>
                <div class="ch-stats">
                    <div><b>${stats.total}</b><small>Leituras</small></div>
                    <div><b>${stats.found}</b><small>Na API</small></div>
                    <div><b>${stats.notFound}</b><small>Fora da API</small></div>
                    <div><b class="ch-api ${apiOk === null ? '' : apiOk ? 'ok' : 'bad'}">${apiOk === null ? '…' : apiOk ? 'OK' : 'Off'}</b><small>API</small></div>
                </div>`;
            $('#cbMode').onclick = () => Router.go('leitor');
        };
        renderHero();
        const heroTimer = setInterval(() => { if (hist.length) renderHero(); }, 5000);
        ctx.onDestroy(() => clearInterval(heroTimer));
        ctx.onDestroy(Reader.on('status', () => { renderHero(); renderSim(); }));

        WCHub.ping().then(() => { apiOk = true; renderHero(); }).catch(() => { apiOk = false; renderHero(); });

        // campo de captura: mantém o foco no WebView sem abrir o teclado virtual
        const cap = $('#cbCap');
        cap.onfocus = () => $('#cbCapWrap').classList.add('listening');
        cap.onblur = () => $('#cbCapWrap').classList.remove('listening');
        if (Reader.mode === 'hid') setTimeout(() => cap.focus({ preventScroll: true }), 400);

        // ---------------------------------------------------------- simulador (só no modo de demonstração)
        function renderSim() {
            const box = $('#cbSim');
            if (!box) return;
            if (Reader.mode !== 'simulated') { box.innerHTML = ''; return; }
            box.innerHTML = `<div class="btn-row mt-12">
                <button class="btn btn-ghost btn-sm" data-s="known">${Icon('tag')}<span>Simular peça do app</span></button>
                <button class="btn btn-ghost btn-sm" data-s="new">${Icon('alert-circle')}<span>Simular etiqueta nova</span></button>
            </div>`;
            box.querySelectorAll('[data-s]').forEach(b => b.onclick = async () => {
                if (!Reader.connected && !(await ReaderGate())) return;
                if (!Reader.state.inventory) Reader.startInventory();
                Reader.inject(b.dataset.s === 'known' ? Reader.randomTag(true)
                    : { epc: 'E280699500005' + Date.now().toString(16).toUpperCase().slice(-11) }, 'simulated');
            });
        }
        renderSim();

        // ---------------------------------------------------------- leituras
        ctx.onDestroy(Reader.on('tag', onTag));

        async function onTag(ev) {
            U.vibrate(15);
            // o R12 pode repetir a mesma etiqueta em sequência: agrupamos repetições próximas
            const prev = hist[0];
            if (prev && prev.epc === ev.epc && ev.ts - prev.ts < 2500) {
                prev.count++; prev.ts = ev.ts;
                renderHist(); renderLast();
                return;
            }
            const item = { epc: ev.epc, raw: ev.raw, valid: ev.valid, ts: ev.ts, meta: ev.meta, source: ev.source, count: 1, status: ev.valid ? 'checking' : 'invalid' };
            hist.unshift(item);
            if (hist.length > 50) hist.pop();
            stats.total++;
            renderHero(); renderLast(); renderHist();

            if (!ev.valid) {
                showResult(item);
                return;
            }
            try {
                item.result = await WCHub.consultarEtiqueta(ev.epc);
                item.status = item.result.encontrada ? 'found' : 'notfound';
                stats[item.result.encontrada ? 'found' : 'notFound']++;
                apiOk = true;
            } catch (e) {
                item.status = 'error'; item.error = e.message; apiOk = false;
            }
            if (!ctx.alive) return;
            renderHero(); renderLast(); renderHist();
            if (hist[0] === item) showResult(item);
        }

        const localPeca = epc => Store.index().byEpc.get(epc) || null;

        function statusBadge(it) {
            return {
                checking: `<span class="badge badge-info"><span class="mini-spin"></span>Consultando</span>`,
                found: `<span class="badge badge-success">${Icon('check')}Na API</span>`,
                notfound: `<span class="badge badge-warning">${Icon('alert-triangle')}Não está na API</span>`,
                invalid: `<span class="badge badge-muted">${Icon('x-circle')}Não é EPC</span>`,
                error: `<span class="badge badge-danger">${Icon('wifi-off')}Erro na API</span>`
            }[it.status];
        }

        function renderLast() {
            const it = hist[0];
            const box = $('#cbLast');
            if (!it) {
                box.innerHTML = `<div class="card">${UI.empty('scan', 'Nenhuma leitura ainda', 'Aperte o gatilho do R12 perto de uma etiqueta. Se nada aparecer, toque no campo acima e tente de novo.')}</div>`;
                return;
            }
            const m = it.meta || {};
            const speed = typeof m.avgGap !== 'number' ? '—' : m.avgGap < 40 ? 'Leitor (muito rápido)' : m.avgGap < 80 ? 'Leitor' : 'Lento — parece digitação';
            const term = { Enter: 'Enter', Tab: 'Tab', timeout: 'Nenhum (fim por pausa)' }[m.terminator] || '—';
            const lp = localPeca(it.epc);
            box.innerHTML = `
                <div class="card card-pad last-read ${it.status}">
                    <div class="lr-top">${statusBadge(it)}<small>${U.fmtTime(it.ts, true)}${it.count > 1 ? ' · ' + it.count + '× lida' : ''}</small></div>
                    <div class="lr-epc mono">${U.esc(it.epc)}</div>
                    <div class="info-grid mt-12">
                        <div class="ig span-2"><small>Texto recebido do leitor</small><span class="mono" style="word-break:break-all">${U.esc(it.raw)}</span></div>
                        <div class="ig"><small>Tamanho</small><span>${it.epc.length} caracteres${it.valid ? ' · ' + it.epc.length * 4 + ' bits' : ''}</span></div>
                        <div class="ig"><small>Formato</small><span>${it.valid ? 'EPC válido (hexadecimal)' : 'Não é um EPC — pode ser código de barras'}</span></div>
                        <div class="ig"><small>Velocidade</small><span>${speed}${m.avgGap ? ' · ' + m.avgGap + ' ms/tecla' : ''}</span></div>
                        <div class="ig"><small>Final da leitura</small><span>${term}</span></div>
                        <div class="ig span-2"><small>No app</small><span>${lp ? 'Vinculada à peça ' + U.esc(lp.codigo) + ' · ' + U.esc(lp.tipo) : 'Não vinculada a nenhuma peça do app'}</span></div>
                        ${it.error ? `<div class="ig span-2"><small>Erro</small><span style="color:var(--danger)">${U.esc(it.error)}</span></div>` : ''}
                    </div>
                    <div class="btn-row mt-16">
                        ${it.status !== 'checking' && it.valid ? `<button class="btn btn-ghost btn-sm" id="cbAgain">${Icon('search')}<span>Ver resultado</span></button>` : ''}
                        <button class="btn btn-ghost btn-sm" id="cbCopy">${Icon('copy')}<span>Copiar código</span></button>
                    </div>
                </div>`;
            Icon.hydrate(box);
            const again = $('#cbAgain');
            if (again) again.onclick = () => showResult(it);
            $('#cbCopy').onclick = () => copy(it.epc);
        }

        function renderHist() {
            const box = $('#cbHist');
            if (!hist.length) { box.innerHTML = `<p class="hint">As leituras desta tela aparecem aqui.</p>`; return; }
            box.innerHTML = `<div class="list">${hist.map((it, i) => `
                <button class="list-item" data-i="${i}">
                    <div class="li-main"><div class="li-epc" style="font-size:12.5px">${U.esc(it.epc)}</div>
                    <div class="li-sub">${U.fmtTime(it.ts, true)}${it.count > 1 ? ' · ' + it.count + '×' : ''}${it.result && it.result.cliente ? ' · ' + U.esc(it.result.cliente.nome) : ''}</div></div>
                    <div class="li-end">${statusBadge(it)}</div>
                </button>`).join('')}</div>`;
            Icon.hydrate(box);
            box.querySelectorAll('[data-i]').forEach(b => b.onclick = () => {
                const it = hist[+b.dataset.i];
                if (it.status === 'checking') return;
                showResult(it);
            });
        }

        function copy(text) {
            const done = () => UI.toast('Código copiado.', 'success');
            if (navigator.clipboard) navigator.clipboard.writeText(text).then(done).catch(() => UI.toast(text, 'info', { title: 'Código' }));
            else UI.toast(text, 'info', { title: 'Código' });
        }

        // ---------------------------------------------------------- tela de resultado (match / não encontrada)
        let openResult = false;
        async function showResult(it) {
            if (openResult) { UI.closeTop(); await U.sleep(200); }
            openResult = true;
            const lp = localPeca(it.epc);
            let opts;
            if (it.status === 'found') {
                const r = it.result, l = r.leitura || {}, p = r.peca || {};
                opts = {
                    tone: 'success', icon: 'check-circle', title: 'Peça encontrada na API!',
                    message: 'Esta etiqueta já existe no sistema da Water Clean.',
                    content: `<div class="match-epc mono">${U.esc(it.epc)}</div>
                        <div class="summary-list">
                            ${p.nome || l.tipo_peca ? `<div><span>Peça</span><b>${U.esc(p.nome || l.tipo_peca)}</b></div>` : ''}
                            ${p.tipo ? `<div><span>Tipo</span><b>${U.esc(p.tipo)}</b></div>` : ''}
                            ${r.cliente ? `<div><span>Cliente</span><b>${U.esc(r.cliente.nome)}</b></div>` : ''}
                            ${l.etapa ? `<div><span>Última etapa</span><b>${U.esc(l.etapa)}</b></div>` : ''}
                            ${l.lido_em || l.created_at ? `<div><span>Última leitura na API</span><b>${U.fmtDateTime(l.lido_em || l.created_at)}</b></div>` : ''}
                            <div><span>Leituras registradas</span><b>${r.totalLeituras}</b></div>
                            <div><span>Encontrada em</span><b>${r.origem === 'cadastro' ? 'Cadastro de peças' : 'Leituras de peças'}</b></div>
                        </div>`,
                    actions: [{ label: 'Continuar lendo', value: 'ok', variant: 'primary' }]
                };
            } else if (it.status === 'notfound') {
                opts = {
                    tone: 'warning', icon: 'tag', title: 'Peça ainda não existe na API',
                    message: 'A etiqueta foi lida corretamente, mas o sistema da Water Clean ainda não tem registro dela.',
                    content: `<div class="match-epc mono">${U.esc(it.epc)}</div>
                        <div class="summary-list">
                            <div><span>No app</span><b>${lp ? U.esc(lp.codigo) : 'Não vinculada'}</b></div>
                            <div><span>Formato</span><b>${it.epc.length * 4} bits</b></div>
                        </div>`,
                    actions: lp ? [{ label: 'Continuar lendo', value: 'ok', variant: 'primary' }]
                        : [{ label: 'Continuar lendo', value: 'ok', variant: 'ghost' }, { label: 'Vincular no app', value: 'link', variant: 'primary', icon: 'link' }]
                };
            } else if (it.status === 'invalid') {
                opts = {
                    tone: 'info', icon: 'scan', title: 'Código lido não é uma etiqueta RFID',
                    message: 'O texto recebido não é um EPC hexadecimal. Pode ter sido um código de barras ou a leitura chegou com caracteres trocados (confira o idioma do teclado do R12).',
                    content: `<div class="match-epc mono">${U.esc(it.raw)}</div>`,
                    actions: [{ label: 'Entendi', value: 'ok', variant: 'primary' }]
                };
            } else {
                opts = {
                    tone: 'danger', icon: 'wifi-off', title: 'Não foi possível consultar a API',
                    message: U.esc(it.error || 'Erro desconhecido.'),
                    content: `<div class="match-epc mono">${U.esc(it.epc)}</div>`,
                    actions: [{ label: 'Fechar', value: 'ok', variant: 'ghost' }, { label: 'Tentar de novo', value: 'retry', variant: 'primary' }]
                };
            }
            const r = await UI.modal(opts);
            openResult = false;
            if (r === 'link') Router.go('vincular', { epc: it.epc });
            if (r === 'retry') {
                it.status = 'checking'; renderLast(); renderHist();
                try {
                    it.result = await WCHub.consultarEtiqueta(it.epc);
                    it.status = it.result.encontrada ? 'found' : 'notfound';
                    stats[it.result.encontrada ? 'found' : 'notFound']++;
                    apiOk = true; it.error = null;
                } catch (e) { it.status = 'error'; it.error = e.message; apiOk = false; }
                renderHero(); renderLast(); renderHist(); showResult(it);
            }
            if (Reader.mode === 'hid' && ctx.alive) cap.focus({ preventScroll: true });
        }

        $('#cbClear').onclick = () => {
            hist.length = 0; Object.assign(stats, { total: 0, found: 0, notFound: 0 });
            renderHero(); renderLast(); renderHist();
        };

        renderLast();
        renderHist();
        if (!Reader.state.verified) $('#cbHelp').open = true;
    }
});
