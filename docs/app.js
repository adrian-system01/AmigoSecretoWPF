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
const continueButton = document.getElementById("continueButton");
const entryMessage = document.getElementById("entryMessage");
const welcomeText = document.getElementById("welcomeText");
const spinButton = document.getElementById("spinButton");
const spinHint = document.getElementById("spinHint");
const wheel = document.getElementById("wheel");
const revealOverlay = document.getElementById("revealOverlay");
const resultName = document.getElementById("resultName");
const countdownText = document.getElementById("countdownText");

const adminModal = document.getElementById("adminModal");
const adminLogin = document.getElementById("adminLogin");
const adminStatus = document.getElementById("adminStatus");
const adminPassword = document.getElementById("adminPassword");
const assignmentList = document.getElementById("assignmentList");
const completedCount = document.getElementById("completedCount");

const sessionId = new URLSearchParams(location.search).get("session") || "navidad";
let supabase = null;
let currentParticipant = null;
let isSpinning = false;
let staticAssignments = [];
let staticCompleted = [];
const wheelLabels = [];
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
  underwaterMusic.play().catch(() => {});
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

function mulberry32(seed) {
  return function () {
    let value = seed += 0x6D2B79F5;
    value = Math.imul(value ^ value >>> 15, value | 1);
    value ^= value + Math.imul(value ^ value >>> 7, value | 61);
    return ((value ^ value >>> 14) >>> 0) / 4294967296;
  };
}

function buildStaticAssignments() {
  const stored = localStorage.getItem(`secretAssignments:${sessionId}`);
  if (stored) {
    try {
      staticAssignments = JSON.parse(stored);
    } catch {}
  }

  if (!Array.isArray(staticAssignments) || staticAssignments.length !== participantNames.length) {
    const seed = Number(localStorage.getItem(`secretSeed:${sessionId}`)) || Date.now();
    buildStaticAssignmentsForSeed(seed);
  }

  try {
    staticCompleted = JSON.parse(localStorage.getItem(`secretCompleted:${sessionId}`) || "[]");
  } catch {
    staticCompleted = [];
  }
  buildWheelLabels();
}

function buildStaticAssignmentsForSeed(seed) {
  const random = mulberry32(seed);
  const recipients = [...participantNames];

  do {
    for (let i = recipients.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [recipients[i], recipients[j]] = [recipients[j], recipients[i]];
    }
  } while (participantNames.some((name, index) => recipients[index] === name));

  staticAssignments = participantNames.map((participant, index) => ({
    participant,
    assigned_to: recipients[index]
  }));
  localStorage.setItem(`secretAssignments:${sessionId}`, JSON.stringify(staticAssignments));
  localStorage.setItem(`secretSeed:${sessionId}`, String(seed));
  buildWheelLabels();
}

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

