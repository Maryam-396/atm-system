// ============================================================
// Persistence Layer - MySQL
// ============================================================

import "dotenv/config";
import mysql from "mysql2/promise";
console.log("DB_USER =", process.env.DB_USER);
console.log("DB_PASSWORD =", process.env.DB_PASSWORD ? "FOUND" : "NOT FOUND");
console.log("DB_NAME =", process.env.DB_NAME);

// ============================================================
// MySQL CONNECTION
// ============================================================

export const db = await mysql.createPool({
  host: process.env.DB_HOST || "localhost",
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME || "atm_system",
  port: Number(process.env.DB_PORT || 3306),

  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0
});

// ============================================================
// TEST DATABASE CONNECTION
// ============================================================

try {
  const connection = await db.getConnection();

  console.log(
    "MySQL database connected successfully."
  );

  connection.release();
} catch (error) {
  console.error(
    "MySQL connection failed:",
    error.message
  );

  throw error;
}

// ============================================================
// CHECK DATABASE
// ============================================================

export async function isEmpty() {
  const [rows] = await db.query(
    "SELECT COUNT(*) AS c FROM customers"
  );

  return Number(rows[0].c) === 0;
}

// ============================================================
// CUSTOMERS
// ============================================================

export async function saveCustomer(customer) {
  await db.execute(
    `
      INSERT INTO customers
      (
        customer_id,
        name,
        email,
        phone
      )
      VALUES (?, ?, ?, ?)

      ON DUPLICATE KEY UPDATE
        name = VALUES(name),
        email = VALUES(email),
        phone = VALUES(phone)
    `,
    [
      customer.customerId,
      customer.name,
      customer.email,
      customer.phone
    ]
  );
}

// ============================================================
// ACCOUNTS
// ============================================================

export async function saveAccount(
  acc,
  customerId
) {
  const {
    pin,
    lastResetDate
  } = acc._persistenceSnapshot();

  await db.execute(
    `
      INSERT INTO accounts
      (
        account_number,
        customer_id,
        account_type,
        holder_name,
        pin,
        balance,
        status,
        daily_withdrawn,
        daily_transferred,
        last_reset_date
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)

      ON DUPLICATE KEY UPDATE
        pin = VALUES(pin),
        balance = VALUES(balance),
        status = VALUES(status),
        daily_withdrawn = VALUES(daily_withdrawn),
        daily_transferred = VALUES(daily_transferred),
        last_reset_date = VALUES(last_reset_date)
    `,
    [
      acc.accountNumber,
      customerId,
      acc.accountType,
      acc.holderName,
      pin,
      acc.balance,
      acc.status,
      acc.dailyWithdrawn || 0,
      acc.dailyTransferred || 0,
      lastResetDate || null
    ]
  );
}

// ============================================================
// CARDS
// ============================================================

export async function saveCard(
  card,
  customerId
) {
  const { pin } =
    card._persistenceSnapshot();

  await db.execute(
    `
      INSERT INTO cards
      (
        card_number,
        customer_id,
        pin,
        status,
        failed_attempts,
        account_numbers
      )
      VALUES (?, ?, ?, ?, ?, ?)

      ON DUPLICATE KEY UPDATE
        customer_id = VALUES(customer_id),
        pin = VALUES(pin),
        status = VALUES(status),
        failed_attempts = VALUES(failed_attempts),
        account_numbers = VALUES(account_numbers)
    `,
    [
      card.cardNumber,
      customerId,
      pin,
      card.status,
      card.failedAttempts || 0,
      JSON.stringify(card.accountNumbers || [])
    ]
  );
}

// ============================================================
// TRANSACTIONS
// ============================================================

