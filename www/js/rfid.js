/**
 * Camada do leitor RFID.
 *
 * O app conversa só com `Reader`; cada forma de integração é um "driver" com a
 * mesma interface:
 *     connect() -> Promise<{ name }>
 *     disconnect() -> Promise
 *     startInventory() / stopInventory()   (leitura contínua)
 *     test() -> Promise<string>
 * e entrega leituras chamando `emitTag({ epc, tid, rssi })`.
 *
 * Drivers disponíveis:
 *   simulated  - gera leituras fictícias (modo demonstração)
 *   hid        - leitores que "digitam" o EPC como teclado + terminador
 *   ble        - Bluetooth LE (cordova-plugin-ble-central / Web Bluetooth) — aguardando UUIDs do fabricante
 *   native     - SDK do fabricante via plugin Cordova (window.RfidR12) — etapa futura
 */
window.Reader = (function () {

    const listeners = {};
    const on = (ev, fn) => { (listeners[ev] = listeners[ev] || []).push(fn); return () => off(ev, fn); };
    const off = (ev, fn) => { listeners[ev] = (listeners[ev] || []).filter(f => f !== fn); };
    const emit = (ev, data) => (listeners[ev] || []).slice().forEach(fn => { try { fn(data); } catch (e) { console.error(e); } });

    const state = {
        mode: (Store.read('reader', {}) || {}).mode || CONFIG.RFID.DEFAULT_MODE,
        status: 'disconnected',      // disconnected | connecting | connected | error
        deviceName: null,
        inventory: false,
        last: null,                  // { epc, ts, source }
        error: null
    };

    function setStatus(status, extra) {
        Object.assign(state, { status }, extra || {});
        emit('status', Object.assign({}, state));
    }

    function emitTag(tag, source) {
        const epc = U.cleanEpc(tag.epc);
        const ev = {
            epc, tid: tag.tid ? U.cleanEpc(tag.tid) : null, rssi: tag.rssi || null, ts: Date.now(),
            valid: U.isValidEpc(epc), source: source || state.mode,
            raw: tag.raw !== undefined ? tag.raw : tag.epc,   // texto exatamente como chegou do leitor
            meta: tag.meta || null                            // diagnóstico (velocidade, terminador…)
        };
        state.last = ev;
        emit('tag', ev);
        emit('status', Object.assign({}, state));
    }

    class ReaderError extends Error { constructor(msg, code) { super(msg); this.code = code; } }

    // ---------------------------------------------------------------- Simulado
    const simulated = {
        id: 'simulated',
        label: 'Leitor simulado',
        desc: 'Gera eventos de leitura fictícios para demonstração e testes. Não há equipamento conectado.',
        timer: null,
        async connect() { await U.sleep(900); return { name: 'Simulador RFID-WC' }; },
        async disconnect() { this.stopInventory(); },
        startInventory() {
            this.stopInventory();
            const tick = () => {
                this.timer = setTimeout(() => { emitTag(this.randomTag(), 'simulated'); tick(); }, U.rand(450, 1100));
            };
            tick();
        },
        stopInventory() { clearTimeout(this.timer); this.timer = null; },
        async test() { await U.sleep(600); emitTag(this.randomTag(true), 'simulated'); return 'Leitura de teste recebida.'; },
        randomTag(onlyKnown) {
            const idx = Store.index();
            const known = Array.from(idx.byEpc.values());
            const r = Math.random();
            if (!onlyKnown && r < 0.06) return { epc: 'E28011FF' + U.pad(U.rand(0, 99999999), 8) + '0000' + U.rand(1000, 9999) };
            if (!onlyKnown && r < 0.08) return { epc: 'ZZ-' + U.rand(100, 999) }; // leitura corrompida
            // a tela de sessão pode indicar as peças "esperadas" para a demo ficar realista
            if (!known.length) return { epc: 'E280699500005' + Date.now().toString(16).toUpperCase().slice(-11) };
            const pool = (Reader.simPool || []).filter(e => idx.byEpc.has(e));
            const p = pool.length && Math.random() < 0.85 ? idx.byEpc.get(U.pick(pool)) : U.pick(known);
            return { epc: p.epc, tid: p.tid, rssi: -U.rand(38, 72) };
        }
    };

    // ---------------------------------------------------------------- HID (teclado) — leitor R12
    /**
     * O R12 (2D Wireless + UHF) sai de fábrica em "USB HID Mode": funciona como um teclado.
     * Pareado no Bluetooth do Android (ou com o receptor USB num cabo OTG), cada etiqueta
     * lida chega como uma rajada de teclas muito rápida seguida de Enter.
     *
     * O texto pode chegar por dois caminhos, e escutamos os dois:
     *   - "tecla": eventos keydown no documento (nenhum campo focado). Leitor x pessoa é
     *     separado pela velocidade (HID_MAX_GAP_MS). Teclas "Unidentified" (código 229,
     *     comum no Android) são traduzidas pelo keyCode quando possível.
     *   - "campo": o texto é digitado num campo marcado com data-hid-capture. No Android o
     *     teclado do sistema (IME) costuma esconder as teclas, então lemos o conteúdo do
     *     campo nos eventos "input". Use um <textarea>: o Enter vira quebra de linha.
     * Sem Enter, a leitura é encerrada após HID_IDLE_FLUSH_MS sem novas teclas.
     */
    const DEBUG_EVENTS = ['keydown', 'keyup', 'keypress', 'beforeinput', 'input', 'compositionstart', 'compositionupdate', 'compositionend', 'paste'];

    const hid = {
        id: 'hid',
        label: 'Leitor R12 (Bluetooth / receptor USB)',
        desc: 'O R12 funciona como teclado: cada etiqueta lida é “digitada” seguida de Enter. Pareie no Bluetooth do Android ou use o receptor USB com cabo OTG.',
        buf: '', last: 0, gaps: [], timer: null, source: null, field: null, handlers: null,

        /** Modo tolerante: aceita teclas mais lentas (Bluetooth instável, leitor configurado devagar). */
        get tolerant() { return !!Store.read('hidTolerante', false); },
        limits() {
            const C = CONFIG.RFID, t = this.tolerant;
            return { maxGap: t ? 600 : C.HID_MAX_GAP_MS, idle: t ? 800 : C.HID_IDLE_FLUSH_MS, min: C.HID_MIN_CHARS };
        },

        reset() { this.buf = ''; this.gaps = []; this.source = null; clearTimeout(this.timer); },

        armTimer(ms) {
            clearTimeout(this.timer);
            this.timer = setTimeout(() => this.flush('timeout'), ms);
        },

        flush(terminator) {
            clearTimeout(this.timer);
            const raw = this.buf.replace(/[\r\n\t]+/g, '').trim();
            const gaps = this.gaps, source = this.source;
            if (this.field) { this.field.value = ''; this.field = null; }
            this.reset();
            if (raw.length < this.limits().min) return;
            const avg = gaps.length ? gaps.reduce((a, b) => a + b, 0) / gaps.length : null;
            state.verified = true;
            state.lastRaw = { raw, ts: Date.now(), source };
            emit('raw', { raw, terminator, avgGap: avg, source, ts: Date.now() });
            emit('status', Object.assign({}, state));
            if (!state.inventory) return;
            emitTag({ epc: extractEpc(raw), raw, meta: { terminator, source, avgGap: avg === null ? null : Math.round(avg * 10) / 10, chars: raw.length } }, 'hid');
        },

        pushKey(ch) {
            const now = performance.now(), L = this.limits();
            if (this.buf && (this.source !== 'tecla' || now - this.last > L.maxGap)) this.reset();
            if (this.buf) this.gaps.push(now - this.last);
            this.buf += ch;
            this.last = now;
            this.source = 'tecla';
            this.armTimer(L.idle);
        },

        onKeyDown(e) {
            if (e.ctrlKey || e.altKey || e.metaKey) return;
            const t = e.target;
            const isField = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
            const capture = isField && t.dataset && t.dataset.hidCapture;
            const enter = e.key === 'Enter' || e.key === 'Tab' || e.keyCode === 13 || e.keyCode === 9;

            if (capture) {
                // o texto entra no campo e é lido no evento "input"; aqui só tratamos o Enter
                if (enter) {
                    e.preventDefault();
                    if (t.value.trim()) { this.buf = t.value; this.field = t; this.source = 'campo'; }
                    if (this.buf) this.flush(e.key === 'Tab' || e.keyCode === 9 ? 'Tab' : 'Enter');
                }
                return;
            }
            if (isField) return;                       // a pessoa está digitando em outro campo

            if (enter) {
                if (this.buf) { e.preventDefault(); this.flush(e.key === 'Tab' || e.keyCode === 9 ? 'Tab' : 'Enter'); }
                return;
            }
            const ch = keyChar(e);
            if (ch) this.pushKey(ch);
        },

        onInput(e) {
            const t = e.target;
            if (!t || !t.dataset || !t.dataset.hidCapture) return;
            const v = t.value;
            const nl = v.search(/[\r\n]/);
            this.field = t;
            this.source = 'campo';
            if (nl >= 0) {                               // textarea: o Enter do leitor virou quebra de linha
                this.buf = v.slice(0, nl);
                const rest = v.slice(nl + 1).replace(/^[\r\n]+/, '');
                this.flush('Enter');
                if (rest) { t.value = rest; this.buf = rest; this.field = t; this.source = 'campo'; this.armTimer(Math.max(300, this.limits().idle)); }
                return;
            }
            const now = performance.now();
            if (this.buf) this.gaps.push(now - this.last);
            this.last = now;
            this.buf = v;
            this.armTimer(Math.max(300, this.limits().idle));
        },

        async connect() {
            await U.sleep(200);
            const debug = e => emit('hid-debug', {
                type: e.type, key: e.key, code: e.code, keyCode: e.keyCode, data: e.data,
                inputType: e.inputType, target: describe(e.target), t: performance.now()
            });
            this.handlers = {
                keydown: e => { debug(e); this.onKeyDown(e); },
                input: e => { debug(e); this.onInput(e); }
            };
            DEBUG_EVENTS.forEach(type => {
                const fn = this.handlers[type] || debug;
                this.handlers[type] = fn;
                document.addEventListener(type, fn, true);
            });
            return { name: 'R12 · modo teclado' };
        },
        async disconnect() {
            if (this.handlers) Object.keys(this.handlers).forEach(type => document.removeEventListener(type, this.handlers[type], true));
            this.handlers = null; this.reset();
        },
        startInventory() { }, stopInventory() { },
        async test() { return 'Aperte o gatilho do R12 apontando para uma etiqueta: a leitura deve aparecer na tela.'; }
    };

    /** Caractere de um keydown. No Android a tecla pode vir como "Unidentified": usamos o keyCode. */
    function keyChar(e) {
        if (e.key && e.key.length === 1) return e.key;
        const k = e.keyCode || e.which;
        if (k >= 48 && k <= 57) return String.fromCharCode(k);          // 0-9
        if (k >= 65 && k <= 90) return String.fromCharCode(k);          // A-Z
        if (k >= 96 && k <= 105) return String(k - 96);                 // teclado numérico
        return null;
    }

    function describe(el) {
        if (!el || el === document || el === window) return 'documento';
        if (el === document.body) return 'página';
        const tag = (el.tagName || '').toLowerCase();
        return tag + (el.id ? '#' + el.id : '') + (el.dataset && el.dataset.hidCapture ? ' (captura)' : '');
    }

    /** Do texto recebido, pega a maior sequência hexadecimal (o EPC). Se não houver, devolve o texto limpo. */
    function extractEpc(raw) {
        const runs = String(raw).toUpperCase().match(/[0-9A-F]{16,}/g);
        if (runs) return runs.sort((a, b) => b.length - a.length)[0];
        return String(raw).replace(/\s+/g, '').toUpperCase();
    }

    // ---------------------------------------------------------------- BLE
    const ble = {
        id: 'ble',
        label: 'Bluetooth BLE/GATT',
        desc: 'Bluetooth Low Energy. Requer documentação do leitor (UUIDs de serviço e protocolo), ainda não confirmada.',
        async connect() {
            await U.sleep(1400);
            const hasPlugin = !!window.ble || !!(navigator.bluetooth);
            if (!CONFIG.RFID.BLE_SERVICE_UUID)
                throw new ReaderError('Leitor não conectado/pareado. Os UUIDs de serviço BLE do leitor ainda não foram configurados.', 'not_paired');
            if (!hasPlugin)
                throw new ReaderError('Bluetooth indisponível neste dispositivo.', 'no_ble');
            // TODO: scan -> connect -> startNotification(SERVICE, NOTIFY_CHAR) -> parse -> emitTag
            throw new ReaderError('Leitor não conectado/pareado.', 'not_paired');
        },
        async disconnect() { }, startInventory() { }, stopInventory() { },
        async test() { throw new ReaderError('Leitor não conectado/pareado.', 'not_paired'); }
    };

    // ---------------------------------------------------------------- SDK nativo
    const native = {
        id: 'native',
        label: 'Integração nativa / SDK',
        desc: 'Integração via SDK do fabricante em plugin nativo (etapa futura, se necessária).',
        async connect() {
            await U.sleep(1100);
            const sdk = window.RfidR12;
            if (!sdk) throw new ReaderError('Leitor não conectado/pareado. O plugin nativo do fabricante ainda não está instalado.', 'no_sdk');
            // Contrato esperado do plugin:
            //   RfidR12.connect(ok, fail) / disconnect / startInventory(onTag, fail) / stopInventory
            return new Promise((ok, fail) => sdk.connect(info => ok({ name: info && info.name || 'Leitor R12' }), e => fail(new ReaderError(String(e), 'sdk_error'))));
        },
        async disconnect() { if (window.RfidR12) window.RfidR12.disconnect(); },
        startInventory() { if (window.RfidR12) window.RfidR12.startInventory(t => emitTag(t, 'native')); },
        stopInventory() { if (window.RfidR12) window.RfidR12.stopInventory(); },
        async test() { throw new ReaderError('Leitor não conectado/pareado.', 'not_paired'); }
    };

    const drivers = { simulated, hid, ble, native };
    const driver = () => drivers[state.mode];

    const Reader = {
        ReaderError,
        on, off,
        drivers: [hid, simulated, ble, native],
        get state() { return Object.assign({}, state); },
        get connected() { return state.status === 'connected'; },
        get mode() { return state.mode; },

        async setMode(mode) {
            if (mode === state.mode) return;
            if (state.status === 'connected') await Reader.disconnect();
            state.mode = mode;
            Store.write('reader', { mode });
            setStatus('disconnected', { deviceName: null, error: null });
        },

        async connect() {
            if (state.status === 'connected' || state.status === 'connecting') return;
            setStatus('connecting', { error: null });
            try {
                const info = await driver().connect();
                setStatus('connected', { deviceName: info.name });
                if (state.inventory) driver().startInventory();
            } catch (e) {
                setStatus('disconnected', { error: e.message, deviceName: null });
                throw e;
            }
        },

        async disconnect() {
            try { driver().stopInventory(); await driver().disconnect(); } catch (e) { /* noop */ }
            state.inventory = false;
            setStatus('disconnected', { deviceName: null });
        },

        async reconnect() { await Reader.disconnect(); await U.sleep(250); return Reader.connect(); },

        async test() {
            if (!Reader.connected) throw new ReaderError('Leitor não conectado/pareado.', 'not_connected');
            return driver().test();
        },

        startInventory() {
            if (!Reader.connected) throw new ReaderError('Leitor não conectado/pareado.', 'not_connected');
            state.inventory = true;
            driver().startInventory();
            emit('status', Object.assign({}, state));
        },
        stopInventory() {
            state.inventory = false;
            try { driver().stopInventory(); } catch (e) { /* noop */ }
            emit('status', Object.assign({}, state));
        },

        /** Injeta uma leitura manualmente (painel do simulador, campo de captura HID). */
        inject(tag, source) { emitTag(Object.assign({}, tag, tag.raw === undefined ? { epc: extractEpc(tag.epc), raw: tag.epc } : {}), source || 'manual'); },

        extractEpc,

        /** Modo tolerante do R12: aceita teclas mais espaçadas (útil se as leituras chegam cortadas). */
        get hidTolerant() { return hid.tolerant; },
        setHidTolerant(v) { Store.write('hidTolerante', !!v); hid.reset(); },
        hidLimits() { return hid.limits(); },

        randomTag: o => simulated.randomTag(o),

        /** EPCs priorizados pelo simulador (definido pela sessão em andamento). */
        simPool: null
    };

    return Reader;
})();


