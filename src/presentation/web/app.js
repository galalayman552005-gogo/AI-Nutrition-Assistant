const state = {
  items: [],
  analysisId: null,
  lastNutrition: null,
  searchResults: {},
  searchSelection: {},
  focusedRowIndex: null,
  saveState: "idle",
  saveMessage: "No meal session yet",
  saveRequestInFlight: false,
  saveQueued: false,
  queuedSuccessMessage: "Meal session auto-saved",
  nutritionState: "stale",
  nutritionMessage: "Nutrition summary not calculated yet",
  recentAnalyses: [],
  imagePreviewUrl: null,
};

const imageInput = document.getElementById("image-input");
const uploadStatus = document.getElementById("upload-status");
const imagePreview = document.getElementById("image-preview");
const analyzeDemoButton = document.getElementById("analyze-demo-button");
const addItemButton = document.getElementById("add-item-button");
const calculateButton = document.getElementById("calculate-button");
const analysisTitleInput = document.getElementById("analysis-title-input");
const analysisIdInput = document.getElementById("analysis-id-input");
const loadAnalysisButton = document.getElementById("load-analysis-button");
const foodItemsContainer = document.getElementById("food-items");
const template = document.getElementById("food-item-template");
const macroCards = document.getElementById("macro-cards");
const microList = document.getElementById("micro-list");
const sessionStatus = document.getElementById("session-status");
const nutritionStatus = document.getElementById("nutrition-status");
const recentAnalysesContainer = document.getElementById("recent-analyses");

const macroFields = ["calories", "protein", "carbohydrates", "fat"];
const microFields = ["fiber", "sugar", "sodium", "potassium", "calcium", "iron", "vitaminA", "vitaminC", "vitaminD"];
let searchRequestSequence = 0;
let persistTimerId = null;
const persistDelayMs = 500;

setSaveState("idle", state.saveMessage);
setNutritionState("stale", state.nutritionMessage);
restoreAnalysisFromLocation();
refreshRecentAnalyses();

imageInput.addEventListener("change", async (event) => {
  const file = event.target.files?.[0];

  if (!file) {
    uploadStatus.textContent = "No image selected";
    return;
  }

  uploadStatus.textContent = `Selected: ${file.name}`;
  const imageBase64 = await readFileAsDataUrl(file);
  state.imagePreviewUrl = imageBase64;
  renderImagePreview(imageBase64);
  await analyzeImage({
    title: analysisTitleInput.value.trim() || undefined,
    imageBase64,
  });
});

analyzeDemoButton.addEventListener("click", async () => {
  await createMealAnalysis({
    title: analysisTitleInput.value.trim() || undefined,
    imageUrl: "demo-meal.jpg",
  });
});

loadAnalysisButton.addEventListener("click", async () => {
  const id = analysisIdInput.value.trim();

  if (!id) {
    setSaveState("error", "Enter a meal analysis ID to load a saved session");
    return;
  }

  await loadMealAnalysis(id);
});

analysisIdInput.addEventListener("keydown", async (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    loadAnalysisButton.click();
  }
});

analysisTitleInput.addEventListener("input", () => {
  if (!state.analysisId) {
    return;
  }

  setSaveState("idle", "Session title updated locally");
  schedulePersist("Meal session auto-saved");
});

addItemButton.addEventListener("click", () => {
  const nextIndex = state.items.length;

  state.items.push({
    detectedLabel: "",
    suggestedFoodName: "",
    finalFoodName: "",
    finalFoodId: null,
    grams: 100,
    confidence: null,
    isUserAdded: true,
    status: "confirmed",
  });
  state.searchResults[nextIndex] = [];
  state.searchSelection[nextIndex] = -1;
  state.focusedRowIndex = nextIndex;
  setSaveState("idle", "Draft item added locally");
  renderItems();
  schedulePersist("Meal session auto-saved");
});

calculateButton.addEventListener("click", async () => {
  if (state.items.length === 0) {
    return;
  }

  if (!state.analysisId) {
    const created = await createMealAnalysis({
      title: analysisTitleInput.value.trim() || undefined,
    });

    if (!created) {
      return;
    }
  }

  cancelScheduledPersist();
  await persistAnalysis({ successMessage: "Meal analysis saved" });
});

