/**
 * Roteador SPA com pilha de navegação e transições estilo app nativo.
 *
 *   Screens.register('nome', { tab: 'inicio', render(page, params, ctx) {...} })
 *   Router.go('nome', params)            -> empilha (slide da direita)
 *   Router.go('nome', params, {replace}) -> substitui o topo
 *   Router.tab('pecas')                  -> troca de aba (fade), zera a pilha
 *   Router.back()                        -> volta (slide para a direita)
 */
window.Screens = (function () {
    const reg = {};
    return {
        register(name, def) { reg[name] = def; },
        get(name) { return reg[name]; }
    };
})();

window.Router = (function () {
    const TABS = ['inicio', 'leitura', 'pecas', 'clientes', 'mais'];
    let stack = [];          // [{ name, params, scroll }]
    let current = null;      // { page, ctx, name }
    let busy = false;

    const viewport = () => document.getElementById('viewport');

    function setTab(tab) {
        document.querySelectorAll('#tabbar [data-tab]').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
    }

    async function show(entry, anim) {
        const def = Screens.get(entry.name);
        if (!def) { console.error('Tela inexistente', entry.name); return; }

        const page = document.createElement('section');
        page.className = 'page';
        page.dataset.screen = entry.name;
        const inner = document.createElement('div');
        inner.className = 'page-inner';
        page.appendChild(inner);

        const cleanups = [];
        const ctx = {
            onDestroy: fn => cleanups.push(fn),
            get alive() { return current && current.page === page; },
            refresh: () => Router.refresh()
        };

        const old = current;
        current = { page, ctx, name: entry.name, cleanups };
        // a aba ativa é sempre a raiz da pilha atual
        setTab(stack[0] && TABS.includes(stack[0].name) ? stack[0].name : def.tab);

        viewport().appendChild(page);

        // A parte síncrona do render desenha o esqueleto na hora; os dados chegam depois.
        const rendering = (async () => {
            try {
                await def.render(inner, entry.params || {}, ctx);
            } catch (e) {
                console.error(e);
                inner.innerHTML = UI.empty('alert-circle', 'Não foi possível carregar', UI.errorMessage(e),
                    '<button class="btn btn-ghost" onclick="Router.refresh()">Tentar novamente</button>');
            }
            Icon.hydrate(inner);
            if (entry.scroll) page.scrollTop = entry.scroll;
        })();

        if (!old) return rendering;
        old.cleanups.forEach(fn => { try { fn(); } catch (e) { } });
        const oldPage = old.page;

        if (!anim || anim === 'none') {
            // refresh: troca só quando o conteúdo novo estiver pronto (sem piscar)
            page.classList.add('is-staging');
            await rendering;
            page.classList.remove('is-staging');
            oldPage.remove();
            return;
        }
        page.classList.add('enter-' + anim);
        oldPage.classList.add('exit-' + anim);
        setTimeout(() => { oldPage.remove(); page.classList.remove('enter-' + anim); }, 380);
    }

    function snapshotScroll() {
        if (current && stack.length) stack[stack.length - 1].scroll = current.page.scrollTop;
    }

    async function run(fn) {
        if (busy) return;
        busy = true;
        try { await fn(); } finally { busy = false; }
    }

    const Router = {
        TABS,
        get current() { return stack[stack.length - 1]; },
        get canGoBack() { return stack.length > 1; },

        go(name, params, opts) {
            opts = opts || {};
            return run(async () => {
                snapshotScroll();
                if (TABS.includes(name) && !opts.push) {
                    stack = [{ name, params }];
                    return show(stack[0], 'fade');
                }
                if (opts.replace) stack.pop();
                stack.push({ name, params });
                await show(stack[stack.length - 1], opts.anim || 'push');
            });
        },

        tab(name) {
            if (stack.length === 1 && stack[0].name === name) {
                // toque na aba ativa: rola para o topo
                current && current.page.scrollTo({ top: 0, behavior: 'smooth' });
                return;
            }
            return Router.go(name);
        },

        back() {
            return run(async () => {
                if (stack.length > 1) {
                    stack.pop();
                    await show(stack[stack.length - 1], 'pop');
                } else if (stack[0] && stack[0].name !== 'inicio') {
                    stack = [{ name: 'inicio' }];
                    await show(stack[0], 'fade');
                } else return false;
            });
        },

        refresh() {
            return run(async () => {
                snapshotScroll();
                await show(stack[stack.length - 1], 'none');
            });
        },

        reset(name) { stack = []; viewport().innerHTML = ''; current = null; return Router.go(name || 'inicio'); },

        /** Link "← Voltar" usado no topo das telas internas. */
        backLink(label) {
            const prev = stack[stack.length - 2];
            const def = prev && Screens.get(prev.name);
            const text = label || (def && def.title) || 'Voltar';
            return `<button class="back-link" onclick="Router.back()">${Icon('arrow-left')}<span>${U.esc(text)}</span></button>`;
        }
    };

    return Router;
})();
