import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from PIL import Image

import daily_batch as batch


class BatchLocalizationTests(unittest.TestCase):
    def test_english_default_tags_are_separate_from_artwork_language_tags(self):
        date = "2026-12-28"
        entry = {
            "image": "01-spring-lantern.png",
            "title": "Spring Lantern Illustration",
            "description": "A red lantern with gold lettering.",
            "tags": ["red lantern", "spring lantern illustration"],
        }
        copies = {
            "de": {"title": "Rote Laterne", "description": "Eine rote Laterne.", "tags": ["rote laterne"]},
            "fr": {"title": "Lanterne rouge", "description": "Une lanterne rouge.", "tags": ["lanterne rouge"]},
            "es": {"title": "Farol rojo", "description": "Un farol rojo.", "tags": ["farol rojo"]},
            "zh": {"title": "春日灯笼", "description": "印有金色文字的红灯笼。", "tags": ["红灯笼", "春日灯笼插画"]},
        }
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / "listing-localizations.json"
            path.write_text(json.dumps({"date": date, "entries": [
                {"image": entry["image"], "artworkLanguages": ["zh"], **copies},
            ]}, ensure_ascii=False), encoding="utf-8")
            listings, translations = batch.load_listing_copy(path, date, [entry])

        self.assertEqual(listings[0]["tags"], entry["tags"])
        self.assertIn(copies["zh"]["title"], listings[0]["title"])
        self.assertIn(copies["zh"]["description"], listings[0]["description"])
        self.assertEqual({row[1]: row[4] for row in translations},
                         {lang: ", ".join(copy["tags"]) for lang, copy in copies.items()})


class BatchImageFormatTests(unittest.TestCase):
    def test_pattern_jpg_requires_rgb_full_bleed_and_correct_encoding(self):
        with tempfile.TemporaryDirectory() as temp, patch.multiple(
            batch, SIDE=50, FULL_BLEED_MIN_SHORT_EDGE=35
        ):
            path = Path(temp) / "pattern.jpg"
            Image.new("RGB", (35, 50), "navy").save(path)
            self.assertEqual(batch.validate_artwork_image(path, "seamless"), batch.kit.sha256_file(path))
            with self.assertRaisesRegex(ValueError, "JPG is supported for seamless patterns"):
                batch.validate_artwork_image(path, "print")

            for mode, size, encoding in (
                ("L", (35, 50), "JPEG"),
                ("RGB", (34, 50), "JPEG"),
                ("RGB", (35, 49), "JPEG"),
                ("RGB", (35, 50), "PNG"),
            ):
                with self.subTest(mode=mode, size=size, encoding=encoding):
                    Image.new(mode, size).save(path, format=encoding)
                    with self.assertRaisesRegex(ValueError, "RGB JPG"):
                        batch.validate_artwork_image(path, "seamless")

    def test_legacy_seamless_png_and_cutout_png(self):
        with tempfile.TemporaryDirectory() as temp, patch.multiple(
            batch, SIDE=50, FULL_BLEED_MIN_SHORT_EDGE=35
        ):
            folder = Path(temp)
            pattern = folder / "pattern.png"
            Image.new("RGB", (35, 50), "navy").save(pattern)
            self.assertEqual(batch.validate_artwork_image(pattern, "seamless"), batch.kit.sha256_file(pattern))

            cutout = folder / "cutout.png"
            image = Image.new("RGBA", (50, 50))
            image.paste((29, 80, 120, 255), (6, 6, 44, 44))
            image.save(cutout)
            self.assertEqual(batch.validate_png(cutout, "sticker"), batch.kit.sha256_file(cutout))

    def test_mixed_plan_accepts_jpg_only_for_seamless_formats(self):
        date = "2026-12-25"
        entries = [
            dict(image="01-river-reeds.jpg", productFormat="seamless", leadProduct="Journal",
                 title="River reeds", topic="Water plants", description="Tall reeds line a river.",
                 prompt="A repeat of long green river reeds", tags=["reeds"]),
            dict(image="02-night-moth.png", productFormat="sticker", leadProduct="Sticker",
                 title="Night moth", topic="Moth wings", description="A moth opens its dark wings.",
                 prompt="Moth with patterned wings", tags=["moth"]),
        ]
        with tempfile.TemporaryDirectory() as temp, patch.object(batch, "COUNT", len(entries)), patch.object(
            batch, "_collect_existing_works", return_value=(set(), set(), set())
        ):
            path = Path(temp) / "plan.json"
            path.write_text(json.dumps(dict(date=date, entries=entries)), encoding="utf-8")
            self.assertEqual(batch.load_plan(path, date), entries)

            plan = dict(date=date, entries=entries, productMix={"seamless": 1, "sticker": 1})
            path.write_text(json.dumps(plan), encoding="utf-8")
            self.assertEqual(batch.load_plan(path, date), entries)

            path.write_text(json.dumps(dict(plan, productMix={"sticker": 2})), encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "do not match the declared productMix"):
                batch.load_plan(path, date)

            entries[0]["image"] = "01-river-reeds.png"
            path.write_text(json.dumps(plan), encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "numbered, plain JPG filename"):
                batch.load_plan(path, date)

            path.write_text(json.dumps(dict(date=date, entries=entries)), encoding="utf-8")
            self.assertEqual(batch.load_plan(path, date), entries)

            entries[1]["image"] = "02-night-moth.jpg"
            path.write_text(json.dumps(dict(date=date, entries=entries)), encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "numbered, plain PNG filename"):
                batch.load_plan(path, date)


