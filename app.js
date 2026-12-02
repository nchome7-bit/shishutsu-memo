(() => {
  'use strict';
  const KEY = 'cardnote-purchases-v1';
  const BUDGET_KEY = 'cardnote-monthly-budgets-v1';
  const $ = (id) => document.getElementById(id);
  const input = $('image-input');
  const form = $('purchase-form');
  const status = $('status');
  const purchases = loadPurchases();
  const budgets = loadBudgets();
  let shownMonth = new Date();
  let currentImage = '';
  let editingId = '';

  function setFormMode(mode) {
    editingId = mode === 'edit' ? editingId : '';
    $('form-title').textContent = mode === 'edit' ? '利用履歴を編集' : mode === 'manual' ? '利用内容を入力' : '読み取り内容を確認';
    $('save-label').textContent = mode === 'edit' ? '変更を保存' : '記録を保存';
  }

  function loadPurchases() {
    try { const value = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(value) ? value : []; }
    catch { return []; }
  }
  function loadBudgets() {
    try { const value = JSON.parse(localStorage.getItem(BUDGET_KEY) || '{}'); return value && typeof value === 'object' && !Array.isArray(value) ? value : {}; }
    catch { return {}; }
  }
  function save() { localStorage.setItem(KEY, JSON.stringify(purchases)); }
  function saveBudgets() { localStorage.setItem(BUDGET_KEY, JSON.stringify(budgets)); }
  function escapeHtml(value) { return String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
  function yen(value) { return '¥' + Number(value || 0).toLocaleString('ja-JP'); }
  function pad(value) { return String(value).padStart(2, '0'); }
  function localDate(d = new Date()) { return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`; }
  function localTime(d = new Date()) { return `${pad(d.getHours())}:${pad(d.getMinutes())}`; }
  function paymentLabel(value) { return ({cash:'現金',paypay:'PayPay',credit:'クレカ',other:'その他',unknown:'支払方法未判定'})[value] || '支払方法未判定'; }
  function setStatus(message, error = false) { status.textContent = message; status.classList.toggle('error', error); }
  function normalizeAmount(text) { return Number(String(text).replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0)-0xFEE0)).replace(/[,.，、円￥¥\s]/g, '').replace(/[^0-9]/g,'')); }

  function parseText(text) {
    const normalizedText = text.normalize('NFKC');
    const lines = normalizedText.split(/\n+/).map(x => x.trim()).filter(Boolean);
    let amount = 0;
    const candidates = [];
    for (const line of lines) {
      if (/\b(?:20)?\d{2}[年/.-]\s*\d{1,2}[月/.-]\s*\d{1,2}日?/.test(line) || /\d{1,2}月\s*\d{1,2}日/.test(line) || /^\D*\d{1,2}[:：時]\d{2}/.test(line)) continue;
      const nums = line.match(/(?:[¥￥]\s*)?[0-9０-９][0-9０-９,，.]*\s*(?:円)?/g) || [];
      for (const token of nums) {
        const n = normalizeAmount(token);
        if (n > 0 && n < 10000000) candidates.push({ n, line, marked: /[¥￥円]|合計|利用金額|決済金額|お支払|支払額|amount|total/i.test(line) });
      }
    }
    candidates.sort((a,b) => (Number(b.marked)-Number(a.marked)) || b.n-a.n);
    if (candidates.length) amount = candidates[0].n;

    const dates = [
      /((?:20)?\d{2})[年/.-]\s*(\d{1,2})[月/.-]\s*(\d{1,2})日?/,
      /(\d{1,2})月\s*(\d{1,2})日/
    ];
    let date = '';
    outer: for (const line of lines) for (let i=0;i<dates.length;i++) {
      const m = line.match(dates[i]);
      if (m) { const year = i===1 ? new Date().getFullYear() : (m[1].length===2 ? 2000+Number(m[1]) : Number(m[1])); date = `${year}-${pad(m[i===1?1:2])}-${pad(m[i===1?2:3])}`; break outer; }
    }
    if (!date) date = localDate();
    const timeMatch = text.match(/(?:^|\D)([0-2]?[0-9])[:：時]([0-5][0-9])(?:分)?(?:\D|$)/);
    const time = timeMatch && Number(timeMatch[1]) < 24 ? `${pad(timeMatch[1])}:${timeMatch[2]}` : '';

    const known = [/セブン[‐ー-]?イレブン|7.?ELEVEN/i,/ファミリーマート|ファミマ/i,/ローソン/i,/ミニストップ/i,/デイリーヤマザキ/i,/セイコーマート/i,/スターバックス|スタバ/i,/マクドナルド|マック/i,/ユニクロ/i,/Amazon/i];
    let merchant = '';
    for (const re of known) { const match = lines.find(line => re.test(line)); if (match) { merchant = match.slice(0,80); break; } }
    if (!merchant) {
      const ignored = /(?:visa|mastercard|jcb|amex|american express|楽天カード|三井住友|カード|クレジット|タッチ|決済|ご利用|利用日|利用日時|利用金額|お支払|合計|金額|円|\d{2,}|ありがとう|receipt|payment|transaction|\*{2,})/i;
      merchant = lines.find(line => line.length >= 2 && line.length <= 35 && !ignored.test(line) && !/^[-ー―:：\s]+$/.test(line)) || '';
    }
    const normalized = normalizedText.toLowerCase().replace(/[\s　]/g, '');
    let payment = 'unknown';
    if (/paypay|ペイペイ/.test(normalized)) payment = 'paypay';
    else if (/現金|お預り|お釣り|おつり|釣銭/.test(normalized)) payment = 'cash';
    else if (/クレジット|credit|visa|mastercard|jcb|amex|タッチ決済|カード決済/.test(normalized)) payment = 'credit';
    else if (/交通系ic|suica|pasmo|quicpay|waon|nanaco|楽天edy|電子マネー/.test(normalized)) payment = 'other';
    const products = [];
    const productIgnore = /小計|合計|税込|税抜|消費税|お預り|お釣り|釣銭|現金|クレジット|paypay|ペイペイ|電話|レジ|担当|領収|お買上|お買い上げ|点数|\*{3,}/i;
    for (const line of lines) {
      if (!/[0-9０-９]/.test(line) || productIgnore.test(line) || line.length > 55) continue;
      const stripped = line.replace(/(?:[¥￥]\s*)?[0-9０-９][0-9０-９,，.]*\s*(?:円)?/g, '').replace(/[×xX＊*]\s*[0-9０-９]+/g, '').replace(/[0-9０-９]/g, '').replace(/[\s　:：=()（）・\-]+/g, '').trim();
      if (stripped.length >= 2 && !/^(?:No|id|tel)$/i.test(stripped) && !products.includes(stripped)) products.push(stripped);
    }
    return { merchant, amount, date, time, payment, products: products.slice(0, 12) };
  }

  function openReview(file) {
    if (!file || !file.type.startsWith('image/')) { setStatus('画像ファイルを選んでください。', true); return; }
    setFormMode('new');
    form.reset();
    setStatus('画像を読み取っています… 初回は日本語データの読み込みに少し時間がかかります。');
    form.hidden = true;
    const reader = new FileReader();
    reader.onload = async () => {
      currentImage = reader.result;
      $('preview').src = currentImage;
      $('preview-wrap').hidden = false;
      try {
        if (!window.Tesseract) throw new Error('OCRライブラリを読み込めませんでした。');
        const result = await Tesseract.recognize(currentImage, 'jpn+eng', { logger: m => { if (m.status === 'recognizing text') setStatus(`文字を読み取り中… ${Math.round(m.progress*100)}%`); } });
        const fields = parseText(result.data.text || '');
        $('merchant').value = fields.merchant;
        setFormMode('new');
        $('amount').value = fields.amount || '';
        $('date').value = fields.date;
        $('time').value = fields.time;
        $('payment-method').value = fields.payment;
        $('products').value = fields.products.join('\n');
        $('memo').value = '';
        form.hidden = false;
        setStatus(fields.merchant || fields.amount ? '読み取りました。内容を確認して保存してください。' : '文字をうまく読み取れませんでした。画像を見ながら入力してください。');
        form.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      } catch (error) {
        form.hidden = false;
        $('date').value = localDate(); $('time').value=''; $('payment-method').value='unknown'; $('products').value=''; $('merchant').value=''; $('amount').value='';
        setStatus(`${error.message || '読み取りに失敗しました。'} 店名と金額を入力してください。`, true);
      }
    };
    reader.onerror = () => setStatus('画像を開けませんでした。別の画像をお試しください。', true);
    reader.readAsDataURL(file);
  }

  function render() {
    const year = shownMonth.getFullYear(), month = shownMonth.getMonth();
    const monthKey = `${year}-${pad(month+1)}`;
    const items = purchases.filter(p => p.date && p.date.startsWith(monthKey)).sort((a,b) => b.date.localeCompare(a.date) || String(b.time||'').localeCompare(String(a.time||'')) || b.createdAt-a.createdAt);
    $('month-label').textContent = `${year}年 ${month+1}月`;
    $('month-total').textContent = yen(items.reduce((sum,p) => sum + Number(p.amount),0));
    const spent = items.reduce((sum,p) => sum + Number(p.amount),0);
    const budget = Number(budgets[monthKey]) || 0;
    $('budget-box').classList.toggle('over', budget > 0 && spent > budget);
    $('budget-input').value = budget || '';
    if (!budget) {
      $('budget-status').textContent = '予算未設定';
      $('budget-message').textContent = '月の予算を設定すると、利用額との比較を表示します。';
      $('budget-progress').style.width = '0%';
    } else {
      const ratio = spent / budget;
      $('budget-progress').style.width = `${Math.min(ratio * 100, 100)}%`;
      if (spent > budget) {
        $('budget-status').textContent = '予算オーバー';
        $('budget-message').textContent = `予算を ${yen(spent-budget)} 超えています`;
      } else {
        $('budget-status').textContent = `残り ${yen(budget-spent)}`;
        $('budget-message').textContent = `予算 ${yen(budget)} の ${Math.round(ratio*100)}% を使用中`;
      }
    }
    $('month-count').textContent = `${items.length}件の利用`;
    $('list-count').textContent = `${items.length}件`;
    const days = new Date(year, month+1, 0).getDate();
    const totals = Array(days).fill(0);
    items.forEach(p => { const day = Number(p.date.slice(-2)); if (day > 0 && day <= days) totals[day-1] += Number(p.amount); });
    const peak = Math.max(...totals, 1);
    $('chart').innerHTML = totals.map((value,i) => `<span class="bar${value?' active':''}" title="${i+1}日: ${yen(value)}" style="height:${value?Math.max(5,value/peak*100):2}%"></span>`).join('');
    $('purchase-list').innerHTML = items.map(p => `<article class="purchase-row"><span class="merchant-icon">${escapeHtml((p.merchant || '?').slice(0,1))}</span><div class="purchase-info"><div class="purchase-name">${escapeHtml(p.merchant)}</div><div class="purchase-meta">${Number(p.date.slice(5,7))}月${Number(p.date.slice(8,10))}日${p.time ? ` ${escapeHtml(p.time)}` : ''} · ${paymentLabel(p.payment)}${p.products?.length ? ` · 商品: ${escapeHtml(p.products.join('、'))}` : ''}${p.memo ? ` · ${escapeHtml(p.memo)}` : ''}</div></div><strong class="purchase-amount">${yen(p.amount)}</strong><span class="row-actions"><button class="row-edit" data-edit="${escapeHtml(p.id)}" aria-label="${escapeHtml(p.merchant)}を編集" title="編集">✎</button><button class="row-delete" data-delete="${escapeHtml(p.id)}" aria-label="${escapeHtml(p.merchant)}を削除" title="この記録を削除">×</button></span></article>`).join('');
    const empty = items.length === 0;
    $('empty-state').hidden = !empty;
    $('purchase-list').hidden = empty;
    $('export-button').disabled = purchases.length === 0;
  }

  input.addEventListener('change', () => openReview(input.files[0]));
  $('manual-entry').addEventListener('click', () => {
    currentImage=''; input.value=''; $('preview-wrap').hidden=true;
    form.reset(); setFormMode('manual'); $('date').value=localDate(); $('time').value=localTime(); $('payment-method').value='unknown'; form.hidden=false;
    setStatus(''); form.scrollIntoView({behavior:'smooth',block:'nearest'}); $('merchant').focus({preventScroll:true});
  });
  const dropzone = $('dropzone');
  for (const eventName of ['dragenter','dragover']) dropzone.addEventListener(eventName, event => { event.preventDefault(); dropzone.classList.add('dragover'); });
  for (const eventName of ['dragleave','drop']) dropzone.addEventListener(eventName, event => { event.preventDefault(); dropzone.classList.remove('dragover'); });
  dropzone.addEventListener('drop', event => openReview(event.dataTransfer.files[0]));
  $('clear-image').addEventListener('click', () => { currentImage=''; input.value=''; $('preview-wrap').hidden=true; form.hidden=true; setFormMode('new'); setStatus(''); });
  $('reset-form').addEventListener('click', () => { form.reset(); $('date').value=localDate(); form.hidden=true; setFormMode('new'); setStatus(''); });
  form.addEventListener('submit', event => {
    event.preventDefault();
    const merchant = $('merchant').value.trim(), amount = Number($('amount').value), date = $('date').value;
    if (!merchant || !Number.isFinite(amount) || amount <= 0 || !date) return;
    const updated = { merchant, amount: Math.round(amount), date, time: $('time').value, memo: $('memo').value.trim(), payment: $('payment-method').value, products: $('products').value.split(/\n+/).map(x=>x.trim()).filter(Boolean) };
    if (editingId) {
      const index = purchases.findIndex(p => p.id === editingId);
      if (index < 0) { setStatus('編集する記録が見つかりません。', true); return; }
      purchases[index] = { ...purchases[index], ...updated };
    } else purchases.push({ id: `${Date.now()}-${Math.random().toString(36).slice(2,8)}`, ...updated, createdAt: Date.now() });
    const wasEditing = Boolean(editingId);
    editingId = '';
    save(); shownMonth = new Date(`${date}T12:00:00`); render(); form.reset(); form.hidden=true; $('preview-wrap').hidden=true; currentImage=''; input.value=''; setFormMode('new'); setStatus(wasEditing ? '利用履歴を更新しました。' : '記録を保存しました。'); $('summary-title').scrollIntoView({ behavior:'smooth', block:'start' });
  });
  $('prev-month').addEventListener('click', () => { shownMonth = new Date(shownMonth.getFullYear(), shownMonth.getMonth()-1, 1); render(); });
  $('next-month').addEventListener('click', () => { shownMonth = new Date(shownMonth.getFullYear(), shownMonth.getMonth()+1, 1); render(); });
  $('save-budget').addEventListener('click', () => {
    const value = Number($('budget-input').value);
    if (!Number.isFinite(value) || value <= 0) { setStatus('予算は1円以上で入力してください。', true); $('budget-input').focus(); return; }
    const monthKey = `${shownMonth.getFullYear()}-${pad(shownMonth.getMonth()+1)}`;
    budgets[monthKey] = Math.round(value); saveBudgets(); render(); setStatus(`${shownMonth.getFullYear()}年${shownMonth.getMonth()+1}月の予算を設定しました。`);
  });
  $('budget-input').addEventListener('keydown', event => { if (event.key === 'Enter') $('save-budget').click(); });
  $('clear-budget').addEventListener('click', () => {
    const monthKey = `${shownMonth.getFullYear()}-${pad(shownMonth.getMonth()+1)}`;
    delete budgets[monthKey]; saveBudgets(); render(); setStatus('この月の予算設定を解除しました。');
  });
  $('purchase-list').addEventListener('click', event => {
    const editButton = event.target.closest('[data-edit]');
    if (editButton) {
      const purchase = purchases.find(p => p.id === editButton.dataset.edit);
      if (!purchase) return;
      editingId = purchase.id; currentImage=''; input.value=''; $('preview-wrap').hidden=true;
      $('merchant').value=purchase.merchant || ''; $('amount').value=purchase.amount || ''; $('date').value=purchase.date || localDate(); $('time').value=purchase.time || '';
      $('payment-method').value=purchase.payment || 'unknown'; $('products').value=(purchase.products || []).join('\n'); $('memo').value=purchase.memo || '';
      setFormMode('edit'); form.hidden=false; setStatus('内容を修正して「変更を保存」を押してください。');
      form.scrollIntoView({behavior:'smooth',block:'nearest'}); return;
    }
    const button=event.target.closest('[data-delete]'); if (!button) return;
    const index=purchases.findIndex(p => p.id===button.dataset.delete); if(index>=0){ purchases.splice(index,1); save(); render(); }
  });
  $('export-button').addEventListener('click', () => {
    if (!purchases.length) return;
    const rows = [['利用日','時刻','店名','商品名','金額','支払い方法','メモ'], ...[...purchases].sort((a,b)=>a.date.localeCompare(b.date) || String(a.time||'').localeCompare(String(b.time||''))).map(p=>[p.date,p.time||'',p.merchant,(p.products||[]).join(' / '),p.amount,paymentLabel(p.payment),p.memo||''])];
    const csv = '\uFEFF' + rows.map(row=>row.map(value=>`"${String(value).replace(/"/g,'""')}"`).join(',')).join('\r\n');
    const link=document.createElement('a'); link.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'})); link.download='cardnote-purchases.csv'; link.click(); URL.revokeObjectURL(link.href);
  });
  $('delete-all').addEventListener('click', () => $('confirm-dialog').showModal());
  $('cancel-delete').addEventListener('click', () => $('confirm-dialog').close());
  $('confirm-delete').addEventListener('click', () => { purchases.splice(0); save(); render(); $('confirm-dialog').close(); setStatus('すべての記録を削除しました。'); });
  render();
})();
