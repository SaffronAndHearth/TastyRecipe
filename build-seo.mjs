import fs from "fs";
import path from "path";
import vm from "vm";

const SITE_URL = (process.env.SITE_URL || "https://zainbro00.github.io/TastyRecipe").replace(/\/+$/, "");
const TODAY = "2026-12-13";

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function parseMinutes(val) {
  const n = parseInt(String(val || "0"), 10);
  return Number.isNaN(n) ? 0 : n;
}

function writeIfChanged(filePath, content) {
  if (fs.existsSync(filePath) && fs.readFileSync(filePath, "utf8") === content) return;
  fs.writeFileSync(filePath, content, "utf8");
}

function loadRecipes() {
  const recipesCode = fs.readFileSync("recipes.js", "utf8");
  const ctx = {};
  vm.runInNewContext(recipesCode + "; this.RECIPES = RECIPES;", ctx);
  return ctx.RECIPES;
}

function getRelatedRecipes(recipe, allRecipes) {
  const currentIdx = allRecipes.findIndex((r) => r.slug === recipe.slug);
  const rotated =
    currentIdx >= 0
      ? allRecipes.slice(currentIdx + 1).concat(allRecipes.slice(0, currentIdx))
      : allRecipes.filter((r) => r.slug !== recipe.slug);
  const sameCat = rotated.filter((r) => r.category === recipe.category);
  const sharedCat = rotated.filter(
    (r) => r.category !== recipe.category && Array.isArray(r.categories) && r.categories.includes(recipe.category)
  );
  const combined = [];
  const seen = new Set([recipe.slug]);
  for (const item of [...sameCat, ...sharedCat, ...rotated]) {
    if (!seen.has(item.slug)) {
      seen.add(item.slug);
      combined.push(item);
      if (combined.length === 3) break;
    }
  }
  return combined;
}

function buildKeywords(recipe) {
  const prepMins = parseMinutes(recipe.prepTime);
  const cookMins = parseMinutes(recipe.cookTime);
  const totalMins = prepMins + cookMins;
  const baseTitle = String(recipe.title || "").replace(/\s*\([^)]*\)/g, "").trim();
  const stopWords = new Set([
    "medium", "large", "small", "fresh", "freshly", "chopped", "minced", "sliced", "diced",
    "crushed", "ground", "grated", "melted", "softened", "unsalted", "kosher", "sea", "extra",
    "virgin", "light", "heavy", "whole", "boneless", "skinless", "divided", "plus", "for",
    "with", "and", "or", "to", "taste", "optional", "garnish", "finely", "roughly", "thinly",
    "cold", "warm", "hot", "room", "temp", "low", "sodium", "neutral", "cooking", "cut", "into",
    "ripe", "center-cut", "european-style", "all-purpose", "caramelized", "refrigerated", "frozen",
    "plain", "peeled", "unpeeled", "unbleached", "prepared", "store-bought"
  ]);

  const rawKeywords = [`${baseTitle} recipe`];

  const cuisines = String(recipe.cuisine || "")
    .split("/")
    .map((c) => c.trim())
    .filter(Boolean);
  for (const c of cuisines) {
    rawKeywords.push(`${c} recipe`);
  }

  if (recipe.category) {
    rawKeywords.push(recipe.category === "US & European" ? "US and European recipes" : `${recipe.category} recipes`);
  }

  if (cookMins === 0 && recipe.category === "Drinks & Desserts") {
    rawKeywords.push("no-bake dessert");
  } else if (totalMins > 0 && totalMins <= 25) {
    rawKeywords.push(`quick ${totalMins}-minute meal`);
  } else {
    rawKeywords.push("easy homemade recipe");
  }

  const ingTerms = [];
  for (const ing of recipe.ingredients || []) {
    const clean = String(ing.item || "")
      .replace(/\([^)]*\)/g, "")
      .split(/,|\bor\b/i)[0]
      .replace(/[^a-zA-Z\s-]/g, " ")
      .trim()
      .toLowerCase();
    const words = clean.split(/\s+/).filter((w) => w.length > 2 && !stopWords.has(w));
    if (words.length > 0) {
      ingTerms.push(words.slice(-2).join(" "));
    }
    if (ingTerms.length >= 4) break;
  }
  rawKeywords.push(...ingTerms);
  rawKeywords.push("Saffron & Hearth");

  const seen = new Set();
  const final = [];
  for (const kw of rawKeywords) {
    const cleaned = kw.replace(/\s+/g, " ").trim();
    const key = cleaned.toLowerCase();
    if (cleaned && !seen.has(key)) {
      seen.add(key);
      final.push(cleaned);
    }
    if (final.length >= 8) break;
  }
  return final.join(", ");
}

