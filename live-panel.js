/* live-panel.js — แผงเรียลไทม์ของ stock_viewer (แยกไฟล์ ไม่ยัดลง index.html ทั้งก้อน)
   หน้าที่:
   1) แสดงแถบสถานะ + ปุ่ม API (รับ/หยุดรับ เฉพาะเครื่องนี้ ไม่มี PIN) + ปุ่ม CF (สั่งตัวส่งพัก/ทำงาน มีผลทุกคน ต้องใส่ PIN)
   2) ขณะแท็บเปิดอยู่ ถามสถานะจาก Worker เป็นระยะ ถ้ามีชุดใหม่กว่า Cloud ก็แสดงแทน "ทั้งชุด"
      - หนึ่งชุด = คลัง + การจ่ายผู้ป่วย (HOSxP) เวลาเดียวกันครบทุกส่วน ไม่ผสมทีละส่วนกับ Cloud
      - ชุดไม่ครบหรือโหลดพลาดแม้ส่วนเดียว = ไม่ใช้เลย คงชุดเดิมไว้
      - ปิดสวิตช์ = หยุดรับของใหม่ แต่ไม่ย้อนไปแสดงของที่เก่ากว่า
   ความปลอดภัย: หน้าเว็บคุยกับ Worker เท่านั้น ไม่เคยคุยกับเครื่อง PC · PIN ของ CF ไม่ถูกจำไว้เลย ถามใหม่ทุกครั้ง
   ต้องมีตัวแปรของหน้าหลักให้ใช้: snap, setSnap, $, esc */
