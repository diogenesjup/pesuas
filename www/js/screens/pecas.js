/**
 * Peças: listagem (cadastradas / não cadastradas) + formulário em bottom sheet.
 * Cadastrar, editar e excluir é só para administradores; os demais apenas consultam.
 */

window.PecaForm = (function () {

    /**
     * Abrir peça existente:  PecaForm.open({ id })
     * Cadastrar nova (admin): PecaForm.open({ epc?, clienteId?, tipo?, nome? })  — sem epc = cadastro manual
     * @returns Promise<peca | 'deleted' | null>
     */
    async function open(o) {
        o = o || {};
        const admin = Api.auth.isAdmin();
        if (!o.id && !admin) {
            UI.alert({ tone: 'warning', icon: 'lock', title: 'Peça não cadastrada', message: 'Somente administradores podem cadastrar peças. A coleta desta etiqueta fica registrada e aparece em vermelho até alguém cadastrá-la.' });
            return null;
        }
        const l = UI.loading(o.id ? 'Carregando peça…' : 'Preparando cadastro…');
        let peca, clientes, sessoes;
        try {
            [peca, clientes, sessoes] = await Promise.all([
                o.id ? Api.pecas.get(o.id) : Promise.resolve(null),
                Api.clientes.list(),
                o.id ? Api.sessoes.list() : Promise.resolve([])
            ]);
        } catch (e) { l.close(); UI.toast(UI.errorMessage(e), 'error'); return null; }
        l.close();

        const isNew = !peca;
        const editavel = admin;
        const p = peca || {
            epc: U.cleanEpc(o.epc || ''), nome: o.nome || '', clienteId: o.clienteId || '', tipo: o.tipo || DOMAIN.TIPOS[0],
            descricao: '', pesoMedio: null, status: 'cadastrada'
        };
        let novaEtiqueta = null;

        const opt = (list, val) => list.map(x => `<option value="${U.esc(x.v)}" ${x.v === val ? 'selected' : ''}>${U.esc(x.l)}</option>`).join('');
        const ativos = clientes.filter(c => c.situacao === 'ativo' || c.id === p.clienteId);
        const dis = editavel ? '' : 'disabled';

        let leituras = [];
        if (!isNew && p.epc) {
            sessoes.forEach(s => s.eventos.forEach(ev => { if (ev.epc === p.epc && ev.valid) leituras.push({ s, ts: ev.ts }); }));
            leituras = leituras.sort((a, b) => b.ts - a.ts).filter((x, i, arr) => arr.findIndex(y => y.s.id === x.s.id) === i).slice(0, 4);
        }

        const content = U.h(`<form novalidate>
            <div class="card card-pad mb-12" style="box-shadow:none;background:var(--surface-2)">
                <div class="row-flex">
                    <span class="li-ico" style="width:40px;height:40px">${Icon('tag')}</span>
                    <div class="grow">
                        <div style="font-weight:600;font-size:13px">Etiqueta RFID</div>
                        <div class="li-epc ${p.epc ? '' : 'none'}" id="pfEpc" style="word-break:break-all;white-space:normal;font-size:13px">${p.epc ? U.esc(p.epc) : 'Sem etiqueta'}</div>
                    </div>
                    ${!isNew ? UI.badgeEtapa(p.status) : ''}
                </div>
                ${editavel ? `<p class="hint mt-8" id="pfSwapHint">${p.epc ? 'Para trocar a etiqueta, aperte o gatilho do R12 numa etiqueta nova com este formulário aberto.' : 'Aperte o gatilho do R12 numa etiqueta para ligá-la a esta peça, ou digite o código abaixo. Também dá para salvar sem etiqueta.'}</p>
                ${!p.epc ? `<input class="input input-mono mt-8" id="pfEpcIn" placeholder="Código da etiqueta (opcional)" autocapitalize="characters" autocomplete="off">` : ''}` : ''}
            </div>
            ${!editavel ? `<div class="alert-box alert-info mb-12">${Icon('lock')}<p>Somente administradores podem alterar peças.</p></div>` : ''}
            <div class="field"><label>Nome da peça <span class="req">*</span></label>
                <input class="input" name="nome" value="${U.esc(p.nome)}" placeholder="Ex.: Lençol casal 400 fios" ${dis}></div>
            <div class="field"><label>Cliente dono <span class="req">*</span></label>
                <select class="select" name="clienteId" ${dis}><option value="">Selecione…</option>${opt(ativos.map(c => ({ v: c.id, l: c.nome })), p.clienteId)}</select></div>
            <div class="form-grid">
                <div class="field"><label>Tipo <span class="req">*</span></label>
                    <select class="select" name="tipo" ${dis}>${opt(Array.from(new Set(DOMAIN.TIPOS.concat(p.tipo ? [p.tipo] : []))).map(t => ({ v: t, l: t })), p.tipo)}</select></div>
                <div class="field"><label>Peso médio (kg)</label><input class="input" name="pesoMedio" type="number" step="0.001" min="0" inputmode="decimal" value="${p.pesoMedio == null ? '' : U.esc(p.pesoMedio)}" ${dis}></div>
                <div class="field span-2"><label>Descrição</label><input class="input" name="descricao" value="${U.esc(p.descricao)}" placeholder="Ex.: Lençol solteiro, branco, 200 fios" ${dis}></div>
            </div>
            ${!isNew ? `
            <div class="info-grid mb-12">
                <div class="ig"><small>Cadastrada em</small><span>${U.fmtDate(p.criadoEm)}</span></div>
                <div class="ig"><small>Última coleta</small><span>${p.ultimaLeitura ? U.fmtDateTime(p.ultimaLeitura) : '—'}</span></div>
            </div>` : ''}
            ${leituras.length ? `
            <div class="field"><label>Últimas coletas</label>
                <div class="list">${leituras.map(x => `<div class="list-item"><div class="li-main"><div class="li-title" style="font-size:14px">#${U.esc(x.s.numero)} · ${U.esc(DOMAIN.operacao(x.s.operacao).label)}</div><div class="li-sub">${U.fmtDateTime(x.ts)} · ${U.esc(x.s.operadorNome)}</div></div></div>`).join('')}</div>
            </div>` : ''}
            <div id="pfErr"></div>
        </form>`);

        const footer = editavel ? U.h(`<div style="display:contents">
            ${!isNew ? `<button class="btn btn-danger-ghost icon-only" id="pfDel" aria-label="Excluir">${Icon('trash')}</button>` : ''}
            <button class="btn btn-primary btn-lg" id="pfSave">${Icon('check')}<span>${isNew ? 'Cadastrar peça' : 'Salvar alterações'}</span></button>
        </div>`) : null;

        const form = content;
        let dirty = false;
        form.addEventListener('input', () => { dirty = true; });

        const cli = clientes.find(c => c.id === p.clienteId);
        const sh = UI.sheet({
            title: isNew ? 'Cadastrar peça' : p.nome,
            subtitle: isNew ? 'Informe o que é esta peça.' : (cli ? cli.nome : ''),
            content, footer, full: true,
            beforeClose: async () => !dirty || await UI.confirm({ tone: 'warning', title: 'Descartar alterações?', message: 'As informações preenchidas serão perdidas.', confirm: 'Descartar', cancel: 'Continuar editando' })
        });
        if (isNew) setTimeout(() => { const n = form.querySelector('[name="nome"]'); if (n && !n.value) n.focus(); }, 450);

        // etiqueta lida pelo R12 com o formulário aberto: liga (sem etiqueta) ou troca (com etiqueta)
        if (editavel && (!isNew || !p.epc)) {
            const off = Reader.on('raw', r => {
                const epc = Reader.extractEpc(r.raw);
                if (!U.isValidEpc(epc) || epc === p.epc) return;
                novaEtiqueta = epc; dirty = true;
                form.querySelector('#pfEpc').classList.remove('none');
                form.querySelector('#pfEpc').innerHTML = (p.epc ? `<s class="muted">${U.esc(p.epc)}</s><br>` : '') + `<b style="color:var(--primary-600)">${U.esc(epc)}</b>`;
                const inp = form.querySelector('#pfEpcIn'); if (inp) inp.value = epc;
                form.querySelector('#pfSwapHint').textContent = 'Etiqueta lida. Salve para confirmar.';
                UI.toast('Etiqueta lida: …' + epc.slice(-8), 'info');
            });
            sh.closed.then(off);
        }

        const del = footer && footer.querySelector('#pfDel');
        if (del) del.onclick = async () => {
            const ok = await UI.confirm({ tone: 'danger', icon: 'trash', title: 'Excluir ' + p.nome + '?', message: 'A peça sai do cadastro da API. Se ela já tiver leituras, a API pode recusar a exclusão.', confirm: 'Excluir' });
            if (!ok) return;
            await UI.busy(del, async () => {
                try {
                    await Api.pecas.remove(p.id);
                    UI.toast('Cadastro de ' + p.nome + ' excluído.', 'success');
                    dirty = false;
                    sh.close('deleted');
                } catch (e) { UI.toast(UI.errorMessage(e), 'error'); }
            });
        };

        const save = footer && footer.querySelector('#pfSave');
        if (save) save.onclick = async ev => {
            const fd = Object.fromEntries(new FormData(form).entries());
            form.querySelectorAll('.invalid').forEach(x => x.classList.remove('invalid'));
            const missing = ['nome', 'clienteId', 'tipo'].filter(k => !String(fd[k] || '').trim());
            const errBox = form.querySelector('#pfErr');
            if (missing.length) {
                missing.forEach(k => form.querySelector(`[name="${k}"]`).classList.add('invalid'));
                form.querySelector(`[name="${missing[0]}"]`).scrollIntoView({ behavior: 'smooth', block: 'center' });
                errBox.innerHTML = `<div class="field-error">${Icon('alert-circle')}<span>Preencha os campos obrigatórios.</span></div>`;
                U.vibrate(30);
                return;
            }
            errBox.innerHTML = '';
            const digitada = form.querySelector('#pfEpcIn') ? U.cleanEpc(form.querySelector('#pfEpcIn').value) : '';
            if (digitada && !U.isValidEpc(digitada)) {
                errBox.innerHTML = `<div class="field-error">${Icon('alert-circle')}<span>O código da etiqueta não é válido (hexadecimal, 16 a 64 caracteres).</span></div>`;
                return;
            }
            const data = Object.assign({}, fd, { epc: novaEtiqueta || digitada || p.epc || null });
            if (!isNew) data.id = p.id;
            await UI.busy(ev.currentTarget, async () => {
                try {
                    const saved = await Api.pecas.save(data);
                    dirty = false;
                    sh.close(saved);
                    UI.toast(isNew ? saved.nome + ' cadastrada na API.' : saved.nome + ' atualizada.', 'success');
                } catch (e) {
                    errBox.innerHTML = `<div class="field-error">${Icon('alert-circle')}<span>${U.esc(UI.errorMessage(e))}</span></div>`;
                }
            });
        };

        return sh.closed.then(v => v === undefined ? null : v);
    }

    return { open };
})();


