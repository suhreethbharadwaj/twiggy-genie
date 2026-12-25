
import json
import csv
from pathlib import Path
from collections import Counter

BASE = Path("dataset")

def load_json(name):
    with open(BASE / name, encoding="utf-8") as f:
        return json.load(f)

def load_csv(name):
    with open(BASE / name, encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))

restaurants = load_json("restaurants.json")
dishes = load_json("dishes.json")
intents = load_json("intents.json")

restaurant_csv = load_csv("restaurants.csv")
dish_csv = load_csv("dishes.csv")

restaurant_ids = [r["id"] for r in restaurants]
dish_ids = [d["id"] for d in dishes]

counts = Counter(d["restaurant_id"] for d in dishes)

print("\n===== DATASET VALIDATION =====")

print("Restaurants:", len(restaurants))
print("Restaurant CSV:", len(restaurant_csv))
print("Dishes:", len(dishes))
print("Dish CSV:", len(dish_csv))
print("Intents:", len(intents))

print("\n===== ID VALIDATION =====")
print("Duplicate restaurant IDs:", len(restaurant_ids) - len(set(restaurant_ids)))
print("Duplicate dish IDs:", len(dish_ids) - len(set(dish_ids)))

restaurant_set = set(restaurant_ids)

missing_restaurants = [
    d["restaurant_id"] for d in dishes
    if d["restaurant_id"] not in restaurant_set
]

print("Dishes with invalid restaurant IDs:", len(missing_restaurants))

print("\n===== DISH DISTRIBUTION =====")
print("Restaurants without dishes:", sum(1 for r in restaurant_ids if counts[r] == 0))
print("Restaurants with exactly 25 dishes:", sum(1 for r in restaurant_ids if counts[r] == 25))
print("Restaurants with unexpected dish counts:", sum(1 for r in restaurant_ids if counts[r] != 25))

print("\n===== DIET VALIDATION =====")
print("Invalid veg_type values:", sum(
    d["veg_type"] not in ["veg", "egg", "nonveg"] for d in dishes
))

print("Invalid spice levels:", sum(
    not isinstance(d["spice_level"], int) or not 1 <= d["spice_level"] <= 5
    for d in dishes
))

print("\n===== DATA QUALITY =====")
print("Restaurants missing IDs:", sum(not r.get("id") for r in restaurants))
print("Dishes missing IDs:", sum(not d.get("id") for d in dishes))

print("\n===== CSV / JSON ID COMPARISON =====")
print("Restaurant IDs match:", set(restaurant_ids) == {r["id"] for r in restaurant_csv})
print("Dish IDs match:", set(dish_ids) == {d["id"] for d in dish_csv})

print("\n===== INTENT VALIDATION =====")
print("Unique intent IDs:", len({i["id"] for i in intents}))
print("Intents with missing text:", sum(not i.get("text") for i in intents))
print("Intents with missing expectations:", sum(not i.get("expect") for i in intents))

print("\n===== VALIDATION COMPLETED =====")
