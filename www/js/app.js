/**
 * Inicialização: splash fake -> login ou app.
 */
window.App = (function () {

    let shellReady = false;

    function onDeviceReady() {
        if (window.StatusBar) {
            try { StatusBar.overlaysWebView(false); StatusBar.backgroundColorByHexString('#008ad3'); StatusBar.styleLightContent(); } catch (e) { }
        }
        document.addEventListener('backbutton', onBack, false);
    }

    async function onBack(e) {
        if (e && e.preventDefault) e.preventDefault();
        if (UI.closeTop()) return;
        if (document.getElementById('app').classList.contains('hidden')) {
            if (navigator.app) navigator.app.exitApp();
            return;
        }
        const r = Router.current;
        if (Router.canGoBack || (r && r.name !== 'inicio')) return Router.back();
        const sair = await UI.confirm({ tone: 'info', icon: 'log-out', title: 'Fechar o app?', message: 'Sua sessão continuará ativa neste dispositivo.', confirm: 'Fechar', cancel: 'Ficar' });
        if (sair && navigator.app) navigator.app.exitApp();
    }

    // ----------------------------------------------------------- Splash
    async function splash() {
        const fill = document.getElementById('splashFill');
        const steps = [12, 27, 41, 58, 72, 86, 100];
        await U.sleep(700);
        for (const p of steps) {
            fill.style.width = p + '%';
            await U.sleep(p === 100 ? 600 : U.rand(520, 780));
        }
    }

    function hideSplash() {
        const el = document.getElementById('splash');
        el.classList.add('leaving');
        setTimeout(() => el.remove(), 650);
    }

    // ----------------------------------------------------------- Shell
    function setupShell() {
        if (shellReady) return;
        shellReady = true;
        Icon.hydrate(document.getElementById('app'));

        document.querySelectorAll('#tabbar [data-tab]').forEach(b => b.addEventListener('click', () => { U.vibrate(8); Router.tab(b.dataset.tab); }));
        document.getElementById('app').addEventListener('click', e => {
            const n = e.target.closest('[data-nav]');
            if (!n) return;
            const name = n.dataset.nav;
            if (Router.TABS.includes(name)) Router.tab(name); else Router.go(name);
        });

        Reader.on('status', renderReaderPill);
        renderReaderPill(Reader.state);

        Api.events.on('unauthorized', () => {
            UI.toast('Seu acesso não está mais ativo. Entre novamente.', 'warning');
            logout(true);
        });
        Api.events.on('sincronizado', r => UI.toast(U.plural(r.enviados, 'coleta pendente enviada', 'coletas pendentes enviadas') + ' para a API.', 'success'));
    }

    function renderReaderPill(st) {
        const pill = document.getElementById('readerPill');
        if (!pill) return;
        const map = {
            connected: st.inventory ? ['reading', 'radio', 'Lendo…']
                : st.mode === 'hid' ? ['connected', 'radio', st.verified ? 'R12 ativo' : 'Aguardando R12']
                    : ['connected', 'radio', 'Conectado'],
            connecting: ['connecting', 'refresh', 'Conectando'],
            disconnected: ['', 'bluetooth-off', 'Desconectado'],
            error: ['', 'bluetooth-off', 'Desconectado']
        };
        const [cls, ico, label] = map[st.status] || map.disconnected;
        pill.className = 'reader-pill ' + cls;
        pill.innerHTML = Icon(ico) + '<span>' + label + '</span>';
    }

    function enterApp(animate) {
        setupShell();
        const app = document.getElementById('app');
        app.classList.remove('hidden');
        if (animate) { app.classList.add('entering'); setTimeout(() => app.classList.remove('entering'), 700); }
        Router.reset('inicio');
        // O R12 é um "teclado": basta começar a escutar, não há conexão a abrir
        if (Reader.mode === 'hid' && !Reader.connected) Reader.connect().catch(() => { });
        // confere se o colaborador continua ativo e envia coletas que ficaram sem internet
        Api.auth.refresh().catch(() => { });
        Api.sessoes.enviarPendentes().catch(() => { });
    }

    async function logout(silent) {
        if (!silent) {
            const ok = await UI.confirm({ tone: 'info', icon: 'log-out', title: 'Sair da conta?', message: 'Você precisará entrar novamente com seu celular.', confirm: 'Sair' });
            if (!ok) return;
        }
        try { await Reader.disconnect(); } catch (e) { }
        Api.auth.logout();
        document.getElementById('app').classList.add('hidden');
        document.getElementById('viewport').innerHTML = '';
        LoginScreen.show();
    }

    async function boot() {
        await splash();
        const user = Api.auth.user();
        if (user) enterApp(false); else LoginScreen.show();
        hideSplash();
    }

    document.addEventListener('deviceready', onDeviceReady, false);
    // Navegador: ESC funciona como botão voltar (útil para testes)
    document.addEventListener('keydown', e => { if (e.key === 'Escape') onBack(e); });
    document.addEventListener('DOMContentLoaded', boot);

    return { enterApp, logout };
})();
