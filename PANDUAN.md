# Panduan sambungan: Render + Google Apps Script + Billplz

Aliran: pembeli isi borang di landing page (Render) → Apps Script cipta bil Billplz dan simpan tempahan dalam Google Sheet → pembeli bayar di Billplz → Billplz panggil Apps Script → script semak bil terus dengan Billplz → jika sah dibayar, PDF dari Google Drive dihantar ke e-mel pembeli dan Sheet ditanda "Dibayar".

> Fail PDF e-book **tidak** diletakkan dalam repo ini supaya tiada sesiapa boleh muat turun tanpa membayar. Simpan PDF dalam Google Drive anda sahaja.

## 1. Billplz
1. Log masuk Billplz (mula dengan sandbox: https://www.billplz-sandbox.com untuk ujian).
2. **Billing > Create Collection** → nama: *The Art of Understanding Yourself*. Salin **Collection ID**.
3. **Settings > Keys & Integration** → salin **API Secret Key**.

## 2. Google Drive dan Google Sheet
1. Muat naik PDF e-book ke Google Drive. Buka fail itu, salin ID dari URL: `drive.google.com/file/d/`**`ID_INI`**`/view`.
2. Cipta Google Sheet baharu (contoh: *Tempahan E-book*). Salin ID dari URL: `docs.google.com/spreadsheets/d/`**`ID_INI`**`/edit`.

## 3. Google Apps Script
1. Pergi ke https://script.google.com → **New project**.
2. Padam kod asal, tampal semua isi `apps-script/Code.gs`, simpan.
3. **Project Settings (ikon gear) > Script Properties > Add**, isi:

| Property | Nilai |
|---|---|
| `BILLPLZ_API_KEY` | API Secret Key Billplz |
| `BILLPLZ_COLLECTION_ID` | Collection ID |
| `BILLPLZ_SANDBOX` | `true` semasa ujian, `false` untuk jualan sebenar |
| `SHEET_ID` | ID Google Sheet |
| `PDF_FILE_ID` | ID fail PDF |
| `SITE_URL` | URL Render, contoh `https://art-of-understanding-yourself.onrender.com/` |
| `CONTACT_EMAIL` | `officialjelajahminda@gmail.com` |
| `WEBAPP_URL` | isi selepas langkah 5 |

4. Pilih fungsi **setup** di bar atas → **Run** → benarkan akses (Sheet, Drive, Gmail, sambungan luar).
5. **Deploy > New deployment** → jenis **Web app** → *Execute as*: **Me**, *Who has access*: **Anyone** → **Deploy**. Salin URL yang berakhir dengan `/exec`.
6. Kembali ke Script Properties, isi `WEBAPP_URL` dengan URL itu.

## 4. Landing page
1. Dalam `index.html`, cari `const APPS_SCRIPT_URL = "";` dan isi dengan URL `/exec` tadi.
2. Commit dan push. Render akan deploy semula secara automatik.

## 5. Uji
1. Dengan `BILLPLZ_SANDBOX=true`, isi borang di landing page dan bayar menggunakan bank ujian di sandbox.
2. Semak: anda kembali ke landing page dengan mesej "Terima kasih", e-mel dengan PDF diterima, dan Sheet menunjukkan **Dibayar**.
3. Bila semua berjalan, tukar ke akaun Billplz sebenar: kemas kini `BILLPLZ_API_KEY`, `BILLPLZ_COLLECTION_ID` dan tetapkan `BILLPLZ_SANDBOX` = `false`.

## Nota
- Setiap kali anda ubah `Code.gs`, buat **Deploy > Manage deployments > Edit > New version** supaya URL `/exec` yang sama guna kod baharu.
- Hantar semula e-book secara manual: dalam fungsi `resendForBill`, isi Bill ID, kemudian Run.
- Had e-mel Apps Script akaun Gmail biasa ialah lebih kurang 100 penerima sehari.
