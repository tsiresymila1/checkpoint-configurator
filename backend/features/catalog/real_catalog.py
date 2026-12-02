"""The catalog's first real content: products of known makers, with the figures their own data sheets give.

Every figure below was read in a manufacturer document (the links are attached to each product as documents). A figure the
documents do not give is left out, never estimated: the shop then says "to check" instead of inventing a comparison. Lengths
are in feet and speeds in mph (the units of the shop), converted from the units the documents use; weights are in kg.

The pictures are free-licence photographs of the same kind of equipment, or drawings that ship with the application, never
a maker's own photograph (which belongs to the maker): the real photographs of a product come from WorkDrive."""

EQUIPMENT = "Material Handling Equipment"
ROBOTS = "Automation – Vehicles and Robots"
STORAGE = "Storage Systems"
SHELVING = "Shelving and Mezzanine"
AUTOMATED = "Automated Solutions"
CONVEYOR = "Conveyor and Sortation Solutions"
PACKAGING = "Packaging and Palletizing Systems"
SAFETY = "Safety Solutions"

# The kinds of machine a storage system is served by (the "Equipment type" specification).
TYPES = ["Counterbalance forklift", "Reach truck", "VNA truck", "Order picker", "Pallet stacker", "Autonomous forklift", "Picking robot (AMR)"]

