
import json
import csv
from pathlib import Path
from collections import Counter

DATASET = Path("dataset")

FILES = [
    "restaurants.json",
    "restaurants.csv",
    "dishes.json",
    "dishes.csv",
    "intents.json"
]

def inspect_json(path):
    print(f"\n{'='*60}")
    print(f"FILE: {path.name}")
    print('='*60)

    with path.open("r", encoding="utf-8") as file:
        data = json.load(file)

    print("Data type:", type(data).__name__)

    if isinstance(data, list):
        print("Total records:", len(data))
        if data and isinstance(data[0], dict):
            print("Fields:", list(data[0].keys()))
            print("\nFirst record:")
            print(json.dumps(data[0], indent=2, ensure_ascii=False))
        elif data:
            print("First item:", data[0])

    elif isinstance(data, dict):
        print("Top-level keys:", list(data.keys()))
        print("\nPreview:")
        print(json.dumps(data, indent=2, ensure_ascii=False)[:3000])

def inspect_csv(path):
    print(f"\n{'='*60}")
    print(f"FILE: {path.name}")
    print('='*60)

    with path.open("r", encoding="utf-8-sig", newline="") as file:
        reader = csv.DictReader(file)
        rows = list(reader)

    print("Total records:", len(rows))
    print("Columns:", reader.fieldnames)

    if rows:
        print("\nFirst record:")
        print(json.dumps(rows[0], indent=2, ensure_ascii=False))

        print("\nMissing values:")
        for column in reader.fieldnames:
            missing = sum(
                1 for row in rows
                if not row.get(column) or not row[column].strip()
            )
            if missing:
                print(f"{column}: {missing}")

for filename in FILES:
    path = DATASET / filename

    if not path.exists():
        print(f"\nMISSING FILE: {path}")
        continue

    try:
        if path.suffix == ".json":
            inspect_json(path)
        elif path.suffix == ".csv":
            inspect_csv(path)
    except Exception as error:
        print(f"ERROR reading {filename}: {error}")

print("\n\nDATASET INSPECTION COMPLETED")
