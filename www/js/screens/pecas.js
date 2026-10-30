/**
 * Peças: listagem com filtros + formulário (bottom sheet) de cadastro/edição.
 */

window.PecaForm = (function () {

    /**
     * @param {{id?:string, clienteId?:string}} o
     * @returns Promise<peca | 'deleted' | null>
     */
    async function open(o) {
        o = o || {};
        const l = o.id ? UI.loading('Carregando peça…') : null;
        let peca, clientes, sessoes;
        try {
            [peca, clientes, sessoes] = await Promise.all([
                o.id ? Api.pecas.get(o.id) : Promise.resolve(null),
                Api.clientes.list(),
                o.id ? Api.sessoes.list() : Promise.resolve([])
            ]);
        } catch (e) { l && l.close(); UI.toast(UI.errorMessage(e), 'error'); return null; }
        l && l.close();

        const isNew = !peca;
        const p = peca || { codigo: '', clienteId: o.clienteId || '', tipo: DOMAIN.TIPOS[0], descricao: '', tamanho: '', cor: '', modelo: '', conservacao: 'Nova', status: 'cadastrada', observacoes: '' };

        const opt = (list, val) => list.map(x => `<option value="${U.esc(x.v)}" ${x.v === val ? 'selected' : ''}>${U.esc(x.l)}</option>`).join('');
        const ativos = clientes.filter(c => c.situacao === 'ativo' || c.id === p.clienteId);

        // últimas leituras da peça
        let leituras = [];
        if (!isNew && p.epc) {
            sessoes.forEach(s => s.eventos.forEach(ev => { if (ev.epc === p.epc && ev.valid) leituras.push({ s, ts: ev.ts }); }));
            leituras = leituras.sort((a, b) => b.ts - a.ts).filter((x, i, arr) => arr.findIndex(y => y.s.id === x.s.id) === i).slice(0, 4);
        }

        const content = U.h(`<form novalidate>
            ${!isNew ? `
            <div class="card card-pad mb-12" style="box-shadow:none;background:var(--surface-2)">
                <div class="row-flex">
                    <span class="li-ico" style="width:40px;height:40px">${Icon('tag')}</span>
                    <div class="grow">
                        <div style="font-weight:700;font-size:14px">Etiqueta RFID</div>
                        ${p.epc ? `<div class="li-epc" style="word-break:break-all;white-space:normal">${U.esc(p.epc)}</div>` : `<div class="li-epc none">${Icon('alert-triangle')}Sem etiqueta vinculada</div>`}
                    </div>
                    <button type="button" class="btn btn-soft btn-sm" id="pfLink">${Icon('link')}<span>${p.epc ? 'Trocar' : 'Vincular'}</span></button>
                </div>
            </div>` : ''}
            <div class="field"><label>Código interno da peça <span class="req">*</span></label>
                <input class="input" name="codigo" value="${U.esc(p.codigo)}" placeholder="Ex.: HH-0015" autocapitalize="characters"></div>
            <div class="field"><label>Cliente proprietário <span class="req">*</span></label>
                <select class="select" name="clienteId"><option value="">Selecione…</option>${opt(ativos.map(c => ({ v: c.id, l: c.nome })), p.clienteId)}</select></div>
            <div class="form-grid">
                <div class="field"><label>Tipo <span class="req">*</span></label>
                    <select class="select" name="tipo">${opt(DOMAIN.TIPOS.map(t => ({ v: t, l: t })), p.tipo)}</select></div>
                <div class="field"><label>Tamanho</label><input class="input" name="tamanho" value="${U.esc(p.tamanho)}" placeholder="Ex.: Casal"></div>
                <div class="field span-2"><label>Descrição <span class="req">*</span></label><input class="input" name="descricao" value="${U.esc(p.descricao)}" placeholder="Ex.: Lençol casal 400 fios"></div>
                <div class="field"><label>Cor</label><input class="input" name="cor" value="${U.esc(p.cor)}"></div>
                <div class="field"><label>Modelo</label><input class="input" name="modelo" value="${U.esc(p.modelo)}"></div>
                <div class="field"><label>Conservação</label>
                    <select class="select" name="conservacao">${opt(DOMAIN.CONSERVACAO.map(t => ({ v: t, l: t })), p.conservacao)}</select></div>
                <div class="field"><label>Situação</label>
                    <select class="select" name="status">${opt(DOMAIN.ETAPAS.map(e => ({ v: e.id, l: e.label })), p.status)}</select></div>
            </div>
            <p class="field-hint" style="margin:-6px 0 14px">A situação normalmente é atualizada ao concluir sessões de leitura.</p>
            <div class="field"><label>Observações</label><textarea class="textarea" name="observacoes" placeholder="Opcional">${U.esc(p.observacoes)}</textarea></div>
            ${leituras.length ? `
            <div class="field"><label>Últimas leituras</label>
                <div class="list">${leituras.map(x => `<div class="list-item"><div class="li-main"><div class="li-title" style="font-size:14px">#${x.s.numero} · ${U.esc(DOMAIN.operacao(x.s.operacao).label)}</div><div class="li-sub">${U.fmtDateTime(x.ts)} · ${U.esc(x.s.operadorNome)}</div></div></div>`).join('')}</div>
            </div>` : ''}
            <div id="pfErr"></div>
        </form>`);

        const footer = U.h(`<div style="display:contents">
            ${!isNew ? `<button class="btn btn-danger-ghost icon-only" id="pfDel" aria-label="Excluir">${Icon('trash')}</button>` : ''}
            <button class="btn btn-primary btn-lg" id="pfSave">${Icon('check')}<span>${isNew ? 'Cadastrar peça' : 'Salvar alterações'}</span></button>
        </div>`);

        const form = content;
        let dirty = false;
        form.addEventListener('input', () => { dirty = true; });

        const sh = UI.sheet({
            title: isNew ? 'Nova peça' : 'Peça ' + p.codigo,
            subtitle: isNew ? 'Cadastre a peça e depois vincule a etiqueta.' : (clientes.find(c => c.id === p.clienteId) || {}).nome,
            content, footer, full: true,
            beforeClose: async () => !dirty || await UI.confirm({ tone: 'warning', title: 'Descartar alterações?', message: 'As informações preenchidas serão perdidas.', confirm: 'Descartar', cancel: 'Continuar editando' })
        });

        const linkBtn = content.querySelector('#pfLink');
        if (linkBtn) linkBtn.onclick = () => { sh.close(null); Router.go('vincular', { pecaId: p.id, clienteId: p.clienteId }); };

        const del = footer.querySelector('#pfDel');
        if (del) del.onclick = async () => {
            const ok = await UI.confirm({ tone: 'danger', icon: 'trash', title: 'Excluir peça ' + p.codigo + '?', message: 'A peça e o vínculo com a etiqueta serão removidos. Esta ação não pode ser desfeita.', confirm: 'Excluir' });
            if (!ok) return;
            await UI.busy(del, async () => {
                await Api.pecas.remove(p.id);
                UI.toast('Peça ' + p.codigo + ' excluída.', 'success');
                sh.close('deleted');
            });
        };

        footer.querySelector('#pfSave').onclick = async ev => {
            const fd = Object.fromEntries(new FormData(form).entries());
            form.querySelectorAll('.invalid').forEach(x => x.classList.remove('invalid'));
            const missing = ['codigo', 'clienteId', 'tipo', 'descricao'].filter(k => !String(fd[k] || '').trim());
            const errBox = form.querySelector('#pfErr');
            if (missing.length) {
                missing.forEach(k => form.querySelector(`[name="${k}"]`).classList.add('invalid'));
                form.querySelector(`[name="${missing[0]}"]`).scrollIntoView({ behavior: 'smooth', block: 'center' });
                errBox.innerHTML = `<div class="field-error">${Icon('alert-circle')}<span>Preencha os campos obrigatórios.</span></div>`;
                U.vibrate(30);
                return;
            }
            errBox.innerHTML = '';
            fd.codigo = fd.codigo.trim().toUpperCase();
            if (!isNew) fd.id = p.id;
            await UI.busy(ev.currentTarget, async () => {
                try {
                    const saved = await Api.pecas.save(fd);
                    dirty = false;
                    sh.close(saved);
                    if (isNew) {
                        const r = await UI.modal({
                            tone: 'success', icon: 'package', title: 'Peça cadastrada!',
                            message: `<b>${U.esc(saved.codigo)}</b> foi cadastrada. Deseja vincular uma etiqueta RFID agora?`,
                            actions: [{ label: 'Depois', value: false, variant: 'ghost' }, { label: 'Vincular etiqueta', value: true, variant: 'primary', icon: 'link' }]
                        });
                        if (r && !o.noLinkPrompt) Router.go('vincular', { pecaId: saved.id, clienteId: saved.clienteId });
                    } else UI.toast('Peça ' + saved.codigo + ' atualizada.', 'success');
                } catch (e) {
                    errBox.innerHTML = `<div class="field-error">${Icon('alert-circle')}<span>${U.esc(UI.errorMessage(e))}</span></div>`;
                    if (e.status === 409) form.querySelector('[name="codigo"]').classList.add('invalid');
                }
            });
        };

        return sh.closed.then(v => v === undefined ? null : v);
    }

    return { open };
})();


