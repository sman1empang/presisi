/* PRESISI - aplikasi terpasang (Tahap 26, notifikasi ponsel Tahap 28)
   - Online  : menampilkan PRESISI lengkap di dalam bingkai.
   - Offline : guru tetap bisa mengisi presensi dan jurnal; data disimpan di ponsel
               lalu terkirim otomatis ke server saat ada sinyal.
   Data disimpan di localStorage ponsel ini dan dihapus saat pengguna menekan Keluar. */
(function() {
  "use strict";

  const K = {ingat: "presisi_app_ingat", user: "presisi_app_user", paket: "presisi_app_paket", antri: "presisi_app_antrian", pasang: "presisi_pasang_nanti",
    notifNanti: "presisi_notif_nanti", notifKirim: "presisi_notif_terkirim"};
  const ALAMAT_OK = /^https:\/\/script\.google\.com\/.+\/exec$/.test(String(typeof ALAMAT_PRESISI === "string" ? ALAMAT_PRESISI : "").trim());
  const ALAMAT = ALAMAT_OK ? ALAMAT_PRESISI.trim() : "";
  const $ = function(id) { return document.getElementById(id); };

  let sesi = "";          // token sesi server (sementara)
  let modeOffline = false;
  let bingkai = null;
  let sedangSinkron = false;

  /* ---------- Penyimpanan ---------- */
  function baca(k, awal) { try { const v = localStorage.getItem(k); return v === null ? awal : JSON.parse(v); } catch (e) { return awal; } }
  function tulis(k, v) { try { if (v === null || v === undefined) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function antrian() { return baca(K.antri, []); }
  function simpanAntrian(a) { tulis(K.antri, a); perbaruiPil(); }
  function pengguna() { return baca(K.user, null); }

  /* ---------- Tanggal ---------- */
  const HARI = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
  const BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  function duaDigit(n) { return (n < 10 ? "0" : "") + n; }
  function tglLokal(d) { d = d || new Date(); return d.getFullYear() + "-" + duaDigit(d.getMonth() + 1) + "-" + duaDigit(d.getDate()); }
  function geser(t, n) { const d = new Date(t + "T12:00:00"); d.setDate(d.getDate() + n); return tglLokal(d); }
  function labelTgl(t) { const d = new Date(t + "T12:00:00"); return HARI[d.getDay()] + ", " + d.getDate() + " " + BULAN[d.getMonth()]; }
  function labelWaktu(iso) {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return "-";
    return HARI[d.getDay()] + ", " + d.getDate() + " " + BULAN[d.getMonth()] + " " + d.getFullYear() + " pukul " + duaDigit(d.getHours()) + "." + duaDigit(d.getMinutes());
  }

  /* ---------- Server ---------- */
  function api(aksi, data, batasMs) {
    const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    const t = setTimeout(function() { if (ctrl) ctrl.abort(); }, batasMs || 25000);
    return fetch(ALAMAT, {
      method: "POST",
      headers: {"Content-Type": "text/plain;charset=utf-8"},
      body: JSON.stringify(Object.assign({aksi: aksi}, data || {})),
      redirect: "follow",
      signal: ctrl ? ctrl.signal : undefined
    }).then(function(r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    }).finally(function() { clearTimeout(t); });
  }

  function namaPerangkat() {
    const u = navigator.userAgent || "";
    const os = /Android/.test(u) ? "Android" : /iPhone|iPad|iPod/.test(u) ? "iPhone/iPad" : /Windows/.test(u) ? "Windows" : /Mac OS/.test(u) ? "Mac" : "Lainnya";
    return os + " · Aplikasi PRESISI";
  }

  /* ---------- Pesan singkat ---------- */
  let toastT = null;
  function toast(teks, ms) {
    const el = $("toast");
    el.textContent = teks;
    el.classList.add("tampil");
    clearTimeout(toastT);
    toastT = setTimeout(function() { el.classList.remove("tampil"); }, ms || 3500);
  }

  /* ---------- Layar pembuka ---------- */
  let tOffline = null;
  function layarMuat(teks) {
    $("layar").classList.remove("hilang");
    $("layarPesan").textContent = teks || "Memuat...";
    $("layarPutar").style.display = "block";
    $("layarCoba").style.display = "none";
    $("layarOffline").style.display = "none";
    clearTimeout(tOffline);
    tOffline = setTimeout(function() { if (baca(K.paket, null) && baca(K.ingat, null)) $("layarOffline").style.display = "inline-block"; }, 7000);
  }
  function layarMasalah(teks, bisaCoba) {
    $("layar").classList.remove("hilang");
    $("layarPesan").textContent = teks;
    $("layarPutar").style.display = "none";
    $("layarCoba").style.display = bisaCoba === false ? "none" : "inline-block";
    $("layarOffline").style.display = baca(K.paket, null) && baca(K.ingat, null) ? "inline-block" : "none";
    clearTimeout(tOffline);
  }
  function tutupLayar() { clearTimeout(tOffline); $("layar").classList.add("hilang"); }
  $("layarCoba").onclick = function() { mulai(); };
  $("layarOffline").onclick = function() { bukaOffline(false); };

  /* ---------- Alur utama ---------- */
  function mulai() {
    if (!ALAMAT_OK) { layarMasalah("Alamat PRESISI belum diisi di berkas index.html. Hubungi admin sekolah.", false); return; }
    const ingat = baca(K.ingat, null);
    if (!ingat) {
      if (!navigator.onLine) { layarMasalah("Login pertama membutuhkan internet. Nyalakan data seluler atau Wi-Fi."); return; }
      tampilkanMasuk("");
      return;
    }
    layarMuat("Memuat...");
    api("masukIngat", {ingat: ingat}, 15000).then(function(r) {
      if (r && r.success && r.token) {
        sesi = r.token;
        simpanPengguna(r.profile);
        bukaOnline();
        latarBelakang();
        siapkanNotif();
      } else if (r && r.hapus) {
        tulis(K.ingat, null);
        tampilkanMasuk(r.message && r.message !== "Silakan login." ? r.message : "");
      } else {
        bukaOffline(false, "Server sedang bermasalah. Anda bisa mengisi presensi secara offline.");
      }
    }).catch(function() {
      bukaOffline(false);
    });
  }

  function simpanPengguna(p) {
    const lama = pengguna();
    const u = {userId: p.userId, username: p.username, roles: p.roles || [], nama: (lama && lama.userId === p.userId && lama.nama) || p.username};
    tulis(K.user, u);
    // Antrian milik pengguna lain tidak boleh terkirim atas nama pengguna ini.
    const a = antrian();
    if (a.length && a[0].userId && a[0].userId !== p.userId) simpanAntrian([]);
  }

  function latarBelakang() {
    perbaruiPaket().finally(function() { sinkron(); });
  }

  function bukaOnline() {
    modeOffline = false;
    $("masuk").style.display = "none";
    $("offline").style.display = "none";
    layarMuat("Membuka PRESISI...");
    if (bingkai) bingkai.remove();
    bingkai = document.createElement("iframe");
    bingkai.id = "app";
    bingkai.title = "PRESISI";
    bingkai.allow = "clipboard-write; fullscreen";
    bingkai.src = ALAMAT + "?app=1&masuk=" + encodeURIComponent(sesi);
    let selesai = false;
    const bataswaktu = setTimeout(function() {
      if (!selesai) layarMasalah("PRESISI lama merespons. Periksa sinyal internet, lalu ketuk Coba lagi.");
    }, 30000);
    bingkai.onload = function() {
      selesai = true;
      clearTimeout(bataswaktu);
      setTimeout(tutupLayar, 400);
    };
    document.body.insertBefore(bingkai, $("layar"));
    perbaruiPil();
  }

  /* ---------- Login aplikasi ---------- */
  function tampilkanMasuk(pesan) {
    tutupLayar();
    if (bingkai) { bingkai.remove(); bingkai = null; }
    $("offline").style.display = "none";
    $("masuk").style.display = "block";
    $("mPesan").textContent = pesan || "";
    $("mTombol").disabled = false;
    perbaruiPil();
  }

  $("formMasuk").addEventListener("submit", function(e) {
    e.preventDefault();
    const pesan = $("mPesan"), tombol = $("mTombol");
    if (!navigator.onLine) { pesan.textContent = "Tidak ada internet. Login membutuhkan sambungan."; return; }
    pesan.style.color = "#334155";
    pesan.textContent = "Memeriksa akun...";
    tombol.disabled = true;
    const mauIngat = $("mIngat").checked;
    api("login", {username: $("mUser").value.trim(), password: $("mPass").value}).then(function(r) {
      tombol.disabled = false;
      pesan.style.color = "";
      if (!r || !r.success) { pesan.textContent = (r && r.message) || "Login gagal."; return; }
      pesan.textContent = "";
      $("mPass").value = "";
      sesi = r.token;
      simpanPengguna(r.profile);
      window.__mauIngat = mauIngat;
      const lanjut = function() { bukaOnline(); if (mauIngat) latarBelakang(); if (!r.profile.mustChangePassword) siapkanNotif(); };
      if (mauIngat && !r.profile.mustChangePassword) {
        api("ingat", {token: sesi, perangkat: namaPerangkat()}).then(function(x) {
          if (x && x.success && x.ingat) tulis(K.ingat, x.ingat);
        }).catch(function() {}).finally(lanjut);
      } else {
        lanjut();
      }
    }).catch(function() {
      tombol.disabled = false;
      pesan.style.color = "";
      pesan.textContent = "Tidak dapat menghubungi server. Periksa sinyal lalu coba lagi.";
    });
  });

  /* ---------- Pesan dari PRESISI di dalam bingkai ---------- */
  window.addEventListener("message", function(ev) {
    if (!bingkai || !ev.data || typeof ev.data.presisi !== "string") return;
    const jenis = ev.data.presisi;
    if (jenis === "siap") { tutupLayar(); }
    else if (jenis === "keluar") { keluarAplikasi(); }
    else if (jenis === "perlu-login" || jenis === "sesi-habis") {
      const ingat = baca(K.ingat, null);
      if (!ingat) { tampilkanMasuk(jenis === "sesi-habis" ? "Sesi berakhir. Silakan login kembali." : ""); return; }
      api("masukIngat", {ingat: ingat}, 15000).then(function(r) {
        if (r && r.success) { sesi = r.token; bukaOnline(); siapkanNotif(); }
        else { if (r && r.hapus) tulis(K.ingat, null); tampilkanMasuk("Silakan login kembali."); }
      }).catch(function() { bukaOffline(false); });
    } else if (jenis === "password-diganti") {
      // Password baru membuat token perangkat lama tidak berlaku: minta yang baru.
      if (!window.__mauIngat && !baca(K.ingat, null)) return;
      window.__mauIngat = true;
      api("ingat", {token: sesi, perangkat: namaPerangkat()}).then(function(x) {
        if (x && x.success && x.ingat) { tulis(K.ingat, x.ingat); latarBelakang(); }
      }).catch(function() {});
    }
  });

  function keluarAplikasi() {
    const ingat = baca(K.ingat, null);
    $("notif").style.display = "none";
    const hapusSemua = function() {
      hentikanNotif().then(function(endpoint) {
        if (ingat) api("keluar", {ingat: ingat, endpoint: endpoint}).catch(function() {});
        else if (endpoint) api("hentikanLangganan", {endpoint: endpoint}).catch(function() {});
      });
      tulis(K.ingat, null);
      tulis(K.paket, null);
      const sisa = antrian().filter(function(x) { return x.status !== "gagal"; });
      simpanAntrian(sisa);
      if (!sisa.length) tulis(K.user, null);
      sesi = "";
      tampilkanMasuk(sisa.length ? sisa.length + " data presensi belum terkirim dan masih tersimpan. Login kembali dengan akun yang sama untuk mengirimnya." : "");
    };
    if (antrian().length && navigator.onLine) sinkron().finally(hapusSemua);
    else hapusSemua();
  }

  /* ---------- Data offline ---------- */
  function perbaruiPaket() {
    const u = pengguna();
    if (!sesi || !u || (u.roles || []).indexOf("GURU_MAPEL") < 0 || !baca(K.ingat, null)) return Promise.resolve();
    return api("unduhOffline", {token: sesi}, 40000).then(function(r) {
      if (r && r.success) {
        tulis(K.paket, r);
        const uu = pengguna();
        if (uu) { uu.nama = r.nama || uu.nama; tulis(K.user, uu); }
        if (modeOffline) gambarOffline();
      } else if (r && r.kode === "BUKAN_GURU") {
        tulis(K.paket, null);
      }
    }).catch(function() {});
  }

  /* ---------- Kirim antrian ---------- */
  function pastikanSesi() {
    if (sesi) return Promise.resolve(true);
    const ingat = baca(K.ingat, null);
    if (!ingat) return Promise.resolve(false);
    return api("masukIngat", {ingat: ingat}, 15000).then(function(r) {
      if (r && r.success) { sesi = r.token; return true; }
      if (r && r.hapus) tulis(K.ingat, null);
      return false;
    }).catch(function() { return false; });
  }

  function sinkron(manual) {
    if (sedangSinkron) return Promise.resolve();
    const daftar = antrian().filter(function(x) { return x.status !== "gagal"; });
    if (!daftar.length) { if (manual) toast("Tidak ada data yang menunggu dikirim."); return Promise.resolve(); }
    if (!navigator.onLine) { if (manual) toast("Belum ada sinyal. Data tetap aman di ponsel."); return Promise.resolve(); }
    sedangSinkron = true;
    let terkirim = 0, ditolak = 0, putus = false, sesiUlang = false;
    const kirimSatu = function(i) {
      if (i >= daftar.length || putus) return Promise.resolve();
      const it = daftar[i];
      return api("kirimOffline", {token: sesi, item: {id: it.id, tanggal: it.tanggal, jadwalId: it.jadwalId, waktuIsi: it.waktuIsi, data: it.data}}, 40000).then(function(r) {
        if (r && r.kode === "SESI" && !sesiUlang) {
          sesiUlang = true;
          sesi = "";
          return pastikanSesi().then(function(ok) { if (!ok) { putus = true; return; } return kirimSatu(i); });
        }
        const a = antrian();
        const pos = a.findIndex(function(x) { return x.id === it.id; });
        if (r && r.success) {
          terkirim++;
          if (pos >= 0) a.splice(pos, 1);
          tandaiTerisi(it.tanggal, it.jadwalId);
        } else if (r && (r.kode === "BENTROK" || r.kode === "DITOLAK" || !r.kode)) {
          ditolak++;
          if (pos >= 0) { a[pos].status = "gagal"; a[pos].pesan = r.message || "Ditolak server."; }
        } else {
          putus = true; // gangguan sementara: coba lagi nanti
        }
        simpanAntrian(a);
        return kirimSatu(i + 1);
      }).catch(function() { putus = true; });
    };
    return pastikanSesi().then(function(ok) {
      if (!ok) { if (manual) toast("Perlu login ulang sebelum data bisa dikirim."); return; }
      return kirimSatu(0);
    }).finally(function() {
      sedangSinkron = false;
      if (terkirim) toast(terkirim + " data presensi dari ponsel berhasil terkirim.");
      if (ditolak) toast(ditolak + " data ditolak server. Buka daftar 'Belum terkirim' untuk melihat alasannya.", 6000);
      if (manual && !terkirim && !ditolak && putus) toast("Pengiriman belum berhasil. Akan dicoba lagi otomatis.");
      if (modeOffline) gambarOffline();
      perbaruiPil();
    });
  }

  function tandaiTerisi(tgl, jadwalId) {
    const p = baca(K.paket, null);
    if (!p) return;
    p.hari.forEach(function(h) { if (h.tanggal === tgl) h.sesi.forEach(function(s) { if (s.JADWAL_ID === jadwalId) s.STATUS_ISI = "TERKIRIM"; }); });
    tulis(K.paket, p);
  }

  window.addEventListener("online", function() {
    setTimeout(function() { sinkron(); }, 1500);
    if (modeOffline) toast("Sinyal kembali. Ketuk “Coba sambung” untuk membuka PRESISI lengkap.");
  });
  document.addEventListener("visibilitychange", function() { if (document.visibilityState === "visible") sinkron(); });
  setInterval(function() { if (antrian().some(function(x) { return x.status !== "gagal"; })) sinkron(); }, 60000);

  function perbaruiPil() {
    const a = antrian();
    const n = a.filter(function(x) { return x.status !== "gagal"; }).length;
    const tampak = a.length > 0 && !modeOffline && $("masuk").style.display === "none" && !!bingkai;
    $("pil").style.display = tampak ? "inline-flex" : "none";
    $("pilTeks").textContent = n ? n + " presensi offline belum terkirim" : (a.length - n) + " presensi offline ditolak, ketuk untuk melihat";
  }
  $("pil").onclick = function() { bukaOffline(true); };

  /* ---------- Layar offline ---------- */
  let tglPilih = "";
  let formTerbuka = null;

  function bukaOffline(dariOnline, pesan) {
    modeOffline = true;
    tutupLayar();
    $("masuk").style.display = "none";
    $("offline").style.display = "block";
    $("offTutup").style.display = dariOnline ? "inline-flex" : "none";
    $("offSambung").style.display = dariOnline ? "none" : "inline-flex";
    const lb = $("offLencana");
    lb.textContent = dariOnline ? "Data offline" : "Mode offline";
    lb.classList.toggle("online", !!dariOnline);
    formTerbuka = null;
    gambarOffline();
    if (pesan) toast(pesan, 5000);
    perbaruiPil();
  }
  $("offTutup").onclick = function() { modeOffline = false; $("offline").style.display = "none"; perbaruiPil(); };
  $("offSambung").onclick = function() {
    if (!navigator.onLine) { toast("Belum ada sinyal."); return; }
    mulai();
  };

  function el(tag, kelas, teks) {
    const e = document.createElement(tag);
    if (kelas) e.className = kelas;
    if (teks !== undefined && teks !== null) e.textContent = teks;
    return e;
  }
  function ikon(nama) {
    const NS = "http://www.w3.org/2000/svg";
    const s = document.createElementNS(NS, "svg");
    s.setAttribute("class", "ic");
    s.setAttribute("aria-hidden", "true");
    const u = document.createElementNS(NS, "use");
    u.setAttribute("href", "#i-" + nama);
    s.appendChild(u);
    return s;
  }
  function tombol(teks, kelas, fn, ik) {
    const b = el("button", kelas);
    b.type = "button";
    if (ik) b.appendChild(ikon(ik));
    b.appendChild(document.createTextNode(teks));
    b.onclick = fn;
    return b;
  }

  function gambarOffline() {
    if (formTerbuka) return;
    const u = pengguna();
    $("offNama").textContent = u ? (u.nama || u.username || "") : "";
    const isi = $("offIsi");
    isi.innerHTML = "";
    const p = baca(K.paket, null);

    // Antrian
    const a = antrian();
    const nTunggu = a.filter(function(x) { return x.status !== "gagal"; }).length, nTolak = a.length - nTunggu;
    const kA = el("div", "kartu");
    const hA = el("h3", null, a.length ? (nTunggu ? "Menunggu dikirim: " + nTunggu : "") + (nTunggu && nTolak ? " · " : "") + (nTolak ? "Ditolak: " + nTolak : "") : "Semua data sudah terkirim");
    kA.appendChild(hA);
    if (a.length) {
      a.forEach(function(it) {
        const r = el("div", "antri");
        const t = el("div", "isi");
        t.appendChild(el("b", null, it.kelas + " · " + it.mapel));
        t.appendChild(el("small", null, labelTgl(it.tanggal) + " · jam ke-" + it.jam + " · diisi " + labelWaktu(it.waktuIsi)));
        if (it.status === "gagal") t.appendChild(el("div", "alasan", "Ditolak: " + (it.pesan || "")));
        r.appendChild(t);
        if (it.status === "gagal") r.appendChild(tombol("Hapus", "tb-merah", function() {
          if (!confirm("Hapus data ini dari ponsel? Data yang ditolak tidak akan terkirim.")) return;
          simpanAntrian(antrian().filter(function(x) { return x.id !== it.id; }));
          gambarOffline();
        }, "hapus"));
        else r.appendChild(el("span", "tanda ponsel", "Menunggu"));
        kA.appendChild(r);
      });
      if (nTunggu) {
        const kirim = tombol("Kirim sekarang", "tb-utama tb-lebar", function() { sinkron(true); }, "kirim");
        kirim.style.marginTop = "10px";
        kA.appendChild(kirim);
      }
    } else {
      kA.appendChild(el("div", "info-baris", "Data presensi yang Anda isi saat tidak ada sinyal akan muncul di sini sampai terkirim."));
    }

    if (!p) {
      const k = el("div", "kartu");
      k.appendChild(el("h3", null, "Belum ada data offline"));
      k.appendChild(el("p", "redup", "Buka aplikasi ini sekali saat ada internet (dengan “Tetap masuk di ponsel ini” dicentang) agar jadwal dan daftar siswa tersimpan di ponsel. Mode offline hanya untuk guru mata pelajaran."));
      isi.appendChild(k);
      isi.appendChild(kA);
      return;
    }

    const kInfo = el("div", "kartu");
    const ib = el("div", "info-baris");
    ib.appendChild(ikon("jam"));
    ib.appendChild(document.createTextNode("Jadwal dan daftar siswa diperbarui: " + labelWaktu(p.diunduh)));
    kInfo.appendChild(ib);
    isi.appendChild(kInfo);

    // Tanggal yang boleh diisi: hari ini sampai batas hari ke belakang (menurut jam ponsel).
    const hariIni = tglLokal();
    const awal = geser(hariIni, -(p.batasHari || 3));
    const pilihan = p.hari.filter(function(h) { return h.tanggal <= hariIni && h.tanggal >= awal; }).reverse();
    const kS = el("div", "kartu");
    kS.appendChild(el("h3", null, "Isi presensi dan jurnal"));
    if (!pilihan.length) {
      kS.appendChild(el("p", "kosong", "Data offline sudah terlalu lama. Sambungkan internet sebentar agar jadwal terbaru terunduh."));
    } else {
      if (!pilihan.some(function(h) { return h.tanggal === tglPilih; })) tglPilih = pilihan[0].tanggal;
      const ch = el("div", "chips");
      pilihan.forEach(function(h) {
        const b = el("button", "chip" + (h.tanggal === tglPilih ? " aktif" : ""), (h.tanggal === hariIni ? "Hari ini · " : "") + labelTgl(h.tanggal));
        b.type = "button";
        b.onclick = function() { tglPilih = h.tanggal; gambarOffline(); };
        ch.appendChild(b);
      });
      kS.appendChild(ch);
      const h = pilihan.filter(function(x) { return x.tanggal === tglPilih; })[0];
      if (!h.sesi.length) kS.appendChild(el("p", "kosong", "Tidak ada jadwal mengajar pada hari ini."));
      h.sesi.forEach(function(s) {
        const b = el("button", "sesi");
        b.type = "button";
        const jam = el("div", "jam");
        jam.appendChild(document.createTextNode("Jam " + s.JAM_A + (s.JAM_B !== s.JAM_A ? "–" + s.JAM_B : "")));
        jam.appendChild(el("div", null, s.MULAI || ""));
        b.appendChild(jam);
        const tx = el("div", "isi");
        tx.appendChild(el("b", null, s.KELAS + " · " + s.MAPEL));
        tx.appendChild(el("span", null, (s.MULAI && s.SELESAI ? s.MULAI + "–" + s.SELESAI : "") + (s.MENGGANTIKAN ? " · menggantikan " + s.MENGGANTIKAN : "")));
        b.appendChild(tx);
        const it = a.filter(function(x) { return x.tanggal === h.tanggal && x.jadwalId === s.JADWAL_ID; })[0];
        let tanda;
        if (it && it.status === "gagal") tanda = el("span", "tanda gagal", "Ditolak");
        else if (it) tanda = el("span", "tanda ponsel", "Di ponsel");
        else if (s.STATUS_ISI && s.STATUS_ISI !== "BELUM") tanda = el("span", "tanda terisi", "Sudah terisi");
        else tanda = el("span", "tanda belum", "Belum diisi");
        b.appendChild(tanda);
        b.onclick = function() {
          if (!it && s.STATUS_ISI && s.STATUS_ISI !== "BELUM") { toast("Sesi ini sudah terisi di server. Perubahan dilakukan lewat PRESISI saat online.", 5000); return; }
          bukaForm(h, s, it);
        };
        kS.appendChild(b);
      });
    }
    isi.appendChild(kS);
    isi.appendChild(kA);
  }

  /* ---------- Formulir presensi offline ---------- */
  const STATUS = [["HADIR", "H", "Hadir", "hadir"], ["SAKIT", "S", "Sakit", "sakit"], ["IZIN", "I", "Izin", "izin"], ["ALPA", "A", "Alpa", "alpa"], ["DISPENSASI", "D", "Dispensasi", "dispen"]];
  const LABEL_PERTEMUAN = {TERLAKSANA: "Terlaksana", TIDAK_TERLAKSANA: "Tidak terlaksana", FAKULTATIF: "Fakultatif"};

  function bukaForm(h, s, it) {
    const p = baca(K.paket, null);
    const roster = (p.kelas[s.KELAS_ID] || []);
    const lama = it ? it.data : null;
    const st = {
      pertemuan: lama ? lama.STATUS_PERTEMUAN : "TERLAKSANA",
      jurnal: Object.assign({MATERI: "", METODE: "", KEGIATAN: "", HAMBATAN: "", TINDAK_LANJUT: ""}, lama ? lama.jurnal : {}),
      siswa: roster.map(function(x) {
        const l = lama && (lama.siswa || []).filter(function(y) { return y.SISWA_ID === x.SISWA_ID; })[0];
        return {SISWA_ID: x.SISWA_ID, NAMA: x.NAMA, JK: x.JK, STATUS: l ? l.STATUS : "HADIR", KETERANGAN: l ? l.KETERANGAN || "" : ""};
      })
    };
    formTerbuka = {h: h, s: s};
    const isi = $("offIsi");
    isi.innerHTML = "";
    isi.scrollTop = 0;
    $("offline").scrollTop = 0;

    const kp = el("div", "kepala-form");
    kp.appendChild(tombol("Kembali", "", function() { formTerbuka = null; gambarOffline(); }, "kembali"));
    const kt = el("div");
    kt.appendChild(el("b", null, s.KELAS + " · " + s.MAPEL));
    kt.appendChild(el("small", null, labelTgl(h.tanggal) + " · jam ke-" + s.JAM_A + (s.JAM_B !== s.JAM_A ? "–" + s.JAM_B : "")));
    kp.appendChild(kt);
    isi.appendChild(kp);

    const k1 = el("div", "kartu");
    k1.appendChild(el("h3", null, "Status pertemuan"));
    const p3 = el("div", "pilihan3");
    (p.statusPertemuan || ["TERLAKSANA", "TIDAK_TERLAKSANA", "FAKULTATIF"]).forEach(function(v) {
      const b = el("button", v === st.pertemuan ? "aktif" : "", LABEL_PERTEMUAN[v] || v);
      b.type = "button";
      b.onclick = function() { st.pertemuan = v; gambarBagian(); Array.prototype.forEach.call(p3.children, function(x) { x.classList.toggle("aktif", x === b); }); };
      p3.appendChild(b);
    });
    k1.appendChild(p3);
    isi.appendChild(k1);

    const wadahSiswa = el("div");
    const wadahJurnal = el("div", "kartu");
    isi.appendChild(wadahSiswa);
    isi.appendChild(wadahJurnal);

    function ringkasan(elR) {
      const c = {HADIR: 0, SAKIT: 0, IZIN: 0, ALPA: 0, DISPENSASI: 0};
      st.siswa.forEach(function(x) { c[x.STATUS]++; });
      elR.innerHTML = "";
      [["h", "Hadir", c.HADIR], ["s", "Sakit", c.SAKIT], ["i", "Izin", c.IZIN], ["a", "Alpa", c.ALPA], ["d", "Dispensasi", c.DISPENSASI]].forEach(function(x) {
        elR.appendChild(el("span", x[0], x[1] + " " + x[2]));
      });
    }

    function gambarSiswa() {
      wadahSiswa.innerHTML = "";
      if (st.pertemuan !== "TERLAKSANA") return;
      const k = el("div", "kartu");
      k.appendChild(el("h3", null, "Kehadiran siswa (" + st.siswa.length + ")"));
      const rg = el("div", "ringkas");
      k.appendChild(rg);
      ringkasan(rg);
      if (!st.siswa.length) k.appendChild(el("p", "kosong", "Daftar siswa kelas ini belum ada di data offline."));
      wadahSiswa.appendChild(k);
      st.siswa.forEach(function(x, i) {
        const kotak = el("div", "siswa");
        const nm = el("div", "nm", (i + 1) + ". " + x.NAMA + " ");
        if (x.JK) nm.appendChild(el("small", null, "(" + x.JK + ")"));
        kotak.appendChild(nm);
        const seg = el("div", "seg");
        const ket = el("input");
        ket.type = "text";
        ket.placeholder = "Keterangan (boleh kosong)";
        ket.maxLength = 100;
        ket.value = x.KETERANGAN;
        ket.style.display = x.STATUS === "HADIR" ? "none" : "";
        ket.oninput = function() { x.KETERANGAN = ket.value; };
        const gambar = function() {
          Array.prototype.forEach.call(seg.children, function(b) {
            const on = b.getAttribute("data-st") === x.STATUS;
            b.className = on ? "on-" + b.getAttribute("data-k") : "";
            b.setAttribute("aria-pressed", on ? "true" : "false");
          });
        };
        STATUS.forEach(function(o) {
          const b = el("button");
          b.type = "button";
          b.setAttribute("data-st", o[0]);
          b.setAttribute("data-k", o[1]);
          b.setAttribute("aria-label", o[2]);
          b.appendChild(ikon(o[3]));
          b.appendChild(el("span", null, o[2]));
          b.onclick = function() {
            x.STATUS = o[0];
            if (x.STATUS === "HADIR") { x.KETERANGAN = ""; ket.value = ""; }
            ket.style.display = x.STATUS === "HADIR" ? "none" : "";
            gambar();
            ringkasan(rg);
          };
          seg.appendChild(b);
        });
        gambar();
        kotak.appendChild(seg);
        kotak.appendChild(ket);
        wadahSiswa.appendChild(kotak);
      });
    }

    function bidang(label, kunci, panjang, area) {
      const l = el("label", null, label);
      const i = el(area ? "textarea" : "input");
      if (!area) i.type = "text";
      i.maxLength = panjang;
      i.value = st.jurnal[kunci] || "";
      i.oninput = function() { st.jurnal[kunci] = i.value; };
      wadahJurnal.appendChild(l);
      wadahJurnal.appendChild(i);
    }
    function gambarJurnal() {
      wadahJurnal.innerHTML = "";
      wadahJurnal.appendChild(el("h3", null, "Jurnal mengajar"));
      if (st.pertemuan === "TERLAKSANA") {
        bidang("Materi / tujuan pembelajaran (wajib)", "MATERI", 500, true);
        bidang("Metode pembelajaran", "METODE", 300, false);
        bidang("Kegiatan pembelajaran", "KEGIATAN", 800, true);
        bidang("Hambatan", "HAMBATAN", 500, true);
        bidang("Tindak lanjut", "TINDAK_LANJUT", 500, true);
      } else {
        bidang("Alasan (wajib, misalnya: rapat guru, kegiatan sekolah)", "HAMBATAN", 500, true);
        bidang("Tindak lanjut", "TINDAK_LANJUT", 500, true);
      }
    }
    function gambarBagian() { gambarSiswa(); gambarJurnal(); }
    gambarBagian();

    const bawah = el("div", "tombol-bawah");
    const pesan = el("p", "pesan-galat");
    bawah.appendChild(tombol("Simpan di ponsel", "tb-utama tb-lebar", function() {
      const j = st.jurnal;
      if (st.pertemuan === "TERLAKSANA" && String(j.MATERI || "").trim().length < 3) { pesan.textContent = "Materi atau tujuan pembelajaran wajib diisi."; return; }
      if (st.pertemuan !== "TERLAKSANA" && String(j.HAMBATAN || "").trim().length < 3) { pesan.textContent = "Alasan wajib diisi."; return; }
      if (st.pertemuan === "TERLAKSANA" && !st.siswa.length) { pesan.textContent = "Daftar siswa kosong. Sambungkan internet agar data terbaru terunduh."; return; }
      const u = pengguna();
      const data = {
        STATUS_PERTEMUAN: st.pertemuan,
        jurnal: {MATERI: j.MATERI.trim(), METODE: j.METODE.trim(), KEGIATAN: j.KEGIATAN.trim(), HAMBATAN: j.HAMBATAN.trim(), TINDAK_LANJUT: j.TINDAK_LANJUT.trim()},
        siswa: st.pertemuan === "TERLAKSANA" ? st.siswa.map(function(x) { return {SISWA_ID: x.SISWA_ID, STATUS: x.STATUS, KETERANGAN: x.STATUS === "HADIR" ? "" : String(x.KETERANGAN || "").trim()}; }) : []
      };
      const a = antrian().filter(function(x) { return !(x.tanggal === h.tanggal && x.jadwalId === s.JADWAL_ID); });
      a.push({
        id: (it && it.id) || ("OFF" + Date.now() + Math.random().toString(16).slice(2, 8)),
        userId: u ? u.userId : "", tanggal: h.tanggal, jadwalId: s.JADWAL_ID, kelas: s.KELAS, mapel: s.MAPEL,
        jam: s.JAM_A + (s.JAM_B !== s.JAM_A ? "–" + s.JAM_B : ""), waktuIsi: new Date().toISOString(), status: "antri", data: data
      });
      simpanAntrian(a);
      formTerbuka = null;
      toast("Tersimpan di ponsel. Akan terkirim otomatis saat ada sinyal.", 4500);
      gambarOffline();
      sinkron();
    }));
    bawah.appendChild(pesan);
    isi.appendChild(bawah);
  }

  /* ---------- Notifikasi ponsel (Tahap 28) ---------- */
  function dukungPush() {
    return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  }
  function kunciByte(b64) {
    const pad = "=".repeat((4 - b64.length % 4) % 4);
    const s = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
    const out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  }
  function samaKunci(buf, b64) {
    if (!buf) return false;
    const a = new Uint8Array(buf), b = kunciByte(b64);
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
  }
  function daftarLangganan(publik) {
    return navigator.serviceWorker.ready.then(function(reg) {
      return reg.pushManager.getSubscription().then(function(lama) {
        if (lama && samaKunci(lama.options && lama.options.applicationServerKey, publik)) return lama;
        const buat = function() { return reg.pushManager.subscribe({userVisibleOnly: true, applicationServerKey: kunciByte(publik)}); };
        return lama ? lama.unsubscribe().then(buat, buat) : buat();
      });
    }).then(function(sub) {
      const j = sub.toJSON();
      const tanda = (pengguna() || {}).userId + "|" + j.endpoint + "|" + tglLokal();
      if (baca(K.notifKirim, "") === tanda) return true;
      return api("langganan", {token: sesi, langganan: {endpoint: j.endpoint, keys: j.keys}, perangkat: namaPerangkat()}).then(function(r) {
        if (r && r.success) { tulis(K.notifKirim, tanda); return true; }
        return false;
      });
    });
  }
  function siapkanNotif() {
    if (!sesi || !dukungPush()) return;
    api("vapid", {}, 15000).then(function(r) {
      if (!r || !r.aktif || !r.publik) return;
      const izin = Notification.permission;
      if (izin === "granted") { daftarLangganan(r.publik).catch(function() {}); return; }
      if (izin === "denied") return;
      let ditunda = false;
      try { ditunda = Number(localStorage.getItem(K.notifNanti) || 0) > Date.now(); } catch (e) {}
      if (ditunda) return;
      $("pasang").style.display = "none";
      const kotak = $("notif");
      kotak.style.display = "flex";
      $("notifNanti").onclick = function() {
        kotak.style.display = "none";
        try { localStorage.setItem(K.notifNanti, String(Date.now() + 3 * 86400000)); } catch (e) {}
      };
      $("notifOk").onclick = function() {
        kotak.style.display = "none";
        Promise.resolve(Notification.requestPermission()).then(function(hasil) {
          if (hasil !== "granted") { toast("Notifikasi tidak diizinkan. Bisa diaktifkan lagi lewat pengaturan aplikasi di ponsel.", 6000); return; }
          return daftarLangganan(r.publik).then(function(ok) {
            toast(ok ? "Notifikasi aktif di ponsel ini." : "Notifikasi belum berhasil didaftarkan. Coba buka ulang aplikasi.", 4500);
          });
        }).catch(function() { toast("Notifikasi belum berhasil didaftarkan. Coba buka ulang aplikasi.", 4500); });
      };
    }).catch(function() {});
  }
  // Berhenti berlangganan di ponsel ini; mengembalikan alamat langganan (atau "").
  function hentikanNotif() {
    tulis(K.notifKirim, null);
    if (!dukungPush()) return Promise.resolve("");
    return navigator.serviceWorker.getRegistration().then(function(reg) {
      if (!reg) return "";
      return reg.pushManager.getSubscription().then(function(sub) {
        if (!sub) return "";
        const ep = sub.endpoint;
        return sub.unsubscribe().then(function() { return ep; }, function() { return ep; });
      });
    }).catch(function() { return ""; });
  }

  /* ---------- Ajakan memasang aplikasi ---------- */
  (function() {
    const kotak = $("pasang"), teks = $("pasangTeks"), ok = $("pasangOk");
    const terpasang = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
    let ditunda = false;
    try { ditunda = Number(localStorage.getItem(K.pasang) || 0) > Date.now(); } catch (e) {}
    let ajakan = null;
    $("pasangNanti").onclick = function() {
      kotak.style.display = "none";
      try { localStorage.setItem(K.pasang, String(Date.now() + 7 * 86400000)); } catch (e) {}
    };
    window.addEventListener("beforeinstallprompt", function(e) {
      e.preventDefault();
      ajakan = e;
      if (!terpasang && !ditunda && $("notif").style.display !== "flex") kotak.style.display = "flex";
    });
    ok.onclick = function() {
      if (!ajakan) { kotak.style.display = "none"; return; }
      ajakan.prompt();
      ajakan.userChoice.finally(function() { ajakan = null; kotak.style.display = "none"; });
    };
    window.addEventListener("appinstalled", function() { kotak.style.display = "none"; });
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    if (ios && !terpasang && !ditunda) {
      teks.innerHTML = "";
      teks.appendChild(el("b", null, "Pasang PRESISI"));
      teks.appendChild(document.createTextNode("Ketuk tombol Bagikan (kotak dengan panah ke atas), lalu pilih “Tambah ke Layar Utama”."));
      ok.textContent = "Mengerti";
      ok.onclick = function() { $("pasangNanti").onclick(); };
      kotak.style.display = "flex";
    }
  })();

  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(function() {});

  mulai();
})();
