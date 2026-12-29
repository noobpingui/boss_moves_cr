# Data model

Design document for the PostgreSQL schema of the store. This is a **design on paper**: no database code exists yet. It will be translated to SQL migrations for the persistence layer (AWS Amplify Gen 3, see "Persistence on AWS Amplify Gen 3").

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

## Persistence on AWS Amplify Gen 3

How the schema above reaches a real database. Everything here comes from the official Amplify Gen 3 documentation. Things the documentation does not state are listed under "Known unknowns".

### Schema = SQL migrations

- The schema is written by hand as SQL files in a `migrations/` folder, named `<14-digit UTC timestamp>_<description>.sql`. Amplify applies them in name order, each one in its own transaction.
- **An applied migration is never edited.** Amplify stores a checksum; changing the file later is rejected. Fixes are new migrations.
- Schema tools of ORMs (`drizzle-kit push`, `prisma migrate dev`, TypeORM `synchronize`) are **not used**: they would change the database outside Amplify's migration history. The ORM is used only to query.
- Reference data (for example the settings table) goes in an idempotent `seed.sql`, which is not run on deploys.

### Two doors into the database

| Door                                                                | Who uses it                   | Who enforces permissions                                                     |
| ------------------------------------------------------------------- | ----------------------------- | ---------------------------------------------------------------------------- |
| **Data API** (PostgREST-compatible, over HTTP)                      | Anyone holding the public key | The database: grants + row-level security (RLS)                              |
| **Direct Postgres connection** (`@aws-amplifygen3/db-js` + Drizzle) | Our Next.js server only       | **Our code**: the connection logs in as `amplify_admin` and **bypasses RLS** |

Decisions:

1. **All application data access goes through the direct connection, from the server.** Reads and writes alike. The browser never talks to the database. This gives us real transactions (needed to create an order and decrement stock atomically), full SQL and typed queries with Drizzle, and a single way of doing things.
2. **The Data API stays closed.** Amplify enables RLS on new tables and requires explicit `GRANT`s, so tables are born closed: without a grant, a request fails with `permission denied`; with a grant but no policy, reads return `[]` and writes fail with `409`. We grant nothing to `anon` for now. The Data API and its publishable key are public, so this is the safety net for that door. It does **not** protect us from bugs in our own server code.
3. It is not documented whether the Data API can be switched off, so we do not rely on that.

### Authorization lives in our code

Because the direct connection bypasses RLS, forgetting a check is silent: the page simply works for everyone. Rules to avoid that:

- Admin status is a row in a `public.admins(user_id)` table, **never a token claim** (users can edit their own profile, so claims cannot be trusted).
- One `requireAdmin()` function is the only way to obtain an admin session; it throws if there is none (deny by default).
- Data-access functions for admin operations **take the session as a parameter**, so they cannot be called without one.
- The check happens next to the data access, not only in a page or layout (Next.js layouts do not necessarily re-run on every navigation).
- Tests assert that every admin route rejects an anonymous visitor.

### Extensions worth enabling

Enabled with a migration (`create extension if not exists "<name>" with schema extensions;`):

- `pg_trgm` + `unaccent`: product search that tolerates typos and missing accents ("camiseta" matches "Camiseta").
- `citext`: case-insensitive emails.
- `vector` (pgvector): reserved for semantic search / RAG later.

### Local development

`aws amplifygen3 local run` starts a Postgres in Docker plus the app's dev server, with no AWS account needed. Migrations are created with `aws amplifygen3 local migration create --description "..."` and deployed with `aws amplifygen3 deploy --env preview`. Each environment (`production`, `preview`) has its own database; data is never copied between them.

### Known unknowns

To be verified with a small experiment before building on them:

- Connection pooling and the maximum number of connections for the direct connection (matters in a serverless runtime).
- Whether the Data API can be disabled.
- Latency of the first request after the database sleeps (documented only as "seconds").

## Decisions and trade-offs

| Decision                         | Alternative             | Why this one                                                                                                               |
| -------------------------------- | ----------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `uuid` primary keys              | Auto-increment integers | IDs in URLs cannot be guessed or counted; safe to generate anywhere. Cost: slightly larger indexes.                        |
| Integer colones                  | `numeric(12,2)`         | CRC has no everyday cents. If another currency is added, an explicit `currency` column and minor units will be introduced. |
| Variant holds stock and price    | Stock on the product    | Sizes and colors sell independently.                                                                                       |
| Snapshot in `order_item`         | Join to current catalog | Past orders must keep their original price and name.                                                                       |
| Order status as `text` + `CHECK` | Postgres `enum` type    | Adding a value to a `CHECK` is a simple migration; `enum` changes are more awkward.                                        |
| Direct connection + Drizzle      | Data API (PostgREST)    | Real transactions, full SQL and typed queries. Cost: RLS is bypassed, so authorization must be enforced in our code.       |
| Hand-written SQL migrations      | ORM-generated schema    | Required by Amplify (it tracks applied migrations). The ORM is only used for queries.                                      |

## Open questions

- Connection pooling and limits of the direct connection (see "Known unknowns").
- Which payment gateway is used, and what a "payment attempt" must store.
- Product bundles (combos) and discount codes: deferred to the checkout stage.
