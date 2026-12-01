# NavMe Spatial Studio — Supabase Schema

## 1. Overview

NavMe Spatial Studio uses Supabase/Postgres for project credentials, spatial content, feature configuration, authentication, membership, audit logging, and analytics.

The application is a Vite SPA that communicates with Supabase through:

- Supabase REST/PostgREST requests.
- Supabase Realtime subscriptions.
- Supabase Storage for media.
- PostgreSQL SECURITY DEFINER RPC functions.
- Supabase Edge Functions for selected integrations.

The current project is identified throughout the database by `poi_type`. `navme_logins.poi_type` is the primary project key used by most spatial and configuration tables.

See [DATABASE_FLOW.md](./DATABASE_FLOW.md) for the sign-in, project access, and project-data flow diagrams.

### Important schema notes

- Several core tables are confirmed from migrations.
- Several legacy tables are referenced by the application but do not have `CREATE TABLE` statements in this repository.
- The schema currently mixes legacy project credentials with dashboard identity and RBAC tables.
- Passwords are stored as plaintext in the current authentication tables.
- Some tables are secured with Row-Level Security, but many remain accessible through the Supabase anon/authenticated roles.

### New-project bootstrap (partial)

[`supabase/new_project_confirmed_tables.sql`](./supabase/new_project_confirmed_tables.sql) creates only the seven standalone tables whose definitions are present in repository migrations: `navme_accounts`, `navme_project_members`, `navme_categories`, `navme_floors`, `navme_guided_tours`, `navme_project_api_credentials`, and `navme_user_logs`.

The script is intentionally not a complete application schema. It omits tables whose dependencies are missing from the repository, including `navme_pois`, `navme_poi_categories`, `navme_guided_tour_stops`, legacy project tables, and Treasure tables. It also creates no seed rows or RPC functions. RLS is enabled and direct `anon`/`authenticated` access is revoked on the included tables; add reviewed policies and required RPCs before connecting the application.

## 2. Entity relationship overview

```mermaid
erDiagram
    NAVME_ACCOUNTS ||--o{ NAVME_PROJECT_MEMBERS : has
    NAVME_ACCOUNTS ||--o{ NAVME_PROJECT_API_CREDENTIALS : creates
    NAVME_ACCOUNTS o|--o{ NAVME_POIS : owns-or-is-assigned
    NAVME_ACCOUNTS o|--o{ NAVME_MEDIA : owns-or-is-assigned
    NAVME_ACCOUNTS o|--o{ NAVME_FACILITIES : owns-or-is-assigned
    NAVME_ACCOUNTS o|--o{ NAVME_CATEGORIES : owns-or-is-assigned
    NAVME_ACCOUNTS o|--o{ NAVME_BLOCKS : owns-or-is-assigned

    NAVME_PROJECT_MEMBERS }o--|| NAVME_LOGINS : poi_type
    NAVME_LOGINS ||--o| NAVME_PROJECT_FEATURES : features
    NAVME_LOGINS ||--o{ NAVME_TENANT_LANGUAGES : languages
    NAVME_LOGINS ||--o{ NAVME_POIS : contains
    NAVME_LOGINS ||--o{ NAVME_MEDIA : contains
    NAVME_LOGINS ||--o{ NAVME_FACILITIES : contains
    NAVME_LOGINS ||--o{ NAVME_FLOORS : contains
    NAVME_LOGINS ||--o{ NAVME_BLOCKS : contains
    NAVME_LOGINS ||--o{ NAVME_GUIDED_TOURS : contains
    NAVME_LOGINS ||--o{ NAVME_STAIR_CHAINS : contains
    NAVME_LOGINS ||--o{ NAVME_PROJECT_API_CREDENTIALS : has
    NAVME_LOGINS ||--o{ TREASURE_LEVELS : contains

    NAVME_POIS }o--o| NAVME_FLOORS : belongs_to
    NAVME_POIS }o--o| NAVME_CATEGORIES : primary_category
    NAVME_POIS ||--o{ NAVME_POI_CATEGORIES : maps
    NAVME_CATEGORIES ||--o{ NAVME_POI_CATEGORIES : maps
    NAVME_GUIDED_TOURS ||--o{ NAVME_GUIDED_TOUR_STOPS : contains
    NAVME_POIS ||--o{ NAVME_GUIDED_TOUR_STOPS : includes
    TREASURE_LEVELS ||--o{ TREASURE_ITEMS : contains
```

