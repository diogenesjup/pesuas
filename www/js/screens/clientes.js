/**
 * Clientes: listagem, detalhe e formulário.
 */
window.ClienteForm = (function () {
    async function open(c) {
        const isNew = !c;
        c = c || { codigo: '', nome: '', razao: '', documento: '', contato: '', telefone: '', email: '', cidade: '', situacao: 'ativo' };
        const content = U.h(`<form novalidate>
            <div class="form-grid">
                <div class="field"><label>Código <span class="req">*</span></label><input class="input" name="codigo" value="${U.esc(c.codigo)}" placeholder="CLI-005" autocapitalize="characters"></div>
                <div class="field"><label>Situação</label><select class="select" name="situacao"><option value="ativo">Ativo</option><option value="inativo">Inativo</option></select></div>
                <div class="field span-2"><label>Nome fantasia <span class="req">*</span></label><input class="input" name="nome" value="${U.esc(c.nome)}"></div>
                <div class="field span-2"><label>Razão social</label><input class="input" name="razao" value="${U.esc(c.razao)}"></div>
                <div class="field span-2"><label>CNPJ / CPF</label><input class="input" name="documento" inputmode="numeric" value="${U.esc(c.documento)}"></div>
                <div class="field span-2"><label>Contato</label><input class="input" name="contato" value="${U.esc(c.contato)}"></div>
                <div class="field"><label>Telefone</label><input class="input" name="telefone" inputmode="tel" value="${U.esc(c.telefone)}"></div>
                <div class="field"><label>Cidade</label><input class="input" name="cidade" value="${U.esc(c.cidade)}"></div>
                <div class="field span-2"><label>E-mail</label><input class="input" name="email" type="email" inputmode="email" value="${U.esc(c.email)}"></div>
            </div>
            <div id="cfErr"></div>
        </form>`);
        content.querySelector('[name="situacao"]').value = c.situacao;
        const footer = U.h(`<div style="display:contents"><button class="btn btn-primary btn-lg">${Icon('check')}<span>${isNew ? 'Cadastrar cliente' : 'Salvar alterações'}</span></button></div>`);
        let dirty = false;
        content.addEventListener('input', () => dirty = true);
        const sh = UI.sheet({
            title: isNew ? 'Novo cliente' : 'Editar cliente', subtitle: isNew ? '' : c.nome, content, footer, full: true,
            beforeClose: async () => !dirty || await UI.confirm({ tone: 'warning', title: 'Descartar alterações?', message: 'As informações preenchidas serão perdidas.', confirm: 'Descartar', cancel: 'Continuar editando' })
        });
        footer.querySelector('.btn').onclick = async ev => {
            const fd = Object.fromEntries(new FormData(content).entries());
            content.querySelectorAll('.invalid').forEach(x => x.classList.remove('invalid'));
            const miss = ['codigo', 'nome'].filter(k => !fd[k].trim());
            if (miss.length) {
                miss.forEach(k => content.querySelector(`[name="${k}"]`).classList.add('invalid'));
                content.querySelector('#cfErr').innerHTML = `<div class="field-error">${Icon('alert-circle')}<span>Preencha os campos obrigatórios.</span></div>`;
                return;
            }
            fd.codigo = fd.codigo.trim().toUpperCase();
            if (!isNew) fd.id = c.id;
            await UI.busy(ev.currentTarget, async () => {
                try {
                    const saved = await Api.clientes.save(fd);
                    dirty = false;
                    sh.close(saved);
                    UI.toast(isNew ? 'Cliente ' + saved.nome + ' cadastrado.' : 'Cliente atualizado.', 'success');
                } catch (e) {
                    content.querySelector('#cfErr').innerHTML = `<div class="field-error">${Icon('alert-circle')}<span>${U.esc(UI.errorMessage(e))}</span></div>`;
                }
            });
        };
        return sh.closed.then(v => v || null);
    }
    return { open };
})();


const fmtMoeda = v => v === null || v === undefined || v === '' ? '—' : Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const fmtCobranca = c => c.modoPrecificacao === 'kg' ? 'Por kg' : c.modoPrecificacao === 'peca' ? 'Por peça' : '—';

/** Faixa que indica de onde vêm os clientes (API real) e se a lista está offline. */
function apiSourceBanner() {
    const info = WCHub.clientesInfo();
    if (info && info.offline) {
        return `<div class="alert-box alert-warning mb-12">${Icon('wifi-off')}<p><b>Sem conexão com a API.</b> Mostrando a última lista salva (${U.fmtDateTime(info.at)}).</p></div>`;
    }
    return `<div class="api-source mb-12">${Icon('shield-check')}<span>Dados da API da Water Clean · somente leitura${info ? ' · atualizado às ' + U.fmtTime(info.at) : ''}</span></div>`;
}

