# OpenFit ATS

OpenFit ATS is a self-hosted resume-to-job alignment analyzer. Paste or upload a resume, add a job description, and review the score, missing terms and supporting resume excerpts. The scoring engine runs locally and requires no AI API or paid service.

**Version 0.1.0-alpha.1** is a single-user preview. Scores describe the text supplied to OpenFit. Employer screening and hiring outcomes may differ.

## Start locally

Install Node.js 24 LTS or newer and run from the project directory.

```sh
npm ci
npm run setup
npm start
```

Open http://127.0.0.1:3000 and try **Load example**. Text-based PDF uploads use Poppler when `pdftotext` is on PATH, or Python with `pypdf` installed. On Windows, run `python -m pip install pypdf` if the app reports that no parser is available. TXT, DOCX and pasted text require neither parser. Run OCR separately for image-only PDFs, then paste and review the extracted text.

With Docker available, run `docker compose up --build` and open the same address. The container includes Poppler and stores its database in a volume. The Docker configuration is included for testing on a Docker-capable host.

## How to use it

To run without installing anything on your computer, [open OpenFit in GitHub Codespaces](https://codespaces.new/munm2210/OpenFit-ATS?quickstart=1). Create or resume a codespace and wait for OpenFit to start automatically. If the dashboard does not open by itself, select **Ports** and open **OpenFit ATS** on port 3000. Keep its visibility **Private**. If you created a codespace before automatic startup was added, create a new one from `main` to use the updated configuration.

1. Paste resume text or upload a DOCX, TXT or text-based PDF. Check the editable extraction for reading order and missing sections.
2. Paste the job description or import a permitted public HTTPS posting. Review imported content before scoring. The importer checks up to three redirects. Access-controlled and JavaScript-rendered postings may require manual entry.
3. Pick a profile, optionally customize weights and thresholds, and analyze.
4. Review mandatory gaps, evidence, applied weights and recommendations. Save only if you want the evidence excerpts retained locally.
5. Save multiple analyses and select two to eight history entries to compare. Export the open assessment to HTML, CSV or JSON, or choose **Print / PDF** and save through the browser.

## How scoring works

The eight default weights are 25% mandatory, 20% experience, 15% technical, 15% responsibilities, 10% leadership, and 5% each for preferred qualifications, education and impact. We omit dimensions without applicable requirements and normalize the remaining weights to 100%. A requirement can contribute to both a priority dimension and a competency dimension. Each applicable dimension averages the evidence scores of its requirements. Overall alignment is the rounded weighted sum.

The engine compares unique normalized terms and explicit equivalents against individual lines. Action language and requirement-specific context can strengthen a match, stated duration affects experience requirements, and quantified evidence affects impact requirements. A partial match suggests context is missing or evidence is incomplete. ATS compatibility reports four separate text checks. The tool applies locally defined score bands and a heuristic evidence confidence label.

Limitations include negation and alternative qualifications, chronology across roles, multi-column PDF layouts, specialized terminology, and cross-sentence evidence. Responsibility alignment uses lexical overlap and aliases. Embedding models, OCR, PostgreSQL, multi-user accounts and browser rendering are roadmap items. Rewrite guidance uses existing excerpts and leaves factual additions to the candidate.

## Configuration

Copy `.env.example` to `.env` to override settings. Keep the service bound to localhost for personal use.

| Setting | Default | Purpose |
| --- | --- | --- |
| PORT | 3000 | HTTP listening port |
| LISTEN_HOST | 127.0.0.1 | Network interface |
| PUBLIC_ORIGIN | unset | Explicit same-origin host for container or trusted reverse proxy |
| DATABASE_PATH | data/openfit.sqlite | Local SQLite database path |
| RETENTION_DAYS | 7 | Saved report retention, 1–365 days |
| ENABLE_URL_IMPORT | 1 | Set to 0 to disable outbound job lookups |

Saved reports contain evidence excerpts and job requirements. Raw document uploads are processed without an application-created temporary file. Browser downloads, printouts and backups are outside the application's history deletion controls. The app has no account authentication. Keep it on a trusted machine.

See [Architecture and API](docs/architecture.md), [Security](SECURITY.md), [Execution status](docs/status.md), and the [MIT license](LICENSE).
### Tailor a resume

1. Supply your original resume and target job description. Choose a scoring profile and an optional fit target.
2. Under **Tailor your resume**, optionally enter one factual accomplishment per line and confirm it. Use **Remember in this browser** only on a device you trust. **Clear remembered evidence** removes that copy.
3. Select **Generate tailored resume**. Review the baseline, draft score, mandatory gaps, rewrite audit, and optimization rounds. Missing evidence is shown as a question to investigate.
4. Edit or restore the draft and rescore it as needed. Export as DOCX, TXT, HTML, Markdown, JSON, or use the dedicated resume **Print / PDF** action. DOCX output is reparsed and its text compared before it is downloaded.

The optimizer preserves role chronology, reorders existing bullet groups, expands selected equivalent terms, and tests the impact of up to 20 confirmed achievements. It uses the same evaluator and weights throughout. The best score shown is specific to the supported transformations and available evidence. An internal score cannot establish that an employer will accept the resume. Optional AI providers, OCR, richer templates, persistent application tracking, and multi-user storage are future work.

