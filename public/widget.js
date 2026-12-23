/*! GST AI chat widget.
 * Nhúng: <script src="https://<platform>/widget.js" data-bot="<slug>" data-key="<widget_...>" defer></script>
 * Tùy chọn: data-theme="light|dark|auto", data-api="https://<platform>" (mặc định lấy theo src), data-open="true" (mở sẵn khung chat).
 * Điều khiển từ trang: window.GSTChat.open() / .close() / .toggle() / .ask("câu hỏi").
 */
(function () {
  'use strict';
  var script = document.currentScript;
  if (!script || window.__gstChatLoaded) return;
  window.__gstChatLoaded = true;

  var BOT = (script.getAttribute('data-bot') || '').replace(/\s+/g, '');
  var KEY = (script.getAttribute('data-key') || '').replace(/\s+/g, '');
  var API = (script.getAttribute('data-api') || new URL(script.src).origin).replace(/\/+$/, '');
  var START_OPEN = script.getAttribute('data-open') === 'true';
  /* light | dark | auto (theo máy người dùng) */
  var THEME = script.getAttribute('data-theme') || 'light';
  if (!BOT || !KEY) return console.warn('[gst-chat] thiếu data-bot hoặc data-key');

  var BASE = API + '/api/v1/chat/' + encodeURIComponent(BOT);
  var store = {
    get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) {} }
  };
  var CONV_KEY = 'gstchat:' + BOT + ':conv';
  var MSGS_KEY = 'gstchat:' + BOT + ':msgs';
  var TEASER_KEY = 'gstchat:' + BOT + ':teaser';
  var MAX_SAVED = 40;
  var uid = store.get('gstchat:uid');
  if (!uid) {
    uid = 'w-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
    store.set('gstchat:uid', uid);
  }

  /* ---------- tiện ích ---------- */
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function inline(s) {
    return s
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>')
      .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
      .replace(/(^|[\s(>])(https?:\/\/[^\s<)]+[^\s<).,;:!?])/g, '$1<a href="$2" target="_blank" rel="noopener noreferrer">$2</a>');
  }
  /** Markdown gọn: tiêu đề, danh sách, khối code, đậm/nghiêng, link. Luôn escape trước. */
  function md(text) {
    var out = [], list = null, code = null;
    function closeList() { if (list) { out.push('</' + list + '>'); list = null; } }
    esc(text).split('\n').forEach(function (line) {
      if (/^```/.test(line)) {
        if (code !== null) { out.push('<pre><code>' + code + '</code></pre>'); code = null; }
        else { closeList(); code = ''; }
        return;
      }
      if (code !== null) { code += (code ? '\n' : '') + line; return; }
      var m;
      if ((m = /^\s*[-*•]\s+(.*)$/.exec(line))) {
        if (list !== 'ul') { closeList(); out.push('<ul>'); list = 'ul'; }
        out.push('<li>' + inline(m[1]) + '</li>');
      } else if ((m = /^\s*\d+[.)]\s+(.*)$/.exec(line))) {
        if (list !== 'ol') { closeList(); out.push('<ol>'); list = 'ol'; }
        out.push('<li>' + inline(m[1]) + '</li>');
      } else if ((m = /^#{1,4}\s+(.*)$/.exec(line))) {
        closeList();
        out.push('<p class="h">' + inline(m[1]) + '</p>');
      } else if (!line.trim()) {
        closeList();
      } else {
        closeList();
        out.push('<p>' + inline(line) + '</p>');
      }
    });
    if (code !== null) out.push('<pre><code>' + code + '</code></pre>');
    closeList();
    return out.join('');
  }
  /** Chữ trên nền màu chủ đạo: trắng hay đen cho dễ đọc. */
  function onColor(hex) {
    var h = hex.replace('#', '');
    if (h.length === 3) h = h.replace(/./g, '$&$&');
    var r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
    return (r * 299 + g * 587 + b * 114) / 1000 > 165 ? '#111827' : '#ffffff';
  }
  function time(ts) {
    var d = new Date(ts);
    return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
  }

  var ICON = {
    chat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7.9 20A9 9 0 1 0 4 16.1L2 22z"/><path d="M8 12h.01M12 12h.01M16 12h.01"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>',
    down: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>',
    reset: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>',
    send: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M5 12l7-7 7 7"/></svg>',
    mic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0M12 17v5M8 22h8"/></svg>',
    stop: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="7" y="7" width="10" height="10" rx="2"/></svg>',
    bot: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 8V4H8"/><rect x="4" y="8" width="16" height="12" rx="3"/><path d="M2 14h2M20 14h2M9 13v2M15 13v2"/></svg>',
    copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>',
    retry: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/></svg>',
    thumbUp: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 10v12"/><path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z"/></svg>',
    thumbDown: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 14V2"/><path d="M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88Z"/></svg>'
  };

  fetch(BASE + '/config', { headers: { 'x-widget-key': KEY } })
    .then(function (r) {
      if (!r.ok) return r.json().catch(function () { return {}; }).then(function (j) { throw new Error(j.message || 'HTTP ' + r.status); });
      return r.json();
    })
    .then(mount)
    .catch(function (e) { console.warn('[gst-chat] không tải được chatbot:', e.message); });

  function mount(cfg) {
    var color = /^#[0-9a-f]{3,8}$/i.test(cfg.color || '') ? cfg.color.slice(0, 7) : '#16a34a';
    var fg = onColor(color);
    var side = cfg.position === 'left' ? 'left' : 'right';
    var title = cfg.title || 'Trợ lý';
    var avatarUrl = /^https?:\/\//i.test(cfg.avatarUrl || '') ? cfg.avatarUrl : '';
    // Ảnh upload lên platform (/media/<id>/file): luôn tải qua cùng địa chỉ API của widget (https, qua proxy), tránh link http/IP cũ bị chặn mixed content.
    var mediaPath = avatarUrl.match(/\/media\/[0-9a-f-]{36}\/file$/i);
    if (mediaPath) avatarUrl = API + mediaPath[0];
    // Ảnh bot: avatarUrl nếu có (tải lỗi thì quay về biểu tượng mặc định), không thì biểu tượng mặc định.
    function avatarHtml() { return avatarUrl ? '<img alt="" src="' + esc(avatarUrl) + '">' : ICON.bot; }

    var host = document.createElement('div');
    host.setAttribute('data-gst-chat', BOT);
    document.body.appendChild(host);
    var root = host.attachShadow({ mode: 'open' });

    root.innerHTML =
      '<style>' +
      ':host{all:initial;--c:' + color + ';--fg:' + fg + ';--c2:color-mix(in srgb,var(--c) 70%,#000);--bg:#ffffff;--soft:#f5f6f8;--line:#e8e9ee;--text:#0f172a;--muted:#64748b;--bubble:#ffffff;--r:22px;--shadow:0 30px 80px -20px rgba(15,23,42,.35),0 0 0 1px rgba(15,23,42,.06)}' +
      ':host([data-theme=dark]){--bg:#0f1115;--soft:#16191f;--line:#262a33;--text:#e5e7eb;--muted:#9aa3b2;--bubble:#1c2028;--shadow:0 30px 80px -20px rgba(0,0,0,.7),0 0 0 1px rgba(255,255,255,.06)}' +
      '@media (prefers-color-scheme:dark){:host([data-theme=auto]){--bg:#0f1115;--soft:#16191f;--line:#262a33;--text:#e5e7eb;--muted:#9aa3b2;--bubble:#1c2028;--shadow:0 30px 80px -20px rgba(0,0,0,.7),0 0 0 1px rgba(255,255,255,.06)}}' +
      '*{box-sizing:border-box;margin:0;font-family:Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;-webkit-font-smoothing:antialiased}' +
      'button{font:inherit;cursor:pointer;border:0;background:none;color:inherit}' +
      'svg{width:100%;height:100%;display:block}' +
      /* nút mở */
      '.launcher{position:fixed;bottom:20px;' + side + ':20px;width:60px;height:60px;border-radius:50%;background:radial-gradient(120% 120% at 30% 20%,color-mix(in srgb,var(--c) 75%,#fff) 0%,var(--c) 45%,var(--c2) 100%);color:var(--fg);box-shadow:0 14px 34px -8px color-mix(in srgb,var(--c) 70%,transparent),0 4px 12px rgba(0,0,0,.15),inset 0 1px 0 rgba(255,255,255,.35);z-index:2147483646;display:grid;place-items:center;transition:transform .3s cubic-bezier(.34,1.56,.64,1),box-shadow .25s}' +
      '.launcher:hover{transform:translateY(-3px) scale(1.05);box-shadow:0 20px 40px -8px color-mix(in srgb,var(--c) 75%,transparent),0 6px 16px rgba(0,0,0,.18),inset 0 1px 0 rgba(255,255,255,.35)}.launcher:active{transform:scale(.95)}' +
      '.launcher:focus-visible{outline:3px solid color-mix(in srgb,var(--c) 45%,transparent);outline-offset:3px}' +
      '.launcher i{position:absolute;width:28px;height:28px;transition:transform .3s cubic-bezier(.34,1.56,.64,1),opacity .2s}' +
      '.launcher .i-close{opacity:0;transform:rotate(-90deg) scale(.5)}' +
      ':host([data-open]) .launcher .i-chat{opacity:0;transform:rotate(90deg) scale(.5)}' +
      ':host([data-open]) .launcher .i-close{opacity:1;transform:none}' +
      '.launcher::after{content:"";position:absolute;inset:0;border-radius:50%;border:2px solid var(--c);opacity:0}' +
      '.launcher.pulse::after{animation:ring 1.8s ease-out 2}' +
      '@keyframes ring{0%{transform:scale(1);opacity:.6}100%{transform:scale(1.6);opacity:0}}' +
      '.badge{position:absolute;top:2px;right:2px;width:14px;height:14px;border-radius:50%;background:#ef4444;border:2px solid #fff;transform:scale(0);transition:transform .2s}' +
      '.badge.on{transform:scale(1)}' +
      /* lời chào nổi */
      '.teaser{position:fixed;bottom:92px;' + side + ':20px;max-width:260px;background:var(--bubble);color:var(--text);padding:12px 34px 12px 14px;border-radius:16px;border-' + (side === 'right' ? 'bottom-right' : 'bottom-left') + '-radius:4px;box-shadow:0 12px 32px -8px rgba(0,0,0,.25),0 0 0 1px rgba(0,0,0,.04);font-size:14px;line-height:1.45;z-index:2147483646;cursor:pointer;opacity:0;transform:translateY(8px) scale(.96);transform-origin:bottom ' + side + ';transition:opacity .25s,transform .3s cubic-bezier(.34,1.56,.64,1);pointer-events:none}' +
      '.teaser.on{opacity:1;transform:none;pointer-events:auto}' +
      '.teaser .x{position:absolute;top:6px;right:6px;width:22px;height:22px;padding:4px;border-radius:50%;color:var(--muted)}.teaser .x:hover{background:var(--soft)}' +
      /* khung chat */
      '.panel{position:fixed;bottom:96px;' + side + ':20px;width:min(392px,calc(100vw - 24px));height:min(640px,calc(100vh - 120px));min-height:420px;max-height:calc(100vh - 24px);background:var(--bg);color:var(--text);border-radius:var(--r);box-shadow:var(--shadow);display:flex;flex-direction:column;overflow:hidden;z-index:2147483647;font-size:14.5px;line-height:1.55;' +
      'opacity:0;visibility:hidden;transform:translateY(16px) scale(.96);transform-origin:bottom ' + side + ';transition:opacity .2s ease,transform .28s cubic-bezier(.34,1.3,.64,1),visibility 0s linear .28s}' +
      ':host([data-open]) .panel{opacity:1;visibility:visible;transform:none;transition:opacity .2s ease,transform .28s cubic-bezier(.34,1.3,.64,1),visibility 0s}' +
      /* đầu khung */
      '.head{position:relative;z-index:1;padding:18px 14px 28px 18px;display:flex;align-items:center;gap:12px;color:var(--fg);overflow:hidden;' +
      'background:radial-gradient(140px 140px at 92% -20%,rgba(255,255,255,.28),transparent 70%),radial-gradient(180px 120px at -10% 120%,rgba(255,255,255,.16),transparent 70%),linear-gradient(135deg,var(--c) 0%,var(--c2) 100%)}' +
      '.head::before{content:"";position:absolute;inset:0;opacity:.12;background-image:radial-gradient(currentColor 1px,transparent 1.2px);background-size:14px 14px;-webkit-mask-image:linear-gradient(90deg,transparent,#000 60%);mask-image:linear-gradient(90deg,transparent,#000 60%);pointer-events:none}' +
      '.head::after{content:"";position:absolute;left:0;right:0;bottom:-1px;height:14px;background:var(--soft);border-radius:16px 16px 0 0;transition:box-shadow .2s}' +
      '.panel.scrolled .head::after{box-shadow:0 -6px 14px -6px rgba(0,0,0,.25)}' +
      '.avatar{position:relative;width:42px;height:42px;flex:none;border-radius:14px;display:grid;place-items:center;background:color-mix(in srgb,var(--fg) 20%,transparent);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--fg) 25%,transparent);padding:9px}' +
      '.avatar::after{content:"";position:absolute;right:-3px;bottom:-3px;width:11px;height:11px;border-radius:50%;background:#22c55e;border:2px solid var(--c)}' +
      '.has-img{padding:0!important;background:var(--bubble)!important}' +
      '.avatar img,.av img,.big img{width:100%;height:100%;object-fit:cover;display:block;border-radius:inherit}' +
      '.bname{font-size:12px;font-weight:600;color:var(--muted);padding:0 4px}' +
      '.who{flex:1;min-width:0}' +
      '.who b{display:block;font-size:16px;font-weight:700;letter-spacing:-.01em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
      '.who span{display:block;font-size:12.5px;opacity:.85;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
      '.hbtn{width:34px;height:34px;padding:8px;border-radius:10px;flex:none;opacity:.9;transition:background .15s,opacity .15s}' +
      '.hbtn:hover{background:color-mix(in srgb,var(--fg) 16%,transparent);opacity:1}' +
      '.hbtn:focus-visible,.chip:focus-visible,.send:focus-visible{outline:2px solid var(--c);outline-offset:2px}' +
      /* danh sách tin nhắn */
      '.list{flex:1;overflow-y:auto;padding:8px 16px 10px;display:flex;flex-direction:column;gap:14px;background:var(--soft);scroll-behavior:smooth;overscroll-behavior:contain}' +
      '.list::-webkit-scrollbar{width:6px}.list::-webkit-scrollbar-thumb{background:color-mix(in srgb,var(--muted) 40%,transparent);border-radius:3px}' +
      '.row{display:flex;gap:8px;align-items:flex-end;animation:in .28s cubic-bezier(.34,1.3,.64,1) both}' +
      '@keyframes in{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}' +
      '.row.me{justify-content:flex-end}' +
      '.row .av{width:28px;height:28px;flex:none;border-radius:10px;background:linear-gradient(135deg,var(--c),var(--c2));color:var(--fg);padding:6px;margin-bottom:20px}' +
      '.col{display:flex;flex-direction:column;gap:4px;max-width:82%;min-width:0}' +
      '.row.me .col{align-items:flex-end}' +
      '.bubble{padding:10px 14px;border-radius:18px;word-wrap:break-word;overflow-wrap:anywhere}' +
      '.bot .bubble{background:var(--bubble);border-bottom-left-radius:6px;box-shadow:0 1px 2px rgba(15,23,42,.06),0 0 0 1px var(--line)}' +
      '.me .bubble{background:linear-gradient(135deg,color-mix(in srgb,var(--c) 88%,#fff),var(--c2));color:var(--fg);border-bottom-right-radius:6px;white-space:pre-wrap;box-shadow:0 6px 16px -8px color-mix(in srgb,var(--c) 80%,transparent)}' +
      '.bubble p{margin:0 0 6px}.bubble p:last-child{margin:0}.bubble .h{font-weight:650}' +
      '.bubble ul,.bubble ol{margin:4px 0 8px;padding-left:20px}.bubble li{margin:2px 0}' +
      '.bubble a{color:var(--c);font-weight:500;text-decoration:underline;text-underline-offset:2px}' +
      '.me .bubble a{color:inherit}' +
      '.bubble code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12.5px;background:color-mix(in srgb,var(--text) 8%,transparent);padding:1px 5px;border-radius:5px}' +
      '.bubble pre{background:#0f172a;color:#e2e8f0;padding:10px 12px;border-radius:10px;overflow-x:auto;margin:6px 0}.bubble pre code{background:none;padding:0;color:inherit}' +
      '.meta{display:flex;align-items:center;gap:6px;font-size:11.5px;color:var(--muted);padding:0 4px;min-height:20px}' +
      '.act{display:inline-flex;align-items:center;gap:4px;height:22px;padding:0 6px;border-radius:6px;color:var(--muted);font-size:11.5px;opacity:0;transition:opacity .15s,background .15s}' +
      '.act i{width:13px;height:13px;display:block}' +
      '.row:hover .act,.act:focus-visible{opacity:1}.act:hover{background:color-mix(in srgb,var(--text) 8%,transparent);color:var(--text)}' +
      '.act.done{opacity:1;color:#16a34a}' +
      '.act.fb{padding:0 5px}.act.fb i{width:14px;height:14px}' +
      '.act.fb.on{opacity:1}.act.fb.on i svg{fill:currentColor;fill-opacity:.18}' +
      '.act.fb.up.on{color:#16a34a}.act.fb.down.on{color:#dc2626}' +
      '.cursor::after{content:"";display:inline-block;width:7px;height:15px;margin-left:2px;vertical-align:-2px;background:var(--c);border-radius:1px;animation:blink 1s steps(1) infinite}' +
      '@keyframes blink{50%{opacity:0}}' +
      '.typing{display:inline-flex;gap:4px;padding:4px 2px}' +
      '.typing span{width:7px;height:7px;border-radius:50%;background:#9ca3af;animation:bounce 1.2s infinite ease-in-out}' +
      '.typing span:nth-child(2){animation-delay:.15s}.typing span:nth-child(3){animation-delay:.3s}' +
      '@keyframes bounce{0%,60%,100%{transform:translateY(0);opacity:.5}30%{transform:translateY(-5px);opacity:1}}' +
      '.err{align-self:center;display:flex;align-items:center;gap:8px;max-width:90%;font-size:13px;color:#b91c1c;background:#fef2f2;border:1px solid #fecaca;padding:8px 10px 8px 12px;border-radius:12px;animation:in .25s both}' +
      '.err button{display:inline-flex;align-items:center;gap:4px;font-weight:600;color:#991b1b;padding:4px 8px;border-radius:8px;white-space:nowrap}.err button:hover{background:#fee2e2}.err button i{width:14px;height:14px;display:block}' +
      /* gợi ý */
      '.chips{display:flex;flex-wrap:wrap;gap:8px;padding:8px 4px 6px 36px;animation:in .3s .1s both}' +
      '.chips.next{position:relative;margin-top:4px;padding-top:18px}' +
      '.chips.next::before{content:"Gợi ý cho bạn";position:absolute;top:0;left:36px;color:var(--muted);font-size:11px;font-weight:600;letter-spacing:.02em}' +
      '.chip{background:var(--bubble);color:var(--text);box-shadow:0 1px 2px rgba(15,23,42,.05);border:1px solid var(--line);padding:7px 11px;border-radius:12px;font-size:12.5px;line-height:1.35;text-align:left;transition:border-color .15s,color .15s,background .15s,transform .1s}' +
      '.chip:hover{border-color:var(--c);color:var(--c);background:color-mix(in srgb,var(--c) 8%,var(--bubble));transform:translateY(-1px)}.chip:active{transform:scale(.97)}' +
      '.hero{display:flex;flex-direction:column;align-items:center;text-align:center;padding:20px 12px 4px;animation:in .4s both}' +
      '.hero .big{width:64px;height:64px;border-radius:22px;padding:15px;color:var(--fg);background:linear-gradient(135deg,var(--c),var(--c2));box-shadow:0 16px 30px -12px color-mix(in srgb,var(--c) 80%,transparent);margin-bottom:14px;animation:float 4s ease-in-out infinite}' +
      '@keyframes float{50%{transform:translateY(-4px)}}' +
      '.hero h3{font-size:17px;font-weight:700;letter-spacing:-.01em;color:var(--text);margin-bottom:6px}' +
      '.hero .g{font-size:14px;color:var(--muted);max-width:290px}.hero .g p{margin:0 0 4px}' +
      '.hero + .chips{justify-content:center;padding:12px 4px 0}' +
      /* ô nhập */
      '.composer{padding:8px 12px 7px;background:var(--bg);border-top:1px solid var(--line)}' +
      '.box{display:flex;align-items:flex-end;gap:8px;background:var(--soft);box-shadow:inset 0 0 0 1px var(--line);border:1.5px solid transparent;border-radius:16px;padding:4px 5px 4px 13px;transition:border-color .15s,background .15s,box-shadow .15s}' +
      '.box:focus-within{background:var(--bg);border-color:var(--c);box-shadow:0 0 0 4px color-mix(in srgb,var(--c) 14%,transparent)}' +
      'textarea{flex:1;resize:none;border:0;outline:0;background:transparent;color:var(--text);font-size:14px;line-height:1.4;padding:6px 0;max-height:96px;min-height:22px}' +
      'textarea::placeholder{color:#9ca3af}' +
      '.send{width:36px;height:36px;flex:none;border-radius:12px;padding:8px;background:linear-gradient(135deg,var(--c),var(--c2));box-shadow:0 6px 14px -6px color-mix(in srgb,var(--c) 80%,transparent);color:var(--fg);transition:transform .15s,opacity .15s,background .15s}' +
      '.send:hover{transform:scale(1.05)}.send:active{transform:scale(.94)}' +
      '.send:disabled{background:color-mix(in srgb,var(--muted) 35%,transparent);box-shadow:none;color:#fff;cursor:default;transform:none}' +
      '.send.stop{background:var(--text);color:#fff}' +
      '.mic{width:36px;height:36px;flex:none;border-radius:12px;padding:9px;color:var(--muted);transition:transform .15s,background .15s,color .15s}.mic:hover{background:color-mix(in srgb,var(--c) 12%,transparent);color:var(--c)}.mic:active{transform:scale(.94)}.mic.listening{background:#ef4444;color:#fff;animation:micpulse 1.2s ease-in-out infinite}@keyframes micpulse{50%{box-shadow:0 0 0 5px rgba(239,68,68,.18)}}.mic:disabled{opacity:.45;cursor:not-allowed}' +
      '.foot{position:relative;display:flex;justify-content:center;align-items:center;margin-top:7px;padding:0 4px;font-size:11px;color:var(--muted)}' +
      '.foot b{font-weight:600;color:var(--text)}' +
      '.foot a{color:inherit;text-decoration:none}.foot a:hover{text-decoration:underline}' +
      '.foot .count{position:absolute;right:4px}' +
      '.foot .count.over{color:#dc2626;font-weight:600}' +
      '.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}' +
      /* điện thoại: toàn màn hình */
      '@media (max-width:600px){.panel{inset:12px;width:auto;height:auto;min-height:0;max-height:none;border-radius:18px;transform:translateY(24px)}' +
      ':host([data-open]) .launcher{transform:scale(0);opacity:0;pointer-events:none}.teaser{max-width:calc(100vw - 110px)}' +
      '.head{padding-top:calc(16px + env(safe-area-inset-top))}.composer{padding-bottom:calc(8px + env(safe-area-inset-bottom))}}' +
      '@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important}}' +
      '</style>' +
      '<div class="teaser" role="status"><button class="x" aria-label="Ẩn lời chào">' + ICON.close + '</button><span></span></div>' +
      '<button class="launcher" aria-label="Mở khung chat" aria-expanded="false" aria-haspopup="dialog">' +
      '<i class="i-chat">' + ICON.chat + '</i><i class="i-close">' + ICON.close + '</i><span class="badge"></span></button>' +
      '<section class="panel" role="dialog" aria-modal="false" aria-label="">' +
      '<header class="head"><div class="avatar">' + avatarHtml() + '</div><div class="who"><b></b><span></span></div>' +
      '<button class="hbtn reset" title="Bắt đầu cuộc trò chuyện mới" aria-label="Cuộc trò chuyện mới">' + ICON.reset + '</button>' +
      '<button class="hbtn min" title="Thu nhỏ" aria-label="Thu nhỏ khung chat">' + ICON.down + '</button></header>' +
      '<div class="list" role="log" aria-live="polite" aria-relevant="additions"></div>' +
      '<form class="composer"><label class="box"><span class="sr">Câu hỏi</span><textarea rows="1" maxlength="2000"></textarea>' +
      '<button class="mic" type="button" aria-label="Nói câu hỏi" title="Nói câu hỏi">' + ICON.mic + '</button>' +
      '<button class="send" type="submit" aria-label="Gửi" disabled>' + ICON.send + '</button></label>' +
      '<div class="foot"><span>Hỗ trợ bởi <a href="https://goldseedtech.vn/" target="_blank" rel="noopener noreferrer"><b>GST AI</b></a></span><span class="count"></span></div></form>' +
      '</section>';

    host.setAttribute('data-theme', /^(dark|auto)$/.test(THEME) ? THEME : 'light');
    var $ = function (s) { return root.querySelector(s); };
    var panel = $('.panel'), list = $('.list'), input = $('textarea'), send = $('.send'), mic = $('.mic');
    var launcher = $('.launcher'), badge = $('.badge'), teaser = $('.teaser'), count = $('.count');
    function fixAvatars(box) {
      var img = box && box.querySelector('img');
      if (!img) return;
      box.classList.add('has-img');
      img.onerror = function () { avatarUrl = ''; box.classList.remove('has-img'); box.innerHTML = ICON.bot; };
    }
    fixAvatars($('.avatar'));
    $('.who b').textContent = title;
    $('.who span').textContent = cfg.subtitle || 'Trực tuyến · trả lời ngay';
    panel.setAttribute('aria-label', title);
    input.placeholder = cfg.placeholder || 'Nhập câu hỏi của bạn…';

    var SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    var recognition = null, listening = false, speechBase = '';
    function requestMicPermission() {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return Promise.resolve(true);
      return navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
        stream.getTracks().forEach(function (track) { track.stop(); });
        return true;
      }).catch(function () {
        showError('Vui lòng cấp quyền microphone cho trang web trong trình duyệt rồi thử lại.', false);
        return false;
      });
    }
    if (SpeechRecognition) {
      recognition = new SpeechRecognition();
      recognition.lang = 'vi-VN';
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.onstart = function () { listening = true; mic.classList.add('listening'); mic.setAttribute('aria-label', 'Dừng nghe'); mic.title = 'Dừng nghe'; };
      recognition.onresult = function (event) {
        var text = '';
        for (var i = event.resultIndex; i < event.results.length; i++) text += event.results[i][0].transcript;
        input.value = speechBase + text;
        updateInput();
      };
      recognition.onerror = function (event) {
        if (event.error !== 'aborted' && event.error !== 'no-speech') showError('Không nhận được giọng nói. Vui lòng thử lại.', false);
      };
      recognition.onend = function () { listening = false; mic.classList.remove('listening'); mic.setAttribute('aria-label', 'Nói câu hỏi'); mic.title = 'Nói câu hỏi'; input.focus(); };
      mic.onclick = function () {
        if (busy) return;
        if (listening) { recognition.stop(); return; }
        speechBase = input.value ? input.value.trimEnd() + ' ' : '';
        requestMicPermission().then(function (allowed) {
          if (!allowed || listening) return;
          try { recognition.start(); } catch (e) {}
        });
      };
    } else {
      mic.disabled = true;
      mic.title = 'Trình duyệt không hỗ trợ nhập giọng nói';
      mic.setAttribute('aria-label', 'Trình duyệt không hỗ trợ nhập giọng nói');
    }

    var busy = false, controller = null, lastQuestion = null, isOpen = false;
    var history = [];
    try { history = JSON.parse(store.get(MSGS_KEY) || '[]') || []; } catch (e) { history = []; }

    function save() { store.set(MSGS_KEY, JSON.stringify(history.slice(-MAX_SAVED))); }
    function scroll(force) {
      var near = list.scrollHeight - list.scrollTop - list.clientHeight < 120;
      if (force || near) list.scrollTop = list.scrollHeight;
    }

    function row(role, html, ts, opts) {
      opts = opts || {};
      var r = document.createElement('div');
      r.className = 'row ' + (role === 'user' ? 'me' : 'bot');
      if (opts.noAnim) r.style.animation = 'none';
      r.innerHTML =
        (role === 'user' ? '' : '<div class="av">' + avatarHtml() + '</div>') +
        '<div class="col">' + (role === 'user' ? '' : '<div class="bname"></div>') + '<div class="bubble"></div><div class="meta"><span class="t"></span></div></div>';
      r.querySelector('.bubble').innerHTML = html;
      if (role !== 'user') { r.querySelector('.bname').textContent = title; fixAvatars(r.querySelector('.av')); }
      r.querySelector('.t').textContent = ts ? time(ts) : '';
      list.appendChild(r);
      scroll(true);
      return r;
    }
    function addCopy(r, getText) {
      var b = document.createElement('button');
      b.className = 'act';
      b.type = 'button';
      b.innerHTML = '<i>' + ICON.copy + '</i>Sao chép';
      b.onclick = function () {
        var t = getText();
        (navigator.clipboard && window.isSecureContext ? navigator.clipboard.writeText(t) : Promise.reject())
          .catch(function () {
            var ta = document.createElement('textarea');
            ta.value = t; ta.style.cssText = 'position:fixed;opacity:0';
            root.appendChild(ta); ta.select();
            try { document.execCommand('copy'); } catch (e) {}
            ta.remove();
          })
          .then(function () {
            b.classList.add('done');
            b.innerHTML = '<i>' + ICON.check + '</i>Đã chép';
            setTimeout(function () { b.classList.remove('done'); b.innerHTML = '<i>' + ICON.copy + '</i>Sao chép'; }, 1600);
          });
      };
      r.querySelector('.meta').appendChild(b);
    }
    // Nút chấm câu trả lời (hữu ích / không). Bấm lại để bỏ chấm. Lỗi mạng thì hoàn tác nút.
    function addFeedback(r, m) {
      if (!m.id) return;
      var wrap = document.createElement('span');
      wrap.style.cssText = 'display:inline-flex;gap:2px';
      [[ICON.thumbUp, 1, 'Hữu ích', 'up'], [ICON.thumbDown, -1, 'Chưa hữu ích', 'down']].forEach(function (d) {
        var b = document.createElement('button');
        b.type = 'button'; b.className = 'act fb'; b.innerHTML = '<i>' + d[0] + '</i>'; b.title = d[2]; b.setAttribute('aria-label', d[2]);
        b.setAttribute('aria-pressed', 'false');
        function paintFb() {
          var on = m.fb === d[1];
          b.classList.toggle('on', on); b.classList.toggle(d[3], on); b.setAttribute('aria-pressed', on ? 'true' : 'false');
        }
        b.onclick = function () {
          var prev = m.fb, next = prev === d[1] ? 0 : d[1];
          m.fb = next || 0; save(); wrap.childNodes.forEach(function (n) { n._paint && n._paint(); });
          fetch(BASE + '/messages/' + encodeURIComponent(m.id) + '/feedback', {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-widget-key': KEY },
            body: JSON.stringify({ value: next })
          }).then(function (res) { if (!res.ok) throw 0; }).catch(function () {
            m.fb = prev || 0; save(); wrap.childNodes.forEach(function (n) { n._paint && n._paint(); });
          });
        };
        b._paint = paintFb; paintFb();
        wrap.appendChild(b);
      });
      r.querySelector('.meta').appendChild(wrap);
    }
    function suggestions() {
      var old = $('.chips');
      if (old) old.remove();
      var items = (cfg.suggestions || []).filter(Boolean);
      if (!items.length || history.some(function (m) { return m.role === 'user'; })) return;
      var wrap = document.createElement('div');
      wrap.className = 'chips';
      items.forEach(function (q) {
        var c = document.createElement('button');
        c.type = 'button';
        c.className = 'chip';
        c.textContent = q;
        c.onclick = function () { submit(q); };
        wrap.appendChild(c);
      });
      list.appendChild(wrap);
    }
    function removeFollowUps() {
      var old = $('.chips.next');
      if (old) old.remove();
    }
    function showFollowUps(items) {
      removeFollowUps();
      if (!items || !items.length) return;
      var wrap = document.createElement('div');
      wrap.className = 'chips next';
      items.forEach(function (q) {
        var c = document.createElement('button');
        c.type = 'button';
        c.className = 'chip';
        c.textContent = q;
        c.onclick = function () { submit(q); };
        wrap.appendChild(c);
      });
      list.appendChild(wrap);
      scroll(false);
    }
    function renderAll() {
      list.innerHTML = '';
      if (!history.length) {
        var hero = document.createElement('div');
        hero.className = 'hero';
        hero.innerHTML = '<div class="big">' + avatarHtml() + '</div><h3></h3><div class="g"></div>';
        fixAvatars(hero.querySelector('.big'));
        hero.querySelector('h3').textContent = title;
        hero.querySelector('.g').innerHTML = md(cfg.greeting || 'Xin chào! Bạn cần hỗ trợ gì?');
        list.appendChild(hero);
      } else if (cfg.greeting) row('bot', md(cfg.greeting), null, { noAnim: true });
      history.forEach(function (m) {
        var r = row(m.role, m.role === 'user' ? esc(m.text) : md(m.text), m.ts, { noAnim: true });
        if (m.role === 'bot') { addCopy(r, function () { return m.text; }); addFeedback(r, m); }
      });
      suggestions();
      var last = history[history.length - 1];
      if (cfg.followUps && last && last.role === 'bot') showFollowUps(last.next);
      scroll(true);
    }
    renderAll();
    list.addEventListener('scroll', function () { panel.classList.toggle('scrolled', list.scrollTop > 4); }, { passive: true });
    function syncConversation() {
      var conversationId = store.get(CONV_KEY);
      if (!conversationId || busy) return;
      fetch(BASE + '/conversations/' + encodeURIComponent(conversationId) + '?user=' + encodeURIComponent(uid), { headers: { 'x-widget-key': KEY } })
        .then(function (res) { return res.ok ? res.json() : null; })
        .then(function (data) {
          if (!data) return;
          var changed = false;
          (data.messages || []).forEach(function (m) {
            if (m.sender_type !== 'agent' || !m.answer || history.some(function (x) { return x.id === m.id; })) return;
            history.push({ id: m.id, role: 'bot', text: m.answer, ts: m.created_at, agent: true });
            changed = true;
          });
          if (data.status === 'closed') { store.set(CONV_KEY, null); input.disabled = false; send.disabled = false; input.placeholder = 'Phiên cũ đã đóng. Tin nhắn tiếp theo sẽ tạo phiên mới.'; }
          if (changed) { save(); renderAll(); }
        }).catch(function () {});
    }
    setInterval(syncConversation, 3000);
    syncConversation();

    /* mở / đóng */
    function setOpen(v) {
      isOpen = v;
      if (v) {
        host.setAttribute('data-open', '');
        hideTeaser(true);
        badge.classList.remove('on');
        setTimeout(function () { input.focus(); scroll(true); }, 60);
      } else host.removeAttribute('data-open');
      launcher.setAttribute('aria-expanded', String(v));
      launcher.setAttribute('aria-label', v ? 'Đóng khung chat' : 'Mở khung chat');
    }
    launcher.onclick = function () { setOpen(!isOpen); };
    $('.min').onclick = function () { setOpen(false); launcher.focus(); };
    root.addEventListener('keydown', function (e) { if (e.key === 'Escape' && isOpen) { setOpen(false); launcher.focus(); } });
    $('.reset').onclick = function () {
      if (busy) controller && controller.abort();
      var currentConversationId = store.get(CONV_KEY);
      if (currentConversationId) {
        fetch(BASE + '/conversations/' + encodeURIComponent(currentConversationId) + '/end', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-widget-key': KEY },
          body: JSON.stringify({ user: uid })
        }).catch(function () {});
      }
      if (!history.length && !currentConversationId) return;
      history = [];
      save();
      store.set(CONV_KEY, null);
      renderAll();
      input.focus();
    };

    /* lời chào nổi: hiện một lần mỗi phiên, sau 4 giây, khi chưa mở chat */
    function hideTeaser(forever) {
      teaser.classList.remove('on');
      if (forever) try { sessionStorage.setItem(TEASER_KEY, '1'); } catch (e) {}
    }
    var teaserText = cfg.greeting && cfg.greeting.replace(/[*`#>\[\]]/g, '').split('\n')[0].slice(0, 140);
    var seen = false;
    try { seen = !!sessionStorage.getItem(TEASER_KEY); } catch (e) {}
    if (teaserText && !seen && !history.length && !START_OPEN) {
      teaser.querySelector('span').textContent = teaserText;
      setTimeout(function () {
        if (isOpen) return;
        teaser.classList.add('on');
        badge.classList.add('on');
        launcher.classList.add('pulse');
      }, 4000);
    }
    teaser.onclick = function (e) { if (e.target.closest('.x')) { hideTeaser(true); return; } setOpen(true); };

    /* ô nhập */
    function updateInput() {
      input.style.height = 'auto';
      input.style.height = Math.min(input.scrollHeight, 132) + 'px';
      var n = input.value.length;
      count.textContent = n > 1500 ? n + '/2000' : '';
      count.classList.toggle('over', n >= 2000);
      if (!busy) send.disabled = !input.value.trim();
    }
    input.addEventListener('input', updateInput);
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('form').requestSubmit(); }
    });
    $('form').onsubmit = function (e) {
      e.preventDefault();
      if (busy) { controller && controller.abort(); return; }
      submit(input.value);
    };

    function setBusy(v) {
      busy = v;
      send.classList.toggle('stop', v);
      send.innerHTML = v ? ICON.stop : ICON.send;
      send.setAttribute('aria-label', v ? 'Dừng trả lời' : 'Gửi');
      send.disabled = v ? false : !input.value.trim();
    }

    function submit(raw) {
      var text = String(raw || '').trim();
      if (!text || busy) return;
      if (!isOpen) setOpen(true);
      input.value = '';
      updateInput();
      var chips = $('.chips');
      if (chips) chips.remove();
      var hero = $('.hero');
      if (hero) {
        hero.remove();
        if (cfg.greeting) row('bot', md(cfg.greeting), null, { noAnim: true });
      }
      var msg = { role: 'user', text: text, ts: Date.now() };
      history.push(msg);
      save();
      row('user', esc(text), msg.ts);
      ask(text);
    }

    function showError(message, retryable) {
      var e = document.createElement('div');
      e.className = 'err';
      e.setAttribute('role', 'alert');
      e.innerHTML = '<span></span>';
      e.querySelector('span').textContent = message;
      if (retryable && lastQuestion) {
        var b = document.createElement('button');
        b.type = 'button';
        b.innerHTML = '<i>' + ICON.retry + '</i>Thử lại';
        b.onclick = function () {
          e.remove();
          ask(lastQuestion);
        };
        e.appendChild(b);
      }
      list.appendChild(e);
      scroll(true);
    }

    function ask(text) {
      lastQuestion = text;
      removeFollowUps();
      setBusy(true);
      controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      var r = row('bot', '<span class="typing" aria-label="Đang trả lời"><span></span><span></span><span></span></span>', null);
      var bubble = r.querySelector('.bubble');
      var answer = '', failed = false, frame = 0, messageId = null, next = [];

      function paint() {
        frame = 0;
        bubble.innerHTML = md(answer);
        bubble.classList.add('cursor');
        scroll(false);
      }
      function fail(message, retryable) {
        failed = true;
        if (!answer) r.remove();
        showError(message, retryable);
      }

      fetch(BASE, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-widget-key': KEY },
        body: JSON.stringify({ message: text, conversationId: store.get(CONV_KEY) || undefined, user: uid }),
        signal: controller ? controller.signal : undefined
      })
        .then(function (res) {
          if (!res.ok) {
            return res.json().catch(function () { return {}; }).then(function (j) {
              if (res.status === 429) fail('Bạn đang gửi hơi nhanh. Đợi vài giây rồi thử lại nhé.', true);
              else if (res.status === 401 || res.status === 403) fail(j.message || 'Trang web này chưa được phép dùng chatbot.', false);
              else fail(j.message || 'Không gửi được câu hỏi.', true);
            });
          }
          var reader = res.body.getReader();
          var decoder = new TextDecoder();
          var buf = '';
          function onEvent(type, data) {
            if (type === 'start' || type === 'done') {
              if (data.conversationId) store.set(CONV_KEY, data.conversationId);
              if (data.messageId) messageId = data.messageId;
              if (data.suggestions) next = data.suggestions;
              // Nhân viên tiếp quản chỉ ghi nhận tin nhắn của khách; widget không
              // hiển thị nhãn hay thông báo để bot và nhân viên là một luồng chat.
              if (type === 'done' && !answer) r.remove();
            } else if (type === 'delta' || type === 'replace') {
              answer = type === 'delta' ? answer + (data.text || '') : data.text || '';
              if (!frame) frame = requestAnimationFrame(paint);
            } else if (type === 'error') fail(data.message || 'Có lỗi xảy ra.', true);
          }
          function pump() {
            return reader.read().then(function (chunk) {
              if (chunk.done) return;
              buf += decoder.decode(chunk.value, { stream: true });
              var i;
              while ((i = buf.indexOf('\n\n')) >= 0) {
                var block = buf.slice(0, i);
                buf = buf.slice(i + 2);
                var type = 'message', data = '';
                block.split('\n').forEach(function (l) {
                  if (l.indexOf('event:') === 0) type = l.slice(6).trim();
                  else if (l.indexOf('data:') === 0) data += l.slice(5).trim();
                });
                try { onEvent(type, JSON.parse(data || '{}')); } catch (err) {}
              }
              return pump();
            });
          }
          return pump();
        })
        .catch(function (e) {
          if (e && e.name === 'AbortError') {
            if (!answer) r.remove();
            else answer += '\n\n*(đã dừng)*';
            return;
          }
          fail('Mất kết nối. Kiểm tra mạng rồi thử lại.', true);
        })
        .then(function () {
          if (frame) cancelAnimationFrame(frame);
          bubble.classList.remove('cursor');
          if (answer) {
            bubble.innerHTML = md(answer);
            var m = { role: 'bot', text: answer, ts: Date.now(), id: messageId, next: next };
            history.push(m);
            save();
            r.querySelector('.t').textContent = time(m.ts);
            addCopy(r, function () { return m.text; });
            addFeedback(r, m);
            if (!failed) showFollowUps(next);
            if (!isOpen) badge.classList.add('on');
          } else if (!failed && r.isConnected) r.remove();
          setBusy(false);
          controller = null;
          // Lấy ngay phản hồi của nhân viên nếu họ vừa trả lời, thay vì chờ
          // vòng polling tiếp theo. Tin nhắn đồng bộ được render tĩnh trong renderAll.
          syncConversation();
          scroll(false);
          if (isOpen) input.focus();
        });
    }

    window.GSTChat = {
      open: function () { setOpen(true); },
      close: function () { setOpen(false); },
      toggle: function () { setOpen(!isOpen); },
      ask: function (q) { submit(q); }
    };
    if (START_OPEN) setOpen(true);
  }
})();
