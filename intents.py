
import json
from pathlib import Path

path = Path("dataset/intents.json")

with path.open("r", encoding="utf-8") as file:
    data = json.load(file)

print("DATA TYPE:", type(data).__name__)

if isinstance(data, list):
    print("TOTAL INTENTS:", len(data))
    print("\nFIRST 5 INTENTS:")
    for i, intent in enumerate(data[:5], 1):
        print(f"\n--- INTENT {i} ---")
        print(json.dumps(intent, indent=2, ensure_ascii=False))

elif isinstance(data, dict):
    print("TOP-LEVEL KEYS:", list(data.keys()))
    print("\nDATA PREVIEW:")
    print(json.dumps(data, indent=2, ensure_ascii=False)[:8000])
