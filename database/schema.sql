-- ============================================================
-- ATM SYSTEM DATABASE SCHEMA
-- MySQL
-- ============================================================

CREATE DATABASE IF NOT EXISTS atm_system;

USE atm_system;

-- ============================================================
-- CUSTOMERS
-- ============================================================

CREATE TABLE IF NOT EXISTS customers (
    customer_id VARCHAR(50) PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    email VARCHAR(100) UNIQUE,
    phone VARCHAR(20)
);

-- ============================================================
-- ACCOUNTS
-- ============================================================

CREATE TABLE IF NOT EXISTS accounts (
    account_number VARCHAR(50) PRIMARY KEY,
    customer_id VARCHAR(50) NOT NULL,

    account_type ENUM(
        'SavingsAccount',
        'CurrentAccount'
    ) NOT NULL,

    holder_name VARCHAR(100) NOT NULL,

    pin VARCHAR(255) NOT NULL,

    balance DECIMAL(12,2) NOT NULL DEFAULT 0.00,

    status ENUM(
        'ACTIVE',
        'BLOCKED',
        'CLOSED'
    ) NOT NULL DEFAULT 'ACTIVE',

    daily_withdrawn DECIMAL(12,2) NOT NULL DEFAULT 0.00,

    daily_transferred DECIMAL(12,2) NOT NULL DEFAULT 0.00,

    last_reset_date DATE,

    CONSTRAINT fk_accounts_customer
        FOREIGN KEY (customer_id)
        REFERENCES customers(customer_id)
        ON DELETE CASCADE
        ON UPDATE CASCADE
);

-- ============================================================
-- CARDS
-- ============================================================

CREATE TABLE IF NOT EXISTS cards (
    card_number VARCHAR(50) PRIMARY KEY,

    customer_id VARCHAR(50) NOT NULL,

    pin VARCHAR(255) NOT NULL,

    status ENUM(
        'ACTIVE',
        'BLOCKED'
    ) NOT NULL DEFAULT 'ACTIVE',

    failed_attempts INT NOT NULL DEFAULT 0,

    -- Stores linked account numbers as JSON
    -- Example:
    -- ["SA-10001","CA-20001"]
    account_numbers JSON NOT NULL,

    CONSTRAINT fk_cards_customer
        FOREIGN KEY (customer_id)
        REFERENCES customers(customer_id)
        ON DELETE CASCADE
        ON UPDATE CASCADE
);

-- ============================================================
-- TRANSACTIONS
-- ============================================================

CREATE TABLE IF NOT EXISTS transactions (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,

    txn_id VARCHAR(50) NOT NULL UNIQUE,

    account_number VARCHAR(50) NOT NULL,

    transaction_type ENUM(
        'DEPOSIT',
        'WITHDRAWAL',
        'TRANSFER',
        'BALANCE_INQUIRY'
    ) NOT NULL,

    amount DECIMAL(12,2) NOT NULL DEFAULT 0.00,

    balance_after DECIMAL(12,2) NOT NULL DEFAULT 0.00,

    counterpart_account VARCHAR(50),

    direction ENUM(
        'DEBIT',
        'CREDIT'
    ),

    status ENUM(
        'SUCCESS',
        'FAILED'
    ) NOT NULL DEFAULT 'SUCCESS',

    transaction_date TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_transactions_account
        FOREIGN KEY (account_number)
        REFERENCES accounts(account_number)
        ON DELETE CASCADE
        ON UPDATE CASCADE
);

-- ============================================================
-- ATM CASH
-- ============================================================

CREATE TABLE IF NOT EXISTS atm_cash (
    denomination INT PRIMARY KEY,

    notes_count INT NOT NULL DEFAULT 0
);

-- ============================================================
-- ATM MACHINES
-- ============================================================

CREATE TABLE IF NOT EXISTS atm_machines (
    atm_id INT AUTO_INCREMENT PRIMARY KEY,

    location VARCHAR(255) NOT NULL,

    status ENUM(
        'ACTIVE',
        'OUT_OF_SERVICE'
    ) NOT NULL DEFAULT 'ACTIVE'
);

-- ============================================================
-- INDEXES
-- ============================================================

CREATE INDEX idx_accounts_customer
ON accounts(customer_id);

CREATE INDEX idx_cards_customer
ON cards(customer_id);

CREATE INDEX idx_transactions_account
ON transactions(account_number);

CREATE INDEX idx_transactions_date
ON transactions(transaction_date);

-- ============================================================
-- INITIAL ATM CASH
-- ============================================================

INSERT INTO atm_cash (denomination, notes_count)
VALUES
    (500, 10),
    (1000, 20),
    (5000, 10)
ON DUPLICATE KEY UPDATE
    notes_count = VALUES(notes_count);

-- ============================================================
-- VERIFY TABLES
-- ============================================================

SHOW TABLES;