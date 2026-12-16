/**
 * Build `database.seed.sql` from a json-server database file.
 *
 * Usage:
 *   node scripts/build-db-seed.js                 # uses server/db.seed.json
 *   node scripts/build-db-seed.js path/to/db.json # uses another snapshot
 *
 * The generator:
 *   - checks foreign keys before writing anything (json-server does not),
 *   - keeps the original numeric ids,
 *   - maps category names to category ids,
 *   - writes UTC ISO timestamps as MySQL DATETIME(3) values,
 *   - escapes text/JSON safely,
 *   - clears the data tables first so the file can be re-run.
 *
 * Demo passwords are stored as SHA-256 hashes of "unisell123". That is fine
 * for sample rows, but a real backend must use bcrypt/Argon2 instead.
 */

'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const inputPath = path.resolve(process.argv[2] || path.join(ROOT, 'server', 'db.seed.json'));
const outputPath = path.join(ROOT, 'database.seed.sql');
const DEMO_PASSWORD = 'unisell123';

const db = JSON.parse(fs.readFileSync(inputPath, 'utf8'));
const list = (name) => (Array.isArray(db[name]) ? db[name] : []);
const users = list('users');
const categories = list('categories');
const listings = list('listings');
const reservations = list('reservations');
const chats = list('chats');
const chatMessages = list('chatMessages');
const notifications = list('notifications');
const reviews = list('reviews');
const favorites = list('favorites');

// ---------------------------------------------------------------------------
// Validation: json-server allows dangling references; MySQL foreign keys do
// not, so fail early with a readable message.
// ---------------------------------------------------------------------------
function fail(message) {
  console.error(`\n[build-db-seed] ${message}\n`);
  process.exit(1);
}

function idsOf(rows, label) {
  const ids = new Set();
  for (const row of rows) {
    if (row.id === undefined || row.id === null) fail(`${label} has a row without an id`);
    if (ids.has(row.id)) fail(`${label} has duplicate id ${row.id}`);
    ids.add(row.id);
  }
  return ids;
}

const userIds = idsOf(users, 'users');
const listingIds = idsOf(listings, 'listings');
const reservationIds = idsOf(reservations, 'reservations');
const chatIds = idsOf(chats, 'chats');

const categoryIdByName = new Map(categories.map((category) => [category.name, category.id]));
const REQUIRED_CATEGORIES = ['Textbooks', 'Uniforms', 'Gadgets', 'Dorm Items', 'Food', 'Others'];
for (const name of REQUIRED_CATEGORIES) {
  if (!categoryIdByName.has(name)) {
    fail(`categories is missing "${name}". Run database.sql first, then re-export the JSON.`);
  }
}

function requireRef(set, value, label, rowId) {
  if (!set.has(value)) fail(`${label} id=${rowId} references missing id ${value}`);
}

for (const row of listings) {
  requireRef(userIds, row.sellerId, `listings (seller_id) id=${row.id}`, row.id);
  if (!categoryIdByName.has(row.category)) fail(`listings id=${row.id} has unknown category "${row.category}"`);
}
for (const row of reservations) {
  requireRef(listingIds, row.listingId, `reservations id=${row.id}`, row.id);
  requireRef(userIds, row.buyerId, `reservations (buyer) id=${row.id}`, row.id);
  requireRef(userIds, row.sellerId, `reservations (seller) id=${row.id}`, row.id);
}
for (const row of chats) {
  requireRef(listingIds, row.listingId, `chats id=${row.id}`, row.id);
  requireRef(userIds, row.buyerId, `chats (buyer) id=${row.id}`, row.id);
  requireRef(userIds, row.sellerId, `chats (seller) id=${row.id}`, row.id);
}
for (const row of chatMessages) {
  requireRef(chatIds, row.chatId, `chatMessages id=${row.id}`, row.id);
  requireRef(userIds, row.senderId, `chatMessages (sender) id=${row.id}`, row.id);
}
for (const row of notifications) {
  requireRef(userIds, row.userId, `notifications id=${row.id}`, row.id);
  if (row.listingId != null) requireRef(listingIds, row.listingId, `notifications (listing) id=${row.id}`, row.id);
  if (row.reservationId != null) requireRef(reservationIds, row.reservationId, `notifications (reservation) id=${row.id}`, row.id);
}
for (const row of reviews) {
  requireRef(listingIds, row.listingId, `reviews (listing) id=${row.id}`, row.id);
  requireRef(reservationIds, row.reservationId, `reviews (reservation) id=${row.id}`, row.id);
  requireRef(userIds, row.reviewerId, `reviews (reviewer) id=${row.id}`, row.id);
  requireRef(userIds, row.revieweeId, `reviews (reviewee) id=${row.id}`, row.id);
}
for (const row of favorites) {
  requireRef(userIds, row.userId, `favorites (user) id=${row.id}`, row.id);
  requireRef(listingIds, row.listingId, `favorites (listing) id=${row.id}`, row.id);
}

