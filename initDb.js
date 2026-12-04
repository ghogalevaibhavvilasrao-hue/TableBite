const { db, DB_PATH, initializeDatabase } = require('./db');

initializeDatabase({ reset: true });

const counts = {
  Customers: db.prepare('SELECT COUNT(*) AS count FROM Customers;').get().count,
  Restaurants: db.prepare('SELECT COUNT(*) AS count FROM Restaurants;').get().count,
  MenuItems: db.prepare('SELECT COUNT(*) AS count FROM MenuItems;').get().count,
  Orders: db.prepare('SELECT COUNT(*) AS count FROM Orders;').get().count,
  OrderItems: db.prepare('SELECT COUNT(*) AS count FROM OrderItems;').get().count,
};

console.log(`Initialized and seeded SQLite database at: ${DB_PATH}`);
console.table(counts);
