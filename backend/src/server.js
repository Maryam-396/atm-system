import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { Bank } from './models/Bank.js';
import { ATM } from './models/ATM.js';
import { Customer } from './models/Customer.js';
import { Card } from './models/Card.js';
import {
  SavingsAccount,
  CurrentAccount
} from './models/Account.js';
import { seedTxnCounter } from './models/Transaction.js';
import { AppError } from './exceptions.js';
import * as db from './db.js';

// ============================================================
// PATHS / CONFIGURATION
// ============================================================

const __dirname = path.dirname(
  fileURLToPath(import.meta.url)
);

const FRONTEND_DIR = path.join(
  __dirname,
  '..',
  '..',
  'frontend'
);

const PORT = process.env.PORT || 4000;

// ============================================================
// BANK + ATM
// ============================================================

const bank = new Bank('ATM System');

// Initial values.
// These will be replaced by MySQL data when the server starts.
const atm = new ATM({
  500: 0,
  1000: 0,
  5000: 0
});

// ============================================================
// LOAD DATA FROM MYSQL
// ============================================================

async function loadFromDb() {
  console.log('Loading data from MySQL...');

  // ----------------------------------------------------------
  // Customers
  // ----------------------------------------------------------

  const customers = await db.loadCustomers();

  for (const row of customers) {
    const customer = new Customer(
      row.customer_id,
      row.name,
      row.phone,
      row.email
    );

    bank.addCustomer(customer);
  }

  // ----------------------------------------------------------
  // Accounts
  // ----------------------------------------------------------

  const accounts = await db.loadAccounts();

  for (const row of accounts) {
    const AccountClass =
      row.account_type === 'CurrentAccount'
        ? CurrentAccount
        : SavingsAccount;

    const account = new AccountClass(
      row.account_number,
      row.holder_name,
      row.pin,
      Number(row.balance),
      row.status,
      {
        lastResetDate: row.last_reset_date,
        dailyWithdrawn: Number(
          row.daily_withdrawn || 0
        ),
        dailyTransferred: Number(
          row.daily_transferred || 0
        )
      }
    );

    account.customerId = row.customer_id;

    bank.addAccount(account);

    const customer = bank.getCustomer(
      row.customer_id
    );

    if (customer) {
      customer.addAccount(
        account.accountNumber
      );
    }
  }

  // ----------------------------------------------------------
  // Cards
  // ----------------------------------------------------------

  const cards = await db.loadCards();

  for (const row of cards) {
    let accountNumbers = row.account_numbers;

    // MySQL JSON may already be returned as an array,
    // or may be returned as a string depending on configuration.
    if (typeof accountNumbers === 'string') {
      try {
        accountNumbers =
          JSON.parse(accountNumbers);
      } catch (error) {
        console.error(
          'Could not parse card account_numbers:',
          error
        );

        accountNumbers = [];
      }
    }

    if (!Array.isArray(accountNumbers)) {
      accountNumbers = [];
    }

    const card = new Card(
      row.card_number,
      row.customer_id,
      row.pin,
      accountNumbers,
      row.status,
      Number(row.failed_attempts || 0)
    );

    bank.addCard(card);

    const customer = bank.getCustomer(
      row.customer_id
    );

    if (customer) {
      customer.addCard(
        card.cardNumber
      );
    }
  }

  // ----------------------------------------------------------
  // ATM Cash
  // ----------------------------------------------------------

  const cashRows =
    await db.loadAtmCash();

  if (cashRows.length > 0) {
    atm.denominations = {};

    for (const row of cashRows) {
      atm.denominations[
        Number(row.denomination)
      ] = Number(row.notes_count);
    }
  }

  // ----------------------------------------------------------
  // Transaction Counter
  // ----------------------------------------------------------

  const maxTxnCounter =
    await db.loadMaxTxnCounter();

  seedTxnCounter(maxTxnCounter);

  console.log(
    `Loaded ${customers.length} customers.`
  );

  console.log(
    `Loaded ${accounts.length} accounts.`
  );

  console.log(
    `Loaded ${cards.length} cards.`
  );

  console.log(
    `Loaded ${cashRows.length} ATM cash denominations.`
  );

  console.log(
    'MySQL data loaded successfully.'
  );
}

