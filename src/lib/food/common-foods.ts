import type { Food, FoodUnit, Nutrients } from "../types";

/**
 * Bundled reference library of common, unbranded foods (works offline, no API).
 * Values are per 100 g (or per 100 ml for drinks marked "ml"), rounded generic figures in
 * the style of USDA FoodData Central / IFCT 2017. Cooked dishes vary by recipe, so their
 * values are typical home-style estimates. Unknown values are null, never 0.
 *
 * Lazy-load this module (dynamic import); it is not needed for the first paint.
 */

/** [unit, qty, amount in the base unit (g or ml)] — the first entry is the default serving. */
export type RefServing = readonly [FoodUnit, number, number];

export interface RefFood {
  id: string; // "ref-<slug>"
  name: string;
  aliases: string[];
  base: "g" | "ml";
  /** Per 100 g / 100 ml. */
  kcal: number;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
  fiber: number | null;
  servings: RefServing[];
  /** Mostly alcohol: kcal is not 4P+4C+9F. */
  alcohol?: boolean;
}

type Row = [slug: string, name: string, aliases: string, kcal: number, p: number | null, c: number | null, f: number | null, fib: number | null, servings: RefServing[], base?: "ml", alcohol?: true];

const G100: RefServing = ["g", 100, 100];

// prettier-ignore
const ROWS: Row[] = [
  // ---------------------------------------------------------------- grains, breads, breakfast
  ["rice-white-raw", "White rice (raw)", "rice, chawal, sona masoori, uncooked", 365, 7.1, 80, 0.7, 1.3, [["g", 75, 75], ["cup", 1, 185]]],
  ["rice-white-cooked", "White rice (cooked)", "rice, chawal, sona masoori, boiled rice, steamed rice", 130, 2.7, 28.2, 0.3, 0.4, [["cup", 1, 160], G100]],
  ["rice-brown-raw", "Brown rice (raw)", "rice, uncooked", 367, 7.5, 76.2, 2.7, 3.4, [["g", 75, 75]]],
  ["rice-brown-cooked", "Brown rice (cooked)", "rice, boiled", 123, 2.7, 25.6, 1, 1.6, [["cup", 1, 195], G100]],
  ["rice-basmati-raw", "Basmati rice (raw)", "basmati, rice, chawal, uncooked", 356, 8.1, 78, 0.6, 1.3, [["g", 75, 75], ["cup", 1, 185]]],
  ["rice-basmati-cooked", "Basmati rice (cooked)", "basmati, rice, chawal, boiled rice, steamed rice", 121, 2.8, 26.4, 0.2, 0.4, [["cup", 1, 160], G100]],
  ["roti", "Roti / chapati (medium, no oil)", "chapati, chapatti, phulka, fulka, rotli", 264, 9, 51, 2, 6, [["piece", 1, 40]]],
  ["roti-small", "Roti / chapati (small, no oil)", "chapati, chapatti, phulka, fulka, rotli", 264, 9, 51, 2, 6, [["piece", 1, 30]]],
  ["roti-large", "Roti / chapati (large, no oil)", "chapati, chapatti, phulka, fulka, rotli", 264, 9, 51, 2, 6, [["piece", 1, 60]]],
  ["roti-ghee", "Roti with ghee", "chapati, phulka, buttered roti", 300, 8.5, 48, 8, 5.5, [["piece", 1, 45]]],
  ["paratha", "Paratha (plain)", "parantha, parotta, layered roti", 326, 6.4, 45, 13, 4, [["piece", 1, 80]]],
  ["aloo-paratha", "Aloo paratha", "potato paratha, stuffed paratha, parantha", 230, 5, 32, 9, 3, [["piece", 1, 120]]],
  ["naan", "Naan (plain)", "nan, tandoori bread", 291, 9.6, 50.6, 5.7, 2.2, [["piece", 1, 90]]],
  ["puri", "Puri (fried)", "poori", 330, 6, 42, 15, 3, [["piece", 1, 25]]],
  ["bread-white", "Bread, white", "sandwich bread, toast", 265, 9, 49, 3.2, 2.7, [["slice", 1, 25]]],
  ["bread-brown", "Bread, brown / whole wheat", "wheat bread, atta bread, wholemeal, toast", 252, 12.5, 42.7, 3.5, 6, [["slice", 1, 28]]],
  ["bread-multigrain", "Bread, multigrain", "toast, seeded bread", 265, 13.4, 43.3, 4.2, 7.4, [["slice", 1, 28]]],
  ["pav", "Pav (bread roll)", "bun, dinner roll, ladi pav", 280, 8.5, 50, 4.5, 2.5, [["piece", 1, 40]]],
  ["oats", "Oats, rolled (dry)", "oatmeal, porridge oats, rolled oats, jai", 379, 13.2, 67.7, 6.5, 10.1, [["g", 40, 40], ["cup", 1, 80]]],
  ["oats-cooked-water", "Oats cooked in water", "porridge, oatmeal", 71, 2.5, 12, 1.5, 1.7, [["cup", 1, 234], G100]],
  ["cornflakes", "Corn flakes", "cereal, breakfast cereal", 357, 7.5, 84, 0.4, 3.3, [["g", 30, 30]]],
  ["muesli", "Muesli (unsweetened)", "granola, cereal", 367, 10.6, 66, 6, 8, [["g", 45, 45]]],
  ["poha-raw", "Poha (flattened rice, raw)", "beaten rice, aval, chivda rice", 346, 6.6, 77.3, 1.2, null, [["g", 50, 50]]],
  ["poha-cooked", "Poha (cooked)", "kanda poha, aval upma", 180, 3.5, 30, 5, 1.5, [["serving", 1, 150], G100]],
  ["upma", "Upma", "rava upma, sooji upma, uppittu", 160, 4, 24, 5.5, 2, [["serving", 1, 200], G100]],
  ["idli", "Idli", "idly, iddli", 140, 4.5, 29, 0.6, 1.5, [["piece", 1, 40]]],
  ["dosa", "Dosa (plain)", "dosai, sada dosa", 170, 3.9, 27, 5.2, 1.2, [["piece", 1, 80]]],
  ["masala-dosa", "Masala dosa", "dosa, dosai", 180, 3.5, 25, 7, 2, [["piece", 1, 175]]],
  ["uttapam", "Uttapam", "uthappam, oothappam", 160, 4.5, 26, 4.2, 2, [["piece", 1, 120]]],
  ["medu-vada", "Medu vada", "vada, wada, uzhunnu vada", 290, 9, 28, 16, 4, [["piece", 1, 50]]],
  ["sambar", "Sambar", "sambhar", 60, 3, 8, 2, 2, [["serving", 1, 150], ["cup", 1, 240]]],
  ["coconut-chutney", "Coconut chutney", "chutney, nariyal chutney", 200, 3, 8, 18, 4, [["tbsp", 1, 15]]],
  ["dhokla", "Dhokla", "khaman, khaman dhokla", 160, 6, 22, 5, 2, [["piece", 1, 30]]],
  ["pasta-dry", "Pasta (dry)", "spaghetti, penne, macaroni, noodles", 371, 13, 75, 1.5, 3.2, [["g", 80, 80]]],
  ["pasta-cooked", "Pasta (cooked)", "spaghetti, penne, macaroni", 158, 5.8, 31, 0.9, 1.8, [["cup", 1, 140], G100]],
  ["noodles-egg-cooked", "Noodles, egg (cooked)", "egg noodles, hakka noodles, chow mein", 138, 4.5, 25.2, 2.1, 1.2, [["cup", 1, 160], G100]],
  ["quinoa-raw", "Quinoa (raw)", "quinoa uncooked", 368, 14.1, 64.2, 6.1, 7, [["g", 45, 45]]],
  ["quinoa-cooked", "Quinoa (cooked)", "quinoa", 120, 4.4, 21.3, 1.9, 2.8, [["cup", 1, 185], G100]],
  ["corn-sweet", "Sweet corn (boiled)", "corn, maize, bhutta, makka", 96, 3.4, 21, 1.5, 2.4, [["cup", 1, 150], G100]],
  ["popcorn", "Popcorn (air-popped)", "pop corn", 387, 13, 78, 4.5, 15, [["cup", 1, 8]]],
  ["bulgur-cooked", "Dalia / bulgur (cooked)", "broken wheat, daliya, cracked wheat, porridge", 83, 3.1, 18.6, 0.2, 4.5, [["cup", 1, 180], G100]],
  ["atta", "Whole wheat flour (atta)", "atta, wheat flour, gehun", 340, 13.2, 72, 2.5, 10.7, [["g", 100, 100], ["cup", 1, 120]]],
  ["maida", "All-purpose flour (maida)", "maida, refined flour, plain flour", 364, 10.3, 76.3, 1, 2.7, [["g", 100, 100], ["cup", 1, 125]]],
  ["besan", "Chickpea flour (besan)", "besan, gram flour", 387, 22.4, 57.8, 6.7, 10.8, [["g", 50, 50], ["cup", 1, 92]]],
  ["sooji", "Semolina (sooji / rava)", "suji, rava, semolina", 360, 12.7, 72.8, 1.1, 3.9, [["g", 50, 50]]],
  ["ragi", "Ragi flour (finger millet)", "nachni, finger millet, ragi", 320, 7.2, 66.8, 1.9, 11.2, [["g", 50, 50]]],
  ["jowar", "Jowar flour (sorghum)", "jowar, sorghum, jonna", 334, 10.4, 67.7, 1.9, 9.7, [["g", 50, 50]]],
  ["bajra", "Bajra flour (pearl millet)", "bajra, pearl millet, sajje", 348, 11, 61.8, 5.4, 11.5, [["g", 50, 50]]],
  ["sabudana", "Sabudana (tapioca pearls, raw)", "sago, tapioca", 358, 0.2, 88.7, 0, 0.9, [["g", 50, 50]]],
  ["khichdi", "Khichdi", "khichri, kitchari", 120, 4.5, 20, 2.5, 2.5, [["serving", 1, 250], G100]],
  ["veg-pulao", "Veg pulao / biryani", "pulav, vegetable biryani, fried rice", 150, 3.5, 24, 4.5, 1.5, [["serving", 1, 250], G100]],
  ["chicken-biryani", "Chicken biryani", "biryani, biriyani", 170, 8, 22, 5.5, 1, [["serving", 1, 300], G100]],

  // ---------------------------------------------------------------- dals, beans, soy
  ["dal-cooked", "Masoor dal / lentils (cooked, plain)", "dal, daal, dhal, lentils, masoor, red lentils, plain dal", 116, 9, 20.1, 0.4, 7.9, [["serving", 1, 150], ["cup", 1, 200]]],
  ["dal-tadka", "Dal tadka / dal fry", "daal fry, tadka dal, dal makhani", 140, 6.5, 15, 6, 4, [["serving", 1, 200], G100]],
  ["lentils-raw", "Lentils (raw)", "masoor dal, moong dal, dal uncooked", 352, 24.6, 63.4, 1.1, 10.7, [["g", 50, 50]]],
  ["toor-dal-raw", "Toor dal (raw)", "arhar dal, tuvar dal, pigeon peas", 343, 21.7, 62.8, 1.5, 15, [["g", 50, 50]]],
  ["moong-dal-raw", "Moong dal (raw, split yellow)", "mung dal, moong daal, green gram, yellow dal, dhuli moong", 348, 24.5, 59.9, 1.2, 8.2, [["g", 50, 50]]],
  ["chana-dal-raw", "Chana dal (raw)", "chana daal, bengal gram, split chickpeas", 360, 20.5, 60.5, 5.3, 12, [["g", 50, 50]]],
  ["urad-dal-raw", "Urad dal (raw, split)", "urad daal, black gram, maa ki dal, white lentils", 341, 25.2, 59, 1.6, 18.3, [["g", 50, 50]]],
  ["moong-dal-cooked", "Moong dal (cooked, plain)", "mung dal, moong daal, yellow dal", 105, 7, 19.2, 0.4, 7.6, [["serving", 1, 150], ["cup", 1, 200]]],
  ["toor-dal-cooked", "Toor dal (cooked, plain)", "arhar dal, tuvar dal, pigeon peas, sambar dal", 121, 6.8, 23.3, 0.4, 6.7, [["serving", 1, 150], ["cup", 1, 200]]],
  ["rajma-raw", "Rajma (kidney beans, raw)", "kidney beans, red beans, dry rajma", 333, 23.6, 60, 0.8, 24.9, [["g", 50, 50]]],
  ["rajma-boiled", "Rajma (kidney beans, boiled)", "kidney beans, red beans", 127, 8.7, 22.8, 0.5, 6.4, [["cup", 1, 177], G100]],
  ["rajma-curry", "Rajma curry", "rajma masala, rajma chawal", 130, 6, 16, 5, 5, [["serving", 1, 200], G100]],
  ["chickpeas-boiled", "Chana / chickpeas (boiled)", "chole, kabuli chana, garbanzo, kala chana", 164, 8.9, 27.4, 2.6, 7.6, [["cup", 1, 164], G100]],
  ["chickpeas-raw", "Chana / chickpeas (raw)", "kabuli chana, garbanzo, dry chickpeas", 378, 20.5, 63, 6, 12.2, [["g", 50, 50]]],
  ["chole", "Chole (chickpea curry)", "chana masala, chole masala", 150, 6, 18, 6, 5, [["serving", 1, 200], G100]],
  ["moong-sprouts", "Moong sprouts", "sprouts, bean sprouts, mung sprouts", 30, 3, 5.9, 0.2, 1.8, [["cup", 1, 104], G100]],
  ["soya-chunks", "Soya chunks (dry)", "soy chunks, nutrela, meal maker, textured soy", 345, 52, 33, 0.5, 13, [["g", 30, 30]]],
  ["tofu", "Tofu (firm)", "bean curd, soya paneer", 144, 17.3, 2.8, 8.7, 2.3, [G100]],
  ["tofu-silken", "Tofu (soft / silken)", "silken tofu, soft tofu, bean curd, soya paneer", 55, 4.8, 2.9, 2.7, 0.1, [G100]],
  ["tempeh", "Tempeh", "tempe", 192, 20.3, 7.6, 10.8, null, [G100]],
  ["edamame", "Edamame (cooked)", "soybeans, green soybeans", 121, 11.9, 8.9, 5.2, 5.2, [["cup", 1, 155], G100]],
  ["soy-milk", "Soy milk (unsweetened)", "soya milk", 33, 2.9, 1.7, 1.6, 0.4, [["ml", 250, 250]], "ml"],
  ["hummus", "Hummus", "houmous, chickpea dip", 166, 7.9, 14.3, 9.6, 6, [["tbsp", 1, 15], G100]],

  // ---------------------------------------------------------------- dairy
  ["milk-toned", "Milk, toned (3% fat)", "milk, doodh, toned milk", 58, 3, 4.7, 3, 0, [["ml", 250, 250]], "ml"],
  ["milk-double-toned", "Milk, double toned (1.5% fat)", "milk, doodh, low fat milk", 45, 3, 4.8, 1.5, 0, [["ml", 250, 250]], "ml"],
  ["milk-full-cream", "Milk, full cream (6% fat)", "milk, doodh, buffalo milk, full cream, full fat", 86, 3.2, 4.8, 6, 0, [["ml", 250, 250]], "ml"],
  ["milk-whole", "Milk, whole (3.5% fat)", "milk, cow milk, full fat", 64, 3.3, 4.7, 3.6, 0, [["ml", 250, 250]], "ml"],
  ["milk-skim", "Milk, skimmed (0.1% fat)", "milk, doodh, skim milk, skimmed, fat free, nonfat", 34, 3.4, 5, 0.1, 0, [["ml", 250, 250]], "ml"],
  ["curd", "Curd / dahi (whole milk)", "curd, dahi, yogurt, yoghurt, plain yogurt", 61, 3.5, 4.7, 3.3, 0, [["serving", 1, 150], ["cup", 1, 245]]],
  ["curd-low-fat", "Curd / yogurt (low fat)", "curd, dahi, yogurt, yoghurt", 63, 5.3, 7, 1.6, 0, [["serving", 1, 150], ["cup", 1, 245]]],
  ["greek-yogurt", "Greek yogurt (plain, nonfat)", "hung curd, yogurt, yoghurt, skyr", 59, 10.2, 3.6, 0.4, 0, [["g", 170, 170]]],
  ["greek-yogurt-low-fat", "Greek yogurt (plain, low fat)", "hung curd, yogurt, yoghurt", 73, 10, 3.9, 1.9, 0, [["g", 170, 170]]],
  ["paneer", "Paneer (full fat)", "cottage cheese, indian cheese, panir", 265, 18.3, 1.2, 20.8, 0, [G100, ["piece", 1, 25]]],
  ["paneer-low-fat", "Paneer (low fat)", "low fat paneer, toned milk paneer, cottage cheese, panir", 180, 24, 4, 7.5, 0, [G100, ["piece", 1, 25]]],
  ["cheese-cheddar", "Cheese, cheddar", "cheese", 403, 24.9, 1.3, 33.1, 0, [["slice", 1, 20], G100]],
  ["cheese-mozzarella", "Cheese, mozzarella", "cheese, pizza cheese", 300, 22.2, 2.2, 22.4, 0, [["g", 30, 30]]],
  ["cottage-cheese", "Cottage cheese (2% fat)", "cottage cheese, low fat", 81, 10.5, 4.8, 2.3, 0, [["cup", 1, 226], G100]],
  ["butter", "Butter", "makhan, salted butter", 717, 0.9, 0.1, 81.1, 0, [["tbsp", 1, 14], ["tsp", 1, 5]]],
  ["ghee", "Ghee", "clarified butter, desi ghee", 876, 0.3, 0, 99.5, 0, [["tsp", 1, 5], ["tbsp", 1, 13]]],
  ["cream", "Fresh cream (25% fat)", "malai, cream", 247, 2.2, 3.3, 25, 0, [["tbsp", 1, 15]]],
  ["buttermilk", "Buttermilk / chaas", "chaas, chhach, mattha, moru", 40, 3.3, 4.8, 0.9, 0, [["ml", 250, 250]], "ml"],
  ["lassi-sweet", "Lassi (sweet)", "lassi", 90, 2.8, 14, 2.6, 0, [["ml", 250, 250]], "ml"],
  ["ice-cream-vanilla", "Ice cream, vanilla", "ice cream, icecream", 207, 3.5, 23.6, 11, 0.7, [["cup", 1, 66], G100]],
  ["kheer", "Kheer (rice pudding)", "payasam, rice kheer", 130, 3.5, 18, 5, 0.3, [["serving", 1, 150], G100]],
  ["whey", "Whey protein (generic)", "protein powder, whey concentrate, protein shake", 400, 78, 8, 6, null, [["scoop", 1, 30]]],
  ["whey-isolate", "Whey protein isolate (generic)", "protein powder, isolate, protein shake", 370, 88, 3, 1, null, [["scoop", 1, 30]]],

  // ---------------------------------------------------------------- eggs, meat, fish
  ["egg-whole-raw", "Egg, whole (raw, large)", "egg, anda, kacha anda", 143, 12.6, 0.7, 9.5, 0, [["piece", 1, 50]]],
  ["egg-whole-boiled", "Egg, whole (boiled, large)", "boiled egg, egg, anda, ubla anda, hard boiled", 155, 12.6, 1.1, 10.6, 0, [["piece", 1, 50]]],
  ["egg-white", "Egg white (large egg)", "egg whites, albumen, anda safedi", 52, 10.9, 0.7, 0.2, 0, [["piece", 1, 33]]],
  ["egg-yolk", "Egg yolk (large egg)", "yolk, anda zardi", 322, 15.9, 3.6, 26.5, 0, [["piece", 1, 17]]],
  ["omelette", "Omelette", "omelet, egg bhurji, scrambled eggs", 154, 10.6, 0.6, 11.7, 0, [["serving", 1, 120], G100]],
  ["egg-fried", "Egg, fried", "fried egg, sunny side up", 196, 13.6, 0.8, 14.8, 0, [["piece", 1, 46]]],
  ["chicken-breast-raw", "Chicken breast (raw, skinless)", "chicken, murgh, murga, boneless", 120, 22.5, 0, 2.6, 0, [G100]],
  ["chicken-breast-cooked", "Chicken breast (cooked / grilled, skinless)", "chicken, grilled chicken, murgh, murga, boiled chicken, roasted", 165, 31, 0, 3.6, 0, [G100]],
  ["chicken-thigh-raw", "Chicken thigh (raw, skinless)", "chicken, chicken leg, murgh", 121, 19.7, 0, 4.1, 0, [G100]],
  ["chicken-thigh-cooked", "Chicken thigh (cooked, skinless)", "chicken, chicken leg, murgh", 209, 25.9, 0, 10.9, 0, [G100]],
  ["chicken-drumstick-cooked", "Chicken drumstick (cooked, meat only)", "chicken leg, leg piece, tangdi, murgh", 172, 28.3, 0, 5.7, 0, [["piece", 1, 70], G100]],
  ["chicken-mince-raw", "Chicken mince (raw)", "ground chicken, keema, chicken keema, murgh keema", 143, 17.4, 0, 8.1, 0, [G100]],
  ["chicken-curry", "Chicken curry", "murgh curry, chicken gravy", 140, 13, 4, 8, 1, [["serving", 1, 200], G100]],
  ["tandoori-chicken", "Tandoori chicken / tikka", "chicken tikka, tandoori", 150, 22, 3, 5.5, 0.5, [G100]],
  ["butter-chicken", "Butter chicken", "murgh makhani, chicken makhani", 175, 12, 6, 11.5, 1, [["serving", 1, 200], G100]],
  ["mutton-raw", "Mutton / goat (raw)", "goat, mutton, bakra, gosht", 109, 20.6, 0, 2.3, 0, [G100]],
  ["mutton-cooked", "Mutton / goat (cooked)", "goat, mutton, gosht", 143, 27.1, 0, 3, 0, [G100]],
  ["mutton-curry", "Mutton curry", "goat curry, rogan josh", 180, 14, 4, 12, 1, [["serving", 1, 200], G100]],
  ["beef-mince-cooked", "Beef mince, 85% lean (cooked)", "ground beef, minced beef", 250, 25.9, 0, 15.4, 0, [G100]],
  ["fish-white-raw", "Fish, white (raw)", "fish, cod, basa, tilapia, machli, machhi", 82, 17.8, 0, 0.7, 0, [G100]],
  ["fish-white-cooked", "Fish, white (cooked)", "fish, cod, basa, tilapia, grilled fish", 105, 22.8, 0, 0.9, 0, [G100]],
  ["rohu", "Rohu (raw)", "rohu fish, rui, rui maach, carp, machli, fish", 87, 17.2, 0, 2, 0, [G100]],
  ["salmon-raw", "Salmon (raw)", "fish, salmon", 208, 20.4, 0, 13.4, 0, [G100]],
  ["salmon-cooked", "Salmon (cooked)", "fish, salmon, grilled salmon, baked salmon", 206, 22.1, 0, 12.4, 0, [G100]],
  ["mackerel-raw", "Mackerel (raw)", "bangda, fish, surmai", 205, 18.6, 0, 13.9, 0, [G100]],
  ["tuna-canned", "Tuna, canned in water (drained)", "tuna, fish", 116, 25.5, 0, 0.8, 0, [G100]],
  ["tuna-canned-oil", "Tuna, canned in oil (drained)", "tuna, fish", 198, 29.1, 0, 8.2, 0, [G100]],
  ["sardine-canned", "Sardines, canned in oil (drained)", "sardine, mathi, fish", 208, 24.6, 0, 11.5, 0, [G100]],
  ["fish-curry", "Fish curry", "machli curry, meen curry", 120, 13, 4, 6, 0.5, [["serving", 1, 200], G100]],
  ["prawns-raw", "Prawns / shrimp (raw)", "prawn, shrimp, jhinga", 85, 20.1, 0, 0.5, 0, [G100]],
  ["prawns-cooked", "Prawns / shrimp (cooked)", "prawn, shrimp, jhinga", 99, 24, 0.2, 0.3, 0, [G100]],

  // ---------------------------------------------------------------- vegetables & dishes
  ["potato-raw", "Potato (raw)", "aloo, potatoes", 77, 2, 17.5, 0.1, 2.2, [["piece", 1, 150], G100]],
  ["potato-boiled", "Potato (boiled)", "aloo, boiled potato", 87, 1.9, 20.1, 0.1, 1.8, [["piece", 1, 150], G100]],
  ["sweet-potato-raw", "Sweet potato (raw)", "shakarkandi, yam", 86, 1.6, 20.1, 0.1, 3, [["piece", 1, 130], G100]],
  ["sweet-potato-baked", "Sweet potato (baked)", "shakarkandi, roasted sweet potato", 90, 2, 20.7, 0.2, 3.3, [["piece", 1, 115], G100]],
  ["sweet-potato-boiled", "Sweet potato (boiled)", "shakarkandi, boiled sweet potato", 76, 1.4, 17.7, 0.1, 2.5, [["piece", 1, 130], G100]],
  ["broccoli", "Broccoli", "brocoli", 34, 2.8, 6.6, 0.4, 2.6, [["cup", 1, 91], G100]],
  ["spinach", "Spinach", "palak", 23, 2.9, 3.6, 0.4, 2.2, [["cup", 1, 30], G100]],
  ["onion", "Onion", "pyaz, kanda, onions", 40, 1.1, 9.3, 0.1, 1.7, [["piece", 1, 110]]],
  ["tomato", "Tomato", "tamatar, tomatoes", 18, 0.9, 3.9, 0.2, 1.2, [["piece", 1, 120]]],
  ["cucumber", "Cucumber", "kheera, kakdi", 15, 0.7, 3.6, 0.1, 0.5, [["piece", 1, 200]]],
  ["carrot", "Carrot", "gajar, carrots", 41, 0.9, 9.6, 0.2, 2.8, [["piece", 1, 60]]],
  ["cauliflower", "Cauliflower", "gobi, phool gobi", 25, 1.9, 5, 0.3, 2, [["cup", 1, 107], G100]],
  ["cabbage", "Cabbage", "patta gobi, band gobi", 25, 1.3, 5.8, 0.1, 2.5, [["cup", 1, 89], G100]],
  ["capsicum", "Capsicum / bell pepper", "shimla mirch, bell pepper", 20, 0.9, 4.6, 0.2, 1.7, [["piece", 1, 120]]],
  ["peas", "Green peas", "matar, peas", 81, 5.4, 14.5, 0.4, 5.7, [["cup", 1, 145], G100]],
  ["okra", "Okra / bhindi", "bhindi, ladyfinger, lady finger", 33, 1.9, 7.5, 0.2, 3.2, [G100]],
  ["brinjal", "Brinjal / eggplant", "baingan, aubergine, eggplant", 25, 1, 5.9, 0.2, 3, [G100]],
  ["mushroom", "Mushrooms", "mushroom, button mushroom", 22, 3.1, 3.3, 0.3, 1, [["cup", 1, 70], G100]],
  ["green-beans", "Green beans", "french beans, beans", 31, 1.8, 7, 0.2, 2.7, [["cup", 1, 100], G100]],
  ["lauki", "Bottle gourd (lauki)", "lauki, doodhi, ghiya, calabash", 14, 0.6, 3.4, 0, 0.5, [G100]],
  ["lettuce", "Lettuce", "salad leaves", 15, 1.4, 2.9, 0.2, 1.3, [["cup", 1, 36], G100]],
  ["beetroot", "Beetroot", "chukandar, beet", 43, 1.6, 9.6, 0.2, 2.8, [["piece", 1, 82]]],
  ["mixed-veg-sabzi", "Mixed veg sabzi", "sabji, subzi, vegetable curry", 90, 2.5, 9, 5, 3, [["serving", 1, 150], G100]],
  ["aloo-sabzi", "Aloo sabzi", "potato curry, aloo bhaji, sabji", 105, 2, 14, 4.5, 2, [["serving", 1, 150], G100]],
  ["palak-paneer", "Palak paneer", "saag paneer", 150, 7, 6, 11, 2, [["serving", 1, 200], G100]],
  ["paneer-curry", "Paneer butter masala", "paneer makhani, shahi paneer, paneer curry", 200, 7.5, 8, 15.5, 1.5, [["serving", 1, 200], G100]],

  // ---------------------------------------------------------------- fruit
  ["banana", "Banana (medium)", "kela, bananas", 89, 1.1, 22.8, 0.3, 2.6, [["piece", 1, 118]]],
  ["banana-small", "Banana (small)", "kela, bananas", 89, 1.1, 22.8, 0.3, 2.6, [["piece", 1, 101]]],
  ["banana-large", "Banana (large)", "kela, bananas", 89, 1.1, 22.8, 0.3, 2.6, [["piece", 1, 136]]],
  ["apple", "Apple (medium)", "seb, apples", 52, 0.3, 13.8, 0.2, 2.4, [["piece", 1, 180]]],
  ["mango", "Mango", "aam, mangoes", 60, 0.8, 15, 0.4, 1.6, [["cup", 1, 165], ["piece", 1, 200]]],
  ["orange", "Orange", "santra, narangi, oranges", 47, 0.9, 11.8, 0.1, 2.4, [["piece", 1, 130]]],
  ["papaya", "Papaya", "papita", 43, 0.5, 10.8, 0.3, 1.7, [["cup", 1, 145], G100]],
  ["watermelon", "Watermelon", "tarbooz, tarbuj", 30, 0.6, 7.6, 0.2, 0.4, [["cup", 1, 152], G100]],
  ["grapes", "Grapes", "angoor", 69, 0.7, 18.1, 0.2, 0.9, [["cup", 1, 151], G100]],
  ["pineapple", "Pineapple", "ananas", 50, 0.5, 13.1, 0.1, 1.4, [["cup", 1, 165], G100]],
  ["pomegranate", "Pomegranate", "anar", 83, 1.7, 18.7, 1.2, 4, [["cup", 1, 174], G100]],
  ["guava", "Guava", "amrood, peru", 68, 2.6, 14.3, 1, 5.4, [["piece", 1, 100]]],
  ["strawberries", "Strawberries", "strawberry", 32, 0.7, 7.7, 0.3, 2, [["cup", 1, 152], G100]],
  ["blueberries", "Blueberries", "blueberry", 57, 0.7, 14.5, 0.3, 2.4, [["cup", 1, 148], G100]],
  ["pear", "Pear", "nashpati, naspati", 57, 0.4, 15.2, 0.1, 3.1, [["piece", 1, 178]]],
  ["kiwi", "Kiwi", "kiwifruit", 61, 1.1, 14.7, 0.5, 3, [["piece", 1, 75]]],
  ["chikoo", "Chikoo / sapodilla", "chiku, sapota, sapodilla", 83, 0.4, 20, 1.1, 5.3, [["piece", 1, 100]]],
  ["avocado", "Avocado", "butter fruit", 160, 2, 8.5, 14.7, 6.7, [["piece", 1, 150]]],
  ["dates", "Dates", "khajur, khajoor", 282, 2.5, 75, 0.4, 8, [["piece", 1, 8]]],
  ["raisins", "Raisins", "kishmish, sultanas", 299, 3.1, 79.2, 0.5, 3.7, [["g", 20, 20]]],
  ["coconut-fresh", "Coconut (fresh)", "nariyal, coconut meat", 354, 3.3, 15.2, 33.5, 9, [["g", 30, 30]]],
  ["coconut-desiccated", "Coconut (desiccated)", "dry coconut, copra, khopra", 660, 6.9, 23.7, 64.5, 16.3, [["tbsp", 1, 5]]],

  // ---------------------------------------------------------------- nuts & seeds
  ["peanuts", "Peanuts (raw)", "groundnuts, moongphali, mungfali", 567, 25.8, 16.1, 49.2, 8.5, [["g", 30, 30]]],
  ["peanuts-roasted", "Peanuts (dry roasted)", "groundnuts, roasted peanuts, moongphali", 585, 24.4, 21.3, 49.7, 8.4, [["g", 30, 30]]],
  ["peanut-butter", "Peanut butter", "pb, peanut spread", 588, 25.1, 19.6, 50.4, 6, [["tbsp", 1, 16]]],
  ["almonds", "Almonds", "badam, almond", 579, 21.2, 21.6, 49.9, 12.5, [["g", 28, 28], ["piece", 1, 1.2]]],
  ["cashews", "Cashews", "kaju, cashew nuts", 553, 18.2, 30.2, 43.9, 3.3, [["g", 28, 28], ["piece", 1, 1.5]]],
  ["walnuts", "Walnuts", "akhrot, walnut", 654, 15.2, 13.7, 65.2, 6.7, [["g", 28, 28]]],
  ["pistachios", "Pistachios", "pista", 560, 20.2, 27.2, 45.3, 10.6, [["g", 28, 28]]],
  ["chia-seeds", "Chia seeds", "chia", 486, 16.5, 42.1, 30.7, 34.4, [["tbsp", 1, 12]]],
  ["flax-seeds", "Flax seeds", "alsi, linseed, flaxseed", 534, 18.3, 28.9, 42.2, 27.3, [["tbsp", 1, 10]]],
  ["pumpkin-seeds", "Pumpkin seeds", "pepitas, kaddu seeds", 559, 30.2, 10.7, 49.1, 6, [["g", 28, 28]]],
  ["sunflower-seeds", "Sunflower seeds", "surajmukhi seeds", 584, 20.8, 20, 51.5, 8.6, [["g", 28, 28]]],
  ["makhana", "Makhana (fox nuts)", "fox nut, lotus seeds, phool makhana", 347, 9.7, 76.9, 0.1, null, [["cup", 1, 32], G100]],

  // ---------------------------------------------------------------- fats, sugars, spreads
  ["olive-oil", "Olive oil", "oil", 884, 0, 0, 100, 0, [["tbsp", 1, 13.5], ["tsp", 1, 4.5]]],
  ["sunflower-oil", "Sunflower oil", "oil, refined oil, cooking oil", 884, 0, 0, 100, 0, [["tbsp", 1, 13.6], ["tsp", 1, 4.5]]],
  ["mustard-oil", "Mustard oil", "oil, sarson tel", 884, 0, 0, 100, 0, [["tbsp", 1, 14], ["tsp", 1, 4.5]]],
  ["coconut-oil", "Coconut oil", "oil, nariyal tel", 892, 0, 0, 99.1, 0, [["tbsp", 1, 13.6], ["tsp", 1, 4.5]]],
  ["vegetable-oil", "Vegetable oil (generic)", "oil, cooking oil, refined oil, groundnut oil", 884, 0, 0, 100, 0, [["tbsp", 1, 13.6], ["tsp", 1, 4.5]]],
  ["mayonnaise", "Mayonnaise", "mayo", 680, 1, 0.6, 75, 0, [["tbsp", 1, 14]]],
  ["sugar", "Sugar", "cheeni, white sugar", 387, 0, 100, 0, 0, [["tsp", 1, 4], ["tbsp", 1, 12.5]]],
  ["jaggery", "Jaggery", "gur, gud", 383, 0.4, 95, 0.1, null, [["g", 10, 10]]],
  ["honey", "Honey", "shahad, madh", 304, 0.3, 82.4, 0, 0.2, [["tbsp", 1, 21], ["tsp", 1, 7]]],
  ["jam", "Jam", "fruit jam, preserve", 278, 0.4, 68.9, 0.1, 1.1, [["tbsp", 1, 20]]],
  ["ketchup", "Tomato ketchup", "ketchup, tomato sauce", 112, 1.2, 26.5, 0.2, 0.3, [["tbsp", 1, 17]]],
  ["dark-chocolate", "Dark chocolate (70–85%)", "chocolate", 598, 7.8, 45.9, 42.6, 10.9, [["g", 20, 20]]],
  ["milk-chocolate", "Milk chocolate", "chocolate", 535, 7.7, 59.4, 29.7, 3.4, [["g", 20, 20]]],

  // ---------------------------------------------------------------- snacks & fast food
  ["samosa", "Samosa", "samosa, aloo samosa", 262, 4.5, 30, 14, 2.5, [["piece", 1, 90]]],
  ["potato-chips", "Potato chips", "chips, crisps, wafers", 536, 7, 53, 34.6, 4.4, [["g", 30, 30]]],
  ["french-fries", "French fries", "fries, chips", 312, 3.4, 41, 15, 3.8, [["serving", 1, 117], G100]],
  ["pizza-cheese", "Pizza, cheese", "pizza, margherita", 266, 11.4, 33.3, 9.7, 2.3, [["slice", 1, 107]]],

  // ---------------------------------------------------------------- drinks
  ["cola", "Cola", "coke, soft drink, soda, pepsi, cold drink", 42, 0, 10.6, 0, 0, [["ml", 330, 330]], "ml"],
  ["orange-juice", "Orange juice", "juice, oj", 45, 0.7, 10.4, 0.2, 0.2, [["ml", 250, 250]], "ml"],
  ["coconut-water", "Coconut water", "nariyal pani, tender coconut", 19, 0.7, 3.7, 0.2, 1.1, [["ml", 250, 250]], "ml"],
  ["chai", "Tea with milk and sugar", "chai, tea, masala chai", 40, 1.4, 6, 1.2, 0, [["ml", 150, 150]], "ml"],
  ["coffee-black", "Coffee, black", "coffee, americano, espresso", 2, 0.3, 0, 0, 0, [["ml", 240, 240]], "ml"],
  ["latte", "Coffee with milk (latte)", "coffee, cappuccino, latte, filter coffee", 54, 3, 4.6, 2.8, 0, [["ml", 240, 240]], "ml"],
  ["almond-milk", "Almond milk (unsweetened)", "almond milk", 15, 0.6, 0.3, 1.2, null, [["ml", 250, 250]], "ml"],
  ["coconut-milk", "Coconut milk (canned)", "coconut milk", 197, 2, 2.8, 21.3, null, [["ml", 100, 100]], "ml"],
  ["beer", "Beer (regular)", "beer, lager", 43, 0.5, 3.6, 0, 0, [["ml", 330, 330]], "ml", true],
  ["wine-red", "Wine, red", "wine", 85, 0.1, 2.6, 0, 0, [["ml", 150, 150]], "ml", true],
  ["spirits", "Spirits (40% alcohol)", "whisky, whiskey, vodka, rum, gin, alcohol, peg", 222, 0, 0, 0, 0, [["ml", 30, 30]], "ml", true],
];

