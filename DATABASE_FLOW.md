# NavMe Spatial Studio — Database Flow

This diagram summarizes the documented sign-in, project access, and project-data paths. It is based on the repository schema notes; it does not imply that every legacy table has a migration-defined schema.

For the application modules, routes, and non-demo runtime flow, see [APPLICATION_STRUCTURE.md](./APPLICATION_STRUCTURE.md).

## Sign-in and access flow

```mermaid
flowchart LR
    Browser["NavMe web app"] -->|email + password| Auth{"Authentication RPC"}
    Auth -->|RBAC account flow| Accounts["navme_accounts"]
    Auth -.->|legacy fallback| LegacyLogin["navme_logins"]
    Accounts --> Role{"is_superadmin?"}
    Role -->|yes| SuperAdmin["Super Admin<br/>cross-project access"]
    Role -->|no| Membership["navme_project_members"]
    Membership -->|account_id| Accounts
    Membership -->|poi_type| Project["navme_logins<br/>project + environment"]
    SuperAdmin --> Project
    Project --> Scope["Project scope key: poi_type"]
    Scope --> Features["navme_project_features"]
    Scope --> Languages["navme_tenant_languages"]
    Scope --> Content["Project content"]
    Scope --> Credentials["navme_project_api_credentials"]
    Scope --> Logs["navme_user_logs"]
    Accounts -.->|created_by / assigned_to| Content
    Accounts -->|actor_account_id| Logs
```

## Project content relationships

```mermaid
flowchart TB
    Project["navme_logins<br/>poi_type"] --> POI["navme_pois"]
    Project --> Media["navme_media"]
    Project --> Facilities["navme_facilities"]
    Project --> Floors["navme_floors"]
    Project --> Categories["navme_categories"]
    Project --> Blocks["navme_blocks"]
    Project --> Tours["navme_guided_tours"]
    Project --> Treasure["Treasure tables"]

    Floors -->|floor_id| POI
    POI -->|poi_id| PoiCategory["navme_poi_categories"]
    Categories -->|category_id| PoiCategory
    Tours -->|tour_id| TourStops["navme_guided_tour_stops"]
    POI -->|poi_id| TourStops
    Treasure --> Levels["treasure_levels"]
    Levels --> Items["treasure_items"]

    Accounts["navme_accounts"] -.->|created_by / assigned_to| POI
    Accounts -.->|created_by / assigned_to| Media
    Accounts -.->|created_by / assigned_to| Facilities
    Accounts -.->|created_by / assigned_to| Categories
    Accounts -.->|created_by / assigned_to| Blocks
```

## Notes

- `poi_type` is the project key used to scope most project data.
- The current membership model associates accounts to projects through `navme_project_members`; the documented schema notes that one account cannot currently have multiple active project memberships.
- Dashed edges show ownership fields or the legacy authentication path, rather than asserting a fully enforced foreign-key relationship.
- The treasure table definitions and several other legacy table definitions are not present in the repository migrations.
- This is a schema/data-flow reference, not a complete security diagram. Row-Level Security and RPC enforcement vary by table.

See [SUPABASE_SCHEMA.md](./SUPABASE_SCHEMA.md) for table notes, fields, constraints, and security observations.
