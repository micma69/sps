const express = require('express');
const path = require('path');
const Database = require('better-sqlite3');

const app = express();
const PORT = 3000;

// Middleware
app.use(express.static(path.join(__dirname, 'public'))); // membuat file di folder public bisa diakses browser.
app.use(express.urlencoded({ extended: true })); // memungkinkan Express membaca data dari formulir HTML
app.use(express.json());

// Landing page
app.get('/', (req, res) => { // menampilkan landing page.
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Records page
app.get('/records', (req, res) => { // menampilkan halaman catatan transaksi palet
    res.sendFile(path.join(__dirname, 'public', 'records.html'));
});

 // Transaction Records page
app.get('/transaction-records', (req, res) => {
    res.sendFile(
        path.join(__dirname, 'public', 'transaction_records.html'));
});


// Customer Management page
app.get('/customer_management', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'customer_management.html'));
});

// Pallet input page
app.get('/transactions', (req, res) => { // menampilkan halaman input
    res.sendFile(path.join(__dirname, 'public', 'transactions.html'));
});

// Handle pallet transaction form

/* TRANSACTION API */

// Mengambil data transaksi
app.get('/api/transactions', (req, res) => {
    try {
        const transactions = db.prepare(`
            SELECT
                t.id,
                t.transaction_date,
                c.name AS customer_name,
                t.transaction_type,
                t.quantity,
                t.notes
            FROM transactions t
            JOIN customers c ON t.customer_id = c.id
            ORDER BY t.transaction_date DESC, t.id DESC
        `).all();

        res.json(transactions);

    } catch (error) {
        console.error(error);
        res.status(500).json({
            message: 'Failed to retrieve transactions.'
        });
    }
});

// Bikin transaksi baru
app.post('/api/transactions', (req, res) => {
    try {
        const {
            customer_id,
            transaction_type,
            quantity,
            transaction_date,
            notes
        } = req.body;

        const customerId = Number(customer_id);
        const palletQuantity = Number(quantity);

        if (!Number.isInteger(customerId) || customerId <= 0) {
            return res.status(400).json({
                message: 'Please select a valid customer.'
            });
        }

        if (!['OUT', 'RETURN'].includes(transaction_type)) {
            return res.status(400).json({
                message: 'Invalid transaction type.'
            });
        }

        if (!Number.isInteger(palletQuantity) || palletQuantity <= 0) {
            return res.status(400).json({
                message: 'Quantity must be a positive integer.'
            });
        }

        if (
            typeof transaction_date !== 'string' ||
            !/^\d{4}-\d{2}-\d{2}$/.test(transaction_date) ||
            !Number.isFinite(Date.parse(transaction_date))
        ) {
            return res.status(400).json({
                message: 'Please enter a valid transaction date.'
            });
        }

        const customer = db.prepare(`
            SELECT id FROM customers WHERE id = ? AND is_active = 1
        `).get(customerId);

        if (!customer) {
            return res.status(404).json({
                message: 'Customer not found.'
            });
        }

        const insertTransaction = db.prepare(`
            INSERT INTO transactions (
                customer_id,
                transaction_type,
                quantity,
                transaction_date,
                notes
            )
            VALUES (?, ?, ?, ?, ?)
        `);

        const result = insertTransaction.run(
            customerId,
            transaction_type,
            palletQuantity,
            transaction_date,
            typeof notes === 'string' ? notes.trim() || null : null
        );

        res.status(201).json({
            message: 'Transaction recorded successfully.',
            transaction_id: result.lastInsertRowid
        });

    } catch (error) {
        console.error(error);
        res.status(500).json({
            message: 'Failed to record transaction.'
        });
    }
});

 // Database connection
const db = new Database(process.env.DB_PATH || path.join(__dirname, 'sps.db')); // diganti jadi bisa lokasi db dikonfigurasi melalui env variable

// Enable foreign key constraints
db.pragma('foreign_keys = ON');

