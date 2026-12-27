import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { slot } from "./index.js";

// Values per 100 g, by USDA's nutrient numbers: calories, protein, fat, carbs, sugar, iron, vitamin C, calcium.
const NUMBERS = ["208", "203", "204", "205", "269", "303", "401", "301"];
const FOODS = [
  ["Banana, raw", [97, 0.74, 0.28, 22.7, 15.8, 0, 12, 5], "1 banana", 126],
  ["Apple, raw", [61, 0.17, 0.15, 14.8, 12.2, 0, 4, 5], "1 medium", 200],
  ["Egg, whole, raw", [143, 12.4, 9.96, 0.96, 0.2, 1.67, 0, 48], "1 egg", 50],
  ["Rice, cooked, NFS", [129, 2.67, 0.28, 28, 0.05, 1.2, 0, 10], "1 cup, cooked", 158],
  ["Buckwheat", [343, 13.2, 3.4, 71.5, 0, 2.2, 0, 18], "1 cup", 170],
  ["Chicken breast, stewed, skin eaten", [181, 27, 7.4, 0, 0, 0.9, 0, 13], "1 breast", 110],
  ["Orange, raw", [50, 0.91, 0.15, 11.8, 8.6, 0.33, 59, 43], "1 orange", 140],
  ["Lentils, mature seeds, cooked, boiled, without salt", [116, 9, 0.38, 20.1, 1.8, 3.3, 1.5, 19], "1 cup", 198],
  ["Wine, red", [85, 0.07, 0, 2.6, 0.6, 0.46, 0, 8], "1 glass", 148],
  ["Milk, NFS", [52, 3.3, 2, 4.9, 4.9, 0, 0, 126], "1 cup", 244],
  ["Potato, NFS", [126, 2.1, 4.6, 19.6, 1.2, 0.6, 8, 12], "1 medium", 170],
  ["Sweet potato, NFS", [115, 1.6, 4.1, 18.4, 5.8, 0.6, 16, 34], "1 medium", 160],
  ["Prune, dried", [240, 2.18, 0.38, 63.9, 38.1, 0.93, 0.6, 43], "1 prune", 9],
  ["Plum, raw", [46, 0.7, 0.28, 11.4, 9.9, 0.17, 9.5, 6], "1 plum", 66],
  ["Rice, fried, NFS", [174, 4.1, 4.1, 30, 0.6, 0.9, 1, 14], "1 cup", 137],
  ["Lentils, raw", [352, 24.6, 1.1, 63.4, 2, 6.5, 4.5, 35], "1 cup", 192],
  ["Beer", [43, 0.46, 0, 3.6, 0, 0.02, 0, 4], "1 fl oz", 30],
];

const fetchFoods = async () => {
  const foods = FOODS.map(([description, values, measure, grams], index) => ({
    fdcId: index + 1, description, dataType: "Survey (FNDDS)",
    foodNutrients: values.map((value, at) => ({ nutrientNumber: NUMBERS[at], value, unitName: at === 0 ? "KCAL" : at < 5 ? "G" : "MG" })),
    foodMeasures: [{ disseminationText: measure, gramWeight: grams, rank: 1 }],
  }));
  return new Response(JSON.stringify({ foods }), { headers: { "Content-Type": "application/json" } });
};
const files = { readFile: (name) => readFile(new URL(name, import.meta.url), "utf8") };
await slot.init({ ...files, template: "{{content}}", fetch: fetchFoods });

