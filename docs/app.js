const participantNames = [
  "LILIANA", "ELMER", "JUNIOR", "YENIFER", "ELISANDRO", "ADRIAN",
  "ANTHONY", "ANGELINE", "YOVANA", "VIANCA", "CINTHIA", "FABIANA",
  "ANIEL", "NICSA", "ANGEL", "JESUS", "YANINA", "DYLAN", "NICOLAS"
];

const config = window.SUPABASE_CONFIG || {};
const setupPanel = document.getElementById("setupPanel");
const entryPanel = document.getElementById("entryPanel");
const drawPanel = document.getElementById("drawPanel");
const finishedPanel = document.getElementById("finishedPanel");
const nameInput = document.getElementById("nameInput");
const pinInput = document.getElementById("pinInput");
const continueButton = document.getElementById("continueButton");
const entryMessage = document.getElementById("entryMessage");
const welcomeText = document.getElementById("welcomeText");
const spinButton = document.getElementById("spinButton");
const spinHint = document.getElementById("spinHint");
const wheel = document.getElementById("wheel");
const wheelRotator = document.getElementById("wheelRotator");
const revealOverlay = document.getElementById("revealOverlay");
const resultName = document.getElementById("resultName");
const countdownText = document.getElementById("countdownText");

const adminModal = document.getElementById("adminModal");
const adminLogin = document.getElementById("adminLogin");
const adminStatus = document.getElementById("adminStatus");
const adminPassword = document.getElementById("adminPassword");
const assignmentList = document.getElementById("assignmentList");
const completedCount = document.getElementById("completedCount");
const setupPassword = document.getElementById("setupPassword");
const setupButton = document.getElementById("setupButton");
const setupMessage = document.getElementById("setupMessage");

const sessionId = new URLSearchParams(location.search).get("session") || "navidad";
let supabaseClient = null;
let currentParticipant = null;
let currentPin = null;
let isSpinning = false;
let adminAssignments = [];
const wheelSound = new Audio("./assets/wheel-spin.wav");
const resultSound = new Audio("./assets/result-chime.wav");
const backgroundMusic = new Audio("./assets/holiday-music.wav");
const underwaterMusic = new Audio("./assets/holiday-music-underwater.wav");
backgroundMusic.loop = true;
underwaterMusic.loop = true;
backgroundMusic.volume = 0.24;
underwaterMusic.volume = 0;
let musicStarted = false;

function startMusic() {
  if (musicStarted) return;
  musicStarted = true;
  backgroundMusic.play().catch(() => {});
  underwaterMusic.load();
}

function playWheelSound() {
  wheelSound.currentTime = 0;
  wheelSound.play().catch(() => {});
}

function playResultSound() {
  resultSound.currentTime = 0;
  resultSound.play().catch(() => {});
}

document.addEventListener("pointerdown", startMusic, { once: true });
document.addEventListener("keydown", startMusic, { once: true });

function buildWheelLabels() {
  const context = wheel.getContext("2d");
  const center = wheel.width / 2;
  const radius = 202;
  const segment = 360 / participantNames.length;
  const palette = ["#6558F5", "#27AE9A", "#E8AD45", "#7481D3", "#E77791"];

  context.clearRect(0, 0, wheel.width, wheel.height);

  participantNames.forEach((name, index) => {
    const start = (-90 + index * segment) * Math.PI / 180;
    const end = (-90 + (index + 1) * segment) * Math.PI / 180;

    context.beginPath();
    context.moveTo(center, center);
    context.arc(center, center, radius, start, end);
    context.closePath();
    context.fillStyle = palette[index % palette.length];
    context.fill();
    context.strokeStyle = "#FFFFFF";
    context.lineWidth = 2;
    context.stroke();

    const middle = (-90 + (index + 0.5) * segment) * Math.PI / 180;
    const labelRadius = 142;
    context.save();
    context.translate(
      center + Math.cos(middle) * labelRadius,
      center + Math.sin(middle) * labelRadius
    );
    context.rotate(middle + Math.PI / 2);
    context.fillStyle = "#FFFFFF";
    context.font = "800 9px Segoe UI, Arial";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(name, 0, 0, 82);
    context.restore();
  });

  context.beginPath();
  context.arc(center, center, 13, 0, Math.PI * 2);
  context.fillStyle = "#FFFFFF";
  context.fill();

}