// ============================================================
// PERSISTENCE HELPERS
// ============================================================

async function persistAccount(account) {
  await db.saveAccount(
    account,
    account.customerId
  );
}

async function persistCard(card) {
  await db.saveCard(
    card,
    card.customerId
  );
}

async function persistAtm() {
  await db.saveAtmCash(
    atm.denominations
  );
}

async function persistTxn(transaction) {
  await db.insertTransaction(
    transaction
  );
}

// ============================================================
// SESSIONS
// ============================================================

const sessions = new Map();

function createSession(card, customer) {
  const token =
    crypto.randomBytes(24).toString('hex');

  sessions.set(token, {
    cardNumber: card.cardNumber,
    customerId: customer.customerId,
    accountNumbers: card.accountNumbers
  });

  return token;
}

function requireSession(req) {
  const auth =
    req.headers.authorization || '';

  const token =
    auth.startsWith('Bearer ')
      ? auth.slice(7)
      : null;

  const session = token
    ? sessions.get(token)
    : null;

  if (!session) {
    throw new AppError(
      'Not authenticated. Please insert your card again.',
      401
    );
  }

  return session;
}

function assertOwnsAccount(
  session,
  accountNumber
) {
  if (
    !session.accountNumbers.includes(
      accountNumber
    )
  ) {
    throw new AppError(
      'This account is not linked to the authenticated card.',
      403
    );
  }
}

// ============================================================
// HTTP HELPERS
// ============================================================

function sendJson(
  res,
  status,
  body
) {
  const data = JSON.stringify(body);

  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers':
      'Content-Type, Authorization',
    'Access-Control-Allow-Methods':
      'GET, POST, OPTIONS'
  });

  res.end(data);
}

function readBody(req) {
  return new Promise(
    (resolve, reject) => {
      let raw = '';

      req.on(
        'data',
        (chunk) => {
          raw += chunk;
          if (raw.length > 1_000_000) {
            reject(new AppError('Request body is too large.', 413));
            req.destroy();
          }
        }
      );

      req.on(
        'end',
        () => {
          if (!raw) {
            return resolve({});
          }

          try {
            resolve(
              JSON.parse(raw)
            );
          } catch (error) {
            reject(
              new AppError(
                'Malformed JSON body',
                400
              )
            );
          }
        }
      );

      req.on(
        'error',
        reject
      );
    }
  );
}

// ============================================================
// STATIC FILES
// ============================================================

const MIME = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'application/javascript',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon'
};

function serveStatic(
  req,
  res,
  urlPath
) {
  const rel =
    urlPath === '/'
      ? '/index.html'
      : urlPath;

  const filePath =
    path.join(
      FRONTEND_DIR,
      rel
    );

  if (
    !filePath.startsWith(
      FRONTEND_DIR
    )
  ) {
    res.writeHead(403);
    return res.end(
      'Forbidden'
    );
  }

  fs.readFile(
    filePath,
    (err, content) => {
      if (err) {
        res.writeHead(404);
        return res.end(
          'Not found'
        );
      }

      const ext =
        path.extname(
          filePath
        );

      res.writeHead(200, {
        'Content-Type':
          MIME[ext] ||
          'application/octet-stream'
      });

      res.end(content);
    }
  );
}

// ============================================================
// ROUTING
// ============================================================

const routes = [];

function route(
  method,
  pattern,
  handler
) {
  const paramNames = [];

  const regex =
    new RegExp(
      '^' +
        pattern.replace(
          /:[^/]+/g,
          (match) => {
            paramNames.push(
              match.slice(1)
            );

            return '([^/]+)';
          }
        ) +
        '$'
    );

  routes.push({
    method,
    regex,
    paramNames,
    handler
  });
}

