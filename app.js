const WEIGHTS = {
  leftoverUsed: 2,
  flexibleLeftoverUsed: 1,
  leftoverWasted: -1,
  componentShared: 2,
  extraProcessedMeat: -2,
  twoVegetarian: 3,
  fastMatch: 1,
  fastMismatch: -1,
};
const KNOWN_INGREDIENTS = new Set(INGREDIENTS);
const KNOWN_STAPLES = new Set(STAPLES);
const WILDCARDS = {
  "fresh tender herbs": ["parsley", "cilantro", "mint", "dill", "basil"],
  "green beans or broccoli": ["green beans", "broccoli"],
};
const CANDIDATE_WEEKS = 30;
const CATEGORY_ORDER = ["PRODUCE", "DAIRY/FRIDGE", "MEAT", "FROZEN", "DRY/CANNED GOODS", "ASIAN MARKET", "INDIAN MARKET"];
const SEAFOOD = new Set(["salmon filets", "shrimp", "white fish", "canned chopped clams", "smoked salmon"]);
const MEMORY_WEEKS = 2;
const SAVED_WEEKS_KEY = "weeknight-planner.saved-weeks";
const TARGET_SERVINGS = 6;
const NUMBER_WORDS = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
};
const FRACTION_DENOMINATORS = [2, 3, 4, 8];
const UNSCALABLE_QTY = /for serving|as required|as needed|to taste|for garnish|for cooking|store-bought|premade/i;

const nights = [
  { day: "Mon", cook: "wife", length: "long", scaleUp: false, busy: false },
  { day: "Tue", cook: "me", length: "short", scaleUp: false, busy: false },
  { day: "Wed", cook: "wife", length: "short", scaleUp: false, busy: false },
  { day: "Thu", cook: "me", length: "short", scaleUp: false, busy: false },
];

let currentPlan = [];
let generated = false;

function currentSeason() {
  const month = new Date().getMonth() + 1;
  if (month >= 5 && month <= 9) {
    return "summer";
  }
  return "cool";
}

function inSeason(entry, season) {
  if (!entry.season || entry.season === "year_round") {
    return true;
  }
  return entry.season === season;
}

function prefersFast(night) {
  if (night.busy) {
    return true;
  }
  if (night.cook === "me") {
    return true;
  }
  return night.length === "short";
}

function findComponent(name) {
  return COMPONENTS.find(function (component) {
    return component.name === name;
  });
}

function findSide(name) {
  return SIDES.find(function (side) {
    return side.name === name;
  });
}

function dishesOf(meal) {
  if (!meal) {
    return [];
  }
  if (meal.side) {
    return [meal.recipe, meal.side];
  }
  return [meal.recipe];
}

function toggle(night, key, labelText) {
  const label = el("label");
  const input = document.createElement("input");
  input.type = "checkbox";
  input.checked = night[key];
  input.addEventListener("change", function () {
    night[key] = input.checked;
    render();
  });
  label.appendChild(input);
  label.appendChild(document.createTextNode(" " + labelText));
  return label;
}

function optionsFor(night, season) {
  const options = [];
  for (const recipe of RECIPES) {
    if (night.busy) {
      if (!recipe.easy) {
        continue;
      }
    } else if (recipe.cook !== night.cook || recipe.busyOnly) {
      continue;
    }
    if (!inSeason(recipe, season)) {
      continue;
    }
    if (night.scaleUp && !recipe.scales) {
      continue;
    }
    const sideNames = recipe.sides || [];
    const sides = sideNames.map(findSide).filter(function (side) {
      return side && inSeason(side, season);
    });
    if (sides.length === 0) {
      options.push({ recipe: recipe, side: null });
      continue;
    }
    for (const side of sides) {
      options.push({ recipe: recipe, side: side });
    }
  }
  return options;
}

function randomItem(list) {
  return list[Math.floor(Math.random() * list.length)];
}

function pickFamily(recipes) {
  const sizes = new Map();
  for (const recipe of recipes) {
    sizes.set(recipe.family, (sizes.get(recipe.family) || 0) + 1);
  }
  let total = 0;
  for (const size of sizes.values()) {
    total += Math.sqrt(size);
  }
  let roll = Math.random() * total;
  for (const [family, size] of sizes) {
    roll -= Math.sqrt(size);
    if (roll < 0) {
      return family;
    }
  }
  return recipes[0].family;
}