// ---------------------------------------------------------------------------
// SQL literal helpers
// ---------------------------------------------------------------------------
function quote(value) {
  const text = String(value)
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "''")
    .replace(/\0/g, '\\0')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r')
    .replace(/\x1a/g, '\\Z');
  return `'${text}'`;
}

function sql(value) {
  if (value === undefined || value === null) return 'NULL';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error(`Invalid number: ${value}`);
    return String(value);
  }
  if (typeof value === 'boolean') return value ? '1' : '0';
  if (typeof value === 'object') return quote(JSON.stringify(value));
  return quote(value);
}

function dt(iso) {
  if (iso === undefined || iso === null || iso === '') return 'NULL';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) throw new Error(`Invalid date: ${iso}`);
  return quote(date.toISOString().slice(0, 23).replace('T', ' '));
}

function text(value) {
  return quote(value == null ? '' : value);
}

function insert(table, columns, rows) {
  if (rows.length === 0) return `-- ${table}: no demo rows\n`;
  const values = rows.map((row) => `  (${columns.map((column) => row(column)).join(', ')})`);
  return [
    `INSERT INTO \`${table}\` (${columns.map((column) => `\`${column}\``).join(', ')}) VALUES`,
    values.join(',\n') + ';',
    '',
  ].join('\n');
}

const out = [];
out.push('-- ============================================================================');
out.push('-- UniSell DOrSU — MySQL demo data');
out.push('-- ============================================================================');
out.push(`-- Generated from: ${path.relative(ROOT, inputPath).replace(/\\/g, '/')}`);
out.push('-- Generator: scripts/build-db-seed.js (run: npm run db:seed:sql)');
out.push('--');
out.push('-- Import after database.sql (PowerShell):');
out.push('--   mysql -u root -p -P 3360 --default-character-set=utf8mb4 unisell -e "source database.seed.sql"');
out.push('--');
out.push('-- Demo login for every seeded student: password "unisell123"');
out.push('-- (stored as SHA2 hash for sample data only; use bcrypt/Argon2 in production).');
out.push('-- ============================================================================');
out.push('');
out.push('USE `unisell`;');
out.push('');
out.push('SET NAMES utf8mb4;');
out.push('SET FOREIGN_KEY_CHECKS = 0;');
out.push('');
out.push('START TRANSACTION;');
out.push('');
out.push('-- Clear previous demo data (child tables first, then parents).');
for (const table of ['reviews', 'notifications', 'chat_messages', 'chats', 'reservations', 'favorites', 'listings', 'users']) {
  out.push(`DELETE FROM \`${table}\`;`);
  out.push(`ALTER TABLE \`${table}\` AUTO_INCREMENT = 1;`);
}
out.push('');
out.push('-- users');
out.push(
  insert(
    'users',
    ['id', 'name', 'email', 'password_hash', 'course', 'year_level', 'student_id', 'photo', 'is_verified'],
    users.map((user) => (column) => {
      switch (column) {
        case 'id': return sql(user.id);
        case 'name': return text(user.name);
        case 'email': return text(user.email);
        case 'password_hash': return `SHA2(${quote(DEMO_PASSWORD)}, 256)`;
        case 'course': return text(user.course);
        case 'year_level': return text(user.yearLevel);
        case 'student_id': return sql(user.studentId || null);
        case 'photo': return sql(user.photo || null);
        case 'is_verified': return user.studentId ? '1' : '0';
        default: return 'NULL';
      }
    })
  )
);
out.push('-- listings');
out.push(
  insert(
    'listings',
    [
      'id', 'seller_id', 'seller_name', 'seller_course', 'seller_year_level',
      'category_id', 'title', 'description', 'price', 'condition', 'status',
      'meetup_spot', 'image', 'images', 'image_sources', 'image_type',
      'created_at', 'sold_at', 'updated_at',
    ],
    listings.map((listing) => (column) => {
      switch (column) {
        case 'id': return sql(listing.id);
        case 'seller_id': return sql(listing.sellerId);
        case 'seller_name': return text(listing.sellerName);
        case 'seller_course': return text(listing.sellerCourse);
        case 'seller_year_level': return text(listing.sellerYearLevel);
        case 'category_id': return sql(categoryIdByName.get(listing.category));
        case 'title': return text(listing.title);
        case 'description': return text(listing.description);
        case 'price': return sql(listing.price);
        case 'condition': return text(listing.condition);
        case 'status': return text(listing.status);
        case 'meetup_spot': return text(listing.meetupSpot);
        case 'image': return sql(listing.image || null);
        case 'images': return sql(listing.images || null);
        case 'image_sources': return sql(listing.imageSources || null);
        case 'image_type': return sql(listing.imageType || null);
        case 'created_at': return dt(listing.createdAt);
        case 'sold_at': return dt(listing.soldAt);
        case 'updated_at': return dt(listing.updatedAt || listing.createdAt);
        default: return 'NULL';
      }
    })
  )
);
out.push('-- reservations');
out.push(
  insert(
    'reservations',
    [
      'id', 'listing_id', 'buyer_id', 'seller_id', 'buyer_name', 'buyer_course',
      'buyer_year_level', 'listing_title', 'status', 'meetup_spot', 'meetup_at',
      'note', 'is_sample', 'created_at', 'updated_at',
    ],
    reservations.map((reservation) => (column) => {
      switch (column) {
        case 'id': return sql(reservation.id);
        case 'listing_id': return sql(reservation.listingId);
        case 'buyer_id': return sql(reservation.buyerId);
        case 'seller_id': return sql(reservation.sellerId);
        case 'buyer_name': return text(reservation.buyerName);
        case 'buyer_course': return text(reservation.buyerCourse);
        case 'buyer_year_level': return text(reservation.buyerYearLevel);
        case 'listing_title': return text(reservation.listingTitle);
        case 'status': return text(reservation.status);
        case 'meetup_spot': return text(reservation.meetupSpot);
        case 'meetup_at': return dt(reservation.meetupAt);
        case 'note': return sql(reservation.note || null);
        case 'is_sample': return sql(Boolean(reservation.sample));
        case 'created_at': return dt(reservation.createdAt);
        case 'updated_at': return dt(reservation.updatedAt || reservation.createdAt);
        default: return 'NULL';
      }
    })
  )
);
out.push('-- chats');
out.push(
  insert(
    'chats',
    [
      'id', 'listing_id', 'buyer_id', 'seller_id', 'buyer_name', 'seller_name',
      'listing_title', 'listing_price', 'listing_image', 'category_id',
      'listing_status', 'is_sample', 'created_at', 'updated_at',
    ],
    chats.map((chat) => (column) => {
      switch (column) {
        case 'id': return sql(chat.id);
        case 'listing_id': return sql(chat.listingId);
        case 'buyer_id': return sql(chat.buyerId);
        case 'seller_id': return sql(chat.sellerId);
        case 'buyer_name': return text(chat.buyerName);
        case 'seller_name': return text(chat.sellerName);
        case 'listing_title': return text(chat.listingTitle);
        case 'listing_price': return sql(chat.listingPrice);
        case 'listing_image': return sql(chat.listingImage || null);
        case 'category_id': return sql(categoryIdByName.get(chat.listingCategory) || null);
        case 'listing_status': return text(chat.listingStatus);
        case 'is_sample': return sql(Boolean(chat.sample));
        case 'created_at': return dt(chat.createdAt);
        case 'updated_at': return dt(chat.updatedAt || chat.createdAt);
        default: return 'NULL';
      }
    })
  )
);
out.push('-- chat_messages');
out.push(
  insert(
    'chat_messages',
    ['id', 'chat_id', 'sender_id', 'body', 'is_read', 'is_sample', 'created_at'],
    chatMessages.map((message) => (column) => {
      switch (column) {
        case 'id': return sql(message.id);
        case 'chat_id': return sql(message.chatId);
        case 'sender_id': return sql(message.senderId);
        case 'body': return text(message.body);
        case 'is_read': return sql(Boolean(message.read));
        case 'is_sample': return sql(Boolean(message.sample));
        case 'created_at': return dt(message.createdAt);
        default: return 'NULL';
      }
    })
  )
);
out.push('-- notifications');
out.push(
  insert(
    'notifications',
    [
      'id', 'user_id', 'title', 'detail', 'tone', 'target', 'listing_id',
      'reservation_id', 'is_read', 'is_sample', 'created_at',
    ],
    notifications.map((notification) => (column) => {
      switch (column) {
        case 'id': return sql(notification.id);
        case 'user_id': return sql(notification.userId);
        case 'title': return text(notification.title);
        case 'detail': return text(notification.detail);
        case 'tone': return text(notification.tone);
        case 'target': return text(notification.target);
        case 'listing_id': return sql(notification.listingId == null ? null : notification.listingId);
        case 'reservation_id': return sql(notification.reservationId == null ? null : notification.reservationId);
        case 'is_read': return sql(Boolean(notification.read));
        case 'is_sample': return sql(Boolean(notification.sample));
        case 'created_at': return dt(notification.createdAt);
        default: return 'NULL';
      }
    })
  )
);
out.push('-- reviews');
out.push(
  insert(
    'reviews',
    [
      'id', 'listing_id', 'reservation_id', 'reviewer_id', 'reviewer_name',
      'reviewee_id', 'reviewee_name', 'rating', 'tags', 'comment', 'is_sample', 'created_at',
    ],
    reviews.map((review) => (column) => {
      switch (column) {
        case 'id': return sql(review.id);
        case 'listing_id': return sql(review.listingId);
        case 'reservation_id': return sql(review.reservationId);
        case 'reviewer_id': return sql(review.reviewerId);
        case 'reviewer_name': return text(review.reviewerName);
        case 'reviewee_id': return sql(review.revieweeId);
        case 'reviewee_name': return text(review.revieweeName);
        case 'rating': return sql(review.rating);
        case 'tags': return sql(review.tags || null);
        case 'comment': return sql(review.comment || null);
        case 'is_sample': return sql(Boolean(review.sample));
        case 'created_at': return dt(review.createdAt);
        default: return 'NULL';
      }
    })
  )
);
out.push('COMMIT;');
out.push('');
out.push('SET FOREIGN_KEY_CHECKS = 1;');
out.push('');
out.push('-- ============================================================================');
out.push('-- END OF SEED');
out.push('-- ============================================================================');
out.push('');

fs.writeFileSync(outputPath, out.join('\n'), 'utf8');

console.log(`Wrote ${path.relative(ROOT, outputPath)}`);
console.log(
  `  users=${users.length} listings=${listings.length} reservations=${reservations.length} ` +
  `chats=${chats.length} messages=${chatMessages.length} notifications=${notifications.length} ` +
  `reviews=${reviews.length} favorites=${favorites.length}`
);
