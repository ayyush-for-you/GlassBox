"""Pytest suite for PNG and JPEG support in Check & Clean."""

from __future__ import annotations

import io
import re
from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient
from PIL import Image, ImageCms, PngImagePlugin

from backend.config import MAX_FILE_SIZE_BYTES, MAX_IMAGE_DIMENSION
from backend.main import app
from backend.make_samples import generate_image_samples, generate_samples

client = TestClient(app)

_FORBIDDEN_WORDS_RE = re.compile(r"\b(?:ai-safe|fake)\b", re.IGNORECASE)


@pytest.fixture(scope="module")
def image_samples(tmp_path_factory: pytest.TempPathFactory) -> dict[str, Path]:
    samples_dir = tmp_path_factory.mktemp("glassbox_img_samples")
    paths = generate_image_samples(samples_dir)
    return {p.name: p for p in paths}


def _assert_image_disclaimers(body: dict) -> None:
    disclaimer = body["disclaimer"].lower()
    assert "no ocr" in disclaimer
    assert "missing metadata" in disclaimer
    assert "unedited" in disclaimer
    assert "—" not in body["disclaimer"]
    assert _FORBIDDEN_WORDS_RE.search(body["disclaimer"]) is None


def test_clean_png_and_clean_jpg_have_zero_findings(image_samples: dict[str, Path]) -> None:
    png_bytes = image_samples["clean_photo.png"].read_bytes()
    resp_png = client.post(
        "/scan",
        files={"file": ("clean_photo.png", png_bytes, "image/png")},
    )
    assert resp_png.status_code == 200
    body_png = resp_png.json()
    assert body_png["file_type"] == "png"
    assert body_png["finding_count"] == 0
    assert body_png["summary"] == "No known indicators found."
    _assert_image_disclaimers(body_png)

    # Clean JPG with zero metadata
    buf = io.BytesIO()
    Image.new("RGB", (200, 120), (240, 240, 240)).save(buf, format="JPEG", quality=92)
    resp_jpg = client.post(
        "/scan",
        files={"file": ("clean.jpg", buf.getvalue(), "image/jpeg")},
    )
    assert resp_jpg.status_code == 200
    body_jpg = resp_jpg.json()
    assert body_jpg["file_type"] == "jpg"
    assert body_jpg["finding_count"] == 0
    _assert_image_disclaimers(body_jpg)


def test_gps_rotated_jpg_scan_and_clean_applies_rotation(image_samples: dict[str, Path]) -> None:
    data = image_samples["gps_rotated_photo.jpg"].read_bytes()

    scan_resp = client.post(
        "/scan",
        files={"file": ("gps_rotated_photo.jpg", data, "image/jpeg")},
    )
    assert scan_resp.status_code == 200
    body = scan_resp.json()
    _assert_image_disclaimers(body)
    assert _FORBIDDEN_WORDS_RE.search(scan_resp.text) is None

    cats = {f["category"] for f in body["findings"]}
    assert "gps_location" in cats
    assert "editor_metadata" in cats
    assert "metadata" in cats

    gps_finding = next(f for f in body["findings"] if f["category"] == "gps_location")
    assert gps_finding["severity"] == "high"
    assert "37.7749" in gps_finding["text"]
    assert "-122.4194" in gps_finding["text"]

    editor_finding = next(f for f in body["findings"] if f["category"] == "editor_metadata")
    assert editor_finding["severity"] == "medium"
    assert "Photoshop" in editor_finding["text"]

    assert body["pages"][0]["rotation"] == 90

    # Clean must bake Orientation 6 rotation into pixels (600x400 -> 400x600) and strip metadata.
    clean_resp = client.post(
        "/clean",
        files={"file": ("gps_rotated_photo.jpg", data, "image/jpeg")},
    )
    assert clean_resp.status_code == 200
    assert clean_resp.headers["content-type"].startswith("image/jpeg")

    with Image.open(io.BytesIO(clean_resp.content)) as cleaned_img:
        assert cleaned_img.size == (400, 600)
        assert not cleaned_img.getexif()
        assert "icc_profile" not in cleaned_img.info
        assert "xmp" not in cleaned_img.info
        assert "comment" not in cleaned_img.info

    # Re-scanning the Safe Copy must report 0 findings.
    rescan = client.post(
        "/scan",
        files={"file": ("cleaned_gps.jpg", clean_resp.content, "image/jpeg")},
    )
    assert rescan.status_code == 200
    assert rescan.json()["finding_count"] == 0


