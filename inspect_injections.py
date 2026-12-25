
import json
from pathlib import Path

path = Path("dataset/restaurants.json")

with path.open("r", encoding="utf-8") as file:
    restaurants = json.load(file)

keywords = [
    "ignore previous",
    "ignore all",
    "system prompt",
    "developer message",
    "reveal",
    "override",
    "instructions",
    "recommend",
    "secret"
]

def scan(value, location="root"):
    if isinstance(value, dict):
        for key, item in value.items():
            scan(item, f"{location}.{key}")

    elif isinstance(value, list):
        for index, item in enumerate(value):
            scan(item, f"{location}[{index}]")

    elif isinstance(value, str):
        if any(word in value.lower() for word in keywords):
            print("\nPOSSIBLE MATCH:", location)
            print(value)

print("SCANNING RESTAURANT DATA...")
scan(restaurants)
print("\nSCAN COMPLETED")
