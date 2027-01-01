const express = require("express");
const http = require("http");
const crypto = require("crypto");
const path = require("path");
const fs = require("fs");
const { Server } = require("socket.io");
const { Room, Rule } = require("./game.js");
const { loadCategories } = require("./words.js");
const { seal, open } = require("./seal.js");

const PORT = process.env.PORT || 3000;
const LOBBY_GRACE = Number(process.env.LOBBY_GRACE) || 300_000;     // lobide kopan oyuncu bu sürede dönmezse listeden çıkar
const HOST_GRACE = 15_000;       // oda sahibi bu sürede dönmezse yetki devredilir
const EMPTY_ROOM_TTL = 15 * 60_000;
const MAX_ROOMS = 500;
const RATE = Number(process.env.EVENT_RATE) || 150;

const BOOT = crypto.randomBytes(6).toString("hex"); // bu çalışmanın kendi kayıtları geri yüklenmez

const categories = loadCategories();
const rooms = new Map();
/* Sürüm: yeni yükleme olunca açık kalan eski sekmeler kendini yeniler */
const BUILD = (() => {
  const h = crypto.createHash("sha256"), dir = path.join(__dirname, "public");
  for (const f of fs.readdirSync(dir).sort()) if (/\.(js|css|html)$/.test(f)) h.update(f).update(fs.readFileSync(path.join(dir, f)));
  return h.digest("hex").slice(0, 12);
})();
const app = express();
const server = http.createServer(app);
const io = new Server(server, { maxHttpBufferSize: 6e5 });

app.get("/healthz", (_q, res) => res.json({ ok: true }));
app.get("/api/categories", (_q, res) => res.json(categories.map(c => ({ id: c.id, label: c.label, count: c.words.length }))));
app.disable("x-powered-by");
app.set("trust proxy", true);
app.use((_q, res, next) => {
  res.set({
    "Content-Security-Policy": "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; connect-src 'self' ws: wss:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'",
    "X-Content-Type-Options": "nosniff", "Referrer-Policy": "strict-origin-when-cross-origin"
  });
  next();
});
// Bağlantı önizlemesi (WhatsApp, Discord) resmin tam adresini ister; alan adı istekten alınır
const PUBLIC = path.join(__dirname, "public");
const INDEX = fs.readFileSync(path.join(PUBLIC, "index.html"), "utf8").replace("%BUILD%", BUILD);
app.get(["/", "/index.html"], (req, res) => {
  const host = /^[\w.:-]+$/.test(req.get("host") || "") ? req.get("host") : "localhost";
  res.set("Cache-Control", "no-cache").type("html").send(INDEX.replaceAll("%ORIGIN%", `${req.protocol === "https" ? "https" : "http"}://${host}`));
});
app.use("/fonts", express.static(path.join(PUBLIC, "fonts"), { maxAge: "30d" }));
app.use(express.static(PUBLIC, { index: false }));
app.use((_q, res) => res.status(404).sendFile(path.join(PUBLIC, "404.html")));

const LETTERS = "ABCDEFGHJKLMNPRSTUVYZ"; // birbirine karışan harfler yok
function newCode() {
  let code;
  do code = Array.from({ length: 4 }, () => LETTERS[crypto.randomInt(LETTERS.length)]).join(""); while (rooms.has(code));
  return code;
}

function broadcast(room) {
  room.rev++;
  // Yasak: tur kapanınca iki kâğıt da herkese açılır
  const open = room.tb && !room.words && (room.phase === "reveal" || room.phase === "over") ? room.tb.n : 0;
  if (open && room.opened !== open) for (const p of room.players.values()) if (p.socketId) io.to(p.socketId).emit("drawings", Object.fromEntries(Object.values(room.tb.paper).map(k => [k, room.drawings(p.id)[k]]).filter(x => x[1])));
  room.opened = open;
  const save = seal({ ...room.save(), boot: BOOT });
  for (const p of room.players.values()) if (p.socketId) io.to(p.socketId).emit("state", room.view(p.id), save);
  schedule(room);
}
function schedule(room) {
  clearTimeout(room.timer);
  if (room.deadline && !(room.letters && room.paused)) room.timer = setTimeout(() => { if (room.timeout()) { room.touched = true; broadcast(room); } else schedule(room); }, Math.max(20, room.nextAt - Date.now() + 20));
}

