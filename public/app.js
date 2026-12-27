const API_BASE = (window.LINKAHANCHECK_CONFIG && window.LINKAHANCHECK_CONFIG.apiBaseUrl || window.location.origin)
  .replace(/\/$/, "");
const BUCKET = "linkahan-photos";
const SUPABASE_MODULE_URL = "https://esm.sh/@supabase/supabase-js@2";
const ANGLES = [
  { id: 1, title: "Ângulo 1", hint: "Visão geral" },
  { id: 2, title: "Ângulo 2", hint: "Lado oposto" },
  { id: 3, title: "Ângulo 3", hint: "Detalhes" }
];
const state = {
  supabase: null,
  user: null,
  rooms: [],
  selectedRoom: null,
  photos: [],
  analyses: [],
  phase: "reference"
};

const elements = {
  notice: document.querySelector("#notice"),
  loginView: document.querySelector("#login-view"),
  appView: document.querySelector("#app-view"),
  loginForm: document.querySelector("#login-form"),
  roomForm: document.querySelector("#room-form"),
  roomName: document.querySelector("#room-name"),
  roomsList: document.querySelector("#rooms-list"),
  roomCount: document.querySelector("#room-count"),
  emptyRooms: document.querySelector("#empty-rooms"),
  workspace: document.querySelector("#workspace"),
  signOut: document.querySelector("#sign-out")
};

function showNotice(message, isError = false) {
  elements.notice.textContent = message;
  elements.notice.classList.toggle("error", isError);
  elements.notice.hidden = !message;
}

function errorMessage(error, fallback) {
  return error && typeof error.message === "string" ? error.message : fallback;
}

function apiUrl(path) {
  return `${API_BASE}${path}`;
}

async function start() {
  try {
    const { createClient } = await import(SUPABASE_MODULE_URL);
    const configResponse = await fetch(apiUrl("/api/config"));
    const config = await configResponse.json();
    if (!configResponse.ok) {
      throw new Error(config.error || "Não foi possível carregar a configuração do aplicativo.");
    }
    state.supabase = createClient(config.supabaseUrl, config.supabaseAnonKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    });

    state.supabase.auth.onAuthStateChange((_event, session) => {
      window.setTimeout(() => applySession(session), 0);
    });
    const { data, error } = await state.supabase.auth.getSession();
    if (error) throw error;
    await applySession(data.session);
  } catch (error) {
    showNotice(errorMessage(error, "Falha ao iniciar o aplicativo."), true);
    elements.loginView.hidden = false;
    elements.appView.hidden = true;
  }
}

async function applySession(session) {
  state.user = session && session.user ? session.user : null;
  elements.loginView.hidden = Boolean(state.user);
  elements.appView.hidden = !state.user;
  showNotice("");
  if (state.user) {
    await loadRooms();
  } else {
    state.rooms = [];
    state.selectedRoom = null;
    state.photos = [];
    state.analyses = [];
  }
}

elements.loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = new FormData(elements.loginForm);
  const email = String(form.get("email") || "").trim();
  const password = String(form.get("password") || "");
  const action = event.submitter && event.submitter.value;
  const button = event.submitter;
  setBusy(button, true, action === "signup" ? "Criando conta..." : "Entrando...");
  try {
    const response = action === "signup"
      ? await state.supabase.auth.signUp({ email, password })
      : await state.supabase.auth.signInWithPassword({ email, password });
    if (response.error) throw response.error;
    if (action === "signup" && !response.data.session) {
      showNotice("Conta criada. Confirme o e-mail enviado antes de entrar.");
    } else {
      showNotice("Acesso autorizado.");
    }
  } catch (error) {
    showNotice(errorMessage(error, "Não foi possível entrar. Verifique os dados e tente novamente."), true);
  } finally {
    setBusy(button, false);
  }
});

elements.signOut.addEventListener("click", async () => {
  try {
    const { error } = await state.supabase.auth.signOut();
    if (error) showNotice(error.message, true);
  } catch (error) {
    showNotice(errorMessage(error, "Não foi possível encerrar a sessão."), true);
  }
});

elements.roomForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const name = elements.roomName.value.trim();
  if (!name) return;
  const button = elements.roomForm.querySelector("button");
  setBusy(button, true, "...");
  try {
    const { data, error } = await state.supabase
      .from("rooms")
      .insert({ name, user_id: state.user.id })
      .select("id, name, created_at")
      .single();
    if (error) throw error;
    elements.roomName.value = "";
    state.rooms.unshift(data);
    state.selectedRoom = data;
    state.phase = "reference";
    await loadRoomData();
    renderRooms();
    renderWorkspace();
    showNotice(`Cômodo "${data.name}" adicionado.`);
  } catch (error) {
    showNotice(errorMessage(error, "Não foi possível adicionar o cômodo."), true);
  } finally {
    setBusy(button, false);
  }
});