function buildRecipePageHtml(recipe, allRecipes) {
  const summary = recipe.summary || recipe.description || `${recipe.title} recipe from Saffron & Hearth.`;
  const metaDesc = recipe.metaDescription || summary;
  const prepMins = parseMinutes(recipe.prepTime);
  const cookMins = parseMinutes(recipe.cookTime);
  const totalMins = prepMins + cookMins;
  const baseServings = Number(recipe.baseServings ?? recipe.servings ?? 2);
  const rawImage = (recipe.image || "src/assets/images/hero_butter_chicken_karahi_1796803532073.jpg").replace(/^\//, "");
  const ogImageUrl = `${SITE_URL}/${rawImage}`;
  const pageUrl = `${SITE_URL}/recipes/${recipe.slug}.html`;
  const tips = Array.isArray(recipe.tips) ? recipe.tips.slice(0, 4) : [];
  const related = getRelatedRecipes(recipe, allRecipes);

  const schemaObj = {
    "@context": "https://schema.org",
    "@type": "Recipe",
    name: recipe.title,
    url: pageUrl,
    image: [ogImageUrl],
    author: { "@type": "Organization", name: "Saffron & Hearth" },
    datePublished: TODAY,
    description: metaDesc,
    prepTime: `PT${prepMins}M`,
    cookTime: `PT${cookMins}M`,
    totalTime: `PT${totalMins}M`,
    recipeYield: `${baseServings} servings`,
    recipeCategory: recipe.category,
    recipeCuisine: recipe.cuisine || "Modern Kitchen",
    keywords: recipe.keywords || buildKeywords(recipe),
    nutrition: { "@type": "NutritionInformation", calories: `${recipe.calories} calories` },
    recipeIngredient: recipe.ingredients.map((i) => `${i.amount ?? i.qty ?? ""} ${i.unit || ""} ${i.item}`.trim()),
    recipeInstructions: recipe.steps.map((step, idx) => ({
      "@type": "HowToStep",
      position: idx + 1,
      name: `Step ${idx + 1}`,
      text: step,
      url: `${pageUrl}#step${idx + 1}`,
      image: ogImageUrl
    }))
  };

  const jsonLd = JSON.stringify(schemaObj).replace(/<\//g, "<\\/");

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="google-site-verification" content="zrIqn23mZKj9YG2aHui8Z1N_5IoJ_pTjkCPuTD2dj3M" />
    <title>${escapeHtml(recipe.title)} – Saffron &amp; Hearth</title>
    <meta name="description" content="${escapeHtml(metaDesc)}" />
    <link rel="canonical" id="canonical-link" href="${escapeHtml(pageUrl)}" />
    <meta property="og:type" content="article" />
    <meta property="og:site_name" content="Saffron & Hearth" />
    <meta property="og:url" id="og-url-meta" content="${escapeHtml(pageUrl)}" />
    <meta property="og:title" content="${escapeHtml(recipe.title)} – Saffron & Hearth" />
    <meta property="og:description" content="${escapeHtml(metaDesc)}" />
    <meta property="og:image" content="${escapeHtml(ogImageUrl)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeHtml(recipe.title)} – Saffron & Hearth" />
    <meta name="twitter:description" content="${escapeHtml(metaDesc)}" />
    <meta name="twitter:image" content="${escapeHtml(ogImageUrl)}" />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,400..700;1,9..144,400..600&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap" rel="stylesheet" />
    <link rel="stylesheet" href="recipe-page.css" />
    <script type="application/ld+json" id="recipe-jsonld">${jsonLd}</script>
  </head>
  <body>
    <div id="recipe-page-root">
      <main class="container">
        <article class="recipe-card-shell">
          <span class="kicker-line">${escapeHtml(recipe.category)}</span>
          <h1 class="recipe-title">${escapeHtml(recipe.title)}</h1>
          <p class="recipe-intro">${escapeHtml(summary)}</p>
          <div class="recipe-stats-grid">
            <div><span class="stat-label">Prep Time</span><span class="stat-value">${escapeHtml(recipe.prepTime)}</span></div>
            <div><span class="stat-label">Cook Time</span><span class="stat-value">${escapeHtml(recipe.cookTime)}</span></div>
            <div><span class="stat-label">Servings</span><span class="stat-value">${baseServings} servings</span></div>
            <div><span class="stat-label">Calories</span><span class="stat-value">${recipe.calories} kcal</span></div>
          </div>
          <section aria-labelledby="ingredients-heading">
            <h2 class="subhead" id="ingredients-heading">Ingredients Checklist</h2>
            <ul class="ingredient-list">
              ${recipe.ingredients
                .map((i) => `<li>${escapeHtml(`${i.amount ?? i.qty ?? ""} ${i.unit || ""} ${i.item}`.trim())}</li>`)
                .join("\n              ")}
            </ul>
          </section>
          <section aria-labelledby="steps-heading">
            <h2 class="subhead" id="steps-heading">Step-by-Step Instructions</h2>
            <ol class="steps-list">
              ${recipe.steps.map((step, idx) => `<li id="step${idx + 1}">${escapeHtml(step)}</li>`).join("\n              ")}
            </ol>
          </section>
          <section class="chef-notes-box" aria-label="Quick Tips & Storage">
            <h2 class="notes-col-title">Quick Tips &amp; Storage</h2>
            <ul class="notes-list">
              ${tips.map((t) => `<li>${escapeHtml(t)}</li>`).join("\n              ")}
            </ul>
          </section>
          <section class="related-section" aria-label="Related Recipes">
            <h2 class="subhead">Related Recipes</h2>
            <div class="related-grid">
              ${related
                .map(
                  (r) =>
                    `<a class="related-card" href="${escapeHtml(r.slug)}.html"><span class="related-kicker">${escapeHtml(r.prepTime)} prep &middot; ${escapeHtml(r.cookTime)} cook</span><span class="related-title">${escapeHtml(r.title)}</span></a>`
                )
                .join("\n              ")}
            </div>
          </section>
        </article>
      </main>
    </div>
    <script>window.RECIPE_SLUG = ${JSON.stringify(recipe.slug)};</script>
    <script src="../recipes.js"></script>
    <script src="recipe-page.js"></script>
  </body>
</html>
`;
}

function buildDirectoryHtml(recipes) {
  const categories = [...new Set(recipes.map((r) => r.category))];
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="google-site-verification" content="zrIqn23mZKj9YG2aHui8Z1N_5IoJ_pTjkCPuTD2dj3M" />
    <title>All ${recipes.length} Recipe Guides (A–Z) – Saffron &amp; Hearth</title>
    <meta name="description" content="Browse all ${recipes.length} kitchen-tested Desi classics, US and European dishes, 15-minute noodles, street food, and drinks on Saffron & Hearth." />
    <link rel="canonical" id="canonical-link" href="${escapeHtml(SITE_URL + "/recipes/index.html")}" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="Saffron & Hearth" />
    <meta property="og:title" content="All ${recipes.length} Recipe Guides – Saffron & Hearth" />
    <meta property="og:description" content="Browse all ${recipes.length} kitchen-tested recipes with serving scaling and step-by-step cooking guides." />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,600&family=Plus+Jakarta+Sans:wght@400;500;600&display=swap" rel="stylesheet" />
    <style>
      body { margin: 0; font-family: "Plus Jakarta Sans", sans-serif; background: #faf8f4; color: #1c1917; line-height: 1.6; }
      .wrap { max-width: 960px; margin: 0 auto; padding: 28px 16px 56px; }
      h1, h2 { font-family: "Fraunces", serif; }
      .top-link { display: inline-block; margin-bottom: 16px; color: #b84314; font-weight: 600; text-decoration: none; }
      .cat-section { margin-top: 28px; background: #fff; border: 1px solid #e4ddd0; border-radius: 12px; padding: 20px 24px; }
      .cat-section h2 { margin: 0 0 12px; font-size: 1.35rem; color: #1c1917; }
      ul { margin: 0; padding-left: 18px; display: grid; grid-template-columns: 1fr; gap: 8px; }
      @media (min-width: 640px) { ul { grid-template-columns: repeat(2, 1fr); column-gap: 24px; } }
      a { color: #1c1917; text-decoration: none; }
      a:hover { color: #b84314; text-decoration: underline; }
      .meta { color: #78716c; font-size: 0.82rem; }
    </style>
  </head>
  <body>
    <main class="wrap">
      <a class="top-link" href="../index.html">&larr; Back to Saffron &amp; Hearth Home</a>
      <h1>All ${recipes.length} Kitchen-Tested Recipe Guides</h1>
      <p>Direct search-indexed cooking guides with 1x–3x serving scalers and step-by-step instructions.</p>
      ${categories
        .map(
          (cat) => `<section class="cat-section">
        <h2>${escapeHtml(cat)}</h2>
        <ul>
          ${recipes
            .filter((r) => r.category === cat)
            .map(
              (r) => `<li><a href="${escapeHtml(r.slug)}.html"><strong>${escapeHtml(r.title)}</strong></a> <span class="meta">(${escapeHtml(r.prepTime)} prep &middot; ${escapeHtml(r.cookTime)} cook)</span></li>`
            )
            .join("\n          ")}
        </ul>
      </section>`
        )
        .join("\n      ")}
    </main>
    <script>
      var c = document.getElementById("canonical-link");
      if (c) c.href = window.location.origin + window.location.pathname;
    </script>
  </body>
</html>
`;
}

function buildSitemapXml(recipes) {
  const urls = [
    { loc: `${SITE_URL}/`, priority: "1.0", changefreq: "daily" },
    { loc: `${SITE_URL}/recipes/index.html`, priority: "0.9", changefreq: "weekly" },
    ...recipes.map((r) => ({
      loc: `${SITE_URL}/recipes/${r.slug}.html`,
      priority: "0.8",
      changefreq: "monthly"
    }))
  ];

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map(
    (u) => `  <url>
    <loc>${escapeHtml(u.loc)}</loc>
    <lastmod>${TODAY}</lastmod>
    <changefreq>${u.changefreq}</changefreq>
    <priority>${u.priority}</priority>
  </url>`
  )
  .join("\n")}
</urlset>
`;
}

function buildRobotsTxt() {
  return `User-agent: *
Allow: /
Sitemap: ${SITE_URL}/sitemap.xml
`;
}

const recipes = loadRecipes();
fs.mkdirSync("recipes", { recursive: true });
for (const recipe of recipes) {
  writeIfChanged(path.join("recipes", `${recipe.slug}.html`), buildRecipePageHtml(recipe, recipes));
}
writeIfChanged(path.join("recipes", "index.html"), buildDirectoryHtml(recipes));
writeIfChanged("sitemap.xml", buildSitemapXml(recipes));
writeIfChanged("robots.txt", buildRobotsTxt());
console.log(`Synced ${recipes.length} compact static recipe pages, recipes/index.html, sitemap.xml, and robots.txt.`);
