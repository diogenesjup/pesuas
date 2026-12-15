/* Localização de quem usa o app (vale com ou sem o módulo de imóveis):
   chip "Você está em" no início, escolha por CEP/cidade ou GPS, envio para a conta e para o login,
   e a tela "Perto de mim" (mapa cinza + lista por distância) quando os imóveis estão ligados. */
(function () {
  'use strict';
  var App = window.App, $ = App.$, $$ = App.$$, esc = App.esc, ic = App.icon, S = App.store;

  /* ---------------- armazenamento ---------------- */
  /** "Bairro, Cidade/UF" -> {city, state} */
  App.splitPlace = function (label) {
    var s = String(label || '').trim(), uf = '', m = /[\/\-]\s*([A-Za-z]{2})\s*$/.exec(s);
    if (m) { uf = m[1].toUpperCase(); s = s.slice(0, m.index).trim(); }
    var parts = s.split(',').map(function (x) { return x.trim(); }).filter(Boolean);
    return { city: parts.length ? parts[parts.length - 1] : '', state: uf, neighborhood: parts.length > 1 ? parts[0] : '' };
  };
  App.loc = {
    get: function () {
      var l = App.LS.get('loc', null);
      if (l && (l.lat || l.city)) {
        // formato do site ({label,q,cep,lat,lng}) não traz cidade/UF: tira do rótulo "Bairro, Cidade/UF"
        if (!l.city && l.label) { var sp = App.splitPlace(l.label); l.city = sp.city; l.state = l.state || sp.state; }
        return l;
      }
      var u = S.user && S.user.location;
      return u && (u.lat || u.city) ? { label: u.label || [u.city, u.state].filter(Boolean).join('/'), city: u.city, state: u.state, lat: u.lat, lng: u.lng } : null;
    },
    /** Guarda; com conta, salva também no servidor (PUT /me/location) */
    set: function (l, silent) {
      if (l && !l.city && l.label) { var sp = App.splitPlace(l.label); l.city = sp.city; l.state = l.state || sp.state; }
      App.LS.set('loc', l || null);
      if (l && S.token) {
        App.api('/me/location', { method: 'PUT', silent: true, data: { label: l.label, city: l.city, state: l.state, lat: l.lat, lng: l.lng } })
          .then(function (j) { if (j.data) S.setUser(j.data); }).catch(function () {});
      }
      $$('[data-loc-label]').forEach(function (el) { el.textContent = l ? App.loc.short(l) : 'Escolher localização'; });
      if (!silent) document.dispatchEvent(new CustomEvent('ghl:loc', { detail: l }));
    },
    short: function (l) { return l ? ((l.label === 'Minha localização atual' ? 'Meu local' : l.label) || [l.city, l.state].filter(Boolean).join('/') || 'Meu local') : ''; }
  };
  /** Dados extras enviados no login/cadastro: localização escolhida antes de entrar e simulações feitas como visitante */
  App.authExtras = function () {
    var out = {}, l = App.LS.get('loc', null), t = App.LS.get('sim_claims', []) || [];
    if (l && (l.lat || l.city)) out.location = { label: l.label, city: l.city, state: l.state, lat: l.lat, lng: l.lng };
    if (t.length) out.sim_claim = t;
    // interesse num imóvel feito antes de entrar: o servidor registra junto com o login
    var pi = App.LS.get('pending_interest', null);
    if (pi && pi.property_id && (!pi.ts || Date.now() - pi.ts < 1800000)) out.interest = pi;
    return out;
  };

  /* ---------------- GPS ---------------- */
  App.gps = function () {
    return new Promise(function (resolve, reject) {
      if (!navigator.geolocation) { reject(new Error('Seu aparelho não informou a localização.')); return; }
      navigator.geolocation.getCurrentPosition(function (p) { resolve({ lat: p.coords.latitude, lng: p.coords.longitude }); }, function (e) {
        reject(new Error(e && e.code === 1 ? 'Permita o acesso à localização nas configurações do aparelho.' : 'Não conseguimos achar sua localização. Tente pela cidade ou CEP.'));
      }, { enableHighAccuracy: false, timeout: 15000, maximumAge: 600000 });
    });
  };
  /** GPS + nome do lugar (o servidor converte as coordenadas em "Bairro, Cidade/UF") */
  App.gpsPlace = function () {
    return App.gps().then(function (pt) {
      return App.api('/geo/search', { data: { q: pt.lat.toFixed(5) + ',' + pt.lng.toFixed(5) }, silent: true })
        .then(function (j) { var sp = App.splitPlace(j.data.label); return { label: j.data.label, city: sp.city, state: sp.state, lat: pt.lat, lng: pt.lng }; })
        .catch(function () { return { label: 'Meu local', city: '', state: '', lat: pt.lat, lng: pt.lng }; });
    });
  };

  /* ---------------- escolher localização ---------------- */
  /** Folha "Onde você está?". Resolve com a localização escolhida (ou null se fechar). */
  App.pickLocation = function (opts) {
    opts = opts || {};
    return new Promise(function (resolve) {
      var cur = App.loc.get(), done = false;
      var s = App.sheet({ title: opts.title || 'Onde você está?', onClose: function () { if (!done) resolve(null); }, html:
        '<p class="muted mb-3">' + esc(opts.text || 'Mostramos imóveis e corretores perto de você. Pode mudar quando quiser.') + '</p>' +
        '<button class="loc-gps" id="lc-gps">' + ic('locate-fixed') + '<span><b>Usar minha localização atual</b><small>Pelo GPS do celular</small></span>' + ic('chevron-right', 'muted') + '</button>' +
        '<div class="divider-or"><span>ou</span></div>' +
        '<form id="lc-f"><div class="field"><label>CEP ou cidade</label><input class="input input-lg" name="q" placeholder="Ex.: 01310-100 ou Manaus" autocomplete="off" enterkeyhint="search" value="' + esc(cur && !cur.lat ? (cur.city || '') : '') + '"></div>' +
        '<button class="btn btn-dark btn-lg btn-block" type="submit">' + ic('search') + ' Buscar</button></form>' +
        '<div class="loc-quick" id="lc-quick"></div>' +
        (cur ? '<p class="hint center mt-3">Agora: <b>' + esc(App.loc.short(cur)) + '</b></p>' : '') });
      var f = $('#lc-f', s.el);
      function finish(l) { done = true; App.loc.set(l); s.close(); App.toast('Localização: ' + App.loc.short(l), 'success'); resolve(l); }
      $('#lc-gps', s.el).addEventListener('click', function () {
        var b = this; b.classList.add('is-loading');
        App.gpsPlace().then(finish, function (e) { b.classList.remove('is-loading'); App.toast(e.message, 'error'); });
      });
      f.q.addEventListener('input', function () { if (/^\d{5}-?\d{0,3}$/.test(f.q.value) || /^\d{6,8}$/.test(f.q.value)) f.q.value = App.cepFmt(f.q.value); });
      f.addEventListener('submit', function (e) {
        e.preventDefault();
        var q = f.q.value.trim(); if (q.length < 3) { App.toast('Digite um CEP ou o nome da cidade.', 'error'); return; }
        var dq = App.digits(q).length === 8 && /^[\d\-\s.]+$/.test(q) ? App.digits(q) : q;
        App.busy($('button[type=submit]', f), App.api('/geo/search', { data: { q: dq } })).then(function (j) {
          var sp = App.splitPlace(j.data.label);
          finish({ label: j.data.label, city: sp.city, state: sp.state, lat: j.data.lat, lng: j.data.lng, cep: App.digits(q).length === 8 ? App.digits(q) : '' });
        }).catch(function () {});
      });
      // cidades que têm imóveis: atalho
      if (App.propsOn && App.propsOn()) App.api('/properties/options', { silent: true }).then(function (j) {
        var box = $('#lc-quick', s.el), cs = (j.data.cities || []).slice(0, 10); if (!box || !cs.length) return;
        box.innerHTML = '<div class="section-title">Cidades com imóveis anunciados</div><div class="chips">' + cs.map(function (c) { return '<button type="button" class="chip" data-c="' + esc(c.city + '/' + c.state) + '">' + esc(c.city + '/' + c.state) + '</button>'; }).join('') + '</div>';
        $$('[data-c]', box).forEach(function (b) {
          b.addEventListener('click', function () {
            App.busy(b, App.api('/geo/search', { data: { q: b.dataset.c } })).then(function (j) { var sp = App.splitPlace(b.dataset.c); finish({ label: b.dataset.c, city: sp.city, state: sp.state, lat: j.data.lat, lng: j.data.lng }); }).catch(function () {});
          });
        });
      }).catch(function () {});
    });
  };

  /** Chip "Você está em ..." (topo do início e do Perto de mim) */
  App.locChip = function (cls) {
    var l = App.loc.get();
    return '<button class="loc-chip ' + (cls || '') + '" data-loc-pick>' + ic('map-pin') + '<span><small>' + (l ? 'Você está em' : 'Sua localização') + '</small><b data-loc-label>' + esc(l ? App.loc.short(l) : 'Escolher localização') + '</b></span>' + ic('chevron-down', 'ic-sm') + '</button>';
  };
  document.addEventListener('click', function (e) {
    if (e.target.closest('[data-loc-pick]')) { e.preventDefault(); App.pickLocation(); }
  });
  // trocou a localização: telas que dependem dela se redesenham
  document.addEventListener('ghl:loc', function () {
    if (App.current && ['/c/inicio', '/perto-de-mim'].indexOf(App.current.pattern) > -1) App.render();
  });

  /* ---------------- mapas (cinza claro em todo o app) ---------------- */
  App.grayTiles = function (L, map) {
    // OSM com filtro cinza claro (CSS .ghl-gray-tiles): o CARTO light_all passou a exigir chave de API
    return L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, className: 'ghl-gray-tiles', attribution: '&copy; OpenStreetMap' }).addTo(map);
  };
  App.meMarker = function (L) { return L.divIcon({ className: 'me-pin', html: '<span></span>', iconSize: [18, 18], iconAnchor: [9, 9] }); };

  /* ---------------- Perto de mim ---------------- */
  App.route('/perto-de-mim', function (p, q) {
    var view = App.screen({ title: 'Perto de mim', back: App.canBack(), tab: '/imoveis', plain: true, html: '' });
    if (!App.propsOn || !App.propsOn()) {
      view.innerHTML = '<div class="nm-empty">' + App.empty('house', 'Página indisponível', 'A vitrine de imóveis não está disponível no momento.', '<button class="btn btn-primary mt-3" data-go="/c/inicio">Ir para o início</button>') + '</div>';
      App.paintIcons(view); return;
    }
    var c = App.propCfg(), loc = App.loc.get(), base = c.nearby_km || 30;
    var radii = [5, 10, base, 50].filter(function (v, k, a) { return a.indexOf(v) === k; }).sort(function (a, b) { return a - b; });
    var km = +q.km || +App.LS.get('near_km', 0) || base;
    if (radii.indexOf(km) < 0) km = base;
    view.innerHTML = '<div class="nm-head">' + App.locChip('wide') +
      '<div class="chips scroll-x mt-3" id="nm-r">' + radii.map(function (r) { return '<button class="chip' + (r === km ? ' is-active' : '') + '" data-km="' + r + '">Até ' + r + ' km</button>'; }).join('') + '</div></div>' +
      '<div id="nm-body"></div>';
    App.paintIcons(view);
    var body = $('#nm-body', view), map = null, page = 1;
    if (!loc || !loc.lat) {
      body.innerHTML = '<div class="nm-empty"><span class="nm-empty-ic">' + ic('map-pinned') + '</span><h2>Veja imóveis perto de você</h2><p>Informe onde você está para listar os imóveis mais próximos, com a distância de cada um.</p>' +
        '<button class="btn btn-dark btn-lg btn-block mt-4" id="nm-gps">' + ic('locate-fixed') + ' Usar minha localização</button>' +
        '<button class="btn btn-outline btn-lg btn-block mt-2" data-loc-pick>' + ic('search') + ' Digitar cidade ou CEP</button></div>';
      App.paintIcons(body);
      $('#nm-gps', body).addEventListener('click', function () {
        var b = this; App.busy(b, App.gpsPlace()).then(function (l) { App.loc.set(l); }, function (e) { App.toast(e.message, 'error'); });
      });
      return;
    }
    body.innerHTML = '<div class="nm-map" id="nm-map"></div><div class="nm-bar"><b id="nm-total">Buscando…</b><small class="muted">por distância</small></div><div class="px-list" id="nm-list">' + App.loading() + '</div><div class="nm-more" id="nm-more"></div>';
    var list = $('#nm-list', body), more = $('#nm-more', body);
    App.bindPropCards(list);
    $$('[data-km]', view).forEach(function (b) { b.addEventListener('click', function () { km = +b.dataset.km; App.LS.set('near_km', km); $$('[data-km]', view).forEach(function (x) { x.classList.toggle('is-active', x === b); }); page = 1; load(true); }); });

    function drawMap(pins) {
      App.leaflet().then(function (L) {
        var el = $('#nm-map', body); if (!el || !document.body.contains(el)) return;
        if (!map) {
          map = L.map(el, { zoomControl: false, attributionControl: true, scrollWheelZoom: false });
          App.grayTiles(L, map);
          map._ghl = L.layerGroup().addTo(map);
        }
        var g = map._ghl; g.clearLayers();
        L.circle([loc.lat, loc.lng], { radius: km * 1000, color: '#1577B6', weight: 1, opacity: .5, fillOpacity: .05 }).addTo(g);
        L.marker([loc.lat, loc.lng], { icon: App.meMarker(L), interactive: false }).addTo(g);
        (pins || []).slice(0, 200).forEach(function (pn) {
          L.marker([pn.lat, pn.lng], { icon: L.divIcon({ className: 'pp-wrap', html: '<span class="pp">' + esc(pn.price_short) + '</span>', iconSize: null }) }).addTo(g)
            .on('click', function () { App.go('/imovel/' + pn.id); });
        });
        map.fitBounds(L.latLng(loc.lat, loc.lng).toBounds(km * 2000), { padding: [8, 8] });
      }).catch(function () { var el = $('#nm-map', body); if (el) el.remove(); });
    }
    function load(reset) {
      if (reset) { list.innerHTML = App.loading(); more.innerHTML = ''; }
      App.api('/properties/nearby', { data: { lat: loc.lat, lng: loc.lng, radius_km: km, page: page, per_page: 12 } }).then(function (j) {
        var t = j.meta.total;
        $('#nm-total', body).textContent = t ? t + (t === 1 ? ' imóvel' : ' imóveis') + ' a até ' + km + ' km' : 'Nenhum imóvel a até ' + km + ' km';
        var html = j.data.map(function (x) { return App.propCard(x); }).join('');
        if (reset) list.innerHTML = html || App.empty('map-pin-off', 'Nada tão perto ainda', 'Aumente a distância ou veja todos os imóveis da vitrine.',
          (km < 50 ? '<button class="btn btn-outline mt-3" data-km-up>' + ic('expand') + ' Buscar até 50 km</button>' : '') + '<button class="btn btn-ghost mt-2" data-go="/imoveis">Ver todos os imóveis</button>');
        else list.insertAdjacentHTML('beforeend', html);
        more.innerHTML = j.meta.page < j.meta.pages ? '<button class="btn btn-outline btn-block" id="nm-next">Carregar mais</button>' : '';
        App.paintIcons(body); App.bindPropCards(list);
        var up = $('[data-km-up]', list); if (up) up.addEventListener('click', function () { var b = $('[data-km="50"]', view); if (b) b.click(); });
        var n = $('#nm-next', more); if (n) n.addEventListener('click', function () { page++; App.busy(n, Promise.resolve()); load(false); });
        if (reset) drawMap(j.pins);
      }).catch(function (e) { if (reset) { list.innerHTML = App.errorBox(e); App.paintIcons(list); } });
    }
    load(true);
  });
})();