/**
 * Campo de captura do R12 (modo teclado), conforme a forma escolhida na tela Leitor:
 *   campo   - campo que não abre o teclado virtual (padrão)
 *   teclado - campo comum: abre o teclado e mostra o texto que chega
 *   global  - sem campo: escuta as teclas direto na tela
 *
 *   el.innerHTML = Capture.html('saCap');
 *   const cap = Capture.init(el, 'saCap', ctx);   // cap.refocus() depois de fechar um modal
 */
window.Capture = {
    MODES: [
        { id: 'campo', label: 'Campo sem teclado', desc: 'Padrão. Um campo recebe o texto do R12 sem abrir o teclado do celular.', icon: 'keyboard' },
        { id: 'teclado', label: 'Campo com teclado', desc: 'Abre o teclado do celular e mostra o texto chegando. Use se o padrão falhar.', icon: 'edit' },
        { id: 'global', label: 'Sem campo', desc: 'Escuta as teclas direto na tela, sem campo focado.', icon: 'scan' }
    ],
    get mode() { return Store.read('hidCaptura', CONFIG.RFID.DEFAULT_CAPTURE); },
    set(mode) { Store.write('hidCaptura', mode); },

    html(id) {
        if (Reader.mode !== 'hid') return '';
        const m = this.mode;
        if (m === 'global') return `<div class="capture-hint">${Icon('scan')}<span>Escutando o leitor nesta tela. Aperte o gatilho.</span></div>`;
        return `<div class="capture" id="${id}Wrap">
            <span class="input-ico" style="position:absolute;left:14px;top:15px;color:var(--muted)">${Icon('keyboard')}</span>
            <textarea class="input input-mono capture-area" rows="1" id="${id}" data-hid-capture="1"
                inputmode="${m === 'teclado' ? 'text' : 'none'}" autocomplete="off" autocorrect="off" autocapitalize="characters" spellcheck="false"
                placeholder="${m === 'teclado' ? 'O texto do R12 aparece aqui' : 'Toque aqui se as leituras não aparecerem'}"></textarea>
        </div>`;
    },

    init(root, id, ctx) {
        const field = root.querySelector('#' + id);
        const refocus = () => {
            if (Reader.mode !== 'hid' || (ctx && !ctx.alive)) return;
            if (field) field.focus({ preventScroll: true });
            else if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
        };
        if (field) {
            const wrap = root.querySelector('#' + id + 'Wrap');
            field.addEventListener('focus', () => wrap && wrap.classList.add('listening'));
            field.addEventListener('blur', () => wrap && wrap.classList.remove('listening'));
        }
        setTimeout(refocus, 350);
        return { field, refocus };
    }
};
