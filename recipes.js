const COMPONENTS = [
  {
    name: "Lemon vinaigrette",
    source: "",
    ingredients: [
      { item: "lemon", qty: "1 medium" },
      { item: "extra virgin olive oil", qty: "3/4 cup" },
      { item: "fresh tender herbs", qty: "1/4 cup (chives, dill, basil)", optional: true },
      { item: "rice vinegar", qty: "2 tablespoons" },
      { item: "dijon mustard", qty: "1 teaspoon" },
      { item: "garlic", qty: "1 clove" },
      { item: "kosher salt", qty: "2 teaspoons" },
      { item: "black pepper", qty: "1/4 teaspoon" },
    ],
  },
];

const RECIPES = [
  {
    name: "Test recipe",
    cook: "me",
    family: "test",
    season: "year_round",
    fast: true,
    scales: true,
    source: "",
    ahead: "Test make-ahead note",
    ingredients: [
      { item: "test herb", qty: "1 bunch" },
      { item: "test pantry item", qty: "1 cup" },
      { component: "Lemon vinaigrette" },
    ],
  },
];
