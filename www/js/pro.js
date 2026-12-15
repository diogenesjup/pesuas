/* Modo Corretor: painel, leads (filtros, desbloqueio com moedas, Premium), meus leads, denúncia,
   cadastro (CRECI, região e raio, documentos), carteira e pagamento */
(function () {
  'use strict';
  var App = window.App, $ = App.$, $$ = App.$$, esc = App.esc, ic = App.icon, S = App.store;

  function guard() {
    if (!S.isPro()) { App.go('/ativar-profissional', true); return false; }
    if (S.mode !== 'pro') S.setMode('pro');
    return true;
  }
  var UNLOCK_STATUS = { unlocked: 'Novo', contacted: 'Em contato', hired: 'Fechou negócio', lost: 'Não fechou' };
  var REPORT_REASONS = { contato_invalido: 'Telefone ou e-mail inválido', duplicado: 'Lead duplicado', fraude: 'Dados falsos ou fraude', outro: 'Outro motivo' };
  var REPORT_STATUS = { aberta: ['Denúncia em análise', 'warning'], procedente: ['Denúncia procedente', 'success'], improcedente: ['Denúncia não procedente', 'muted'] };
  var CLASS_LABEL = { quente: 'Quente', medio: 'Médio', frio: 'Frio' };

  /** Selo da classe: quente (vermelho), médio (âmbar), frio (azul), Premium (dourado) */
  App.classBadge = function (l) {
    var k = l.is_premium ? 'premium' : (l.classification || 'frio');
    return '<span class="cls cls-' + k + '">' + ic(l.is_premium ? 'crown' : k === 'quente' ? 'flame' : k === 'medio' ? 'thermometer' : 'snowflake', 'ic-sm') + esc(l.class_label || CLASS_LABEL[k] || k) + '</span>';
  };
  function feats(l) {
    var f = [];
    if (l.bedrooms !== null && l.bedrooms !== undefined) f.push(ic('bed-double', 'ic-sm') + l.bedrooms);
    if (l.parking !== null && l.parking !== undefined) f.push(ic('car', 'ic-sm') + l.parking);
    if (l.area_m2) f.push(ic('ruler', 'ic-sm') + l.area_m2 + ' m²');
    return f.length ? '<span class="feats">' + f.join('') + '</span>' : '';
  }
  /** Tabela "quanto custa cada lead": sóbria, uma linha por classificação, moedas e reais */
  App.costTable = function (co, compact) {
    var coin = App.coin(), rate = +((S.config && S.config.coin_value_brl) || 1);
    var rows = [['quente', 'Quente', 'Pronto para comprar: entrada definida e prazo curto'], ['medio', 'Médio', 'Planejando a compra para os próximos meses'],
      ['frio', 'Frio', 'Pesquisando, ainda sem prazo definido'], ['premium', 'Premium', 'Perfil forte, com 24 h de exclusividade para o 1º corretor']].filter(function (r) { return co[r[0]]; });
    return '<div class="cost-table' + (compact ? ' compact' : '') + '">' + rows.map(function (r) {
      var v = +co[r[0]] || 0;
      return '<div class="ct-row"><span class="ct-name"><i class="tdot t-' + r[0] + '"></i><span><b>' + r[1] + '</b>' + (compact ? '' : '<small>' + r[2] + '</small>') + '</span></span>' +
        '<span class="ct-val"><b>' + v + ' <em>' + esc(v === 1 ? coin.replace(/s$/, '') : coin) + '</em></b>' + (App.payOn() ? '<small>' + App.money(v * rate).replace(/,00$/, '') + '</small>' : '') + '</span></div>';
    }).join('') + '</div>';
  };
  function leadCard(l) {
    return '<button class="lead' + (l.is_premium ? ' lead-premium' : '') + '" data-go="/p/pedido/' + l.id + '"><div class="lead-top">' + App.typeIcon({ icon: l.icon }, 40) +
      '<div class="flex-1"><div class="row-gap">' + App.classBadge(l) + '<span class="score">' + l.score + ' pts</span></div><b>' + esc(l.category_name) + (l.purpose ? ' · <span class="muted">' + esc(l.purpose) + '</span>' : '') + '</b>' +
      '<small>' + esc(l.price_label) + ' · ' + esc(App.ago(l.created_at)) + '</small></div>' +
      (App.coinsOn() ? '<div class="lead-cost"><b>' + l.coin_cost + '</b><small>' + esc(App.coin()) + '</small></div>' : '') + '</div>' +
      '<div class="lead-meta"><span>' + ic('map-pin') + esc(l.location) + (l.distance_km !== null && l.distance_km !== undefined ? ' · ' + String(l.distance_km).replace('.', ',') + ' km' : '') + '</span>' +
      (l.buyer_location ? '<span>' + ic('house', 'ic-sm') + (l.buyer_same_city ? 'Mora na cidade' : 'Mora em ' + esc(l.buyer_location)) + '</span>' : '') + feats(l) +
      '<span>' + ic('users') + l.contacts_left + ' de ' + l.max_contacts + ' vagas</span></div>' +
      (l.exclusive_label ? '<div class="excl">' + ic('clock', 'ic-sm') + esc(l.exclusive_label) + '</div>' : '') + '</button>';
  }
  App.leadCard = leadCard;

  function checklistBox(c, unlockBlock) {
    if (!c) return '';
    var items = [['CRECI informado', c.creci], ['Região e raio', c.area]].concat((c.docs || []).filter(function (x) { return x.required; }).map(function (x) { return [x.label, x.sent]; }));
    var tone = c.status === 'aprovado' ? 'ok' : c.status === 'pendente' ? 'warn' : 'bad';
    return '<button class="cta-card ' + (tone === 'ok' ? '' : 'warn') + ' mb-3" data-go="/p/cadastro">' + ic(tone === 'ok' ? 'badge-check' : 'id-card') +
      '<div><b>Cadastro: ' + esc(c.status_label) + '</b><small>' + esc(unlockBlock || (c.status === 'aprovado' ? 'CRECI conferido. Você pode desbloquear leads.' : c.reason || '')) + '</small>' +
      (tone !== 'ok' ? '<ul class="mini-checks">' + items.map(function (x) { return '<li class="' + (x[1] ? 'on' : '') + '">' + ic(x[1] ? 'circle-check' : 'circle') + esc(x[0]) + '</li>'; }).join('') + '</ul>' : '') +
      '</div>' + ic('chevron-right') + '</button>';
  }

  /* ---------------- Painel ---------------- */
  App.route('/p/inicio', function () {
    if (!guard()) return;
    var u = S.user || {};
    var view = App.screen({ title: 'Painel', sub: 'Olá, ' + App.firstName(u.name) + '!', tab: '/p/inicio', html: '<div id="pi-body">' + App.loading() + '</div>' });
    var body = $('#pi-body', view);
    Promise.all([App.api('/pro/dashboard'), App.api('/pro/leads', { data: { page: 1, sort: 'score' }, silent: true }).catch(function () { return { data: [] }; })]).then(function (r) {
      var d = r[0].data, leads = (r[1].data || []).slice(0, 3), st = d.stats || {}, co = d.costs || {}, pay = App.coinsOn();
      var kpi = function (go, cls, icon, label, value, sub) {
        return '<button class="kpi-card ' + cls + '"' + (go ? ' data-go="' + go + '"' : '') + '><span class="kpi-ic">' + ic(icon) + '</span><small>' + label + '</small><b>' + value + '</b><em>' + sub + '</em></button>';
      };
      body.innerHTML = checklistBox(d.broker, d.can_unlock ? null : d.unlock_block) +
        '<div class="kpi-grid">' +
        (pay ? kpi('/p/carteira', 'brand', 'coins', 'Saldo', d.balance, esc(App.coin()) + (App.payOn() ? ' · recarregar' : '')) : '') +
        kpi('/p/pedidos', 'blue', 'flame', 'Leads disponíveis', d.available_leads, d.region ? 'raio de ' + d.radius_km + ' km' : 'defina sua região') +
        kpi('/p/contatos', 'green', 'lock-open', 'Meus leads (30 dias)', st.unlocks30 || 0, pay ? (st.spent30 || 0) + ' ' + esc(App.coin()) + ' usadas' : 'desbloqueados') +
        kpi('/p/contatos', 'orange', 'handshake', 'Negócios fechados', st.hired || 0, 'marcados por você') + '</div>' +
        ((d.banners || []).length ? '<div class="stack mt-3">' + d.banners.map(App.bannerStrip).join('') + '</div>' : '') +
        (App.propsOn() ? '<button class="list-item card mt-3 pl-entry" data-go="/p/interessados"><span class="li-ic">' + ic('heart-handshake') + '</span><span class="li-tx"><b>Leads de imóveis</b><small>Pessoas interessadas em imóveis: desbloqueie com ' + esc(App.coin()) + '</small></span>' + ic('chevron-right', 'muted') + '</button>' : '') +
        (pay ? '<div class="section-title">Custo por lead</div>' + App.costTable(co, true) + '<p class="hint mt-2">O custo acima é o do 1º corretor; o 2º e o 3º pagam menos. O 1º também pode comprar com exclusividade.</p>' : '') +
        '<div class="section-title row-between"><span>Melhores leads para você</span><button class="link-more" data-go="/p/pedidos">Ver todos' + ic('chevron-right', 'ic-sm') + '</button></div>' +
        (leads.length ? '<div class="stack">' + leads.map(leadCard).join('') + '</div>' : '<div class="card"><p class="hint center">Nenhum lead na sua região agora. Confira sua região e o raio no cadastro.</p></div>') +
        '<div class="section-title">Sua região</div><button class="list-item card" data-go="/p/cadastro"><span class="li-ic">' + ic('map-pinned') + '</span><span class="li-tx"><b>' + esc(d.region || 'Região não definida') + '</b><small>Raio de ' + d.radius_km + ' km</small></span>' + ic('chevron-right', 'muted') + '</button>';
      App.paintIcons(body);
    }).catch(function (e) { body.innerHTML = App.errorBox(e); App.paintIcons(body); });
    view.addEventListener('click', function (e) { var l = e.target.closest('[data-link]'); if (l) App.openLink(l.dataset.target, l.dataset.link); });
  });

  /* ---------------- Leads disponíveis ---------------- */
  var F0 = { cls: '', sort: 'recent', category_id: '', timeline: '', price_from: '', price_to: '', region: '' };
  var filters = Object.assign({}, F0, App.LS.get('lead_filters_ghl', {}));
  function extraCount() { return ['category_id', 'timeline', 'price_from', 'price_to', 'region'].filter(function (k) { return filters[k]; }).length; }
  App.route('/p/pedidos', function () {
    if (!guard()) return;
    var CLS = [['', 'Todos'], ['quente', 'Quentes'], ['medio', 'Médios'], ['frio', 'Frios'], ['premium', 'Premium']];
    var SORT = [['recent', 'Recentes'], ['score', 'Maior nota'], ['distance', 'Mais perto']].concat(App.coinsOn() ? [['cheap', 'Menor custo']] : []);
    var view = App.screen({ title: 'Leads', tab: '/p/pedidos', html:
      '<div id="pd-block"></div>' +
      '<div class="chips scroll-x mb-2">' + CLS.map(function (c) { return '<button class="chip' + (filters.cls === c[0] ? ' is-active' : '') + '" data-cls="' + c[0] + '">' + c[1] + '</button>'; }).join('') + '</div>' +
      '<div class="chips scroll-x mb-3">' + SORT.map(function (s) { return '<button class="chip' + (filters.sort === s[0] ? ' is-active' : '') + '" data-sort="' + s[0] + '">' + s[1] + '</button>'; }).join('') +
      '<span class="chip-sep"></span><button class="chip" id="pd-more-f">' + ic('sliders-horizontal', 'ic-sm') + ' Filtros' + (extraCount() ? ' (' + extraCount() + ')' : '') + '</button></div>' +
      '<div id="pd-list">' + App.loading() + '</div>' });
    var page = 1, list = $('#pd-list', view);
    App.api('/pro/dashboard', { silent: true }).then(function (j) {
      if (!j.data.can_unlock) { $('#pd-block', view).innerHTML = checklistBox(j.data.broker, j.data.unlock_block); App.paintIcons($('#pd-block', view)); }
    }).catch(function () {});
    function query() {
      return { class: filters.cls === 'premium' ? '' : filters.cls, premium: filters.cls === 'premium' ? 1 : '', sort: filters.sort, category_id: filters.category_id, timeline: filters.timeline,
        price_from: App.digits(filters.price_from), price_to: App.digits(filters.price_to), region: filters.region, page: page };
    }
    function load(more) {
      if (!more) { page = 1; list.innerHTML = App.loading(); }
      App.api('/pro/leads', { data: query() }).then(function (j) {
        var html = j.data.map(leadCard).join('');
        if (!more) list.innerHTML = j.data.length ? '<div class="stack" id="pd-items">' + html + '</div>' : App.empty('inbox', 'Nenhum lead com esses filtros', 'Novos compradores da sua região aparecem aqui. Confira a região e o raio no seu cadastro.', '<button class="btn btn-outline mt-3" data-go="/p/cadastro">' + ic('map-pinned') + ' Minha região</button>');
        else $('#pd-items', view).insertAdjacentHTML('beforeend', html);
        var mb = $('#pd-next', view); if (mb) mb.remove();
        if (j.meta && j.meta.page < j.meta.pages) list.insertAdjacentHTML('beforeend', '<button class="btn btn-outline btn-block mt-3" id="pd-next">Carregar mais</button>');
        App.paintIcons(list);
      }).catch(function (e) { if (!more) { list.innerHTML = App.errorBox(e, true); App.paintIcons(list); } });
    }
    function save() { App.LS.set('lead_filters_ghl', filters); }
    view.addEventListener('click', function (e) {
      var c = e.target.closest('[data-cls]'), s = e.target.closest('[data-sort]');
      if (c || s) {
        if (c) filters.cls = c.dataset.cls; else filters.sort = s.dataset.sort;
        save();
        $$(c ? '[data-cls]' : '[data-sort]', view).forEach(function (x) { x.classList.toggle('is-active', x === (c || s)); });
        load(); return;
      }
      if (e.target.closest('#pd-more-f')) { moreFilters(); return; }
      if (e.target.closest('#pd-next')) { page++; load(true); return; }
      if (e.target.closest('[data-retry]')) load();
    });
    function moreFilters() {
      App.leadOptions().then(function (o) {
        var tl = (o.fields.timeline || {}).options || [];
        var s = App.sheet({ title: 'Filtros', html:
          '<form id="ff"><div class="field"><label>Tipo de imóvel</label><select class="input" name="category_id"><option value="">Todos</option>' + (o.property_types || []).map(function (t) { return '<option value="' + t.id + '"' + (String(filters.category_id) === String(t.id) ? ' selected' : '') + '>' + esc(t.name) + '</option>'; }).join('') + '</select></div>' +
          '<div class="field"><label>Prazo de compra</label><select class="input" name="timeline"><option value="">Qualquer</option>' + tl.map(function (t) { return '<option value="' + esc(t.value) + '"' + (filters.timeline === t.value ? ' selected' : '') + '>' + esc(t.label) + '</option>'; }).join('') + '</select></div>' +
          '<label class="label-s">Faixa de preço (R$)</label><div class="grid-2"><div class="field"><input class="input" name="price_from" inputmode="numeric" placeholder="De" value="' + esc(filters.price_from) + '"></div><div class="field"><input class="input" name="price_to" inputmode="numeric" placeholder="Até" value="' + esc(filters.price_to) + '"></div></div>' +
          '<div class="field"><label>Bairro ou cidade</label><input class="input" name="region" value="' + esc(filters.region) + '" placeholder="Ex.: Pinheiros"></div>' +
          '<div class="wiz-nav"><button class="btn btn-outline" type="button" id="ff-clear">Limpar</button><button class="btn btn-primary flex-1" type="submit">Aplicar</button></div></form>' });
        var f = $('#ff', s.el);
        ['price_from', 'price_to'].forEach(function (k) { f[k].addEventListener('input', function () { f[k].value = App.moneyMask(f[k].value); }); });
        $('#ff-clear', s.el).addEventListener('click', function () { ['category_id', 'timeline', 'price_from', 'price_to', 'region'].forEach(function (k) { filters[k] = ''; }); save(); s.close(); App.render(); });
        f.addEventListener('submit', function (e) {
          e.preventDefault();
          ['category_id', 'timeline', 'price_from', 'price_to', 'region'].forEach(function (k) { filters[k] = f[k].value.trim(); });
          save(); s.close(); App.render();
        });
      }).catch(function () {});
    }
    load();
  });

  /* ---------------- Lead ---------------- */
  App.route('/p/pedido/:id', function (p) {
    if (!guard()) return;
    var view = App.screen({ title: 'Lead', back: true, noTabs: true, html: App.loading() });
    function load() {
      App.api('/pro/leads/' + p.id).then(function (j) { draw(j.data); }).catch(function (e) { view.innerHTML = App.errorBox(e); App.paintIcons(view); });
    }
    function draw(l) {
      $('#topbar .tb-title b').textContent = l.category_name + ' #' + l.code;
      var pay = App.coinsOn() && l.coin_cost > 0, enough = !pay || l.balance >= l.coin_cost;
      var h = '<div class="card' + (l.is_premium ? ' lead-premium' : '') + '"><div class="lead-top">' + App.typeIcon({ icon: l.icon }, 44) + '<div class="flex-1"><div class="row-gap">' + App.classBadge(l) + '<span class="score">' + l.score + ' pts</span>' + (l.is_research ? '<span class="pill">Pesquisando</span>' : '') + '</div>' +
        '<b>' + esc(l.category_name) + (l.purpose ? ' · ' + esc(l.purpose) : '') + '</b><small>' + esc(App.ago(l.created_at)) + '</small></div></div>' +
        '<div class="lead-meta mt-3"><span>' + ic('map-pin') + esc(l.location) + '</span>' + (l.distance_km !== null ? '<span>' + ic('navigation') + String(l.distance_km).replace('.', ',') + ' km de você</span>' : '') +
        '<span>' + ic('banknote') + esc(l.price_label) + '</span>' + feats(l) +
        '<span>' + ic('users') + l.contacts_left + ' de ' + l.max_contacts + ' vagas</span>' + (l.expires_label ? '<span>' + ic('hourglass') + esc(l.expires_label) + '</span>' : '') + '</div></div>' +
        (l.exclusive_label ? '<div class="info-box excl-box">' + ic('crown') + '<p><b>Lead Premium.</b> ' + esc(l.exclusive_label) + '. Depois disso fica disponível para os demais corretores.</p></div>'
          : l.is_premium && !l.unlocked ? '<div class="info-box excl-box">' + ic('crown') + '<p><b>Lead Premium.</b> O 1º corretor a desbloquear tem exclusividade de 24 h.</p></div>' : '') +
        '<div class="section-title">Perfil do comprador</div><div class="card">' +
        (l.client_first_name ? '<div class="kv"><span>Nome</span><b>' + esc(l.client_first_name) + '</b></div>' : '') +
        (l.buyer_location ? '<div class="kv"><span>Mora em</span><b>' + esc(l.buyer_location) + (l.buyer_same_city ? ' (mesma cidade)' : '') + '</b></div>' : '') +
        (l.details || []).map(function (x) { return '<div class="kv"><span>' + esc(x.label) + '</span><b>' + esc(x.value) + '</b></div>'; }).join('') +
        (l.answers || []).map(function (a) { return '<div class="kv"><span>' + esc(a.question) + '</span><b>' + esc(a.answer) + '</b></div>'; }).join('') +
        '<div class="kv"><span>Corretores que podem receber</span><b>Até ' + l.max_contacts + '</b></div>' +
        (l.active_days ? '<div class="kv"><span>Quer contatos por</span><b>' + l.active_days + ' dias</b></div>' : '') +
        (l.description ? '<div class="kv col"><span>Observações</span><p>' + esc(l.description) + '</p></div>' : '') + '</div>';
      if (l.unlocked && l.contact) {
        var c = l.contact, un = l.unlock || {};
        h += '<div class="section-title">Contato do comprador</div><div class="card contact ok">' +
          '<div class="lead-top">' + App.avatar(c.name, null, 46) + '<div class="flex-1"><b>' + esc(c.name) + '</b><small>Você é o ' + un.position + 'º corretor' + (c.prefers_whatsapp ? ' · prefere WhatsApp' : ' · prefere e-mail') + '</small></div></div>' +
          (c.phone ? '<div class="kv"><span>' + ic('phone', 'ic-sm') + ' Telefone</span><b>' + esc(App.phoneFmt(c.phone)) + '</b></div>' : '') +
          (c.email ? '<div class="kv"><span>' + ic('mail', 'ic-sm') + ' E-mail</span><b>' + esc(c.email) + '</b></div>' : '') +
          (un.exclusive_until ? '<div class="kv"><span>' + ic('crown', 'ic-sm') + ' Exclusivo até</span><b>' + esc(App.date(un.exclusive_until, true)) + '</b></div>' : '') +
          '<div class="pc-actions mt-3">' + (c.phone ? '<button class="btn btn-outline" data-external="tel:+55' + esc(App.digits(c.phone)) + '">' + ic('phone') + ' Ligar</button>' : '') +
          (c.whatsapp_link ? '<button class="btn btn-success" data-external="' + esc(c.whatsapp_link) + '">' + ic('message-circle') + ' WhatsApp</button>' : '') +
          (c.email ? '<button class="btn btn-outline" data-external="mailto:' + esc(c.email) + '">' + ic('mail') + ' E-mail</button>' : '') + '</div>' +
          '<div class="field mt-3"><label>Andamento</label><select class="input" id="ld-st">' + Object.keys(UNLOCK_STATUS).map(function (k) { return '<option value="' + k + '"' + (un.status === k ? ' selected' : '') + '>' + UNLOCK_STATUS[k] + '</option>'; }).join('') + '</select></div></div>' +
          (l.report ? '<div class="card mt-3">' + App.statusPill((REPORT_STATUS[l.report.status] || [l.report.status])[0], (REPORT_STATUS[l.report.status] || [0, 'muted'])[1]) +
            '<small class="muted d-block mt-1">' + esc(REPORT_REASONS[l.report.reason] || l.report.reason) + (l.report.refunded_coins ? ' · ' + l.report.refunded_coins + ' ' + esc(App.coin()) + ' devolvidas' : '') + (l.report.admin_note ? ' · ' + esc(l.report.admin_note) : '') + '</small></div>'
            : l.can_report ? '<button class="btn btn-ghost btn-block mt-3 text-danger" id="ld-report">' + ic('flag') + ' Denunciar lead (contato inválido, duplicado, fraude)</button>' : '');
      } else {
        h += '<div class="card contact locked"><div class="lead-top"><span class="avatar blur" style="width:46px;height:46px">??</span><div class="flex-1"><b class="blur-text">Nome do comprador</b><small class="blur-text">(11) 9 9999-9999</small></div>' + ic('lock') + '</div>' +
          '<p class="hint mt-2">Desbloqueie para ver nome, telefone, WhatsApp e e-mail. Você será o ' + l.next_position + 'º de no máximo ' + l.max_contacts + ' corretores.</p></div>';
        if (!l.can_unlock) {
          h += '<div class="warn-box mt-3">' + ic(l.exclusive ? 'crown' : 'lock') + '<p>' + esc(l.unlock_block || 'Este lead não pode ser desbloqueado agora.') + '</p></div>' +
            (l.exclusive ? '' : '<button class="btn btn-outline btn-block mt-2" data-go="/p/cadastro">' + ic('id-card') + ' Ver meu cadastro</button>');
        } else {
          h += '<div class="unlock-bar">' + (pay ? '<div class="row-between"><span>Custo (' + l.next_position + 'º corretor): <b>' + l.coin_cost + ' ' + esc(App.coin()) + '</b></span><span class="muted">Seu saldo: <b class="' + (enough ? '' : 'text-danger') + '">' + l.balance + '</b></span></div>' : '') +
            (enough ? '<button class="btn btn-primary btn-lg btn-block mt-2" id="ld-unlock">' + ic('lock-open') + ' Desbloquear contato</button>' +
              (l.exclusive_cost && l.balance >= l.exclusive_cost ? '<button class="btn btn-outline btn-block mt-2 pl-excl" id="ld-excl">' + ic('crown') + ' Comprar com exclusividade · ' + l.exclusive_cost + ' ' + esc(App.coin()) + '</button>' : '')
              : App.payOn() ? '<button class="btn btn-dark btn-lg btn-block mt-2" data-go="/p/carteira">' + ic('coins') + ' Fazer uma recarga</button>'
              : '<p class="hint center mt-2">Saldo insuficiente para desbloquear este lead.</p>') + '</div>';
        }
      }
      view.innerHTML = h;
      App.paintIcons(view);
      var ub = $('#ld-unlock', view);
      if (ub) ub.addEventListener('click', function () {
        App.confirm({ title: 'Desbloquear este lead?', okText: 'Desbloquear' + (pay ? ' por ' + l.coin_cost : ''),
          message: (pay ? 'Serão debitadas ' + l.coin_cost + ' ' + App.coin() + ' do seu saldo (' + l.balance + '). ' : '') + (l.is_premium && l.next_position === 1 ? 'Lead Premium: você terá 24 h de exclusividade. ' : '') + 'O contato fica liberado para sempre.' }).then(function (ok) {
          if (!ok) return;
          App.busy(ub, App.api('/pro/leads/' + l.id + '/unlock', { method: 'POST' })).then(function (j) { App.toast(j.message || 'Contato liberado!', 'success'); draw(j.data); }).catch(function () {});
        });
      });
      var xb = $('#ld-excl', view);
      if (xb) xb.addEventListener('click', function () {
        App.confirm({ title: 'Comprar com exclusividade?', okText: 'Comprar por ' + l.exclusive_cost,
          message: 'Serão debitadas ' + l.exclusive_cost + ' ' + App.coin() + ' e nenhum outro corretor poderá desbloquear este lead.' }).then(function (ok) {
          if (!ok) return;
          App.busy(xb, App.api('/pro/leads/' + l.id + '/unlock', { method: 'POST', data: { exclusive: 1 } })).then(function (j) { App.toast(j.message || 'Contato liberado!', 'success'); draw(j.data); }).catch(function () {});
        });
      });
      var st = $('#ld-st', view);
      if (st) st.addEventListener('change', function () {
        App.api('/pro/unlocked/' + l.unlock.id, { method: 'PUT', data: { status: st.value } }).then(function (j) { App.toast(j.message || 'Atualizado.', 'success'); }).catch(function () {});
      });
      var rb = $('#ld-report', view);
      if (rb) rb.addEventListener('click', function () { App.reportLead(l.unlock.id).then(function (ok) { if (ok) load(); }); });
    }
    load();
  });

  /** Denúncia de lead -> Promise(bool enviado) */
  App.reportLead = function (unlockId) {
    return new Promise(function (resolve) {
      var sent = false;
      var s = App.sheet({ title: 'Denunciar lead', onClose: function () { resolve(sent); }, html:
        '<p class="muted mb-3">A equipe analisa. Se a denúncia for procedente, as ' + esc(App.coin()) + ' voltam para o seu saldo.</p><div class="options">' +
        Object.keys(REPORT_REASONS).map(function (k, n) { return '<label class="option"><input type="radio" name="rr" value="' + k + '"' + (n === 0 ? ' checked' : '') + '><span>' + esc(REPORT_REASONS[k]) + '</span></label>'; }).join('') +
        '</div><textarea class="input mt-3" id="rr-d" rows="3" maxlength="1000" placeholder="Detalhes (obrigatório em Outro motivo)"></textarea>' +
        '<button class="btn btn-danger btn-block mt-3" id="rr-ok">' + ic('flag') + ' Enviar denúncia</button>' });
      App.paintIcons(s.el);
      $('#rr-ok', s.el).addEventListener('click', function () {
        var reason = $('[name=rr]:checked', s.el).value, det = $('#rr-d', s.el).value.trim();
        if (reason === 'outro' && det.length < 10) { App.toast('Descreva o problema.', 'error'); return; }
        App.busy(this, App.api('/pro/unlocked/' + unlockId + '/report', { method: 'POST', data: { reason: reason, details: det } })).then(function (j) {
          sent = true; App.toast(j.message || 'Denúncia enviada.', 'success'); s.close();
        }).catch(function () {});
      });
    });
  };

  /* ---------------- Meus leads (desbloqueados) ---------------- */
  App.route('/p/contatos', function () {
    if (!guard()) return;
    var st = '';
    var view = App.screen({ title: 'Meus leads', tab: '/p/contatos', html:
      '<div class="chips scroll-x mb-3">' + [['', 'Todos']].concat(Object.keys(UNLOCK_STATUS).map(function (k) { return [k, UNLOCK_STATUS[k]]; })).map(function (s, i) {
        return '<button class="chip' + (i === 0 ? ' is-active' : '') + '" data-st="' + s[0] + '">' + s[1] + '</button>';
      }).join('') + '</div><div id="ct-list">' + App.loading() + '</div>' });
    var list = $('#ct-list', view);
    function load() {
      list.innerHTML = App.loading();
      App.api('/pro/unlocked', { data: { status: st } }).then(function (j) {
        list.innerHTML = j.data.length ? '<div class="stack">' + j.data.map(function (c) {
          var wa = c.contact_phone ? 'https://wa.me/55' + App.digits(c.contact_phone) : '';
          var rs = c.report_status ? REPORT_STATUS[c.report_status] : null;
          return '<div class="card contact-card"><div class="row-between" data-go="/p/pedido/' + c.id + '"><div><div class="row-gap">' + App.classBadge(c) + '<span class="pill">' + c.position + 'º</span>' + (rs ? App.statusPill(rs[0], rs[1]) : '') + '</div>' +
            '<b class="d-block mt-1">' + esc(c.contact_name) + '</b><small class="muted d-block">' + esc(c.category_name) + ' · ' + esc(c.location || '') + ' · ' + esc(c.price_label) + '</small></div>' + ic('chevron-right', 'muted') + '</div>' +
            '<small class="muted">Desbloqueado ' + esc(App.ago(c.unlocked_at)) + (App.coinsOn() && c.coins_spent ? ' · ' + c.coins_spent + ' ' + esc(App.coin()) : '') + '</small>' +
            '<div class="pc-actions mt-2">' + (c.contact_phone ? '<button class="btn btn-outline btn-sm" data-external="tel:+55' + esc(App.digits(c.contact_phone)) + '">' + ic('phone') + ' Ligar</button><button class="btn btn-success btn-sm" data-external="' + esc(wa) + '">' + ic('message-circle') + ' WhatsApp</button>' : '') +
            (c.contact_email ? '<button class="btn btn-outline btn-sm" data-external="mailto:' + esc(c.contact_email) + '">' + ic('mail') + '</button>' : '') +
            '<select class="input input-sm" data-unlock="' + c.unlock_id + '">' + Object.keys(UNLOCK_STATUS).map(function (k) { return '<option value="' + k + '"' + (c.unlock_status === k ? ' selected' : '') + '>' + UNLOCK_STATUS[k] + '</option>'; }).join('') + '</select></div></div>';
        }).join('') + '</div>' : App.empty('contact-round', st ? 'Nenhum lead com esse andamento' : 'Nenhum lead desbloqueado', 'Quando você desbloquear um lead, o contato do comprador fica guardado aqui.');
        App.paintIcons(list);
      }).catch(function (e) { list.innerHTML = App.errorBox(e); App.paintIcons(list); });
    }
    view.addEventListener('click', function (e) {
      var b = e.target.closest('[data-st]'); if (!b) return;
      st = b.dataset.st; $$('[data-st]', view).forEach(function (x) { x.classList.toggle('is-active', x === b); }); load();
    });
    view.addEventListener('change', function (e) {
      var s = e.target.closest('[data-unlock]'); if (!s) return;
      App.api('/pro/unlocked/' + s.dataset.unlock, { method: 'PUT', data: { status: s.value } }).then(function (j) { App.toast(j.message || 'Atualizado.', 'success'); }).catch(function () {});
    });
    load();
  });

  /* ---------------- Cadastro do corretor: CRECI, região e raio, documentos ---------------- */
  App.route('/p/perfil', function () { App.go('/p/cadastro', true); });
  App.route('/p/cadastro', function (p, q) {
    if (!guard()) return;
    var view = App.screen({ title: 'Meu cadastro', back: !q.novo, noTabs: !!q.novo, html: App.loading() });
    var ST_TONE = { aprovado: 'success', pendente: 'warning', rejeitado: 'danger', suspenso: 'dark' };
    var DOC_ST = { enviado: ['Em análise', 'warning'], aceito: ['Aceito', 'success'], recusado: ['Recusado', 'danger'] };
    function load() {
      Promise.all([App.api('/pro/broker'), App.leadOptions().catch(function () { return { ufs: [] }; })]).then(function (r) {
        var b = r[0].data, c = b.checklist || {}, ufs = r[1].ufs || (S.config && S.config.ufs) || [];
        var ufSel = function (name, val) { return '<select class="input" name="' + name + '"><option value=""></option>' + ufs.map(function (u) { return '<option' + (val === u ? ' selected' : '') + '>' + u + '</option>'; }).join('') + '</select>'; };
        view.innerHTML = (q.novo ? '<div class="success-box">' + ic('party-popper') + '<div><b>Modo corretor ativado!</b><small>Complete os 3 passos abaixo. Você já pode ver os leads enquanto a equipe confere o CRECI.</small></div></div>' : '') +
          '<div class="card"><div class="row-between"><b>Situação do cadastro</b>' + App.statusPill(c.status_label, ST_TONE[c.status]) + '</div>' +
          (c.reason ? '<p class="muted mt-2">' + esc(c.reason) + '</p>' : '') +
          (c.status === 'pendente' ? '<p class="hint mt-2">' + (c.submitted ? 'Documentos enviados. A equipe confere e você recebe um aviso.' : 'Informe o CRECI, a região e envie a frente e o verso da carteira do CRECI.') + '</p>' : '') + '</div>' +
          '<div class="section-title">1. CRECI</div><form class="card" id="bc-creci"><div class="grid-uf"><div class="field"><label>UF</label>' + ufSel('creci_uf', b.creci_uf) + '</div>' +
          '<div class="field"><label>Número do CRECI</label><input class="input" name="creci" value="' + esc(b.creci || '') + '" placeholder="Ex.: 123456-F"></div></div>' +
          '<div class="field"><label>Validade <small class="muted">(opcional)</small></label><input class="input" type="date" name="creci_valid_until" value="' + esc(b.creci_valid_until || '') + '"></div>' +
          '<button class="btn btn-primary btn-block" type="submit">' + ic('save') + ' Salvar CRECI</button></form>' +
          '<div class="section-title">2. Região onde atua</div><form class="card" id="bc-area">' +
          '<div class="field"><label>CEP do centro da sua região <small class="muted">(ou preencha abaixo)</small></label><input class="input" name="cep" inputmode="numeric" maxlength="9" value="' + esc(b.cep ? App.cepFmt(b.cep) : '') + '" placeholder="00000-000"></div>' +
          '<div class="grid-uf"><div class="field"><label>UF</label>' + ufSel('state', b.state) + '</div><div class="field"><label>Cidade</label><input class="input" name="city" value="' + esc(b.city || '') + '"></div></div>' +
          '<div class="field"><label>Bairro ou região</label><input class="input" name="region" value="' + esc(b.neighborhood || '') + '" placeholder="Ex.: Pinheiros"></div>' +
          '<label class="label-s">Raio de atuação</label><div class="chips">' + (b.radius_options || [5, 10, 15]).map(function (km) {
            return '<label class="chip-radio"><input type="radio" name="radius_km" value="' + km + '"' + (+b.radius_km === +km ? ' checked' : '') + '><span>' + km + ' km</span></label>';
          }).join('') + '</div>' + (b.region ? '<p class="hint mt-2">' + ic('map-pin', 'ic-sm') + ' Atual: ' + esc(b.region) + ' · ' + b.radius_km + ' km</p>' : '') +
          '<button class="btn btn-primary btn-block mt-3" type="submit">' + ic('save') + ' Salvar região</button></form>' +
          '<div class="section-title">3. Documentos</div><div class="list card-list">' + (c.docs || []).map(function (dk) {
            var cur = (b.documents || []).filter(function (x) { return x.kind === dk.kind; })[0], ds = cur ? DOC_ST[cur.status] : null;
            return '<label class="list-item doc-item"><span class="li-ic">' + ic(cur ? 'file-check' : 'file-up') + '</span><span class="li-tx"><b>' + esc(dk.label) + (dk.required ? '' : ' <small class="muted">(opcional)</small>') + '</b>' +
              '<small>' + (cur ? esc(cur.original_name || '') + ' · ' + esc(App.date(cur.created_at)) : 'Foto ou PDF, até 8 MB') + '</small></span>' + (ds ? App.statusPill(ds[0], ds[1]) : '<span class="pill pill-brand">Enviar</span>') +
              '<input type="file" accept="image/*,application/pdf" data-kind="' + esc(dk.kind) + '" hidden></label>';
          }).join('') + '</div><p class="hint mt-2">' + ic('lock', 'ic-sm') + ' Os documentos ficam em área privada; só a equipe de aprovação vê.</p>' +
          '<div class="list card-list mt-3"><button class="list-item" data-go="/conta/dados"><span class="li-ic">' + ic('user-pen') + '</span><span class="li-tx"><b>Nome, foto e contato</b></span>' + ic('chevron-right', 'muted') + '</button></div>' +
          (q.novo ? '<button class="btn btn-primary btn-lg btn-block mt-4" data-go="/p/inicio">' + ic('flame') + ' Ver leads da minha região</button>' : '');
        App.paintIcons(view);
        bind();
      }).catch(function (e) { view.innerHTML = App.errorBox(e); App.paintIcons(view); });
    }
    function bind() {
      var fc = $('#bc-creci', view), fa = $('#bc-area', view);
      fc.addEventListener('submit', function (e) {
        e.preventDefault();
        App.busy($('button[type=submit]', fc), App.api('/pro/creci', { method: 'PUT', data: { creci: fc.creci.value, creci_uf: fc.creci_uf.value, creci_valid_until: fc.creci_valid_until.value } }))
          .then(function (j) { App.toast(j.message || 'CRECI salvo.', 'success'); load(); }).catch(function () {});
      });
      fa.cep.addEventListener('input', function () { fa.cep.value = App.cepFmt(fa.cep.value); });
      fa.addEventListener('submit', function (e) {
        e.preventDefault();
        var r = $('[name=radius_km]:checked', fa);
        if (!r) { App.toast('Escolha o raio.', 'error'); return; }
        var cep = App.digits(fa.cep.value);
        if (cep && cep.length !== 8) { App.toast('CEP incompleto.', 'error'); return; }
        App.busy($('button[type=submit]', fa), App.api('/pro/area', { method: 'PUT', data: { cep: cep, city: fa.city.value, state: fa.state.value, region: fa.region.value, radius_km: +r.value } }))
          .then(function (j) { App.toast(j.message || 'Região salva.', 'success'); load(); }).catch(function () {});
      });
      $$('[data-kind]', view).forEach(function (inp) {
        inp.addEventListener('change', function () {
          var file = inp.files[0]; if (!file) return;
          if (file.size > 8 * 1024 * 1024) { App.toast('Arquivo maior que 8 MB.', 'error'); return; }
          var fd = new FormData(); fd.append('kind', inp.dataset.kind); fd.append('file', file);
          App.toast('Enviando documento...');
          App.api('/pro/documents', { method: 'POST', data: fd, timeout: 60000 }).then(function (j) { App.toast(j.message || 'Documento enviado.', 'success'); load(); }).catch(function () {});
        });
      });
    }
    load();
  });

  /* ---------------- Carteira (recargas) ---------------- */
  App.route('/p/carteira', function () {
    if (!guard()) return;
    if (!App.coinsOn()) { App.go('/p/pedidos', true); return; }
    var buy = App.payOn();
    var view = App.screen({ title: buy ? 'Carteira' : 'Saldo', tab: '/p/carteira', html: App.loading() });
    Promise.all([App.api('/pro/wallet'), buy ? App.api('/packages') : Promise.resolve({ data: [], methods: [] })]).then(function (r) {
      var w = r[0].data, pk = r[1], co = w.costs || {};
      var TX = { purchase: ['plus-circle', 'Recarga'], unlock: ['lock-open', 'Desbloqueio'], bonus: ['gift', 'Bônus'], refund: ['undo-2', 'Devolução'], adjust: ['shield', 'Ajuste'], referral: ['users', 'Indicação'] };
      view.innerHTML = '<div class="balance-card"><small>Seu saldo</small><b>' + w.balance + ' <span>' + esc(App.coin()) + '</span></b><p>Lead quente ' + (co.quente || 0) + ' · médio ' + (co.medio || 0) + ' · frio ' + (co.frio || 0) + ' · Premium ' + (co.premium || 0) + ' ' + esc(App.coin()) + '.</p></div>' +
        (pk.data.length ? '<div class="section-title">Fazer uma recarga</div>' : '') + '<div class="packages">' + pk.data.map(function (p) {
          var total = p.coins + (p.bonus_coins || 0);
          return '<button class="package' + (p.highlight ? ' hl' : '') + '" data-pkg="' + p.id + '">' + (p.highlight ? '<em class="pill pill-brand">Mais escolhido</em>' : '') +
            '<b>' + esc(p.name) + '</b><span class="pk-coins">' + total + ' ' + esc(App.coin()) + '</span>' + (p.bonus_coins ? '<small>' + p.coins + ' + ' + p.bonus_coins + ' de bônus</small>' : '<small>' + esc(p.description || '') + '</small>') +
            '<span class="pk-price">' + App.money(p.price) + '</span></button>';
        }).join('') + '</div>' +
        (w.payments && w.payments.length ? '<div class="section-title">Pagamentos</div><div class="list card-list">' + w.payments.slice(0, 5).map(function (p) {
          var st = { paid: ['Pago', 'pill-success'], pending: ['Aguardando', 'pill-brand'], overdue: ['Vencido', 'pill-danger'], cancelled: ['Cancelado', ''], refunded: ['Estornado', ''] }[p.status] || [p.status, ''];
          return '<button class="list-item" ' + (p.status === 'pending' ? 'data-go="/p/pagamento/' + p.id + '"' : '') + '><span class="li-ic">' + ic(p.method === 'pix' ? 'qr-code' : 'credit-card') + '</span><span class="li-tx"><b>' + esc(p.description) + '</b><small>' + App.money(p.amount) + ' · ' + esc(App.date(p.created_at)) + '</small></span><span class="pill ' + st[1] + '">' + st[0] + '</span></button>';
        }).join('') + '</div>' : '') +
        '<div class="section-title">Extrato</div>' + (w.transactions.length ? '<div class="list card-list">' + w.transactions.map(function (t) {
          var x = TX[t.type] || ['circle', t.type];
          return '<div class="list-item"><span class="li-ic">' + ic(x[0]) + '</span><span class="li-tx"><b>' + esc(t.description || x[1]) + '</b><small>' + esc(App.date(t.created_at, true)) + '</small></span><b class="' + (t.amount > 0 ? 'text-success' : '') + '">' + (t.amount > 0 ? '+' : '') + t.amount + '</b></div>';
        }).join('') + '</div>' : '<p class="hint">Sem movimentações ainda.</p>');
      App.paintIcons(view);
      $$('[data-pkg]', view).forEach(function (b) {
        b.addEventListener('click', function () { checkout(pk.data.filter(function (x) { return String(x.id) === b.dataset.pkg; })[0], pk.methods || ['pix']); });
      });
    }).catch(function (e) { view.innerHTML = App.errorBox(e); App.paintIcons(view); });
  });

  function checkout(pkg, methods) {
    var u = S.user || {};
    var label = { pix: ['qr-code', 'Pix', 'Aprovação na hora'], card: ['credit-card', 'Cartão de crédito', 'Pagamento seguro no Asaas'], boleto: ['receipt-text', 'Boleto', 'Compensa em até 2 dias úteis'] };
    var s = App.sheet({ title: pkg.name + ' · ' + App.money(pkg.price), html:
      '<p class="muted mb-3">' + (pkg.coins + (pkg.bonus_coins || 0)) + ' ' + esc(App.coin()) + ' creditadas assim que o pagamento for confirmado.</p>' +
      '<div class="options">' + methods.map(function (m, i) { var l = label[m] || ['wallet', m, '']; return '<label class="option"><input type="radio" name="pm" value="' + m + '"' + (i === 0 ? ' checked' : '') + '><span>' + ic(l[0]) + ' <b>' + l[1] + '</b> <small class="muted">' + l[2] + '</small></span></label>'; }).join('') + '</div>' +
      '<div class="field mt-3"><label>CPF ou CNPJ do pagador</label><input class="input" id="ck-doc" inputmode="numeric" value="' + esc(u.cpf_cnpj || '') + '"><small class="hint">Exigido pelo banco para emitir a cobrança.</small></div>' +
      '<button class="btn btn-primary btn-lg btn-block mt-3" id="ck-go">Gerar pagamento</button>' });
    App.paintIcons(s.el);
    $('#ck-go', s.el).addEventListener('click', function () {
      var doc = App.digits($('#ck-doc', s.el).value), method = $('[name=pm]:checked', s.el).value;
      if (doc.length !== 11 && doc.length !== 14) { App.toast('Digite um CPF ou CNPJ válido.', 'error'); return; }
      App.busy(this, App.api('/pro/checkout', { method: 'POST', data: { package_id: pkg.id, method: method, cpf_cnpj: doc } })).then(function (j) {
        s.close();
        if (!u.cpf_cnpj) { u.cpf_cnpj = doc; S.setUser(u); }
        App.LS.set('pay_' + j.data.id, j.data);
        App.go('/p/pagamento/' + j.data.id);
        if (method !== 'pix' && j.data.invoice_url) App.openInApp(j.data.invoice_url);
      }).catch(function () {});
    });
  }

  App.route('/p/pagamento/:id', function (p) {
    if (!guard()) return;
    if (!App.payOn()) { App.go('/p/pedidos', true); return; }
    var view = App.screen({ title: 'Pagamento', back: true, noTabs: true, html: App.loading() });
    var route = App.current.path;
    function draw(pay, balance) {
      if (pay.status === 'paid') {
        view.innerHTML = '<div class="success-box big">' + ic('circle-check-big') + '<div><b>Pagamento confirmado!</b><small>' + pay.coins + ' ' + esc(App.coin()) + ' adicionadas.' + (balance !== undefined ? ' Saldo atual: ' + balance + '.' : '') + '</small></div></div><button class="btn btn-primary btn-block mt-4" data-go="/p/pedidos">' + ic('flame') + ' Ver leads</button>';
        App.paintIcons(view); return;
      }
      var h = '<div class="card center"><small class="muted">' + esc(pay.description) + '</small><h2 class="mt-1">' + App.money(pay.amount) + '</h2>';
      if (pay.method === 'pix' && (pay.pix_qrcode_base64 || pay.pix_payload)) {
        h += (pay.pix_qrcode_base64 ? '<img class="qr" src="data:image/png;base64,' + esc(pay.pix_qrcode_base64) + '" alt="QR Code Pix">' : '') +
          '<p class="hint">Abra o app do seu banco, escolha Pix e leia o QR Code ou use o copia e cola.</p>' +
          (pay.pix_payload ? '<textarea class="input mono" rows="3" readonly id="pix">' + esc(pay.pix_payload) + '</textarea><button class="btn btn-primary btn-block mt-2" id="pix-copy">' + ic('copy') + ' Copiar código Pix</button>' : '');
      } else if (pay.invoice_url) {
        h += '<p class="hint">Conclua o pagamento na página segura.</p><button class="btn btn-primary btn-block" data-inapp="' + esc(pay.invoice_url) + '">' + ic('external-link') + ' Abrir pagamento</button>';
      }
      h += '<p class="waiting mt-3"><span class="spinner sm"></span> Aguardando confirmação...</p></div>';
      view.innerHTML = h;
      App.paintIcons(view);
      var cp = $('#pix-copy', view); if (cp) cp.addEventListener('click', function () { App.copy(pay.pix_payload, 'Código Pix copiado!'); });
      var ia = $('[data-inapp]', view); if (ia) ia.addEventListener('click', function () { App.openInApp(ia.dataset.inapp); });
    }
    function poll() {
      if (!App.current || App.current.path !== route) return;
      App.api('/pro/payments/' + p.id, { silent: true }).then(function (j) {
        if (!App.current || App.current.path !== route) return;
        draw(j.data, j.balance);
        if (j.data.status === 'pending') setTimeout(poll, 5000);
      }).catch(function () { setTimeout(poll, 8000); });
    }
    var cached = App.LS.get('pay_' + p.id, null);
    if (cached) draw(cached);
    poll();
  });

  /* ---------------- Seja corretor (página pública) ---------------- */
  App.route('/seja-profissional', function () { App.go('/seja-corretor', true); });
  App.route('/seja-corretor', function () {
    var h = App.LS.get('home', null);
    if (!h) {
      App.screen({ title: 'Para corretores', back: true, noTabs: true, html: App.loading() });
      var here = App.current && App.current.path;
      App.api('/home', { silent: true }).then(function (j) { App.LS.set('home', j.data); }).catch(function () { App.LS.set('home', {}); })
        .then(function () { if (App.current && App.current.path === here) App.render(); });
      return;
    }
    var steps = h.broker_steps || [], co = h.costs || {}, coin = App.coin(), st = h.stats || {}, pc = h.pro_cta || {};
    var mb = h.max_brokers || App.maxBrokers(), coinsOn = App.coinsOn ? App.coinsOn() : true, postOn = App.brokersPost && App.brokersPost();
    if (!steps.length) steps = [
      { title: 'Crie sua conta grátis', text: 'Informe seu CRECI. Conferimos o registro antes de liberar os leads.' },
      { title: 'Escolha sua região', text: 'Defina cidades, bairros e raio de atendimento. Você só vê pedidos de onde atua.' },
      { title: 'Receba o aviso na hora', text: 'Quando um comprador faz um pedido perto de você, chega uma notificação.' },
      { title: 'Desbloqueie e ligue', text: 'Veja o perfil antes. Gostou? Desbloqueie e fale com o comprador por WhatsApp ou telefone.' }
    ];
    var benefits = [
      ['badge-check', 'Comprador com intenção real', 'Cada pedido traz faixa de preço, forma de pagamento, entrada e prazo. Você sabe com quem vai falar.'],
      ['users', 'No máximo ' + mb + ' corretores por lead', 'Nada de lista vendida para dezenas de pessoas. Pouca concorrência por cliente.'],
      ['map-pin', 'Só da sua região', 'Você escolhe cidades, bairros e raio. Leads fora da sua área não aparecem.'],
      ['wallet', coinsOn ? 'Sem mensalidade' : 'Sem custo para começar', coinsOn ? 'Pague só pelo lead que desbloquear. Sem fidelidade e sem taxa de adesão.' : 'Crie a conta e comece a receber pedidos da sua região.'],
      ['bell-ring', 'Aviso na hora', 'Notificação no celular assim que surge um comprador perto de você.'],
      ['shield-check', 'Ambiente confiável', 'Todos os corretores têm CRECI conferido. Comprador com celular verificado.']
    ];
    var faq = [
      ['Preciso pagar mensalidade?', coinsOn ? 'Não. A conta é grátis. Você compra ' + coin + ' e usa só quando quiser desbloquear o contato de um comprador.' : 'Não. A conta é grátis.'],
      ['Quem pode se cadastrar?', 'Corretores e imobiliárias com CRECI ativo. Conferimos o registro antes de liberar os contatos.'],
      ['Quantos corretores recebem o mesmo lead?', 'No máximo ' + mb + '. O próprio comprador escolhe quantos corretores podem procurá-lo, de 1 a ' + mb + '.'],
      ['O que é um lead Premium?', 'É um comprador com perfil forte, como entrada alta ou crédito aprovado. O 1º corretor que desbloquear tem 24 horas de exclusividade.'],
      ['Como sei se o lead é bom antes de pagar?', 'Antes de desbloquear você vê tipo de imóvel, bairro, faixa de preço, forma de pagamento, entrada, prazo e a classificação do lead (quente, médio ou frio).'],
      ['E se o contato estiver errado?', 'Você pode reportar o lead pelo app logo depois de desbloquear. A equipe analisa e, se a reclamação for procedente, devolve os ' + coin + '.'],
      ['Posso usar a mesma conta para comprar?', 'Sim. Uma conta só tem os dois modos: cliente e corretor. Você troca no topo do app.']
    ];
    if (postOn) faq.splice(4, 0, ['Posso anunciar meus imóveis?', 'Sim. No modo corretor, abra "Meus imóveis" para publicar fotos, preço e descrição. Os interessados chegam direto para você.']);
    else if (!coinsOn) faq = faq.filter(function (x, k) { return k !== 0; });
    var view = App.screen({ title: 'Para corretores', back: true, noTabs: true, plain: true, html:
      '<section class="bp-hero"><span class="pill pill-brand">' + ic('briefcase', 'ic-sm') + ' Para corretores</span>' +
      '<h1>' + esc(pc.title || 'Você é corretor de imóveis?') + '</h1><p>' + esc(pc.text || 'Receba compradores com intenção real na sua região. Sem mensalidade.') + '</p>' +
      '<button class="btn btn-primary btn-lg btn-block mt-4" data-bp-go>' + ic('rocket') + ' <span data-bp-label>Quero receber leads</span></button><p class="bp-note" id="bp-note"></p>' +
      '<div class="bp-stats"><div><b>' + (st.brokers || 0) + '</b><small>corretores aprovados</small></div><div><b>' + (st.requests || 0) + '</b><small>pedidos de compra</small></div><div><b>' + mb + '</b><small>corretores por lead, no máximo</small></div></div></section>' +
      '<section class="h-sec"><div class="h-head"><div><h2>Como funciona para você</h2></div></div><div class="h-steps">' + steps.map(function (s, k) {
        return '<div class="h-step"><span class="n">' + (k + 1) + '</span><b>' + esc(s.title) + '</b><small>' + esc(s.text) + '</small></div>';
      }).join('') + '</div></section>' +
      (coinsOn && (co.quente || co.medio || co.frio) ? '<section class="h-sec"><div class="h-head"><div><h2>Quanto custa cada lead</h2><p>Preço fixo por classificação. Você só paga quando desbloqueia o contato.</p></div></div>' +
        App.costTable(co) +
        '<ul class="ct-notes"><li>' + ic('check', 'ic-sm') + 'Sem mensalidade e sem taxa de adesão</li><li>' + ic('check', 'ic-sm') + 'Cada lead vai para no máximo ' + mb + ' corretores</li><li>' + ic('check', 'ic-sm') + 'Contato inválido? Reporte e analisamos a devolução</li></ul></section>' : '') +
      '<section class="h-sec"><div class="h-head"><div><h2>Por que corretores usam</h2></div></div><div class="bp-benefits">' + benefits.map(function (b) {
        return '<div class="bp-ben"><span class="why-ic">' + ic(b[0]) + '</span><div><b>' + esc(b[1]) + '</b><small>' + esc(b[2]) + '</small></div></div>';
      }).join('') + '</div></section>' +
      (postOn ? '<section class="h-sec"><div class="bp-post"><span class="why-ic">' + ic('house-plus') + '</span><h2>Anuncie seus imóveis também</h2><p>Publique fotos, preço e descrição. Quem se interessa manda mensagem e o contato chega direto para você, sem custo por interessado.</p>' +
        '<ul class="bp-list"><li>' + ic('check', 'ic-sm') + 'Até ' + ((App.propCfg && App.propCfg().max_photos) || 20) + ' fotos por anúncio</li><li>' + ic('check', 'ic-sm') + 'Pausar, reativar ou marcar como vendido com um toque</li><li>' + ic('check', 'ic-sm') + 'Lista de interessados com WhatsApp e telefone</li></ul></div></section>' : '') +
      '<section class="h-sec" id="bp-pk"></section>' +
      '<section class="h-sec"><div class="h-head"><div><h2>Perguntas frequentes</h2></div></div><div class="faq">' + faq.map(function (f) {
        return '<details class="faq-item"><summary>' + esc(f[0]) + ic('chevron-down', 'ic-sm') + '</summary><p>' + esc(f[1]) + '</p></details>';
      }).join('') + '</div></section>' +
      '<section class="h-sec"><div class="h-cta-pro center"><h2>Comece a receber compradores hoje</h2><p>Cadastro grátis em 2 minutos.</p><button class="btn btn-primary btn-lg btn-block mt-3" data-bp-go>' + ic('rocket') + ' <span data-bp-label>Quero receber leads</span></button></div></section>' });
    var label = !S.token ? 'Criar conta de corretor' : S.isPro() ? 'Ir para o modo corretor' : 'Ativar modo corretor';
    $$('[data-bp-label]', view).forEach(function (x) { x.textContent = label; });
    $('#bp-note', view).textContent = !S.token ? 'Grátis. Já tem conta de cliente? Entre e ative o modo corretor na mesma conta.' : S.isPro() ? '' : 'Você continua podendo fazer pedidos como cliente.';
    $$('[data-bp-go]', view).forEach(function (b) {
      b.addEventListener('click', function () {
        if (!S.token) { App.requireLogin('/ativar-profissional', false); return; }
        if (S.isPro()) { App.switchMode('pro'); return; }
        App.go('/ativar-profissional');
      });
    });
    $$('.faq-item', view).forEach(function (d) { d.addEventListener('toggle', function () { if (d.open) $$('.faq-item', view).forEach(function (x) { if (x !== d) x.open = false; }); }); });
    if (App.payOn()) App.api('/packages', { silent: true }).then(function (j) {
      var box = $('#bp-pk', view); if (!box || !j.data.length) return;
      box.innerHTML = '<div class="h-head"><div><h2>Recargas</h2><p>1 ' + esc(coin.replace(/s$/, '')) + ' = R$ 1. Pague só pelo lead que desbloquear.</p></div></div><div class="h-scroller pk">' + j.data.map(function (p) {
        var tot = p.coins + (p.bonus_coins || 0);
        return '<div class="package' + (p.highlight ? ' hl' : '') + '"><b>' + esc(p.name) + '</b><span class="pk-coins">' + tot + ' ' + esc(coin) + '</span><span class="pk-price">' + App.money(p.price) + '</span></div>';
      }).join('') + '</div>';
      App.paintIcons(box);
    }).catch(function () {});
  });
})();