function randomWeek(optionLists) {
  const chosen = [];
  const usedFamilies = new Set();
  const usedSides = new Set();
  for (const options of optionLists) {
    const open = options.filter(function (meal) {
      if (usedFamilies.has(meal.recipe.family)) {
        return false;
      }
      return !(meal.side && usedSides.has(meal.side));
    });
    if (open.length === 0) {
      chosen.push(null);
      continue;
    }
    const recipes = Array.from(new Set(open.map(function (meal) {
      return meal.recipe;
    })));
    const family = pickFamily(recipes);
    const recipe = randomItem(recipes.filter(function (option) {
      return option.family === family;
    }));
    const meal = randomItem(open.filter(function (option) {
      return option.recipe === recipe;
    }));
    chosen.push(meal);
    usedFamilies.add(family);
    if (meal.side) {
      usedSides.add(meal.side);
    }
  }
  return chosen;
}

function requiredItems(dish) {
  return dish.ingredients.filter(function (ingredient) {
    return !ingredient.component && !ingredient.optional;
  });
}

function componentNames(dish) {
  return dish.ingredients
    .filter(function (ingredient) {
      return ingredient.component;
    })
    .map(function (ingredient) {
      return ingredient.component;
    });
}

function mealDishes(meal) {
  const dishes = dishesOf(meal);
  const names = new Set();
  for (const dish of dishes) {
    for (const name of componentNames(dish)) {
      names.add(name);
    }
  }
  for (const name of names) {
    const component = findComponent(name);
    if (component) {
      dishes.push(component);
    }
  }
  return { dishes: dishes, components: names };
}

const mealSummaries = new WeakMap();

function mealSummary(meal) {
  if (mealSummaries.has(meal)) {
    return mealSummaries.get(meal);
  }
  const parts = mealDishes(meal);
  const items = new Set();
  const leftovers = new Set();
  for (const dish of parts.dishes) {
    for (const ingredient of requiredItems(dish)) {
      if (ingredient.leftover) {
        leftovers.add(ingredient.item);
      }
      items.add(ingredient.item);
    }
  }
  const wildcards = new Set();
  for (const [wildcard, members] of Object.entries(WILDCARDS)) {
    if (items.has(wildcard)) {
      wildcards.add(wildcard);
    } else if (members.some(function (member) {
      return items.has(member);
    })) {
      items.add(wildcard);
    }
  }
  const summary = { items: items, leftovers: leftovers, components: parts.components, wildcards: wildcards };
  mealSummaries.set(meal, summary);
  return summary;
}

function planUsage(plan) {
  const itemCounts = new Map();
  const componentCounts = new Map();
  const leftovers = new Set();
  for (const meal of plan) {
    if (!meal) {
      continue;
    }
    const summary = mealSummary(meal);
    for (const name of summary.components) {
      componentCounts.set(name, (componentCounts.get(name) || 0) + 1);
    }
    for (const item of summary.leftovers) {
      leftovers.add(item);
    }
    for (const item of summary.items) {
      itemCounts.set(item, (itemCounts.get(item) || 0) + 1);
    }
  }
  return { itemCounts: itemCounts, leftovers: leftovers, componentCounts: componentCounts };
}

function sharedLabels(meal, usage) {
  const labels = new Set();
  for (const dish of mealDishes(meal).dishes) {
    for (const ingredient of requiredItems(dish)) {
      if (usage.leftovers.has(ingredient.item) && usage.itemCounts.get(ingredient.item) >= 2) {
        labels.add(ingredient.item);
      }
    }
    for (const name of componentNames(dish)) {
      if (usage.componentCounts.get(name) >= 2) {
        labels.add(name);
      }
    }
  }
  return labels;
}

function countIn(summaries, key, item) {
  let count = 0;
  for (const summary of summaries) {
    if (summary[key].has(item)) {
      count += 1;
    }
  }
  return count;
}

