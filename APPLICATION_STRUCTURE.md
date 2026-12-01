# NavMe Spatial Studio — Application Structure and Flow

This document describes the application's non-demo runtime: its main modules, routes, authentication, and project loading flow. It follows the current implementation in `src/`; it is not a proposed redesign.

The local-only `/demo` preview and its in-memory data are excluded.

## Application structure

```text
index.html
└── src/main.js                         SPA bootstrap and editor orchestration
    ├── src/app-routes.js               Path-based route selection
    ├── src/ui/                         Login, dashboards, editor panels, route pages
    ├── src/config/                     Auth/project sessions, roles, feature and UI config
    ├── src/services/                   Supabase, storage, realtime, translation, integrations
    ├── src/ar/                         Three.js scene, project data, navigation and map adapters
    ├── src/utils/                      Parsing, media, device and display helpers
    └── src/styles/                     Shared and page-specific styles

supabase/
├── migrations/                         PostgreSQL schema, RPC, RLS and feature changes
└── functions/                          Edge functions for partner/API integrations

server/                                 Server-side helpers and integration proxies
mini3d-2d/                              Companion 2D map application
Tacoma_4926_3D_wayfinder/                Companion 3D wayfinding viewer
```

### Main code areas

| Area | Responsibility |
|---|---|
| `src/main.js` | Chooses the route, builds the editor dashboard, restores sessions, coordinates login and project startup. |
| `src/ui/` | Login form, access-control dashboard, media manager, analytics, wayfinding, credentials, and editor panels. |
| `src/config/` | Authentication and project session state, project scope, role checks, feature settings, language and theme. |
| `src/services/` | Supabase REST/RPC operations, media storage/realtime, MultiSet authentication and integration helpers. |
| `src/ar/` | 3D scene, POIs, facilities, media, floors, categories, guided tours, blocks, navigation and map providers. |
| `supabase/migrations/` | Database changes, including authentication/RBAC RPCs and project feature migrations. |
| `supabase/functions/` | Edge-function endpoints for selected integrations. |

## Non-demo routes

Routes are selected in `src/app-routes.js` and dispatched from `src/main.js`.

| Route | Purpose |
|---|---|
| `/` | Project editor entry; shows sign-in when no project session is available. |
| `/project/:projectName` | Project-scoped editor route. |
| `/access` | Super Admin project and access-control dashboard. |
| `/media` | Standalone media administration page. |
| `/analytics` | User analytics page. |
| `/wayfinding` | Viewer for planning and previewing routes within a project. |
| `/c/:publicId` | Shared project API credential information page. |

Unknown paths fall back to the editor route.

## Sign-in and project startup

```mermaid
flowchart TD
    Browser["Browser"] --> Shell["index.html"]
    Shell --> Bootstrap["src/main.js"]
    Bootstrap --> Router{"getAppRoute()"}

    Router -->|editor route| Editor["bootEditor()"]
    Router -->|/access| Access["Access-control page"]
    Router -->|/media| Media["Media manager"]
    Router -->|/analytics| Analytics["User analytics"]
    Router -->|/wayfinding| Wayfinding["Wayfinding viewer"]
    Router -->|/c/:publicId| Credential["Credential share page"]

    Editor --> Session{"Usable saved project session?"}
    Session -->|yes| ProjectSession["Set or restore project context"]
    Session -->|no| Login["Sign-in form"]
    Login --> Auth["authenticate_navme_account RPC"]
    Auth -->|supported account| Role{"Resolved role"}
    Auth -.->|legacy compatibility fallback| Legacy["authenticate_login_navme"]

    Role -->|superadmin| Access
    Role -->|project_admin or sub_admin| ProjectSession
    Legacy --> ProjectSession

    ProjectSession --> Environment["Load project environment"]
    Environment --> Confirm{"Production access confirmed?"}
    Confirm -->|no| Login
    Confirm -->|yes| MultiSet["Authenticate with MultiSet"]
    MultiSet --> EditorLoad["Initialize 3D editor and map"]
    EditorLoad --> ProjectData["Load project-scoped data and features"]
    ProjectData --> LiveUpdates["Start media realtime updates"]
```

### Editor data loaded for a project

After project authentication, `src/main.js` initializes the 3D scene and hydrates project data. Most project records are scoped by `poi_type`.

```mermaid
flowchart LR
    Main["src/main.js"] --> Scope["Project session: poi_type, map_code, role"]
    Scope --> Loader["Project data loaders in src/ar/"]

    Loader --> POI["POIs"]
    Loader --> Categories["Categories"]
    Loader --> Floors["Floors"]
    Loader --> Facilities["Facilities"]
    Loader --> Media["Media"]
    Loader --> Blocks["Blocks"]
    Loader --> Tours["Guided tours"]
    Loader --> Treasure["Treasure content"]
    Scope --> Features["Project feature flags"]

    POI --> Scene["Three.js editor scene"]
    Categories --> Scene
    Floors --> Scene
    Facilities --> Scene
    Media --> Scene
    Blocks --> Scene
    Tours --> Scene
    Treasure --> Scene
    Features --> Dashboard["Dashboard panels and map layers"]

    Services["src/services/supabase.js"] -->|REST and RPC| Supabase["Supabase / PostgreSQL"]
    Loader --> Services
    Features --> Services
    Media --> Realtime["Supabase Realtime"]
    Realtime -->|media changes| Media
    Media --> Storage["Supabase Storage"]
```

The actual map provider depends on the project's configured media and map settings. The editor supports geometric map meshes, Matterport, and Gaussian-splat content; these are loaded through modules in `src/ar/` and `src/services/`.

## External systems

- **Supabase/PostgreSQL:** authentication RPCs, project configuration and content, REST access, Realtime, and Storage.
- **MultiSet:** project map authentication and map/mesh assets.
- **Matterport:** project showcase and model data when configured for a project.
- **Translation and integrations:** client services plus configured proxy paths and Supabase Edge Functions for selected Matterport, MultiSet, and partner API operations.
- **Companion viewers:** the 2D map app and 3D wayfinding viewer are separate Vite applications in the repository and have their own package manifests.

For table relationships and database-level flows, see [DATABASE_FLOW.md](./DATABASE_FLOW.md) and [SUPABASE_SCHEMA.md](./SUPABASE_SCHEMA.md).

For the optional local demo branch and its isolation from production, see [DEMO_FEATURE_ARCHITECTURE.md](./DEMO_FEATURE_ARCHITECTURE.md) and [APPLICATION_DEMO_FLOW.svg](./APPLICATION_DEMO_FLOW.svg).