## 3. Authentication and RBAC tables

### `public.navme_accounts`

Stores dashboard identities.

| Column | Type | Notes |
|---|---|---|
| `id` | uuid | Primary key |
| `email` | text | Unique account email |
| `password` | text | Current plaintext-compatible implementation |
| `display_name` | text | Optional display name |
| `is_superadmin` | boolean | Super Admin flag |
| `is_active` | boolean | Deactivation status |
| `created_at` | timestamptz | Creation time |
| `updated_at` | timestamptz | Update time |

Constraints:

- Email has a case-insensitive unique index.
- `is_active = false` prevents authentication through the account RPC.

### `public.navme_project_members`

Stores account-to-project memberships.

| Column | Type | Notes |
|---|---|---|
| `id` | uuid | Primary key |
| `account_id` | uuid | References `navme_accounts(id)` |
| `poi_type` | text | Project identifier |
| `role` | text | `project_admin` or `sub_admin` |
| `created_by` | uuid | Account that created the membership |
| `is_active` | boolean | Membership status |
| `created_at` | timestamptz | Creation time |

Constraints:

- One active membership per account.
- One active Project Admin per project.
- Multiple Sub-Admins can belong to one project.
- The current model does not support multiple active projects for one account.

## 4. Projects and environments

### `public.navme_logins`

The legacy project record and the source of project map credentials.

| Column | Type | Notes |
|---|---|---|
| `id` | identifier | Project login record |
| `email` | text | Legacy project login email |
| `password` | text | Legacy project login password |
| `poi_type` | text | Project identifier |
| `map_code` | text | Map identifier |
| `client_id` | text | MultiSet client ID |
| `client_secret` | text | MultiSet client secret |
| `environment` | text | `poc`, `testing`, or `production` |
| `created_at` | timestamptz | Creation time |

Environment rules:

- `poc`: Proof of Concept.
- `testing`: Development and testing. The UI currently labels this as “Development”.
- `production`: Live project.
- Existing unclassified projects default to `production`.
- New projects default to `poc`.

`poi_type` is the project key used in almost every project-scoped table.

## 5. Project features

### `public.navme_project_features`

Stores project-level feature settings.

Key fields include:

- `poi_type`
- `people_search`
- `save_location`
- `block_enabled`
- `mini3d_gta_embed`
- `custom_media`
- `languages`
- `assistant`
- `snapshot`
- `whatsapp`
- `feedback`
- `fps_display`
- `localization_display`
- `navme_robo_companion`
- `companion_model`
- `facilities`
- `treasure`
- `guided_tours`
- `matterport_navigation`
- `walkthrough_mode`
- `project_url`
- `whitelabeled_url`

This table is usually one row per `poi_type`.

## 6. Spatial content tables

### `public.navme_pois`

Stores POI positions and content.

Important fields include:

- `id`
- `organization_id`
- `poi_type`
- `poi_name`
- `pos_x`, `pos_y`, `pos_z`
- `expected_pos_x`, `expected_pos_y`, `expected_pos_z`
- `expected_normal_x`, `expected_normal_y`, `expected_normal_z`
- `category_type`
- `floor_id`
- `matterport_tag_id`
- `approval_status`
- `is_active`
- `show_in_ar`
- Description fields for supported languages
- `created_by`
- `assigned_to`

### `public.navme_categories`

Stores project POI categories.

| Column | Type | Notes |
|---|---|---|
| `id` | uuid | Primary key |
| `organization_id` | uuid | Organization ID |
| `poi_type` | text | Project ID |
| `name` | text | Category name |
| `icon_key` | text | Icon key |
| `sort_order` | integer | Display order |
| `created_at` | timestamptz | Creation time |
| `updated_at` | timestamptz | Update time |

### `public.navme_poi_categories`

Creates a many-to-many relationship between POIs and categories.

| Column | Type | Notes |
|---|---|---|
| `poi_id` | uuid | References `navme_pois(id)` |
| `category_id` | uuid | References `navme_categories(id)` |
| `sort_order` | integer | Category display order |
| `created_at` | timestamptz | Creation time |

`navme_pois.category_type` remains the primary category for AR clients.

### `public.navme_floors`

Stores project floors.

