USE atm_system;

-- ============================================================
-- ATM CASH
-- ============================================================

-- schema.sql already seeds the 500/1000/5000 denominations, so this must
-- upsert rather than plain-INSERT, or re-running it after schema.sql (or
-- twice in a row) throws "Duplicate entry ... for key 'atm_cash.PRIMARY'".
INSERT INTO atm_cash
(denomination, notes_count)
VALUES
(5000, 100),
(1000, 200),
(500, 300),
(100, 500),
(50, 500)
ON DUPLICATE KEY UPDATE
    notes_count = VALUES(notes_count);

-- ============================================================
-- CUSTOMERS
-- ============================================================

INSERT INTO customers
(
    customer_id,
    name,
    email,
    phone
)
VALUES
(
    'C001',
    'Ali Khan',
    'ali@gmail.com',
    '03001234567'
),
(
    'C002',
    'Sara Ahmed',
    'sara@gmail.com',
    '03111234567'
)
ON DUPLICATE KEY UPDATE
    name = VALUES(name),
    email = VALUES(email),
    phone = VALUES(phone);

-- ============================================================
-- ACCOUNTS
-- ============================================================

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
VALUES
(
    'A1001',
    'C001',
    'SavingsAccount',
    'Ali Khan',
    '1234',
    50000.00,
    'ACTIVE',
    0.00,
    0.00,
    CURRENT_DATE
),
(
    'A1002',
    'C002',
    'CurrentAccount',
    'Sara Ahmed',
    '5678',
    75000.00,
    'ACTIVE',
    0.00,
    0.00,
    CURRENT_DATE
)
ON DUPLICATE KEY UPDATE
    holder_name = VALUES(holder_name),
    pin = VALUES(pin),
    balance = VALUES(balance),
    status = VALUES(status);

-- ============================================================
-- CARDS
-- ============================================================

INSERT INTO cards
(
    card_number,
    customer_id,
    pin,
    status,
    failed_attempts,
    account_numbers
)
VALUES
(
    '4111111111111111',
    'C001',
    '1234',
    'ACTIVE',
    0,
    JSON_ARRAY('A1001')
),
(
    '4222222222222222',
    'C002',
    '5678',
    'ACTIVE',
    0,
    JSON_ARRAY('A1002')
)
ON DUPLICATE KEY UPDATE
    pin = VALUES(pin),
    status = VALUES(status),
    account_numbers = VALUES(account_numbers);

-- ============================================================
-- SAMPLE TRANSACTIONS
-- ============================================================

INSERT INTO transactions
(
    txn_id,
    account_number,
    transaction_type,
    amount,
    balance_after,
    counterpart_account,
    direction,
    status
)
VALUES
(
    'TXN-1001',
    'A1001',
    'DEPOSIT',
    50000.00,
    50000.00,
    NULL,
    'CREDIT',
    'SUCCESS'
),
(
    'TXN-1002',
    'A1002',
    'DEPOSIT',
    75000.00,
    75000.00,
    NULL,
    'CREDIT',
    'SUCCESS'
)
ON DUPLICATE KEY UPDATE
    status = VALUES(status);

-- ============================================================
-- VERIFY SEEDED DATA
-- ============================================================

SELECT * FROM customers;

SELECT * FROM accounts;

SELECT * FROM cards;

SELECT * FROM atm_cash;

SELECT * FROM transactions;