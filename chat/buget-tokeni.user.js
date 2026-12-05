// ==UserScript==
// @name         Buget tokeni pentru claude.ai
// @namespace    https://github.com/polyankinorbert/buget-tokeni
// @version      0.1.0
// @description  Bandă în colțul paginii claude.ai: cât mai ai din limitele de utilizare și când se resetează.
// @match        https://claude.ai/*
// @grant        none
// @run-at       document-idle
// @downloadURL  https://raw.githubusercontent.com/polyankinorbert/buget-tokeni/main/chat/buget-tokeni.user.js
// @updateURL    https://raw.githubusercontent.com/polyankinorbert/buget-tokeni/main/chat/buget-tokeni.user.js
// ==/UserScript==

(function () {
  'use strict';

  const REFRESH_MS = 60 * 1000;
  const NAMES = {
    five_hour: 'Limită 5h',
    seven_day: 'Limită 7 zile',
    seven_day_opus: '7 zile Opus',
    seven_day_sonnet: '7 zile Sonnet',
  };

  const box = document.createElement('div');
  box.id = 'buget-tokeni';
  box.style.cssText = [
    'position:fixed', 'right:16px', 'bottom:16px', 'z-index:2147483647',
    'font:12px/1.45 system-ui,sans-serif', 'padding:8px 12px', 'border-radius:10px',
    'background:rgba(30,30,30,.92)', 'color:#eee', 'box-shadow:0 2px 10px rgba(0,0,0,.3)',
    'cursor:pointer', 'max-width:340px', 'user-select:none',
  ].join(';');
  box.title = 'Click: restrânge / extinde';
  let collapsed = false;
  try { collapsed = localStorage.getItem('buget-tokeni-collapsed') === '1'; } catch (e) {}
  box.addEventListener('click', () => {
    collapsed = !collapsed;
    try { localStorage.setItem('buget-tokeni-collapsed', collapsed ? '1' : '0'); } catch (e) {}
    render();
  });

  let last = null;
  let error = null;

  function color(used) {
    if (used >= 90) return '#ff6b6b';
    if (used >= 50) return '#ffd166';
    return '#6ee7a8';
  }

  function advice(worst) {
    if (worst >= 90) return 'Oprește-te sau doar sarcini foarte mici';
    if (worst >= 75) return 'Cereri scurte și precise';
    if (worst >= 50) return 'Ritm moderat';
    return 'Spațiu din belșug';
  }

  function until(iso) {
    const t = Date.parse(iso);
    if (!iso || Number.isNaN(t)) return '';
    const mins = Math.max(0, Math.round((t - Date.now()) / 60000));
    const d = Math.floor(mins / 1440), h = Math.floor((mins % 1440) / 60), m = mins % 60;
    const rel = d > 0 ? d + 'z ' + h + 'h' : h > 0 ? h + 'h ' + m + 'm' : m + 'm';
    let clock;
    try {
      clock = new Date(t).toLocaleString('ro-RO', {
        timeZone: 'Europe/Bucharest', weekday: d > 0 ? 'short' : undefined,
        hour: '2-digit', minute: '2-digit',
      });
    } catch (e) { clock = new Date(t).toLocaleTimeString(); }
    return 'resetare ' + clock + ' (în ' + rel + ')';
  }

  function esc(s) {
    return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  }

  function render() {
    if (!document.body) return;
    if (!box.isConnected) document.body.appendChild(box);
    if (error && !last) {
      box.innerHTML = '<b>Buget:</b> <span style="color:#ffd166">' + esc(error) + '</span>';
      return;
    }
    if (!last) { box.textContent = 'Buget: se încarcă…'; return; }
    const worst = Math.max(0, ...last.map(l => l.used));
    if (collapsed) {
      box.innerHTML = '<span style="color:' + color(worst) + '">●</span> ' +
        last.map(l => esc(NAMES[l.kind] || l.kind) + ' ' + Math.round(100 - l.used) + '%').join(' · ');
      return;
    }
    box.innerHTML = last.map(l =>
      '<div><b>' + esc(NAMES[l.kind] || l.kind) + ':</b> ' +
      '<span style="color:' + color(l.used) + '">' + Math.max(0, Math.round((100 - l.used) * 10) / 10) + '% rămas</span>' +
      ' <span style="opacity:.7">(' + Math.round(l.used * 10) / 10 + '% folosit) · ' + esc(until(l.resetsAt)) + '</span></div>'
    ).join('') +
      '<div style="color:' + color(worst) + '">● ' + esc(advice(worst)) + '</div>' +
      (error ? '<div style="opacity:.6">ultima actualizare a eșuat: ' + esc(error) + '</div>' : '');
  }

  function cookie(name) {
    const m = document.cookie.match(new RegExp('(?:^|; )' + name + '=([^;]*)'));
    return m ? decodeURIComponent(m[1]) : null;
  }

  async function orgId() {
    const fromCookie = cookie('lastActiveOrg');
    if (fromCookie) return fromCookie;
    const r = await fetch('/api/organizations', { credentials: 'include' });
    if (!r.ok) throw new Error('nu găsesc organizația (' + r.status + ')');
    const orgs = await r.json();
    if (!Array.isArray(orgs) || !orgs[0] || !orgs[0].uuid) throw new Error('nu găsesc organizația');
    return orgs[0].uuid;
  }

  async function refresh() {
    try {
      const org = await orgId();
      const r = await fetch('/api/organizations/' + encodeURIComponent(org) + '/usage', { credentials: 'include' });
      if (!r.ok) throw new Error('datele nu sunt disponibile (' + r.status + ')');
      const data = await r.json();
      const limits = [];
      for (const [kind, v] of Object.entries(data || {})) {
        if (v && typeof v === 'object' && typeof v.utilization === 'number') {
          limits.push({ kind, used: v.utilization, resetsAt: v.resets_at });
        }
      }
      if (limits.length === 0) throw new Error('nicio limită raportată');
      last = limits;
      error = null;
    } catch (e) {
      error = e && e.message ? e.message : 'eroare';
    }
    render();
  }

  refresh();
  setInterval(refresh, REFRESH_MS);
  setInterval(render, 30 * 1000);
})();
