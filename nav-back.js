// Phone back: history for the system back button, and an edge swipe that closes chat.
// Loaded before app.js / demo.js. Does not touch the URL while Google sign-in is returning.
(function () {
  var EDGE = 32;
  var LOCK = 12;
  var api = null;
  var popping = false;
  var swipeBound = false;
  var drag = null;

  function oauthBusy() {
    var q = (location.search || "") + "&" + String(location.hash || "").replace(/^#/, "");
    return /(?:^|[?&])(code|access_token|error|error_description)=/.test(q);
  }

  function here() {
    return location.pathname + location.search + location.hash;
  }

  function state() {
    var s = history.state;
    return s && s.mk ? s : null;
  }

  function push(st) {
    if (oauthBusy()) return;
    history.pushState(st, "", here());
  }

  function replace(st) {
    if (oauthBusy()) return;
    history.replaceState(st, "", here());
  }

  function reduceMotion() {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  function phoneLayout() {
    return window.matchMedia("(max-width: 899px)").matches;
  }

  function coarsePointer() {
    return window.matchMedia("(pointer: coarse)").matches || navigator.maxTouchPoints > 0;
  }

  function chatEl() {
    return document.getElementById("v-chat");
  }

  function clearSwipeStyles() {
    var chat = chatEl();
    document.body.classList.remove("is-chat-swipe", "is-chat-swipe-snap");
    document.body.style.removeProperty("--swipe-x");
    if (chat) {
      chat.style.transform = "";
      chat.style.transition = "";
    }
  }

  function setSwipeX(x) {
    var chat = chatEl();
    var px = Math.max(0, x);
    document.body.style.setProperty("--swipe-x", px + "px");
    if (chat) chat.style.transform = "translateX(" + px + "px)";
  }

  function finishClose() {
    clearSwipeStyles();
    if (!api || !api.isChat()) return;
    var st = state();
    if (st && st.mk === "chat") history.back();
    else api.closeChat();
  }

  function snapBack() {
    var chat = chatEl();
    if (!chat || reduceMotion()) {
      clearSwipeStyles();
      return;
    }
    document.body.classList.add("is-chat-swipe-snap");
    chat.style.transition = "transform 0.2s ease-out";
    setSwipeX(0);
    window.setTimeout(clearSwipeStyles, 220);
  }

  function canSwipe() {
    if (!api || !api.isChat() || !phoneLayout() || !coarsePointer()) return false;
    if (document.documentElement.classList.contains("mk-boot")) return false;
    if (api.topOverlay()) return false;
    if (document.body.classList.contains("is-chat-swipe-snap")) return false;
    return true;
  }

  function onTouchStart(e) {
    if (!canSwipe() || e.touches.length !== 1) return;
    var t = e.touches[0];
    if (t.clientX > EDGE) return;
    var el = e.target;
    if (el && el.closest && el.closest("input, textarea, select, [contenteditable='true']")) return;
    drag = {
      x0: t.clientX,
      y0: t.clientY,
      x: t.clientX,
      y: t.clientY,
      t0: Date.now(),
      locked: false,
      dead: false
    };
  }

  function onTouchMove(e) {
    if (!drag || drag.dead || e.touches.length !== 1) return;
    var t = e.touches[0];
    var dx = t.clientX - drag.x0;
    var dy = t.clientY - drag.y0;
    drag.x = t.clientX;
    drag.y = t.clientY;
    if (!drag.locked) {
      if (Math.abs(dy) > LOCK && Math.abs(dy) >= Math.abs(dx)) {
        drag.dead = true;
        return;
      }
      if (dx > LOCK && dx > Math.abs(dy) * 1.15) {
        drag.locked = true;
        if (api.prepareMatches) api.prepareMatches();
        document.body.classList.add("is-chat-swipe");
        var chat = chatEl();
        if (chat) chat.style.transition = "none";
      } else {
        return;
      }
    }
    if (e.cancelable) e.preventDefault();
    if (!reduceMotion()) setSwipeX(dx);
  }

  function onTouchEnd() {
    if (!drag) return;
    var started = drag;
    drag = null;
    if (!started.locked || started.dead) {
      if (document.body.classList.contains("is-chat-swipe")) snapBack();
      return;
    }
    var dx = Math.max(0, started.x - started.x0);
    var dt = Math.max(1, Date.now() - started.t0);
    var width = Math.max(1, window.innerWidth);
    var flick = dx > 72 && dx / dt > 0.45;
    var far = dx > width * 0.34;
    if (!(flick || far) || !api.isChat()) {
      snapBack();
      return;
    }
    if (reduceMotion()) {
      finishClose();
      return;
    }
    var chat = chatEl();
    document.body.classList.add("is-chat-swipe-snap");
    if (chat) chat.style.transition = "transform 0.2s ease-out";
    setSwipeX(width);
    window.setTimeout(finishClose, 200);
  }

  function bindSwipe() {
    if (swipeBound) return;
    swipeBound = true;
    document.addEventListener("touchstart", onTouchStart, { passive: true });
    document.addEventListener("touchmove", onTouchMove, { passive: false });
    document.addEventListener("touchend", onTouchEnd, { passive: true });
    document.addEventListener("touchcancel", onTouchEnd, { passive: true });
  }

  function onPop() {
    if (!api) return;
    popping = true;
    try {
      clearSwipeStyles();
      drag = null;
      var st = state();
      var overlay = api.topOverlay();
      if (overlay) {
        var keep = st && st.mk === "overlay" && st.id === overlay;
        if (!keep) {
          if (overlay === "o-safety") {
            push({ mk: "overlay", id: "o-safety", chat: api.isChat() ? api.chatKey() : null });
          } else {
            api.closeOverlay(overlay);
          }
        }
      }
      overlay = api.topOverlay();
      if (api.isChat()) {
        var stay = st && (st.mk === "chat" || (st.mk === "overlay" && st.chat != null));
        if (!stay && !overlay) api.closeChat();
      } else if (st && st.mk === "chat" && st.key != null && api.reopenChat) {
        api.reopenChat(st.key);
      }
    } finally {
      popping = false;
    }
  }

  window.MK_NAV = {
    bind: function (handlers) {
      api = handlers;
      bindSwipe();
    },
    afterShow: function (view) {
      if (!api || oauthBusy() || popping) return;
      var st = state();
      if (view === "chat") {
        var key = api.chatKey();
        if (st && st.mk === "chat") {
          if (key != null && st.key !== key) replace({ mk: "chat", key: key });
        } else if (st && st.mk === "overlay") {
          replace({ mk: "chat", key: key });
        } else {
          if (!st) replace({ mk: "app" });
          push({ mk: "chat", key: key });
        }
        return;
      }
      if (view === "welcome" || view === "setup" || view === "boot") {
        if (st && st.mk !== "app") replace({ mk: "app" });
        return;
      }
      if (!st) {
        replace({ mk: "app" });
        return;
      }
      if (st.mk === "chat" || st.mk === "overlay") replace({ mk: "app" });
    },
    overlayOpened: function (id) {
      if (!api || popping || oauthBusy()) return;
      var st = state();
      var next = { mk: "overlay", id: id, chat: api.isChat() ? api.chatKey() : null };
      if (st && st.mk === "overlay" && st.id === id) return;
      if (st && st.mk === "overlay") replace(next);
      else push(next);
    },
    overlayClosed: function (id) {
      if (popping || oauthBusy()) return;
      var st = state();
      if (st && st.mk === "overlay" && (!id || st.id === id)) history.back();
    },
    requestCloseChat: function () {
      if (!api) return;
      var st = state();
      if (st && st.mk === "chat") history.back();
      else api.closeChat();
    },
    popping: function () {
      return popping;
    }
  };

  window.addEventListener("popstate", onPop);
})();
