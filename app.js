const SCRIPT_URL = "https://script.google.com/macros/s/AKfycbyOQ2RSf5s2dXrZkdm_dkdt8QyWT2CdufMHhGfv16XpEkEPC8M6C05IBrTuXaoo6hVvHg/exec";

const STORAGE_KEYS = {
  sheet: "vocab-card-active-sheet",
  known: "vocab-card-known",
  review: "vocab-card-review"
};

const SAMPLE_CARDS = [
  { id: "sample-1", word: "application form", meaning: "申請書" },
  { id: "sample-2", word: "career", meaning: "職業、生涯" }
];

const SPEECH_SUPPORTED = "speechSynthesis" in window;

const state = {
  cards: [],
  current: 0,
  flipped: false,
  sheet: "",
  known: new Set(),
  review: new Set()
};

const el = {
  sheetSelect: document.querySelector("#sheetSelect"),
  card: document.querySelector("#card"),
  progressTrack: document.querySelector("#progressTrack"),
  progressBar: document.querySelector("#progressBar"),
  loadingView: document.querySelector("#loadingView"),
  hintText: document.querySelector("#hintText"),
  wordText: document.querySelector("#wordText"),
  meaningText: document.querySelector("#meaningText"),
  speakButton: document.querySelector("#speakButton"),
  prevButton: document.querySelector("#prevButton"),
  nextButton: document.querySelector("#nextButton"),
  againButton: document.querySelector("#againButton"),
  knownButton: document.querySelector("#knownButton"),
  currentIndex: document.querySelector("#currentIndex"),
  totalCount: document.querySelector("#totalCount"),
  knownCount: document.querySelector("#knownCount"),
  reviewCount: document.querySelector("#reviewCount"),
  statusText: document.querySelector("#statusText")
};

init();

async function init() {
  state.known = readSet(STORAGE_KEYS.known);
  state.review = readSet(STORAGE_KEYS.review);
  bindEvents();
  if (!SPEECH_SUPPORTED) el.speakButton.hidden = true;
  await loadSheets();
}

const SWIPE_THRESHOLD = 60;
const TAP_DISTANCE = 8;
const TAP_TIME = 300;

const drag = { active: false, pointerId: null, startX: 0, startY: 0, startTime: 0 };

function bindEvents() {
  el.sheetSelect.addEventListener("change", async () => {
    await loadSheet(el.sheetSelect.value);
  });

  el.card.addEventListener("pointerdown", onPointerDown);
  el.card.addEventListener("pointermove", onPointerMove);
  el.card.addEventListener("pointerup", onPointerUp);
  el.card.addEventListener("pointercancel", onPointerUp);
  el.card.addEventListener("click", (event) => {
    if (event.detail === 0) flipCard(); // keyboard-activated (Enter/Space), not a pointer tap
  });

  el.speakButton.addEventListener("pointerdown", (event) => event.stopPropagation());
  el.speakButton.addEventListener("click", (event) => {
    event.stopPropagation();
    speakCurrentWord();
  });

  el.prevButton.addEventListener("click", () => swipeTo(-1));
  el.nextButton.addEventListener("click", () => swipeTo(1));
  el.againButton.addEventListener("click", markReview);
  el.knownButton.addEventListener("click", markKnown);

  window.addEventListener("keydown", (event) => {
    if (event.target.matches("select")) return;
    if (event.key === " ") {
      event.preventDefault();
      flipCard();
    }
    if (event.key === "ArrowLeft") swipeTo(-1);
    if (event.key === "ArrowRight") swipeTo(1);
  });
}

function onPointerDown(event) {
  if (!state.cards.length || el.card.classList.contains("is-loading")) return;
  drag.active = true;
  drag.pointerId = event.pointerId;
  drag.startX = event.clientX;
  drag.startY = event.clientY;
  drag.startTime = Date.now();
  el.card.style.transition = "none";
  el.card.setPointerCapture(event.pointerId);
}

function onPointerMove(event) {
  if (!drag.active || event.pointerId !== drag.pointerId) return;
  const dx = event.clientX - drag.startX;
  const dy = event.clientY - drag.startY;
  if (Math.abs(dx) > Math.abs(dy)) event.preventDefault();
  el.card.style.transform = `translateX(${dx}px) rotate(${dx / 26}deg)`;
}

