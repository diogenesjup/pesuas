/**
 * Leitor RFID: conexão, teste e modo de integração.
 */
Screens.register('leitor', {
    title: 'Leitor',
    render(el, params, ctx) {
        const icons = { simulated: 'zap', hid: 'keyboard', ble: 'bluetooth', native: 'cpu' };

        el.innerHTML = `
            ${Router.canGoBack ? Router.backLink() : ''}
            <div class="page-head"><div><h1>Leitor</h1><p>Leitor portátil UHF linha R12 — modelo e protocolo a confirmar com o fabricante.</p></div></div>
            <div class="card card-pad reader-card" id="lrCard"></div>
            <div class="section-title"><h2>Modo de integração</h2></div>
            <div class="mode-cards" id="lrModes"></div>
            <div class="section-title"><h2>Como testar</h2></div>
            <div class="card card-pad">
                <ol class="steps">
                    <li>Selecione “Leitor simulado” e toque em Conectar.</li>
                    <li>Na tela Leitura, inicie uma sessão e use o botão de leitura ou o painel do simulador.</li>
                </ol>
                <div class="spec-box">
                    <strong>Etiquetas informadas (a confirmar com o fabricante)</strong>
                    RFID UHF · ISO 18000-6C / Class 1 Gen2 · 860–960 MHz · chips U8/U9 · EPC 128 bits · TID 96 bits · têxteis para lavanderia. O alcance depende do leitor e do ambiente. Este aplicativo não grava, bloqueia ou desativa etiquetas.
                </div>
            </div>`;

        const $ = s => el.querySelector(s);

        function renderCard() {
            const st = Reader.state;
            const drv = Reader.drivers.find(d => d.id === st.mode);
            const on = st.status === 'connected', busy = st.status === 'connecting';
            $('#lrCard').innerHTML = `
                <div class="reader-visual">
                    <div class="reader-dev ${on ? 'on' : busy ? 'busy' : ''}">${Icon(on ? 'radio' : busy ? 'refresh' : 'bluetooth-off')}</div>
                    <div style="flex:1;min-width:0">
                        <div style="font-weight:700;font-size:15px">${U.esc(drv.label)}</div>
                        <div class="muted" style="font-size:13.5px">${U.esc(st.deviceName || (on ? '' : 'Nenhum leitor conectado'))}</div>
                    </div>
                    <span class="badge ${on ? 'badge-success' : busy ? 'badge-info' : 'badge-muted'}">${on ? 'Conectado' : busy ? 'Conectando' : 'Desconectado'}</span>
                </div>
                ${st.error ? `<div class="alert-box alert-warning mt-16">${Icon('bluetooth-off')}<p>${U.esc(st.error)}</p></div>` : ''}
                <div class="last-data">
                    <small>Último dado recebido</small>
                    <div class="mono">${st.last ? U.esc(st.last.epc) + ' <span class="muted">(' + (st.last.valid ? 'RFID' : 'inválido') + ', ' + U.fmtTime(st.last.ts, true) + ')</span>' : '—'}</div>
                </div>
                <div class="btn-grid">
                    <button class="btn btn-primary" data-a="connect" ${on || busy ? 'disabled' : ''}>${Icon('plug')}<span>Conectar</span></button>
                    <button class="btn btn-ghost" data-a="disconnect" ${!on ? 'disabled' : ''}>${Icon('unplug')}<span>Desconectar</span></button>
                    <button class="btn btn-ghost" data-a="reconnect" ${busy ? 'disabled' : ''}>${Icon('refresh')}<span>Reconectar</span></button>
                    <button class="btn btn-ghost" data-a="test" ${busy ? 'disabled' : ''}>${Icon('zap')}<span>Testar</span></button>
                </div>`;
            $('#lrCard').querySelectorAll('[data-a]').forEach(b => b.onclick = () => action(b.dataset.a, b));
        }

        function renderModes() {
            const st = Reader.state;
            $('#lrModes').innerHTML = Reader.drivers.map(d => `
                <button class="mode-card ${st.mode === d.id ? 'active' : ''}" data-m="${d.id}">
                    <span class="mc-ico">${Icon(icons[d.id])}</span>
                    <span><strong>${U.esc(d.label)}</strong><small>${U.esc(d.desc)}</small></span>
                    <span class="mc-check">${Icon('check')}</span>
                </button>`).join('');
            $('#lrModes').querySelectorAll('[data-m]').forEach(b => b.onclick = async () => {
                if (b.dataset.m === Reader.mode) return;
                if (Reader.connected) {
                    const ok = await UI.confirm({ tone: 'info', icon: 'bluetooth', title: 'Trocar modo de integração?', message: 'O leitor atual será desconectado.', confirm: 'Trocar' });
                    if (!ok) return;
                }
                await Reader.setMode(b.dataset.m);
                UI.toast('Modo: ' + Reader.drivers.find(d => d.id === b.dataset.m).label, 'info');
            });
        }

        async function action(a, btn) {
            try {
                if (a === 'connect') { await Reader.connect(); UI.toast('Leitor conectado.', 'success'); }
                if (a === 'disconnect') { await Reader.disconnect(); UI.toast('Leitor desconectado.', 'info'); }
                if (a === 'reconnect') { await UI.busy(btn, () => Reader.reconnect()); UI.toast('Leitor reconectado.', 'success'); }
                if (a === 'test') {
                    if (!Reader.connected) return ReaderGate();
                    const msg = await UI.busy(btn, () => Reader.test());
                    UI.toast(msg, 'success');
                }
            } catch (e) {
                UI.modal({
                    tone: 'warning', icon: 'bluetooth-off', title: 'Leitor não conectado/pareado',
                    message: U.esc(UI.errorMessage(e)),
                    actions: Reader.mode !== 'simulated'
                        ? [{ label: 'Fechar', value: null, variant: 'ghost' }, { label: 'Usar simulador', value: 'sim', variant: 'primary' }]
                        : [{ label: 'Entendi', value: null, variant: 'primary' }]
                }).then(async r => {
                    if (r === 'sim') { await Reader.setMode('simulated'); action('connect'); }
                });
            }
        }

        const upd = () => { renderCard(); renderModes(); };
        upd();
        ctx.onDestroy(Reader.on('status', upd));
    }
});