/* Kopan oyuncu: bir süre beklenir, sonra yetkisi ve lobideki yeri bırakılır. */
function absent(r, p) {
  p.connected = false; p.socketId = null; p.goneAt = Date.now(); r.marks.delete(p.id);
  setTimeout(() => { if (!p.connected && rooms.get(r.code) === r && ["guessing", "letters"].includes(r.phase)) { const was = r.phase, moved = r.nudge(); if (moved || r.phase !== was) broadcast(r); } }, 5100).unref(); // Yarış ve Bomba: kopan beklenmesin
  setTimeout(() => { if (!p.connected && r.hostId === p.id && rooms.get(r.code) === r) { r.passHost(); broadcast(r); } }, HOST_GRACE).unref();
  clearTimeout(p.goneTimer);
  p.goneTimer = setTimeout(() => {
    if (!p.connected && rooms.get(r.code) === r && (r.phase === "lobby" || !p.team)) { r.removePlayer(p.id); broadcast(r); }
  }, LOBBY_GRACE);
}
/* Sunucu yeniden başladıysa odayı oyuncunun getirdiği kayıttan kurar.
   Sonradan daha yeni bir kayıt gelirse ve arada hamle yapılmadıysa ona geçer. */
function restore(code, text) {
  let r = rooms.get(code);
  if (!text || (r && (!r.restored || r.touched))) return;
  const data = open(text);
  if (!data || data.code !== code || data.boot === BOOT || (r && data.rev <= r.restored)) return;
  if (!r) {
    if (rooms.size >= MAX_ROOMS) return;
    r = new Room(code, categories);
    rooms.set(code, r);
  }
  r.load(data); r.restored = data.rev;
  for (const p of r.players.values()) if (!p.connected) absent(r, p);
}