function claimWildcard(summaries, ownerIndex, item, spentWildcards) {
  for (let i = 0; i < summaries.length; i++) {
    if (i === ownerIndex) {
      continue;
    }
    for (const wildcard of summaries[i].wildcards) {
      const key = i + ":" + wildcard;
      if (!spentWildcards.has(key) && WILDCARDS[wildcard].includes(item)) {
        spentWildcards.add(key);
        return true;
      }
    }
  }
  return false;
}

function scorePlan(plan) {
  const summaries = [];
  for (const meal of plan) {
    if (meal) {
      summaries.push(mealSummary(meal));
    }
  }
  let score = 0;
  const scored = new Set();
  const spentWildcards = new Set();
  summaries.forEach(function (summary, index) {
    for (const item of summary.leftovers) {
      if (scored.has(item) || WILDCARDS[item]) {
        continue;
      }
      scored.add(item);
      if (countIn(summaries, "items", item) >= 2) {
        score += WEIGHTS.leftoverUsed;
      } else if (claimWildcard(summaries, index, item, spentWildcards)) {
        score += WEIGHTS.flexibleLeftoverUsed;
      } else {
        score += WEIGHTS.leftoverWasted;
      }
    }
  });
  summaries.forEach(function (summary, index) {
    for (const item of summary.leftovers) {
      if (!WILDCARDS[item] || spentWildcards.has(index + ":" + item)) {
        continue;
      }
      if (countIn(summaries, "items", item) >= 2) {
        score += WEIGHTS.flexibleLeftoverUsed;
      } else {
        score += WEIGHTS.leftoverWasted;
      }
    }
  });
  const sharedComponents = new Set();
  for (const summary of summaries) {
    for (const name of summary.components) {
      if (!sharedComponents.has(name) && countIn(summaries, "components", name) >= 2) {
        sharedComponents.add(name);
        score += WEIGHTS.componentShared;
      }
    }
  }
  const processedCount = plan.filter(function (meal) {
    return meal && meal.recipe.processed;
  }).length;
  if (processedCount > 1) {
    score += WEIGHTS.extraProcessedMeat * (processedCount - 1);
  }
  const vegetarianCount = plan.filter(function (meal, index) {
    return meal && !nights[index].busy && isVegetarian(meal);
  }).length;
  if (vegetarianCount >= 2) {
    score += WEIGHTS.twoVegetarian;
  }
  plan.forEach(function (meal, index) {
    if (!meal) {
      return;
    }
    if (meal.recipe.fast === prefersFast(nights[index])) {
      score += WEIGHTS.fastMatch;
    } else {
      score += WEIGHTS.fastMismatch;
    }
  });
  return score;
}

function readSavedWeeks() {
  try {
    const raw = localStorage.getItem(SAVED_WEEKS_KEY);
    const weeks = raw ? JSON.parse(raw) : [];
    return Array.isArray(weeks) ? weeks : [];
  } catch (error) {
    return [];
  }
}

function writeSavedWeeks(weeks) {
  try {
    localStorage.setItem(SAVED_WEEKS_KEY, JSON.stringify(weeks.slice(0, MEMORY_WEEKS)));
    return true;
  } catch (error) {
    return false;
  }
}

function planNames(plan) {
  return plan.filter(Boolean).map(function (meal) {
    return meal.recipe.name;
  });
}

function saveWeek(plan) {
  const names = planNames(plan);
  const weeks = readSavedWeeks();
  if (weeks.length > 0 && weeks[0].recipes.join("|") === names.join("|")) {
    return true;
  }
  weeks.unshift({ saved: new Date().toISOString().slice(0, 10), recipes: names });
  return writeSavedWeeks(weeks);
}

function recentRecipeNames() {
  const names = new Set();
  for (const week of readSavedWeeks()) {
    for (const name of week.recipes) {
      names.add(name);
    }
  }
  return names;
}

function toBase64Url(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(encoded) {
  const padded = encoded.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((encoded.length + 3) % 4);
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, function (char) {
    return char.charCodeAt(0);
  });
  return new TextDecoder().decode(bytes);
}

function encodePlan(plan) {
  const parts = plan.map(function (meal, index) {
    return [
      nights[index].cook === "wife" ? "w" : "m",
      meal ? meal.recipe.name : "",
      meal && meal.side ? meal.side.name : "",
    ].join("~");
  });
  return toBase64Url(parts.join("|"));
}