Screens.register('clientes', {
    title: 'Clientes',
    async render(el, params) {
        el.innerHTML = UI.skeleton(5);
        const clientes = await Api.clientes.list(params.force);
        const real = CONFIG.WCHUB.CLIENTES_REAIS;
        const tipos = Array.from(new Set(clientes.map(c => c.tipo).filter(Boolean))).sort();
        const st = { q: '', tipo: '', cob: '' };

        el.innerHTML = `
            <div class="page-head">
                <div><h1>Clientes</h1><p>${U.plural(clientes.length, 'cliente')} ${real ? 'na API' : 'cadastrados'}</p></div>
                ${real ? `<button class="btn btn-ghost" id="clReload">${Icon('refresh')}<span>Atualizar</span></button>`
                : `<button class="btn btn-primary" id="clNew">${Icon('plus')}<span>Novo cliente</span></button>`}
            </div>
            ${real ? apiSourceBanner() : ''}
            <div class="input-wrap has-left search"><span class="input-ico">${Icon('search')}</span>
                <input class="input" type="search" id="clQ" placeholder="Buscar por nome, tipo, contato…"></div>
            <div class="filters">
                <select class="select" id="clTipo"><option value="">Todos os tipos</option>${tipos.map(t => `<option>${U.esc(t)}</option>`).join('')}</select>
                <select class="select" id="clCob"><option value="">Qualquer cobrança</option><option value="kg">Cobra por kg</option><option value="peca">Cobra por peça</option></select>
            </div>
            <div id="clList"></div>`;

        const draw = () => {
            const q = U.normalize(st.q);
            const list = clientes.filter(c =>
                (!st.tipo || c.tipo === st.tipo) &&
                (!st.cob || c.modoPrecificacao === st.cob) &&
                (!q || U.normalize([c.nome, c.tipo, c.contato, c.endereco, c.codigo].join(' ')).includes(q)));
            el.querySelector('#clTipo').classList.toggle('on', !!st.tipo);
            el.querySelector('#clCob').classList.toggle('on', !!st.cob);
            el.querySelector('#clList').innerHTML = list.length ? `<div class="stagger" style="display:flex;flex-direction:column;gap:10px">${list.map(c => `
                <button class="card list-item" style="border-radius:var(--radius)" data-id="${c.id}">
                    <span class="li-ico">${Icon('building')}</span>
                    <div class="li-main"><div class="li-title">${U.esc(c.nome)}</div>
                        <div class="li-sub">${[c.tipo, fmtCobranca(c) !== '—' ? fmtCobranca(c) : '', c.totalPecas ? U.plural(c.totalPecas, 'peça') + ' no app' : ''].filter(Boolean).map(U.esc).join(' · ') || 'Sem tipo informado'}</div></div>
                    <span class="badge ${c.situacao === 'ativo' ? 'badge-success' : 'badge-muted'}">${c.situacao === 'ativo' ? 'Ativo' : 'Inativo'}</span>
                    <span class="li-chev">${Icon('chevron-right')}</span>
                </button>`).join('')}</div>`
                : UI.empty('search', 'Nenhum cliente encontrado', 'Ajuste a busca ou os filtros.');
            el.querySelectorAll('[data-id]').forEach(b => b.onclick = () => Router.go('cliente', { id: b.dataset.id }));
        };
        el.querySelector('#clQ').addEventListener('input', U.debounce(e => { st.q = e.target.value; draw(); }, 160));
        el.querySelector('#clTipo').onchange = e => { st.tipo = e.target.value; draw(); };
        el.querySelector('#clCob').onchange = e => { st.cob = e.target.value; draw(); };
        const reload = el.querySelector('#clReload');
        if (reload) reload.onclick = () => UI.busy(reload, async () => {
            try { await Api.clientes.list(true); UI.toast('Clientes atualizados.', 'success'); Router.refresh(); }
            catch (e) { UI.toast(UI.errorMessage(e), 'error'); }
        });
        const nb = el.querySelector('#clNew');
        if (nb) nb.onclick = () => ClienteForm.open().then(c => { if (c) Router.refresh(); });
        draw();
    }
});


