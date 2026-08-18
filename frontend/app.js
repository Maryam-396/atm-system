// ATM frontend — plain JS state machine, no framework. Talks to the
// backend REST API defined in backend/src/server.js.

const screenEl = document.getElementById('screen');
const keypadEl = document.getElementById('keypad');

// These MUST match the cards seeded by database/seed.sql, otherwise the
// demo login buttons will fail with "Card not found."
const DEMO_CARDS = [
  { cardNumber: '4111111111111111', sub: 'Ali Khan · Savings · PIN 1234' },
  { cardNumber: '4222222222222222', sub: 'Sara Ahmed · Current · PIN 5678' },
];

const MENU_ITEMS = [
  { key: 'balance', icon: '💰', label: 'Check Balance' },
  { key: 'deposit', icon: '⬆️', label: 'Deposit' },
  { key: 'withdraw', icon: '⬇️', label: 'Withdraw' },
  { key: 'transfer', icon: '↔️', label: 'Transfer' },
  { key: 'changePin', icon: '🔒', label: 'Change PIN' },
  { key: 'ministatement', icon: '🧾', label: 'Mini Statement' },
];

let state = {
  screen: 'welcome',
  cardNumber: null,
  pinBuffer: '',
  token: null,
  customer: null,
  accounts: [],
  selectedAccount: null,
  busy: false,
  error: null,
  formError: null,
  lastResult: null,
};

function setState(patch) {
  state = { ...state, ...patch };
  render();
}

// ---------------- helpers ----------------

async function api(path, { method = 'GET', body, auth = false } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (auth && state.token) headers.Authorization = `Bearer ${state.token}`;
  const res = await fetch(path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.ok === false) {
    const err = new Error(data.message || 'Something went wrong. Please try again.');
    err.code = data.error;
    throw err;
  }
  return data;
}

function money(n) {
  const v = Number(n);
  const sign = v < 0 ? '-' : '';
  return `${sign}Rs. ${Math.abs(v).toLocaleString('en-IN')}`;
}

function fmtDate(iso) {
  const d = new Date(iso);
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }) + ' · ' +
    d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function shortType(t) { return (t || '').replace('Account', ''); }

function resetToWelcome() {
  state = {
    screen: 'welcome', cardNumber: null, pinBuffer: '', token: null, customer: null,
    accounts: [], selectedAccount: null, busy: false, error: null, formError: null, lastResult: null,
  };
  render();
}

async function endSession() {
  if (state.token) {
    api('/api/auth/logout', { method: 'POST', auth: true }).catch(() => {});
  }
  resetToWelcome();
}

function goTo(key) {
  // balance / mini-statement need fresh data before the screen can render,
  // so don't switch screens until the fetch resolves (avoids rendering the
  // target screen with a null lastResult).
  if (key === 'balance') { setState({ formError: null, lastResult: null }); return refreshBalanceAndShow(); }
  if (key === 'ministatement') { setState({ formError: null, lastResult: null }); return loadMiniStatement(); }
  setState({ screen: key, formError: null, lastResult: null });
}

// ---------------- auth flow ----------------

async function insertCard(cardNumber) {
  setState({ busy: true, error: null });
  try {
    await api('/api/auth/insert-card', { method: 'POST', body: { cardNumber } });
    setState({ cardNumber, screen: 'pin', pinBuffer: '', busy: false, error: null });
  } catch (e) {
    setState({ busy: false, error: e.message, screen: 'welcome' });
  }
}

async function submitPin(pin) {
  setState({ busy: true, error: null });
  try {
    const data = await api('/api/auth/verify-pin', { method: 'POST', body: { cardNumber: state.cardNumber, pin } });
    const accounts = data.accounts;
    setState({
      token: data.token,
      customer: data.customer,
      accounts,
      selectedAccount: accounts.length === 1 ? accounts[0] : null,
      screen: accounts.length === 1 ? 'menu' : 'pickAccount',
      pinBuffer: '',
      busy: false,
      error: null,
    });
  } catch (e) {
    setState({ busy: false, error: e.message, pinBuffer: '' });
    if (e.code === 'CardBlockedError') setTimeout(resetToWelcome, 2400);
  }
}

// ---------------- transactions ----------------

async function refreshBalanceAndShow() {
  setState({ busy: true });
  try {
    const data = await api(`/api/accounts/${state.selectedAccount.accountNumber}/balance`, { auth: true });
    setState({ selectedAccount: data.account, screen: 'balance', busy: false });
  } catch (e) {
    setState({ busy: false, screen: 'menu', error: e.message });
  }
}

