// Custom exception hierarchy — every business rule violation maps to a
// specific, named error instead of a generic Error. Each carries an HTTP
// status so the API layer can translate it directly into a response.

export class AppError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = this.constructor.name;
    this.status = status;
  }
}

export class InvalidPINError extends AppError {
  constructor(message = 'Invalid PIN') { super(message, 401); }
}

export class CardBlockedError extends AppError {
  constructor(message = 'Card is blocked') { super(message, 403); }
}

export class InsufficientBalanceError extends AppError {
  constructor(message = 'Insufficient balance') { super(message, 422); }
}

export class InsufficientATMFundsError extends AppError {
  constructor(message = 'ATM has insufficient cash') { super(message, 422); }
}

export class InvalidAmountError extends AppError {
  constructor(message = 'Invalid amount') { super(message, 400); }
}

export class AccountInactiveError extends AppError {
  constructor(message = 'Account is not active') { super(message, 403); }
}

export class DailyLimitExceededError extends AppError {
  constructor(message = 'Daily limit exceeded') { super(message, 422); }
}

export class InvalidAccountError extends AppError {
  constructor(message = 'Account not found') { super(message, 404); }
}
