import { InsufficientATMFundsError } from '../exceptions.js';

/**
 * Holds physical note counts and decides whether a requested amount can
 * actually be dispensed with what's in the machine (not just whether the
 * total cash is enough — the denominations have to add up too).
 */
export class ATM {
  constructor(denominations = { 500: 0, 1000: 0, 5000: 0 }) {
    this.denominations = { ...denominations };
  }

  get totalCash() {
    return Object.entries(this.denominations)
      .reduce((sum, [note, count]) => sum + Number(note) * count, 0);
  }

  _sortedNotes() {
    return Object.keys(this.denominations).map(Number).sort((a, b) => b - a);
  }

  /** Bounded subset-sum: can `amount` be built from available notes? */
  _findPlan(amount) {
    const notes = this._sortedNotes();
    const counts = { ...this.denominations };
    const plan = {};
    const memo = new Set();

    const helper = (remaining, idx) => {
      if (remaining === 0) return true;
      if (idx >= notes.length) return false;
      const key = `${remaining}_${idx}`;
      if (memo.has(key)) return false; // already proven dead-end
      const note = notes[idx];
      const maxUse = Math.min(counts[note], Math.floor(remaining / note));
      for (let use = maxUse; use >= 0; use -= 1) {
        plan[note] = use;
        if (helper(remaining - use * note, idx + 1)) return true;
      }
      delete plan[note];
      memo.add(key);
      return false;
    };

    return helper(amount, 0) ? { ...plan } : null;
  }

  canDispense(amount) {
    if (amount <= 0) return false;
    return this._findPlan(amount) !== null;
  }

  dispense(amount) {
    if (this.totalCash < amount) {
      throw new InsufficientATMFundsError('ATM has insufficient cash. Please try another amount.');
    }
    const plan = this._findPlan(amount);
    if (!plan) {
      throw new InsufficientATMFundsError('ATM cannot dispense this amount with its available denominations.');
    }
    for (const note of Object.keys(plan)) {
      this.denominations[note] -= plan[note];
    }
    return plan; // e.g. { '5000': 1, '1000': 2, '500': 1 }
  }

  refill(denomination, count) {
    const d = Number(denomination);
    if (!(d in this.denominations)) this.denominations[d] = 0;
    this.denominations[d] += Number(count);
  }

  toJSON() {
    return { denominations: this.denominations, totalCash: this.totalCash };
  }
}