async function doDeposit(amount) {
  if (!amount || amount <= 0) return setState({ formError: 'Enter a valid amount.' });
  setState({ busy: true, formError: null });
  try {
    const data = await api(`/api/accounts/${state.selectedAccount.accountNumber}/deposit`, {
      method: 'POST', auth: true, body: { amount },
    });
    setState({
      busy: false, screen: 'result',
      selectedAccount: { ...state.selectedAccount, balance: data.newBalance },
      lastResult: { title: 'Deposit Successful', txn: data.transaction, newBalance: data.newBalance },
    });
  } catch (e) {
    setState({ busy: false, formError: e.message });
  }
}

async function doWithdraw(amount) {
  if (!amount || amount <= 0) return setState({ formError: 'Enter a valid amount.' });
  setState({ busy: true, formError: null });
  try {
    const data = await api(`/api/accounts/${state.selectedAccount.accountNumber}/withdraw`, {
      method: 'POST', auth: true, body: { amount },
    });
    setState({
      busy: false, screen: 'result',
      selectedAccount: { ...state.selectedAccount, balance: data.newBalance },
      lastResult: { title: 'Withdrawal Successful', txn: data.transaction, newBalance: data.newBalance },
    });
  } catch (e) {
    setState({ busy: false, formError: e.message });
  }
}

async function doTransfer(toAccountNumber, amount) {
  if (!toAccountNumber) return setState({ formError: 'Enter a receiver account number.' });
  if (!amount || amount <= 0) return setState({ formError: 'Enter a valid amount.' });
  setState({ busy: true, formError: null });
  try {
    const data = await api(`/api/accounts/${state.selectedAccount.accountNumber}/transfer`, {
      method: 'POST', auth: true, body: { toAccountNumber, amount },
    });
    setState({
      busy: false, screen: 'result',
      selectedAccount: { ...state.selectedAccount, balance: data.newBalance },
      lastResult: { title: 'Transfer Successful', txn: data.transaction, newBalance: data.newBalance, to: toAccountNumber },
    });
  } catch (e) {
    setState({ busy: false, formError: e.message });
  }
}

async function doChangePin(oldPin, newPin) {
  setState({ busy: true, formError: null });
  try {
    await api(`/api/accounts/${state.selectedAccount.accountNumber}/change-pin`, {
      method: 'POST', auth: true, body: { oldPin, newPin },
    });
    setState({
      busy: false, screen: 'result',
      lastResult: { title: 'PIN Changed', message: 'Your ATM PIN has been updated for all linked accounts on this card.' },
    });
  } catch (e) {
    setState({ busy: false, formError: e.message });
  }
}

async function loadMiniStatement() {
  setState({ busy: true });
  try {
    const data = await api(`/api/accounts/${state.selectedAccount.accountNumber}/mini-statement`, { auth: true });
    setState({ busy: false, screen: 'ministatement', lastResult: { transactions: data.transactions, account: data.account } });
  } catch (e) {
    setState({ busy: false, screen: 'menu', error: e.message });
  }
}

// ---------------- keypad (PIN entry only) ----------------

keypadEl.addEventListener('click', (e) => {
  const btn = e.target.closest('.key');
  if (!btn || state.busy || state.screen !== 'pin') return;
  const k = btn.dataset.key;
  if (k === 'clear') return setState({ pinBuffer: '' });
  if (k === 'back') return setState({ pinBuffer: state.pinBuffer.slice(0, -1) });
  if (state.pinBuffer.length >= 4) return;
  const buffer = state.pinBuffer + k;
  setState({ pinBuffer: buffer });
  if (buffer.length === 4) submitPin(buffer);
});

// ---------------- screen renderers ----------------

function renderWelcome() {
  screenEl.innerHTML = `
    <div class="s-body center-text">
      <div class="welcome-logo">Au</div>
      <p class="s-title" style="text-align:center;">Aurum Private Bank</p>
      <div class="s-heading">Welcome</div>
      <p class="s-sub">Please insert your card to begin.</p>
      ${state.error ? `<div class="alert alert-bad">${state.error}</div>` : ''}
      <div class="card-picker">
        ${DEMO_CARDS.map((c) => `
          <button class="card-pick" data-card="${c.cardNumber}">
            <div class="num">💳 ${c.cardNumber}</div>
            <div class="sub">${c.sub}</div>
          </button>
        `).join('')}
      </div>
      <div class="field" style="margin-top: 6px; text-align: left;">
        <label>Or enter a card number</label>
        <input id="manualCard" type="text" placeholder="CARD-XXXX" />
      </div>
      <button class="btn" id="insertManual" ${state.busy ? 'disabled' : ''}>${state.busy ? 'Reading card…' : 'Insert Card'}</button>
    </div>
  `;
  keypadEl.classList.add('hidden');
  document.querySelectorAll('.card-pick').forEach((b) => b.addEventListener('click', () => insertCard(b.dataset.card)));
  document.getElementById('insertManual').addEventListener('click', () => {
    const v = document.getElementById('manualCard').value.trim();
    if (v) insertCard(v);
  });
}

