/**
 * The Art of Understanding Yourself — Billplz + Google Sheet + hantar e-book
 *
 * Script Properties yang perlu diisi (Project Settings > Script Properties):
 *   BILLPLZ_API_KEY        Secret key Billplz (Settings > Keys & Integration)
 *   BILLPLZ_COLLECTION_ID  ID collection Billplz untuk e-book ini
 *   BILLPLZ_SANDBOX        "true" untuk ujian sandbox, "false" untuk bayaran sebenar
 *   SHEET_ID               ID Google Sheet untuk rekod tempahan
 *   PDF_FILE_ID            ID fail PDF e-book dalam Google Drive
 *   SITE_URL               URL landing page di Render (contoh https://nama.onrender.com/)
 *   WEBAPP_URL             URL web app Apps Script ini (berakhir dengan /exec)
 *   CONTACT_EMAIL          (pilihan) e-mel untuk pembeli membalas
 */

const PRICE_CENTS = 1790;               // RM17.90
const PRODUCT = 'The Art of Understanding Yourself (E-book)';
const SHEET_NAME = 'Tempahan';
const HEADERS = ['Masa', 'Bill ID', 'Nama', 'E-mel', 'Telefon', 'Jumlah (RM)', 'Status', 'Masa bayar', 'E-book dihantar'];

function cfg_(key, optional) {
  const v = PropertiesService.getScriptProperties().getProperty(key);
  if (!v && !optional) throw new Error('Script Property belum diisi: ' + key);
  return v || '';
}

function api_() {
  return cfg_('BILLPLZ_SANDBOX', true) === 'true'
    ? 'https://www.billplz-sandbox.com/api/v3'
    : 'https://www.billplz.com/api/v3';
}

function auth_() {
  return { Authorization: 'Basic ' + Utilities.base64Encode(cfg_('BILLPLZ_API_KEY') + ':') };
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function sheet_() {
  const ss = SpreadsheetApp.openById(cfg_('SHEET_ID'));
  let sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) sh = ss.insertSheet(SHEET_NAME);
  if (sh.getLastRow() === 0) {
    sh.appendRow(HEADERS);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, HEADERS.length).setFontWeight('bold');
  }
  return sh;
}

/** Jalankan sekali dari editor untuk sediakan Sheet dan beri kebenaran. */
function setup() {
  sheet_();
  DriveApp.getFileById(cfg_('PDF_FILE_ID')).getName();
  Logger.log('Sedia. Sheet dan fail PDF boleh diakses.');
}

/* ---------- Titik masuk web app ---------- */

function doPost(e) {
  try {
    let body = {};
    try { body = JSON.parse((e.postData && e.postData.contents) || '{}'); } catch (_) {}

    // 1) Borang dari landing page
    if (body.action === 'order') return json_(createOrder_(body));

    // 2) Callback dari Billplz (form-encoded, ada parameter id)
    if (e.parameter && e.parameter.id) {
      processBill_(e.parameter.id);
      return ContentService.createTextOutput('OK');
    }
    return json_({ ok: false, error: 'Permintaan tidak dikenali.' });
  } catch (err) {
    console.error(err);
    return json_({ ok: false, error: 'Ralat pelayan. Sila cuba lagi sebentar.' });
  }
}

function doGet(e) {
  try {
    // Pembeli kembali ke landing page selepas bayar; halaman minta pengesahan di sini
    if (e.parameter.action === 'verify' && e.parameter.bill) return json_(processBill_(e.parameter.bill));
    return json_({ ok: true, service: 'ebook-billplz' });
  } catch (err) {
    console.error(err);
    return json_({ ok: false, error: 'Ralat pelayan.' });
  }
}

/* ---------- Cipta bil ---------- */