function parseCompactPlan(encoded) {
  return fromBase64Url(encoded).split("|").map(function (part) {
    const fields = part.split("~");
    return { cook: fields[0] === "w" ? "wife" : "me", recipe: fields[1] || null, side: fields[2] || null };
  });
}

function decodePlan(encoded) {
  try {
    const nightsData = encoded.startsWith("%5B") ? JSON.parse(decodeURIComponent(encoded)) : parseCompactPlan(encoded);
    if (!Array.isArray(nightsData) || nightsData.length !== nights.length) {
      return null;
    }
    return nightsData.map(function (entry, index) {
      if (entry.cook) {
        nights[index].cook = entry.cook;
      }
      const recipe = RECIPES.find(function (candidate) {
        return candidate.name === entry.recipe;
      });
      if (!recipe) {
        return null;
      }
      return { recipe: recipe, side: entry.side ? findSide(entry.side) || null : null };
    });
  } catch (error) {
    return null;
  }
}

function shareUrl(plan) {
  return location.href.split("#")[0] + "#week=" + encodePlan(plan);
}

const vegetarianCache = new WeakMap();

function isVegetarian(meal) {
  if (vegetarianCache.has(meal)) {
    return vegetarianCache.get(meal);
  }
  const summary = mealSummary(meal);
  const meatless = !Array.from(summary.items).some(function (item) {
    return categoryOf(item) === "MEAT" || SEAFOOD.has(item);
  });
  vegetarianCache.set(meal, meatless);
  return meatless;
}

function nightOptionLists() {
  const season = currentSeason();
  const recent = recentRecipeNames();
  return nights.map(function (night) {
    const all = optionsFor(night, season);
    const fresh = all.filter(function (meal) {
      return !recent.has(meal.recipe.name);
    });
    return fresh.length > 0 ? fresh : all;
  });
}

function swapNight(index) {
  const options = nightOptionLists()[index];
  const otherFamilies = new Set();
  const otherSides = new Set();
  currentPlan.forEach(function (meal, other) {
    if (meal && other !== index) {
      otherFamilies.add(meal.recipe.family);
      if (meal.side) {
        otherSides.add(meal.side);
      }
    }
  });
  const current = currentPlan[index];
  const candidates = options.filter(function (meal) {
    if (current && meal.recipe === current.recipe) {
      return false;
    }
    if (otherFamilies.has(meal.recipe.family)) {
      return false;
    }
    return !(meal.side && otherSides.has(meal.side));
  });
  if (candidates.length === 0) {
    return;
  }
  let best = null;
  let bestScore = -Infinity;
  for (let i = 0; i < CANDIDATE_WEEKS; i++) {
    const plan = currentPlan.slice();
    plan[index] = randomItem(candidates);
    const score = scorePlan(plan);
    if (score > bestScore) {
      best = plan;
      bestScore = score;
    }
  }
  currentPlan = best;
  document.getElementById("share-url").hidden = true;
  render();
}

function pickPlan() {
  const optionLists = nightOptionLists();
  let best = null;
  let bestScore = -Infinity;
  for (let i = 0; i < CANDIDATE_WEEKS; i++) {
    const plan = randomWeek(optionLists);
    const score = scorePlan(plan);
    if (score > bestScore) {
      best = plan;
      bestScore = score;
    }
  }
  return best;
}

function multiplierFor(dish) {
  if (!dish.serves) {
    return 1;
  }
  const raw = TARGET_SERVINGS / dish.serves;
  return Math.max(0.5, Math.round(raw * 2) / 2);
}

function formatNumber(value) {
  if (value >= 20) {
    return String(Math.round(value));
  }
  const whole = Math.floor(value);
  const fraction = value - whole;
  const options = [
    { value: 0, text: "" },
    { value: 1 / 8, text: "1/8" },
    { value: 1 / 4, text: "1/4" },
    { value: 1 / 3, text: "1/3" },
    { value: 3 / 8, text: "3/8" },
    { value: 1 / 2, text: "1/2" },
    { value: 2 / 3, text: "2/3" },
    { value: 3 / 4, text: "3/4" },
    { value: 1, text: "" },
  ];
  let best = options[0];
  for (const option of options) {
    if (Math.abs(option.value - fraction) < Math.abs(best.value - fraction)) {
      best = option;
    }
  }
  if (Math.abs(best.value - fraction) > 0.05) {
    return String(Math.round(value * 10) / 10);
  }
  const wholePart = best.value === 1 ? whole + 1 : whole;
  if (best.text === "") {
    return String(wholePart);
  }
  if (wholePart === 0) {
    return best.text;
  }
  return wholePart + " " + best.text;
}