async function createMealAnalysis(requestBody = {}) {
  const response = await fetch("/api/meal-analyses", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(requestBody),
  });
  const result = await response.json();

  if (!result.success) {
    setSaveState("error", "Unable to create meal session");
    setNutritionState("error", "Nutrition summary unavailable because the meal session could not be created");
    return null;
  }

  hydrateAnalysis(result.data);
  setSaveState("saved", "Meal session created");
  refreshRecentAnalyses();
  return result.data;
}

async function analyzeImage(requestBody = {}) {
  return createMealAnalysis(requestBody);
}

function hydrateAnalysis(analysis) {
  state.analysisId = analysis.id;
  state.searchResults = {};
  state.searchSelection = {};
  state.items = analysis.items.map((item) => ({
    ...item,
    finalFoodName: item.finalFoodName ?? item.suggestedFoodName ?? item.detectedLabel ?? "",
  }));
  state.lastNutrition = analysis.nutritionSummary ?? null;
  state.imagePreviewUrl = analysis.imageBase64 ?? analysis.imageUrl ?? null;
  analysisTitleInput.value = analysis.title ?? "";
  analysisIdInput.value = analysis.id;
  syncAnalysisIdToLocation(analysis.id);
  renderItems();
  renderImagePreview(state.imagePreviewUrl);

  if (state.lastNutrition) {
    renderNutrition(state.lastNutrition);
    setNutritionState("synced", "Nutrition dashboard is synced with the saved meal session");
  } else if (state.items.length > 0) {
    clearNutrition();
    setNutritionState("stale", "Detected foods are awaiting a saved nutrition calculation");
  } else {
    clearNutrition();
    setNutritionState("synced", "No foods in this session yet");
  }
}

async function loadMealAnalysis(id) {
  cancelScheduledPersist();
  setSaveState("saving", `Loading meal session ${id.slice(0, 8)}...`);

  try {
    const response = await fetch(`/api/meal-analyses/${encodeURIComponent(id)}`);
    const result = await response.json();

    if (!result.success) {
      setSaveState("error", result.error?.message ?? "Unable to load meal session");
      setNutritionState("error", "Nutrition summary unavailable because the requested session could not be loaded");
      return null;
    }

    hydrateAnalysis(result.data);
    setSaveState("saved", `Loaded meal session ${id.slice(0, 8)}`);
    refreshRecentAnalyses();
    return result.data;
  } catch {
    setSaveState("error", "Unable to load meal session");
    setNutritionState("error", "Nutrition summary unavailable because the requested session could not be loaded");
    return null;
  }
}

