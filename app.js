const WEIGHTS = {
  sharedPerishable: 2,
  singlePerishable: -1,
  fastMatch: 1,
  fastMismatch: -1,
};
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

function prefersFast(night) {
  if (night.cook === "me") {
    return true;
  }
  return night.length === "short";
}

function candidatesFor(night, season) {
  return RECIPES.filter(function (recipe) {
    if (recipe.cook !== night.cook) {
      return false;
    }
    if (recipe.season !== "year_round" && recipe.season !== season) {
      return false;
    }
    if (night.company && !recipe.scales) {
      return false;
    }
    return true;
  });
}

function enumeratePlans(season) {
  const candidateLists = nights.map(function (night) {
    return candidatesFor(night, season);
  });
  const plans = [];

  function build(index, chosen) {
    if (index === nights.length) {
      plans.push(chosen.slice());
      return;
    }
    const usedFamilies = new Set();
    for (const recipe of chosen) {
      if (recipe) {
        usedFamilies.add(recipe.family);
      }
    }
    const options = candidateLists[index].filter(function (recipe) {
      return !chosen.includes(recipe) && !usedFamilies.has(recipe.family);
    });
    if (options.length === 0) {
      chosen.push(null);
      build(index + 1, chosen);
      chosen.pop();
      return;
    }
    for (const recipe of options) {
      chosen.push(recipe);
      build(index + 1, chosen);
      chosen.pop();
    }
  }

  build(0, []);
  return plans;
}

function findComponent(name) {
  return COMPONENTS.find(function (component) {
    return component.name === name;
  });
}

function sharedKeys(recipe) {
  const keys = new Set();
  for (const ingredient of recipe.ingredients) {
    if (ingredient.component) {
      keys.add(ingredient.component);
      continue;
    }
    if (ingredient.optional) {
      continue;
    }
    const info = INGREDIENTS[ingredient.item];
    if (info && info.perishable) {
      keys.add(ingredient.item);
    }
  }
  return keys;
}

function perishableCounts(plan) {
  const counts = new Map();
  for (const recipe of plan) {
    if (!recipe) {
      continue;
    }
    for (const key of sharedKeys(recipe)) {
      counts.set(key, (counts.get(key) || 0) + 1);
    }
  }
  return counts;
}

function scorePlan(plan) {
  let score = 0;
  for (const count of perishableCounts(plan).values()) {
    if (count >= 2) {
      score += WEIGHTS.sharedPerishable;
    } else {
      score += WEIGHTS.singlePerishable;
    }
  }
  plan.forEach(function (recipe, index) {
    if (!recipe) {
      return;
    }
    if (recipe.fast === prefersFast(nights[index])) {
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

function renderNight(night, recipe, counts) {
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

  if (!recipe) {
    card.appendChild(el("div", "empty", "No matching recipe"));
    return card;
  }

  const name = el("div", "recipe-name");
  if (recipe.source && recipe.source.startsWith("http")) {
    const link = el("a", null, recipe.name);
    link.href = recipe.source;
    link.target = "_blank";
    link.rel = "noopener";
    name.appendChild(link);
  } else {
    name.textContent = recipe.name;
  }
  card.appendChild(name);

  const tags = el("div", "tags");
  tags.appendChild(el("span", "tag", recipe.fast ? "Fast" : "Long"));
  for (const key of sharedKeys(recipe)) {
    if (counts.get(key) >= 2) {
      tags.appendChild(el("span", "tag shared", key));
    }
  }
  card.appendChild(tags);

  if (recipe.source && !recipe.source.startsWith("http")) {
    card.appendChild(el("div", "detail", recipe.source));
  }
  return card;
}

function componentsUsed(plan) {
  const used = new Map();
  for (const recipe of plan) {
    if (!recipe) {
      continue;
    }
    for (const ingredient of recipe.ingredients) {
      if (!ingredient.component) {
        continue;
      }
      if (!used.has(ingredient.component)) {
        used.set(ingredient.component, []);
      }
      used.get(ingredient.component).push(recipe.name);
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
  for (const [name, dinners] of componentsUsed(plan)) {
    list.appendChild(el("li", null, name + " (for " + dinners.join(", ") + ")"));
  }
  for (const recipe of plan) {
    if (recipe && recipe.ahead) {
      list.appendChild(el("li", null, recipe.ahead + " (" + recipe.name + ")"));
    }
  }
  document.getElementById("ahead-section").hidden = list.children.length === 0;
}

function renderGroceries(plan) {
  const byItem = new Map();
  for (const recipe of plan) {
    if (!recipe) {
      continue;
    }
    for (const ingredient of recipe.ingredients) {
      if (!ingredient.component) {
        addGroceryLine(byItem, ingredient, recipe.name);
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
    const aPerishable = INGREDIENTS[a] && INGREDIENTS[a].perishable ? 0 : 1;
    const bPerishable = INGREDIENTS[b] && INGREDIENTS[b].perishable ? 0 : 1;
    if (aPerishable !== bPerishable) {
      return aPerishable - bPerishable;
    }
    return a.localeCompare(b);
  });

  const list = document.getElementById("groceries");
  list.replaceChildren();
  for (const item of items) {
    const perishable = INGREDIENTS[item] && INGREDIENTS[item].perishable;
    const row = el("li");
    row.appendChild(el("span", perishable ? "perishable" : null, item));
    row.appendChild(el("span", "detail", ": " + byItem.get(item).join(", ")));
    list.appendChild(row);
  }
}

function renderWarnings() {
  const container = document.getElementById("warnings");
  container.replaceChildren();
  const all = RECIPES.concat(COMPONENTS);
  for (const recipe of all) {
    for (const ingredient of recipe.ingredients) {
      if (ingredient.component) {
        if (!findComponent(ingredient.component)) {
          container.appendChild(
            el("div", "warning", 'Unknown component "' + ingredient.component + '" in ' + recipe.name)
          );
        }
        continue;
      }
      if (!INGREDIENTS[ingredient.item]) {
        container.appendChild(
          el("div", "warning", 'Unknown ingredient "' + ingredient.item + '" in ' + recipe.name)
        );
      }
    }
  }
}

function render() {
  document.getElementById("season").textContent = currentSeason();
  const counts = perishableCounts(currentPlan);
  const week = document.getElementById("week");
  week.replaceChildren();
  nights.forEach(function (night, index) {
    week.appendChild(renderNight(night, currentPlan[index], counts));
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
regenerate();
