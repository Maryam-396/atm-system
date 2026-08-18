// Transaction hierarchy demonstrating abstraction + inheritance.
// Transaction is never instantiated directly — only its subclasses are.

export class Transaction {
  constructor(txnId, accountNumber, amount, balanceAfter, status = 'SUCCESS') {
    if (new.target === Transaction) {
      throw new Error('Transaction is abstract and cannot be instantiated directly');
    }
    this.txnId = txnId;
    this.accountNumber = accountNumber;
    this.amount = amount;
    this.balanceAfter = balanceAfter;
    this.status = status;
    this.timestamp = new Date().toISOString();
    this.type = 'TRANSACTION';
    this.counterpartAccount = null;
    this.direction = null;
    this.dispensedNotes = null;
  }

  toJSON() {
    return {
      txnId: this.txnId,
      accountNumber: this.accountNumber,
      type: this.type,
      amount: this.amount,
      balanceAfter: this.balanceAfter,
      status: this.status,
      timestamp: this.timestamp,
      counterpartAccount: this.counterpartAccount,
      direction: this.direction,
      dispensedNotes: this.dispensedNotes,
    };
  }
}

export class DepositTransaction extends Transaction {
  constructor(txnId, accountNumber, amount, balanceAfter) {
    super(txnId, accountNumber, Math.abs(amount), balanceAfter);
    this.type = 'DEPOSIT';
  }
}

export class WithdrawalTransaction extends Transaction {
  constructor(txnId, accountNumber, amount, balanceAfter) {
    super(txnId, accountNumber, -Math.abs(amount), balanceAfter);
    this.type = 'WITHDRAWAL';
  }
}

export class TransferTransaction extends Transaction {
  constructor(txnId, accountNumber, signedAmount, balanceAfter, counterpartAccount, direction) {
    super(txnId, accountNumber, signedAmount, balanceAfter);
    this.type = 'TRANSFER';
    this.counterpartAccount = counterpartAccount;
    this.direction = direction; // 'DEBIT' | 'CREDIT'
  }
}

// Monotonically increasing transaction id generator. seedCounter() lets the
// DB layer resume the sequence after a restart instead of colliding with
// previously persisted ids.
let counter = 1000;
export function nextTxnId() {
  counter += 1;
  return `TXN-${counter}`;
}
export function seedTxnCounter(n) {
  if (n > counter) counter = n;
}
