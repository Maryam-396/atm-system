import { InvalidAccountError } from '../exceptions.js';

export class Bank {
  constructor(name) {
    this.name = name;
    this.customers = new Map(); // customerId -> Customer
    this.accounts = new Map(); // accountNumber -> Account
    this.cards = new Map(); // cardNumber -> Card
  }

  addCustomer(customer) { this.customers.set(customer.customerId, customer); }
  addAccount(account) { this.accounts.set(account.accountNumber, account); }
  addCard(card) { this.cards.set(card.cardNumber, card); }

  getAccount(accountNumber) {
    const acc = this.accounts.get(accountNumber);
    if (!acc) throw new InvalidAccountError(`Account ${accountNumber} not found`);
    return acc;
  }

  getCard(cardNumber) {
    const card = this.cards.get(cardNumber);
    if (!card) throw new InvalidAccountError(`Card ${cardNumber} not found`);
    return card;
  }

  /** Non-throwing lookup — returns undefined instead of raising, for call
   *  sites (like the insert-card endpoint) that want to branch on presence
   *  themselves rather than unwind via an exception. */
  findCard(cardNumber) {
    return this.cards.get(cardNumber);
  }

  getCustomer(customerId) {
    const c = this.customers.get(customerId);
    if (!c) throw new InvalidAccountError(`Customer ${customerId} not found`);
    return c;
  }

  /** Insert Card -> Enter PIN -> Validate Card -> Validate PIN -> ATM Menu */
  authenticate(cardNumber, pin) {
    const card = this.getCard(cardNumber); // throws InvalidAccountError if unknown
    card.validatePin(pin); // throws InvalidPINError / CardBlockedError
    const customer = this.getCustomer(card.customerId);
    const accounts = card.accountNumbers.map((no) => this.getAccount(no));
    return { card, customer, accounts };
  }
}