function resetWheelForNextParticipant() {
  wheelRotator.style.transition = "none";
  wheelRotator.style.transform = "rotate(0deg)";
  void wheelRotator.offsetWidth;
  wheelRotator.style.transition =
    "transform 4.9s cubic-bezier(.12,.65,.12,1)";
}

function showOnly(panel) {
  [entryPanel, drawPanel, finishedPanel, setupPanel].forEach(item => item.classList.add("hidden"));
  panel.classList.remove("hidden");
}

function setEntryMessage(message, error = false) {
  entryMessage.textContent = message;
  entryMessage.classList.toggle("error", error);
}

function configured() {
  return Boolean(config.url && config.anonKey);
}

async function initialize() {
  if (!window.supabase?.createClient) {
    showOnly(setupPanel);
    setupMessage.textContent =
      "No se pudo cargar la biblioteca de Supabase. Revisa tu conexión a internet e inténtalo de nuevo.";
    setupMessage.classList.add("error");
    return;
  }

  if (!configured()) {
    showOnly(setupPanel);
    setupMessage.textContent =
      "Configura Supabase para validar los PIN personales de forma segura.";
    setupMessage.classList.add("error");
    return;
  }

  supabaseClient = window.supabase.createClient(config.url, config.anonKey);

  try {
    const { data, error } = await supabaseClient.rpc("get_session_status", {
      p_session_id: sessionId
    });
    if (error) throw error;

    if (!data || !data.exists) {
      showOnly(setupPanel);
      return;
    }

    if (data.is_locked) {
      showOnly(finishedPanel);
    } else {
      showOnly(entryPanel);
      nameInput.focus();
    }
  } catch (error) {
    showOnly(setupPanel);
    setupMessage.textContent =
      "No se pudo conectar con Supabase. Revisa la configuración y ejecuta docs/supabase.sql.";
    setupMessage.classList.add("error");
    console.error(error);
  }
}

continueButton.addEventListener("click", async () => {
  const name = nameInput.value.trim();
  const enteredPin = pinInput.value.trim();
  const participant = participantNames.find(
    item => item.localeCompare(name, "es", { sensitivity: "base" }) === 0
  );

  if (!participant) {
    setEntryMessage("Ese nombre no aparece en la lista.", true);
    nameInput.select();
    return;
  }

  if (!/^[0-9]{5}$/.test(enteredPin)) {
    setEntryMessage("Escribe tu PIN personal de 5 dígitos.", true);
    pinInput.focus();
    return;
  }

  if (!supabaseClient) {
    showOnly(setupPanel);
    setupMessage.textContent = "Configura Supabase para validar los PIN personales.";
    setupMessage.classList.add("error");
    return;
  }

  continueButton.disabled = true;
  try {
    const { data, error } = await supabaseClient.rpc("check_participant", {
      p_session_id: sessionId,
      p_name: participant,
      p_pin: enteredPin
    });
    if (error) throw error;
    if (!data?.allowed) {
      setEntryMessage(data?.message || "No se pudo validar el PIN.", true);
      pinInput.value = "";
      pinInput.focus();
      return;
    }

    currentParticipant = participant;
    currentPin = enteredPin;
    welcomeText.textContent = `¡Hola, ${participant}!`;
    resetWheelForNextParticipant();
    entryPanel.classList.add("hidden");
    drawPanel.classList.remove("hidden");
    pinInput.value = "";
    requestAnimationFrame(buildWheelLabels);
  } catch (error) {
    setEntryMessage(
      "No se pudo validar. Revisa la conexión y ejecuta la versión actual de docs/supabase.sql.",
      true
    );
    console.error(error);
  } finally {
    continueButton.disabled = false;
  }
});

nameInput.addEventListener("keydown", event => {
  if (event.key === "Enter") continueButton.click();
});
pinInput.addEventListener("keydown", event => {
  if (event.key === "Enter") continueButton.click();
});