function renderPin() {
  screenEl.innerHTML = `
    <div class="s-body">
      <p class="s-title">Card ${state.cardNumber}</p>
      <h2 class="s-heading">Enter your PIN</h2>
      ${state.error ? `<div class="alert alert-bad">${state.error}</div>` : ''}
      <div class="pin-dots">
        ${[0, 1, 2, 3].map((i) => `<div class="pin-dot ${i < state.pinBuffer.length ? 'filled' : ''}"></div>`).join('')}
      </div>
      <p class="amount-hint">Use the keypad below</p>
      <button class="btn-ghost btn" id="cancelPin">Eject Card</button>
    </div>
  `;
  keypadEl.classList.remove('hidden');
  document.getElementById('cancelPin').addEventListener('click', resetToWelcome);
}

function renderPickAccount() {
  screenEl.innerHTML = `
    <div class="s-body">
      <p class="s-title">Hi ${state.customer.name.split(' ')[0]}</p>
      <h2 class="s-heading">Choose an account</h2>
      <div class="account-list">
        ${state.accounts.map((a) => `
          <button class="account-card" data-acc="${a.accountNumber}">
            <div class="row1"><span class="type">${shortType(a.accountType)}</span><span class="no">${a.accountNumber}</span></div>
            <div class="bal">${money(a.balance)}</div>
          </button>
        `).join('')}
      </div>
      <button class="btn-ghost btn" id="exitBtn">Exit / Eject Card</button>
    </div>
  `;
  keypadEl.classList.add('hidden');
  document.querySelectorAll('.account-card').forEach((b) => b.addEventListener('click', () => {
    const acc = state.accounts.find((a) => a.accountNumber === b.dataset.acc);
    setState({ selectedAccount: acc, screen: 'menu' });
  }));
  document.getElementById('exitBtn').addEventListener('click', endSession);
}

function renderMenu() {
  const a = state.selectedAccount;
  screenEl.innerHTML = `
    <div class="s-body">
      <p class="s-title">${state.customer.name}</p>
      <h2 class="s-heading" style="margin-bottom: 10px;">${shortType(a.accountType)} · ${a.accountNumber}</h2>
      <div class="receipt" style="margin-bottom: 14px;">
        <div class="r-row"><span>Available balance</span><span>${a.status !== 'ACTIVE' ? a.status : ''}</span></div>
        <div class="r-big">${money(a.balance)}</div>
        ${state.accounts.length > 1 ? `<button class="btn-ghost btn" id="switchAcc">Switch account</button>` : ''}
      </div>
      <div class="menu-grid">
        ${MENU_ITEMS.map((m) => `<button class="menu-item" data-go="${m.key}"><span class="ic">${m.icon}</span>${m.label}</button>`).join('')}
      </div>
      <button class="btn btn-danger" id="exitBtn" style="margin-top: 14px;">Exit / Eject Card</button>
    </div>
  `;
  keypadEl.classList.add('hidden');
  document.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => goTo(b.dataset.go)));
  document.getElementById('exitBtn').addEventListener('click', endSession);
  const sw = document.getElementById('switchAcc');
  if (sw) sw.addEventListener('click', () => setState({ screen: 'pickAccount' }));
}

function renderBalance() {
  const a = state.selectedAccount;
  screenEl.innerHTML = `
    <div class="s-body">
      <p class="s-title">Balance Inquiry</p>
      <h2 class="s-heading">${a.accountNumber}</h2>
      <div class="receipt">
        <div class="r-row"><span>Account holder</span><b>${a.holderName}</b></div>
        <div class="r-row"><span>Account type</span><b>${shortType(a.accountType)}</b></div>
        <div class="r-row"><span>Status</span><b>${a.status}</b></div>
        <div class="r-big">${money(a.balance)}</div>
      </div>
      <button class="btn" id="backMenu">Back to Menu</button>
    </div>
  `;
  keypadEl.classList.add('hidden');
  document.getElementById('backMenu').addEventListener('click', () => setState({ screen: 'menu' }));
}

