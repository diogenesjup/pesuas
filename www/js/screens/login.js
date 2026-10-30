/**
 * Login (fora do shell), Esqueci minha senha e Primeiro acesso.
 */
window.LoginScreen = (function () {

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
                <p>Use seu e-mail corporativo.</p>
                <div class="field">
                    <label for="lgEmail">E-mail</label>
                    <div class="input-wrap has-left">
                        <span class="input-ico">${Icon('mail')}</span>
                        <input class="input" id="lgEmail" type="email" inputmode="email" autocomplete="username" placeholder="nome@empresa.com.br">
                    </div>
                </div>
                <div class="field">
                    <label for="lgPass">Senha</label>
                    <div class="input-wrap has-left">
                        <span class="input-ico">${Icon('lock')}</span>
                        <input class="input" id="lgPass" type="password" autocomplete="current-password" placeholder="••••••">
                        <button type="button" class="icon-btn input-btn" id="lgEye" aria-label="Mostrar senha">${Icon('eye')}</button>
                    </div>
                </div>
                <div id="lgErr"></div>
                <button class="btn btn-primary btn-block btn-lg mt-8" id="lgBtn" type="submit">Entrar</button>
                <div class="auth-links">
                    <button type="button" id="lgForgot">Esqueci minha senha</button>
                </div>
                ${CONFIG.DEMO_MODE ? `
                <div class="demo-users">
                    <small>Demonstração</small>
                    <button type="button" class="chip" data-demo="carlos@waterclean.demo">${Icon('user')} Preencher acesso de demonstração</button>
                </div>` : ''}
            </form>
            ${CONFIG.DEMO_MODE ? `<div class="auth-note">${Icon('shield-alert')}<span>Modo demonstração: os acessos são fictícios e ficam salvos apenas neste dispositivo. A autenticação real virá da API.</span></div>` : ''}
        `;
        requestAnimationFrame(() => root.classList.add('in'));

        const email = root.querySelector('#lgEmail');
        const pass = root.querySelector('#lgPass');
        const err = root.querySelector('#lgErr');
        const last = Store.read('lastEmail', '');
        if (last) email.value = last;

        root.querySelector('#lgEye').onclick = e => {
            const show = pass.type === 'password';
            pass.type = show ? 'text' : 'password';
            e.currentTarget.innerHTML = Icon(show ? 'eye-off' : 'eye');
        };

        root.querySelectorAll('[data-demo]').forEach(b => b.onclick = () => {
            email.value = b.dataset.demo; pass.value = '123456';
            clearErr();
            root.querySelector('#lgBtn').focus();
        });

        const clearErr = () => { err.innerHTML = ''; email.classList.remove('invalid'); pass.classList.remove('invalid'); };
        [email, pass].forEach(i => i.addEventListener('input', clearErr));

        root.querySelector('#loginForm').onsubmit = async e => {
            e.preventDefault();
            clearErr();
            const em = email.value.trim(), pw = pass.value;
            if (!/^\S+@\S+\.\S+$/.test(em)) { email.classList.add('invalid'); return showErr('Informe um e-mail válido.'); }
            if (!pw) { pass.classList.add('invalid'); return showErr('Informe sua senha.'); }
            const btn = root.querySelector('#lgBtn');
            await UI.busy(btn, async () => {
                try {
                    const user = await Api.auth.login(em, pw);
                    Store.write('lastEmail', em);
                    root.classList.add('leaving');
                    await U.sleep(380);
                    root.classList.add('hidden');
                    root.innerHTML = '';
                    App.enterApp(true);
                    UI.toast('Bem-vindo(a), ' + user.nome.split(' ')[0] + '!', 'success');
                } catch (ex) {
                    pass.classList.add('invalid');
                    showErr(UI.errorMessage(ex));
                    const card = root.querySelector('.auth-card');
                    card.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-8px)' }, { transform: 'translateX(8px)' }, { transform: 'translateX(-4px)' }, { transform: 'translateX(0)' }], { duration: 380 });
                    U.vibrate(40);
                }
            });
        };

        function showErr(msg) { err.innerHTML = `<div class="field-error mb-12">${Icon('alert-circle')}<span>${U.esc(msg)}</span></div>`; }

        root.querySelector('#lgForgot').onclick = () => emailSheet({
            title: 'Esqueci minha senha',
            subtitle: 'Enviaremos as instruções para redefinir sua senha.',
            icon: 'key', action: 'Enviar instruções', email: email.value,
            run: v => Api.auth.forgot(v)
        });
    }

    function emailSheet(o) {
        const content = U.h(`<div>
            <div class="field">
                <label>E-mail corporativo</label>
                <div class="input-wrap has-left">
                    <span class="input-ico">${Icon('mail')}</span>
                    <input class="input" type="email" inputmode="email" value="${U.esc(o.email || '')}" placeholder="nome@empresa.com.br">
                </div>
                <div class="err"></div>
            </div>
        </div>`);
        const footer = U.h(`<div style="display:contents"><button class="btn btn-primary btn-lg">${Icon(o.icon)}<span>${U.esc(o.action)}</span></button></div>`);
        const sh = UI.sheet({ title: o.title, subtitle: o.subtitle, content, footer });
        const input = content.querySelector('input');
        setTimeout(() => input.focus(), 400);
        footer.querySelector('.btn').onclick = async ev => {
            const v = input.value.trim();
            const errBox = content.querySelector('.err');
            errBox.innerHTML = '';
            if (!/^\S+@\S+\.\S+$/.test(v)) {
                input.classList.add('invalid');
                errBox.innerHTML = `<div class="field-error">${Icon('alert-circle')}<span>Informe um e-mail válido.</span></div>`;
                return;
            }
            await UI.busy(ev.currentTarget, async () => {
                try {
                    const r = await o.run(v);
                    sh.close();
                    UI.alert({ tone: 'success', icon: 'mail', title: 'Verifique seu e-mail', message: U.esc(r.message || 'Solicitação enviada.') });
                } catch (ex) {
                    input.classList.add('invalid');
                    errBox.innerHTML = `<div class="field-error">${Icon('alert-circle')}<span>${U.esc(UI.errorMessage(ex))}</span></div>`;
                }
            });
        };
    }

    return { show };
})();