// ============================================================
// AUTHENTICATION
// ============================================================

route(
  'POST',
  '/api/auth/insert-card',
  async (
    req,
    res,
    body
  ) => {
    const card =
      bank.findCard(
        body.cardNumber
      );

    if (!card) {
      return sendJson(
        res,
        404,
        {
          ok: false,
          message:
            'Card not found.'
        }
      );
    }

    if (
      card.status ===
      'BLOCKED'
    ) {
      return sendJson(
        res,
        403,
        {
          ok: false,
          blocked: true,
          message:
            'This card is blocked. Please contact your bank.'
        }
      );
    }

    sendJson(
      res,
      200,
      {
        ok: true,
        message:
          'Card accepted. Please enter your PIN.'
      }
    );
  }
);

// ============================================================
// VERIFY PIN
// ============================================================

route(
  'POST',
  '/api/auth/verify-pin',
  async (
    req,
    res,
    body
  ) => {
    const {
      card,
      customer,
      accounts
    } = bank.authenticate(
      body.cardNumber,
      body.pin
    );

    await persistCard(card);

    const token =
      createSession(
        card,
        customer
      );

    sendJson(
      res,
      200,
      {
        ok: true,
        token,

        customer: {
          customerId:
            customer.customerId,
          name:
            customer.name
        },

        accounts:
          accounts.map(
            (account) =>
              account.toJSON()
          )
      }
    );
  }
);

// ============================================================
// GET ACCOUNTS
// ============================================================

route(
  'GET',
  '/api/accounts',
  async (
    req,
    res
  ) => {
    const session =
      requireSession(req);

    const accounts =
      session.accountNumbers.map(
        (accountNumber) =>
          bank
            .getAccount(
              accountNumber
            )
            .toJSON()
      );

    sendJson(
      res,
      200,
      {
        ok: true,
        accounts
      }
    );
  }
);

// ============================================================
// BALANCE
// ============================================================

route(
  'GET',
  '/api/accounts/:accNo/balance',
  async (
    req,
    res,
    body,
    params
  ) => {
    const session =
      requireSession(req);

    assertOwnsAccount(
      session,
      params.accNo
    );

    const account =
      bank.getAccount(
        params.accNo
      );

    sendJson(
      res,
      200,
      {
        ok: true,
        account:
          account.toJSON()
      }
    );
  }
);

// ============================================================
// DEPOSIT
// ============================================================

route(
  'POST',
  '/api/accounts/:accNo/deposit',
  async (
    req,
    res,
    body,
    params
  ) => {
    const session =
      requireSession(req);

    assertOwnsAccount(
      session,
      params.accNo
    );

    const account =
      bank.getAccount(
        params.accNo
      );

    const transaction =
      account.deposit(
        Number(body.amount)
      );

    await persistAccount(
      account
    );

    await persistTxn(
      transaction
    );

    sendJson(
      res,
      200,
      {
        ok: true,
        transaction:
          transaction.toJSON(),
        newBalance:
          account.balance
      }
    );
  }
);

// ============================================================
// WITHDRAW
// ============================================================

route(
  'POST',
  '/api/accounts/:accNo/withdraw',
  async (
    req,
    res,
    body,
    params
  ) => {
    const session =
      requireSession(req);

    assertOwnsAccount(
      session,
      params.accNo
    );

    const account =
      bank.getAccount(
        params.accNo
      );

    const transaction =
      account.withdraw(
        Number(body.amount),
        atm
      );

    await persistAccount(
      account
    );

    await persistTxn(
      transaction
    );

    await persistAtm();

    sendJson(
      res,
      200,
      {
        ok: true,
        transaction:
          transaction.toJSON(),
        newBalance:
          account.balance
      }
    );
  }
);

