"""Read a text PDF from stdin and write UTF-8 text to stdout."""
import io
import sys

try:
    from pypdf import PdfReader
except ImportError:
    sys.exit(3)

reader = PdfReader(io.BytesIO(sys.stdin.buffer.read(4_000_001)))
if reader.is_encrypted or len(reader.pages) > 100:
    sys.exit(2)

remaining = 60_000
for page in reader.pages:
    text = (page.extract_text() or "")[:remaining]
    sys.stdout.buffer.write((text + "\n").encode("utf-8", errors="replace"))
    remaining -= len(text) + 1
    if remaining <= 0:
        break