spinButton.addEventListener("click", async () => {
  if (isSpinning || !currentParticipant || !currentPin || !supabaseClient) return;

  isSpinning = true;
  spinButton.disabled = true;
  spinHint.textContent = "La suerte está en movimiento...";
  playWheelSound();
  startMusic();
  wheel.closest(".wheel-shell").classList.add("spinning");
  backgroundMusic.volume = 0;
  underwaterMusic.volume = 0.09;
  underwaterMusic.play().catch(() => {});

  const rotations = 5 * 360;
  wheelRotator.style.transition = "transform 4.9s cubic-bezier(.12,.65,.12,1)";
  wheelRotator.style.transform = `rotate(${rotations}deg)`;

  await new Promise(resolve => setTimeout(resolve, 4900));

  try {
    const { data, error } = await supabaseClient.rpc("enter_participant", {
      p_session_id: sessionId,
      p_name: currentParticipant,
      p_pin: currentPin
    });
    if (error) throw error;
    if (!data || !data.ok) throw new Error(data?.message || "No se pudo completar el sorteo.");

    const finalRotation = rotations + (360 - participantNames.indexOf(data.assigned) * (360 / participantNames.length));
    wheelRotator.style.transform = `rotate(${finalRotation}deg)`;
    await new Promise(resolve => setTimeout(resolve, 600));

    await reveal(data.assigned);

    if (data.is_locked) {
      showOnly(finishedPanel);
    } else {
      drawPanel.classList.add("hidden");
      entryPanel.classList.remove("hidden");
      nameInput.value = "";
      setEntryMessage("Participación registrada. El siguiente participante puede ingresar.", false);
      nameInput.focus();
    }
  } catch (error) {
    spinHint.textContent = "No se pudo guardar el resultado.";
    console.error(error);
  } finally {
    isSpinning = false;
    spinButton.disabled = false;
    wheel.closest(".wheel-shell").classList.remove("spinning");
    underwaterMusic.pause();
    underwaterMusic.volume = 0;
    backgroundMusic.volume = 0.24;
    currentParticipant = null;
    currentPin = null;
  }
});

async function reveal(name) {
  resultName.textContent = name;
  countdownText.textContent = "20";
  revealOverlay.classList.remove("exploding");
  revealOverlay.classList.remove("hidden");
  playResultSound();
  void createRevealBurst();

  for (let seconds = 20; seconds >= 1; seconds--) {
    countdownText.textContent = String(seconds).padStart(2, "0");
    await new Promise(resolve => setTimeout(resolve, 1000));
  }

  countdownText.textContent = "00";
  revealOverlay.classList.add("exploding");
  await createRevealBurst(160, 0.9);
  revealOverlay.classList.add("hidden");
  revealOverlay.classList.remove("exploding");
}

document.getElementById("adminButton").addEventListener("click", () => {
  if (!supabaseClient) {
    showOnly(setupPanel);
    setupMessage.textContent = "Configura Supabase para administrar los PIN personales.";
    setupMessage.classList.add("error");
    return;
  }

  adminModal.classList.remove("hidden");
  adminLogin.classList.remove("hidden");
  adminStatus.classList.add("hidden");
  adminPassword.value = "";
  adminModal.querySelector("#adminLogin h2").textContent = "Panel de administrador";
});

document.getElementById("closeAdmin").addEventListener("click", () => {
  adminModal.classList.add("hidden");
});

window.addEventListener("keydown", event => {
  if (event.ctrlKey && event.shiftKey && event.key.toLowerCase() === "a") {
    event.preventDefault();
    document.getElementById("adminButton").click();
  }
});

document.getElementById("unlockButton").addEventListener("click", async () => {
  const password = adminPassword.value;
  if (!supabaseClient) {
    showOnly(setupPanel);
    setupMessage.textContent = "Configura Supabase para abrir el panel de administrador.";
    setupMessage.classList.add("error");
    return;
  }

  try {
    const { data, error } = await supabaseClient.rpc("get_admin_status", {
      p_session_id: sessionId,
      p_password: password
    });
    if (error) throw error;
    if (!data || !data.ok) {
      alert(
        "No se encontró un sorteo configurado o la contraseña no coincide. " +
        "Usa la contraseña elegida al crear el sorteo."
      );
      return;
    }

    completedCount.textContent = `${data.completed_count} / ${participantNames.length} completados`;
    if (!Array.isArray(data.assignments)
      || data.assignments.length !== participantNames.length
      || data.assignments.some(item => !/^[0-9]{5}$/.test(item.pin))) {
      throw new Error("Faltan los PIN del sorteo. Ejecuta la versión actual de docs/supabase.sql.");
    }

    adminAssignments = data.assignments;
    assignmentList.innerHTML = adminAssignments.map((item, index) => `
      <div class="assignment-row">
        <strong>${index + 1}. ${item.participant}</strong>
        <span>${item.assigned_to}</span>
        <span class="pin-code">${item.pin}</span>
        <span>${item.completed ? "Completado" : "Pendiente"}</span>
      </div>
    `).join("");
    adminLogin.classList.add("hidden");
    adminStatus.classList.remove("hidden");
  } catch (error) {
    alert("No se pudo abrir el panel.");
    console.error(error);
  }
});

