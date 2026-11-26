/**
 * Login (fora do shell).
 * Provisório: o colaborador entra com o celular cadastrado no RH como usuário e senha.
 */
window.LoginScreen = (function () {

    /** Máscara (67) 99999-9999 */
    function maskPhone(v) {
        const d = String(v).replace(/\D/g, '').slice(0, 11);
        if (d.length <= 2) return d ? '(' + d : '';
        if (d.length <= 6) return '(' + d.slice(0, 2) + ') ' + d.slice(2);
        if (d.length <= 10) return '(' + d.slice(0, 2) + ') ' + d.slice(2, 6) + '-' + d.slice(6);
        return '(' + d.slice(0, 2) + ') ' + d.slice(2, 7) + '-' + d.slice(7);
    }

    function show() {
        const root = document.getElementById('auth');
        root.className = 'auth';
        root.innerHTML = `
            <div class="auth-hero">
                <div class="auth-logo"><img src="assets/images/logo.png" alt="Water Clean"></div>
                <h1>RFID-WC</h1>
                <p>Controle e contagem de peças</p>
            </div>
            <form class="auth-card" id="loginForm" novalidate autocomplete="on">
                <h2>Entrar</h2>
                <p>Use o celular cadastrado no RH da Water Clean.</p>
                <div class="field">
                    <label for="lgUser">Celular</label>
                    <div class="input-wrap has-left">
                        <span class="input-ico">${Icon('smartphone')}</span>
                        <input class="input" id="lgUser" type="tel" inputmode="tel" autocomplete="username" placeholder="(67) 99999-9999">
                    </div>
                </div>
                <div class="field">
                    <label for="lgPass">Senha</label>
                    <div class="input-wrap has-left">
                        <span class="input-ico">${Icon('lock')}</span>
                        <input class="input" id="lgPass" type="password" inputmode="tel" autocomplete="current-password" placeholder="Por enquanto, o mesmo celular">
                        <button type="button" class="icon-btn input-btn" id="lgEye" aria-label="Mostrar senha">${Icon('eye')}</button>
                    </div>
                </div>
                <div id="lgErr"></div>
                <button class="btn btn-primary btn-block btn-lg mt-8" id="lgBtn" type="submit">Entrar</button>
                <div class="auth-links">
                    <button type="button" id="lgHelp">Não consigo entrar</button>
                </div>
            </form>
        `;
        requestAnimationFrame(() => root.classList.add('in'));

        const user = root.querySelector('#lgUser');
        const pass = root.querySelector('#lgPass');
        const err = root.querySelector('#lgErr');
        const last = Store.read('lastLogin', '');
        if (last) user.value = maskPhone(last);

        user.addEventListener('input', () => { user.value = maskPhone(user.value); });

        root.querySelector('#lgEye').onclick = e => {
            const show = pass.type === 'password';
            pass.type = show ? 'text' : 'password';
            e.currentTarget.innerHTML = Icon(show ? 'eye-off' : 'eye');
        };

        const clearErr = () => { err.innerHTML = ''; user.classList.remove('invalid'); pass.classList.remove('invalid'); };
        [user, pass].forEach(i => i.addEventListener('input', clearErr));

        root.querySelector('#loginForm').onsubmit = async e => {
            e.preventDefault();
            clearErr();
            const tel = Api.normPhone(user.value);
            if (tel.length < 10) { user.classList.add('invalid'); return showErr('Informe o celular com DDD.'); }
            if (!pass.value) { pass.classList.add('invalid'); return showErr('Informe sua senha.'); }
            const btn = root.querySelector('#lgBtn');
            await UI.busy(btn, async () => {
                try {
                    const u = await Api.auth.login(tel, pass.value);
                    Store.write('lastLogin', tel);
                    root.classList.add('leaving');
                    await U.sleep(380);
                    root.classList.add('hidden');
                    root.innerHTML = '';
                    App.enterApp(true);
                    UI.toast('Bem-vindo(a), ' + u.nome.split(' ')[0] + '!', 'success', { title: u.admin ? 'Acesso de administrador' : undefined });
                } catch (ex) {
                    (ex.status === 401 && /senha/i.test(ex.message) ? pass : user).classList.add('invalid');
                    showErr(UI.errorMessage(ex));
                    root.querySelector('.auth-card').animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-8px)' }, { transform: 'translateX(8px)' }, { transform: 'translateX(-4px)' }, { transform: 'translateX(0)' }], { duration: 380 });
                    U.vibrate(40);
                }
            });
        };

        function showErr(msg) { err.innerHTML = `<div class="field-error mb-12">${Icon('alert-circle')}<span>${U.esc(msg)}</span></div>`; }

        root.querySelector('#lgHelp').onclick = () => UI.alert({
            tone: 'info', icon: 'smartphone', title: 'Como entrar',
            message: 'Por enquanto, o usuário e a senha são o <b>número de celular</b> que está no seu cadastro de colaborador no RH (com DDD). Se o número mudou ou não está cadastrado, peça ao RH para atualizar no sistema da Water Clean.'
        });
    }

    return { show };
})();
