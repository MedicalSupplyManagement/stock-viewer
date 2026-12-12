/* stock_viewer: service worker ขั้นต่ำ เพื่อให้เบราว์เซอร์ถือว่าติดตั้งเป็นแอปได้ (ไม่แคชอะไร จึงไม่ค้างของเก่า) */
self.addEventListener('install',function(){ self.skipWaiting(); });
self.addEventListener('activate',function(e){ e.waitUntil(self.clients.claim()); });
self.addEventListener('fetch',function(e){ /* ส่งต่อไปเครือข่ายตามปกติ */ });
