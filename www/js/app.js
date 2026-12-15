/* Estrutura do app: cabeçalho, abas, troca de modo (cliente/profissional), conta, notificações e inicialização */
(function () {
  'use strict';
  var App = window.App, $ = App.$, $$ = App.$$, esc = App.esc, ic = App.icon, S = App.store;

  var TABS = {
    client: [
      ['/c/inicio', 'house', 'Início'],
      ['/c/pedidos', 'clipboard-list', 'Meus pedidos'],
      ['/notificacoes', 'bell', 'Avisos'],
      ['/conta', 'circle-user-round', 'Conta']
    ],
    pro: [
      ['/p/inicio', 'layout-dashboard', 'Início'],
      ['/p/pedidos', 'flame', 'Leads'],
      ['/p/contatos', 'contact-round', 'Meus leads'],
      ['/p/carteira', 'wallet', 'Carteira'],
      ['/conta', 'circle-user-round', 'Conta']
    ],
    // sem conta: navega como no site; "Meus pedidos" pede login
    guest: [
      ['/c/inicio', 'house', 'Início'],
      ['/c/pedidos', 'clipboard-list', 'Meus pedidos'],
      ['/conta', 'log-in', 'Entrar']
    ]
  };
  // módulo de imóveis ligado: abas no estilo Explorar / Favoritos
  var TABS_PROPS = {
    client: [
      ['/c/inicio', 'house', 'Início'],
      ['/imoveis', 'search', 'Explorar'],
      ['/favoritos', 'heart', 'Favoritos'],
      ['/c/pedidos', 'clipboard-list', 'Pedidos'],
      ['/conta', 'circle-user-round', 'Conta']
    ],
    guest: [
      ['/c/inicio', 'house', 'Início'],
      ['/imoveis', 'search', 'Explorar'],
      ['/favoritos', 'heart', 'Favoritos'],
      ['/conta', 'log-in', 'Entrar']
    ]
  };
  function tabsFor(mode) {
    var props = App.propsOn && App.propsOn();
    if (!S.token) return props ? TABS_PROPS.guest : TABS.guest;
    if (mode === 'client' && props) return TABS_PROPS.client;
    if (mode === 'pro' && !App.coinsOn()) return TABS.pro.map(function (t) { return t[0] === '/p/carteira' ? ['/p/cadastro', 'id-card', 'Cadastro'] : t; });
    if (mode === 'pro' && !App.payOn()) return TABS.pro.map(function (t) { return t[0] === '/p/carteira' ? ['/p/carteira', 'coins', 'Saldo'] : t; });
    return TABS[mode];
  }

  /**
   * Monta uma tela. o: {title, back, tab, html, sub, actions, plain}
   * Retorna o elemento de conteúdo.
   */
  App.screen = function (o) {
    var mode = S.mode === 'pro' && S.isPro() ? 'pro' : 'client';
    document.body.classList.toggle('mode-pro', mode === 'pro');
    document.body.classList.toggle('no-tabs', !!o.noTabs);
    App.setStatusBar(mode);
    var envBadge = App.env().key !== 'production' ? '<span class="env-badge" title="' + esc(App.env().url) + '">' + esc(App.env().key.toUpperCase()) + '</span>' : '';
    var left = o.back
      ? '<button class="icon-btn" data-back aria-label="Voltar">' + ic('chevron-left') + '</button>'
      : o.titleHtml ? '' : '<span class="brand-dot">' + ic(mode === 'pro' ? 'briefcase-business' : 'sparkles') + '</span>';
    var right = (o.actions || '') + (o.back ? '' : !S.token
      ? '<button class="mode-chip" data-go="/entrar" aria-label="Entrar ou criar conta">' + ic('log-in') + '<span>Entrar</span></button>'
      : '<button class="mode-chip" data-mode-switch aria-label="Trocar modo">' + ic(mode === 'pro' ? 'hard-hat' : 'user-round') + '<span>' + (mode === 'pro' ? 'Corretor' : 'Cliente') + '</span>' + ic('chevron-down', 'ic-sm') + '</button>');
    $('#topbar').innerHTML = left + '<div class="tb-title">' + (o.titleHtml || '<b>' + esc(o.title || '') + '</b>') + (o.sub ? '<small>' + esc(o.sub) + '</small>' : '') + '</div>' + envBadge + '<div class="tb-right">' + right + '</div>';
    var tabs = tabsFor(mode);
    $('#tabbar').innerHTML = o.noTabs ? '' : tabs.map(function (t) {
      return '<a href="#' + t[0] + '" data-tab="' + t[0] + '" class="' + (o.tab === t[0] ? 'is-active' : '') + '">' + ic(t[1]) + '<span>' + t[2] + '</span>' + (t[0] === '/notificacoes' || (t[0] === '/conta' && S.token && (mode === 'pro' || App.propsOn())) ? '<i class="dot" data-unread hidden></i>' : '') + '</a>';
    }).join('');
    var view = App.freshView();
    // transição: avançar (desliza da direita), voltar (da esquerda), troca de aba (fade)
    var anim = App.navAnim || 'fade';
    App.navAnim = null;
    view.className = 'view' + (o.plain ? ' plain' : '');
    view.innerHTML = o.html || '';
    view.scrollTop = 0; window.scrollTo(0, 0);
    if (!App.reduceMotion) { void view.offsetWidth; view.classList.add('anim-' + anim); }
    App.paintIcons(document.getElementById('app'));
    App.updateUnread();
    return view;
  };

  document.addEventListener('click', function (e) {
    var t = e.target;
    if (t.closest('[data-back]')) { e.preventDefault(); App.back(); return; }
    if (t.closest('[data-mode-switch]')) { e.preventDefault(); App.modeSheet(); return; }
    var tab = t.closest('[data-tab]');
    if (tab) { e.preventDefault(); App.resetStack(); App.go(tab.dataset.tab, true); return; }
    var ext = t.closest('[data-external]');
    if (ext) { e.preventDefault(); App.openExternal(ext.dataset.external); return; }
    var go = t.closest('[data-go]');
    if (go) { e.preventDefault(); App.go(go.dataset.go); }
  });

  App.setStatusBar = function (mode) {
    if (!window.StatusBar) return;
    try {
      if (mode === 'pro') { StatusBar.backgroundColorByHexString('#18181B'); StatusBar.styleLightContent(); }
      else { StatusBar.backgroundColorByHexString('#FFFFFF'); StatusBar.styleDefault(); }
    } catch (e) {}
  };

  /* ---------------- troca de modo ---------------- */
  App.switchMode = function (mode) {
    S.setMode(mode);
    App.resetStack();
    App.go(App.home(), true);
    App.toast(mode === 'pro' ? 'Você está no modo Corretor' : 'Você está no modo Cliente', 'success');
  };

  App.modeSheet = function () {
    var cur = S.mode === 'pro' && S.isPro() ? 'pro' : 'client';
    var card = function (m, icon, title, text, extra) {
      return '<button class="mode-card' + (cur === m ? ' is-active' : '') + '" data-pick="' + m + '"><span class="mc-ic ' + m + '">' + ic(icon) + '</span><span class="mc-tx"><b>' + title + '</b><small>' + text + '</small>' + (extra || '') + '</span>' + (cur === m ? '<span class="mc-check">' + ic('check') + '</span>' : ic('chevron-right', 'muted')) + '</button>';
    };
    var s = App.sheet({
      title: 'Como você quer usar o app?',
      html: '<p class="muted mb-3">Você usa a mesma conta nos dois modos e pode trocar quando quiser.</p>' +
        card('client', 'user-round', 'Modo Cliente', 'Quero comprar um imóvel.') +
        card('pro', 'hard-hat', 'Modo Corretor', S.isPro() ? 'Receba compradores da sua região.' : 'Ainda não ativado: sou corretor e quero receber leads.', S.isPro() ? '' : '<em class="pill pill-brand mt-1">Ativar agora</em>')
    });
    $$('[data-pick]', s.el).forEach(function (b) {
      b.addEventListener('click', function () {
        var m = b.dataset.pick;
        s.close();
        if (m === cur) return;
        if (m === 'pro' && !S.isPro()) { App.go('/ativar-profissional'); return; }
        App.switchMode(m);
      });
    });
  };

  /* Ativar o modo corretor na conta (CRECI opcional aqui; o cadastro completo fica em /p/cadastro) */
  App.route('/ativar-profissional', function () {
    var ufs = (S.config && S.config.ufs) || [];
    var view = App.screen({ title: 'Sou corretor', back: true, noTabs: true, html:
      '<div class="hero-card pro">' + ic('hard-hat', 'ic-xl') + '<h2>Ative o modo corretor</h2><p>Use a mesma conta para receber compradores da sua região. Você continua podendo fazer pedidos como cliente.</p></div>' +
      '<ul class="checks">' +
      '<li>' + ic('circle-check') + 'Leads de compradores com nota e classificação (quente, médio, frio)</li>' +
      '<li>' + ic('circle-check') + 'Veja o perfil do comprador antes de desbloquear o contato</li>' +
      '<li>' + ic('circle-check') + (App.coinsOn() ? 'Pague só pelos leads que desbloquear, com ' + esc(App.coin()) : 'Fale direto com os compradores que quiser atender') + '</li></ul>' +
      '<div class="card mt-4"><div class="grid-uf"><div class="field"><label>UF do CRECI</label><select class="input" id="bp-uf"><option value=""></option>' + ufs.map(function (u) { return '<option>' + esc(u) + '</option>'; }).join('') + '</select></div>' +
      '<div class="field"><label>CRECI <small class="muted">(opcional agora)</small></label><input class="input" id="bp-creci" placeholder="Ex.: 123456-F"></div></div>' +
      '<div class="field"><label>CEP da região onde atua</label><input class="input" id="bp-cep" inputmode="numeric" maxlength="9" placeholder="00000-000"><small class="hint">Os leads aparecem dentro do seu raio de atuação (dá para mudar depois).</small></div></div>' +
      '<button class="btn btn-primary btn-lg btn-block mt-4" id="bp-go">' + ic('rocket') + ' Ativar modo corretor</button>' +
      '<p class="hint center mt-3">Depois você envia a carteira do CRECI para aprovação.</p>' });
    var cep = $('#bp-cep', view);
    cep.addEventListener('input', function () { cep.value = App.cepFmt(cep.value); });
    $('#bp-go', view).addEventListener('click', function () {
      var d = App.digits(cep.value), creci = $('#bp-creci', view).value.trim(), uf = $('#bp-uf', view).value, data = {};
      if (d && d.length !== 8) { App.toast('CEP incompleto.', 'error'); return; }
      if (creci && !uf) { App.toast('Escolha a UF do CRECI.', 'error'); return; }
      if (d) data.cep = d;
      if (creci) { data.creci = creci; data.creci_uf = uf; }
      App.busy(this, App.api('/me/pro', { method: 'POST', data: data })).then(function (j) {
        S.setUser(j.data);
        S.setMode('pro');
        App.resetStack();
        App.toast(j.message, 'success');
        App.go('/p/cadastro?novo=1', true);
      }).catch(function () {});
    });
  });

  /** Link de banner/aviso: rota do app quando existir; senão abre no navegador interno */
  App.openLink = function (target, trackUrl) {
    var host = (/^https?:\/\/([^/]+)/i.exec(String(target || '')) || [])[1];
    if (host && host !== (/^https?:\/\/([^/]+)/i.exec(App.env().url) || [])[1]) { App.openInApp(trackUrl || target); return; }
    var base = App.env().url.replace(/^https?:\/\/[^/]+\/?/, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    var path = String(target || '').replace(/^https?:\/\/[^/]+/, '').replace(new RegExp('^/?' + base + '/?'), '').replace(/^\/+/, '');
    var route = null, m;
    if (/^seja-(profissional|corretor)/.test(path)) route = '/seja-corretor';
    else if (/^pedido/.test(path)) route = '/c/pedir';
    else if (/^$/.test(path) && target) route = '/c/inicio';
    else if (/^(cliente|profissional|pagina|conta)/.test(path)) {
      var r = App.linkToRoute(path);
      if (r) route = r.path; else if ((m = /^pagina\/([\w-]+)/.exec(path))) route = '/pagina/' + m[1];
    }
    if (!route) { App.openInApp(trackUrl || App.webUrl(path)); return; }
    if (trackUrl) { try { fetch(trackUrl, { mode: 'no-cors', credentials: 'omit' }).catch(function () {}); } catch (x) {} }
    App.go(route);
  };

  /* ---------------- notificações ---------------- */
  var unread = 0;
  App.updateUnread = function (n) {
    if (typeof n === 'number') unread = n;
    $$('[data-unread]').forEach(function (d) { d.hidden = !unread || d.closest('[data-tab="/conta"]'); });
    var b = $('#tabbar [data-tab="/notificacoes"] [data-unread]'); if (b) b.hidden = !unread;
    var cb = $('#tabbar [data-tab="/conta"] [data-unread]'); if (cb && !$('#tabbar [data-tab="/notificacoes"]')) cb.hidden = !unread;
  };
  App.refreshUnread = function () {
    if (!S.token) return;
    App.api('/notifications', { silent: true }).then(function (j) { App.updateUnread(j.unread || 0); }).catch(function () {});
  };
  /** Converte o link da notificação (rota do site) em tela do app */
  App.linkToRoute = function (link) {
    link = String(link || '').replace(/^https?:\/\/[^/]+/, '').replace(/^\/+/, '');
    var m;
    if ((m = /^profissional\/pedidos\/(\d+)/.exec(link))) return { mode: 'pro', path: '/p/pedido/' + m[1] };
    if (/^profissional\/(pedidos|oportunidades)/.test(link)) return { mode: 'pro', path: '/p/pedidos' };
    if (/^profissional\/(carteira|moedas)/.test(link)) return { mode: 'pro', path: App.coinsOn() ? '/p/carteira' : '/p/pedidos' };
    if (/^profissional\/(contatos|desbloqueados)/.test(link)) return { mode: 'pro', path: '/p/contatos' };
    if ((m = /^profissional\/imoveis\/(\d+)\/interessados/.exec(link))) return { mode: 'pro', path: '/p/interessados?imovel=' + m[1] };
    if ((m = /^profissional\/imoveis\/(\d+)/.exec(link))) return { mode: 'pro', path: '/p/imovel/' + m[1] };
    if (/^profissional\/imoveis/.test(link)) return { mode: 'pro', path: '/p/imoveis' };
    if (/^profissional\/interessados/.test(link)) return { mode: 'pro', path: '/p/interessados' };
    if ((m = /^imoveis\/([\w-]+)/.exec(link))) return { path: '/imovel/' + m[1] };
    if (/^favoritos/.test(link)) return { path: '/favoritos' };
    if (/^profissional\/?$/.test(link)) return { mode: 'pro', path: '/p/inicio' };
    if (/^profissional\/(perfil|servicos|area|cadastro|documentos|creci)/.test(link)) return { mode: 'pro', path: '/p/cadastro' };
    if ((m = /^cliente\/pedidos\/(\d+)/.exec(link))) return { mode: 'client', path: '/c/pedido/' + m[1] };
    if (/^cliente/.test(link)) return { mode: 'client', path: '/c/pedidos' };
    if ((m = /^(conta\/)?suporte\/(\d+)/.exec(link))) return { path: '/suporte/' + m[2] };
    return null;
  };

  App.route('/notificacoes', function () {
    var view = App.screen({ title: 'Avisos', tab: '/notificacoes', html: App.loading(), actions: '<button class="icon-btn" id="nt-read" aria-label="Marcar todas como lidas">' + ic('check-check') + '</button>' });
    function load() {
      App.api('/notifications').then(function (j) {
        App.updateUnread(j.unread || 0);
        view.innerHTML = j.data.length ? '<div class="list">' + j.data.map(function (n) {
          return '<button class="list-item' + (n.read_at ? '' : ' unread') + '" data-link="' + esc(n.link || '') + '"><span class="li-ic">' + ic(n.icon || 'bell') + '</span><span class="li-tx"><b>' + esc(n.title) + '</b>' + (n.body ? '<small>' + esc(n.body) + '</small>' : '') + '<em>' + esc(App.ago(n.created_at)) + '</em></span></button>';
        }).join('') + '</div>' : App.empty('bell-off', 'Nenhum aviso por enquanto', 'Quando acontecer algo importante, aparece aqui.');
        App.paintIcons(view);
      }).catch(function (e) { view.innerHTML = App.errorBox(e, true); App.paintIcons(view); });
    }
    view.addEventListener('click', function (e) {
      if (e.target.closest('[data-retry]')) { view.innerHTML = App.loading(); load(); return; }
      var it = e.target.closest('[data-link]'); if (!it) return;
      var r = App.linkToRoute(it.dataset.link);
      if (!r) return;
      if (r.mode === 'pro' && !S.isPro()) return;
      if (r.mode && r.mode !== S.mode) S.setMode(r.mode);
      App.go(r.path);
    });
    $('#nt-read').addEventListener('click', function () {
      App.api('/notifications/read', { method: 'POST' }).then(function () { App.updateUnread(0); $$('.list-item.unread', view).forEach(function (x) { x.classList.remove('unread'); }); });
    });
    load();
  });

  /* ---------------- conta ---------------- */
  App.route('/conta', function () {
    if (!S.token) { guestAccount(); return; }
    var u = S.user || {};
    var isPro = S.isPro(), mode = S.mode === 'pro' && isPro ? 'pro' : 'client';
    var item = function (go, icon, label, sub, extra) {
      return '<button class="list-item" ' + go + '><span class="li-ic">' + ic(icon) + '</span><span class="li-tx"><b>' + label + '</b>' + (sub ? '<small>' + sub + '</small>' : '') + '</span>' + (extra || ic('chevron-right', 'muted')) + '</button>';
    };
    var view = App.screen({ title: 'Conta', tab: '/conta', html:
      '<div class="profile-head">' + App.avatar(u.name, u.avatar, 64) + '<div><b>' + esc(u.name) + '</b><small>' + esc(u.email || App.phoneFmt(u.phone)) + '</small></div></div>' +
      '<div class="mode-switch">' +
      '<button class="' + (mode === 'client' ? 'is-active' : '') + '" data-set-mode="client">' + ic('user-round') + ' Cliente</button>' +
      '<button class="' + (mode === 'pro' ? 'is-active' : '') + '" data-set-mode="pro">' + ic('hard-hat') + ' Corretor' + (isPro ? '' : ' <em class="pill pill-brand">ativar</em>') + '</button></div>' +
      (mode === 'pro' ? '<div class="section-title">Corretor</div><div class="list card-list">' +
        item('data-go="/p/cadastro"', 'id-card', 'Cadastro de corretor', 'CRECI, região de atuação e documentos') +
        item('data-go="/p/contatos"', 'contact-round', 'Meus leads', 'Contatos desbloqueados e andamento') +
        (App.propsOn() ? item('data-go="/p/interessados"', 'heart-handshake', 'Leads de imóveis', 'Interessados nos seus imóveis e nos da plataforma') : '') +
        (App.brokersPost() ? item('data-go="/p/imoveis"', 'building-2', 'Meus imóveis', 'Anúncios, fotos e interessados') : '') +
        (App.coinsOn() ? item('data-go="/p/carteira"', 'wallet', App.payOn() ? 'Carteira e recargas' : 'Saldo e extrato') : '') +
        item('data-go="/notificacoes"', 'bell', 'Avisos', '', '<i class="dot-inline" data-unread hidden></i>' + ic('chevron-right', 'muted')) + '</div>'
        : '<div class="section-title">Cliente</div><div class="list card-list">' +
        item('data-go="/c/pedidos"', 'clipboard-list', 'Meus pedidos') +
        item('data-go="/c/pedir"', 'house-plus', 'Novo pedido', 'Quero comprar um imóvel') +
        (App.simOn && App.simOn() ? item('data-go="/minhas-simulacoes"', 'calculator', 'Minhas simulações', 'Consórcio e financiamento') : '') +
        (App.propsOn() ? item('data-go="/favoritos"', 'heart', 'Imóveis favoritos') + item('data-go="/notificacoes"', 'bell', 'Avisos', '', '<i class="dot-inline" data-unread hidden></i>' + ic('chevron-right', 'muted')) : '') + '</div>') +
      '<div class="section-title">Minha conta</div><div class="list card-list">' +
      item('data-go="/conta/dados"', 'user-pen', 'Meus dados', 'Nome, e-mail, celular e foto') +
      item('data-go="/suporte"', 'life-buoy', 'Ajuda e suporte') +
      item('data-go="/pagina/termos-de-uso"', 'file-text', 'Termos de uso') +
      item('data-go="/pagina/politica-de-privacidade"', 'shield-check', 'Política de privacidade') +
      item('id="acc-logout"', 'log-out', 'Sair da conta', '', '') +
      '<button class="list-item acc-delete" id="acc-delete"><span class="li-ic">' + ic('user-x') + '</span><span class="li-tx"><b>Excluir minha conta</b><small>Remove sua conta e seus dados do app</small></span></button></div>' +
      '<p class="version" id="acc-version">Versão ' + esc(window.APP_CONFIG.version || '') + (App.env().key !== 'production' ? ' · ' + esc(App.env().label) : '') + '</p>' });
    $$('[data-set-mode]', view).forEach(function (b) {
      b.addEventListener('click', function () {
        var m = b.dataset.setMode; if (m === mode) return;
        if (m === 'pro' && !isPro) { App.go('/ativar-profissional'); return; }
        App.switchMode(m);
      });
    });
    $('#acc-logout').addEventListener('click', function () {
      App.confirm({ title: 'Sair da conta?', okText: 'Sair', danger: true }).then(function (ok) { if (ok) App.session.logout(); });
    });
    $('#acc-delete').addEventListener('click', function () {
      App.confirm({
        title: 'Excluir sua conta?',
        message: 'Tem certeza? Sua conta será excluída' + (isPro ? ', junto com seu cadastro de corretor, pedidos, leads e saldo' : ', junto com seus pedidos') + '. Essa ação não pode ser desfeita.',
        okText: 'Sim, excluir minha conta', cancelText: 'Cancelar', danger: true
      }).then(function (ok) {
        if (!ok) return;
        App.LS.set('account_deleted_until', Date.now() + App.DELETE_LOCK_MIN * 60000);
        App.session.logout(true);
        App.toast('Sua conta foi excluída.', 'success');
      });
    });
    bindVersionTaps(view);
  });

  /* Conta sem login: convite para entrar + links úteis */
  function guestAccount() {
    var item = function (go, icon, label, sub) {
      return '<button class="list-item" ' + go + '><span class="li-ic">' + ic(icon) + '</span><span class="li-tx"><b>' + label + '</b>' + (sub ? '<small>' + sub + '</small>' : '') + '</span>' + ic('chevron-right', 'muted') + '</button>';
    };
    var view = App.screen({ title: 'Conta', tab: '/conta', html:
      '<div class="hero-card guest">' + ic('circle-user-round', 'ic-xl') + '<h2>Entre ou crie sua conta</h2><p>Uma conta só para comprar seu imóvel e para trabalhar como corretor. É grátis.</p>' +
      '<button class="btn btn-primary btn-lg btn-block mt-3" data-go="/entrar">' + ic('log-in') + ' Entrar ou criar conta</button></div>' +
      '<div class="section-title">Explorar</div><div class="list card-list">' +
      item('data-go="/c/pedir"', 'house-plus', 'Quero comprar um imóvel', 'Conte o que procura; até ' + App.maxBrokers() + ' corretores falam com você') +
      (App.propsOn() ? item('data-go="/imoveis"', 'search', 'Ver imóveis à venda e para alugar') + item('data-go="/perto-de-mim"', 'locate-fixed', 'Imóveis perto de mim') : '') +
      (App.simOn && App.simOn() ? item('data-go="/simulador"', 'calculator', 'Simular financiamento ou consórcio') : '') +
      item('data-go="/seja-corretor"', 'hard-hat', 'Sou corretor', 'Receba compradores da sua região') + '</div>' +
      '<div class="section-title">Ajuda</div><div class="list card-list">' +
      item('data-go="/suporte"', 'life-buoy', 'Ajuda e suporte') +
      item('data-go="/pagina/termos-de-uso"', 'file-text', 'Termos de uso') +
      item('data-go="/pagina/politica-de-privacidade"', 'shield-check', 'Política de privacidade') + '</div>' +
      '<p class="version" id="acc-version">Versão ' + esc(window.APP_CONFIG.version || '') + (App.env().key !== 'production' ? ' · ' + esc(App.env().label) : '') + '</p>' });
    bindVersionTaps(view);
  }

  function bindVersionTaps(view) {
    // 5 toques na versão: trocar servidor (somente quando o app está em stage)
    var taps = 0, tt;
    $('#acc-version', view).addEventListener('click', function () {
      if (window.APP_CONFIG.env !== 'stage') return;
      taps++; clearTimeout(tt); tt = setTimeout(function () { taps = 0; }, 1500);
      if (taps < 5) return;
      taps = 0;
      var envs = window.APP_CONFIG.environments;
      var s = App.sheet({ title: 'Servidor (teste)', html: Object.keys(envs).map(function (k) {
        return '<button class="list-item" data-env="' + k + '"><span class="li-tx"><b>' + esc(envs[k].label) + '</b><small>' + esc(envs[k].url) + '</small></span>' + (App.env().key === k ? ic('check') : '') + '</button>';
      }).join('') });
      $$('[data-env]', s.el).forEach(function (b) { b.addEventListener('click', function () { App.LS.set('env_override', b.dataset.env); s.close(); App.session.logout(true); }); });
    });
  }

  App.route('/conta/dados', function () {
    var u = S.user || {};
    var view = App.screen({ title: 'Meus dados', back: true, noTabs: true, html:
      '<div class="center mb-4"><label class="avatar-edit">' + App.avatar(u.name, u.avatar, 92) + '<span class="ae-btn">' + ic('camera') + '</span><input type="file" accept="image/*" id="md-avatar" hidden></label></div>' +
      '<form id="md-form" class="card">' +
      '<div class="field"><label>Nome completo</label><input class="input" name="name" value="' + esc(u.name) + '" required></div>' +
      '<div class="field"><label>E-mail</label><input class="input" name="email" type="email" value="' + esc(u.email || '') + '"></div>' +
      '<div class="field"><label>Celular</label><input class="input" name="phone" inputmode="tel" value="' + esc(App.phoneFmt(u.phone)) + '"></div>' +
      '<div class="field"><label>CPF ou CNPJ <small class="muted">(opcional)</small></label><input class="input" name="cpf_cnpj" inputmode="numeric" value="' + esc(u.cpf_cnpj || '') + '"></div>' +
      '<button class="btn btn-primary btn-block" type="submit">' + ic('save') + ' Salvar</button></form>' +
      '<div class="list card-list mt-3"><button class="list-item" id="md-pass"><span class="li-ic">' + ic('key-round') + '</span><span class="li-tx"><b>' + (u.has_password ? 'Alterar senha' : 'Criar senha') + '</b><small>' + (u.has_password ? 'Você entra com código ou com senha.' : 'Opcional: para entrar também com e-mail/celular e senha.') + '</small></span>' + ic('chevron-right', 'muted') + '</button></div>' });
    $('#md-pass', view).addEventListener('click', function () {
      var has = !!(S.user && S.user.has_password);
      var s = App.sheet({ title: has ? 'Alterar senha' : 'Criar senha', html:
        '<form id="pw-f">' + (has ? '<div class="field"><label>Senha atual</label><input class="input" type="password" name="current_password" autocomplete="current-password" required></div>' : '') +
        '<div class="field"><label>Nova senha</label><input class="input" type="password" name="password" autocomplete="new-password" minlength="8" required><small class="hint">Mínimo de 8 caracteres.</small></div>' +
        '<div class="field"><label>Repita a nova senha</label><input class="input" type="password" name="password_confirmation" autocomplete="new-password" minlength="8" required></div>' +
        '<button class="btn btn-primary btn-lg btn-block" type="submit">' + ic('save') + ' Salvar senha</button></form>' });
      var pf = $('#pw-f', s.el);
      pf.addEventListener('submit', function (e) {
        e.preventDefault();
        if (pf.password.value.length < 8) { App.toast('A senha precisa ter ao menos 8 caracteres.', 'error'); return; }
        if (pf.password.value !== pf.password_confirmation.value) { App.toast('As duas senhas não são iguais.', 'error'); return; }
        var data = { password: pf.password.value, password_confirmation: pf.password_confirmation.value };
        if (has) data.current_password = pf.current_password.value;
        App.busy($('button[type=submit]', pf), App.api('/me/password', { method: 'PUT', data: data })).then(function (j) {
          s.close(); App.toast(j.message, 'success');
          App.session.refreshUser().then(function () { if (App.current && App.current.path === '/conta/dados') App.render(); });
        }).catch(function () {});
      });
    });
    var f = $('#md-form', view);
    f.phone.addEventListener('input', function () { f.phone.value = App.phoneFmt(App.digits(f.phone.value).slice(0, 11)); });
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      App.busy($('button[type=submit]', f), App.api('/me', { method: 'PUT', data: { name: f.name.value, email: f.email.value, phone: App.digits(f.phone.value), cpf_cnpj: App.digits(f.cpf_cnpj.value) } }))
        .then(function (j) { S.setUser(j.data); App.toast(j.message, 'success'); App.back(); }).catch(function () {});
    });
    $('#md-avatar', view).addEventListener('change', function () {
      var file = this.files[0]; if (!file) return;
      var fd = new FormData(); fd.append('avatar', file);
      App.toast('Enviando foto...');
      App.api('/me/avatar', { method: 'POST', data: fd }).then(function (j) {
        u.avatar = j.avatar; S.setUser(u);
        $('.avatar-edit .avatar', view).outerHTML = App.avatar(u.name, u.avatar, 92);
        App.toast('Foto atualizada.', 'success');
      }).catch(function () {});
    });
  });

  /* ---------------- suporte ---------------- */
  App.route('/suporte', function () {
    var view = App.screen({ title: 'Ajuda e suporte', back: true, noTabs: true, html: App.loading() });
    App.api('/support').then(function (j) {
      view.innerHTML = '<button class="btn btn-primary btn-block mb-4" id="sp-new">' + ic('message-square-plus') + ' Abrir um chamado</button>' +
        (j.data.length ? '<div class="list card-list">' + j.data.map(function (t) {
          return '<button class="list-item" data-go="/suporte/' + t.id + '"><span class="li-ic">' + ic('message-circle') + '</span><span class="li-tx"><b>' + esc(t.subject) + '</b><small>' + esc(App.ago(t.updated_at || t.created_at)) + '</small></span><span class="pill ' + (t.status === 'closed' ? '' : 'pill-brand') + '">' + esc(t.status === 'closed' ? 'Encerrado' : t.status === 'answered' ? 'Respondido' : 'Aberto') + '</span></button>';
        }).join('') + '</div>' : App.empty('life-buoy', 'Nenhum chamado', 'Tem alguma dúvida? Abra um chamado e a equipe responde por aqui.'));
      App.paintIcons(view);
      $('#sp-new', view).addEventListener('click', newTicket);
    }).catch(function (e) { view.innerHTML = App.errorBox(e); App.paintIcons(view); });
    function newTicket() {
      var s = App.sheet({ title: 'Abrir chamado', html:
        '<form id="tk"><div class="field"><label>Assunto</label><input class="input" name="subject" required maxlength="140"></div>' +
        '<div class="field"><label>Sobre</label><select class="input" name="category"><option value="conta">Minha conta</option><option value="pedido">Pedido</option><option value="pagamento">Pagamento</option><option value="tecnico">Problema no app</option><option value="outro">Outro</option></select></div>' +
        '<div class="field"><label>Mensagem</label><textarea class="input" name="message" rows="4" required></textarea></div>' +
        '<button class="btn btn-primary btn-block" type="submit">Enviar</button></form>' });
      var f = $('#tk', s.el);
      f.addEventListener('submit', function (e) {
        e.preventDefault();
        App.busy($('button', f), App.api('/support', { method: 'POST', data: { subject: f.subject.value, category: f.category.value, message: f.message.value } }))
          .then(function (j) { s.close(); App.toast('Chamado aberto!', 'success'); App.go('/suporte/' + j.data.id); }).catch(function () {});
      });
    }
  });

  App.route('/suporte/:id', function (p) {
    var view = App.screen({ title: 'Chamado', back: true, noTabs: true, html: App.loading() });
    function load() {
      App.api('/support/' + p.id).then(function (j) {
        var t = j.data;
        view.innerHTML = '<div class="card mb-3"><b>' + esc(t.subject) + '</b><small class="muted d-block">Aberto ' + esc(App.ago(t.created_at)) + '</small></div><div class="chat">' +
          (t.messages || []).map(function (m) {
            var mine = m.sender === 'user';
            return '<div class="msg ' + (mine ? 'mine' : 'theirs') + '"><p>' + esc(m.body) + '</p><small>' + esc(mine ? 'Você' : 'Suporte') + ' · ' + esc(App.date(m.created_at, true)) + '</small></div>';
          }).join('') + '</div>' +
          (t.status === 'closed' ? '<p class="hint center">Chamado encerrado.</p>' :
          '<form class="reply" id="rp"><textarea class="input" name="body" rows="2" placeholder="Escreva uma resposta..." required></textarea><button class="btn btn-primary" type="submit">' + ic('send') + '</button></form>');
        App.paintIcons(view);
        var f = $('#rp', view);
        if (f) f.addEventListener('submit', function (e) {
          e.preventDefault();
          App.busy($('button', f), App.api('/support/' + p.id + '/messages', { method: 'POST', data: { body: f.body.value } })).then(load).catch(function () {});
        });
      }).catch(function (e) { view.innerHTML = App.errorBox(e); App.paintIcons(view); });
    }
    load();
  });

  /* ---------------- páginas institucionais ---------------- */
  App.route('/pagina/:slug', function (p) {
    var view = App.screen({ title: '', back: true, noTabs: true, html: App.loading() });
    App.api('/pages/' + p.slug).then(function (j) {
      $('#topbar .tb-title b').textContent = j.data.title;
      view.innerHTML = '<article class="prose">' + j.data.content + '</article>';
      $$('a[href]', view).forEach(function (a) { a.addEventListener('click', function (e) { e.preventDefault(); App.openExternal(a.href); }); });
    }).catch(function (e) { view.innerHTML = App.errorBox(e); App.paintIcons(view); });
  });

  /* ---------------- sessão ---------------- */
  App.session = {
    start: function (j) {
      S.setToken(j.token);
      S.setUser(j.user);
      if (!(j.user.roles || []).length || (j.user.roles || []).indexOf('pro') < 0) S.setMode('client');
      else if (!App.LS.get('mode_chosen', false)) S.setMode(j.user.type === 'pro' ? 'pro' : 'client');
      App.LS.set('mode_chosen', true);
      App.resetStack();
      App.refreshUnread();
      // localização: a do app vale para a conta (o servidor só preenche se a conta não tiver); sem local, usa a da conta
      if (!App.LS.get('loc', null) && j.user.location && (j.user.location.lat || j.user.location.city)) App.LS.set('loc', j.user.location);
      // simulações feitas antes de entrar: o servidor liga pelo sim_claim; o que sobrar, liga agora
      var claims = App.LS.get('sim_claims', []) || [];
      if (j.simulations_linked) App.toast('Sua simulação foi salva na sua conta.', 'success');
      else if (claims.length) App.api('/simulator/claim', { method: 'POST', silent: true, data: { tokens: claims } }).then(function (r) { if (r.linked) App.toast('Sua simulação foi salva na sua conta.', 'success'); }).catch(function () {});
      App.LS.set('sim_claims', null); App.LS.set('sim_prefill', null);
      if (App.LS.get('pending_interest', null)) {
        App.LS.set('pending_interest', null);
        if (j.interest_error) App.toast(j.interest_error, 'error');
        else if (j.interest) App.toast(j.interest.already ? 'Você já tinha registrado interesse neste imóvel.' : 'Interesse registrado! Em breve o corretor irá entrar em contato com você.', 'success');
      }
      var next = App.LS.get('after_login', null);
      App.LS.set('after_login', null);
      // pedido montado antes do login: envia agora
      if (next === 'send-request' && App.sendPendingRequest) { S.setMode('client'); App.sendPendingRequest(); return Promise.resolve(); }
      if (next && /^\/c\//.test(next)) S.setMode('client');
      App.go(next && next.indexOf('/entrar') !== 0 ? next : App.home(), true);
      return Promise.resolve();
    },
    logout: function (silent) {
      var done = function () {
        S.setToken(null); S.setUser(null); App.LS.set('mode_chosen', null); App.LS.set('after_login', null);
        S.setMode('client');
        App.resetStack(); App.go('/c/inicio', true);
        if (!silent) App.toast('Você saiu da conta.');
      };
      if (S.token) App.api('/auth/logout', { method: 'POST', silent: true, noAuthRedirect: true }).then(done, done); else done();
    },
    expired: function () {
      if (!S.token) return;
      var here = App.current ? App.current.path : null;
      S.setToken(null); S.setUser(null);
      App.resetStack(); App.requireLogin(here);
      App.toast('Sua sessão expirou. Entre de novo.', 'error');
    },
    refreshUser: function () {
      if (!S.token) return Promise.resolve(null);
      return App.api('/me', { silent: true }).then(function (j) { S.setUser(j.data); if (S.mode === 'pro' && !S.isPro()) S.setMode('client'); return j.data; });
    }
  };

  /* ---------------- inicialização ---------------- */
  /** Lê /config (nome, cor, métodos de login, pagamentos ligados). Se a opção de pagamentos mudou, redesenha a tela. */
  App.loadConfig = function () {
    var before = App.payOn() + '|' + App.coinsOn() + '|' + App.propsOn() + '|' + App.brokersPost();
    return App.api('/config', { silent: true }).then(function (j) {
      S.config = j.data; App.LS.set('config', j.data);
      if (j.data.primary_color) document.documentElement.style.setProperty('--brand', j.data.primary_color);
      if (App.current && before !== App.payOn() + '|' + App.coinsOn() + '|' + App.propsOn() + '|' + App.brokersPost()) {
        if ((!App.coinsOn() && /^\/p\/carteira/.test(App.current.path)) || (!App.payOn() && /^\/p\/pagamento/.test(App.current.path))) { App.resetStack(); App.go('/p/pedidos', true); }
        else App.render();
      }
    }).catch(function () {});
  };

  function boot() {
    // configuração pública (nome, cor, métodos de login, limites)
    var cfgReq = App.loadConfig();
    if (S.config && S.config.primary_color) document.documentElement.style.setProperty('--brand', S.config.primary_color);
    var started = false;
    var start = function () {
      if (started) return; started = true;
      $('#splash') && $('#splash').classList.add('out');
      setTimeout(function () { var sp = $('#splash'); if (sp) sp.remove(); }, 400);
      App.render();
    };
    // primeira abertura: espera a configuração (logo, métodos de login) por até 4 s
    var ready = S.config ? Promise.resolve() : Promise.race([cfgReq, new Promise(function (r) { setTimeout(r, 4000); })]);
    ready.then(function () {
      if (S.token) App.session.refreshUser().then(start, start); else start();
    });
    App.refreshUnread();
    setInterval(App.refreshUnread, 90000);
  }

  function onBack(e) {
    if (e && e.preventDefault) e.preventDefault();
    if (App.closeTopSheet()) return;
    if (App.canBack()) { history.back(); return; }
    if (navigator.app && navigator.app.exitApp) navigator.app.exitApp();
  }

  if (window.cordova) {
    document.addEventListener('deviceready', function () {
      document.addEventListener('backbutton', onBack, false);
      document.addEventListener('resume', function () { App.refreshUnread(); App.loadConfig(); }, false);
      boot();
    }, false);
  } else {
    document.addEventListener('DOMContentLoaded', boot);
  }
})();