function renderDeposit() {
  screenEl.innerHTML = `
    <div class="s-body">
      <p class="s-title">Deposit · ${state.selectedAccount.accountNumber}</p>
      <h2 class="s-heading">Enter amount</h2>
      ${state.formError ? `<div class="alert alert-bad">${state.formError}</div>` : ''}
      <div class="field">
        <label>Amount (Rs.)</label>
        <input type="number" id="amtInput" min="1" placeholder="e.g. 20000" />
      </div>
      <div class="quick-amounts">
        ${[1000, 5000, 10000, 20000, 50000, 100000].map((v) => `<button type="button" data-amt="${v}">${v.toLocaleString('en-IN')}</button>`).join('')}
      </div>
      <button class="btn" id="submitAmt" ${state.busy ? 'disabled' : ''}>${state.busy ? 'Processing…' : 'Deposit'}</button>
      <button class="btn-ghost btn" id="backMenu">Cancel</button>
    </div>
  `;
  keypadEl.classList.add('hidden');
  const input = document.getElementById('amtInput');
  document.querySelectorAll('[data-amt]').forEach((b) => b.addEventListener('click', () => { input.value = b.dataset.amt; }));
  document.getElementById('backMenu').addEventListener('click', () => setState({ screen: 'menu' }));
  document.getElementById('submitAmt').addEventListener('click', () => doDeposit(Number(input.value)));
}

function renderWithdraw() {
  screenEl.innerHTML = `
    <div class="s-body">
      <p class="s-title">Withdraw · ${state.selectedAccount.accountNumber}</p>
      <h2 class="s-heading">Enter amount</h2>
      ${state.formError ? `<div class="alert alert-bad">${state.formError}</div>` : ''}
      <div class="field">
        <label>Amount (Rs.) — min 500</label>
        <input type="number" id="amtInput" min="500" step="500" placeholder="e.g. 5000" />
      </div>
      <div class="quick-amounts">
        ${[500, 1000, 2000, 5000, 10000, 20000].map((v) => `<button type="button" data-amt="${v}">${v.toLocaleString('en-IN')}</button>`).join('')}
      </div>
      <button class="btn" id="submitAmt" ${state.busy ? 'disabled' : ''}>${state.busy ? 'Processing…' : 'Withdraw'}</button>
      <button class="btn-ghost btn" id="backMenu">Cancel</button>
    </div>
  `;
  keypadEl.classList.add('hidden');
  const input = document.getElementById('amtInput');
  document.querySelectorAll('[data-amt]').forEach((b) => b.addEventListener('click', () => { input.value = b.dataset.amt; }));
  document.getElementById('backMenu').addEventListener('click', () => setState({ screen: 'menu' }));
  document.getElementById('submitAmt').addEventListener('click', () => doWithdraw(Number(input.value)));
}

function renderTransfer() {
  const others = state.accounts.filter((a) => a.accountNumber !== state.selectedAccount.accountNumber);
  screenEl.innerHTML = `
    <div class="s-body">
      <p class="s-title">Transfer · From ${state.selectedAccount.accountNumber}</p>
      <h2 class="s-heading">Transfer money</h2>
      ${state.formError ? `<div class="alert alert-bad">${state.formError}</div>` : ''}
      <div class="field">
        <label>To account number</label>
        <input type="text" id="toAcc" placeholder="e.g. SA-10002" />
      </div>
      ${others.length ? `
        <div class="quick-amounts" style="grid-template-columns: 1fr;">
          ${others.map((o) => `<button type="button" data-toacc="${o.accountNumber}">Your ${shortType(o.accountType)} · ${o.accountNumber}</button>`).join('')}
        </div>
      ` : ''}
      <div class="field">
        <label>Amount (Rs.)</label>
        <input type="number" id="amtInput" min="1" placeholder="e.g. 5000" />
      </div>
      <button class="btn" id="submitAmt" ${state.busy ? 'disabled' : ''}>${state.busy ? 'Processing…' : 'Transfer'}</button>
      <button class="btn-ghost btn" id="backMenu">Cancel</button>
    </div>
  `;
  keypadEl.classList.add('hidden');
  document.querySelectorAll('[data-toacc]').forEach((b) => b.addEventListener('click', () => { document.getElementById('toAcc').value = b.dataset.toacc; }));
  document.getElementById('backMenu').addEventListener('click', () => setState({ screen: 'menu' }));
  document.getElementById('submitAmt').addEventListener('click', () => {
    const to = document.getElementById('toAcc').value.trim();
    const amount = Number(document.getElementById('amtInput').value);
    doTransfer(to, amount);
  });
}