async function loadRooms() {
  const { data, error } = await state.supabase
    .from("rooms")
    .select("id, name, created_at")
    .order("created_at", { ascending: true });
  if (error) {
    showNotice(errorMessage(error, "Não foi possível carregar seus cômodos."), true);
    return;
  }
  state.rooms = data || [];
  if (!state.rooms.some((room) => room.id === (state.selectedRoom && state.selectedRoom.id))) {
    state.selectedRoom = state.rooms[0] || null;
  } else {
    state.selectedRoom = state.rooms.find((room) => room.id === state.selectedRoom.id);
  }
  if (state.selectedRoom) {
    try {
      await loadRoomData();
    } catch (loadError) {
      showNotice(errorMessage(loadError, "Não foi possível carregar as fotos e análises."), true);
    }
  } else {
    state.photos = [];
    state.analyses = [];
  }
  renderRooms();
  renderWorkspace();
}

async function loadRoomData() {
  const [photosResult, analysesResult] = await Promise.all([
    state.supabase.from("room_photos").select("id, phase, angle, storage_path, updated_at")
      .eq("room_id", state.selectedRoom.id),
    state.supabase.from("analyses").select("id, angle, status, missing_items, notes, confidence, review_status, reviewed_at, created_at")
      .eq("room_id", state.selectedRoom.id)
  ]);
  if (photosResult.error) throw photosResult.error;
  if (analysesResult.error) throw analysesResult.error;
  state.photos = photosResult.data || [];
  state.analyses = analysesResult.data || [];
}

function renderRooms() {
  elements.roomsList.replaceChildren();
  elements.roomCount.textContent = String(state.rooms.length);
  elements.emptyRooms.hidden = state.rooms.length > 0;
  for (const room of state.rooms) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `room-item${state.selectedRoom && state.selectedRoom.id === room.id ? " active" : ""}`;
    button.setAttribute("aria-current", state.selectedRoom && state.selectedRoom.id === room.id ? "true" : "false");
    const name = document.createElement("span");
    name.className = "room-item-name";
    name.textContent = room.name;
    const open = document.createElement("span");
    open.className = "room-item-state";
    open.textContent = "Abrir";
    button.append(name, open);
    button.addEventListener("click", async () => {
      state.selectedRoom = room;
      state.phase = "reference";
      try {
        await loadRoomData();
        renderRooms();
        renderWorkspace();
        showNotice("");
      } catch (error) {
        showNotice(errorMessage(error, "Não foi possível abrir esse cômodo."), true);
      }
    });
    elements.roomsList.append(button);
  }
}

function renderWorkspace() {
  if (!state.selectedRoom) {
    elements.workspace.innerHTML = `
      <div class="empty-workspace">
        <span class="empty-illustration" aria-hidden="true">⌂</span>
        <h2>Escolha um cômodo</h2>
        <p class="muted">Crie um inventário de referência ou registre as fotos após o checkout.</p>
      </div>`;
    return;
  }

  const room = document.createElement("div");
  const header = document.createElement("div");
  header.className = "workspace-head";
  const titleBlock = document.createElement("div");
  const eyebrow = document.createElement("p");
  eyebrow.className = "eyebrow";
  eyebrow.textContent = "CÔMODO SELECIONADO";
  const title = document.createElement("h2");
  title.textContent = state.selectedRoom.name;
  const subtitle = document.createElement("p");
  subtitle.className = "muted";
  subtitle.textContent = "Repita os três enquadramentos para comparar as mesmas áreas.";
  titleBlock.append(eyebrow, title, subtitle);
  header.append(titleBlock);

  const tabs = document.createElement("div");
  tabs.className = "phase-tabs";
  for (const phase of [
    { id: "reference", label: "Antes do check-in" },
    { id: "checkout", label: "Após o checkout" }
  ]) {
    const tab = document.createElement("button");
    tab.type = "button";
    tab.className = `phase-tab${state.phase === phase.id ? " active" : ""}`;
    tab.setAttribute("aria-pressed", String(state.phase === phase.id));
    tab.textContent = phase.label;
    tab.addEventListener("click", () => {
      state.phase = phase.id;
      renderWorkspace();
    });
    tabs.append(tab);
  }

  const angles = document.createElement("div");
  angles.className = "angles";
  for (const angle of ANGLES) {
    angles.append(createAngleCard(angle));
  }
  room.append(header, tabs, angles);
  elements.workspace.replaceChildren(room);
}

