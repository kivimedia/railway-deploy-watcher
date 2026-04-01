# Railway Deploy Status Widget for Next.js

Live Railway deployment status in your sidebar or header.

## Prerequisites

- Next.js 14+ with App Router
- Tailwind CSS
- A Railway API token
- The Railway project, environment, and service IDs you want to monitor

## Quick Install

Run this from the root of your Next.js project:

```bash
bash <(curl -s https://raw.githubusercontent.com/kivimedia/railway-deploy-watcher/main/widget/install.sh)
```

## Manual Install

### Step 1: Copy the components

```text
widget/components/RailwayDeployStatus.tsx          -> src/components/RailwayDeployStatus.tsx
widget/components/RailwayDeployStatusProvider.tsx  -> src/components/RailwayDeployStatusProvider.tsx
```

If your project does not use `src/`, copy them into `components/` instead.

### Step 2: Copy the API routes

```text
widget/api/deployments/route.ts         -> src/app/api/deployments/route.ts
widget/api/deployments/status/route.ts  -> src/app/api/deployments/status/route.ts
```

### Step 3: Wrap your layout

```tsx
import { RailwayDeployStatusProvider } from '@/components/RailwayDeployStatusProvider';

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <RailwayDeployStatusProvider>
          {children}
        </RailwayDeployStatusProvider>
      </body>
    </html>
  );
}
```

### Step 4: Add the widget

```tsx
import RailwayDeployStatus from '@/components/RailwayDeployStatus';

<RailwayDeployStatus appName="My App" />
```

Sidebar usage:

```tsx
<RailwayDeployStatus appName="My App" variant="sidebar" />
```

Collapsed sidebar usage:

```tsx
<RailwayDeployStatus appName="My App" variant="sidebar" collapsed />
```

### Step 5: Set environment variables

Add these to your `.env.local` and to your runtime environment:

```text
RAILWAY_TOKEN=your_railway_api_token
RAILWAY_PROJECT_ID=your_project_id
RAILWAY_ENVIRONMENT_ID=your_environment_id
RAILWAY_SERVICE_ID=your_service_id
RAILWAY_SERVICE_NAME=optional_friendly_service_name
```

Optional:

```text
RAILWAY_API_URL=https://backboard.railway.app/graphql/v2
```

### Step 6: Optional deployments page

Copy:

```text
widget/app/deployments/page.tsx -> src/app/deployments/page.tsx
```

This gives you a `/deployments` page with:

- recent deployments for one Railway service
- build log expansion
- status filtering
- 15-second auto-refresh

## Props

### RailwayDeployStatus

| Prop | Type | Default | Description |
|------|------|---------|-------------|
| `appName` | `string` | `"App"` | Label shown in the status line |
| `variant` | `"default" \| "sidebar"` | `"default"` | Header/toolbar vs dark sidebar layout |
| `collapsed` | `boolean` | `false` | Dot-only mode for narrow sidebars |
| `deploymentsPath` | `string` | `"/deployments"` | Link target for error states |

### RailwayDeployStatusProvider

| Prop | Type | Default | Description |
|------|------|---------|-------------|
| `disabled` | `boolean` | `false` | Disable polling entirely |
| `pollMs` | `number` | `30000` | Polling interval in milliseconds |

## Notes

- The widget polls `/api/deployments/status`.
- The dashboard page uses `/api/deployments`.
- The API routes are unauthenticated by default; add your own auth if needed.
