import fs from "fs";
import path from "path";
import vm from "vm";

const SITE_URL = (process.env.SITE_URL || "https://saffronandhearth.github.io/TastyRecipe").replace(/\/+$/, "");
const TODAY = "2026-12-25";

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
    rawKeywords.push(`${recipe.category} recipes`);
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

function buildSeoTitle(recipe) {
  const prepMins = parseMinutes(recipe.prepTime);
  const cookMins = parseMinutes(recipe.cookTime);
  const totalMins = prepMins + cookMins;
  const rawTitle = String(recipe.title || "").trim();
  const hasMin = /\b\d+\s*-?\s*(?:min|minute)/i.test(rawTitle);
  const hasRecipe = /\brecipe\b/i.test(rawTitle);

  let tag = "";
  if (cookMins === 0 && prepMins > 0) {
    tag = hasMin ? "(No-Cook Recipe)" : `(${prepMins}-Min No-Cook Recipe)`;
  } else if (totalMins > 0 && totalMins <= 30) {
    tag = hasMin ? "(Easy Recipe)" : `(Easy ${totalMins}-Min Recipe)`;
  } else if (!hasRecipe) {
    tag = totalMins > 0 ? `(Easy Recipe)` : "Recipe";
  }

  const full = tag ? `${rawTitle} ${tag}` : rawTitle;
  return full.length > 62 ? `${rawTitle}${hasRecipe ? "" : " Recipe"}` : full;
}

function buildSeoDescription(recipe) {
  const summary = String(recipe.summary || recipe.description || `${recipe.title} recipe from Saffron & Hearth.`).trim();
  const prepMins = parseMinutes(recipe.prepTime);
  const cookMins = parseMinutes(recipe.cookTime);
  const totalMins = prepMins + cookMins;
  const servings = Number(recipe.baseServings ?? recipe.servings ?? 2);
  const timePrefix =
    cookMins === 0 && prepMins > 0
      ? `No-cook in ${prepMins} min`
      : totalMins > 0
      ? `Ready in ${totalMins} min`
      : "";
  const lead = timePrefix ? `${timePrefix} (${servings} servings). ` : `Makes ${servings} servings. `;
  const combined = `${lead}${summary} Easy step-by-step recipe with serving scaler.`;
  if (combined.length <= 160) return combined;
  const compact = `${lead}${summary}`;
  return compact.length <= 160 ? compact : compact.slice(0, 157).replace(/\s+\S*$/, "") + "...";
}