function createAngleCard(angle) {
  const photo = state.photos.find((item) => item.phase === state.phase && item.angle === angle.id);
  const reference = state.photos.find((item) => item.phase === "reference" && item.angle === angle.id);
  const checkout = state.photos.find((item) => item.phase === "checkout" && item.angle === angle.id);
  const analysis = state.analyses.find((item) => item.angle === angle.id);
  const card = document.createElement("article");
  card.className = "angle-card";
  const preview = document.createElement("div");
  preview.className = "angle-preview";
  if (photo) {
    const image = document.createElement("img");
    image.alt = `${angle.title} — ${state.phase === "reference" ? "antes do check-in" : "após o checkout"}`;
    image.src = "";
    preview.append(image);
    state.supabase.storage.from(BUCKET).createSignedUrl(photo.storage_path, 300)
      .then(({ data, error }) => {
        if (error) {
          if (image.isConnected) showNotice(error.message || "Não foi possível carregar a foto salva.", true);
        } else if (data && image.isConnected) {
          image.src = data.signedUrl;
        }
      })
      .catch((error) => {
        if (image.isConnected) showNotice(errorMessage(error, "Não foi possível carregar a foto salva."), true);
      });
  } else {
    const icon = document.createElement("span");
    icon.className = "camera-glyph";
    icon.setAttribute("aria-hidden", "true");
    icon.textContent = "◎";
    preview.append(icon);
  }

  const body = document.createElement("div");
  body.className = "angle-body";
  const titleRow = document.createElement("div");
  titleRow.className = "angle-title-row";
  const title = document.createElement("span");
  title.className = "angle-title";
  title.textContent = angle.title;
  const status = document.createElement("span");
  status.className = "angle-status";
  status.textContent = photo ? "Foto salva" : angle.hint;
  titleRow.append(title, status);

  const capture = document.createElement("button");
  capture.type = "button";
  capture.className = "button button-secondary";
  capture.textContent = state.phase === "reference" ? "Fotografar referência" : "Fotografar checkout";
  const input = document.createElement("input");
  input.className = "file-input";
  input.type = "file";
  input.accept = "image/*";
  input.setAttribute("capture", "environment");
  input.setAttribute("aria-label", `Selecionar foto para ${angle.title}`);
  capture.addEventListener("click", () => input.click());
  input.addEventListener("change", async () => {
    const file = input.files && input.files[0];
    if (!file) return;
    await savePhoto(file, angle.id, capture);
    input.value = "";
  });
  body.append(titleRow, capture, input);
  if (photo) {
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "button button-quiet";
    remove.textContent = "Excluir foto";
    remove.addEventListener("click", () => deletePhoto(photo, angle.id, remove));
    body.append(remove);
  }

  if (state.phase === "checkout" && reference && checkout) {
    const compare = document.createElement("button");
    compare.type = "button";
    compare.className = "button button-primary";
    compare.textContent = "Comparar fotos";
    compare.addEventListener("click", () => runComparison(angle.id, compare));
    body.append(compare);
  } else if (state.phase === "checkout" && !reference) {
    const hint = document.createElement("p");
    hint.className = "angle-status";
    hint.textContent = "Registre primeiro a referência deste ângulo.";
    body.append(hint);
  }

  card.append(preview, body);
  if (state.phase === "checkout" && analysis) {
    card.append(renderAnalysis(analysis));
  }
  return card;
}

async function savePhoto(file, angle, button) {
  if (!file.type.startsWith("image/")) {
    showNotice("Escolha um arquivo de imagem válido.", true);
    return;
  }
  const phase = state.phase;
  const roomId = state.selectedRoom.id;
  const userId = state.user.id;
  setBusy(button, true, "Salvando...");
  try {
    const compressed = await compressImage(file);
    const storagePath = `${userId}/${roomId}/${phase}/${angle}.jpg`;
    const { error: uploadError } = await state.supabase.storage.from(BUCKET).upload(storagePath, compressed, {
      contentType: "image/jpeg",
      upsert: true,
      cacheControl: "3600"
    });
    if (uploadError) throw uploadError;

    const { error: recordError } = await state.supabase.from("room_photos").upsert({
      user_id: userId,
      room_id: roomId,
      phase,
      angle,
      storage_path: storagePath,
      updated_at: new Date().toISOString()
    }, { onConflict: "room_id,phase,angle" });
    if (recordError) throw recordError;
    if (state.selectedRoom && state.selectedRoom.id === roomId) {
      await loadRoomData();
      renderWorkspace();
    }
    showNotice(phase === "reference" ? "Foto de referência salva." : "Foto de checkout salva.");
  } catch (error) {
    showNotice(errorMessage(error, "Não foi possível salvar a foto."), true);
  } finally {
    setBusy(button, false);
  }
}