Screens.register('cliente', {
    tab: 'clientes',
    title: 'Cliente',
    async render(el, params) {
        el.innerHTML = UI.skeleton(4);
        const snap = await Api.snapshot();
        const c = snap.clientes.find(x => x.id === params.id);
        if (!c) throw new Error('Cliente não encontrado.');
        const real = c.origem === 'api';
        const pecas = snap.pecas.filter(p => p.clienteId === c.id).sort((a, b) => a.codigo.localeCompare(b.codigo));
        const etapas = DOMAIN.ETAPAS.map(e => ({ e, n: pecas.filter(p => p.status === e.id).length }));
        const semTag = pecas.filter(p => !p.epc).length;
        const sessoes = snap.sessoes.filter(s => s.status === 'concluida' && s.resumo.porCliente[c.id]).slice(0, 5);

        el.innerHTML = `
            ${Router.backLink('Clientes')}
            <div class="card profile-card">
                <span class="li-ico" style="width:52px;height:52px;border-radius:16px">${Icon('building')}</span>
                <div style="flex:1;min-width:0">
                    <strong>${U.esc(c.nome)}</strong>
                    <small>${U.esc(c.tipo || 'Tipo não informado')}</small>
                </div>
                <span class="badge ${c.situacao === 'ativo' ? 'badge-success' : 'badge-muted'}">${c.situacao === 'ativo' ? 'Ativo' : 'Inativo'}</span>
            </div>

            <div class="card card-pad mt-12">
                <div class="info-grid">
                    <div class="ig"><small>Cobrança</small><span>${fmtCobranca(c)}</span></div>
                    <div class="ig"><small>Peso da peça</small><span>${c.pesoPeca ? U.esc(String(c.pesoPeca).replace('.', ',')) + ' kg' : '—'}</span></div>
                    <div class="ig"><small>Preço por kg</small><span>${fmtMoeda(c.valorKg)}</span></div>
                    <div class="ig"><small>Preço por peça</small><span>${fmtMoeda(c.valorPeca)}</span></div>
                    <div class="ig span-2"><small>Contato</small><span>${U.esc(c.contato || '—')}</span></div>
                    <div class="ig span-2"><small>Endereço</small><span>${U.esc(c.endereco || '—')}</span></div>
                    <div class="ig"><small>Cliente desde</small><span>${U.fmtDate(c.criadoEm)}</span></div>
                    <div class="ig"><small>Atualizado em</small><span>${U.fmtDate(c.atualizadoEm)}</span></div>
                </div>
                ${real ? `<div class="api-source mt-16">${Icon('shield-check')}<span>Informações da API · edite no sistema WC Hub</span></div>` : ''}
                <div class="btn-row mt-16">
                    ${real ? '' : `<button class="btn btn-ghost btn-sm" id="cdEdit">${Icon('edit')}<span>Editar</span></button>`}
                    <button class="btn btn-soft btn-sm" id="cdRead">${Icon('scan')}<span>Conferir peças</span></button>
                </div>
            </div>

            <div class="section-title"><h2>Peças no app</h2><span class="muted">${U.plural(pecas.length, 'peça')}</span></div>
            ${pecas.length ? `
            <div class="card card-pad">
                <div class="stack-bar">${etapas.filter(x => x.n).map(x => `<i style="--c:${x.e.color};flex-grow:${x.n}"></i>`).join('')}</div>
                <div class="mini-stats">${etapas.map(x => `<div style="--c:${x.e.color}"><b>${x.n}</b><span>${x.e.label}</span></div>`).join('')}</div>
                ${semTag ? `<div class="alert-box alert-warning mt-16">${Icon('tag')}<p>${U.plural(semTag, 'peça')} sem etiqueta vinculada.</p></div>` : ''}
            </div>` : ''}

            ${sessoes.length ? `
            <div class="section-title"><h2>Últimas sessões</h2></div>
            <div class="list">${sessoes.map(s => `<button class="list-item" data-sessao="${s.id}">
                <div class="li-main"><div class="li-title">#${s.numero} · ${U.esc(DOMAIN.operacao(s.operacao).label)}</div><div class="li-sub">${U.fmtDateTime(s.inicio)} · ${U.esc(s.operadorNome)}</div></div>
                <div class="li-end"><small>${U.plural(s.resumo.porCliente[c.id].length, 'peça')}</small></div></button>`).join('')}</div>` : ''}

            <div class="section-title"><h2>Peças</h2><button class="link" id="cdNewP">+ Nova peça</button></div>
            ${pecas.length ? `<div class="list">${pecas.map(p => `
                <button class="list-item" data-peca="${p.id}">
                    <div class="li-main"><div class="li-title">${U.esc(p.codigo)} · ${U.esc(p.tipo)}</div><div class="li-sub">${U.esc(p.descricao)}</div>
                    ${p.epc ? `<div class="li-epc">${U.esc(p.epc)}</div>` : `<div class="li-epc none">${Icon('alert-triangle')}Sem etiqueta</div>`}</div>
                    <div class="li-end">${UI.badgeEtapa(p.status)}</div>
                </button>`).join('')}</div>` : UI.empty('package', 'Nenhuma peça no app', 'A API ainda não tem cadastro de peças com etiqueta. Cadastre as peças deste cliente aqui no app.')}`;

        const ed = el.querySelector('#cdEdit');
        if (ed) ed.onclick = () => ClienteForm.open(c).then(r => { if (r) Router.refresh(); });
        el.querySelector('#cdRead').onclick = () => Router.go('leitura', { preset: { modo: 'cliente', clienteId: c.id } }, { push: true });
        el.querySelector('#cdNewP').onclick = () => PecaForm.open({ clienteId: c.id }).then(r => { if (r) Router.refresh(); });
        el.querySelectorAll('[data-peca]').forEach(b => b.onclick = () => PecaForm.open({ id: b.dataset.peca }).then(r => { if (r) Router.refresh(); }));
        el.querySelectorAll('[data-sessao]').forEach(b => b.onclick = () => Router.go('sessao', { id: b.dataset.sessao }));
    }
});