function parseAmount(token) {
  const mixed = token.match(/^(\d+)\s+(\d+)\/(\d+)$/);
  if (mixed) {
    return Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3]);
  }
  const fraction = token.match(/^(\d+)\/(\d+)$/);
  if (fraction) {
    return Number(fraction[1]) / Number(fraction[2]);
  }
  return Number(token);
}

function isScalableToken(token) {
  const parts = token.match(/(\d+)\/(\d+)$/);
  if (!parts) {
    return true;
  }
  return FRACTION_DENOMINATORS.includes(Number(parts[2]));
}

function scaleQty(qty, factor) {
  if (factor === 1) {
    return qty;
  }
  let changed = false;
  let text = qty.replace(/\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?/g, function (token, offset, whole) {
    const after = whole.slice(offset + token.length);
    if (/^-[a-zA-Z]/.test(after)) {
      return token;
    }
    if (!isScalableToken(token)) {
      return token;
    }
    changed = true;
    return formatNumber(parseAmount(token) * factor);
  });
  text = text.replace(/^(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b/i, function (word) {
    changed = true;
    return formatNumber(NUMBER_WORDS[word.toLowerCase()] * factor);
  });
  if (changed || UNSCALABLE_QTY.test(qty)) {
    return text;
  }
  return qty + " ×" + formatNumber(factor);
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) {
    node.className = className;
  }
  if (text !== undefined) {
    node.textContent = text;
  }
  return node;
}

function select(options, value, onChange) {
  const node = document.createElement("select");
  for (const option of options) {
    const item = el("option", null, option.label);
    item.value = option.value;
    if (option.value === value) {
      item.selected = true;
    }
    node.appendChild(item);
  }
  node.addEventListener("change", function () {
    onChange(node.value);
  });
  return node;
}

function dishName(dish, className) {
  const name = el("div", className);
  if (dish.source && dish.source.startsWith("http")) {
    const link = el("a", null, dish.name);
    link.href = dish.source;
    link.target = "_blank";
    link.rel = "noopener";
    name.appendChild(link);
  } else {
    name.textContent = dish.name;
  }
  return name;
}

function renderNight(night, meal, usage) {
  const card = el("article", "night");
  card.appendChild(el("h3", null, night.day));

  const settings = el("div", "night-settings");
  settings.appendChild(
    select(
      [
        { value: "me", label: "Me" },
        { value: "wife", label: "Wife" },
      ],
      night.cook,
      function (value) {
        night.cook = value;
        render();
      }
    )
  );
  if (night.cook === "wife") {
    settings.appendChild(
      select(
        [
          { value: "long", label: "Long" },
          { value: "short", label: "Short" },
        ],
        night.length,
        function (value) {
          night.length = value;
          render();
        }
      )
    );
  }
  settings.appendChild(toggle(night, "scaleUp", "Scale up"));
  settings.appendChild(toggle(night, "busy", "Busy"));
  card.appendChild(settings);

  if (!meal) {
    card.appendChild(el("div", "empty", generated ? "No matching recipe" : "—"));
    return card;
  }

  const swap = el("button", "swap secondary", "Swap");
  swap.type = "button";
  swap.addEventListener("click", function () {
    swapNight(nights.indexOf(night));
  });
  settings.appendChild(swap);
  card.appendChild(dishName(meal.recipe, "recipe-name"));
  if (meal.side) {
    const side = dishName(meal.side, "side-name");
    side.prepend(document.createTextNode("+ "));
    card.appendChild(side);
  }

  const tags = el("div", "tags");
  tags.appendChild(el("span", "tag", meal.recipe.fast ? "Fast" : "Long"));
  const factor = multiplierFor(meal.recipe);
  if (factor !== 1) {
    tags.appendChild(el("span", "tag scale", "Make ×" + formatNumber(factor)));
  }
  for (const label of sharedLabels(meal, usage)) {
    tags.appendChild(el("span", "tag shared", label));
  }
  card.appendChild(tags);

  if (meal.recipe.source && !meal.recipe.source.startsWith("http")) {
    card.appendChild(el("div", "detail", meal.recipe.source));
  }
  return card;
}