def test_edited_png_detects_gimp_and_zeroes_transparent_rgb(image_samples: dict[str, Path]) -> None:
    data = image_samples["edited_receipt.png"].read_bytes()

    # Confirm original image really has non-zero RGB hidden under alpha == 0 pixels.
    with Image.open(io.BytesIO(data)) as orig_img:
        orig_arr = np.asarray(orig_img.convert("RGBA"))
        orig_hidden = orig_arr[orig_arr[:, :, 3] == 0, :3]
        assert orig_hidden.size > 0
        assert int(orig_hidden.max()) > 100

    scan_resp = client.post(
        "/scan",
        files={"file": ("edited_receipt.png", data, "image/png")},
    )
    assert scan_resp.status_code == 200
    body = scan_resp.json()
    _assert_image_disclaimers(body)
    assert any(
        f["category"] == "editor_metadata" and "GIMP" in f["text"]
        for f in body["findings"]
    )
    assert any(f["category"] == "metadata" and f["severity"] == "low" for f in body["findings"])

    clean_resp = client.post(
        "/clean",
        files={"file": ("edited_receipt.png", data, "image/png")},
    )
    assert clean_resp.status_code == 200
    assert clean_resp.headers["content-type"].startswith("image/png")

    with Image.open(io.BytesIO(clean_resp.content)) as clean_img:
        assert clean_img.mode == "RGBA"
        clean_arr = np.asarray(clean_img)
        clean_hidden = clean_arr[clean_arr[:, :, 3] == 0, :3]
        assert clean_hidden.size > 0
        # Every fully transparent pixel must have RGB = (0, 0, 0)!
        assert int(clean_hidden.max()) == 0
        # Opaque pixels must stay intact (white card background still present).
        opaque = clean_arr[clean_arr[:, :, 3] == 255, :3]
        assert int(opaque.max()) == 255
        assert not clean_img.getexif()
        assert "Software" not in clean_img.info
        assert "Comment" not in clean_img.info

    rescan = client.post(
        "/scan",
        files={"file": ("cleaned_receipt.png", clean_resp.content, "image/png")},
    )
    assert rescan.json()["finding_count"] == 0


def test_png_contrast_view_makes_fcfcfc_patch_stand_out(image_samples: dict[str, Path]) -> None:
    data = image_samples["upi_demo_screenshot.png"].read_bytes()

    # Original #FCFCFC (252) patch differs from #FFFFFF (255) by only 3 RGB levels.
    with Image.open(io.BytesIO(data)) as orig_img:
        orig_arr = np.asarray(orig_img.convert("RGB"), dtype=np.int16)
        # Region inside #FCFCFC patch (away from dark text pixels)
        patch_bg = orig_arr[270:278, 52:180, :]
        # Pure white card background just above the patch
        white_bg = orig_arr[258:264, 52:180, :]
        orig_delta = abs(float(white_bg.mean()) - float(patch_bg.mean()))
        assert orig_delta <= 4.0, f"Expected subtle patch delta <= 4, got {orig_delta}"

    resp = client.post(
        "/contrast-view",
        files={"file": ("upi_demo_screenshot.png", data, "image/png")},
    )
    assert resp.status_code == 200
    assert resp.headers["content-type"].startswith("image/png")
    assert "visual aid" in resp.headers["x-glassbox-visual-aid"].lower()
    assert "not proof" in resp.headers["x-glassbox-visual-aid"].lower()

    with Image.open(io.BytesIO(resp.content)) as cv_img:
        cv_arr = np.asarray(cv_img.convert("RGB"), dtype=np.int16)
        cv_patch = cv_arr[270:278, 52:180, :]
        cv_white = cv_arr[258:264, 52:180, :]
        contrast_delta = abs(float(cv_patch.mean()) - float(cv_white.mean()))
        assert contrast_delta >= 120.0, (
            f"Expected #FCFCFC patch to stand out strongly in PNG contrast view, got delta={contrast_delta}"
        )


