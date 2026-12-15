/* "Encontre seu Match" (pedido de 2026-12-14): o cliente diz o que procura e desliza os imóveis.
   Curtir = registrar interesse (o corretor entra em contato). Visitante: guarda o interesse, entra/cria a conta
   e volta para o Match (o servidor registra junto com o login, como no detalhe do imóvel). */
(function () {
  'use strict';
  var App = window.App, $ = App.$, $$ = App.$$, esc = App.esc, ic = App.icon, S = App.store;

  function short(v) { v = +v; return v >= 1e6 ? 'R$ ' + String(Math.round(v / 1e5) / 10).replace('.', ',') + ' mi' : v >= 1e4 ? 'R$ ' + Math.round(v / 1e3) + ' mil' : 'R$ ' + v.toLocaleString('pt-BR'); }
  function reais(v) { var d = String(v || '').replace(/\D/g, '').replace(/^0+/, '').slice(0, 12); return d ? d.replace(/\B(?=(\d{3})+(?!\d))/g, '.') : ''; }

  App.route('/match', function () {
    var view = App.screen({ title: 'Encontre seu Match', back: true, noTabs: true, plain: true, html: App.loading() });
    if (!App.propsOn()) { view.innerHTML = App.empty('house', 'Página indisponível', 'A vitrine de imóveis não está disponível no momento.'); App.paintIcons(view); return; }
    var prefs = App.LS.get('match_prefs', null), seen = App.LS.get('match_seen', []) || [], likes = App.LS.get('match_likes', 0) || 0;
    var opts = null, cities = [], deck = [], busy = false, ended = false;

    // opções (tipos e cidades) vêm junto com a primeira busca
    App.api('/properties/match', { data: { deal: 'venda', exclude: '0' }, silent: true }).then(function (j) {
      opts = j.options || {}; cities = j.cities || [];
      if (prefs && App.LS.get('match_resume', false)) { App.LS.set('match_resume', false); play(); } else form();
    }).catch(function (e) { view.innerHTML = App.errorBox(e); App.paintIcons(view); });

    /* ---------------- preferências ---------------- */
    function form() {
      var p = prefs || { deal: 'venda', types: [], city: '', state: '', price_max: '', bedrooms: 0 };
      var seg = function (group, items, cur) { return '<div class="mx-seg" data-group="' + group + '">' + items.map(function (it) { return '<button type="button" data-v="' + esc(it[0]) + '" class="' + (String(cur) === String(it[0]) ? 'is-on' : '') + '">' + it[1] + '</button>'; }).join('') + '</div>'; };
      view.innerHTML = '<div class="mx-prefs">' +
        '<div class="mx-head"><span class="mx-logo">' + ic('heart') + '</span><h1>Encontre seu Match</h1><p>Conte o que você procura e deslize os imóveis. <b>Curtiu?</b> O corretor fala com você.</p></div>' +
        '<form id="mx-form" novalidate>' +
        '<label class="mx-lbl">Quero</label>' + seg('deal', Object.keys(opts.deals || { venda: 'Comprar', aluguel: 'Alugar' }).map(function (k) { return [k, ic(k === 'venda' ? 'key-round' : 'calendar-days', 'ic-sm') + ' ' + esc((opts.deals || {})[k] || k)]; }), p.deal) +
        '<label class="mx-lbl">Tipo de imóvel <small>(pode marcar mais de um)</small></label><div class="mx-chips" data-group="types" data-multi>' +
        (opts.property_types || []).map(function (t) { return '<button type="button" data-v="' + t.id + '" class="' + ((p.types || []).indexOf(String(t.id)) >= 0 ? 'is-on' : '') + '">' + esc(t.name) + '</button>'; }).join('') + '</div>' +
        '<label class="mx-lbl">Cidade</label><select class="input" name="city"><option value="">Qualquer cidade</option>' +
        cities.map(function (c) { var v = c.city + '|' + c.state; return '<option value="' + esc(v) + '"' + (p.city && v === p.city + '|' + p.state ? ' selected' : '') + '>' + esc(c.city + '/' + c.state) + ' (' + c.total + ')</option>'; }).join('') + '</select>' +
        '<label class="mx-lbl">Valor máximo</label><div class="mx-money"><span>R$</span><input class="input" name="max" inputmode="numeric" placeholder="Sem limite" value="' + esc(reais(p.price_max)) + '"></div>' +
        '<div class="mx-chips mx-quick" id="mx-quick"></div>' +
        '<label class="mx-lbl">Quartos</label>' + seg('bedrooms', [[0, 'Tanto faz'], [1, '1+'], [2, '2+'], [3, '3+'], [4, '4+']], p.bedrooms || 0) +
        '<button class="btn btn-primary btn-lg btn-block mt-4" type="submit">' + ic('sparkles') + ' Começar a deslizar</button>' +
        '</form></div>';
      App.paintIcons(view);
      var f = $('#mx-form', view);
      var gv = function (g) { var on = $$('[data-group="' + g + '"] .is-on', f).map(function (b) { return b.dataset.v; }); return f.querySelector('[data-group="' + g + '"]').hasAttribute('data-multi') ? on : (on[0] || ''); };
      var quick = function () {
        var vals = gv('deal') === 'aluguel' ? [1500, 2500, 4000, 6000, 10000] : [300000, 500000, 800000, 1200000, 2000000];
        $('#mx-quick', f).innerHTML = vals.map(function (v) { return '<button type="button" data-q="' + v + '">até ' + short(v) + '</button>'; }).join('');
      };
      quick();
      f.max.addEventListener('input', function () { f.max.value = reais(f.max.value); });
      f.addEventListener('click', function (e) {
        var b = e.target.closest('[data-group] button');
        if (b) {
          var g = b.parentNode;
          if (g.hasAttribute('data-multi')) b.classList.toggle('is-on');
          else $$('button', g).forEach(function (x) { x.classList.toggle('is-on', x === b); });
          if (g.dataset.group === 'deal') { f.max.value = ''; quick(); }
          return;
        }
        var q = e.target.closest('[data-q]');
        if (q) { f.max.value = reais(q.dataset.q); $$('[data-q]', f).forEach(function (x) { x.classList.toggle('is-on', x === q); }); }
      });
      f.addEventListener('submit', function (e) {
        e.preventDefault();
        var cs = (f.city.value || '').split('|');
        prefs = { deal: gv('deal') || 'venda', types: gv('types'), city: cs[0] || '', state: cs[1] || '', price_max: +String(f.max.value).replace(/\D/g, '') || '', bedrooms: +gv('bedrooms') || 0 };
        App.LS.set('match_prefs', prefs);
        deck = []; ended = false;
        play();
      });
    }
    function summary() {
      var p = prefs, parts = [p.deal === 'aluguel' ? 'Alugar' : 'Comprar'], t = {};
      (opts.property_types || []).forEach(function (x) { t[x.id] = x.name; });
      if (p.types && p.types.length) parts.push(p.types.length === 1 ? t[p.types[0]] : p.types.length + ' tipos');
      if (p.city) parts.push(p.city);
      if (p.price_max) parts.push('até ' + short(p.price_max));
      if (p.bedrooms) parts.push(p.bedrooms + '+ quartos');
      return parts.join(' · ');
    }

    /* ---------------- pilha ---------------- */
    function play() {
      view.innerHTML = '<div class="mx-play">' +
        '<div class="mx-top"><button class="mx-pill" id="mx-edit">' + ic('sliders-horizontal', 'ic-sm') + '<span>' + esc(summary()) + '</span></button>' +
        '<span class="mx-pill is-likes" id="mx-likes">' + ic('heart', 'ic-sm') + '<b>' + likes + '</b></span></div>' +
        '<div class="mx-deck" id="mx-deck">' + App.loading() + '</div>' +
        '<div class="mx-actions" id="mx-actions"><button class="mx-btn is-nope" id="mx-nope" aria-label="Passar">' + ic('x') + '</button>' +
        '<button class="mx-btn is-info" id="mx-info" aria-label="Mais informações">' + ic('info') + '</button>' +
        '<button class="mx-btn is-like" id="mx-like" aria-label="Curtir">' + ic('heart') + '</button></div></div>';
      App.paintIcons(view);
      $('#mx-edit', view).addEventListener('click', form);
      $('#mx-nope', view).addEventListener('click', function () { fling('nope'); });
      $('#mx-like', view).addEventListener('click', function () { fling('like'); });
      $('#mx-info', view).addEventListener('click', function () { if (deck[0]) details(deck[0]); });
      more().then(draw);
    }
    function more() {
      if (busy) return Promise.resolve();
      busy = true;
      var ex = seen.concat(deck.map(function (d) { return d.id; }));
      return App.api('/properties/match', { silent: true, data: { deal: prefs.deal, types: (prefs.types || []).join(','), city: prefs.city, state: prefs.state, price_max: prefs.price_max, bedrooms: prefs.bedrooms || 0, exclude: ex.slice(-400).join(',') || '0' } })
        .then(function (j) {
          var have = {}; deck.forEach(function (d) { have[d.id] = 1; });
          var add = (j.data || []).filter(function (d) { return !have[d.id]; });
          if (!add.length && !deck.length) ended = true;
          deck = deck.concat(add);
        }).catch(function () { App.toast('Não foi possível carregar os imóveis.', 'error'); })
        .then(function () { busy = false; });
    }
    function card(x, i) {
      var ph = (x.photos || [x.cover]).slice(0, 8);
      return '<article class="mx-card' + (i === 0 ? ' is-top' : '') + '" style="--i:' + i + '">' +
        '<img class="mx-ph" src="' + esc(ph[0]) + '" alt="" draggable="false">' +
        (ph.length > 1 ? '<div class="mx-bars">' + ph.map(function (s, k) { return '<i class="' + (k === 0 ? 'on' : '') + '"></i>'; }).join('') + '</div>' : '') +
        '<span class="mx-stamp is-like">' + ic('heart') + ' Curti</span><span class="mx-stamp is-nope">' + ic('x') + ' Passo</span>' +
        '<div class="mx-ov">' +
        ((x.reasons || []).length ? '<div class="mx-reasons">' + x.reasons.slice(0, 3).map(function (r) { return '<span>' + ic('check', 'ic-sm') + esc(r) + '</span>'; }).join('') + '</div>' : '') +
        '<div class="mx-price">' + esc(x.price_label) + '</div><h2>' + esc(x.title) + '</h2>' +
        '<p>' + ic('map-pin', 'ic-sm') + esc((x.neighborhood ? x.neighborhood + ' · ' : '') + x.city + '/' + x.state) + '</p>' +
        (x.specs ? '<p>' + esc(x.specs) + '</p>' : '') +
        '<button class="mx-more" data-more>' + ic('chevron-up', 'ic-sm') + ' Mais informações</button></div></article>';
    }
    function draw() {
      var d = $('#mx-deck', view); if (!d) return;
      if (!deck.length) {
        d.innerHTML = '<div class="mx-empty">' + ic(ended ? 'search-x' : 'sparkles') + '<b>' + (ended ? 'Você viu todos os imóveis com essas preferências' : 'Carregando…') + '</b>' +
          '<small>Ajuste as preferências para ver outros imóveis, ou recomece para ver de novo os que você passou.</small>' +
          '<button class="btn btn-primary btn-block mt-3" id="mx-adj">' + ic('sliders-horizontal') + ' Ajustar preferências</button><button class="btn btn-ghost btn-block" id="mx-re">' + ic('rotate-ccw') + ' Recomeçar</button></div>';
        $('#mx-actions', view).classList.add('is-off');
        App.paintIcons(d);
        $('#mx-adj', d).onclick = form;
        $('#mx-re', d).onclick = function () { seen = []; App.LS.set('match_seen', seen); deck = []; ended = false; play(); };
        return;
      }
      $('#mx-actions', view).classList.remove('is-off');
      d.innerHTML = deck.slice(0, 3).map(card).reverse().join('');
      App.paintIcons(d);
      bind();
    }
    function top() { return $('.mx-card.is-top', view); }
    function bind() {
      var el = top(); if (!el) return;
      var x = deck[0], photos = (x.photos || [x.cover]).slice(0, 8), pi = 0, sx = 0, sy = 0, dx = 0, dy = 0, drag = false, moved = false;
      function photo(n) { pi = (n + photos.length) % photos.length; $('.mx-ph', el).src = photos[pi]; $$('.mx-bars i', el).forEach(function (b, k) { b.classList.toggle('on', k === pi); }); }
      el.addEventListener('pointerdown', function (e) {
        if (e.target.closest('[data-more]')) return;
        drag = true; moved = false; sx = e.clientX; sy = e.clientY; dx = dy = 0;
        try { el.setPointerCapture(e.pointerId); } catch (x2) {}
        el.style.transition = 'none';
      });
      el.addEventListener('pointermove', function (e) {
        if (!drag) return;
        dx = e.clientX - sx; dy = e.clientY - sy;
        if (Math.abs(dx) > 6 || Math.abs(dy) > 6) moved = true;
        el.style.transform = 'translate(' + dx + 'px,' + dy * 0.25 + 'px) rotate(' + dx / 18 + 'deg)';
        var p = Math.min(1, Math.abs(dx) / 100);
        $('.mx-stamp.is-like', el).style.opacity = dx > 0 ? p : 0;
        $('.mx-stamp.is-nope', el).style.opacity = dx < 0 ? p : 0;
      });
      function end(e) {
        if (!drag) return;
        drag = false; el.style.transition = '';
        if (Math.abs(dx) > 100) { fling(dx > 0 ? 'like' : 'nope'); return; }
        el.style.transform = '';
        $$('.mx-stamp', el).forEach(function (s) { s.style.opacity = 0; });
        if (!moved && e.type === 'pointerup') {
          var r = el.getBoundingClientRect();
          if (e.clientY > r.top + r.height * 0.62) details(x);
          else if (photos.length > 1) photo(pi + (e.clientX < r.left + r.width / 2 ? -1 : 1));
        }
      }
      el.addEventListener('pointerup', end);
      el.addEventListener('pointercancel', end);
      $('[data-more]', el).addEventListener('click', function (e) { e.stopPropagation(); details(x); });
    }
    function fling(dir) {
      var el = top(); if (!el || !deck.length) return;
      var x = deck.shift();
      el.classList.remove('is-top');
      el.style.transition = 'transform .36s ease, opacity .36s ease';
      el.style.transform = 'translate(' + (dir === 'like' ? 1 : -1) * (window.innerWidth + 160) + 'px,-30px) rotate(' + (dir === 'like' ? 26 : -26) + 'deg)';
      el.style.opacity = '0';
      $('.mx-stamp.is-' + dir, el).style.opacity = 1;
      seen.push(x.id); App.LS.set('match_seen', seen.slice(-400));
      if (dir === 'like') like(x);
      setTimeout(function () {
        draw();
        if (deck.length < 4 && !ended) more().then(function () { if ($$('.mx-card', view).length < 3) draw(); });
      }, 250);
    }

    /* ---------------- curtir ---------------- */
    function liked(msg) {
      likes++; App.LS.set('match_likes', likes);
      var l = $('#mx-likes', view); if (l) { $('b', l).textContent = likes; l.classList.remove('pop'); void l.offsetWidth; l.classList.add('pop'); }
      App.toast(msg || 'Interesse registrado! Em breve o corretor irá entrar em contato com você.', 'success');
    }
    function like(x) {
      var u = S.user || {};
      var data = { intent: 'informacoes', consent: true, source: 'match', name: u.name || '', phone: u.phone || '', email: u.email || '' };
      if (!S.token) {
        // visitante: entra/cria a conta e volta para o Match; o servidor registra o interesse junto com o login
        App.LS.set('pending_interest', Object.assign({ property_id: x.id, ts: Date.now() }, data));
        App.LS.set('match_resume', true);
        App.toast('Curtiu! Entre ou crie sua conta para o corretor falar com você.', 'info');
        App.requireLogin('/match', false);
        return;
      }
      App.api('/properties/' + x.id + '/contact', { method: 'POST', data: data, silent: true })
        .then(function (j) { liked(j.already ? 'Você já tinha demonstrado interesse neste imóvel.' : null); })
        .catch(function (e) { App.toast(e.message || 'Não foi possível registrar o interesse.', 'error'); });
    }

    /* ---------------- detalhes (folha de baixo para cima) ---------------- */
    function details(x) {
      var s = App.sheet({ full: true, html: '<button class="mx-x" data-close aria-label="Voltar para o Match">' + ic('x') + '</button><div id="mx-det">' + App.loading() + '</div>' +
        '<div class="mx-sfoot"><button class="btn btn-outline btn-lg" data-act="nope">' + ic('x') + ' Passar</button><button class="btn btn-primary btn-lg" data-act="like">' + ic('heart') + ' Curtir</button></div>' });
      s.el.parentNode.classList.add('mx-sheet');
      $$('[data-act]', s.el).forEach(function (b) { b.addEventListener('click', function () { s.close(); setTimeout(function () { fling(b.dataset.act); }, 220); }); });
      App.api('/properties/' + x.id, { silent: true }).then(function (j) {
        var p = j.data, rent = p.deal === 'aluguel', ph = p.photos && p.photos.length ? p.photos : [p.cover];
        var chip = function (icn, v) { return v ? '<span>' + ic(icn, 'ic-sm') + esc(v) + '</span>' : ''; };
        $('#mx-det', s.el).innerHTML =
          '<div class="mx-gal">' + ph.map(function (src) { return '<img src="' + esc(src) + '" alt="" loading="lazy">'; }).join('') + '</div>' +
          '<div class="mx-din"><p class="mx-kick">' + esc((p.category_name || 'Imóvel') + ' para ' + (rent ? 'alugar' : 'comprar')) + ' · Cód. ' + esc(p.code) + '</p>' +
          '<h2>' + esc(p.title) + '</h2><p class="mx-loc">' + ic('map-pin', 'ic-sm') + esc((p.neighborhood ? p.neighborhood + ', ' : '') + p.city + '/' + p.state) + '</p>' +
          '<div class="mx-dprice">' + esc(p.price_label) + '</div>' +
          ((p.condo_fee || p.iptu) ? '<p class="mx-vals">' + (p.condo_fee ? 'Condomínio <b>' + App.money(p.condo_fee).replace(',00', '') + '</b>' : '') + (p.iptu ? ' · IPTU <b>' + App.money(p.iptu).replace(',00', '') + '</b>' : '') + '</p>' : '') +
          '<div class="mx-chips2">' + chip('ruler', p.area_m2 ? p.area_m2 + ' m²' : '') + chip('bed-double', p.bedrooms != null ? p.bedrooms + (p.bedrooms == 1 ? ' quarto' : ' quartos') : '') +
          chip('bath', p.suites ? p.suites + (p.suites == 1 ? ' suíte' : ' suítes') : '') + chip('shower-head', p.bathrooms ? p.bathrooms + (p.bathrooms == 1 ? ' banheiro' : ' banheiros') : '') + chip('car', p.parking ? p.parking + (p.parking == 1 ? ' vaga' : ' vagas') : '') + '</div>' +
          ((p.features || []).length ? '<h3>No imóvel</h3><div class="mx-chips2 feats">' + p.features.map(function (f) { return '<span>' + ic('check', 'ic-sm') + esc(f) + '</span>'; }).join('') + '</div>' : '') +
          (p.description ? '<h3>Sobre o imóvel</h3><p class="mx-desc">' + esc(p.description) + '</p>' : '') +
          '<button class="btn btn-ghost btn-block mt-3" data-full="' + esc(p.code) + '">' + ic('external-link') + ' Ver a página completa do imóvel</button></div>';
        App.paintIcons(s.el);
        var fb = $('[data-full]', s.el); if (fb) fb.addEventListener('click', function () { s.close(); App.go('/imovel/' + fb.dataset.full); });
      }).catch(function (e) { $('#mx-det', s.el).innerHTML = App.errorBox(e); App.paintIcons(s.el); });
    }
  });
})();
