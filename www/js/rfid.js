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
     * Diferenciamos leitor x pessoa pela velocidade: teclas com menos de HID_MAX_GAP_MS
     * entre si são uma leitura. Sem Enter, a leitura é encerrada após HID_IDLE_FLUSH_MS.
     */
    const hid = {
        id: 'hid',
        label: 'Leitor R12 (Bluetooth / receptor USB)',
        desc: 'O R12 funciona como teclado: cada etiqueta lida é “digitada” seguida de Enter. Pareie no Bluetooth do Android ou use o receptor USB com cabo OTG.',
        buf: '', first: 0, last: 0, gaps: [], timer: null, handler: null,

        reset() { this.buf = ''; this.gaps = []; clearTimeout(this.timer); },

        flush(terminator) {
            clearTimeout(this.timer);
            const raw = this.buf;
            const gaps = this.gaps;
            this.reset();
            if (raw.length < CONFIG.RFID.HID_MIN_CHARS) return;
            const avg = gaps.length ? gaps.reduce((a, b) => a + b, 0) / gaps.length : 0;
            state.verified = true;
            emit('raw', { raw, terminator, avgGap: avg, ts: Date.now() });
            if (!state.inventory) return;
            emitTag({ epc: extractEpc(raw), raw, meta: { terminator, avgGap: Math.round(avg * 10) / 10, chars: raw.length } }, 'hid');
        },

        async connect() {
            await U.sleep(300);
            const C = CONFIG.RFID;
            this.handler = e => {
                if (e.ctrlKey || e.altKey || e.metaKey) return;
                const t = e.target;
                const capture = t && t.dataset && t.dataset.hidCapture;
                // Em campos comuns a pessoa está digitando: não interferimos
                if (!capture && t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;

                const now = performance.now();
                if (e.key === C.HID_TERMINATOR || e.key === 'Tab') {
                    if (this.buf) { e.preventDefault(); this.flush(e.key); }
                    return;
                }
                if (e.key.length !== 1) return;
                if (capture) e.preventDefault();          // o campo de captura não acumula texto
                if (this.buf && now - this.last > C.HID_MAX_GAP_MS) this.reset();
                if (this.buf) this.gaps.push(now - this.last);
                this.buf += e.key;
                this.last = now;
                clearTimeout(this.timer);
                this.timer = setTimeout(() => this.flush('timeout'), C.HID_IDLE_FLUSH_MS);
            };
            document.addEventListener('keydown', this.handler, true);
            return { name: 'R12 · modo teclado' };
        },
        async disconnect() {
            if (this.handler) document.removeEventListener('keydown', this.handler, true);
            this.handler = null; this.reset();
        },
        startInventory() { }, stopInventory() { },
        async test() { return 'Aperte o gatilho do R12 apontando para uma etiqueta: a leitura deve aparecer na tela.'; }
    };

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

        randomTag: o => simulated.randomTag(o),

        /** EPCs priorizados pelo simulador (definido pela sessão em andamento). */
        simPool: null
    };

    return Reader;
})();