// Create customers table
db.exec(`
    CREATE TABLE IF NOT EXISTS customers (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL COLLATE NOCASE UNIQUE,
        address TEXT,
        phone TEXT,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
`);

// Create transactions table
db.exec(`
    CREATE TABLE IF NOT EXISTS transactions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        customer_id INTEGER NOT NULL,
        transaction_type TEXT NOT NULL
            CHECK (transaction_type IN ('OUT', 'RETURN')),
        quantity INTEGER NOT NULL CHECK (quantity > 0),
        transaction_date TEXT NOT NULL,
        notes TEXT,
        FOREIGN KEY (customer_id)
            REFERENCES customers(id)
            ON DELETE RESTRICT
    );
`);


 // Menambahkan kolom status keaktifan 
const customerColumns = db.prepare(`
    PRAGMA table_info(customers)
`).all();

const hasIsActiveColumn = customerColumns.some(
    column => column.name === 'is_active'
);

if (!hasIsActiveColumn) {
    db.exec(`
        ALTER TABLE customers
        ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1
    `);
}

console.log('SQLite database connected successfully.');


/* CUSTOMER API */

// Get all customers to be shown in the table in "Registered Customers"
app.get('/api/customers', (req, res) => {
    try {
        const customers = db.prepare(`
            SELECT id, name, address, phone, created_at, is_active
            FROM customers
            ORDER BY name ASC
        `).all();

        res.json(customers);

    } catch (error) {
        console.error(error);
        res.status(500).json({
            message: 'Failed to retrieve customers.'
        });
    }
});

// Get all active customers for the eligibility of transactions 
app.get('/api/customers/active', (req, res) => {
    try {
        const customers = db.prepare(`
            SELECT id, name
            FROM customers 
            WHERE is_active = 1
            ORDER BY name ASC
        `).all();

        res.json(customers);
    } catch (error) {
        console.error(error);
        res.status(500).json({
            message: 'Failed to retrieve customers.'
        });
    }
});

// Register a new customer
app.post('/api/customers', (req, res) => {
    try {
        const { name, address, phone } = req.body;

        if (!name || !name.trim()) {
            return res.status(400).json({
                message: 'Customer name is required.'
            });
        }

        const insertCustomer = db.prepare(`
            INSERT INTO customers (name, address, phone)
            VALUES (?, ?, ?)
        `);

        const result = insertCustomer.run(
            name.trim(),
            address?.trim() || null,
            phone?.trim() || null
        );

        const customer = db.prepare(`
            SELECT id, name, address, phone, created_at
            FROM customers
            WHERE id = ?
        `).get(result.lastInsertRowid);

        res.status(201).json({
            message: 'Customer registered successfully.',
            customer
        });

    } catch (error) {
        if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
            return res.status(409).json({
                message: 'Customer already exists.'
            });
        }

        console.error(error);
        res.status(500).json({
            message: 'Failed to register customer.'
        });
    }
});


/* UPDATE CUSTOMER */

// Edit customer information
app.put('/api/customers/:id', (req, res) => {
    try {
        const customerId = Number(req.params.id);
        const { name, address, phone } = req.body;

        if (!Number.isInteger(customerId) || customerId <= 0) {
            return res.status(400).json({
                message: 'Invalid customer ID.'
            });
        }

        if (typeof name !== 'string' || !name.trim()) {
            return res.status(400).json({
                message: 'Customer name is required.'
            });
        }

        const customers = db.prepare(`
           SELECT id, name, address, phone, created_at, is_active
           FROM customers
           ORDER BY name ASC
        `).all();

        if (!customer) {
            return res.status(404).json({
                message: 'Customer not found.'
            });
        }

        const updateCustomer = db.prepare(`
            UPDATE customers
            SET name = ?, address = ?, phone = ?
            WHERE id = ?
        `);

        updateCustomer.run(
            name.trim(),
            typeof address === 'string' ? address.trim() || null : null,
            typeof phone === 'string' ? phone.trim() || null : null,
            customerId
        );

        res.json({
            message: 'Customer updated successfully.'
        });

    } catch (error) {
        if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
            return res.status(409).json({
                message: 'Another customer already uses this name.'
            });
        }

        console.error(error);
        res.status(500).json({
            message: 'Failed to update customer.'
        });
    }
});

