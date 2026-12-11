// Colour names for search ("sage" → #9caf88) and for labelling a hex with its
// closest name. Loaded lazily (own chunk) by src/color/names.ts.
//
// Sources: the 148 CSS Color Module Level 4 named colours (spec values), then
// a list of common design/paint names written for Vectorline (hex choices are
// our own, typical values for each name). One entry per line: "#rrggbb Name".
// "dark …", "light …", "pastel …" and similar words are handled by the search
// (modifiers in names.ts), so shades need no entries of their own.
export const CSS_COLORS = `
#f0f8ff Alice Blue
#faebd7 Antique White
#00ffff Aqua
#7fffd4 Aquamarine
#f0ffff Azure
#f5f5dc Beige
#ffe4c4 Bisque
#000000 Black
#ffebcd Blanched Almond
#0000ff Blue
#8a2be2 Blue Violet
#a52a2a Brown
#deb887 Burlywood
#5f9ea0 Cadet Blue
#7fff00 Chartreuse
#d2691e Chocolate
#ff7f50 Coral
#6495ed Cornflower Blue
#fff8dc Cornsilk
#dc143c Crimson
#00ffff Cyan
#00008b Dark Blue
#008b8b Dark Cyan
#b8860b Dark Goldenrod
#a9a9a9 Dark Gray
#006400 Dark Green
#a9a9a9 Dark Grey
#bdb76b Dark Khaki
#8b008b Dark Magenta
#556b2f Dark Olive Green
#ff8c00 Dark Orange
#9932cc Dark Orchid
#8b0000 Dark Red
#e9967a Dark Salmon
#8fbc8f Dark Sea Green
#483d8b Dark Slate Blue
#2f4f4f Dark Slate Gray
#2f4f4f Dark Slate Grey
#00ced1 Dark Turquoise
#9400d3 Dark Violet
#ff1493 Deep Pink
#00bfff Deep Sky Blue
#696969 Dim Gray
#696969 Dim Grey
#1e90ff Dodger Blue
#b22222 Firebrick
#fffaf0 Floral White
#228b22 Forest Green
#ff00ff Fuchsia
#dcdcdc Gainsboro
#f8f8ff Ghost White
#ffd700 Gold
#daa520 Goldenrod
#808080 Gray
#008000 Green
#adff2f Green Yellow
#808080 Grey
#f0fff0 Honeydew
#ff69b4 Hot Pink
#cd5c5c Indian Red
#4b0082 Indigo
#fffff0 Ivory
#f0e68c Khaki
#e6e6fa Lavender
#fff0f5 Lavender Blush
#7cfc00 Lawn Green
#fffacd Lemon Chiffon
#add8e6 Light Blue
#f08080 Light Coral
#e0ffff Light Cyan
#fafad2 Light Goldenrod Yellow
#d3d3d3 Light Gray
#90ee90 Light Green
#d3d3d3 Light Grey
#ffb6c1 Light Pink
#ffa07a Light Salmon
#20b2aa Light Sea Green
#87cefa Light Sky Blue
#778899 Light Slate Gray
#778899 Light Slate Grey
#b0c4de Light Steel Blue
#ffffe0 Light Yellow
#00ff00 Lime
#32cd32 Lime Green
#faf0e6 Linen
#ff00ff Magenta
#800000 Maroon
#66cdaa Medium Aquamarine
#0000cd Medium Blue
#ba55d3 Medium Orchid
#9370db Medium Purple
#3cb371 Medium Sea Green
#7b68ee Medium Slate Blue
#00fa9a Medium Spring Green
#48d1cc Medium Turquoise
#c71585 Medium Violet Red
#191970 Midnight Blue
#f5fffa Mint Cream
#ffe4e1 Misty Rose
#ffe4b5 Moccasin
#ffdead Navajo White
#000080 Navy
#fdf5e6 Old Lace
#808000 Olive
#6b8e23 Olive Drab
#ffa500 Orange
#ff4500 Orange Red
#da70d6 Orchid
#eee8aa Pale Goldenrod
#98fb98 Pale Green
#afeeee Pale Turquoise
#db7093 Pale Violet Red
#ffefd5 Papaya Whip
#ffdab9 Peach Puff
#cd853f Peru
#ffc0cb Pink
#dda0dd Plum
#b0e0e6 Powder Blue
#800080 Purple
#663399 Rebecca Purple
#ff0000 Red
#bc8f8f Rosy Brown
#4169e1 Royal Blue
#8b4513 Saddle Brown
#fa8072 Salmon
#f4a460 Sandy Brown
#2e8b57 Sea Green
#fff5ee Seashell
#a0522d Sienna
#c0c0c0 Silver
#87ceeb Sky Blue
#6a5acd Slate Blue
#708090 Slate Gray
#708090 Slate Grey
#fffafa Snow
#00ff7f Spring Green
#4682b4 Steel Blue
#d2b48c Tan
#008080 Teal
#d8bfd8 Thistle
#ff6347 Tomato
#40e0d0 Turquoise
#ee82ee Violet
#f5deb3 Wheat
#ffffff White
#f5f5f5 White Smoke
#ffff00 Yellow
#9acd32 Yellow Green
`;

