const express = require('express');
const cors = require('cors');
const { db, initializeDatabase } = require('./db');

initializeDatabase({ reset: false });

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json());

// Raw SQL Queries (kept explicit and inspectable)
const SQL = {
  LIST_CUSTOMERS: `
    SELECT customer_id, full_name, email, phone, created_at
    FROM Customers
    ORDER BY customer_id ASC;
  `.trim(),

  CREATE_CUSTOMER: `
    INSERT INTO Customers (full_name, email, phone)
    VALUES (?, ?, ?);
  `.trim(),

  LIST_RESTAURANTS: `
    SELECT restaurant_id, name, address, rating
    FROM Restaurants
    ORDER BY rating DESC, name ASC;
  `.trim(),

  GET_RESTAURANT_MENU: `
    SELECT item_id, restaurant_id, item_name, price, is_available
    FROM MenuItems
    WHERE restaurant_id = ? AND is_available = 1
    ORDER BY item_id ASC;
  `.trim(),

  INSERT_ORDER: `
    INSERT INTO Orders (customer_id, restaurant_id, order_status)
    VALUES (?, ?, 'Pending');
  `.trim(),

  LOOKUP_MENU_ITEM: `
    SELECT item_id, restaurant_id, item_name, price, is_available
    FROM MenuItems
    WHERE item_id = ?;
  `.trim(),

  INSERT_ORDER_ITEM: `
    INSERT INTO OrderItems (order_id, item_id, quantity, unit_price)
    VALUES (?, ?, ?, ?);
  `.trim(),

  ORDER_RECEIPT_4_TABLE_JOIN: `
    SELECT
      o.order_id,
      o.restaurant_id,
      o.order_status,
      o.order_date,
      c.customer_id,
      c.full_name,
      c.email,
      c.phone,
      oi.order_item_id,
      oi.quantity,
      oi.unit_price,
      ROUND(oi.quantity * oi.unit_price, 2) AS line_total,
      m.item_id,
      m.item_name
    FROM Orders o
    INNER JOIN Customers c ON o.customer_id = c.customer_id
    INNER JOIN OrderItems oi ON o.order_id = oi.order_id
    INNER JOIN MenuItems m ON oi.item_id = m.item_id
    WHERE o.order_id = ?
    ORDER BY oi.order_item_id ASC;
  `.trim(),

  RECENT_ORDERS: `
    SELECT
      o.order_id,
      o.order_status,
      o.order_date,
      c.full_name AS customer_name,
      r.name AS restaurant_name,
      COUNT(oi.order_item_id) AS line_count,
      ROUND(COALESCE(SUM(oi.quantity * oi.unit_price), 0), 2) AS total_amount
    FROM Orders o
    INNER JOIN Customers c ON o.customer_id = c.customer_id
    INNER JOIN Restaurants r ON o.restaurant_id = r.restaurant_id
    LEFT JOIN OrderItems oi ON o.order_id = oi.order_id
    GROUP BY o.order_id, o.order_status, o.order_date, c.full_name, r.name
    ORDER BY o.order_id DESC
    LIMIT 15;
  `.trim(),

  ANALYTICS_REVENUE: `
    SELECT
      r.restaurant_id,
      r.name AS restaurant_name,
      r.address,
      r.rating,
      COUNT(DISTINCT CASE WHEN o.order_status != 'Cancelled' THEN o.order_id END) AS total_orders,
      COUNT(DISTINCT CASE WHEN o.order_status != 'Cancelled' THEN o.order_id END) AS non_cancelled_orders,
      COUNT(DISTINCT CASE WHEN o.order_status = 'Cancelled' THEN o.order_id END) AS cancelled_orders,
      ROUND(SUM(CASE WHEN o.order_status != 'Cancelled' THEN oi.quantity * oi.unit_price ELSE 0 END), 2) AS total_revenue
    FROM Restaurants r
    INNER JOIN Orders o ON r.restaurant_id = o.restaurant_id
    INNER JOIN OrderItems oi ON o.order_id = oi.order_id
    GROUP BY r.restaurant_id, r.name, r.address, r.rating
    ORDER BY total_revenue DESC;
  `.trim(),

  ORDER_STATUS_SUMMARY: `
    SELECT
      COUNT(*) AS total_orders,
      COALESCE(SUM(CASE WHEN order_status != 'Cancelled' THEN 1 ELSE 0 END), 0) AS non_cancelled_orders,
      COALESCE(SUM(CASE WHEN order_status = 'Cancelled' THEN 1 ELSE 0 END), 0) AS cancelled_orders
    FROM Orders;
  `.trim(),

  UPDATE_ORDER_STATUS: `
    UPDATE Orders
    SET order_status = ?
    WHERE order_id = ?;
  `.trim(),
};

