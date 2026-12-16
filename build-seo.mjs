import fs from "fs";
import path from "path";
import vm from "vm";

const SITE_URL = (process.env.SITE_URL || "https://zainbro00.github.io/TastyRecipe").replace(/\/+$/, "");
const TODAY = "2026-12-16";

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
    <script data-cfasync="false" src="https://abscloud.org/1/d4d569524be64c1a449cfa99bcecdc96"></script>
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
    <link rel="canonical" id="canonical-link" href="${escapeHtml(SITE_URL + "/recipes/index.html")}" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="Saffron & Hearth" />
    <meta property="og:title" content="All ${recipes.length} Recipe Guides – Saffron & Hearth" />
    <meta property="og:description" content="Browse all ${recipes.length} kitchen-tested recipes with serving scaling and step-by-step cooking guides." />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,600;9..144,700&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap" rel="stylesheet" />
    <style>
      *, *::before, *::after { box-sizing: border-box; }
      body { margin: 0; font-family: "Plus Jakarta Sans", sans-serif; background: #faf8f4; color: #1c1917; line-height: 1.6; }
      .wrap { max-width: 1160px; margin: 0 auto; padding: 28px 18px 64px; }
      h1, h2, h3 { font-family: "Fraunces", serif; }
      .top-link { display: inline-block; margin-bottom: 14px; color: #b84314; font-weight: 600; text-decoration: none; font-size: 0.94rem; }
      .top-link:hover { text-decoration: underline; }
      .dir-header-row { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 12px; }
      .dir-header-row h1 { margin: 0; font-size: clamp(1.7rem, 3vw, 2.3rem); line-height: 1.2; }
      .dir-count { font-size: 0.95rem; font-weight: 700; color: #b84314; }
      .dir-lead { margin: 8px 0 18px; color: #57534e; max-width: 68ch; }
      .controls-bar { display: flex; flex-direction: column; gap: 14px; margin-bottom: 24px; }
      .search-wrap { position: relative; max-width: 480px; width: 100%; }
      .search-input { width: 100%; padding: 11px 40px 11px 14px; border: 1px solid #d6cec0; border-radius: 10px; background: #fff; font-family: inherit; font-size: 0.95rem; color: #1c1917; }
      .search-input:focus { outline: none; border-color: #b84314; box-shadow: 0 0 0 3px rgba(184, 67, 20, 0.12); }
      .search-clear { position: absolute; right: 10px; top: 50%; transform: translateY(-50%); border: none; background: transparent; color: #78716c; font-size: 1.15rem; cursor: pointer; display: none; padding: 4px 6px; line-height: 1; }
      .search-clear.visible { display: inline-block; }
      .category-bar { display: flex; flex-wrap: wrap; gap: 8px; }
      .cat-btn { appearance: none; border: 1px solid #e4ddd0; background: #fff; color: #44403c; font-family: inherit; font-size: 0.875rem; font-weight: 600; padding: 8px 14px; border-radius: 8px; cursor: pointer; transition: all 0.15s ease; }
      .cat-btn:hover { border-color: #b84314; color: #b84314; }
      .cat-btn[aria-pressed="true"] { background: #b84314; border-color: #b84314; color: #fff; }
      .dir-grid { display: grid; grid-template-columns: 1fr; gap: 20px; }
      @media (min-width: 640px) { .dir-grid { grid-template-columns: repeat(2, 1fr); } }
      @media (min-width: 980px) { .dir-grid { grid-template-columns: repeat(3, 1fr); } }
      .dir-card { display: flex; flex-direction: column; background: #fff; border: 1px solid #e4ddd0; border-radius: 12px; overflow: hidden; transition: transform 0.15s ease, box-shadow 0.15s ease; }
      .dir-card:hover { transform: translateY(-2px); box-shadow: 0 8px 24px rgba(28, 25, 23, 0.06); }
      .dir-card[hidden] { display: none; }
      .card-media { aspect-ratio: 4 / 3; background: #f3efe7; overflow: hidden; display: block; }
      .card-media img { width: 100%; height: 100%; object-fit: cover; display: block; }
      .card-body { padding: 16px 18px 18px; display: flex; flex-direction: column; flex: 1; }
      .cat-badge { align-self: flex-start; display: inline-block; padding: 2px 8px; font-size: 0.72rem; font-weight: 700; letter-spacing: 0.02em; text-transform: uppercase; color: #b84314; background: #fdf3ee; border: 1px solid #f4d6c7; border-radius: 6px; margin-bottom: 8px; }
      .card-title { margin: 0 0 8px; font-size: 1.15rem; line-height: 1.3; }
      .card-title a { color: #1c1917; text-decoration: none; }
      .card-title a:hover { color: #b84314; text-decoration: underline; }
      .card-desc { margin: 0 0 14px; font-size: 0.88rem; color: #57534e; line-height: 1.5; flex: 1; }
      .card-footer-meta { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding-top: 10px; border-top: 1px solid #f3efe7; font-size: 0.78rem; color: #78716c; }
      .card-open-cue { color: #b84314; font-weight: 700; text-decoration: none; white-space: nowrap; }
      .card-open-cue:hover { text-decoration: underline; }
      .empty-state { margin-top: 28px; padding: 28px 20px; text-align: center; background: #fff; border: 1px solid #e4ddd0; border-radius: 12px; }
      .empty-state[hidden] { display: none; }
      .btn-reset { appearance: none; border: none; background: #b84314; color: #fff; font-family: inherit; font-weight: 600; font-size: 0.9rem; padding: 9px 18px; border-radius: 8px; cursor: pointer; }
    </style>
  </head>
  <body>
    <main class="wrap">
      <a class="top-link" href="../index.html">&larr; Back to Saffron &amp; Hearth Home</a>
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
          <a class="card-media" href="${escapeHtml(r.slug)}.html" tabindex="-1" aria-hidden="true">
            <img src="../${escapeHtml(rawImage)}" alt="${escapeHtml(r.title)}" loading="lazy" />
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
    <script data-cfasync="false" src="https://abscloud.org/1/d4d569524be64c1a449cfa99bcecdc96"></script>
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

function buildSitemapTxt(recipes) {
  return [
    `${SITE_URL}/`,
    `${SITE_URL}/recipes/index.html`,
    ...recipes.map((r) => `${SITE_URL}/recipes/${r.slug}.html`)
  ].join("\n");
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

function syncIndexFooterDirectory(recipes) {
  if (!fs.existsSync("index.html")) return;
  const html = fs.readFileSync("index.html", "utf8");
  const startMarker = "<!-- FOOTER_DIRECTORY_START -->";
  const endMarker = "<!-- FOOTER_DIRECTORY_END -->";
  const startIdx = html.indexOf(startMarker);
  const endIdx = html.indexOf(endMarker);
  if (startIdx === -1 || endIdx === -1 || endIdx < startIdx) return;

  const replacement = `${startMarker}\n${buildFooterDirectoryHtml(recipes)}\n            ${endMarker}`;
  const updated = html.slice(0, startIdx) + replacement + html.slice(endIdx + endMarker.length);
  writeIfChanged("index.html", updated);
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
