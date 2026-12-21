const app = document.querySelector("#app");
const audio = document.querySelector("#maskAudio");
const toggleButton = document.querySelector("#toggleButton");
const toggleTitle = document.querySelector("#toggleTitle");
const toggleSubtitle = document.querySelector("#toggleSubtitle");
const statusLabel = document.querySelector("#statusLabel");
const statusTime = document.querySelector("#statusTime");
const installButton = document.querySelector("#installButton");
const infoButton = document.querySelector("#infoButton");
const donateButton = document.querySelector("#donateButton");
const donateButtonLabel = document.querySelector("#donateButtonLabel");
const checkoutButton = document.querySelector("#checkoutButton");
const paymentNote = document.querySelector("#paymentNote");
const donationDialog = document.querySelector("#donationDialog");
const infoDialog = document.querySelector("#infoDialog");
const installDialog = document.querySelector("#installDialog");
const installInstructions = document.querySelector("#installInstructions");
const installFromDialog = document.querySelector("#installFromDialog");
const toast = document.querySelector("#toast");

const euroRegions = new Set([
  "AT", "BE", "HR", "CY", "EE", "FI", "FR", "DE", "GR", "IE", "IT",
  "LV", "LT", "LU", "MT", "NL", "PT", "SK", "SI", "ES",
]);

const config = window.SPY_BLOCK_CONFIG || { donationLinks: {} };
let selectedCurrency = detectCurrency();
let deferredInstallPrompt = null;
let timerId = null;
let startedAt = 0;
let toastTimer = null;

function detectCurrency() {
  try {
    const locale = new Intl.Locale(navigator.languages?.[0] || navigator.language || "en-US").maximize();
    return euroRegions.has(locale.region) ? "EUR" : "USD";
  } catch {
    return "EUR";
  }
}

function isStandalone() {
  return window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
}

function formatElapsed(ms) {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function beginTimer() {
  if (!startedAt) startedAt = Date.now();
  window.clearInterval(timerId);
  statusTime.textContent = formatElapsed(Date.now() - startedAt);
  timerId = window.setInterval(() => {
    statusTime.textContent = formatElapsed(Date.now() - startedAt);
  }, 1000);
}

function stopTimer() {
  window.clearInterval(timerId);
  timerId = null;
  startedAt = 0;
  statusTime.textContent = "00:00";
}

function setUiActive(active) {
  app.classList.toggle("is-active", active);
  toggleButton.setAttribute("aria-pressed", String(active));
  toggleTitle.textContent = active ? "Stop Blocking" : "Block Spies";
  toggleSubtitle.textContent = active ? "Audio mask is playing" : "Tap once, then lock your phone";
  statusLabel.textContent = active ? "AUDIO MASK ACTIVE" : "READY TO MASK";

  if ("mediaSession" in navigator) {
    navigator.mediaSession.playbackState = active ? "playing" : "paused";
  }

  if (active) beginTimer();
  else stopTimer();
}

async function startMask() {
  try {
    audio.currentTime = audio.ended ? 0 : audio.currentTime;
    await audio.play();
    setUiActive(true);
  } catch (error) {
    console.error("Unable to start audio", error);
    setUiActive(false);
    showToast("Your browser blocked playback. Tap Block Spies again and make sure media volume is on.");
  }
}

function stopMask() {
  audio.pause();
  setUiActive(false);
}

function toggleMask() {
  if (audio.paused) startMask();
  else stopMask();
}

function configureMediaSession() {
  if (!("mediaSession" in navigator)) return;

  navigator.mediaSession.metadata = new MediaMetadata({
    title: "Garbled speech mask",
    artist: "Spy Block",
    album: "Private audio masking",
    artwork: [
      { src: new URL("./assets/icon-192.png", location.href).href, sizes: "192x192", type: "image/png" },
      { src: new URL("./assets/icon-512.png", location.href).href, sizes: "512x512", type: "image/png" },
    ],
  });

  const handlers = {
    play: startMask,
    pause: stopMask,
    stop: stopMask,
  };

  for (const [action, handler] of Object.entries(handlers)) {
    try { navigator.mediaSession.setActionHandler(action, handler); } catch { /* Unsupported action. */ }
  }
}

function updateDonationUi() {
  const symbol = selectedCurrency === "EUR" ? "€" : "$";
  donateButtonLabel.textContent = `Donate ${symbol}1`;

  document.querySelectorAll("[data-currency]").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.currency === selectedCurrency));
  });

  const link = config.donationLinks?.[selectedCurrency]?.trim();
  const isReady = link && /^https:\/\/(buy\.)?stripe\.com\//i.test(link);
  checkoutButton.href = isReady ? link : "#";
  checkoutButton.setAttribute("aria-disabled", String(!isReady));
  checkoutButton.firstChild.textContent = isReady
    ? `Donate ${symbol}1 securely `
    : "Payment link not connected ";
  paymentNote.textContent = isReady
    ? "Secure checkout by Stripe. Apple Pay, Google Pay and cards are shown when available."
    : "Add the Stripe Payment Link for this currency in config.js before publishing.";
}