function componentsUsed(plan) {
  const used = new Map();
  for (const meal of plan) {
    for (const dish of dishesOf(meal)) {
      for (const ingredient of dish.ingredients) {
        if (!ingredient.component) {
          continue;
        }
        if (!used.has(ingredient.component)) {
          used.set(ingredient.component, []);
        }
        used.get(ingredient.component).push(dish.name);
      }
    }
  }
  return used;
}

function addGroceryLine(byItem, ingredient, label, factor) {
  if (!byItem.has(ingredient.item)) {
    byItem.set(ingredient.item, []);
  }
  let text = "";
  if (ingredient.qty) {
    text = scaleQty(ingredient.qty, factor) + " ";
  }
  text = text + "(" + label + ")";
  byItem.get(ingredient.item).push({ text: text, optional: Boolean(ingredient.optional) });
}

function groceryRow(item, lines) {
  const row = el("li");
  row.appendChild(el("span", "grocery-item", item));
  const details = el("span", "detail");
  lines.forEach(function (line, index) {
    if (index > 0) {
      details.appendChild(document.createTextNode(", "));
    } else {
      details.appendChild(document.createTextNode(": "));
    }
    details.appendChild(document.createTextNode(line.text));
    if (line.optional) {
      details.appendChild(el("span", "pill-optional", "optional"));
    }
  });
  row.appendChild(details);
  return row;
}

function categoryOf(item) {
  for (const [category, items] of Object.entries(CATEGORIES)) {
    if (items.includes(item)) {
      return category;
    }
  }
  return "DRY/CANNED GOODS";
}

function grocerySection(title, rows, className) {
  const wrapper = el(className === "staples" ? "details" : "div", "grocery-section " + className);
  const heading = el(className === "staples" ? "summary" : "h3", null, title + " (" + rows.length + ")");
  wrapper.appendChild(heading);
  for (const category of CATEGORY_ORDER) {
    const inCategory = rows.filter(function (row) {
      return row.category === category;
    });
    if (inCategory.length === 0) {
      continue;
    }
    wrapper.appendChild(el("h4", "grocery-category", category));
    const list = el("ul");
    for (const row of inCategory) {
      list.appendChild(row.node);
    }
    wrapper.appendChild(list);
  }
  return wrapper;
}

function renderAhead(plan) {
  const list = document.getElementById("ahead");
  list.replaceChildren();
  for (const [name, dishes] of componentsUsed(plan)) {
    list.appendChild(el("li", null, name + " (for " + dishes.join(", ") + ")"));
  }
  for (const meal of plan) {
    for (const dish of dishesOf(meal)) {
      if (dish.ahead) {
        list.appendChild(el("li", null, dish.ahead + " (" + dish.name + ")"));
      }
    }
  }
  document.getElementById("ahead-section").hidden = list.children.length === 0;
}

function renderGroceries(plan) {
  const byItem = new Map();
  for (const meal of plan) {
    for (const dish of dishesOf(meal)) {
      for (const ingredient of dish.ingredients) {
        if (!ingredient.component) {
          addGroceryLine(byItem, ingredient, dish.name, multiplierFor(dish));
        }
      }
    }
  }
  for (const name of componentsUsed(plan).keys()) {
    const component = findComponent(name);
    if (!component) {
      continue;
    }
    for (const ingredient of component.ingredients) {
      addGroceryLine(byItem, ingredient, component.name, 1);
    }
  }
  const items = Array.from(byItem.keys());
  items.sort(function (a, b) {
    return a.localeCompare(b);
  });

  const toBuy = [];
  const optional = [];
  const staples = [];
  for (const item of items) {
    const lines = byItem.get(item);
    const row = { node: groceryRow(item, lines), category: categoryOf(item) };
    if (KNOWN_STAPLES.has(item)) {
      staples.push(row);
    } else if (lines.every(function (line) {
      return line.optional;
    })) {
      optional.push(row);
    } else {
      toBuy.push(row);
    }
  }

  const container = document.getElementById("groceries");
  container.replaceChildren();
  container.appendChild(grocerySection("To buy", toBuy, "to-buy"));
  if (optional.length > 0) {
    container.appendChild(grocerySection("Optional", optional, "optional"));
  }
  if (staples.length > 0) {
    container.appendChild(grocerySection("Staples, check you have", staples, "staples"));
  }
}

