/* Núcleo do app: utilidades, armazenamento, API, interface (toast, folhas, confirmação) e rotas */
(function () {
  'use strict';
  var App = window.App = window.App || {};
  var CFG = window.APP_CONFIG || {};

  /* ---------------- utilidades ---------------- */
  App.$ = function (s, r) { return (r || document).querySelector(s); };
  App.$$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  App.esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  App.icon = function (name, cls) { return '<i data-lucide="' + App.esc(name || 'circle') + '" class="ic ' + (cls || '') + '"></i>'; };
  App.paintIcons = function (root) {
    if (window.lucide && lucide.createIcons) {
      try { lucide.createIcons({ attrs: { 'stroke-width': 2 }, root: root || document }); } catch (e) { lucide.createIcons(); }
    }
  };
  App.digits = function (s) { return String(s || '').replace(/\D+/g, ''); };
  App.money = function (v) { return 'R$ ' + Number(v || 0).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.'); };
  App.phoneFmt = function (s) {
    var d = App.digits(s);
    if (d.length === 11) return '(' + d.slice(0, 2) + ') ' + d.slice(2, 7) + '-' + d.slice(7);
    if (d.length === 10) return '(' + d.slice(0, 2) + ') ' + d.slice(2, 6) + '-' + d.slice(6);
    return s || '';
  };
  App.cepFmt = function (s) { var d = App.digits(s).slice(0, 8); return d.length > 5 ? d.slice(0, 5) + '-' + d.slice(5) : d; };
  App.parseDate = function (s) {
    if (!s) return null;
    // só a data (AAAA-MM-DD): lê no fuso do aparelho, senão o JS usa UTC e mostra o dia anterior
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s));
    if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
    var d = new Date(String(s).replace(' ', 'T')); return isNaN(d) ? null : d;
  };
  App.date = function (s, withTime) {
    var d = App.parseDate(s); if (!d) return '';
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return p(d.getDate()) + '/' + p(d.getMonth() + 1) + (withTime ? ' ' + p(d.getHours()) + ':' + p(d.getMinutes()) : '/' + d.getFullYear());
  };
  App.ago = function (s) {
    var d = App.parseDate(s); if (!d) return '';
    var m = Math.round((Date.now() - d.getTime()) / 60000);
    if (m < 1) return 'agora';
    if (m < 60) return 'há ' + m + ' min';
    var h = Math.round(m / 60); if (h < 24) return 'há ' + h + ' h';
    var dd = Math.round(h / 24); if (dd < 30) return 'há ' + dd + (dd === 1 ? ' dia' : ' dias');
    return App.date(s);
  };
  App.firstName = function (n) { return String(n || '').trim().split(/\s+/)[0] || ''; };
  App.initials = function (n) { var p = String(n || '?').trim().split(/\s+/); return ((p[0] || '?').charAt(0) + (p.length > 1 ? p[p.length - 1].charAt(0) : '')).toUpperCase(); };
  App.avatar = function (name, url, size) {
    size = size || 44;
    var h = 0; String(name || '').split('').forEach(function (c) { h = (h * 31 + c.charCodeAt(0)) % 360; });
    return url ? '<img class="avatar" src="' + App.esc(url) + '" alt="" style="width:' + size + 'px;height:' + size + 'px">'
      : '<span class="avatar" style="width:' + size + 'px;height:' + size + 'px;font-size:' + Math.round(size * 0.38) + 'px;background:hsl(' + h + ',70%,90%);color:hsl(' + h + ',45%,30%)">' + App.esc(App.initials(name)) + '</span>';
  };
  App.stars = function (v) {
    var out = ''; for (var i = 1; i <= 5; i++) out += App.icon('star', i <= Math.round(v || 0) ? 'star on' : 'star');
    return '<span class="stars">' + out + '</span>';
  };
  App.plural = function (n, one, many) { return n + ' ' + (n === 1 ? one : many); };
  App.debounce = function (fn, ms) { var t; return function () { var a = arguments, s = this; clearTimeout(t); t = setTimeout(function () { fn.apply(s, a); }, ms); }; };
  /** Compra de moedas liberada no app? (Admin > Pagamentos e moedas > Pagamentos no app; config: payments_enabled) */
  /** Logo: o do servidor (Admin > Textos e aparência); sem conexão ou antes de carregar, o que vem dentro do app */
  App.LOCAL_LOGO = 'assets/images/logo.png';
  App.logoImg = function (cls, alt) {
    var c = App.store && App.store.config, src = (c && c.logo) || App.LOCAL_LOGO;
    return '<img class="' + cls + '" src="' + App.esc(src) + '" alt="' + App.esc(alt || (c && c.name) || window.APP_CONFIG.appName) + '" onerror="if(this.src.indexOf(\'' + App.LOCAL_LOGO + '\')<0){this.src=\'' + App.LOCAL_LOGO + '\'}">';
  };
  App.payOn = function () { var c = App.store && App.store.config; return !c || c.payments_enabled !== false; };
  /** Moedas existem no app (saldo, custo, débito)? Com a compra desligada pode continuar usando o saldo comprado no site. */
  App.coinsOn = function () { var c = App.store && App.store.config; if (!c) return true; return c.coins_enabled === undefined ? c.payments_enabled !== false : c.coins_enabled !== false; };
  App.coin = function (n) { var name = (App.store.config && App.store.config.coin_name) || 'moedas'; return n === undefined ? name : n + ' ' + (n === 1 ? name.replace(/s$/, '') : name); };

  /* ---------------- armazenamento ---------------- */
  var LS = {
    get: function (k, d) { try { var v = localStorage.getItem('ghl_' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: function (k, v) { try { if (v === null || v === undefined) localStorage.removeItem('ghl_' + k); else localStorage.setItem('ghl_' + k, JSON.stringify(v)); } catch (e) {} }
  };
  App.LS = LS;
  App.store = {
    token: LS.get('token', null),
    user: LS.get('user', null),
    mode: LS.get('mode', 'client'),
    config: LS.get('config', null),
    setToken: function (t) { this.token = t; LS.set('token', t); },
    setUser: function (u) { this.user = u; LS.set('user', u); },
    setMode: function (m) { this.mode = m; LS.set('mode', m); },
    isPro: function () { return !!(this.user && (this.user.roles || []).indexOf('pro') > -1); }
  };

  /* ---------------- servidor (stage / produção) ---------------- */
  App.env = function () {
    var override = CFG.env === 'stage' ? LS.get('env_override', null) : null;
    var key = override && CFG.environments[override] ? override : CFG.env;
    var e = CFG.environments[key] || {};
    return { key: key, label: e.label || key, url: String(e.url || '').replace(/\/+$/, '') };
  };
  App.webUrl = function (path) { return App.env().url + '/' + String(path || '').replace(/^\/+/, ''); };

  /* ---------------- conta excluída neste aparelho ----------------
     "Excluir minha conta" (tela Conta) grava aqui até quando o acesso fica bloqueado (30 min).
     Enquanto isso, entrar/cadastrar pelo app é recusado sem chamar o servidor. */
  App.DELETE_LOCK_MIN = 30;
  App.deleteLockLeft = function () {
    var until = +App.LS.get('account_deleted_until', 0) || 0, left = until - Date.now();
    if (until && left <= 0) App.LS.set('account_deleted_until', null);
    return left > 0 ? left : 0;
  };
  App.deleteLockMessage = function () {
    var min = Math.max(1, Math.ceil(App.deleteLockLeft() / 60000));
    return 'Esta conta foi excluída neste aparelho. O acesso fica indisponível por mais ' + min + (min === 1 ? ' minuto.' : ' minutos.');
  };

  /* ---------------- API ---------------- */
  App.api = function (path, opts) {
    opts = opts || {};
    if (/^\/auth\/(otp\/request|otp\/verify|login|register)/.test(path) && App.deleteLockLeft()) {
      var lockErr = new Error(App.deleteLockMessage());
      lockErr.status = 423; lockErr.locked = true;
      if (!opts.silent) App.toast(lockErr.message, 'error');
      return Promise.reject(lockErr);
    }
    var method = (opts.method || 'GET').toUpperCase();
    var url = App.env().url + '/api/v1' + path;
    var headers = { Accept: 'application/json', 'X-Client': 'app' };
    var body;
    if (App.store.token) headers.Authorization = 'Bearer ' + App.store.token;
    if (opts.data instanceof FormData) body = opts.data;
    else if (opts.data !== undefined && method !== 'GET') { headers['Content-Type'] = 'application/json'; body = JSON.stringify(opts.data); }
    if (method === 'GET' && opts.data) {
      var q = Object.keys(opts.data).filter(function (k) { return opts.data[k] !== '' && opts.data[k] !== null && opts.data[k] !== undefined; })
        .map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(opts.data[k]); }).join('&');
      if (q) url += (url.indexOf('?') > -1 ? '&' : '?') + q;
    }
    var ctrl = window.AbortController ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, opts.timeout || 25000) : null;
    return fetch(url, { method: method, headers: headers, body: body, credentials: 'omit', signal: ctrl ? ctrl.signal : undefined })
      .then(function (res) {
        clearTimeout(timer);
        return res.json().catch(function () { return { ok: res.ok, message: res.ok ? null : 'Resposta inválida do servidor (HTTP ' + res.status + ').' }; })
          .then(function (json) {
            if (!res.ok || json.ok === false) {
              var err = new Error(json.message || ('Erro ' + res.status));
              err.status = res.status; err.data = json;
              if (res.status === 401 && App.store.token && !opts.noAuthRedirect) { App.session.expired(); }
              throw err;
            }
            return json;
          });
      }, function (e) {
        clearTimeout(timer);
        var err = new Error(navigator.onLine === false ? 'Você está sem internet.' : 'Não foi possível falar com o servidor. Tente de novo.');
        err.status = 0; err.network = true;
        throw err;
      })
      .catch(function (err) {
        if (!opts.silent && err.status !== 401) App.toast(err.message, 'error');
        throw err;
      });
  };

  /* ---------------- interface ---------------- */
  App.toast = function (msg, type) {
    if (!msg) return;
    var box = App.$('#toasts');
    var t = document.createElement('div');
    t.className = 'toast toast-' + (type || 'info');
    t.innerHTML = App.icon(type === 'error' ? 'circle-alert' : type === 'success' ? 'circle-check' : 'info') + '<span>' + App.esc(msg) + '</span>';
    box.appendChild(t); App.paintIcons(t);
    setTimeout(function () { t.classList.add('out'); setTimeout(function () { t.remove(); }, 300); }, type === 'error' ? 4200 : 2800);
  };

  var sheets = [];
  /** Folha que sobe de baixo. opts: {title, html, onMount(el), full} -> {el, close} */
  App.sheet = function (opts) {
    var wrap = document.createElement('div');
    wrap.className = 'sheet-wrap';
    wrap.innerHTML = '<div class="sheet-bg"></div><div class="sheet' + (opts.full ? ' sheet-full' : '') + '" role="dialog"><div class="sheet-grip"></div>' +
      (opts.title ? '<div class="sheet-head"><b>' + App.esc(opts.title) + '</b><button class="icon-btn" data-close aria-label="Fechar">' + App.icon('x') + '</button></div>' : '') +
      '<div class="sheet-body">' + (opts.html || '') + '</div></div>';
    document.body.appendChild(wrap);
    var api = {
      el: App.$('.sheet-body', wrap),
      close: function (val) {
        if (api.closed) return; api.closed = true;
        wrap.classList.remove('in');
        sheets.splice(sheets.indexOf(api), 1);
        setTimeout(function () { wrap.remove(); }, 260);
        if (opts.onClose) opts.onClose(val);
      }
    };
    sheets.push(api);
    wrap.addEventListener('click', function (e) { if (e.target.classList.contains('sheet-bg') || e.target.closest('[data-close]')) api.close(); });
    App.paintIcons(wrap);
    requestAnimationFrame(function () { wrap.classList.add('in'); });
    setTimeout(function () { wrap.classList.add('in'); }, 30);
    if (opts.onMount) opts.onMount(api.el, api);
    return api;
  };
  /* Telas sobrepostas (visualizador de fotos, chat do simulador): o "voltar" do Android fecha primeiro */
  var overlays = [];
  App.pushOverlay = function (close) { overlays.push(close); return function () { var k = overlays.indexOf(close); if (k > -1) overlays.splice(k, 1); }; };
  App.closeOverlays = function () { while (overlays.length) overlays.pop()(); };
  App.closeTopSheet = function () {
    if (sheets.length) { sheets[sheets.length - 1].close(); return true; }
    if (overlays.length) { overlays.pop()(); return true; }
    return false;
  };

  App.confirm = function (o) {
    return new Promise(function (resolve) {
      var s = App.sheet({
        title: o.title || 'Tem certeza?',
        html: (o.message ? '<p class="muted">' + App.esc(o.message) + '</p>' : '') +
          '<div class="stack mt-4"><button class="btn ' + (o.danger ? 'btn-danger' : 'btn-primary') + ' btn-block" data-ok>' + App.esc(o.okText || 'Confirmar') + '</button>' +
          '<button class="btn btn-ghost btn-block" data-close>' + App.esc(o.cancelText || 'Cancelar') + '</button></div>',
        onClose: function (v) { resolve(!!v); }
      });
      App.$('[data-ok]', s.el).addEventListener('click', function () { s.close(true); });
    });
  };

  /** Botão com carregamento enquanto a promessa roda */
  App.busy = function (btn, promise) {
    if (!btn) return promise;
    btn.classList.add('is-loading'); btn.disabled = true;
    var done = function () { btn.classList.remove('is-loading'); btn.disabled = false; };
    return promise.then(function (v) { done(); return v; }, function (e) { done(); throw e; });
  };

  App.loading = function () { return '<div class="loading"><span class="spinner"></span></div>'; };
  App.empty = function (icon, title, text, action) {
    return '<div class="empty">' + App.icon(icon || 'inbox') + '<b>' + App.esc(title) + '</b>' + (text ? '<p>' + App.esc(text) + '</p>' : '') + (action || '') + '</div>';
  };
  App.errorBox = function (err, retry) {
    return '<div class="empty">' + App.icon(err && err.network ? 'wifi-off' : 'triangle-alert') + '<b>' + App.esc(err && err.message || 'Algo deu errado.') + '</b>' +
      (retry ? '<button class="btn btn-outline mt-3" data-retry>' + App.icon('rotate-cw') + ' Tentar de novo</button>' : '') + '</div>';
  };

  /** Troca o <main id="view"> por um novo a cada tela. Assim os cliques que uma tela
   *  registrou no container não ficam valendo nas telas seguintes (ex.: o clique de banner
   *  do Painel abria o link do aviso como site: https://localhost/profissional/...). */
  App.freshView = function () {
    var old = document.getElementById('view');
    var fresh = old.cloneNode(false);
    old.parentNode.replaceChild(fresh, old);
    return fresh;
  };

  /** Abre link fora do app (WhatsApp, telefone, sites) */
  App.openExternal = function (url) {
    if (!url) return;
    if (window.cordova && cordova.InAppBrowser && /^https?:/i.test(url)) { cordova.InAppBrowser.open(url, '_system'); return; }
    if (/^(tel|mailto|sms|geo):/i.test(url)) { window.location.href = url; return; }
    window.open(url, '_system');
  };
  App.openInApp = function (url) {
    if (window.cordova && cordova.InAppBrowser) { cordova.InAppBrowser.open(url, '_blank', 'location=yes,zoom=no,closebuttoncaption=Fechar,toolbarcolor=#18181B,closebuttoncolor=#FFFFFF'); return; }
    window.open(url, '_blank');
  };
  App.copy = function (text, msg) {
    var ok = function () { App.toast(msg || 'Copiado!', 'success'); };
    if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(text).then(ok, fallback); } else fallback();
    function fallback() { var t = document.createElement('textarea'); t.value = text; document.body.appendChild(t); t.select(); try { document.execCommand('copy'); ok(); } catch (e) {} t.remove(); }
  };

  /* ---------------- rotas ---------------- */
  var routes = [];
  App.route = function (pattern, handler) {
    var keys = [];
    var re = new RegExp('^' + pattern.replace(/:(\w+)/g, function (_, k) { keys.push(k); return '([^/]+)'; }) + '$');
    routes.push({ re: re, keys: keys, handler: handler, pattern: pattern });
  };
  App.go = function (path, replace) {
    if (replace) location.replace('#' + path); else location.hash = '#' + path;
  };
  /* pilha de navegação: sabe se dá para voltar dentro do app */
  var stack = [];
  App.canBack = function () { return stack.length > 1; };
  App.back = function (fallback) {
    if (stack.length > 1) history.back(); else { stack = []; App.go(fallback || App.home(), true); }
  };
  App.resetStack = function () { stack = []; };
  App.reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  App.current = null;
  /* Telas abertas sem conta (igual ao site): navegar, ver categorias e montar o pedido.
     As demais pedem login e voltam para onde a pessoa estava. */
  App.PUBLIC = ['/c/inicio', '/c/pedir', '/imoveis', '/imovel/:ref', '/favoritos', '/match', '/perto-de-mim', '/simulador', '/seja-corretor', '/seja-profissional', '/pagina/:slug', '/conta', '/entrar', '/entrar/codigo', '/entrar/cadastro', '/entrar/senha'];
  /** Leva para o login e guarda o destino (rota do app). */
  App.requireLogin = function (next, replace) {
    App.LS.set('after_login', next || null);
    App.go('/entrar', replace !== false);
  };
  App.render = function () {
    var path = decodeURIComponent((location.hash || '').replace(/^#/, '')) || '';
    if (!path) { App.go(App.home(), true); return; }
    for (var i = 0; i < routes.length; i++) {
      var m = routes[i].re.exec(path.split('?')[0]);
      if (!m) continue;
      if (!App.store.token && App.PUBLIC.indexOf(routes[i].pattern) < 0) { App.requireLogin(path); return; }
      var params = {};
      routes[i].keys.forEach(function (k, j) { params[k] = m[j + 1]; });
      var q = {}; (path.split('?')[1] || '').split('&').forEach(function (kv) { if (kv) { var p = kv.split('='); q[p[0]] = decodeURIComponent(p[1] || ''); } });
      if (stack.length > 1 && stack[stack.length - 2] === path) { stack.pop(); App.navAnim = 'back'; }
      else if (stack[stack.length - 1] !== path) { App.navAnim = stack.length ? 'fwd' : 'fade'; stack.push(path); }
      else App.navAnim = 'none';
      App.current = { path: path, params: params, query: q, pattern: routes[i].pattern };
      while (sheets.length) sheets[sheets.length - 1].close();
      App.closeOverlays();
      routes[i].handler(params, q);
      return;
    }
    App.go(App.home(), true);
  };
  window.addEventListener('hashchange', function () { App.render(); });

  /* ---------------- puxar para atualizar (telas de Início) ----------------
     No topo da tela, arrastar para baixo e soltar recarrega os dados.
     Para ligar em outra tela, acrescente o padrão da rota em App.PULL_REFRESH. */
  App.PULL_REFRESH = ['/c/inicio', '/p/inicio', '/favoritos', '/p/imoveis'];
  (function () {
    var pending = 0, rawApi = App.api;
    // conta as chamadas em andamento, para o indicador sumir só quando a tela terminar de carregar
    App.api = function () {
      pending++;
      var done = function () { pending = Math.max(0, pending - 1); };
      return rawApi.apply(this, arguments).then(function (v) { done(); return v; }, function (e) { done(); throw e; });
    };
    var TRIGGER = 72, MAX = 110, el, startY = null, startX = 0, dist = 0, pulling = false, busy = false;
    function ui() {
      if (el) return el;
      el = document.createElement('div');
      el.className = 'ptr'; el.setAttribute('aria-hidden', 'true');
      el.innerHTML = '<span class="ptr-ball">' + App.icon('arrow-down') + '</span>';
      document.body.appendChild(el); App.paintIcons(el);
      return el;
    }
    function enabled() {
      return !busy && App.current && App.PULL_REFRESH.indexOf(App.current.pattern) > -1 && !sheets.length && !document.querySelector('#splash');
    }
    function set(d, anim) {
      var p = ui(); p.classList.toggle('ptr-anim', !!anim);
      p.style.transform = 'translate(-50%,' + (d - 56) + 'px)';
      p.style.opacity = Math.min(1, d / 40);
      p.classList.toggle('ptr-ready', d >= TRIGGER);
      var b = p.querySelector('.ptr-ball'); if (b && !busy) b.style.transform = 'rotate(' + Math.min(180, d / TRIGGER * 180) + 'deg)';
    }
    function hide() { set(0, true); setTimeout(function () { if (el && !busy) el.classList.remove('ptr-busy'); }, 250); }
    function waitIdle(t0) {
      return new Promise(function (resolve) {
        (function tick() { if (pending === 0 || Date.now() - t0 > 10000) resolve(); else setTimeout(tick, 120); })();
      });
    }
    App.pullRefresh = function () {
      if (busy) return;
      busy = true;
      var p = ui(), t0 = Date.now(); p.classList.add('ptr-busy'); set(TRIGGER - 8, true);
      if (App.invalidateCategories) App.invalidateCategories();
      var jobs = [App.loadConfig ? App.loadConfig() : null];
      if (App.store.token && App.refreshUnread) jobs.push(Promise.resolve(App.refreshUnread()).catch(function () {}));
      Promise.all(jobs).catch(function () {}).then(function () {
        App.render();
        return waitIdle(t0);
      }).then(function () {
        setTimeout(function () { busy = false; el.classList.remove('ptr-busy'); hide(); }, Math.max(0, 500 - (Date.now() - t0)));
      });
    };
    var top = function () { return (window.scrollY || document.documentElement.scrollTop || 0) <= 0; };
    document.addEventListener('touchstart', function (e) {
      startY = null;
      if (e.touches.length !== 1 || !enabled() || !top()) return;
      if (e.target.closest('input,textarea,select,.search-results')) return;
      startY = e.touches[0].clientY; startX = e.touches[0].clientX; dist = 0; pulling = false;
    }, { passive: true });
    document.addEventListener('touchmove', function (e) {
      if (startY === null) return;
      var dy = e.touches[0].clientY - startY, dx = e.touches[0].clientX - startX;
      if (!pulling) {
        if (Math.abs(dx) > Math.abs(dy) || dy <= 0 || !top()) { if (Math.abs(dx) > 8 || dy < -4) startY = null; return; }
        if (dy < 6) return;
        pulling = true;
      }
      dist = Math.min(MAX, (dy - 6) * 0.55);
      if (e.cancelable) e.preventDefault();
      set(dist, false);
    }, { passive: false });
    var end = function () {
      if (startY === null) return;
      startY = null;
      if (!pulling) return;
      pulling = false;
      if (dist >= TRIGGER) App.pullRefresh(); else hide();
    };
    document.addEventListener('touchend', end, { passive: true });
    document.addEventListener('touchcancel', end, { passive: true });
  })();

  App.home = function () {
    if (!App.store.token) return '/c/inicio';
    return App.store.mode === 'pro' && App.store.isPro() ? '/p/inicio' : '/c/inicio';
  };
})();