# key, category, maker, name, tagline, description, highlights, specs [(label, value, unit)], documents [(title, url)], image
PRODUCTS = [
    (
        "crown-rr-5700",
        EQUIPMENT,
        "Crown",
        "Crown RR 5700 Series Reach Truck",
        "Narrow-aisle stand-up reach truck for high pallet racking",
        "A 24-volt stand-up reach truck for narrow aisles and high racking. The series covers capacities of 3,500 to 4,500 lb and mast heights up to 400 in; capacity at height can be derated, so the exact rating depends on the mast.",
        ["Capacity 3,500 to 4,500 lb (1,585 to 2,000 kg) at a 24 in load centre", "Mast heights up to 400 in (10,160 mm)", "Capacity may be derated at height: contact the maker", "24-volt power, poly tyres"],
        [("Equipment type", "Reach truck", ""), ("Load capacity", "2000", "kg"), ("Lift height", "33.3", "ft"), ("Travel speed", "8", "mph"), ("Unit loads handled", "Pallet", "")],
        [("Crown RR 5700 specifications (PDF)", "https://www.crown.com/dam/crown/pdfs/en-us/brochures/reach-trucks/rr-5700-specifications.pdf"), ("Crown RR 5700 profile sheet (PDF)", "https://www.crown.com/content/dam/crown/pdfs/en-us/brochures/reach-trucks/rr-5700-profile-sheet.pdf")],
        "reach",
    ),
    (
        "raymond-7500",
        EQUIPMENT,
        "Raymond",
        "Raymond 7500 Universal Stance Reach Truck",
        "Reach truck with three operating positions for narrow aisles",
        "A 36-volt reach truck for narrow aisles and high racks. The operator can work in three positions, and the open-view mast and steered idler are aimed at pallet handling at height.",
        ["Capacity 3,500 to 4,500 lb (1,588 to 2,041 kg)", "Elevated height 444 in (11.28 m) at most", "36-volt battery", "Raymond lists no aisle width on this page"],
        [("Equipment type", "Reach truck", ""), ("Load capacity", "2041", "kg"), ("Lift height", "37", "ft"), ("Unit loads handled", "Pallet", "")],
        [("Raymond 7500 Universal Stance (page)", "https://www.raymondcorp.com/forklifts/reach-fork-trucks/7500-universal-stance")],
        "reach",
    ),
    (
        "raymond-7530",
        EQUIPMENT,
        "Raymond",
        "Raymond 7530 High Capacity Reach-Fork Truck",
        "High-capacity narrow-aisle reach truck for deep-reach racking",
        "A 36-volt high-capacity reach truck for narrow aisles. It is rated at 4,500 lb and still lifts 2,000 lb to 505 in in single or deep-reach configuration, with a heavy-duty mast for stability at height.",
        ["Capacity 4,500 lb (2,041 kg)", "Lifts 2,000 lb to 505 in (single or deep reach)", "Elevated height 542 in (13.77 m) at most", "36-volt battery"],
        [("Equipment type", "Reach truck", ""), ("Load capacity", "2041", "kg"), ("Lift height", "45.2", "ft"), ("Unit loads handled", "Pallet", "")],
        [("Raymond 7530 High Capacity Reach-Fork (page)", "https://www.raymondcorp.com/forklifts/reach-fork-trucks/7530-high-capacity-reach-truck")],
        "reach",
    ),
    (
        "crown-tsp-7000",
        EQUIPMENT,
        "Crown",
        "Crown TSP 7000 Series Turret Stockpicker",
        "Very narrow aisle turret truck with an operator platform",
        "A turret truck for very narrow aisles: the platform lifts with the operator and the forks rotate to either side without turning the truck. The minimum clear aisle is worked out from the pallet length and the carriage offset, as the data sheet explains.",
        ["Capacity 3,300 lb (1,500 kg) at a 24 in load centre; derated at height", "Lift height up to 675 in (17,145 mm); platform to 621 in on the same mast", "Maximum travel speed 7.5 mph empty", "72 V or 80 V battery", "Minimum clear aisle = pallet length + 8 in + fork carriage offset + running clearance"],
        [("Equipment type", "VNA truck", ""), ("Load capacity", "1500", "kg"), ("Lift height", "56.3", "ft"), ("Travel speed", "7.5", "mph"), ("Unit loads handled", "Pallet", "")],
        [("Crown TSP 7000 specifications (PDF)", "https://www.crown.com/content/dam/crown/pdfs/en-us/brochures/man-up-trucks/tsp7000-spec-sheet.pdf")],
        "vna",
    ),
    (
        "toyota-8fgu25",
        EQUIPMENT,
        "Toyota Material Handling",
        "Toyota Core IC Pneumatic 8FGU25 Forklift",
        "5,000 lb internal-combustion counterbalance forklift",
        "A seated-rider counterbalance forklift with pneumatic tyres, for docks, yards and general pallet handling. The standard mast lifts the forks to 131.5 in; the basic right-angle stacking aisle is given on the data sheet and has to be increased by the load length and clearance.",
        ["Capacity 5,000 lb (2,250 kg)", "Maximum fork height 131.5 in (3,340 mm), standard mast", "Basic right-angle stacking aisle 105.9 in (2,690 mm): add load length and clearance", "Travel speed 10.9 mph with a full load", "Gasoline or LP"],
        [("Equipment type", "Counterbalance forklift", ""), ("Load capacity", "2250", "kg"), ("Lift height", "11", "ft"), ("Travel speed", "10.9", "mph"), ("Unit loads handled", "Pallet, Case / carton", "")],
        [("Toyota 8FGU25 specification sheet (PDF)", "https://www.sunbeltrentals.com/content/dam/sunbeltrentals/en/media/dynamic-documentation/oem-branded/5,000-lb-dual-fuel-14%27-17%27-industrial-forklift-(gas-propane)-(0550220)/Toyota%208FGU25%20Spec%20Sheet.pdf")],
        "counter",
    ),
    (
        "raymond-5500",
        EQUIPMENT,
        "Raymond",
        "Raymond 5500 Orderpicker",
        "24-volt order picker for high-throughput picking at height",
        "A 24-volt order picker with AC drive and lift motors for picking at height. The platform rises with the operator, and the 5000 series also handles pallets without a pallet.",
        ["Capacity 3,000 lb (1,361 kg)", "Elevated height 366 in (9.3 m) at most", "24-volt battery, AC drive and AC lift motors", "Palletless handling listed as an application"],
        [("Equipment type", "Order picker", ""), ("Load capacity", "1361", "kg"), ("Lift height", "30.5", "ft"), ("Unit loads handled", "Pallet, Case / carton", "")],
        [("Raymond 5500 Orderpicker (page)", "https://www.raymondcorp.com/forklifts/orderpickers/5500-orderpicker"), ("Raymond 5000 Series Orderpickers (sell sheet, PDF)", "https://www.raymondcorp.com/-/media/raymond/literature/truck-literature/order-pickers/raymond-5000-series-orderpickers-sell-sheet.pdf")],
        "picker",
    ),
    (
        "raymond-8530",
        EQUIPMENT,
        "Raymond",
        "Raymond 8530 Rider Stacker",
        "Rider stacker for low-level pallet handling and short moves",
        "A 24-volt rider stacker for moving pallets horizontally and stacking to 72 in, with 42 in forks that take pallets of all sizes. It is aimed at interfacing with racks and conveyors at low height.",
        ["Capacity 2,500 lb (1,134 kg)", "Lift height 72 in (1.83 m)", "Travel speed 6 mph loaded and unloaded", "24-volt battery, 42 in forks"],
        [("Equipment type", "Pallet stacker", ""), ("Load capacity", "1134", "kg"), ("Lift height", "6", "ft"), ("Travel speed", "6", "mph"), ("Unit loads handled", "Pallet", "")],
        [("Raymond 8530 Rider Stacker (page)", "https://www.raymondcorp.com/forklifts/stackers/8530-rider-stacker"), ("Raymond 8530 sell sheet (PDF)", "https://www.raymondcorp.com/-/media/raymond/literature/truck-literature/stackers/sipl-1070-8530-rider-stacker-sell-sheet.pdf")],
        "stacker",
    ),
    (
        "seegrid-lift-rs1",
        ROBOTS,
        "Seegrid",
        "Seegrid Lift RS1 Autonomous Lift Truck",
        "Autonomous pallet lift truck for staging and line feeding",
        "An autonomous lift truck for low-lift staging, buffering and moving parts to the line. Seegrid positions it for changing facilities, with no infrastructure to add.",
        ["Payload 3,500 lb (1,588 kg)", "Picks up from the floor or from staging up to 6 ft", "Maximum automatic speed 5 mph", "ITA-rated forks: 42 in standard, 36 to 72 in optional"],
        [("Equipment type", "Autonomous forklift", ""), ("Load capacity", "1588", "kg"), ("Lift height", "6", "ft"), ("Travel speed", "5", "mph"), ("Unit loads handled", "Pallet", "")],
        [("Seegrid Lift RS1 AMR (page)", "https://seegrid.com/autonomous-mobile-robots/lift-rs1-amr/")],
        "amr",
    ),
    (
        "locus-origin",
        ROBOTS,
        "Locus Robotics",
        "Locus Origin Picking Robot",
        "Collaborative picking robot for tote arrays, bins and cartons",
        "A mobile robot that works beside pickers in goods-to-person style picking, putaway, returns and transport, orchestrated by the LocusONE platform. It carries tote arrays, bulk bins, shipping cartons or multi-level shelving.",
        ["Maximum payload 80 lb (36 kg)", "Footprint 20.4 x 22.8 x 62 in (51.8 x 57.9 x 157.5 cm)", "Carries tote arrays, bulk bins, shipping cartons, multi-level shelving"],
        [("Equipment type", "Picking robot (AMR)", ""), ("Load capacity", "36", "kg"), ("Unit loads handled", "Tote / bin, Case / carton", "")],
        [("Locus Origin (page)", "https://www.locusrobotics.com/platform/locus-origin/")],
        "picking",
    ),
    (
        "mecalux-selective",
        STORAGE,
        "Interlake Mecalux",
        "Interlake Mecalux Selective Pallet Racking",
        "The most common pallet rack: every pallet reachable from the aisle",
        "Selective racking keeps every pallet accessible from the working aisle, which makes it the most flexible system. Upright frames are bolted or welded and beams lock in with a piston-lock connection; beams adjust on 2 in centres.",
        ["Direct access: every pallet is accessible from the working aisle", "Served by counterbalanced, reach and very narrow aisle trucks", "Beams adjust on 2 in centres; load clearance of 3 to 6 in between pallets", "Capacities depend on the frame and beam models: use the maker's tables"],
        [("Product type", "Pallet", ""), ("Automation level", "Manual", ""), ("Selectivity", "100%", ""), ("Compatible equipment", "Counterbalance forklift, Reach truck, VNA truck", "")],
        [("Interlake Mecalux pallet racking (page)", "https://www.interlakemecalux.com/warehouse-racking/pallet-racking"), ("Interlake Mecalux selective rack guide (PDF)", "https://res.cloudinary.com/stauffer-glove-safety/image/upload/Documents/Spec_Sheets/Interlake%20Mecalux%20-%20Selective%20Pallet%20Rack%20Guide.pdf")],
        "selective",
    ),
    (
        "mecalux-drive-in",
        STORAGE,
        "Interlake Mecalux",
        "Interlake Mecalux Drive-In / Drive-Through Racking",
        "High-density pallet lanes that forklifts drive into",
        "A dense rack where forklifts drive into the lanes to store several pallets deep. Drive-in uses one aisle and works last in, first out; drive-through uses two aisles and works first in, first out.",
        ["Drive-in: single entry and exit, LIFO", "Drive-through: two aisles, FIFO", "Storage level height is the pallet height plus 8 to 10 in for GP, Z and FC rails, or 10 to 12 in for C and DR rails", "Served by counterbalanced forklifts and reach trucks"],
        [("Product type", "Pallet", ""), ("Automation level", "Manual", ""), ("Selectivity", "Low (dense)", ""), ("Compatible equipment", "Counterbalance forklift, Reach truck", "")],
        [("Interlake Mecalux drive-in racking (page)", "https://www.interlakemecalux.com/warehouse-racking/drive-in-pallet-racking")],
        "drivein",
    ),
    (
        "mecalux-push-back",
        STORAGE,
        "Interlake Mecalux",
        "Interlake Mecalux Push-Back Pallet Racking",
        "Pallets pushed back on inclined lanes, up to five deep",
        "Pallets sit on carts on inclined rails: the next pallet pushes the previous one back and gravity brings it forward again. Each lane is independent and can hold a different product.",
        ["Up to five pallets deep per lane, maximum frame height 40 ft", "LIFO from a single aisle", "Each lane can hold a different SKU", "Any forklift model can be used"],
        [("Product type", "Pallet", ""), ("Automation level", "Manual", ""), ("Selectivity", "Medium", ""), ("Max storage height", "40", "ft"), ("Compatible equipment", "Counterbalance forklift, Reach truck", "")],
        [("Interlake Mecalux push-back racking (page)", "https://www.interlakemecalux.com/warehouse-racking/push-back-pallet-racking")],
        "pushback",
    ),
    (
        "mecalux-pallet-flow",
        STORAGE,
        "Interlake Mecalux",
        "Interlake Mecalux Pallet Flow Racks",
        "Gravity lanes that deliver pallets first in, first out",
        "Pallets are loaded at the high end of an inclined lane and glide to the picking face, which gives first-in, first-out rotation. The maker presents it for perishable and high-consumption goods.",
        ["FIFO for precise pallet rotation", "Pallets load at the top and glide to the front of the lane", "For perishable and high-consumption goods"],
        [("Product type", "Pallet", ""), ("Automation level", "Manual", ""), ("Selectivity", "Medium", ""), ("Compatible equipment", "Counterbalance forklift, Reach truck", "")],
        [("Interlake Mecalux pallet flow racks (page)", "https://www.interlakemecalux.com/flow-racks/pallet-flow-racks")],
        "flow",
    ),
    (
        "mecalux-cantilever",
        STORAGE,
        "Interlake Mecalux",
        "Interlake Mecalux Cantilever Racking",
        "Open-front racking for long and bulky loads",
        "Columns and arms leave the front open, for long or irregular loads such as pipes, profiles, lumber and sheet metal. Side-loader forklifts are the usual choice; counterbalance trucks can serve the shorter loads.",
        ["Column heights 8 ft to 38 ft", "Up to 8,300 lb on a 24 in arm; columns support up to 22,500 lb per side with 24 in arms", "Arm lengths 2 ft to 6 ft", "Direct access and clear visibility"],
        [("Product type", "Pallet", ""), ("Automation level", "Manual", ""), ("Selectivity", "100%", ""), ("Max storage height", "38", "ft"), ("Compatible equipment", "Counterbalance forklift", "")],
        [("Interlake Mecalux cantilever racking (page)", "https://www.interlakemecalux.com/warehouse-racking/cantilever-racking")],
        "cantilever",
    ),
    (
        "autostore",
        AUTOMATED,
        "AutoStore",
        "AutoStore Cube Storage: Grid, Bins and Robots",
        "Bins stacked in a grid, served by robots running on top",
        "AutoStore stores goods in standard plastic bins stacked in a grid. Robots run on top of the grid, lift the bins from the stack and deliver them to picking ports. It is used in e-commerce, retail, grocery, 3PL, healthcare and industrial parts.",
        ["Grid height up to 8 m (26.2 ft) in total", "Bins 220, 330 and 425 mm tall, up to 30 kg (66 lb)", "R5 robot speed 3.1 m/s (10.2 ft/s); lifting 1.6 m/s", "Throughput per port is not stated in the pages read"],
        [("Product type", "Tote / bin", ""), ("Automation level", "Automated", ""), ("Selectivity", "100%", ""), ("Max storage height", "26.2", "ft"), ("Load capacity", "30", "kg"), ("Travel speed", "6.9", "mph")],
        [("AutoStore grid (page)", "https://www.autostoresystem.com/system/grid"), ("AutoStore bins (page)", "https://www.autostoresystem.com/system/bins"), ("AutoStore R5 robot (page)", "https://www.autostoresystem.com/system/robot-r5")],
        "cube",
    ),
    (
        "mecalux-pallet-shuttle",
        AUTOMATED,
        "Interlake Mecalux",
        "Interlake Mecalux Automated Pallet Shuttle",
        "Electric shuttle that carries pallets into dense storage channels",
        "An electric shuttle moves pallets into the storage channels, fed by a stacker crane or a transfer car. It is aimed at compact, high-density storage of palletised goods, including cold storage, where forklift travel time is the bottleneck.",
        ["Racking over 131 ft tall", "Load capacity up to 1.65 tons (a caption says 1,500 kg)", "Travel speed with load 230 ft/min", "Pallet width 47.2 in; lift time 2 s"],
        [("Product type", "Pallet", ""), ("Automation level", "Automated", ""), ("Selectivity", "Low (dense)", ""), ("Max storage height", "131", "ft"), ("Load capacity", "1500", "kg"), ("Travel speed", "2.6", "mph")],
        [("Interlake Mecalux automated pallet shuttle (page)", "https://www.interlakemecalux.com/automated-storage-retrieval-systems-asrs/automated-pallet-shuttle")],
        "shuttle",
    ),
    (
        "knapp-evo-shuttle",
        AUTOMATED,
        "KNAPP",
        "KNAPP Evo Shuttle (OSR Shuttle Evo)",
        "Shuttle storage for containers, cartons and trays",
        "A shuttle-based small-parts store: shuttles run in the rack levels and aisles, and lifts move the containers to goods-to-person stations. It comes as 1D (one shuttle per level and aisle) or 2D (shuttles change aisles) and handles frozen storage down to -28 °C.",
        ["System height over 30 m", "Containers from 250 x 250 mm to 850 x 650 mm, load up to 50 kg", "More than 1,000 double cycles per hour and aisle at the lift", "Page in German: read the English page for the final wording"],
        [("Product type", "Tote / bin", ""), ("Automation level", "Automated", ""), ("Selectivity", "100%", ""), ("Max storage height", "98", "ft"), ("Load capacity", "50", "kg")],
        [("KNAPP Evo (page, German)", "https://www.knapp.com/evo/")],
        "miniload",
    ),
    (
        "geekplus-rs-hyper",
        AUTOMATED,
        "Geek+",
        "Geek+ RS Hyper Tote-to-Person System",
        "Climbing robots that fetch totes from high-density racks",
        "A tote-to-person system in which climbing robots retrieve totes from dense high-bay racks and bring them to picking stations. It is positioned for micro-fulfilment and high-throughput sites.",
        ["Rack height 15 m (49 ft); 780 mm (2.6 ft) aisles", "Maximum payload 30 kg (66 lb)", "Floor speed 4.0 m/s; climb speed 1.5 m/s", "Up to 800 totes per hour at one workstation; totes 650 x 450 and 600 x 400 mm"],
        [("Product type", "Tote / bin", ""), ("Automation level", "Automated", ""), ("Selectivity", "100%", ""), ("Max storage height", "49", "ft"), ("Load capacity", "30", "kg"), ("Travel speed", "8.9", "mph")],
        [("Geek+ RS Hyper (page)", "https://www.geekplus.com/solutions/tote-to-person/rs-hyper")],
        "tote",
    ),
    (
        "interroll-rollerdrive",
        CONVEYOR,
        "Interroll",
        "Interroll RollerDrive EC5000",
        "Drive roller for roller conveyors and zero-pressure accumulation",
        "An integrated-drive roller used in roller conveyors and zero-pressure accumulation zones, in 24 V or 48 V DC versions. Interroll describes it as suited to cartons, boxes and medium-weight pallets.",
        ["Pallets up to 1,000 kg (2,205 lb) with the 50 W version", "Conveying speed up to 2 m/s (6.6 ft/s)", "24 or 48 V DC", "Cartons, boxes, tyres, white goods and medium-weight pallets"],
        [("Product type", "Pallet", ""), ("Automation level", "Mechanized", ""), ("Load capacity", "1000", "kg"), ("Travel speed", "4.5", "mph")],
        [("Interroll RollerDrive (page)", "https://www.interroll.com/products/rollerdrive")],
        "conveyor",
    ),
    (
        "hytrol-bze24ez",
        CONVEYOR,
        "Hytrol",
        "Hytrol BZE24EZ Belt-over-Roller Accumulating Conveyor",
        "24 V DC zero-pressure belt conveyor for light packages",
        "A full-width belt conveyor with 24-volt DC motors and EZLogic accumulation control, for small cartons, poly bags and padded envelopes. The belt keeps traction on inclines and declines where rollers would slip.",
        ["Zero-pressure accumulation with EZLogic zone control", "Full-width belt with a lagged drive roller, built-in guard rails", "For e-commerce, parcel and poly-bag handling, mail and packaging, assembly lines"],
        [("Product type", "Unit", ""), ("Automation level", "Mechanized", "")],
        [("Hytrol BZE24EZ product focus (PDF)", "https://cdn.hytrol.com/BZE24EZ-Product-Focus-Sheet-1.pdf")],
        "belt",
    ),
    (
        "fanuc-m410ic-185",
        PACKAGING,
        "FANUC",
        "FANUC M-410iC/185 Palletizing Robot",
        "4-axis heavy-payload robot for high-speed palletizing",
        "A four-axis robot with a hollow wrist for high-speed palletizing and heavy-payload handling. FANUC lists boxes, bags, buckets, bottles and batteries among the palletized goods.",
        ["Payload 185 kg (408 lb)", "Reach 3,143 mm (10.3 ft)", "4 axes, IP54 body, R-30iB Plus controller", "FANUC states up to 30 cases per minute for a palletizing robot in general, not for this model"],
        [("Product type", "Case / carton", ""), ("Automation level", "Automated", ""), ("Load capacity", "185", "kg")],
        [("FANUC M-410iC/185 (page)", "https://www.fanuc.eu/eu-en/product/robot/m-410ic185"), ("FANUC M-410iC/185 data sheet (PDF)", "https://d16ohktstcjvly.cloudfront.net/asset/513891251684/document_l4bp2qchf52s18bmnt2m7mfn44")],
        "palletizer",
    ),
    (
        "asafe-rackend",
        SAFETY,
        "A-SAFE",
        "A-SAFE iFlex Single RackEnd Barrier",
        "Flexible polymer barrier that protects the ends of rack aisles",
        "A heavy-duty polymer barrier that guards the ends of rack aisles against vehicle impact, with circular end posts and rotating wear collars. It is tested to PAS 13 and verified by TÜV Nord.",
        ["Tested to PAS 13 (TÜV Nord)", "Example on the page: 15,100 J (6 t at 5 mph)", "190 mm (7.5 in) rail; impact zone 205 to 395 mm", "Yellow rails and posts as standard"],
        [("Impact rating", "15.1", "kJ")],
        [("A-SAFE iFlex Single RackEnd Barrier (page)", "https://www.asafe.com/en-gb/products/iflex-single-rackend-barrier/")],
        "barrier",
    ),
    (
        "ennat-rack-protector",
        SAFETY,
        "ENNAT",
        "ENNAT Rack Protector",
        "Rubber upright guard that absorbs forklift and pallet-handling impacts",
        "Guards the uprights of selective, drive-in and push-back racking from forklift and pallet-handling impacts. Made from high-resilience vulcanized NR rubber with a patented controlled-deformation design, it installs in minutes around standard uprights with a wrap-around band or self-drilling screws and does not reduce the usable storage space. Three models fit 3, 4 and 5 inch uprights: PR80, PR100 and PR120.",
        ["PR80 for 3 in uprights (4.1 in wide), PR100 for 4 in uprights (4.9 in wide), PR120 for 5 in uprights (5.8 in wide)", "Protection height 19.7 in; reference forklift impact 6,000 lb", "Wrap-around fins; the fin can be trimmed where a beam crosses", "Black with yellow stripes (or red stripes); operating temperature 0 to 160 °F; a sub-zero version exists for cold storage", "Fixing: wrap-around band or #12-14 self-drilling screws; US Patent D942,051"],
        [("Protection height", "19.7", "in"), ("Reference forklift impact", "6000", "lb")],
        [("ENNAT Group", "https://ennatgroup.com")],
        "barrier",
    ),
    (
        "asafe-pedestrian",
        SAFETY,
        "A-SAFE",
        "A-SAFE iFlex Pedestrian 3 Rail Barrier",
        "Three-rail barrier that separates pedestrians from vehicles",
        "A flexible, energy-absorbing barrier with three rails that separates pedestrians from lightweight vehicles and marks out walkways, indoors and outdoors. It is tested to PAS 13.",
        ["Tested to PAS 13 (TÜV Nord)", "Example on the page: 5,800 J (2.3 t at 5 mph)", "100 mm (3.9 in) rails; impact zone 450 to 1,100 mm"],
        [("Impact rating", "5.8", "kJ")],
        [("A-SAFE iFlex Pedestrian 3 Rail (page)", "https://www.asafe.com/en-gb/products/iflex-pedestrian-3-rail/")],
        "barrier",
    ),
    (
        "ennat-roller-barrier",
        SAFETY,
        "Ennat",
        "Ennat Roller Barrier",
        "Floor-mounted barrier that deflects forklifts away from walls and columns",
        "A floor-mounted deflection barrier with a vulcanised-rubber face on a steel base that redirects vehicles in one motion. It is for walls, columns and equipment, not for rack uprights, and comes in single-level and double-level profiles.",
        ["Impact rating 5.45 to 5.75 kJ (forklift equivalent 6,000 lb at 4.5 mph)", "Protection height 5.5 in; length 17.7 in; weight 40.1 lb", "Steel and natural-rubber construction"],
        [("Impact rating", "5.45", "kJ")],
        [("Ennat Roller Barrier (page)", "https://www.ennatgroup.com/products/roller-barrier")],
        "rollerbarrier",
    ),
    (
        "store-organizer",
        SHELVING,
        "Storage accessory",
        "Store organizer",
        "Bin dividers and slotted shelves that bring order to stored totes and cartons",
        "A kit of parts that fits on racking and shelving to divide bins and carry slotted shelves. The bin dividers kit "
        "splits a bin into compartments for small parts; the slotted shelf kit carries totes on a rack level. The kit "
        "sheet linked here is a placeholder: the shop checks the kit against the rack before ordering.",
        ["Two kits: bin dividers and slotted shelf", "Fits the levels of pallet racking and shelving", "Manual: no power or controls"],
        [("Product type", "Tote / bin", ""), ("Automation level", "Manual", ""), ("Kit options", "Bin dividers kit, Slotted shelf kit", "")],
        [("Store organizer kit sheet (placeholder)", "https://example.com/store-organizer-kit-sheet.pdf")],
        "store-organizer",
    ),
]