async function deletePhoto(photo, angle, button) {
  if (!window.confirm("Excluir esta foto e a análise associada?")) return;
  const roomId = state.selectedRoom.id;
  setBusy(button, true, "Excluindo...");
  try {
    const { error: analysisError } = await state.supabase.from("analyses")
      .delete()
      .eq("room_id", roomId)
      .eq("angle", angle);
    if (analysisError) throw analysisError;

    const { error: storageError } = await state.supabase.storage.from(BUCKET).remove([photo.storage_path]);
    if (storageError) throw storageError;

    const { error: recordError } = await state.supabase.from("room_photos")
      .delete()
      .eq("id", photo.id);
    if (recordError) {
      throw new Error(`O arquivo foi apagado, mas o registro não foi atualizado: ${recordError.message}`);
    }

    if (state.selectedRoom && state.selectedRoom.id === roomId) {
      await loadRoomData();
      renderWorkspace();
    }
    showNotice("Foto e análise associada excluídas.");
  } catch (error) {
    showNotice(errorMessage(error, "Não foi possível excluir a foto. Tente novamente."), true);
  } finally {
    setBusy(button, false);
  }
}

async function compressImage(file) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d", { alpha: false });
  if (!context) throw new Error("Não foi possível processar a foto neste dispositivo.");
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.84));
  if (!blob) throw new Error("Não foi possível preparar a foto.");
  if (blob.size > 8 * 1024 * 1024) throw new Error("A foto continua muito grande após a compressão.");
  return blob;
}