Screens.register('pecas', {
    title: 'Peças',
    async render(el, params) {
        el.innerHTML = UI.skeleton(6);
        const admin = Api.auth.isAdmin();
        const [pecas, clientes, naoCad] = await Promise.all([Api.pecas.list(params.force), Api.clientes.list(), Api.etiquetas.semVinculo()]);
        const cliMap = new Map(clientes.map(c => [c.id, c]));
        const st = Object.assign({ aba: 'cadastradas', q: '', cliente: '', tipo: '', etapa: '' }, Store.read('filtroPecas', {}), params.filtro || {});
        if (params.aba) st.aba = params.aba;
        const PAGE = 40;
        let limit = PAGE;

        el.innerHTML = `
            <div class="page-head">
                <div><h1>Peças</h1><p id="pcCount"></p></div>
                ${admin ? `<button class="btn btn-primary" id="pcNew">${Icon('scan')}<span>Cadastrar</span></button>` : ''}
            </div>
            <div class="period" id="pcTabs">
                <button data-aba="cadastradas">Cadastradas (${pecas.length})</button>
                <button data-aba="nao" class="${naoCad.length ? 'red' : ''}">Não cadastradas (${naoCad.length})</button>
            </div>
            <div class="input-wrap has-left search"><span class="input-ico">${Icon('search')}</span>
                <input class="input" id="pcQ" type="search" placeholder="Nome, descrição ou etiqueta" value="${U.esc(st.q)}"></div>
            <div class="filters" id="pcFilters">
                <select class="select" id="pcCli"><option value="">Todos os clientes</option>${clientes.map(c => `<option value="${c.id}">${U.esc(c.nome)}</option>`).join('')}</select>
                <select class="select" id="pcEtapa"><option value="">Todas as etapas</option>${DOMAIN.ETAPAS.map(e => `<option value="${e.id}">${e.label}</option>`).join('')}</select>
                <select class="select" id="pcTipo"><option value="">Todos os tipos</option>${DOMAIN.TIPOS.map(t => `<option>${t}</option>`).join('')}</select>
            </div>
            <div id="pcList"></div>`;

        const $ = s => el.querySelector(s);
        $('#pcCli').value = st.cliente; $('#pcEtapa').value = st.etapa; $('#pcTipo').value = st.tipo;

        const draw = () => {
            Store.write('filtroPecas', { aba: st.aba, cliente: st.cliente, tipo: st.tipo, etapa: st.etapa });
            el.querySelectorAll('#pcTabs [data-aba]').forEach(b => b.classList.toggle('active', b.dataset.aba === st.aba));
            [['#pcCli', st.cliente], ['#pcEtapa', st.etapa], ['#pcTipo', st.tipo]].forEach(([s, v]) => $(s).classList.toggle('on', !!v));
            $('#pcEtapa').style.display = $('#pcTipo').style.display = st.aba === 'nao' ? 'none' : '';
            const q = U.normalize(st.q);

            if (st.aba === 'nao') {
                const list = naoCad.filter(x => (!st.cliente || x.clienteId === st.cliente) && (!q || U.normalize(x.epc).includes(q)));
                $('#pcCount').textContent = U.plural(list.length, 'etiqueta coletada sem cadastro', 'etiquetas coletadas sem cadastro');
                $('#pcList').innerHTML = list.length ? `
                    <div class="alert-box alert-danger mb-12">${Icon('alert-triangle')}<p>Estas etiquetas foram lidas em coletas, mas ainda não têm cadastro de peça. ${admin ? 'Toque numa delas para cadastrar.' : 'Um administrador precisa cadastrá-las.'}</p></div>
                    <div class="list">${list.map(x => `
                    <button class="list-item nc-item" data-epc="${U.esc(x.epc)}" data-cli="${U.esc(x.clienteId || '')}">
                        <span class="issue-ico red">${Icon('tag')}</span>
                        <div class="li-main"><div class="li-epc" style="font-size:12.5px">${U.esc(x.epc)}</div>
                            <div class="li-sub">${x.clienteId && cliMap.get(x.clienteId) ? U.esc(cliMap.get(x.clienteId).nome) + ' · ' : ''}${U.plural(x.leituras, 'leitura')} · última ${U.relDay(x.ultimaLeitura).toLowerCase()} ${U.fmtTime(x.ultimaLeitura)}</div></div>
                        ${admin ? `<span class="btn btn-soft btn-sm">${Icon('plus')}Cadastrar</span>` : `<span class="badge badge-danger">Não cadastrada</span>`}
                    </button>`).join('')}</div>`
                    : UI.empty('check-circle', 'Nenhuma etiqueta pendente', 'Todas as etiquetas coletadas já têm cadastro.');
                el.querySelectorAll('.nc-item').forEach(b => b.onclick = () => {
                    if (!admin) return UI.alert({ tone: 'info', icon: 'lock', title: 'Peça não cadastrada', message: 'Somente administradores podem cadastrar peças.' });
                    PecaForm.open({ epc: b.dataset.epc, clienteId: b.dataset.cli }).then(r => { if (r) Router.refresh(); });
                });
                return;
            }

            const list = pecas.filter(p =>
                (!st.cliente || p.clienteId === st.cliente) &&
                (!st.tipo || p.tipo === st.tipo) &&
                (!st.etapa || p.status === st.etapa) &&
                (!q || U.normalize(p.nome + ' ' + p.descricao + ' ' + (p.epc || '') + ' ' + p.tipo).includes(q))
            ).sort((a, b) => a.nome.localeCompare(b.nome));
            $('#pcCount').textContent = list.length === pecas.length ? U.plural(pecas.length, 'peça cadastrada', 'peças cadastradas') : list.length + ' de ' + U.plural(pecas.length, 'peça');
            if (!list.length) {
                $('#pcList').innerHTML = pecas.length
                    ? UI.empty('search', 'Nenhuma peça encontrada', 'Ajuste a busca ou os filtros.')
                    : UI.empty('package', 'Nenhuma peça cadastrada ainda', admin ? 'Toque em “Cadastrar” e leia as etiquetas com o R12.' : 'Um administrador precisa cadastrar as peças.');
                return;
            }
            const shown = list.slice(0, limit);
            $('#pcList').innerHTML = `<div class="list">${shown.map(p => `
                <button class="list-item" data-id="${p.id}">
                    <div class="li-main">
                        <div class="li-title">${U.esc(p.nome)} · ${U.esc(p.tipo)}</div>
                        <div class="li-sub">${U.esc((cliMap.get(p.clienteId) || {}).nome || 'Cliente não encontrado')}${p.descricao ? ' · ' + U.esc(p.descricao) : ''}</div>
                        ${p.epc ? `<div class="li-epc">${U.esc(p.epc)}</div>` : `<div class="li-epc none">${Icon('alert-triangle')}Sem etiqueta</div>`}
                    </div>
                    <div class="li-end">${UI.badgeEtapa(p.status)}</div>
                </button>`).join('')}</div>
                ${list.length > limit ? `<button class="btn btn-ghost btn-block mt-12" id="pcMore">Mostrar mais (${list.length - limit})</button>` : ''}`;
            el.querySelectorAll('[data-id]').forEach(b => b.onclick = () => PecaForm.open({ id: b.dataset.id }).then(r => { if (r) Router.refresh(); }));
            const more = $('#pcMore');
            if (more) more.onclick = () => { limit += PAGE; draw(); };
        };

        el.querySelectorAll('#pcTabs [data-aba]').forEach(b => b.onclick = () => { st.aba = b.dataset.aba; limit = PAGE; U.vibrate(5); draw(); });
        $('#pcQ').addEventListener('input', U.debounce(e => { st.q = e.target.value; limit = PAGE; draw(); }, 180));
        $('#pcCli').onchange = e => { st.cliente = e.target.value; draw(); };
        $('#pcEtapa').onchange = e => { st.etapa = e.target.value; draw(); };
        $('#pcTipo').onchange = e => { st.tipo = e.target.value; draw(); };
        const nb = $('#pcNew');
        if (nb) nb.onclick = () => Router.go('cadastro', { clienteId: st.cliente });
        draw();
    }
});
