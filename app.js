const WEIGHTS = {
  leftoverUsed: 2,
  leftoverWasted: -1,
  componentShared: 2,
  fastMatch: 1,
  fastMismatch: -1,
};
const KNOWN_INGREDIENTS = new Set(INGREDIENTS);
const TOP_N = 20;

const nights = [
  { day: "Mon", cook: "wife", length: "long", company: false },
  { day: "Tue", cook: "me", length: "short", company: false },
  { day: "Wed", cook: "wife", length: "short", company: false },
  { day: "Thu", cook: "me", length: "short", company: false },
];

let currentPlan = [];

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

function optionsFor(night, season) {
  const options = [];
  for (const recipe of RECIPES) {
    if (recipe.cook !== night.cook) {
      continue;
    }
    if (!inSeason(recipe, season)) {
      continue;
    }
    if (night.company && !recipe.scales) {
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

function enumeratePlans(season) {
  const optionLists = nights.map(function (night) {
    return optionsFor(night, season);
  });
  const plans = [];

  function build(index, chosen) {
    if (index === nights.length) {
      plans.push(chosen.slice());
      return;
    }
    const usedRecipes = new Set();
    const usedFamilies = new Set();
    const usedSides = new Set();
    for (const meal of chosen) {
      if (!meal) {
        continue;
      }
      usedRecipes.add(meal.recipe);
      usedFamilies.add(meal.recipe.family);
      if (meal.side) {
        usedSides.add(meal.side);
      }
    }
    const options = optionLists[index].filter(function (meal) {
      if (usedRecipes.has(meal.recipe) || usedFamilies.has(meal.recipe.family)) {
        return false;
      }
      return !(meal.side && usedSides.has(meal.side));
    });
    if (options.length === 0) {
      chosen.push(null);
      build(index + 1, chosen);
      chosen.pop();
      return;
    }
    for (const meal of options) {
      chosen.push(meal);
      build(index + 1, chosen);
      chosen.pop();
    }
  }

  build(0, []);
  return plans;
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

function planUsage(plan) {
  const dishes = [];
  for (const meal of plan) {
    for (const dish of dishesOf(meal)) {
      dishes.push(dish);
    }
  }
  const componentCounts = new Map();
  for (const dish of dishes) {
    for (const name of new Set(componentNames(dish))) {
      componentCounts.set(name, (componentCounts.get(name) || 0) + 1);
    }
  }
  for (const name of componentCounts.keys()) {
    const component = findComponent(name);
    if (component) {
      dishes.push(component);
    }
  }
  const itemCounts = new Map();
  const leftovers = new Set();
  for (const dish of dishes) {
    const seen = new Set();
    for (const ingredient of requiredItems(dish)) {
      if (ingredient.leftover) {
        leftovers.add(ingredient.item);
      }
      if (!seen.has(ingredient.item)) {
        seen.add(ingredient.item);
        itemCounts.set(ingredient.item, (itemCounts.get(ingredient.item) || 0) + 1);
      }
    }
  }
  return { itemCounts: itemCounts, leftovers: leftovers, componentCounts: componentCounts };
}

function sharedLabels(meal, usage) {
  const labels = new Set();
  for (const dish of dishesOf(meal)) {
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

function scorePlan(plan) {
  const usage = planUsage(plan);
  let score = 0;
  for (const item of usage.leftovers) {
    if (usage.itemCounts.get(item) >= 2) {
      score += WEIGHTS.leftoverUsed;
    } else {
      score += WEIGHTS.leftoverWasted;
    }
  }
  for (const count of usage.componentCounts.values()) {
    if (count >= 2) {
      score += WEIGHTS.componentShared;
    }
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

function pickPlan() {
  const scored = enumeratePlans(currentSeason()).map(function (plan) {
    return { plan: plan, score: scorePlan(plan) };
  });
  scored.sort(function (a, b) {
    return b.score - a.score;
  });
  const top = scored.slice(0, TOP_N);
  if (top.length === 0) {
    return nights.map(function () {
      return null;
    });
  }
  const lowest = top[top.length - 1].score;
  const weights = top.map(function (entry) {
    return entry.score - lowest + 1;
  });
  const total = weights.reduce(function (sum, weight) {
    return sum + weight;
  }, 0);
  let roll = Math.random() * total;
  for (let i = 0; i < top.length; i++) {
    roll -= weights[i];
    if (roll < 0) {
      return top[i].plan;
    }
  }
  return top[0].plan;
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
        regenerate();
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
          regenerate();
        }
      )
    );
  }
  const companyLabel = el("label");
  const company = document.createElement("input");
  company.type = "checkbox";
  company.checked = night.company;
  company.addEventListener("change", function () {
    night.company = company.checked;
    regenerate();
  });
  companyLabel.appendChild(company);
  companyLabel.appendChild(document.createTextNode(" Company"));
  settings.appendChild(companyLabel);
  card.appendChild(settings);

  if (!meal) {
    card.appendChild(el("div", "empty", "No matching recipe"));
    return card;
  }

  card.appendChild(dishName(meal.recipe, "recipe-name"));
  if (meal.side) {
    const side = dishName(meal.side, "side-name");
    side.prepend(document.createTextNode("+ "));
    card.appendChild(side);
  }

  const tags = el("div", "tags");
  tags.appendChild(el("span", "tag", meal.recipe.fast ? "Fast" : "Long"));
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

function addGroceryLine(byItem, ingredient, label) {
  if (!byItem.has(ingredient.item)) {
    byItem.set(ingredient.item, []);
  }
  let line = "";
  if (ingredient.qty) {
    line = ingredient.qty + " ";
  }
  line = line + "(" + label + ")";
  if (ingredient.optional) {
    line = line + " optional";
  }
  byItem.get(ingredient.item).push(line);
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
          addGroceryLine(byItem, ingredient, dish.name);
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
      addGroceryLine(byItem, ingredient, component.name);
    }
  }
  const items = Array.from(byItem.keys());
  items.sort(function (a, b) {
    return a.localeCompare(b);
  });

  const list = document.getElementById("groceries");
  list.replaceChildren();
  for (const item of items) {
    const row = el("li");
    row.appendChild(el("span", "grocery-item", item));
    row.appendChild(el("span", "detail", ": " + byItem.get(item).join(", ")));
    list.appendChild(row);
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
  for (const recipe of RECIPES) {
    for (const name of recipe.sides || []) {
      if (!findSide(name)) {
        warn(container, 'Unknown side "' + name + '" in ' + recipe.name);
      }
    }
  }
}

function renderGaps() {
  const users = new Map();
  const leftovers = new Set();
  for (const dish of RECIPES.concat(SIDES, COMPONENTS)) {
    for (const ingredient of requiredItems(dish)) {
      if (ingredient.leftover) {
        leftovers.add(ingredient.item);
      }
      if (!users.has(ingredient.item)) {
        users.set(ingredient.item, new Set());
      }
      users.get(ingredient.item).add(dish.name);
    }
  }
  const list = document.getElementById("gaps");
  list.replaceChildren();
  const lonely = Array.from(leftovers).filter(function (item) {
    return users.get(item).size < 2;
  });
  lonely.sort(function (a, b) {
    return a.localeCompare(b);
  });
  for (const item of lonely) {
    list.appendChild(el("li", null, item + " (" + Array.from(users.get(item)).join(", ") + ")"));
  }
  if (lonely.length === 0) {
    list.appendChild(el("li", "empty", "None"));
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

function regenerate() {
  currentPlan = pickPlan();
  render();
}

document.getElementById("regenerate").addEventListener("click", regenerate);
renderWarnings();
renderGaps();
regenerate();
