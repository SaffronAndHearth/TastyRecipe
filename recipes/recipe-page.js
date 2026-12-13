(function () {
  var pageUrl = window.location.origin + window.location.pathname;
  var canon = document.getElementById("canonical-link");
  var ogUrl = document.getElementById("og-url-meta");
  if (canon) canon.href = pageUrl;
  if (ogUrl) ogUrl.setAttribute("content", pageUrl);

  var slug = window.RECIPE_SLUG || "";
  var rootEl = document.getElementById("recipe-page-root");
  var recipe = typeof RECIPES !== "undefined" ? RECIPES.find(function (r) { return r.slug === slug; }) : null;
  if (!rootEl || !recipe) return;

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function fmt(val) {
    var r = Math.round(val * 100) / 100;
    var w = Math.floor(r);
    var f = r - w;
    var map = [[0.25, "¼"], [0.33, "⅓"], [0.5, "½"], [0.67, "⅔"], [0.75, "¾"]];
    if (f < 0.04) return String(w);
    if (f > 0.96) return String(w + 1);
    for (var i = 0; i < map.length; i++) {
      if (Math.abs(f - map[i][0]) < 0.05) return w > 0 ? w + map[i][1] : map[i][1];
    }
    return String(Number(r.toFixed(2)));
  }

  var baseServings = Number(recipe.baseServings || recipe.servings || 2);
  var summary = recipe.summary || recipe.description || "";
  var relImage = "../" + String(recipe.image || "src/assets/images/hero_butter_chicken_karahi_1796803532073.jpg").replace(/^\//, "");
  var tips = Array.isArray(recipe.tips) ? recipe.tips.slice(0, 4) : [];
  var currentIdx = RECIPES.findIndex(function (r) { return r.slug === recipe.slug; });
  var rotated = currentIdx >= 0
    ? RECIPES.slice(currentIdx + 1).concat(RECIPES.slice(0, currentIdx))
    : RECIPES.filter(function (r) { return r.slug !== recipe.slug; });
  var sameCat = rotated.filter(function (r) { return r.category === recipe.category; });
  var sharedCat = rotated.filter(function (r) {
    return r.category !== recipe.category && Array.isArray(r.categories) && r.categories.indexOf(recipe.category) !== -1;
  });
  var related = sameCat.concat(sharedCat, rotated).filter(function (r, idx, arr) {
    return r.slug !== recipe.slug && arr.findIndex(function (x) { return x.slug === r.slug; }) === idx;
  }).slice(0, 3);

  rootEl.innerHTML =
    '<header class="site-header">' +
      '<div class="container header-inner">' +
        '<a href="../index.html" class="brand-link">' +
          '<svg width="26" height="26" viewBox="0 0 32 32" fill="none" aria-hidden="true">' +
            '<rect width="32" height="32" rx="8" fill="#B84314" />' +
            '<path d="M16 6.5C16 6.5 22.5 11.8 22.5 17.5C22.5 21.366 19.5899 24.5 16 24.5C12.4101 24.5 9.5 21.366 9.5 17.5C9.5 11.8 16 6.5 16 6.5Z" fill="#FAF8F4" />' +
            '<path d="M16 12.5C16 12.5 19 15.2 19 18C19 19.6569 17.6569 21 16 21C14.3431 21 13 19.6569 13 18C13 15.2 16 12.5 16 12.5Z" fill="#B84314" />' +
          '</svg>' +
          '<span>Saffron &amp; Hearth</span>' +
        '</a>' +
        '<div class="header-actions">' +
          '<a href="../index.html" class="btn-secondary">&larr; All Recipes</a>' +
          '<button type="button" class="btn-primary" id="print-btn">Print Recipe</button>' +
        '</div>' +
      '</div>' +
    '</header>' +
    '<main class="container">' +
      '<aside id="ad-slot-header" class="ad-slot ad-slot-header" aria-label="Advertisement">' +
        '<span class="ad-slot-label">Advertisement</span>' +
        '<div class="ad-slot-inner" id="ad-slot-header-inner"></div>' +
      '</aside>' +
      '<article class="recipe-card-shell">' +
        '<span class="kicker-line">' + esc(recipe.category) + '</span>' +
        '<h1 class="recipe-title">' + esc(recipe.title) + '</h1>' +
        '<p class="recipe-intro">' + esc(summary) + '</p>' +
        '<div class="recipe-stats-grid">' +
          '<div><span class="stat-label">Prep Time</span><span class="stat-value">' + esc(recipe.prepTime) + '</span></div>' +
          '<div><span class="stat-label">Cook Time</span><span class="stat-value">' + esc(recipe.cookTime) + '</span></div>' +
          '<div><span class="stat-label">Servings</span><span class="stat-value" id="stat-servings">' + baseServings + ' servings</span></div>' +
          '<div><span class="stat-label">Calories</span><span class="stat-value">' + recipe.calories + ' kcal</span></div>' +
        '</div>' +
        '<div class="recipe-hero-img-wrap">' +
          '<img src="' + esc(relImage) + '" alt="' + esc(recipe.title) + '" referrerpolicy="no-referrer" />' +
        '</div>' +
        '<section aria-labelledby="ingredients-heading">' +
          '<div class="ingredients-header">' +
            '<h2 class="subhead" id="ingredients-heading">Ingredients Checklist</h2>' +
            '<div class="serving-controls">' +
              '<span class="serving-label" id="serving-label">' + baseServings + ' servings</span>' +
              '<div class="segmented-group" role="group" aria-label="Serving Size Multiplier">' +
                '<button type="button" class="seg-btn" data-mult="1" aria-pressed="true">1x</button>' +
                '<button type="button" class="seg-btn" data-mult="2" aria-pressed="false">2x</button>' +
                '<button type="button" class="seg-btn" data-mult="3" aria-pressed="false">3x</button>' +
              '</div>' +
            '</div>' +
          '</div>' +
          '<ul class="ingredient-list" id="ingredient-list"></ul>' +
        '</section>' +
        '<aside id="ad-slot-recipe-mid" class="ad-slot ad-slot-recipe-mid" aria-label="Advertisement">' +
          '<span class="ad-slot-label">Advertisement</span>' +
          '<div class="ad-slot-inner" id="ad-slot-recipe-mid-inner"></div>' +
        '</aside>' +
        '<section aria-labelledby="steps-heading">' +
          '<h2 class="subhead" id="steps-heading">Step-by-Step Instructions</h2>' +
          '<ol class="steps-list">' +
            recipe.steps.map(function (step, idx) {
              return '<li class="step-item" id="step' + (idx + 1) + '"><span class="step-num">' + String(idx + 1).padStart(2, "0") + '</span><p class="step-text">' + esc(step) + '</p></li>';
            }).join("") +
          '</ol>' +
        '</section>' +
        (tips.length > 0
          ? '<section class="chef-notes-box" aria-label="Quick Tips & Storage"><h2 class="notes-col-title">Quick Tips &amp; Storage</h2><ul class="notes-list">' +
            tips.map(function (t) { return "<li>" + esc(t) + "</li>"; }).join("") +
            "</ul></section>"
          : "") +
        (related.length > 0
          ? '<section class="related-section" aria-label="Related Recipes"><h2 class="subhead">Related Recipes</h2><div class="related-grid">' +
            related.map(function (r) {
              return '<a class="related-card" href="' + esc(r.slug) + '.html"><span class="related-kicker">' + esc(r.prepTime) + ' prep &middot; ' + esc(r.cookTime) + ' cook</span><span class="related-title">' + esc(r.title) + '</span></a>';
            }).join("") +
            "</div></section>"
          : "") +
      '</article>' +
      '<aside id="ad-slot-footer" class="ad-slot ad-slot-footer" aria-label="Advertisement">' +
        '<span class="ad-slot-label">Advertisement</span>' +
        '<div class="ad-slot-inner" id="ad-slot-footer-inner"></div>' +
      '</aside>' +
    '</main>' +
    '<footer class="site-footer">' +
      '<div class="container footer-row">' +
        '<span>&copy; 2026 Saffron &amp; Hearth</span>' +
        '<nav class="footer-links" aria-label="Footer navigation">' +
          '<a href="../index.html">Home</a>' +
          '<a href="index.html">All 60 Recipe Guides</a>' +
          '<a href="../index.html#about">About</a>' +
          '<a href="../index.html#privacy">Privacy</a>' +
        '</nav>' +
      '</div>' +
    '</footer>';

  var printBtn = document.getElementById("print-btn");
  if (printBtn) printBtn.addEventListener("click", function () { window.print(); });

  var listEl = document.getElementById("ingredient-list");
  var servingLabel = document.getElementById("serving-label");
  var statServings = document.getElementById("stat-servings");
  var mult = 1;
  var checked = new Set();

  function renderIngs() {
    var sText = baseServings * mult + " servings";
    if (servingLabel) servingLabel.textContent = sText;
    if (statServings) statServings.textContent = sText;
    listEl.innerHTML = recipe.ingredients.map(function (ing, idx) {
      var rawAmt = ing.amount !== undefined ? ing.amount : ing.qty;
      var amt = parseFloat(rawAmt);
      var qty = Number.isNaN(amt) ? String(rawAmt || "") : fmt(amt * mult);
      var isDone = checked.has(idx);
      return '<li class="ingredient-item ' + (isDone ? "checked" : "") + '" data-idx="' + idx + '">' +
        '<input type="checkbox" class="ingredient-checkbox" id="ing-' + idx + '" ' + (isDone ? "checked" : "") + ' />' +
        '<label class="ingredient-text" for="ing-' + idx + '"><span class="ingredient-qty">' + esc(qty) + " " + esc(ing.unit || "") + "</span> " + esc(ing.item) + "</label></li>";
    }).join("");
  }

  listEl.addEventListener("change", function (e) {
    var li = e.target.closest(".ingredient-item");
    if (!li) return;
    var idx = parseInt(li.dataset.idx, 10);
    if (e.target.checked) checked.add(idx);
    else checked.delete(idx);
    renderIngs();
  });

  document.querySelectorAll("[data-mult]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      mult = parseInt(btn.dataset.mult, 10) || 1;
      document.querySelectorAll("[data-mult]").forEach(function (b) {
        b.setAttribute("aria-pressed", b === btn ? "true" : "false");
      });
      renderIngs();
    });
  });

  renderIngs();

  var adQueue = [
    { containerId: "ad-slot-header-inner", key: "85a8d7fb2b59a9d93d26e5fadd242f06", width: 320, height: 50 },
    { containerId: "ad-slot-recipe-mid-inner", key: "a92ad75fd7fec5af1c3c99dfd63386c7", width: 300, height: 250 },
    { containerId: "ad-slot-footer-inner", key: "a92ad75fd7fec5af1c3c99dfd63386c7", width: 300, height: 250 }
  ];

  function mountNextAd(index) {
    if (index >= adQueue.length) return;
    var item = adQueue[index];
    var el = document.getElementById(item.containerId);
    if (!el) {
      mountNextAd(index + 1);
      return;
    }
    window.atOptions = { key: item.key, format: "iframe", height: item.height, width: item.width, params: {} };
    var s = document.createElement("script");
    s.setAttribute("data-cfasync", "false");
    s.src = "https://bauval.org/22/" + item.key;
    s.onload = function () { mountNextAd(index + 1); };
    s.onerror = function () { mountNextAd(index + 1); };
    el.appendChild(s);
  }

  mountNextAd(0);
})();