export const REF_ID_PREFIX = "ref-";
export const REF_NOTE_PREFIX = "Common foods";

const splitAliases = (s: string) => s.split(",").map((a) => a.trim().toLowerCase()).filter(Boolean);

export const COMMON_FOODS: RefFood[] = ROWS.map(([slug, name, aliases, kcal, protein, carbs, fat, fiber, servings, base, alcohol]) => ({
  id: REF_ID_PREFIX + slug, name, aliases: splitAliases(aliases), base: base ?? "g",
  kcal, protein, carbs, fat, fiber, servings, ...(alcohol ? { alcohol } : {}),
}));

const BY_ID = new Map(COMMON_FOODS.map((r) => [r.id, r]));
export const commonFoodById = (id: string) => BY_ID.get(id) ?? null;

const round1 = (v: number) => Math.round(v * 10) / 10;
const scale = (v: number | null, f: number) => (v === null ? null : round1(v * f));

/** Nutrients for `amount` g/ml of a reference food. */
export function refNutrients(r: RefFood, amount: number): Nutrients {
  const f = amount / 100;
  return { calories: scale(r.kcal, f), protein: scale(r.protein, f), carbs: scale(r.carbs, f), fat: scale(r.fat, f), fiber: scale(r.fiber, f), micros: {} };
}