class PatternCropReviewTests(unittest.TestCase):
    def test_cover_approval_needs_saved_proofs_for_the_current_export(self):
        entry = {"image": "01-river-reeds.jpg", "productFormat": "seamless", "leadProduct": "Journal"}
        current = {entry["image"]: ("current-sha", "dhash")}
        date = "2026-12-30"
        with tempfile.TemporaryDirectory() as temp:
            state = Path(temp)
            receipt = state / batch.PATTERN_CROP_REVIEW_FILENAME
            with self.assertRaisesRegex(ValueError, "Complete the pattern layout"):
                batch.validate_pattern_crop_review(state, date, [entry], current)

            qa = state / "qa"
            qa.mkdir()
            record = {"image": entry["image"], "leadProduct": entry["leadProduct"],
                      "approved": True, "sha256": "previous-sha"}
            for field in ("layoutProof", "repeatProof", "coverProof"):
                proof = qa / f"{field}.png"
                Image.new("RGB", (8, 8), "navy").save(proof)
                record[field] = proof.relative_to(state).as_posix()
            receipt.write_text(json.dumps({"date": date, "entries": [record]}), encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "approve the exact final JPG"):
                batch.validate_pattern_crop_review(state, date, [entry], current)

            record["sha256"] = current[entry["image"]][0]
            receipt.write_text(json.dumps({"date": date, "entries": [record]}), encoding="utf-8")
            batch.validate_pattern_crop_review(state, date, [entry], current)
            (state / record["coverProof"]).unlink()
            with self.assertRaisesRegex(ValueError, "coverProof must point to a saved file"):
                batch.validate_pattern_crop_review(state, date, [entry], current)

    def test_apparel_stickers_and_legacy_pngs_have_no_cover_receipt_requirement(self):
        entries = [
            {"image": "01-moth.png", "productFormat": "sticker"},
            {"image": "02-reeds.png", "productFormat": "seamless"},
        ]
        with tempfile.TemporaryDirectory() as temp:
            batch.validate_pattern_crop_review(Path(temp), "2026-12-30", entries, {})


class BatchRootTests(unittest.TestCase):
    def test_configured_batch_root_uses_registry_path_and_supports_legacy_checkouts(self):
        account = "EarthlyGlamour"
        with tempfile.TemporaryDirectory() as temp:
            workspace = Path(temp) / "workspace"
            project = workspace / "Redbubble"
            archive_root = project / "artworks-archive"
            legacy_root = project / "DailyBatches"
            registry_path = archive_root / account / "repos.json"
            registry_path.parent.mkdir(parents=True)
            expected = workspace / "POD" / "EarthlyGlamour_PodAssets_1" / "DailyBatches"
            registry = {"repos": [{"name": "active-shard", "localFolder": "POD/EarthlyGlamour_PodAssets_2"}]}
            with patch.object(batch.kit, "WORKSPACE_ROOT", project), patch.multiple(
                batch, ARCHIVE_ROOT=archive_root, DEFAULT_ROOT=legacy_root
            ):
                self.assertEqual(batch.configured_batch_root(account), legacy_root)

                registry_path.write_text(json.dumps(registry), encoding="utf-8")
                self.assertEqual(batch.configured_batch_root(account), legacy_root)

                registry["dailyBatchRoot"] = "POD/EarthlyGlamour_PodAssets_1/DailyBatches"
                registry_path.write_text(json.dumps(registry), encoding="utf-8")
                self.assertEqual(batch.configured_batch_root(account), expected.resolve())

    def test_configured_batch_root_rejects_paths_outside_workspace(self):
        account = "SutharWorks"
        with tempfile.TemporaryDirectory() as temp:
            project = Path(temp) / "workspace" / "Redbubble"
            archive_root = project / "artworks-archive"
            registry_path = archive_root / account / "repos.json"
            registry_path.parent.mkdir(parents=True)
            registry_path.write_text(
                json.dumps({"dailyBatchRoot": "../outside/DailyBatches", "repos": []}), encoding="utf-8"
            )
            with patch.object(batch.kit, "WORKSPACE_ROOT", project), patch.object(
                batch, "ARCHIVE_ROOT", archive_root
            ), self.assertRaisesRegex(ValueError, "dailyBatchRoot must point inside the workspace"):
                batch.configured_batch_root(account)


