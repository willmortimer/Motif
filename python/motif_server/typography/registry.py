"""Font registration with license metadata and variable axes."""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Mapping

from fontTools.ttLib import TTFont

from motif_server.persistence.jsonutil import sha256_hex
from motif_server.typography.errors import TypographyError


@dataclass(frozen=True)
class RegisteredFont:
    """A declared project font with license metadata."""

    family: str
    path: Path
    license_id: str
    license_text: str
    axes: tuple[tuple[str, float], ...]
    units_per_em: int
    ascender: int
    descender: int
    cap_height: int
    sha256: str


def register_font(
    path: str | Path,
    *,
    family: str,
    license_id: str,
    license_text: str,
    axes: Mapping[str, float] | None = None,
) -> RegisteredFont:
    """Register a local font file. URLs (``://``) are rejected before ``Path``.

    Missing files raise ``TypographyError`` with code ``font_not_found``.
    """
    raw = str(path).strip()
    if raw == "":
        raise TypographyError("font path is required", "invalid_request")
    # Reject URLs before Path — Path("https://…") collapses the scheme.
    if "://" in raw:
        raise TypographyError(
            "font path must be a local file path; URLs are not fetched",
            "invalid_request",
        )

    font_path = Path(raw).expanduser()
    if not font_path.is_file():
        raise TypographyError(f"font file was not found: {font_path}", "font_not_found")

    try:
        data = font_path.read_bytes()
    except OSError as exc:
        raise TypographyError(f"font file could not be read: {exc}", "invalid_path") from exc

    try:
        tt = TTFont(font_path)
    except Exception as exc:  # noqa: BLE001 — fontTools raises varied errors
        raise TypographyError(f"font could not be parsed: {exc}", "invalid_font") from exc

    try:
        units = int(tt["head"].unitsPerEm)
        hhea = tt["hhea"]
        ascender = int(hhea.ascent)
        descender = int(hhea.descent)
        cap_height = ascender
        if "OS/2" in tt:
            os2 = tt["OS/2"]
            if hasattr(os2, "sCapHeight") and os2.sCapHeight:
                cap_height = int(os2.sCapHeight)
            elif hasattr(os2, "sTypoAscender") and os2.sTypoAscender:
                cap_height = int(os2.sTypoAscender)
        axis_pairs = _read_axes(tt, axes)
    finally:
        tt.close()

    return RegisteredFont(
        family=family,
        path=font_path.resolve(),
        license_id=license_id,
        license_text=license_text,
        axes=axis_pairs,
        units_per_em=units,
        ascender=ascender,
        descender=descender,
        cap_height=cap_height,
        sha256=sha256_hex(data),
    )


def _read_axes(
    tt: TTFont,
    declared: Mapping[str, float] | None,
) -> tuple[tuple[str, float], ...]:
    if declared is not None:
        return tuple(sorted((str(k), float(v)) for k, v in declared.items()))
    if "fvar" not in tt:
        return ()
    fvar = tt["fvar"]
    pairs: list[tuple[str, float]] = []
    for axis in fvar.axes:
        pairs.append((str(axis.axisTag), float(axis.defaultValue)))
    return tuple(sorted(pairs))
