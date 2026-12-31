// Mejora progresiva: la página funciona sin esto. Destaca la descarga del sistema
// del visitante y añade los botones de copiar el SHA-256.

function detectOS() {
  const ua = navigator.userAgent;
  const platform = navigator.userAgentData?.platform ?? "";
  if (/android/i.test(platform) || /Android/.test(ua)) return "android";
  if (/iPhone|iPad|iPod/.test(ua) || (/Mac/.test(ua) && navigator.maxTouchPoints > 1)) return "ios";
  if (/windows/i.test(platform) || /Windows/.test(ua)) return "windows";
  if (/macos/i.test(platform) || /Mac OS X|Macintosh/.test(ua)) return "macos";
  if (/linux/i.test(platform) || /Linux|X11/.test(ua)) return "linux";
  return null;
}

const os = detectOS();
if (os) document.documentElement.dataset.os = os;

/** Pone primero la plataforma del visitante y pliega las demás en «Otras plataformas». */
function featurePlatform(current) {
  current.classList.add("current");
  const list = current.parentElement;
  const others = [...list.children].filter((el) => el !== current);
  list.prepend(current);
  if (!others.length) return;
  const details = document.createElement("details");
  details.className = "others";
  const summary = document.createElement("summary");
  summary.textContent = "Otras plataformas";
  const inner = document.createElement("div");
  inner.className = "platforms";
  inner.append(...others);
  details.append(summary, inner);
  list.append(details);
}

for (const app of document.querySelectorAll(".app")) {
  const primary = os && app.querySelector(`.primary[data-os="${os}"]`);
  if (primary) {
    primary.hidden = false;
    const current = app.querySelector(`.platform[data-os="${os}"]`);
    if (current) featurePlatform(current);
  } else {
    const none = (os && app.querySelector(`.primary-none[data-os="${os}"]`)) || app.querySelector('.primary-none[data-os=""]');
    if (none) none.hidden = false;
  }
}

// Página de ayuda: destaca la sección del sistema del visitante.
if (os) document.querySelector(`.help-section[data-os="${os}"]`)?.classList.add("current");

for (const button of document.querySelectorAll(".copy")) {
  if (!navigator.clipboard) continue;
  button.hidden = false;
  button.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(button.dataset.copy);
      button.textContent = "Copiado";
    } catch {
      button.textContent = "No se pudo copiar";
    }
    setTimeout(() => (button.textContent = "Copiar"), 2000);
  });
}

// Cuenta atrás de las apps que aún no se han desvelado.
for (const el of document.querySelectorAll(".countdown")) {
  const days = Math.ceil((new Date(el.dataset.until) - Date.now()) / 86_400_000);
  el.textContent = days > 1 ? `Faltan ${days} días` : days === 1 ? "Falta muy poco" : "Está a punto de aparecer";
  el.hidden = false;
}
