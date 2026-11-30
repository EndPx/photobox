import {api} from './checkout.js';

const root = document.querySelector('#app');
const logout = document.querySelector('#cashier-logout');
const money = value => new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(value);
const wita = new Intl.DateTimeFormat('id-ID',{timeZone:'Asia/Makassar',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
const modes = {sandbox:'Sandbox Midtrans',production:'Produksi'};
const statuses = {pending:'Menunggu QRIS',paid:'Dibayar',completed:'Foto selesai',canceled:'Dibatalkan',expired:'Kedaluwarsa',failed:'Gagal'};

async function open() {
  try {
    const state = await api('cashier/status');
    logout.hidden = !state.authorized;
    if (state.authorized) return await dashboard();
    delete document.body.dataset.admin;
    if (!state.configured) {
      root.innerHTML = '<section class="checkout-panel"><h1>Admin belum siap</h1><p>Atur kredensial admin di environment backend.</p></section>';
      return;
    }
    root.innerHTML = `<section class="checkout-panel"><h1>Masuk admin</h1>
      <form id="cashier-access">
        <label class="form-field">Username <input name="username" maxlength="128" required autocomplete="username" spellcheck="false" autocapitalize="none"></label>
        <label class="form-field">Password <input name="password" type="password" maxlength="512" required autocomplete="current-password"></label>
        <button class="primary">Masuk</button>
        <p role="status" class="input-hint" id="login-status"></p>
      </form></section>`;
    submit('#cashier-access',async values=>{
      await api('cashier/login',values);
      await open();
    },'#login-status');
  } catch (error) {
    root.textContent = error.message;
  }
}

function submit(selector, handler, statusSelector) {
  const form = root.querySelector(selector);
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    const button = form.querySelector('button[type=submit], button:not([type])');
    if (button.disabled) return;
    const status = root.querySelector(statusSelector);
    status.textContent = '';
    button.disabled = true;
    try { await handler(Object.fromEntries(new FormData(form))); }
    catch (error) { status.textContent = error.message; }
    finally { button.disabled = false; }
  });
}

let view = 'transactions';

