# PhotoBox database model

This is the PostgreSQL design for the first Neon deployment. Production and Sandbox deployments use separate databases or branches. Local preview uses its own SQLite database.

```mermaid
erDiagram
    SHOP {
        text key PK
        text value
    }
    CASHIER_SESSIONS {
        text digest PK
        bigint expires_at
    }
    CASHIER_LOGIN_ATTEMPTS {
        bigint window_id PK
        integer attempts
    }
    PROMO_CODES {
        text code PK
        smallint active_slot UK
        bigint created_at
        bigint revoked_at
    }
    ORDERS {
        text id PK
        text reference UK
        text promo_code FK
        integer base_amount
        integer discount
        integer total
        text mode
        text status
        smallint is_trial
        bigint created_at
        bigint paid_at
        bigint completed_at
        bigint provider_checked_at
        text qr_url
        bigint qr_expires_at
    }
    PHOTO_EMAIL_DELIVERIES {
        text order_id PK, FK
        text recipient_digest
        text status
        integer attempts
        bigint updated_at
    }
    PHOTO_ALBUMS {
        text album_key PK
        text order_id FK
        integer slot "nullable, legacy only"
        text status
        integer attempts
        bigint updated_at
    }
    ORDERS ||--o| PHOTO_EMAIL_DELIVERIES : "historical email metadata"
    ORDERS ||--o{ PHOTO_ALBUMS : "photo downloads"
    PROMO_CODES o|--o{ ORDERS : "reusable voucher"
```

| Relationship or rule | Database guarantee |
| --- | --- |
| Order to reusable promo | `orders.promo_code` references `promo_codes.code`. An order can reference one discount code. Deactivation retains the promo row and all order history. |
| Five active promos | An active promo occupies one unique slot numbered 1 through 5. A revoked promo frees its slot and retains its own code as its permanent PK. |
| Checkout amounts | Whole rupiah integers. A discount is either zero or Rp5,000 and `total = base_amount - discount`. An order stores the values quoted at creation. |
| QRIS expiry | The order stores the provider expiry as a Unix epoch in milliseconds. Only a provider status update makes a payment terminal. |
| Midtrans identity | The merchant reference is unique. Only a matching Midtrans settlement can move a new order to paid. Historical trial rows retain their original status for reporting. |
| Admin access | Credentials are backend environment values. PostgreSQL stores session digests, expiry, and the login attempt counter. These records have no user FK because no user credential table exists. |
| Historical email metadata | One record per paid order uses the order ID as PK and FK. The recipient digest and send state prevent duplicate messages. This table is retained for migrations from earlier builds. |
| Cloudinary photo albums | An order can publish multiple revisions in parallel. Production requires a paid order within its 24-hour download window. Sandbox temporarily allows an existing session to download with any payment status. Each file fingerprint claims its own upload record and an identical JPG reuses its existing link. Each JPG is stored as an authenticated Cloudinary asset. The nullable slot column preserves old download records during rollout. |

The [initial migration](../apps/api/postgres/0001_initial.sql), [voucher cleanup migration](../apps/api/postgres/0002_remove_legacy_vouchers.sql), [historical email delivery migration](../apps/api/postgres/0003_photo_email_deliveries.sql), [Cloudinary album migration](../apps/api/postgres/0004_photo_albums.sql), [QRIS expiry migration](../apps/api/postgres/0005_qris_expiry.sql), and [parallel photo downloads migration](../apps/api/postgres/0006_parallel_photo_downloads.sql) build this schema in order. Run all migrations on a fresh Neon branch. An existing branch needs only its outstanding migrations.
