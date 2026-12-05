const participantNames = [
  "LILIANA", "ELMER", "JUNIOR", "YENIFER", "ELISANDRO", "ADRIAN",
  "ANTHONY", "ANGELINE", "CINTHYA", "BIANCA", "ROCIO", "FABIANA",
  "ANIEL", "NICSA", "ANGEL", "JESUS", "YANINA", "DYLAN", "NICOLAS",
  "ANDERSON", "LYAM"
];
const participantAliases = Object.freeze({
  YOVANA: "CINTHYA",
  VIANCA: "BIANCA"
});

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

const supabaseConfig = window.SUPABASE_CONFIG || {};
const supabaseUrl = String(supabaseConfig.url || "").replace(/\/+$/, "");
const supabaseAnonKey = String(supabaseConfig.anonKey || "");
const sessionId = new URLSearchParams(location.search).get("session") || "navidad-2026-21";
let currentParticipant = null;
let currentPin = null;
let isSpinning = false;
let sessionExists = false;
let adminPasswordValue = "";
let adminAssignments = [];
let staticCompleted = [];
let adminRefreshTimer = null;
let adminRefreshInProgress = false;

async function supabaseRpc(functionName, parameters) {
  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error("Falta configurar la URL o la clave pública de Supabase.");
  }

  const response = await fetch(`${supabaseUrl}/rest/v1/rpc/${functionName}`, {
    method: "POST",
    headers: {
      apikey: supabaseAnonKey,
      Authorization: `Bearer ${supabaseAnonKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(parameters)
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(payload && payload.message
      ? payload.message
      : `Supabase respondió ${response.status} al llamar ${functionName}.`);
  }
  return payload;
}
const participantPins = Object.freeze({
  LILIANA: "58427",
  ELMER: "19368",
  JUNIOR: "74291",
  YENIFER: "35604",
  ELISANDRO: "82915",
  ADRIAN: "46732",
  ANTHONY: "61598",
  ANGELINE: "20874",
  CINTHYA: "93156",
  BIANCA: "37420",
  ROCIO: "85631",
  FABIANA: "49027",
  ANIEL: "16285",
  NICSA: "70349",
  ANGEL: "52816",
  JESUS: "29473",
  YANINA: "64802",
  DYLAN: "31759",
  NICOLAS: "97524",
  ANDERSON: "40286",
  LYAM: "72653"
});
const exactAssignments = Object.freeze({
  ELMER: "ANGELINE",
  JUNIOR: "CINTHYA",
  YENIFER: "JUNIOR",
  ELISANDRO: "YENIFER",
  ADRIAN: "BIANCA",
  ANTHONY: "NICSA",
  ANGELINE: "ROCIO",
  CINTHYA: "ANTHONY",
  BIANCA: "ANIEL",
  ROCIO: "ANDERSON",
  FABIANA: "JESUS",
  ANIEL: "ADRIAN",
  NICSA: "ANGEL",
  ANGEL: "LYAM",
  JESUS: "ELMER",
  YANINA: "NICOLAS",
  DYLAN: "LILIANA",
  NICOLAS: "FABIANA",
  LILIANA: "ELISANDRO",
  ANDERSON: "YANINA",
  LYAM: "DYLAN"
});
const usesExactAssignments = sessionId === "navidad-2026-21";
const wheelSound = new Audio("./assets/wheel-spin.wav");
const resultSound = new Audio("./assets/result-chime.wav");
const backgroundMusic = new Audio("./assets/holiday-music.wav");
const underwaterMusic = new Audio("./assets/holiday-music-underwater.wav");
backgroundMusic.loop = true;
underwaterMusic.loop = true;
backgroundMusic.volume = 0.24;
underwaterMusic.volume = 0;
let musicStarted = false;
const AudioContextConstructor = window.AudioContext || window.webkitAudioContext;
const soundContext = AudioContextConstructor ? new AudioContextConstructor() : null;
const soundBuffers = new Map();

if (soundContext) {
  for (const [name, path] of [
    ["wheel", "./assets/wheel-spin.wav"],
    ["result", "./assets/result-chime.wav"]
  ]) {
    fetch(path)
      .then(response => {
        if (!response.ok) throw new Error(`Could not load sound: ${path}`);
        return response.arrayBuffer();
      })
      .then(data => soundContext.decodeAudioData(data))
      .then(buffer => soundBuffers.set(name, buffer))
      .catch(error => console.error("Could not prepare mobile audio playback.", error));
  }
}

function unlockSound() {
  if (soundContext && soundContext.state !== "running") {
    soundContext.resume().catch(error => console.error("Could not enable audio playback.", error));
  }
}

function playSound(name, fallback) {
  const buffer = soundBuffers.get(name);
  if (soundContext && soundContext.state === "running" && buffer) {
    const source = soundContext.createBufferSource();
    source.buffer = buffer;
    source.connect(soundContext.destination);
    source.start();
    return;
  }

  fallback.currentTime = 0;
  fallback.play().catch(error => console.warn(`Could not play ${name} sound.`, error));
}

function startMusic() {
  if (musicStarted) return;
  musicStarted = true;
  backgroundMusic.play().catch(error => console.warn("Could not start background music.", error));
  underwaterMusic.load();
}

function playWheelSound() {
  playSound("wheel", wheelSound);
}

function playResultSound() {
  playSound("result", resultSound);
}

document.addEventListener("pointerdown", unlockSound, { once: true });
document.addEventListener("keydown", unlockSound, { once: true });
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

function readStoredArray(key) {
  const stored = localStorage.getItem(key);
  if (!stored) return [];

  try {
    const value = JSON.parse(stored);
    return Array.isArray(value) ? value : [];
  } catch (error) {
    console.warn(`Ignoring invalid saved data for ${key}.`, error);
    return [];
  }
}

function buildStaticAssignments() {
  const completedKey = `secretCompletedWithPin:${sessionId}`;

  const renamedParticipants = { YOVANA: "CINTHYA", VIANCA: "BIANCA" };
  const legacySessionKeys = sessionId === "navidad-2026-reingreso"
    ? ["secretCompletedWithPin:navidad"]
    : [];
  const storedParticipants = [
    ...readStoredArray(completedKey),
    ...legacySessionKeys.flatMap(readStoredArray)
  ];
  staticCompleted = [...new Set(
    storedParticipants
      .map(name => renamedParticipants[name] || name)
      .filter(name => participantNames.includes(name))
  )];
  if (staticCompleted.length !== storedParticipants.length ||
      staticCompleted.some((name, index) => name !== storedParticipants[index])) {
    localStorage.setItem(completedKey, JSON.stringify(staticCompleted));
  }

  buildWheelLabels();
}

async function syncLocalCompletions() {
  const migrationKey = `secretCloudMigration:${sessionId}`;
  if (!usesExactAssignments && localStorage.getItem(migrationKey) === "done") return;

  for (const participant of staticCompleted) {
    const result = await supabaseRpc("sync_completed_participant", {
      p_session_id: sessionId,
      p_name: participant,
      p_pin: participantPins[participant]
    });
    if (!result || !result.ok) {
      throw new Error(result && result.message
        ? result.message
        : `No se pudo sincronizar el estado de ${participant}.`);
    }
  }

  localStorage.setItem(migrationKey, "done");
}

function showOnly(panel) {
  [entryPanel, drawPanel, finishedPanel].forEach(item => item.classList.add("hidden"));
  panel.classList.remove("hidden");
}

function setEntryMessage(message, error = false) {
  entryMessage.textContent = message;
  entryMessage.classList.toggle("error", error);
}

async function initialize() {
  buildStaticAssignments();
  showOnly(entryPanel);
  try {
    let status = await supabaseRpc("get_session_status", { p_session_id: sessionId });
    sessionExists = sessionExists || Boolean(status && status.exists);
    if (!sessionExists) {
      setEntryMessage("El administrador debe configurar esta sesión desde MODO ADMINISTRADOR.");
      nameInput.focus();
      return;
    }
    if (status.is_locked) {
      localStorage.setItem(`secretCloudMigration:${sessionId}`, "done");
      showOnly(finishedPanel);
      return;
    }

    await syncLocalCompletions();
    status = await supabaseRpc("get_session_status", { p_session_id: sessionId });
    showOnly(status.is_locked ? finishedPanel : entryPanel);
    if (!status.is_locked) nameInput.focus();
  } catch (error) {
    setEntryMessage(`No se pudo consultar la base compartida: ${error.message}`, true);
  }
}

continueButton.addEventListener("click", async () => {
  const name = nameInput.value.trim();
  const enteredPin = pinInput.value.trim();
  const participant = participantNames.find(
    item => item.localeCompare(name, "es", { sensitivity: "base" }) === 0
  ) || (() => {
    const alias = Object.keys(participantAliases).find(
      item => item.localeCompare(name, "es", { sensitivity: "base" }) === 0
    );
    return alias ? participantAliases[alias] : undefined;
  })();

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

  if (usesExactAssignments) {
    if (participantPins[participant] !== enteredPin) {
      setEntryMessage("El PIN personal no corresponde a este participante.", true);
      pinInput.value = "";
      pinInput.focus();
      return;
    }
  } else {
    try {
      const validation = await supabaseRpc("check_participant", {
        p_session_id: sessionId,
        p_name: participant,
        p_pin: enteredPin
      });
      if (!validation || !validation.allowed) {
        setEntryMessage(validation && validation.message
          ? validation.message
          : "No se pudo validar al participante.", true);
        pinInput.value = "";
        pinInput.focus();
        return;
      }
    } catch (error) {
      setEntryMessage(`No se pudo validar con la base compartida: ${error.message}`, true);
      return;
    }
  }

  currentParticipant = participant;
  currentPin = enteredPin;
  welcomeText.textContent = `¡Hola, ${participant}!`;
  resetWheelForNextParticipant();
  entryPanel.classList.add("hidden");
  drawPanel.classList.remove("hidden");
  pinInput.value = "";
  requestAnimationFrame(buildWheelLabels);
});

nameInput.addEventListener("keydown", event => {
  if (event.key === "Enter") continueButton.click();
});
pinInput.addEventListener("keydown", event => {
  if (event.key === "Enter") continueButton.click();
});

spinButton.addEventListener("click", async () => {
  if (isSpinning || !currentParticipant || !currentPin) return;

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
    let assignedTo;
    let isLocked = false;
    if (usesExactAssignments) {
      assignedTo = exactAssignments[currentParticipant];
      staticCompleted = [...new Set([...staticCompleted, currentParticipant])];
      const synced = await supabaseRpc("sync_completed_participant", {
        p_session_id: sessionId,
        p_name: currentParticipant,
        p_pin: currentPin
      });
      if (!synced || !synced.ok) {
        throw new Error(synced && synced.message
          ? synced.message
          : "No se pudo registrar el giro compartido.");
      }
      isLocked = Boolean(synced.is_locked);
    } else {
      const entered = await supabaseRpc("enter_participant", {
        p_session_id: sessionId,
        p_name: currentParticipant,
        p_pin: currentPin
      });
      if (!entered || !entered.ok) {
        throw new Error(entered && entered.message
          ? entered.message
          : "No se pudo registrar el giro.");
      }
      assignedTo = entered.assigned;
      isLocked = entered.is_locked;
      staticCompleted = [...new Set([...staticCompleted, currentParticipant])];
    }
    if (!participantNames.includes(assignedTo)) {
      throw new Error("La base compartida devolvió una asignación no válida.");
    }

    localStorage.setItem(
      `secretCompletedWithPin:${sessionId}`,
      JSON.stringify(staticCompleted)
    );

    const targetIndex = participantNames.indexOf(assignedTo);
    const segment = 360 / participantNames.length;
    const finalRotation = rotations + (360 - ((targetIndex + 0.5) * segment));
    wheelRotator.style.transform = `rotate(${finalRotation}deg)`;
    await new Promise(resolve => setTimeout(resolve, 600));

    await reveal(assignedTo);

    if (isLocked) {
      showOnly(finishedPanel);
    } else {
      drawPanel.classList.add("hidden");
      entryPanel.classList.remove("hidden");
      nameInput.value = "";
      setEntryMessage("Participación registrada. El siguiente participante puede ingresar.", false);
      nameInput.focus();
    }
  } catch (error) {
    spinHint.textContent = `No se pudo guardar el resultado: ${error.message}`;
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
  adminModal.classList.remove("hidden");
  adminLogin.classList.remove("hidden");
  adminStatus.classList.add("hidden");
  adminPassword.value = "";
  adminModal.querySelector("#adminLogin h2").textContent =
    sessionExists
      ? "Panel de administrador"
      : "Configurar sesión y contraseña";
});

document.getElementById("closeAdmin").addEventListener("click", () => {
  adminModal.classList.add("hidden");
  if (adminRefreshTimer !== null) {
    window.clearInterval(adminRefreshTimer);
    adminRefreshTimer = null;
  }
});

window.addEventListener("keydown", event => {
  if (event.ctrlKey && event.shiftKey && event.key.toLowerCase() === "a") {
    event.preventDefault();
    document.getElementById("adminButton").click();
  }
});

document.getElementById("unlockButton").addEventListener("click", async () => {
  const password = adminPassword.value;
  try {
    if (!sessionExists) {
      if (password.length < 8) {
        alert("Crea una contraseña de administrador de al menos 8 caracteres.");
        return;
      }

      const setup = await supabaseRpc("setup_session", {
        p_session_id: sessionId,
        p_password: password
      });
      if (!setup || !setup.ok) {
        throw new Error(setup && setup.message
          ? setup.message
          : "No se pudo configurar la sesión.");
      }
      sessionExists = true;
    }

    adminPasswordValue = password;
    await syncLocalCompletions();
    const status = await refreshAdminAssignments();
    if (!status.ok) {
      adminPasswordValue = "";
      throw new Error("Contraseña de administrador incorrecta.");
    }

    adminLogin.classList.add("hidden");
    adminStatus.classList.remove("hidden");
    startAdminRefresh();
  } catch (error) {
    alert(`No se pudo abrir el panel de administración: ${error.message}`);
  }
});

async function refreshAdminAssignments() {
  const status = await supabaseRpc("get_admin_status", {
    p_session_id: sessionId,
    p_password: adminPasswordValue
  });
  if (status && status.ok) renderAdminAssignments(status);
  return status;
}

function startAdminRefresh() {
  if (adminRefreshTimer !== null) window.clearInterval(adminRefreshTimer);
  adminRefreshTimer = window.setInterval(async () => {
    if (adminModal.classList.contains("hidden") ||
        adminStatus.classList.contains("hidden") ||
        adminRefreshInProgress) return;

    adminRefreshInProgress = true;
    try {
      const status = await refreshAdminAssignments();
      if (!status || !status.ok) {
        throw new Error("No se pudo validar la sesión de administrador.");
      }
    } catch (error) {
      completedCount.textContent = `Error al actualizar: ${error.message}`;
      console.error("Could not refresh shared administrator status.", error);
    } finally {
      adminRefreshInProgress = false;
    }
  }, 10000);
}

function renderAdminAssignments(status) {
  const exactAssignments = Object.freeze([
    ["ELMER", "ANGELINE"], ["JUNIOR", "CINTHYA"], ["YENIFER", "JUNIOR"],
    ["ELISANDRO", "YENIFER"], ["ADRIAN", "BIANCA"], ["ANTHONY", "NICSA"],
    ["ANGELINE", "ROCIO"], ["CINTHYA", "ANTHONY"], ["BIANCA", "ANIEL"],
    ["ROCIO", "ANDERSON"], ["FABIANA", "JESUS"], ["ANIEL", "ADRIAN"],
    ["NICSA", "ANGEL"], ["ANGEL", "LYAM"], ["JESUS", "ELMER"],
    ["YANINA", "NICOLAS"], ["DYLAN", "LILIANA"], ["NICOLAS", "FABIANA"],
    ["LILIANA", "ELISANDRO"], ["ANDERSON", "YANINA"], ["LYAM", "DYLAN"]
  ]);
  const completedNames = new Set(status.assignments
    .filter(item => item.completed)
    .map(item => item.participant));

  adminAssignments = exactAssignments.map(([participant, assignedTo]) => ({
    participant,
    assigned_to: assignedTo,
    pin: participantPins[participant],
    completed: completedNames.has(participant)
  }));
  completedCount.textContent =
    `${status.completed_count} / ${participantNames.length} completados en la base compartida`;
  assignmentList.innerHTML = adminAssignments.map((item, index) => `
    <div class="assignment-row">
      <strong>${index + 1}. ${item.participant}</strong>
      <span class="pin-code">${item.pin}</span>
      <span>${item.assigned_to}</span>
      <span class="${item.completed ? "status-completed" : "status-pending"}">
        ${item.completed ? "Completado" : "Pendiente"}
      </span>
      <button class="participant-reset secondary" type="button"
        data-participant="${item.participant}" ${item.completed ? "" : "disabled"}>
        Permitir reingreso
      </button>
    </div>
  `).join("");

  assignmentList.querySelectorAll(".participant-reset").forEach(button => {
    button.addEventListener("click", async () => {
      const participant = button.dataset.participant;
      if (!participant || !adminAssignments.some(
        item => item.participant === participant && item.completed
      )) return;
      if (!window.confirm(`¿Permitir que ${participant} vuelva a ingresar y vea la misma asignación?`)) return;

      try {
        const result = await supabaseRpc("reset_participant", {
          p_session_id: sessionId,
          p_password: adminPasswordValue,
          p_name: participant
        });
        if (!result || !result.ok) {
          throw new Error(result && result.message
            ? result.message
            : `No se pudo habilitar de nuevo a ${participant}.`);
        }
        staticCompleted = staticCompleted.filter(name => name !== participant);
        localStorage.setItem(
          `secretCompletedWithPin:${sessionId}`,
          JSON.stringify(staticCompleted)
        );
        await refreshAdminAssignments();
        showOnly(entryPanel);
        nameInput.value = "";
        pinInput.value = "";
        setEntryMessage(`${participant} puede volver a ingresar con el mismo PIN.`, false);
      } catch (error) {
        alert(error.message);
      }
    });
  });
}

document.getElementById("resetButton").addEventListener("click", async () => {
  if (!await confirmAdminAction("¿Reiniciar los giros de todos los participantes en la base compartida?")) return;
  await runAdminAction("reset_session");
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

document.getElementById("changePasswordButton").addEventListener("click", async () => {
  const password = window.prompt("Nueva contraseña de administrador:");
  if (!password) return;
  if (password.length < 8) {
    alert("La contraseña debe tener al menos 8 caracteres.");
    return;
  }
  if (window.prompt("Confirma la nueva contraseña:") !== password) {
    alert("Las contraseñas no coinciden.");
    return;
  }

  try {
    const result = await supabaseRpc("change_admin_password", {
      p_session_id: sessionId,
      p_old_password: adminPasswordValue,
      p_new_password: password
    });
    if (!result || !result.ok) {
      throw new Error(result && result.message
        ? result.message
        : "No se pudo cambiar la contraseña.");
    }
    adminPasswordValue = password;
    adminPassword.value = password;
    alert("Contraseña cambiada.");
  } catch (error) {
    alert(error.message);
  }
});

async function confirmAdminAction(message) {
  return window.confirm(message);
}

async function runAdminAction(functionName) {
  try {
    let result;
    if (functionName === "reset_session") {
      result = await supabaseRpc(functionName, {
        p_session_id: sessionId,
        p_password: adminPasswordValue
      });
    } else {
      throw new Error(`Unknown administrator action: ${functionName}`);
    }
    if (!result || !result.ok) {
      throw new Error(result && result.message
        ? result.message
        : "No se pudo reiniciar la sesión.");
    }

    if (functionName === "reset_session") {
      staticCompleted = [];
      localStorage.setItem(
        `secretCompletedWithPin:${sessionId}`,
        JSON.stringify(staticCompleted)
      );
      showOnly(entryPanel);
      nameInput.value = "";
      pinInput.value = "";
      setEntryMessage("Se reiniciaron los giros en la base compartida.", false);
    }

    await refreshAdminAssignments();
  } catch (error) {
    alert(`No se pudo completar la acción: ${error.message}`);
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