// Deactivate customer
app.patch('/api/customers/:id/deactivate', (req, res) => {
    try {
        const customerId = Number(req.params.id);

        if (!Number.isInteger(customerId) || customerId <= 0) {
            return res.status(400).json({
                message: 'Invalid customer ID.'
            });
        }

        const result = db.prepare(`
            UPDATE customers
            SET is_active = 0
            WHERE id = ? AND is_active = 1
        `).run(customerId);

        if (result.changes === 0) {
            return res.status(404).json({
                message: 'Active customer not found.'
            });
        }

        res.json({
            message: 'Customer deactivated successfully.'
        });

    } catch (error) {
        console.error(error);
        res.status(500).json({
            message: 'Failed to deactivate customer.'
        });
    }
});

// Mengaktifkan kembali pelanggan yang sudah dinonaktifkan sebelumnya
app.patch('/api/customers/:id/activate', (req, res) => {
    try {
        const customerId = Number(req.params.id);

        if (!Number.isInteger(customerId) || customerId <= 0) {
            return res.status(400).json({
                message: 'Invalid customer ID.'
            });
        }

        const result = db.prepare(`
            UPDATE customers
            SET is_active = 1
            WHERE id = ? AND is_active = 0
        `).run(customerId);

        if (result.changes === 0) {
            return res.status(404).json({
                message: 'Inactive customer not found.'
            });
        }

        res.json({
            message: 'Customer reactivated successfully.'
        });

    } catch (error) {
        console.error(error);
        res.status(500).json({
            message: 'Failed to reactivate customer.'
        });
    }
});


/* CUSTOMER RECORDS API */

// Get customer pallet summaries
app.get('/api/customer-records', (req, res) => {
    try {
        const allowedSortColumns = {
            name: 'c.name',
            total_out: 'total_out',
            total_return: 'total_return',
            balance: 'balance'
        };

        const sortColumn =
            allowedSortColumns[req.query.sort] || 'balance';

        const sortOrder =
            req.query.order === 'asc' ? 'ASC' : 'DESC';

        const customerRecords = db.prepare(`
            SELECT
                c.id,
                c.name,
                COALESCE(
                    SUM(
                        CASE
                            WHEN t.transaction_type = 'OUT'
                            THEN t.quantity
                            ELSE 0
                        END
                    ), 0
                ) AS total_out,
                COALESCE(
                    SUM(
                        CASE
                            WHEN t.transaction_type = 'RETURN'
                            THEN t.quantity
                            ELSE 0
                        END
                    ), 0
                ) AS total_return,
                COALESCE(
                    SUM(
                        CASE
                            WHEN t.transaction_type = 'OUT'
                            THEN t.quantity
                            WHEN t.transaction_type = 'RETURN'
                            THEN -t.quantity
                            ELSE 0
                        END
                    ), 0
                ) AS balance
            FROM customers c
            LEFT JOIN transactions t
                ON c.id = t.customer_id
            GROUP BY c.id, c.name
            ORDER BY ${sortColumn} ${sortOrder}, c.name ASC
        `).all();

        res.json(customerRecords);

    } catch (error) {
        console.error(error);
        res.status(500).json({
            message: 'Failed to retrieve customer records.'
        });
    }
});

 // Customer Records page
app.get('/customer-records', (req, res) => {
    res.sendFile(
        path.join(__dirname, 'public', 'customer_records.html')
    );
});


// Start server
app.listen(PORT, () => {
    console.log(`SPS running at http://localhost:${PORT}`);
});