// ============================================================
// TRANSFER
// ============================================================

route(
  'POST',
  '/api/accounts/:accNo/transfer',
  async (
    req,
    res,
    body,
    params
  ) => {
    const session =
      requireSession(req);

    assertOwnsAccount(
      session,
      params.accNo
    );

    const from =
      bank.getAccount(
        params.accNo
      );

    const to =
      bank.getAccount(
        body.toAccountNumber
      );

    if (!to) {
      throw new AppError(
        'Destination account not found.',
        404
      );
    }

    const {
      debitTxn,
      creditTxn
    } =
      from.transfer(
        Number(body.amount),
        to
      );

    await persistAccount(
      from
    );

    await persistAccount(
      to
    );

    await persistTxn(
      debitTxn
    );

    await persistTxn(
      creditTxn
    );

    sendJson(
      res,
      200,
      {
        ok: true,
        transaction:
          debitTxn.toJSON(),
        newBalance:
          from.balance
      }
    );
  }
);

// ============================================================
// CHANGE PIN
// ============================================================

route(
  'POST',
  '/api/accounts/:accNo/change-pin',
  async (
    req,
    res,
    body,
    params
  ) => {
    const session =
      requireSession(req);

    assertOwnsAccount(
      session,
      params.accNo
    );

    const account =
      bank.getAccount(
        params.accNo
      );

    account.changePin(
      body.oldPin,
      body.newPin
    );

    await persistAccount(
      account
    );

    const card =
      bank.getCard(
        session.cardNumber
      );

    card.changePin(
      body.oldPin,
      body.newPin
    );

    await persistCard(
      card
    );

    sendJson(
      res,
      200,
      {
        ok: true,
        message:
          'PIN changed successfully.'
      }
    );
  }
);

// ============================================================
// MINI STATEMENT
// ============================================================

route(
  'GET',
  '/api/accounts/:accNo/mini-statement',
  async (
    req,
    res,
    body,
    params
  ) => {
    const session =
      requireSession(req);

    assertOwnsAccount(
      session,
      params.accNo
    );

    const account =
      bank.getAccount(
        params.accNo
      );

    // Read transactions directly from MySQL.
    const transactions =
      await db.loadMiniStatement(
        params.accNo,
        5
      );

    sendJson(
      res,
      200,
      {
        ok: true,

        account:
          account.toJSON(),

        transactions
      }
    );
  }
);

// ============================================================
// LOGOUT
// ============================================================

route(
  'POST',
  '/api/auth/logout',
  async (
    req,
    res
  ) => {
    const auth =
      req.headers.authorization ||
      '';

    const token =
      auth.startsWith(
        'Bearer '
      )
        ? auth.slice(7)
        : null;

    if (token) {
      sessions.delete(
        token
      );
    }

    sendJson(
      res,
      200,
      {
        ok: true
      }
    );
  }
);

// ============================================================
// ATM CASH
// ============================================================

route(
  'GET',
  '/api/atm/cash',
  async (
    req,
    res
  ) => {
    sendJson(
      res,
      200,
      {
        ok: true,
        atm:
          atm.toJSON()
      }
    );
  }
);

// ============================================================
// ATM CASH REFILL
// ============================================================

route(
  'POST',
  '/api/atm/cash/refill',
  async (
    req,
    res,
    body
  ) => {
    requireSession(req);

    atm.refill(
      Number(body.denomination),
      Number(body.count)
    );

    await persistAtm();

    sendJson(
      res,
      200,
      {
        ok: true,
        atm:
          atm.toJSON()
      }
    );
  }
);

// ============================================================
// HTTP SERVER
// ============================================================