class BatchCatalogFormatTests(unittest.TestCase):
    def test_pattern_replacement_excludes_only_its_own_previous_export(self):
        date = "2026-12-25"
        previous = dict(date=date, image="01-Forest-Reeds.png")
        prior_date = dict(date="2026-12-24", image="01-forest-reeds.png")
        other_art = dict(date=date, image="02-mountain-art.png")
        catalogs = {
            "EarthlyGlamour": {"items": [prior_date, previous, other_art]},
            "SutharWorks": {"items": [previous]},
        }
        with patch.object(batch, "load_visual_catalog", side_effect=catalogs.__getitem__):
            peers = list(batch.prior_catalog_items("EarthlyGlamour", date, {"01-forest-reeds.jpg"}))
        self.assertCountEqual(peers, [
            ("EarthlyGlamour", prior_date), ("EarthlyGlamour", other_art), ("SutharWorks", previous),
        ])

    def test_pattern_replacement_updates_the_existing_record_and_shard(self):
        date = "2026-12-25"
        name = "01-river-reeds.jpg"
        old = dict(date=date, image="01-river-reeds.png", repo="previous-shard")
        other_art = dict(date=date, image="02-mountain-art.png", repo="previous-shard")
        catalog = {"items": [old, other_art]}
        registry = {"repos": [dict(name="previous-shard", localFolder="POD/nonmatching-shard")]}
        entry = dict(image=name, title="River reeds", topic="Water plants", description="A repeat", tags=["reeds"])
        with tempfile.TemporaryDirectory() as temp, patch.object(
            batch, "load_visual_catalog", return_value=catalog
        ), patch.object(batch, "load_shard_registry", return_value=registry), patch.object(
            batch, "_write_catalog"
        ) as write_catalog:
            batch.update_visual_catalog(date, Path(temp), [entry], fingerprints={name: ("sha", "dhash")})

        self.assertEqual([item["image"] for item in catalog["items"]], [other_art["image"], name])
        updated = catalog["items"][-1]
        self.assertEqual(updated["repo"], old["repo"])
        self.assertEqual(updated["sha256"], "sha")
        self.assertEqual(write_catalog.call_args.kwargs["registered_repo"], old["repo"])

    def test_sync_catalog_uses_each_dates_backing_archive(self):
        account = "SutharWorks"
        first_date, linked_date = "2026-12-25", "2026-12-26"
        names = [f"{account}_PodAssets_1", f"{account}_PodAssets_2"]
        registry = {"repos": [{"name": name, "localFolder": f"POD/{name}"} for name in names]}
        with tempfile.TemporaryDirectory() as temp:
            workspace = Path(temp)
            batches_root = workspace / "POD" / names[0] / "DailyBatches"
            linked_folder = batches_root / linked_date
            backing_folder = workspace / "POD" / names[1] / "DailyBatches" / linked_date
            backing_folder.mkdir(parents=True)
            for date, slug in [(first_date, "river-reeds"), (linked_date, "night-moth")]:
                dated_folder = batches_root / date
                dated_folder.mkdir(parents=True)
                image = f"01-{slug}.png"
                Image.new("RGBA", (24, 24), "navy").save(dated_folder / image)
                plan_dir = batches_root / ".work" / date
                plan_dir.mkdir(parents=True)
                plan = {"entries": [
                    {"image": image, "title": slug, "topic": slug, "description": slug, "tags": [slug]},
                ]}
                (plan_dir / "plan.json").write_text(json.dumps(plan), encoding="utf-8")

            resolve_path = Path.resolve

            def resolve_backing_path(path, *args, **kwargs):
                return resolve_path(backing_folder if path == linked_folder else path, *args, **kwargs)

            with patch.object(Path, "resolve", resolve_backing_path), patch.object(
                batch.kit, "WORKSPACE_ROOT", workspace / "Redbubble"
            ), patch.object(batch, "load_visual_catalog", return_value={"items": []}), patch.object(
                batch, "load_shard_registry", return_value=registry
            ), patch.object(batch, "_write_catalog") as write_catalog:
                self.assertEqual(batch.sync_catalog_from_batches(batches_root, account), 2)

            write_catalog.assert_called_once()
            catalog, updated_account = write_catalog.call_args.args
            self.assertEqual(updated_account, account)
            self.assertEqual([(item["date"], item["repo"]) for item in catalog["items"]],
                             [(first_date, names[0]), (linked_date, names[1])])


if __name__ == "__main__":
    unittest.main()
