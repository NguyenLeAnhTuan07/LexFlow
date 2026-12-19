/**
 * pet.js — Interactive Pixel Cat Companion ("Mochi")
 * Floating draggable cat actor (can be picked up & placed anywhere on screen),
 * exact bottom-floor grounding (zero clipped feet), unified 2x pixel furniture,
 * Roam / Stay commands, Hunger / Happiness / Energy / Level, and 4-tab Shop Hub.
 */
(function (global) {
  "use strict";

  const CAT_SCALE = 2; // 36x32 @ 2x = 72x64 crisp pixel cat
  const CAT_W_PX = 36 * CAT_SCALE;
  const CAT_H_PX = 32 * CAT_SCALE;
  const CAT_GROUND_ROW = 29; // bottom row of paw outlines in 36x32 sprite
  const BED_SCALE = 2;       // unified 2x pixel scale for ALL houses, beds, toys, & decor
  const FLOOR_BOTTOM_PAD = 10; // keep paws cleanly above viewport bottom edge
  const PET_COOLDOWN_MS = 1800;
  const MAX_PLACED_ITEMS = 18;

  // Floating cat canvas padding around 72x64 actor so particles/bubbles follow Mochi anywhere
  const ACTOR_CANVAS_W = 112;
  const ACTOR_CANVAS_H = 104;
  const ACTOR_PAD_X = 20;
  const ACTOR_PAD_Y = 32;

  let _initialized = false;
  let _rafId = null;
  let _lastFrameTs = 0;
  let _tickTimer = null;
  let _audioCtx = null;

  // DOM refs
  let _propsLayerEl = null;
  let _actorEl = null;
  let _catCanvas = null;
  let _catCtx = null;
  let _tooltipEl = null;
  let _laserEl = null;
  let _ctxMenuEl = null;

  // Draggable prop DOM actors: propId -> { el, canvas, ctx, tooltip, lastKey, lastX, lastY, lastW, lastH, lastOnFloor, lastZ }
  const _propActors = new Map();
  let _draggingPropId = null;
  let _propsDirty = true;
  let _cachedStaticProps = [];
  let _lastDecorFrame = -1;
  let _lastSleepBedId = undefined;

  // Interactive toy DOM actors: toyId -> { el, canvas, ctx, tooltip, lastKey, lastTransform, lastW, lastH }
  const _toyActors = new Map();

  // Pointer & modifier tracking (for Shift-aimable laser pointer)
  const _pointer = { x: 640, y: 360, shift: false };

  // Viewport geometry
  let _vw = 1280;
  let _vh = 720;
  let _dpr = 1;

  // Runtime cat actor state
  const _cat = {
    x: 240,
    y: 640,
    vy: 0,
    facing: 1, // 1 right, -1 left
    state: "idle", // idle | walk | run | sleep | eat | groom | happy | pounce | hungry | grab
    stateTimer: 3.0,
    animTime: 0,
    targetX: null,
    targetY: null,
    activeToyTarget: null,
    lastPetAt: 0,
    sleepMultiplier: 1.0,
    sleepingInBedId: null,
    eatFoodId: null,
    happyJumpPhase: 0,
    mouseHover: false,
    pendingAction: null,
    // Drag-and-drop & render cache state
    pointerDown: false,
    isDragging: false,
    dragStartPX: 0,
    dragStartPY: 0,
    dragStartCX: 0,
    dragStartCY: 0,
    justDraggedAt: 0,
    lastRenderedTransform: ""
  };

  // Interactive objects (full-screen 2D physics & hold-to-tease wand)
  let _foodBowl = null;    // { foodId, timer }
  let _activeBalls = [];   // [{ toyId, x, y, vx, vy, angle, w, h, dragging }, ...] for yarn_ball / catnip_fish
  let _mouse = null;       // { toyId: 'toy_mouse', x, y, vx, vy, dir, timer, w, h, dragging }
  let _wand = null;        // { toyId: 'feather_wand', x, y, w, h, held, tilt, wiggleTimer, lastCatchAt }
  let _laser = null;       // { x, y, targetX, targetY, pauseTimer, timer, lastPounceAt }
  let _particles = [];     // local coords relative to cat actor center-top!

  // Modal state
  let _modalOpen = false;
  let _modalTab = "care";

  function getUI() {
    return global.LexUI || {
      openModal: () => {},
      closeModal: () => {},
      showToast: () => {},
      ico: () => "",
      escapeHtml: (s) => String(s == null ? "" : s),
      getSettings: () => ({ soundFx: true })
    };
  }

  function getSprites() {
    return global.LexPetSprites;
  }

  function getPet() {
    const state = global.LexStorage.getState();
    if (!state.pet || typeof state.pet !== "object") {
      state.pet = global.LexStorage.defaultPetState();
    }
    return state.pet;
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function getGroundRow() {
    const sp = getSprites();
    return sp && sp.CAT_GROUND_ROW ? sp.CAT_GROUND_ROW : CAT_GROUND_ROW;
  }

  // Exact top Y coordinate where Mochi's paws (row 29) stand squarely on the bottom floor
  function getFloorCatTop() {
    return _vh - FLOOR_BOTTOM_PAD - getGroundRow() * CAT_SCALE;
  }

  function getLevelInfo(xp) {
    const safeXp = Math.max(0, Math.floor(Number(xp) || 0));
    const level = Math.floor(Math.sqrt(safeXp / 25)) + 1;
    const prevReq = (level - 1) * (level - 1) * 25;
    const nextReq = level * level * 25;
    const curXp = safeXp - prevReq;
    const span = Math.max(1, nextReq - prevReq);
    return {
      level,
      curXp,
      nextXp: span,
      pct: clamp(Math.round((curXp / span) * 100), 0, 100)
    };
  }

  function getMoodLabel(pet) {
    if (_cat.isDragging) return "Đang được bế lên!";
    if (_cat.state === "eat") return "Đang ăn ngon lành";
    if (_cat.state === "sleep") {
      if (_cat.sleepingInBedId) {
        const spot = getSprites().getToy(_cat.sleepingInBedId);
        if (spot) {
          return spot.kind === "house"
            ? `Đang ngủ ấm áp trong ${spot.name}`
            : `Đang ngủ say trên ${spot.name}`;
        }
      }
      return "Đang ngủ ngon lành";
    }
    if (_laser) return "Đang rượt tia laser";
    if (_cat.state === "happy") return "Đang cực kỳ vui vẻ";
    if (_cat.state === "pounce") return "Đang vồ đồ chơi";
    if (_cat.state === "groom") return "Đang ngồi liếm lông";
    if (pet.hunger < 25) return "Đang đói bụng, thèm cá";
    if (pet.hunger < 45) return "Hơi đói rồi, cho ăn nhẹ nhé";
    if (pet.energy < 25) return "Hơi buồn ngủ, cần nghỉ ngơi";
    if (pet.happiness < 35) return "Đang buồn, chơi hoặc vuốt ve nhé";
    if (pet.mode === "stay") return "Đang ngồi ngoan chờ bạn";
    if (_cat.state === "walk" || _cat.state === "run") return "Đang tung tăng dạo chơi";
    return "Đang thư giãn bên bạn";
  }

  function getRoamBounds() {
    return {
      minX: 16,
      maxX: Math.max(40, _vw - CAT_W_PX - 16),
      minY: 64,
      maxY: Math.max(80, getFloorCatTop())
    };
  }

  function getCatCoordsForProp(prop) {
    return {
      x: clamp(prop.x + (prop.width - CAT_W_PX) * 0.5, 8, Math.max(8, _vw - CAT_W_PX - 8)),
      y: clamp(prop.y + prop.height - 2 - getGroundRow() * CAT_SCALE, 8, Math.max(8, _vh - CAT_H_PX - 6))
    };
  }

  function getFloorBottomY() {
    return _vh - FLOOR_BOTTOM_PAD + 2;
  }

  function getPlacedStaticProps() {
    const pet = getPet();
    const sp = getSprites();
    const placed = Array.isArray(pet.placedToys) ? pet.placedToys : [];
    const customMap = pet.propPositions && typeof pet.propPositions === "object" ? pet.propPositions : {};
    const items = placed
      .map((id) => sp.getToy(id))
      .filter((t) => t && pet.ownedToys.includes(t.id) && ["house", "bed", "scratch", "decor"].includes(t.kind));

    if (!items.length) return [];

    const floorBottomY = getFloorBottomY();
    const sized = items.map((toy) => ({
      toy,
      w: toy.grid[0].length * BED_SCALE,
      h: toy.grid.length * BED_SCALE
    }));
    const totalW = sized.reduce((sum, it) => sum + it.w, 0);
    const usableW = Math.max(200, _vw - 32);
    const result = [];

    const pushProp = (toy, w, h, defaultX) => {
      const custom = customMap[toy.id];
      let x = defaultX;
      let y = floorBottomY - h;
      let onFloor = true;
      if (custom && typeof custom === "object" && Number.isFinite(Number(custom.x))) {
        x = clamp(Math.round(Number(custom.x)), 8, Math.max(8, _vw - w - 8));
        if (custom.y !== null && custom.y !== undefined && Number.isFinite(Number(custom.y))) {
          y = clamp(Math.round(Number(custom.y)), 8, Math.max(8, _vh - h - 8));
          onFloor = Math.abs((y + h) - floorBottomY) <= 4;
        }
      }
      result.push({ id: toy.id, kind: toy.kind, toy, x, y, width: w, height: h, onFloor });
    };

    if (totalW + Math.max(0, sized.length - 1) * 10 <= usableW - 140) {
      // Scenic split into right & left wings, leaving an open center playground
      const gap = 10;
      let rightCursor = _vw - 18;
      let leftCursor = 18;
      sized.forEach(({ toy, w, h }, idx) => {
        let defaultX;
        if (idx % 2 === 0) {
          defaultX = Math.max(8, rightCursor - w);
          rightCursor = defaultX - gap;
        } else {
          defaultX = Math.min(Math.max(8, _vw - w - 8), leftCursor);
          leftCursor = defaultX + w + gap;
        }
        pushProp(toy, w, h, defaultX);
      });
    } else {
      // Narrow viewport or many props: distribute evenly left-to-right so wings never collide
      const gap = Math.max(-12, (usableW - totalW) / Math.max(1, sized.length - 1));
      let cursor = 14;
      sized.forEach(({ toy, w, h }) => {
        const defaultX = clamp(Math.round(cursor), 8, Math.max(8, _vw - w - 8));
        pushProp(toy, w, h, defaultX);
        cursor += w + gap;
      });
    }

    return result;
  }

  function getPlacedSleepSpots() {
    const props = getPlacedStaticProps();
    return {
      houses: props.filter((p) => p.kind === "house"),
      beds: props.filter((p) => p.kind === "bed")
    };
  }

  function getPlacedScratchPosts() {
    return getPlacedStaticProps().filter((p) => p.kind === "scratch");
  }

  function findDropSleepSpot(catX, catY) {
    const cx = catX + CAT_W_PX * 0.5;
    const cy = catY + CAT_H_PX * 0.5;
    const pad = 14;
    const candidates = getPlacedStaticProps().filter((p) => p.kind === "house" || p.kind === "bed");
    let best = null;
    let bestDist = Infinity;
    for (const p of candidates) {
      if (cx >= p.x - pad && cx <= p.x + p.width + pad && cy >= p.y - pad && cy <= p.y + p.height + pad) {
        const px = p.x + p.width * 0.5;
        const py = p.y + p.height * 0.5;
        const dist = Math.hypot(cx - px, cy - py);
        if (dist < bestDist) {
          bestDist = dist;
          best = p;
        }
      }
    }
    return best;
  }

  function highlightDropTarget(targetId) {
    for (const [id, rec] of _propActors.entries()) {
      rec.el.classList.toggle("drop-target", id === targetId);
    }
    for (const [id, rec] of _toyActors.entries()) {
      rec.el.classList.toggle("drop-target", id === targetId);
    }
  }

  function findDropToy(catX, catY) {
    const cx = catX + CAT_W_PX * 0.5;
    const cy = catY + CAT_H_PX * 0.5;
    const pad = 16;
    const candidates = [];

    for (const p of getPlacedScratchPosts()) {
      candidates.push({ id: p.id, kind: "scratch", ref: p, x: p.x, y: p.y, w: p.width, h: p.height });
    }
    for (const b of _activeBalls) {
      candidates.push({ id: b.toyId, kind: "ball", ref: b, x: b.x, y: b.y, w: b.w, h: b.h });
    }
    if (_mouse) {
      candidates.push({ id: _mouse.toyId, kind: "mouse", ref: _mouse, x: _mouse.x, y: _mouse.y, w: _mouse.w, h: _mouse.h });
    }
    if (_wand) {
      candidates.push({ id: _wand.toyId, kind: "wand", ref: _wand, x: _wand.x, y: _wand.y, w: _wand.w, h: _wand.h });
    }

    let best = null;
    let bestDist = Infinity;
    for (const c of candidates) {
      if (cx >= c.x - pad && cx <= c.x + c.w + pad && cy >= c.y - pad && cy <= c.y + c.h + pad) {
        const dist = Math.hypot(cx - (c.x + c.w * 0.5), cy - (c.y + c.h * 0.5));
        if (dist < bestDist) {
          bestDist = dist;
          best = c;
        }
      }
    }
    return best;
  }

  function playWithDroppedToy(target) {
    const pet = getPet();
    const bounds = getRoamBounds();
    _cat.sleepingInBedId = null;
    _cat.sleepMultiplier = 1.0;
    _cat.pendingAction = null;
    _cat.activeToyTarget = null;
    _cat.targetX = null;
    _cat.targetY = null;
    _cat.vy = 0;

    pet.stats = pet.stats || { mealsFed: 0, petsGiven: 0, toysPlayed: 0 };
    pet.stats.toysPlayed = (pet.stats.toysPlayed || 0) + 1;
    pet.lastTickAt = Date.now();

    const snapX = clamp(target.x + (target.w - CAT_W_PX) * 0.5, 8, Math.max(8, _vw - CAT_W_PX - 8));
    const snapY = clamp(target.y + target.h - 2 - getGroundRow() * CAT_SCALE, 8, Math.max(8, _vh - CAT_H_PX - 6));
    _cat.x = snapX;
    _cat.y = snapY;

    if (target.kind === "scratch") {
      _cat.state = "pounce";
      _cat.stateTimer = 2.6;
      pet.happiness = clamp(pet.happiness + 5, 0, 100);
      pet.xp = (pet.xp || 0) + 3;
      spawnLocalSprite("star", ACTOR_PAD_X + CAT_W_PX * 0.5 - 6, ACTOR_PAD_Y + 2, -26, 1.3, 2);
      spawnLocalSprite("heart", ACTOR_PAD_X + CAT_W_PX * 0.25, ACTOR_PAD_Y + 4, -22, 1.2, 2);
      playPetSound("pet");
    } else if (target.kind === "wand") {
      _wand.wiggleTimer = 1.8;
      _cat.state = "pounce";
      _cat.stateTimer = 1.2;
      pet.happiness = clamp(pet.happiness + 5, 0, 100);
      pet.xp = (pet.xp || 0) + 2;
      spawnLocalSprite("star", ACTOR_PAD_X + CAT_W_PX * 0.5 - 6, ACTOR_PAD_Y, -28, 1.3, 2);
      spawnLocalSprite("heart", ACTOR_PAD_X + CAT_W_PX * 0.6, ACTOR_PAD_Y + 2, -22, 1.3, 2);
      playPetSound("pet");
    } else if (target.kind === "mouse") {
      const m = target.ref;
      const angle = Math.random() * Math.PI * 2;
      const speed = 280 + Math.random() * 110;
      m.vx = Math.cos(angle) * speed;
      m.vy = Math.sin(angle) * speed * 0.65;
      m.dir = m.vx >= 0 ? 1 : -1;
      m.timer = 1.6;
      _cat.facing = m.dir;
      _cat.state = pet.mode === "roam" ? "run" : "pounce";
      _cat.stateTimer = 2.8;
      if (pet.mode === "roam") {
        _cat.activeToyTarget = m;
        _cat.targetX = clamp(m.x, bounds.minX, bounds.maxX);
        _cat.targetY = clamp(m.y + m.h - getGroundRow() * CAT_SCALE, bounds.minY, bounds.maxY);
      }
      pet.happiness = clamp(pet.happiness + 5, 0, 100);
      pet.xp = (pet.xp || 0) + 2;
      spawnLocalSprite("star", ACTOR_PAD_X + CAT_W_PX * 0.5 - 6, ACTOR_PAD_Y + 4, -24, 1.1, 2);
      playPetSound("pet");
    } else if (target.kind === "ball") {
      const b = target.ref;
      const isCatnip = b.toyId === "catnip_fish";
      const pushDir = _cat.x > _vw * 0.5 ? -1 : 1;
      b.vx = pushDir * (260 + Math.random() * 140);
      b.vy = -(140 + Math.random() * 150);
      _cat.facing = pushDir;
      pet.happiness = clamp(pet.happiness + (isCatnip ? 6 : 4), 0, 100);
      pet.xp = (pet.xp || 0) + (isCatnip ? 3 : 2);
      if (isCatnip) {
        spawnLocalSprite("heart", ACTOR_PAD_X + CAT_W_PX * 0.5 - 6, ACTOR_PAD_Y - 2, -26, 1.4, 2);
        spawnLocalSprite("heart", ACTOR_PAD_X + CAT_W_PX * 0.25, ACTOR_PAD_Y + 6, -22, 1.2, 2);
        spawnLocalSprite("star", ACTOR_PAD_X + CAT_W_PX * 0.72, ACTOR_PAD_Y + 4, -24, 1.2, 2);
      } else {
        spawnLocalSprite("star", ACTOR_PAD_X + CAT_W_PX * 0.5 - 6, ACTOR_PAD_Y + 4, -24, 1.1, 2);
      }
      _cat.state = pet.mode === "roam" ? "run" : "pounce";
      _cat.stateTimer = 2.6;
      if (pet.mode === "roam") {
        _cat.activeToyTarget = b;
        _cat.targetX = clamp(b.x, bounds.minX, bounds.maxX);
        _cat.targetY = clamp(b.y + b.h - getGroundRow() * CAT_SCALE, bounds.minY, bounds.maxY);
      }
      playPetSound("pet");
    }

    if (pet.mode === "stay") {
      pet.stayX = Math.round(_cat.x);
      pet.stayY = Math.round(_cat.y);
    }
    renderHeaderPill();
    global.LexStorage.saveState(true);
    syncPropActors(false, Math.floor(_cat.animTime * 1.8));
    renderFrame();
  }

  function tuckCatIntoSleepSpot(spot) {
    const pet = getPet();
    const pos = getCatCoordsForProp(spot);
    _cat.x = pos.x;
    _cat.y = pos.y;
    _cat.vy = 0;
    _cat.sleepingInBedId = spot.id;
    _cat.sleepMultiplier = spot.toy.sleepRate || 1.8;
    _cat.pendingAction = null;
    _cat.activeToyTarget = null;
    _cat.targetX = null;
    _cat.targetY = null;
    _laser = null;
    _cat.state = "sleep";
    _cat.stateTimer = 28 + Math.random() * 14;

    if (pet.mode === "stay") {
      pet.stayX = Math.round(_cat.x);
      pet.stayY = Math.round(_cat.y);
      global.LexStorage.saveState(true);
    }

    spawnLocalSprite("zzz", ACTOR_PAD_X + CAT_W_PX * 0.62, ACTOR_PAD_Y + 12, -16, 1.8, 2);
    spawnLocalSprite("heart", ACTOR_PAD_X + CAT_W_PX * 0.5 - 6, ACTOR_PAD_Y - 2, -22, 1.4, 2);
    playPetSound("purr");
    syncPropActors(false, Math.floor(_cat.animTime * 1.8));
    renderFrame();
  }

  function wirePropDrag(el, propId) {
    let pointerDown = false;
    let moved = false;
    let startPX = 0;
    let startPY = 0;
    let startX = 0;
    let startY = 0;
    let curX = 0;
    let curY = 0;
    let propW = 0;
    let propH = 0;
    let onFloor = true;

    el.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      e.stopPropagation();
      const prop = getPlacedStaticProps().find((p) => p.id === propId);
      if (!prop) return;
      pointerDown = true;
      moved = false;
      startPX = e.clientX;
      startPY = e.clientY;
      startX = prop.x;
      startY = prop.y;
      curX = prop.x;
      curY = prop.y;
      propW = prop.width;
      propH = prop.height;
      onFloor = prop.onFloor;
      try { el.setPointerCapture(e.pointerId); } catch (_) {}
    });

    el.addEventListener("pointermove", (e) => {
      if (!pointerDown) return;
      const dx = e.clientX - startPX;
      const dy = e.clientY - startPY;
      if (!moved && Math.hypot(dx, dy) > 4) {
        moved = true;
        _draggingPropId = propId;
        el.classList.add("dragging");
        if (_cat.sleepingInBedId === propId) {
          _cat.sleepingInBedId = null;
          _cat.sleepMultiplier = 1.0;
          _cat.state = "idle";
          _cat.stateTimer = 2.5;
        }
      }
      if (!moved) return;
      let nx = clamp(startX + dx, 8, Math.max(8, _vw - propW - 8));
      let ny = clamp(startY + dy, 8, Math.max(8, _vh - propH - 8));
      const floorBottomY = getFloorBottomY();
      if (Math.abs((ny + propH) - floorBottomY) <= 22) {
        ny = floorBottomY - propH;
        onFloor = true;
      } else {
        onFloor = false;
      }
      curX = nx;
      curY = ny;
      el.style.transform = `translate3d(${Math.round(nx)}px, ${Math.round(ny)}px, 0)`;
      el.classList.toggle("on-floor", onFloor);
    });

    const endPropDrag = (e) => {
      if (!pointerDown) return;
      pointerDown = false;
      try { el.releasePointerCapture(e.pointerId); } catch (_) {}
      el.classList.remove("dragging");
      if (_draggingPropId === propId) _draggingPropId = null;
      if (!moved) return;

      const pet = getPet();
      if (!pet.propPositions || typeof pet.propPositions !== "object") {
        pet.propPositions = {};
      }
      pet.propPositions[propId] = {
        x: Math.round(curX),
        y: onFloor ? null : Math.round(curY)
      };
      global.LexStorage.saveState(true);
      _propsDirty = true;
      syncPropActors(false, Math.floor(_cat.animTime * 1.8));
    };

    el.addEventListener("pointerup", endPropDrag);
    el.addEventListener("pointercancel", endPropDrag);
  }

  function markPropsDirty() {
    _propsDirty = true;
  }

  function syncPropActors(forceRedraw = false, decorFrame = 0) {
    if (!_propsLayerEl) return;
    const sprites = getSprites();
    if (!sprites) return;
    const props = getPlacedStaticProps();
    _cachedStaticProps = props;
    const keepIds = new Set(props.map((p) => p.id));

    for (const [id, rec] of _propActors.entries()) {
      if (!keepIds.has(id)) {
        rec.el.remove();
        _propActors.delete(id);
      }
    }

    for (const p of props) {
      let rec = _propActors.get(p.id);
      if (!rec) {
        const el = document.createElement("div");
        el.className = "pet-prop-actor";
        el.setAttribute("role", "button");
        el.setAttribute("aria-label", `Kéo để di chuyển ${p.toy.name}`);
        const canvas = document.createElement("canvas");
        canvas.className = "pet-prop-canvas";
        const tooltip = document.createElement("div");
        tooltip.className = "pet-prop-tooltip";
        tooltip.textContent = p.toy.name;
        el.appendChild(canvas);
        el.appendChild(tooltip);
        _propsLayerEl.appendChild(el);
        wirePropDrag(el, p.id);
        rec = {
          el,
          canvas,
          ctx: canvas.getContext("2d"),
          tooltip,
          lastKey: "",
          lastX: null,
          lastY: null,
          lastW: -1,
          lastH: -1,
          lastOnFloor: null,
          lastZ: ""
        };
        _propActors.set(p.id, rec);
      }

      if (rec.lastW !== p.width) {
        rec.lastW = p.width;
        rec.el.style.width = `${p.width}px`;
      }
      if (rec.lastH !== p.height) {
        rec.lastH = p.height;
        rec.el.style.height = `${p.height}px`;
      }
      const zStr = String(100 - Math.min(90, Math.round(p.height)));
      if (rec.lastZ !== zStr) {
        rec.lastZ = zStr;
        rec.el.style.zIndex = zStr;
      }
      if (rec.lastOnFloor !== p.onFloor) {
        rec.lastOnFloor = p.onFloor;
        rec.el.classList.toggle("on-floor", p.onFloor);
      }
      const rx = Math.round(p.x);
      const ry = Math.round(p.y);
      if (_draggingPropId !== p.id && (rec.lastX !== rx || rec.lastY !== ry)) {
        rec.lastX = rx;
        rec.lastY = ry;
        rec.el.style.transform = `translate3d(${rx}px, ${ry}px, 0)`;
      }

      const targetBW = Math.round(p.width * _dpr);
      const targetBH = Math.round(p.height * _dpr);
      const sizeChanged = rec.canvas.width !== targetBW || rec.canvas.height !== targetBH;
      if (sizeChanged) {
        rec.canvas.width = targetBW;
        rec.canvas.height = targetBH;
      }

      const isSleepingHere = _cat.sleepingInBedId === p.id;
      const frameMod = p.toy.frames && p.toy.frames.length > 1 ? (decorFrame % p.toy.frames.length) : 0;
      const drawKey = (p.kind === "house" || p.kind === "bed")
        ? `bed:${isSleepingHere ? 1 : 0}:${_dpr}`
        : `toy:${frameMod}:${_dpr}`;

      if (forceRedraw || sizeChanged || rec.lastKey !== drawKey) {
        rec.lastKey = drawKey;
        rec.ctx.setTransform(_dpr, 0, 0, _dpr, 0, 0);
        rec.ctx.clearRect(0, 0, p.width, p.height);
        rec.ctx.imageSmoothingEnabled = false;
        if (p.kind === "house" || p.kind === "bed") {
          if (sprites.drawBedBack) {
            sprites.drawBedBack(rec.ctx, p.id, 0, 0, BED_SCALE);
          } else {
            sprites.drawGrid(rec.ctx, p.toy.grid, p.toy.palette, 0, 0, BED_SCALE, false);
          }
          if (!isSleepingHere && sprites.drawBedFront) {
            sprites.drawBedFront(rec.ctx, p.id, 0, 0, BED_SCALE);
          }
        } else {
          if (sprites.drawToyFrame) {
            sprites.drawToyFrame(rec.ctx, p.id, decorFrame, 0, 0, BED_SCALE, false);
          } else {
            sprites.drawGrid(rec.ctx, p.toy.grid, p.toy.palette, 0, 0, BED_SCALE, false);
          }
        }
      }
    }
  }

  function resetPropPositions() {
    const pet = getPet();
    pet.propPositions = {};
    markPropsDirty();
    syncPropActors(true, Math.floor(_cat.animTime * 1.8));
    global.LexStorage.saveState(true);
    getUI().showToast("Đã xếp lại vị trí mặc định cho toàn bộ đồ trang trí!", "success", 2400);
  }

  // Exact sleep priority:
  // - both houses & beds placed -> random pick across both
  // - only houses placed -> prioritize house
  // - only beds placed -> prioritize bed
  // - neither -> null (sleep on floor)
  function pickSleepSpot() {
    const { houses, beds } = getPlacedSleepSpots();
    if (houses.length && beds.length) {
      const all = houses.concat(beds);
      return all[Math.floor(Math.random() * all.length)];
    }
    if (houses.length) return houses[Math.floor(Math.random() * houses.length)];
    if (beds.length) return beds[Math.floor(Math.random() * beds.length)];
    return null;
  }

  // ── Audio (Soft WebAudio chirp/purr, respects soundFx) ────
  function playPetSound(kind) {
    const s = getUI().getSettings ? getUI().getSettings() : {};
    if (!s || !s.soundFx) return;
    const AudioCtx = global.AudioContext || global.webkitAudioContext;
    if (!AudioCtx) return;
    try {
      if (!_audioCtx) _audioCtx = new AudioCtx();
      if (_audioCtx.state === "suspended") _audioCtx.resume();
      const now = _audioCtx.currentTime;
      if (kind === "purr" || kind === "pet") {
        const osc = _audioCtx.createOscillator();
        const gain = _audioCtx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(520, now);
        osc.frequency.exponentialRampToValueAtTime(760, now + 0.09);
        osc.frequency.exponentialRampToValueAtTime(640, now + 0.16);
        gain.gain.setValueAtTime(0.055, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
        osc.connect(gain);
        gain.connect(_audioCtx.destination);
        osc.start(now);
        osc.stop(now + 0.19);
      } else if (kind === "eat") {
        [360, 440].forEach((f, i) => {
          const osc = _audioCtx.createOscillator();
          const gain = _audioCtx.createGain();
          osc.type = "triangle";
          osc.frequency.setValueAtTime(f, now + i * 0.09);
          gain.gain.setValueAtTime(0.04, now + i * 0.09);
          gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.09 + 0.07);
          osc.connect(gain);
          gain.connect(_audioCtx.destination);
          osc.start(now + i * 0.09);
          osc.stop(now + i * 0.09 + 0.08);
        });
      } else if (kind === "coin") {
        [784, 1046.5].forEach((f, i) => {
          const osc = _audioCtx.createOscillator();
          const gain = _audioCtx.createGain();
          osc.type = "sine";
          osc.frequency.setValueAtTime(f, now + i * 0.07);
          gain.gain.setValueAtTime(0.05, now + i * 0.07);
          gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.07 + 0.15);
          osc.connect(gain);
          gain.connect(_audioCtx.destination);
          osc.start(now + i * 0.07);
          osc.stop(now + i * 0.07 + 0.16);
        });
      }
    } catch (_) {}
  }

  // ── Local Particles (coordinates relative to #pet-cat-canvas) ──
  function spawnLocalSprite(spriteKey, lx, ly, vy = -22, life = 1.35, scale = 2) {
    _particles.push({
      kind: "sprite",
      spriteKey,
      x: lx,
      y: ly,
      vx: (Math.random() - 0.5) * 14,
      vy,
      life,
      maxLife: life,
      scale
    });
  }

  function spawnLocalText(text, lx, ly, color = "#facc15", life = 1.9) {
    _particles.push({
      kind: "text",
      text,
      x: lx,
      y: ly,
      vx: 0,
      vy: -20,
      color,
      life,
      maxLife: life
    });
  }

  // ── Needs Decay & Sync ────────────────────────────────────
  function tickNeeds(persist = false) {
    const pet = getPet();
    const now = Date.now();
    const last = Number.isFinite(Number(pet.lastTickAt)) ? Number(pet.lastTickAt) : now;
    const elapsedMs = Math.max(0, now - last);
    if (elapsedMs < 2000) return;

    const elapsedHours = Math.min(48, elapsedMs / 3600000);
    pet.hunger = clamp(pet.hunger - 3.0 * elapsedHours, 5, 100);
    const happyRate = pet.hunger < 25 ? 3.5 : 1.8;
    pet.happiness = clamp(pet.happiness - happyRate * elapsedHours, 15, 100);

    if (elapsedHours > 0.05) {
      pet.energy = clamp(pet.energy + 12 * elapsedHours, 0, 100);
    } else if (_cat.state === "sleep") {
      const elapsedMins = elapsedMs / 60000;
      pet.energy = clamp(pet.energy + 14 * _cat.sleepMultiplier * elapsedMins, 0, 100);
    } else {
      const elapsedMins = elapsedMs / 60000;
      pet.energy = clamp(pet.energy - 0.35 * elapsedMins, 5, 100);
    }

    pet.lastTickAt = now;
    renderHeaderPill();
    if (persist) {
      global.LexStorage.saveState(false);
    }
  }

  function getToyObjById(toyId) {
    if (_wand && _wand.toyId === toyId) return _wand;
    if (_mouse && _mouse.toyId === toyId) return _mouse;
    return _activeBalls.find((b) => b.toyId === toyId) || null;
  }

  function kickToy(toy) {
    const pet = getPet();
    const bounds = getRoamBounds();
    const dir = toy.x > _vw * 0.5 ? -1 : 1;
    toy.vx = dir * (250 + Math.random() * 140);
    toy.vy = -(130 + Math.random() * 140);
    if (_mouse && toy === _mouse) {
      _mouse.dir = dir;
      _mouse.timer = 2.0;
    }

    if (pet.mode === "roam") {
      _cat.targetX = clamp(toy.x + dir * 24, bounds.minX, bounds.maxX);
      _cat.targetY = clamp(toy.y + toy.h - getGroundRow() * CAT_SCALE, bounds.minY, bounds.maxY);
      _cat.activeToyTarget = toy;
      _cat.state = "run";
      const dist = Math.hypot(_cat.targetX - _cat.x, _cat.targetY - _cat.y);
      _cat.stateTimer = Math.max(3.5, dist / 162 + 1.5);
      _cat.sleepingInBedId = null;
      _cat.sleepMultiplier = 1.0;
    }

    pet.happiness = clamp(pet.happiness + 4, 0, 100);
    pet.energy = clamp(pet.energy - 1.5, 5, 100);
    pet.stats = pet.stats || { mealsFed: 0, petsGiven: 0, toysPlayed: 0 };
    pet.stats.toysPlayed = (pet.stats.toysPlayed || 0) + 1;
    pet.lastTickAt = Date.now();
    playPetSound("pet");
    renderHeaderPill();
    global.LexStorage.saveState(true);
  }

  function wireWandEvents(el) {
    let pointerDown = false;
    let moved = false;
    let startPX = 0;
    let startPY = 0;
    let startX = 0;
    let startY = 0;
    let lastPX = 0;

    el.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      if (!_wand) return;
      e.stopPropagation();
      pointerDown = true;
      moved = false;
      startPX = e.clientX;
      startPY = e.clientY;
      lastPX = e.clientX;
      startX = _wand.x;
      startY = _wand.y;
      _wand.held = true;
      el.classList.add("dragging");
      if (getPet().mode === "roam") {
        _cat.sleepingInBedId = null;
        _cat.sleepMultiplier = 1.0;
      }
      try { el.setPointerCapture(e.pointerId); } catch (_) {}
    });

    el.addEventListener("pointermove", (e) => {
      if (!pointerDown || !_wand) return;
      const dx = e.clientX - startPX;
      const dy = e.clientY - startPY;
      if (!moved && Math.hypot(dx, dy) > 4) moved = true;
      const stepX = e.clientX - lastPX;
      lastPX = e.clientX;
      _wand.x = clamp(startX + dx, 8, Math.max(8, _vw - _wand.w - 8));
      _wand.y = clamp(startY + dy, 56, Math.max(56, _vh - _wand.h - 8));
      _wand.tilt = clamp(stepX * 1.4, -26, 26);
      el.style.transform = `translate3d(${Math.round(_wand.x)}px, ${Math.round(_wand.y)}px, 0) rotate(${_wand.tilt.toFixed(1)}deg)`;
    });

    const endWand = (e) => {
      if (!pointerDown || !_wand) return;
      pointerDown = false;
      try { el.releasePointerCapture(e.pointerId); } catch (_) {}
      el.classList.remove("dragging");
      _wand.held = false;
      _wand.tilt = 0;

      if (moved) {
        const floorBottomY = getFloorBottomY();
        const onFloor = Math.abs((_wand.y + _wand.h) - floorBottomY) <= 22;
        if (onFloor) _wand.y = floorBottomY - _wand.h;
        const pet = getPet();
        if (!pet.propPositions || typeof pet.propPositions !== "object") pet.propPositions = {};
        pet.propPositions.feather_wand = {
          x: Math.round(_wand.x),
          y: onFloor ? null : Math.round(_wand.y)
        };
        global.LexStorage.saveState(true);
      } else {
        _wand.wiggleTimer = 2.2;
        playPetSound("pet");
      }
      el.style.transform = `translate3d(${Math.round(_wand.x)}px, ${Math.round(_wand.y)}px, 0)`;
    };

    el.addEventListener("pointerup", endWand);
    el.addEventListener("pointercancel", endWand);
  }

  function wirePhysicsToyEvents(el, toyId) {
    let pointerDown = false;
    let moved = false;
    let startPX = 0;
    let startPY = 0;
    let startX = 0;
    let startY = 0;
    let lastPX = 0;
    let lastPY = 0;
    let lastT = 0;
    let flingVX = 0;
    let flingVY = 0;

    el.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      const toy = getToyObjById(toyId);
      if (!toy) return;
      e.stopPropagation();
      pointerDown = true;
      moved = false;
      startPX = lastPX = e.clientX;
      startPY = lastPY = e.clientY;
      lastT = performance.now();
      startX = toy.x;
      startY = toy.y;
      flingVX = 0;
      flingVY = 0;
      toy.dragging = true;
      toy.vx = 0;
      toy.vy = 0;
      el.classList.add("dragging");
      try { el.setPointerCapture(e.pointerId); } catch (_) {}
    });

    el.addEventListener("pointermove", (e) => {
      if (!pointerDown) return;
      const toy = getToyObjById(toyId);
      if (!toy) return;
      const dx = e.clientX - startPX;
      const dy = e.clientY - startPY;
      if (!moved && Math.hypot(dx, dy) > 4) moved = true;
      if (!moved) return;

      const now = performance.now();
      const dt = Math.max(0.008, (now - lastT) / 1000);
      flingVX = clamp((e.clientX - lastPX) / dt, -680, 680);
      flingVY = clamp((e.clientY - lastPY) / dt, -680, 680);
      lastPX = e.clientX;
      lastPY = e.clientY;
      lastT = now;

      toy.x = clamp(startX + dx, 8, Math.max(8, _vw - toy.w - 8));
      toy.y = clamp(startY + dy, 60, Math.max(60, _vh - toy.h - 8));
      el.style.transform = `translate3d(${Math.round(toy.x)}px, ${Math.round(toy.y)}px, 0)`;
    });

    const endToy = (e) => {
      if (!pointerDown) return;
      pointerDown = false;
      try { el.releasePointerCapture(e.pointerId); } catch (_) {}
      el.classList.remove("dragging");
      const toy = getToyObjById(toyId);
      if (!toy) return;
      toy.dragging = false;

      if (!moved) {
        kickToy(toy);
        return;
      }

      if (Math.hypot(flingVX, flingVY) > 90) {
        toy.vx = flingVX;
        toy.vy = flingVY;
        if (_mouse && toy === _mouse) {
          _mouse.dir = toy.vx >= 0 ? 1 : -1;
          _mouse.timer = 1.8;
        }
        const pet = getPet();
        const bounds = getRoamBounds();
        if (pet.mode === "roam") {
          _cat.activeToyTarget = toy;
          _cat.targetX = clamp(toy.x, bounds.minX, bounds.maxX);
          _cat.targetY = clamp(toy.y + toy.h - getGroundRow() * CAT_SCALE, bounds.minY, bounds.maxY);
          _cat.state = "run";
          _cat.stateTimer = 4.2;
          _cat.sleepingInBedId = null;
          _cat.sleepMultiplier = 1.0;
        }
        pet.happiness = clamp(pet.happiness + 3, 0, 100);
        pet.stats = pet.stats || { mealsFed: 0, petsGiven: 0, toysPlayed: 0 };
        pet.stats.toysPlayed = (pet.stats.toysPlayed || 0) + 1;
        playPetSound("pet");
        global.LexStorage.saveState(true);
      } else {
        kickToy(toy);
      }
    };

    el.addEventListener("pointerup", endToy);
    el.addEventListener("pointercancel", endToy);
  }

  function syncToyActors(forceRedraw = false) {
    if (!_propsLayerEl) return;
    const sprites = getSprites();
    if (!sprites) return;

    const list = [];
    for (const b of _activeBalls) {
      const t = sprites.getToy(b.toyId);
      if (!t) continue;
      const fc = t.frames ? t.frames.length : 1;
      const fIdx = Math.hypot(b.vx, b.vy) > 8 ? Math.floor(Math.abs(b.angle || 0) * 2) % fc : 0;
      list.push({ id: b.toyId, toy: t, obj: b, frame: fIdx, flipX: false, hint: t.name });
    }
    if (_mouse) {
      const t = sprites.getToy("toy_mouse");
      if (t) {
        const fIdx = Math.hypot(_mouse.vx, _mouse.vy) > 8 ? Math.floor(_cat.animTime * 8) % 2 : 0;
        list.push({ id: "toy_mouse", toy: t, obj: _mouse, frame: fIdx, flipX: _mouse.dir < 0, hint: t.name });
      }
    }
    if (_wand) {
      const t = sprites.getToy("feather_wand");
      if (t) {
        const fIdx = (_wand.held || _wand.wiggleTimer > 0) ? Math.floor(_cat.animTime * 10) % 2 : 0;
        list.push({ id: "feather_wand", toy: t, obj: _wand, frame: fIdx, flipX: false, hint: `${t.name} (Giữ & vẫy để dụ Mochi)` });
      }
    }

    const keepIds = new Set(list.map((it) => it.id));
    for (const [id, rec] of _toyActors.entries()) {
      if (!keepIds.has(id)) {
        rec.el.remove();
        _toyActors.delete(id);
      }
    }

    for (const item of list) {
      let rec = _toyActors.get(item.id);
      if (!rec) {
        const el = document.createElement("div");
        el.className = "pet-toy-actor";
        el.setAttribute("role", "button");
        el.setAttribute("aria-label", item.hint);
        const canvas = document.createElement("canvas");
        canvas.className = "pet-toy-canvas";
        const tooltip = document.createElement("div");
        tooltip.className = "pet-prop-tooltip";
        tooltip.textContent = item.hint;
        el.appendChild(canvas);
        el.appendChild(tooltip);
        _propsLayerEl.appendChild(el);
        if (item.id === "feather_wand") wireWandEvents(el);
        else wirePhysicsToyEvents(el, item.id);
        rec = { el, canvas, ctx: canvas.getContext("2d"), tooltip, lastKey: "", lastTransform: "", lastW: -1, lastH: -1 };
        _toyActors.set(item.id, rec);
      }

      const obj = item.obj;
      if (rec.lastW !== obj.w) {
        rec.lastW = obj.w;
        rec.el.style.width = `${obj.w}px`;
      }
      if (rec.lastH !== obj.h) {
        rec.lastH = obj.h;
        rec.el.style.height = `${obj.h}px`;
      }
      rec.el.style.zIndex = item.id === "feather_wand" ? "88" : "85";

      const isActiveHold = item.id === "feather_wand" ? obj.held : obj.dragging;
      if (!isActiveHold) {
        const wig = item.id === "feather_wand" && obj.wiggleTimer > 0
          ? Math.sin(_cat.animTime * 18) * 14
          : 0;
        const rot = wig ? ` rotate(${wig.toFixed(1)}deg)` : "";
        const tf = `translate3d(${Math.round(obj.x)}px, ${Math.round(obj.y)}px, 0)${rot}`;
        if (rec.lastTransform !== tf) {
          rec.lastTransform = tf;
          rec.el.style.transform = tf;
        }
      }

      const bw = Math.round(obj.w * _dpr);
      const bh = Math.round(obj.h * _dpr);
      const sizeChanged = rec.canvas.width !== bw || rec.canvas.height !== bh;
      if (sizeChanged) {
        rec.canvas.width = bw;
        rec.canvas.height = bh;
      }

      const drawKey = `${item.frame}:${item.flipX ? 1 : 0}:${_dpr}`;
      if (forceRedraw || sizeChanged || rec.lastKey !== drawKey) {
        rec.lastKey = drawKey;
        rec.ctx.setTransform(_dpr, 0, 0, _dpr, 0, 0);
        rec.ctx.clearRect(0, 0, obj.w, obj.h);
        rec.ctx.imageSmoothingEnabled = false;
        if (sprites.drawToyFrame) {
          sprites.drawToyFrame(rec.ctx, item.id, item.frame, 0, 0, 2, item.flipX);
        } else {
          sprites.drawGrid(rec.ctx, item.toy.grid, item.toy.palette, 0, 0, 2, item.flipX);
        }
      }
    }
  }

  function syncFloorToys() {
    const pet = getPet();
    const sp = getSprites();
    const placed = Array.isArray(pet.placedToys) ? pet.placedToys : [];
    const customMap = pet.propPositions && typeof pet.propPositions === "object" ? pet.propPositions : {};
    const bounds = getRoamBounds();
    const floorBottomY = getFloorBottomY();

    const wantBallIds = placed.filter((id) => {
      if (id === "feather_wand") return false;
      const t = sp.getToy(id);
      return t && t.kind === "ball" && pet.ownedToys.includes(id);
    });
    const existingMap = new Map(_activeBalls.map((b) => [b.toyId, b]));
    _activeBalls = wantBallIds.map((id, idx) => {
      const t = sp.getToy(id);
      const w = t.grid[0].length * 2;
      const h = t.grid.length * 2;
      if (existingMap.has(id)) {
        const cur = existingMap.get(id);
        cur.w = w;
        cur.h = h;
        cur.x = clamp(cur.x, 12, Math.max(12, _vw - w - 12));
        cur.y = clamp(cur.y, 64, Math.max(64, floorBottomY - h));
        return cur;
      }
      const frac = 0.36 + (idx * 0.16) % 0.36;
      return {
        toyId: id,
        x: clamp(Math.round(_vw * frac), bounds.minX + 36, bounds.maxX - 36),
        y: Math.max(64, floorBottomY - h),
        vx: 0,
        vy: 0,
        angle: 0,
        w,
        h,
        dragging: false
      };
    });

    if (placed.includes("toy_mouse") && pet.ownedToys.includes("toy_mouse")) {
      if (!_mouse) {
        _mouse = {
          toyId: "toy_mouse",
          x: clamp(Math.round(_vw * 0.32), bounds.minX + 40, bounds.maxX - 30),
          y: Math.max(64, floorBottomY - 24),
          vx: 58,
          vy: -24,
          dir: 1,
          timer: 2.0,
          w: 32,
          h: 24,
          dragging: false
        };
      } else {
        _mouse.x = clamp(_mouse.x, 12, Math.max(12, _vw - _mouse.w - 12));
        _mouse.y = clamp(_mouse.y, 64, Math.max(64, floorBottomY - _mouse.h));
      }
    } else {
      _mouse = null;
    }

    if (placed.includes("feather_wand") && pet.ownedToys.includes("feather_wand")) {
      const wt = sp.getToy("feather_wand");
      const w = wt ? wt.grid[0].length * 2 : 32;
      const h = wt ? wt.grid.length * 2 : 28;
      if (!_wand) {
        const saved = customMap.feather_wand;
        const dx = saved && Number.isFinite(Number(saved.x))
          ? clamp(Math.round(Number(saved.x)), 8, Math.max(8, _vw - w - 8))
          : clamp(Math.round(_vw * 0.62), 20, Math.max(20, _vw - w - 20));
        const dy = saved && saved.y !== null && saved.y !== undefined && Number.isFinite(Number(saved.y))
          ? clamp(Math.round(Number(saved.y)), 56, Math.max(56, _vh - h - 8))
          : Math.max(56, floorBottomY - h);
        _wand = { toyId: "feather_wand", x: dx, y: dy, w, h, held: false, tilt: 0, wiggleTimer: 0, lastCatchAt: 0 };
      } else {
        _wand.w = w;
        _wand.h = h;
        _wand.x = clamp(_wand.x, 8, Math.max(8, _vw - w - 8));
        _wand.y = clamp(_wand.y, 56, Math.max(56, _vh - h - 8));
      }
    } else {
      _wand = null;
    }

    syncToyActors(true);
  }

  function syncPositionFromMode() {
    const pet = getPet();
    const floorTop = getFloorCatTop();
    if (pet.mode === "stay" && pet.stayX !== null && pet.stayY !== null) {
      _cat.x = clamp(pet.stayX, 8, Math.max(8, _vw - CAT_W_PX - 8));
      _cat.y = clamp(pet.stayY, 8, Math.max(8, _vh - CAT_H_PX - 6));
      _cat.vy = 0;
    } else {
      _cat.x = clamp(_cat.x, 8, Math.max(8, _vw - CAT_W_PX - 8));
      _cat.y = clamp(_cat.y, 8, Math.max(8, floorTop));
      _cat.vy = 0;
    }
  }

  function renderHeaderPill() {
    const pill = document.getElementById("header-pet-pill");
    const coinEl = document.getElementById("header-pet-coins");
    const dotEl = document.getElementById("header-pet-dot");
    if (!pill) return;

    const pet = getPet();
    if (coinEl) coinEl.textContent = String(Math.floor(pet.coins || 0));
    const needsAlert = pet.hunger < 30 || pet.happiness < 30;
    if (dotEl) dotEl.classList.toggle("hidden", !needsAlert);

    const lvl = getLevelInfo(pet.xp).level;
    pill.title = `${pet.name} (Lv.${lvl}) — ${pet.coins} Xu cá · No ${Math.round(pet.hunger)}% · Vui ${Math.round(pet.happiness)}%`;
    pill.classList.toggle("needs-alert", needsAlert);
  }

  function updateStageVisibility() {
    const pet = getPet();
    const isHidden = !pet.enabled;
    if (_propsLayerEl) _propsLayerEl.classList.toggle("hidden", isHidden);
    if (_actorEl) _actorEl.classList.toggle("hidden", isHidden);
    if (_laserEl && isHidden) _laserEl.classList.add("hidden");
    if (isHidden || document.body.classList.contains("focus-mode")) closeContextMenu();
    document.body.classList.toggle("pet-active", !isHidden);

    if (isHidden || document.hidden || document.body.classList.contains("focus-mode")) {
      stopLoop();
    } else {
      startLoop();
    }
  }

  // ── Pet Actions ───────────────────────────────────────────
  function petTheCat(silent = false) {
    const now = Date.now();
    const pet = getPet();
    if (now - _cat.lastPetAt < PET_COOLDOWN_MS) {
      if (!silent) spawnLocalSprite("heart", ACTOR_PAD_X + CAT_W_PX * 0.5 - 6, ACTOR_PAD_Y - 2, -24, 1.0, 2);
      return false;
    }
    _cat.lastPetAt = now;
    _cat.sleepingInBedId = null;
    _cat.sleepMultiplier = 1.0;
    _cat.state = "happy";
    _cat.stateTimer = 2.0;
    _cat.happyJumpPhase = 0;

    pet.happiness = clamp(pet.happiness + 4, 0, 100);
    pet.xp = (pet.xp || 0) + 2;
    pet.stats = pet.stats || { mealsFed: 0, petsGiven: 0, toysPlayed: 0 };
    pet.stats.petsGiven = (pet.stats.petsGiven || 0) + 1;
    pet.lastTickAt = now;

    spawnLocalSprite("heart", ACTOR_PAD_X + CAT_W_PX * 0.5 - 6, ACTOR_PAD_Y - 4, -26, 1.35, 2);
    spawnLocalSprite("star", ACTOR_PAD_X + CAT_W_PX * 0.22, ACTOR_PAD_Y + 4, -20, 1.1, 2);
    playPetSound("pet");
    renderHeaderPill();
    global.LexStorage.saveState(true);
    if (!silent && _modalOpen && _modalTab === "care") renderModalContent();
    return true;
  }

  function tossToy() {
    const allMoving = _activeBalls.slice();
    if (_mouse) allMoving.push(_mouse);
    if (!allMoving.length) return;
    const active = allMoving.reduce((best, cur) =>
      Math.hypot(cur.x - _cat.x, cur.y - _cat.y) < Math.hypot(best.x - _cat.x, best.y - _cat.y) ? cur : best
    );
    kickToy(active);
  }

  function feedCat(foodId) {
    const sprites = getSprites();
    const food = sprites.getFood(foodId);
    const pet = getPet();
    if (!food) return false;
    const qty = Math.floor(Number(pet.inventory[foodId]) || 0);
    if (qty <= 0) return false;

    pet.inventory[foodId] = qty - 1;
    if (pet.inventory[foodId] <= 0) delete pet.inventory[foodId];

    pet.hunger = clamp(pet.hunger + food.hunger, 0, 100);
    pet.happiness = clamp(pet.happiness + food.happiness, 0, 100);
    pet.energy = clamp(pet.energy + food.energy, 0, 100);
    pet.xp = (pet.xp || 0) + food.xp;
    pet.stats = pet.stats || { mealsFed: 0, petsGiven: 0, toysPlayed: 0 };
    pet.stats.mealsFed = (pet.stats.mealsFed || 0) + 1;
    pet.lastTickAt = Date.now();

    _foodBowl = { foodId, timer: 4.5 };
    _cat.sleepingInBedId = null;
    _cat.sleepMultiplier = 1.0;
    _cat.eatFoodId = foodId;
    _cat.state = "eat";
    _cat.stateTimer = 4.2;

    spawnLocalSprite("heart", ACTOR_PAD_X + CAT_W_PX * 0.5 - 6, ACTOR_PAD_Y - 4, -22, 1.45, 2);
    spawnLocalText(`+${food.hunger}% no`, ACTOR_PAD_X + CAT_W_PX * 0.5, ACTOR_PAD_Y - 12, "#4ade80", 1.8);
    playPetSound("eat");
    renderHeaderPill();
    global.LexStorage.saveState(true);
    getUI().showToast(`${pet.name} đang ăn ${food.name}!`, "success", 2400);
    return true;
  }

  function buyFood(foodId) {
    const food = getSprites().getFood(foodId);
    const pet = getPet();
    if (!food) return false;
    if (pet.coins < food.price) {
      getUI().showToast(`Chưa đủ Xu cá (cần ${food.price} xu). Hãy học thêm bài nhé!`, "info", 2800);
      return false;
    }
    pet.coins -= food.price;
    pet.inventory[foodId] = Math.floor(Number(pet.inventory[foodId]) || 0) + 1;
    pet.lastTickAt = Date.now();
    playPetSound("coin");
    renderHeaderPill();
    global.LexStorage.saveState(true);
    getUI().showToast(`Đã mua 1 ${food.name}!`, "success", 2000);
    return true;
  }

  function buyToy(toyId) {
    const toy = getSprites().getToy(toyId);
    const pet = getPet();
    if (!toy) return false;
    if (pet.ownedToys.includes(toyId)) return false;
    if (pet.coins < toy.price) {
      getUI().showToast(`Chưa đủ Xu cá (cần ${toy.price} xu).`, "info", 2500);
      return false;
    }
    pet.coins -= toy.price;
    pet.ownedToys.push(toyId);
    let placedNow = false;
    let hitCap = false;
    if (toy.kind !== "laser") {
      if (!pet.placedToys.includes(toyId)) {
        if (pet.placedToys.length < MAX_PLACED_ITEMS) {
          pet.placedToys.push(toyId);
          placedNow = true;
        } else {
          hitCap = true;
        }
      } else {
        placedNow = true;
      }
    }
    pet.lastTickAt = Date.now();
    markPropsDirty();
    syncFloorToys();
    updateStageVisibility();
    renderFrame();
    playPetSound("coin");
    renderHeaderPill();
    global.LexStorage.saveState(true);
    if (!pet.enabled) {
      getUI().showToast(`Đã mua ${toy.name}! Bấm "Hiện mèo" để xem trên màn hình.`, "info", 3000);
    } else if (hitCap) {
      getUI().showToast(`Đã mua ${toy.name}, nhưng sàn đang đủ ${MAX_PLACED_ITEMS} món — hãy cất bớt để đặt.`, "info", 3000);
    } else if (placedNow) {
      getUI().showToast(`Đã mua & đặt ${toy.name} ra sàn!`, "success", 2400);
    } else {
      getUI().showToast(`Đã mua ${toy.name}!`, "success", 2400);
    }
    return true;
  }

  function togglePlaceToy(toyId) {
    const toy = getSprites().getToy(toyId);
    const pet = getPet();
    if (!toy || !pet.ownedToys.includes(toyId) || toy.kind === "laser") return;

    const idx = pet.placedToys.indexOf(toyId);
    if (idx >= 0) {
      pet.placedToys.splice(idx, 1);
      if (_cat.sleepingInBedId === toyId) {
        _cat.sleepingInBedId = null;
        _cat.sleepMultiplier = 1.0;
      }
    } else {
      if (pet.placedToys.length >= MAX_PLACED_ITEMS) {
        getUI().showToast(`Tối đa ${MAX_PLACED_ITEMS} món trên sàn — hãy cất bớt 1 món trước nhé!`, "info", 2800);
        return;
      }
      pet.placedToys.push(toyId);
    }
    markPropsDirty();
    syncFloorToys();
    renderFrame();
    global.LexStorage.saveState(true);
  }

  function placeAllOwnedToys() {
    const pet = getPet();
    const sp = getSprites();
    const placeableIds = pet.ownedToys.filter((id) => {
      const t = sp.getToy(id);
      return t && t.kind !== "laser";
    });
    pet.placedToys = placeableIds.slice(0, MAX_PLACED_ITEMS);
    if (!pet.enabled) pet.enabled = true;
    markPropsDirty();
    syncFloorToys();
    updateStageVisibility();
    renderFrame();
    global.LexStorage.saveState(true);
    getUI().showToast(`Đã đặt tất cả ${pet.placedToys.length} món lên sàn!`, "success", 2400);
  }

  function clearPlacedToys() {
    const pet = getPet();
    pet.placedToys = [];
    _cat.sleepingInBedId = null;
    _cat.sleepMultiplier = 1.0;
    markPropsDirty();
    syncFloorToys();
    renderFrame();
    global.LexStorage.saveState(true);
    getUI().showToast("Đã cất toàn bộ đồ trên sàn.", "info", 2200);
  }

  function activateLaser() {
    const pet = getPet();
    if (!pet.ownedToys.includes("laser_pointer")) return;
    if (!pet.enabled) pet.enabled = true;
    if (pet.mode !== "roam") {
      pet.mode = "roam";
      pet.stayX = null;
      pet.stayY = null;
    }
    updateStageVisibility();
    _laser = {
      x: clamp(_vw * 0.5, 60, Math.max(60, _vw - 60)),
      y: clamp(_vh * 0.55, 120, Math.max(120, _vh - 80)),
      targetX: clamp(Math.random() * (_vw - 120) + 60, 40, Math.max(40, _vw - 40)),
      targetY: clamp(Math.random() * (_vh - 160) + 80, 72, Math.max(72, _vh - 40)),
      pauseTimer: 0,
      timer: 16.0,
      lastPounceAt: 0
    };
    _cat.sleepingInBedId = null;
    _cat.sleepMultiplier = 1.0;
    _cat.state = "run";
    _cat.stateTimer = 16.0;
    pet.happiness = clamp(pet.happiness + 10, 0, 100);
    pet.xp = (pet.xp || 0) + 5;
    pet.stats = pet.stats || { mealsFed: 0, petsGiven: 0, toysPlayed: 0 };
    pet.stats.toysPlayed = (pet.stats.toysPlayed || 0) + 1;
    pet.lastTickAt = Date.now();
    renderHeaderPill();
    global.LexStorage.saveState(true);
    getUI().closeModal();
    getUI().showToast("Đã bật tia laser khắp màn hình 16 giây! (Giữ Shift để tự rê tia bằng chuột)", "info", 3200);
  }

  function buyOrSelectBreed(breedId) {
    const breed = getSprites().getBreed(breedId);
    const pet = getPet();
    if (!breed) return;
    if (!pet.ownedBreeds.includes(breedId)) {
      if (pet.coins < breed.price) {
        getUI().showToast(`Chưa đủ Xu cá (cần ${breed.price} xu).`, "info", 2500);
        return;
      }
      pet.coins -= breed.price;
      pet.ownedBreeds.push(breedId);
      playPetSound("coin");
      getUI().showToast(`Đã mở khóa ${breed.name}!`, "success", 2400);
    }
    pet.breed = breedId;
    _cat.state = "happy";
    _cat.stateTimer = 2.0;
    spawnLocalSprite("heart", ACTOR_PAD_X + CAT_W_PX * 0.5 - 6, ACTOR_PAD_Y - 4, -22, 1.3, 2);
    renderHeaderPill();
    global.LexStorage.saveState(true);
  }

  function buyOrEquipAccessory(accId) {
    const pet = getPet();
    if (!accId) {
      pet.equippedAccessory = null;
      global.LexStorage.saveState(true);
      return;
    }
    const acc = getSprites().getAccessory(accId);
    if (!acc) return;
    if (!pet.ownedAccessories.includes(accId)) {
      if (pet.coins < acc.price) {
        getUI().showToast(`Chưa đủ Xu cá (cần ${acc.price} xu).`, "info", 2500);
        return;
      }
      pet.coins -= acc.price;
      pet.ownedAccessories.push(accId);
      playPetSound("coin");
      getUI().showToast(`Đã mua ${acc.name}!`, "success", 2400);
    }
    pet.equippedAccessory = pet.equippedAccessory === accId ? null : accId;
    renderHeaderPill();
    global.LexStorage.saveState(true);
  }

  function setCommandMode(mode) {
    const pet = getPet();
    pet.mode = mode === "stay" ? "stay" : "roam";
    if (pet.mode === "stay") {
      pet.stayX = Math.round(_cat.x);
      pet.stayY = Math.round(_cat.y);
      _cat.targetX = null;
      _cat.targetY = null;
      _cat.activeToyTarget = null;
      _cat.pendingAction = null;
      _laser = null;
      if (_cat.state === "walk" || _cat.state === "run" || _cat.state === "pounce") {
        _cat.state = "idle";
        _cat.stateTimer = 4.0;
      }
    } else {
      pet.stayX = null;
      pet.stayY = null;
      _cat.sleepingInBedId = null;
      _cat.sleepMultiplier = 1.0;
    }
    global.LexStorage.saveState(true);
  }

  function toggleSleepManual() {
    const pet = getPet();
    if (_cat.state === "sleep") {
      _cat.state = "idle";
      _cat.stateTimer = 3.0;
      _cat.sleepingInBedId = null;
      _cat.sleepMultiplier = 1.0;
      _cat.targetX = null;
      _cat.targetY = null;
    } else {
      const spot = pickSleepSpot();
      if (spot && pet.mode === "roam") {
        const pos = getCatCoordsForProp(spot);
        _cat.pendingAction = { type: "sleep_in_bed", bedId: spot.id, bedKind: spot.kind, sleepRate: spot.toy.sleepRate || 1.8 };
        _cat.targetX = pos.x;
        _cat.targetY = pos.y;
        _cat.state = "walk";
        _cat.stateTimer = Math.max(6.0, Math.hypot(pos.x - _cat.x, pos.y - _cat.y) / 66 + 2.5);
      } else {
        _cat.state = "sleep";
        _cat.stateTimer = 24.0;
        _cat.sleepMultiplier = 1.0;
        _cat.sleepingInBedId = null;
      }
    }
  }

  // ── Study Reward Hook ─────────────────────────────────────
  function onStudySessionComplete(entry) {
    if (!entry || (Number(entry.correct) || 0) <= 0) return;
    const pet = getPet();
    const correct = Number(entry.correct) || 0;
    const learnedNew = Number(entry.learned_new) || 0;
    const acc = Number(entry.accuracy) || 0;

    const base = Math.min(60, Math.max(5, Math.round(correct * 1.5 + learnedNew * 2)));
    const accBonus = acc >= 90 && correct >= 5 ? 10 : 0;
    const srsBonus = entry.type === "review" || entry.type === "mistake" || entry.isSrsOrMistake ? 8 : 0;
    const todayStr = global.LexSRS && global.LexSRS.toLocalDateStr ? global.LexSRS.toLocalDateStr() : new Date().toISOString().slice(0, 10);
    const dailyBonus = pet.lastDailyBonusDate !== todayStr ? 15 : 0;
    if (dailyBonus > 0) pet.lastDailyBonusDate = todayStr;

    const total = base + accBonus + srsBonus + dailyBonus;
    pet.coins = Math.floor(Number(pet.coins) || 0) + total;
    pet.totalEarnedCoins = Math.floor(Number(pet.totalEarnedCoins) || 0) + total;
    pet.happiness = clamp(pet.happiness + 8, 0, 100);
    pet.xp = (pet.xp || 0) + 10;
    pet.lastTickAt = Date.now();

    _cat.sleepingInBedId = null;
    _cat.sleepMultiplier = 1.0;
    _cat.state = "happy";
    _cat.stateTimer = 3.0;
    _cat.happyJumpPhase = 0;

    spawnLocalText(`+${total} xu`, ACTOR_PAD_X + CAT_W_PX * 0.5, ACTOR_PAD_Y - 12, "#facc15", 2.2);
    spawnLocalSprite("coin", ACTOR_PAD_X + 6, ACTOR_PAD_Y - 2, -26, 1.5, 2);
    spawnLocalSprite("heart", ACTOR_PAD_X + CAT_W_PX - 18, ACTOR_PAD_Y - 2, -28, 1.5, 2);
    playPetSound("coin");
    renderHeaderPill();

    const bonusTag = dailyBonus > 0 ? " (gồm +15 xu chuyên cần)" : "";
    getUI().showToast(`+${total} Xu cá cho ${pet.name}${bonusTag}!`, "success", 3200);
  }

  // ── Cat AI & Physics Tick ─────────────────────────────────
  function chooseNextBehavior() {
    const pet = getPet();
    const bounds = getRoamBounds();
    const r = Math.random();

    if (_foodBowl) {
      _cat.state = "eat";
      _cat.stateTimer = _foodBowl.timer;
      return;
    }

    if (pet.energy < 30 || (r < 0.22 && pet.energy < 70)) {
      const spot = pickSleepSpot();
      if (spot && pet.mode === "roam") {
        const pos = getCatCoordsForProp(spot);
        const dist = Math.hypot(pos.x - _cat.x, pos.y - _cat.y);
        _cat.pendingAction = { type: "sleep_in_bed", bedId: spot.id, bedKind: spot.kind, sleepRate: spot.toy.sleepRate || 1.8 };
        _cat.targetX = pos.x;
        _cat.targetY = pos.y;
        _cat.state = "walk";
        _cat.stateTimer = Math.max(6.0, dist / 66 + 2.5);
        return;
      }
      _cat.state = "sleep";
      _cat.stateTimer = 10 + Math.random() * 10;
      _cat.sleepMultiplier = 1.0;
      _cat.sleepingInBedId = null;
      return;
    }

    if (pet.hunger < 30 && r < 0.55) {
      _cat.state = "hungry";
      _cat.stateTimer = 4 + Math.random() * 3;
      return;
    }

    // In Stay ("Ngồi im") mode, only pick stationary cozy animations!
    if (pet.mode === "stay") {
      if (r < 0.55) {
        _cat.state = "idle";
        _cat.stateTimer = 4 + Math.random() * 4;
      } else {
        _cat.state = "groom";
        _cat.stateTimer = 3.5 + Math.random() * 2.5;
      }
      return;
    }

    // Autonomously use Scratch Post if placed (anywhere on screen!)
    const scratches = getPlacedScratchPosts();
    if (scratches.length > 0 && r < 0.28) {
      const post = scratches[Math.floor(Math.random() * scratches.length)];
      const pos = getCatCoordsForProp(post);
      const dist = Math.hypot(pos.x - _cat.x, pos.y - _cat.y);
      _cat.pendingAction = { type: "scratch_post", postId: post.id };
      _cat.targetX = pos.x;
      _cat.targetY = pos.y;
      _cat.state = "walk";
      _cat.stateTimer = Math.max(6.0, dist / 66 + 2.5);
      return;
    }

    const movingToys = _activeBalls.slice();
    if (_mouse) movingToys.push(_mouse);
    if (movingToys.length > 0 && r < 0.44) {
      const toy = movingToys[Math.floor(Math.random() * movingToys.length)];
      const tx = clamp(toy.x, bounds.minX, bounds.maxX);
      const ty = clamp(toy.y + toy.h - getGroundRow() * CAT_SCALE, bounds.minY, bounds.maxY);
      const dist = Math.hypot(tx - _cat.x, ty - _cat.y);
      _cat.activeToyTarget = toy;
      _cat.targetX = tx;
      _cat.targetY = ty;
      _cat.state = "run";
      _cat.stateTimer = Math.max(4.5, dist / 162 + 1.8);
      return;
    }

    if (r < 0.72) {
      const spanX = Math.max(20, bounds.maxX - bounds.minX);
      const spanY = Math.max(20, bounds.maxY - bounds.minY);
      if (pet.avoidCenter && _vw >= 900) {
        const panel = document.querySelector(".study-panel:not(.hidden)") || document.querySelector(".container");
        const rect = panel ? panel.getBoundingClientRect() : null;
        const leftEdge = rect ? rect.left : _vw * 0.21;
        const rightEdge = rect ? rect.right : _vw * 0.79;
        const zones = [];
        if (leftEdge - CAT_W_PX - 12 - bounds.minX >= 48) {
          zones.push({ x0: bounds.minX, x1: leftEdge - CAT_W_PX - 12, y0: bounds.minY, y1: bounds.maxY });
        }
        if (bounds.maxX - (rightEdge + 12) >= 48) {
          zones.push({ x0: rightEdge + 12, x1: bounds.maxX, y0: bounds.minY, y1: bounds.maxY });
        }
        zones.push({ x0: bounds.minX, x1: bounds.maxX, y0: Math.max(bounds.minY, bounds.maxY - 72), y1: bounds.maxY });
        const z = zones[Math.floor(Math.random() * zones.length)];
        _cat.targetX = z.x0 + Math.random() * Math.max(8, z.x1 - z.x0);
        _cat.targetY = z.y0 + Math.random() * Math.max(8, z.y1 - z.y0);
      } else {
        _cat.targetX = bounds.minX + Math.random() * spanX;
        // 55% anywhere on screen, 45% in the lower half for natural cozy roaming
        _cat.targetY = Math.random() < 0.55
          ? bounds.minY + Math.random() * spanY
          : bounds.minY + spanY * (0.45 + Math.random() * 0.55);
      }
      const dist = Math.hypot(_cat.targetX - _cat.x, _cat.targetY - _cat.y);
      _cat.state = "walk";
      _cat.stateTimer = Math.max(4.5, dist / 66 + 2.0);
      return;
    }

    if (r < 0.86) {
      _cat.state = "groom";
      _cat.stateTimer = 3.2 + Math.random() * 2.5;
      return;
    }

    _cat.state = "idle";
    _cat.stateTimer = 3 + Math.random() * 4;
  }

  function updateSimulation(dt) {
    const pet = getPet();
    const bounds = getRoamBounds();
    const floorTop = getFloorCatTop();
    _cat.animTime += dt;

    // Update food bowl timer
    if (_foodBowl) {
      _foodBowl.timer -= dt;
      if (_foodBowl.timer <= 0) {
        _foodBowl = null;
        if (_cat.state === "eat") {
          _cat.state = "happy";
          _cat.stateTimer = 1.8;
          spawnLocalSprite("heart", ACTOR_PAD_X + CAT_W_PX * 0.5 - 6, ACTOR_PAD_Y - 2, -22, 1.3, 2);
        }
      }
    }

    const floorBottomY = getFloorBottomY();

    // Update 2D bouncing toy physics (yarn ball, catnip fish)
    for (const ball of _activeBalls) {
      if (ball.dragging) continue;
      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;
      const spd = Math.hypot(ball.vx, ball.vy);
      ball.angle = (ball.angle || 0) + (spd * dt) / 14;
      const damp = Math.pow(0.32, dt);
      ball.vx *= damp;
      ball.vy *= damp;
      if (Math.abs(ball.vx) < 2) ball.vx = 0;
      if (Math.abs(ball.vy) < 2) ball.vy = 0;
      const maxBX = Math.max(24, _vw - (ball.w || 28) - 12);
      const maxBY = Math.max(64, floorBottomY - (ball.h || 28));
      if (ball.x < 12) {
        ball.x = 12;
        ball.vx = Math.abs(ball.vx) * 0.74;
      } else if (ball.x > maxBX) {
        ball.x = maxBX;
        ball.vx = -Math.abs(ball.vx) * 0.74;
      }
      if (ball.y < 64) {
        ball.y = 64;
        ball.vy = Math.abs(ball.vy) * 0.74;
      } else if (ball.y > maxBY) {
        ball.y = maxBY;
        ball.vy = -Math.abs(ball.vy) * 0.74;
      }
    }

    // Update autonomous 2D wind-up mouse (flees when Mochi gets close!)
    if (_mouse && !_mouse.dragging) {
      _mouse.timer -= dt;
      const mxC = _mouse.x + _mouse.w * 0.5;
      const myC = _mouse.y + _mouse.h * 0.5;
      const cx = _cat.x + CAT_W_PX * 0.5;
      const cy = _cat.y + CAT_H_PX * 0.5;
      const dToCat = Math.hypot(mxC - cx, myC - cy);
      if (dToCat < 90 && dToCat > 1 && !_cat.isDragging && _cat.state !== "sleep") {
        const fleeX = (mxC - cx) / dToCat;
        const fleeY = (myC - cy) / dToCat;
        _mouse.vx = fleeX * 145;
        _mouse.vy = fleeY * 105;
        _mouse.dir = _mouse.vx >= 0 ? 1 : -1;
        _mouse.timer = 1.1;
      }

      _mouse.x += _mouse.vx * dt;
      _mouse.y += _mouse.vy * dt;
      const mdamp = Math.pow(0.55, dt);
      _mouse.vx *= mdamp;
      _mouse.vy *= mdamp;
      const maxMX = Math.max(24, _vw - _mouse.w - 16);
      const maxMY = Math.max(72, floorBottomY - _mouse.h);
      if (_mouse.x < 16) {
        _mouse.x = 16;
        _mouse.dir = 1;
        _mouse.vx = Math.abs(_mouse.vx) || 70;
      } else if (_mouse.x > maxMX) {
        _mouse.x = maxMX;
        _mouse.dir = -1;
        _mouse.vx = -(Math.abs(_mouse.vx) || 70);
      }
      if (_mouse.y < 72) {
        _mouse.y = 72;
        _mouse.vy = Math.abs(_mouse.vy) || 40;
      } else if (_mouse.y > maxMY) {
        _mouse.y = maxMY;
        _mouse.vy = -(Math.abs(_mouse.vy) || 40);
      }
      if (_mouse.timer <= 0) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 65 + Math.random() * 75;
        _mouse.vx = Math.cos(ang) * spd;
        _mouse.vy = Math.sin(ang) * spd * 0.72;
        _mouse.dir = _mouse.vx >= 0 ? 1 : -1;
        _mouse.timer = 1.8 + Math.random() * 2.2;
      }
    }

    // Update particles (relative to actor canvas)
    for (let i = _particles.length - 1; i >= 0; i--) {
      const pt = _particles[i];
      pt.life -= dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      if (pt.life <= 0) _particles.splice(i, 1);
    }

    // Skip AI movement while being dragged by the user
    if (_cat.isDragging) return;
    _cat.vy = 0;

    // Feather Wand teasing! Hold & wave anywhere to lure Mochi!
    let wandChasing = false;
    if (_wand) {
      if (_wand.wiggleTimer > 0) _wand.wiggleTimer = Math.max(0, _wand.wiggleTimer - dt);
      if (_wand.held || _wand.wiggleTimer > 0) {
        const wx = clamp(_wand.x + (_wand.w - CAT_W_PX) * 0.5, 8, Math.max(8, _vw - CAT_W_PX - 8));
        const wy = clamp(_wand.y + _wand.h - getGroundRow() * CAT_SCALE + 4, 8, Math.max(8, _vh - CAT_H_PX - 6));
        const dx = wx - _cat.x;
        const dy = wy - _cat.y;
        const dist = Math.hypot(dx, dy);
        if (Math.abs(dx) > 2) _cat.facing = dx >= 0 ? 1 : -1;

        if (pet.mode === "roam") {
          wandChasing = true;
          _cat.sleepingInBedId = null;
          _cat.sleepMultiplier = 1.0;
          _cat.pendingAction = null;
          _cat.activeToyTarget = null;
          if (dist > 34) {
            const sp = 178;
            _cat.x += (dx / dist) * Math.min(dist, sp * dt);
            _cat.y += (dy / dist) * Math.min(dist, sp * dt);
            _cat.state = "run";
            _cat.stateTimer = 2.0;
          } else {
            _cat.state = "pounce";
            _cat.stateTimer = 0.9;
            const now = Date.now();
            if (now - (_wand.lastCatchAt || 0) > 1600) {
              _wand.lastCatchAt = now;
              pet.happiness = clamp(pet.happiness + 2, 0, 100);
              pet.xp = (pet.xp || 0) + 1;
              spawnLocalSprite("star", ACTOR_PAD_X + CAT_W_PX * 0.5 - 6, ACTOR_PAD_Y, -24, 1.0, 2);
              spawnLocalSprite("heart", ACTOR_PAD_X + CAT_W_PX * 0.65, ACTOR_PAD_Y + 4, -20, 1.1, 2);
              playPetSound("pet");
            }
          }
        } else if (dist < 58) {
          _cat.state = "pounce";
          _cat.stateTimer = 1.0;
        }
      }
    }

    // Update full-screen laser pointer (darts wildly everywhere, or follows cursor while holding Shift!)
    if (_laser && pet.mode === "roam" && !wandChasing) {
      _laser.timer -= dt;
      if (_laser.timer <= 0) {
        _laser = null;
        _cat.state = "happy";
        _cat.stateTimer = 2.2;
        spawnLocalSprite("star", ACTOR_PAD_X + CAT_W_PX * 0.5 - 6, ACTOR_PAD_Y, -22, 1.3, 2);
      } else {
        if (_pointer.shift) {
          const tx = clamp(_pointer.x, 16, Math.max(16, _vw - 16));
          const ty = clamp(_pointer.y, 64, Math.max(64, _vh - 16));
          const dx = tx - _laser.x;
          const dy = ty - _laser.y;
          const d = Math.hypot(dx, dy);
          const sp = 680;
          if (d > 1) {
            _laser.x += (dx / d) * Math.min(d, sp * dt);
            _laser.y += (dy / d) * Math.min(d, sp * dt);
          }
        } else if (_laser.pauseTimer > 0) {
          _laser.pauseTimer -= dt;
        } else {
          const dx = _laser.targetX - _laser.x;
          const dy = _laser.targetY - _laser.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 16) {
            _laser.pauseTimer = 0.18 + Math.random() * 0.37;
            _laser.targetX = clamp(Math.random() * (_vw - 72) + 36, 36, Math.max(36, _vw - 36));
            _laser.targetY = clamp(Math.random() * (_vh - 100) + 72, 72, Math.max(72, _vh - 28));
          } else {
            const sp = 320;
            _laser.x += (dx / dist) * Math.min(dist, sp * dt);
            _laser.y += (dy / dist) * Math.min(dist, sp * dt);
          }
        }

        const catTX = clamp(_laser.x - CAT_W_PX * 0.5, bounds.minX, bounds.maxX);
        const catTY = clamp(_laser.y - getGroundRow() * CAT_SCALE + 6, bounds.minY, bounds.maxY);
        const cdx = catTX - _cat.x;
        const cdy = catTY - _cat.y;
        const cdist = Math.hypot(cdx, cdy);
        if (Math.abs(cdx) > 2) _cat.facing = cdx >= 0 ? 1 : -1;
        if (cdist > 26) {
          const csp = 190;
          _cat.x += (cdx / cdist) * Math.min(cdist, csp * dt);
          _cat.y += (cdy / cdist) * Math.min(cdist, csp * dt);
          _cat.state = "run";
        } else {
          _cat.state = "pounce";
          const now = Date.now();
          if (now - (_laser.lastPounceAt || 0) > 1000) {
            _laser.lastPounceAt = now;
            spawnLocalSprite("star", ACTOR_PAD_X + CAT_W_PX * 0.5 - 6, ACTOR_PAD_Y + 2, -24, 0.9, 2);
          }
        }
      }
    }

    // Cat 2D full-screen movement & behavior
    if (!wandChasing && !(_laser && pet.mode === "roam") && pet.mode === "roam" && (_cat.state === "walk" || _cat.state === "run")) {
      if (_cat.activeToyTarget) {
        _cat.targetX = clamp(_cat.activeToyTarget.x - CAT_W_PX * 0.35, bounds.minX, bounds.maxX);
        _cat.targetY = clamp(_cat.activeToyTarget.y + _cat.activeToyTarget.h - getGroundRow() * CAT_SCALE, bounds.minY, bounds.maxY);
      }
      if (_cat.targetX == null) {
        chooseNextBehavior();
      } else {
        const dx = _cat.targetX - _cat.x;
        const dy = (_cat.targetY != null ? _cat.targetY : _cat.y) - _cat.y;
        const dist = Math.hypot(dx, dy);
        const speed = _cat.state === "run" ? 162 : 66;
        if (dist <= Math.max(4, speed * dt)) {
          _cat.x = _cat.targetX;
          if (_cat.targetY != null) _cat.y = _cat.targetY;
          _cat.targetX = null;
          _cat.targetY = null;

          if (_cat.pendingAction && _cat.pendingAction.type === "sleep_in_bed") {
            _cat.sleepingInBedId = _cat.pendingAction.bedId;
            _cat.sleepMultiplier = _cat.pendingAction.sleepRate || 1.6;
            _cat.pendingAction = null;
            _cat.state = "sleep";
            _cat.stateTimer = 20 + Math.random() * 14;
          } else if (_cat.pendingAction && _cat.pendingAction.type === "scratch_post") {
            _cat.pendingAction = null;
            _cat.state = "pounce";
            _cat.stateTimer = 2.4;
            pet.happiness = clamp(pet.happiness + 2, 0, 100);
            pet.xp = (pet.xp || 0) + 2;
            spawnLocalSprite("star", ACTOR_PAD_X + CAT_W_PX * 0.5 - 6, ACTOR_PAD_Y + 4, -22, 1.1, 2);
          } else if (_cat.activeToyTarget) {
            const toy = _cat.activeToyTarget;
            const isCatnip = toy.toyId === "catnip_fish";
            _cat.activeToyTarget = null;
            const pushDir = _cat.facing >= 0 ? 1 : -1;
            const batAngle = (pushDir > 0 ? 0 : Math.PI) + (Math.random() - 0.5) * 1.1;
            const batSpd = 210 + Math.random() * 120;
            toy.vx = Math.cos(batAngle) * batSpd;
            toy.vy = Math.sin(batAngle) * batSpd;
            if (toy === _mouse) _mouse.dir = toy.vx >= 0 ? 1 : -1;
            if (isCatnip) {
              _cat.state = "happy";
              _cat.stateTimer = 1.4;
              _cat.happyJumpPhase = 0;
              spawnLocalSprite("heart", ACTOR_PAD_X + CAT_W_PX * 0.5 - 6, ACTOR_PAD_Y, -24, 1.3, 2);
              spawnLocalSprite("star", ACTOR_PAD_X + CAT_W_PX * 0.3, ACTOR_PAD_Y + 6, -20, 1.0, 2);
              pet.happiness = clamp(pet.happiness + 4, 0, 100);
            } else {
              _cat.state = "pounce";
              _cat.stateTimer = 0.85;
              spawnLocalSprite("star", ACTOR_PAD_X + CAT_W_PX * 0.5 - 6, ACTOR_PAD_Y + 6, -22, 0.9, 2);
              pet.happiness = clamp(pet.happiness + 1.5, 0, 100);
            }
            pet.energy = clamp(pet.energy - 0.8, 5, 100);
          } else if (!_laser) {
            chooseNextBehavior();
          }
        } else {
          if (Math.abs(dx) > 2) _cat.facing = dx >= 0 ? 1 : -1;
          _cat.x += (dx / dist) * speed * dt;
          _cat.y += (dy / dist) * speed * dt;
        }
      }
    } else if (_cat.state === "happy") {
      _cat.happyJumpPhase += dt * 7;
    } else if (_cat.state === "sleep") {
      if (Math.random() < dt * 0.55) {
        spawnLocalSprite("zzz", ACTOR_PAD_X + CAT_W_PX * 0.62, ACTOR_PAD_Y + 14, -15, 1.8, 2);
      }
    } else if (_cat.state === "eat") {
      if (Math.random() < dt * 1.1) {
        spawnLocalSprite("heart", ACTOR_PAD_X + CAT_W_PX * 0.5 - 6, ACTOR_PAD_Y + 2, -20, 1.1, 2);
      }
    }

    if (!_laser && !wandChasing) {
      _cat.stateTimer -= dt;
      if (_cat.stateTimer <= 0 && _cat.state !== "eat") {
        _cat.sleepingInBedId = null;
        _cat.sleepMultiplier = 1.0;
        chooseNextBehavior();
      }
    }
  }

  function toggleAvoidCenter() {
    const pet = getPet();
    pet.avoidCenter = !pet.avoidCenter;
    global.LexStorage.saveState(true);
    getUI().showToast(
      pet.avoidCenter
        ? "Mochi sẽ ưu tiên đi quanh viền & đáy màn hình."
        : "Mochi sẽ tự do dạo chơi toàn màn hình.",
      "info",
      2200
    );
  }

  function closeContextMenu() {
    if (_ctxMenuEl) _ctxMenuEl.classList.add("hidden");
  }

  function openContextMenu(clientX, clientY) {
    if (!_ctxMenuEl) return;
    const ui = getUI();
    const pet = getPet();
    const lvl = getLevelInfo(pet.xp).level;
    const hasLaser = pet.ownedToys.includes("laser_pointer");
    const nextMode = pet.mode === "stay" ? "roam" : "stay";
    const nextModeLabel = pet.mode === "stay" ? "Cho đi tự do" : "Bảo ngồi im";
    const sleepLabel = _cat.state === "sleep" ? "Đánh thức" : "Cho đi ngủ";

    _ctxMenuEl.innerHTML = `
      <div class="pet-ctx-header">${ui.escapeHtml(pet.name)} · Lv.${lvl}</div>
      <button type="button" class="pet-ctx-btn" data-ctx-act="mode">${ui.ico(nextMode === "stay" ? "pin" : "play")}<span>${nextModeLabel}</span></button>
      <button type="button" class="pet-ctx-btn" data-ctx-act="sleep">${ui.ico("clock")}<span>${sleepLabel}</span></button>
      ${hasLaser ? `<button type="button" class="pet-ctx-btn" data-ctx-act="laser">${ui.ico("target")}<span>Chiếu laser</span></button>` : ""}
      <button type="button" class="pet-ctx-btn" data-ctx-act="avoid">${ui.ico("maximize")}<span>Tránh khung học</span><span class="pet-ctx-tag ${pet.avoidCenter ? "on" : ""}">${pet.avoidCenter ? "Bật" : "Tắt"}</span></button>
      <div class="pet-ctx-sep"></div>
      <button type="button" class="pet-ctx-btn" data-ctx-act="hub">${ui.ico("cat")}<span>Cửa hàng &amp; Chăm sóc</span></button>`;

    _ctxMenuEl.classList.remove("hidden");
    const rect = _ctxMenuEl.getBoundingClientRect();
    const mx = clamp(Math.round(clientX), 8, Math.max(8, _vw - rect.width - 8));
    const my = clamp(Math.round(clientY), 8, Math.max(8, _vh - rect.height - 8));
    _ctxMenuEl.style.transform = `translate3d(${mx}px, ${my}px, 0)`;

    _ctxMenuEl.querySelectorAll("[data-ctx-act]").forEach((btn) => {
      btn.onclick = (ev) => {
        ev.stopPropagation();
        const act = btn.dataset.ctxAct;
        closeContextMenu();
        if (act === "mode") setCommandMode(nextMode);
        else if (act === "sleep") toggleSleepManual();
        else if (act === "laser") activateLaser();
        else if (act === "avoid") toggleAvoidCenter();
        else if (act === "hub") openPetHubModal("care");
      };
    });
  }

  function renderFrame() {
    if (!_catCtx || !_catCanvas) return;
    if ((window.innerWidth || 1280) !== _vw || (window.innerHeight || 720) !== _vh) {
      resizeCanvases();
    }
    const sprites = getSprites();
    const pet = getPet();
    const decorFrame = Math.floor(_cat.animTime * 1.8);

    // Only reconcile static props when dirty, decor frame ticks, or sleeping bed changes
    if (_propsDirty || decorFrame !== _lastDecorFrame || _cat.sleepingInBedId !== _lastSleepBedId) {
      _propsDirty = false;
      _lastDecorFrame = decorFrame;
      _lastSleepBedId = _cat.sleepingInBedId;
      syncPropActors(false, decorFrame);
    }
    syncToyActors(false);

    // Sync full-screen glowing laser dot
    if (_laserEl) {
      if (_laser) {
        _laserEl.classList.remove("hidden");
        _laserEl.style.transform = `translate3d(${Math.round(_laser.x)}px, ${Math.round(_laser.y)}px, 0)`;
      } else {
        _laserEl.classList.add("hidden");
      }
    }

    // ── Floating Draggable Cat Actor Canvas ─────────────────
    _catCtx.setTransform(_dpr, 0, 0, _dpr, 0, 0);
    _catCtx.clearRect(0, 0, ACTOR_CANVAS_W, ACTOR_CANVAS_H);
    _catCtx.imageSmoothingEnabled = false;

    const fCount = sprites.getAnimFrameCount ? sprites.getAnimFrameCount(_cat.state) : 8;
    const fpsMap = {
      idle: 5,
      walk: 10,
      run: 13,
      sleep: 2.5,
      eat: 6,
      groom: 6,
      happy: 9,
      pounce: 9,
      hungry: 3.5,
      grab: 7
    };
    const frameIdx = Math.floor(_cat.animTime * (fpsMap[_cat.state] || 5)) % fCount;
    const jumpOffset = _cat.state === "happy" ? Math.max(0, Math.round(Math.sin(_cat.happyJumpPhase) * 6)) : 0;
    const activeSleepSpot = _cat.sleepingInBedId
      ? _cachedStaticProps.find((p) => p.id === _cat.sleepingInBedId)
      : null;
    const sleepLift = activeSleepSpot ? (activeSleepSpot.kind === "house" ? 3 : 6) : 0;

    // Position the DOM actor accurately only when rounded coordinates change
    if (_actorEl) {
      const catTf = `translate3d(${Math.round(_cat.x)}px, ${Math.round(_cat.y)}px, 0)`;
      if (_cat.lastRenderedTransform !== catTf) {
        _cat.lastRenderedTransform = catTf;
        _actorEl.style.transform = catTf;
      }
    }

    // Soft paw shadow beneath Mochi anywhere on screen
    if (!_cat.sleepingInBedId && !_cat.isDragging) {
      const shadowW = _cat.state === "sleep" ? 44 : 36;
      _catCtx.fillStyle = "rgba(0,0,0,0.22)";
      _catCtx.fillRect(
        Math.round(ACTOR_PAD_X + (CAT_W_PX - shadowW) * 0.5),
        Math.round(ACTOR_PAD_Y + getGroundRow() * CAT_SCALE - 2),
        shadowW,
        4
      );
    }

    // Draw cat inside actor canvas at (ACTOR_PAD_X, ACTOR_PAD_Y - jumpOffset - sleepLift)
    sprites.drawCat(_catCtx, {
      breedId: pet.breed,
      anim: _cat.state,
      frameIdx,
      accessoryId: pet.equippedAccessory,
      x: ACTOR_PAD_X,
      y: ACTOR_PAD_Y - jumpOffset - sleepLift,
      scale: CAT_SCALE,
      flipX: _cat.facing < 0
    });

    // Draw house doorway facade or bed front rim OVER the sleeping cat!
    if (activeSleepSpot && sprites.drawBedFront) {
      const localBedX = ACTOR_PAD_X + (activeSleepSpot.x - _cat.x);
      const localBedY = ACTOR_PAD_Y + (activeSleepSpot.y - _cat.y);
      sprites.drawBedFront(_catCtx, activeSleepSpot.id, localBedX, localBedY, BED_SCALE);
    }

    // Active food bowl follows right beside Mochi even when perched up high!
    if (_foodBowl) {
      const food = sprites.getFood(_foodBowl.foodId);
      if (food) {
        const fw = food.grid[0].length * 2;
        const fh = food.grid.length * 2;
        const bx = _cat.facing >= 0
          ? ACTOR_PAD_X + CAT_W_PX - 12
          : ACTOR_PAD_X - fw + 12;
        const by = ACTOR_PAD_Y + getGroundRow() * CAT_SCALE - fh + 2;
        sprites.drawGrid(_catCtx, food.grid, food.palette, bx, by, 2, false);
      }
    }

    // Hungry fish thought bubble
    if (pet.hunger < 30 && _cat.state !== "eat" && _cat.state !== "sleep" && !_cat.isDragging) {
      const bob = Math.round(Math.sin(_cat.animTime * 4) * 2);
      const bx = Math.round(ACTOR_PAD_X + CAT_W_PX * 0.5 - 9);
      const by = Math.round(ACTOR_PAD_Y - 12 + bob);
      _catCtx.fillStyle = "rgba(15, 23, 42, 0.84)";
      _catCtx.fillRect(bx - 3, by - 3, 24, 18);
      _catCtx.strokeStyle = "rgba(255,255,255,0.45)";
      _catCtx.lineWidth = 1;
      _catCtx.strokeRect(bx - 2.5, by - 2.5, 23, 17);
      sprites.drawGrid(_catCtx, sprites.MICRO_SPRITES.fish.grid, sprites.MICRO_SPRITES.fish.palette, bx, by, 2, false);
    }

    // Floating particles inside actor canvas
    for (const pt of _particles) {
      const alpha = clamp(pt.life / pt.maxLife, 0, 1);
      _catCtx.save();
      _catCtx.globalAlpha = alpha;
      if (pt.kind === "sprite") {
        const sp = sprites.MICRO_SPRITES[pt.spriteKey];
        if (sp) sprites.drawGrid(_catCtx, sp.grid, sp.palette, pt.x, pt.y, pt.scale, false);
      } else {
        _catCtx.font = "800 13px system-ui, -apple-system, sans-serif";
        _catCtx.textAlign = "center";
        _catCtx.fillStyle = "rgba(0,0,0,0.65)";
        _catCtx.fillText(pt.text, Math.round(pt.x) + 1, Math.round(pt.y) + 1);
        _catCtx.fillStyle = pt.color;
        _catCtx.fillText(pt.text, Math.round(pt.x), Math.round(pt.y));
      }
      _catCtx.restore();
    }

    // Hover tooltip
    if (_tooltipEl && _cat.mouseHover && !_cat.isDragging) {
      const lvl = getLevelInfo(pet.xp).level;
      const modeLbl = pet.mode === "stay" ? "Ngồi im" : "Tự do";
      _tooltipEl.textContent = `${pet.name} (Lv.${lvl} · ${modeLbl}) · No ${Math.round(pet.hunger)}% · Vui ${Math.round(pet.happiness)}% · NL ${Math.round(pet.energy)}%`;
    }
  }

  function loop(ts) {
    if (!_lastFrameTs) _lastFrameTs = ts;
    const dt = Math.min(0.05, (ts - _lastFrameTs) / 1000);
    _lastFrameTs = ts;

    try {
      updateSimulation(dt);
      renderFrame();
    } catch (err) {
      console.error("[LexPet]", err);
    }
    _rafId = requestAnimationFrame(loop);
  }

  function startLoop() {
    if (_rafId != null) return;
    _lastFrameTs = 0;
    _rafId = requestAnimationFrame(loop);
  }

  function stopLoop() {
    if (_rafId != null) {
      cancelAnimationFrame(_rafId);
      _rafId = null;
    }
  }

  function resizeCanvases() {
    _vw = window.innerWidth || 1280;
    _vh = window.innerHeight || 720;
    _dpr = Math.min(2, window.devicePixelRatio || 1);

    if (_catCanvas && _catCtx) {
      _catCanvas.width = Math.round(ACTOR_CANVAS_W * _dpr);
      _catCanvas.height = Math.round(ACTOR_CANVAS_H * _dpr);
      _catCanvas.style.width = `${ACTOR_CANVAS_W}px`;
      _catCanvas.style.height = `${ACTOR_CANVAS_H}px`;
      _catCtx.setTransform(_dpr, 0, 0, _dpr, 0, 0);
      _catCtx.imageSmoothingEnabled = false;
    }

    syncPositionFromMode();
    markPropsDirty();
    syncPropActors(true, Math.floor(_cat.animTime * 1.8));
    closeContextMenu();
  }

  // ── 4-Tab Care & Shop Modal ───────────────────────────────
  function renderStatBar(label, value, colorClass) {
    const pct = clamp(Math.round(value), 0, 100);
    const lowCls = pct < 30 ? "low" : colorClass;
    return `
      <div class="pet-bar-row">
        <div class="pet-bar-meta">
          <span>${label}</span>
          <strong>${pct}%</strong>
        </div>
        <div class="pet-bar-track">
          <div class="pet-bar-fill ${lowCls}" style="width:${pct}%"></div>
        </div>
      </div>`;
  }

  function buildModalHtml() {
    const ui = getUI();
    const sp = getSprites();
    const pet = getPet();
    const lvl = getLevelInfo(pet.xp);
    const previewUrl = sp.renderCatPreviewDataUrl(pet.breed, pet.equippedAccessory, 3, pet.hunger < 30 ? "hungry" : "idle");

    let paneHtml = "";

    if (_modalTab === "care") {
      const ownedFoods = sp.FOODS.filter((f) => (Number(pet.inventory[f.id]) || 0) > 0);
      const bagHtml = ownedFoods.length
        ? `<div class="pet-item-grid">
            ${ownedFoods.map((f) => {
              const qty = Math.floor(Number(pet.inventory[f.id]) || 0);
              const img = sp.renderToDataUrl(f.grid, f.palette, 4);
              return `
                <div class="pet-item-card">
                  <img class="pet-pixel-img" src="${img}" alt="${ui.escapeHtml(f.name)}" />
                  <div class="pet-item-info">
                    <div class="pet-item-name">${ui.escapeHtml(f.name)} <span class="pet-qty-badge">x${qty}</span></div>
                    <div class="pet-item-sub">+${f.hunger} no · +${f.happiness} vui${f.energy ? ` · +${f.energy} NL` : ""}</div>
                  </div>
                  <button type="button" class="btn btn-primary btn-sm" data-pet-feed="${f.id}">Cho ăn</button>
                </div>`;
            }).join("")}
          </div>`
        : `<p class="pet-empty-note">Túi đồ ăn đang trống. Hãy qua tab <strong>Thức ăn</strong> để mua thêm bằng Xu cá nhé!</p>`;

      paneHtml = `
        <div class="pet-care-top">
          <div class="pet-preview-card">
            <img class="pet-pixel-img pet-pixel-hero" src="${previewUrl}" alt="${ui.escapeHtml(pet.name)}" />
            <div class="pet-lvl-pill">Lv.${lvl.level}</div>
            <div class="pet-xp-track" title="XP: ${lvl.curXp}/${lvl.nextXp}">
              <div class="pet-xp-fill" style="width:${lvl.pct}%"></div>
            </div>
          </div>
          <div class="pet-care-stats">
            <div class="pet-name-row">
              <input id="pet-name-input" type="text" class="text-input" maxlength="24" value="${ui.escapeHtml(pet.name)}" placeholder="Tên mèo" />
              <span class="pet-mood-text">${ui.escapeHtml(getMoodLabel(pet))}</span>
            </div>
            <div class="pet-stat-bars">
              ${renderStatBar("Độ no", pet.hunger, "hunger")}
              ${renderStatBar("Vui vẻ", pet.happiness, "happy")}
              ${renderStatBar("Năng lượng", pet.energy, "energy")}
            </div>
            <div class="pet-quick-actions">
              <button type="button" id="btn-pet-stroke" class="btn btn-soft-primary btn-sm">${ui.ico("heart")}<span>Vuốt ve</span></button>
              <button type="button" id="btn-pet-sleep" class="btn btn-outline btn-sm">${ui.ico("clock")}<span>${_cat.state === "sleep" ? "Đánh thức" : "Đi ngủ"}</span></button>
              <div class="pet-mode-seg" role="group" aria-label="Lệnh cho mèo">
                <button type="button" class="pet-mode-btn ${pet.mode === "roam" ? "active" : ""}" data-pet-mode="roam">Tự do</button>
                <button type="button" class="pet-mode-btn ${pet.mode === "stay" ? "active" : ""}" data-pet-mode="stay">Ngồi im</button>
              </div>
              <button type="button" id="btn-pet-avoid-center" class="btn ${pet.avoidCenter ? "btn-soft-primary" : "btn-outline"} btn-sm">${ui.ico("maximize")}<span>Tránh khung học</span></button>
              <button type="button" id="btn-pet-toggle-visible" class="btn btn-ghost-subtle btn-sm">${pet.enabled ? "Ẩn mèo" : "Hiện mèo"}</button>
            </div>
          </div>
        </div>
        <div class="pet-section-heading">Túi đồ ăn hiện có</div>
        ${bagHtml}
        <p class="pet-reward-hint">Mẹo: <strong>Chuột phải vào Mochi</strong> để mở menu lệnh nhanh (Ngồi im, Đi ngủ, Laser, Tránh khung học) hoặc kéo thả bé vào nhà/đệm và đồ chơi!</p>`;
    } else if (_modalTab === "food") {
      paneHtml = `
        <div class="pet-item-grid">
          ${sp.FOODS.map((f) => {
            const qty = Math.floor(Number(pet.inventory[f.id]) || 0);
            const img = sp.renderToDataUrl(f.grid, f.palette, 4);
            const canAfford = pet.coins >= f.price;
            return `
              <div class="pet-item-card pet-shop-card">
                <img class="pet-pixel-img" src="${img}" alt="${ui.escapeHtml(f.name)}" />
                <div class="pet-item-info">
                  <div class="pet-item-name">${ui.escapeHtml(f.name)} ${qty > 0 ? `<span class="pet-qty-badge">x${qty}</span>` : ""}</div>
                  <div class="pet-item-sub">+${f.hunger} no · +${f.happiness} vui${f.energy ? ` · +${f.energy} NL` : ""} · +${f.xp} XP</div>
                  <div class="pet-item-desc">${ui.escapeHtml(f.desc)}</div>
                </div>
                <div class="pet-item-btns">
                  <button type="button" class="btn btn-primary btn-sm" data-pet-buy-food="${f.id}" ${canAfford ? "" : "disabled"}>${f.price} xu</button>
                  ${qty > 0 ? `<button type="button" class="btn btn-outline btn-sm" data-pet-feed="${f.id}">Cho ăn</button>` : ""}
                </div>
              </div>`;
          }).join("")}
        </div>`;
    } else if (_modalTab === "toys") {
      const renderToyCard = (t) => {
        const owned = pet.ownedToys.includes(t.id);
        const placed = pet.placedToys.includes(t.id);
        const scale = t.grid[0].length > 26 ? 2 : (t.grid[0].length > 16 ? 2 : 3);
        const img = sp.renderToDataUrl(t.grid, t.palette, scale);
        const canAfford = pet.coins >= t.price;
        let actionHtml = "";
        if (!owned) {
          actionHtml = `<button type="button" class="btn btn-primary btn-sm" data-pet-buy-toy="${t.id}" ${canAfford ? "" : "disabled"}>${t.price} xu</button>`;
        } else if (t.kind === "laser") {
          actionHtml = `<button type="button" class="btn btn-success btn-sm" data-pet-laser="1">Chiếu laser</button>`;
        } else {
          actionHtml = `<button type="button" class="btn ${placed ? "btn-outline" : "btn-soft-primary"} btn-sm" data-pet-place-toy="${t.id}">${placed ? "Cất đi" : "Đặt ra sàn"}</button>`;
        }
        return `
          <div class="pet-item-card pet-shop-card ${placed ? "active" : ""}">
            <img class="pet-pixel-img" src="${img}" alt="${ui.escapeHtml(t.name)}" />
            <div class="pet-item-info">
              <div class="pet-item-name">${ui.escapeHtml(t.name)} ${placed ? `<span class="pet-qty-badge on">Đang đặt</span>` : ""}</div>
              <div class="pet-item-desc">${ui.escapeHtml(t.desc)}</div>
            </div>
            <div class="pet-item-btns">${actionHtml}</div>
          </div>`;
      };
      const hasCustomPos = pet.propPositions && Object.keys(pet.propPositions).length > 0;
      const playToys = sp.TOYS.filter((t) => ["ball", "mouse", "scratch", "laser"].includes(t.kind));
      paneHtml = `
        <div class="pet-floor-toolbar">
          <span class="pet-reward-hint" style="margin:0;">Đang trưng bày trên sàn: <strong>${pet.placedToys.length} / ${MAX_PLACED_ITEMS}</strong> món</span>
          <div class="pet-floor-toolbar-btns">
            <button type="button" class="btn btn-soft-primary btn-sm" data-pet-place-all="1">Đặt tất cả ra sàn</button>
            ${hasCustomPos ? `<button type="button" class="btn btn-outline btn-sm" data-pet-reset-layout="1">Xếp lại mặc định</button>` : ""}
            <button type="button" class="btn btn-outline btn-sm" data-pet-clear-all="1">Cất tất cả</button>
          </div>
        </div>
        <div class="pet-item-grid">${playToys.map(renderToyCard).join("")}</div>
        <p class="pet-reward-hint">Mẹo: <strong>Kéo Mochi thả vào đồ chơi</strong> để bé chơi ngay · <strong>Giữ &amp; vẫy cần câu lông vũ</strong> để Mochi đuổi theo khắp màn · <strong>Ném cuộn len/cá/chuột</strong> để bé vồ · <strong>Tia laser</strong> chạy khắp màn (giữ <code>Shift</code> để tự rê bằng chuột).</p>`;
    } else if (_modalTab === "decor") {
      const renderPropCard = (t) => {
        const owned = pet.ownedToys.includes(t.id);
        const placed = pet.placedToys.includes(t.id);
        const img = sp.renderToDataUrl(t.grid, t.palette, 2);
        const canAfford = pet.coins >= t.price;
        const actionHtml = !owned
          ? `<button type="button" class="btn btn-primary btn-sm" data-pet-buy-toy="${t.id}" ${canAfford ? "" : "disabled"}>${t.price} xu</button>`
          : `<button type="button" class="btn ${placed ? "btn-outline" : "btn-soft-primary"} btn-sm" data-pet-place-toy="${t.id}">${placed ? "Cất đi" : "Đặt ra sàn"}</button>`;
        return `
          <div class="pet-item-card pet-shop-card ${placed ? "active" : ""}">
            <img class="pet-pixel-img" src="${img}" alt="${ui.escapeHtml(t.name)}" />
            <div class="pet-item-info">
              <div class="pet-item-name">${ui.escapeHtml(t.name)} ${placed ? `<span class="pet-qty-badge on">Đang đặt</span>` : ""}</div>
              <div class="pet-item-desc">${ui.escapeHtml(t.desc)}</div>
            </div>
            <div class="pet-item-btns">${actionHtml}</div>
          </div>`;
      };
      const housesAndBeds = sp.TOYS.filter((t) => t.kind === "house" || t.kind === "bed");
      const decors = sp.TOYS.filter((t) => t.kind === "decor");
      paneHtml = `
        <div class="pet-floor-toolbar">
          <span class="pet-reward-hint" style="margin:0;">Đang trưng bày: <strong>${pet.placedToys.length} / ${MAX_PLACED_ITEMS}</strong> món · Kéo thả trực tiếp mọi món đồ tới bất kỳ đâu trên màn hình!</span>
          <div class="pet-floor-toolbar-btns">
            <button type="button" class="btn btn-soft-primary btn-sm" data-pet-place-all="1">Đặt tất cả ra sàn</button>
            <button type="button" class="btn btn-outline btn-sm" data-pet-reset-layout="1">Xếp lại mặc định</button>
            <button type="button" class="btn btn-outline btn-sm" data-pet-clear-all="1">Cất tất cả</button>
          </div>
        </div>
        <div class="pet-section-heading">Nhà nhỏ &amp; Đệm ngủ cho Mochi</div>
        <div class="pet-item-grid">${housesAndBeds.map(renderPropCard).join("")}</div>
        <div class="pet-section-heading" style="margin-top:12px;">Trang trí Giáng Sinh, Halloween, Quà &amp; Đèn</div>
        <div class="pet-item-grid">${decors.map(renderPropCard).join("")}</div>
        <p class="pet-reward-hint">Mẹo: Kéo gần mép dưới màn hình để đồ tự hít xuống sàn (nhà/đệm đặt dưới sàn Mochi sẽ tự chui vào ngủ khi buồn ngủ, có cả hai sẽ chọn ngẫu nhiên).</p>`;
    } else {
      const breedCards = sp.BREEDS.map((b) => {
        const owned = pet.ownedBreeds.includes(b.id);
        const equipped = pet.breed === b.id;
        const img = sp.renderCatPreviewDataUrl(b.id, pet.equippedAccessory, 3, "idle");
        const canAfford = pet.coins >= b.price;
        return `
          <div class="pet-item-card pet-shop-card ${equipped ? "active" : ""}">
            <img class="pet-pixel-img" src="${img}" alt="${ui.escapeHtml(b.name)}" />
            <div class="pet-item-info">
              <div class="pet-item-name">${ui.escapeHtml(b.name)}</div>
              <div class="pet-item-desc">${ui.escapeHtml(b.desc)}</div>
            </div>
            <button type="button" class="btn ${equipped ? "btn-outline" : owned ? "btn-soft-primary" : "btn-primary"} btn-sm" data-pet-breed="${b.id}" ${!owned && !canAfford ? "disabled" : ""}>
              ${equipped ? "Đang chọn" : owned ? "Chọn" : `${b.price} xu`}
            </button>
          </div>`;
      }).join("");

      const accCards = sp.ACCESSORIES.map((a) => {
        const owned = pet.ownedAccessories.includes(a.id);
        const equipped = pet.equippedAccessory === a.id;
        const img = sp.renderCatPreviewDataUrl(pet.breed, a.id, 3, "idle");
        const canAfford = pet.coins >= a.price;
        return `
          <div class="pet-item-card pet-shop-card ${equipped ? "active" : ""}">
            <img class="pet-pixel-img" src="${img}" alt="${ui.escapeHtml(a.name)}" />
            <div class="pet-item-info">
              <div class="pet-item-name">${ui.escapeHtml(a.name)}</div>
              <div class="pet-item-desc">${ui.escapeHtml(a.desc)}</div>
            </div>
            <button type="button" class="btn ${equipped ? "btn-outline" : owned ? "btn-soft-primary" : "btn-primary"} btn-sm" data-pet-acc="${a.id}" ${!owned && !canAfford ? "disabled" : ""}>
              ${equipped ? "Tháo" : owned ? "Đeo" : `${a.price} xu`}
            </button>
          </div>`;
      }).join("");

      paneHtml = `
        <div class="pet-section-heading">Giống mèo (Đổi màu lông)</div>
        <div class="pet-item-grid">${breedCards}</div>
        <div class="pet-section-heading" style="margin-top:12px;">Phụ kiện đeo cho mèo</div>
        <div class="pet-item-grid">${accCards}</div>`;
    }

    return `
      <div class="pet-hub-header">
        <div class="modal-tabs" id="pet-hub-tabs" role="tablist">
          <button type="button" class="modal-tab-btn ${_modalTab === "care" ? "active" : ""}" data-pet-tab="care">Chăm sóc</button>
          <button type="button" class="modal-tab-btn ${_modalTab === "food" ? "active" : ""}" data-pet-tab="food">Thức ăn</button>
          <button type="button" class="modal-tab-btn ${_modalTab === "toys" ? "active" : ""}" data-pet-tab="toys">Đồ chơi</button>
          <button type="button" class="modal-tab-btn ${_modalTab === "decor" ? "active" : ""}" data-pet-tab="decor">Nhà &amp; Trang trí</button>
          <button type="button" class="modal-tab-btn ${_modalTab === "style" ? "active" : ""}" data-pet-tab="style">Giống &amp; Đồ</button>
        </div>
        <div class="pet-coin-badge">${ui.ico("fish")}<span>${Math.floor(pet.coins || 0)} Xu cá</span></div>
      </div>
      <div class="pet-hub-body">${paneHtml}</div>`;
  }

  function wireModalEvents() {
    const body = document.getElementById("modal-body");
    if (!body) return;

    body.querySelectorAll("[data-pet-tab]").forEach((btn) => {
      btn.onclick = () => {
        _modalTab = btn.dataset.petTab;
        renderModalContent();
      };
    });

    const nameInp = body.querySelector("#pet-name-input");
    if (nameInp) {
      nameInp.onchange = () => {
        const pet = getPet();
        const clean = nameInp.value.trim().slice(0, 24) || "Mochi";
        pet.name = clean;
        nameInp.value = clean;
        renderHeaderPill();
        global.LexStorage.saveState(true);
      };
    }

    const strokeBtn = body.querySelector("#btn-pet-stroke");
    if (strokeBtn) {
      strokeBtn.onclick = () => {
        petTheCat(false);
        renderModalContent();
      };
    }

    const sleepBtn = body.querySelector("#btn-pet-sleep");
    if (sleepBtn) {
      sleepBtn.onclick = () => {
        toggleSleepManual();
        renderModalContent();
      };
    }

    const avoidBtn = body.querySelector("#btn-pet-avoid-center");
    if (avoidBtn) {
      avoidBtn.onclick = () => {
        toggleAvoidCenter();
        renderModalContent();
      };
    }

    const visBtn = body.querySelector("#btn-pet-toggle-visible");
    if (visBtn) {
      visBtn.onclick = () => {
        const pet = getPet();
        pet.enabled = !pet.enabled;
        updateStageVisibility();
        global.LexStorage.saveState(true);
        renderModalContent();
      };
    }

    body.querySelectorAll("[data-pet-mode]").forEach((btn) => {
      btn.onclick = () => {
        setCommandMode(btn.dataset.petMode);
        renderModalContent();
      };
    });

    body.querySelectorAll("[data-pet-feed]").forEach((btn) => {
      btn.onclick = () => {
        feedCat(btn.dataset.petFeed);
        renderModalContent();
      };
    });

    body.querySelectorAll("[data-pet-buy-food]").forEach((btn) => {
      btn.onclick = () => {
        buyFood(btn.dataset.petBuyFood);
        renderModalContent();
      };
    });

    body.querySelectorAll("[data-pet-buy-toy]").forEach((btn) => {
      btn.onclick = () => {
        buyToy(btn.dataset.petBuyToy);
        renderModalContent();
      };
    });

    body.querySelectorAll("[data-pet-place-toy]").forEach((btn) => {
      btn.onclick = () => {
        togglePlaceToy(btn.dataset.petPlaceToy);
        renderModalContent();
      };
    });

    body.querySelectorAll("[data-pet-place-all]").forEach((btn) => {
      btn.onclick = () => {
        placeAllOwnedToys();
        renderModalContent();
      };
    });

    body.querySelectorAll("[data-pet-clear-all]").forEach((btn) => {
      btn.onclick = () => {
        clearPlacedToys();
        renderModalContent();
      };
    });

    body.querySelectorAll("[data-pet-reset-layout]").forEach((btn) => {
      btn.onclick = () => {
        resetPropPositions();
        renderModalContent();
      };
    });

    body.querySelectorAll("[data-pet-laser]").forEach((btn) => {
      btn.onclick = () => activateLaser();
    });

    body.querySelectorAll("[data-pet-breed]").forEach((btn) => {
      btn.onclick = () => {
        buyOrSelectBreed(btn.dataset.petBreed);
        renderModalContent();
      };
    });

    body.querySelectorAll("[data-pet-acc]").forEach((btn) => {
      btn.onclick = () => {
        buyOrEquipAccessory(btn.dataset.petAcc);
        renderModalContent();
      };
    });
  }

  function renderModalContent() {
    const body = document.getElementById("modal-body");
    if (!body) return;
    body.innerHTML = buildModalHtml();
    wireModalEvents();
  }

  function openPetHubModal(initialTab = "care") {
    tickNeeds(false);
    _modalTab = ["care", "food", "toys", "decor", "style"].includes(initialTab) ? initialTab : "care";
    _modalOpen = true;
    const pet = getPet();
    getUI().openModal({
      title: `Mèo cưng — ${pet.name}`,
      icon: "cat",
      wide: true,
      bodyHtml: buildModalHtml(),
      actions: [{ label: "Đóng", cls: "btn-outline", onClick: () => { _modalOpen = false; } }]
    });
    wireModalEvents();
  }

  // ── Pointer Drag-and-Drop on Cat Actor ────────────────────
  function wireActorEvents() {
    if (!_actorEl) return;

    _actorEl.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      e.stopPropagation();
      _cat.pointerDown = true;
      _cat.isDragging = false;
      _cat.dragStartPX = e.clientX;
      _cat.dragStartPY = e.clientY;
      _cat.dragStartCX = _cat.x;
      _cat.dragStartCY = _cat.y;
      try { _actorEl.setPointerCapture(e.pointerId); } catch (_) {}
    });

    _actorEl.addEventListener("pointermove", (e) => {
      if (!_cat.pointerDown) return;
      const dx = e.clientX - _cat.dragStartPX;
      const dy = e.clientY - _cat.dragStartPY;
      if (!_cat.isDragging && Math.hypot(dx, dy) > 6) {
        _cat.isDragging = true;
        _cat.sleepingInBedId = null;
        _cat.sleepMultiplier = 1.0;
        _cat.pendingAction = null;
        _cat.activeToyTarget = null;
        _cat.targetX = null;
        _cat.targetY = null;
        _cat.state = "grab";
        _cat.vy = 0;
        _actorEl.classList.add("dragging");
        if (_tooltipEl) _tooltipEl.classList.add("hidden");
      }
      if (_cat.isDragging) {
        _cat.x = clamp(_cat.dragStartCX + dx, 8, Math.max(8, _vw - CAT_W_PX - 8));
        _cat.y = clamp(_cat.dragStartCY + dy, 8, Math.max(8, _vh - CAT_H_PX - 6));
        const hitSpot = findDropSleepSpot(_cat.x, _cat.y);
        const hitToy = hitSpot ? null : findDropToy(_cat.x, _cat.y);
        highlightDropTarget(hitSpot ? hitSpot.id : (hitToy ? hitToy.id : null));
      }
    });

    const endDrag = (e) => {
      if (!_cat.pointerDown) return;
      _cat.pointerDown = false;
      try { _actorEl.releasePointerCapture(e.pointerId); } catch (_) {}
      _actorEl.classList.remove("dragging");
      highlightDropTarget(null);

      if (_cat.isDragging) {
        _cat.isDragging = false;
        _cat.justDraggedAt = Date.now();
        const dropSpot = findDropSleepSpot(_cat.x, _cat.y);
        if (dropSpot) {
          tuckCatIntoSleepSpot(dropSpot);
          return;
        }
        const dropToy = findDropToy(_cat.x, _cat.y);
        if (dropToy) {
          playWithDroppedToy(dropToy);
          return;
        }
        const pet = getPet();
        const floorTop = getFloorCatTop();
        if (pet.mode === "stay") {
          pet.stayX = Math.round(_cat.x);
          pet.stayY = Math.round(_cat.y);
          _cat.state = "idle";
          _cat.stateTimer = 4.0;
          _cat.vy = 0;
          global.LexStorage.saveState(true);
        } else {
          _cat.vy = 0;
          _cat.targetX = null;
          _cat.targetY = null;
          _cat.state = "idle";
          _cat.stateTimer = 2.0;
        }
      } else {
        petTheCat(false);
      }
    };

    _actorEl.addEventListener("pointerup", endDrag);
    _actorEl.addEventListener("pointercancel", endDrag);

    _actorEl.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      e.stopPropagation();
      openContextMenu(e.clientX, e.clientY);
    });

    _actorEl.addEventListener("dblclick", (e) => {
      e.stopPropagation();
      if (Date.now() - _cat.justDraggedAt < 350) return;
      openPetHubModal("care");
    });

    _actorEl.addEventListener("mouseenter", () => {
      _cat.mouseHover = true;
      if (_tooltipEl && !_cat.isDragging) _tooltipEl.classList.remove("hidden");
    });

    _actorEl.addEventListener("mouseleave", () => {
      _cat.mouseHover = false;
      if (_tooltipEl) _tooltipEl.classList.add("hidden");
    });
  }

  // ── Lifecycle ─────────────────────────────────────────────
  function syncFromState() {
    if (!_initialized) return;
    tickNeeds(false);
    markPropsDirty();
    syncFloorToys();
    syncPositionFromMode();
    renderHeaderPill();
    updateStageVisibility();
  }

  function init() {
    if (_initialized) {
      syncFromState();
      return;
    }
    _propsLayerEl = document.getElementById("pet-props-layer");
    _actorEl = document.getElementById("pet-cat-actor");
    _catCanvas = document.getElementById("pet-cat-canvas");
    _tooltipEl = document.getElementById("pet-tooltip");
    _laserEl = document.getElementById("pet-laser-dot");
    _ctxMenuEl = document.getElementById("pet-context-menu");
    if (!_propsLayerEl || !_actorEl || !_catCanvas || !getSprites()) return;

    window.addEventListener("pointermove", (e) => {
      _pointer.x = e.clientX;
      _pointer.y = e.clientY;
      _pointer.shift = !!e.shiftKey;
    }, { passive: true });
    window.addEventListener("pointerdown", (e) => {
      if (_ctxMenuEl && !_ctxMenuEl.classList.contains("hidden") && !_ctxMenuEl.contains(e.target)) {
        closeContextMenu();
      }
    }, { passive: true });
    window.addEventListener("keydown", (e) => {
      if (e.key === "Shift") _pointer.shift = true;
      else if (e.key === "Escape") closeContextMenu();
    }, { passive: true });
    window.addEventListener("keyup", (e) => {
      if (e.key === "Shift") _pointer.shift = false;
    }, { passive: true });
    window.addEventListener("blur", () => {
      _pointer.shift = false;
      closeContextMenu();
    });

    _catCtx = _catCanvas.getContext("2d");
    _initialized = true;

    resizeCanvases();
    const pet = getPet();
    if (pet.mode === "stay" && pet.stayX !== null && pet.stayY !== null) {
      syncPositionFromMode();
    } else {
      const bounds = getRoamBounds();
      _cat.x = clamp(Math.round(_vw * 0.28), bounds.minX, bounds.maxX);
      _cat.y = getFloorCatTop();
    }

    wireActorEvents();

    window.addEventListener("resize", () => {
      resizeCanvases();
      syncFloorToys();
    });

    document.addEventListener("visibilitychange", () => {
      if (document.hidden) stopLoop();
      else {
        tickNeeds(false);
        updateStageVisibility();
      }
    });

    const obs = new MutationObserver(() => updateStageVisibility());
    obs.observe(document.body, { attributes: true, attributeFilter: ["class"] });

    const modalBackdrop = document.getElementById("modal-backdrop");
    if (modalBackdrop) {
      const mObs = new MutationObserver(() => {
        if (modalBackdrop.classList.contains("hidden")) _modalOpen = false;
      });
      mObs.observe(modalBackdrop, { attributes: true, attributeFilter: ["class"] });
    }

    tickNeeds(true);
    markPropsDirty();
    syncFloorToys();
    syncPropActors(true, 0);
    renderHeaderPill();
    updateStageVisibility();

    _tickTimer = setInterval(() => {
      tickNeeds(true);
      if (_modalOpen && _modalTab === "care") renderModalContent();
    }, 30000);
  }

  global.LexPet = {
    init,
    syncFromState,
    onStudySessionComplete,
    openPetHubModal,
    placeAllOwnedToys,
    resetPropPositions,
    renderHeaderPill
  };
})(window);