| Column | Type | Notes |
|---|---|---|
| `id` | uuid | Primary key |
| `organization_id` | uuid | Organization ID |
| `poi_type` | text | Project ID |
| `name` | text | Floor name |
| `slice_y` | double precision | Floor Y-height |
| `sort_order` | integer | Display order |
| `created_at` | timestamptz | Creation time |
| `updated_at` | timestamptz | Update time |

`navme_pois.floor_id` references `navme_floors(id)` with `ON DELETE SET NULL`.

### `public.navme_media`

Stores uploaded and linked project media.

Important fields include:

- `id`
- `organization_id`
- `poi_type`
- `label`
- `file_name`
- `media_url`
- `media_url_ios`
- `media_type`
- `mime_type`
- `is_active`
- `pos_x`, `pos_y`, `pos_z`
- `rot_x`, `rot_y`, `rot_z`
- `scale`
- `created_by`
- `assigned_to`

Supported media may include Matterport, Gaussian splats, models, images, videos, and navigation meshes.

### `public.navme_facilities`

Stores facilities and amenities.

Important fields include:

- `id`
- `organization_id`
- `poi_type`
- `facility_name`
- `pos_x`, `pos_y`, `pos_z`
- `is_active`
- `created_by`
- `assigned_to`

### `public.navme_blocks`

Stores navigation block zones.

Important fields include:

- `id`
- `organization_id`
- `poi_type`
- `zone_id`
- `zone_name`
- `label`
- `zone_type`
- `pos_x`, `pos_y`, `pos_z`
- `width`
- `depth`
- `is_blocked`
- `is_active`
- `floor_name`
- `notes`
- `created_by`
- `assigned_to`

### `public.navme_stair_chains`

Stores staircase and stair-chain declarations.

It is project-scoped through `poi_type`.

## 7. Localization

### `public.navme_tenant_languages`

Stores enabled languages for each project.

| Column | Type | Notes |
|---|---|---|
| `poi_type` | text | Project ID |
| `lang_code` | text | Language code |
| `native_label` | text | Native language label |
| `is_enabled` | boolean | Availability flag |
| `sort_order` | integer | Display order |

Supported examples include English, Spanish, French, Arabic, Chinese, Japanese, Hindi, Kannada, Portuguese, Tamil, Telugu, Malayalam, and Bengali.

## 8. Guided tours

### `public.navme_guided_tours`

| Column | Type | Notes |
|---|---|---|
| `id` | uuid | Primary key |
| `organization_id` | uuid | Organization ID |
| `poi_type` | text | Project ID |
| `name` | text | Tour name |
| `pace` | text | `relaxed`, `standard`, or `express` |
| `is_active` | boolean | Availability |
| `sort_order` | integer | Display order |
| `approx_distance_m` | double precision | Approximate distance |
| `expected_duration_min` | integer | Estimated duration |
| `created_at` | timestamptz | Creation time |
| `updated_at` | timestamptz | Update time |

### `public.navme_guided_tour_stops`

| Column | Type | Notes |
|---|---|---|
| `tour_id` | uuid | References `navme_guided_tours(id)` |
| `poi_id` | uuid | References `navme_pois(id)` |
| `sort_order` | integer | Stop order |
| `created_at` | timestamptz | Creation time |

Deleting a tour or POI removes its associated stop records.

## 9. Treasure hunt tables

The application uses the following project-scoped treasure tables:

- `public.treasure_levels`
- `public.treasure_items`
- `public.treasure_tasks`
- `public.treasure_task_tokens`
- `public.treasure_cheats`
- `public.treasure_players`
- `public.treasure_player_progress`
- `public.treasure_collections`
- `public.treasure_project_features`

Relationships and filters use `poi_type` to separate projects.

The exact legacy `CREATE TABLE` statements are not stored in the repository migration directory.

## 10. API credentials

### `public.navme_project_api_credentials`

Stores named credentials for external project integrations.

| Column | Type | Notes |
|---|---|---|
| `id` | uuid | Primary key |
| `poi_type` | text | Project ID |
| `name` | text | Credential name |
| `public_id` | text | Public credential ID |
| `api_key` | text | Secret API key |
| `key_prefix` | text | Non-secret key prefix |
| `created_by` | uuid | Creator account |
| `is_active` | boolean | Credential status |
| `created_at` | timestamptz | Creation time |
| `scope_query` | boolean | Read scope |
| `scope_write` | boolean | Write scope |
| `scope_delete` | boolean | Delete scope |