# Variants and placeholder media that do not fit the fixed PRODUCTS tuple. The model ids are the option values used by
# the System Configurator for this kit, so the two names are the ones sales and the configurator both see.
KITS = {
    "store-organizer": {
        "models": [
            {"id": "bins", "name": "Store organizer – bin dividers kit", "summary": "Dividers that split a bin into compartments for small parts."},
            {"id": "shelf", "name": "Store organizer – slotted shelf kit", "summary": "Slotted shelves that hold totes and cartons on a rack level."},
        ],
        "video": ("Store organizer – kit overview (placeholder)", "https://www.youtube.com/watch?v=aqz-KE-bpKQ"),
    },
}


# ---------------------------------------------------------------------------------------------------------------------
# The pictures: kind of product -> [(path, credit)]. A photograph is a free-licence file of the same kind of equipment
# (the credit says whose it is and under which licence); a kind without one shows the drawing that ships with the app.
PHOTOS: dict[str, list[tuple[str, str]]] = {
    "reach": [("/examples/photos/reach.jpg", "Visita a la empresa XPO Logistics en Cabanillas del Campo - 39870402465, Emiliano García-Page Sánchez, CC BY-SA 2.0 (Wikimedia Commons)")],
    "counter": [("/examples/photos/counter.jpg", "100116-F-2442B-019 (4279955238), US Air Force from USA, Public domain (Wikimedia Commons)")],
    "stacker": [("/examples/photos/stacker.jpg", "Electric pallet jack, Three-quarter-ten, CC BY-SA 3.0 (Wikimedia Commons)")],
    "amr": [("/examples/photos/amr.jpg", "Agv.forktruck2, AutoGuidedVehicles, Public domain (Wikimedia Commons)")],
    "selective": [("/examples/photos/selective.jpg", "KIN 4519, Cortes003, CC BY-SA 3.0 (Wikimedia Commons)")],
    "cantilever": [("/examples/photos/cantilever.jpg", "Konsoolriiul, Logistikainsener, CC BY-SA 4.0 (Wikimedia Commons)")],
    "cube": [("/examples/photos/cube.jpg", "AutoStore robots on the grid, Euku, CC BY-SA 4.0 (Wikimedia Commons)")],
    "miniload": [("/examples/photos/miniload.jpg", "Almacén Automático Mini Load, Ingenieria-logistica, CC BY-SA 4.0 (Wikimedia Commons)")],
    "shuttle": [("/examples/photos/shuttle.jpg", "Automated Storage Shuttle, moffett automated storage, CC BY-SA 4.0 (Wikimedia Commons)")],
    "palletizer": [("/examples/photos/palletizer.jpg", "Automatic Palletizer Robot, Killgore1138, CC0 (Wikimedia Commons)")],
}