function renderChangePin() {
  screenEl.innerHTML = `
    <div class="s-body">
      <p class="s-title">Security · Card ${state.cardNumber}</p>
      <h2 class="s-heading">Change PIN</h2>
      ${state.formError ? `<div class="alert alert-bad">${state.formError}</div>` : ''}
      <div class="field"><label>Current PIN</label><input type="password" inputmode="numeric" maxlength="4" id="oldPin" /></div>
      <div class="field"><label>New PIN</label><input type="password" inputmode="numeric" maxlength="4" id="newPin" /></div>
      <div class="field"><label>Confirm new PIN</label><input type="password" inputmode="numeric" maxlength="4" id="confPin" /></div>
      <button class="btn" id="submitPin" ${state.busy ? 'disabled' : ''}>${state.busy ? 'Updating…' : 'Update PIN'}</button>
      <button class="btn-ghost btn" id="backMenu">Cancel</button>
    </div>
  `;
  keypadEl.classList.add('hidden');
  document.getElementById('backMenu').addEventListener('click', () => setState({ screen: 'menu' }));
  document.getElementById('submitPin').addEventListener('click', () => {
    const oldPin = document.getElementById('oldPin').value;
    const newPin = document.getElementById('newPin').value;
    const confPin = document.getElementById('confPin').value;
    if (!/^\d{4}$/.test(newPin)) return setState({ formError: 'New PIN must be exactly 4 digits.' });
    if (newPin !== confPin) return setState({ formError: 'New PIN and confirmation do not match.' });
    doChangePin(oldPin, newPin);
  });
}

function renderMiniStatement() {
  const { transactions, account } = state.lastResult;
  screenEl.innerHTML = `
    <div class="s-body">
      <p class="s-title">Mini Statement</p>
      <h2 class="s-heading">${account.accountNumber}</h2>
      <div class="receipt">
        ${transactions.length === 0 ? '<p class="s-sub">No transactions yet.</p>' : transactions.map((t) => `
          <div class="stmt-row">
            <div>
              <div class="stmt-type">${t.type}${t.direction ? ' · ' + t.direction : ''}</div>
              <div class="stmt-date">${fmtDate(t.timestamp)}</div>
            </div>
            <div class="stmt-amt ${t.amount >= 0 ? 'pos' : 'neg'}">${t.amount >= 0 ? '+' : ''}${money(t.amount)}</div>
          </div>
        `).join('')}
        <div class="r-row" style="margin-top: 8px;"><span>Current balance</span><b>${money(account.balance)}</b></div>
      </div>
      <button class="btn" id="backMenu">Back to Menu</button>
    </div>
  `;
  keypadEl.classList.add('hidden');
  document.getElementById('backMenu').addEventListener('click', () => setState({ screen: 'menu' }));
}

function renderResult() {
  const r = state.lastResult;
  const notes = r.txn && r.txn.dispensedNotes
    ? Object.entries(r.txn.dispensedNotes).filter(([, c]) => c > 0).sort((a, b) => b[0] - a[0])
      .map(([note, c]) => `${c} × Rs. ${Number(note).toLocaleString('en-IN')}`).join(', ')
    : null;
  screenEl.innerHTML = `
    <div class="s-body">
      <div class="success-check">✓</div>
      <h2 class="s-heading center-text">${r.title}</h2>
      ${r.txn ? `
        <div class="receipt">
          <div class="r-row"><span>Transaction ID</span><b>${r.txn.txnId}</b></div>
          <div class="r-row"><span>Type</span><b>${r.txn.type}</b></div>
          ${r.to ? `<div class="r-row"><span>To account</span><b>${r.to}</b></div>` : ''}
          ${notes ? `<div class="r-row"><span>Notes dispensed</span><b>${notes}</b></div>` : ''}
          <div class="r-row"><span>Date</span><b>${fmtDate(r.txn.timestamp)}</b></div>
          <div class="r-big">${money(r.newBalance)}</div>
        </div>
      ` : `<p class="s-sub center-text">${r.message || ''}</p>`}
      <button class="btn" id="backMenu">Back to Menu</button>
    </div>
  `;
  keypadEl.classList.add('hidden');
  document.getElementById('backMenu').addEventListener('click', () => setState({ screen: 'menu' }));
}

// ---------------- router ----------------

const RENDERERS = {
  welcome: renderWelcome,
  pin: renderPin,
  pickAccount: renderPickAccount,
  menu: renderMenu,
  balance: renderBalance,
  deposit: renderDeposit,
  withdraw: renderWithdraw,
  transfer: renderTransfer,
  changePin: renderChangePin,
  ministatement: renderMiniStatement,
  result: renderResult,
};

function render() {
  (RENDERERS[state.screen] || renderWelcome)();
}

render();