export const DESIGN_COLORS = `
#ff2400 Scarlet
#e34234 Vermilion
#d2042d Cherry
#e0115f Ruby
#733635 Garnet
#800020 Burgundy
#722f37 Wine
#4a0000 Oxblood
#7f1734 Claret
#c41e3a Cardinal
#960018 Carmine
#de3163 Cerise
#e30b5c Raspberry
#fc5a8d Strawberry
#fd4659 Watermelon
#9e003a Cranberry
#cb4154 Brick Red
#b7410e Rust
#8a0303 Blood Red
#ff0800 Candy Apple Red
#ce2029 Fire Engine Red
#e35335 Poppy
#c0194b Lipstick
#ff007f Rose
#dcae96 Dusty Rose
#c08081 Old Rose
#de5d83 Blush
#fe828c Blush Pink
#f3cfc6 Millennial Pink
#f4c2c2 Baby Pink
#ffc1cc Bubblegum
#fc8eac Flamingo
#b76e79 Rose Gold
#f7cac9 Rose Quartz
#e0b0ff Mauve
#d58a94 Dusty Pink
#ed9ca8 Peony
#ffa6c9 Carnation
#ff77ff Fuchsia Pink
#cc338b Magenta Pink
#ff1dce Hot Magenta
#fc0fc0 Shocking Pink
#ff6ec7 Neon Pink
#f88379 Coral Pink
#ff6f61 Living Coral
#ff91a4 Salmon Pink
#f88180 Shell Pink
#ffbcd9 Cotton Candy
#f8d7dd Ballet Slipper
#ffd1dc Pastel Pink
#e3bc9a Nude
#f9c6c9 Blossom
#ffb7c5 Cherry Blossom
#fadadd Sakura
#a94064 Rouge
#990f4b Berry
#c54b8c Mulberry
#73343a Merlot
#5c0120 Bordeaux
#e2725b Terracotta
#8d0226 Paprika
#e23d28 Chili Red
#ec5800 Persimmon
#c0392b Pomegranate
#be3455 Viva Magenta
#955251 Marsala
#dd4124 Tangerine Tango
#a45a52 Redwood
#c21e56 Rose Red
#ab4e52 Rose Vale
#e25098 Raspberry Pink
#f2c1d1 Fairy Tale
#e8ccd7 Pink Lace
#f28500 Tangerine
#f37a48 Mandarin
#fbceb1 Apricot
#ffe5b4 Peach
#ffbe98 Peach Fuzz
#ffa62f Cantaloupe
#ff7518 Pumpkin
#ed9121 Carrot
#ffbf00 Amber
#eaa221 Marigold
#f4c430 Saffron
#cc7722 Ochre
#cc5500 Burnt Orange
#e97451 Burnt Sienna
#d68a59 Raw Sienna
#b87333 Copper
#cd7f32 Bronze
#c58c5c Cinnamon
#c68e17 Caramel
#755139 Toffee
#e09540 Butterscotch
#ffc30b Honey
#e1ad01 Mustard
#ffdf00 Golden Yellow
#edc9af Desert Sand
#c2b280 Sand
#c19a6b Camel
#cd5700 Tawny
#b66a50 Clay
#bd6c48 Adobe
#9a463d Cognac
#954535 Chestnut
#c04000 Mahogany
#773f1a Walnut
#3c2218 Espresso
#6f4e37 Coffee
#967969 Mocha
#a47864 Mocha Mousse
#c5a582 Latte
#a68b6d Cappuccino
#875f42 Cocoa
#a67b5b Hazelnut
#efdecd Almond
#483c32 Taupe
#b38b6d Light Taupe
#bdaca3 Mushroom
#e5aa70 Fawn
#f0dc82 Buff
#e8d6b3 Biscuit
#dfd7c5 Oat
#d7cdb8 Oatmeal
#cdb891 Ecru
#e3dac9 Bone
#fffdd0 Cream
#f3e5ab Vanilla
#f7e7ce Champagne
#eae0c8 Pearl
#f0ead6 Eggshell
#f1e9d2 Parchment
#d1b399 Cashmere
#bfb5a5 Greige
#704214 Sepia
#635147 Umber
#8a3324 Burnt Umber
#80461b Russet
#922724 Auburn
#cb6d51 Copper Red
#87413f Brandy
#d29062 Whiskey
#ba6f1e Bourbon
#65000b Rosewood
#b19644 Teak
#b48c4e Oak
#a0522d Cedar
#af8751 Driftwood
#966c4b Leather
#b06500 Ginger
#81422c Nutmeg
#6b3f2a Clove
#c2452d Brick Orange
#ff9966 Atomic Tangerine
#ffb347 Pastel Orange
#ff5f1f Neon Orange
#f9a602 Sunset Orange
#fd5e53 Sunset
#fad6a5 Deep Champagne
#e6be8a Pale Gold
#7b3f00 Chocolate Brown
#5c4033 Dark Brown
#c4a484 Light Brown
#a17a74 Rose Taupe
#8b7d6b Khaki Brown
#fff700 Lemon
#ffff99 Canary
#fffd74 Butter
#f3ad16 Buttercup
#ffda03 Sunflower
#ffff31 Daffodil
#ffe135 Banana
#fee347 Pineapple
#fbec5d Corn
#f2c649 Maize
#e4d96f Straw
#c49102 Dijon
#9fa91f Citron
#e8f48c Key Lime
#fdfd96 Pastel Yellow
#fff44f Lemon Yellow
#cfb53b Old Gold
#d4af37 Metallic Gold
#b5a642 Brass
#eedc82 Flax
#edea99 Primrose
#f8de7e Jasmine
#cfff04 Neon Yellow
#f5df4d Illuminating
#ffef00 Canary Yellow
#ffd300 Cyber Yellow
#f6eabe Lemon Meringue
#fada5e Royal Yellow
#9caf88 Sage
#b2ac88 Sage Green
#708238 Olive Green
#4b5320 Army Green
#8a865d Khaki Green
#8a9a5b Moss
#8a9a5c Moss Green
#4f7942 Fern
#355e3b Hunter Green
#006a4e Bottle Green
#50c878 Emerald
#00a86b Jade
#4cbb17 Kelly Green
#009e60 Shamrock
#3eb489 Mint
#98ff98 Mint Green
#93c572 Pistachio
#a3b18a Matcha
#568203 Avocado
#d1e231 Pear
#8db600 Apple Green
#3f9b0b Grass Green
#93e9be Seafoam
#ace1af Celadon
#44d7a8 Eucalyptus
#6d9292 Juniper
#01796f Pine
#0a5f38 Spruce
#05472a Evergreen
#579229 Basil
#5a7247 Kale
#8f9779 Artichoke
#87a96b Asparagus
#597d35 Pickle
#39ff14 Neon Green
#0bda51 Malachite
#40826d Viridian
#006d5b Teal Green
#a9ba9d Laurel
#6c7c59 Reseda
#49796b Hooker's Green
#004225 Racing Green
#21421e Myrtle
#29ab87 Jungle Green
#d0f0c0 Tea Green
#77dd77 Pastel Green
#88b04b Greenery
#bcb88a Lichen
#7f8b52 Thyme
#acbf60 Lime Sherbet
#c9df8a Pale Lime
#465945 Gray Asparagus
#2e5a3a Bottle Glass
#97a97c Eucalyptus Leaf
#b4c5a4 Seagrass
#78866b Camouflage Green
#556b2f Dark Olive
#014d4e Dark Teal
#005f6a Petrol
#005f69 Peacock Blue
#96ded1 Robin's Egg Blue
#0abab5 Tiffany Blue
#c3e4e8 Duck Egg Blue
#017371 Lagoon
#89cff0 Baby Blue
#aec6cf Pastel Blue
#d6ecef Ice Blue
#82eefd Arctic Blue
#78b1bf Glacier
#ccccff Periwinkle
#007fff Azure Blue
#007ba7 Cerulean
#0047ab Cobalt
#0f52ba Sapphire
#252a34 Ink
#003153 Prussian Blue
#1560bd Denim
#7df9ff Electric Blue
#4d4dff Neon Blue
#120a8f Ultramarine
#26619c Lapis
#002fa7 Klein Blue
#0f4d92 Yale Blue
#002147 Oxford Blue
#5d8aa8 Air Force Blue
#8c9dad Dusty Blue
#0072bb French Blue
#006994 Ocean
#042e60 Marine
#0b1957 Admiral Blue
#4b9cd3 Carolina Blue
#c4d8e2 Columbia Blue
#1f305e Delft Blue
#1034a6 Egyptian Blue
#1c39bb Persian Blue
#0073cf True Blue
#b2ffff Celeste
#6699cc Blue Gray
#4f666a Storm
#367588 Teal Blue
#0095b6 Bondi Blue
#1ca9c9 Pacific Blue
#00bfff Capri
#0f4c81 Classic Blue
#92a8d1 Serenity
#6667ab Very Peri
#5b92e5 United Nations Blue
#a1caf1 Baby Blue Eyes
#73c2fb Maya Blue
#4682bf Cyan Cornflower
#0e4d92 Sapphire Blue
#13274f Dark Navy
#3d59ab Cobalt Violet Blue
#20b2aa Lagoon Green
#00ced1 Caribbean
#9bc4e2 Pale Cerulean
#b9d9eb Light Sky
#5f8a8b Steel Teal
#4e5180 Twilight
#5d76cb Indigo Blue
#c8a2c8 Lilac
#c9a0dc Wisteria
#9966cc Amethyst
#7851a9 Royal Purple
#6f2da8 Grape
#614051 Eggplant
#472c4c Aubergine
#b7a9c4 Heather
#c4c3d0 Lavender Gray
#5a4fcf Iris
#702963 Byzantium
#66023c Tyrian Purple
#873260 Boysenberry
#43182f Blackberry
#645394 Ultra Violet
#bf00ff Electric Purple
#bc13fe Neon Purple
#915f6d Mauve Taupe
#b39eb5 Pastel Purple
#df73ff Heliotrope
#580f41 Plum Purple
#301934 Dark Purple
#602f6b Imperial Purple
#6e2a4e Jam
#967bb6 Lavender Purple
#b163a3 Radiant Orchid
#e6e6fa Lavender Mist
#dcd0ff Pale Lavender
#9f8170 Beaver
#8e4585 Plum Violet
#6c3082 Eminence
#734f96 Dark Lavender
#9d81ba Purple Mountain Majesty
#e4c2e6 Light Orchid
#c3b1e1 Light Lilac
#d8b2d1 Pink Lavender
#faf9f6 Off White
#f2f0e6 Chalk
#f0f0ee Porcelain
#edeae0 Alabaster
#f3f4f6 Cloud
#e5e4e2 Platinum
#b2beb5 Ash
#928e85 Stone
#b8b5aa Pebble
#d7d0c3 Fog
#6d6c6c Dove Gray
#96a8a1 Pewter
#2a3439 Gunmetal
#383838 Graphite
#36454f Charcoal
#6d7b8d Slate
#848884 Smoke
#48494b Iron
#71797e Steel Gray
#59595b Lead
#353935 Onyx
#343434 Jet
#555d50 Ebony
#0c0c0c Coal
#0b1215 Obsidian
#050301 Raven
#1a1110 Licorice
#010b13 Rich Black
#1c1c1c Off Black
#2b2b2b Soft Black
#2c3e50 Midnight
#8c92ac Cool Gray
#808069 Warm Gray
#848482 Battleship Gray
#536878 Payne's Gray
#555555 Davy's Gray
#727472 Nickel
#878681 Titanium
#95a5a6 Concrete
#8d8a85 Cement
#939597 Ultimate Gray
#e8e8e8 Light Silver
#c4c4c4 Silver Gray
#a8a9ad Chrome
#4a4a4a Dark Charcoal
#999999 Medium Gray
#f8f8f8 Cultured
#f7f7f2 Ivory White
#ede8d0 Antique Cream
#e9e4d4 Linen White
`;
