"""Example entries for the catalog: handling equipment to pair with the storage systems, and the typical aisle and load
of the racking templates. The figures are indicative orders of magnitude, not those of a maker's model: a manager replaces
an example by the real model (its name, its data sheet, its price) once the client has given them."""

EQUIPMENT_CATEGORY = "Material Handling Equipment"
ROBOT_CATEGORY = "Automation – Vehicles and Robots"
NOTE = (
    "Example entry with indicative figures, to show how equipment is compared with a storage system. "
    "Replace it with the real model and its data sheet."
)

# name, category, tagline, [(spec, value, unit)]
EQUIPMENT = [
    (
        "Reach truck",
        EQUIPMENT_CATEGORY,
        "For high pallet racking in aisles of about 2.8 to 3 m",
        [("Lift height", "12", "m"), ("Min aisle width", "2.8", "m"), ("Load capacity", "1600", "kg"), ("Price", "48000", "CAD")],
    ),
    (
        "Counterbalance forklift",
        EQUIPMENT_CATEGORY,
        "Versatile truck for docks and low racking, needs wide aisles",
        [("Lift height", "6", "m"), ("Min aisle width", "4.2", "m"), ("Load capacity", "3000", "kg"), ("Price", "32000", "CAD")],
    ),
    (
        "Very narrow aisle (VNA) truck",
        EQUIPMENT_CATEGORY,
        "Man-up truck guided in aisles under 2 m, for the highest narrow-aisle racking",
        [("Lift height", "13", "m"), ("Min aisle width", "1.9", "m"), ("Load capacity", "1500", "kg"), ("Price", "125000", "CAD")],
    ),
    (
        "Order picker",
        EQUIPMENT_CATEGORY,
        "Operator rises with the load to pick cases and pallets at height",
        [("Lift height", "10", "m"), ("Min aisle width", "1.9", "m"), ("Load capacity", "1000", "kg"), ("Price", "58000", "CAD")],
    ),
    (
        "Pallet stacker",
        EQUIPMENT_CATEGORY,
        "Walk-behind or ride-on stacker for low racking and small warehouses",
        [("Lift height", "5", "m"), ("Min aisle width", "2.4", "m"), ("Load capacity", "1200", "kg"), ("Price", "14000", "CAD")],
    ),
    (
        "Autonomous forklift (AGV)",
        ROBOT_CATEGORY,
        "Driverless pallet truck that stores and retrieves without an operator",
        [("Lift height", "8", "m"), ("Min aisle width", "2.9", "m"), ("Load capacity", "1500", "kg"), ("Price", "145000", "CAD")],
    ),
]

# What the racking templates give: the aisle a truck has to work in, and the load of a pallet position.
# A storage system with its figures and a 3D model, to show what the page of a system looks like (specs, the machines
# that fit it, the model that turns and comes apart). The model is a glTF with named parts, shipped with the application
# (public/examples, made by scripts/make_rack_glb.mjs).
STORAGE = (
    "Selective pallet rack (example)",
    "Storage Systems",
    "Direct access to every pallet, served by reach trucks in aisles of about 3.4 m",
    [
        ("Max storage height", "6", "m"),
        ("Aisle width", "3.4", "m"),
        ("Load capacity", "1000", "kg"),
        ("Automation level", "Manual", ""),
        ("Product type", "Pallet", ""),
    ],
    "/examples/pallet-rack.glb",
)

RACKING = {
    "selective pallet racking": ("3.4", "1000"),
    "double-deep racking": ("3.6", "1000"),
    "vna racking (very narrow aisle)": ("1.8", "1000"),
    "drive-in / drive-through racking": ("3.2", "1000"),
    "push-back racking": ("3.4", "1000"),
    "pallet flow (gravity) racking": ("3.4", "1000"),
    "mobile pallet racking": ("3.4", "1000"),
}


def racking_attributes(name: str) -> list[dict]:
    found = RACKING.get(name.casefold())
    if not found:
        return []
    aisle, load = found
    return [
        {"label": "Aisle width", "value": aisle, "unit": "m"},
        {"label": "Load capacity", "value": load, "unit": "kg"},
    ]
