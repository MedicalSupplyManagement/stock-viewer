/* live-panel.js — แผงเรียลไทม์ของ stock_viewer (แยกไฟล์ ไม่ยัดลง index.html ทั้งก้อน)
   หน้าที่:
   1) แสดงแถบสถานะ + ปุ่ม "เปิด/ปิดเรียลไทม์" (ต้องใส่ PIN) — ปุ่มนี้สั่งให้ Delphi เริ่ม/หยุดส่ง
   2) ขณะแท็บเปิดอยู่ ถามสถานะจาก Worker เป็นระยะ ถ้ามีชุดใหม่กว่า Cloud ก็แสดงแทน "ทั้งชุด"
      - หนึ่งชุด = คลัง + การจ่ายผู้ป่วย (HOSxP) เวลาเดียวกันครบทุกส่วน ไม่ผสมทีละส่วนกับ Cloud
      - ชุดไม่ครบหรือโหลดพลาดแม้ส่วนเดียว = ไม่ใช้เลย คงชุดเดิมไว้
      - ปิดสวิตช์ = หยุดรับของใหม่ แต่ไม่ย้อนไปแสดงของที่เก่ากว่า
   ความปลอดภัย: หน้าเว็บคุยกับ Worker เท่านั้น ไม่เคยคุยกับเครื่อง PC · PIN ไม่ถูกเก็บถาวร (เก็บใน sessionStorage ของแท็บนี้เท่านั้น)
   ต้องมีตัวแปรของหน้าหลักให้ใช้: snap, setSnap, $, esc */
