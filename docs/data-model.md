# Data model

Design document for the PostgreSQL schema of the store. This is a **design on paper**: no database code exists yet. It will be translated to tables once the persistence layer (AWS Amplify Gen 3) is wired up.

Status: draft v1. Scope: **catalog** in detail (stage 2), **orders** in outline (stage 6) so the catalog does not have to be reworked later.

## Principles

1. **Money is stored as integers.** Prices are whole colones (CRC), in an `integer` column. Floating point numbers cannot represent most decimals exactly (`0.1 + 0.2 !== 0.3`), which is unacceptable for money.
2. **Orders keep a snapshot.** An order copies the product name, SKU and unit price at the moment of purchase. Catalog data changes; past orders must not.
3. **Nothing sold is ever deleted.** Products and variants are deactivated (`is_active = false`), never removed, because orders point to them.
4. **Guest checkout is the default.** An order stores its own copy of the customer contact and shipping data. `user_id` is optional and only filled if the buyer has an account (future feature).
5. **Business rules are data, not code.** Free-shipping threshold, SINPE discount percentage and similar values live in a settings table so they can change without a deploy.
6. **Every table has** `id`, `created_at` and `updated_at`.

## Entity relationship diagram

```mermaid
erDiagram
    CATEGORY ||--o{ PRODUCT : contains
    CATEGORY |o--o{ CATEGORY : "parent of"
    PRODUCT ||--|{ PRODUCT_VARIANT : "comes in"
    PRODUCT ||--o{ PRODUCT_IMAGE : "shown with"
    ORDER ||--|{ ORDER_ITEM : contains
    PRODUCT_VARIANT |o--o{ ORDER_ITEM : "sold as"
    ORDER ||--o{ PAYMENT : "paid by"

    CATEGORY {
        uuid id PK
        uuid parent_id FK
        text name
        text slug UK
        int sort_order
        boolean is_active
    }

    PRODUCT {
        uuid id PK
        uuid category_id FK
        text name
        text slug UK
        text description
        boolean is_active
    }

    PRODUCT_VARIANT {
        uuid id PK
        uuid product_id FK
        text sku UK
        text size
        text color
        int price_crc
        int compare_at_price_crc
        int stock
        boolean is_active
    }

    PRODUCT_IMAGE {
        uuid id PK
        uuid product_id FK
        text url
        text alt_text
        int sort_order
    }

    ORDER {
        uuid id PK
        uuid user_id FK
        text order_number UK
        text status
        text contact_email
        text contact_name
        text contact_phone
        text shipping_method
        text shipping_address
        int subtotal_crc
        int shipping_crc
        int discount_crc
        int total_crc
    }

    ORDER_ITEM {
        uuid id PK
        uuid order_id FK
        uuid variant_id FK
        text product_name
        text sku
        int unit_price_crc
        int quantity
    }

    PAYMENT {
        uuid id PK
        uuid order_id FK
        text method
        text status
        int amount_crc
        text receipt_url
    }
```

Audit columns (`created_at`, `updated_at`) are omitted from the diagram to keep it readable.

## Catalog

### Category

A tree: `parent_id` is nullable, so `Clothing > T-shirts` is a category with a parent. `slug` is the URL-friendly name (`t-shirts`) and is unique.

### Product vs product variant

- **Product** is the idea shown in the catalog: "Boss Moves Classic Tee". It owns the name, description and images.
- **Product variant** is what can actually be bought: "Classic Tee, size M, black". It owns the SKU, price and **stock**.

Stock and price belong to the variant because a size M can sell out while an L is still available. A product with no options still has exactly one variant.

`compare_at_price_crc` is optional and holds the crossed-out "before" price when an item is on sale.

### Product image

Images are stored as URLs (the files themselves will live in object storage, not in the database). `sort_order` decides which one is first.

### Inventory

Stock is a plain `stock` integer on the variant, with a database `CHECK (stock >= 0)`. Two buyers racing for the last unit are handled with an atomic update (`UPDATE ... SET stock = stock - 1 WHERE id = ? AND stock >= 1`) and checking that one row changed. A reservation system for carts is out of scope for now.

## Orders (outline)

- `status` values: `pending_payment`, `payment_review`, `paid`, `shipped`, `delivered`, `cancelled`. `payment_review` exists because SINPE Móvil payments are verified manually from an uploaded receipt.
- `order_number` is the human-friendly identifier shown to customers; `id` stays internal.
- A guest looks up an order with `order_number` + `contact_email`.
- `Payment` is separate from `Order` so one order can have several attempts (a failed card, then SINPE).
- Costa Rica addresses (province, canton, district, exact directions) are stored as text on the order. A lookup table for the dropdowns is a separate decision.

## Decisions and trade-offs

| Decision                         | Alternative             | Why this one                                                                                                               |
| -------------------------------- | ----------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `uuid` primary keys              | Auto-increment integers | IDs in URLs cannot be guessed or counted; safe to generate anywhere. Cost: slightly larger indexes.                        |
| Integer colones                  | `numeric(12,2)`         | CRC has no everyday cents. If another currency is added, an explicit `currency` column and minor units will be introduced. |
| Variant holds stock and price    | Stock on the product    | Sizes and colors sell independently.                                                                                       |
| Snapshot in `order_item`         | Join to current catalog | Past orders must keep their original price and name.                                                                       |
| Order status as `text` + `CHECK` | Postgres `enum` type    | Adding a value to a `CHECK` is a simple migration; `enum` changes are more awkward.                                        |

## Open questions

- How Amplify Gen 3 expresses this schema (migrations, row-level security policies). To be checked against its documentation before writing any table.
- Which payment gateway is used, and what a "payment attempt" must store.
- Product bundles (combos) and discount codes: deferred to the checkout stage.