async function runComparison(angle, button) {
  const roomId = state.selectedRoom.id;
  const userId = state.user.id;
  setBusy(button, true, "Analisando...");
  try {
    const reference = state.photos.find((item) => item.phase === "reference" && item.angle === angle);
    const checkout = state.photos.find((item) => item.phase === "checkout" && item.angle === angle);
    if (!reference || !checkout) throw new Error("São necessárias as duas fotos para comparar.");

    const [referenceResult, checkoutResult, sessionResult] = await Promise.all([
      state.supabase.storage.from(BUCKET).download(reference.storage_path),
      state.supabase.storage.from(BUCKET).download(checkout.storage_path),
      state.supabase.auth.getSession()
    ]);
    if (referenceResult.error) throw referenceResult.error;
    if (checkoutResult.error) throw checkoutResult.error;
    if (sessionResult.error) throw sessionResult.error;
    if (!sessionResult.data.session) throw new Error("Sua sessão expirou. Entre novamente.");

    const imageBase64 = await createComparisonImage(referenceResult.data, checkoutResult.data);
    const response = await fetch(apiUrl("/api/compare"), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${sessionResult.data.session.access_token}`
      },
      body: JSON.stringify({ imageBase64 })
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "A análise visual falhou.");

    const analysis = result.analysis;
    const { error } = await state.supabase.from("analyses").upsert({
      user_id: userId,
      room_id: roomId,
      angle,
      status: analysis.status,
      missing_items: analysis.missing_items,
      notes: analysis.notes,
      confidence: analysis.confidence,
      review_status: "pending",
      reviewed_at: null,
      created_at: new Date().toISOString()
    }, { onConflict: "room_id,angle" });
    if (error) throw error;
    if (state.selectedRoom && state.selectedRoom.id === roomId) {
      await loadRoomData();
      renderWorkspace();
    }
    showNotice("Análise concluída. Revise as fotos e registre sua decisão no resultado.");
  } catch (error) {
    showNotice(errorMessage(error, "Não foi possível comparar as fotos."), true);
  } finally {
    setBusy(button, false);
  }
}

async function createComparisonImage(referenceBlob, checkoutBlob) {
  const [reference, checkout] = await Promise.all([
    createImageBitmap(referenceBlob),
    createImageBitmap(checkoutBlob)
  ]);
  const panelWidth = 640;
  const labelHeight = 58;
  const imageHeight = 520;
  const canvas = document.createElement("canvas");
  canvas.width = panelWidth * 2;
  canvas.height = labelHeight + imageHeight;
  const context = canvas.getContext("2d", { alpha: false });
  if (!context) throw new Error("Não foi possível preparar as imagens para análise.");

  context.fillStyle = "#f4f3ed";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "#1d2823";
  context.font = "700 24px sans-serif";
  context.fillText("REFERÊNCIA — ANTES DO CHECK-IN", 22, 38);
  context.fillText("CHECKOUT — FOTO ATUAL", panelWidth + 22, 38);
  drawContain(context, reference, 0, labelHeight, panelWidth, imageHeight);
  drawContain(context, checkout, panelWidth, labelHeight, panelWidth, imageHeight);
  context.strokeStyle = "#d4d9d2";
  context.lineWidth = 3;
  context.beginPath();
  context.moveTo(panelWidth, 0);
  context.lineTo(panelWidth, canvas.height);
  context.stroke();
  reference.close();
  checkout.close();

  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.86));
  if (!blob) throw new Error("Não foi possível preparar as imagens.");
  const buffer = await blob.arrayBuffer();
  let binary = "";
  for (const byte of new Uint8Array(buffer)) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function drawContain(context, image, x, y, width, height) {
  const scale = Math.min(width / image.width, height / image.height);
  const drawWidth = image.width * scale;
  const drawHeight = image.height * scale;
  context.fillStyle = "#e8ebe6";
  context.fillRect(x, y, width, height);
  context.drawImage(image, x + (width - drawWidth) / 2, y + (height - drawHeight) / 2, drawWidth, drawHeight);
}

function renderAnalysis(analysis) {
  const result = document.createElement("div");
  result.className = `analysis-result${analysis.status === "no_obvious_difference" ? " no-change" : ""}`;
  const label = document.createElement("span");
  label.className = "analysis-label";
  label.textContent = `Análise indicativa · estimativa não calibrada: ${confidenceLabel(analysis.confidence)}`;
  const title = document.createElement("h3");
  title.textContent = statusLabel(analysis.status);
  result.append(label, title);
  if (Array.isArray(analysis.missing_items) && analysis.missing_items.length) {
    const list = document.createElement("ul");
    for (const item of analysis.missing_items) {
      const entry = document.createElement("li");
      entry.textContent = item;
      list.append(entry);
    }
    result.append(list);
  }
  if (analysis.notes) {
    const notes = document.createElement("p");
    notes.textContent = analysis.notes;
    result.append(notes);
  }
  if (analysis.review_status === "pending") {
    const actions = document.createElement("div");
    actions.className = "review-actions";
    if (analysis.status === "possible_missing") {
      actions.append(
        createReviewButton("Confirmar falta", "confirmed_missing", analysis),
        createReviewButton("Não confirmada", "not_confirmed", analysis, true)
      );
    } else {
      actions.append(createReviewButton("Marcar como revisado", "reviewed_no_difference", analysis));
    }
    result.append(actions);
  } else {
    const review = document.createElement("p");
    review.className = "reviewed-note";
    review.textContent = reviewLabel(analysis.review_status);
    result.append(review);
  }
  return result;
}

function createReviewButton(label, reviewStatus, analysis, quiet = false) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = `button ${quiet ? "button-quiet" : "button-secondary"}`;
  button.textContent = label;
  button.addEventListener("click", () => reviewAnalysis(analysis, reviewStatus, button));
  return button;
}

async function reviewAnalysis(analysis, reviewStatus, button) {
  setBusy(button, true, "Salvando...");
  try {
    const { error } = await state.supabase.from("analyses")
      .update({ review_status: reviewStatus, reviewed_at: new Date().toISOString() })
      .eq("id", analysis.id);
    if (error) throw error;
    await loadRoomData();
    renderWorkspace();
    showNotice("Sua revisão foi registrada.");
  } catch (error) {
    showNotice(errorMessage(error, "Não foi possível registrar a revisão."), true);
  } finally {
    setBusy(button, false);
  }
}

function reviewLabel(status) {
  if (status === "confirmed_missing") return "Falta confirmada por você.";
  if (status === "not_confirmed") return "Possível falta não confirmada.";
  return "Revisado por você.";
}

function statusLabel(status) {
  if (status === "possible_missing") return "Possível item ausente";
  if (status === "no_obvious_difference") return "Nenhuma diferença óbvia";
  return "Não foi possível comparar com segurança";
}

function confidenceLabel(confidence) {
  if (confidence === "high") return "alta";
  if (confidence === "medium") return "média";
  return "baixa";
}

function setBusy(button, busy, label) {
  if (!button) return;
  if (busy) {
    button.dataset.originalLabel = button.textContent;
    button.disabled = true;
    button.textContent = label;
  } else {
    button.disabled = false;
    if (button.dataset.originalLabel) {
      button.textContent = button.dataset.originalLabel;
      delete button.dataset.originalLabel;
    }
  }
}

start();