const server =
  http.createServer(
    async (
      req,
      res
    ) => {
      // CORS preflight
      if (
        req.method ===
        'OPTIONS'
      ) {
        return sendJson(
          res,
          204,
          {}
        );
      }

      const url =
        new URL(
          req.url,
          `http://${req.headers.host}`
        );

      // --------------------------------------------------------
      // FRONTEND
      // --------------------------------------------------------

      if (
        !url.pathname.startsWith(
          '/api/'
        )
      ) {
        return serveStatic(
          req,
          res,
          url.pathname
        );
      }

      // --------------------------------------------------------
      // API ROUTES
      // --------------------------------------------------------

      for (
        const r of routes
      ) {
        if (
          r.method !==
          req.method
        ) {
          continue;
        }

        const match =
          r.regex.exec(
            url.pathname
          );

        if (!match) {
          continue;
        }

        const params = {};

        r.paramNames.forEach(
          (
            name,
            index
          ) => {
            params[name] =
              decodeURIComponent(
                match[
                  index + 1
                ]
              );
          }
        );

        try {
          const body =
            req.method ===
            'POST'
              ? await readBody(
                  req
                )
              : {};

          await r.handler(
            req,
            res,
            body,
            params
          );
        } catch (error) {
          console.error(
            error
          );

          if (
            error instanceof
            AppError
          ) {
            return sendJson(
              res,
              error.status,
              {
                ok: false,
                error:
                  error.name,
                message:
                  error.message
              }
            );
          }

          return sendJson(
            res,
            500,
            {
              ok: false,
              error:
                'InternalError',
              message:
                error.message ||
                'Something went wrong.'
            }
          );
        }

        return;
      }

      // --------------------------------------------------------
      // ROUTE NOT FOUND
      // --------------------------------------------------------

      sendJson(
        res,
        404,
        {
          ok: false,
          error:
            'NotFound',
          message:
            `No route for ${req.method} ${url.pathname}`
        }
      );
    }
  );

// ============================================================
// START SERVER
// ============================================================

async function startServer() {
  try {
    // Check whether MySQL connection works
    console.log(
      'Connecting to MySQL...'
    );

    const empty =
      await db.isEmpty();

    console.log(
      'MySQL connection successful.'
    );

    // IMPORTANT:
    // We do NOT create demo data here.
    //
    // Your seed.sql is responsible for inserting data.
    //
    // Therefore, if database is empty, you should run:
    //
    // database/seed.sql
    //

    if (empty) {
      console.warn(
        '\nWARNING: MySQL database is empty.'
      );

      console.warn(
        'Please run your seed.sql file before testing the ATM.\n'
      );
    }

    await loadFromDb();

    server.listen(
      PORT,
      () => {
        console.log(
          '\n======================================'
        );

        console.log(
          '       ATM SYSTEM STARTED'
        );

        console.log(
          '======================================'
        );

        console.log(
          `Frontend + Backend: http://localhost:${PORT}`
        );

        console.log(
          'Database: MySQL'
        );

        console.log(
          'Database name: atm_system'
        );

        console.log(
          '======================================\n'
        );

        console.log(
          'Demo login from seed.sql:'
        );

        console.log(
          'Card: 4111111111111111'
        );

        console.log(
          'PIN : 1234'
        );

        console.log(
          'Account: A1001\n'
        );

        console.log(
          'Card: 4222222222222222'
        );

        console.log(
          'PIN : 5678'
        );

        console.log(
          'Account: A1002\n'
        );
      }
    );
  } catch (error) {
    console.error(
      '\n======================================'
    );

    console.error(
      '       FAILED TO START SERVER'
    );

    console.error(
      '======================================'
    );

    console.error(
      error
    );

    console.error(
      '\nCheck these things:'
    );

    console.error(
      '1. MySQL Server is running.'
    );

    console.error(
      '2. Database "atm_system" exists.'
    );

    console.error(
      '3. Username/password in db.js are correct.'
    );

    console.error(
      '4. mysql2 is installed.'
    );

    console.error(
      '5. Your schema.sql has been executed.'
    );

    console.error(
      '6. Your seed.sql has been executed.'
    );

    process.exit(1);
  }
}

startServer();