/* Imóveis anunciados: vitrine (lista, filtros, mapa), detalhe com formulário de interesse, favoritos
   e, no modo Corretor, "Meus imóveis" (anúncio, fotos, pausar) e interessados.
   Tudo some quando o admin desliga o módulo (config.properties.enabled = false). */
(function () {
  'use strict';
  var App = window.App, $ = App.$, $$ = App.$$, esc = App.esc, ic = App.icon, S = App.store;

  /* ---------------- regras do módulo ---------------- */
  App.propCfg = function () { return (S.config && S.config.properties) || {}; };
  App.propsOn = function () { var c = S.config; return !!(c && c.properties && c.properties.enabled); };
  App.brokersPost = function () { return App.propsOn() && !!App.propCfg().brokers_can_post; };
  function off(view) {
    view.innerHTML = App.empty('house', 'Página indisponível', 'A vitrine de imóveis não está disponível no momento.', '<button class="btn btn-primary mt-3" data-go="/c/inicio">Ir para o início</button>');
    App.paintIcons(view);
  }

  /* ---------------- Leaflet (carregado só quando precisa) ---------------- */
  var leafletP = null;
  App.leaflet = function () {
    if (window.L) return Promise.resolve(window.L);
    if (leafletP) return leafletP;
    leafletP = new Promise(function (resolve, reject) {
      var css = document.createElement('link');
      css.rel = 'stylesheet'; css.href = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css';
      document.head.appendChild(css);
      var s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js';
      s.onload = function () { resolve(window.L); };
      s.onerror = function () { leafletP = null; reject(new Error('Não foi possível carregar o mapa.')); };
      document.head.appendChild(s);
    });
    return leafletP;
  };
  function tiles(L, map) {
    App.grayTiles(L, map);
  }
  function pricePin(L, text, on) {
    return L.divIcon({ className: 'pp-wrap', html: '<span class="pp' + (on ? ' on' : '') + '">' + esc(text) + '</span>', iconSize: null });
  }

  /* ---------------- favoritos ---------------- */
  function toggleFav(btn, id) {
    if (!S.token) { App.toast('Entre na sua conta para salvar favoritos.'); App.requireLogin(App.current ? App.current.path : '/imoveis', false); return; }
    btn.classList.toggle('on');
    App.api('/properties/' + id + '/favorite', { method: 'POST' }).then(function (j) {
      $$('[data-fav="' + id + '"]').forEach(function (b) { b.classList.toggle('on', !!j.favorite); });
      App.toast(j.message, 'success');
    }).catch(function () { btn.classList.toggle('on'); });
  }

  /* ---------------- card ---------------- */
  function photos(p, cls) {
    var ph = (p.photos && p.photos.length ? p.photos : [p.cover]).slice(0, 8);
    return '<div class="pc-media ' + (cls || '') + '"><div class="pc-track">' + ph.map(function (u, k) { return '<img src="' + esc(u) + '" alt="" loading="' + (k ? 'lazy' : 'eager') + '">'; }).join('') + '</div>' +
      ((p.badges || []).length ? '<div class="pc-badges">' + p.badges.map(function (b) { return '<span>' + esc(b) + '</span>'; }).join('') + '</div>' : '') +
      '<button class="pc-fav' + (p.is_favorite ? ' on' : '') + '" data-fav="' + p.id + '" aria-label="Favoritar">' + ic('heart') + '</button>' +
      (ph.length > 1 ? '<div class="pc-dots">' + ph.map(function (_, k) { return '<i' + (k ? '' : ' class="on"') + '></i>'; }).join('') + '</div>' : '') + '</div>';
  }
  App.propCard = function (p, mini) {
    return '<div class="pcard' + (mini ? ' mini' : '') + '" data-prop="' + esc(p.code) + '">' + photos(p) +
      '<div class="pc-body">' + (mini ? '' : '<small class="pc-type">' + esc((p.category_name || '') + ' · ' + p.deal_label) + '</small>') +
      '<div class="pc-price"><b>' + esc(p.price_label) + '</b>' + (p.total_label ? '<small>' + esc(p.total_label) + '</small>' : '') + '</div>' +
      (mini ? '' : '<p class="pc-title">' + esc(p.title) + '</p>') +
      (p.specs ? '<p class="pc-specs">' + esc(p.specs) + '</p>' : '') +
      '<p class="pc-loc">' + (p.distance_label ? '<span class="pc-dist">' + esc(p.distance_label) + '</span> · ' : '') + esc(p.location) + '</p></div></div>';
  };
  /** Liga os carrosséis (pontos), o coração e o clique no card dentro de "root" */
  App.bindPropCards = function (root) {
    if (root.__pcBound) { $$('.pc-track', root).forEach(trackDots); return; }
    root.__pcBound = true;
    $$('.pc-track', root).forEach(trackDots);
    root.addEventListener('click', function (e) {
      var f = e.target.closest('[data-fav]');
      if (f) { e.preventDefault(); e.stopPropagation(); toggleFav(f, f.dataset.fav); return; }
      var c = e.target.closest('[data-prop]');
      if (c) App.go('/imovel/' + c.dataset.prop);
    });
  };
  function trackDots(track) {
    if (track.__dots) return; track.__dots = true;
    var dots = $$('.pc-dots i', track.parentNode); if (!dots.length) return;
    track.addEventListener('scroll', App.debounce(function () {
      var k = Math.round(track.scrollLeft / track.clientWidth);
      dots.forEach(function (d, n) { d.classList.toggle('on', n === k); });
    }, 50), { passive: true });
  }

  /* ---------------- vitrine ---------------- */
  var F0 = { deal: 'venda', q: '', types: [], price_min: '', price_max: '', bedrooms: '', parking: '', bathrooms: '', area_min: '', features: [], sort: '' };
  var F = Object.assign({}, F0, App.LS.get('prop_filters', {}));
  function saveF() { App.LS.set('prop_filters', F); }
  function query(extra) {
    var q = { deal: F.deal, q: F.q, types: (F.types || []).join(','), price_min: App.digits(F.price_min), price_max: App.digits(F.price_max),
      bedrooms: F.bedrooms, parking: F.parking, bathrooms: F.bathrooms, area_min: F.area_min, features: (F.features || []).join(','), sort: F.sort };
    return Object.assign(q, extra || {});
  }
  function filterCount() {
    return ['price_min', 'price_max', 'bedrooms', 'parking', 'bathrooms', 'area_min'].filter(function (k) { return F[k]; }).length + (F.types || []).length + (F.features || []).length;
  }

  App.route('/imoveis', function (p, q) {
    if (!App.propsOn()) { off(App.screen({ title: 'Imóveis', tab: '/imoveis', html: '' })); return; }
    var c = App.propCfg(), deals = c.deals || { venda: 'Comprar', aluguel: 'Alugar' }, types = c.property_types || [];
    if (q.deal && deals[q.deal]) F.deal = q.deal;
    if (q.tipo) F.types = [String(q.tipo)];
    if (q.q !== undefined) F.q = q.q;
    var mapMode = q.mapa === '1';
    var view = App.screen({ title: 'Imóveis', tab: '/imoveis', plain: true, html:
      '<div class="px-head">' +
      '<div class="px-search"><button class="px-pill" id="px-where">' + ic('search') + '<span><b id="px-q"></b><small id="px-sub"></small></span></button>' +
      '<button class="px-filter" id="px-filters" aria-label="Filtros">' + ic('sliders-horizontal') + '<i id="px-fc" hidden></i></button></div>' +
      '<div class="seg px-deal">' + Object.keys(deals).map(function (k) { return '<button data-deal="' + k + '" class="' + (F.deal === k ? 'is-active' : '') + '">' + esc(deals[k]) + '</button>'; }).join('') + '</div>' +
      '<div class="chips scroll-x px-types"><button class="chip chip-near" data-go="/perto-de-mim">' + ic('locate-fixed', 'ic-sm') + ' Perto de mim</button><span class="chip-sep"></span><button class="chip" data-type="">Todos</button>' + types.map(function (t) { return '<button class="chip" data-type="' + t.id + '">' + ic(t.icon || 'house', 'ic-sm') + ' ' + esc(t.name) + '</button>'; }).join('') + '</div></div>' +
      '<div class="px-bar"><b id="px-total"></b><button class="px-sort" id="px-sort">' + ic('arrow-up-down', 'ic-sm') + '<span id="px-sortl"></span></button></div>' +
      '<div id="px-list" class="px-list"></div><div id="px-more"></div>' +
      '<div class="px-map" id="px-map" hidden><div id="px-mapc"></div><div class="px-mcards h-scroller" id="px-mcards"></div></div>' +
      '<button class="px-toggle" id="px-toggle">' + ic('map') + '<span>Mostrar mapa</span></button>' });
    var list = $('#px-list', view), more = $('#px-more', view), page = 1, pages = 1, loading = false, map = null, layer = null, items = [];
    App.bindPropCards(list);
    App.bindPropCards($('#px-mcards', view));

    function head() {
      $('#px-q', view).textContent = F.q || 'Qualquer lugar';
      $('#px-sub', view).textContent = (deals[F.deal] || '') + ' · ' + (filterCount() ? filterCount() + ' filtro' + (filterCount() > 1 ? 's' : '') : 'Sem filtros de imóvel');
      var fc = $('#px-fc', view); fc.hidden = !filterCount(); fc.textContent = filterCount();
      $$('[data-deal]', view).forEach(function (b) { b.classList.toggle('is-active', b.dataset.deal === F.deal); });
      $$('[data-type]', view).forEach(function (b) { b.classList.toggle('is-active', b.dataset.type ? (F.types || []).indexOf(b.dataset.type) > -1 : !(F.types || []).length); });
      $('#px-sortl', view).textContent = ((c.sorts || {})[F.sort] || 'Relevância');
    }
    function load(reset) {
      if (loading) return; loading = true;
      if (reset) { page = 1; list.innerHTML = App.loading(); more.innerHTML = ''; }
      App.api('/properties', { data: query({ page: page, per_page: 12 }) }).then(function (j) {
        pages = j.meta.pages;
        $('#px-total', view).textContent = j.meta.total + (j.meta.total === 1 ? ' imóvel' : ' imóveis') + (F.deal === 'aluguel' ? ' para alugar' : ' à venda');
        var html = j.data.map(function (x) { return App.propCard(x); }).join('');
        // banner de anúncio da lista (Admin > Banners > Lista de imóveis), só na 1ª página e com resultado
        if (reset && html && (j.banners || []).length) html = '<div class="px-ads">' + j.banners.map(App.bannerStrip).join('') + '</div>' + html;
        if (reset) list.innerHTML = html || App.empty('search-x', 'Nenhum imóvel encontrado', 'Tente mudar a região ou tirar alguns filtros.', '<button class="btn btn-outline mt-3" id="px-clear0">Limpar filtros</button>');
        else list.insertAdjacentHTML('beforeend', html);
        more.innerHTML = page < pages ? '<button class="btn btn-outline btn-block" id="px-next">Carregar mais</button>' : '';
        App.paintIcons(view); App.bindPropCards(list);
        if (reset) $$('.px-ads [data-link]', list).forEach(function (b) { b.addEventListener('click', function () { App.openLink(b.dataset.target, b.dataset.link); }); });
        var c0 = $('#px-clear0', view); if (c0) c0.addEventListener('click', clearAll);
        var n = $('#px-next', view); if (n) n.addEventListener('click', function () { page++; App.busy(n, Promise.resolve()); load(false); });
      }).catch(function (e) { if (reset) { list.innerHTML = App.errorBox(e); App.paintIcons(list); } }).then(function () { loading = false; });
      if (map) loadMap();
    }
    function clearAll() { var d = F.deal; F = Object.assign({}, F0, { deal: d }); saveF(); head(); load(true); }
    function refresh() { saveF(); head(); load(true); }

    $$('[data-deal]', view).forEach(function (b) { b.addEventListener('click', function () { F.deal = b.dataset.deal; F.price_min = F.price_max = ''; refresh(); }); });
    $$('[data-type]', view).forEach(function (b) {
      b.addEventListener('click', function () {
        var t = b.dataset.type;
        if (!t) F.types = []; else { var k = F.types.indexOf(t); if (k > -1) F.types.splice(k, 1); else F.types = F.types.concat([t]); }
        refresh();
      });
    });
    $('#px-where', view).addEventListener('click', whereSheet);
    $('#px-filters', view).addEventListener('click', filterSheet);
    $('#px-sort', view).addEventListener('click', function () {
      var so = Object.assign({ '': 'Relevância' }, c.sorts || {});
      var s = App.sheet({ title: 'Ordenar por', html: '<div class="options">' + Object.keys(so).map(function (k) {
        return '<label class="option"><input type="radio" name="so" value="' + k + '"' + (F.sort === k ? ' checked' : '') + '><span>' + esc(so[k]) + '</span></label>';
      }).join('') + '</div>' });
      $$('[name=so]', s.el).forEach(function (r) { r.addEventListener('change', function () { F.sort = r.value; s.close(); refresh(); }); });
    });

    function whereSheet() {
      var cities = [];
      var s = App.sheet({ title: 'Onde você procura?', html:
        '<form id="wh"><div class="field"><input class="input input-lg" name="q" placeholder="Cidade, bairro ou código" value="' + esc(F.q) + '" autocomplete="off" enterkeyhint="search"></div>' +
        '<button class="btn btn-primary btn-lg btn-block" type="submit">' + ic('search') + ' Buscar</button></form>' +
        '<div class="section-title">Cidades com imóveis</div><div class="chips" id="wh-c">' + App.loading() + '</div>' +
        (F.q ? '<button class="btn btn-ghost btn-block mt-3" id="wh-any">Qualquer lugar</button>' : '') });
      var f = $('#wh', s.el);
      setTimeout(function () { try { f.q.focus(); } catch (x) {} }, 280);
      f.addEventListener('submit', function (e) { e.preventDefault(); F.q = f.q.value.trim(); s.close(); refresh(); });
      var any = $('#wh-any', s.el); if (any) any.addEventListener('click', function () { F.q = ''; s.close(); refresh(); });
      App.api('/properties/options', { silent: true }).then(function (j) {
        cities = j.data.cities || [];
        var box = $('#wh-c', s.el); if (!box) return;
        box.innerHTML = cities.map(function (x) { return '<button class="chip" data-city="' + esc(x.city) + '">' + esc(x.city + '/' + x.state) + ' <small class="muted">' + x.total + '</small></button>'; }).join('') || '<p class="hint">Nenhuma cidade ainda.</p>';
        $$('[data-city]', box).forEach(function (b) { b.addEventListener('click', function () { F.q = b.dataset.city; s.close(); refresh(); }); });
      }).catch(function () {});
    }

    function filterSheet() {
      var T = JSON.parse(JSON.stringify(F));
      var mins = function (key, label, arr) {
        return '<label class="label-s mt-3">' + label + '</label><div class="chips">' + ['', 1, 2, 3, 4].map(function (n) {
          return '<button type="button" class="chip' + (String(T[key] || '') === String(n) ? ' is-active' : '') + '" data-min="' + key + '" data-v="' + n + '">' + (n === '' ? 'Tanto faz' : n + '+') + '</button>';
        }).join('') + '</div>';
      };
      var s = App.sheet({ title: 'Filtros', full: true, html:
        '<div class="seg">' + Object.keys(deals).map(function (k) { return '<button type="button" data-fdeal="' + k + '" class="' + (T.deal === k ? 'is-active' : '') + '">' + esc(deals[k]) + '</button>'; }).join('') + '</div>' +
        '<label class="label-s">Valor ' + '<span id="fv-hint" class="muted">(' + (T.deal === 'aluguel' ? 'aluguel por mês' : 'valor total') + ')</span></label><div class="grid-2">' +
        '<div class="field"><label>Mínimo</label><div class="px-money"><span>R$</span><input class="input" name="price_min" inputmode="numeric" value="' + esc(T.price_min) + '" placeholder="0"></div></div>' +
        '<div class="field"><label>Máximo</label><div class="px-money"><span>R$</span><input class="input" name="price_max" inputmode="numeric" value="' + esc(T.price_max) + '" placeholder="Sem limite"></div></div></div>' +
        '<label class="label-s mt-2">Tipos de imóvel</label><div class="px-checks">' + types.map(function (t) {
          return '<label class="px-check"><input type="checkbox" name="ft" value="' + t.id + '"' + ((T.types || []).indexOf(String(t.id)) > -1 ? ' checked' : '') + '><span>' + esc(t.name) + '</span></label>';
        }).join('') + '</div>' +
        mins('bedrooms', 'Quartos') + mins('bathrooms', 'Banheiros') + mins('parking', 'Vagas') +
        '<div class="field mt-3"><label>Área mínima (m²)</label><input class="input" name="area_min" inputmode="numeric" value="' + esc(T.area_min) + '" placeholder="Tanto faz"></div>' +
        ((c.features || []).length ? '<label class="label-s">Recursos</label><div class="chips">' + c.features.map(function (x) {
          return '<button type="button" class="chip' + ((T.features || []).indexOf(x) > -1 ? ' is-active' : '') + '" data-feat="' + esc(x) + '">' + esc(x) + '</button>';
        }).join('') + '</div>' : '') +
        '<div class="px-sheet-foot"><button type="button" class="btn btn-ghost" id="ff-clear">Limpar</button><button type="button" class="btn btn-primary btn-lg flex-1" id="ff-go">Ver imóveis</button></div>' });
      var el = s.el, go = $('#ff-go', el);
      function read() {
        T.price_min = el.querySelector('[name=price_min]').value; T.price_max = el.querySelector('[name=price_max]').value;
        T.area_min = App.digits(el.querySelector('[name=area_min]').value);
        T.types = $$('[name=ft]:checked', el).map(function (x) { return x.value; });
      }
      var count = App.debounce(function () {
        read();
        var keep = F; F = T;
        var data = query({ per_page: 1 }); F = keep;
        App.api('/properties', { data: data, silent: true }).then(function (j) { go.textContent = 'Ver ' + j.meta.total + (j.meta.total === 1 ? ' imóvel' : ' imóveis'); }).catch(function () {});
      }, 250);
      ['price_min', 'price_max'].forEach(function (n) { var i = el.querySelector('[name=' + n + ']'); i.addEventListener('input', function () { i.value = App.moneyMask(i.value); count(); }); });
      el.querySelector('[name=area_min]').addEventListener('input', count);
      $$('[name=ft]', el).forEach(function (x) { x.addEventListener('change', count); });
      $$('[data-fdeal]', el).forEach(function (b) { b.addEventListener('click', function () { T.deal = b.dataset.fdeal; $$('[data-fdeal]', el).forEach(function (x) { x.classList.toggle('is-active', x === b); }); $('#fv-hint', el).textContent = '(' + (T.deal === 'aluguel' ? 'aluguel por mês' : 'valor total') + ')'; count(); }); });
      $$('[data-min]', el).forEach(function (b) { b.addEventListener('click', function () { T[b.dataset.min] = b.dataset.v; $$('[data-min="' + b.dataset.min + '"]', el).forEach(function (x) { x.classList.toggle('is-active', x === b); }); count(); }); });
      $$('[data-feat]', el).forEach(function (b) { b.addEventListener('click', function () { var v = b.dataset.feat, k = T.features.indexOf(v); if (k > -1) T.features.splice(k, 1); else T.features.push(v); b.classList.toggle('is-active', k < 0); count(); }); });
      $('#ff-clear', el).addEventListener('click', function () { s.close(); clearAll(); });
      go.addEventListener('click', function () { read(); F = T; s.close(); refresh(); });
      count();
    }

    /* mapa */
    var toggle = $('#px-toggle', view);
    function setMode(m) {
      mapMode = m;
      $('#px-map', view).hidden = !m; list.hidden = m; more.hidden = m; $('.px-bar', view).hidden = m;
      document.body.classList.toggle('px-map-on', m);
      toggle.innerHTML = m ? ic('list') + '<span>Mostrar lista</span>' : ic('map') + '<span>Mostrar mapa</span>';
      App.paintIcons(toggle);
      if (m) openMap(); else window.scrollTo(0, 0);
    }
    toggle.addEventListener('click', function () { setMode(!mapMode); });
    function openMap() {
      App.leaflet().then(function (L) {
        if (!document.body.contains(view)) return;
        if (!map) {
          map = L.map($('#px-mapc', view), { zoomControl: false, attributionControl: true }).setView([-23.56, -46.65], 11);
          tiles(L, map);
          layer = L.layerGroup().addTo(map);
          map.on('moveend', App.debounce(function () { loadMap(true); }, 350));
          loadMap(false, true);
        } else { map.invalidateSize(); loadMap(); }
      }).catch(function (e) { App.toast(e.message, 'error'); setMode(false); });
    }
    var lastFit = false;
    function loadMap(byBounds, fit) {
      if (!map) return;
      var b = map.getBounds(), extra = { per_page: 30, pins: 1 };
      if (byBounds) extra.bounds = [b.getSouth(), b.getWest(), b.getNorth(), b.getEast()].map(function (n) { return n.toFixed(5); }).join(',');
      App.api('/properties', { data: query(extra), silent: true }).then(function (j) {
        items = j.data; var L = window.L;
        layer.clearLayers();
        var pts = [];
        (j.pins || []).forEach(function (pn) {
          var m = L.marker([pn.lat, pn.lng], { icon: pricePin(L, pn.price_short) }).addTo(layer);
          m.on('click', function () { selectPin(pn.id, m); });
          m._pid = pn.id; pts.push([pn.lat, pn.lng]);
        });
        if (fit && pts.length && !lastFit) { lastFit = true; map.fitBounds(pts, { padding: [40, 40], maxZoom: 14 }); }
        var mc = $('#px-mcards', view);
        mc.innerHTML = items.map(function (x) { return App.propCard(x, true); }).join('') || '<div class="pcard mini empty-mini"><p class="hint center">Nenhum imóvel nesta área. Afaste o mapa.</p></div>';
        App.paintIcons(mc); App.bindPropCards(mc);
      }).catch(function () {});
    }
    function selectPin(id, marker) {
      layer.eachLayer(function (m) { if (m._icon) m._icon.querySelector('.pp').classList.toggle('on', m === marker); });
      var mc = $('#px-mcards', view), idx = -1;
      items.forEach(function (x, k) { if (x.id === id) idx = k; });
      if (idx > -1) { var el = mc.children[idx]; mc.scrollTo({ left: el.offsetLeft - 16, behavior: 'smooth' }); return; }
      App.api('/properties/' + id, { silent: true }).then(function (j) {
        items.unshift(j.data); mc.insertAdjacentHTML('afterbegin', App.propCard(j.data, true)); App.paintIcons(mc); App.bindPropCards(mc); mc.scrollTo({ left: 0, behavior: 'smooth' });
      }).catch(function () {});
    }

    head();
    load(true);
    if (mapMode) setMode(true);
    window.addEventListener('hashchange', function once() { document.body.classList.remove('px-map-on'); window.removeEventListener('hashchange', once); });
  });

  /* ---------------- detalhe (galeria, valores, características, mapa, anunciante e contato) ---------------- */
  function brl(v) { return App.money(v).replace(/,00$/, ''); }
  /** Visualizador de fotos em tela cheia com miniaturas */
  App.photoViewer = function (photos, start, title) {
    var k = start || 0, el = document.createElement('div');
    el.className = 'pv';
    el.innerHTML = '<div class="pv-top"><button class="pv-x" aria-label="Fechar">' + ic('x') + '</button><b class="pv-n"></b><span class="pv-t">' + esc(title || '') + '</span></div>' +
      '<div class="pv-track">' + photos.map(function (u) { return '<div class="pv-slide"><img src="' + esc(u) + '" alt=""></div>'; }).join('') + '</div>' +
      '<div class="pv-thumbs">' + photos.map(function (u, n) { return '<button data-t="' + n + '"><img src="' + esc(u) + '" alt="" loading="lazy"></button>'; }).join('') + '</div>';
    document.body.appendChild(el); App.paintIcons(el);
    var tr = $('.pv-track', el), thumbs = $$('.pv-thumbs button', el), unreg;
    function mark() {
      $('.pv-n', el).textContent = (k + 1) + ' / ' + photos.length;
      thumbs.forEach(function (t, n) { t.classList.toggle('on', n === k); });
      var t = thumbs[k]; if (t) t.parentNode.scrollTo({ left: t.offsetLeft - t.parentNode.clientWidth / 2 + t.clientWidth / 2, behavior: 'smooth' });
    }
    function close() { if (!el.parentNode) return; unreg(); el.classList.remove('in'); setTimeout(function () { el.remove(); }, 200); }
    unreg = App.pushOverlay(close);
    requestAnimationFrame(function () { tr.scrollLeft = k * tr.clientWidth; mark(); el.classList.add('in'); });
    tr.addEventListener('scroll', App.debounce(function () { var n = Math.round(tr.scrollLeft / tr.clientWidth); if (n !== k) { k = n; mark(); } }, 60), { passive: true });
    thumbs.forEach(function (t) { t.addEventListener('click', function () { k = +t.dataset.t; tr.scrollTo({ left: k * tr.clientWidth, behavior: 'smooth' }); mark(); }); });
    $('.pv-x', el).addEventListener('click', close);
  };

  App.route('/imovel/:ref', function (p) {
    if (!App.propsOn()) { off(App.screen({ title: 'Imóvel', back: true, noTabs: true, html: '' })); return; }
    var view = App.screen({ title: 'Imóvel', back: true, noTabs: true, plain: true, html: App.loading(),
      actions: '<button class="icon-btn" id="pd-share" aria-label="Compartilhar">' + ic('share-2') + '</button><button class="icon-btn pd-favbtn" id="pd-fav" aria-label="Favoritar">' + ic('heart') + '</button>' });
    var P = null, c = App.propCfg();
    App.api('/properties/' + encodeURIComponent(p.ref)).then(function (j) { P = j.data; draw(); }).catch(function (e) { view.innerHTML = App.errorBox(e); App.paintIcons(view); });
    function spec(icon, v, one, many) { return !v ? '' : '<span class="pd-chip">' + ic(icon) + '<b>' + esc(v) + '</b> ' + esc(+v === 1 ? one : many) + '</span>'; }
    function draw() {
      var x = P, a = x.advertiser || {}, rent = x.deal === 'aluguel', ph = x.photos && x.photos.length ? x.photos : [x.cover];
      var canTalk = !x.is_owner && x.status === 'ativo';
      $('#topbar .tb-title b').textContent = x.category_name || 'Imóvel';
      $('#pd-fav').dataset.fav = x.id; $('#pd-fav').classList.toggle('on', !!x.is_favorite);
      var total = (+x.price || 0) + (+x.condo_fee || 0) + (+x.iptu || 0);
      var u = S.user || {}, mi = x.my_interest, sent = mi && !mi.can_resend;
      view.innerHTML =
        // galeria
        '<div class="pd-gal"><div class="pc-track" id="pd-track">' + ph.map(function (src, k) { return '<img src="' + esc(src) + '" alt="" data-ph="' + k + '"' + (k > 1 ? ' loading="lazy"' : '') + '>'; }).join('') + '</div>' +
        ((x.badges || []).length ? '<div class="pc-badges">' + x.badges.map(function (b) { return '<span>' + esc(b) + '</span>'; }).join('') + '</div>' : '') +
        '<button class="pd-count" id="pd-count">' + ic('images', 'ic-sm') + '<span>1 / ' + ph.length + '</span></button></div>' +
        '<div class="pd-body">' +
        (x.status !== 'ativo' ? '<div class="warn-box mb-3">' + ic('eye-off') + '<p>Este anúncio está <b>' + esc(x.status_label) + '</b> e não aparece na vitrine.</p></div>' : '') +
        // título e endereço
        '<p class="pd-kicker">' + esc((x.category_name || '') + ' para ' + (rent ? 'alugar' : 'comprar')) + '<span>Cód. ' + esc(x.code) + '</span></p>' +
        '<h1 class="pd-title">' + esc(x.title) + '</h1>' +
        '<p class="pd-addr">' + ic('map-pin', 'ic-sm') + '<span>' + esc([x.neighborhood, x.city && x.city + '/' + x.state].filter(Boolean).join(', ')) + (x.distance_label ? ' · ' + esc(x.distance_label) + ' de você' : '') + '</span></p>' +
        // características
        '<div class="pd-chips">' + (x.area_m2 ? '<span class="pd-chip">' + ic('ruler') + '<b>' + esc(x.area_m2) + ' m²</b></span>' : '') +
        spec('bed-double', x.bedrooms, 'quarto', 'quartos') + spec('bath', x.suites || '', 'suíte', 'suítes') + spec('shower-head', x.bathrooms, 'banheiro', 'banheiros') + spec('car', x.parking, 'vaga', 'vagas') + '</div>' +
        // valores
        '<section class="pd-sec"><div class="pd-values"><div class="pd-vmain"><small>' + (rent ? 'Aluguel' : 'Valor de venda') + '</small><b>' + esc(x.price_label) + '</b></div>' +
        '<dl>' + (x.condo_fee ? '<div><dt>Condomínio</dt><dd>' + brl(x.condo_fee) + '</dd></div>' : '') + (x.iptu ? '<div><dt>IPTU</dt><dd>' + brl(x.iptu) + '</dd></div>' : '') +
        (rent && (x.condo_fee || x.iptu) ? '<div class="tot"><dt>Total por mês</dt><dd>' + brl(total) + '</dd></div>' : '') +
        (!rent && (x.condo_fee || x.iptu) ? '<div class="sub"><dt>Custo mensal (cond. + IPTU)</dt><dd>' + brl((+x.condo_fee || 0) + (+x.iptu || 0)) + '</dd></div>' : '') + '</dl>' +
        (!rent && App.simOn && App.simOn() ? '<button class="pd-simlink" data-go="/simulador?valor=' + Math.round(+x.price || 0) + '">' + ic('calculator', 'ic-sm') + ' Simular financiamento deste imóvel' + ic('chevron-right', 'ic-sm') + '</button>' : '') + '</div></section>' +
        // no imóvel
        ((x.features || []).length ? '<section class="pd-sec"><h2>No imóvel</h2><div class="pd-feats">' + x.features.map(function (f) { return '<span>' + ic('check', 'ic-sm') + esc(f) + '</span>'; }).join('') + '</div></section>' : '') +
        // vídeo (opcional): no app o YouTube/Vimeo abre fora, arquivo .mp4 toca aqui
        (x.video ? '<section class="pd-sec"><h2>Vídeo do imóvel</h2>' + (x.video.type === 'file'
          ? '<div class="pd-video"><video src="' + esc(x.video.src) + '" controls preload="metadata" playsinline></video></div>'
          : '<button class="pd-video pd-video-btn" id="pd-video" style="' + (x.video.thumb ? 'background-image:url(' + esc(x.video.thumb) + ')' : '') + '"><span class="pd-video-play">' + ic('play') + '</span><small>Assistir no ' + (x.video.provider === 'vimeo' ? 'Vimeo' : 'YouTube') + '</small></button>') + '</section>' : '') +
        // descrição
        (x.description ? '<section class="pd-sec"><h2>Sobre o imóvel</h2><p class="pd-desc clamp" id="pd-desc">' + esc(x.description) + '</p><button class="link-btn mt-2" id="pd-more" hidden>Ler mais ' + ic('chevron-down', 'ic-sm') + '</button></section>' : '') +
        // banners de anúncio (Admin > Banners > Página do imóvel)
        ((x.banners || []).length ? '<section class="pd-sec pd-ads">' + x.banners.map(App.bannerStrip).join('') + '</section>' : '') +
        // localização
        (x.lat ? '<section class="pd-sec"><h2>Localização</h2><p class="pd-addr2">' + esc([x.neighborhood, x.city && x.city + '/' + x.state].filter(Boolean).join(', ')) + '</p><div class="pd-map" id="pd-map"><span class="pd-map-tag">' + ic('expand', 'ic-sm') + ' Abrir no mapa</span></div><p class="hint mt-2">A localização é aproximada. O endereço completo é informado pelo anunciante.</p></section>' : '') +
        // anunciante + contato
        '<section class="pd-sec"><h2>Anunciante</h2><div class="pd-adv">' + (a.type === 'corretor' || !a.avatar ? App.avatar(a.name, a.avatar, 48) : '<span class="pd-adv-logo"><img src="' + esc(a.avatar) + '" alt=""></span>') + '<div class="flex-1"><b>' + esc(a.name || '') + '</b><small>' + esc(a.type === 'corretor' ? 'Corretor(a) de imóveis' : 'Anúncio da plataforma') + (a.creci ? ' · ' + esc(a.creci) : '') + '</small></div>' + ic('badge-check', 'pd-ok') + '</div>' +
        '</section>' +
        (canTalk ? '<section class="pd-sec" id="pd-msg">' + (sent ? sentBox(mi) :
          '<h2>Gostou deste imóvel?</h2><p class="hint">' + (mi ? 'Você já demonstrou interesse em ' + esc(mi.created_label) + '. Pode registrar de novo.' : 'Deixe seus dados e o corretor fala com você.') + '</p>' +
          '<form id="pd-form" class="mt-3">' +
          '<div class="field"><label>Seu nome</label><input class="input" name="name" value="' + esc(u.name || '') + '" autocomplete="name"></div>' +
          '<div class="field"><label>Celular (WhatsApp)</label><input class="input" name="phone" inputmode="tel" value="' + esc(App.phoneFmt(u.phone || '')) + '" placeholder="(11) 99999-9999"></div>' +
          '<div class="field"><label>E-mail <small class="muted">(opcional)</small></label><input class="input" name="email" type="email" value="' + esc(u.email || '') + '"></div>' +
          '<label class="consent"><input type="checkbox" name="consent" checked><span>Autorizo o envio dos meus dados aos corretores deste imóvel.</span></label>' +
          '<button class="btn btn-primary btn-lg btn-block mt-3" type="submit">' + ic(S.token ? 'message-square' : 'heart') + (S.token ? ' Falar com o corretor' : ' Tenho interesse') + '</button>' +
          (S.token ? '' : '<p class="hint center mt-2">' + ic('lock', 'ic-sm') + ' Em seguida você entra ou cria sua conta e volta para este imóvel.</p>') +
          '</form>') + '</section>' : '') +
        '<p class="pd-safe">' + ic('shield-check', 'ic-sm') + ' Nunca faça pagamentos antecipados para reservar ou visitar um imóvel.</p>' +
        ((x.similar || []).length ? '<section class="pd-sec"><h2>Imóveis parecidos</h2><div class="h-scroller px-sim" id="pd-sim">' + x.similar.map(function (s) { return App.propCard(s, true); }).join('') + '</div></section>' : '') +
        '</div>' +
        // barra fixa
        (x.is_owner ? '<div class="pd-bar"><button class="btn btn-dark btn-lg flex-1" data-go="/p/imovel/' + x.id + '">' + ic('pencil') + ' Editar meu anúncio</button></div>'
          : canTalk ? '<div class="pd-bar"><button class="btn ' + (sent ? 'btn-outline' : 'btn-primary') + ' btn-lg flex-1" id="pb-msg">' + ic(sent ? 'check' : 'heart') + (sent ? ' Interesse registrado' : ' Tenho interesse') + '</button></div>' : '');
      document.body.classList.add('pd-on');
      App.paintIcons(view);
      bind();
    }
    function bind() {
      var x = P, ph = x.photos && x.photos.length ? x.photos : [x.cover];
      var tr = $('#pd-track', view), cnt = $('#pd-count span', view);
      tr.addEventListener('scroll', App.debounce(function () { cnt.textContent = (Math.round(tr.scrollLeft / tr.clientWidth) + 1) + ' / ' + ph.length; }, 50), { passive: true });
      tr.addEventListener('click', function (e) { var im = e.target.closest('[data-ph]'); if (im) App.photoViewer(ph, +im.dataset.ph, x.title); });
      $('#pd-count', view).addEventListener('click', function () { App.photoViewer(ph, Math.round(tr.scrollLeft / tr.clientWidth), x.title); });
      var sim = $('#pd-sim', view); if (sim) App.bindPropCards(sim);
      var vb = $('#pd-video', view); if (vb) vb.addEventListener('click', function () { App.openExternal(x.video.url); });
      $$('.pd-ads [data-link]', view).forEach(function (b) { b.addEventListener('click', function () { App.openLink(b.dataset.target, b.dataset.link); }); });
      var desc = $('#pd-desc', view), more = $('#pd-more', view);
      if (desc && desc.scrollHeight > desc.clientHeight + 4) {
        more.hidden = false;
        more.addEventListener('click', function () { var open = desc.classList.toggle('clamp'); more.innerHTML = (open ? 'Ler mais ' + ic('chevron-down', 'ic-sm') : 'Mostrar menos ' + ic('chevron-up', 'ic-sm')); App.paintIcons(more); });
      }
      if (x.lat) App.leaflet().then(function (L) {
        var el = $('#pd-map', view); if (!el) return;
        var m = L.map(el, { zoomControl: false, dragging: false, scrollWheelZoom: false, doubleClickZoom: false, touchZoom: false, boxZoom: false, keyboard: false, attributionControl: false }).setView([x.lat, x.lng], 15);
        App.grayTiles(L, m);
        L.circle([x.lat, x.lng], { radius: 260, color: '#1577B6', weight: 1.5, fillOpacity: .12 }).addTo(m);
        el.addEventListener('click', function () { App.openExternal('https://www.openstreetmap.org/?mlat=' + x.lat + '&mlon=' + x.lng + '#map=16/' + x.lat + '/' + x.lng); });
      }).catch(function () { var el = $('#pd-map', view); if (el) el.remove(); });
      // interesse
      var f = $('#pd-form', view);
      if (f) {
        f.phone.addEventListener('input', function () { f.phone.value = App.phoneFmt(App.digits(f.phone.value).slice(0, 11)); });
        f.addEventListener('submit', function (e) { e.preventDefault(); send(f); });
      }
      var msg = $('#pb-msg', view);
      if (msg) msg.addEventListener('click', function () {
        var sec = $('#pd-msg', view); if (!sec) return;
        window.scrollTo({ top: sec.getBoundingClientRect().top + window.scrollY - 70, behavior: 'smooth' });
        var ff = $('#pd-form', view); if (ff) setTimeout(function () { try { (ff.name.value ? ff.phone : ff.name).focus({ preventScroll: true }); } catch (x2) {} }, 450);
      });
    }
    function sentBox(it) {
      return '<div class="success-box big">' + ic('circle-check') + '<div><b>Interesse registrado!</b><small>Em breve o corretor irá entrar em contato com você.</small>' +
        (it && it.created_label ? '<small class="mt-2">Enviado em ' + esc(it.created_label) + '. Você poderá reenviar a partir de ' + esc(it.resend_label) + '.</small>' : '') + '</div></div>';
    }
    function send(f) {
      if (!f.name.value.trim()) { App.toast('Informe seu nome.', 'error'); f.name.focus(); return; }
      var ph = App.digits(f.phone.value);
      if (ph.length < 10 && !f.email.value.trim()) { App.toast('Informe seu celular ou e-mail.', 'error'); f.phone.focus(); return; }
      if (!f.consent.checked) { App.toast('Autorize o envio dos seus dados.', 'error'); return; }
      var data = { intent: 'informacoes', name: f.name.value.trim(), phone: ph, email: f.email.value.trim(), consent: true, source: 'imovel' };
      if (!S.token) {
        // visitante: guarda o interesse, entra/cria a conta e volta para este imóvel (o servidor registra junto com o login)
        App.LS.set('pending_interest', Object.assign({ property_id: P.id, ts: Date.now() }, data));
        App.requireLogin(App.current.path, false);
        return;
      }
      App.busy($('button[type=submit]', f), App.api('/properties/' + P.id + '/contact', { method: 'POST', data: data })).then(function (j) {
        $('#pd-msg', view).innerHTML = sentBox(j.interest);
        var b = $('#pb-msg', view); if (b) { b.classList.remove('btn-primary'); b.classList.add('btn-outline'); b.innerHTML = ic('check') + ' Interesse registrado'; }
        App.paintIcons(view);
        App.toast(j.message || 'Interesse registrado!', 'success');
      }).catch(function () {});
    }
    window.addEventListener('hashchange', function once() { document.body.classList.remove('pd-on'); window.removeEventListener('hashchange', once); });
    $('#pd-fav').addEventListener('click', function () { if (P) toggleFav(this, P.id); });
    $('#pd-share').addEventListener('click', function () {
      if (!P) return;
      var text = P.title + ' · ' + P.price_label;
      if (navigator.share) navigator.share({ title: P.title, text: text, url: P.url }).catch(function () {});
      else App.copy(P.url, 'Link copiado!');
    });
  });

  /* ---------------- favoritos ---------------- */
  App.route('/favoritos', function () {
    if (!App.propsOn()) { off(App.screen({ title: 'Favoritos', tab: '/favoritos', html: '' })); return; }
    var view = App.screen({ title: 'Favoritos', tab: '/favoritos', html: App.loading() });
    if (!S.token) {
      view.innerHTML = App.empty('heart', 'Entre para ver seus favoritos', 'Toque no coração dos imóveis para guardar aqui e comparar depois.',
        '<button class="btn btn-primary mt-3" id="fv-login">' + ic('log-in') + ' Entrar ou criar conta</button><button class="btn btn-ghost mt-2" data-go="/imoveis">Explorar imóveis</button>');
      App.paintIcons(view);
      $('#fv-login', view).addEventListener('click', function () { App.requireLogin('/favoritos', false); });
      return;
    }
    App.api('/favorites').then(function (j) {
      view.innerHTML = j.data.length ? '<p class="muted mb-3">' + App.plural(j.data.length, 'imóvel salvo', 'imóveis salvos') + '</p><div class="px-list flat">' + j.data.map(function (x) { return App.propCard(x); }).join('') + '</div>'
        : App.empty('heart', 'Nenhum favorito ainda', 'Toque no coração dos imóveis que gostar para guardar aqui.', '<button class="btn btn-primary mt-3" data-go="/imoveis">' + ic('search') + ' Explorar imóveis</button>');
      App.paintIcons(view);
      App.bindPropCards(view);
      view.addEventListener('click', function (e) {
        var f = e.target.closest('[data-fav]'); if (!f) return;
        setTimeout(function () { if (!f.classList.contains('on')) { var c = f.closest('.pcard'); if (c) c.remove(); } }, 400);
      });
    }).catch(function (e) { view.innerHTML = App.errorBox(e); App.paintIcons(view); });
  });

  /* ================= corretor: meus imóveis ================= */
  function proGuard() {
    if (!S.isPro()) { App.go('/ativar-profissional', true); return false; }
    if (S.mode !== 'pro') S.setMode('pro');
    return true;
  }
  var ST_ACT = { pausado: ['pause', 'Pausar anúncio'], ativo: ['play', 'Reativar anúncio'], vendido: ['badge-check', 'Marcar como vendido/alugado'], arquivado: ['archive', 'Arquivar'] };
  function actionsSheet(x, done) {
    var acts = [];
    if (x.status === 'ativo') acts.push('pausado', 'vendido', 'arquivado');
    else if (x.status === 'pausado') acts.push('ativo', 'vendido', 'arquivado');
    else if (x.status === 'vendido') acts.push('ativo', 'arquivado');
    else if (x.status === 'arquivado' && x.published_at) acts.push('ativo');
    else if (x.status !== 'arquivado') acts.push('arquivado');
    var s = App.sheet({ title: x.code + ' · ' + x.status_label, html: '<div class="list card-list">' +
      (x.status === 'ativo' ? '<button class="list-item" data-go="/imovel/' + esc(x.code) + '"><span class="li-ic">' + ic('eye') + '</span><span class="li-tx"><b>Ver como o comprador vê</b></span></button>' : '') +
      '<button class="list-item" data-go="/p/imovel/' + x.id + '"><span class="li-ic">' + ic('pencil') + '</span><span class="li-tx"><b>Editar dados e fotos</b></span></button>' +
      '<button class="list-item" data-go="/p/interessados?imovel=' + x.id + '"><span class="li-ic">' + ic('users') + '</span><span class="li-tx"><b>Interessados</b><small>' + (x.contacts_count || 0) + ' no total' + (x.new_contacts ? ' · ' + x.new_contacts + ' novos' : '') + '</small></span></button>' +
      acts.map(function (k) { return '<button class="list-item" data-st="' + k + '"><span class="li-ic">' + ic(ST_ACT[k][0]) + '</span><span class="li-tx"><b>' + ST_ACT[k][1] + '</b></span></button>'; }).join('') +
      '<button class="list-item acc-delete" data-del><span class="li-ic">' + ic('trash-2') + '</span><span class="li-tx"><b>Excluir anúncio</b></span></button></div>' });
    $$('[data-go]', s.el).forEach(function (b) { b.addEventListener('click', function () { s.close(); }); });
    $$('[data-st]', s.el).forEach(function (b) {
      b.addEventListener('click', function () {
        App.busy(b, App.api('/pro/properties/' + x.id + '/status', { method: 'POST', data: { status: b.dataset.st } })).then(function (j) { s.close(); App.toast(j.message, 'success'); done(); }).catch(function () {});
      });
    });
    $('[data-del]', s.el).addEventListener('click', function () {
      s.close();
      App.confirm({ title: 'Excluir o anúncio ' + x.code + '?', message: 'O anúncio, as fotos e a lista de interessados serão apagados. Para só tirar do ar, use "Pausar".', okText: 'Excluir', danger: true }).then(function (ok) {
        if (!ok) return;
        App.api('/pro/properties/' + x.id + '/delete', { method: 'POST' }).then(function (j) { App.toast(j.message, 'success'); done(true); }).catch(function () {});
      });
    });
  }
  App.propActions = actionsSheet;

  App.route('/p/imoveis', function () {
    if (!proGuard()) return;
    var st = '';
    var view = App.screen({ title: 'Meus imóveis', back: true, html: '<div id="mi-top"></div><div id="mi-list">' + App.loading() + '</div>' });
    if (!App.propsOn()) { off(view); return; }
    var statuses = null;
    function load() {
      App.api('/pro/properties', { data: { status: st } }).then(function (j) {
        statuses = j.statuses || {};
        var top = $('#mi-top', view);
        top.innerHTML = (j.can_post ? '<button class="btn btn-primary btn-lg btn-block" data-go="/p/imovel/novo">' + ic('plus') + ' Anunciar imóvel</button>'
          : '<div class="warn-box">' + ic('lock') + '<div><b>Você ainda não pode anunciar</b><small>' + esc(j.block || '') + '</small></div></div>') +
          '<div class="chips scroll-x mt-3"><button class="chip' + (!st ? ' is-active' : '') + '" data-f="">Todos</button>' + Object.keys(statuses).map(function (k) {
            return '<button class="chip' + (st === k ? ' is-active' : '') + '" data-f="' + k + '">' + esc(statuses[k][0]) + '</button>';
          }).join('') + '</div>' +
          '<button class="list-item card mt-3" data-go="/p/interessados"><span class="li-ic">' + ic('heart-handshake') + '</span><span class="li-tx"><b>Leads de imóveis</b><small>Interessados nos seus anúncios e nos da plataforma</small></span>' + ic('chevron-right', 'muted') + '</button>';
        var box = $('#mi-list', view);
        box.innerHTML = j.data.length ? '<div class="stack mt-3">' + j.data.map(function (x) {
          return '<button class="mi-card" data-id="' + x.id + '"><img src="' + esc(x.cover) + '" alt=""><span class="mi-tx"><span class="row-between">' + App.statusPill(x.status_label, x.status_tone) + '<small class="muted">' + esc(x.code) + '</small></span>' +
            '<b>' + esc(x.title) + '</b><small>' + esc(x.price_label) + ' · ' + esc(x.neighborhood) + '</small>' +
            '<span class="mi-stats"><span>' + ic('eye', 'ic-sm') + x.views + '</span><span>' + ic('heart', 'ic-sm') + x.favorites_count + '</span><span>' + ic('users', 'ic-sm') + x.contacts_count + (x.new_contacts ? ' <em class="pill pill-danger">' + x.new_contacts + ' novo' + (x.new_contacts > 1 ? 's' : '') + '</em>' : '') + '</span></span>' +
            (x.status_reason && x.status !== 'ativo' ? '<small class="text-danger">' + esc(x.status_reason) + '</small>' : '') + '</span>' + ic('ellipsis-vertical', 'muted') + '</button>';
        }).join('') + '</div>' : App.empty('house', st ? 'Nenhum anúncio nesta situação' : 'Você ainda não anunciou imóveis', j.can_post ? 'Anuncie grátis e receba interessados direto no app.' : '');
        App.paintIcons(view);
        $$('[data-f]', view).forEach(function (b) { b.addEventListener('click', function () { st = b.dataset.f; load(); }); });
        var map = {}; j.data.forEach(function (x) { map[x.id] = x; });
        $$('.mi-card', view).forEach(function (b) { b.addEventListener('click', function () { actionsSheet(map[b.dataset.id], load); }); });
      }).catch(function (e) { $('#mi-list', view).innerHTML = App.errorBox(e); App.paintIcons(view); });
    }
    load();
  });

  /* formulário: novo e edição (com fotos) */
  App.route('/p/imovel/:id', function (p) {
    if (!proGuard()) return;
    var isNew = p.id === 'novo';
    var view = App.screen({ title: isNew ? 'Anunciar imóvel' : 'Editar anúncio', back: true, noTabs: true, html: App.loading() });
    if (!App.propsOn()) { off(view); return; }
    var c = App.propCfg(), ufs = (S.config && S.config.ufs) || [];
    var x = { deal: 'venda', category_id: '', title: '', description: '', video_url: '', price: '', condo_fee: '', iptu: '', area_m2: '', bedrooms: '', suites: '', bathrooms: '', parking: '', features: [], cep: '', street: '', show_street: false, neighborhood: '', city: '', state: 'SP', photo_items: [] };
    (isNew ? Promise.resolve(null) : App.api('/pro/properties/' + p.id)).then(function (j) {
      if (j) x = Object.assign(x, j.data);
      draw();
    }).catch(function (e) { view.innerHTML = App.errorBox(e); App.paintIcons(view); });
    var mm = function (v) { return v === null || v === undefined || v === '' ? '' : App.moneyMask(String(Math.round(v))); };
    var val = function (v) { return v === null || v === undefined ? '' : v; };
    function draw() {
      var types = c.property_types || [], deals = c.deals || {};
      var n = function (name, label) { return '<div class="field"><label>' + label + '</label><input class="input" name="' + name + '" inputmode="numeric" value="' + esc(val(x[name])) + '"></div>'; };
      view.innerHTML = (isNew ? '' : '<div class="card mb-3 row-between"><span>' + App.statusPill(x.status_label, x.status_tone) + ' <small class="muted">' + esc(x.code) + '</small></span><button class="btn btn-sm btn-outline" id="pf-act">' + ic('settings-2') + ' Ações</button></div>' +
          (x.status_reason && x.status !== 'ativo' ? '<div class="warn-box mb-3">' + ic('info') + '<p>' + esc(x.status_reason) + '</p></div>' : '') +
          '<div class="section-title">Fotos <small class="muted">(' + x.photo_items.length + ' de ' + (c.max_photos || 15) + ', a primeira é a capa)</small></div>' + photoGuide(x.photo_items.length < 4) + '<div class="pf-photos" id="pf-photos"></div>' +
          '<div class="grid-2 mt-2"><label class="btn btn-outline">' + ic('image-plus') + ' Galeria<input type="file" accept="image/*" multiple hidden id="pf-file"></label>' +
          '<label class="btn btn-outline">' + ic('camera') + ' Câmera<input type="file" accept="image/*" capture="environment" hidden id="pf-cam"></label></div>' +
          '<div class="section-title">Dados do imóvel</div>') +
        '<form id="pf" class="card">' +
        '<div class="seg">' + Object.keys(deals).map(function (k) { return '<button type="button" data-d="' + k + '" class="' + (x.deal === k ? 'is-active' : '') + '">' + (k === 'venda' ? 'Venda' : 'Aluguel') + '</button>'; }).join('') + '</div>' +
        '<div class="field"><label>Tipo de imóvel</label><select class="input" name="category_id"><option value="">Escolha</option>' + types.map(function (t) { return '<option value="' + t.id + '"' + (String(x.category_id) === String(t.id) ? ' selected' : '') + '>' + esc(t.name) + '</option>'; }).join('') + '</select></div>' +
        '<div class="field"><label>Título do anúncio</label><input class="input" name="title" maxlength="160" value="' + esc(x.title) + '" placeholder="Ex.: Apartamento com varanda perto do metrô"></div>' +
        '<div class="field"><label>Descrição</label><textarea class="input" name="description" rows="5" maxlength="5000">' + esc(val(x.description)) + '</textarea></div>' +
        '<div class="field"><label>Vídeo do imóvel <small class="muted">(opcional)</small></label><input class="input" name="video_url" type="url" inputmode="url" maxlength="255" value="' + esc(val(x.video_url)) + '" placeholder="Link do YouTube, Vimeo ou .mp4"><small class="hint">Não é obrigatório. Se tiver um tour em vídeo, cole o link.</small></div>' +
        '<div class="field"><label id="pf-pl">' + (x.deal === 'aluguel' ? 'Aluguel por mês (R$)' : 'Preço de venda (R$)') + '</label><input class="input" name="price" inputmode="numeric" value="' + esc(mm(x.price)) + '"></div>' +
        '<div class="grid-2"><div class="field"><label>Condomínio (R$/mês)</label><input class="input" name="condo_fee" inputmode="numeric" value="' + esc(mm(x.condo_fee)) + '"></div>' +
        '<div class="field"><label>IPTU (R$/mês)</label><input class="input" name="iptu" inputmode="numeric" value="' + esc(mm(x.iptu)) + '"></div></div>' +
        '<div class="grid-2">' + n('area_m2', 'Área (m²)') + n('bedrooms', 'Quartos') + n('suites', 'Suítes') + n('bathrooms', 'Banheiros') + n('parking', 'Vagas') + '</div>' +
        ((c.features || []).length ? '<label class="label-s">Recursos</label><div class="chips mb-3">' + c.features.map(function (f) { return '<button type="button" class="chip' + (x.features.indexOf(f) > -1 ? ' is-active' : '') + '" data-ft="' + esc(f) + '">' + esc(f) + '</button>'; }).join('') + '</div>' : '') +
        '<label class="label-s">Endereço</label><div class="field"><label>CEP</label><input class="input" name="cep" inputmode="numeric" maxlength="9" value="' + esc(x.cep ? App.cepFmt(x.cep) : '') + '"></div>' +
        '<div class="field"><label>Rua e número <small class="muted">(opcional)</small></label><input class="input" name="street" value="' + esc(val(x.street)) + '"></div>' +
        '<label class="toggle mb-3"><input type="checkbox" name="show_street"' + (x.show_street ? ' checked' : '') + '><span></span><b>Mostrar a rua no anúncio</b></label>' +
        '<div class="field"><label>Bairro</label><input class="input" name="neighborhood" value="' + esc(val(x.neighborhood)) + '"></div>' +
        '<div class="grid-uf"><div class="field"><label>UF</label><select class="input" name="state">' + ufs.map(function (u) { return '<option' + (x.state === u ? ' selected' : '') + '>' + u + '</option>'; }).join('') + '</select></div>' +
        '<div class="field"><label>Cidade</label><input class="input" name="city" value="' + esc(val(x.city)) + '"></div></div>' +
        '<button class="btn btn-primary btn-lg btn-block" type="submit">' + ic('save') + (isNew ? ' Salvar e adicionar fotos' : ' Salvar alterações') + '</button></form>' +
        (isNew ? '<p class="hint center mt-3">' + ic('info', 'ic-sm') + ' Depois de salvar você adiciona as fotos.</p>' + photoGuide(true) : '');
      App.paintIcons(view);
      bind();
      if (!isNew) drawPhotos();
    }
    // guia de fotos (Admin > Regras > Imóveis > Guia de fotos do anúncio)
    function photoGuide(open) {
      var g = c.photo_guide || [];
      if (!g.length) return '';
      return '<details class="pf-guide"' + (open ? ' open' : '') + '><summary><span class="pf-guide-ic">' + ic('camera') + '</span><span class="flex-1"><b>Como fotografar o imóvel</b><small>Siga o guia: boas fotos trazem mais contatos.</small></span>' + ic('chevron-down', 'pf-guide-chev') + '</summary>' +
        '<ol>' + g.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ol></details>';
    }
    function drawPhotos() {
      var box = $('#pf-photos', view); if (!box) return;
      box.innerHTML = x.photo_items.length ? x.photo_items.map(function (ph, k) {
        return '<div class="pf-ph"><img src="' + esc(ph.url) + '" alt="">' + (k === 0 ? '<span class="pf-cover">Capa</span>' : '') +
          '<div class="pf-tools">' + (k > 0 ? '<button type="button" data-up="' + k + '" aria-label="Mover para antes">' + ic('chevron-left') + '</button>' : '') +
          '<button type="button" data-rm="' + ph.id + '" aria-label="Remover">' + ic('trash-2') + '</button>' +
          (k < x.photo_items.length - 1 ? '<button type="button" data-down="' + k + '" aria-label="Mover para depois">' + ic('chevron-right') + '</button>' : '') + '</div></div>';
      }).join('') : '<div class="pf-empty">' + ic('image') + '<small>Sem fotos. Anúncios com fotos recebem muito mais interessados.</small></div>';
      App.paintIcons(box);
      var t = $('.section-title small', view); if (t) t.textContent = '(' + x.photo_items.length + ' de ' + (c.max_photos || 15) + ', a primeira é a capa)';
    }
    function saveOrder() { App.api('/pro/properties/' + x.id + '/photos/order', { method: 'POST', data: { ids: x.photo_items.map(function (ph) { return ph.id; }) }, silent: true }).catch(function () {}); }
    function upload(files) {
      files = Array.prototype.slice.call(files || []);
      var chain = Promise.resolve();
      files.forEach(function (file) {
        chain = chain.then(function () {
          var fd = new FormData(); fd.append('file', file);
          App.toast('Enviando foto...');
          return App.api('/pro/properties/' + x.id + '/photos', { method: 'POST', data: fd, timeout: 60000 }).then(function (j) { x.photo_items.push(j.data); drawPhotos(); });
        });
      });
      chain.then(function () { if (files.length) App.toast(files.length > 1 ? 'Fotos adicionadas.' : 'Foto adicionada.', 'success'); }).catch(function () {});
    }
    function bind() {
      var f = $('#pf', view), deal = x.deal;
      $$('[data-d]', f).forEach(function (b) { b.addEventListener('click', function () { deal = b.dataset.d; $$('[data-d]', f).forEach(function (o) { o.classList.toggle('is-active', o === b); }); $('#pf-pl', f).textContent = deal === 'aluguel' ? 'Aluguel por mês (R$)' : 'Preço de venda (R$)'; }); });
      $$('[data-ft]', f).forEach(function (b) { b.addEventListener('click', function () { b.classList.toggle('is-active'); }); });
      ['price', 'condo_fee', 'iptu'].forEach(function (k) { var i = f[k]; i.addEventListener('input', function () { i.value = App.moneyMask(i.value); }); });
      f.cep.addEventListener('input', function () {
        f.cep.value = App.cepFmt(f.cep.value);
        var d = App.digits(f.cep.value); if (d.length !== 8) return;
        App.api('/geo/cep/' + d, { silent: true }).then(function (j) {
          var a = j.data;
          if (a.street && !f.street.value) f.street.value = a.street;
          if (a.neighborhood) f.neighborhood.value = a.neighborhood;
          if (a.city) f.city.value = a.city;
          if (a.state) f.state.value = a.state;
        }).catch(function () {});
      });
      f.addEventListener('submit', function (e) {
        e.preventDefault();
        var data = { deal: deal, category_id: f.category_id.value, title: f.title.value.trim(), description: f.description.value.trim(), video_url: f.video_url.value.trim(),
          price: App.digits(f.price.value), condo_fee: App.digits(f.condo_fee.value), iptu: App.digits(f.iptu.value),
          area_m2: f.area_m2.value, bedrooms: f.bedrooms.value, suites: f.suites.value, bathrooms: f.bathrooms.value, parking: f.parking.value,
          features: $$('[data-ft].is-active', f).map(function (b) { return b.dataset.ft; }),
          cep: App.digits(f.cep.value), street: f.street.value.trim(), show_street: f.show_street.checked, neighborhood: f.neighborhood.value.trim(), city: f.city.value.trim(), state: f.state.value };
        if (!data.category_id) { App.toast('Escolha o tipo de imóvel.', 'error'); return; }
        if (!data.price) { App.toast('Informe o preço.', 'error'); return; }
        var req = isNew ? App.api('/pro/properties', { method: 'POST', data: data }) : App.api('/pro/properties/' + x.id, { method: 'PUT', data: data });
        App.busy($('button[type=submit]', f), req).then(function (j) {
          App.toast(j.message, 'success');
          if (isNew) { App.go('/p/imovel/' + j.data.id, true); return; }
          x = Object.assign(x, j.data); draw();
        }).catch(function () {});
      });
      if (isNew) return;
      $('#pf-act', view).addEventListener('click', function () { actionsSheet(x, function (gone) { if (gone) App.back('/p/imoveis'); else App.render(); }); });
      ['#pf-file', '#pf-cam'].forEach(function (s) { $(s, view).addEventListener('change', function () { upload(this.files); this.value = ''; }); });
      $('#pf-photos', view).addEventListener('click', function (e) {
        var b = e.target.closest('button'); if (!b) return;
        if (b.dataset.rm) {
          App.confirm({ title: 'Remover esta foto?', okText: 'Remover', danger: true }).then(function (ok) {
            if (!ok) return;
            App.api('/pro/properties/' + x.id + '/photos/' + b.dataset.rm + '/delete', { method: 'POST' }).then(function () {
              x.photo_items = x.photo_items.filter(function (ph) { return String(ph.id) !== b.dataset.rm; }); drawPhotos();
            }).catch(function () {});
          });
          return;
        }
        var k = +(b.dataset.up || b.dataset.down), to = b.dataset.up !== undefined ? k - 1 : k + 1;
        var it = x.photo_items.splice(k, 1)[0]; x.photo_items.splice(to, 0, it);
        drawPhotos(); saveOrder();
      });
    }
  });

  /* leads de imóveis: interessados nos meus imóveis e nos imóveis da plataforma (embaçados até desbloquear) */
  App.route('/p/interessados', function (p, q) {
    if (!proGuard()) return;
    var scope = q.aba === 'plataforma' ? 'plataforma' : 'meus';
    var view = App.screen({ title: 'Leads de imóveis', back: true, noTabs: true, html: '<div id="it-f"></div><div id="it-l">' + App.loading() + '</div>' });
    if (!App.propsOn()) { off(view); return; }
    var COIN = App.coin ? App.coin() : 'moedas';
    function card(c) {
      var pr = c.property || {}, tags = '';
      if (c.lead_location) tags += '<span class="pl-tag">' + ic('map-pin', 'ic-sm') + ' Mora em ' + esc(c.lead_location) + '</span>';
      if (c.class_label) tags += App.statusPill('Lead ' + c.class_label.toLowerCase(), c.class_tone);
      tags += '<span class="pl-tag">' + ic(c.source === 'match' ? 'heart' : 'mouse-pointer-click', 'ic-sm') + ' ' + esc(c.source_label) + '</span><span class="pl-tag">' + ic('clock', 'ic-sm') + ' ' + esc(App.ago(c.created_at)) + '</span>';
      var head = '<div class="pl-top"><span class="pl-ph">' + (pr.photo ? '<img src="' + esc(pr.photo) + '" alt="">' : ic('house')) + '</span><div class="pl-head">' +
        '<span class="pl-kicker">' + ic('sparkles', 'ic-sm') + ' ' + (pr.platform ? 'Lead de imóvel da plataforma' : 'Um lead se interessou pelo seu imóvel') + '</span>' +
        '<b class="pl-prop">' + esc(pr.code + ' · ' + pr.title) + '</b><small class="pl-sub">' + esc(pr.location + ' · ' + pr.price_label) + '</small></div></div>' +
        '<div class="pl-tags">' + tags + '</div>';
      if (c.unlocked) {
        var ct = c.contact || {}, sts = window.__plSts || {};
        return '<div class="pl-card is-open">' + head +
          '<div class="pl-person">' + App.avatar(ct.name, null, 40) + '<div class="flex-1"><b>' + esc(ct.name) + '</b><small>' + esc([ct.phone_label, ct.email].filter(Boolean).join(' · ')) + '</small></div>' +
          App.statusPill(c.unlock.is_exclusive ? 'Exclusivo' : c.unlock.position + 'º corretor', 'success') + '</div>' +
          (ct.message ? '<p class="pl-msg">' + esc(ct.message) + '</p>' : '') +
          '<div class="pc-actions">' + (ct.whatsapp ? '<button class="btn btn-success" data-external="' + esc(ct.whatsapp) + '">' + ic('message-circle') + ' WhatsApp</button><button class="btn btn-outline" data-external="tel:+55' + esc(ct.phone) + '">' + ic('phone') + ' Ligar</button>' : '') +
          (ct.email ? '<button class="btn btn-outline" data-external="mailto:' + esc(ct.email) + '">' + ic('mail') + '</button>' : '') + '</div>' +
          '<select class="input mt-3" data-cs="' + c.id + '">' + Object.keys(sts).map(function (k) { return '<option value="' + k + '"' + (c.unlock.status === k ? ' selected' : '') + '>' + esc(sts[k]) + '</option>'; }).join('') + '</select></div>';
      }
      var slots = '';
      for (var i = 1; i <= c.max_unlocks; i++) slots += '<i class="' + (i <= c.unlock_count ? 'is-used' : '') + '"></i>';
      return '<div class="pl-card ' + (c.sold_out ? 'is-gone' : 'is-locked') + '">' + head +
        '<div class="pl-blur"><div class="pl-blur-rows" aria-hidden="true"><div><span class="pl-av">?</span><b>' + esc(c.name_blur) + '</b></div><div>' + ic('phone', 'ic-sm') + ' ' + esc(c.phone_blur || '(••) •••••-••••') + '</div><div>' + ic('mail', 'ic-sm') + ' ' + esc(c.email_blur || '•••••@•••••') + '</div></div>' +
        '<div class="pl-lock"><span>' + ic('lock') + '</span>' + (c.sold_out ? 'Lead esgotado' : 'Desbloqueie para ver nome e contatos') + '</div></div>' +
        '<div class="pl-slots">' + slots + '<span>' + (c.sold_out ? 'Sem vagas' : c.max_unlocks > 1 ? c.slots_left + ' de ' + c.max_unlocks + ' vagas · você seria o ' + c.next_position + 'º' : 'Só você recebe este lead') + '</span></div>' +
        (c.sold_out ? '' : '<div class="pl-buy"><button class="btn btn-primary btn-lg btn-block" data-ul="' + c.id + '" data-cost="' + c.cost + '" data-pos="' + c.next_position + '">' + ic('unlock') + ' Desbloquear por ' + c.cost + ' ' + esc(COIN) + '</button>' +
          (c.exclusive_cost ? '<button class="btn btn-outline btn-block pl-excl" data-ul="' + c.id + '" data-ex="1" data-cost="' + c.exclusive_cost + '">' + ic('crown') + ' Comprar com exclusividade · ' + c.exclusive_cost + '</button>' : '') + '</div>') +
        '</div>';
    }
    function load() {
      App.api('/pro/property-contacts', { data: { scope: scope, property_id: q.imovel || '' } }).then(function (j) {
        var n = j.counts || {};
        window.__plSts = j.statuses || {};
        $('#it-f', view).innerHTML = '<div class="pl-bal">' + ic('coins') + '<span><b>' + (j.balance || 0) + '</b> ' + esc(COIN) + '</span><button class="btn btn-outline btn-sm" data-go="/p/carteira">Comprar</button></div>' +
          '<div class="seg mb-3" id="pl-seg"><button data-s="meus" class="' + (scope === 'meus' ? 'is-active' : '') + '">' + ic('house') + ' Meus imóveis' + (n.meus ? ' <em class="pill pill-danger">' + n.meus + '</em>' : '') + '</button>' +
          '<button data-s="plataforma" class="' + (scope === 'plataforma' ? 'is-active' : '') + '">' + ic('building-2') + ' Plataforma' + (n.plataforma ? ' <em class="pill pill-danger">' + n.plataforma + '</em>' : '') + '</button></div>' +
          '<p class="hint mb-3">O 1º corretor a desbloquear paga mais; o 3º, menos. O 1º também pode comprar com exclusividade.</p>';
        $('#it-l', view).innerHTML = j.data.length ? '<div class="stack">' + j.data.map(card).join('') + '</div>'
          : App.empty('heart-handshake', scope === 'plataforma' ? 'Nenhum lead de imóvel da plataforma agora' : 'Nenhum interessado nos seus imóveis ainda', scope === 'plataforma' ? 'Quando alguém se interessar por um imóvel da equipe, o lead aparece aqui para até 3 corretores.' : 'Quando alguém se interessar por um anúncio seu, você recebe um aviso.');
        App.paintIcons(view);
        $$('#pl-seg button', view).forEach(function (b) { b.addEventListener('click', function () { scope = b.dataset.s; q.imovel = ''; load(); }); });
        $$('[data-cs]', view).forEach(function (s) { s.addEventListener('change', function () { App.api('/pro/property-contacts/' + s.dataset.cs, { method: 'PUT', data: { status: s.value } }).then(function (r) { App.toast(r.message || 'Atualizado.', 'success'); }).catch(function () {}); }); });
        $$('[data-ul]', view).forEach(function (b) {
          b.addEventListener('click', function () {
            var ex = b.dataset.ex === '1';
            App.confirm(ex ? { title: 'Comprar com exclusividade?', message: 'Você paga ' + b.dataset.cost + ' ' + COIN + ' e nenhum outro corretor poderá desbloquear este lead.', okText: 'Comprar exclusivo' }
              : { title: 'Desbloquear este lead?', message: 'Você será o ' + b.dataset.pos + 'º corretor e paga ' + b.dataset.cost + ' ' + COIN + '. O nome e os contatos aparecem na hora.', okText: 'Desbloquear' }).then(function (ok) {
              if (!ok) return;
              App.busy(b, App.api('/pro/property-contacts/' + b.dataset.ul + '/unlock', { method: 'POST', data: { exclusive: ex ? 1 : 0 } })).then(function (r) {
                App.toast(r.message, 'success'); if (App.refreshBalance) App.refreshBalance(); load();
              }).catch(function () {});
            });
          });
        });
      }).catch(function (e) { $('#it-l', view).innerHTML = App.errorBox(e); App.paintIcons(view); });
    }
    load();
  });
})();
