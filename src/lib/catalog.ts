import 'server-only'

import { and, asc, eq, sql } from 'drizzle-orm'

import { getDb } from '@/lib/db'
import { category, product, productImage, productVariant } from '@/lib/schema'

// Public catalog queries: everything the storefront is allowed to show.
//
// The visibility rules live HERE, in one place, so no page can forget them:
//   * a product is visible only if it AND its category are active;
//   * only active variants can be bought;
//   * a product with no active variant is hidden (there is nothing to sell).
// Rows are "soft deleted" with is_active = false, never removed, so forgetting one of these
// filters would put a retired product on sale.
//
// These functions use the direct database connection, which bypasses row-level security.
// They are public by design: they must never return admin-only or internal data.

const visibleProduct = and(eq(product.isActive, true), eq(category.isActive, true))
const purchasableVariant = eq(productVariant.isActive, true)

const DEFAULT_PAGE_SIZE = 24
const MAX_PAGE_SIZE = 100

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(Math.trunc(value), min), max)
}

export async function listCategories() {
  const db = await getDb()
  return db
    .select({
      id: category.id,
      parentId: category.parentId,
      name: category.name,
      slug: category.slug,
    })
    .from(category)
    .where(eq(category.isActive, true))
    .orderBy(asc(category.sortOrder), asc(category.name))
}

export type ListProductsOptions = {
  categorySlug?: string
  limit?: number
  offset?: number
}

// One row per product, with what a catalog card needs: "from" price, sale flag, stock flag
// and the first image. Paginated, because an unbounded list gets slower as the shop grows.
export async function listProducts(options: ListProductsOptions = {}) {
  const limit = clamp(options.limit ?? DEFAULT_PAGE_SIZE, 1, MAX_PAGE_SIZE)
  const offset = Math.max(0, Math.trunc(options.offset ?? 0))
  const db = await getDb()

  return (
    db
      .select({
        id: product.id,
        slug: product.slug,
        name: product.name,
        categorySlug: category.slug,
        categoryName: category.name,
        fromPriceCrc: sql<number>`min(${productVariant.priceCrc})`,
        onSale: sql<boolean>`bool_or(${productVariant.compareAtPriceCrc} is not null)`,
        inStock: sql<boolean>`bool_or(${productVariant.stock} > 0)`,
        // First image = lowest sort_order. A correlated subquery, served by the
        // (product_id, sort_order) index.
        imageUrl: sql<
          string | null
        >`(select ${productImage.url} from ${productImage} where ${productImage.productId} = ${product.id} order by ${productImage.sortOrder} asc limit 1)`,
      })
      .from(product)
      .innerJoin(category, eq(product.categoryId, category.id))
      .innerJoin(productVariant, and(eq(productVariant.productId, product.id), purchasableVariant))
      .where(
        and(
          visibleProduct,
          options.categorySlug ? eq(category.slug, options.categorySlug) : undefined,
        ),
      )
      .groupBy(product.id, category.id)
      // Name alone is not unique; adding id makes the order (and so the pages) deterministic.
      .orderBy(asc(product.name), asc(product.id))
      .limit(limit)
      .offset(offset)
  )
}

export type ProductSummary = Awaited<ReturnType<typeof listProducts>>[number]

// Full product page data, or null when the product does not exist or is not visible.
// Returning null for both cases on purpose: the public cannot tell "hidden" from "missing".
export async function getProductBySlug(slug: string) {
  const db = await getDb()

  const [found] = await db
    .select({
      id: product.id,
      slug: product.slug,
      name: product.name,
      description: product.description,
      categorySlug: category.slug,
      categoryName: category.name,
    })
    .from(product)
    .innerJoin(category, eq(product.categoryId, category.id))
    .where(and(eq(product.slug, slug), visibleProduct))
    .limit(1)

  if (!found) return null

  const variants = await db
    .select({
      id: productVariant.id,
      sku: productVariant.sku,
      size: productVariant.size,
      color: productVariant.color,
      priceCrc: productVariant.priceCrc,
      compareAtPriceCrc: productVariant.compareAtPriceCrc,
      stock: productVariant.stock,
    })
    .from(productVariant)
    .where(and(eq(productVariant.productId, found.id), purchasableVariant))
    .orderBy(asc(productVariant.sku))

  // Nothing to buy: treat the product as not available, like listProducts does.
  if (variants.length === 0) return null

  const images = await db
    .select({ id: productImage.id, url: productImage.url, altText: productImage.altText })
    .from(productImage)
    .where(eq(productImage.productId, found.id))
    .orderBy(asc(productImage.sortOrder), asc(productImage.id))

  return { ...found, variants, images }
}

export type ProductDetail = NonNullable<Awaited<ReturnType<typeof getProductBySlug>>>