(function () {
  "use strict";
  // ที่อยู่ Worker — แก้ที่นี่หลังติดตั้งจริง (หรือสั่งในคอนโซล: svLive.setUrl("https://...") แล้วรีเฟรช)
  var DEFAULT_URL = "https://ia007-live.musicday1000.workers.dev";
  var STATE_WAIT_MS = 15000;    // เซิร์ฟเวอร์ไม่ตอบใน 15 วินาที = เลิกรอ รอบหน้าถามใหม่ (ปุ่มจะได้ไม่ค้าง)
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
  var cfBar, cfBtn, cfLbl;
  var localOn = true;   // เครื่องนี้ขอรับชุดใหม่เอง (จะเป็น ON จริงต่อเมื่อ CF เปิดอยู่ด้วย ดู apiOn)
  var badge = null, menu = null;
  // ปุ่ม API: โลโก้สายฟ้าของ T ตัดเปลวไฟออกแล้ว (ฝังในไฟล์ ไม่ต้องอัปโหลดรูปแยก)
  var ICON = '<i class="ic"><img alt="" src="data:image/png;base64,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"></i>';

  // CF ใช้รหัสของตัวเอง และไม่จำรหัสไว้ที่ไหนเลย ถามใหม่ทุกครั้งที่กด
  function forgetPins() { try { sessionStorage.removeItem("sv_live_pin"); sessionStorage.removeItem("sv_cf_pin"); } catch (e) {} }
  // ปุ่ม API = รับ/หยุดรับเรียลไทม์เฉพาะเครื่องนี้ (จำไว้ในเครื่อง ไม่มี PIN ไม่กระทบคนอื่น)
  function getLocalOn() { try { return localStorage.getItem("sv_rt_off") !== "1"; } catch (e) { return true; } }
  function setLocalOn(v) { try { if (v) localStorage.removeItem("sv_rt_off"); else localStorage.setItem("sv_rt_off", "1"); } catch (e) {} }
  // API ON = เครื่องนี้ขอรับ และตัวส่งทำงานอยู่จริง
  function apiOn() { return localOn && !!(st && st.live); }
  function setLocal(v) {
    localOn = v; setLocalOn(v);
    try { if (v && st) localStorage.setItem("sv_rt_round", String(st.liveChangedAt || 0)); else localStorage.removeItem("sv_rt_round"); } catch (e) {}
  }
  // CF พัก = API หยุดตามทุกเครื่อง และไม่เปิดกลับเอง: พอมีชุดใหม่จะขึ้นป้ายเหลืองให้แตะโหลด
  // เครื่องที่ปิดหน้าเว็บไว้ช่วงที่พัก รู้ได้จากเวลาสลับสวิตช์ (liveChangedAt) ไม่ตรงกับตอนที่เปิดรับไว้
  function followCf() {
    if (!localOn) return;
    var r = null;
    try { r = localStorage.getItem("sv_rt_round"); } catch (e) {}
    if (!st.live || (r !== null && r !== String(st.liveChangedAt || 0))) setLocal(false);
    else if (r === null) setLocal(true);
  }
  function toggleLocal() {
    if (!st) { poll(); return; }
    if (!st.live) {
      if (typeof showMsg === "function") showMsg("info", "CF พักตัวส่งอยู่ ยังไม่มีชุดใหม่ · เปิด API ได้เมื่อ CF เป็น Resume");
      return;
    }
    setLocal(!localOn);
    if (localOn && fresh()) tapLoad(); else paint();
  }
  var ICON2 = '<i class="ic"><img alt="" src="data:image/png;base64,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"></i>';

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
    var t = setTime();
    return {
      used: used, t: used ? have.t : 0,
      on: apiOn(), paused: !!(st && !st.live), online: !st || !!st.senderOnline, err: errMsg, loading: loading,
      cloudT: base && base.fetched_at ? base.fetched_at : "", cloudHx: base && base.disp_fetched_at ? base.disp_fetched_at : "",
      // เพิ่งเปิดสวิตช์ เครื่องส่งกำลังดึงชุดแรก
      first: !!(st && st.live) && !errMsg && (!t || t < ((st && st.liveChangedAt) || 0)),
      waitT: st && !apiOn() && !errMsg && !loading && fresh() ? t : 0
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
    var on = apiOn(), cfOn = !!(st && st.live);
    bar.className = errMsg ? "err" : on ? "on" : "off";
    lbl.textContent = on && !errMsg ? "API ON" : "API OFF";
    btn.setAttribute("aria-label", on ? "ปิดเรียลไทม์" : "เปิดเรียลไทม์");
    btn.setAttribute("aria-pressed", on ? "true" : "false");
    btn.title = on ? "ปิดเรียลไทม์" : "เปิดเรียลไทม์";
    btn.disabled = loading;   // ล็อกเฉพาะตอนโหลดชุดจริง ตอนถามสถานะต้องแตะติด
    if (cfBar) {
      cfBar.className = cfOn ? "on" : "off";
      cfLbl.textContent = cfOn ? "CF·Resume" : "CF·Pause";
      cfBtn.setAttribute("aria-pressed", cfOn ? "true" : "false");
      cfBtn.title = cfOn ? "CF — กำลังส่ง (กดเพื่อ Pause)" : "CF — หยุดอยู่ (กดเพื่อ Resume)";
      cfBtn.disabled = busy;
    }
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
    if (busy || !st || !fresh()) return;
    busy = true; loading = true; paint();
    pull().then(function () { busy = false; loading = false; paint(); }, function () {
      busy = false; loading = false; paint();
      window.alert("โหลดชุด API ไม่สำเร็จ ยังใช้ชุดเดิมอยู่ แตะใหม่อีกครั้งได้ค่ะ");
    });
  }

  function poll() {
    if (busy || document.hidden) return;
    busy = true; paint();
    var ctl = window.AbortController ? new AbortController() : null, tm = ctl ? setTimeout(function () { ctl.abort(); }, STATE_WAIT_MS) : 0;
    api("/api/state?t=" + Date.now(), ctl ? { cache: "no-store", signal: ctl.signal } : { cache: "no-store" }).then(function (r) { return r.json(); })
      .then(function (s) { clearTimeout(tm); st = s; errMsg = ""; followCf(); touch(); return (apiOn() && fresh()) ? pull() : null; })
      .catch(function (e) { errMsg = e && e.message ? e.message : "ผิดพลาด"; })
      .then(function () { clearTimeout(tm); busy = false; paint(); });
  }

  // ปุ่ม CF: สั่งสวิตช์กลางตัวเดียวกับ API แต่ใช้รหัส CF ถามทุกครั้ง
  function toggleCf() {
    if (!st) { poll(); return; }
    var want = !st.live;
    var pin = window.prompt("ใส่ PIN (CF) เพื่อ " + (want ? "Resume (เปิดตัวส่ง)" : "Pause (หยุดตัวส่ง)")) || "";
    if (!pin) return;
    busy = true; paint();
    api("/api/switch", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Pin": pin },
      body: JSON.stringify({ live: want })
    }).then(function () {
      errMsg = "";
      if (typeof showMsg === "function") showMsg("info", want ? "CF: Resume แล้ว · ตัวส่งกลับมาทำงาน ราว 2–3 นาทีมีชุดใหม่ ป้ายเหลืองจะขึ้นที่ปุ่ม API" : "CF: Pause แล้ว · ตัวส่งหยุดจนกว่าจะกด Resume");
    })
      .catch(function (e) {
        if (e.status === 401) window.alert("PIN (CF) ไม่ถูกต้อง");
        else if (e.status === 429) window.alert("ใส่ PIN ผิดหลายครั้ง ระบบล็อกชั่วคราว ลองใหม่ภายหลัง");
        else errMsg = e.message || "ผิดพลาด";
      })
      .then(function () { busy = false; poll(); });
  }
  function p2(n) { return (n < 10 ? "0" : "") + n; }
  function closeMenu() { if (menu) { menu.parentNode.removeChild(menu); menu = null; } }
  // ถ้าระบบกำลังถามสถานะอยู่ ให้รอแล้วค่อยทำ ไม่ให้การกดหายไปเฉยๆ
  // แตะซ้ำระหว่างรอ = นับครั้งแรกครั้งเดียว · รอนานจะบอกให้รู้ว่ารับคำสั่งแล้ว
  var queued = false;
  function whenIdle(fn) {
    if (!busy) { fn(); return; }
    if (queued) return;
    queued = true;
    var n = 0;
    (function wait() {
      if (!busy) { queued = false; fn(); return; }
      if (++n === 3 && typeof showMsg === "function") showMsg("info", "รับคำสั่งแล้ว รอเซิร์ฟเวอร์ตอบสักครู่…");
      setTimeout(wait, 200);
    })();
  }
  function press() {
    if (menu) { closeMenu(); return; }
    var w = waitNow();
    if (!w) { whenIdle(toggleLocal); return; }
    var d = new Date(w * 1000);
    menu = document.createElement("div");
    menu.id = "apimenu";
    menu.setAttribute("role", "menu");
    menu.innerHTML = '<button type="button" class="m1" role="menuitem">⬇ โหลดชุด API ' + p2(d.getHours()) + ":" + p2(d.getMinutes()) +
      '<small>โหลดครั้งเดียว เฉพาะเครื่องนี้</small></button>' + (st.live ? '<button type="button" class="m2" role="menuitem">เปิด API รับต่อเนื่อง<small>เฉพาะเครื่องนี้ ไม่กระทบคนอื่น</small></button>' : '');
    menu.querySelector(".m1").onclick = function () { closeMenu(); whenIdle(tapLoad); };
    if (st.live) menu.querySelector(".m2").onclick = function () { closeMenu(); whenIdle(toggleLocal); };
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
      "#cfbar{display:flex;flex:0 0 46px;justify-content:center}" +
      "#cfbar button{width:46px;display:flex;flex-direction:column;align-items:center;gap:2px;padding:0;border:0;background:none;color:#fff;font:inherit;font-size:8.5px;font-weight:700;line-height:1.3;white-space:nowrap;cursor:pointer}" +
      "#cfbar .ic{display:flex;align-items:center;justify-content:center;width:40px;height:40px;margin:0;box-sizing:border-box;border-radius:50%;border:1.5px solid rgba(255,255,255,.55);background:rgba(255,255,255,.3);transition:box-shadow .2s,background .2s,border-color .2s}" +
      "#cfbar img{height:34px;width:auto;display:block}" +
      "#cfbar.on .ic{border:2px solid #ff3b47;background:radial-gradient(circle,#f0ddcc 0%,#dfb3a0 52%,#c2555a 100%);box-shadow:0 0 6px 2px rgba(255,60,75,.7),0 0 13px 5px rgba(255,43,61,.38)}" +
      "html.dk #cfbar.on .ic{background:radial-gradient(circle,#cdb6a6 0%,#ad8075 52%,#833a40 100%);box-shadow:0 0 6px 2px rgba(255,50,66,.6),0 0 12px 4px rgba(255,43,61,.3)}" +
      "#cfbar button:active .ic{transform:scale(.94)}" +
      "#cfbar button:disabled{opacity:.6;cursor:default}" +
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
    // ปุ่ม CF ถัดจากปุ่ม API — สวิตช์กลาง Resume/Pause ใช้รหัส CF
    cfBar = document.createElement("div");
    cfBar.id = "cfbar";
    cfBar.innerHTML = '<button type="button">' + ICON2 + '<span></span></button>';
    cfBtn = cfBar.firstChild; cfLbl = cfBtn.lastChild;
    cfBtn.addEventListener("click", function () { whenIdle(toggleCf); });
    bar.parentNode.insertBefore(cfBar, bar.nextSibling);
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
  function init() { forgetPins(); localOn = getLocalOn(); build(); hook(); restore(); start(); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
