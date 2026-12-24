# Mapsmith

Mapsmith is a community extension. It is not made, endorsed or supported by Atlas VTT or Atlas Online. Problems with it go to [Mapsmith's issues](https://github.com/WickedCreativeSystems/mapsmith/issues).

![Compatible with Atlas VTT](https://atlas-vtt.dev/brand/compatible-with-atlas-vtt-light.svg)

A map generator for TTRPGs: fantasy towns and the country around them, dungeons and spaceships from a seed, drawn right in your notes, and the inside of every building in a town.

![A Mapsmith town on a river mouth with hills behind it, the temple picked and its card below](docs/demo.png)

No Obsidian? [Mapsmith runs in your browser too](https://bulkhead.bananafest-destiny.com/mapsmith/): the same maps and the same saves, and one Pro key works in both. It's also [free to play on itch](https://bananafestdestiny.itch.io/mapsmith-web).

Mapsmith is free. [Mapsmith Pro](https://bulkhead.bananafest-destiny.com/go/pro/readme-top), $6 once on itch, adds a button that saves any map as a Universal VTT file (`.dd2vtt`) for Foundry or Roll20 with the walls, doors and lights already placed, and one that saves it for Atlas VTT (see [Pro](#pro); walls and lights in Roll20 need a paid Roll20 plan).

Put a `mapsmith` block in a note and you get a walled town, a river village or a harbour city, with its streets, wards, bridges, gates, docks, fields and woods. The same seed always draws the same town, so a map in your campaign notes never changes under you.

Every map has numbered places: the market, the temple, the inn, the smithy, the harbour and more. Click a number, or the building it sits on, to see the place's name, who keeps it, what it's like and a hook to start trouble with. **Open its note** writes a note for that place, in a folder named after the town, so you can keep writing about it. Every building gets a plan of its inside in that note too (see Inside buildings below), the keep gets a small keep to explore, and a temple has a crypt under it.

## Install

From Obsidian: open Settings → Community plugins. A new vault starts in Restricted mode, with no Browse button: press **Exit Restricted mode** (not **Turn on and reload**, which turns Restricted mode back on). Then press **Browse**, search "Mapsmith", press **Install**, then **Enable**.

By hand: download `main.js`, `manifest.json` and `styles.css` from [the latest release](https://github.com/WickedCreativeSystems/mapsmith/releases/latest) into `<your vault>/.obsidian/plugins/mapsmith/`. Make the `plugins` and `mapsmith` folders if they aren't there. `.obsidian` is a hidden folder, so turn on hidden files in your file manager to see it. Then open Settings → Community plugins, press **Exit Restricted mode** if it shows, press the reload button (the circular-arrow icon) next to Installed plugins, and switch Mapsmith on.

## Use

Open the command palette and run **Insert a town map**, **Insert a region map**, **Insert a ship map**, **Insert a dungeon map** or **Insert the inside of a building**. Each one puts a `mapsmith` block with a new seed where your cursor is, and the map is drawn under it in reading view and live preview. The bar above each map changes it, and every change is written back into the block. Or type a block yourself, as below.

## The block

````
```mapsmith
seed: saltmarch
size: town
water: estuary
side: east
walls: yes
name: Saltmarch
```
````

| Key | What it does |
| --- | --- |
| `seed` | Any words. The same seed draws the same town. |
| `size` | `hamlet`, `village`, `town`, `large-town` or `city` |
| `water` | `none`, `river`, `coast`, `estuary` (a river into the sea) or `lake` |
| `side` | Where the sea or lake lies: `north`, `south`, `east` or `west` |
| `walls` | `yes` or `no`. Hamlets and villages never have walls. |
| `land` | `parchment` (the default) or `green`, for how the country around the town is painted |
| `terrain` | `flat` (the default), `hills` or `mountains`. Roads wind round high ground, rivers cut valleys through it, and mountains go to bare rock at the top. |
| `name` | The town's name. Leave it out and the seed picks one. |
| `explore` | Solo play in the town: the places you've walked to, `on` to start, or `off` to show the whole map. The **Explore** button writes it for you |

The bar above the map changes size, water, terrain, walls and land, and **New town** rolls a new seed. Each of them rewrites the block, so what you see is always what the note says. The command **Insert a town map** adds a block with a fresh seed.

The map is drawn in the colours of your theme, light or dark.

Press **Explore** to play the town on your own. You know the streets but not who is where: you start at place 1 (the market, or the inn in a hamlet), and every other number is gone. A question mark sits on the nearest places to the ones you've been to; click one to walk there, and its number, name and card appear, with what happened on the way: a quiet street, a rumour, some trouble, or someone you meet. The same walk always has the same thing on it. Where you've been is written into the block, so the note remembers it.

## Regions

Add `map: region` for the country around your towns, about 40 km across: towns and villages along a river or the shore, roads between them that go round high ground, woods, hills, and the odd ruined keep, barrow or old mine at the end of a track.

For a numbered hex grid to travel across day by day, with fog of war and something in every hex, there's [Hexwright](https://github.com/WickedCreativeSystems/hexwright). Its hex notes put a `mapsmith` block in each town and ruin, so Mapsmith draws the streets or the dungeon right there.

````
```mapsmith
map: region
seed: saltmarch
water: coast
side: east
terrain: hills
```
````

![A region on the coast: a city at the river mouth picked, towns and villages along the river and the shore, and a ruined keep, two barrows and a mine out in the hills](docs/region.png)

| Key | What it does |
| --- | --- |
| `water` | `river`, `coast` (the sea along one side, and a river running into it) or `none` |
| `side` | Where the sea lies: `north`, `south`, `east` or `west` |
| `terrain` | `flat`, `hills` (the default) or `mountains` |
| `land` | `parchment` or `green` |
| `name` | The region's name. Leave it out and the seed picks one. |

Every town, village and ruin is numbered. Click one for what it is and a line about it. **Open its note** writes a note for it in a folder named after the region, and the note has the place's own map in it: a town block drawn to match, with its size, its water and its hills, or a dungeon block for a ruin. So a region opens into its towns, a town into its buildings, and a ruin into its rooms. The bar changes the water, the sea's side, the terrain and the land, and **New region** rolls a new seed.

## Outdoor battle maps

Add `map: outdoor` for one encounter's worth of country at five feet a square, 36 by 24 squares: trees, brush and rocks for cover, and something on the ground worth a look. The command **Insert an outdoor battle map** puts a block in for you.

````
```mapsmith
map: outdoor
seed: greyfell
kind: river
```
````

![A river crossing: a road over a plank bridge on stone footings, a boat drawn up on the bank, reeds, a campfire by a fallen log in a clearing, and woods all round, with six numbered spots](docs/outdoor.jpg)

| Key | What it does |
| --- | --- |
| `kind` | `road`, a forest road with a fallen oak, a deer trail and the odd cart or camp, `river`, the road crossing a river by a bridge or a ford, or `chasm`, high plateaus split by deep chasms and joined by rope bridges, with a broken bridge, a way down and finds on the floor |
| `name` | The map's name. Leave it out and the seed picks one. |

Every spot worth a look is numbered. Click one for what it is and a line about it. **Open its note** writes a note for it with a hook to start the fight or the scene. The bar switches the kind, and **New map** rolls a new seed.

## Ships

Add `map: ship` and the block draws a spaceship's deck plan instead: rooms, corridors, doors, airlocks, hatches and the fittings in each room, numbered like a town's places.

````
```mapsmith
map: ship
seed: saltmarch
size: freighter
mood: derelict
```
````

![A derelict freighter's upper deck, engineering picked and its card below](docs/ship.png)

| Key | What it does |
| --- | --- |
| `size` | `shuttle`, `corvette`, `freighter` or `station`. Freighters and stations have two decks. |
| `mood` | `intact`, a working ship with a crew aboard, or `derelict`, a wreck with a story of how it got that way, holes torn in the hull, hazards and salvage |
| `deck` | Which deck to draw, `1` or `2` |
| `explore` | Solo play, as on a dungeon (see Exploring alone below) |

Above the map is the ship's story, folded away until you open it. Click a room's number for what's in it; **Open its note** writes the room to a folder named after the ship. The bar changes size, deck and mood, and **New ship** rolls a new seed. The command **Insert a ship map** adds a ship block. **Explore** works on ships too: you come aboard through an airlock, or by the ladder from the deck before, and each compartment rolls what's aboard. Intact ships and derelicts have different lists.

## Dungeons

Add `map: dungeon` for a dungeon level: rooms joined by corridors, with plain doors, open arches, barred gates and the odd secret door (marked S), and fittings drawn in each room, from coffins and altars to racks and barrels.

````
```mapsmith
map: dungeon
seed: saltmarch
size: dungeon
kind: crypt
```
````

![A crypt with nine rooms, the founder's tomb picked and its card below](docs/dungeon.png)

| Key | What it does |
| --- | --- |
| `size` | `lair` (4 to 6 rooms), `dungeon` (8 to 10) or `deep` (13 to 16, with stairs going further down) |
| `kind` | `crypt`, family vaults under the ground, `keep`, a fallen stronghold: buildings in a walled yard, a tower on each corner and a barred gate, or `mine`, old workings in a hill: drifts, pillar galleries, a flooded sump and the lode at the far end |
| `theme` | how it's painted: `stone` (as before), `sewer`, `ice`, `forge`, `temple` (sandstone), `fungal` or `sunken`. The rooms, doors and notes stay the same; only the floor and the rock around it change. Also the third list above the map |
| `explore` | solo play: the numbers of the rooms you've been in, such as `1, 3, 4`, `on` to start, or `off` to show the whole map. The **Explore** button writes it for you |
| `found` | solo play: the rooms where a search found the secret doors. The **Search for secret doors** button writes it |

![The same crypt in six themes: sewer, ice, forge, sandstone, fungal and sunken](docs/themes.jpg)

Each room has a line on what's there, and some have a hazard or treasure; the room at the far end always has treasure. Above the map is the dungeon's story with a hook. **Open its note** writes a room to a folder named after the dungeon, and **New dungeon** rolls a new seed. The command **Insert a dungeon map** adds a dungeon block.

### Exploring alone

![A crypt in solo play: four rooms explored, question marks at the doors still unopened, and the card for the well chamber says two grave robbers freeze there with their sacks half full](docs/explore.jpg)

Press **Explore** to play a dungeon on your own. Only the way in can be seen (room 1 in a dungeon), with the corridors and open ground that lead out of it. Every other room stays dark. A question mark sits at each door into the dark; click it to go in, and that room, its number and its card appear. The card also says what you found inside: nothing, a sign of what's ahead, a trap, or something waiting for you, with the numbers growing in a deeper dungeon. Crypts and keeps have lists of their own, and a room always rolls the same thing, so it's still there when you come back. A secret door is plain wall in this mode until you find it: click a room you've been in and press **Search for secret doors** on its card. A 5 or 6 on a d6 finds any in that room's walls, and the door is drawn and opens like any other. What you've explored and found is written into the block (`explore:` and `found:`), so the note remembers how far you got. Press **Explore** again to see the whole map.

To try a solo crawl before you install, there's one in your browser at [bulkhead.bananafest-destiny.com/solo-dungeon-crawl](https://bulkhead.bananafest-destiny.com/solo-dungeon-crawl/).

## Inside buildings

Add `map: building` for the floor plan of one building, numbered and furnished room by room: an inn's common room, kitchen, store and snug, with guest rooms upstairs and who is staying in them, and a cellar under it; a tavern, with a cellar too; a shop with its workroom; a smithy open to the street; a temple with its nave, sanctuary and a stair down to the crypt; a guildhall with its strongroom; a bathhouse; a library; the watch's barracks and cells; a livery stable with a hayloft; a playhouse; or a mill. Most have an upper floor, reached by the stairs in the front room's corner. An inn's or a tavern's cellar is down a ladder from the store room: casks, a wine cellar with a grating to the street, and an old cellar with something hidden in it. A place's note from a town map has this block in it already, with the place's name and keeper.

![The upper floor of an inn: a landing with guest rooms either side, the room under the eaves picked, and who is staying in it](docs/building.png)

````
```mapsmith
map: building
seed: saltmarch
kind: inn
```
````

| Key | What it does |
| --- | --- |
| `kind` | `inn`, `tavern`, `shop`, `smithy`, `temple`, `guild`, `bathhouse`, `library`, `barracks`, `stables`, `theatre` or `mill` |
| `deck` | the floor to show, `1` for the ground floor, `2` for upstairs and `3` for an inn's or a tavern's cellar |
| `name` | the building's name; without it one is made up |
| `keeper` | who keeps it; without it one is made up |
| `explore`, `found` | solo play, as in a dungeon. Upstairs, you come in at the top of the stairs, and in a cellar at the foot of the ladder |

Above the plan is what the place is known for, and a hook. One room in each building hides something. **New building** rolls a new seed, and the command **Insert the inside of a building** adds a block.

## The look

Every map is painted: grass, cobbles and water in a town; flagstones, rock and planks inside; steel plate and grating on a ship, out among the stars. The textures are part of the plugin, so nothing is fetched. Press **Painted** under any map to switch it to **Plain**, the flat inked drawing (or add `look: plain` to the block). The plain look is only lines and fills drawn by code.

## Saving a picture

Every map has a **Save as picture** button under it. It writes the players' map as a PNG beside your note: no numbers, secret doors drawn as plain wall. The file is named with its size in squares, such as `The Penlow Crypt-36x39.png`, so a virtual tabletop that reads the grid from the name (Owlbear Rodeo does) lines it up for you. Free.

Every map also has **Print as table mat**. It lays the map on a 31.5 by 15.5 inch desk mat (turned to fit if it is taller than wide) and opens Zazzle's page for the mat in your browser, where you can order it; Zazzle prints and ships it for $39. Dungeons, ships, building plans and outdoor maps print at battle scale: an inch a square with a grid, 30 by 14 squares, so miniatures stand on it; a bigger map is cut to its middle 30 by 14, and the notice says so. Towns and regions print whole. Mapsmith gets 10% of the price. Free.

**Print as poster** prints the whole map instead, as a Zazzle photo print. Dungeons, ships, building plans and outdoor maps print at an inch a square with a grid, sized to the map with an inch of paper round it, up to 60 by 40 inches (58 by 38 squares; a bigger map is cut to its middle, and the notice says so). Towns and regions print at 36 by 24 inches. The price depends on the size: on 20 Dec 2026, 36 by 24 inches was $76.30 and 50 by 33 inches (a freighter) was $149, before Zazzle's sales. Mapsmith gets 10% of it. Free.

## Pro

Everything above is free. [Mapsmith Pro](https://bulkhead.bananafest-destiny.com/go/pro/readme) is a one-time payment of $6 on itch. It adds a **Save for virtual tabletop** button under every town, region, dungeon, ship, building plan and outdoor map. It writes a Universal VTT file (`.dd2vtt`) beside your note: the map as your players should see it, with no numbers and secret doors drawn as plain wall, plus the walls, doors, windows and lights already placed.

Pro also adds **Save for Atlas VTT**. It writes a collection (`.atlas-collection.zip`) that [Atlas VTT](https://atlas-vtt.dev) opens with **Asset manager**, the **…** menu beside the collection's name, **Import collection**. The map comes in as a scene with its walls, doors and lights, and a numbered pin on every room or place; click a pin and its note opens, the same note **Open its note** writes. Mapsmith is not made, endorsed or supported by Atlas VTT or Atlas Online. Problems with it go to [Mapsmith's issues](https://github.com/WickedCreativeSystems/mapsmith/issues).

Without a key the buttons are still there: each shows the map you're looking at with what its file would carry drawn over it, so you can see what you'd get before you buy.

![A crypt saved with Pro: the players' map with its walls drawn in red and its doors in blue, as a virtual tabletop reads them](docs/pro.jpg)

In a town every building and the town wall are walls and the gates are doors, on a grid of five metres a square (ten on a large town or city). An outdoor map is saved at five feet a square, with the woods edges blocking sight and any campfire giving light. A region is saved as an overland map with the place names on it, a kilometre a square, for travel. Roll20 takes it from Create Page, Upload Background (the walls and lights work on a paid Roll20 plan, which Dynamic Lighting needs). Atlas VTT imports it as it is, the battle-map plugin for Obsidian, so you can run the map in the same vault you made it in (Atlas leaves out barred gates, which it reads as windows). Foundry reads it with the Universal Battlemap Importer module ([how to load it in each](https://bulkhead.bananafest-destiny.com/dungeon-map-generator/)). On Foundry 13 or 14 you can skip the file: [Mapsmith for Foundry](https://bulkhead.bananafest-destiny.com/mapsmith/foundry/) is a module that makes the scene from a seed, with its walls, doors and lights, using the same key. Its source is in the `foundry/` folder.

After you buy, copy your download page's address. Paste it into Mapsmith's settings under **Pro key** and press **Check**. Pro stays on in that vault from then on. Lost it? Type the email you bought with under **Lost your key?**.

## Privacy

Mapsmith has no accounts and collects nothing. Maps are drawn on your device from the seed. It goes online only when you press **Check** or **Mail my key** in its settings. Check sends the Pro key you pasted to this plugin's server (bulkhead.bananafest-destiny.com), which asks itch whether the key is real; the server keeps a hash of a good key, never the key. Mail my key sends the email you typed to the same server, which asks itch for that address's key and mails it there; it keeps only a hash of the address, so it mails no more than once an hour. **Print as table mat** and **Print as poster** draw the map onto a picture the size of the mat or poster and send that picture to the same server, which keeps it for a week so Zazzle can fetch it, then open Zazzle's page for it in your browser. Nothing else ever leaves your vault. Opening a room's note writes a new note, saving for a virtual tabletop writes a `.dd2vtt` file beside the map's note, and saving for Atlas VTT writes a `.atlas-collection.zip` there.

## Licence

MIT

## All four paid tools for $25

[The Tabletop Toolkit](https://bulkhead.bananafest-destiny.com/go/bundle/mapsmith) on itch has DM Screen, Mapsmith Pro, Solo Oracle Pro and Bulkhead (a starship deck-plan maker). Bought one by one they cost $36. Together they are $25 until 1 January.

The plugin's settings tab shows the same link, as one fixed line at the bottom. It is part of the plugin, loads nothing from the internet, and only opens the page if you click it (the click goes through our site, which counts it).

From 18 to 26 December 2026 the Mapsmith Pro buy links in the plugin show the holiday sale price, $4.50 (25% off). The dates are written into the plugin; nothing is loaded to show it.
