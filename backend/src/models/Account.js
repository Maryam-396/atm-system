import {
  InvalidAmountError,
  InsufficientBalanceError,
  InsufficientATMFundsError,
  AccountInactiveError,
  DailyLimitExceededError,
  InvalidPINError,
} from '../exceptions.js';
import {
  DepositTransaction,
  WithdrawalTransaction,
  TransferTransaction,
  nextTxnId,
} from './Transaction.js';

const PIN_PATTERN = /^\d{4}$/;

/**
 * Abstract base class. Encapsulates balance, PIN and status behind private
 * fields (#) so callers can never do `account.balance = -50000` — every
 * mutation must go through a validated method. Subclasses provide the
 * account-specific rules (calculateWithdrawalLimit, balance floor) that make
 * withdraw()/transfer() polymorphic.
 */
export class Account {
  #balance;
  #pin;
  #status; // 'ACTIVE' | 'BLOCKED'
  #history = [];
  #dailyWithdrawn = 0;
  #dailyTransferred = 0;
  #lastResetDate;

  constructor(accountNumber, holderName, pin, initialBalance = 0, status = 'ACTIVE', hydrate = null) {
    if (new.target === Account) {
      throw new Error('Account is abstract and cannot be instantiated directly');
    }
    if (!PIN_PATTERN.test(pin)) {
      throw new InvalidPINError('PIN must be exactly 4 digits');
    }
    this.accountNumber = accountNumber;
    this.holderName = holderName;
    this.#pin = pin;
    this.#balance = initialBalance;
    this.#status = status;
    this.#lastResetDate = hydrate?.lastResetDate ?? new Date().toDateString();
    this.#dailyWithdrawn = hydrate?.dailyWithdrawn ?? 0;
    this.#dailyTransferred = hydrate?.dailyTransferred ?? 0;
  }