export async function insertTransaction(
  txn
) {
  /*
    MySQL schema:

      txn_id
      account_number
      transaction_type
      amount
      balance_after
      counterpart_account
      transaction_date

    Therefore we DO NOT use:
      type
      direction
      status
      ts
  */

  await db.execute(
    `
      INSERT INTO transactions
      (
        txn_id,
        account_number,
        transaction_type,
        amount,
        balance_after,
        counterpart_account,
        direction,
        status,
        transaction_date
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
    [
      txn.txnId,
      txn.accountNumber,
      txn.type,
      txn.amount,
      txn.balanceAfter,
      txn.counterpartAccount || null,
      txn.direction || null,
      txn.status || "SUCCESS",
      txn.timestamp || new Date()
    ]
  );
}

// ============================================================
// ATM CASH
// ============================================================

export async function saveAtmCash(
  denominations
) {
  for (
    const [denomination, count]
    of Object.entries(denominations)
  ) {
    await db.execute(
      `
        INSERT INTO atm_cash
        (
          denomination,
          notes_count
        )
        VALUES (?, ?)

        ON DUPLICATE KEY UPDATE
          notes_count = VALUES(notes_count)
      `,
      [
        Number(denomination),
        Number(count)
      ]
    );
  }
}

// ============================================================
// READ CUSTOMERS
// ============================================================

export async function loadCustomers() {
  const [rows] =
    await db.query(
      `
        SELECT
          customer_id,
          name,
          phone,
          email
        FROM customers
        ORDER BY customer_id
      `
    );

  return rows;
}

// ============================================================
// READ ACCOUNTS
// ============================================================

export async function loadAccounts() {
  const [rows] =
    await db.query(
      `
        SELECT
          account_number,
          customer_id,
          account_type,
          holder_name,
          pin,
          balance,
          status,
          daily_withdrawn,
          daily_transferred,
          last_reset_date
        FROM accounts
        ORDER BY account_number
      `
    );

  return rows;
}

// ============================================================
// READ CARDS
// ============================================================

export async function loadCards() {
  const [rows] =
    await db.query(
      `
        SELECT
          c.card_number,
          c.customer_id,
          c.pin,
          c.status,
          c.failed_attempts
        FROM cards c
        ORDER BY c.card_number
      `
    );

  /*
    server.js expects:
      row.account_numbers

    Your schema does not have this column.

    We therefore build account_numbers from
    the customer's accounts.
  */

  for (const card of rows) {
    const [accounts] =
      await db.query(
        `
          SELECT account_number
          FROM accounts
          WHERE customer_id = ?
          ORDER BY account_number
        `,
        [card.customer_id]
      );

    card.account_numbers =
      accounts.map(
        (account) =>
          account.account_number
      );
  }

  return rows;
}

// ============================================================
// READ ATM CASH
// ============================================================

export async function loadAtmCash() {
  const [rows] =
    await db.query(
      `
        SELECT
          denomination,
          notes_count
        FROM atm_cash
        ORDER BY denomination DESC
      `
    );

  /*
    server.js expects:
      row.denomination
      row.notes_count
  */

  return rows;
}

// ============================================================
// LOAD TRANSACTION COUNTER
// ============================================================

export async function loadMaxTxnCounter() {
  const [rows] =
    await db.query(
      `
        SELECT txn_id
        FROM transactions
        ORDER BY transaction_date DESC
        LIMIT 1
      `
    );

  if (
    rows.length === 0
  ) {
    return 1000;
  }

  const n =
    Number(
      String(
        rows[0].txn_id
      ).replace(
        "TXN-",
        ""
      )
    );

  return Number.isFinite(n)
    ? n
    : 1000;
}

// ============================================================
// MINI STATEMENT
// ============================================================

export async function loadMiniStatement(
  accountNumber,
  limit = 5
) {
  const safeLimit =
    Math.max(
      1,
      Math.min(
        Number(limit) || 5,
        100
      )
    );

  const [rows] =
    await db.query(
      `
        SELECT
          txn_id,
          account_number,
          transaction_type AS type,
          amount,
          balance_after,
          counterpart_account,
          transaction_date AS timestamp
        FROM transactions
        WHERE account_number = ?
        ORDER BY transaction_date DESC
        LIMIT ${safeLimit}
      `,
      [accountNumber]
    );

  return rows;
}

// ============================================================
// DATABASE HEALTH CHECK
// ============================================================

export async function testConnection() {
  try {
    const [rows] =
      await db.query(
        "SELECT 1 AS connected"
      );

    return (
      rows.length > 0 &&
      rows[0].connected === 1
    );
  } catch (error) {
    console.error(
      "Database health check failed:",
      error.message
    );

    return false;
  }
}