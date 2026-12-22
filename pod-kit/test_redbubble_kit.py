import contextlib
import io
import json
import os
import random
import tempfile
import unittest
from pathlib import Path

from PIL import Image, ImageChops, ImageFilter, PngImagePlugin

import redbubble_kit as kit

LISTING_MD = """# Snowy Fox

## Title

Snowy Fox in a Knitted Scarf

## Description

A fox in a **red** scarf.

## Tags

snowy fox, winter fox, knitted scarf, snowy fox

## Products

| Product | Sizes | Placement |
| --- | --- | --- |
| Stickers | Small | In **Stickers & Magnets → Edit**, choose **Replace image** and use **fox-sticker.png**. |
| Magnets | Small | Leave Magnet off for now. |
| Greeting Card | 4 × 6 in | Optional. Check the crop. |
| Classic T-Shirt | Adult | Center it on the chest. |

Set the default shop preview to **Sticker**. Select **Design & Illustration** and **Digital Art**, add it to
the **Winter** collection, and choose **Anybody (public)** and **No** for mature content.
"""


def solid_png(path: Path, size=(400, 500), speck=True) -> None:
    w, h = size
    im = Image.new("RGBA", size, (0, 0, 0, 0))
    im.paste((200, 30, 30, 255), (w // 4, h // 5, 3 * w // 4, 4 * h // 5))
    im.putpixel((3 * w // 4 + 5, h // 2), (255, 255, 255, 3))  # faint edge pixel within 12 px: kept
    if speck:
        for x in range(20, 24):
            im.putpixel((x, 20), (0, 0, 0, 2))  # faint far-away speck: removed
    im.save(path)


def run(*argv) -> int:
    with contextlib.redirect_stdout(io.StringIO()):
        return kit.main([str(a) for a in argv])


def run_capture(*argv) -> tuple[int, str]:
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        code = kit.main([str(a) for a in argv])
    return code, buf.getvalue()


class KitTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        self.folder = self.root / "snowy-fox"
        self.folder.mkdir()
        solid_png(self.folder / "fox-main.png")
        solid_png(self.folder / "fox-sticker.png", size=(300, 300), speck=False)
        (self.folder / "fox-redbubble-listing.md").write_text(LISTING_MD, encoding="utf-8")
        self.ledger = self.root / "ledger.json"
        self.cfg = kit.load_config()

    def tearDown(self):
        self.tmp.cleanup()

    def test_markdown_listing_maps_rows_and_settings(self):
        report = kit.Report()
        listing = kit.resolve_listing(self.folder, self.cfg, report)
        kit.validate_listing(listing, self.cfg, report)
        self.assertEqual(listing["title"], "Snowy Fox in a Knitted Scarf")
        self.assertEqual(listing["tags"], ["snowy fox", "winter fox", "knitted scarf"])
        self.assertEqual(listing["mainImage"], "fox-main.png")
        rows = [(p["group"], p["status"], p["image"]) for p in listing["products"]]
        self.assertEqual(rows, [("Stickers & Magnets", "on", "fox-sticker.png"),
                                ("Stickers & Magnets", "off", None),
                                ("Prints, Cards & Posters", "optional", None),
                                ("Standard Print Clothing", "on", None)])
        self.assertEqual(listing["settings"], {"defaultProduct": "Sticker",
                                               "media": ["Design & Illustration", "Digital Art"],
                                               "collection": "Winter", "visibility": "Anybody (public)",
                                               "matureContent": "No"})
        self.assertEqual(report.errors, [])

    def test_cleaning_removes_only_far_faint_pixels(self):
        out = self.root / "out"
        out.mkdir()
        src = self.folder / "fox-main.png"
        before = src.read_bytes()
        info = kit.analyze_image(src, "Main", "main", out, self.cfg, kit.Report(), sticker=True)
        self.assertEqual(info["cleaning"]["removedPixels"], 4)
        cleaned = Image.open(info["cleanedFile"]).convert("RGBA")
        self.assertEqual(cleaned.getpixel((21, 20)), (0, 0, 0, 0))
        self.assertEqual(cleaned.getpixel((305, 250)), (255, 255, 255, 3))
        self.assertEqual(src.read_bytes(), before)
        self.assertEqual(info["pieces"], 1)

    def test_dilate_matches_square_max_filter(self):
        rng = random.Random(7)
        mask = Image.new("L", (120, 90), 0)
        for _ in range(40):
            mask.putpixel((rng.randrange(120), rng.randrange(90)), 255)
        expected = mask.filter(ImageFilter.MaxFilter(13))
        self.assertIsNone(ImageChops.difference(kit.dilate(mask, 6), expected).getbbox())

    def test_parse_work_id(self):
        self.assertEqual(kit.parse_work_id("186755451"), "186755451")
        self.assertEqual(kit.parse_work_id("https://www.redbubble.com/shop/ap/186755451?ref=x"), "186755451")
        self.assertEqual(kit.parse_work_id(
            "https://www.redbubble.com/i/sticker/Fox-by-me/186755451/7sgk"), "186755451")
        self.assertIsNone(kit.parse_work_id("https://www.redbubble.com/people/me/shop"))

    def test_json_listing_errors(self):
        (self.folder / "listing.json").write_text(json.dumps({
            "title": "Fox", "description": "d", "tags": [f"tag {i}" for i in range(16)],
            "mainImage": "fox-main.png",
            "products": [{"group": "Laptop Bags", "status": "on", "product": "Bag"}],
            "settings": {"media": ["Photography", "Drawing", "Digital Art"]}}), encoding="utf-8")
        report = kit.Report()
        listing = kit.resolve_listing(self.folder, self.cfg, report)
        kit.validate_listing(listing, self.cfg, report)
        joined = " ".join(report.errors)
        self.assertIn("16 tags", joined)
        self.assertIn("Laptop Bags", joined)
        self.assertIn("2 media choices", joined)

    def test_record_prevents_duplicates_and_prepare_flags_them(self):
        self.assertEqual(run("prepare", self.folder, "--ledger", self.ledger), 0)
        self.assertTrue((self.folder / "upload-kit" / "upload-sheet.html").is_file())
        self.assertEqual(run("record", self.folder, "--work", "123456789", "--ledger", self.ledger), 0)
        self.assertEqual(run("record", self.folder, "--work", "123456789", "--ledger", self.ledger), 0)
        self.assertEqual(run("record", self.folder, "--work", "987654321", "--ledger", self.ledger), 1)
        self.assertEqual(len(kit.load_ledger(self.ledger)["works"]), 1)
        self.assertEqual(run("prepare", self.folder, "--ledger", self.ledger), 1)
        sheet = (self.folder / "upload-kit" / "upload-sheet.html").read_text(encoding="utf-8")
        self.assertIn("Already recorded as uploaded: work 123456789", sheet)

    def test_inspect_and_status_json_detect_needs_listing(self):
        unlisted = self.root / "new-owl"
        unlisted.mkdir()
        solid_png(unlisted / "owl-2000x2000.png", size=(2000, 2000), speck=False)

        code, out = run_capture("inspect", unlisted, "--ledger", self.ledger)
        self.assertEqual(code, 0)
        info = json.loads(out)
        self.assertIsNone(info["listingSource"])
        self.assertEqual(len(info["images"]), 1)
        img = info["images"][0]
        self.assertEqual(img["orientation"], "square")
        self.assertEqual(img["stickerSizes"], ["Small", "Medium", "Large"])
        self.assertIn("Pin", img["eligibleProducts"])
        self.assertIn("Magnet", img["tooSmallProducts"])

        code, out = run_capture("status", "--root", self.root, "--ledger", self.ledger, "--json")
        self.assertEqual(code, 0)
        st = json.loads(out)
        self.assertEqual([w["name"] for w in st["waitingForUpload"]], ["snowy-fox"])
        self.assertEqual([n["name"] for n in st["needsListing"]], ["new-owl"])

        # Bare slug resolves inside --root (e.g. ArtWorks/<slug>)
        self.assertEqual(kit.resolve_artwork_folder(Path("new-owl"), self.root), unlisted.resolve())

    def test_prepare_json_and_profile_collection_warning(self):
        profile = self.root / "profile.json"
        profile.write_text(json.dumps({"collections": ["Christmas", "Halloween"]}), encoding="utf-8")
        code, out = run_capture("prepare", self.folder, "--ledger", self.ledger, "--profile", profile, "--json")
        self.assertEqual(code, 0)
        payload = json.loads(out)
        res = payload["results"][0]
        self.assertEqual(res["name"], "snowy-fox")
        self.assertEqual(res["errors"], [])
        self.assertTrue(any("Collection 'Winter' isn't in seller-profile.json" in w for w in res["warnings"]))

    def test_screening_flags_brands_claims_spam_and_respects_whitelist(self):
        (self.folder / "listing.json").write_text(json.dumps({
            "title": "Disney Glitter Fox Artwork",
            "description": "A cozy illustration with metallic foil accents.",
            "tags": ["snowy fox", "custom sticker", "disney art", "winter wildlife"],
            "mainImage": "fox-main.png",
            "products": [{"group": "Stickers & Magnets", "status": "on", "product": "Sticker"}],
            "settings": {"defaultProduct": "Sticker", "media": ["Digital Art"],
                         "visibility": "Anybody (public)", "matureContent": "No"},
        }), encoding="utf-8")
        profile = {"screening": {"whitelist": ["glitter"], "blacklist": ["custom"]}}
        report = kit.Report()
        listing = kit.resolve_listing(self.folder, self.cfg, report)
        screen = kit.screen_listing(listing, self.cfg, profile, report)
        self.assertEqual(screen["risk"], "high")
        terms = {(m["category"], m["term"]) for m in screen["matches"]}
        self.assertIn(("trademark", "disney"), terms)
        self.assertIn(("blacklist", "custom"), terms)
        self.assertIn(("material-claim", "metallic"), terms)
        self.assertIn(("product-spam", "sticker"), terms)
        self.assertNotIn(("material-claim", "glitter"), terms)
        self.assertEqual(screen["anchorTags"], ["snowy fox", "custom sticker", "disney art", "winter wildlife"])

    def test_template_auto_match_and_translations(self):
        (self.folder / "listing.json").write_text(json.dumps({
            "title": "Snowy Fox in a Knitted Scarf",
            "description": "A winter fox illustration.",
            "tags": ["snowy fox", "winter fox", "knitted scarf"],
            "mainImage": "fox-main.png",
            "translations": {
                "de": {"title": "Schneefuchs mit Schal", "description": "Ein Winterfuchs.", "tags": ["fuchs", "winter"]},
                "fr": {"title": "Renard des neiges", "tags": ["renard", "hiver"]},
            },
            "products": [
                {"group": "Standard Print Clothing", "status": "on", "product": "Classic T-Shirt"},
                {"group": "Stickers & Magnets", "status": "on", "product": "Sticker"},
            ],
            "settings": {"defaultProduct": "Sticker", "media": ["Digital Art"],
                         "collection": "Christmas", "visibility": "Anybody (public)", "matureContent": "No"},
        }), encoding="utf-8")
        profile = self.root / "profile.json"
        profile.write_text(json.dumps({
            "collections": ["Christmas"],
            "templates": [{
                "id": "apparel-sticker",
                "name": "Apparel + Stickers",
                "workId": "186755451",
                "groups": ["Standard Print Clothing", "Stickers & Magnets", "Cotton Tote Bags"],
            }],
        }), encoding="utf-8")
        code, out = run_capture("prepare", self.folder, "--ledger", self.ledger, "--profile", profile, "--json")
        self.assertEqual(code, 0)
        res = json.loads(out)["results"][0]
        self.assertEqual(res["resolvedTemplate"]["id"], "apparel-sticker")
        self.assertEqual(res["resolvedTemplate"]["copyUrl"],
                         "https://www.redbubble.com/portfolio/images/186755451/duplicate")
        self.assertEqual(res["resolvedTemplate"]["turnOffFromTemplate"], ["Cotton Tote Bags"])
        sheet = (self.folder / "upload-kit" / "upload-sheet.html").read_text(encoding="utf-8")
        self.assertIn("Copy template on Redbubble", sheet)
        self.assertIn("Schneefuchs mit Schal", sheet)
        self.assertIn("Open USPTO Trademark Search", sheet)

    def test_csv_export_import_and_inspect_preview(self):
        csv_file = self.root / "catalog.csv"
        code, _ = run_capture("export-csv", "--root", self.root, "--ledger", self.ledger, "--out", csv_file)
        self.assertEqual(code, 0)
        self.assertTrue(csv_file.is_file())
        content = csv_file.read_text(encoding="utf-8-sig")
        self.assertIn("snowy-fox", content)
        self.assertIn("Snowy Fox in a Knitted Scarf", content)

        import_csv = self.root / "batch.csv"
        batch_dir = self.root / "winter-robin"
        batch_dir.mkdir()
        solid_png(batch_dir / "robin.png", size=(1600, 1600), speck=False)
        import_csv.write_text(
            "folder,title,description,tags,groups,collection\n"
            "winter-robin,Cozy Winter Robin in Snow,A little robin perched on pine.,\"winter robin, pine branch, cozy bird\",Stickers & Magnets,Christmas\n",
            encoding="utf-8",
        )
        code, _ = run_capture("import-csv", import_csv, "--root", self.root, "--ledger", self.ledger)
        self.assertEqual(code, 0)
        imported = json.loads((batch_dir / "listing.json").read_text(encoding="utf-8"))
        self.assertEqual(imported["title"], "Cozy Winter Robin in Snow")
        self.assertEqual(imported["mainImage"], "robin.png")
        self.assertEqual(imported["settings"]["collection"], "Christmas")

        code, out = run_capture("inspect", batch_dir, "--preview", "--ledger", self.ledger)
        self.assertEqual(code, 0)
        insp = json.loads(out)
        preview_path = Path(insp["images"][0]["aiPreview"])
        self.assertTrue(preview_path.is_file())
        self.assertLessEqual(max(insp["images"][0]["aiPreviewSize"]), 1024)

    def test_comma_containing_groups_and_canonical_csv_roundtrip(self):
        d = self.root / "card-art"
        d.mkdir()
        solid_png(d / "art.png", size=(2400, 2400), speck=False)
        csv_in = self.root / "comma.csv"
        csv_in.write_text(
            "folder,title,description,tags,groupsOn,groupsOptional,defaultProduct,media,matureContent\n"
            'card-art,Cozy Pine Winter Card,A winter card.,"pine card, winter card, pine card",'
            '"Prints, Cards & Posters","Stickers & Magnets, Pouches, Laptop Skins & Sleeves",greeting card,digital art,no\n',
            encoding="utf-8",
        )
        code, _ = run_capture("import-csv", csv_in, "--root", self.root, "--ledger", self.ledger)
        self.assertEqual(code, 0)
        doc = json.loads((d / "listing.json").read_text(encoding="utf-8"))
        self.assertEqual(doc["tags"], ["pine card", "winter card"])
        self.assertEqual([(p["group"], p["status"]) for p in doc["products"]], [
            ("Prints, Cards & Posters", "on"),
            ("Stickers & Magnets", "optional"),
            ("Pouches, Laptop Skins & Sleeves", "optional"),
        ])
        self.assertEqual(doc["settings"]["defaultProduct"], "Greeting Card")
        self.assertEqual(doc["settings"]["media"], ["Digital Art"])
        self.assertEqual(doc["settings"]["matureContent"], "No")

    def test_blank_transparent_png_reports_error_without_crash(self):
        d = self.root / "blank-art"
        d.mkdir()
        Image.new("RGBA", (400, 400), (0, 0, 0, 0)).save(d / "blank.png")
        (d / "listing.json").write_text(json.dumps({
            "title": "Blank Test Transparent Image",
            "description": "Empty test canvas.",
            "tags": ["blank test", "empty canvas"],
            "mainImage": "blank.png",
            "products": [{"group": "Stickers & Magnets", "status": "on", "product": "Sticker"}],
            "settings": {"defaultProduct": "Sticker", "media": ["Digital Art"],
                         "visibility": "Anybody (public)", "matureContent": "No"},
        }), encoding="utf-8")
        code, out = run_capture("prepare", d, "--ledger", self.ledger, "--json")
        self.assertEqual(code, 1)
        res = json.loads(out)["results"][0]
        self.assertTrue(any("no solid artwork" in e for e in res["errors"]))

    def test_all_default_products_map_and_template_none_opts_out(self):
        groups = self.cfg["redbubble"]["productGroups"]
        for opt in self.cfg["redbubble"]["defaultProductOptions"]:
            if opt == "Optimized (recommended)":
                continue
            self.assertIsNotNone(kit.match_group(opt, opt, groups), f"Unmapped defaultProduct: {opt}")
        self.assertEqual(kit.match_group("Pin", "Pin", groups), "Pin Buttons")
        self.assertEqual(kit.match_group("Baseball ¾ Sleeve T-Shirt", "Baseball ¾ Sleeve T-Shirt", groups),
                         "Standard Print Clothing")
        self.assertIsNone(kit.match_group("Pine Tree Ornament", "Pine Tree Ornament", groups))

        (self.folder / "listing.json").write_text(json.dumps({
            "title": "Snowy Fox in a Knitted Scarf",
            "description": "Winter fox.",
            "tags": ["snowy fox", "winter fox"],
            "mainImage": "fox-main.png",
            "template": "none",
            "products": [{"group": "Stickers & Magnets", "status": "on", "product": "Sticker"}],
            "settings": {"defaultProduct": "Sticker", "media": ["Digital Art"],
                         "collection": "Christmas", "visibility": "Anybody (public)", "matureContent": "No"},
        }), encoding="utf-8")
        profile = self.root / "profile.json"
        profile.write_text(json.dumps({
            "collections": ["Christmas"],
            "templates": [{"id": "t1", "name": "T1", "workId": "186755451", "groups": ["Stickers & Magnets"]}],
        }), encoding="utf-8")
        code, out = run_capture("prepare", self.folder, "--ledger", self.ledger, "--profile", profile, "--json")
        self.assertEqual(code, 0)
        res = json.loads(out)["results"][0]
        self.assertIsNone(res["resolvedTemplate"])
        self.assertEqual(res["warnings"], [])

    def test_record_cross_folder_collision_and_stale_sheet_detection(self):
        other = self.root / "other-art"
        other.mkdir()
        solid_png(other / "other.png", size=(1500, 1500), speck=False)
        (other / "listing.json").write_text(json.dumps({
            "title": "Other Winter Bird Art",
            "description": "A winter bird.",
            "tags": ["winter bird", "cozy bird"],
            "mainImage": "other.png",
            "products": [{"group": "Stickers & Magnets", "status": "on", "product": "Sticker"}],
            "settings": {"defaultProduct": "Sticker", "media": ["Digital Art"],
                         "visibility": "Anybody (public)", "matureContent": "No"},
        }), encoding="utf-8")
        self.assertEqual(run("record", self.folder, "--work", "123456789", "--ledger", self.ledger), 0)
        # Re-recording same work ID for a DIFFERENT folder must fail (exit 1)
        self.assertEqual(run("record", other, "--work", "123456789", "--ledger", self.ledger), 1)

        # Prepare `other`, then touch its listing.json newer than upload-sheet.html -> status marks it stale
        self.assertEqual(run("prepare", other, "--ledger", self.ledger), 0)
        listing_path = other / "listing.json"
        doc = json.loads(listing_path.read_text(encoding="utf-8"))
        doc["title"] = "Updated Winter Bird Art"
        listing_path.write_text(json.dumps(doc), encoding="utf-8")
        future = (other / "upload-kit" / "upload-sheet.html").stat().st_mtime + 10
        os.utime(listing_path, (future, future))

        code, out = run_capture("status", "--root", self.root, "--ledger", self.ledger, "--json")
        self.assertEqual(code, 0)
        st = json.loads(out)
        other_entry = next(w for w in st["waitingForUpload"] if w["name"] == "other-art")
        self.assertEqual(other_entry["state"], "stale (re-run prepare)")

        csv_out = self.root / "fresh.csv"
        self.assertEqual(run("export-csv", "--root", self.root, "--ledger", self.ledger, "--out", csv_out), 0)
        self.assertIn("Updated Winter Bird Art", csv_out.read_text(encoding="utf-8-sig"))

    def test_clean_preserves_png_color_chunks_and_never_downgrades_dpi(self):
        out = self.root / "out-meta"
        out.mkdir()
        # Source with sRGB + gAMA chunks at 96 DPI and a stray speck
        src96 = self.root / "meta96.png"
        im = Image.new("RGBA", (400, 400), (0, 0, 0, 0))
        im.paste((180, 40, 40, 255), (100, 100, 300, 300))
        im.putpixel((10, 10), (0, 0, 0, 2))
        pnginfo = PngImagePlugin.PngInfo()
        pnginfo.add(b"sRGB", b"\x00")
        pnginfo.add(b"gAMA", b"\x00\x00\xb1\x8f")
        im.save(src96, format="PNG", pnginfo=pnginfo, dpi=(96, 96))

        info = kit.analyze_image(src96, "Main", "main", out, self.cfg, kit.Report(), sticker=False)
        cleaned = Path(info["cleanedFile"])
        with Image.open(cleaned) as chk:
            self.assertEqual(chk.size, (400, 400))
            self.assertEqual(chk.mode, "RGBA")
            self.assertEqual(chk.info.get("srgb"), 0)
            self.assertAlmostEqual(chk.info.get("gamma", 0), 0.45455, places=4)
            self.assertEqual(round(chk.info["dpi"][0]), 300)

        # Source at 600 DPI must NOT be downgraded to 300 DPI
        src600 = self.root / "meta600.png"
        im.save(src600, format="PNG", pnginfo=pnginfo, dpi=(600, 600))
        info600 = kit.analyze_image(src600, "Main", "main600", out, self.cfg, kit.Report(), sticker=False)
        with Image.open(info600["cleanedFile"]) as chk600:
            self.assertEqual(round(chk600.info["dpi"][0]), 600)

    def test_rework_preserves_native_pixels_chunks_and_blocks_downscale(self):
        src = self.root / "tight-art.png"
        im = Image.new("RGBA", (1000, 1000), (0, 0, 0, 0))
        # Off-center 860x800 artwork right near the right edge, plus stray speck
        im.paste((30, 120, 200, 255), (130, 100, 990, 900))
        im.putpixel((15, 15), (0, 0, 0, 2))
        pnginfo = PngImagePlugin.PngInfo()
        pnginfo.add(b"sRGB", b"\x00")
        pnginfo.add(b"gAMA", b"\x00\x00\xb1\x8f")
        im.save(src, format="PNG", pnginfo=pnginfo, dpi=(96, 96))

        out_png = self.root / "tight-art-fixed.png"
        code, out = run_capture("rework", src, "--clean", "--center", "--margin", "10", "--out", out_png, "--json")
        self.assertEqual(code, 0)
        res = json.loads(out)
        self.assertFalse(res["artworkResampled"])  # 1:1 native pixels preserved!
        self.assertGreaterEqual(res["outputSize"][0], 1000)
        self.assertEqual(res["outputSize"][0], res["outputSize"][1])  # stayed square
        self.assertEqual(res["outputDpi"], [300, 300])
        self.assertEqual(res["removedStrayPixels"], 1)
        self.assertIn("sRGB", res["preservedChunks"])
        self.assertIn("gAMA", res["preservedChunks"])
        self.assertGreaterEqual(res["margins"]["left"] / res["outputSize"][0], 0.099)
        self.assertAlmostEqual(res["margins"]["left"], res["margins"]["right"], delta=1)

        # Default output path auto-updates WxH in filename when canvas expands
        named = self.root / "named-1000x1000.png"
        im.save(named, format="PNG", pnginfo=pnginfo, dpi=(96, 96))
        code, out = run_capture("rework", named, "--clean", "--center", "--margin", "10", "--json")
        self.assertEqual(code, 0)
        auto_res = json.loads(out)
        expected_w, expected_h = auto_res["outputSize"]
        self.assertTrue(Path(auto_res["output"]).name.endswith(f"-{expected_w}x{expected_h}-reworked.png"))

        # Downscale without --allow-downscale MUST be refused
        code, _ = run_capture("rework", src, "--size", "500x500", "--out", self.root / "small.png", "--json")
        self.assertEqual(code, 2)
        self.assertFalse((self.root / "small.png").exists())

        # Explicit --allow-downscale succeeds and preserves 300 DPI + chunks
        code, out = run_capture("rework", src, "--size", "500x500", "--allow-downscale",
                                "--out", self.root / "small.png", "--json")
        self.assertEqual(code, 0)
        self.assertEqual(json.loads(out)["outputSize"], [500, 500])

        # Reworking a preview thumbnail MUST be refused
        prev_dir = self.root / "upload-kit"
        prev_dir.mkdir()
        solid_png(prev_dir / "preview-main.png", size=(500, 500), speck=False)
        code, _ = run_capture("rework", prev_dir / "preview-main.png", "--dpi", "300", "--json")
        self.assertEqual(code, 2)

    def test_prepare_flags_resolution_loss_and_preview_source(self):
        d = self.root / "res-guard"
        d.mkdir()
        # 1) Filename claims 5000x5000 but file is 1024x1024 -> ERROR
        solid_png(d / "art-5000x5000.png", size=(1024, 1024), speck=False)
        (d / "listing.json").write_text(json.dumps({
            "title": "Resolution Guard Test Artwork",
            "description": "Testing resolution regression guards.",
            "tags": ["winter art", "cozy illustration"],
            "mainImage": "art-5000x5000.png",
            "products": [{"group": "Stickers & Magnets", "status": "on", "product": "Sticker"}],
            "settings": {"defaultProduct": "Sticker", "media": ["Digital Art"],
                         "visibility": "Anybody (public)", "matureContent": "No"},
        }), encoding="utf-8")
        code, out = run_capture("prepare", d, "--ledger", self.ledger, "--json")
        self.assertEqual(code, 1)
        self.assertTrue(any("Resolution loss detected" in e for e in json.loads(out)["results"][0]["errors"]))

        # 2) Valid 1600x1600 prepare followed by accidental shrink to 800x800 -> ERROR
        d2 = self.root / "res-regress"
        d2.mkdir()
        solid_png(d2 / "design.png", size=(1600, 1600), speck=False)
        (d2 / "listing.json").write_text(json.dumps({
            "title": "Regression Guard Test Artwork",
            "description": "Testing previous QA regression check.",
            "tags": ["winter art", "cozy illustration"],
            "mainImage": "design.png",
            "products": [{"group": "Stickers & Magnets", "status": "on", "product": "Sticker"}],
            "settings": {"defaultProduct": "Sticker", "media": ["Digital Art"],
                         "visibility": "Anybody (public)", "matureContent": "No"},
        }), encoding="utf-8")
        self.assertEqual(run("prepare", d2, "--ledger", self.ledger), 0)
        solid_png(d2 / "design.png", size=(800, 800), speck=False)
        code, out = run_capture("prepare", d2, "--ledger", self.ledger, "--json")
        self.assertEqual(code, 1)
        self.assertTrue(any("Resolution dropped after rework" in e for e in json.loads(out)["results"][0]["errors"]))

        # 3) Listing pointing at upload-kit/preview-main.png -> ERROR
        (d2 / "listing.json").write_text(json.dumps({
            "title": "Preview Source Guard Artwork",
            "description": "Testing preview rejection.",
            "tags": ["winter art", "cozy illustration"],
            "mainImage": "upload-kit/preview-main.png",
            "products": [{"group": "Stickers & Magnets", "status": "on", "product": "Sticker"}],
            "settings": {"defaultProduct": "Sticker", "media": ["Digital Art"],
                         "visibility": "Anybody (public)", "matureContent": "No"},
        }), encoding="utf-8")
        code, out = run_capture("prepare", d2, "--ledger", self.ledger, "--json")
        self.assertEqual(code, 1)
        self.assertTrue(any("downscaled preview thumbnail" in e for e in json.loads(out)["results"][0]["errors"]))


if __name__ == "__main__":
    unittest.main()
