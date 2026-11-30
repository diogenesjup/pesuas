/**
 * Login (fora do shell): CPF, celular ou e-mail + senha, direto na API (POST /login).
 */
window.LoginScreen = (function () {

    /** Máscara automática: CPF (000.000.000-00) ou celular ((67) 99999-9999). E-mail fica como está. */
    function maskId(v) {
        if (/[a-z@]/i.test(v)) return v;
        const d = String(v).replace(/\D/g, '').slice(0, 11);
        // CPF digitado com pontos ou que não parece celular (3º dígito diferente de 9)
        const pareceCpf = /\./.test(v) || (d.length >= 3 && d[2] !== '9');
        if (pareceCpf) return d.replace(/^(\d{3})(\d)/, '$1.$2').replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3').replace(/\.(\d{3})(\d{1,2})$/, '.$1-$2');
        if (d.length <= 2) return d ? '(' + d : '';
        if (d.length <= 7) return '(' + d.slice(0, 2) + ') ' + d.slice(2);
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
                <p>Use seu CPF ou celular cadastrado na Water Clean.</p>
                <div class="field">
                    <label for="lgUser">CPF, celular ou e-mail</label>
                    <div class="input-wrap has-left">
                        <span class="input-ico">${Icon('user')}</span>
                        <input class="input" id="lgUser" type="text" inputmode="text" autocomplete="username" autocapitalize="off" placeholder="000.000.000-00 ou (67) 99999-9999">
                    </div>
                </div>
                <div class="field">
                    <label for="lgPass">Senha</label>
                    <div class="input-wrap has-left">
                        <span class="input-ico">${Icon('lock')}</span>
                        <input class="input" id="lgPass" type="password" autocomplete="current-password" placeholder="Sua senha">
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
        if (last) user.value = maskId(last);

        user.addEventListener('input', () => { user.value = maskId(user.value); });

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
            const id = user.value.trim();
            const digitos = id.replace(/\D/g, '');
            if (!/@/.test(id) && digitos.length < 10) { user.classList.add('invalid'); return showErr('Informe o CPF ou o celular com DDD.'); }
            if (pass.value.length < 6) { pass.classList.add('invalid'); return showErr('A senha tem pelo menos 6 caracteres.'); }
            const btn = root.querySelector('#lgBtn');
            await UI.busy(btn, async () => {
                try {
                    const u = await Api.auth.login(id, pass.value);
                    Store.write('lastLogin', id);
                    root.classList.add('leaving');
                    await U.sleep(380);
                    root.classList.add('hidden');
                    root.innerHTML = '';
                    App.enterApp(true);
                    UI.toast('Bem-vindo(a), ' + u.nome.split(' ')[0] + '!', 'success', { title: u.admin ? 'Acesso de administrador' : undefined });
                } catch (ex) {
                    (ex.status === 401 ? pass : user).classList.add('invalid');
                    showErr(UI.errorMessage(ex));
                    root.querySelector('.auth-card').animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-8px)' }, { transform: 'translateX(8px)' }, { transform: 'translateX(-4px)' }, { transform: 'translateX(0)' }], { duration: 380 });
                    U.vibrate(40);
                }
            });
        };

        function showErr(msg) { err.innerHTML = `<div class="field-error mb-12">${Icon('alert-circle')}<span>${U.esc(msg)}</span></div>`; }

        root.querySelector('#lgHelp').onclick = () => UI.alert({
            tone: 'info', icon: 'user', title: 'Como entrar',
            message: 'Use o <b>CPF</b> ou o <b>celular com DDD</b> do seu cadastro na Water Clean. No primeiro acesso, a senha é a <b>senha padrão</b> informada pela empresa. Se esqueceu a senha ou seus dados estão errados, peça ao administrador para corrigir na tela Usuários do sistema.'
        });
    }

    return { show };
})();
