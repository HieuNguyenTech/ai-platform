/*! GST AI chat widget. Nhúng: <script src="https://<platform>/widget.js" data-bot="<slug>" data-key="<pk_...>" defer></script> */
(function () {
  'use strict';
  var script = document.currentScript;
  if (!script || window.__gstChatLoaded) return;
  window.__gstChatLoaded = true;

  var BOT = (script.getAttribute('data-bot') || '').replace(/\s+/g, '');
  var KEY = (script.getAttribute('data-key') || '').replace(/\s+/g, '');
  var API = (script.getAttribute('data-api') || new URL(script.src).origin).replace(/\/+$/, '');
  if (!BOT || !KEY) return console.warn('[gst-chat] thiếu data-bot hoặc data-key');

  var BASE = API + '/api/v1/chat/' + encodeURIComponent(BOT);
  var store = {
    get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) {} }
  };
  var CONV_KEY = 'gstchat:' + BOT + ':conv';
  var uid = store.get('gstchat:uid');
  if (!uid) {
    uid = 'w-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
    store.set('gstchat:uid', uid);
  }

  function esc(s) {
    return s.replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  /** Markdown tối giản: **đậm**, `code`, link, xuống dòng. */
  function render(text) {
    return esc(text)
      .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
      .replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2" target="_blank" rel="noopener noreferrer">$2</a>')
      .replace(/\n/g, '<br>');
  }

  fetch(BASE + '/config', { headers: { 'x-widget-key': KEY } })
    .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .then(mount)
    .catch(function (e) { console.warn('[gst-chat] không tải được cấu hình chatbot:', e.message); });

  function mount(cfg) {
    var color = cfg.color || '#16a34a';
    var side = cfg.position === 'left' ? 'left' : 'right';
    var host = document.createElement('div');
    host.setAttribute('data-gst-chat', BOT);
    document.body.appendChild(host);
    var root = host.attachShadow({ mode: 'open' });
    root.innerHTML =
      '<style>' +
      ':host{all:initial}*{box-sizing:border-box;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}' +
      '.btn{position:fixed;bottom:20px;' + side + ':20px;width:56px;height:56px;border-radius:50%;border:0;background:' + color + ';color:#fff;cursor:pointer;box-shadow:0 6px 20px rgba(0,0,0,.2);display:flex;align-items:center;justify-content:center;z-index:2147483646}' +
      '.btn svg{width:26px;height:26px}' +
      '.panel{position:fixed;bottom:88px;' + side + ':20px;width:370px;height:560px;max-height:calc(100vh - 110px);background:#fff;border-radius:16px;box-shadow:0 12px 40px rgba(0,0,0,.22);display:none;flex-direction:column;overflow:hidden;z-index:2147483647;color:#111;font-size:14px}' +
      '.panel.open{display:flex}' +
      '.head{background:' + color + ';color:#fff;padding:14px 16px;display:flex;align-items:center;gap:8px}' +
      '.head b{flex:1;font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
      '.icon{background:transparent;border:0;color:#fff;cursor:pointer;padding:4px;border-radius:6px;font-size:12px;opacity:.9}.icon:hover{background:rgba(255,255,255,.18)}' +
      '.list{flex:1;overflow-y:auto;padding:16px;display:flex;flex-direction:column;gap:10px;background:#f7f7f8}' +
      '.msg{max-width:85%;padding:9px 12px;border-radius:14px;line-height:1.5;word-wrap:break-word;white-space:normal}' +
      '.bot{align-self:flex-start;background:#fff;border:1px solid #e6e6e9;border-bottom-left-radius:4px}' +
      '.me{align-self:flex-end;background:' + color + ';color:#fff;border-bottom-right-radius:4px}' +
      '.err{align-self:center;color:#b91c1c;font-size:12px}' +
      '.msg a{color:inherit;text-decoration:underline}.msg code{background:rgba(0,0,0,.06);padding:0 4px;border-radius:4px}' +
      '.dots span{display:inline-block;width:6px;height:6px;margin:0 2px;border-radius:50%;background:#999;animation:b 1s infinite}' +
      '.dots span:nth-child(2){animation-delay:.15s}.dots span:nth-child(3){animation-delay:.3s}' +
      '@keyframes b{0%,80%,100%{opacity:.3}40%{opacity:1}}' +
      'form{display:flex;gap:8px;padding:10px;border-top:1px solid #eee;background:#fff}' +
      'textarea{flex:1;resize:none;border:1px solid #ddd;border-radius:10px;padding:9px 10px;font-size:14px;max-height:110px;outline:none;color:#111;background:#fff}' +
      'textarea:focus{border-color:' + color + '}' +
      '.send{border:0;background:' + color + ';color:#fff;border-radius:10px;padding:0 14px;cursor:pointer;font-weight:600}.send:disabled{opacity:.5;cursor:default}' +
      '@media (max-width:480px){.panel{inset:0;width:auto;height:auto;max-height:none;border-radius:0}}' +
      '</style>' +
      '<button class="btn" aria-label="Mở chat"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg></button>' +
      '<div class="panel" role="dialog"><div class="head"><b></b><button class="icon new" title="Cuộc trò chuyện mới">Mới</button><button class="icon close" aria-label="Đóng">✕</button></div>' +
      '<div class="list" aria-live="polite"></div>' +
      '<form><textarea rows="1"></textarea><button class="send" type="submit">Gửi</button></form></div>';

    var $ = function (s) { return root.querySelector(s); };
    var panel = $('.panel'), list = $('.list'), input = $('textarea'), send = $('.send');
    $('.head b').textContent = cfg.title || 'Trợ lý';
    input.placeholder = cfg.placeholder || 'Nhập câu hỏi…';
    var busy = false;

    function add(cls, html) {
      var el = document.createElement('div');
      el.className = 'msg ' + cls;
      el.innerHTML = html;
      list.appendChild(el);
      list.scrollTop = list.scrollHeight;
      return el;
    }
    function greet() {
      list.innerHTML = '';
      if (cfg.greeting) add('bot', render(cfg.greeting));
    }
    greet();

    $('.btn').onclick = function () {
      panel.classList.toggle('open');
      if (panel.classList.contains('open')) input.focus();
    };
    $('.close').onclick = function () { panel.classList.remove('open'); };
    $('.new').onclick = function () { if (!busy) { store.set(CONV_KEY, null); greet(); } };
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('form').requestSubmit(); }
    });
    input.addEventListener('input', function () {
      input.style.height = 'auto';
      input.style.height = Math.min(input.scrollHeight, 110) + 'px';
    });

    $('form').onsubmit = function (e) {
      e.preventDefault();
      var text = input.value.trim();
      if (!text || busy) return;
      input.value = '';
      input.style.height = 'auto';
      add('me', render(text));
      ask(text);
    };

    function ask(text) {
      busy = true;
      send.disabled = true;
      var bubble = add('bot', '<span class="dots"><span></span><span></span><span></span></span>');
      var answer = '';
      var failed = false;
      function fail(msg) {
        failed = true;
        if (!answer) bubble.remove();
        add('err', esc(msg));
      }
      fetch(BASE, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-widget-key': KEY },
        body: JSON.stringify({ message: text, conversationId: store.get(CONV_KEY) || undefined, user: uid })
      })
        .then(function (res) {
          if (!res.ok) {
            return res.json().catch(function () { return {}; }).then(function (j) {
              fail(res.status === 429 ? 'Bạn gửi quá nhanh, vui lòng đợi một chút.' : (j.message || 'Không gửi được, vui lòng thử lại.'));
            });
          }
          var reader = res.body.getReader();
          var decoder = new TextDecoder();
          var buf = '';
          function onEvent(type, data) {
            if (type === 'start' || type === 'done') store.set(CONV_KEY, data.conversationId);
            else if (type === 'delta' || type === 'replace') {
              answer = type === 'delta' ? answer + data.text : data.text;
              bubble.innerHTML = render(answer);
              list.scrollTop = list.scrollHeight;
            } else if (type === 'error') fail(data.message || 'Có lỗi xảy ra.');
          }
          function pump() {
            return reader.read().then(function (r) {
              if (r.done) return;
              buf += decoder.decode(r.value, { stream: true });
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
        .catch(function () { fail('Mất kết nối, vui lòng thử lại.'); })
        .then(function () {
          if (!failed && !answer) bubble.remove();
          busy = false;
          send.disabled = false;
          input.focus();
        });
    }
  }
})();