function openDialog(dialog) {
  if (typeof dialog.showModal === "function") dialog.showModal();
  else dialog.setAttribute("open", "");
}

function closeDialog(dialog) {
  if (typeof dialog.close === "function") dialog.close();
  else dialog.removeAttribute("open");
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("is-visible");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove("is-visible"), 5000);
}

function platformInstructions() {
  const ua = navigator.userAgent;
  if (/iPad|iPhone|iPod/.test(ua)) {
    return `<div class="install-copy">
      <p><strong>1.</strong> Open Spy Block in Safari.</p>
      <p><strong>2.</strong> Tap the Share button in Safari’s toolbar.</p>
      <p><strong>3.</strong> Choose <strong>Add to Home Screen</strong>, then tap Add.</p>
    </div>`;
  }

  return `<div class="install-copy">
    <p><strong>1.</strong> Open your browser menu (usually ⋮).</p>
    <p><strong>2.</strong> Choose <strong>Install app</strong> or <strong>Add to Home screen</strong>.</p>
    <p><strong>3.</strong> Confirm, then launch Spy Block from its new icon.</p>
  </div>`;
}

async function promptInstall() {
  if (deferredInstallPrompt) {
    deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    installButton.hidden = true;
    return;
  }

  installInstructions.innerHTML = platformInstructions();
  openDialog(installDialog);
}

toggleButton.addEventListener("click", toggleMask);
audio.addEventListener("play", () => setUiActive(true));
audio.addEventListener("pause", () => setUiActive(false));
audio.addEventListener("error", () => {
  setUiActive(false);
  showToast("The audio mask could not be loaded. Check your connection once, then try again.");
});

infoButton.addEventListener("click", () => openDialog(infoDialog));
donateButton.addEventListener("click", () => openDialog(donationDialog));
installButton.addEventListener("click", promptInstall);
installFromDialog.addEventListener("click", () => {
  closeDialog(infoDialog);
  window.setTimeout(promptInstall, 120);
});

document.querySelectorAll("[data-close-dialog]").forEach((button) => {
  button.addEventListener("click", () => closeDialog(button.closest("dialog")));
});

document.querySelectorAll("dialog").forEach((dialog) => {
  dialog.addEventListener("click", (event) => {
    const bounds = dialog.getBoundingClientRect();
    const inside = event.clientX >= bounds.left && event.clientX <= bounds.right
      && event.clientY >= bounds.top && event.clientY <= bounds.bottom;
    if (!inside) closeDialog(dialog);
  });
});

document.querySelectorAll("[data-currency]").forEach((button) => {
  button.addEventListener("click", () => {
    selectedCurrency = button.dataset.currency;
    updateDonationUi();
  });
});

checkoutButton.addEventListener("click", (event) => {
  if (checkoutButton.getAttribute("aria-disabled") === "true") event.preventDefault();
});

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  deferredInstallPrompt = event;
  if (!isStandalone()) installButton.hidden = false;
});

window.addEventListener("appinstalled", () => {
  installButton.hidden = true;
  showToast("Spy Block is installed and ready.");
});

if ("serviceWorker" in navigator && location.protocol !== "file:") {
  window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js"));
}

if (!isStandalone()) installButton.hidden = false;
configureMediaSession();
updateDonationUi();
setUiActive(!audio.paused);
