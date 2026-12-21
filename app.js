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
let lastTouchToggleAt = 0;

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
    const playResult = audio.play();
    if (playResult !== undefined) await playResult;
    setUiActive(true);
  } catch (error) {
    const mediaErrorCode = audio.error?.code || 0;
    console.error("Unable to start audio", {
      name: error?.name,
      message: error?.message,
      mediaErrorCode,
      networkState: audio.networkState,
      readyState: audio.readyState,
    });
    setUiActive(false);

    if (error?.name === "NotAllowedError") {
      showToast("Android needs a direct tap to start audio. Tap Block Spies once more, or open this page in Chrome.");
      return;
    }

    if (error?.name === "NotSupportedError" || mediaErrorCode === 4) {
      showToast("This browser cannot play the masking track. Open Spy Block in the latest Chrome browser.");
      return;
    }

    audio.load();
    showToast("The audio track did not finish loading. Check your connection, then tap Block Spies again.");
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

function handleTouchToggle(event) {
  if (event.pointerType !== "touch" && event.pointerType !== "pen") return;
  event.preventDefault();
  lastTouchToggleAt = performance.now();
  toggleMask();
}

function handleClickToggle() {
  // Touch browsers dispatch a click after pointerup. Ignore that synthetic
  // follow-up so the same tap cannot immediately pause the audio again.
  if (performance.now() - lastTouchToggleAt < 800) return;
  toggleMask();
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
  const isApple = /iPad|iPhone|iPod/.test(ua);
  const isAndroid = /Android/.test(ua);
  return `<div class="install-copy">
    ${deferredInstallPrompt ? '<button class="native-install-button" id="nativeInstallAction" type="button">Install on this device</button>' : ''}
    <section class="install-platform ${isAndroid ? 'is-current' : ''}">
      <h3>Android — Chrome</h3>
      <ol>
        <li>Open Spy Block in <strong>Chrome</strong>.</li>
        <li>Tap the <strong>⋮ menu</strong> in the top-right corner.</li>
        <li>Choose <strong>Install app</strong> or <strong>Add to Home screen</strong>, then confirm.</li>
      </ol>
    </section>
    <section class="install-platform ${isApple ? 'is-current' : ''}">
      <h3>iPhone or iPad — Safari</h3>
      <ol>
        <li>Open Spy Block in <strong>Safari</strong>.</li>
        <li>Tap the <strong>Share</strong> button in Safari’s toolbar.</li>
        <li>Choose <strong>Add to Home Screen</strong>, then tap Add.</li>
      </ol>
    </section>
  </div>`;
}

async function runNativeInstall() {
  if (deferredInstallPrompt) {
    deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    installButton.hidden = true;
  }
}

function promptInstall() {
  installInstructions.innerHTML = platformInstructions();
  document.querySelector("#nativeInstallAction")?.addEventListener("click", runNativeInstall);
  openDialog(installDialog);
}

toggleButton.addEventListener("pointerup", handleTouchToggle);
toggleButton.addEventListener("click", handleClickToggle);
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
