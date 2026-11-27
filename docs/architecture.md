# Architecture and API

```mermaid
flowchart TD
  UI["Browser dashboard"] --> API["Node.js HTTP API"]
  API --> DOC["Document extraction"]
  API --> JOB["HTTPS job import"]
  API --> SCORE["Scoring and recommendations"]
  API --> DB["Local SQLite history"]
```

The browser renders report fields as text and builds exports locally. Node handles bounded uploads, DNS and HTTPS requests, scoring, and report storage. Uploads and pasted content are never sent to the job site. The SQLite migration uses `PRAGMA user_version`; version 1 creates `assessments(id, created, title, report)` with an index on creation time. The JSON report carries its own format version. Retention applies at startup, hourly and on history access.

Write requests require `X-OpenFit-Request: 1` and are limited to the configured origin. API errors are returned as JSON with an `error` field.

| Method and path | Input and response |
| --- | --- |
| GET /api/health | Returns service status |
| GET /api/config | Returns available scoring profiles and URL-import status |
| POST /api/resume | Raw upload bytes, Content-Type and percent-encoded X-File-Name header. Returns editable text and a warning |
| POST /api/job | JSON with url. Returns text and available posting metadata |
| POST /api/analyze | JSON with resume, job and optional title, save, profile, weights and thresholds. Returns title, report and optional saved ID |
| GET /api/history | Returns saved IDs, titles, timestamps and scores |
| GET /api/history/:id | Returns a saved assessment |
| DELETE /api/history/:id | Deletes one assessment |
| DELETE /api/history | Deletes all assessments |

The runtime uses standard Node modules plus SQLite. This keeps the core install usable without the npm registry and removes third-party npm packages from the release. Poppler or Python with pypdf handles PDF text in a bounded child process. URL import reevaluates the public HTTPS address and path-specific robots rules at every redirect.
