import { InvalidPINError, CardBlockedError } from '../exceptions.js';

const PIN_PATTERN = /^\d{4}$/;
const MAX_ATTEMPTS = 3;

export class Card {
  #pin;
  #status; // 'ACTIVE' | 'BLOCKED'
  #failedAttempts;

  constructor(cardNumber, customerId, pin, accountNumbers = [], status = 'ACTIVE', failedAttempts = 0) {
    if (!PIN_PATTERN.test(pin)) throw new InvalidPINError('PIN must be exactly 4 digits');
    this.cardNumber = cardNumber;
    this.customerId = customerId;
    this.accountNumbers = accountNumbers;
    this.#pin = pin;
    this.#status = status;
    this.#failedAttempts = failedAttempts;
  }

  get status() { return this.#status; }
  get failedAttempts() { return this.#failedAttempts; }

  block() { this.#status = 'BLOCKED'; }

  /** Insert Card -> Enter PIN -> Validate Card -> Validate PIN flow. */
  validatePin(pin) {
    if (this.#status === 'BLOCKED') {
      throw new CardBlockedError('This card is blocked. Please contact your bank.');
    }
    if (this.#pin === pin) {
      this.#failedAttempts = 0;
      return true;
    }
    this.#failedAttempts += 1;
    if (this.#failedAttempts >= MAX_ATTEMPTS) {
      this.#status = 'BLOCKED';
      throw new CardBlockedError('Card blocked after 3 incorrect PIN attempts.');
    }
    throw new InvalidPINError(`Incorrect PIN. ${MAX_ATTEMPTS - this.#failedAttempts} attempt(s) remaining.`);
  }

  changePin(oldPin, newPin) {
    if (this.#pin !== oldPin) throw new InvalidPINError('Current PIN is incorrect');
    if (!PIN_PATTERN.test(newPin)) throw new InvalidPINError('New PIN must be exactly 4 digits');
    this.#pin = newPin;
  }

  toJSON() {
    return {
      cardNumber: this.cardNumber,
      customerId: this.customerId,
      status: this.status,
      failedAttempts: this.failedAttempts,
      accountNumbers: this.accountNumbers,
    };
  }

  /** Controlled escape hatch for the persistence layer only. */
  _persistenceSnapshot() {
    return { pin: this.#pin };
  }
}
