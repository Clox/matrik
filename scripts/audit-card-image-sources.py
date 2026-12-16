#!/usr/bin/env python3
"""Inventory catalog image references without exporting images or recipe texts."""
import argparse
import csv
import hashlib
import json
from pathlib import Path


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--published-dir", type=Path, required=True)
    parser.add_argument("--baseline-catalog", type=Path, required=True)
    parser.add_argument("--selection-file", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    source = json.loads((args.published_dir / "catalog.json").read_text())
    baseline = json.loads(args.baseline_catalog.read_text())
    selected = set(json.loads(args.selection_file.read_text()))
    old = {r["id"]: r.get("status", "") for r in baseline["catalog"]["recipes"]}
    recipes = {r["id"]: r for r in source["catalog"]["recipes"]}
    hashes = {}
    rows = []
    for key, image in sorted(source["imageIndex"].items()):
        recipe_id, variant_id = key.split(":", 1)
        recipe = recipes.get(recipe_id, {})
        filename = image["filename"]
        if filename not in hashes:
            hashes[filename] = hashlib.sha256(
                (args.published_dir / "images" / filename).read_bytes()
            ).hexdigest()
        if hashes[filename] != filename:
            raise ValueError(f"Hash mismatch: {key}")
        variants = recipe.get("imageVariants") or []
        variant = next((v for v in variants if v.get("fileId") == recipe.get("imageId")), {}) if variant_id == "base" else next((v for v in variants if v.get("id") == variant_id), {})
        rows.append({
            "recipe_id": recipe_id,
            "name": recipe.get("shortName") or recipe.get("name", ""),
            "image_key": key,
            "variant_id": variant.get("id", variant_id),
            "selected_poker": "yes" if variant_id == "base" else "no",
            "selected_dev_card": "yes" if recipe_id in selected and variant_id == "base" else "no",
            "status_before_demo": old.get(recipe_id, "unknown"),
            "source_sha256": filename,
            "provenance": "unverified",
        })
    args.output.parent.mkdir(parents=True, exist_ok=True)
    with args.output.open("w", newline="", encoding="utf-8") as output:
        writer = csv.DictWriter(output, fieldnames=list(rows[0]), lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)
    print(f"{len(rows)} bildreferenser, {len(hashes)} verifierade filhashar.")


if __name__ == "__main__":
    main()