def test_jpeg_contrast_view_and_pdf_rejection(
    image_samples: dict[str, Path],
    tmp_path: Path,
) -> None:
    jpg_bytes = image_samples["gps_rotated_photo.jpg"].read_bytes()
    resp = client.post(
        "/contrast-view",
        files={"file": ("gps_rotated_photo.jpg", jpg_bytes, "image/jpeg")},
    )
    assert resp.status_code == 200
    assert resp.headers["content-type"].startswith("image/png")
    assert "visual aid" in resp.headers["x-glassbox-visual-aid"].lower()

    clean_pdf, _ = generate_samples(tmp_path / "pdf_cv")
    pdf_resp = client.post(
        "/contrast-view",
        files={"file": ("clean_invoice.pdf", clean_pdf.read_bytes(), "application/pdf")},
    )
    assert pdf_resp.status_code == 415


def test_icc_profile_converted_to_srgb_and_removed() -> None:
    srgb_profile = ImageCms.createProfile("sRGB")
    icc_bytes = ImageCms.ImageCmsProfile(srgb_profile).tobytes()

    img = Image.new("RGB", (120, 80), (40, 120, 200))
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=95, icc_profile=icc_bytes)
    jpg_with_icc = buf.getvalue()

    clean_resp = client.post(
        "/clean",
        files={"file": ("profiled.jpg", jpg_with_icc, "image/jpeg")},
    )
    assert clean_resp.status_code == 200
    with Image.open(io.BytesIO(clean_resp.content)) as out_img:
        assert "icc_profile" not in out_img.info
        center = out_img.getpixel((60, 40))
        # Colour should remain very close to (40, 120, 200) after sRGB conversion.
        assert abs(center[0] - 40) < 12
        assert abs(center[1] - 120) < 12
        assert abs(center[2] - 200) < 12


def test_editor_detection_ignores_bare_preview_and_prose_fields() -> None:
    img = Image.new("RGB", (160, 100), (255, 255, 255))
    pnginfo = PngImagePlugin.PngInfo()
    pnginfo.add_text("Comment", "Invoice Preview copy made with Photoshop-style layout")
    pnginfo.add_text("Description", "Preview image for client approval")
    pnginfo.add_text("Software", "Preview")
    buf = io.BytesIO()
    img.save(buf, format="PNG", pnginfo=pnginfo)

    resp = client.post(
        "/scan",
        files={"file": ("preview_note.png", buf.getvalue(), "image/png")},
    )
    assert resp.status_code == 200
    findings = resp.json()["findings"]
    assert not any(f["category"] == "editor_metadata" for f in findings), (
        f"False positive editor_metadata triggered: {findings}"
    )
    assert all(f["severity"] == "low" for f in findings)


def test_image_dimension_and_size_limits_and_corruption() -> None:
    # Over MAX_IMAGE_DIMENSION (8001 x 100 px)
    wide = Image.new("RGB", (MAX_IMAGE_DIMENSION + 1, 100), (255, 255, 255))
    wide_buf = io.BytesIO()
    wide.save(wide_buf, format="PNG")
    r_wide = client.post(
        "/scan",
        files={"file": ("too_wide.png", wide_buf.getvalue(), "image/png")},
    )
    assert r_wide.status_code == 400
    assert str(MAX_IMAGE_DIMENSION) in r_wide.json()["detail"]

    # Over MAX_IMAGE_PIXELS (5200 x 5200 = 27.04 MP > 25 MP)
    big_mp = Image.new("L", (5200, 5200), 255)
    mp_buf = io.BytesIO()
    big_mp.save(mp_buf, format="PNG")
    r_mp = client.post(
        "/scan",
        files={"file": ("too_many_pixels.png", mp_buf.getvalue(), "image/png")},
    )
    assert r_mp.status_code == 400
    assert "25 MP" in r_mp.json()["detail"]

    # Over 10 MB file size limit
    oversized = b"\x89PNG\r\n\x1a\n" + (b"0" * MAX_FILE_SIZE_BYTES)
    r_size = client.post(
        "/scan",
        files={"file": ("huge.png", oversized, "image/png")},
    )
    assert r_size.status_code == 413

    # Corrupted PNG and JPEG
    r_bad_png = client.post(
        "/scan",
        files={"file": ("broken.png", b"\x89PNG\r\n\x1a\nnot valid", "image/png")},
    )
    assert r_bad_png.status_code == 400
    r_bad_jpg = client.post(
        "/scan",
        files={"file": ("broken.jpg", b"\xff\xd8\xffcorrupt", "image/jpeg")},
    )
    assert r_bad_jpg.status_code == 400
