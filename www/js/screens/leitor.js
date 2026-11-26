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
            <div id="lrCapSec"></div>
            <button class="btn btn-primary btn-block btn-lg mt-16" id="lrCalib">${Icon('scan')}<span>Abrir calibração do leitor</span></button>
            <div class="section-title"><h2>Como usar o R12</h2></div>
            <div class="card card-pad">
                <ol class="steps">
                    <li>Pareie o R12 no Bluetooth do Android (código “pairing” do manual) ou conecte o receptor USB com cabo OTG.</li>
                    <li>Escolha “Leitor R12” acima e toque em Conectar. O app passa a escutar as leituras.</li>
                    <li>Use a <b>Calibração</b> para confirmar que as etiquetas chegam certinhas.</li>
                </ol>
                <div class="spec-box">
                    <strong>Equipamento</strong>
                    R12 · 2D Wireless + UHF Hand-Held Scanner · interface USB HID (teclado) ou porta serial virtual. Etiquetas UHF RFID Laundry Tag 10-Laundry7015, chip NXP U9. Este aplicativo não grava, bloqueia ou desativa etiquetas.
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
                    ${(() => {
                        // modo teclado: o app não "vê" o pareamento, só sabe que funciona quando chega uma leitura
                        if (on && st.mode === 'hid') return st.verified ? '<span class="badge badge-success">Recebendo</span>' : '<span class="badge badge-info">Escutando</span>';
                        return `<span class="badge ${on ? 'badge-success' : busy ? 'badge-info' : 'badge-muted'}">${on ? 'Conectado' : busy ? 'Conectando' : 'Desconectado'}</span>`;
                    })()}
                </div>
                ${st.error ? `<div class="alert-box alert-warning mt-16">${Icon('bluetooth-off')}<p>${U.esc(st.error)}</p></div>` : ''}
                <div class="last-data">
                    <small>Último dado recebido</small>
                    <div class="mono">${(() => {
                        const raw = st.lastRaw, last = st.last;
                        if (raw && (!last || raw.ts >= last.ts)) return U.esc(raw.raw) + ' <span class="muted">(' + U.fmtTime(raw.ts, true) + ')</span>';
                        if (last) return U.esc(last.epc) + ' <span class="muted">(' + (last.valid ? 'RFID' : 'inválido') + ', ' + U.fmtTime(last.ts, true) + ')</span>';
                        return '—';
                    })()}</div>
                </div>
                ${on && st.mode === 'hid' && !st.verified ? `<div class="alert-box alert-info mb-12">${Icon('info')}<p>O app está escutando, mas ainda não recebeu nada do R12. Pareado no Bluetooth não garante que o texto chega: use a <b>Calibração</b> para testar.</p></div>` : ''}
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

        $('#lrCalib').onclick = () => Router.go('calibracao');

        // forma de captura do R12 (modo teclado), usada em todas as telas de leitura
        function renderCapture() {
            const box = $('#lrCapSec');
            if (Reader.mode !== 'hid') { box.innerHTML = ''; return; }
            const atual = Capture.mode;
            box.innerHTML = `
                <div class="section-title"><h2>Forma de captura</h2></div>
                <p class="hint mb-12">Como o app recebe o texto do R12. Se as leituras não chegarem, teste as opções em Calibração → Diagnóstico e escolha a que funcionar.</p>
                <div class="mode-cards">${Capture.MODES.map(m => `
                    <button class="mode-card ${atual === m.id ? 'active' : ''}" data-cap="${m.id}">
                        <span class="mc-ico">${Icon(m.icon)}</span>
                        <span><strong>${U.esc(m.label)}</strong><small>${U.esc(m.desc)}</small></span>
                        <span class="mc-check">${Icon('check')}</span>
                    </button>`).join('')}</div>
                <label class="diag-toggle mt-12"><input type="checkbox" id="lrTol" ${Reader.hidTolerant ? 'checked' : ''}><span><b>Modo tolerante</b><small>Aceita teclas mais espaçadas (até 600 ms). Ligue se as leituras chegam cortadas.</small></span></label>`;
            box.querySelectorAll('[data-cap]').forEach(b => b.onclick = () => {
                Capture.set(b.dataset.cap); U.vibrate(6);
                UI.toast('Forma de captura: ' + Capture.MODES.find(m => m.id === b.dataset.cap).label, 'success');
                renderCapture();
            });
            box.querySelector('#lrTol').onchange = e => { Reader.setHidTolerant(e.target.checked); UI.toast(e.target.checked ? 'Modo tolerante ligado.' : 'Modo tolerante desligado.', 'info'); };
        }

        const upd = () => { renderCard(); renderModes(); renderCapture(); };
        upd();
        ctx.onDestroy(Reader.on('status', upd));
    }
});
