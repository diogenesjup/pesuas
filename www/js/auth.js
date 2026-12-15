/* Entrada: código por SMS / WhatsApp / e-mail (padrão) ou senha, e cadastro */
(function () {
  'use strict';
  var App = window.App, $ = App.$, $$ = App.$$, esc = App.esc, ic = App.icon, S = App.store;

  function methods() {
    var m = (S.config && S.config.auth_methods) || { sms: true, email: true, password: true };
    return m;
  }
  function authScreen(html) {
    document.body.classList.remove('mode-pro');
    document.body.classList.add('no-tabs', 'auth');
    App.setStatusBar('client');
    $('#topbar').innerHTML = '';
    $('#tabbar').innerHTML = '';
    var view = App.freshView();
    var anim = App.navAnim || 'fade'; App.navAnim = null;
    view.className = 'view auth-view';
    view.innerHTML = html;
    if (!App.reduceMotion) { void view.offsetWidth; view.classList.add(anim === 'fade' ? 'anim-up' : 'anim-' + anim); }
    App.paintIcons(view);
    return view;
  }
  // saiu do fluxo de entrada sem entrar: esquece o destino pendente (o rascunho do pedido continua guardado)
  function leaveAuth() { document.body.classList.remove('auth'); App.LS.set('after_login', null); }
  window.addEventListener('hashchange', function () { if (!/^#\/entrar/.test(location.hash)) leaveAuth(); });

  var flow = {}; // {channel, destination, masked, registered, type}

  App.route('/entrar', function () {
    if (S.token) { App.go(App.home(), true); return; }
    var m = methods(), cfg = S.config || {};
    var phoneCh = m.whatsapp ? 'whatsapp' : (m.sms ? 'sms' : null);
    var tabs = [];
    if (phoneCh) tabs.push(['phone', 'smartphone', 'Celular']);
    if (m.email) tabs.push(['email', 'mail', 'E-mail']);
    var logo = App.logoImg('auth-logo');
    var next = App.LS.get('after_login', null);
    var pf = App.LS.get('sim_prefill', null);
    var pint = App.LS.get('pending_interest', null);
    var lead = pint
      ? '<div class="auth-note">' + ic('heart-handshake') + '<span>Falta só entrar ou criar sua conta grátis. Seu interesse no imóvel é registrado logo em seguida e você volta para ele.</span></div>'
      : next === '/minhas-simulacoes' && pf
      ? '<div class="auth-note">' + ic('calculator') + '<span>Falta só confirmar seu e-mail ou celular. A simulação fica salva na sua conta.</span></div>'
      : next === 'send-request'
      ? '<div class="auth-note">' + ic('send') + '<span>Falta só entrar ou criar sua conta grátis. Seu pedido é enviado logo em seguida.</span></div>'
      : next && /^\/c\/pedir/.test(next)
      ? '<div class="auth-note">' + ic('house-plus') + '<span>Entre ou crie sua conta grátis para fazer seu pedido de imóvel.</span></div>'
      : '<p>Uma conta só para comprar seu imóvel e para trabalhar como corretor.</p>';
    var view = authScreen(
      '<button class="icon-btn auth-back" id="au-close" aria-label="Fechar">' + ic('x') + '</button>' +
      '<div class="auth-top">' + logo + '<h2>Entre ou crie sua conta</h2>' + lead + '</div>' +
      '<div class="auth-card">' +
      (tabs.length > 1 ? '<div class="seg" id="au-tabs">' + tabs.map(function (t, i) { return '<button data-t="' + t[0] + '" class="' + (i === 0 ? 'is-active' : '') + '">' + ic(t[1]) + ' ' + t[2] + '</button>'; }).join('') + '</div>' : '') +
      '<form id="au-form">' +
      '<div class="field" data-for="phone"' + (tabs[0] && tabs[0][0] === 'phone' ? '' : ' hidden') + '><label>Seu celular com DDD</label><input class="input input-lg" name="phone" inputmode="tel" autocomplete="tel" placeholder="(11) 99999-9999"></div>' +
      '<div class="field" data-for="email"' + (tabs[0] && tabs[0][0] === 'email' ? '' : ' hidden') + '><label>Seu e-mail</label><input class="input input-lg" name="email" type="email" autocomplete="email" placeholder="voce@email.com"></div>' +
      '<button class="btn btn-primary btn-lg btn-block" type="submit">Receber código</button>' +
      '<p class="hint center mt-3" id="au-hint">' + (phoneCh === 'whatsapp' ? 'Enviaremos um código pelo WhatsApp.' : phoneCh === 'sms' ? 'Enviaremos um código por SMS.' : '') + '</p>' +
      '</form>' +
      (m.password ? '<button class="btn btn-ghost btn-block" id="au-pass">' + ic('key-round') + ' Entrar com senha</button>' : '') +
      '</div>' +
      '<p class="auth-legal">Ao continuar você concorda com os <a data-go="/pagina/termos-de-uso">Termos de uso</a> e a <a data-go="/pagina/politica-de-privacidade">Política de privacidade</a>.</p>'
    );
    var form = $('#au-form', view), cur = tabs[0] ? tabs[0][0] : 'email';
    // veio do simulador: dados já preenchidos
    if (pf) { if (pf.email) form.email.value = pf.email; if (pf.phone) form.phone.value = App.phoneFmt(pf.phone); }
    // veio do "Tenho interesse" (imóvel ou Match): usa o celular/e-mail que a pessoa já digitou
    if (pint) { if (pint.phone && !form.phone.value) form.phone.value = App.phoneFmt(pint.phone); if (pint.email && !form.email.value) form.email.value = pint.email; }
    // veio do pedido: entra com o WhatsApp/e-mail que a pessoa acabou de informar
    var pr = next === 'send-request' && App.pendingRequest ? App.pendingRequest() : null;
    if (pr && pr.body) {
      if (pr.body.contact_phone && !form.phone.value) form.phone.value = App.phoneFmt(pr.body.contact_phone);
      if (pr.body.contact_email && !form.email.value) form.email.value = pr.body.contact_email;
    }
    form.phone.addEventListener('input', function () { form.phone.value = App.phoneFmt(App.digits(form.phone.value).slice(0, 11)); });
    $$('#au-tabs button', view).forEach(function (b) {
      b.addEventListener('click', function (e) {
        e.preventDefault(); cur = b.dataset.t;
        $$('#au-tabs button', view).forEach(function (x) { x.classList.toggle('is-active', x === b); });
        $$('[data-for]', form).forEach(function (f) { f.hidden = f.dataset.for !== cur; });
        $('#au-hint', view).textContent = cur === 'email' ? 'Enviaremos um código para o seu e-mail.' : (phoneCh === 'whatsapp' ? 'Enviaremos um código pelo WhatsApp.' : 'Enviaremos um código por SMS.');
        (cur === 'email' ? form.email : form.phone).focus();
      });
    });
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var channel = cur === 'email' ? 'email' : phoneCh;
      var dest = cur === 'email' ? form.email.value.trim() : App.digits(form.phone.value);
      if (cur !== 'email' && dest.length < 10) { App.toast('Digite o celular com DDD.', 'error'); return; }
      if (cur === 'email' && !/^\S+@\S+\.\S+$/.test(dest)) { App.toast('Digite um e-mail válido.', 'error'); return; }
      App.busy($('button[type=submit]', form), requestCode(channel, dest)).then(function () { App.go('/entrar/codigo'); }).catch(function () {});
    });
    var pw = $('#au-pass', view);
    if (pw) pw.addEventListener('click', function () { App.go('/entrar/senha'); });
    // fechar: volta a navegar sem conta (o rascunho do pedido fica guardado)
    $('#au-close', view).addEventListener('click', function () {
      App.LS.set('after_login', null);
      if (App.canBack()) history.back(); else { App.resetStack(); App.go('/c/inicio', true); }
    });
  });

  function requestCode(channel, dest) {
    return App.api('/auth/otp/request', { method: 'POST', data: { channel: channel, destination: dest } }).then(function (j) {
      flow = { channel: channel, destination: dest, masked: j.masked || dest, registered: !!j.registered, dev: j.dev_code || null, sentAt: Date.now() };
      return j;
    });
  }

  App.route('/entrar/codigo', function () {
    if (!flow.destination) { App.go('/entrar', true); return; }
    var view = authScreen(
      '<button class="icon-btn auth-back" data-back aria-label="Voltar">' + ic('chevron-left') + '</button>' +
      '<div class="auth-top"><span class="auth-ic">' + ic(flow.channel === 'email' ? 'mail-check' : 'message-square-text') + '</span><h2>Digite o código</h2><p>Enviamos um código de 6 números para <b>' + esc(flow.masked) + '</b>.</p></div>' +
      '<div class="auth-card"><form id="cd-form">' +
      '<input class="input otp" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="••••••" autofocus>' +
      (flow.dev ? '<p class="hint center dev-hint">' + ic('flask-conical', 'ic-sm') + ' Ambiente de teste: código <b>' + esc(flow.dev) + '</b> <button type="button" class="link" id="cd-fill">preencher</button></p>' : '') +
      '<button class="btn btn-primary btn-lg btn-block mt-3" type="submit">Continuar</button></form>' +
      '<button class="btn btn-ghost btn-block" id="cd-resend" disabled>Reenviar código</button></div>');
    var form = $('#cd-form', view), resend = $('#cd-resend', view);
    form.code.addEventListener('input', function () {
      form.code.value = App.digits(form.code.value).slice(0, 6);
      if (form.code.value.length === 6) form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event('submit'));
    });
    var fill = $('#cd-fill', view);
    if (fill) fill.addEventListener('click', function () { form.code.value = flow.dev; form.code.dispatchEvent(new Event('input')); });
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (form.code.value.length !== 6) { App.toast('O código tem 6 números.', 'error'); return; }
      flow.code = form.code.value;
      App.busy($('button[type=submit]', form), verify({})).catch(function () {});
    });
    var tick = function () {
      var left = 30 - Math.floor((Date.now() - flow.sentAt) / 1000);
      if (!document.body.contains(resend)) return;
      if (left > 0) { resend.disabled = true; resend.textContent = 'Reenviar código em ' + left + 's'; setTimeout(tick, 1000); }
      else { resend.disabled = false; resend.textContent = 'Reenviar código'; }
    };
    tick();
    resend.addEventListener('click', function () {
      App.busy(resend, requestCode(flow.channel, flow.destination)).then(function () { App.toast('Código reenviado.', 'success'); tick(); }).catch(function () {});
    });
  });

  function verify(extra) {
    var data = Object.assign({ channel: flow.channel, destination: flow.destination, code: flow.code, device_name: deviceName() }, App.authExtras ? App.authExtras() : {}, extra);
    return App.api('/auth/otp/verify', { method: 'POST', data: data }).then(function (j) {
      if (j.needs_registration) { App.go('/entrar/cadastro'); return; }
      App.toast(j.message, 'success');
      return App.session.start(j);
    });
  }
  function deviceName() {
    var d = window.device;
    return d ? (d.manufacturer || '') + ' ' + (d.model || d.platform || 'App') : 'App ' + (/(android|iphone|ipad)/i.exec(navigator.userAgent) || ['web'])[0];
  }

  App.route('/entrar/cadastro', function () {
    if (!flow.code) { App.go('/entrar', true); return; }
    var view = authScreen(
      '<button class="icon-btn auth-back" data-back aria-label="Voltar">' + ic('chevron-left') + '</button>' +
      '<div class="auth-top"><span class="auth-ic">' + ic('user-plus') + '</span><h2>Falta pouco!</h2><p>É sua primeira vez por aqui. Conte quem é você.</p></div>' +
      '<div class="auth-card"><form id="rg-form">' +
      '<div class="field"><label>Seu nome completo</label><input class="input input-lg" name="name" autocomplete="name" required value="' + esc((App.LS.get('sim_prefill', {}) || {}).name || (App.LS.get('pending_interest', {}) || {}).name || '') + '"></div>' +
      '<label class="label-s">Como você quer começar?</label>' +
      '<div class="choice-grid">' +
      '<label class="choice"><input type="radio" name="type" value="client" checked><span>' + ic('user-round') + '<b>Quero comprar um imóvel</b><small>Receber contato de corretores</small></span></label>' +
      '<label class="choice"><input type="radio" name="type" value="pro"><span>' + ic('hard-hat') + '<b>Sou corretor</b><small>Receber leads de compradores</small></span></label></div>' +
      '<p class="hint mt-3">Você pode usar os dois modos com a mesma conta depois.</p>' +
      '<button class="btn btn-primary btn-lg btn-block mt-3" type="submit">Criar minha conta</button></form></div>');
    var f = $('#rg-form', view);
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      if (f.name.value.trim().length < 3) { App.toast('Digite seu nome.', 'error'); return; }
      var type = f.querySelector('[name=type]:checked').value;
      App.LS.set('mode_chosen', null);
      var al = App.LS.get('after_login', null) || '', wasOrdering = al === 'send-request' || /^\/c\//.test(al);
      App.busy($('button[type=submit]', f), verify({ name: f.name.value.trim(), type: type })).then(function () {
        // quem veio fazer um pedido continua nele; o modo corretor fica disponível no topo
        if (type === 'pro' && !wasOrdering && S.isPro()) { S.setMode('pro'); App.go('/p/cadastro?novo=1', true); }
        else if (type === 'pro' && !wasOrdering) App.go('/ativar-profissional', true);
      }).catch(function () {});
    });
  });

  App.route('/entrar/senha', function () {
    var view = authScreen(
      '<button class="icon-btn auth-back" data-back aria-label="Voltar">' + ic('chevron-left') + '</button>' +
      '<div class="auth-top"><span class="auth-ic">' + ic('key-round') + '</span><h2>Entrar com senha</h2><p>Use o e-mail ou celular da sua conta.</p></div>' +
      '<div class="auth-card"><form id="pw-form">' +
      '<div class="field"><label>E-mail ou celular</label><input class="input input-lg" name="login" autocomplete="username" required></div>' +
      '<div class="field"><label>Senha</label><input class="input input-lg" name="password" type="password" autocomplete="current-password" required></div>' +
      '<button class="btn btn-primary btn-lg btn-block" type="submit">Entrar</button></form>' +
      '<p class="hint center mt-3">Não tem senha? Volte e entre com o código.</p></div>');
    var f = $('#pw-form', view);
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      App.busy($('button[type=submit]', f), App.api('/auth/login', { method: 'POST', data: Object.assign({ login: f.login.value.trim(), password: f.password.value, device_name: deviceName() }, App.authExtras ? App.authExtras() : {}) }))
        .then(function (j) { App.toast(j.message, 'success'); App.session.start(j); }).catch(function () {});
    });
  });
})();
