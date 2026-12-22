# WasteGuide database schema

WasteGuide stores application data in SQLite at `app/data/recycle_smart.db`.
The diagram shows the main tables and their key fields.

```mermaid
erDiagram
  BINS {
    INTEGER id PK
    TEXT name
    REAL lat
    REAL lng
    TEXT types
    TEXT source
    TEXT osm_id
    INTEGER active
  }

  WASTE_TYPES {
    TEXT key PK
    TEXT name
    TEXT bin_type
    TEXT icon
    INTEGER active
  }

  WASTE_TYPE_SUGGESTIONS {
    INTEGER id PK
    TEXT name
    TEXT bin_type
    TEXT note
    TEXT status
    TEXT created
    TEXT reviewed
  }

  REPORTS {
    INTEGER id PK
    INTEGER bin_id
    TEXT type
    TEXT status
    TEXT ts
    REAL lat
    REAL lng
    TEXT district
  }

  SCANS {
    INTEGER id PK
    TEXT ts
    TEXT item
    TEXT bin
    REAL confidence
    TEXT source
    REAL lat
    REAL lng
    INTEGER visit_id
    TEXT claimed_by
  }

  EXAMPLES {
    INTEGER id PK
    TEXT item
    TEXT embedding
    INTEGER scan_id
    TEXT ts
  }

  BIN_CHECKS {
    INTEGER id PK
    TEXT ts
    TEXT item
    TEXT expected_bin
    TEXT seen_bin
    INTEGER correct
    REAL confidence
    TEXT wallet
  }

  WALLETS {
    TEXT id PK
    INTEGER points
    TEXT created
  }

  REDEMPTIONS {
    INTEGER id PK
    TEXT wallet_id
    TEXT shop_id
    INTEGER cost
    TEXT code
    TEXT ts
  }

  VISITS {
    INTEGER id PK
    TEXT token
    TEXT location
    TEXT started
    TEXT last
    INTEGER items
    INTEGER points
    TEXT claimed_by
  }

  STAFF {
    TEXT username PK
    TEXT pw_hash
    TEXT created
  }

  SESSIONS {
    TEXT token_hash PK
    TEXT username
    TEXT created
    TEXT expires
  }

  SETTINGS {
    TEXT key PK
    TEXT value
  }

  BINS o|--o{ REPORTS : "bin_id, optional"
  VISITS o|--o{ SCANS : "visit_id, optional"
  SCANS o|--o{ EXAMPLES : "scan_id, optional"
  WALLETS o|--o{ SCANS : "claimed_by, optional"
  WALLETS o|--o{ VISITS : "claimed_by, optional"
  WALLETS o|--o{ BIN_CHECKS : "wallet, optional"
  WALLETS ||--o{ REDEMPTIONS : "wallet_id"
  STAFF ||--o{ SESSIONS : "username"
```

The lines show logical references used by the application; the current SQLite
schema does not declare foreign-key constraints. For example, `reports.bin_id`
can be empty when someone reports a place without an existing bin.

Waste types are stored in `waste_types`; each one maps to one of the four fixed
bin types. A bin location stores the bin types it accepts in `bins.types`, so
the mapping is checked by matching the `waste_types.bin_type` key against the
values in `bins.types`, rather than a declared SQLite foreign key.
`expected_bin`, `seen_bin`, `types`, and `shop_id` still use configured keys.
Visitor suggestions are separate from active waste types until staff approve
them by creating a type. Report photos are stored as files; the database stores
their file names. Sorting photos are kept on the visitor's device and are not
stored.

Tables are created and migrated by `app/backend/core/db.py`; each domain's
schema is defined in its `app/backend/<domain>/__init__.py`.
