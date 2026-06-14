# SAP FSM Audit Log Viewer

A React-based web application for browsing, searching, and visualizing audit logs from **SAP Field Service Management (FSM)**. Includes a built-in Node.js proxy server that forwards requests to SAP FSM cloud APIs without exposing credentials on the client.

---

## Features

### Authentication & Environment Management

* **OAuth2 Login** — Authenticate with SAP FSM using username, password, and an Authorization header; tokens are stored in an encrypted cookie (never in `localStorage`).
* **Multi-Environment Support** — Login and switch between **Production** and **Development** environments.
* **Secure Session Handling** — Access tokens stored in encrypted cookies and automatically reused across the application.

### Audit Log Exploration

* **Audit Log Browser** — Paginated table of audit log entries with configurable page size (25 / 50 / 100 rows).
* **Date Range Filtering** — Filter logs by date range with ISO 8601 timestamps sent to the API.
* **Column Filters** — Inline API-level filters for `objectName`, `userId`, `operation`, and `clientId`.
* **Full-text Search** — Client-side search across all flattened log fields.
* **Object Name Chip Filter** — Chip-based filter to narrow down logs by object type.

### Entity Search Panel

Multi-step resolvers for the following entity types:

* 🎫 **Ticket** — by Service Call External ID, Service Call Code, or Activity Code
* 👤 **Person (Unified)** — by User Name
* 📦 **Material** — by Item Code (two-step: Item → Material)
* ⚙️ **User Settings** — by Username (two-step: User ID → audit log query)
* 📍 **Address** — by Address ID
* 🤝 **Business Partner** — by ID or Code

### Enhanced Entity Resolution

* **Responsible Person Resolution**

  * Display Responsible Person Name
  * Display Person Code
  * Display Assigned Org Level Name
  * Display Assigned Org Level ID

* **User Resolution**

  * Automatically resolve User IDs into:

    * User Name
    * User ID

  Example:

  ```text
  Ahmed Mohamed (987654)
  ```

* **Org Level Resolution**

  * Display Org Level Name and Org Level ID wherever assignment information exists.

  Example:

  ```text
  Cairo North Team (ORG-001)
  ```

### Activity Material Explorer

When searching by Activity:

```text
Activity
├── Activity Details
├── Assigned Items
│   ├── Item Code
│   ├── Quantity
│   └── Material
│       ├── Material Code
│       └── Material Description
└── Audit Logs
```

Allows users to:

* View all Items assigned to the Activity
* View associated Materials
* View Material Codes
* View Material Descriptions
* Analyze Activity-related inventory without additional searches

### Visualization Modes

* **Table View** — Classic paginated tabular view with sortable priority columns.
* **Timeline View** — Chronological grouped event timeline.
* **Life Cycle View** — Flat ticket journey visualization with duration pills and stage transitions.

### Analytics & Insights

* **Summary Cards** — High-level metrics from the current result set.
* **Statistics Bar** — Quick operational insights.
* **Status Journey Visualization** — Activity and Service Call status progression tracking.

### Details & Navigation

* **Details Drawer** — Slide-in panel showing:

  * Full audit log details
  * User name resolution
  * Responsible person information
  * Org Level information

### Export

* Download logs as:

  * JSON
  * CSV
  * JSONL

* Optional inclusion of raw nested JSON.

### UI & Productivity

* Dark / Light Theme
* Responsive Sidebar
* Scroll to Top Button
* Bulk Item Patcher Tool

---

## Architecture

```text
┌─────────────────────────────────┐
│   React SPA (Vite)              │
│   src/                          │
│   ├── App.jsx                   │
│   ├── components/               │
│   ├── context/ThemeContext.jsx  │
│   └── utils/                    │
└────────────┬────────────────────┘
             │ fetch /proxy-*
┌────────────▼────────────────────┐
│   Node.js Proxy Server          │
│   server.js                     │
│                                 │
│   POST /proxy-login             │
│   POST /proxy                   │
│   POST /proxy-sc                │
│   POST /proxy-us                │
│   POST /proxy-generic           │
│   GET  /*                       │
└─────────────────────────────────┘
```

The Vite dev server (`vite.config.js`) includes an identical inline proxy plugin (`inlineProxy`) so the proxy routes work during development without running `server.js` separately.

---

## Prerequisites

* Node.js v18 or later
* SAP FSM Account
* Account ID
* Company ID
* Client ID
* OAuth2 Credentials
* Production and/or Development Environment Access

