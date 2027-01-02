// Share buttons: make pictures of a view and open the phone's share menu with them and the link. Where pictures can't be
// shared, they are saved and the link copied. Every picture names the league and the view, holds at most 10 rows, says
// "Simulated" when the results are made up, and ends with the Maravvi Technologies Limited logo.
// The same file in Maravvi Score and Maravvi Fantasy; each app sets window.shareConfig:
//   { brand, line?(), simulated?(), image?(src), site, font?, head, foot, background, color, targets: [{ sel, title?(el), link?(el), rows? }], toast?(msg) }
// Elements that match a target get a button. For pictures of things that are not on the page in that form:
//   window.shareButton(label, attributes) gives the button, window.sharePictures(button, { title, link, items: [{ html, sub?, rows?, first? }] }) shares.
(() => {
  const cfg = () => window.shareConfig || {};
  let lib = null;
  const loadLib = () => (lib ||= new Promise((ok, no) => {
    const s = document.createElement('script'); s.src = '/vendor/html-to-image.js';
    s.onload = () => ok(window.htmlToImage); s.onerror = () => { lib = null; no(new Error('Could not load')); };
    document.head.append(s);
  }));
  const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ICON = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/></svg>';
  const css = document.createElement('style');
  css.textContent = `
.share-row { display: flex; justify-content: flex-end; margin: 0 0 6px; }
.share-btn { display: inline-flex; align-items: center; gap: 6px; min-height: 36px; padding: 0 12px; border-radius: 99px; border: 1px solid var(--share-line, #8885); background: var(--share-bg, transparent); color: inherit; font: 600 .85rem/1 system-ui, sans-serif; cursor: pointer; }
.share-btn:hover { background: #8881; } .share-btn:focus-visible { outline: 3px solid var(--load-color, #f5a623); outline-offset: 2px; }
.share-row { flex-wrap: wrap; gap: 8px; }
.share-row.in { float: right; margin: -6px -6px 6px 10px; }
.shot-frame { position: fixed; left: -12000px; top: 0; box-sizing: border-box; font-family: system-ui, sans-serif; }
.shot-h { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 14px 18px; color: #fff; }
.shot-h span { display: block; font-size: .84rem; line-height: 1.3; opacity: .85; } .shot-h b { display: block; font-size: 1.45rem; line-height: 1.15; margin: 2px 0; }
.shot-h .shot-sim { flex: none; opacity: 1; font-weight: 600; font-size: .78rem; background: #ffffff2e; border-radius: 6px; padding: 3px 8px; }
.shot-b { padding: 14px 14px 2px; } .shot-b > * > :last-child { margin-bottom: 12px; }
.shot-frame .table-wrap, .shot-frame .scroll, .shot-frame [class*=scroll] { overflow: visible !important; max-height: none !important; }
.shot-f { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 16px; color: #fff; font-size: .78rem; line-height: 1.35; text-align: right; white-space: nowrap; } .shot-f img { height: 34px; width: auto; }
.shot-f b { display: block; } .shot-f span { color: #f5a623; }
.share-sheet-back { position: fixed; inset: 0; background: #0008; z-index: 9998; display: flex; align-items: flex-end; justify-content: center; }
.share-sheet { background: var(--share-sheet, #fff); color: var(--share-ink, #111); width: min(440px, 100%); border-radius: 16px 16px 0 0; padding: 16px 16px calc(16px + env(safe-area-inset-bottom)); display: grid; gap: 8px; font: 15px system-ui, sans-serif; }
@media (min-width: 600px) { .share-sheet-back { align-items: center; } .share-sheet { border-radius: 16px; } }
.share-sheet b { font-size: 1.05rem; margin-bottom: 4px; }
.share-opt { min-height: 46px; border-radius: 10px; border: 1px solid #8885; background: #8881; color: inherit; font: 600 15px system-ui, sans-serif; cursor: pointer; } .share-opt.cancel { background: none; }
@media print { .share-row { display: none; } }`;
  document.head.append(css);

  function toast(msg) {
    if (cfg().toast) return cfg().toast(msg);
    const t = document.createElement('div'); t.textContent = msg; t.setAttribute('role', 'status');
    t.style.cssText = 'position:fixed;left:50%;bottom:90px;transform:translateX(-50%);background:#111;color:#fff;padding:10px 16px;border-radius:10px;z-index:9999;font:14px system-ui';
    document.body.append(t); setTimeout(() => t.remove(), 3500);
  }
  /** The nearest heading before the element, with the page heading in front if different. */
  function titleFor(el) {
    const hs = [...document.querySelectorAll('h1, h2, h3')].filter((h) => h.offsetParent !== null && (h.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING));
    const near = hs.at(-1), page = hs.find((h) => h.tagName === 'H1');
    const t = (x) => (x ? x.textContent.replace(/\s+/g, ' ').trim() : '');
    return page && near && page !== near && !t(near).includes(t(page)) ? `${t(page)} · ${t(near)}` : t(near) || t(page) || document.title;
  }

  /* Lists of players: top 10, or all in pictures of 10 (at most 10 pictures) */
  const PER = 10, MAX_PICS = 10;
  function sheet(heading, options) {
    return new Promise((done) => {
      const back = document.createElement('div'); back.className = 'share-sheet-back';
      back.innerHTML = `<div class="share-sheet" role="dialog" aria-modal="true" aria-label="${esc(heading)}"><b>${esc(heading)}</b>${options.map((o, i) => `<button type="button" data-i="${i}" class="share-opt">${esc(o)}</button>`).join('')}<button type="button" data-i="-1" class="share-opt cancel">Cancel</button></div>`;
      const close = (v) => { back.remove(); removeEventListener('keydown', key); done(v); };
      const key = (e) => { if (e.key === 'Escape') close(-1); };
      back.addEventListener('click', (e) => { const b = e.target.closest('[data-i]'); if (b) close(Number(b.dataset.i)); else if (e.target === back) close(-1); });
      addEventListener('keydown', key); document.body.append(back); back.querySelector('.share-opt').focus();
    });
  }

  const split = (n) => Array.from({ length: Math.min(MAX_PICS, Math.ceil(n / PER)) }, (_, i) => [i * PER, Math.min(n, (i + 1) * PER)]);
  async function share(el, target, btn) {
    const rows = el.dataset.shotRows || target.rows, n = rows ? el.querySelectorAll(rows).length : 0;
    let parts = [null];
    if (n > PER) {
      parts = split(n);
      const pick = await sheet('Share this list', ['Top 10', `All ${parts.at(-1)[1]}, in ${parts.length} pictures of 10`]);
      if (pick < 0) return;
      if (pick === 0) parts = [parts[0]];
    }
    const title = el.dataset.shotTitle || (target.title && target.title(el)) || titleFor(el), link = el.dataset.shotLink || (target.link && target.link(el)) || location.href;
    return render(btn, title, new URL(link, location.href).href, parts.map((part) => ({ el, rows, part, n, sub: el.dataset.shotSub })));
  }
  /** Pictures of pieces of HTML; a piece with more than 10 rows becomes several pictures. */
  function sharePictures(btn, { title, link, items }) {
    const all = items.flatMap(({ html, sub, rows, first }) => {
      const el = document.createElement('div'); el.innerHTML = html;
      const n = rows ? el.querySelectorAll(rows).length : 0;
      return (n > PER ? split(n).slice(0, first ? 1 : MAX_PICS) : [null]).map((part) => ({ el, rows, part, n, sub }));
    }).slice(0, MAX_PICS);
    return render(btn, title, new URL(link, location.href).href, all);
  }

  async function render(btn, title, url, pics) {
    const c = cfg(), line = (c.line && c.line()) || c.brand || '', simulated = c.simulated && c.simulated();
    window.loading?.start();
    btn.classList.add('is-busy'); btn.setAttribute('aria-busy', 'true');
    let frame; const files = [];
    try {
      const h2i = await loadLib();
      for (const { el, rows, part, n, sub } of pics) {
        // Full width, so a table that scrolls sideways on a phone is pictured whole
        const w = Math.round(Math.min(900, Math.max(340, el.getBoundingClientRect().width, el.scrollWidth, ...[...el.querySelectorAll('table')].map((t) => t.scrollWidth))));
        const copy = el.cloneNode(true); copy.querySelectorAll('.share-row, .share-btn, [data-noshot]').forEach((x) => x.remove());
        if (part) [...copy.querySelectorAll(rows)].forEach((r, i) => { if (i < part[0] || i >= part[1]) r.remove(); });
        copy.querySelectorAll('img').forEach((i) => { i.loading = 'eager'; const to = c.image && c.image(i.src); if (to) i.src = to; });
        copy.style.width = '100%'; copy.style.margin = '0';
        const small = [sub, part && `${part[0] + 1}–${part[1]} of ${n}`].filter(Boolean).join(' · ');
        frame = document.createElement('div'); frame.className = 'shot-frame';
        frame.style.width = `${w + 28}px`; frame.style.background = c.background || '#fff'; frame.style.color = c.color || '#111';
        frame.innerHTML = `<div class="shot-h" style="background:${c.head || '#0e4d4a'}"><div><span>${esc(line)}</span><b${c.font ? ` style="font-family:${esc(c.font)}"` : ''}>${esc(title)}</b>${small ? `<span>${esc(small)}</span>` : ''}</div>${simulated ? '<span class="shot-sim">Simulated</span>' : ''}</div>
          <div class="shot-b"></div><div class="shot-f" style="background:${c.foot || '#0e4d4a'}"><img src="/img/wordmark-white.png" alt=""><div><b>Maravvi Technologies Limited</b><span>${esc(c.site || location.host)}</span></div></div>`;
        frame.querySelector('.shot-b').append(copy);
        document.body.append(frame);
        // The picture maker copies the insides of an SVG without its styles
        frame.querySelectorAll('.shot-b svg *').forEach((x) => { const t = getComputedStyle(x); for (const k of ['fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'opacity', 'font', 'text-anchor']) x.style.setProperty(k, t.getPropertyValue(k)); });
        frame.querySelectorAll('.shot-b svg').forEach((x) => { x.style.overflow = 'visible'; });
        await Promise.all([...frame.querySelectorAll('img')].map((i) => i.decode().catch(() => {})));
        const blob = await h2i.toBlob(frame, { pixelRatio: 2, backgroundColor: c.background || '#fff', cacheBust: false, style: { position: 'static', left: '0', top: '0', margin: '0' }, // drawn in place, not off-screen
          imagePlaceholder: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=' });
        const name = `${(c.brand || 'maravvi').toLowerCase().replace(/\W+/g, '-')}-${`${title} ${small}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'share'}.png`;
        files.push(new File([blob], files.some((f) => f.name === name) ? name.replace('.png', `-${files.length + 1}.png`) : name, { type: 'image/png' }));
        frame.remove(); frame = null;
      }
      const text = `${simulated ? 'Simulated: ' : ''}${title}\n${url}`, many = files.length > 1;
      const send = async () => { await navigator.share({ files, title, text }); };
      if (navigator.canShare && navigator.canShare({ files })) {
        try { await send(); return; } catch (e) {
          if (e.name === 'AbortError') return;
          // Several pictures can take longer than the browser waits after a tap: ask for one more tap
          if (e.name === 'NotAllowedError') { if ((await sheet(many ? `${files.length} pictures ready` : 'Picture ready', ['Share now'])) === 0) { try { await send(); } catch { /* cancelled */ } } return; }
        }
      }
      for (const f of files) {
        const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.addEventListener('click', (e) => e.stopPropagation()); // keep the page's own link router out of it
        document.body.append(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      }
      const saved = many ? `${files.length} pictures` : 'Picture';
      try { await navigator.clipboard.writeText(url); toast(`${saved} saved and link copied.`); } catch { toast(`${saved} saved.`); }
    } catch (e) {
      console.error('[share]', e);
      try { await navigator.clipboard.writeText(url); toast('Could not make the picture. The link was copied.'); } catch { toast('Could not make the picture.'); }
    } finally {
      frame?.remove(); btn.classList.remove('is-busy'); btn.removeAttribute('aria-busy'); window.loading?.stop();
    }
  }
  const shareButton = (label, attrs = '') => `<button type="button" class="share-btn" ${attrs}>${ICON}<span>${esc(label)}</span></button>`;
  window.sharePictures = sharePictures; window.shareButton = shareButton;

  function decorate() {
    for (const t of cfg().targets || []) {
      document.querySelectorAll(t.sel).forEach((el) => {
        if (el.dataset.shareReady || !el.offsetParent || el.closest('.shot-frame')) return;
        el.dataset.shareReady = '1';
        const row = document.createElement('div'); row.className = 'share-row';
        const b = document.createElement('button'); b.type = 'button'; b.className = 'share-btn'; b.innerHTML = `${ICON}<span>Share</span>`;
        b.setAttribute('aria-label', 'Share as a picture and link');
        b.addEventListener('click', () => share(el, t, b));
        row.append(b);
        // In a grid, a row of its own would take a card's place: there the button goes in the card's corner
        if (getComputedStyle(el.parentElement).display === 'grid') { row.classList.add('in'); el.prepend(row); } else el.before(row);
        if ('requestIdleCallback' in window) requestIdleCallback(() => loadLib().catch(() => {})); // ready before the tap
      });
    }
  }
  const start = () => { decorate(); new MutationObserver(() => decorate()).observe(document.body, { childList: true, subtree: true }); };
  if (document.body) start(); else addEventListener('DOMContentLoaded', start);
})();