function onPointerUp(event) {
  if (!drag.active || event.pointerId !== drag.pointerId) return;
  drag.active = false;

  const dx = event.clientX - drag.startX;
  const dy = event.clientY - drag.startY;
  const elapsed = Date.now() - drag.startTime;

  if (Math.hypot(dx, dy) < TAP_DISTANCE && elapsed < TAP_TIME) {
    settleCard();
    flipCard();
    return;
  }

  if (Math.abs(dx) > SWIPE_THRESHOLD && Math.abs(dx) > Math.abs(dy) && state.cards.length > 1) {
    swipeTo(dx < 0 ? 1 : -1);
  } else {
    settleCard();
  }
}

function settleCard() {
  el.card.style.transition = "transform 220ms ease";
  el.card.style.transform = "translateX(0) rotate(0deg)";
}

function swipeTo(offset) {
  if (!state.cards.length || state.cards.length < 2) {
    settleCard();
    return;
  }

  const exitX = offset > 0 ? "-130%" : "130%";
  const exitRotate = offset > 0 ? -8 : 8;
  el.card.style.transition = "transform 200ms ease";
  el.card.style.transform = `translateX(${exitX}) rotate(${exitRotate}deg)`;

  window.setTimeout(() => {
    moveCard(offset);

    const enterX = offset > 0 ? "130%" : "-130%";
    el.card.style.transition = "none";
    el.card.style.transform = `translateX(${enterX}) rotate(0deg)`;
    el.card.offsetHeight; // force reflow so the enter position takes effect before animating

    requestAnimationFrame(() => {
      el.card.style.transition = "transform 220ms ease";
      el.card.style.transform = "translateX(0) rotate(0deg)";
    });
  }, 200);
}

async function loadSheets() {
  setLoading(true);
  try {
    const payload = await fetchScriptJson({ action: "getSheets" });
    const sheets = Array.isArray(payload.sheets) ? payload.sheets : [];
    if (!sheets.length) throw new Error("No sheets");

    el.sheetSelect.replaceChildren(
      ...sheets.map((sheet) => createOption(sheet, sheet))
    );

    const savedSheet = localStorage.getItem(STORAGE_KEYS.sheet);
    const activeSheet = sheets.includes(savedSheet) ? savedSheet : sheets[0];
    el.sheetSelect.value = activeSheet;
    await loadSheet(activeSheet);
  } catch (error) {
    console.error(error);
    setCards(SAMPLE_CARDS, "讀取失敗，顯示範例");
  } finally {
    setLoading(false);
  }
}

async function loadSheet(sheet) {
  state.sheet = sheet;
  localStorage.setItem(STORAGE_KEYS.sheet, sheet);
  setLoading(true);

  try {
    const payload = await fetchScriptJson({ sheet });
    const cards = (Array.isArray(payload.data) ? payload.data : []).map((item, index) => ({
      id: `${sheet}:${item.id || index + 1}:${item.word || ""}`.toLowerCase(),
      word: String(item.word || "").trim(),
      meaning: String(item.chinese || item.meaning || "").trim()
    })).filter((card) => card.word || card.meaning);

    setCards(cards, "");
  } catch (error) {
    console.error(error);
    setCards(SAMPLE_CARDS, "讀取失敗，顯示範例");
  } finally {
    setLoading(false);
  }
}

async function fetchScriptJson(params) {
  const url = new URL(SCRIPT_URL);
  Object.entries(params).forEach(([key, value]) => {
    if (value) url.searchParams.set(key, value);
  });

  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const payload = await response.json();
  if (payload.status && payload.status !== "success") {
    throw new Error(payload.message || payload.error || "API error");
  }
  return payload;
}

function setCards(cards, status) {
  state.cards = cards;
  state.current = 0;
  state.flipped = false;
  setStatus(cards.length ? status : "沒有單字");
  render();
}

