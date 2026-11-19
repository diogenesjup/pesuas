/**
 * Utilitários gerais.
 */
window.U = (function () {

    const pad = (n, w) => String(n).padStart(w || 2, '0');

    function esc(s) {
        if (s === null || s === undefined) return '';
        return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }

    function uid(prefix) {
        return (prefix || 'id') + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    }

    function toDate(v) { return v instanceof Date ? v : new Date(v); }

    function fmtDate(v) {
        if (!v) return '—';
        const d = toDate(v);
        return pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + d.getFullYear();
    }
    function fmtTime(v, withSec) {
        if (!v) return '—';
        const d = toDate(v);
        return pad(d.getHours()) + ':' + pad(d.getMinutes()) + (withSec ? ':' + pad(d.getSeconds()) : '');
    }
    function fmtDateTime(v) {
        if (!v) return '—';
        return fmtDate(v) + ', ' + fmtTime(v);
    }
    function fmtDuration(ms) {
        if (!ms || ms < 0) ms = 0;
        const s = Math.floor(ms / 1000);
        const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60;
        return (h ? pad(h) + ':' : '') + pad(m) + ':' + pad(ss);
    }
    function relDay(v) {
        const d = toDate(v); const t = new Date();
        const a = new Date(d.getFullYear(), d.getMonth(), d.getDate());
        const b = new Date(t.getFullYear(), t.getMonth(), t.getDate());
        const diff = Math.round((b - a) / 86400000);
        if (diff === 0) return 'Hoje';
        if (diff === 1) return 'Ontem';
        if (diff < 7) return ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'][d.getDay()];
        return fmtDate(d);
    }
    function isToday(v) {
        const d = toDate(v), t = new Date();
        return d.getFullYear() === t.getFullYear() && d.getMonth() === t.getMonth() && d.getDate() === t.getDate();
    }
    function startOfDay(v) { const d = toDate(v); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }

    function plural(n, one, many) { return n + ' ' + (n === 1 ? one : (many || one + 's')); }

    function normalize(s) {
        return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    }

    function debounce(fn, ms) {
        let t; return function () { const a = arguments, c = this; clearTimeout(t); t = setTimeout(() => fn.apply(c, a), ms); };
    }

    function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

    function rand(min, max) { return Math.floor(min + Math.random() * (max - min + 1)); }
    function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

    function groupBy(arr, fn) {
        return arr.reduce((acc, x) => { const k = fn(x); (acc[k] = acc[k] || []).push(x); return acc; }, {});
    }

    function h(html) {
        const t = document.createElement('template');
        t.innerHTML = html.trim();
        const el = t.content.firstElementChild;
        if (window.Icon) Icon.hydrate(el);
        return el;
    }

    /** EPC: hexadecimal, de 64 a 256 bits em blocos de 16 bits (16 a 64 caracteres, múltiplo de 4).
     *  Etiquetas de lavanderia (NXP U9) costumam usar 96 bits = 24 caracteres. */
    function isValidEpc(s) {
        const v = String(s || '').trim().toUpperCase();
        return /^[0-9A-F]{16,64}$/.test(v) && v.length % 4 === 0;
    }
    function cleanEpc(s) { return String(s || '').replace(/\s+/g, '').toUpperCase(); }

    function csv(rows) {
        return rows.map(r => r.map(v => {
            const s = v === null || v === undefined ? '' : String(v);
            return /[";\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
        }).join(';')).join('\r\n');
    }

    /**
     * Exporta arquivo. No navegador usa download via Blob.
     * No Cordova, se existir o plugin de compartilhamento (cordova-plugin-x-socialsharing)
     * ele é usado; caso contrário cai no download padrão do WebView.
     */
    function exportFile(filename, content, mime) {
        mime = mime || 'text/csv;charset=utf-8';
        const data = '﻿' + content;
        if (window.plugins && window.plugins.socialsharing) {
            const b64 = btoa(unescape(encodeURIComponent(data)));
            window.plugins.socialsharing.share(null, filename, 'data:' + mime.split(';')[0] + ';df:' + filename + ';base64,' + b64, null);
            return true;
        }
        const blob = new Blob([data], { type: mime });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
        return true;
    }

    function printPage() {
        if (window.cordova && window.cordova.plugins && window.cordova.plugins.printer) {
            window.cordova.plugins.printer.print();
            return true;
        }
        if (window.cordova) return false; // WebView sem plugin de impressão
        window.print();
        return true;
    }

    function vibrate(ms) {
        try { if (navigator.vibrate) navigator.vibrate(ms || 15); } catch (e) { /* noop */ }
    }

    function initials(name) {
        return String(name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0]).join('').toUpperCase();
    }

    return {
        esc, uid, fmtDate, fmtTime, fmtDateTime, fmtDuration, relDay, isToday, startOfDay, plural,
        normalize, debounce, sleep, rand, pick, groupBy, h, isValidEpc, cleanEpc, csv, exportFile,
        printPage, vibrate, initials, pad
    };
})();
