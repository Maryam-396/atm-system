export class Customer {
  constructor(customerId, name, phone, email) {
    this.customerId = customerId;
    this.name = name;
    this.phone = phone;
    this.email = email;
    this.cardNumbers = [];
    this.accountNumbers = [];
  }

  addCard(cardNumber) { this.cardNumbers.push(cardNumber); }
  addAccount(accountNumber) { this.accountNumbers.push(accountNumber); }

  toJSON() {
    return {
      customerId: this.customerId,
      name: this.name,
      phone: this.phone,
      email: this.email,
      cardNumbers: this.cardNumbers,
      accountNumbers: this.accountNumbers,
    };
  }
}
