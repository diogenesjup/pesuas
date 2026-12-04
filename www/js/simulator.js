/* Simulador de consórcio e financiamento (mesmas regras do site; cálculo feito no servidor).
   - #/simulador: assistente em etapas
   - balão flutuante com conversa (quando o admin liga o chat e o balão no app)
   - no fim, em vez de WhatsApp: criar conta já com os dados, e a simulação fica ligada ao cadastro
   - #/minhas-simulacoes: simulações salvas na conta
   O pedido normal de imóvel (#/c/pedir) não muda. */
(function () {
  'use strict';
  var App = window.App, $ = App.$, $$ = App.$$, esc = App.esc, ic = App.icon, S = App.store;

  App.simCfg = function () { return (S.config && S.config.simulator) || null; };
  App.simOn = function () { var c = App.simCfg(); return !!(c && c.enabled && c.modalities && (c.modalities.consorcio || c.modalities.financiamento)); };
  function chatOn() { var c = App.simCfg(); return App.simOn() && !!c.chat_enabled; }
  function pageOn() { var c = App.simCfg(); return App.simOn() && c.page_enabled !== false; }

  /* ---------------- utilidades ---------------- */
  function int(n) { return Math.round(+n || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
  function brl(n) { return 'R$ ' + int(n); }
  function num(v) { return +App.digits(v) || 0; }
  function anos(m) { var a = Math.floor(m / 12), r = m % 12; if (!a) return m + (m === 1 ? ' mês' : ' meses'); return a + (a === 1 ? ' ano' : ' anos') + (r ? ' e ' + r + (r === 1 ? ' mês' : ' meses') : ''); }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function first(n) { return String(n || '').trim().split(/\s+/)[0] || ''; }
  function finTerms(t, idade) {
    var max = t.term_max || 420;
    if (t.age_limit > 0 && idade) max = Math.min(max, Math.floor((t.age_limit - idade) * 12));
    var step = max - (t.term_min || 60) > 120 ? 60 : 12, out = [];
    for (var v = step; v <= max; v += step) if (v >= (t.term_min || 0)) out.push(v);
    if (max >= (t.term_min || 0) && out.indexOf(max) < 0) out.push(max);
    return out.slice(-6);
  }

  /** Corpo enviado para POST /simulator/simulate */
  function payload(s, canal) {
    var p = { modalidade: s.modalidade, rendas: s.rendas, momento: s.momento, canal: canal, origem: 'app' };
    if (!S.token) { p.nome = s.nome; p.email = s.email; p.telefone = App.digits(s.telefone); p.consentimento = 1; }
    if (s.modalidade === 'consorcio') { p.categoria = s.categoria; p.credito = s.credito; p.prazo = s.prazo; p.temLance = s.temLance ? 1 : 0; p.lance = s.lance || 0; }
    else { p.tipo = s.tipo; p.condicao = s.condicao; p.valor = s.valor; p.entrada = s.entrada || 0; p.usaFgts = s.usaFgts ? 1 : 0; p.fgts = s.fgts || 0; p.idade = s.idade || 0; p.prazo = s.prazo; p.sistema = s.sistema; }
    return p;
  }
  function submit(s, canal) {
    return App.api('/simulator/simulate', { method: 'POST', data: payload(s, canal), silent: true }).then(function (j) {
      var d = j.data;
      if (d.claim_token) { var t = App.LS.get('sim_claims', []) || []; t.push(d.claim_token); App.LS.set('sim_claims', t.slice(-5)); }
      if (d.prefill && !S.token) App.LS.set('sim_prefill', d.prefill);
      return d;
    });
  }

  /** Cartão do resultado (etapas, chat e "Minhas simulações") */
  App.simResultCard = function (r, protocol) {
    var tone = r.alert && r.alert.type === 'ok' ? 'ok' : r.alert && r.alert.type === 'aviso' ? 'warn' : 'info';
    return '<div class="sim-res"><span class="sim-eyebrow">' + esc((r.modality === 'consorcio' ? 'Consórcio' : 'Financiamento') + ' · ' + (r.asset_label || '')) + '</span>' +
      '<small class="sim-hl-l">' + esc(r.highlight_label || '') + '</small><b class="sim-hl">' + esc(r.highlight || '') + '</b>' + (r.highlight_sub ? '<small class="sim-hl-s">' + esc(r.highlight_sub) + '</small>' : '') +
      '<dl class="sim-kv">' + (r.items || []).map(function (it) { return '<div><dt>' + esc(it[0]) + '</dt><dd>' + esc(String(it[1] == null ? '' : it[1]).replace(/R\$ /g, 'R$ ')) + '</dd></div>'; }).join('') + '</dl>' +
      (r.alert && r.alert.text ? '<div class="sim-alert ' + tone + '">' + ic(tone === 'ok' ? 'circle-check' : tone === 'warn' ? 'triangle-alert' : 'info', 'ic-sm') + '<span>' + esc(r.alert.text) + '</span></div>' : '') +
      (protocol ? '<span class="sim-proto">Protocolo ' + esc(protocol) + '</span>' : '') + '</div>';
  };
  /** Fim da simulação: logado = salva na conta; visitante = convite para criar a conta (sem WhatsApp) */
  function endBlock(d) {
    var c = App.simCfg() || {};
    if (d.linked || S.token) {
      return '<div class="sim-end ok">' + ic('circle-check') + '<div><b>Simulação salva na sua conta</b><small>Você encontra em Conta › Minhas simulações.</small></div></div>' +
        '<div class="grid-2 mt-3"><button class="btn btn-outline" data-go="/minhas-simulacoes">' + ic('list') + ' Minhas simulações</button><button class="btn btn-dark" data-go="/c/pedir">' + ic('house') + ' Pedir imóvel</button></div>';
    }
    return '<div class="sim-end"><b>Salve esta simulação</b><p>' + esc(c.signup_text || 'Crie sua conta grátis para salvar a simulação.') + '</p>' +
      '<button class="btn btn-primary btn-lg btn-block mt-3" data-sim-signup>' + ic('user-plus') + ' ' + esc(c.button || 'Criar minha conta e salvar a simulação') + '</button>' +
      '<small class="hint d-block center mt-2">Seus dados já vêm preenchidos.</small></div>';
  }
  /** Leva ao cadastro já preenchido; a simulação é ligada à conta no login */
  App.simSignup = function () {
    App.closeOverlays();
    App.LS.set('after_login', '/minhas-simulacoes');
    App.go('/entrar');
  };
  document.addEventListener('click', function (e) { if (e.target.closest('[data-sim-signup]')) { e.preventDefault(); App.simSignup(); } });

  /** Cartão do início */
  App.simHomeCard = function () {
    var c = App.simCfg() || {}, ch = c.chat || {};
    return '<section class="h-sec"><div class="sim-home"><div class="sim-home-tx"><small>' + ic('calculator', 'ic-sm') + ' Simulador</small><h2>' + esc(c.title || 'Simule seu financiamento') + '</h2><p>' + esc(c.subtitle || '') + '</p></div>' +
      '<div class="sim-home-act">' + (pageOn() ? '<button class="btn btn-dark" data-go="/simulador">Simular agora</button>' : '') +
      (chatOn() ? '<button class="btn btn-outline" data-sim-chat>' + ic('message-circle', 'ic-sm') + ' Falar com ' + esc(ch.name || 'a assistente') + '</button>' : '') + '</div></div></section>';
  };
  document.addEventListener('click', function (e) { if (e.target.closest('[data-sim-chat]')) { e.preventDefault(); App.openSimChat(); } });

  /* ================= assistente em etapas ================= */
  App.route('/simulador', function (p, q) {
    var c = App.simCfg();
    var view = App.screen({ title: 'Simulador', back: true, noTabs: true, html: '' });
    if (!App.simOn() || !pageOn()) {
      view.innerHTML = App.empty('calculator', 'Simulador indisponível', 'O simulador não está disponível no momento.', '<button class="btn btn-primary mt-3" data-go="/c/inicio">Ir para o início</button>');
      App.paintIcons(view); return;
    }
    var M = c.modalities, mods = Object.keys(M), s = { rendas: [0] }, i = 0, steps = [];
    if (q.valor && M.financiamento) { s.modalidade = 'financiamento'; s.valor = +q.valor; }
    if (mods.length === 1) s.modalidade = mods[0];
    function cat() { var l = M.consorcio.categories; return l.filter(function (x) { return x.id === s.categoria; })[0] || l[0]; }
    function ftype() { var l = M.financiamento.types; return l.filter(function (x) { return x.id === s.tipo; })[0] || l[0]; }
    function build() {
      steps = [];
      if (mods.length > 1) steps.push('mod');
      if (s.modalidade === 'consorcio') { if (M.consorcio.categories.length > 1) steps.push('cat'); steps.push('credit'); if (M.consorcio.bid) steps.push('bid'); }
      else if (s.modalidade === 'financiamento') { if (M.financiamento.types.length > 1) steps.push('ftype'); steps.push('cond', 'value'); }
      steps.push('income');
      if (s.modalidade === 'financiamento') steps.push('term');
      steps.push('moment');
      if (!S.token) steps.push('contact');
    }
    build();
    if (s.modalidade && mods.length > 1 && q.valor) i = 1;
    function tiles(name, items, cur) {
      return '<div class="sim-tiles">' + items.map(function (it) {
        return '<label class="sim-tile"><input type="radio" name="' + name + '" value="' + esc(it.id) + '"' + (String(cur) === String(it.id) ? ' checked' : '') + '><span>' + (it.icon ? ic(it.icon) : '') + '<b>' + esc(it.label) + '</b>' + (it.description ? '<small>' + esc(it.description) + '</small>' : '') + '</span></label>';
      }).join('') + '</div>';
    }
    function money(name, label, v, help) {
      return '<div class="field"><label>' + label + '</label><div class="px-money"><span>R$</span><input class="input input-lg" name="' + name + '" inputmode="numeric" value="' + (v ? int(v) : '') + '" placeholder="0"></div>' + (help ? '<small class="hint">' + help + '</small>' : '') + '</div>';
    }
    function draw() {
      var st = steps[i], h = '';
      if (i === 0) h += '<div class="sim-intro"><small>' + ic('calculator', 'ic-sm') + ' Simulador</small><h1>' + esc(c.title || 'Simule em menos de 1 minuto') + '</h1>' + (c.subtitle ? '<p>' + esc(c.subtitle) + '</p>' : '') + '</div>';
      h += '<div class="progress"><span style="width:' + Math.round((i + 1) / steps.length * 100) + '%"></span></div><p class="step-of">Passo ' + (i + 1) + ' de ' + steps.length + '</p>';
      if (st === 'mod') {
        h += '<h2 class="q-title">O que você quer simular?</h2>' + tiles('mod', [
          M.consorcio && { id: 'consorcio', label: 'Consórcio', description: 'Sem juros: planejamento com poder de compra à vista', icon: 'piggy-bank' },
          M.financiamento && { id: 'financiamento', label: 'Financiamento', description: 'Conquiste agora e pague ao longo do tempo', icon: 'landmark' }].filter(Boolean), s.modalidade);
      } else if (st === 'cat') {
        h += '<h2 class="q-title">Qual bem você quer conquistar?</h2>' + tiles('cat', M.consorcio.categories.map(function (x) { return { id: x.id, label: x.label, description: x.description, icon: 'key-round' }; }), s.categoria);
      } else if (st === 'credit') {
        var k = cat(); if (!s.credito) s.credito = k.default; if (!s.prazo || k.terms.indexOf(s.prazo) < 0) s.prazo = k.default_term || k.terms[0];
        h += '<h2 class="q-title">Valor da carta e prazo</h2>' + money('credito', 'Valor da carta de crédito', s.credito, 'Entre ' + brl(k.min) + ' e ' + brl(k.max) + '.') +
          '<input type="range" class="sim-range" id="cr-range" min="' + k.min + '" max="' + k.max + '" step="' + (k.step || 1000) + '" value="' + s.credito + '">' +
          '<label class="label-s mt-3">Em quantos meses?</label><div class="chips">' + k.terms.map(function (t) { return '<button type="button" class="chip' + (t === s.prazo ? ' is-active' : '') + '" data-term="' + t + '">' + t + 'x <small class="muted">' + anos(t) + '</small></button>'; }).join('') + '</div>';
      } else if (st === 'bid') {
        h += '<h2 class="q-title">Pretende ofertar lance?</h2><p class="muted mb-3">Com lance você pode ser contemplado antes do sorteio.</p>' +
          tiles('bid', [{ id: 'nao', label: 'Não, vou aguardar o sorteio' }, { id: 'sim', label: 'Sim, quero ofertar lance' }], s.temLance ? 'sim' : (s.temLance === false ? 'nao' : '')) +
          '<div id="bid-v"' + (s.temLance ? '' : ' hidden') + ' class="mt-3">' + money('lance', 'Valor aproximado do lance', s.lance, 'Recurso próprio' + (s.categoria === 'imovel' ? ', FGTS' : '') + ' ou parte da carta.') + '</div>';
      } else if (st === 'ftype') {
        h += '<h2 class="q-title">O que você quer financiar?</h2>' + tiles('ftype', M.financiamento.types.map(function (x) { return { id: x.id, label: x.label, description: x.description, icon: x.id === 'imovel' ? 'house' : 'car' }; }), s.tipo);
      } else if (st === 'cond') {
        var im = ftype().id === 'imovel';
        h += '<h2 class="q-title">' + (im ? 'Como é o imóvel?' : 'Como é o veículo?') + '</h2>' + tiles('cond', im
          ? [{ id: 'novo', label: 'Novo', description: 'Pronto para morar', icon: 'key-round' }, { id: 'usado', label: 'Usado', description: 'Imóvel de terceiros', icon: 'house' }, { id: 'planta', label: 'Na planta', description: 'Em construção', icon: 'construction' }]
          : [{ id: '0km', label: '0 km', icon: 'sparkles' }, { id: 'semi', label: 'Seminovo', icon: 'car' }], s.condicao);
      } else if (st === 'value') {
        var t = ftype(); if (!s.valor) s.valor = t.default;
        var minE = Math.ceil(s.valor * (t.down_min_pct || 0) / 100);
        h += '<h2 class="q-title">Valor e entrada</h2>' + money('valor', 'Valor do ' + (t.id === 'imovel' ? 'imóvel' : 'bem'), s.valor, 'Entre ' + brl(t.min) + ' e ' + brl(t.max) + '.') +
          '<input type="range" class="sim-range" id="vl-range" min="' + t.min + '" max="' + t.max + '" step="' + (t.step || 1000) + '" value="' + Math.min(Math.max(s.valor, t.min), t.max) + '">' +
          (t.fgts ? '<label class="toggle mt-3 mb-3"><input type="checkbox" id="fg-on"' + (s.usaFgts ? ' checked' : '') + '><span></span><b>Vou usar FGTS na entrada</b></label><div id="fg-v"' + (s.usaFgts ? '' : ' hidden') + ' class="mt-2">' + money('fgts', 'Saldo de FGTS a usar', s.fgts) + '</div>' : '') +
          money('entrada', s.usaFgts ? 'Entrada além do FGTS' : 'Valor da entrada', s.entrada, '<span id="ent-h">Entrada mínima de ' + (t.down_min_pct || 0) + '% (' + brl(minE) + ')' + (t.fgts ? ', somando o FGTS' : '') + '.</span>');
      } else if (st === 'income') {
        var max = Math.max(1, c.max_incomes || 1);
        h += '<h2 class="q-title">Qual a renda mensal bruta?</h2><p class="muted mb-3">Você pode somar a renda de cônjuge, familiar ou sócio' + (max > 1 ? ' (até ' + max + ' pessoas)' : '') + '.</p>' +
          s.rendas.map(function (r, n) { return money('renda' + n, n === 0 ? 'Sua renda' : 'Renda da pessoa ' + (n + 1), r); }).join('') +
          (s.rendas.length < max ? '<button type="button" class="btn btn-ghost btn-block" id="add-r">' + ic('user-plus') + ' Somar a renda de outra pessoa</button>' : '');
      } else if (st === 'term') {
        var t2 = ftype(), terms;
        h += '<h2 class="q-title">Prazo do financiamento</h2>' +
          (t2.age_limit > 0 ? '<div class="field"><label>Idade do proponente mais velho</label><input class="input input-lg" name="idade" inputmode="numeric" maxlength="2" value="' + esc(s.idade || '') + '" placeholder="Ex.: 35"><small class="hint">O prazo máximo considera idade + prazo.</small></div>' : '');
        terms = finTerms(t2, s.idade);
        if (!s.prazo || terms.indexOf(s.prazo) < 0) s.prazo = terms.indexOf(t2.default_term) > -1 ? t2.default_term : terms[terms.length - 1];
        h += '<label class="label-s">Em quantos meses?</label><div class="chips" id="tm">' + terms.map(function (x) { return '<button type="button" class="chip' + (x === s.prazo ? ' is-active' : '') + '" data-term="' + x + '">' + x + 'x <small class="muted">' + anos(x) + '</small></button>'; }).join('') + '</div>' +
          (t2.choose_system ? '<label class="label-s mt-4">Sistema de amortização</label>' + tiles('sis', [{ id: 'SAC', label: 'SAC', description: 'Parcelas decrescentes, paga menos juros' }, { id: 'PRICE', label: 'PRICE', description: 'Parcelas fixas do início ao fim' }], s.sistema || t2.system || 'SAC') : '');
      } else if (st === 'moment') {
        h += '<h2 class="q-title">Quando pretende ' + (s.modalidade === 'consorcio' ? 'fazer a adesão' : 'contratar') + '?</h2>' + tiles('mom', (c.moments || []).map(function (m) { return { id: m.id, label: m.label, description: m.description }; }), s.momento);
      } else if (st === 'contact') {
        var pf = App.LS.get('sim_prefill', {}) || {};
        h += '<h2 class="q-title">Para quem é a simulação?</h2><p class="muted mb-3">Usamos esses dados para criar sua conta e salvar o resultado.</p>' +
          '<div class="field"><label>Nome completo</label><input class="input input-lg" name="nome" autocomplete="name" value="' + esc(s.nome || pf.name || '') + '"></div>' +
          '<div class="field"><label>E-mail</label><input class="input input-lg" name="email" type="email" autocomplete="email" value="' + esc(s.email || pf.email || '') + '"></div>' +
          '<div class="field"><label>Celular com DDD</label><input class="input input-lg" name="telefone" inputmode="tel" autocomplete="tel" value="' + esc(App.phoneFmt(s.telefone || pf.phone || '')) + '" placeholder="(11) 99999-9999"></div>' +
          '<label class="consent"><input type="checkbox" name="consent"' + (s.consent ? ' checked' : '') + '><span>Autorizo o contato por WhatsApp, telefone e e-mail sobre esta simulação.</span></label>';
      }
      var last = i === steps.length - 1;
      h += '<div class="wiz-nav">' + (i > 0 ? '<button class="btn btn-outline" data-prev aria-label="Voltar">' + ic('arrow-left') + '</button>' : '') + '<button class="btn btn-primary btn-lg flex-1" data-next>' + (last ? ic('calculator') + ' Ver minha simulação' : 'Continuar') + '</button></div>' +
        (last && c.notice ? '<p class="hint center mt-3">' + esc(c.notice) + '</p>' : '');
      view.innerHTML = '<div class="wizard sim-wiz">' + h + '</div>';
      App.paintIcons(view); bind(st); window.scrollTo(0, 0);
    }
    function val(n) { var el = $('[name=' + n + ']', view); return el ? el.value : ''; }
    function picked(n) { var el = $('[name=' + n + ']:checked', view); return el ? el.value : ''; }
    function bind(st) {
      $$('.px-money input', view).forEach(function (el) { el.addEventListener('input', function () { el.value = App.moneyMask(el.value); }); });
      $$('[data-term]', view).forEach(function (b) { b.addEventListener('click', function () { s.prazo = +b.dataset.term; $$('[data-term]', view).forEach(function (x) { x.classList.toggle('is-active', x === b); }); }); });
      var rr = $('#cr-range', view) || $('#vl-range', view);
      if (rr) {
        var target = $('[name=' + (rr.id === 'cr-range' ? 'credito' : 'valor') + ']', view);
        rr.addEventListener('input', function () { target.value = int(rr.value); upd(); });
        target.addEventListener('input', function () { rr.value = num(target.value); upd(); });
      }
      function upd() {
        if (st !== 'value') return;
        var t = ftype(), v = num(val('valor')), h2 = $('#ent-h', view);
        if (h2) h2.textContent = 'Entrada mínima de ' + (t.down_min_pct || 0) + '% (' + brl(Math.ceil(v * (t.down_min_pct || 0) / 100)) + ')' + (t.fgts ? ', somando o FGTS.' : '.');
      }
      var fg = $('#fg-on', view); if (fg) fg.addEventListener('change', function () { $('#fg-v', view).hidden = !fg.checked; });
      $$('[name=bid]', view).forEach(function (r) { r.addEventListener('change', function () { $('#bid-v', view).hidden = r.value !== 'sim'; }); });
      var ad = $('#add-r', view); if (ad) ad.addEventListener('click', function () { collect(st); s.rendas.push(0); draw(); });
      var id = $('[name=idade]', view);
      if (id) id.addEventListener('input', App.debounce(function () { s.idade = num(id.value); if (s.idade >= 18 && s.idade <= 80) { collect(st); draw(); var x = $('[name=idade]', view); if (x) { x.focus(); x.setSelectionRange(9, 9); } } }, 700));
      var tel = $('[name=telefone]', view); if (tel) tel.addEventListener('input', function () { tel.value = App.phoneFmt(App.digits(tel.value).slice(0, 11)); });
      // escolha única avança sozinha
      if (['mod', 'cat', 'ftype', 'cond', 'moment'].indexOf(st) > -1) $$('.sim-tile input', view).forEach(function (r) { r.addEventListener('change', function () { setTimeout(next, 180); }); });
      var pv = $('[data-prev]', view); if (pv) pv.addEventListener('click', function () { collect(st); i--; draw(); });
      $('[data-next]', view).addEventListener('click', next);
    }
    function collect(st) {
      if (st === 'mod' && picked('mod')) { if (s.modalidade !== picked('mod')) { s.modalidade = picked('mod'); s.prazo = 0; } }
      else if (st === 'cat' && picked('cat')) { s.categoria = picked('cat'); s.credito = 0; }
      else if (st === 'credit') s.credito = num(val('credito'));
      else if (st === 'bid') { s.temLance = picked('bid') ? picked('bid') === 'sim' : s.temLance; s.lance = s.temLance ? num(val('lance')) : 0; }
      else if (st === 'ftype' && picked('ftype')) s.tipo = picked('ftype');
      else if (st === 'cond' && picked('cond')) s.condicao = picked('cond');
      else if (st === 'value') { s.valor = num(val('valor')); s.entrada = num(val('entrada')); var fg = $('#fg-on', view); s.usaFgts = !!(fg && fg.checked); s.fgts = s.usaFgts ? num(val('fgts')) : 0; }
      else if (st === 'income') s.rendas = s.rendas.map(function (_, n) { return num(val('renda' + n)); });
      else if (st === 'term') { if ($('[name=idade]', view)) s.idade = num(val('idade')); if (picked('sis')) s.sistema = picked('sis'); }
      else if (st === 'moment' && picked('mom')) s.momento = picked('mom');
      else if (st === 'contact') { s.nome = val('nome').trim(); s.email = val('email').trim(); s.telefone = App.digits(val('telefone')); s.consent = $('[name=consent]', view).checked; }
    }
    function check(st) {
      var bad = function (m) { App.toast(m, 'error'); return false; };
      if (st === 'mod' && !s.modalidade) return bad('Escolha consórcio ou financiamento.');
      if (st === 'credit') { var k = cat(); if (s.credito < k.min || s.credito > k.max) return bad('A carta precisa ficar entre ' + brl(k.min) + ' e ' + brl(k.max) + '.'); }
      if (st === 'bid') { if (s.temLance === undefined) return bad('Responda se pretende ofertar lance.'); if (s.temLance && (!s.lance || s.lance >= s.credito)) return bad('O lance precisa ser maior que zero e menor que a carta (' + brl(s.credito) + ').'); }
      if (st === 'cond' && !s.condicao) return bad('Escolha uma opção.');
      if (st === 'value') {
        var t = ftype(), minE = Math.ceil(s.valor * (t.down_min_pct || 0) / 100);
        if (s.valor < t.min || s.valor > t.max) return bad('O valor precisa ficar entre ' + brl(t.min) + ' e ' + brl(t.max) + '.');
        if (s.fgts >= s.valor) return bad('O FGTS precisa ser menor que o valor do bem.');
        if (s.entrada + s.fgts < minE) return bad('A entrada mínima é de ' + brl(minE) + (s.usaFgts ? ' somando o FGTS' : '') + '.');
        if (s.entrada + s.fgts >= s.valor) return bad('A entrada precisa ser menor que o valor do bem.');
      }
      if (st === 'income' && !s.rendas[0]) return bad('Informe sua renda para calcular a parcela.');
      if (st === 'term') {
        var t2 = ftype();
        if (t2.age_limit > 0 && (!s.idade || s.idade < 18 || s.idade > 80)) return bad('Informe uma idade entre 18 e 80 anos.');
        if (!finTerms(t2, s.idade).length) return bad('Pela idade informada, o prazo fica abaixo do mínimo. Informe a idade de quem é mais novo na composição de renda.');
        if (!s.sistema) s.sistema = t2.system || 'SAC';
      }
      if (st === 'moment' && !s.momento) return bad('Escolha quando pretende contratar.');
      if (st === 'contact') {
        if (s.nome.length < 3) return bad('Informe seu nome completo.');
        if (!/^\S+@\S+\.\S{2,}$/.test(s.email)) return bad('Informe um e-mail válido.');
        if (s.telefone.length < 10 || s.telefone.length > 11) return bad('Informe o celular com DDD.');
        if (!s.consent) return bad('Autorize o contato para ver a simulação.');
      }
      return true;
    }
    function next() {
      var st = steps[i]; collect(st); if (!check(st)) return;
      if (st === 'mod' || st === 'ftype') { if (st === 'ftype' || s.modalidade === 'financiamento') { var t = ftype(); s.tipo = t.id; } else s.categoria = s.categoria || cat().id; build(); }
      if (s.modalidade === 'consorcio' && !s.categoria) s.categoria = cat().id;
      if (s.modalidade === 'financiamento' && !s.tipo) s.tipo = ftype().id;
      if (i < steps.length - 1) { i++; draw(); return; }
      var btn = $('[data-next]', view);
      App.busy(btn, submit(s, 'app')).then(result).catch(function (e) {
        App.toast(e.message, 'error');
        var f = e.data && e.data.errors && Object.keys(e.data.errors)[0];
        var map = { nome: 'contact', email: 'contact', telefone: 'contact', consentimento: 'contact', momento: 'moment', modalidade: 'mod' };
        if (f && map[f] && steps.indexOf(map[f]) > -1) { i = steps.indexOf(map[f]); draw(); }
      });
    }
    function result(d) {
      view.innerHTML = '<div class="sim-done">' + '<p class="sim-ok">' + ic('circle-check', 'ic-sm') + ' Simulação pronta' + (S.token ? '' : ', ' + esc(first(s.nome))) + '</p>' +
        App.simResultCard(d.result, d.protocol) + endBlock(d) +
        (c.notice ? '<p class="hint center mt-3">' + esc(c.notice) + '</p>' : '') +
        '<button class="btn btn-ghost btn-block mt-3" id="sim-again">' + ic('rotate-ccw') + ' Fazer outra simulação</button></div>';
      App.paintIcons(view); window.scrollTo(0, 0);
      $('#sim-again', view).addEventListener('click', function () { i = 0; s.momento = ''; draw(); });
    }
    draw();
  });

  /* ================= minhas simulações ================= */
  App.route('/minhas-simulacoes', function () {
    var view = App.screen({ title: 'Minhas simulações', back: true, noTabs: true, html: App.loading() });
    App.api('/me/simulations').then(function (j) {
      var items = j.data || [];
      view.innerHTML = items.length ? '<div class="stack">' + items.map(function (x, k) {
        var r = x.result || {};
        return '<button class="sim-item" data-k="' + k + '"><span class="sim-item-ic">' + ic(x.modality === 'consorcio' ? 'piggy-bank' : 'landmark') + '</span><span class="li-tx"><b>' + esc((x.modality === 'consorcio' ? 'Consórcio' : 'Financiamento') + ' · ' + (x.asset_label || '')) + '</b>' +
          '<small>' + esc((r.highlight_label || 'Parcela') + ': ' + (r.highlight || App.money(x.installment))) + ' · ' + x.term + ' meses</small><em>' + esc(App.date(x.created_at)) + ' · ' + esc(x.protocol) + '</em></span>' + ic('chevron-right', 'muted') + '</button>';
      }).join('') + '</div>' + (pageOn() ? '<button class="btn btn-primary btn-block mt-4" data-go="/simulador">' + ic('plus') + ' Nova simulação</button>' : '')
        : App.empty('calculator', 'Nenhuma simulação ainda', 'Simule consórcio ou financiamento e o resultado fica salvo aqui.', pageOn() ? '<button class="btn btn-primary mt-3" data-go="/simulador">Simular agora</button>' : '');
      App.paintIcons(view);
      $$('[data-k]', view).forEach(function (b) {
        b.addEventListener('click', function () { var x = items[+b.dataset.k]; App.sheet({ title: 'Simulação ' + x.protocol, html: App.simResultCard(x.result || {}, null) + '<p class="hint mt-3">Feita em ' + esc(App.date(x.created_at, true)) + '.</p>' }); });
      });
    }).catch(function (e) { view.innerHTML = App.errorBox(e); App.paintIcons(view); });
  });

  /* ================= conversa (balão flutuante) ================= */
  var ABORT = { abort: true }, chat = null;
  function Chat() {
    var c = App.simCfg(), ch = c.chat || {}, self = this;
    this.c = c; this.ch = ch; this.run = 0;
    var el = this.el = document.createElement('div');
    el.className = 'sc';
    el.innerHTML = '<div class="sc-bg"></div><div class="sc-win" role="dialog" aria-label="Simulador por conversa"><div class="sc-head">' + this.avatar() +
      '<div class="flex-1"><b>' + esc(ch.name || 'Atendimento') + '</b><small class="sc-status">' + esc(ch.status || 'Online') + '</small></div>' +
      '<button class="icon-btn" data-sc="restart" aria-label="Recomeçar">' + ic('rotate-ccw') + '</button><button class="icon-btn" data-sc="close" aria-label="Fechar">' + ic('x') + '</button></div>' +
      '<div class="sc-body"><div class="sc-msgs"></div></div><div class="sc-comp"></div></div>';
    document.body.appendChild(el); App.paintIcons(el);
    this.msgs = $('.sc-msgs', el); this.body = $('.sc-body', el); this.comp = $('.sc-comp', el); this.status = $('.sc-status', el);
    el.addEventListener('click', function (e) {
      var b = e.target.closest('[data-sc]');
      if (e.target.classList.contains('sc-bg')) { self.close(); return; }
      if (!b) return;
      if (b.dataset.sc === 'close') self.close();
      if (b.dataset.sc === 'restart') self.start();
    });
  }
  var C = Chat.prototype;
  C.avatar = function (ghost) {
    var ch = this.ch;
    return '<span class="sc-av' + (ghost ? ' ghost' : '') + '">' + (ghost ? '' : ch.avatar ? '<img src="' + esc(ch.avatar) + '" alt="">' : '<b>' + esc(App.initials(ch.name || 'A')) + '</b>') + '</span>';
  };
  C.open = function () {
    var self = this;
    if (this.isOpen) return;
    this.isOpen = true;
    this.el.classList.add('in'); document.body.classList.add('sc-on');
    this.unreg = App.pushOverlay(function () { self.close(true); });
    if (!this.started) this.start();
  };
  C.close = function (fromStack) {
    if (!this.isOpen) return;
    this.isOpen = false;
    if (!fromStack && this.unreg) this.unreg();
    this.el.classList.remove('in'); document.body.classList.remove('sc-on');
  };
  C.scroll = function () { var b = this.body; requestAnimationFrame(function () { b.scrollTop = b.scrollHeight; }); };
  C.guard = function (run) { if (run !== this.run) throw ABORT; };
  C.row = function (who, html, cls) {
    var same = this.last === who, r = document.createElement('div');
    r.className = 'sc-row ' + who + (same ? ' cont' : '') + (cls ? ' ' + cls : '');
    r.innerHTML = (who === 'bot' ? this.avatar(same) : '') + '<div class="sc-bub">' + html + '</div>';
    this.msgs.appendChild(r); this.last = who; App.paintIcons(r); this.scroll();
    return r;
  };
  C.say = async function (text, o) {
    o = o || {};
    var run = this.run, base = this.ch.speed == null ? 900 : +this.ch.speed;
    var wait = o.wait != null ? o.wait : (base ? base * 0.5 + Math.min(String(text).length * 14, base * 1.4) : 0);
    if (wait > 0) {
      this.status.textContent = 'digitando…';
      var t = this.row('bot', '<span class="sc-typing"><i></i><i></i><i></i></span>', 'typing');
      await sleep(wait);
      t.remove(); this.last = this.msgs.lastElementChild && this.msgs.lastElementChild.classList.contains('bot') ? 'bot' : 'user';
      this.status.textContent = this.ch.status || 'Online';
    }
    this.guard(run);
    return this.row('bot', o.html ? text : esc(text).replace(/\n/g, '<br>'), o.cls);
  };
  C.ask = async function (q, options, stack) {
    var run = this.run, self = this;
    var qs = [].concat(q || []).filter(Boolean);
    for (var k = 0; k < qs.length; k++) await this.say(qs[k]);
    this.guard(run);
    return new Promise(function (resolve, reject) {
      self.comp.innerHTML = '<div class="sc-chips' + (stack ? ' stack' : '') + '">' + options.map(function (op, n) {
        return '<button type="button" data-i="' + n + '"><span>' + esc(op.label) + '</span>' + (op.sub ? '<small>' + esc(op.sub) + '</small>' : '') + '</button>';
      }).join('') + '</div>';
      $$('[data-i]', self.comp).forEach(function (b) {
        b.addEventListener('click', function () {
          if (run !== self.run) { reject(ABORT); return; }
          var op = options[+b.dataset.i]; self.comp.innerHTML = ''; self.row('user', esc(op.reply || op.label)); resolve(op.id);
        });
      });
      self.scroll();
    });
  };
  C.input = async function (q, o) {
    o = o || {};
    var run = this.run, self = this;
    var qs = [].concat(q || []).filter(Boolean);
    for (var k = 0; k < qs.length; k++) await this.say(qs[k]);
    this.guard(run);
    while (true) {
      var v = await new Promise(function (resolve, reject) {
        var type = o.type || 'text';
        var attrs = { money: 'inputmode="numeric"', int: 'inputmode="numeric" maxlength="3"', phone: 'type="tel" inputmode="tel" autocomplete="tel"', email: 'type="email" inputmode="email" autocomplete="email"', text: 'autocomplete="' + (o.autocomplete || 'off') + '"' }[type];
        self.comp.innerHTML = '<form class="sc-form"><label class="sc-field">' + (type === 'money' ? '<em>R$</em>' : '') + '<input ' + attrs + ' placeholder="' + esc(o.placeholder || 'Digite aqui…') + '" value="' + esc(o.value || '') + '">' + (o.suffix ? '<em>' + esc(o.suffix) + '</em>' : '') + '</label>' +
          '<button class="sc-send" type="submit" aria-label="Enviar">' + ic('send-horizontal') + '</button></form>' + (o.help ? '<p class="sc-help">' + esc(o.help) + '</p>' : '');
        App.paintIcons(self.comp);
        var f = $('form', self.comp), inp = $('input', f);
        inp.addEventListener('input', function () {
          if (type === 'money') inp.value = App.moneyMask(inp.value);
          if (type === 'int') inp.value = App.digits(inp.value);
          if (type === 'phone') inp.value = App.phoneFmt(App.digits(inp.value).slice(0, 11));
        });
        setTimeout(function () { try { inp.focus({ preventScroll: true }); } catch (x) {} }, 60);
        f.addEventListener('submit', function (e) {
          e.preventDefault();
          if (run !== self.run) { reject(ABORT); return; }
          var raw = inp.value.trim(); if (!raw) { inp.focus(); return; }
          var val = type === 'money' || type === 'int' ? num(raw) : raw;
          self.comp.innerHTML = ''; self.row('user', esc(type === 'money' ? brl(val) : raw)); resolve(val);
        });
        self.scroll();
      });
      var err = o.validate ? o.validate(v) : '';
      if (!err) return v;
      await this.say(err); this.guard(run);
    }
  };
  C.start = function () {
    var self = this;
    this.started = true; this.run++; this.last = null; this.msgs.innerHTML = ''; this.comp.innerHTML = '';
    this.s = { rendas: [] };
    this.flow().catch(function (e) { if (e !== ABORT && window.console) console.error(e); });
    void self;
  };
  C.flow = async function () {
    var s = this.s, M = this.c.modalities, mods = Object.keys(M), u = S.user || {};
    var hi = String(this.ch.greeting || 'Olá!').split(/\n+/).filter(Boolean);
    if (S.token && u.name) hi[0] = 'Olá, ' + first(u.name) + '! ' + hi[0].replace(/^Ol[áa][!,.]?\s*/i, '');
    for (var k = 0; k < hi.length; k++) await this.say(hi[k]);
    s.modalidade = mods.length > 1 ? await this.ask('Você quer simular um consórcio ou um financiamento?', [
      { id: 'consorcio', label: 'Consórcio', sub: 'Sem juros, com planejamento' }, { id: 'financiamento', label: 'Financiamento', sub: 'Conquiste agora, pague depois' }]) : mods[0];
    if (s.modalidade === 'consorcio') await this.consorcio(M.consorcio); else await this.financiamento(M.financiamento);
    await this.renda();
    s.momento = await this.ask('Última pergunta: quando você pretende ' + (s.modalidade === 'consorcio' ? 'fazer a adesão' : 'contratar') + '?',
      (this.c.moments || []).map(function (m) { return { id: m.id, label: m.label, sub: m.description }; }), true);
    if (!S.token) await this.contato();
    await this.submit();
  };
  C.consorcio = async function (cons) {
    var s = this.s, cat = cons.categories[0];
    if (cons.categories.length > 1) {
      var id = await this.ask(['Ótima escolha! O consórcio é uma forma planejada de comprar sem pagar juros.', 'Qual bem você quer conquistar?'], cons.categories.map(function (x) { return { id: x.id, label: x.label }; }));
      cat = cons.categories.filter(function (x) { return x.id === id; })[0];
    }
    s.categoria = cat.id;
    s.credito = await this.input('Qual o valor da carta de crédito que você precisa?', { type: 'money', placeholder: int(cat.default), help: 'Entre ' + brl(cat.min) + ' e ' + brl(cat.max) + '.',
      validate: function (v) { return v < cat.min || v > cat.max ? 'Trabalhamos com cartas entre ' + brl(cat.min) + ' e ' + brl(cat.max) + '. Pode me passar um valor nessa faixa?' : ''; } });
    s.prazo = +(await this.ask('Em quantos meses você gostaria de pagar?', cat.terms.map(function (t) { return { id: String(t), label: t + ' meses', sub: anos(t) }; })));
    if (cons.bid) {
      s.temLance = (await this.ask(['Uma dica: no consórcio você pode ofertar um lance para ser contemplado antes do sorteio.', 'Pretende ofertar lance?'], [{ id: 'sim', label: 'Sim, quero ofertar lance' }, { id: 'nao', label: 'Não, vou aguardar o sorteio' }])) === 'sim';
      s.lance = 0;
      if (s.temLance) s.lance = await this.input('Quanto você pretende ofertar, aproximadamente?', { type: 'money', placeholder: int(Math.round(s.credito * 0.25)),
        validate: function (v) { return !v || v >= s.credito ? 'O lance precisa ser maior que zero e menor que a carta (' + brl(s.credito) + ').' : ''; } });
    }
  };
  C.financiamento = async function (fin) {
    var s = this.s, t = fin.types[0];
    if (fin.types.length > 1) {
      var id = await this.ask('Perfeito! O que você quer financiar?', fin.types.map(function (x) { return { id: x.id, label: x.label }; }));
      t = fin.types.filter(function (x) { return x.id === id; })[0];
    }
    s.tipo = t.id; this.t = t;
    var im = t.id === 'imovel';
    s.condicao = await this.ask(im ? 'E como é o imóvel?' : 'E como é o veículo?', im ? [{ id: 'novo', label: 'Novo' }, { id: 'usado', label: 'Usado' }, { id: 'planta', label: 'Na planta' }] : [{ id: '0km', label: '0 km' }, { id: 'semi', label: 'Seminovo' }]);
    s.valor = await this.input(im ? 'Qual o valor aproximado do imóvel?' : 'Qual o valor aproximado do veículo?', { type: 'money', placeholder: int(t.default), help: 'Entre ' + brl(t.min) + ' e ' + brl(t.max) + '.',
      validate: function (v) { return v < t.min || v > t.max ? 'Consigo simular valores entre ' + brl(t.min) + ' e ' + brl(t.max) + '. Pode ajustar?' : ''; } });
    var minE = Math.ceil(s.valor * (t.down_min_pct || 0) / 100);
    s.usaFgts = false; s.fgts = 0;
    if (t.fgts) {
      s.usaFgts = (await this.ask('Você pretende usar o FGTS na entrada?', [{ id: 'sim', label: 'Sim, vou usar FGTS' }, { id: 'nao', label: 'Não' }])) === 'sim';
      if (s.usaFgts) s.fgts = await this.input('Qual o saldo de FGTS que pretende usar?', { type: 'money', placeholder: '0', validate: function (v) { return v >= s.valor ? 'O FGTS precisa ser menor que o valor do bem.' : ''; } });
    }
    var falta = Math.max(0, minE - s.fgts);
    s.entrada = await this.input(s.usaFgts ? 'E quanto você tem de entrada, além do FGTS?' : 'Quanto você tem de entrada?', { type: 'money', placeholder: int(falta),
      help: 'A entrada mínima é de ' + (t.down_min_pct || 0) + '% (' + brl(minE) + ')' + (s.usaFgts ? ', somando o FGTS.' : '.'),
      validate: function (v) { var r = v + s.fgts; if (r < minE) return 'Para esse valor, a entrada mínima é de ' + brl(minE) + '. Consegue chegar a pelo menos ' + brl(falta) + '?'; if (r >= s.valor) return 'A entrada precisa ser menor que o valor do bem.'; return ''; } });
  };
  C.renda = async function () {
    var s = this.s, max = Math.max(1, this.c.max_incomes || 1);
    s.rendas = [await this.input('Agora me conta: qual a sua renda mensal bruta?', { type: 'money', placeholder: '0', validate: function (v) { return v > 0 ? '' : 'Informe sua renda para eu calcular a parcela ideal.'; } })];
    while (s.rendas.length < max) {
      var r = await this.ask(s.rendas.length === 1 ? ['Você pode somar a renda de cônjuge, familiar ou sócio para aumentar seu poder de compra.', 'Quer somar a renda de outra pessoa?'] : 'Quer somar mais alguém?',
        [{ id: 'sim', label: 'Sim, somar renda' }, { id: 'nao', label: s.rendas.length === 1 ? 'Não, só a minha' : 'Não, é isso' }]);
      if (r !== 'sim') break;
      s.rendas.push(await this.input('Qual a renda mensal dessa pessoa?', { type: 'money', placeholder: '0', validate: function (v) { return v > 0 ? '' : 'Informe um valor maior que zero.'; } }));
    }
    if (s.rendas.length > 1) await this.say('Certo! Renda total de ' + brl(s.rendas.reduce(function (a, b) { return a + b; }, 0)) + '.');
    if (s.modalidade !== 'financiamento') return;
    var t = this.t;
    if (t.age_limit > 0) s.idade = await this.input('Qual a idade do proponente mais velho?', { type: 'int', placeholder: 'Ex.: 35', suffix: 'anos', help: 'O prazo máximo considera idade + prazo.',
      validate: function (v) { if (!v || v < 18 || v > 80) return 'Informe uma idade entre 18 e 80 anos.'; if (!finTerms(t, v).length) return 'Pela idade informada, o prazo fica abaixo do mínimo. Se alguém mais novo compõe a renda, informe a idade dele.'; return ''; } });
    s.prazo = +(await this.ask('Em quanto tempo você quer pagar?', finTerms(t, s.idade).map(function (p) { return { id: String(p), label: p + ' meses', sub: anos(p) }; })));
    s.sistema = t.system || 'SAC';
    if (t.choose_system) s.sistema = await this.ask('Qual sistema de amortização você prefere?', [{ id: 'SAC', label: 'SAC', sub: 'Parcelas decrescentes, paga menos juros' }, { id: 'PRICE', label: 'PRICE', sub: 'Parcelas fixas do início ao fim' }], true);
  };
  C.contato = async function () {
    var s = this.s, pf = App.LS.get('sim_prefill', {}) || {};
    await this.say('Sua simulação está quase pronta! Só preciso de alguns dados para salvar o resultado.');
    s.nome = await this.input('Qual o seu nome?', { autocomplete: 'name', placeholder: 'Seu nome completo', value: pf.name || '', validate: function (v) { return v.trim().length < 3 ? 'Pode me dizer seu nome completo?' : ''; } });
    s.email = await this.input('Prazer, ' + first(s.nome) + '! Qual o seu melhor e-mail?', { type: 'email', placeholder: 'voce@email.com', value: pf.email || '', validate: function (v) { return /^\S+@\S+\.\S{2,}$/.test(v) ? '' : 'Esse e-mail parece incompleto. Pode conferir?'; } });
    s.telefone = await this.input('E o seu celular com WhatsApp?', { type: 'phone', placeholder: '(00) 00000-0000', value: pf.phone ? App.phoneFmt(pf.phone) : '', validate: function (v) { var d = App.digits(v); return d.length < 10 || d.length > 11 ? 'Informe o celular com DDD, por favor.' : ''; } });
    while ((await this.ask('Você autoriza o contato por WhatsApp, telefone e e-mail sobre esta simulação?', [{ id: 'sim', label: 'Sim, autorizo' }, { id: 'nao', label: 'Não autorizo' }])) !== 'sim') {
      await this.say('Sem a autorização eu não consigo salvar a simulação. Seus dados ficam protegidos.');
    }
  };
  C.submit = async function () {
    var s = this.s, run = this.run;
    await this.say(String(this.ch.calculating || 'Calculando…').replace(/\{nome\}/g, first(s.nome || (S.user || {}).name)));
    while (true) {
      var t = this.row('bot', '<span class="sc-typing"><i></i><i></i><i></i></span>', 'typing'), d = null, err = null;
      try { d = (await Promise.all([submit(s, 'chat'), sleep(1200)]))[0]; } catch (e) { err = e; }
      t.remove(); this.last = 'bot'; this.guard(run);
      if (d) { await this.result(d); return; }
      await this.say(err && err.message || 'Não consegui concluir agora. Vamos tentar de novo?');
      var f = err && err.data && err.data.errors ? Object.keys(err.data.errors)[0] : '';
      if (f === 'nome' || f === 'email' || f === 'telefone') s[f] = await this.input({ nome: 'Qual o seu nome completo?', email: 'Qual o seu e-mail?', telefone: 'Qual o seu celular com DDD?' }[f], { type: f === 'telefone' ? 'phone' : f === 'email' ? 'email' : 'text' });
      else await this.ask('', [{ id: 'retry', label: 'Tentar novamente' }]);
    }
  };
  C.result = async function (d) {
    var self = this;
    await this.say(this.ch.result || 'Aqui está a sua estimativa:', { wait: 400 });
    this.row('bot', App.simResultCard(d.result, d.protocol), 'card');
    this.row('bot', endBlock(d), 'card');
    if (this.c.notice) this.row('bot', '<small class="sc-note">' + esc(this.c.notice) + '</small>', 'small');
    this.comp.innerHTML = '<div class="sc-chips"><button type="button" data-again>' + ic('rotate-ccw', 'ic-sm') + '<span>Fazer nova simulação</span></button></div>';
    App.paintIcons(this.comp);
    $('[data-again]', this.comp).addEventListener('click', function () { self.start(); });
    // botões do fim levam a outras telas: fecha a conversa
    this.msgs.addEventListener('click', function (e) { if (e.target.closest('[data-go]')) self.close(); });
  };

  App.openSimChat = function () {
    if (!chatOn()) { if (pageOn()) App.go('/simulador'); return; }
    if (!chat || !document.body.contains(chat.el)) chat = new Chat();
    hideTeaser(true);
    chat.open();
  };

  /* ---------------- balão flutuante ---------------- */
  var fab = null, teaserTimer = null;
  function bubbleOk(o) {
    var c = App.simCfg();
    return chatOn() && c.bubble && c.bubble.app !== false && !o.noTabs && !(S.mode === 'pro' && S.isPro());
  }
  function ensureFab() {
    if (fab) return fab;
    var c = App.simCfg(), b = c.bubble || {}, ch = c.chat || {};
    fab = document.createElement('div');
    fab.className = 'sc-fab' + (b.position === 'esquerda' ? ' left' : '');
    if (b.offset) fab.style.setProperty('--sc-off', Math.min(60, +b.offset) + 'px');
    fab.innerHTML = '<div class="sc-teaser" hidden><button class="sc-tx" aria-label="Fechar convite">' + ic('x', 'ic-sm') + '</button><p>' + esc(b.invite || 'Quer simular sua parcela?') + '</p></div>' +
      '<button class="sc-launch" aria-label="Abrir simulador">' + ic('message-circle') + '<i class="sc-dot" hidden></i></button>';
    document.body.appendChild(fab); App.paintIcons(fab);
    $('.sc-launch', fab).addEventListener('click', App.openSimChat);
    $('.sc-teaser p', fab).addEventListener('click', App.openSimChat);
    $('.sc-tx', fab).addEventListener('click', function (e) { e.stopPropagation(); hideTeaser(true); });
    void ch;
    return fab;
  }
  function hideTeaser(remember) {
    if (!fab) return;
    $('.sc-teaser', fab).hidden = true; $('.sc-dot', fab).hidden = true;
    if (remember) try { sessionStorage.setItem('ghl_sc_teaser', '1'); } catch (e) {}
  }
  function scheduleTeaser() {
    var b = App.simCfg().bubble || {}, seen = false;
    try { seen = sessionStorage.getItem('ghl_sc_teaser') === '1'; } catch (e) {}
    if (seen || !b.invite || teaserTimer) return;
    teaserTimer = setTimeout(function () {
      if (!fab || fab.hidden || (chat && chat.isOpen)) { teaserTimer = null; return; }
      $('.sc-teaser', fab).hidden = false; $('.sc-dot', fab).hidden = false;
    }, Math.max(0, +b.invite_seconds || 0) * 1000);
  }
  var origScreen = App.screen;
  App.screen = function (o) {
    var v = origScreen(o);
    if (bubbleOk(o || {})) { ensureFab().hidden = false; scheduleTeaser(); }
    else if (fab) fab.hidden = true;
    return v;
  };
  window.addEventListener('hashchange', function () { if (fab && /^#\/entrar/.test(location.hash)) fab.hidden = true; });
})();
