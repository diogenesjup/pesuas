/* Modo Cliente (comprador): início, pedido de imóvel (uma pergunta por tela), meus pedidos (editar, correção, encerrar) */
(function () {
  'use strict';
  var App = window.App, $ = App.$, $$ = App.$$, esc = App.esc, ic = App.icon, S = App.store;

  /* ---------------- opções do formulário (cache) ---------------- */
  var opts = App.LS.get('lead_opts', null), optsAt = App.LS.get('lead_opts_at', 0);
  App.leadOptions = function () {
    if (opts && Date.now() - optsAt < 3600 * 1000) return Promise.resolve(opts);
    return App.api('/lead-options', { silent: !!opts }).then(function (j) {
      opts = j.data; optsAt = Date.now(); App.LS.set('lead_opts', opts); App.LS.set('lead_opts_at', optsAt); return opts;
    }, function (e) { if (opts) return opts; throw e; });
  };
  /** Puxar para atualizar: força buscar as opções de novo */
  App.invalidateCategories = function () { optsAt = 0; };
  App.maxBrokers = function () { return (S.config && S.config.max_brokers) || (opts && opts.max_brokers) || 3; };

  /** Ícone do tipo de imóvel */
  App.typeIcon = function (t, size) {
    t = t || {};
    return '<span class="cat-ic' + (t.color ? ' on-color' : '') + '" style="background:' + esc(t.color || '#E8F3FA') + (t.color ? ';color:#fff' : '') + (size ? ';width:' + size + 'px;height:' + size + 'px' : '') + '">' + (t.icon_image ? '<img src="' + esc(t.icon_image) + '" alt="">' : ic(t.icon || 'house')) + '</span>';
  };
  /** Pílula do status do pedido (tons vindos do servidor) */
  App.statusPill = function (label, tone) {
    return '<span class="pill pill-' + esc(tone || 'muted') + '">' + esc(label || '') + '</span>';
  };
  /** Valor digitado "800000" -> "800.000" */
  App.moneyMask = function (v) { var d = App.digits(v).replace(/^0+/, '').slice(0, 12); return d.replace(/\B(?=(\d{3})+(?!\d))/g, '.'); };

  /* ---------------- banners ---------------- */
  var homeData = App.LS.get('home', null);
  function bannerSlide(b) {
    return '<button class="h-slide' + (b.image ? ' has-img' : '') + '" style="--bgc:' + esc(b.bg_color || '#0C2233') + '"' + (b.link ? ' data-link="' + esc(b.link) + '" data-target="' + esc(b.target || '') + '"' : '') + '>' +
      (b.image ? '<img class="bimg" src="' + esc(b.image) + '" alt="">' : '') + '<b>' + esc(b.title) + '</b>' + (b.subtitle ? '<small>' + esc(b.subtitle) + '</small>' : '') +
      (b.cta_label && b.link ? '<span class="h-slide-cta">' + esc(b.cta_label) + ic('arrow-right', 'ic-sm') + '</span>' : '') + '</button>';
  }
  App.bannerStrip = function (b) {
    return '<button class="h-strip" style="--bgc:' + esc(b.bg_color || '#1577B6') + '"' + (b.link ? ' data-link="' + esc(b.link) + '" data-target="' + esc(b.target || '') + '"' : '') + '>' + (b.image ? '<img class="bimg" src="' + esc(b.image) + '" alt="">' : '') +
      '<b>' + esc(b.title) + '</b>' + (b.subtitle ? '<small>' + esc(b.subtitle) + '</small>' : '') + (b.link ? '<span class="h-strip-cta">' + esc(b.cta_label || 'Saiba mais') + ic('arrow-right', 'ic-sm') + '</span>' : '') + '</button>';
  };
  function sectionHead(title, sub) {
    return '<div class="h-head"><div><h2>' + esc(title) + '</h2>' + (sub ? '<p>' + esc(sub) + '</p>' : '') + '</div></div>';
  }

  /* ---------------- início (mesmas seções da home do site) ---------------- */
  function homeSections(h) {
    var out = '', fb = h.featured_banners || [];
    if (fb.length) {
      out += '<section class="h-sec"><div class="h-carousel" id="h-car"><div class="h-track">' + fb.map(bannerSlide).join('') + '</div>' +
        (fb.length > 1 ? '<div class="h-dots">' + fb.map(function (_, k) { return '<i' + (k === 0 ? ' class="on"' : '') + '></i>'; }).join('') + '</div>' : '') + '</div></section>';
    }
    (h.banners_top || []).forEach(function (b) { out += '<section class="h-sec">' + App.bannerStrip(b) + '</section>'; });
    var types = h.property_types || [];
    if (types.length) {
      out += '<section class="h-sec">' + sectionHead('Que imóvel você procura?', 'Toque no tipo e conte o que precisa. É grátis.') + '<div class="cat-grid">' + types.map(function (t) {
        return '<button class="cat" data-go="/c/pedir?tipo=' + t.id + '">' + App.typeIcon(t) + '<span>' + esc(t.name) + '</span></button>';
      }).join('') + '</div></section>';
    }
    var near = h.nearby, me = App.loc.get();
    // some junto com "Mostrar imóveis na página inicial" (h.properties vem null)
    if (App.propsOn && App.propsOn() && h.properties) {
      if (near && (near.items || []).length) {
        out += '<section class="h-sec"><div class="h-head"><div><h2>' + esc(near.title || 'Perto de você') + '</h2><p>A até ' + (near.radius_km || 30) + ' km de ' + esc(App.loc.short(me) || 'você') + '.</p></div>' +
          '<button class="link-btn" data-go="/perto-de-mim">Ver no mapa ' + ic('arrow-right', 'ic-sm') + '</button></div>' +
          '<div class="h-scroller px-scroller">' + near.items.map(function (x) { return App.propCard(x, true); }).join('') + '</div></section>';
      } else if (!me) {
        out += '<section class="h-sec"><button class="near-cta" data-go="/perto-de-mim"><span class="near-ic">' + ic('locate-fixed') + '</span><span><b>Imóveis perto de você</b><small>Informe sua localização e veja o que está anunciado na sua região.</small></span>' + ic('chevron-right', 'muted') + '</button></section>';
      }
    }
    if (App.simOn && App.simOn()) out += App.simHomeCard();
    var hp = h.properties;
    if (hp && (hp.items || []).length && App.propsOn && App.propsOn()) {
      out += '<section class="h-sec"><div class="h-head"><div><h2>' + esc(hp.title || 'Imóveis à venda') + '</h2><p>Anúncios de corretores credenciados.</p></div>' +
        '<button class="link-btn" data-go="/imoveis">Ver todos ' + ic('arrow-right', 'ic-sm') + '</button></div>' +
        '<div class="h-scroller px-scroller">' + hp.items.map(function (x) { return App.propCard(x, true); }).join('') + '</div></section>';
    }
    var why = h.why || {};
    if ((why.items || []).length) {
      out += '<section class="h-sec">' + sectionHead(why.title || 'Por que escolher', '') + '<div class="why-grid">' + why.items.map(function (w) {
        return '<div class="why"><span class="why-ic">' + ic(w.icon || 'check') + '</span><b>' + esc(w.title) + '</b><small>' + esc(w.text) + '</small></div>';
      }).join('') + '</div></section>';
    }
    if (App.propsOn && App.propsOn()) {
      out += '<section class="h-sec"><button class="mt-card" data-go="/match"><span class="mt-card-ic">' + ic('heart') + '</span><span class="hp-tx"><b>Encontre seu Match</b><small>Deslize, curta os imóveis que combinam com você e o corretor te chama.</small></span><span class="mt-card-go">Começar ' + ic('arrow-right', 'ic-sm') + '</span></button></section>';
    }
    var st = h.steps || {};
    if ((st.items || []).length) {
      out += '<section class="h-sec h-band">' + sectionHead(st.title || 'Como funciona', st.subtitle) + '<div class="h-steps">' + st.items.map(function (s, k) {
        return '<div class="h-step"><span class="n">' + (k + 1) + '</span><b>' + esc(s.title) + '</b><small>' + esc(s.text) + '</small></div>';
      }).join('') + '</div></section>';
    }
    (h.banners_mid || []).forEach(function (b) { out += '<section class="h-sec">' + App.bannerStrip(b) + '</section>'; });
    var pc = h.pro_cta || {}, s = h.stats || {};
    out += '<section class="h-sec"><div class="h-cta-pro"><span class="pill pill-brand">' + ic('briefcase', 'ic-sm') + ' Para corretores</span><h2>' + esc(pc.title || 'Você é corretor de imóveis?') + '</h2>' + (pc.text ? '<p>' + esc(pc.text) + '</p>' : '') +
      '<button class="btn btn-primary btn-lg btn-block mt-3" data-go="/seja-corretor">' + esc(pc.button || 'Quero receber leads') + ' ' + ic('arrow-right') + '</button>' +
      '<div class="h-stats"><div><b>' + (s.brokers || 0) + '</b>corretores aprovados</div><div><b>' + (s.requests || 0) + '</b>pedidos de compra</div></div></div></section>';
    return out;
  }

  App.route('/c/inicio', function () {
    var cfg = S.config || {}, hero = (homeData && homeData.hero) || cfg.home || {};
    var logo = App.logoImg('tb-logo');
    var view = App.screen({ title: logo ? '' : (cfg.name || window.APP_CONFIG.appName), titleHtml: logo, tab: '/c/inicio', plain: true, html:
      '<div class="hl-bar">' + App.locChip() + (App.propsOn && App.propsOn() ? '<button class="hl-near" data-go="/perto-de-mim">' + ic('locate-fixed', 'ic-sm') + ' Perto de mim</button>' : '') + '</div>' +
      '<section class="h-hero"><h1>' + esc(hero.title || hero.hero_title || 'Compradores de imóveis qualificados para corretores') + '</h1>' +
      ((hero.subtitle || hero.hero_subtitle) ? '<p class="h-lead">' + esc(hero.subtitle || hero.hero_subtitle) + '</p>' : '') +
      '<div class="h-trust"><span>' + ic('shield-check') + 'Corretores com CRECI conferido</span><span>' + ic('users') + 'Até ' + App.maxBrokers() + ' corretores</span><span>' + ic('badge-dollar-sign') + 'Grátis para quem compra</span></div>' +
      '<div class="hp-list">' +
      '<button class="hp-card is-client" data-go="/c/pedir"><span class="hp-ic">' + ic('house-plus') + '</span><span class="hp-tx"><b>Sou cliente</b><small>Quero comprar um imóvel e falar com até ' + App.maxBrokers() + ' corretores. Grátis.</small></span><span class="hp-go">' + ic('arrow-right') + '</span></button>' +
      '<button class="hp-card is-broker" data-go="/seja-corretor"><span class="hp-ic">' + ic('briefcase') + '</span><span class="hp-tx"><b>Sou corretor</b><small>Quero receber leads qualificados na minha região.</small></span><span class="hp-go">' + ic('arrow-right') + '</span></button>' +
      '</div>' +
      '</section>' +
      '<div id="h-body">' + (homeData ? homeSections(homeData) : '<div class="h-sec">' + App.loading() + '</div>') + '</div>'
    });
    function bindBody() { App.paintIcons($('#h-body', view)); carousel($('#h-car', view)); if (App.bindPropCards) App.bindPropCards($('#h-body', view)); }
    bindBody();
    var me = App.loc.get();
    App.api('/home', { silent: !!homeData, data: me && me.lat ? { lat: me.lat, lng: me.lng } : undefined }).then(function (j) {
      var changed = JSON.stringify(j.data) !== JSON.stringify(homeData);
      homeData = j.data; App.LS.set('home', j.data);
      if (changed && App.current && App.current.path === '/c/inicio' && $('#h-body', view)) { $('#h-body', view).innerHTML = homeSections(homeData); bindBody(); }
    }).catch(function (e) { if (!homeData) { $('#h-body', view).innerHTML = App.errorBox(e); App.paintIcons(view); } });
    view.addEventListener('click', function (e) {
      var l = e.target.closest('[data-link]'); if (l) App.openLink(l.dataset.target, l.dataset.link);
    });
  });

  /* carrossel de banners: arrastar + troca automática + pontos */
  function carousel(el) {
    if (!el) return;
    var track = $('.h-track', el), dots = $$('.h-dots i', el), n = track.children.length, cur = 0, timer;
    if (n < 2) return;
    var interval = 6000;
    function mark() { dots.forEach(function (d, k) { d.classList.toggle('on', k === cur); }); }
    track.addEventListener('scroll', App.debounce(function () { cur = Math.round(track.scrollLeft / track.clientWidth); mark(); }, 60), { passive: true });
    function next() {
      if (!document.body.contains(el)) { clearInterval(timer); return; }
      cur = (cur + 1) % n; track.scrollTo({ left: cur * track.clientWidth, behavior: 'smooth' }); mark();
    }
    timer = setInterval(next, interval);
    track.addEventListener('touchstart', function () { clearInterval(timer); timer = setInterval(next, interval * 1.5); }, { passive: true });
  }

  /* ---------------- pedido de imóvel: uma pergunta por tela (igual ao Clone GetNinjas) ----------------
     /c/pedir            novo pedido (não precisa de conta: o login só é pedido no fim)
     /c/pedir?tipo=ID    já com o tipo escolhido
     /c/pedir?edit=ID    editar (só antes do primeiro corretor receber)
     Ordem: tipo -> perguntas do tipo -> finalidade -> quartos/vagas/área (se o tipo pede) -> localização -> preço ->
            pagamento -> entrada -> prazo -> financiamento -> carta de crédito -> intenção -> observações ->
            corretores e período -> revisão e aceite -> login (se ainda não entrou) -> envio */
  var FIELD_STEPS = ['payment_method', 'down_payment', 'timeline', 'finance_status', 'credit_letter', 'intent'];

  App.route('/c/pedir', function (p, q) {
    var editId = q.edit ? +q.edit : 0;
    var view = App.screen({ title: editId ? 'Editar pedido' : 'Quero comprar', back: true, noTabs: true, html: App.loading() });
    var o, steps = [], i = 0, type = null;
    var d = { category_id: q.tipo ? +q.tipo : '', answers: {}, purpose: '', bedrooms: '', parking: '', area_m2: '', price_min: '', price_max: '', cep: '', state: '', city: '', neighborhood: '',
      payment_method: '', down_payment: '', finance_status: '', credit_letter: '', timeline: '', intent: '', description: '', prefers_whatsapp: true, max_contacts: 0, active_days: 0, consent: false,
      buyer_city: '', buyer_state: '', buyer_lat: null, buyer_lng: null, contact_phone: '', contact_email: '', depends_on_sale: false, sale_stage: '' };
    var draft = !editId && App.LS.get('request_draft', null);
    var resume = 0;
    if (draft && draft.d && Date.now() - (draft.at || 0) < 24 * 3600 * 1000 && (!q.tipo || String(draft.d.category_id) === String(q.tipo))) {
      d = Object.assign(d, draft.d); d.answers = d.answers || {}; d.consent = false; resume = draft.i || 0;
    }
    // contato do pedido: conta > request_contact do /me (último pedido) > último contato usado neste aparelho
    function fillContact(c) { if (!c) return; if (!d.contact_phone && c.phone) d.contact_phone = App.digits(c.phone).replace(/^55(?=\d{10,11}$)/, ''); if (!d.contact_email && c.email) d.contact_email = c.email; }
    if (!editId) { fillContact(S.user); fillContact(App.LS.get('contact', null)); }

    var jobs = [App.leadOptions()];
    if (editId) jobs.push(App.api('/requests/' + editId));
    else if (S.token && (!d.contact_phone || !d.contact_email)) jobs.push(App.api('/me', { silent: true }).then(function (j) { fillContact(j.data && j.data.request_contact); }, function () {}));
    Promise.all(jobs).then(function (r) {
      o = r[0];
      var mb = App.maxBrokers();
      var co = o.contact_options || (S.config && S.config.contact_options) || { max_brokers: mb, default_brokers: mb, days: [15, 30, 60, 90], default_days: 60 };
      o.co = co;
      // sempre até o máximo de corretores do admin, pelo prazo padrão (o cliente não escolhe mais)
      d.max_contacts = co.max_brokers || co.default_brokers;
      d.active_days = co.default_days || (co.days || [])[0];
      if (editId) {
        var x = r[1].data;
        if (!x.can_edit) { App.toast('Este pedido não pode mais ser editado. Use "Solicitar correção".', 'error'); App.go('/c/pedido/' + editId, true); return; }
        Object.keys(d).forEach(function (k) { if (k !== 'answers' && x[k] !== undefined && x[k] !== null) d[k] = x[k]; });
        d.category_id = x.category_id;
        ['price_min', 'price_max'].forEach(function (k) { d[k] = x[k] ? App.moneyMask(String(Math.round(x[k]))) : ''; });
        d.cep = x.cep ? App.cepFmt(x.cep) : '';
        ['bedrooms', 'parking', 'area_m2'].forEach(function (k) { d[k] = x[k] === null || x[k] === undefined ? '' : String(x[k]); });
        var t0 = findType(d.category_id);
        (x.answers || []).forEach(function (a) {
          var qq = t0 && (t0.questions || []).filter(function (z) { return String(z.id) === String(a.id); })[0];
          d.answers[a.id] = qq && qq.type === 'multiple' ? String(a.answer).split(', ') : a.answer;
        });
      }
      // onde o comprador mora hoje: vem da localização escolhida no app (ou da conta)
      if (!d.buyer_city) { var hl = App.loc.get(); if (hl && hl.city) { d.buyer_city = hl.city; d.buyer_state = hl.state || ''; d.buyer_lat = hl.lat || null; d.buyer_lng = hl.lng || null; } }
      type = findType(d.category_id);
      build();
      if (editId) i = 0;
      else if (q.revisar) i = steps.length - 1;
      else if (resume) i = Math.min(resume, steps.length - 1);
      else if (type) i = 1;
      draw();
    }).catch(function (e) { view.innerHTML = App.errorBox(e); App.paintIcons(view); });

    function findType(id) { return (o.property_types || []).filter(function (t) { return String(t.id) === String(id); })[0] || null; }
    function build() {
      steps = [{ k: 'type' }];
      ((type && type.questions) || []).forEach(function (qq) { steps.push({ k: 'q', q: qq }); });
      if (o.fields.purpose) steps.push({ k: 'field', f: 'purpose' });
      if (!type || type.ask_rooms !== false) steps.push({ k: 'rooms' });
      steps.push({ k: 'where' }, { k: 'home' }, { k: 'price' });
      FIELD_STEPS.forEach(function (f) {
        if (o.fields[f]) steps.push({ k: 'field', f: f });
        // "Depende da venda de outro imóvel?" logo depois da entrada (servidor antigo não manda sale_stages)
        if (f === 'down_payment' && (o.sale_stages || []).length) steps.push({ k: 'sale' });
      });
      steps.push({ k: 'notes' }, { k: 'contact' }, { k: 'review' }); // 14/12/2026: etapa 'reach' (corretores/dias) removida
    }
    function saveDraft() { if (!editId) App.LS.set('request_draft', { d: d, i: i, at: Date.now() }); }
    function progress() {
      return '<div class="progress"><span style="width:' + Math.round((i + 1) / steps.length * 100) + '%"></span></div><p class="step-of">Passo ' + (i + 1) + ' de ' + steps.length + (type ? ' · ' + esc(type.name) : '') + '</p>';
    }
    function nav(nextLabel, hideNext) {
      return '<div class="wiz-nav">' + (i > 0 ? '<button class="btn btn-outline" data-prev aria-label="Voltar">' + ic('arrow-left') + '</button>' : '') +
        (hideNext ? '<span class="flex-1"></span>' : '<button class="btn btn-primary btn-lg flex-1" data-next>' + (nextLabel || 'Continuar') + '</button>') + '</div>';
    }
    function opt(name, value, label, on, multi) {
      return '<label class="option"><input type="' + (multi ? 'checkbox' : 'radio') + '" name="' + name + '" value="' + esc(value) + '"' + (on ? ' checked' : '') + '><span>' + esc(label) + '</span></label>';
    }
    function minChips(name, label, max) {
      var v = String(d[name] === null || d[name] === undefined ? '' : d[name]);
      var vals = [''];
      for (var n = 0; n <= max; n++) vals.push(String(n));
      return '<label class="label-s">' + label + '</label><div class="chips mb-3">' + vals.map(function (x) {
        return '<button type="button" class="chip' + (v === x ? ' is-active' : '') + '" data-chip="' + name + '" data-v="' + x + '">' + (x === '' ? 'Tanto faz' : x === String(max) ? x + '+' : x) + '</button>';
      }).join('') + '</div>';
    }
    function fieldLabel(f) {
      var x = o.fields[f]; if (!x || d[f] === '' || d[f] === null || d[f] === undefined) return null;
      var y = (x.options || []).filter(function (z) { return String(z.value) === String(d[f]); })[0];
      return y ? y.label : String(d[f]);
    }
    function draw() {
      var st = steps[i], h = progress();
      if (st.k === 'type') {
        h += '<h2 class="q-title">Que imóvel você procura?</h2><p class="muted mb-3">Toque no tipo. É grátis e leva uns 2 minutos.</p><div class="type-grid">' + (o.property_types || []).map(function (t) {
          return '<label class="type-opt"><input type="radio" name="category_id" value="' + t.id + '"' + (String(d.category_id) === String(t.id) ? ' checked' : '') + '><span>' + App.typeIcon(t, 40) + '<b>' + esc(t.name) + '</b></span></label>';
        }).join('') + '</div>' + nav(null, !d.category_id);
      } else if (st.k === 'q') {
        var qq = st.q, v = d.answers[qq.id];
        h += '<h2 class="q-title">' + esc(qq.question) + (qq.required ? '' : ' <small class="muted">(opcional)</small>') + '</h2>' + (qq.help_text ? '<p class="muted mb-3">' + esc(qq.help_text) + '</p>' : '');
        if (qq.type === 'single' || qq.type === 'multiple') {
          var multi = qq.type === 'multiple';
          if (multi) h += '<p class="hint mb-2">Pode marcar mais de uma.</p>';
          h += '<div class="options">' + (qq.options || []).map(function (x) {
            return opt('qa', x, x, multi ? (v || []).indexOf(x) > -1 : v === x, multi);
          }).join('') + '</div>';
        } else if (qq.type === 'textarea') h += '<textarea class="input" id="qv" rows="4" maxlength="500">' + esc(v || '') + '</textarea>';
        else h += '<input class="input input-lg" id="qv" type="' + (qq.type === 'number' ? 'number' : qq.type === 'date' ? 'date' : 'text') + '"' + (qq.type === 'number' ? ' inputmode="decimal"' : '') + ' value="' + esc(v || '') + '">';
        var single = qq.type === 'single';
        h += nav(single && !qq.required && !v ? 'Pular' : null, single && qq.required && !v);
      } else if (st.k === 'field') {
        var f = o.fields[st.f];
        h += '<h2 class="q-title">' + esc(f.question || f.label) + (f.required ? '' : ' <small class="muted">(opcional)</small>') + '</h2><div class="options">' + (f.options || []).map(function (x) {
          return opt('fv', x.value, x.label, String(d[st.f]) === String(x.value), false);
        }).join('') + '</div>' + nav(!f.required && !d[st.f] ? 'Pular' : null, f.required && !d[st.f]);
      } else if (st.k === 'rooms') {
        h += '<h2 class="q-title">Tamanho do imóvel</h2><p class="muted mb-3">O mínimo que você precisa. Deixe "Tanto faz" se não importa.</p>' +
          minChips('bedrooms', 'Quartos', 4) + minChips('parking', 'Vagas de garagem', 3) +
          '<div class="field"><label>Área mínima (m²) <small class="muted">(opcional)</small></label><input class="input input-lg" id="area" inputmode="numeric" value="' + esc(d.area_m2) + '" placeholder="Ex.: 60"></div>' + nav();
      } else if (st.k === 'where') {
        h += '<h2 class="q-title">Onde você quer o imóvel?</h2>' +
          '<div class="field"><label>CEP da região <small class="muted">(opcional)</small></label><input class="input input-lg" name="cep" inputmode="numeric" maxlength="9" placeholder="00000-000" value="' + esc(d.cep) + '"><small class="hint" id="cep-info">Usamos só o bairro; rua e número não são pedidos.</small></div>' +
          '<div class="grid-uf"><div class="field"><label>UF</label><select class="input" name="state"><option value=""></option>' + (o.ufs || []).map(function (uf) { return '<option' + (d.state === uf ? ' selected' : '') + '>' + uf + '</option>'; }).join('') + '</select></div>' +
          '<div class="field"><label>Cidade</label><input class="input" name="city" value="' + esc(d.city) + '" autocomplete="address-level2"></div></div>' +
          '<div class="field"><label>Bairro de interesse</label><input class="input" name="neighborhood" value="' + esc(d.neighborhood) + '" placeholder="Ex.: Pinheiros"></div>' + nav();
      } else if (st.k === 'home') {
        var reqHome = !S.config || S.config.require_buyer_location !== false;
        h += '<h2 class="q-title">Onde você mora hoje?' + (reqHome ? '' : ' <small class="muted">(opcional)</small>') + '</h2><p class="muted mb-3">Ajuda o corretor a entender sua situação, por exemplo se você vem de outra cidade.</p>' +
          '<button type="button" class="loc-gps mb-3" id="hm-gps">' + ic('locate-fixed') + '<span><b>Usar minha localização atual</b><small>Preenche cidade e UF pelo GPS</small></span>' + ic('chevron-right', 'muted') + '</button>' +
          (d.city && (d.city !== d.buyer_city || d.state !== d.buyer_state) ? '<button type="button" class="chip mb-3" id="hm-same">' + ic('house', 'ic-sm') + ' Moro em ' + esc(d.city + (d.state ? '/' + d.state : '')) + '</button>' : '') +
          '<div class="grid-uf"><div class="field"><label>UF</label><select class="input" name="buyer_state"><option value=""></option>' + (o.ufs || (S.config && S.config.ufs) || []).map(function (uf) { return '<option' + (d.buyer_state === uf ? ' selected' : '') + '>' + uf + '</option>'; }).join('') + '</select></div>' +
          '<div class="field"><label>Cidade</label><input class="input" name="buyer_city" value="' + esc(d.buyer_city) + '" autocomplete="address-level2" placeholder="Ex.: Manaus"></div></div>' + nav(!reqHome && !d.buyer_city ? 'Pular' : null);
      } else if (st.k === 'price') {
        h += '<h2 class="q-title">Quanto pretende pagar?</h2><p class="muted mb-3">Valor total do imóvel.</p>' +
          '<div class="field"><label>Até (valor máximo)</label><div class="px-money"><span>R$</span><input class="input input-lg" name="price_max" inputmode="numeric" placeholder="600.000" value="' + esc(d.price_max) + '"></div></div>' +
          '<div class="field"><label>A partir de <small class="muted">(opcional)</small></label><div class="px-money"><span>R$</span><input class="input" name="price_min" inputmode="numeric" placeholder="400.000" value="' + esc(d.price_min) + '"></div></div>' + nav();
      } else if (st.k === 'notes') {
        h += '<h2 class="q-title">Algo mais que o corretor deve saber?</h2>' +
          '<div class="field"><label>Observações <small class="muted">(opcional)</small></label><textarea class="input" name="description" rows="4" maxlength="2000" placeholder="Ex.: perto do metrô, aceito imóvel para reformar">' + esc(d.description) + '</textarea></div>' + nav();
      } else if (st.k === 'sale') {
        h += '<h2 class="q-title">Depende da venda de outro imóvel?</h2><p class="muted mb-3">Marque se você precisa vender um imóvel seu para fazer esta compra.</p>' +
          opt('dep', '1', 'Sim, depende da venda de outro imóvel', !!d.depends_on_sale, true) +
          '<div class="sale-box" id="sale-box"' + (d.depends_on_sale ? '' : ' hidden') + '><p class="sale-lbl">Em que pé está a venda do seu imóvel?</p>' +
          o.sale_stages.map(function (x) {
            return '<label class="sale-opt"><input type="radio" name="sst" value="' + esc(x.value) + '"' + (d.sale_stage === x.value ? ' checked' : '') + '>' + ic(x.icon) + '<span><b>' + esc(x.label) + '</b><small>' + esc(x.hint) + '</small></span></label>';
          }).join('') +
          '<p class="sale-note">' + ic('info', 'ic-sm') + ' Esta informação ajuda os corretores a entenderem a urgência da sua situação.</p></div>' + nav();
      } else if (st.k === 'contact') {
        h += '<h2 class="q-title">Como os corretores falam com você?</h2><p class="muted mb-3">Seu contato só vai para os corretores que receberem o pedido.</p>' +
          '<div class="field"><label>Seu WhatsApp <span class="req">*</span></label><input class="input input-lg" name="contact_phone" inputmode="tel" autocomplete="tel" placeholder="(11) 99999-9999" value="' + esc(d.contact_phone ? App.phoneFmt(d.contact_phone) : '') + '"></div>' +
          '<label class="toggle mt-2 mb-3"><input type="checkbox" name="prefers_whatsapp"' + (d.prefers_whatsapp ? ' checked' : '') + '><span></span><b>Prefiro ser contatado por WhatsApp</b></label>' +
          '<div class="field"><label>E-mail de contato <span class="req" id="ct-req"' + (d.prefers_whatsapp ? ' hidden' : '') + '>*</span><small class="muted" id="ct-opt"' + (d.prefers_whatsapp ? '' : ' hidden') + '>(opcional)</small></label><input class="input input-lg" name="contact_email" type="email" inputmode="email" autocomplete="email" placeholder="voce@email.com" value="' + esc(d.contact_email) + '"></div>' + nav();
      } else if (st.k === 'reach') {
        var co = o.co, opts2 = [];
        for (var n = 1; n <= co.max_brokers; n++) opts2.push(n);
        h += '<h2 class="q-title">Quantos corretores podem te procurar?</h2><p class="muted mb-3">Seus contatos só vão para esse número de corretores com CRECI conferido.</p>' +
          '<div class="reach-grid">' + opts2.map(function (v) {
            return '<button type="button" class="reach-opt' + (+d.max_contacts === v ? ' is-active' : '') + '" data-mc="' + v + '"><b>' + v + '</b><small>' + (v === 1 ? 'corretor' : 'corretores') + '</small></button>';
          }).join('') + '</div>' +
          '<h2 class="q-title mt-5">Por quanto tempo quer receber contatos?</h2><div class="chips">' + (co.days || []).map(function (x) {
            return '<button type="button" class="chip' + (+x === +d.active_days ? ' is-active' : '') + '" data-days="' + x + '">' + x + ' dias</button>';
          }).join('') + '</div><p class="hint mt-2">Depois desse prazo o pedido sai do ar sozinho. Você pode encerrar antes.</p>' + nav();
      } else {
        var rows = [['Tipo', type ? type.name : '']];
        ((type && type.questions) || []).forEach(function (qq) { var a = d.answers[qq.id]; if (a && (!Array.isArray(a) || a.length)) rows.push([qq.question, Array.isArray(a) ? a.join(', ') : a]); });
        if (fieldLabel('purpose')) rows.push([o.fields.purpose.label || 'Finalidade', fieldLabel('purpose')]);
        var sz = [];
        if (d.bedrooms !== '') sz.push(d.bedrooms + '+ quartos');
        if (d.parking !== '') sz.push(d.parking + '+ vagas');
        if (d.area_m2) sz.push(d.area_m2 + ' m²+');
        if (sz.length) rows.push(['Tamanho', sz.join(' · ')]);
        rows.push(['Onde', [d.neighborhood, d.city && d.city + '/' + d.state].filter(Boolean).join(', ')]);
        if (d.buyer_city) rows.push(['Mora em', d.buyer_city + (d.buyer_state ? '/' + d.buyer_state : '')]);
        rows.push(['Valor', (d.price_min ? 'R$ ' + d.price_min + ' a ' : 'até ') + 'R$ ' + d.price_max]);
        FIELD_STEPS.forEach(function (f) {
          if (fieldLabel(f)) rows.push([o.fields[f].label || f, fieldLabel(f)]);
          if (f === 'down_payment' && (o.sale_stages || []).length) {
            var sg = d.depends_on_sale && o.sale_stages.filter(function (x) { return x.value === d.sale_stage; })[0];
            rows.push(['Depende de venda', d.depends_on_sale ? 'Sim' + (sg ? ' · ' + sg.label : '') : 'Não']);
          }
        });
        if (d.contact_phone) rows.push(['WhatsApp', App.phoneFmt(d.contact_phone) + (d.prefers_whatsapp ? ' (preferido)' : '')]);
        if (d.contact_email) rows.push(['E-mail', d.contact_email + (d.prefers_whatsapp ? '' : ' (preferido)')]);
        h += '<h2 class="q-title">Confira seu pedido</h2><div class="card">' + rows.map(function (r) {
          return '<div class="kv"><span>' + esc(r[0]) + '</span><b>' + esc(r[1]) + '</b></div>';
        }).join('') + (d.description ? '<div class="kv"><span>Observações</span><b>' + esc(d.description) + '</b></div>' : '') +
          '<button class="btn btn-ghost btn-sm mt-2" data-jump>' + ic('pencil') + ' Alterar respostas</button></div>' +
          (editId ? '' : '<label class="consent mt-4"><input type="checkbox" name="consent"' + (d.consent ? ' checked' : '') + '><span>Li e aceito os <a href="#/pagina/termos-de-uso">Termos de uso</a> e a <a href="#/pagina/politica-de-privacidade">Política de privacidade</a> e autorizo compartilhar meu nome, celular e e-mail com até <b>' + d.max_contacts + ' ' + (+d.max_contacts === 1 ? 'corretor' : 'corretores') + '</b> credenciados da região.</span></label>') +
          (S.token || editId ? '' : '<p class="hint mt-3">' + ic('user-round', 'ic-sm') + ' No próximo passo você entra ou cria sua conta grátis. O pedido é enviado logo depois.</p>') +
          nav(ic(editId ? 'save' : 'send') + (editId ? ' Salvar alterações' : S.token ? ' Enviar pedido' : ' Continuar para enviar'));
      }
      view.innerHTML = '<div class="wizard">' + h + '</div>';
      App.paintIcons(view);
      bind(st);
      window.scrollTo(0, 0);
    }
    function collect(st) {
      if (st.k === 'type') { var c = $('[name=category_id]:checked', view); if (c) d.category_id = +c.value; }
      else if (st.k === 'q') {
        var qq = st.q;
        if (qq.type === 'multiple') d.answers[qq.id] = $$('[name=qa]', view).filter(function (x) { return x.checked; }).map(function (x) { return x.value; });
        else if (qq.type === 'single') { var c2 = $('[name=qa]:checked', view); d.answers[qq.id] = c2 ? c2.value : ''; }
        else d.answers[qq.id] = ($('#qv', view).value || '').trim();
      } else if (st.k === 'field') { var c3 = $('[name=fv]:checked', view); d[st.f] = c3 ? c3.value : ''; }
      else if (st.k === 'rooms') d.area_m2 = App.digits($('#area', view).value);
      else if (st.k === 'where') ['cep', 'state', 'city', 'neighborhood'].forEach(function (k) { d[k] = $('[name=' + k + ']', view).value.trim(); });
      else if (st.k === 'home') {
        var nc = $('[name=buyer_city]', view).value.trim(), ns = $('[name=buyer_state]', view).value;
        if (nc !== d.buyer_city || ns !== d.buyer_state) { d.buyer_lat = null; d.buyer_lng = null; }
        d.buyer_city = nc; d.buyer_state = ns;
      }
      else if (st.k === 'price') { d.price_max = $('[name=price_max]', view).value; d.price_min = $('[name=price_min]', view).value; }
      else if (st.k === 'notes') d.description = $('[name=description]', view).value.trim();
      else if (st.k === 'sale') {
        d.depends_on_sale = $('[name=dep]', view).checked;
        var ss = $('[name=sst]:checked', view); d.sale_stage = d.depends_on_sale && ss ? ss.value : '';
      }
      else if (st.k === 'contact') {
        d.contact_phone = App.digits($('[name=contact_phone]', view).value).replace(/^55(?=\d{10,11}$)/, '');
        d.contact_email = $('[name=contact_email]', view).value.trim();
        d.prefers_whatsapp = $('[name=prefers_whatsapp]', view).checked;
      }
      else if (st.k === 'review') { var cs = $('[name=consent]', view); d.consent = cs ? cs.checked : false; }
      saveDraft();
    }
    function check(st) {
      var bad = function (m) { App.toast(m, 'error'); return false; };
      if (st.k === 'type' && !d.category_id) return bad('Escolha o tipo de imóvel.');
      if (st.k === 'q') { var a = d.answers[st.q.id]; if (st.q.required && (!a || (Array.isArray(a) && !a.length))) return bad('Responda para continuar.'); }
      if (st.k === 'field' && o.fields[st.f].required && !d[st.f]) return bad('Escolha uma opção.');
      if (st.k === 'where') {
        if (d.cep && App.digits(d.cep).length !== 8) return bad('CEP incompleto.');
        if (!d.state) return bad('Escolha a UF.');
        if (!d.city) return bad('Informe a cidade.');
        if (!d.neighborhood) return bad('Informe o bairro.');
      }
      if (st.k === 'home' && (!S.config || S.config.require_buyer_location !== false)) {
        if (!d.buyer_state) return bad('Escolha a UF onde você mora.');
        if (!d.buyer_city) return bad('Informe a cidade onde você mora.');
      }
      if (st.k === 'home' && d.buyer_city && !d.buyer_state) return bad('Escolha a UF onde você mora.');
      if (st.k === 'price') {
        if (!App.digits(d.price_max) || +App.digits(d.price_max) < 1000) return bad('Informe até quanto pretende pagar.');
        if (d.price_min && +App.digits(d.price_min) > +App.digits(d.price_max)) return bad('O valor mínimo passou do máximo.');
      }
      if (st.k === 'sale' && d.depends_on_sale && !d.sale_stage) return bad('Escolha o estágio atual da venda do seu imóvel.');
      if (st.k === 'contact') {
        var ph = d.contact_phone || '';
        if (ph.length < 10 || ph.length > 11 || +ph.slice(0, 2) < 11) return bad(ph ? 'Informe um WhatsApp válido com DDD.' : 'Informe seu WhatsApp para os corretores entrarem em contato.');
        if (!d.contact_email && !d.prefers_whatsapp) return bad('Informe seu e-mail: você preferiu não ser contatado por WhatsApp.');
        if (d.contact_email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d.contact_email)) return bad('Informe um e-mail válido.');
        App.LS.set('contact', { phone: ph, email: d.contact_email });
      }
      if (st.k === 'review' && !editId && !d.consent) return bad('Para enviar, aceite os termos e o compartilhamento dos seus dados.');
      return true;
    }
    function go() {
      var st = steps[i];
      collect(st);
      if (!check(st)) return;
      if (st.k === 'type') { var t = findType(d.category_id); if (!type || !t || t.id !== type.id) { type = t; build(); } }
      if (i < steps.length - 1) { i++; saveDraft(); draw(); }
    }
    function bind(st) {
      var prev = $('[data-prev]', view), next = $('[data-next]', view);
      if (prev) prev.addEventListener('click', function () { collect(st); i--; saveDraft(); draw(); });
      var jump = $('[data-jump]', view);
      if (jump) jump.addEventListener('click', function () { collect(st); i = 0; draw(); });
      // escolha única: avança sozinho
      var auto = function (r) { r.addEventListener('change', function () { setTimeout(function () { if (steps[i] === st) go(); }, 180); }); };
      $$('[name=category_id], [name=fv]', view).forEach(auto);
      if (st.k === 'q' && st.q.type === 'single') $$('[name=qa]', view).forEach(auto);
      $$('[data-chip]', view).forEach(function (b) { b.addEventListener('click', function () { d[b.dataset.chip] = b.dataset.v; $$('[data-chip="' + b.dataset.chip + '"]', view).forEach(function (x) { x.classList.toggle('is-active', x === b); }); saveDraft(); }); });
      $$('[data-mc]', view).forEach(function (b) { b.addEventListener('click', function () { d.max_contacts = +b.dataset.mc; $$('[data-mc]', view).forEach(function (x) { x.classList.toggle('is-active', x === b); }); saveDraft(); }); });
      $$('[data-days]', view).forEach(function (b) { b.addEventListener('click', function () { d.active_days = +b.dataset.days; $$('[data-days]', view).forEach(function (x) { x.classList.toggle('is-active', x === b); }); saveDraft(); }); });
      ['price_min', 'price_max'].forEach(function (f) { var el = $('[name="' + f + '"]', view); if (el) el.addEventListener('input', function () { el.value = App.moneyMask(el.value); }); });
      var cep = $('[name=cep]', view);
      if (cep) cep.addEventListener('input', function () {
        cep.value = App.cepFmt(cep.value);
        var c = App.digits(cep.value); if (c.length !== 8) return;
        App.api('/geo/cep/' + c, { silent: true }).then(function (j) {
          var a = j.data, info = $('#cep-info', view); if (!info) return;
          if (a.state) $('[name=state]', view).value = a.state;
          if (a.city) $('[name=city]', view).value = a.city;
          if (a.neighborhood) $('[name=neighborhood]', view).value = a.neighborhood;
          info.textContent = [a.neighborhood, a.city && a.city + '/' + a.state].filter(Boolean).join(', ');
        }).catch(function () { var info = $('#cep-info', view); if (info) info.textContent = 'CEP não encontrado. Preencha cidade e bairro.'; });
      });
      $$('.consent a', view).forEach(function (a) { a.addEventListener('click', function () { collect(st); }); });
      var hg = $('#hm-gps', view);
      if (hg) hg.addEventListener('click', function () {
        hg.classList.add('is-loading');
        App.gpsPlace().then(function (l) {
          hg.classList.remove('is-loading');
          if (!App.LS.get('loc', null)) App.loc.set(l, true);
          d.buyer_city = l.city || ''; d.buyer_state = l.state || ''; d.buyer_lat = l.lat; d.buyer_lng = l.lng;
          $('[name=buyer_city]', view).value = d.buyer_city; $('[name=buyer_state]', view).value = d.buyer_state;
          if (!l.city) App.toast('Não achamos a cidade pelo GPS. Digite a cidade.', 'error');
          saveDraft();
        }, function (e) { hg.classList.remove('is-loading'); App.toast(e.message, 'error'); });
      });
      var cph = $('[name=contact_phone]', view);
      if (cph) cph.addEventListener('input', function () { cph.value = App.phoneFmt(App.digits(cph.value).slice(0, 11)); });
      var cwa = $('[name=prefers_whatsapp]', view);
      if (cwa && $('#ct-req', view)) cwa.addEventListener('change', function () { $('#ct-req', view).hidden = cwa.checked; $('#ct-opt', view).hidden = !cwa.checked; });
      var dep = $('[name=dep]', view);
      if (dep) dep.addEventListener('change', function () { $('#sale-box', view).hidden = !dep.checked; collect(st); });
      $$('[name=sst]', view).forEach(function (x) { x.addEventListener('change', function () { collect(st); }); });
      var hs = $('#hm-same', view);
      if (hs) hs.addEventListener('click', function () { $('[name=buyer_city]', view).value = d.city; $('[name=buyer_state]', view).value = d.state; d.buyer_lat = null; d.buyer_lng = null; });
      var inp = $('input#qv', view) || $('#area', view);
      if (inp) inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); go(); } });
      if (next) next.addEventListener('click', function () {
        if (st.k !== 'review') { go(); return; }
        collect(st);
        if (!check(st)) return;
        submit(next);
      });
    }
    function body() {
      var b = {};
      ['purpose', 'bedrooms', 'parking', 'area_m2', 'state', 'city', 'neighborhood', 'payment_method', 'down_payment', 'finance_status', 'credit_letter', 'timeline', 'intent', 'description'].forEach(function (k) { b[k] = d[k]; });
      var ans = {};
      ((type && type.questions) || []).forEach(function (qq) { var a = d.answers[qq.id]; if (a && (!Array.isArray(a) || a.length)) ans[qq.id] = a; });
      b.answers = ans;
      b.category_id = +d.category_id; b.cep = App.digits(d.cep) || '';
      b.price_min = App.digits(d.price_min); b.price_max = App.digits(d.price_max);
      b.max_contacts = +d.max_contacts; b.active_days = +d.active_days;
      b.consent = !!d.consent; b.prefers_whatsapp = !!d.prefers_whatsapp;
      b.contact_phone = d.contact_phone || ''; b.contact_email = d.contact_email || '';
      if ((o.sale_stages || []).length) { b.depends_on_sale = !!d.depends_on_sale; b.sale_stage = d.depends_on_sale ? d.sale_stage || '' : ''; }
      if (d.buyer_city || d.buyer_state) { b.buyer_city = d.buyer_city; b.buyer_state = d.buyer_state; if (d.buyer_lat) { b.buyer_lat = d.buyer_lat; b.buyer_lng = d.buyer_lng; } }
      return b;
    }
    /** Erro do servidor: volta para a tela do campo com problema */
    function jumpTo(err) {
      var errs = err && err.data && err.data.errors; if (!errs) return;
      var f = Object.keys(errs)[0], m = /^answers\.(\d+)/.exec(f);
      for (var k = 0; k < steps.length; k++) {
        var s = steps[k];
        if ((m && s.k === 'q' && String(s.q.id) === m[1]) || (s.k === 'field' && s.f === f) || (s.k === 'type' && f === 'category_id') ||
          (s.k === 'where' && ['cep', 'state', 'city', 'neighborhood'].indexOf(f) > -1) || (s.k === 'home' && /^buyer_/.test(f)) || (s.k === 'contact' && /^contact_/.test(f)) || (s.k === 'sale' && (f === 'sale_stage' || f === 'depends_on_sale')) || (s.k === 'price' && /^price/.test(f)) ||
          (s.k === 'rooms' && ['bedrooms', 'parking', 'area_m2'].indexOf(f) > -1) || (s.k === 'reach' && ['max_contacts', 'active_days'].indexOf(f) > -1)) { i = k; draw(); return; }
      }
    }
    function submit(btn) {
      var b = body();
      var p1 = App.api('/requests/validate', { method: 'POST', data: Object.assign({ final: editId ? 0 : 1 }, b) });
      if (editId) {
        App.busy(btn, p1.then(function () { return App.api('/requests/' + editId, { method: 'PUT', data: b }); })).then(function (j) {
          App.toast(j.message || 'Pedido atualizado.', 'success'); App.back('/c/pedido/' + editId);
        }).catch(jumpTo);
        return;
      }
      if (!S.token) {
        // sem conta: confere tudo no servidor, guarda o pedido e só agora pede login/cadastro
        App.busy(btn, p1).then(function () {
          App.LS.set('pending_request', { body: b, at: Date.now() });
          App.requireLogin('send-request', false);
        }).catch(jumpTo);
        return;
      }
      if (S.mode === 'pro' && S.setMode) S.setMode('client');
      App.busy(btn, p1.then(function () { return App.api('/requests', { method: 'POST', data: b }); })).then(function (j) {
        App.LS.set('request_draft', null); App.LS.set('pending_request', null);
        App.resetStack();
        App.go('/c/pedido/' + j.data.id + '?novo=1', true);
        App.toast(j.message || 'Pedido enviado!', 'success');
      }).catch(jumpTo);
    }
  });

  /* pedido montado sem conta (vale 24 h) */
  App.pendingRequest = function () {
    var p = App.LS.get('pending_request', null);
    if (!p || !p.body || Date.now() - (p.at || 0) > 24 * 3600 * 1000) return null;
    return p;
  };
  /** Envia o pedido guardado logo depois do login; se falhar, volta para a revisão */
  App.sendPendingRequest = function () {
    var p = App.pendingRequest();
    App.resetStack();
    if (!p) { App.go(App.home(), true); return Promise.resolve(); }
    if (S.mode === 'pro' && S.setMode) S.setMode('client');
    App.go('/c/pedidos', true);
    return App.api('/requests', { method: 'POST', data: p.body }).then(function (j) {
      App.LS.set('pending_request', null); App.LS.set('request_draft', null);
      App.resetStack();
      App.go('/c/pedido/' + j.data.id + '?novo=1', true);
      App.toast(j.message || 'Pedido enviado!', 'success');
    }, function () {
      App.LS.set('pending_request', null);
      App.resetStack();
      App.go('/c/pedir?revisar=1', true);
    });
  };

  /* ---------------- meus pedidos ---------------- */
  App.route('/c/pedidos', function () {
    var view = App.screen({ title: 'Meus pedidos', tab: '/c/pedidos', html: App.loading() });
    App.api('/requests').then(function (j) {
      view.innerHTML = j.data.length ? '<div class="stack">' + j.data.map(function (r) {
        return '<button class="req-card" data-go="/c/pedido/' + r.id + '"><div class="row-between"><b>' + esc(r.category_name || 'Imóvel') + '</b>' + App.statusPill(r.status_label, r.status_tone) + '</div>' +
          '<small class="muted">#' + esc(r.code) + ' · ' + esc(App.ago(r.created_at)) + '</small>' +
          '<div class="req-meta"><span>' + ic('map-pin') + esc(r.location || '') + '</span><span>' + ic('banknote') + esc(r.price_label || '') + '</span>' +
          '<span>' + ic('users') + r.unlock_count + ' de ' + r.max_contacts + ' corretores</span></div></button>';
      }).join('') + '</div><button class="btn btn-primary btn-block mt-4" data-go="/c/pedir">' + ic('plus') + ' Novo pedido</button>'
        : App.empty('house', 'Você ainda não fez pedidos', 'Conte que imóvel você procura e receba o contato de corretores da região.', '<button class="btn btn-primary mt-3" data-go="/c/pedir">Quero comprar um imóvel</button>');
      App.paintIcons(view);
    }).catch(function (e) { view.innerHTML = App.errorBox(e); App.paintIcons(view); });
  });

  var CLOSE_REASONS = ['Já comprei um imóvel', 'Desisti da compra', 'Vou comprar mais tarde', 'Outro motivo'];

  App.route('/c/pedido/:id', function (p, q) {
    var view = App.screen({ title: 'Pedido', back: true, html: App.loading() });
    function load() {
      App.api('/requests/' + p.id).then(function (j) {
        var r = j.data;
        $('#topbar .tb-title b').textContent = r.category_name || 'Pedido';
        var pros = r.pros || [], labels = r.labels || {};
        var feats = [];
        if (r.bedrooms !== null) feats.push(r.bedrooms + (r.bedrooms === 1 ? ' quarto' : ' quartos'));
        if (r.parking !== null) feats.push(r.parking + (r.parking === 1 ? ' vaga' : ' vagas'));
        if (r.area_m2) feats.push(r.area_m2 + ' m²');
        var h = (q.novo ? '<div class="success-box">' + ic('party-popper') + '<div><b>Pedido enviado!</b><small>Avisamos os corretores da região. Até ' + r.max_contacts + ' corretores podem receber seus contatos.</small></div></div>' : '') +
          '<div class="card"><div class="row-between"><small class="muted">#' + esc(r.code) + ' · ' + esc(App.date(r.created_at, true)) + '</small>' + App.statusPill(r.status_label, r.status_tone) + '</div>' +
          '<div class="req-meta mt-2"><span>' + ic('map-pin') + esc(r.location || '') + '</span><span>' + ic('banknote') + esc(r.price_label || '') + '</span>' +
          '<span>' + ic('users') + r.unlock_count + ' de ' + r.max_contacts + ' corretores</span>' + (r.is_active ? '<span>' + ic('hourglass') + 'ativo até ' + esc(App.date(r.expires_at)) + '</span>' : '') + '</div>' +
          (feats.length ? '<div class="kv"><span>Imóvel</span><b>' + esc(feats.join(' · ')) + '</b></div>' : '') +
          (r.answers || []).map(function (a) { return '<div class="kv"><span>' + esc(a.question) + '</span><b>' + esc(a.answer) + '</b></div>'; }).join('') +
          Object.keys(labels).map(function (k) { return '<div class="kv"><span>' + esc(k) + '</span><b>' + esc(labels[k]) + '</b></div>'; }).join('') +
          '<div class="kv"><span>Corretores</span><b>Até ' + r.max_contacts + '</b></div>' +
          (r.active_days ? '<div class="kv"><span>Receber contatos por</span><b>' + r.active_days + ' dias</b></div>' : '') +
          (r.description ? '<div class="kv col"><span>Observações</span><p>' + esc(r.description) + '</p></div>' : '') + '</div>' +
          '<div class="section-title">Corretores que receberam seu pedido</div>' +
          (pros.length ? '<div class="list card-list">' + pros.map(function (b) {
            return '<div class="list-item">' + App.avatar(b.name, b.avatar, 42) + '<span class="li-tx"><b>' + esc(b.name) + '</b><small>' + (b.creci ? 'CRECI ' + esc(b.creci) + ' · ' : '') + esc(App.ago(b.unlocked_at)) + '</small></span><span class="pill">' + b.position + 'º</span></div>';
          }).join('') + '</div><p class="hint mt-2">' + ic('info', 'ic-sm') + ' Eles devem entrar em contato. Desconfie de pedidos de pagamento antecipado.</p>'
            : App.empty('hourglass', r.is_active ? 'Aguardando corretores' : 'Nenhum corretor recebeu este pedido', r.is_active ? 'Quando um corretor receber seu pedido, ele aparece aqui e entra em contato.' : ''));
        if (r.is_active) {
          h += '<div class="stack mt-4">' +
            (r.can_edit ? '<button class="btn btn-outline btn-block" data-go="/c/pedir?edit=' + r.id + '">' + ic('pencil') + ' Editar pedido</button>'
              : '<button class="btn btn-outline btn-block" id="rq-fix">' + ic('message-square-warning') + ' Solicitar correção</button>') +
            '<button class="btn btn-ghost btn-block text-danger" id="rq-close">' + ic('circle-x') + ' Encerrar pedido</button></div>';
        }
        view.innerHTML = h;
        App.paintIcons(view);
        var fix = $('#rq-fix', view), close = $('#rq-close', view);
        if (fix) fix.addEventListener('click', correction);
        if (close) close.addEventListener('click', closeReq);
      }).catch(function (e) { view.innerHTML = App.errorBox(e); App.paintIcons(view); });
    }
    function correction() {
      var s = App.sheet({ title: 'Solicitar correção', html:
        '<p class="muted mb-3">Um corretor já recebeu este pedido, então a equipe faz a correção para você.</p>' +
        '<textarea class="input" id="fx-msg" rows="4" placeholder="O que precisa ser corrigido?"></textarea>' +
        '<button class="btn btn-primary btn-block mt-3" id="fx-ok">' + ic('send') + ' Enviar</button>' });
      App.paintIcons(s.el);
      $('#fx-ok', s.el).addEventListener('click', function () {
        var m = $('#fx-msg', s.el).value.trim();
        if (m.length < 5) { App.toast('Descreva a correção.', 'error'); return; }
        App.busy(this, App.api('/requests/' + p.id + '/correction', { method: 'POST', data: { message: m } })).then(function (j) { s.close(); App.toast(j.message || 'Enviado.', 'success'); }).catch(function () {});
      });
    }
    function closeReq() {
      var s = App.sheet({ title: 'Encerrar pedido', html:
        '<p class="muted mb-3">Os corretores deixam de ver o pedido. Por quê?</p><div class="options">' + CLOSE_REASONS.map(function (x, k) {
          return '<label class="option"><input type="radio" name="cr" value="' + esc(x) + '"' + (k === 0 ? ' checked' : '') + '><span>' + esc(x) + '</span></label>';
        }).join('') + '</div><button class="btn btn-danger btn-block mt-3" id="cr-ok">Encerrar pedido</button>' });
      $('#cr-ok', s.el).addEventListener('click', function () {
        var reason = $('[name=cr]:checked', s.el).value;
        App.busy(this, App.api('/requests/' + p.id + '/cancel', { method: 'POST', data: { reason: reason } })).then(function (j) { s.close(); App.toast(j.message || 'Pedido encerrado.', 'success'); load(); }).catch(function () {});
      });
    }
    load();
  });
})();
