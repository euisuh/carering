"""Check local HTML and Markdown links without network access."""

from html.parser import HTMLParser
from pathlib import Path
import re
from urllib.parse import unquote, urlsplit


class HtmlLinks(HTMLParser):
    def __init__(self):
        super().__init__()
        self.links = []
        self.ids = set()

    def handle_starttag(self, tag, attrs):
        for name, value in attrs:
            if name in ("href", "src") and value:
                self.links.append(value)
            if name == "id":
                self.ids.add(value)
        if tag == "meta":
            attributes = dict(attrs)
            if (attributes.get("http-equiv") or "").lower() == "refresh":
                match = re.search(r"\burl\s*=\s*(.+)", attributes.get("content") or "", re.I)
                if match:
                    self.links.append(match[1].strip().strip("\"'"))


root = Path(__file__).resolve().parents[1]
pages = {}
for folder in (root, root / "demo", root / "website", root / "docs"):
    for path in sorted([*folder.glob("*.html"), *folder.glob("*.md")]):
        content = path.read_text(encoding="utf-8")
        page = HtmlLinks()
        page.feed(content)
        if path.suffix == ".md":
            page.links.extend(re.findall(r"\]\(([^\s)]+)\)", content))
        pages[path] = page

def target_ids(target):
    if target not in pages:
        page = HtmlLinks()
        page.feed(target.read_text(encoding="utf-8"))
        return page.ids
    return pages[target].ids


errors = []
count = 0
for path, page in pages.items():
    for value in page.links:
        url = urlsplit(value)
        if url.scheme or url.netloc:
            continue
        count += 1
        target = (path.parent / unquote(url.path)).resolve() if url.path else path
        if target.is_dir():
            target /= "index.html"
        fragment = unquote(url.fragment)
        if not target.is_file() or (
            fragment and target.suffix == ".html" and fragment not in target_ids(target)
        ):
            errors.append(f"{path.relative_to(root)}: {value}")

if errors:
    raise SystemExit("Broken local links:\n" + "\n".join(errors))

print(f"{count} local links passed across {len(pages)} files")