function render() {
  const card = state.cards[state.current];
  const hasCard = Boolean(card);
  const loading = el.card.classList.contains("is-loading");

  el.card.classList.toggle("is-flipped", state.flipped);
  el.prevButton.disabled = loading || !hasCard || state.cards.length < 2;
  el.nextButton.disabled = loading || !hasCard || state.cards.length < 2;
  el.againButton.disabled = loading || !hasCard;
  el.knownButton.disabled = loading || !hasCard;
  el.speakButton.disabled = loading || !hasCard || !SPEECH_SUPPORTED || !card?.word;

  if (hasCard) {
    el.hintText.textContent = statusLabel(card);
    setFitText(el.wordText, card.word || "(空白)", [10, 16, 24]);
    setFitText(el.meaningText, card.meaning || "未填中文", [6, 11]);
  } else {
    el.hintText.textContent = "";
    setFitText(el.wordText, "沒有單字", [10, 16, 24]);
    setFitText(el.meaningText, "", [6, 11]);
  }

  el.currentIndex.textContent = hasCard ? String(state.current + 1) : "0";
  el.totalCount.textContent = String(state.cards.length);
  el.knownCount.textContent = String(state.cards.filter((item) => state.known.has(item.id)).length);
  el.reviewCount.textContent = String(state.cards.filter((item) => state.review.has(item.id)).length);

  const progress = state.cards.length ? ((state.current + 1) / state.cards.length) * 100 : 0;
  el.progressBar.style.width = `${progress}%`;
}

function statusLabel(card) {
  if (state.known.has(card.id)) return "已會";
  if (state.review.has(card.id)) return "再背";
  return "點擊翻面";
}

// thresholds = [mediumAt, longAt, extraLongAt] character counts.
// Below the first threshold, no data-len attribute is set (uses the base clamp() size).
function setFitText(element, text, thresholds) {
  element.textContent = text;
  const [m, l, xl] = thresholds;
  const len = text.length;

  if (xl && len > xl) {
    element.dataset.len = "xl";
  } else if (l && len > l) {
    element.dataset.len = "l";
  } else if (len > m) {
    element.dataset.len = "m";
  } else {
    delete element.dataset.len;
  }
}

let englishVoice = null;

function pickEnglishVoice() {
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;
  return (
    voices.find((voice) => voice.lang === "en-US" && /Google|Samantha|Alex/i.test(voice.name)) ||
    voices.find((voice) => voice.lang === "en-US") ||
    voices.find((voice) => voice.lang && voice.lang.startsWith("en")) ||
    null
  );
}

if (SPEECH_SUPPORTED) {
  englishVoice = pickEnglishVoice();
  window.speechSynthesis.addEventListener("voiceschanged", () => {
    englishVoice = pickEnglishVoice();
  });
}

function speakCurrentWord() {
  const card = state.cards[state.current];
  if (!card || !card.word || !SPEECH_SUPPORTED) return;

  window.speechSynthesis.cancel(); // stop any utterance already in progress

  const utterance = new SpeechSynthesisUtterance(card.word);
  utterance.lang = "en-US";
  utterance.rate = 0.9;
  utterance.pitch = 1;
  utterance.volume = 1;
  if (englishVoice) utterance.voice = englishVoice;
  window.speechSynthesis.speak(utterance);
}

function flipCard() {
  if (!state.cards.length) return;
  state.flipped = !state.flipped;
  render();
}

function moveCard(offset) {
  if (!state.cards.length) return;
  state.current = (state.current + offset + state.cards.length) % state.cards.length;
  state.flipped = false;
  render();
}

function markKnown() {
  const card = state.cards[state.current];
  if (!card) return;
  state.known.add(card.id);
  state.review.delete(card.id);
  saveProgress();
  render();
  swipeTo(1);
}

function markReview() {
  const card = state.cards[state.current];
  if (!card) return;
  state.review.add(card.id);
  state.known.delete(card.id);
  saveProgress();
  render();
  swipeTo(1);
}

function createOption(value, text) {
  const option = document.createElement("option");
  option.value = value;
  option.textContent = text;
  return option;
}

function readSet(key) {
  try {
    return new Set(JSON.parse(localStorage.getItem(key) || "[]"));
  } catch {
    return new Set();
  }
}

function saveProgress() {
  localStorage.setItem(STORAGE_KEYS.known, JSON.stringify([...state.known]));
  localStorage.setItem(STORAGE_KEYS.review, JSON.stringify([...state.review]));
}

function setStatus(message) {
  el.statusText.textContent = message;
}

function setLoading(loading) {
  el.card.classList.toggle("is-loading", loading);
  el.progressTrack.classList.toggle("is-loading", loading);
  el.loadingView.hidden = !loading;
  el.sheetSelect.disabled = loading;
  if (loading) setStatus("");
  render();
}
