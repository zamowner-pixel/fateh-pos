# Fateh POS — panduan pasang (Supabase + GitHub)

App POS untuk Fateh Crispy Station. Data disimpan dalam Supabase, app dibuka dari GitHub Pages
dan di-install ke Home Screen iPhone / iPad / Android. App boleh jual walaupun tiada internet,
kemudian sync sendiri bila internet kembali.

Masa diperlukan: lebih kurang 30–40 minit, sekali sahaja.

---

## BAHAGIAN A — Supabase (tempat simpan data)

### A1. Buat projek
1. Masuk **supabase.com** → **New project**.
2. Nama: `fateh-pos` · Region: **Southeast Asia (Singapore)** · isi database password (simpan).
3. Tunggu projek siap (±2 minit).

> Kalau projek diletak dalam organisasi **Pro**, ia tak akan pernah "pause".
> Kalau dalam organisasi **Free**, ia pause selepas 7 hari tiada aktiviti — kalau kedai jual setiap hari, ia kekal hidup.

### A2. Cipta jadual & keselamatan
1. Menu kiri → **SQL Editor** → **New query**.
2. Buka fail `supabase/schema.sql`, salin **semua**, tampal, tekan **Run**.
3. Patut keluar "Success. No rows returned".

### A3. Pasang fungsi urus staff (Edge Function)
1. Menu kiri → **Edge Functions** → **Deploy a new function** → **Via Editor**.
2. Nama function: `staff-admin` (mesti tepat).
3. Padam contoh kod, tampal isi fail `supabase/functions/staff-admin/index.ts` → **Deploy**.

### A4. Cipta akaun ADMIN pertama
1. Menu kiri → **Authentication** → **Users** → **Add user** → **Create new user**.
2. Email: `admin@fatehpos.app` · Password: **PIN 6 digit pilihan anda** (contoh 482915).
3. Tandakan **Auto Confirm User** → **Create user**.
4. Kembali ke **SQL Editor**, jalankan:

```sql
insert into public.profiles (id, staff_code, name, role, perms, active)
select id, 'ADMIN', 'Admin', 'admin', '{}', true
from auth.users where email = 'admin@fatehpos.app';
```

Log masuk app nanti: **ID = ADMIN**, **PIN = password tadi**.

### A5. Ambil kunci sambungan
Menu kiri → **Project Settings** → **API** (atau **Data API** / **API Keys**). Salin:
- **Project URL** — contoh `https://abcd1234.supabase.co`
- **anon public** key (atau **publishable** key)

⚠️ JANGAN guna `service_role` / `secret` key dalam app.

---

## BAHAGIAN B — GitHub (tempat app dibuka & di-install)

### B1. Isi config.js
Buka `config.js`, isi:
```js
url: "https://abcd1234.supabase.co",
anonKey: "eyJhbGciOi...",
```
Simpan.

### B2. Upload ke GitHub
1. Masuk **github.com** → **New repository** → nama `fateh-pos` → **Public** → **Create repository**.
2. Tekan **uploading an existing file**.
3. Seret **semua fail & folder** dari folder ini (index.html, app.js, config.js, sw.js, manifest.json,
   logo.png, logored.png, icon-*.png, folder `fonts`, `.nojekyll`).
   Folder `supabase` tak perlu di-upload (boleh, tapi tak digunakan oleh app).
4. **Commit changes**.

> Repo mesti Public untuk GitHub Pages percuma. Kunci `anon` memang direka untuk didedahkan —
> data dilindungi oleh peraturan keselamatan (RLS) dalam schema.sql.

### B3. Hidupkan GitHub Pages
1. Dalam repo → **Settings** → **Pages**.
2. Source: **Deploy from a branch** · Branch: **main** · Folder: **/ (root)** → **Save**.
3. Tunggu 1–2 minit. Link app keluar di atas: `https://NAMAGITHUB.github.io/fateh-pos/`

---

## BAHAGIAN C — Pasang di phone

1. Buka link GitHub Pages tadi:
   - **iPhone/iPad:** guna **Safari** → butang Share → **Add to Home Screen**.
   - **Android:** guna **Chrome** → ⋮ → **Install app** / **Add to Home screen**.
2. Buka dari ikon Fateh di Home Screen.
3. Log masuk **ADMIN** + PIN → namakan peranti (contoh "iPad Admin").
4. **Lagi → Urus Staff → + Tambah Staff** — isi nama, ID & PIN dijana sendiri, pilih akses → Simpan.
   Beritahu staff ID & PIN mereka.
5. Di phone staff: buka link → Add to Home Screen → log masuk dengan ID & PIN sendiri.

Log masuk kali pertama perlu internet. Selepas itu app boleh jual tanpa internet.

---

## Penggunaan harian

| Siapa | Apa |
|---|---|
| Staff | Jual → Bayar (COD / Pickup / Walk-in) → Order (tukar status Merah → Kuning → Hijau) |
| Admin | Pantau (jualan setiap staff, amaran), Aktiviti (siapa buat apa), Stok, Ringkasan & Profit |

- Titik hijau "Sync" di skrin Jual = semua rekod sudah sampai ke server.
- Titik kuning "Offline · N menunggu" = rekod disimpan dalam phone, akan dihantar bila ada internet.
- Jangan log keluar semasa masih ada rekod menunggu.

## Kemas kini app kemudian
1. Ganti fail yang diubah di GitHub (Add file → Upload files).
2. Dalam `sw.js`, tukar `fateh-pos-v1` → `fateh-pos-v2` (dan seterusnya) supaya phone ambil versi baru.
3. Phone akan dapat versi baru bila app dibuka dua kali dengan internet.

## Mod demo
Kalau `config.js` dibiarkan kosong, app jalan dalam **mod demo** (data dalam phone sahaja):
ID `ADMIN` / PIN `123456`, atau `FCS02` / `111111`. Sesuai untuk cuba app sebelum Supabase siap.

## Masalah biasa
- **"ID atau PIN salah"** untuk admin pertama → semak langkah A4 (email mesti `admin@fatehpos.app`, Auto Confirm ditanda).
- **"Profil staff belum dicipta"** → SQL di langkah A4.4 belum dijalankan.
- **Tambah staff gagal** → Edge Function `staff-admin` belum di-deploy (A3), atau nama function tak tepat.
- **Ubah `emailDomain`** dalam config.js hanya sebelum staff pertama dicipta.