async function dashboard(message='') {
  const voucherDraft = root.querySelector('#voucher-input')?.value ?? '';
  const data = await api('cashier/dashboard');
  const {config} = data;
  const sandbox = config.mode === 'sandbox';
  const menu = [
    ['transactions','Transaksi','M4 5h16M4 12h16M4 19h16M8 5v0M8 12v0M8 19v0'],
    ['vouchers','Voucher','M3 7h18v3a2 2 0 0 0 0 4v3H3v-3a2 2 0 0 0 0-4V7Zm12 1v2m0 4v2'],
    ['settings','Pengaturan','M4 6h16M4 12h16M4 18h16M8 4v4m8 2v4m-5 2v4']
  ];
  const metrics = [
    ['Total transaksi',data.metrics.total],['Hari ini',data.metrics.today],
    ['Minggu ini',data.metrics.week],['Bulan ini',data.metrics.month]
  ];
  const capacity = data.promos.length>=data.promoLimit;
  document.body.dataset.admin='active';
  root.innerHTML = `<div class="admin-shell">
    <header class="admin-mobile-bar">
      <strong>PhotoBox Kasir</strong>
      <button class="secondary admin-menu-toggle" id="admin-menu-toggle" type="button" aria-expanded="false" aria-controls="admin-sidebar">Menu kasir</button>
    </header>
    <button class="admin-backdrop" id="admin-backdrop" type="button" aria-label="Tutup menu" tabindex="-1" hidden></button>
    <aside class="admin-sidebar" id="admin-sidebar">
      <a class="admin-brand" href="/"><span class="obor-logo" aria-hidden="true"><img src="/art/logo.webp" alt=""></span>
        <span><strong>PhotoBox</strong><small>Simpang Samping Obor</small></span></a>
      <nav aria-label="Menu kasir">${menu.map(([id,label,path])=>`<button type="button" data-admin-view="${id}" ${view===id?'aria-current="page"':''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>${label}</button>`).join('')}</nav>
      <div class="admin-sidebar-footer">
        <a class="admin-kiosk-link" href="/">Buka layar PhotoBox</a>
        <div id="admin-logout-slot"></div>
      </div>
    </aside>
    <div class="admin-content">
      <section class="admin-view" data-admin-panel="vouchers" ${view==='vouchers'?'':'hidden'}>
        <header class="admin-view-header"><div><h1>Voucher</h1><p>Potongan Rp5.000 per sesi.</p></div></header>
        <div class="admin-vouchers-layout">
          <section class="admin-surface admin-voucher-form">
            <h2>Buat voucher</h2>
            <form id="issue-form" class="issue-form">
              <label class="form-field" for="voucher-input">Kode voucher
                <input id="voucher-input" name="code" required minlength="3" maxlength="12" pattern="[A-Za-z0-9]{3,12}"
                  placeholder="OBOR2026" autocomplete="off" autocapitalize="characters" spellcheck="false"
                  aria-describedby="voucher-format issue-status" ${capacity?'disabled':''}>
              </label>
              <p id="voucher-format" class="input-hint">${capacity?'Nonaktifkan salah satu kode untuk membuat yang baru.':'3–12 huruf atau angka, tanpa spasi.'}</p>
              <button class="primary" ${capacity?'disabled':''}>Buat kode baru</button>
            </form>
            <p id="issue-status" role="status" class="input-hint"></p>
          </section>
          <section class="admin-surface admin-voucher-list">
            <div class="admin-section-head"><h2>Kode aktif</h2><span class="admin-count">${data.promos.length} / ${data.promoLimit}</span></div>
            <p>Setiap kode bisa dipakai ulang selama aktif.</p>
            <div class="promo-list" id="promo-list"></div>
          </section>
        </div>
      </section>
      <section class="admin-view" data-admin-panel="settings" ${view==='settings'?'':'hidden'}>
        <header class="admin-view-header"><div><h1>Pengaturan</h1><p>Atur sesi foto dan cek koneksi pembayaran.</p></div></header>
        <section class="admin-surface admin-settings">
          <div class="admin-section-head"><h2>Sesi dan QRIS</h2><span class="admin-mode">${modes[config.mode]}</span></div>
          <p>${data.ready?'QRIS terkonfigurasi':'QRIS belum terhubung'}</p>
          <form id="config-form">
            <div class="settings-grid"><p>Harga per sesi <strong>${money(config.price)}</strong></p>
              <label class="form-field">Hitung mundur per pose<select name="countdown">${[3,5,8].map(n=>`<option value="${n}" ${n===config.countdown?'selected':''}>${n} detik</option>`).join('')}</select></label>
            </div>
            ${data.modeLocked ? '' : `<label class="form-field">Mode pembayaran<select name="mode"><option value="production" ${config.mode==='production'?'selected':''}>Produksi · pembayaran asli</option><option value="sandbox" ${config.mode==='sandbox'?'selected':''}>Midtrans Sandbox · uji</option></select></label>`}
            <button class="primary">Simpan pengaturan</button>
          </form>
          <p id="config-status" role="status" class="input-hint"></p>
        </section>
      </section>
      <section class="admin-view cashier-ledger" data-admin-panel="transactions" ${view==='transactions'?'':'hidden'}>
        <header class="admin-view-header">
          <div><h1>Pembayaran Photobox</h1><p>Ringkasan dan riwayat pembayaran · waktu Tabalong (WITA).</p></div>
          <span class="admin-mode">${modes[config.mode]}</span>
        </header>
        <div class="admin-summary">
          <div class="admin-revenue"><span>${sandbox?'Total nilai uji':'Total diterima'}</span><strong>${money(data.metrics.revenue)}</strong></div>
          <div class="admin-pending"><span>Menunggu QRIS</span><strong>${data.pending}</strong></div>
        </div>
        <div class="metrics admin-metrics">${metrics.map(([label,value])=>`<div class="metric"><span>${label}</span><strong>${value}</strong></div>`).join('')}</div>
        <section class="admin-surface admin-ledger-panel">
          <div class="admin-section-head"><h2>Riwayat pembayaran</h2><button class="secondary" id="refresh-ledger" type="button">Segarkan</button></div>
          <div class="ledger-scroll"><table class="history">
            <thead><tr><th scope="col">Sesi</th><th scope="col">Waktu</th><th scope="col">Total</th><th scope="col">Potongan</th><th scope="col">Status</th><th scope="col"><span class="sr-only">Tindakan</span></th></tr></thead>
            <tbody id="payments-list"></tbody>
          </table></div>
          <p id="ledger-status" class="input-hint" role="status"></p>
        </section>
      </section>
    </div>
  </div>`;
  root.querySelector('#admin-logout-slot').append(logout);
  root.querySelector('#voucher-input').value = voucherDraft;
  root.querySelector(view==='vouchers'?'#issue-status':'#config-status').textContent = message;
  const menuToggle = root.querySelector('#admin-menu-toggle');
  const sidebar = root.querySelector('#admin-sidebar');
  const backdrop = root.querySelector('#admin-backdrop');
  const content = root.querySelector('.admin-content');
  const setMenu = expanded=>{
    menuToggle.setAttribute('aria-expanded',expanded);
    sidebar.classList.toggle('open',expanded);
    backdrop.hidden=!expanded;
    content.inert=expanded;
    if(expanded) sidebar.querySelector('[aria-current]').focus();
    else menuToggle.focus();
  };
  menuToggle.addEventListener('click',()=>setMenu(menuToggle.getAttribute('aria-expanded')!=='true'));
  backdrop.addEventListener('click',()=>setMenu(false));
  sidebar.addEventListener('keydown',event=>{
    if(event.key==='Escape' && !backdrop.hidden) setMenu(false);
  });
  const views = root.querySelectorAll('[data-admin-view]');
  const panels = root.querySelectorAll('[data-admin-panel]');
  views.forEach(button=>button.addEventListener('click',()=>{
    view = button.dataset.adminView;
    views.forEach(item=>{
      if (item===button) item.setAttribute('aria-current','page');
      else item.removeAttribute('aria-current');
    });
    panels.forEach(panel=>panel.hidden=panel.dataset.adminPanel!==view);
    if (!backdrop.hidden) setMenu(false);
  }));
  const list = root.querySelector('#payments-list');
  for (const payment of data.latest) {
    const row = list.insertRow();
    for (const value of [payment.reference,wita.format(payment.created_at),money(payment.total),money(payment.discount)]) {
      row.insertCell().textContent=value;
    }
    const status = document.createElement('span');
    status.className='admin-payment-status';
    status.dataset.status=payment.status;
    status.textContent=statuses[payment.status]||payment.status;
    row.insertCell().append(status);
    const buttonCell = row.insertCell();
    if (payment.status === 'pending') {
      const button = document.createElement('button');
      button.className = 'quiet admin-row-action';
      button.textContent = 'Cek QRIS';
      button.addEventListener('click',async()=>{
        button.disabled = true;
        try {
          await api('cashier/refresh',{reference:payment.reference});
          await dashboard();
        } catch (error) {
          root.querySelector('#ledger-status').textContent = error.message;
          button.disabled = false;
        }
      });
      buttonCell.append(button);
    }
  }
  if (!data.latest.length) root.querySelector('#ledger-status').textContent = 'Belum ada sesi QRIS.';
  root.querySelector('#refresh-ledger').addEventListener('click',()=>dashboard().catch(error=>root.querySelector('#ledger-status').textContent=error.message));
  const promoList = root.querySelector('#promo-list');
  const promoStatus = root.querySelector('#issue-status');
  if (!data.promos.length) promoList.textContent = 'Belum ada kode voucher aktif.';
  for (const promo of data.promos) {
    const row = document.createElement('div');
    row.className = 'promo-row';
    const code = promo.code;
    const label = document.createElement('strong');
    label.textContent = code;
    const copy = document.createElement('button');
    copy.className = 'secondary';
    copy.textContent = 'Salin';
    copy.addEventListener('click',async()=>{
      try { await navigator.clipboard.writeText(code); promoStatus.textContent = 'Kode disalin.'; }
      catch { promoStatus.textContent = 'Salin kode yang tertera di layar.'; }
    });
    const disable = document.createElement('button');
    disable.className = 'quiet';
    disable.textContent = 'Nonaktifkan';
    disable.addEventListener('click',async()=>{
      if (!window.confirm('Nonaktifkan kode voucher ini?')) return;
      disable.disabled = true;
      try {
        await api('cashier/voucher/revoke',{code:promo.code});
        await dashboard('Kode dinonaktifkan. Kamu bisa membuat kode pengganti.');
      } catch (error) {
        promoStatus.textContent = error.message;
        disable.disabled = false;
      }
    });
    row.append(label,copy,disable);
    promoList.append(row);
  }
  submit('#issue-form',async values=>{
    const {code} = await api('cashier/voucher',values);
    root.querySelector('#voucher-input').value = '';
    await dashboard('Kode '+code+' siap digunakan.');
  },'#issue-status');
  submit('#config-form',async values=>{
    await api('cashier/config',values);
    await dashboard('Pengaturan tersimpan.');
  },'#config-status');
}

logout.addEventListener('click',async()=>{
  try { await api('cashier/logout',{}); await open(); }
  catch (error) { root.textContent=error.message; }
});
open();
