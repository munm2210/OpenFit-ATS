# Alpha status

| Area | Status |
| --- | --- |
| Scoring, profiles, evidence, mandatory flags and recommendations | Implemented and exercised by automated tests |
| TXT and DOCX extraction | Implemented and tested with synthetic inputs |
| PDF extraction through Poppler | Implemented. Requires validation with Poppler installed |
| HTTPS import | Structured-data parsing and public address validation tested. Live network path requires verification |
| Browser dashboard, comparison, theme and exports | Implemented. Interactive and accessibility review pending |
| SQLite, opt-in saving, history and deletion | Tested |
| Docker and GitHub Actions | Configuration included. Execution requires the target environments |
| OCR, local embeddings, PostgreSQL, authentication | Roadmap |

The attached specification was used as the implementation brief. GitHub authenticated account metadata and the target repository lookup were available. The connector lacked repository creation and release operations. No additional plugins or npm runtime dependencies were installed. The local implementation uses Node.js, its test runner, and its bundled SQLite. Poppler is optional locally and installed by the sample container.

Before a stable release, validate PDF and container builds, run cross-platform and browser accessibility checks, exercise live and rate-limited import paths, expand the scoring fixture corpus, and review the service threat model. Future work includes OCR, opt-in local embeddings, structured role chronology, richer comparison views, and PostgreSQL with authenticated user isolation.