// The food, the serving picked first, and the nutrient asked about with its amount in that serving.
async function show(query) {
  if (!slot.trigger(query)) return "";
  const { html } = await slot.execute(query, { fetch: fetchFoods });
  if (!html) return "";
  const read = (pattern) => html.match(pattern)?.slice(1).join(" ");
  const focus = read(/nutr-short-focus"><strong data-nutr-value="([^"]+)"[^>]*>([^<]+)/);
  return `${read(/nutr-title">([^<]+)/)} | ${read(/<option[^>]* selected>([^<]+)/)} | ${focus}`;
}

const OPENS = {
  de: [
    ["kalorien banane", "Banana, raw | 1 banana (126 g) | calories 122"],
    ["Wie viel Eiweiß hat ein Ei?", "Egg, whole, raw | 1 egg (50 g) | protein 6.2 g"],
    ["100 g reis kalorien", "Rice, cooked, NFS | 100 g | calories 129"],
    ["kalorien glas wein", "Wine, red | 1 glass (148 g) | calories 126"],
    ["wie viele kalorien haben zwei eier", "Egg, whole, raw | 2 × 1 egg (50 g) | calories 143"],
    ["wie viel vitamin c hat eine orange", "Orange, raw | 1 orange (140 g) | vitaminC 82.6 mg"],
    ["nährwerte apfel", "Apple, raw | 1 medium (200 g) | calories 122"],
    ["zuckergehalt apfel", "Apple, raw | 1 medium (200 g) | sugar 24.4 g"],
    ["hat eine banane viel zucker", "Banana, raw | 1 banana (126 g) | sugar 19.9 g"],
    ["sind linsen reich an eisen", "Lentils, mature seeds, cooked, boiled, without salt | 1 cup (198 g) | iron 6.53 mg"],
    ["der apfel wie viele kalorien hat er", "Apple, raw | 1 medium (200 g) | calories 122"],
    ["500 ml milch kalorien", "Milk, NFS | 500 ml (516 g) | calories 268"],
    ["kalorien halber liter bier", "Beer | 0.5 l (507 g) | calories 218"],
    ["1 kg kartoffeln kalorien", "Potato, NFS | 1000 g | calories 1260"],
  ],
  es: [
    ["calorias platano", "Banana, raw | 1 banana (126 g) | calories 122"],
    ["¿Cuántas calorías tiene un huevo?", "Egg, whole, raw | 1 egg (50 g) | calories 72"],
    ["cuántas calorías tienen 100 gramos de arroz", "Rice, cooked, NFS | 100 g | calories 129"],
    ["proteínas del huevo", "Egg, whole, raw | 1 egg (50 g) | protein 6.2 g"],
    ["hierro en las lentejas", "Lentils, mature seeds, cooked, boiled, without salt | 1 cup (198 g) | iron 6.53 mg"],
    ["calorías manzana mediana", "Apple, raw | 1 medium (200 g) | calories 122"],
    ["el huevo es rico en proteínas", "Egg, whole, raw | 1 egg (50 g) | protein 6.2 g"],
    ["tiene mucho azúcar una manzana", "Apple, raw | 1 medium (200 g) | sugar 24.4 g"],
    ["el plátano cuántas calorías tiene", "Banana, raw | 1 banana (126 g) | calories 122"],
    ["calorías 500 ml de leche", "Milk, NFS | 500 ml (516 g) | calories 268"],
    ["calorías medio kilo de patatas", "Potato, NFS | 500 g | calories 630"],
  ],
  fr: [
    ["calories pomme", "Apple, raw | 1 medium (200 g) | calories 122"],
    ["combien de protéines dans un œuf", "Egg, whole, raw | 1 egg (50 g) | protein 6.2 g"],
    ["calories riz 100g", "Rice, cooked, NFS | 100 g | calories 129"],
    ["calories d'un verre de vin", "Wine, red | 1 glass (148 g) | calories 126"],
    ["teneur en fer des lentilles", "Lentils, mature seeds, cooked, boiled, without salt | 1 cup (198 g) | iron 6.53 mg"],
    ["valeur nutritionnelle de l'orange", "Orange, raw | 1 orange (140 g) | calories 70"],
    ["est-ce que la banane contient beaucoup de sucre", "Banana, raw | 1 banana (126 g) | sugar 19.9 g"],
    ["l'œuf est-il riche en protéines", "Egg, whole, raw | 1 egg (50 g) | protein 6.2 g"],
    ["la pomme combien de calories a-t-elle", "Apple, raw | 1 medium (200 g) | calories 122"],
    ["calories 33 cl de bière", "Beer | 33 cl (335 g) | calories 144"],
    ["un litre de lait combien de calories", "Milk, NFS | 1 l (1031 g) | calories 536"],
  ],
  it: [
    ["quante calorie ha una banana", "Banana, raw | 1 banana (126 g) | calories 122"],
    ["calorie latte", "Milk, NFS | 1 cup (244 g) | calories 127"],
    ["calorie riso 100g", "Rice, cooked, NFS | 100 g | calories 129"],
    ["proteine petto di pollo", "Chicken breast, stewed, skin eaten | 1 breast (110 g) | protein 29.7 g"],
    ["calorie 2 uova", "Egg, whole, raw | 2 × 1 egg (50 g) | calories 143"],
    ["ferro nelle lenticchie", "Lentils, mature seeds, cooked, boiled, without salt | 1 cup (198 g) | iron 6.53 mg"],
    ["le lenticchie sono ricche di ferro", "Lentils, mature seeds, cooked, boiled, without salt | 1 cup (198 g) | iron 6.53 mg"],
    ["c'è zucchero nella mela", "Apple, raw | 1 medium (200 g) | sugar 24.4 g"],
    ["la mela quante calorie ha", "Apple, raw | 1 medium (200 g) | calories 122"],
    ["calorie mezzo litro di latte", "Milk, NFS | 0.5 l (516 g) | calories 268"],
    ["calorie 1 kg di patate", "Potato, NFS | 1000 g | calories 1260"],
  ],
  pt: [
    ["quantas calorias tem um ovo", "Egg, whole, raw | 1 egg (50 g) | calories 72"],
    ["calorias maçã", "Apple, raw | 1 medium (200 g) | calories 122"],
    ["100g de arroz calorias", "Rice, cooked, NFS | 100 g | calories 129"],
    ["proteína do peito de frango", "Chicken breast, stewed, skin eaten | 1 breast (110 g) | protein 29.7 g"],
    ["calorias copo de leite", "Milk, NFS | 1 cup (244 g) | calories 127"],
    ["quanta vitamina c tem uma laranja", "Orange, raw | 1 orange (140 g) | vitaminC 82.6 mg"],
    ["banana tem muito açúcar", "Banana, raw | 1 banana (126 g) | sugar 19.9 g"],
    ["ovo é rico em proteína", "Egg, whole, raw | 1 egg (50 g) | protein 6.2 g"],
    ["a maçã quantas calorias tem", "Apple, raw | 1 medium (200 g) | calories 122"],
    ["calorias 500 ml de leite", "Milk, NFS | 500 ml (516 g) | calories 268"],
    ["calorias 1 kg de batata", "Potato, NFS | 1000 g | calories 1260"],
  ],
  ru: [
    ["сколько калорий в гречке", "Buckwheat | 1 cup (170 g) | calories 583"],
    ["калорийность банана", "Banana, raw | 1 banana (126 g) | calories 122"],
    ["калорийность риса на 100 г", "Rice, cooked, NFS | 100 g | calories 129"],
    ["сколько белка в двух яйцах", "Egg, whole, raw | 2 × 1 egg (50 g) | protein 12.4 g"],
    ["бжу куриной грудки", "Chicken breast, stewed, skin eaten | 1 breast (110 g) | calories 199"],
    ["витамин с в апельсине", "Orange, raw | 1 orange (140 g) | vitaminC 82.6 mg"],
    ["сколько каллорий в стакане молока", "Milk, NFS | 1 cup (244 g) | calories 127"],
    ["много ли сахара в банане", "Banana, raw | 1 banana (126 g) | sugar 19.9 g"],
    ["яйца богаты белком", "Egg, whole, raw | 1 egg (50 g) | protein 6.2 g"],
    ["банан сколько калорий", "Banana, raw | 1 banana (126 g) | calories 122"],
    ["калорийность 500 мл молока", "Milk, NFS | 500 ml (516 g) | calories 268"],
    ["сколько калорий в пол литра пива", "Beer | 0.5 l (507 g) | calories 218"],
    ["калорийность 1 кг картошки", "Potato, NFS | 1000 g | calories 1260"],
  ],
  uk: [
    ["скільки калорій в банані", "Banana, raw | 1 banana (126 g) | calories 122"],
    ["калорійність гречки", "Buckwheat | 1 cup (170 g) | calories 583"],
    ["скільки калорій в 100 г рису", "Rice, cooked, NFS | 100 g | calories 129"],
    ["скільки білка в курячій грудці", "Chicken breast, stewed, skin eaten | 1 breast (110 g) | protein 29.7 g"],
    ["вітамін с в апельсині", "Orange, raw | 1 orange (140 g) | vitaminC 82.6 mg"],
    ["скільки калорій у склянці молока", "Milk, NFS | 1 cup (244 g) | calories 127"],
    ["чи багато цукру в банані", "Banana, raw | 1 banana (126 g) | sugar 19.9 g"],
    ["яйця багаті на білок", "Egg, whole, raw | 1 egg (50 g) | protein 6.2 g"],
    ["яблуко скільки калорій в ньому", "Apple, raw | 1 medium (200 g) | calories 122"],
    ["калорійність 500 мл молока", "Milk, NFS | 500 ml (516 g) | calories 268"],
    ["калорійність 1 кг картоплі", "Potato, NFS | 1000 g | calories 1260"],
  ],
  zh: [
    ["香蕉热量", "Banana, raw | 1 banana (126 g) | calories 122"],
    ["一个鸡蛋有多少蛋白质", "Egg, whole, raw | 1 egg (50 g) | protein 6.2 g"],
    ["100克米饭热量", "Rice, cooked, NFS | 100 g | calories 129"],
    ["雞胸肉蛋白質含量", "Chicken breast, stewed, skin eaten | 1 breast (110 g) | protein 29.7 g"],
    ["两个鸡蛋的热量", "Egg, whole, raw | 2 × 1 egg (50 g) | calories 143"],
    ["橙子维生素C含量", "Orange, raw | 1 orange (140 g) | vitaminC 82.6 mg"],
    ["一杯牛奶多少卡", "Milk, NFS | 1 cup (244 g) | calories 127"],
    ["香蕉含糖吗", "Banana, raw | 1 banana (126 g) | sugar 19.9 g"],
    ["鸡蛋蛋白质高吗", "Egg, whole, raw | 1 egg (50 g) | protein 6.2 g"],
    ["500毫升牛奶热量", "Milk, NFS | 500 ml (516 g) | calories 268"],
    ["一公斤土豆热量", "Potato, NFS | 1000 g | calories 1260"],
    ["半斤米饭热量", "Rice, cooked, NFS | 250 g | calories 323"],
  ],
};

const STAYS_CLOSED = {
  de: ["banane", "wie viele kalorien am tag", "kalorien verbrennen joggen", "protein pizza", "bananenbrot rezept", "kalorien maultaschen", "hat mein hund zu viel fett", "500 ml banane kalorien"],
  es: ["plátano", "cuántas calorías debo comer", "calorias quemadas corriendo", "receta de arroz", "proteína de soja", "la sangre tiene azúcar"],
  fr: ["banane", "combien de calories par jour", "sucre glace", "fer à repasser", "recette poulet riz", "la terre contient du fer", "un litre de peinture"],
  it: ["mela", "quante calorie al giorno", "calorie bruciate camminando", "ferro da stiro", "ricetta pasta al forno", "c'è ferro nel sangue"],
  pt: ["maçã", "quantas calorias devo comer", "gastar calorias correndo", "ferro de passar", "calorias coxinha", "o sangue tem açúcar"],
  ru: ["банан", "сколько калорий нужно в день", "сколько калорий сжигает бег", "рецепт борща", "сахар в крови", "в крови много железа", "литр молока цена"],
  uk: ["банан", "скільки калорій потрібно на день", "калькулятор калорій", "рецепт борщу", "цукор у крові", "літр молока ціна"],
  zh: ["香蕉", "每天需要多少卡路里", "跑步消耗多少热量", "苹果多少钱", "红烧肉的做法", "血液里有糖吗", "牛奶一升多少钱"],
};

for (const lang of Object.keys(OPENS)) {
  test(`searches in ${lang} find the food and the nutrient`, async () => {
    for (const [query, card] of OPENS[lang]) assert.equal(await show(query), card, query);
    for (const query of STAYS_CLOSED[lang]) assert.equal(await show(query), "", query);
  });
}

test("a word two languages share is read the way its own language means it", async () => {
  for (const [query, card] of [
    ["calorias batata", "Potato, NFS"], ["calorías batata", "Sweet potato, NFS"], ["cuántas calorías tiene una batata", "Sweet potato, NFS"],
    ["calories prune", "Prune, dried"], ["combien de calories dans une prune", "Plum, raw"],
  ]) assert.equal((await show(query)).split(" | ")[0], card, query);
});

test("English reads kilograms and volumes, and means cooked rice and lentils", async () => {
  for (const [query, card] of [
    ["calories in rice", "Rice, cooked, NFS | 1 cup, cooked (158 g) | calories 204"],
    ["100 g rice calories", "Rice, cooked, NFS | 100 g | calories 129"],
    ["iron in lentils", "Lentils, mature seeds, cooked, boiled, without salt | 1 cup (198 g) | iron 6.53 mg"],
    ["calories in 1 kg of potatoes", "Potato, NFS | 1000 g | calories 1260"],
    ["calories in 330 ml of beer", "Beer | 330 ml (335 g) | calories 144"],
    ["33cl beer calories", "Beer | 33 cl (335 g) | calories 144"],
    ["calories in 1.5 liters of milk", "Milk, NFS | 1.5 l (1547 g) | calories 804"],
    ["how many calories in half a liter of beer", "Beer | 0.5 l (507 g) | calories 218"],
    ["calories in a kilo of rice", "Rice, cooked, NFS | 1000 g | calories 1290"],
    // USDA lists no cup of whole bananas to convert with.
    ["calories in 500 ml of banana", ""],
    ["calories in 5 kg of potatoes", ""],
    ["calories in 1 kg of fat", ""],
  ]) assert.equal(await show(query), card, query);
});

test("without its files the plugin still answers English searches", async (t) => {
  const useAll = () => slot.init({ ...files, template: "{{content}}", fetch: fetchFoods });
  t.after(useAll);
  await slot.init({ template: "{{content}}", fetch: fetchFoods });
  assert.match(await show("calories in a banana"), /^Banana, raw /);
  assert.equal(await show("香蕉热量"), "");
});
