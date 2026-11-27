"""Text extraction for uploaded study material.

Supported: PDF, PowerPoint (.pptx and, best effort, legacy .ppt), Word (.docx)
and plain text / Markdown. Everything is parsed in memory with pure-Python
libraries, so it also works on read-only serverless filesystems.
"""
import io
import re
import struct
from dataclasses import dataclass

SUPPORTED_EXTENSIONS = {".pdf", ".pptx", ".ppt", ".docx", ".txt", ".md"}


class ExtractionError(Exception):
    """Raised with a message that is safe to show to the user."""


@dataclass
class Extraction:
    text: str
    pages: int | None = None  # pages or slides, when the format has them


def extension_of(filename):
    match = re.search(r"\.[A-Za-z0-9]+$", filename or "")
    return match.group(0).lower() if match else ""


def clean_text(text):
    text = text.replace("\x00", "").replace("\r\n", "\n").replace("\r", "\n")
    text = re.sub(r"[ \t\f\v]+", " ", text)
    text = re.sub(r" ?\n ?", "\n", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def extract(filename, data):
    ext = extension_of(filename)
    if ext not in SUPPORTED_EXTENSIONS:
        raise ExtractionError(
            "Unsupported file type. Upload a PDF, PPTX, PPT, DOCX, TXT or MD file."
        )
    handler = {
        ".pdf": _pdf,
        ".pptx": _pptx,
        ".ppt": _ppt_legacy,
        ".docx": _docx,
        ".txt": _plain,
        ".md": _plain,
    }[ext]
    try:
        result = handler(data)
    except ExtractionError:
        raise
    except Exception as exc:  # noqa: BLE001 - parsers raise many error types on corrupt files
        raise ExtractionError("This file could not be read. It may be corrupted.") from exc
    result.text = clean_text(result.text)
    return result


def _plain(data):
    for encoding in ("utf-8-sig", "utf-16", "latin-1"):
        try:
            return Extraction(data.decode(encoding))
        except UnicodeError:
            continue
    raise ExtractionError("Could not decode this text file.")


def _pdf(data):
    from pypdf import PdfReader
    from pypdf.errors import PyPdfError

    try:
        reader = PdfReader(io.BytesIO(data))
        if reader.is_encrypted and not reader.decrypt(""):
            raise ExtractionError("This PDF is password protected. Remove the password and upload it again.")
        pages = []
        for number, page in enumerate(reader.pages, start=1):
            page_text = (page.extract_text() or "").strip()
            if page_text:
                pages.append(f"[Page {number}]\n{page_text}")
        return Extraction("\n\n".join(pages), pages=len(reader.pages))
    except ExtractionError:
        raise
    except (PyPdfError, ValueError, KeyError, struct.error, RecursionError) as exc:
        raise ExtractionError("This PDF could not be read. It may be corrupted.") from exc


def _shape_text(shape):
    """Yield every piece of text in a slide shape, descending into groups and tables."""
    if shape.shape_type == 6 and hasattr(shape, "shapes"):  # MSO_SHAPE_TYPE.GROUP
        for child in shape.shapes:
            yield from _shape_text(child)
        return
    if getattr(shape, "has_text_frame", False) and shape.has_text_frame:
        text = "\n".join(p.text for p in shape.text_frame.paragraphs if p.text.strip())
        if text:
            yield text
    if getattr(shape, "has_table", False) and shape.has_table:
        for row in shape.table.rows:
            cells = [cell.text.strip() for cell in row.cells]
            if any(cells):
                yield " | ".join(cells)


def _pptx(data):
    from pptx import Presentation
    from pptx.exc import PackageNotFoundError

    try:
        presentation = Presentation(io.BytesIO(data))
    except (PackageNotFoundError, KeyError, ValueError) as exc:
        raise ExtractionError("This PowerPoint file could not be read. It may be corrupted.") from exc
    slides = []
    for number, slide in enumerate(presentation.slides, start=1):
        parts = []
        for shape in slide.shapes:
            parts.extend(_shape_text(shape))
        if slide.has_notes_slide:
            notes = slide.notes_slide.notes_text_frame
            if notes is not None and notes.text.strip():
                parts.append(f"Speaker notes: {notes.text.strip()}")
        if parts:
            slides.append(f"[Slide {number}]\n" + "\n".join(parts))
    return Extraction("\n\n".join(slides), pages=len(presentation.slides))


# Record types inside the "PowerPoint Document" stream of a legacy .ppt file.
_PPT_TEXT_CHARS_ATOM = 0x0FA0  # UTF-16LE text
_PPT_TEXT_BYTES_ATOM = 0x0FA8  # single-byte text
_PPT_CSTRING_ATOM = 0x0FBA  # UTF-16LE (titles, comments)


def ppt_stream_text(stream):
    """Walk the binary record tree of a legacy PowerPoint stream and collect its text."""
    chunks = []

    def walk(start, end):
        pos = start
        while pos + 8 <= end:
            ver_instance, rec_type, length = struct.unpack_from("<HHI", stream, pos)
            body, pos = pos + 8, pos + 8 + length
            if pos > end:
                break
            if ver_instance & 0x000F == 0x000F:  # container record: recurse
                walk(body, pos)
            elif rec_type == _PPT_TEXT_CHARS_ATOM:
                chunks.append(stream[body:pos].decode("utf-16-le", errors="ignore"))
            elif rec_type == _PPT_TEXT_BYTES_ATOM:
                chunks.append(stream[body:pos].decode("latin-1", errors="ignore"))

    walk(0, len(stream))
    cleaned = [c.replace("\x0b", "\n").replace("\r", "\n").strip() for c in chunks]
    return "\n\n".join(c for c in cleaned if c)


def _ppt_legacy(data):
    import olefile

    hint = "Legacy .ppt support is limited - save the file as .pptx in PowerPoint and upload it again."
    try:
        with olefile.OleFileIO(io.BytesIO(data)) as ole:
            if not ole.exists("PowerPoint Document"):
                raise ExtractionError(f"This does not look like a PowerPoint file. {hint}")
            stream = ole.openstream("PowerPoint Document").read()
    except ExtractionError:
        raise
    except (OSError, ValueError) as exc:
        raise ExtractionError(f"This .ppt file could not be read. {hint}") from exc
    return Extraction(ppt_stream_text(stream))


def _docx(data):
    from docx import Document
    from docx.opc.exceptions import PackageNotFoundError

    try:
        document = Document(io.BytesIO(data))
    except (PackageNotFoundError, KeyError, ValueError) as exc:
        raise ExtractionError("This Word document could not be read. It may be corrupted.") from exc
    parts = [p.text for p in document.paragraphs if p.text.strip()]
    for table in document.tables:
        for row in table.rows:
            cells = [cell.text.strip() for cell in row.cells]
            if any(cells):
                parts.append(" | ".join(cells))
    return Extraction("\n".join(parts))