  // ---- read-only views of protected state ----
  get balance() { return this.#balance; }
  get status() { return this.#status; }
  get history() { return [...this.#history]; }
  get accountType() { return this.constructor.name; }

  _resetDailyIfNeeded() {
    const today = new Date().toDateString();
    if (today !== this.#lastResetDate) {
      this.#dailyWithdrawn = 0;
      this.#dailyTransferred = 0;
      this.#lastResetDate = today;
    }
  }

  get dailyWithdrawn() { this._resetDailyIfNeeded(); return this.#dailyWithdrawn; }
  get dailyTransferred() { this._resetDailyIfNeeded(); return this.#dailyTransferred; }

  _ensureActive() {
    if (this.#status !== 'ACTIVE') {
      throw new AccountInactiveError(`Account ${this.accountNumber} is ${this.#status} and cannot transact`);
    }
  }

  verifyPin(pin) { return this.#pin === pin; }

  changePin(oldPin, newPin) {
    if (this.#pin !== oldPin) throw new InvalidPINError('Current PIN is incorrect');
    if (!PIN_PATTERN.test(newPin)) throw new InvalidPINError('New PIN must be exactly 4 digits');
    this.#pin = newPin;
    return true;
  }

  block() { this.#status = 'BLOCKED'; }
  unblock() { this.#status = 'ACTIVE'; }

  // ---- rules every subclass must define (abstraction + polymorphism) ----
  /* eslint-disable no-unused-vars */
  calculateWithdrawalLimit() { throw new Error('calculateWithdrawalLimit() must be implemented by subclass'); }
  _validateBalanceForDebit(amount) { throw new Error('_validateBalanceForDebit() must be implemented by subclass'); }
  /* eslint-enable no-unused-vars */

  minWithdrawalAmount() { return 500; }
  dailyWithdrawalLimit() { return 100000; }
  dailyTransferLimit() { return 200000; }

  // ---- internal, unchecked balance mutators — never exposed directly ----
  _credit(amount) { this.#balance += amount; }
  _debit(amount) { this.#balance -= amount; }
  _pushHistory(txn) { this.#history.unshift(txn); }

  deposit(amount) {
    this._ensureActive();
    if (!(amount > 0)) throw new InvalidAmountError('Deposit amount must be positive');
    this._credit(amount);
    const txn = new DepositTransaction(nextTxnId(), this.accountNumber, amount, this.balance);
    this._pushHistory(txn);
    return txn;
  }

  withdraw(amount, atm = null) {
    this._ensureActive();
    if (!(amount > 0)) throw new InvalidAmountError('Withdrawal amount must be positive');
    if (amount < this.minWithdrawalAmount()) {
      throw new InvalidAmountError(`Minimum withdrawal amount is Rs. ${this.minWithdrawalAmount()}`);
    }
    if (amount > this.calculateWithdrawalLimit()) {
      throw new InvalidAmountError(`Amount exceeds the per-transaction limit of Rs. ${this.calculateWithdrawalLimit()} for this account type`);
    }
    this._resetDailyIfNeeded();
    if (this.#dailyWithdrawn + amount > this.dailyWithdrawalLimit()) {
      throw new DailyLimitExceededError(`Daily withdrawal limit of Rs. ${this.dailyWithdrawalLimit()} exceeded`);
    }
    this._validateBalanceForDebit(amount);
    if (atm) {
      if (atm.totalCash < amount) {
        throw new InsufficientATMFundsError('ATM has insufficient cash. Please try another amount.');
      }
      if (!atm.canDispense(amount)) {
        throw new InsufficientATMFundsError('ATM cannot dispense this amount with its available denominations.');
      }
    }
    this._debit(amount);
    const dispensedNotes = atm ? atm.dispense(amount) : null;
    this.#dailyWithdrawn += amount;
    const txn = new WithdrawalTransaction(nextTxnId(), this.accountNumber, amount, this.balance);
    txn.dispensedNotes = dispensedNotes;
    this._pushHistory(txn);
    return txn;
  }

  transfer(amount, toAccount) {
    this._ensureActive();
    if (!(amount > 0)) throw new InvalidAmountError('Transfer amount must be positive');
    if (!toAccount) throw new InvalidAmountError('Receiver account is required');
    if (toAccount.accountNumber === this.accountNumber) {
      throw new InvalidAmountError('Sender and receiver accounts cannot be the same');
    }
    toAccount._ensureActive();
    this._resetDailyIfNeeded();
    if (this.#dailyTransferred + amount > this.dailyTransferLimit()) {
      throw new DailyLimitExceededError(`Daily transfer limit of Rs. ${this.dailyTransferLimit()} exceeded`);
    }
    this._validateBalanceForDebit(amount);

    this._debit(amount);
    toAccount._credit(amount);
    this.#dailyTransferred += amount;

    const debitTxn = new TransferTransaction(
      nextTxnId(), this.accountNumber, -amount, this.balance, toAccount.accountNumber, 'DEBIT',
    );
    const creditTxn = new TransferTransaction(
      nextTxnId(), toAccount.accountNumber, amount, toAccount.balance, this.accountNumber, 'CREDIT',
    );
    this._pushHistory(debitTxn);
    toAccount._pushHistory(creditTxn);
    return { debitTxn, creditTxn };
  }

  miniStatement(n = 5) { return this.#history.slice(0, n); }

  toJSON() {
    return {
      accountNumber: this.accountNumber,
      holderName: this.holderName,
      accountType: this.accountType,
      balance: this.balance,
      status: this.status,
      withdrawalLimitPerTxn: this.calculateWithdrawalLimit(),
    };
  }

  /**
   * Controlled escape hatch for the persistence layer only — the DB needs
   * the PIN hash and reset date to write a durable row. Nothing outside the
   * class can reach #pin/#lastResetDate any other way.
   */
  _persistenceSnapshot() {
    return { pin: this.#pin, lastResetDate: this.#lastResetDate };
  }
}

export class SavingsAccount extends Account {
  static MIN_BALANCE = 5000;
  static WITHDRAWAL_LIMIT_PER_TXN = 50000;

  calculateWithdrawalLimit() { return SavingsAccount.WITHDRAWAL_LIMIT_PER_TXN; }

  _validateBalanceForDebit(amount) {
    if (this.balance - amount < SavingsAccount.MIN_BALANCE) {
      throw new InsufficientBalanceError(
        `Insufficient balance — savings accounts must maintain a minimum balance of Rs. ${SavingsAccount.MIN_BALANCE}`,
      );
    }
  }
}

export class CurrentAccount extends Account {
  static OVERDRAFT_LIMIT = 50000;
  static WITHDRAWAL_LIMIT_PER_TXN = 75000;

  calculateWithdrawalLimit() { return CurrentAccount.WITHDRAWAL_LIMIT_PER_TXN; }

  _validateBalanceForDebit(amount) {
    if (this.balance - amount < -CurrentAccount.OVERDRAFT_LIMIT) {
      throw new InsufficientBalanceError(
        `Insufficient balance — overdraft limit of Rs. ${CurrentAccount.OVERDRAFT_LIMIT} would be exceeded`,
      );
    }
  }
}
