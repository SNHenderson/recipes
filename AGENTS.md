# Weeknight Planner: agent guide

A static site (GitHub Pages) that plans Monday–Thursday dinners for a family of two adults and two toddlers, then builds a grocery list. No build step and no backend.

| File | What it holds |
|---|---|
| `recipes.js` | `COMPONENTS`, `SIDES`, `RECIPES` (all the data) |
| `ingredients.js` | `INGREDIENTS` (every valid ingredient name) and `STAPLES` (always on hand) |
| `app.js` | Planner, scoring, scaling, grocery list, saved-week memory |
| `GAPS.md` | Leftover ingredients that no second recipe uses yet |

## The one rule: never guess

Every ingredient and amount comes from the source, or from the household. If a source doesn't say something (an amount, a time, a serving count), ask. Don't fill it in from memory. Shortcuts and swaps are written into the `qty` text (`"in place of chickpeas"`, `"frozen raw, peeled"`) so the change stays visible.

## Adding a recipe

### 1. Get the source text

| Source | How |
|---|---|
| Most recipe sites (Serious Eats, Smitten Kitchen, Bon Appétit, Love and Lemons, Sally's, RecipeTin Eats) | Plain fetching is often blocked. Use the Playwright browser tools and read the JSON-LD `@type: Recipe` block (`recipeIngredient`, `recipeYield`, `totalTime`) |
| vegrecipesofindia.com | JSON-LD, or `.wprm-recipe-ingredient` elements |
| food.ndtv.com | No JSON-LD. Read `document.body.innerText` after "Ingredients" |
| YouTube | `window.ytInitialPlayerResponse.videoDetails.shortDescription`. Chinese Cooking Demystified descriptions usually link a Reddit write-up |
| Reddit (r/Cooking) | `https://www.reddit.com/...`, read `shreddit-post [slot='text-body']`. old.reddit times out |
| whattocook.substack.com (Caroline Chambers) | Mostly paywalled. Ask for a screenshot or PDF. Some show ingredients before the paywall |
| Photos | HEIC won't read directly. Convert first: `sips -s format jpeg -Z 2000 in.HEIC --out out.jpg`. Copy lines exactly. Mark anything cut off or blurry and ask about it |
| PDFs | Read them directly |
| Household's own recipe | `source: ""`. Write only the items they list, with no amounts unless they give them |

Serious Eats search works in the browser: `https://www.seriouseats.com/search?q=...`. WebSearch can't reach seriouseats.com.

### 2. Write the entry in `RECIPES`

```js
{
  name: "Shrimp fried rice",
  serves: 2,
  sides: ["Smashed cucumber"],
  cook: "me",
  family: "fried rice",
  season: "year_round",
  fast: true,
  scales: true,
  source: "https://www.seriouseats.com/shrimp-fried-rice-5189755",
  ingredients: [
    { item: "white rice", qty: "2 cups (12 ounces) cooked, ideally day-old" },
    { item: "lettuce", qty: "6 ounces iceberg (about 1/4 head)", use: 0.25 },
    { item: "shrimp", qty: "frozen raw, peeled, 6 ounces large" },
  ],
},
```

| Field | Meaning and how to set it |
|---|---|
| `name` | Short and recognizable |
| `serves` | The serving count the source states. Leave it out when the recipe has no amounts. The planner scales every recipe to 6 servings (4 at dinner plus 2 lunches) using 6 ÷ serves, rounded to the nearest ½. Per-plate or per-sandwich recipes use `serves: 1` |
| `cook` | `"me"` or `"wife"`. Defaults: wife cooks Monday (long) and Wednesday (short); "me" cooks Tuesday and Thursday with about 30 minutes. If both cook a dish, enter it twice |
| `family` | Recipes in the same family never land in the same week. Reuse an existing family when the dish fills the same slot (`sheet pan`, `curry`, `noodles`, `pasta`, `sandwich`, `breakfast`, `soup`, `rice bowl`, `cheesy rice`, `fried rice`, `grain bowl`, `casserole`, `meat and potatoes`, `stewed beans`, `tacos`, `burgers`, `meatballs`, `quick`, …). Families are formats, not cuisines. Before making a new one, check whether the dish fits an existing format. Keep rice spread across a few families so a week can still have more than one rice dinner. Otherwise use a new one. Don't create a `seafood` family, since that would cap fish at one night a week |
| `season` | `"year_round"`, `"cool"` (Oct–Apr) or `"summer"` (May–Sep). Never both cool and summer |
| `fast` | Use the source's stated total time: about 35 min or less is fast. Pressure cooker recipes count as fast. If no total time is stated, add up the step times and say what you decided. Hands-off simmering can count as fast if the household agrees |
| `scales` | Almost always `true` (double it, or use a second pan) |
| `source` | URL, or a book name and page |
| `easy` | `true` for "barely a recipe" dinners. Busy nights draw only from these |
| `busyOnly` | `true` if it should appear only on busy nights (quesadillas, snack plate, bagels and lox) |
| `processed` | `true` for sausage, brats, deli meat, bacon, ham, salumi or pre-cooked sausage. A week with 2 or more gets a penalty |
| `ahead` | A plain make-ahead note shown in Make ahead (for example "soak dal overnight") |
| `sides` | Names of `SIDES` the planner may pair with it (see below) |

**A variant** (meat sauce, a seafood swap) is a copy with one line changed (`qty: "in place of chicken"`), the same `family`, and a distinct `name`.

### 3. Ingredient lines

`{ item, qty, optional, use }` or `{ component: "Name" }`.

- **`item` must be a name in `INGREDIENTS`.** Reuse existing names so the planner can pair leftovers. One thing, one name: `lettuce` (not `bibb lettuce`), `serrano chilies` (also green and red chilies), `tomato` (also plum), `potatoes`, `onion` versus `red onion` (different), `scallions`, `cilantro`, `canned chickpeas`, `dried pasta` (shape in `qty`), `oil` (neutral) versus `extra virgin olive oil`, `boneless chicken thighs`, `salmon filets`, `shrimp`, `white fish`. Put varieties, brands and cuts in `qty`.
- **`qty`** is the source text. Leave out water. Combine repeats of the same item into one line (`"2 tablespoons + 1/2 teaspoon"`). Write sizes with a hyphen (`"28-ounce can"`, `"2-inch knob"`) so the scaler won't multiply them. Use digits rather than words where you can. Interpretation for readability is allowed, for example `"1 (15.5-ounce) can"`.
- **`optional: true`** is for garnishes, "for serving" items and toppings. Optional lines are ignored in scoring and shown in their own grocery section.
- **`use`** is the fraction of a store pack this line uses as written, before scaling (`use: 0.25` is a quarter of the pack). Set it when the recipe uses only part of a perishable pack and the rest would spoil: herb bunches, scallions, half a cabbage, a carton of cream, a bag of greens, half a pepper. The item needs an entry in `PACKS` in `ingredients.js`, which holds the household's usual Wegmans pack and its price. Work the fraction out from the source amount and the pack size. When the source gives no amount, ask. Don't set `use` on items used whole (a block of paneer, a can, a bag of spinach the household uses up) or items that keep (onions, red onions, tortillas, cheese, frozen anything). A required `PACKS` item without `use` counts as using up whatever is left of that pack. Staples never get `use`.
  Conversions used so far: a bunch of scallions is about 7 (1 cup sliced). A herb bunch is about 1 1/4 cups chopped. A handful of herbs is 1/4 cup, and a large handful is 1/2 cup. Celery has about 9 ribs. An iceberg head is about 4 cups shredded. Green cabbage is about 4 cups shredded per pound, so the 3-pound head is about 12 cups. The 6-ounce spinach bag is about 7 cups loose, and the spring mix about 6 cups. The 6-ounce feta is about 1 1/2 cups crumbled.
- **Any herbs:** if the dish works with whatever herb is around, use `item: "fresh tender herbs"` (a wildcard matching parsley, cilantro, mint, dill and basil). If the herb is the point of the dish (cilantro in dal, mint in the pita chop, basil in pesto), name it.
- **`"green beans or broccoli"`** is the other wildcard ("whichever is around").

### 4. Components

These are make-ahead batches such as sauces, glazes, dressings and spice blends, used by one or more dinners or sides. They live in `COMPONENTS` with `name`, `source` and `ingredients`, and a dish references one with `{ component: "Tzatziki" }`. Component ingredients appear once per week on the grocery list, **never scaled**. Make a component when a source makes a batch that keeps (pesto, lemon vinaigrette, tzatziki, zha jiang sauce, Shaxian sauces), or when two dishes share it. If the household uses a shortcut instead (for example garam masala in place of a Madras blend), write that inline rather than as a component.

### 5. Sides

`SIDES` entries look like dinners: `name`, optional `serves`, optional `season`, `source`, `ingredients`, and they can use components. To attach one, list it in the dinner's `sides`. The planner picks one side per dinner, never the same side twice in a week, and chooses with leftover pairing in mind. Sides exist to put a vegetable next to dinners that don't have one. Household rules:
- No sides for curries, sheet pans, soups, bowls or breakfast.
- No chips.
- Sandwiches get coleslaw or green salad.

Existing vegetable sides to reuse: broccoli (steamed or roasted), Sichuan dry-fried green beans, romesco green beans (summer), roasted Brussels sprouts, roasted kale, kale salad, steamed peas, roasted carrots (wife's long nights only), green salad with lemon vinaigrette, smashed cucumber, and the noodle sides.

### 6. Register names, validate, commit

1. Add any new `item` names to `INGREDIENTS`, keeping it sorted. Add true pantry items to `STAPLES` (display only, since staples show in a collapsed "check you have" section).
   Put each new item in its store section in `CATEGORIES` (PRODUCE, DAIRY/FRIDGE, MEAT, FROZEN, ASIAN MARKET, INDIAN MARKET). Anything not listed shows under DRY/CANNED GOODS. Meat and seafood placement matters: a dinner counts as vegetarian when none of its required items are in MEAT or the `SEAFOOD` set in `app.js`.
2. Run the checks. All three must pass:

```sh
node --check recipes.js && node --check ingredients.js && node --check app.js
node -e '
const fs=require("fs");const vm=require("vm");
const ctx={document:{getElementById:()=>({addEventListener(){}})},console,localStorage:{getItem(){return null},setItem(){}}};vm.createContext(ctx);
const app=fs.readFileSync("app.js","utf8").split("document.getElementById(\"regenerate\")")[0];
vm.runInContext(fs.readFileSync("ingredients.js","utf8")+fs.readFileSync("recipes.js","utf8")+app+`
const known=new Set(INGREDIENTS);const bad=[];
for(const d of RECIPES.concat(COMPONENTS,SIDES))for(const i of d.ingredients){if(i.item&&!known.has(i.item))bad.push(d.name+": "+i.item);if(i.component&&!findComponent(i.component))bad.push(d.name+": component "+i.component);}
for(const r of RECIPES)for(const s of r.sides||[])if(!findSide(s))bad.push(r.name+": side "+s);
for(const s of STAPLES)if(!known.has(s))bad.push("staple "+s);
for(const d of RECIPES.concat(COMPONENTS,SIDES))for(const i of d.ingredients)if(i.use&&!PACKS[i.item]&&i.item!=="fresh tender herbs")bad.push(d.name+": no pack for "+i.item);
for(const k of Object.keys(PACKS))if(!known.has(k))bad.push("pack "+k);
console.log(bad.length?bad:"ok");pickPlan();`,ctx);'
```

3. **Check pairing.** If a new `use` item has no other required user in the same season, add it to `GAPS.md`, or make it optional or unmarked if the household agrees.
4. **Optional sanity check of frequency.** Run `pickPlan()` a few thousand times in that same harness and make sure the new recipe isn't at 0% or dominating (over 30% of weeks).
5. Commit and push. Pages redeploys in about a minute, and `git push` is the deploy.

## Household preferences that affect choices

- **Weeknights:** about 30 minutes for "me", no frying, low cleanup. A pressure cooker is fine.
- **Cooks:** the wife's nights have one long and one short recipe. She doesn't cook fish, so new seafood goes on "me" nights.
- **Ingredients:** ethnic ingredients come from Indian and Asian stores, so they're cheap. Salmon and shrimp are frozen (salmon burgers use fresh). Greek yogurt, nori and herbs-for-baked-feta are treated as on hand.
- **Dislikes:** no arugula, no goat cheese. Spice and toddler safety are handled at the table, so don't adjust recipes for them.
- **Goals:** more fish (variants and new "me" dinners). Variety comes from families, so avoid near-duplicates of existing dinners.

## Scoring, for reference (`WEIGHTS` in `app.js`)

| Situation | Score |
|---|---|
| Each dollar of pack left over at the end of the week (sum of `use` × scale per item, rounded up to whole packs, times the `PACKS` price; wildcard herbs fill whichever bunch is already open) | −1 |
| A component shared by 2 dinners | +2 |
| Fast or long recipe matches the night | ±1 |
| Each processed-meat dinner beyond the first | −2 |
| 2+ vegetarian dinners on non-busy nights | +1 |

Tapping Generate fills the nights one at a time in random order, one dinner per family, skipping dinners from the last 2 weeks saved with "Use this week". Each dinner's chance is its variety weight (1 ÷ √family size, split across its side options) × e^(score gain ÷ `PICK_TEMPERATURE`), so dinners that fit the nights already picked are likelier without being certain. Swap redraws one night the same way. Lower `PICK_TEMPERATURE` means less waste and less variety.