/** Food fields for a reference item, using its default serving. */
export function refToFoodFields(r: RefFood, servingIndex = 0) {
  const [unit, qty, amount] = r.servings[servingIndex] ?? r.servings[0];
  const own = unit === r.base;
  return {
    name: r.name,
    brand: null,
    servingQty: qty,
    servingUnit: unit,
    // grams of the serving let it be logged in g / oz too (never for ml-based drinks)
    servingGrams: own || r.base === "ml" ? null : amount,
    nutrients: refNutrients(r, amount),
    source: "imported" as const,
    sourceNote: `${REF_NOTE_PREFIX} · ${r.id}`,
    favorite: false,
  };
}

/** An in-memory (unsaved) Food for a reference item. Its id is the ref id. */
export function refToFood(r: RefFood): Food {
  return { ...refToFoodFields(r), id: r.id, createdAt: "", updatedAt: "", deletedAt: null, rev: 0, archived: false, lastUsedAt: null };
}

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9%]+/g, " ").trim();
const INDEX = COMMON_FOODS.map((r, i) => {
  const name = norm(r.name);
  const aliases = r.aliases.map(norm);
  return { r, i, name, aliases, tokens: `${name} ${aliases.join(" ")}`.split(" ") };
});

/**
 * Search the library by name and aliases; every query word must start a word of either
 * ("cooked" does not match "uncooked").
 * Ranking: name starts with query > an alias equals it > an alias starts with it > word match; ties keep library order.
 */
export function searchCommonFoods(query: string, limit = 8): RefFood[] {
  const q = norm(query);
  if (!q) return [];
  const words = q.split(" ");
  const out: { r: RefFood; i: number; s: number }[] = [];
  for (const it of INDEX) {
    if (!words.every((w) => it.tokens.some((t) => t.startsWith(w)))) continue;
    let s = 0;
    if (it.name.startsWith(q)) s += 100;
    else if (it.aliases.some((a) => a === q)) s += 90;
    else if (it.aliases.some((a) => a.startsWith(q))) s += 70;
    if (words.every((w) => it.name.split(" ").some((t) => t.startsWith(w)))) s += 20;
    out.push({ r: it.r, i: it.i, s });
  }
  return out.sort((a, b) => b.s - a.s || a.i - b.i).slice(0, limit).map((x) => x.r);
}
