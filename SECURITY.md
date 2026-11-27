# Security

OpenFit ATS is a single-user service for trusted local use. Keep Node.js, the OS and optional Poppler updated. Treat exports and the database as sensitive files. Use only job postings you are authorized to access.

The HTTP service enforces host and origin checks, same-origin writes, restrictive browser headers, throttling and bounded body sizes. URL import checks public addresses and robots directives at every hop and pins each connection to an approved DNS address while verifying TLS. SQLite writes use bound parameters. Uploads are treated as data and DOCX inflation is bounded. Poppler or pypdf handles PDF data in a time-limited child process. Source and input limits reduce resource usage but cannot replace an OS sandbox for untrusted documents.

Report suspected vulnerabilities privately to the repository maintainer. Include the affected version and impact. Exclude personal resumes and credentials.