function renderItems() {
  foodItemsContainer.innerHTML = "";

  state.items.forEach((item, index) => {
    const row = template.content.firstElementChild.cloneNode(true);
    const nameInput = row.querySelector(".food-name-input");
    const searchResultsContainer = row.querySelector(".food-search-results");
    const bindingHint = row.querySelector(".food-binding-hint");
    const gramsInput = row.querySelector(".food-grams-input");
    const badge = row.querySelector(".confidence-badge");
    const removeButton = row.querySelector(".remove-item-button");

    nameInput.value = item.finalFoodName ?? item.suggestedFoodName ?? "";
    gramsInput.value = item.grams ?? 100;
    badge.textContent = item.confidence ? `${Math.round(item.confidence * 100)}% AI` : item.isUserAdded ? "Manual add" : "Manual";
    bindingHint.textContent = item.finalFoodId
      ? `Bound to USDA food #${item.finalFoodId}`
      : "Search and select a USDA food for accurate nutrition matching.";

    nameInput.addEventListener("input", (event) => {
      state.focusedRowIndex = index;
      state.items[index].finalFoodName = event.target.value;
      state.items[index].finalFoodId = null;
      state.items[index].status = "confirmed";
      runFoodSearch(index, event.target.value);
      markNutritionStale("Nutrition summary is waiting for your latest item edits to save");
      schedulePersist("Meal session auto-saved");
    });

    nameInput.addEventListener("focus", () => {
      state.focusedRowIndex = index;

      if ((state.items[index].finalFoodName ?? "").trim()) {
        runFoodSearch(index, state.items[index].finalFoodName);
      }
    });

    nameInput.addEventListener("keydown", async (event) => {
      const results = state.searchResults[index] ?? [];

      if (event.key === "ArrowDown" && results.length > 0) {
        event.preventDefault();
        moveSearchSelection(index, 1);
        return;
      }

      if (event.key === "ArrowUp" && results.length > 0) {
        event.preventDefault();
        moveSearchSelection(index, -1);
        return;
      }

      if (event.key === "Enter" && results.length > 0) {
        const activeIndex = state.searchSelection[index] ?? -1;

        if (activeIndex >= 0 && activeIndex < results.length) {
          event.preventDefault();
          await applyFoodSelection(index, results[activeIndex]);
        }
        return;
      }

      if (event.key === "Escape") {
        state.searchResults[index] = [];
        state.searchSelection[index] = -1;
        renderItems();
      }
    });

    gramsInput.addEventListener("input", (event) => {
      state.focusedRowIndex = index;
      state.items[index].grams = Number(event.target.value);
      state.items[index].status = "confirmed";
      markNutritionStale("Nutrition summary is waiting for your latest gram changes to save");
      schedulePersist("Meal session auto-saved");
    });

    removeButton.addEventListener("click", () => {
      state.items.splice(index, 1);
      reindexTransientStateAfterRemoval(index);
      setSaveState("idle", "Item removed locally");
      markNutritionStale("Nutrition summary is waiting for the latest removal to save");
      renderItems();
      schedulePersist("Meal session auto-saved");
    });

    const results = state.searchResults[index] ?? [];
    const activeIndex = state.searchSelection[index] ?? -1;

    for (const [resultIndex, result] of results.entries()) {
      const resultButton = document.createElement("button");
      resultButton.type = "button";
      resultButton.className = "food-search-result";

      if (resultIndex === activeIndex) {
        resultButton.classList.add("is-active");
      }

      resultButton.innerHTML = `<strong>${escapeHtml(result.name)}</strong><span>FDC ${escapeHtml(result.fdcId)} · ${result.nutrientsPer100g.calories} kcal / 100g</span>`;
      resultButton.addEventListener("mousedown", (event) => {
        event.preventDefault();
      });
      resultButton.addEventListener("click", async () => {
        await applyFoodSelection(index, result);
      });
      searchResultsContainer.appendChild(resultButton);
    }

    foodItemsContainer.appendChild(row);
  });

  restoreNameInputFocus();
}

function renderRecentAnalyses() {
  recentAnalysesContainer.innerHTML = "";

  if (state.recentAnalyses.length === 0) {
    const empty = document.createElement("p");
    empty.className = "muted";
    empty.textContent = "No saved sessions yet";
    recentAnalysesContainer.appendChild(empty);
    return;
  }

  for (const analysis of state.recentAnalyses) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "recent-analysis";

    if (analysis.id === state.analysisId) {
      button.classList.add("is-active");
    }

    const thumbnail = createRecentAnalysisThumbnail(analysis);
    const copy = document.createElement("div");
    copy.className = "recent-analysis-copy";
    copy.innerHTML = `<strong>${escapeHtml(analysis.title || analysis.id.slice(0, 8))}</strong><span>${analysis.itemCount} items · ${analysis.calories} kcal · updated ${formatTimestamp(analysis.updatedAt)}</span>`;
    button.appendChild(thumbnail);
    button.appendChild(copy);
    button.addEventListener("click", async () => {
      analysisIdInput.value = analysis.id;
      await loadMealAnalysis(analysis.id);
    });
    recentAnalysesContainer.appendChild(button);
  }
}

function renderNutrition(data) {
  macroCards.innerHTML = "";
  microList.innerHTML = "";

  for (const key of macroFields) {
    const value = data.macros[key] ?? data.totals[key] ?? 0;
    const card = document.createElement("article");
    card.className = "metric-card";
    card.innerHTML = `<span class="metric-label">${formatLabel(key)}</span><strong class="metric-value">${value}</strong>`;
    macroCards.appendChild(card);
  }

  for (const key of microFields) {
    const value = data.totals[key] ?? 0;
    const item = document.createElement("article");
    item.className = "micro-item";
    item.innerHTML = `<span class="micro-label">${formatLabel(key)}</span><strong>${value}</strong>`;
    microList.appendChild(item);
  }
}

function renderImagePreview(source) {
  imagePreview.innerHTML = "";

  if (!source) {
    imagePreview.classList.add("image-preview-empty");
    imagePreview.textContent = "No meal preview yet";
    return;
  }

  imagePreview.classList.remove("image-preview-empty");
  const image = document.createElement("img");
  image.alt = "Meal preview";
  image.src = source;
  imagePreview.appendChild(image);
}

