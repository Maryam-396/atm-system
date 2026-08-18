# ATM System — OOP + REST API + MySQL

A university ATM simulation built with **JavaScript OOP**, a **Node.js HTTP backend**, **MySQL**, and a vanilla HTML/CSS/JavaScript frontend.

## Requirements

- Node.js 18+
- MySQL Server
- MySQL Workbench (optional, but useful for running the SQL files)

## Project structure

```text
atm-system/
├── backend/
│   ├── .env.example
│   ├── package.json
│   └── src/
│       ├── server.js
│       ├── db.js
│       ├── exceptions.js
│       └── models/
│           ├── Account.js
│           ├── ATM.js
│           ├── Bank.js
│           ├── Card.js
│           ├── Customer.js
│           └── Transaction.js
├── database/
│   ├── schema.sql
│   └── seed.sql
└── frontend/
    ├── index.html
    ├── app.js
    └── style.css
```

## 1. Create the MySQL database

Open MySQL Workbench and run:

```sql
SOURCE path/to/atm-system/database/schema.sql;
SOURCE path/to/atm-system/database/seed.sql;
```

Or open each SQL file in Workbench and execute it.

## 2. Configure the backend

Inside `backend`, create a file named `.env`:

```env
DB_HOST=localhost
DB_USER=root
DB_PASSWORD=YOUR_MYSQL_PASSWORD
DB_NAME=atm_system
DB_PORT=3306
```

Do not upload `.env` to GitHub. It is already included in `.gitignore`.

## 3. Install dependencies

Open a terminal in the `backend` folder:

```bash
cd backend
npm install
```

## 4. Start the server

```bash
npm start
```

The application runs at:

```text
http://localhost:4000
```

Open that address in your browser.

## Demo login

Use the seeded cards:

| Card number | PIN | Customer | Account |
|---|---:|---|---|
| 4111111111111111 | 1234 | Ali Khan | A1001 |
| 4222222222222222 | 5678 | Sara Ahmed | A1002 |

## REST API

| Method | Endpoint | Authentication |
|---|---|---|
| POST | `/api/auth/insert-card` | No |
| POST | `/api/auth/verify-pin` | No |
| POST | `/api/auth/logout` | No |
| GET | `/api/accounts` | Yes |
| GET | `/api/accounts/:accNo/balance` | Yes |
| POST | `/api/accounts/:accNo/deposit` | Yes |
| POST | `/api/accounts/:accNo/withdraw` | Yes |
| POST | `/api/accounts/:accNo/transfer` | Yes |
| POST | `/api/accounts/:accNo/change-pin` | Yes |
| GET | `/api/accounts/:accNo/mini-statement` | Yes |
| GET | `/api/atm/cash` | No |
| POST | `/api/atm/cash/refill` | Yes |

## OOP concepts demonstrated

- **Encapsulation:** private class fields such as balance, PIN, status, and transaction history.
- **Inheritance:** `SavingsAccount` and `CurrentAccount` extend `Account`; transaction classes extend `Transaction`.
- **Polymorphism:** account subclasses provide different withdrawal limits and balance rules.
- **Abstraction:** `Account` and `Transaction` cannot be instantiated directly.
- **Custom exceptions:** specific errors are used for invalid PINs, blocked cards, insufficient balance, invalid amounts, and daily limits.

## Important implementation notes

- MySQL is the only database used by the current version.
- The transaction type is consistently named `WITHDRAWAL` in JavaScript and MySQL.
- Card account numbers are persisted in the MySQL `cards.account_numbers` JSON column.
- Transfer transactions persist their `direction` (`DEBIT` or `CREDIT`).
- Database credentials are loaded from `.env` rather than being hard-coded.
- The ATM refill endpoint requires an authenticated session.

## Security note

This is an educational project. PINs are stored as plaintext to keep the OOP demonstration simple. A production banking application should hash PIN credentials and use stronger authentication and authorization controls.