Screens.register('pecas', {
    title: 'Peças',
    async render(el, params, ctx) {
        el.innerHTML = UI.skeleton(6);
        const [pecas, clientes] = await Promise.all([Api.pecas.list(), Api.clientes.list()]);
        const cliMap = new Map(clientes.map(c => [c.id, c]));
        const st = Object.assign({ q: '', cliente: '', tipo: '', etiqueta: '', etapa: '' }, Store.read('filtroPecas', {}), params.filtro || {});
        const PAGE = 40;
        let limit = PAGE;

        el.innerHTML = `
            <div class="page-head">
                <div><h1>Peças</h1><p id="pcCount"></p></div>
                <button class="btn btn-primary" id="pcNew">${Icon('plus')}<span>Nova peça</span></button>
            </div>
            <div class="input-wrap has-left search">
                <span class="input-ico">${Icon('search')}</span>
                <input class="input" id="pcQ" type="search" placeholder="Código, descrição ou etiqueta" value="${U.esc(st.q)}">
            </div>
            <div class="filters">
                <select class="select" id="pcCli"><option value="">Todos os clientes</option>${clientes.map(c => `<option value="${c.id}">${U.esc(c.nome)}</option>`).join('')}</select>
                <select class="select" id="pcEtapa"><option value="">Todas as etapas</option>${DOMAIN.ETAPAS.map(e => `<option value="${e.id}">${e.label}</option>`).join('')}</select>
                <select class="select" id="pcTipo"><option value="">Todos os tipos</option>${DOMAIN.TIPOS.map(t => `<option>${t}</option>`).join('')}</select>
                <select class="select" id="pcTag"><option value="">Com e sem etiqueta</option><option value="com">Com etiqueta</option><option value="sem">Sem etiqueta</option></select>
            </div>
            <div id="pcList"></div>`;

        const $ = s => el.querySelector(s);
        $('#pcCli').value = st.cliente; $('#pcEtapa').value = st.etapa; $('#pcTipo').value = st.tipo; $('#pcTag').value = st.etiqueta;

        const draw = () => {
            Store.write('filtroPecas', { cliente: st.cliente, tipo: st.tipo, etiqueta: st.etiqueta, etapa: st.etapa });
            [['#pcCli', st.cliente], ['#pcEtapa', st.etapa], ['#pcTipo', st.tipo], ['#pcTag', st.etiqueta]].forEach(([s, v]) => $(s).classList.toggle('on', !!v));
            const q = U.normalize(st.q);
            const list = pecas.filter(p =>
                (!st.cliente || p.clienteId === st.cliente) &&
                (!st.tipo || p.tipo === st.tipo) &&
                (!st.etapa || p.status === st.etapa) &&
                (!st.etiqueta || (st.etiqueta === 'com' ? !!p.epc : !p.epc)) &&
                (!q || U.normalize(p.codigo + ' ' + p.descricao + ' ' + (p.epc || '') + ' ' + p.tipo).includes(q))
            ).sort((a, b) => a.codigo.localeCompare(b.codigo));
            $('#pcCount').textContent = list.length === pecas.length ? U.plural(pecas.length, 'peça') : list.length + ' de ' + U.plural(pecas.length, 'peça');
            if (!list.length) {
                $('#pcList').innerHTML = UI.empty('search', 'Nenhuma peça encontrada', 'Ajuste a busca ou os filtros.',
                    `<button class="btn btn-ghost" id="pcClear">Limpar filtros</button>`);
                $('#pcClear').onclick = () => { Object.assign(st, { q: '', cliente: '', tipo: '', etiqueta: '', etapa: '' }); $('#pcQ').value = ''; $('#pcCli').value = $('#pcEtapa').value = $('#pcTipo').value = $('#pcTag').value = ''; draw(); };
                return;
            }
            const shown = list.slice(0, limit);
            $('#pcList').innerHTML = `<div class="list">${shown.map(p => `
                <button class="list-item" data-id="${p.id}">
                    <div class="li-main">
                        <div class="li-title">${U.esc(p.codigo)} · ${U.esc(p.tipo)}</div>
                        <div class="li-sub">${U.esc((cliMap.get(p.clienteId) || {}).nome || '—')} · ${U.esc(p.descricao)}</div>
                        ${p.epc ? `<div class="li-epc">${U.esc(p.epc)}</div>` : `<div class="li-epc none">${Icon('alert-triangle')}Sem etiqueta</div>`}
                    </div>
                    <div class="li-end">${UI.badgeEtapa(p.status)}</div>
                </button>`).join('')}</div>
                ${list.length > limit ? `<button class="btn btn-ghost btn-block mt-12" id="pcMore">Mostrar mais (${list.length - limit})</button>` : ''}`;
            el.querySelectorAll('[data-id]').forEach(b => b.onclick = () => PecaForm.open({ id: b.dataset.id }).then(r => { if (r) Router.refresh(); }));
            const more = $('#pcMore');
            if (more) more.onclick = () => { limit += PAGE; draw(); };
        };

        $('#pcQ').addEventListener('input', U.debounce(e => { st.q = e.target.value; limit = PAGE; draw(); }, 180));
        $('#pcCli').onchange = e => { st.cliente = e.target.value; draw(); };
        $('#pcEtapa').onchange = e => { st.etapa = e.target.value; draw(); };
        $('#pcTipo').onchange = e => { st.tipo = e.target.value; draw(); };
        $('#pcTag').onchange = e => { st.etiqueta = e.target.value; draw(); };
        $('#pcNew').onclick = () => PecaForm.open({ clienteId: st.cliente }).then(r => { if (r) Router.refresh(); });
        draw();
    }
});