function buildRecipePageHtml(recipe, allRecipes) {
  const summary = recipe.summary || recipe.description || `${recipe.title} recipe from Saffron & Hearth.`;
  const seoTitle = buildSeoTitle(recipe);
  const metaDesc = buildSeoDescription(recipe);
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
    <title>${escapeHtml(seoTitle)} – Saffron &amp; Hearth</title>
    <meta name="description" content="${escapeHtml(metaDesc)}" />
    <meta name="application-name" content="Saffron & Hearth" />
    <meta name="apple-mobile-web-app-title" content="Saffron & Hearth" />
    <link rel="icon" href="../favicon.svg" type="image/svg+xml" />
    <link rel="manifest" href="../site.webmanifest" />
    <link rel="canonical" id="canonical-link" href="${escapeHtml(pageUrl)}" />
    <meta property="og:type" content="article" />
    <meta property="og:site_name" content="Saffron & Hearth" />
    <meta property="og:url" id="og-url-meta" content="${escapeHtml(pageUrl)}" />
    <meta property="og:title" content="${escapeHtml(seoTitle)} – Saffron & Hearth" />
    <meta property="og:description" content="${escapeHtml(metaDesc)}" />
    <meta property="og:image" content="${escapeHtml(ogImageUrl)}" />
    <meta property="og:image:alt" content="${escapeHtml(recipe.title)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeHtml(seoTitle)} – Saffron & Hearth" />
    <meta name="twitter:description" content="${escapeHtml(metaDesc)}" />
    <meta name="twitter:image" content="${escapeHtml(ogImageUrl)}" />
    <meta name="twitter:image:alt" content="${escapeHtml(recipe.title)}" />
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
          <div class="recipe-hero-img-wrap">
            <img src="../${escapeHtml(rawImage)}" alt="${escapeHtml(`${recipe.title} – ${summary}`)}" width="960" height="720" decoding="async" fetchpriority="high" referrerpolicy="no-referrer" />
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
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="google-site-verification" content="zrIqn23mZKj9YG2aHui8Z1N_5IoJ_pTjkCPuTD2dj3M" />
    <title>All ${recipes.length} Recipe Guides (A–Z) – Saffron &amp; Hearth</title>
    <meta name="description" content="Browse all ${recipes.length} kitchen-tested 15-minute meals, curries & mains, street food & sides, and drinks & desserts on Saffron & Hearth." />
    <meta name="application-name" content="Saffron & Hearth" />
    <meta name="apple-mobile-web-app-title" content="Saffron & Hearth" />
    <link rel="icon" href="../favicon.svg" type="image/svg+xml" />
    <link rel="manifest" href="../site.webmanifest" />
    <link rel="canonical" id="canonical-link" href="${escapeHtml(SITE_URL + "/recipes/index.html")}" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="Saffron & Hearth" />
    <meta property="og:url" content="${escapeHtml(SITE_URL + "/recipes/index.html")}" />
    <meta property="og:title" content="All ${recipes.length} Recipe Guides – Saffron & Hearth" />
    <meta property="og:description" content="Browse all ${recipes.length} kitchen-tested recipes with serving scaling and step-by-step cooking guides." />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,600;9..144,700&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap" rel="stylesheet" />
    <style>
      *, *::before, *::after { box-sizing: border-box; }
      body { margin: 0; font-family: "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: #faf8f4; color: #1c1917; line-height: 1.6; -webkit-font-smoothing: antialiased; }
      .site-bar { position: sticky; top: 0; z-index: 30; background: rgba(250, 248, 244, 0.9); backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px); border-bottom: 1px solid #e4ddd0; }
      .site-bar-inner { max-width: 1160px; margin: 0 auto; padding: 10px 18px; display: flex; align-items: center; justify-content: space-between; gap: 12px; }
      .brand-link { display: inline-flex; align-items: center; gap: 10px; text-decoration: none; color: #1c1917; font-family: "Fraunces", Georgia, serif; font-weight: 600; font-size: 1.15rem; letter-spacing: -0.015em; }
      .top-link { color: #b84314; font-weight: 600; text-decoration: none; font-size: 0.875rem; white-space: nowrap; }
      .top-link:hover { text-decoration: underline; text-underline-offset: 3px; }
      .wrap { max-width: 1160px; margin: 0 auto; padding: 32px 18px 68px; }
      h1, h2, h3 { font-family: "Fraunces", Georgia, serif; }
      .dir-header-row { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 12px; }
      .dir-header-row h1 { margin: 0; font-size: clamp(1.85rem, 3.4vw, 2.55rem); line-height: 1.14; letter-spacing: -0.025em; text-wrap: balance; }
      .dir-count { font-size: 0.9rem; font-weight: 700; color: #b84314; font-variant-numeric: tabular-nums; }
      .dir-lead { margin: 10px 0 22px; color: #57534e; max-width: 64ch; font-size: 1rem; }
      .controls-bar { display: flex; flex-direction: column; gap: 14px; margin-bottom: 28px; padding-bottom: 20px; border-bottom: 1px solid #e4ddd0; }
      .search-wrap { position: relative; max-width: 460px; width: 100%; }
      .search-input { width: 100%; padding: 11px 40px 11px 14px; border: 1px solid #d6cec0; border-radius: 10px; background: #fff; font-family: inherit; font-size: 0.95rem; color: #1c1917; box-shadow: 0 1px 2px rgba(28, 25, 23, 0.04); transition: border-color 160ms ease, box-shadow 160ms ease; }
      .search-input:focus { outline: none; border-color: #b84314; box-shadow: 0 0 0 3px rgba(184, 67, 20, 0.12); }
      .search-clear { position: absolute; right: 10px; top: 50%; transform: translateY(-50%); border: none; background: transparent; color: #78716c; font-size: 1.15rem; cursor: pointer; display: none; padding: 4px 6px; line-height: 1; }
      .search-clear.visible { display: inline-block; }
      .category-bar { display: flex; flex-wrap: wrap; gap: 8px; }
      .cat-btn { appearance: none; border: 1px solid transparent; background: transparent; color: #57534e; font-family: inherit; font-size: 0.875rem; font-weight: 600; padding: 8px 14px; border-radius: 8px; cursor: pointer; transition: background-color 160ms ease, color 160ms ease; }
      .cat-btn:hover { background: #f0ebe0; color: #1c1917; }
      .cat-btn[aria-pressed="true"] { background: #b84314; color: #fff; }
      .dir-grid { display: grid; grid-template-columns: 1fr; gap: 22px; }
      @media (min-width: 640px) { .dir-grid { grid-template-columns: repeat(2, 1fr); } }
      @media (min-width: 980px) { .dir-grid { grid-template-columns: repeat(3, 1fr); gap: 24px; } }
      .dir-card { display: flex; flex-direction: column; background: #fff; border: 1px solid #e4ddd0; border-radius: 14px; overflow: hidden; box-shadow: 0 1px 2px rgba(28, 25, 23, 0.04), 0 8px 24px -16px rgba(28, 25, 23, 0.12); transition: transform 180ms cubic-bezier(0.16, 1, 0.3, 1), box-shadow 180ms cubic-bezier(0.16, 1, 0.3, 1), border-color 180ms ease; }
      .dir-card:hover { transform: translateY(-3px); border-color: #cfc5b4; box-shadow: 0 18px 36px -18px rgba(28, 25, 23, 0.18); }
      .dir-card[hidden] { display: none; }
      .card-media { aspect-ratio: 4 / 3; background: #f3efe7; overflow: hidden; display: block; }
      .card-media img { width: 100%; height: 100%; object-fit: cover; display: block; transition: transform 320ms cubic-bezier(0.16, 1, 0.3, 1); }
      .dir-card:hover .card-media img { transform: scale(1.04); }
      .card-body { padding: 18px 20px 20px; display: flex; flex-direction: column; flex: 1; }
      .cat-badge { align-self: flex-start; font-size: 0.72rem; font-weight: 700; letter-spacing: 0.05em; text-transform: uppercase; color: #b84314; margin-bottom: 8px; }
      .card-title { margin: 0 0 8px; font-size: 1.18rem; line-height: 1.26; letter-spacing: -0.015em; text-wrap: balance; }
      .card-title a { color: #1c1917; text-decoration: none; }
      .card-title a:hover { color: #b84314; }
      .card-desc { margin: 0 0 14px; font-size: 0.88rem; color: #57534e; line-height: 1.55; flex: 1; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
      .card-footer-meta { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding-top: 12px; border-top: 1px solid #f3efe7; font-size: 0.78rem; color: #78716c; font-variant-numeric: tabular-nums; }
      .card-open-cue { color: #b84314; font-weight: 700; text-decoration: none; white-space: nowrap; }
      .card-open-cue:hover { text-decoration: underline; text-underline-offset: 2px; }
      .empty-state { margin-top: 28px; padding: 36px 20px; text-align: center; background: #fff; border: 1px solid #e4ddd0; border-radius: 14px; }
      .empty-state[hidden] { display: none; }
      .btn-reset { appearance: none; border: none; background: #b84314; color: #fff; font-family: inherit; font-weight: 600; font-size: 0.9rem; padding: 10px 20px; border-radius: 8px; cursor: pointer; }
      .btn-reset:hover { background: #96330c; }
    </style>
  </head>
  <body>
    <header class="site-bar">
      <div class="site-bar-inner">
        <a href="../index.html" class="brand-link">
          <svg width="26" height="26" viewBox="0 0 32 32" fill="none" aria-hidden="true">
            <rect width="32" height="32" rx="8" fill="#B84314" />
            <path d="M16 6.5C16 6.5 22.5 11.8 22.5 17.5C22.5 21.366 19.5899 24.5 16 24.5C12.4101 24.5 9.5 21.366 9.5 17.5C9.5 11.8 16 6.5 16 6.5Z" fill="#FAF8F4" />
            <path d="M16 12.5C16 12.5 19 15.2 19 18C19 19.6569 17.6569 21 16 21C14.3431 21 13 19.6569 13 18C13 15.2 16 12.5 16 12.5Z" fill="#B84314" />
          </svg>
          <span>Saffron &amp; Hearth</span>
        </a>
        <a class="top-link" href="../index.html">&larr; Back to Home</a>
      </div>
    </header>
    <main class="wrap">
      <div class="dir-header-row">
        <h1>All ${recipes.length} Kitchen-Tested Recipe Guides</h1>
        <span class="dir-count" id="dir-count">${recipes.length} recipes</span>
      </div>
      <p class="dir-lead">Complete static recipe index with 1x–3x serving scalers, step-by-step instructions, and quick storage tips.</p>
      <div class="controls-bar">
        <div class="search-wrap">
          <input type="search" id="dir-search-input" class="search-input" placeholder="Search all ${recipes.length} recipes by dish or ingredient..." aria-label="Search recipes" />
          <button type="button" id="dir-search-clear" class="search-clear" aria-label="Clear search">&times;</button>
        </div>
        <div class="category-bar" role="tablist" aria-label="Recipe categories" id="dir-category-bar">
          <button type="button" class="cat-btn" role="tab" data-category="All" aria-pressed="true">All</button>
          <button type="button" class="cat-btn" role="tab" data-category="15-Minute Meals" aria-pressed="false">15-Minute Meals</button>
          <button type="button" class="cat-btn" role="tab" data-category="Curries & Mains" aria-pressed="false">Curries &amp; Mains</button>
          <button type="button" class="cat-btn" role="tab" data-category="Street Food & Sides" aria-pressed="false">Street Food &amp; Sides</button>
          <button type="button" class="cat-btn" role="tab" data-category="Drinks & Desserts" aria-pressed="false">Drinks &amp; Desserts</button>
        </div>
      </div>
      <div class="dir-grid" id="dir-grid">
        ${recipes
          .map((r) => {
            const cats = Array.isArray(r.categories) && r.categories.length ? r.categories : [r.category];
            const totalMin = parseMinutes(r.prepTime) + parseMinutes(r.cookTime);
            const rawImage = String(r.image || "src/assets/images/hero_butter_chicken_karahi_1796803532073.jpg").replace(/^\//, "");
            const summary = r.summary || r.description || "";
            const searchBlob = [
              r.title,
              summary,
              r.category,
              r.cuisine || "",
              ...(Array.isArray(r.tags) ? r.tags : []),
              ...(Array.isArray(r.ingredients) ? r.ingredients.map((i) => i.item) : [])
            ]
              .join(" ")
              .toLowerCase();
            return `<article class="dir-card" data-category="${escapeHtml(r.category)}" data-categories="${escapeHtml(cats.join("|"))}" data-search="${escapeHtml(searchBlob)}">
          <a class="card-media" href="${escapeHtml(r.slug)}.html" tabindex="-1">
            <img src="../${escapeHtml(rawImage)}" alt="${escapeHtml(`${r.title} – ${r.category}`)}" width="960" height="720" loading="lazy" decoding="async" referrerpolicy="no-referrer" />
          </a>
          <div class="card-body">
            <span class="cat-badge">${escapeHtml(r.category)}</span>
            <h2 class="card-title"><a href="${escapeHtml(r.slug)}.html">${escapeHtml(r.title)}</a></h2>
            <p class="card-desc">${escapeHtml(summary)}</p>
            <div class="card-footer-meta">
              <span>${totalMin} min &middot; ${Number(r.baseServings ?? r.servings ?? 2)} servings &middot; ${r.calories} kcal</span>
              <a class="card-open-cue" href="${escapeHtml(r.slug)}.html">Cook Guide &rarr;</a>
            </div>
          </div>
        </article>`;
          })
          .join("\n        ")}
      </div>
      <div class="empty-state" id="dir-empty" hidden>
        <h3>No matching recipes found</h3>
        <p>Try another ingredient or reset your category filter.</p>
        <button type="button" class="btn-reset" id="dir-reset-btn">Show All ${recipes.length} Recipes</button>
      </div>
    </main>
    <script>
      var c = document.getElementById("canonical-link");
      if (c) c.href = window.location.origin + window.location.pathname;

      (function () {
        var bar = document.getElementById("dir-category-bar");
        var searchInput = document.getElementById("dir-search-input");
        var searchClear = document.getElementById("dir-search-clear");
        var countEl = document.getElementById("dir-count");
        var emptyEl = document.getElementById("dir-empty");
        var resetBtn = document.getElementById("dir-reset-btn");
        var cards = Array.prototype.slice.call(document.querySelectorAll(".dir-card"));
        if (!bar || !countEl) return;

        var activeCat = "All";

        function applyFilters() {
          var q = searchInput ? searchInput.value.trim().toLowerCase() : "";
          if (searchClear) searchClear.classList.toggle("visible", q.length > 0);

          var buttons = bar.querySelectorAll(".cat-btn");
          for (var i = 0; i < buttons.length; i++) {
            buttons[i].setAttribute("aria-pressed", buttons[i].getAttribute("data-category") === activeCat ? "true" : "false");
          }

          var visible = 0;
          for (var j = 0; j < cards.length; j++) {
            var card = cards[j];
            var cats = (card.getAttribute("data-categories") || card.getAttribute("data-category") || "").split("|");
            var matchesCat = activeCat === "All" || cats.indexOf(activeCat) !== -1;
            var matchesSearch = !q || (card.getAttribute("data-search") || "").indexOf(q) !== -1;
            var show = matchesCat && matchesSearch;
            card.hidden = !show;
            if (show) visible++;
          }

          countEl.textContent = visible + (visible === 1 ? " recipe" : " recipes");
          if (emptyEl) emptyEl.hidden = visible > 0;
        }

        bar.addEventListener("click", function (e) {
          var btn = e.target.closest(".cat-btn");
          if (!btn) return;
          activeCat = btn.getAttribute("data-category") || "All";
          applyFilters();
        });

        if (searchInput) {
          searchInput.addEventListener("input", applyFilters);
        }
        if (searchClear && searchInput) {
          searchClear.addEventListener("click", function () {
            searchInput.value = "";
            applyFilters();
            searchInput.focus();
          });
        }
        if (resetBtn && searchInput) {
          resetBtn.addEventListener("click", function () {
            searchInput.value = "";
            activeCat = "All";
            applyFilters();
          });
        }

        applyFilters();
      })();
    </script>
  </body>
</html>
`;
}

function buildSitemapXml(recipes) {
  const heroImage = `${SITE_URL}/src/assets/images/hero_butter_chicken_karahi_1796803532073.jpg`;
  const urls = [
    {
      loc: `${SITE_URL}/`,
      priority: "1.0",
      changefreq: "daily",
      image: {
        loc: heroImage,
        title: "Saffron & Hearth – Kitchen-Tested Recipes",
        caption: `Smoky Charcoal Butter Chicken Karahi and ${recipes.length} kitchen-tested recipes on Saffron & Hearth`
      }
    },
    { loc: `${SITE_URL}/recipes/index.html`, priority: "0.9", changefreq: "weekly" },
    ...recipes.map((r) => {
      const rawImage = String(r.image || "src/assets/images/hero_butter_chicken_karahi_1796803532073.jpg").replace(/^\//, "");
      return {
        loc: `${SITE_URL}/recipes/${r.slug}.html`,
        priority: "0.8",
        changefreq: "monthly",
        image: {
          loc: `${SITE_URL}/${rawImage}`,
          title: r.title,
          caption: r.summary || r.description || `${r.title} recipe`
        }
      };
    })
  ];

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${urls
  .map(
    (u) => `  <url>
    <loc>${escapeHtml(u.loc)}</loc>
    <lastmod>${TODAY}</lastmod>
    <changefreq>${u.changefreq}</changefreq>
    <priority>${u.priority}</priority>${
      u.image
        ? `
    <image:image>
      <image:loc>${escapeHtml(u.image.loc)}</image:loc>
      <image:title>${escapeHtml(u.image.title)}</image:title>
      <image:caption>${escapeHtml(u.image.caption)}</image:caption>
    </image:image>`
        : ""
    }
  </url>`
  )
  .join("\n")}
</urlset>
`;
}

function buildSitemapTxt(recipes) {
  return (
    [
      `${SITE_URL}/`,
      `${SITE_URL}/recipes/index.html`,
      ...recipes.map((r) => `${SITE_URL}/recipes/${r.slug}.html`)
    ].join("\n") + "\n"
  );
}

function buildRobotsTxt() {
  return `User-agent: *
Allow: /
Sitemap: ${SITE_URL}/sitemap.xml
Sitemap: ${SITE_URL}/sitemap.txt
`;
}

function buildFooterDirectoryHtml(recipes) {
  const orderedCategories = [
    "15-Minute Meals",
    "Curries & Mains",
    "Street Food & Sides",
    "Drinks & Desserts"
  ];
  return orderedCategories
    .map((cat) => {
      const items = recipes.filter((r) => r.category === cat);
      return `            <div class="footer-dir-col">
              <h4 class="footer-dir-cat">${escapeHtml(cat)} (${items.length})</h4>
              <ul class="footer-dir-list">
                ${items
                  .map(
                    (r) =>
                      `<li><a href="recipes/${escapeHtml(r.slug)}.html">${escapeHtml(r.title)}</a></li>`
                  )
                  .join("\n                ")}
              </ul>
            </div>`;
    })
    .join("\n");
}

function getInitialHomeRecipes(recipes) {
  const brandNew = recipes.filter((r) => Number(r.id) >= 56);
  const prevNew = recipes.filter((r) => Number(r.id) >= 51 && Number(r.id) < 56);
  const rest = recipes.filter((r) => Number(r.id) < 51);
  return [...rest.slice(0, 3), ...brandNew, ...prevNew, ...rest.slice(3)];
}

function buildHeroStaticHtml(recipes) {
  const featured = recipes.find((r) => r.featured) || recipes[0];
  if (!featured) return "";
  const prepMins = parseMinutes(featured.prepTime);
  const cookMins = parseMinutes(featured.cookTime);
  const totalTime = `${prepMins + cookMins} min total`;
  const rawImage = String(featured.image || "src/assets/images/hero_butter_chicken_karahi_1796803532073.jpg").replace(/^\//, "");
  const summary = featured.summary || featured.description || "";
  const servings = Number(featured.baseServings ?? featured.servings ?? 2);
  return `          <div class="hero-media">
            <img class="dish-photo" src="${escapeHtml(rawImage)}" alt="${escapeHtml(`${featured.title} – ${summary}`)}" width="960" height="720" decoding="async" fetchpriority="high" referrerpolicy="no-referrer" />
          </div>
          <div class="hero-content">
            <span class="kicker-line">Featured &middot; ${escapeHtml(featured.category)}</span>
            <h1 class="hero-title">${escapeHtml(featured.title)}</h1>
            <p class="hero-desc">${escapeHtml(summary)}</p>
            <div class="meta-row">
              <span>Prep ${escapeHtml(featured.prepTime)}</span>
              <span class="meta-sep" aria-hidden="true">&middot;</span>
              <span>Cook ${escapeHtml(featured.cookTime)}</span>
              <span class="meta-sep" aria-hidden="true">&middot;</span>
              <span>${escapeHtml(totalTime)}</span>
              <span class="meta-sep" aria-hidden="true">&middot;</span>
              <span>${featured.calories} kcal</span>
              <span class="meta-sep" aria-hidden="true">&middot;</span>
              <span>${servings} servings</span>
            </div>
            <div class="hero-actions">
              <a href="recipes/${escapeHtml(featured.slug)}.html" class="btn-primary" data-open-recipe="${escapeHtml(featured.slug)}">View Cooking Guide</a>
              <a href="recipes/${escapeHtml(featured.slug)}.html#steps-heading" class="btn-secondary" data-open-recipe="${escapeHtml(featured.slug)}" data-scroll-steps="true">Jump to Steps</a>
            </div>
          </div>`;
}

function buildGridStaticHtml(recipes) {
  const topSix = getInitialHomeRecipes(recipes).slice(0, 6);
  return topSix
    .map((recipe) => {
      const totalMin = parseMinutes(recipe.prepTime) + parseMinutes(recipe.cookTime);
      const rawImage = String(recipe.image || "src/assets/images/hero_butter_chicken_karahi_1796803532073.jpg").replace(/^\//, "");
      const summary = recipe.summary || recipe.description || "";
      const servings = Number(recipe.baseServings ?? recipe.servings ?? 2);
      const cats = Array.isArray(recipe.categories) ? recipe.categories : [recipe.category];
      return `            <article class="recipe-card" tabindex="0" role="button" aria-label="Open recipe: ${escapeHtml(recipe.title)}" data-open-recipe="${escapeHtml(recipe.slug)}" data-category="${escapeHtml(recipe.category)}" data-categories="${escapeHtml(cats.join("|"))}">
              <div class="card-media">
                <img class="dish-photo" src="${escapeHtml(rawImage)}" alt="${escapeHtml(`${recipe.title} – ${recipe.category}`)}" width="960" height="720" loading="lazy" decoding="async" referrerpolicy="no-referrer" />
              </div>
              <div class="card-body">
                <span class="card-kicker">${escapeHtml(recipe.category)}</span>
                <h3 class="card-title">${escapeHtml(recipe.title)}</h3>
                <p class="card-desc">${escapeHtml(summary)}</p>
                <div class="card-footer-meta">
                  <span>${totalMin} min &middot; ${servings} servings &middot; ${recipe.calories} kcal</span>
                  <a href="recipes/${escapeHtml(recipe.slug)}.html" class="card-open-cue" data-open-recipe="${escapeHtml(recipe.slug)}">Cook Guide &rarr;</a>
                </div>
              </div>
            </article>`;
    })
    .join("\n");
}

function replaceMarkerBlock(html, startMarker, endMarker, innerHtml) {
  const startIdx = html.indexOf(startMarker);
  const endIdx = html.indexOf(endMarker);
  if (startIdx === -1 || endIdx === -1 || endIdx < startIdx) return html;
  const replacement = `${startMarker}\n${innerHtml}\n          ${endMarker}`;
  return html.slice(0, startIdx) + replacement + html.slice(endIdx + endMarker.length);
}

function syncIndexFooterDirectory(recipes) {
  if (!fs.existsSync("index.html")) return;
  let html = fs.readFileSync("index.html", "utf8");
  html = replaceMarkerBlock(html, "<!-- HERO_STATIC_START -->", "<!-- HERO_STATIC_END -->", buildHeroStaticHtml(recipes));
  html = replaceMarkerBlock(html, "<!-- GRID_STATIC_START -->", "<!-- GRID_STATIC_END -->", buildGridStaticHtml(recipes));
  html = replaceMarkerBlock(html, "<!-- FOOTER_DIRECTORY_START -->", "<!-- FOOTER_DIRECTORY_END -->", buildFooterDirectoryHtml(recipes));
  html = html.replace(
    /<span class="section-count" id="grid-count">[^<]*<\/span>/,
    `<span class="section-count" id="grid-count">${recipes.length} recipes</span>`
  );
  writeIfChanged("index.html", html);
}

const recipes = loadRecipes();
fs.mkdirSync("recipes", { recursive: true });
for (const recipe of recipes) {
  writeIfChanged(path.join("recipes", `${recipe.slug}.html`), buildRecipePageHtml(recipe, recipes));
}
writeIfChanged(path.join("recipes", "index.html"), buildDirectoryHtml(recipes));
syncIndexFooterDirectory(recipes);
writeIfChanged("sitemap.xml", buildSitemapXml(recipes));
writeIfChanged("sitemap.txt", buildSitemapTxt(recipes));
writeIfChanged("robots.txt", buildRobotsTxt());
console.log(`Synced ${recipes.length} compact static recipe pages, recipes/index.html, index.html footer directory, sitemap.xml, sitemap.txt, and robots.txt.`);