THREE_D = ("/examples/pallet-rack.glb", "3D model (generic selective rack)")


def picture(image: str, index: int) -> tuple[str, str]:
    """(path, credit) of the picture of the `index`-th product of this kind."""
    photos = PHOTOS.get(image) or []
    if photos:
        return photos[index % len(photos)]
    return (f"/examples/images/{image}.svg", "")


def install(session, author: str, unique_slug, publish: bool, max_products: int = 2000) -> dict:
    """Put the real products in the catalog: the invented examples of the first version leave, the specification "Equipment
    type" learns the new kind of machine, and each product that is not there yet (same name) is added with its figures, its
    picture, its data sheets and, for the selective rack, a 3D model. A product in KITS also gets its variants (models) and
    its placeholder video."""
    from sqlmodel import delete, select

    from backend.features.catalog import examples
    from backend.features.catalog import media as media_links
    from backend.features.catalog.models import CatalogCategory, CatalogProduct, CatalogSelection, CatalogSpec
    from uuid import uuid4

    invented = {name.casefold() for name, *_ in examples.EQUIPMENT} | {examples.STORAGE[0].casefold()}
    gone = [p for p in session.exec(select(CatalogProduct)).all() if p.name.casefold() in invented and "example" in (p.tags or [])]
    ids = {p.id for p in gone}
    if ids:
        session.exec(delete(CatalogSelection).where(CatalogSelection.product_id.in_(ids)))
        for other in session.exec(select(CatalogProduct)).all():
            if other.id not in ids and any(i in ids for i in (other.related or [])):
                other.related = [i for i in other.related if i not in ids]
                session.add(other)
        for product in gone:
            session.delete(product)
        session.flush()

    spec = session.exec(select(CatalogSpec).where(CatalogSpec.name == "Equipment type")).first()
    if spec:
        spec.options = [*TYPES, *[o for o in (spec.options or []) if o not in TYPES]]
        session.add(spec)

    existing = {p.name.casefold() for p in session.exec(select(CatalogProduct)).all()}
    created, skipped, used = [], [], {}
    for key, family, maker, name, tagline, description, highlights, specs, documents, image in PRODUCTS:
        if name.casefold() in existing:
            skipped.append(name)
            continue
        if len(existing) + len(created) >= max_products:
            break
        category = session.exec(select(CatalogCategory).where(CatalogCategory.name == family)).first()
        if not category:
            category = CatalogCategory(name=family, position=len(session.exec(select(CatalogCategory.id)).all()))
            session.add(category)
            session.flush()
        kit = KITS.get(key, {})
        path, credit = picture(image, used.get(image, 0))
        used[image] = used.get(image, 0) + 1
        media = [{"id": uuid4().hex[:12], "kind": "image", "title": credit or f"{name} (drawing)", **media_links.parse("image", path)}]
        if key == "mecalux-selective":
            media.append({"id": uuid4().hex[:12], "kind": "model3d", "title": THREE_D[1], **media_links.parse("model3d", THREE_D[0])})
        media += [{"id": uuid4().hex[:12], "kind": "document", "title": title, **media_links.parse("document", url)} for title, url in documents]
        if kit.get("video"):
            video_title, video_link = kit["video"]
            media.append({"id": uuid4().hex[:12], "kind": "video", "title": video_title, **media_links.parse("video", video_link)})
        models = [{**model, "image": media[0]["id"]} for model in kit.get("models", [])]
        overview = description + (f"\nPhoto: {credit}" if credit else "\nDrawing: illustrative, not a photograph of this model.")
        session.add(
            CatalogProduct(
                slug=unique_slug(session, name),
                name=name,
                kind="product",
                category_id=category.id,
                eyebrow=maker,
                tagline=tagline,
                overview=overview,
                highlights=highlights,
                tags=[maker],
                attributes=[{"label": a, "value": v, "unit": u} for a, v, u in specs],
                models=models,
                media=media,
                status="published" if publish else "draft",
                updated_by=author,
            )
        )
        session.flush()
        created.append(name)
    session.commit()
    return {"created": created, "skipped": skipped, "removed": [p.name for p in gone]}