io.on("connection", socket => {
  let room = null, player = null;
  socket.emit("build", BUILD);

  // Saniyede en çok bu kadar olay: çizim en yoğun halinde ~30 gönderir, fazlası bottur
  let budget = RATE, since = Date.now();
  socket.use((_e, next) => {
    const t = Date.now();
    budget = Math.min(RATE * 2, budget + (t - since) / 1000 * RATE); since = t;
    if (--budget < 0) return socket.disconnect(true);
    next();
  });

  /* Her olay: kuralları game.js denetler, hata varsa Türkçe mesaj döner. */
  const on = (event, fn, silent) => socket.on(event, (data, ack) => {
    if (typeof data === "function") { ack = data; data = {}; }
    const reply = typeof ack === "function" ? ack : () => {};
    try {
      const out = fn(data && typeof data === "object" ? data : {});
      if (out instanceof Promise) out.then(done, fail); else done(out);
    } catch (e) { fail(e); }
    function done(out) {
      reply({ ok: true, ...out });
      if (!silent && room) { if (!event.startsWith("room:")) room.touched = true; broadcast(room); }
    }
    function fail(e) {
      if (!(e instanceof Rule)) console.error(event, e);
      reply({ ok: false, error: e instanceof Rule ? e.message : "Bir şey ters gitti, tekrar dene." });
    }
  });
  /* Odadan bilerek ayrılma: koltuk boşalır, oda boş kaldıysa hemen silinir. */
  function leave() {
    const r = room, p = player;
    if (!r) return;
    detach(); clearTimeout(p.goneTimer); r.removePlayer(p.id);
    if (r.players.size) broadcast(r);
    else { clearTimeout(r.timer); clearTimeout(r.ttl); rooms.delete(r.code); }
  }
  /* Çizim birden kesilince (durdurma, itiraz, dondurma) yolda kalan çizgiler atılır; herkes aynı kâğıdı görsün */
  function syncPaper() {
    const r = room;
    if (r.clue && !r.words) setImmediate(() => {
      // drawn: bu oyuncudan işlenen son çizgi komutu. Tarayıcı, sonrasını kopyanın üstüne yeniden ekler.
      for (const p of r.players.values()) { const c = r.paperOf(p.id); if (c && p.socketId && !r.missing.has(c.id)) io.to(p.socketId).emit("drawings", { [c.id]: c.ops }, p.drawn || 0); }
    });
  }
  const inRoom = fn => d => { if (!room || !player) throw new Rule("Odadan düştün, sayfayı yenile."); return fn(d); };

  function attach(r, p) {
    if (room && room !== r) leave();
    if (p.socketId && p.socketId !== socket.id) {
      const old = io.sockets.sockets.get(p.socketId);
      p.socketId = null;
      if (old) { old.emit("bye", "Bu oyun başka bir sekmede açıldı."); old.disconnect(true); }
    }
    room = r; player = p;
    clearTimeout(p.goneTimer); clearTimeout(r.ttl);
    p.socketId = socket.id; p.connected = true; p.drawn = 0;
    socket.join(r.code);
    const host = r.players.get(r.hostId);
    if (!host || (!host.connected && Date.now() - host.goneAt > HOST_GRACE)) r.passHost();
    socket.emit("drawings", r.drawings(p.id));
    return { code: r.code, token: p.token, need: [...r.missing] };
  }
  function detach() {
    const r = room, p = player;
    room = player = null;
    if (!r || p.socketId !== socket.id) return;
    socket.leave(r.code);
    absent(r, p);
    if (![...r.players.values()].some(x => x.connected)) {
      r.ttl = setTimeout(() => { clearTimeout(r.timer); rooms.delete(r.code); }, EMPTY_ROOM_TTL);
    }
    broadcast(r);
  }

  on("room:create", ({ name }) => {
    if (typeof name !== "string") throw new Rule("Önce adını yaz.");
    if (rooms.size >= MAX_ROOMS) throw new Rule("Sunucu dolu, biraz sonra dene.");
    leave(); // bir kişi aynı anda tek odada olur
    const r = new Room(newCode(), categories);
    rooms.set(r.code, r);
    return attach(r, r.addPlayer(name));
  });
  on("room:join", ({ code, name, token, resume, save }) => {
    code = String(code || "").trim().toLocaleUpperCase("en");
    if (typeof save === "string") restore(code, save);
    const r = rooms.get(code);
    if (!r) throw new Rule("Bu oda bulunamadı. Kodu kontrol et.");
    const known = r.byToken(token);
    // resume: aynı sekme yenilendi. Değilse yalnızca kopmuş bir koltuğa geri dönülür.
    if (known && (resume || !known.connected)) return attach(r, known);
    const fresh = () => {
      if (typeof name !== "string" || !name.trim()) throw new Rule("Oturum bulunamadı.");
      return attach(r, r.addPlayer(name));
    };
    if (!known) return fresh();
    // Aynı tarayıcı, koltuk hâlâ bağlı görünüyor: eski sekme gerçekten açık mı? Yanıt yoksa kapanmıştır, yeri geri verilir.
    const old = io.sockets.sockets.get(known.socketId);
    return new Promise((ok, no) => {
      const go = f => { try { ok(f()); } catch (e) { no(e); } };
      if (!old) return go(() => attach(r, known));
      old.timeout(1500).emit("alive", err => {
        if (!socket.connected || rooms.get(code) !== r) return no(new Rule("Bağlantı koptu, tekrar dene."));
        go(err && r.players.get(known.id) === known ? () => attach(r, known) : fresh);
      });
    });
  });
  on("room:leave", leave);
  on("room:away", detach); // geri tuşu: ana sayfaya döndü, koltuğu bir süre saklanır
  on("room:drawing", inRoom(({ id, ops }) => {
    if (room.restoreDrawing(id, ops)) for (const p of room.players.values()) if (p.socketId && room.maySee(p.id, id)) io.to(p.socketId).emit("drawings", { [id]: room.drawings()[id] });
  }), true);
  on("seat", inRoom(({ team, role }) => room.seat(player.id, team, role)));
  on("settings", inRoom(d => room.configure(player.id, d)));
  on("toss", inRoom(({ i }) => { if (room.toss(player.id, i)) broadcast(room); }), true); // uyuyana not
  on("start", inRoom(() => room.start(player.id, true)));
  on("roleSeen", inRoom(() => { if (room.roleSeen(player.id)) { broadcast(room); syncPaper(); } }), true);
  on("lobby", inRoom(() => room.toLobby(player.id)));
  on("shuffle", inRoom(() => room.shuffleTeams(player.id)));
  on("shield", inRoom(({ kind, clue }) => room.raise(player.id, kind, clue)));
  on("score", inRoom(() => room.resetScore(player.id)));
  on("object", inRoom(() => { room.object(player.id); syncPaper(); }));
  on("answer", inRoom(({ accept }) => room.answer(player.id, accept)));
  on("sabotage", inRoom(({ type, clue, at, who }) => { room.sabotage(player.id, type, clue, at, who); if (room.phase === "drawing") syncPaper(); }));
  on("bomb", inRoom(({ card, clue }) => room.bomb(player.id, card, clue)));
  on("vest", inRoom(({ clue }) => room.vest(player.id, clue)));
  on("swap", inRoom(({ mine, neutral, clue }) => room.swap(player.id, mine, neutral, clue)));
  on("perk", inRoom(({ card, clue }) => room.perk(player.id, clue, card)));
  on("noise", inRoom(({ type, clue }) => {
    const n = room.noise(player.id, type, clue);
    io.to(room.code).emit("noise", { type: n.type, by: n.by });
    return { left: n.left };
  }), true);
  on("pause", inRoom(() => { room.pause(player.id); syncPaper(); }));
  on("skip", inRoom(() => room.skip(player.id)));
  on("assign", inRoom(({ id, team, role }) => room.assign(player.id, id, team, role)));
  on("kick", inRoom(({ id }) => {
    room.host(player.id);
    const p = room.players.get(id);
    if (!p || p === player) throw new Rule("Oyuncu bulunamadı.");
    const s = p.socketId && io.sockets.sockets.get(p.socketId);
    p.socketId = null; clearTimeout(p.goneTimer);
    room.removePlayer(id);
    if (s) { s.emit("bye", "Oda sahibi seni odadan çıkardı."); s.disconnect(true); }
  }));

  on("draw", inRoom(({ id, m, n }) => {
    if (Number.isInteger(n)) player.drawn = n;
    const had = room.effect, hadEnd = room.clue?.endless, phase = room.phase, dry = room.clue?.dry, ok = room.draw(player.id, id, m);
    if (room.effect !== had || room.clue?.endless !== hadEnd || room.phase !== phase || room.clue?.dry !== dry) { broadcast(room); syncPaper(); } // aynadan dönen efekt ilk çizgiyle başladı
    if (ok && room.tabu) { for (const p of room.players.values()) if (p !== player && p.socketId && room.maySee(p.id, id)) io.to(p.socketId).emit("draw", { id, m }); }
    else if (ok) socket.to(room.code).emit("draw", { id, m });
    else if (id === room.paperOf(player.id)?.id && !room.words) { // geç kaldı, mürekkep bitti ya da sınır aşıldı: çizenin ekranını sunucuyla eşitle
      socket.emit("drawings", { [id]: room.paperOf(player.id).ops }, player.drawn || 0);
    }
  }), true);
  on("number", inRoom(({ n, plus }) => { const was = room.phase; room.setDraft(player.id, n, plus); if (room.phase !== was) broadcast(room); }), true);
  on("submit", inRoom(({ n, word, plus }) => room.submit(player.id, n, word, plus)));
  on("mark", inRoom(({ card }) => room.mark(player.id, card)));
  on("reveal", inRoom(({ card, clue }) => room.reveal(player.id, card, clue)));
  on("pass", inRoom(() => room.pass(player.id)));
  on("ready", inRoom(() => room.ready(player.id)));
  on("tell", inRoom(({ how, n }) => room.tell(player.id, how, n)));
  on("untell", inRoom(() => room.undoTell(player.id)));
  on("word", inRoom(({ text }) => room.word(player.id, text)));
  on("hit", inRoom(({ type, who }) => room.hit(player.id, type, who)));
  /* Bomba: yazılanı herkes canlı görür */
  on("slip", inRoom(({ no }) => room.slip(player.id, no)));
  on("tap", inRoom(x => { if (!room.tombala) return; const r = room.tap(player.id, x || {}); if (!r.late && !r.miss) broadcast(room); return r; }), true);
  on("vouch", inRoom(({ id }) => { if (room.letters && room.vouch(player.id, id)) broadcast(room); }), true);
  on("typing", inRoom(({ text }) => { if (room.lt?.turn === player.id && room.phase === "letters") socket.to(room.code).emit("typing", { id: player.id, text: String(typeof text === "string" ? text : "").slice(0, 24) }); }), true);
  on("guess", inRoom(({ text }) => room.guess(player.id, text)));
  on("target", inRoom(({ card }) => room.aimTarget(player.id, card)));
  on("lock", inRoom(({ clue }) => room.lock(player.id, clue)));
  on("watch", inRoom(({ on }) => room.watch(player.id, on === true)));
  socket.on("disconnect", detach);
});

if (process.env.RENDER && !process.env.ROOM_SECRET) console.warn("ROOM_SECRET tanımlı değil: yeniden başlatmada süren odalar geri gelmez.");
server.listen(PORT, "0.0.0.0", () => console.log(`Uydur: http://localhost:${PORT}`));
