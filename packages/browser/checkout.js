export async function api(path, data) {
  const response = await fetch('/api/' + path, data === undefined ? {} : {
    method:'POST',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify(data)
  });
  let value;
  try { value = await response.json(); }
  catch { throw new Error('Koneksi terputus atau akun perlu masuk kembali.'); }
  if (!response.ok) {
    const error = new Error(value.error || 'Terjadi gangguan. Coba lagi.');
    error.status = response.status;
    throw error;
  }
  return value;
}

const activeKey = 'st-active-checkout-v2';
const amount = number => new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(number);
const token = () => Array.from(crypto.getRandomValues(new Uint8Array(32)),byte=>byte.toString(16).padStart(2,'0')).join('');

function loadCheckout() {
  try {
    const data = JSON.parse(localStorage.getItem(activeKey));
    if (/^[a-f0-9]{64}$/.test(data?.id)) return data;
  } catch {}
  return null;
}

export function createCheckout({root,dialog,onPaid,onHome}) {
  let active = loadCheckout();
  let order = null;
  let config = null;
  let appliedCode = '';
  let quote = null;
  let pending = false;
  let visible = false;
  let generation = 0;
  let pollTimer;
  let countdownTimer;
  let wantsQR = false;
  let qrDeadline = null;
  let checkedExpiry = false;

  function remember(value) {
    active = value;
    try {
      if (value) localStorage.setItem(activeKey,JSON.stringify(value));
      else localStorage.removeItem(activeKey);
    } catch {}
  }

  function alert(text) {
    const message = text || '';
    const element = root.querySelector('#payment-message');
    if (element) element.textContent = message;
    const modalMessage = dialog.querySelector('#qris-message');
    if (dialog.open && modalMessage) modalMessage.textContent=message;
  }

  function closeQR(restoreFocus=false) {
    wantsQR=false;
    clearTimeout(countdownTimer);
    if (dialog.open) dialog.close();
    if (restoreFocus) root.querySelector('#open-qris')?.focus({preventScroll:true});
  }

  function hide() {
    visible = false;
    generation++;
    clearTimeout(pollTimer);
    closeQR();
  }

  function tickQR() {
    clearTimeout(countdownTimer);
    if (!dialog.open || !order?.qr) return;
    const timer = dialog.querySelector('#qris-countdown');
    if (qrDeadline === null) {
      timer.textContent='Mengecek masa berlaku';
      return;
    }
    const remaining = Math.max(0,Math.ceil((qrDeadline-performance.now())/1000));
    if (remaining === 0) {
      dialog.querySelector('#payment-qr').hidden=true;
      timer.textContent='Waktu habis. Mengecek status Midtrans…';
      if (!checkedExpiry) {
        checkedExpiry=true;
        check(false);
      }
      return;
    }
    const minutes=String(Math.floor(remaining/60)).padStart(2,'0');
    const seconds=String(remaining%60).padStart(2,'0');
    timer.textContent=minutes+':'+seconds;
    countdownTimer=setTimeout(tickQR,Math.min(1000,Math.max(0,qrDeadline-performance.now())));
  }

  function renderQR() {
    if (!wantsQR || !active || (order && order.status!=='pending')) return;
    const focus = dialog.contains(document.activeElement) ? document.activeElement.id : '';
    const hasQR = Boolean(order?.qr);
    dialog.innerHTML = `
      <div class="modal-head"><h2 id="qris-heading">Bayar dengan QRIS</h2>
        <button class="icon-button" id="close-qris" aria-label="Tutup QRIS" type="button">×</button>
      </div>
      <div class="qr-panel">
        <strong class="qris-amount">${amount(order?.total ?? quote?.total ?? config?.price ?? 35000)}</strong>
        <p id="qris-reference"></p>
        ${hasQR ? `<div class="qris-validity"><span>Masa berlaku</span><strong id="qris-countdown" role="timer"></strong></div>
          <img id="payment-qr" alt="Kode QRIS untuk sesi ini">
          <p>${order.mode==='sandbox'?'Khusus simulator Midtrans Sandbox. Jangan pindai dengan aplikasi bank atau dompet digital.':'Pindai QR dengan aplikasi pembayaran di HP.'}</p>`
          : '<p>QR sedang disiapkan. Jika koneksi terputus, coba lagi dari sesi ini.</p>'}
        <div class="qris-buttons">
          <button class="secondary" id="check-payment" ${pending?'disabled':''}>${hasQR?'Cek status pembayaran':'Coba tampilkan QRIS'}</button>
          ${hasQR?'<button class="quiet" id="cancel-payment">Batalkan QRIS</button>':''}
        </div>
        <p id="qris-message" class="input-hint" role="status"></p>
      </div>`;
    dialog.querySelector('#qris-reference').textContent=order?.reference ?? 'Menyiapkan QRIS…';
    if (hasQR) dialog.querySelector('#payment-qr').src=order.qr;
    dialog.querySelector('#close-qris').addEventListener('click',()=>closeQR(true));
    dialog.querySelector('#check-payment').addEventListener('click',()=>hasQR ? check(true) : start());
    dialog.querySelector('#cancel-payment')?.addEventListener('click',async event=>{
      if (pending) return;
      if (event.currentTarget.dataset.confirm !== 'yes') {
        event.currentTarget.dataset.confirm='yes';
        event.currentTarget.textContent='Ya, batalkan QRIS ini';
        alert('Kalau sudah membayar, pilih Cek status pembayaran.');
        return;
      }
      await check(true,'cancel');
    });
    if (!dialog.open) dialog.showModal();
    else if (focus) document.getElementById(focus)?.focus({preventScroll:true});
    tickQR();
  }

  dialog.addEventListener('cancel',event=>{
    event.preventDefault();
    closeQR(true);
  });

  function leave() {
    hide();
    onHome();
  }

  function renderAccess() {
    root.innerHTML = `<section class="checkout-panel">
      <h1>Masuk ke PhotoBox</h1>
      <form id="access-form">
        <label class="form-field">Password dari kasir
          <input name="password" type="password" maxlength="64" required autocomplete="off" autocapitalize="none">
        </label>
        <div class="button-row">
          <button class="primary" type="submit">Mulai sesi foto</button>
          <button class="quiet" id="payment-home" type="button">Kembali</button>
        </div>
      </form>
      <p id="payment-message" class="input-hint payment-message" role="status"></p>
    </section>`;
    root.querySelector('#payment-home').addEventListener('click',leave);
    root.querySelector('#access-form').addEventListener('submit',async event=>{
      event.preventDefault();
      const form=event.currentTarget;
      const button=form.querySelector('[type=submit]');
      if (button.disabled) return;
      button.disabled=true;
      const run=generation;
      const id=token();
      try {
        await api('order/access',{id,password:form.elements.password.value});
        if(run!==generation) return;
        remember({id,access:true});
        hide();
        onPaid(id);
      } catch(error) {
        if(run===generation) alert(error.message);
      } finally { button.disabled=false; }
    });
  }

  function renderCheckout() {
    const price = order?.baseAmount ?? quote?.baseAmount ?? config?.price ?? 35000;
    const discount = order?.discount ?? quote?.discount ?? 0;
    const total = order?.total ?? quote?.total ?? price;
    const mode = order?.mode || config?.mode;
    const sandbox = mode === 'sandbox';
    const waiting = active && (!order || order.status === 'pending');
    root.innerHTML = `
      <section class="checkout-panel">
        <div class="eyebrow">PEMBAYARAN QRIS</div>
        <h1>Bayar di sini, kakak!</h1>
        ${sandbox ? '<p class="demo-badge">MODE UJI MIDTRANS · tanpa pembayaran asli</p>' : ''}
        <div class="checkout-receipt">
          <div><span>Sesi foto · 2–4 pose</span><strong>${amount(price)}</strong></div>
          <div><span>Potongan promo</span><strong>${discount ? '−' + amount(discount) : '—'}</strong></div>
          <div class="checkout-total"><span>Total</span><strong>${amount(total)}</strong></div>
        </div>
        ${waiting ? `<div class="button-row">
          <button class="primary" id="open-qris">Tampilkan QRIS</button>
          <button class="quiet" id="payment-home">Kembali</button>
        </div>` : `<form id="redeem-form">
          <label class="form-field">Punya kode voucher?
            <span class="input-hint">Masukkan kode dari kasir untuk potongan Rp5.000.</span>
            <span class="redeem-input"><input id="redeem-code" maxlength="12" placeholder="Kode dari kasir" autocapitalize="characters" autocomplete="off"><button type="submit" class="secondary">Pakai kode</button></span>
          </label>
        </form>
        <div class="button-row"><button class="primary" id="pay-qris" ${config?.ready ? '' : 'disabled'}>Tampilkan QRIS</button><button class="quiet" id="payment-home">Kembali</button></div>`}
        <p id="payment-message" class="input-hint payment-message" role="status"></p>
      </section>`;
    const input = root.querySelector('#redeem-code');
    if (input) input.value = appliedCode;
    root.querySelector('#redeem-form')?.addEventListener('submit',applyCode);
    input?.addEventListener('input',()=>{ if (input.value !== appliedCode && appliedCode) alert('Tekan Pakai kode untuk memperbarui potongan.'); });
    root.querySelector('#pay-qris')?.addEventListener('click',begin);
    root.querySelector('#payment-home')?.addEventListener('click',leave);
    root.querySelector('#open-qris')?.addEventListener('click',()=>{
      wantsQR=true;
      renderQR();
      if (!order) check(true);
    });
    renderQR();
    if (!waiting && config && !config.ready) alert('QRIS belum aktif. Hubungi pengelola untuk mengaktifkan Midtrans.');
  }

  async function applyCode(event) {
    event.preventDefault();
    if (pending) return;
    const candidate = root.querySelector('#redeem-code').value.trim().toUpperCase();
    const run = generation;
    pending = true;
    try {
      quote = await api('quote',{code:candidate});
      if (run !== generation) return;
      appliedCode = candidate;
      renderCheckout();
      alert(candidate ? 'Kode berlaku. Potongan Rp5.000 sudah dipakai pada total.' : 'Kode dilepas.');
    } catch (error) {
      if (run !== generation) return;
      quote = null;
      appliedCode = '';
      renderCheckout();
      root.querySelector('#redeem-code').value = candidate;
      alert(error.message);
    } finally { if (run === generation) pending = false; }
  }

  async function begin() {
    if (pending) return;
    const entered = root.querySelector('#redeem-code').value.trim().toUpperCase();
    if (entered !== appliedCode) {
      alert('Tekan Pakai kode untuk memperbarui potongan sebelum membayar.');
      return;
    }
    remember({id:token(),code:entered});
    order = null;
    wantsQR=true;
    checkedExpiry=false;
    qrDeadline=null;
    await start();
  }

  function accept(row) {
    const priorExpiry = order?.expiresAt;
    order = row;
    if (row.status === 'pending' && Number.isFinite(row.expiresAt) && Number.isFinite(row.serverNow)) {
      const remaining = Math.max(0,row.expiresAt-row.serverNow);
      const estimate = performance.now()+remaining;
      if (priorExpiry!==row.expiresAt || qrDeadline===null) {
        qrDeadline=estimate;
        checkedExpiry=false;
      } else qrDeadline=Math.min(qrDeadline,estimate);
    }
    if (row.status === 'paid') {
      hide();
      onPaid(active.id);
      return true;
    }
    if (row.status !== 'pending') {
      closeQR();
      remember(null);
      order = null;
      quote = null;
      appliedCode = '';
      renderCheckout();
      alert({expired:'QRIS kedaluwarsa. Buat QRIS baru untuk melanjutkan.',canceled:'QRIS dibatalkan. Kode promo bisa dipakai lagi.',failed:'Pembayaran gagal. Buat QRIS baru untuk melanjutkan.'}[row.status] || 'Sesi ini sudah selesai.');
      return true;
    }
    return false;
  }

  function schedule() {
    clearTimeout(pollTimer);
    if (!document.hidden && active && visible && order?.status === 'pending') pollTimer = setTimeout(()=>check(false),10000);
  }

  async function start() {
    if (!active || pending) return;
    pending = true;
    const run = generation;
    renderCheckout();
    let errorMessage = '';
    try {
      const row = await api('order/start',active);
      if (run !== generation) return;
      pending = false;
      if (accept(row)) return;
    } catch (error) {
      if (run !== generation) return;
      if ([400,404,409,410].includes(error.status)) {
        closeQR();
        remember(null);
      }
      errorMessage = error.message;
    } finally {
      if (run === generation) {
        pending = false;
        if (active || errorMessage) renderCheckout();
        if (errorMessage) alert(errorMessage);
        schedule();
      }
    }
  }

  async function check(manual,action='status') {
    if (!active || pending) return;
    pending = true;
    clearTimeout(pollTimer);
    const run = generation;
    if (manual) alert('Memeriksa pembayaran…');
    try {
      const row = await api('order/' + action,{id:active.id});
      if (run !== generation) return;
      pending = false;
      const prior = order?.qr;
      const priorExpiry = order?.expiresAt;
      if (accept(row)) return;
      if (prior !== row.qr || priorExpiry !== row.expiresAt || manual) renderCheckout();
      if (manual) alert(qrDeadline!==null && performance.now()>=qrDeadline
        ? 'Menunggu konfirmasi akhir dari Midtrans.'
        : 'Pembayaran belum diterima. Tunggu sebentar setelah memindai QRIS.');
    } catch (error) {
      if (run !== generation) return;
      if (error.status === 404 && !order) {
        pending = false;
        await start();
        return;
      }
      if (error.status === 410) {
        closeQR();
        remember(null);
        order = null;
        renderCheckout();
      }
      if (manual || error.status === 410) alert(error.message);
    } finally {
      if (run === generation) {
        pending = false;
        schedule();
      }
    }
  }

  document.addEventListener('visibilitychange',()=>{
    if (document.hidden) clearTimeout(pollTimer);
    else if (visible && active && order?.status === 'pending') check(false);
  });

  return {
    async open(currentConfig) {
      hide();
      visible = true;
      pending = false;
      config = currentConfig;
      order = null;
      quote = null;
      appliedCode = '';
      wantsQR=Boolean(active);
      qrDeadline=null;
      checkedExpiry=false;
      if (config.passwordAccess) {
        renderAccess();
        if (active) {
          const id=active.id;
          const current=generation;
          const submit=root.querySelector('#access-form [type=submit]');
          submit.disabled=true;
          try {
            const resumed=await api('order/status',{id});
            if(current!==generation) return;
            if (resumed.status==='paid') {
              hide();
              onPaid(id);
            } else {
              remember(null);
            }
          } catch(error) {
            if(current!==generation) return;
            if(error.status===410 || error.status===404) remember(null);
            else alert(error.message);
          } finally { submit.disabled=false; }
        }
        return;
      }
      if (active?.access) remember(null);
      renderCheckout();
      if (active) await check(true);
    },
    hide,
    hasActive:()=>Boolean(active),
    async complete() {
      if (!active) return;
      await api('order/complete',{id:active.id});
      remember(null);
      order = null;
    }
  };
}