Direct access is revoked for anon and authenticated users. The migration exposes management through SECURITY DEFINER RPC functions.

## 11. Audit and analytics

### `public.navme_user_logs`

Stores dashboard mutations and access-control activity.

| Column | Type | Notes |
|---|---|---|
| `id` | uuid | Primary key |
| `created_at` | timestamptz | Event time |
| `poi_type` | text | Optional project ID |
| `actor_email` | text | Actor email |
| `actor_role` | text | Actor role |
| `actor_account_id` | uuid | Actor account ID |
| `action` | text | Action performed |
| `entity_type` | text | Entity category |
| `entity_id` | text | Entity identifier |
| `entity_label` | text | Display label |
| `created_email` | text | Target account email |
| `summary` | text | Human-readable summary |
| `details` | jsonb | Structured details |

The WebXR analytics system also references:

- `navme_ar_sessions`
- `navme_ar_events`
- `navme_ar_log`

## 12. Ownership model

The following tables include ownership fields:

- `navme_pois`
- `navme_media`
- `navme_facilities`
- `navme_categories`
- `navme_blocks`

```sql
created_by uuid references public.navme_accounts(id) on delete set null;
assigned_to uuid references public.navme_accounts(id) on delete set null;
```

Intended Sub-Admin predicate:

```text
poi_type = assigned project
AND (
  created_by = current account
  OR assigned_to = current account
)
```

Intended Project Admin predicate:

```text
poi_type = assigned project
```

Intended Super Admin predicate:

```text
all projects
```

Legacy rows with `created_by IS NULL` are project-owned and are not intended to be visible to Sub-Admins until assigned.

## 13. Additional referenced tables

The application also references these tables:

- `navme_users`
- `navme_navnode`
- `navme_floor_edits`
- `navme_ar_sessions`
- `navme_ar_events`
- `navme_project_api_credentials`

Their complete SQL definitions are not included in the repository migrations.

## 14. Authentication RPC functions

The main authentication and membership RPC functions include:

- `verify_navme_account`
- `authenticate_navme_account`
- `verify_navme_superadmin`
- `admin_assign_project_admin`
- `admin_list_project_members`
- `project_admin_upsert_sub_admin`
- `project_admin_delete_sub_admin`
- `project_admin_assign_entity`
- `authenticate_login_navme`

These functions use credential parameters and SECURITY DEFINER execution.

## 15. Foreign-key summary

| Child table | Child field | Parent table | Delete behavior |
|---|---|---|---|
| `navme_project_members` | `account_id` | `navme_accounts.id` | Cascade |
| `navme_project_members` | `created_by` | `navme_accounts.id` | Set null |
| `navme_pois` | `category_type` | `navme_categories.id` | Set null |
| `navme_pois` | `floor_id` | `navme_floors.id` | Set null |
| `navme_poi_categories` | `poi_id` | `navme_pois.id` | Cascade |
| `navme_poi_categories` | `category_id` | `navme_categories.id` | Cascade |
| `navme_guided_tour_stops` | `tour_id` | `navme_guided_tours.id` | Cascade |
| `navme_guided_tour_stops` | `poi_id` | `navme_pois.id` | Cascade |
| Ownership fields | `created_by` / `assigned_to` | `navme_accounts.id` | Set null |
| `navme_project_api_credentials` | `created_by` | `navme_accounts.id` | Set null |

## 16. Security observations

The current implementation has these security limitations:

- Accounts, projects, and environments are not modeled in one normalized many-to-many assignment table.
- A user cannot currently receive different roles across multiple projects and environments.
- Password fields remain plaintext-compatible.
- The Super Admin fallback is also defined in frontend code.
- Some project content remains accessible through PostgREST with anon/authenticated roles.
- Ownership filtering is partly enforced by frontend query parameters.
- Direct URL, project-ID, and REST-request protection is incomplete.
- RLS is enabled on only selected security-sensitive tables.
- The legacy `navme_logins` authentication flow can coexist with the newer account RPC.

The recommended target architecture is a normalized RBAC schema backed by transactions, SECURITY DEFINER RPCs, Row-Level Security, explicit environment assignments, project assignments, permission overrides, and immutable audit logs.