(function () {
  "use strict";
  // ที่อยู่ Worker — แก้ที่นี่หลังติดตั้งจริง (หรือสั่งในคอนโซล: svLive.setUrl("https://...") แล้วรีเฟรช)
  var DEFAULT_URL = "https://ia007-live.musicday1000.workers.dev";
  var POLL_MS = 20000;          // ถามสถานะทุก 20 วินาทีเมื่อแท็บมองเห็นอยู่
  var SECTIONS = ["lots", "pending", "pending_po", "sub", "po", "warehouses", "info", "draws", "sc", "rq", "ct", "dq", "disp", "dsum", "dcat"];
  var EXTRA = "today";          // จ่ายวันนี้: โปรแกรมส่งรุ่นก่อนไม่มี ชุดยังใช้ได้แต่ไม่แสดงแถบนี้

  var url = DEFAULT_URL;
  try { url = localStorage.getItem("sv_live_url") || DEFAULT_URL; } catch (e) {}
  url = String(url).replace(/\/+$/, "");
  if (!/^https:\/\//i.test(url)) return;   // ไม่ได้ตั้งที่อยู่ที่ปลอดภัย = ไม่แสดงแผงเลย

  var st = null;               // สถานะล่าสุดจาก /api/state
  var have = null;             // ชุด API ที่โหลดครบแล้ว: {t, parts:{name:{hash,data}}} (จำไว้ในเครื่องด้วย)
  var loading = false;
  var timer = null, busy = false, errMsg = "";
  var base = null;             // ชุดจากคลาวด์ตามที่หน้าหลักโหลดมา (ไม่แก้ไข)
  var orig = null, shown = "";
  var used = false;
  var bar, btn, lbl, lastH = -1;
  var badge = null, menu = null;
  // ปุ่ม API: โลโก้สายฟ้าของ T ตัดเปลวไฟออกแล้ว (ฝังในไฟล์ ไม่ต้องอัปโหลดรูปแยก)
  var ICON = '<i class="ic"><img alt="" src="data:image/png;base64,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"></i>';

  function getPin() { try { return sessionStorage.getItem("sv_live_pin") || ""; } catch (e) { return ""; } }
  function setPin(v) { try { if (v) sessionStorage.setItem("sv_live_pin", v); else sessionStorage.removeItem("sv_live_pin"); } catch (e) {} }

  function ago(sec) {
    if (!sec) return "ยังไม่เคย";
    var d = Math.max(0, Math.round(Date.now() / 1000 - sec));
    if (d < 60) return d + " วินาทีที่แล้ว";
    if (d < 3600) return Math.round(d / 60) + " นาทีที่แล้ว";
    if (d < 86400) return Math.round(d / 3600) + " ชั่วโมงที่แล้ว";
    return Math.round(d / 86400) + " วันที่แล้ว";
  }

  // ข้อมูลให้บรรทัดเวลาใต้ชื่อแอป (หน้าหลักเป็นคนวาด) · เวลาเดียวของทั้งชุด
  function info() {
    var on = !!(st && st.live), t = setTime();
    return {
      used: used, t: used ? have.t : 0,
      on: on, online: !st || !!st.senderOnline, err: errMsg, loading: loading,
      cloudT: base && base.fetched_at ? base.fetched_at : "", cloudHx: base && base.disp_fetched_at ? base.disp_fetched_at : "",
      // เพิ่งเปิดสวิตช์ เครื่องส่งกำลังดึงชุดแรก
      first: on && !errMsg && (!t || t < (st.liveChangedAt || 0)),
      waitT: st && !on && !errMsg && !loading && fresh() ? t : 0
    };
  }

  // เวลาของชุด API ที่ควรกดโหลด · 0 = ไม่มี หรือ Cloud ใหม่กว่า (หน้าหลักเป็นคนเทียบ ป้าย "ใหม่" จึงขึ้นปุ่มเดียว)
  function waitNow() {
    var w = info().waitT;
    return w && (typeof window.apiIsNew !== "function" || window.apiIsNew()) ? w : 0;
  }
  function showBadge() { if (badge) badge.hidden = !waitNow(); }

  function paint() {
    if (!bar) return;
    var on = !!(st && st.live);
    bar.className = errMsg ? "err" : on ? "on" : "off";
    lbl.textContent = on && !errMsg ? "API ON" : "API OFF";
    btn.setAttribute("aria-label", on ? "ปิดเรียลไทม์" : "เปิดเรียลไทม์");
    btn.setAttribute("aria-pressed", on ? "true" : "false");
    btn.title = on ? "ปิดเรียลไทม์" : "เปิดเรียลไทม์";
    btn.disabled = busy;
    // ปิดสวิตช์อยู่แต่มีข้อมูล API ใหม่กว่า = ป้าย "ใหม่" ที่ปุ่ม (กติกาเดียวกับปุ่ม Cloud)
    showBadge();
    if (typeof window.renderAsOf === "function") window.renderAsOf();
    // ส่วนหัวสูงเปลี่ยน ให้หน้าหลักคำนวณตำแหน่งแถบเมนูใหม่
    var head = document.getElementById("hd");
    if (head && head.offsetHeight !== lastH) { lastH = head.offsetHeight; if (typeof window.fixHeader === "function") window.fixHeader(); }
  }

  function api(path, opt) {
    return fetch(url + path, opt || {}).then(function (r) {
      if (!r.ok && r.status !== 304) {
        return r.text().then(function (t) { var e = new Error("HTTP " + r.status); e.status = r.status; e.body = t; throw e; });
      }
      return r;
    });
  }

  // เวลาของชุดบนตัวกลาง · 0 = ยังไม่ครบทุกส่วนหรือเวลาไม่ตรงกัน จึงไม่ใช้
  function setTime() {
    var s = st && st.sections, t = 0, i, x;
    if (!s) return 0;
    for (i = 0; i < SECTIONS.length; i++) {
      x = s[SECTIONS[i]];
      if (!x || (t && x.checked !== t)) return 0;
      t = x.checked;
    }
    return t;
  }
  // ส่วนทั้งหมดของชุดบนตัวกลาง (รวมจ่ายวันนี้ ถ้ามากับชุดเดียวกัน)
  function names() {
    var x = st.sections[EXTRA];
    return x && x.checked === setTime() ? SECTIONS.concat(EXTRA) : SECTIONS;
  }
  function newer(t) {
    var cloud = base && base.fetched_at ? Date.parse(base.fetched_at) : 0;
    return !!t && (!cloud || t * 1000 > cloud);
  }
  function changed() {
    return names().filter(function (n) { return !(have && have.parts[n] && have.parts[n].hash === st.sections[n].hash); });
  }
  // ชุดที่มีอยู่มีจ่ายวันนี้ แต่ชุดใหม่ไม่มี: ต้องเปลี่ยนชุด ไม่ให้ยอดเก่าค้าง
  function dropped() { return !!(have && have.parts[EXTRA] && names() === SECTIONS); }
  // มีชุดครบที่ใหม่กว่า Cloud และเครื่องนี้ยังไม่ได้โหลด
  function fresh() { return newer(setTime()) && (changed().length > 0 || dropped()); }

  // จำชุด API ที่โหลดแล้วไว้ในเครื่อง ปิดแอปแล้วเปิดใหม่ยังอยู่ (เปิดไม่ได้ก็แค่ไม่จำ)
  function store(mode, fn) {
    try {
      var rq = indexedDB.open("sv_live", 1);
      rq.onupgradeneeded = function () { rq.result.createObjectStore("kv"); };
      rq.onsuccess = function () {
        var db = rq.result, tx = db.transaction("kv", mode);
        fn(tx.objectStore("kv"));
        tx.oncomplete = tx.onabort = function () { db.close(); };
      };
    } catch (e) {}
  }
  function save() { store("readwrite", function (s) { s.put(have, "set"); s.delete("have"); }); }
  function restore() {
    store("readonly", function (s) {
      var g = s.get("set");
      g.onsuccess = function () {
        var r = g.result;
        if (!have && r && r.t && r.parts && SECTIONS.every(function (n) { return r.parts[n]; })) have = r;
        applyAll(); paint();
      };
    });
  }

  // เลือกทั้งชุด: ชุด API ถ้าใหม่กว่า ไม่อย่างนั้นชุด Cloud (สร้างออบเจกต์ใหม่ ไม่แตะชุด Cloud)
  function merge() {
    used = !!have && newer(have.t);
    if (!used) return { data: base, key: "cloud:" + (base ? base.fetched_at : ""), extra: null };
    var out = {}, k, at = new Date(have.t * 1000).toISOString();
    for (k in base) out[k] = base[k];
    SECTIONS.forEach(function (n) { if (n !== "dsum" && n !== "dcat") out[n] = have.parts[n].data; });
    out[EXTRA] = have.parts[EXTRA] ? have.parts[EXTRA].data : null;
    out.fetched_at = out.disp_fetched_at = at;
    return {
      data: out, extra: { dsum: have.parts.dsum.data, dcat: have.parts.dcat.data },
      key: "api:" + SECTIONS.map(function (n) { return have.parts[n].hash; }).join(",") + "," + (have.parts[EXTRA] ? have.parts[EXTRA].hash : "-")
    };
  }

  function applyAll() {
    if (!orig) return;
    var m = merge();
    if (!m.data) return;
    if (m.key === shown) {   // เนื้อหาเดิม แค่ตรวจใหม่: เลื่อนเวลาโดยไม่วาดตารางใหม่
      if (used && typeof snap !== "undefined" && snap) snap.fetched_at = snap.disp_fetched_at = m.data.fetched_at;
      return;
    }
    shown = m.key;
    show(m, m.data);
  }
  function show(m, data) {
    if (window.useApiExtra) window.useApiExtra(m.extra);
    var r = orig(data);
    if (typeof openId !== "undefined" && openId && window.renderInfo) window.renderInfo();
    return r;
  }

  // โหลดให้ครบทุกส่วนก่อน แล้วค่อยเปลี่ยนพร้อมกัน ส่วนไหนพลาดก็คงชุดเดิมไว้ทั้งชุด
  function pull() {
    var t = setTime(), sec = st && st.sections, got = {};
    if (!newer(t)) return Promise.resolve();
    var all = names();
    var jobs = changed().map(function (n) {
      var s = sec[n];
      // ใส่ ?h= ให้ URL ต่างกันทุกเวอร์ชัน กันแคชของเบราว์เซอร์/service worker คืนของเก่า
      return api("/api/data/" + n + "?h=" + s.hash, { cache: "no-store" }).then(function (r) {
        var tag = r.headers.get("ETag");
        if (tag && tag.indexOf(s.hash) < 0) throw new Error("ชุดข้อมูลเปลี่ยนระหว่างโหลด");
        return r.json();
      }).then(function (d) { got[n] = { hash: s.hash, data: d }; });
    });
    return Promise.all(jobs).then(function () {
      if (have && have.t === t && !jobs.length) return;
      var parts = {};
      all.forEach(function (n) { parts[n] = got[n] || have.parts[n]; });
      have = { t: t, parts: parts };
      save();
      applyAll();
    });
  }

  // สวิตช์ปิดอยู่ แต่ทั้งชุดเนื้อหาเท่าเดิมและถูกตรวจใหม่ ให้เลื่อนเวลาตาม
  function touch() {
    var t = setTime();
    if (have && t > have.t && !changed().length && !dropped()) { have.t = t; save(); }
    applyAll();
  }

  function tapLoad() {
    if (busy || !st || st.live || !fresh()) return;
    busy = true; loading = true; paint();
    pull().then(function () { busy = false; loading = false; paint(); }, function () {
      busy = false; loading = false; paint();
      window.alert("โหลดข้อมูล API ไม่สำเร็จ ยังใช้ชุดเดิมอยู่ แตะใหม่อีกครั้งได้ค่ะ");
    });
  }

  function poll() {
    if (busy || document.hidden) return;
    busy = true; paint();
    api("/api/state?t=" + Date.now(), { cache: "no-store" }).then(function (r) { return r.json(); })
      .then(function (s) { st = s; errMsg = ""; touch(); return st.live ? pull() : null; })
      .catch(function (e) { errMsg = e && e.message ? e.message : "ผิดพลาด"; })
      .then(function () { busy = false; paint(); });
  }

  function toggle() {
    if (!st) { poll(); return; }
    var want = !st.live;
    var pin = getPin();
    if (!pin) pin = window.prompt("ใส่ PIN เพื่อ" + (want ? "เปิด" : "ปิด") + "เรียลไทม์") || "";
    if (!pin) return;
    busy = true; paint();
    api("/api/switch", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Pin": pin },
      body: JSON.stringify({ live: want })
    }).then(function () {
      setPin(pin); errMsg = "";
      var tm = used ? new Date(have.t * 1000) : null;
      if (typeof showMsg === "function") showMsg("info", want ? "เปิด API แล้ว · รอชุดใหม่ราว 2–3 นาที" :
        "ปิด API แล้ว" + (tm ? " · ตัวเลขหยุดที่ " + p2(tm.getHours()) + ":" + p2(tm.getMinutes()) : ""));
    })
      .catch(function (e) {
        setPin("");
        if (e.status === 401) window.alert("PIN ไม่ถูกต้อง");
        else if (e.status === 429) window.alert("ใส่ PIN ผิดหลายครั้ง ระบบล็อกชั่วคราว ลองใหม่ภายหลัง");
        else errMsg = e.message || "ผิดพลาด";
      })
      .then(function () { busy = false; poll(); });
  }

  function p2(n) { return (n < 10 ? "0" : "") + n; }
  function closeMenu() { if (menu) { menu.parentNode.removeChild(menu); menu = null; } }
  // ถ้าระบบกำลังถามสถานะอยู่ ให้รอแล้วค่อยทำ ไม่ให้การกดหายไปเฉยๆ
  function whenIdle(fn) { if (busy) setTimeout(function () { whenIdle(fn); }, 200); else fn(); }
  function press() {
    if (menu) { closeMenu(); return; }
    var w = waitNow();
    if (!w) { toggle(); return; }
    var d = new Date(w * 1000);
    menu = document.createElement("div");
    menu.id = "apimenu";
    menu.setAttribute("role", "menu");
    menu.innerHTML = '<button type="button" class="m1" role="menuitem">⬇ อัปเดต API ' + p2(d.getHours()) + ":" + p2(d.getMinutes()) +
      '<small>โหลดครั้งเดียว เฉพาะเครื่องนี้</small></button><button type="button" class="m2" role="menuitem">เปิดเรียลไทม์ (ใส่ PIN)<small>มีผลกับทุกคน</small></button>';
    menu.querySelector(".m1").onclick = function () { closeMenu(); whenIdle(tapLoad); };
    menu.querySelector(".m2").onclick = function () { closeMenu(); whenIdle(toggle); };
    document.body.appendChild(menu);
    var r = btn.getBoundingClientRect(), z = parseFloat(document.documentElement.style.zoom) || 1;
    var left = Math.min(r.left / z, window.innerWidth / z - menu.offsetWidth - 8);
    menu.style.left = Math.max(8, left) + window.pageXOffset + "px";
    menu.style.top = r.bottom / z + window.pageYOffset + 6 + "px";
  }
  document.addEventListener("click", function (e) { if (menu && !menu.contains(e.target) && !btn.contains(e.target)) closeMenu(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeMenu(); });

  function start() {
    clearInterval(timer);
    timer = setInterval(poll, POLL_MS);
    poll();
  }

  // วางปุ่ม API ในแถวเดียวกับปุ่ม Cloud
  function build() {
    var css = document.createElement("style");
    css.textContent =
      "#livebar{display:flex;flex:0 0 46px;justify-content:center}" +
      "#livebar button{width:46px;display:flex;flex-direction:column;align-items:center;gap:2px;padding:0;border:0;background:none;color:#fff;font:inherit;font-size:10px;font-weight:700;line-height:1.3;white-space:nowrap;cursor:pointer}" +
      // ปิด = รูปต้นฉบับ · เปิด = สายฟ้าแสงขาว + วงแสงแดงนวลรอบปุ่ม (แบบปุ่ม Auto)
      "#livebar .ic{display:flex;align-items:center;justify-content:center;width:40px;height:40px;margin:0;box-sizing:border-box;border-radius:50%;border:1.5px solid rgba(255,255,255,.55);background:rgba(255,255,255,.3);transition:box-shadow .25s,background .25s,border-color .25s}" +
      "#livebar img{height:34px;width:auto;display:block}" +
      "#livebar.on .ic{border:2px solid #ff3b47;background:radial-gradient(circle,#f0ddcc 0%,#dfb3a0 52%,#c2555a 100%);box-shadow:0 0 6px 2px rgba(255,60,75,.7),0 0 13px 5px rgba(255,43,61,.38)}" +
      "html.dk #livebar.on .ic{background:radial-gradient(circle,#cdb6a6 0%,#ad8075 52%,#833a40 100%);box-shadow:0 0 6px 2px rgba(255,50,66,.6),0 0 12px 4px rgba(255,43,61,.3)}" +
      "#livebar button:active .ic{transform:scale(.94)}" +
      "#livebar button:disabled{opacity:.6;cursor:default}" +
      "#livebar button{position:relative}" +
      "#livebar .nb{position:absolute;top:-6px;right:-8px;background:#ffc53d;color:#3a2a00;font-size:10px;padding:1px 6px;border-radius:9px}" +
      "#livebar .nb[hidden]{display:none}" +
      "#apimenu{position:absolute;z-index:999;width:220px;box-sizing:border-box;padding:7px;border-radius:12px;background:#fff;box-shadow:0 6px 20px rgba(0,0,0,.35)}" +
      "#apimenu button{display:block;width:100%;box-sizing:border-box;padding:8px;border-radius:8px;border:1.5px solid #0f766e;font:inherit;font-size:13px;font-weight:700;cursor:pointer}" +
      "#apimenu small{display:block;font-size:10px;font-weight:400;opacity:.85}" +
      "#apimenu .m1{background:#0f766e;color:#fff}#apimenu .m2{background:#fff;color:#0f3d39;margin-top:6px}" +
      "html.dk #apimenu{background:#2a2e33}html.dk #apimenu .m2{background:#2a2e33;color:#e6f2f0}";
    document.head.appendChild(css);
    bar = document.createElement("div");
    bar.id = "livebar";
    bar.innerHTML = '<button type="button">' + ICON + '<span></span></button>';
    btn = bar.firstChild; lbl = btn.lastChild;
    btn.addEventListener("click", press);
    badge = document.createElement("b");
    badge.className = "nb"; badge.textContent = "ใหม่"; badge.hidden = true;
    btn.appendChild(badge);
    var cloud = document.getElementById("btnUpd");
    if (cloud) cloud.parentNode.insertBefore(bar, cloud.nextSibling);
    else (document.getElementById("hd") || document.body).appendChild(bar);
    paint();
  }

  // ดักตอนหน้าหลักโหลดชุดคลาวด์ (setSnap) เพื่อจำชุดคลาวด์ไว้ แล้ววางส่วนที่ใหม่กว่าทับก่อนวาดครั้งเดียว
  function hook() {
    if (typeof window.setSnap !== "function" || orig) return;
    orig = window.setSnap;
    window.setSnap = function (s) {
      base = s;
      var m = merge();
      shown = m.key;
      var r = show(m, m.data || s);
      paint();
      return r;
    };
    if (typeof snap !== "undefined" && snap) base = snap;
  }

  document.addEventListener("visibilitychange", function () { if (!document.hidden) poll(); });
  setInterval(paint, 10000);   // ให้ข้อความ "x นาทีที่แล้ว" เดินต่อโดยไม่ต้องถามเซิร์ฟเวอร์
  window.svLive = {
    setUrl: function (u) { try { localStorage.setItem("sv_live_url", u); } catch (e) {} },
    poll: poll,
    info: info,
    tapLoad: tapLoad,
    badge: showBadge
  };
  function init() { build(); hook(); restore(); start(); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