function formatLabel(value) {
  return value.replace(/([A-Z])/g, " $1").replace(/^./, (char) => char.toUpperCase());
}

async function runFoodSearch(index, query) {
  const trimmedQuery = String(query ?? "").trim();

  if (trimmedQuery.length < 2) {
    state.searchResults[index] = [];
    state.searchSelection[index] = -1;
    renderItems();
    return;
  }

  const requestId = ++searchRequestSequence;
  const response = await fetch(`/api/foods/search?q=${encodeURIComponent(trimmedQuery)}&limit=5`);
  const result = await response.json();

  if (requestId !== searchRequestSequence) {
    return;
  }

  state.searchResults[index] = result.success ? result.data : [];
  state.searchSelection[index] = state.searchResults[index].length > 0 ? 0 : -1;
  renderItems();
}

async function applyFoodSelection(index, food) {
  state.items[index].suggestedFoodId = food.id;
  state.items[index].suggestedFoodName = food.name;
  state.items[index].finalFoodId = food.id;
  state.items[index].finalFoodName = food.name;
  state.items[index].status = "confirmed";
  state.searchResults[index] = [];
  state.searchSelection[index] = -1;
  state.focusedRowIndex = index;
  renderItems();
  setSaveState("idle", `Bound "${food.name}" to USDA food #${food.id}`);
  markNutritionStale("Nutrition summary is waiting for the USDA match to save");
  cancelScheduledPersist();
  await persistAnalysis({ successMessage: "Meal session auto-saved" });
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function moveSearchSelection(index, direction) {
  const results = state.searchResults[index] ?? [];

  if (results.length === 0) {
    return;
  }

  const current = state.searchSelection[index] ?? -1;
  const next = current < 0
    ? 0
    : (current + direction + results.length) % results.length;

  state.searchSelection[index] = next;
  renderItems();
}

function restoreNameInputFocus() {
  if (state.focusedRowIndex === null) {
    return;
  }

  const rows = foodItemsContainer.querySelectorAll(".food-row");
  const row = rows[state.focusedRowIndex];

  if (!row) {
    return;
  }

  const input = row.querySelector(".food-name-input");

  if (!input || document.activeElement === input) {
    return;
  }

  input.focus();
  const length = input.value.length;
  input.setSelectionRange(length, length);
}

function reindexTransientStateAfterRemoval(removedIndex) {
  const nextResults = {};
  const nextSelection = {};

  for (const [key, value] of Object.entries(state.searchResults)) {
    const numericKey = Number(key);

    if (numericKey < removedIndex) {
      nextResults[numericKey] = value;
    } else if (numericKey > removedIndex) {
      nextResults[numericKey - 1] = value;
    }
  }

  for (const [key, value] of Object.entries(state.searchSelection)) {
    const numericKey = Number(key);

    if (numericKey < removedIndex) {
      nextSelection[numericKey] = value;
    } else if (numericKey > removedIndex) {
      nextSelection[numericKey - 1] = value;
    }
  }

  state.searchResults = nextResults;
  state.searchSelection = nextSelection;
  state.focusedRowIndex = null;
}

async function persistAnalysis({ successMessage }) {
  if (!state.analysisId) {
    return;
  }

  if (state.saveRequestInFlight) {
    state.saveQueued = true;
    state.queuedSuccessMessage = successMessage;
    setSaveState("saving", "Saving latest changes...");
    setNutritionState("stale", "Nutrition dashboard is waiting for the latest queued save");
    return;
  }

  const payload = buildAnalysisPayload();
  state.saveRequestInFlight = true;
  setSaveState("saving", "Saving changes...");
  setNutritionState("stale", "Nutrition dashboard is waiting for the latest save");

  try {
    const response = await fetch(`/api/meal-analyses/${state.analysisId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const result = await response.json();

    if (result.success) {
      hydrateAnalysis(result.data);
      setSaveState("saved", successMessage);
      refreshRecentAnalyses();
    } else {
      setSaveState("error", result.error?.message ?? "Save failed");
      setNutritionState("error", "Nutrition dashboard may be stale because the last save failed");
    }
  } catch {
    setSaveState("error", "Auto-save failed");
    setNutritionState("error", "Nutrition dashboard may be stale because auto-save failed");
  } finally {
    state.saveRequestInFlight = false;

    if (state.saveQueued) {
      const queuedMessage = state.queuedSuccessMessage;
      state.saveQueued = false;
      state.queuedSuccessMessage = "Meal session auto-saved";
      await persistAnalysis({ successMessage: queuedMessage });
    }
  }
}

function buildAnalysisPayload() {
  return {
    items: state.items
      .filter((item) => (item.finalFoodId || item.finalFoodName || item.suggestedFoodName) && item.grams > 0)
      .map((item) => ({
        detectedLabel: item.detectedLabel,
        suggestedFoodId: item.suggestedFoodId,
        suggestedFoodName: item.suggestedFoodName,
        finalFoodId: item.finalFoodId,
        finalFoodName: item.finalFoodName || item.suggestedFoodName,
        grams: Number(item.grams),
        confidence: item.confidence,
        isUserAdded: Boolean(item.isUserAdded),
        status: item.status ?? "confirmed",
      })),
    title: analysisTitleInput.value.trim(),
  };
}

function schedulePersist(successMessage) {
  if (!state.analysisId) {
    return;
  }

  cancelScheduledPersist();
  setSaveState("saving", "Saving changes...");
  setNutritionState("stale", "Nutrition dashboard is waiting for unsaved local edits");
  persistTimerId = window.setTimeout(async () => {
    persistTimerId = null;
    await persistAnalysis({ successMessage });
  }, persistDelayMs);
}

function cancelScheduledPersist() {
  if (persistTimerId !== null) {
    window.clearTimeout(persistTimerId);
    persistTimerId = null;
  }
}

function setSaveState(kind, message) {
  state.saveState = kind;
  state.saveMessage = message;
  sessionStatus.textContent = message;
  sessionStatus.dataset.state = kind;
}

function setNutritionState(kind, message) {
  state.nutritionState = kind;
  state.nutritionMessage = message;
  nutritionStatus.textContent = message;
  nutritionStatus.dataset.state = kind;
}

function markNutritionStale(message) {
  if (state.lastNutrition || state.items.length > 0) {
    setNutritionState("stale", message);
  }
}

function clearNutrition() {
  macroCards.innerHTML = "";
  microList.innerHTML = "";
}

async function refreshRecentAnalyses() {
  try {
    const response = await fetch("/api/meal-analyses?limit=8");
    const result = await response.json();

    if (result.success) {
      state.recentAnalyses = result.data;
      renderRecentAnalyses();
    }
  } catch {
    state.recentAnalyses = [];
    renderRecentAnalyses();
  }
}

function formatTimestamp(value) {
  if (!value) {
    return "unknown";
  }

  return new Date(value).toLocaleString([], {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function createRecentAnalysisThumbnail(analysis) {
  const wrapper = document.createElement("div");
  wrapper.className = "recent-analysis-thumb";

  const placeholder = document.createElement("div");
  placeholder.className = "recent-analysis-placeholder";
  placeholder.textContent = getInitials(analysis.title || analysis.id);
  wrapper.appendChild(placeholder);

  const imageSource = analysis.imageBase64 || analysis.imageUrl;

  if (imageSource) {
    const image = document.createElement("img");
    image.alt = `${analysis.title || analysis.id} thumbnail`;
    image.src = imageSource;
    image.addEventListener("load", () => {
      placeholder.hidden = true;
    });
    image.addEventListener("error", () => {
      image.remove();
      placeholder.hidden = false;
    });
    wrapper.prepend(image);
  }

  return wrapper;
}

function getInitials(value) {
  const tokens = String(value ?? "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (tokens.length === 0) {
    return "MS";
  }

  return tokens
    .slice(0, 2)
    .map((token) => token[0]?.toUpperCase() ?? "")
    .join("");
}

function syncAnalysisIdToLocation(analysisId) {
  const url = new URL(window.location.href);
  url.searchParams.set("analysisId", analysisId);
  window.history.replaceState({}, "", url);
}

async function restoreAnalysisFromLocation() {
  const url = new URL(window.location.href);
  const analysisId = url.searchParams.get("analysisId")?.trim();

  if (!analysisId) {
    return;
  }

  analysisIdInput.value = analysisId;
  await loadMealAnalysis(analysisId);
}

async function readFileAsDataUrl(file) {
  return await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => resolve(String(reader.result)));
    reader.addEventListener("error", () => reject(reader.error));
    reader.readAsDataURL(file);
  });
}