document.getElementById("resetButton").addEventListener("click", async () => {
  if (!await confirmAdminAction("¿Reiniciar los participantes?")) return;
  await runAdminAction("reset_session");
});

document.getElementById("newDrawButton").addEventListener("click", async () => {
  if (!await confirmAdminAction("¿Crear un nuevo sorteo?")) return;
  await runAdminAction("new_draw_session");
});

document.getElementById("copyListButton").addEventListener("click", async () => {
  const lines = adminAssignments.map((item, index) =>
    `${index + 1}. ${item.participant} - PIN ${item.pin} -> ${item.assigned_to} - ${item.completed ? "Completado" : "Pendiente"}`
  );

  try {
    await navigator.clipboard.writeText(lines.join("\n"));
    alert("Lista copiada.");
  } catch {
    const area = document.createElement("textarea");
    area.value = lines.join("\n");
    document.body.appendChild(area);
    area.select();
    document.execCommand("copy");
    area.remove();
    alert("Lista copiada.");
  }
});

document.getElementById("changePasswordButton").addEventListener("click", () => {
  alert("El cambio de contraseña no está disponible. Configúralo en Supabase.");
});

async function confirmAdminAction(message) {
  return window.confirm(message);
}

async function runAdminAction(functionName) {
  if (!supabaseClient) {
    alert("Configura Supabase para administrar este sorteo.");
    return;
  }

  try {
    const { data, error } = await supabaseClient.rpc(functionName, {
      p_session_id: sessionId,
      p_password: adminPassword.value
    });
    if (error) throw error;
    if (!data || !data.ok) throw new Error("Acción denegada.");
    adminModal.classList.add("hidden");
    showOnly(entryPanel);
    nameInput.value = "";
    pinInput.value = "";
    setEntryMessage("El sorteo fue reiniciado.", false);
  } catch (error) {
    alert("No se pudo completar la acción.");
    console.error(error);
  }
}

function startSnowfall() {
 const canvas = document.getElementById("snowfallCanvas");
 const context = canvas.getContext("2d");
 const colors = ["#e96769", "#41be91", "#f6ca70", "#70b2e8", "#ffffff", "#6558f5"];
 const particles = [];

 function resize() {
   const scale = Math.min(window.devicePixelRatio || 1, 1.5);
   canvas.width = innerWidth * scale;
   canvas.height = innerHeight * scale;
   canvas.style.width = `${innerWidth}px`;
   canvas.style.height = `${innerHeight}px`;
   context.setTransform(scale, 0, 0, scale, 0, 0);
 }

 function reset(particle, initial = false) {
   particle.x = Math.random() * innerWidth;
   particle.y = initial ? Math.random() * innerHeight : -24;
   particle.size = 7 + Math.random() * 12;
   particle.speed = 40 + Math.random() * 45;
   particle.swing = 8 + Math.random() * 20;
   particle.phase = Math.random() * Math.PI * 2;
   particle.rotation = Math.random() * Math.PI * 2;
   particle.spin = (Math.random() - 0.5) * 1.8;
   particle.color = colors[Math.floor(Math.random() * colors.length)];
   particle.symbol = Math.random() > 0.7 ? "✦" : "❄";
 }

 resize();
 window.addEventListener("resize", resize);
 for (let i = 0; i < 24; i++) {
   const particle = {};
   reset(particle, true);
   particles.push(particle);
 }

 let previous = performance.now();
 let lastFrame = 0;
 function animate(now) {
   requestAnimationFrame(animate);
   if (now - lastFrame < 1000 / 30) return;

   const delta = Math.min((now - previous) / 1000, 0.08);
   previous = now;
   lastFrame = now;
   context.clearRect(0, 0, innerWidth, innerHeight);

   particles.forEach(particle => {
     particle.y += particle.speed * delta;
     particle.phase += delta * 1.2;
     particle.rotation += particle.spin * delta;
     particle.x += Math.sin(particle.phase) * particle.swing * delta;

     context.save();
     context.translate(particle.x, particle.y);
     context.rotate(particle.rotation);
     context.fillStyle = particle.color;
     context.globalAlpha = 0.72;
     context.font = `${particle.size}px Segoe UI Symbol`;
     context.textAlign = "center";
     context.textBaseline = "middle";
     context.fillText(particle.symbol, 0, 0);
     context.restore();

     if (particle.y > innerHeight + 30) reset(particle);
   });
 }
 requestAnimationFrame(animate);
}

