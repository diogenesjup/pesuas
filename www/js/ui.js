/**
 * Componentes de interface: toasts, modais, bottom sheets e loaders.
 * Nada de alert()/confirm() nativos.
 */
window.UI = (function () {

    const overlays = () => document.getElementById('overlays');
    const stack = [];   // overlays abertos (para o botão voltar do Android)

    const TONES = {
        success: 'check-circle', error: 'x-circle', danger: 'alert-triangle',
        warning: 'alert-triangle', info: 'info'
    };

    // ------------------------------------------------------------ Toast
    function toast(message, type, opts) {
        type = type || 'info';
        opts = opts || {};
        const host = document.getElementById('toasts');
        const el = U.h(`
            <div class="toast toast-${type}" role="status">
                <span class="toast-ico">${Icon(TONES[type] || 'info')}</span>
                <div class="toast-body">
                    ${opts.title ? `<strong>${U.esc(opts.title)}</strong>` : ''}
                    <span>${U.esc(message)}</span>
                </div>
                <button class="toast-x" aria-label="Fechar">${Icon('x')}</button>
            </div>`);
        host.appendChild(el);
        requestAnimationFrame(() => el.classList.add('in'));
        let gone = false;
        const close = () => {
            if (gone) return; gone = true;
            el.classList.remove('in'); el.classList.add('out');
            setTimeout(() => el.remove(), 320);
        };
        el.querySelector('.toast-x').onclick = close;
        // arrastar para cima para dispensar
        let y0 = null;
        el.addEventListener('touchstart', e => { y0 = e.touches[0].clientY; }, { passive: true });
        el.addEventListener('touchmove', e => { if (y0 !== null && e.touches[0].clientY - y0 < -20) close(); }, { passive: true });
        setTimeout(close, opts.duration || (type === 'error' ? 4800 : 3200));
        while (host.children.length > 3) host.firstElementChild.remove();
        if (type === 'error' || type === 'warning') U.vibrate(30);
        return close;
    }

    // ------------------------------------------------------------ Base overlay
    function mountOverlay(el, onBack) {
        overlays().appendChild(el);
        const entry = { el, onBack };
        stack.push(entry);
        document.body.classList.add('has-overlay');
        requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('open')));
        return () => {
            const i = stack.indexOf(entry);
            if (i >= 0) stack.splice(i, 1);
            el.classList.remove('open'); el.classList.add('closing');
            setTimeout(() => {
                el.remove();
                if (!stack.length) document.body.classList.remove('has-overlay');
            }, 340);
        };
    }

    /** Fecha o overlay do topo (usado pelo botão voltar). Retorna true se fechou algo. */
    function closeTop() {
        const top = stack[stack.length - 1];
        if (!top) return false;
        top.onBack && top.onBack();
        return true;
    }

    // ------------------------------------------------------------ Modal (diálogo)
    function modal(o) {
        return new Promise(resolve => {
            const tone = o.tone || 'info';
            const actions = o.actions || [{ label: 'Ok', value: true, variant: 'primary' }];
            const el = U.h(`
                <div class="ov ov-modal">
                    <div class="ov-backdrop"></div>
                    <div class="modal" role="dialog" aria-modal="true">
                        ${o.icon !== false ? `<div class="modal-ico tone-${tone}">${Icon(o.icon || TONES[tone] || 'info')}</div>` : ''}
                        ${o.title ? `<h3 class="modal-title">${U.esc(o.title)}</h3>` : ''}
                        ${o.message ? `<div class="modal-msg">${o.message}</div>` : ''}
                        <div class="modal-content"></div>
                        <div class="modal-actions ${actions.length > 2 ? 'stacked' : ''}">
                            ${actions.map((a, i) => `<button class="btn btn-${a.variant || 'ghost'} ${a.icon ? 'has-ico' : ''}" data-i="${i}">${a.icon ? Icon(a.icon) : ''}<span>${U.esc(a.label)}</span></button>`).join('')}
                        </div>
                    </div>
                </div>`);
            if (o.content) {
                const c = el.querySelector('.modal-content');
                typeof o.content === 'string' ? c.innerHTML = o.content : c.appendChild(o.content);
            }
            let done = false;
            const finish = v => { if (done) return; done = true; close(); resolve(v); };
            const dismiss = () => { if (o.dismissible !== false) finish(o.dismissValue === undefined ? null : o.dismissValue); };
            const close = mountOverlay(el, dismiss);
            el.querySelector('.ov-backdrop').onclick = dismiss;
            el.querySelectorAll('.modal-actions .btn').forEach(b => {
                b.onclick = () => finish(actions[+b.dataset.i].value);
            });
            if (o.onMount) o.onMount(el, finish);
        });
    }

    function confirm(o) {
        return modal({
            tone: o.tone || 'warning', icon: o.icon, title: o.title, message: o.message, content: o.content,
            actions: [
                { label: o.cancel || 'Cancelar', value: false, variant: 'ghost' },
                { label: o.confirm || 'Confirmar', value: true, variant: o.tone === 'danger' ? 'danger' : 'primary' }
            ],
            dismissValue: false
        });
    }

    function alert(o) {
        return modal({ tone: o.tone || 'info', icon: o.icon, title: o.title, message: o.message, actions: [{ label: o.ok || 'Entendi', value: true, variant: 'primary' }] });
    }

    // ------------------------------------------------------------ Bottom sheet
    function sheet(o) {
        const el = U.h(`
            <div class="ov ov-sheet">
                <div class="ov-backdrop"></div>
                <div class="sheet ${o.full ? 'sheet-full' : ''}" role="dialog" aria-modal="true">
                    <div class="sheet-grip"><span></span></div>
                    <div class="sheet-head">
                        <div>
                            ${o.title ? `<h3>${U.esc(o.title)}</h3>` : ''}
                            ${o.subtitle ? `<p>${U.esc(o.subtitle)}</p>` : ''}
                        </div>
                        <button class="icon-btn sheet-x" aria-label="Fechar">${Icon('x')}</button>
                    </div>
                    <div class="sheet-body"></div>
                    <div class="sheet-foot"></div>
                </div>
            </div>`);
        const body = el.querySelector('.sheet-body');
        if (typeof o.content === 'string') body.innerHTML = o.content; else if (o.content) body.appendChild(o.content);
        Icon.hydrate(body);
        const foot = el.querySelector('.sheet-foot');
        if (o.footer) { typeof o.footer === 'string' ? foot.innerHTML = o.footer : foot.appendChild(o.footer); Icon.hydrate(foot); }
        else foot.remove();

        let resolveClosed;
        const closed = new Promise(r => { resolveClosed = r; });
        let result;
        let isClosed = false;
        const api = {
            el, body,
            close(v) {
                if (isClosed) return; isClosed = true;
                result = v; doClose(); resolveClosed(result);
            },
            closed
        };
        const tryClose = async () => {
            if (o.beforeClose && !(await o.beforeClose())) return;
            api.close();
        };
        const doClose = mountOverlay(el, tryClose);
        el.querySelector('.ov-backdrop').onclick = tryClose;
        el.querySelector('.sheet-x').onclick = tryClose;

        // arrastar para baixo para fechar
        const sh = el.querySelector('.sheet');
        const grip = el.querySelector('.sheet-grip');
        const head = el.querySelector('.sheet-head');
        let y0 = null, dy = 0;
        const start = e => { y0 = e.touches[0].clientY; dy = 0; sh.style.transition = 'none'; };
        const move = e => {
            if (y0 === null) return;
            dy = Math.max(0, e.touches[0].clientY - y0);
            sh.style.transform = `translateY(${dy}px)`;
        };
        const end = () => {
            if (y0 === null) return;
            sh.style.transition = ''; sh.style.transform = '';
            if (dy > 110) tryClose();
            y0 = null;
        };
        [grip, head].forEach(h => {
            h.addEventListener('touchstart', start, { passive: true });
            h.addEventListener('touchmove', move, { passive: true });
            h.addEventListener('touchend', end);
        });

        if (o.onMount) o.onMount(api);
        return api;
    }

    // ------------------------------------------------------------ Loading
    function loading(text) {
        const el = U.h(`
            <div class="ov ov-loading">
                <div class="ov-backdrop"></div>
                <div class="loading-box"><div class="spinner"></div><span>${U.esc(text || 'Carregando…')}</span></div>
            </div>`);
        const close = mountOverlay(el, () => { });
        return { close };
    }

    /** Coloca um botão em estado de carregando enquanto a promise roda. */
    async function busy(btn, fn) {
        if (!btn || btn.classList.contains('is-busy')) return;
        btn.classList.add('is-busy'); btn.disabled = true;
        try { return await fn(); }
        finally { btn.classList.remove('is-busy'); btn.disabled = false; }
    }

    function skeleton(lines) {
        let s = '<div class="skeleton-wrap">';
        for (let i = 0; i < (lines || 4); i++) s += '<div class="skeleton-card"><div class="sk sk-t"></div><div class="sk sk-s"></div></div>';
        return s + '</div>';
    }

    function empty(icon, title, text, actionHtml) {
        return `<div class="empty">
            <div class="empty-ico">${Icon(icon)}</div>
            <h4>${U.esc(title)}</h4>
            ${text ? `<p>${U.esc(text)}</p>` : ''}
            ${actionHtml || ''}
        </div>`;
    }

    function badgeEtapa(id) {
        const e = DOMAIN.etapa(id);
        return `<span class="badge badge-etapa" style="--c:${e.color}">${U.esc(e.label)}</span>`;
    }
    function badgeSessao(status) {
        const s = DOMAIN.STATUS_SESSAO[status] || DOMAIN.STATUS_SESSAO.concluida;
        return `<span class="badge badge-${s.cls}">${U.esc(s.label)}</span>`;
    }

    function errorMessage(e) { return (e && e.message) || 'Ocorreu um erro inesperado.'; }

    /** Abre um modal com a escolha entre opções (substitui action sheets nativos). */
    function choose(o) {
        return new Promise(resolve => {
            const content = U.h(`<div class="choice-list">${o.options.map((op, i) => `
                <button class="choice" data-i="${i}">
                    ${op.icon ? `<span class="choice-ico ${op.tone ? 'tone-' + op.tone : ''}">${Icon(op.icon)}</span>` : ''}
                    <span class="choice-txt"><strong>${U.esc(op.label)}</strong>${op.desc ? `<small>${U.esc(op.desc)}</small>` : ''}</span>
                    ${Icon('chevron-right', 'choice-chev')}
                </button>`).join('')}</div>`);
            const sh = sheet({ title: o.title, subtitle: o.subtitle, content });
            content.querySelectorAll('.choice').forEach(b => b.onclick = () => sh.close(o.options[+b.dataset.i].value));
            sh.closed.then(v => resolve(v === undefined ? null : v));
        });
    }

    return {
        toast, modal, confirm, alert, sheet, loading, busy, skeleton, empty, choose,
        badgeEtapa, badgeSessao, errorMessage, closeTop,
        get hasOverlay() { return stack.length > 0; }
    };
})();