---

## Installation

```bash
cd audit-log-viewer
npm install
```

---

## Development

```bash
npm run dev
```

Application URL:

```text
http://localhost:5173
```

---

## Production Build & Run

```bash
npm run build
node server.js
```

or

```bash
npm start
```

Default URL:

```text
http://localhost:3000
```

Environment Variable:

| Variable | Default | Description |
| -------- | ------- | ----------- |
| PORT     | 3000    | HTTP port   |

Example:

```bash
PORT=8080 node server.js
```

---

## First-Time Setup

### 1. Login

Select Environment:

```text
Environment
◉ Production
○ Development
```

Enter:

* Username
* Password
* Authorization Header

Example:

```text
Basic <base64(client_id:client_secret)>
```

### 2. Configure Settings

Navigate to Settings and enter:

* Account ID
* Company ID
* Client ID
* User Account

Example:

```text
Account ID : 96123
Company ID : 110388
Client ID  : myClient
UserAccount: fresh.com_P1
```

### 3. Fetch Logs

Return to Logs page and select:

* Date Range
* Filters
* Search Criteria

---

## Project Structure

```text
audit-log-viewer/
├── index.html
├── package.json
├── vite.config.js
├── server.js
└── src/
    ├── main.jsx
    ├── App.jsx
    ├── App.css
    ├── index.css
    ├── SeverityBadge.jsx
    │
    ├── utils/
    │   ├── constants.js
    │   ├── helpers.js
    │   ├── personCache.js
    │   ├── orgLevelCache.js
    │   ├── itemCache.js
    │   └── materialCache.js
    │
    ├── context/
    │   └── ThemeContext.jsx
    │
    └── components/
        ├── LoginPage.jsx
        ├── SettingsPage.jsx
        ├── ExternalIdSearchPanel.jsx
        ├── DetailsDrawer.jsx
        ├── TimelineView.jsx
        ├── LifeCycleView.jsx
        ├── ActivityStatusCycle.jsx
        ├── BulkItemPatcher.jsx
        ├── SummaryCards.jsx
        ├── StatsBar.jsx
        ├── Badge.jsx
        ├── CellVal.jsx
        ├── DetailPanel.jsx
        ├── FInput.jsx
        ├── ResponsiblesCell.jsx
        └── ThemeToggle.jsx
```

---

## Proxy Routes Reference

### POST /proxy-login

Authenticate and retrieve OAuth token.

```json
{
  "username": "john.doe@example.com",
  "password": "secret",
  "authorization": "Basic <base64 client_id:client_secret>",
  "environment": "PROD"
}
```

Supported environments:

```text
PROD
DEV
```

---

### POST /proxy

Audit Log API Proxy.

```json
{
  "token": "<access_token>",
  "apiUrl": "...",
  "accountId": "96123",
  "companyId": "110388",
  "clientId": "myClient",
  "fromDate": "2024-01-01T00:00:00.000Z",
  "toDate": "2024-01-31T23:59:59.999Z",
  "objectName": "Activity",
  "objectId": "<uuid>",
  "userId": "12345",
  "pageNumber": 0,
  "pageSize": 25
}
```

---

### POST /proxy-sc

SAP Data API Proxy.

```json
{
  "token": "...",
  "url": "...",
  "accountId": "...",
  "companyId": "...",
  "clientId": "..."
}
```

---

### POST /proxy-us

SAP User API Proxy.

```json
{
  "token": "...",
  "url": "...",
  "accountId": "...",
  "clientId": "..."
}
```

---

### POST /proxy-generic

Generic GET / POST / PATCH / DELETE Proxy.

```json
{
  "token": "...",
  "method": "PATCH",
  "url": "...",
  "body": {},
  "accountId": "...",
  "companyId": "...",
  "clientId": "..."
}
```

---

## Export Formats

| Format | Description              |
| ------ | ------------------------ |
| JSON   | Full log objects         |
| CSV    | Flattened tabular format |
| JSONL  | Newline-delimited JSON   |

Optional:

* Include Raw JSON
* Include Resolved User Names
* Include Responsible Details
* Include Org Level Information

---

## Performance Optimizations

Caching Layers:

* personCache.js
* orgLevelCache.js
* itemCache.js
* materialCache.js

Benefits:

* Reduced SAP API calls
* Faster rendering
* Better search responsiveness
* Improved timeline performance

---

## License

Private / Internal Tool

Not intended for public distribution.