function createRevealBurst(particleCount = 110, lifeDecay = 0.34) {
 if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
   return Promise.resolve();
 }

 const canvas = document.getElementById("burstCanvas");
 const context = canvas.getContext("2d");
 const scale = window.devicePixelRatio || 1;
 canvas.width = innerWidth * scale;
 canvas.height = innerHeight * scale;
 context.setTransform(scale, 0, 0, scale, 0, 0);

 const colors = ["#e8ad45", "#6558f5", "#19b99a", "#ffffff", "#ed708b", "#41be91"];
 const particles = [];
 for (let i = 0; i < particleCount; i++) {
   const angle = Math.random() * Math.PI * 2;
   const speed = 180 + Math.random() * 340;
   particles.push({
     x: innerWidth / 2,
     y: innerHeight / 2,
     vx: Math.cos(angle) * speed,
     vy: Math.sin(angle) * speed - 110,
     size: 5 + Math.random() * 9,
     rotation: Math.random() * Math.PI,
     spin: (Math.random() - 0.5) * 8,
     color: colors[Math.floor(Math.random() * colors.length)],
     life: 1
   });
 }

 let previous = performance.now();
 return new Promise(resolve => {
   function animate(now) {
     const delta = Math.min((now - previous) / 1000, 0.03);
     previous = now;
     context.clearRect(0, 0, innerWidth, innerHeight);
     let active = false;

     particles.forEach(particle => {
       if (particle.life <= 0) return;
       active = true;
       particle.vy += 520 * delta;
       particle.vx *= 0.992;
       particle.x += particle.vx * delta;
       particle.y += particle.vy * delta;
       particle.rotation += particle.spin * delta;
       particle.life -= delta * lifeDecay;

       context.save();
       context.translate(particle.x, particle.y);
       context.rotate(particle.rotation);
       context.globalAlpha = Math.max(particle.life, 0);
       context.fillStyle = particle.color;
       context.fillRect(-particle.size / 2, -particle.size / 4, particle.size, particle.size / 2);
       context.restore();
     });

     if (active) {
       requestAnimationFrame(animate);
     } else {
       resolve();
     }
   }
   requestAnimationFrame(animate);
 });
}

startSnowfall();
initialize();

setupButton?.addEventListener("click", async () => {
  if (!supabaseClient) {
    setupMessage.textContent = "Configura primero Supabase en docs/config.js.";
    setupMessage.classList.add("error");
    return;
  }

  const password = setupPassword.value;
  if (password.length < 8) {
    setupMessage.textContent = "La contraseña debe tener al menos 8 caracteres.";
    setupMessage.classList.add("error");
    return;
  }

  setupButton.disabled = true;
  try {
    const { data, error } = await supabaseClient.rpc("setup_session", {
      p_session_id: sessionId,
      p_password: password
    });
    if (error) throw error;
    if (!data?.ok) throw new Error(data?.message || "No se pudo crear el sorteo.");

    setupMessage.textContent = "Sorteo creado correctamente.";
    setupMessage.classList.remove("error");
    showOnly(entryPanel);
    nameInput.focus();
  } catch (error) {
    setupMessage.textContent = error.message || "No se pudo crear el sorteo.";
    setupMessage.classList.add("error");
  } finally {
    setupButton.disabled = false;
  }
});
