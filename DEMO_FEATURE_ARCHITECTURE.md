# Demo Feature — Workflow Architecture

This describes how the optional local demo fits beside the production application workflow. The demo is a separate preview path; it does not replace production authentication or use production project data.

See [APPLICATION_DEMO_FLOW.svg](./APPLICATION_DEMO_FLOW.svg) for the visual flowchart. For the production-only structure, see [APPLICATION_STRUCTURE.md](./APPLICATION_STRUCTURE.md).

## Workflow

```mermaid
flowchart TD
    Browser["Browser"] --> App["index.html → src/main.js"]
    App --> Login["Shared sign-in page"]
    Login --> Check{"Demo flag enabled<br/>and demo credentials match?"}

    Check -->|yes| DemoAuth["Authenticate against local demo accounts"]
    DemoAuth --> Identity["Store role, email, display name<br/>in sessionStorage"]
    Identity --> DemoRoute["Navigate to /demo"]
    DemoRoute --> Guard{"Flag enabled and<br/>session valid?"}
    Guard -->|no| Login
    Guard -->|yes| Role{"Demo role"}
    Role -->|superadmin| Admin["Platform-management workspace"]
    Role -->|developer| ProjectUser["Project-user workspace"]

    Admin --> Actions["Demo actions"]
    ProjectUser --> Actions
    Actions --> Memory["Update in-memory sample data"]
    Memory --> Render["Re-render page and show feedback"]
    Render -.->|reload / reinitialize| Initial["Restore initial sample data"]
    Initial -.-> Admin
    Initial -.-> ProjectUser

    Check -->|no| SupabaseAuth["Existing Supabase account RPC<br/>with legacy login fallback"]
    SupabaseAuth --> ProductionRole{"Production role"}
    ProductionRole -->|superadmin| Access["/access"]
    ProductionRole -->|project_admin or sub_admin| Editor["Project editor route"]
    Access --> ProductionData["Existing Supabase-backed workflows"]
    Editor --> ProductionData
```

## Component architecture

| Layer | Demo responsibility | Boundary from production |
|---|---|---|
| Feature flag | `VITE_ENABLE_DEMO_LOGIN` controls demo login shortcuts and `/demo` access. | `.env.example` defaults it to `false`; enable only for a local/private preview. |
| Login | `src/ui/form.js` checks local demo credentials before starting production authentication. | When the flag is off or credentials do not match, the existing Supabase flow continues unchanged. |
| Demo auth | `src/config/demo-logins.js` validates the two sample accounts and stores identity only. | Password is not stored in the demo session. |
| Route guard | `/demo` is routed by `src/app-routes.js`; `src/ui/local-demo-workspace.js` requires the flag and a valid session. | Missing/invalid demo sessions return to `/`. |
| Role-specific UI | `src/ui/local-demo-workspace.js` renders separate Super Admin and Project User navigation, pages, and permissions. | Demo roles and project assignments are sample data, not Supabase roles or memberships. |
| Demo state | Projects, users, assignments, invites, audit events, permissions, and schedule are initialized in JavaScript memory. | Actions are temporary; refreshing/reinitializing restores the initial sample data. |

## Demo account experiences

- **Super Admin:** platform overview, environments, projects, user management, assignments, role permissions, audit activity, and settings.
- **Project User:** a workspace limited to five sample projects, environment views, working schedule, and personal activity.
- Demo invite, project, assignment, and permission actions update only the current page's in-memory state and show UI feedback. They do not send invitations or write to a database.

## Data and security boundary

```text
Demo login → local credential check → sessionStorage identity → /demo
                                               ↓
                              in-memory sample state → demo UI

Demo branch ── no Supabase, Storage, Realtime, or production project writes

Production login → Supabase RPC / legacy auth → production role route
                                               ↓
                                  existing project services
```

The demo is a UI/role workflow preview, not production authentication, a security boundary, or a persistent data store.
