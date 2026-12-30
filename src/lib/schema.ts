import { boolean, integer, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'

// This file tells Drizzle (and TypeScript) what the tables look like, so queries are checked
// while we type them. It is NOT the source of truth: the SQL files in `migrations/` are.
// Constraints (CHECK, UNIQUE, foreign keys, indexes) are enforced by the database and are
// deliberately not repeated here. When a migration changes a table, update this file too.

// Columns every table has. `mode: 'date'` gives JavaScript Date objects instead of strings.
const auditColumns = {
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
}

export const category = pgTable('category', {
  id: uuid('id').primaryKey().defaultRandom(),
  // A category may have no parent (top level), so this column accepts NULL.
  parentId: uuid('parent_id'),
  name: text('name').notNull(),
  slug: text('slug').notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
  ...auditColumns,
})

export const product = pgTable('product', {
  id: uuid('id').primaryKey().defaultRandom(),
  categoryId: uuid('category_id').notNull(),
  name: text('name').notNull(),
  slug: text('slug').notNull(),
  description: text('description'),
  isActive: boolean('is_active').notNull().default(true),
  ...auditColumns,
})

export const productVariant = pgTable('product_variant', {
  id: uuid('id').primaryKey().defaultRandom(),
  productId: uuid('product_id').notNull(),
  sku: text('sku').notNull(),
  size: text('size'),
  color: text('color'),
  // Whole colones (CRC), never decimals.
  priceCrc: integer('price_crc').notNull(),
  compareAtPriceCrc: integer('compare_at_price_crc'),
  stock: integer('stock').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
  ...auditColumns,
})

export const productImage = pgTable('product_image', {
  id: uuid('id').primaryKey().defaultRandom(),
  productId: uuid('product_id').notNull(),
  url: text('url').notNull(),
  altText: text('alt_text'),
  sortOrder: integer('sort_order').notNull().default(0),
  ...auditColumns,
})

// Row types derived from the tables above, so they can never drift from them.
export type Category = typeof category.$inferSelect
export type Product = typeof product.$inferSelect
export type ProductVariant = typeof productVariant.$inferSelect
export type ProductImage = typeof productImage.$inferSelect