function createOrder_(b) {
  const name = String(b.name || '').trim().slice(0, 100);
  const email = String(b.email || '').trim().toLowerCase().slice(0, 150);
  let phone = String(b.phone || '').replace(/\D/g, '');
  if (phone.startsWith('0')) phone = '6' + phone;

  if (name.length < 2) return { ok: false, error: 'Sila isi nama penuh.' };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: 'Alamat e-mel tidak sah.' };
  if (phone && !/^60\d{8,10}$/.test(phone)) return { ok: false, error: 'Nombor telefon tidak sah. Contoh: 0123456789' };

  const payload = {
    collection_id: cfg_('BILLPLZ_COLLECTION_ID'),
    email: email,
    name: name,
    amount: String(PRICE_CENTS),
    description: PRODUCT,
    callback_url: cfg_('WEBAPP_URL'),
    redirect_url: cfg_('SITE_URL'),
  };
  if (phone) payload.mobile = phone;

  const res = UrlFetchApp.fetch(api_() + '/bills', {
    method: 'post', headers: auth_(), payload: payload, muteHttpExceptions: true,
  });
  const code = res.getResponseCode();
  const bill = JSON.parse(res.getContentText() || '{}');
  if (code >= 300 || !bill.url) {
    console.error('Billplz create bill gagal', code, res.getContentText());
    return { ok: false, error: 'Tidak dapat membuka halaman bayaran. Sila cuba lagi.' };
  }

  sheet_().appendRow([new Date(), bill.id, name, email, phone ? "'" + phone : '', PRICE_CENTS / 100, 'Belum bayar', '', '']);
  return { ok: true, url: bill.url };
}

/* ---------- Sahkan bayaran & hantar e-book ---------- */

function processBill_(id) {
  id = String(id || '');
  if (!/^[A-Za-z0-9_-]{4,40}$/.test(id)) return { ok: false, error: 'Bil tidak sah.' };

  // Sentiasa semak status terus dengan Billplz, bukan percaya parameter URL
  const res = UrlFetchApp.fetch(api_() + '/bills/' + id, { headers: auth_(), muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) return { ok: false, error: 'Bil tidak dijumpai.' };
  const bill = JSON.parse(res.getContentText());

  const paid = bill.paid === true && bill.state === 'paid' && Number(bill.paid_amount) >= PRICE_CENTS;
  if (!paid) return { ok: true, paid: false };

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh = sheet_();
    const ids = sh.getRange(2, 2, Math.max(sh.getLastRow() - 1, 1), 1).getValues().map(r => String(r[0]));
    let row = ids.indexOf(id) + 2;
    if (row < 2) {
      sh.appendRow([new Date(), id, bill.name, bill.email, '', Number(bill.amount) / 100, 'Belum bayar', '', '']);
      row = sh.getLastRow();
    }
    const sentCell = sh.getRange(row, 9);
    if (!sentCell.getValue()) {
      sendEbook_(bill.email, bill.name);
      sh.getRange(row, 7, 1, 3).setValues([['Dibayar', bill.paid_at ? new Date(bill.paid_at) : new Date(), new Date()]]);
    }
    return { ok: true, paid: true, email: mask_(bill.email) };
  } finally {
    lock.releaseLock();
  }
}

function sendEbook_(to, name) {
  const pdf = DriveApp.getFileById(cfg_('PDF_FILE_ID')).getBlob().setName('The-Art-of-Understanding-Yourself.pdf');
  const contact = cfg_('CONTACT_EMAIL', true);
  const first = String(name || '').split(' ')[0] || 'pembaca';
  const text =
    'Assalamualaikum dan salam sejahtera ' + first + ',\n\n' +
    'Terima kasih kerana membeli e-book "The Art of Understanding Yourself".\n' +
    'Fail PDF e-book anda dilampirkan bersama e-mel ini.\n\n' +
    'Baca perlahan-lahan, satu bab pada satu masa. Semoga perjalanan anda ke dalam diri dipenuhi ketenangan dan makna.\n\n' +
    (contact ? 'Jika ada sebarang masalah, balas e-mel ini atau hubungi ' + contact + '.\n\n' : '') +
    'Salam hormat.';
  const opts = { attachments: [pdf], name: 'The Art of Understanding Yourself' };
  if (contact) opts.replyTo = contact;
  MailApp.sendEmail(to, 'E-book anda: The Art of Understanding Yourself', text, opts);
}

function mask_(email) {
  const [u, d] = String(email).split('@');
  return u.slice(0, 2) + '***@' + d;
}

/** Hantar semula e-book secara manual: isi Bill ID dan jalankan dari editor. */
function resendForBill() {
  const BILL_ID = 'ISI_BILL_ID_DI_SINI';
  const sh = sheet_();
  const ids = sh.getRange(2, 2, sh.getLastRow() - 1, 1).getValues().map(r => String(r[0]));
  const row = ids.indexOf(BILL_ID) + 2;
  if (row < 2) throw new Error('Bill ID tiada dalam Sheet');
  sh.getRange(row, 9).clearContent();
  Logger.log(JSON.stringify(processBill_(BILL_ID)));
}