function warn(container, message) {
  container.appendChild(el("div", "warning", message));
}

function renderWarnings() {
  const container = document.getElementById("warnings");
  container.replaceChildren();
  const all = RECIPES.concat(COMPONENTS, SIDES);
  for (const dish of all) {
    for (const ingredient of dish.ingredients) {
      if (ingredient.component) {
        if (!findComponent(ingredient.component)) {
          warn(container, 'Unknown component "' + ingredient.component + '" in ' + dish.name);
        }
        continue;
      }
      if (!KNOWN_INGREDIENTS.has(ingredient.item)) {
        warn(container, 'Unknown ingredient "' + ingredient.item + '" in ' + dish.name);
      }
    }
  }
  for (const staple of STAPLES) {
    if (!KNOWN_INGREDIENTS.has(staple)) {
      warn(container, 'Staple "' + staple + '" is not a known ingredient');
    }
  }
  for (const recipe of RECIPES) {
    for (const name of recipe.sides || []) {
      if (!findSide(name)) {
        warn(container, 'Unknown side "' + name + '" in ' + recipe.name);
      }
    }
  }
}

function render() {
  document.getElementById("season").textContent = currentSeason();
  const usage = planUsage(currentPlan);
  const week = document.getElementById("week");
  week.replaceChildren();
  nights.forEach(function (night, index) {
    week.appendChild(renderNight(night, currentPlan[index], usage));
  });
  renderAhead(currentPlan);
  renderGroceries(currentPlan);
}

function renderMemoryStatus(message) {
  const weeks = readSavedWeeks();
  let text = "No saved weeks yet. Tap \"Use this week\" once you've settled on a plan.";
  if (weeks.length > 0) {
    text = "Skipping dinners from the last " + weeks.length + " saved week" + (weeks.length === 1 ? "" : "s") + " (latest saved " + weeks[0].saved + ").";
  }
  if (!generated) {
    text = "Set up the week, then tap Generate.";
  }
  if (message) {
    text = message + " " + text;
  }
  document.getElementById("memory-status").textContent = text;
}

function regenerate() {
  generated = true;
  currentPlan = pickPlan();
  document.getElementById("share-url").hidden = true;
  render();
  renderMemoryStatus();
}

function useWeek() {
  if (!generated) {
    renderMemoryStatus("Generate a week first.");
    return;
  }
  const saved = saveWeek(currentPlan);
  renderMemoryStatus(saved ? "Saved this week." : "Couldn't save on this device.");
}

function copyLink() {
  if (!generated) {
    renderMemoryStatus("Generate a week first.");
    return;
  }
  const url = shareUrl(currentPlan);
  const field = document.getElementById("share-url");
  field.value = url;
  const showField = function () {
    field.hidden = false;
    field.focus();
    field.select();
    renderMemoryStatus("Copy the link below.");
  };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(url).then(function () {
      renderMemoryStatus("Link copied. Opening it on another phone shows and saves this week there.");
    }, showField);
  } else {
    showField();
  }
}

function loadFromLink() {
  const match = location.hash.match(/^#week=(.+)$/);
  if (!match) {
    return false;
  }
  const plan = decodePlan(match[1]);
  if (!plan) {
    return false;
  }
  currentPlan = plan;
  generated = true;
  saveWeek(plan);
  history.replaceState(null, "", location.href.split("#")[0]);
  render();
  renderMemoryStatus("Loaded and saved the shared week.");
  return true;
}

document.getElementById("regenerate").addEventListener("click", regenerate);
document.getElementById("use-week").addEventListener("click", useWeek);
document.getElementById("copy-link").addEventListener("click", copyLink);
renderWarnings();
if (!loadFromLink()) {
  currentPlan = nights.map(function () {
    return null;
  });
  render();
  renderMemoryStatus();
}
