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
        [("Lift height", "39", "ft"), ("Min aisle width", "9.2", "ft"), ("Load capacity", "1600", "kg"), ("Price", "48000", "CAD"), ("Equipment type", "Reach truck", ""), ("Unit loads handled", "Pallet", ""), ("Travel speed", "6.8", "mph")],
    ),
    (
        "Counterbalance forklift",
        EQUIPMENT_CATEGORY,
        "Versatile truck for docks and low racking, needs wide aisles",
        [("Lift height", "20", "ft"), ("Min aisle width", "13.8", "ft"), ("Load capacity", "3000", "kg"), ("Price", "32000", "CAD"), ("Equipment type", "Counterbalance forklift", ""), ("Unit loads handled", "Pallet, Case / carton", ""), ("Travel speed", "11.2", "mph")],
    ),
    (
        "Very narrow aisle (VNA) truck",
        EQUIPMENT_CATEGORY,
        "Man-up truck guided in aisles under 2 m, for the highest narrow-aisle racking",
        [("Lift height", "43", "ft"), ("Min aisle width", "6.2", "ft"), ("Load capacity", "1500", "kg"), ("Price", "125000", "CAD"), ("Equipment type", "VNA truck", ""), ("Unit loads handled", "Pallet", ""), ("Travel speed", "7.5", "mph")],
    ),
    (
        "Order picker",
        EQUIPMENT_CATEGORY,
        "Operator rises with the load to pick cases and pallets at height",
        [("Lift height", "33", "ft"), ("Min aisle width", "6.2", "ft"), ("Load capacity", "1000", "kg"), ("Price", "58000", "CAD"), ("Equipment type", "Order picker", ""), ("Unit loads handled", "Pallet, Case / carton, Tote / bin", ""), ("Travel speed", "7.5", "mph")],
    ),
    (
        "Pallet stacker",
        EQUIPMENT_CATEGORY,
        "Walk-behind or ride-on stacker for low racking and small warehouses",
        [("Lift height", "16", "ft"), ("Min aisle width", "7.9", "ft"), ("Load capacity", "1200", "kg"), ("Price", "14000", "CAD"), ("Equipment type", "Pallet stacker", ""), ("Unit loads handled", "Pallet", ""), ("Travel speed", "3.7", "mph")],
    ),
    (
        "Autonomous forklift (AGV)",
        ROBOT_CATEGORY,
        "Driverless pallet truck that stores and retrieves without an operator",
        [("Lift height", "26", "ft"), ("Min aisle width", "9.5", "ft"), ("Load capacity", "1500", "kg"), ("Price", "145000", "CAD"), ("Equipment type", "Autonomous forklift", ""), ("Unit loads handled", "Pallet", ""), ("Travel speed", "3.7", "mph")],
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
        ("Max storage height", "20", "ft"),
        ("Aisle width", "11.2", "ft"),
        ("Load capacity", "1000", "kg"),
        ("Automation level", "Manual", ""),
        ("Product type", "Pallet", ""),
        ("Compatible equipment", "Reach truck, Counterbalance forklift, Order picker, Pallet stacker, Autonomous forklift", ""),
    ],
    "/examples/pallet-rack.glb",
)

RACKING = {
    "selective pallet racking": ("11.2", "1000", "Reach truck, Counterbalance forklift, Order picker, Pallet stacker, Autonomous forklift"),
    "double-deep racking": ("11.8", "1000", "Reach truck, Autonomous forklift"),
    "vna racking (very narrow aisle)": ("5.9", "1000", "VNA truck, Autonomous forklift"),
    "drive-in / drive-through racking": ("10.5", "1000", "Counterbalance forklift, Reach truck"),
    "push-back racking": ("11.2", "1000", "Counterbalance forklift, Reach truck, Pallet stacker"),
    "pallet flow (gravity) racking": ("11.2", "1000", "Counterbalance forklift, Reach truck, Pallet stacker"),
    "mobile pallet racking": ("11.2", "1000", "Reach truck, Counterbalance forklift"),
}


def racking_attributes(name: str) -> list[dict]:
    found = RACKING.get(name.casefold())
    if not found:
        return []
    aisle, load, equipment = found
    return [
        {"label": "Aisle width", "value": aisle, "unit": "ft"},
        {"label": "Load capacity", "value": load, "unit": "kg"},
        # The machines that work with this system: the list the shop uses to show only the equipment that suits a system.
        {"label": "Compatible equipment", "value": equipment, "unit": ""},
    ]


def known_attributes(name: str) -> list[dict]:
    """Every specification the examples give to an entry of this name (equipment, the example rack, a racking template)."""
    key = name.casefold()
    for title, _family, _tagline, attributes, *_ in [*EQUIPMENT, STORAGE]:
        if title.casefold() == key:
            return [{"label": a, "value": v, "unit": u} for a, v, u in attributes]
    return racking_attributes(name)