function staticSessionLocked() {
  return staticCompleted.length >= participantNames.length;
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
  buildStaticAssignments();
  showOnly(staticSessionLocked() ? finishedPanel : entryPanel);
  if (!staticSessionLocked()) {
    nameInput.focus();
  }
  if (configured()) {
    supabase = window.supabase?.createClient(config.url, config.anonKey) || null;
  }

  if (!supabase) return;

  try {
    const { data, error } = await supabase.rpc("get_session_status", {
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
    console.error(error);
  }
}

continueButton.addEventListener("click", async () => {
  const name = nameInput.value.trim();
  const participant = participantNames.find(
    item => item.localeCompare(name, "es", { sensitivity: "base" }) === 0
  );

  if (!participant) {
    setEntryMessage("Ese nombre no aparece en la lista.", true);
    nameInput.select();
    return;
  }

  if (!supabase) {
    if (staticCompleted.includes(participant)) {
      setEntryMessage("Este participante ya descubrió su amigo secreto.", true);
      nameInput.value = "";
      return;
    }
    currentParticipant = participant;
    welcomeText.textContent = `¡Hola, ${participant}!`;
    entryPanel.classList.add("hidden");
    drawPanel.classList.remove("hidden");
    return;
  }

  continueButton.disabled = true;
  try {
    const { data, error } = await supabase.rpc("check_participant", {
      p_session_id: sessionId,
      p_name: participant
    });
    if (error) throw error;
    if (!data.allowed) {
      setEntryMessage(data.message, true);
      nameInput.value = "";
      return;
    }

    currentParticipant = participant;
    welcomeText.textContent = `¡Hola, ${participant}!`;
    entryPanel.classList.add("hidden");
    drawPanel.classList.remove("hidden");
  } catch (error) {
    setEntryMessage("No se pudo validar tu nombre. Intenta nuevamente.", true);
    console.error(error);
  } finally {
    continueButton.disabled = false;
  }
});

nameInput.addEventListener("keydown", event => {
  if (event.key === "Enter") continueButton.click();
});

spinButton.addEventListener("click", async () => {
  if (isSpinning || !currentParticipant) return;

  isSpinning = true;
  spinButton.disabled = true;
  spinHint.textContent = "La suerte está en movimiento...";
  playWheelSound();
  startMusic();
  backgroundMusic.volume = 0;
  underwaterMusic.volume = 0.09;

  const rotations = 5 * 360;
  wheel.style.transform = `rotate(${rotations}deg)`;

  await new Promise(resolve => setTimeout(resolve, 4900));

  try {
    if (!supabase) {
      const assignment = staticAssignments.find(item => item.participant === currentParticipant);
      if (!assignment) throw new Error("Participante no válido.");

      staticCompleted = [...new Set([...staticCompleted, currentParticipant])];
      localStorage.setItem(`secretCompleted:${sessionId}`, JSON.stringify(staticCompleted));

      const targetIndex = participantNames.indexOf(assignment.assigned_to);
      const segment = 360 / participantNames.length;
      const finalRotation = rotations + (360 - ((targetIndex + 0.5) * segment));
      wheel.style.transform = `rotate(${finalRotation}deg)`;
      await new Promise(resolve => setTimeout(resolve, 600));
      await reveal(assignment.assigned_to);
      backgroundMusic.volume = 0.24;
      underwaterMusic.volume = 0;

      if (staticSessionLocked()) {
        showOnly(finishedPanel);
      } else {
        drawPanel.classList.add("hidden");
        entryPanel.classList.remove("hidden");
        nameInput.value = "";
        setEntryMessage("Participación registrada. El siguiente participante puede ingresar.", false);
        nameInput.focus();
      }
      return;
    }

    const { data, error } = await supabase.rpc("enter_participant", {
      p_session_id: sessionId,
      p_name: currentParticipant
    });
    if (error) throw error;
    if (!data || !data.ok) throw new Error(data?.message || "No se pudo completar el sorteo.");

    const finalRotation = rotations + (360 - participantNames.indexOf(data.assigned) * (360 / participantNames.length));
    wheel.style.transform = `rotate(${finalRotation}deg)`;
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
    wheel.style.transform = "rotate(0deg)";
    currentParticipant = null;
  }
});

async function reveal(name) {
  resultName.textContent = name;
  revealOverlay.classList.remove("hidden");
  playResultSound();

  for (let seconds = 20; seconds >= 1; seconds--) {
    countdownText.textContent = String(seconds).padStart(2, "0");
    await new Promise(resolve => setTimeout(resolve, 1000));
  }

  revealOverlay.classList.add("hidden");
}

document.getElementById("adminButton").addEventListener("click", () => {
  adminModal.classList.remove("hidden");
  adminLogin.classList.remove("hidden");
  adminStatus.classList.add("hidden");
  adminPassword.value = "";
  if (!supabase && !localStorage.getItem("secretAdminPassword")) {
    adminModal.querySelector("#adminLogin h2").textContent =
      "Crear contraseña de administrador";
  } else {
    adminModal.querySelector("#adminLogin h2").textContent =
      "Panel de administrador";
  }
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
  if (!supabase) {
    const savedPassword = localStorage.getItem("secretAdminPassword");
    if (!savedPassword) {
      if (password.length < 8) {
        alert("Crea una contraseña de administrador de al menos 8 caracteres.");
        return;
      }
      localStorage.setItem("secretAdminPassword", password);
    } else if (password !== savedPassword) {
      alert("Contraseña incorrecta.");
      return;
    }

    completedCount.textContent = `${staticCompleted.length} / ${participantNames.length} completados`;
    assignmentList.innerHTML = staticAssignments.map((item, index) => `
      <div class="assignment-row">
        <strong>${index + 1}. ${item.participant}</strong>
        <span>${item.assigned_to}</span>
        <span>${staticCompleted.includes(item.participant) ? "Completado" : "Pendiente"}</span>
      </div>
    `).join("");
    adminLogin.classList.add("hidden");
    adminStatus.classList.remove("hidden");
    return;
  }

  try {
    const { data, error } = await supabase.rpc("get_admin_status", {
      p_session_id: sessionId,
      p_password: password
    });
    if (error) throw error;
    if (!data || !data.ok) {
      alert("Contraseña incorrecta.");
      return;
    }

    completedCount.textContent = `${data.completed_count} / ${participantNames.length} completados`;
    assignmentList.innerHTML = data.assignments.map((item, index) => `
      <div class="assignment-row">
        <strong>${index + 1}. ${item.participant}</strong>
        <span>${item.assigned_to}</span>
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

async function confirmAdminAction(message) {
  return window.confirm(message);
}

async function runAdminAction(functionName) {
  if (!supabase) {
    staticCompleted = [];
    localStorage.removeItem(`secretCompleted:${sessionId}`);
    if (functionName === "new_draw_session") {
      localStorage.removeItem(`secretAssignments:${sessionId}`);
      localStorage.removeItem(`secretSeed:${sessionId}`);
      buildStaticAssignments();
    }
    adminModal.classList.add("hidden");
    showOnly(entryPanel);
    nameInput.value = "";
    setEntryMessage("El sorteo fue reiniciado.", false);
    return;
  }

  try {
    const { data, error } = await supabase.rpc(functionName, {
      p_session_id: sessionId,
      p_password: adminPassword.value
    });
    if (error) throw error;
    if (!data || !data.ok) throw new Error("Acción denegada.");
    adminModal.classList.add("hidden");
    showOnly(entryPanel);
    nameInput.value = "";
    setEntryMessage("El sorteo fue reiniciado.", false);
  } catch (error) {
    alert("No se pudo completar la acción.");
    console.error(error);
  }
}

initialize();

const setupPassword = document.getElementById("setupPassword");
const setupButton = document.getElementById("setupButton");
const setupMessage = document.getElementById("setupMessage");

setupButton?.addEventListener("click", async () => {
  if (!supabase) {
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
    const { data, error } = await supabase.rpc("setup_session", {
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