const HAVING_OPERATORS = {
  gt: '>',
  gte: '>=',
  lt: '<',
  lte: '<=',
  eq: '=',
};

function buildBestsellersSql(havingClause) {
  return `
    SELECT
      m.item_id,
      m.item_name,
      r.name AS restaurant_name,
      m.price AS current_price,
      SUM(oi.quantity) AS total_units_sold,
      ROUND(AVG(oi.unit_price), 2) AS avg_unit_price,
      ROUND(SUM(oi.quantity * oi.unit_price), 2) AS total_item_revenue
    FROM MenuItems m
    INNER JOIN Restaurants r ON m.restaurant_id = r.restaurant_id
    INNER JOIN OrderItems oi ON m.item_id = oi.item_id
    INNER JOIN Orders o ON oi.order_id = o.order_id
    WHERE o.order_status != 'Cancelled'
    GROUP BY m.item_id, m.item_name, r.name, m.price
    ${havingClause}
    ORDER BY total_units_sold DESC, total_item_revenue DESC;
  `.trim();
}

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', sqliteForeignKeys: db.prepare('PRAGMA foreign_keys;').get() });
});

// Customers
app.get('/api/customers', (req, res) => {
  try {
    const customers = db.prepare(SQL.LIST_CUSTOMERS).all();
    res.json(customers);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/customers', (req, res) => {
  const { full_name, email, phone } = req.body || {};

  if (!full_name?.trim() || !email?.trim() || !phone?.trim()) {
    return res.status(400).json({
      error: 'full_name, email, and phone are required (NOT NULL constraints).',
    });
  }

  try {
    const result = db
      .prepare(SQL.CREATE_CUSTOMER)
      .run(full_name.trim(), email.trim().toLowerCase(), phone.trim());

    const created = db
      .prepare('SELECT customer_id, full_name, email, phone, created_at FROM Customers WHERE customer_id = ?;')
      .get(result.lastInsertRowid);

    res.status(201).json(created);
  } catch (err) {
    const status = err.message.includes('UNIQUE') ? 409 : 400;
    res.status(status).json({ error: err.message });
  }
});

// Restaurants & Menu
app.get('/api/restaurants', (req, res) => {
  try {
    const restaurants = db.prepare(SQL.LIST_RESTAURANTS).all();
    res.json(restaurants);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/restaurants/:id/menu', (req, res) => {
  const restaurantId = Number(req.params.id);
  if (!Number.isInteger(restaurantId) || restaurantId <= 0) {
    return res.status(400).json({ error: 'Invalid restaurant ID.' });
  }

  try {
    const restaurant = db
      .prepare('SELECT restaurant_id, name, address, rating FROM Restaurants WHERE restaurant_id = ?;')
      .get(restaurantId);

    if (!restaurant) {
      return res.status(404).json({ error: 'Restaurant not found.' });
    }

    const items = db.prepare(SQL.GET_RESTAURANT_MENU).all(restaurantId);
    res.json({ restaurant, items });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Orders (Transactional Insert + 4-Table JOIN Receipt)
app.get('/api/orders', (req, res) => {
  try {
    const orders = db.prepare(SQL.RECENT_ORDERS).all();
    res.json(orders);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/orders', (req, res) => {
  const { customer_id, restaurant_id, items } = req.body || {};

  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'Order must contain at least one item.' });
  }

  try {
    db.exec('BEGIN IMMEDIATE;');

    const orderResult = db
      .prepare(SQL.INSERT_ORDER)
      .run(customer_id ?? null, restaurant_id ?? null);
    const orderId = Number(orderResult.lastInsertRowid);

    const lookupStmt = db.prepare(SQL.LOOKUP_MENU_ITEM);
    const insertItemStmt = db.prepare(SQL.INSERT_ORDER_ITEM);

    for (const entry of items) {
      const itemId = entry?.item_id ?? null;
      const quantity = entry?.quantity ?? null;
      const menuItem = itemId !== null ? lookupStmt.get(itemId) : null;

      if (menuItem) {
        if (Number(menuItem.restaurant_id) !== Number(restaurant_id)) {
          throw new Error(
            `Menu item #${itemId} (${menuItem.item_name}) does not belong to restaurant #${restaurant_id}.`
          );
        }
        if (!menuItem.is_available) {
          throw new Error(
            `Menu item #${itemId} (${menuItem.item_name}) is currently unavailable.`
          );
        }
      }

      // If menuItem was not found, passing unit_price = 1 allows SQLite's
      // FOREIGN KEY (item_id) constraint to fail and trigger transaction rollback.
      const unitPrice = menuItem ? menuItem.price : 1;
      insertItemStmt.run(orderId, itemId, quantity, unitPrice);
    }

    db.exec('COMMIT;');
    res.status(201).json({
      order_id: orderId,
      message: 'Order placed inside SQL transaction.',
    });
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch (_) {
      // Transaction may already be inactive
    }
    res.status(400).json({
      error: `Transaction rolled back: ${err.message}`,
    });
  }
});

app.get('/api/orders/:id/receipt', (req, res) => {
  const orderId = Number(req.params.id);
  if (!Number.isInteger(orderId) || orderId <= 0) {
    return res.status(400).json({ error: 'Invalid order ID.' });
  }

  try {
    const rows = db.prepare(SQL.ORDER_RECEIPT_4_TABLE_JOIN).all(orderId);
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Order receipt not found.' });
    }

    const first = rows[0];
    const restaurant = db
      .prepare('SELECT restaurant_id, name, address FROM Restaurants WHERE restaurant_id = ?;')
      .get(first.restaurant_id);

    const items = rows.map((row) => ({
      order_item_id: row.order_item_id,
      item_id: row.item_id,
      item_name: row.item_name,
      quantity: row.quantity,
      unit_price: Number(row.unit_price),
      line_total: Number(row.line_total),
    }));

    const totalAmount = Number(
      items.reduce((sum, item) => sum + item.line_total, 0).toFixed(2)
    );

    res.json({
      receipt: {
        order_id: first.order_id,
        order_status: first.order_status,
        order_date: first.order_date,
        customer: {
          customer_id: first.customer_id,
          full_name: first.full_name,
          email: first.email,
          phone: first.phone,
        },
        restaurant,
        items,
        total_amount: totalAmount,
      },
      sql: SQL.ORDER_RECEIPT_4_TABLE_JOIN,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Order Status Update (exercises CHECK constraint on order_status)
app.patch('/api/orders/:id/status', (req, res) => {
  const orderId = Number(req.params.id);
  const { order_status } = req.body || {};

  if (!Number.isInteger(orderId) || orderId <= 0) {
    return res.status(400).json({ error: 'Invalid order ID.' });
  }

  try {
    const result = db.prepare(SQL.UPDATE_ORDER_STATUS).run(order_status ?? null, orderId);
    if (result.changes === 0) {
      return res.status(404).json({ error: 'Order not found.' });
    }
    const updated = db
      .prepare('SELECT order_id, order_status, order_date FROM Orders WHERE order_id = ?;')
      .get(orderId);
    res.json(updated);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Analytics Endpoints (GROUP BY, COUNT(DISTINCT), SUM, AVG, HAVING)
app.get('/api/analytics/revenue', (req, res) => {
  try {
    const data = db.prepare(SQL.ANALYTICS_REVENUE).all();
    const summary = db.prepare(SQL.ORDER_STATUS_SUMMARY).get();
    res.json({
      data,
      summary,
      sql: SQL.ANALYTICS_REVENUE,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/analytics/bestsellers', (req, res) => {
  const rawOp = String(req.query.op || 'gt').toLowerCase();
  const sqlOp = HAVING_OPERATORS[rawOp];
  if (!sqlOp) {
    return res.status(400).json({
      error: `Invalid HAVING operator '${rawOp}'. Allowed: gt, gte, lt, lte, eq.`,
    });
  }

  const rawThreshold = req.query.threshold !== undefined ? Number(req.query.threshold) : 2;
  if (!Number.isInteger(rawThreshold) || rawThreshold < 0) {
    return res.status(400).json({
      error: 'Threshold must be a non-negative integer.',
    });
  }

  try {
    const parameterizedSql = buildBestsellersSql(`HAVING SUM(oi.quantity) ${sqlOp} ?`);
    const displaySql = buildBestsellersSql(`HAVING SUM(oi.quantity) ${sqlOp} ${rawThreshold}`);
    const data = db.prepare(parameterizedSql).all(rawThreshold);
    res.json({
      data,
      filter: {
        op: rawOp,
        symbol: sqlOp,
        threshold: rawThreshold,
      },
      sql: displaySql,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`Food Ordering API running at http://localhost:${PORT}`);
});
