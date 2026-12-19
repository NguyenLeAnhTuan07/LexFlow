/**
 * pet_sprites.js — High-Res 36x32 Articulated Pixel-Art Cat Sprite Engine
 * Procedural integer pixel buffers with 4-connected 1px outline pass, 3-tone shading,
 * breed-specific fur markings, 9 fluid 6-8 frame animations, layered beds,
 * rotating toys, and offscreen canvas caching for crisp 60fps rendering.
 */
(function (global) {
  "use strict";

  const CAT_W = 36;
  const CAT_H = 32;
  const CAT_GROUND_ROW = 29; // exact bottom row of paw outlines across all grounded poses

  const ANIM_FRAME_COUNTS = {
    idle: 8,
    walk: 8,
    run: 8,
    sleep: 8,
    eat: 6,
    groom: 8,
    happy: 8,
    pounce: 8,
    hungry: 6,
    grab: 6
  };

  // Back-compat array lengths for code inspecting CAT_ANIMATIONS[anim].length
  const CAT_ANIMATIONS = {};
  Object.keys(ANIM_FRAME_COUNTS).forEach((k) => {
    CAT_ANIMATIONS[k] = new Array(ANIM_FRAME_COUNTS[k]).fill(null);
  });

  // Tokens:
  // o = outline, b = primary fur, h = soft top highlight, s = fur shadow/stripe,
  // d = deep shadow (far-side legs), l = cream/white belly/muzzle/socks,
  // p = pink inner ear/nose, k = rosy cheek blush, e = dark pupil,
  // i = eye iris, w = eye white sparkle, c = secondary patch (calico/siamese/tuxedo)
  const BREEDS = [
    {
      id: "orange",
      name: "Mèo Cam Mướp",
      price: 0,
      desc: "Quốc dân thân thiện, mê cá khô.",
      palette: {
        o: "#3a2114",
        b: "#f59e42",
        h: "#fbc275",
        s: "#d97724",
        d: "#b85f19",
        l: "#fff3e0",
        p: "#f48fb1",
        k: "#f9a8d4",
        e: "#24140e",
        i: "#78350f",
        w: "#ffffff",
        c: "#c25e18"
      }
    },
    {
      id: "tuxedo",
      name: "Mèo Tuxedo",
      price: 80,
      desc: "Lịch lãm vest đen sơ mi trắng.",
      palette: {
        o: "#0d1016",
        b: "#2d3340",
        h: "#4b5568",
        s: "#1f242e",
        d: "#161a22",
        l: "#f8fafc",
        p: "#f49cb3",
        k: "#f9a8d4",
        e: "#0f172a",
        i: "#22c55e",
        w: "#ffffff",
        c: "#f8fafc"
      }
    },
    {
      id: "white",
      name: "Mèo Tuyết",
      price: 100,
      desc: "Trắng muốt nhẹ nhàng như bông.",
      palette: {
        o: "#4d5566",
        b: "#f8fafc",
        h: "#ffffff",
        s: "#d8e2ef",
        d: "#bcc8db",
        l: "#ffffff",
        p: "#f7a8be",
        k: "#fbcfe8",
        e: "#1e3a8a",
        i: "#3b82f6",
        w: "#ffffff",
        c: "#e2e8f0"
      }
    },
    {
      id: "grey",
      name: "Mèo Anh Lông Ngắn",
      price: 120,
      desc: "Má phúng phính, dáng cực chill.",
      palette: {
        o: "#232a36",
        b: "#8a97ab",
        h: "#b0bccf",
        s: "#68758a",
        d: "#525e72",
        l: "#dce4ef",
        p: "#e89cb0",
        k: "#f5b8c9",
        e: "#2b1c0e",
        i: "#f59e0b",
        w: "#ffffff",
        c: "#606d82"
      }
    },
    {
      id: "calico",
      name: "Mèo Tam Thể",
      price: 150,
      desc: "Mang lại may mắn khi ôn SRS.",
      palette: {
        o: "#2c211a",
        b: "#fff8f0",
        h: "#ffffff",
        s: "#ea8531",
        d: "#d9cdb8",
        l: "#ffffff",
        p: "#f48fb1",
        k: "#fbcfe8",
        e: "#24140e",
        i: "#b45309",
        w: "#ffffff",
        c: "#3a312c"
      }
    },
    {
      id: "siamese",
      name: "Mèo Xiêm",
      price: 180,
      desc: "Tai sẫm, mắt xanh ngọc cực sang.",
      palette: {
        o: "#2c1e16",
        b: "#f0e3cf",
        h: "#faf3e8",
        s: "#d9c4a6",
        d: "#a68a6c",
        l: "#fcf7f0",
        p: "#d89aa7",
        k: "#f5b8c9",
        e: "#0c4a6e",
        i: "#0ea5e9",
        w: "#ffffff",
        c: "#5e4332"
      }
    }
  ];

  // ── Integer Pixel Buffer ──────────────────────────────────
  class PixelBuf {
    constructor(w, h) {
      this.w = w;
      this.h = h;
      this.data = new Array(w * h).fill(null);
    }

    inBounds(x, y) {
      return x >= 0 && y >= 0 && x < this.w && y < this.h;
    }

    set(x, y, tok) {
      const ix = Math.round(x);
      const iy = Math.round(y);
      if (this.inBounds(ix, iy)) this.data[iy * this.w + ix] = tok;
    }

    get(x, y) {
      const ix = Math.round(x);
      const iy = Math.round(y);
      if (!this.inBounds(ix, iy)) return null;
      return this.data[iy * this.w + ix];
    }

    fillRect(x, y, w, h, tok) {
      const x0 = Math.round(x);
      const y0 = Math.round(y);
      const x1 = Math.round(x + w);
      const y1 = Math.round(y + h);
      for (let py = y0; py < y1; py++) {
        for (let px = x0; px < x1; px++) {
          if (this.inBounds(px, py)) this.data[py * this.w + px] = tok;
        }
      }
    }

    fillEllipse(cx, cy, rx, ry, tok) {
      if (rx <= 0 || ry <= 0) return;
      const x0 = Math.floor(cx - rx - 0.5);
      const x1 = Math.ceil(cx + rx + 0.5);
      const y0 = Math.floor(cy - ry - 0.5);
      const y1 = Math.ceil(cy + ry + 0.5);
      const rx2 = rx * rx;
      const ry2 = ry * ry;
      for (let py = y0; py <= y1; py++) {
        for (let px = x0; px <= x1; px++) {
          if (!this.inBounds(px, py)) continue;
          const dx = px + 0.5 - cx;
          const dy = py + 0.5 - cy;
          if ((dx * dx) / rx2 + (dy * dy) / ry2 <= 1.0) {
            this.data[py * this.w + px] = tok;
          }
        }
      }
    }

    fillCircle(cx, cy, r, tok) {
      this.fillEllipse(cx, cy, r, r, tok);
    }

    drawThickLine(x0, y0, x1, y1, radius, tok) {
      const dx = x1 - x0;
      const dy = y1 - y0;
      const dist = Math.hypot(dx, dy);
      const steps = Math.max(1, Math.ceil(dist * 2));
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const px = x0 + dx * t;
        const py = y0 + dy * t;
        this.fillCircle(px, py, radius, tok);
      }
    }

    fillTriangle(x0, y0, x1, y1, x2, y2, tok) {
      const minX = Math.max(0, Math.floor(Math.min(x0, x1, x2)));
      const maxX = Math.min(this.w - 1, Math.ceil(Math.max(x0, x1, x2)));
      const minY = Math.max(0, Math.floor(Math.min(y0, y1, y2)));
      const maxY = Math.min(this.h - 1, Math.ceil(Math.max(y0, y1, y2)));
      const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
      if (Math.abs(area) < 0.001) return;
      const sign = area > 0 ? 1 : -1;
      for (let py = minY; py <= maxY; py++) {
        for (let px = minX; px <= maxX; px++) {
          const sx = px + 0.5;
          const sy = py + 0.5;
          const e0 = ((x1 - x0) * (sy - y0) - (y1 - y0) * (sx - x0)) * sign;
          const e1 = ((x2 - x1) * (sy - y1) - (y2 - y1) * (sx - x1)) * sign;
          const e2 = ((x0 - x2) * (sy - y2) - (y0 - y2) * (sx - x2)) * sign;
          if (e0 >= -0.01 && e1 >= -0.01 && e2 >= -0.01) {
            this.data[py * this.w + px] = tok;
          }
        }
      }
    }

    applyOutline(tok = "o") {
      const copy = this.data.slice();
      for (let y = 0; y < this.h; y++) {
        for (let x = 0; x < this.w; x++) {
          if (copy[y * this.w + x] !== null) continue;
          const hasNeighbor =
            (x > 0 && copy[y * this.w + x - 1] !== null) ||
            (x < this.w - 1 && copy[y * this.w + x + 1] !== null) ||
            (y > 0 && copy[(y - 1) * this.w + x] !== null) ||
            (y < this.h - 1 && copy[(y + 1) * this.w + x] !== null);
          if (hasNeighbor) this.data[y * this.w + x] = tok;
        }
      }
    }

    drawAscii(grid, ox, oy) {
      for (let r = 0; r < grid.length; r++) {
        const line = grid[r];
        for (let c = 0; c < line.length; c++) {
          const ch = line[c];
          if (ch !== ".") this.set(ox + c, oy + r, ch);
        }
      }
    }

    bakeToCanvas(palette, flipX = false) {
      const canvas = document.createElement("canvas");
      canvas.width = this.w;
      canvas.height = this.h;
      const ctx = canvas.getContext("2d");
      ctx.imageSmoothingEnabled = false;
      for (let y = 0; y < this.h; y++) {
        for (let x = 0; x < this.w; x++) {
          const tok = this.data[y * this.w + x];
          if (!tok) continue;
          const color = palette[tok];
          if (!color) continue;
          ctx.fillStyle = color;
          ctx.fillRect(flipX ? this.w - 1 - x : x, y, 1, 1);
        }
      }
      return canvas;
    }
  }

  // ── Shared Cat Anatomy Helpers ────────────────────────────
  function drawTail(buf, pts, baseRadius, tipToken, stripeToken) {
    // pts: array of [x, y] control points from root to tip
    for (let i = 0; i < pts.length - 1; i++) {
      const t = i / (pts.length - 1);
      const r = Math.max(1.05, baseRadius - t * 0.28);
      const tok = i >= pts.length - 2 && tipToken
        ? tipToken
        : (stripeToken && i % 2 === 1 ? stripeToken : "b");
      buf.drawThickLine(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], r, tok);
    }
  }

  function drawLeg(buf, hx, hy, px, py, radius, furTok, pawTok) {
    const midX = (hx + px) * 0.5;
    const midY = (hy + py) * 0.5;
    buf.drawThickLine(hx, hy, midX, midY, radius + 0.15, furTok);
    buf.drawThickLine(midX, midY, px, py, radius, furTok);
    buf.fillEllipse(px + 0.8, py, radius + 0.45, Math.max(1.0, radius - 0.1), pawTok);
  }

  function drawCatHead(buf, cx, cy, breedId, opts = {}) {
    const {
      expr = "normal",     // normal | blink | happy | sleep | plead
      earDroop = 0,        // 0..2
      earBack = 0,         // 0..2 (sprint)
      earTwitch = 0,       // 0..1 (idle)
      blush = false,
      lookUp = 0,          // -1..1
      facingMode = "side", // front | side
      tailIsDark = false
    } = opts;

    const earColor = breedId === "siamese" ? "c" : (breedId === "calico" ? "s" : "b");
    const earColorR = breedId === "calico" ? "c" : earColor;

    // Ears (drawn before skull ellipse so bases blend cleanly)
    const lx0 = cx - 5.2;
    const ly0 = cy - 3.2;
    const rx0 = cx + 5.2;
    const ry0 = cy - 3.2;

    const lTipX = cx - 5.6 - earBack * 1.1;
    const lTipY = cy - 8.4 + earDroop * 1.5;
    const rTipX = cx + 4.4 - earBack * 1.0;
    const rTipY = cy - 8.4 + earDroop * 1.5 - earTwitch * 0.9;

    // Far/left ear
    buf.fillTriangle(lx0 - 1.5, ly0 + 1.2, lx0 + 2.4, ly0 + 0.2, lTipX, lTipY, earColor);
    buf.fillTriangle(lx0 - 0.3, ly0 + 0.2, lx0 + 1.4, ly0 - 0.1, lTipX + 0.5, lTipY + 2.0, "p");

    // Near/right ear
    buf.fillTriangle(rx0 - 2.6, ry0 + 0.2, rx0 + 1.5, ry0 + 1.2, rTipX, rTipY, earColorR);
    buf.fillTriangle(rx0 - 1.5, ry0 - 0.1, rx0 + 0.4, ry0 + 0.2, rTipX - 0.2, rTipY + 2.0, "p");

    // Main plump round kawaii head
    buf.fillEllipse(cx, cy, 7.6, 5.6, "b");
    // Soft top fur highlight
    buf.fillEllipse(cx - 1.0, cy - 3.4, 3.6, 1.3, "h");
    // Soft fluffy cheeks bottom
    buf.fillEllipse(cx, cy + 2.1, 6.8, 3.0, "b");

    // Breed-specific face markings
    if (breedId === "orange" || breedId === "grey") {
      // Cute forehead tabby M-stripes
      buf.set(cx - 1, cy - 4, "s");
      buf.set(cx + 1, cy - 4, "s");
      buf.set(cx, cy - 3, "s");
      buf.set(cx - 2, cy - 3, "s");
      buf.set(cx + 2, cy - 3, "s");
      // Cream whisker pad muzzle
      buf.fillEllipse(cx + (facingMode === "side" ? 0.8 : 0), cy + 2.6, 3.6, 1.9, "l");
    } else if (breedId === "tuxedo") {
      buf.fillEllipse(cx + (facingMode === "side" ? 0.8 : 0), cy + 2.6, 3.6, 2.0, "l");
      buf.set(cx + (facingMode === "side" ? 1 : 0), cy + 1, "l");
    } else if (breedId === "calico") {
      buf.fillEllipse(cx - 4.4, cy - 2.2, 2.8, 2.2, "s");
      buf.fillEllipse(cx + 4.0, cy - 2.3, 2.5, 2.0, "c");
      buf.fillEllipse(cx + (facingMode === "side" ? 0.8 : 0), cy + 2.6, 3.6, 2.0, "l");
    } else if (breedId === "siamese") {
      // Iconic chocolate face mask
      buf.fillEllipse(cx + (facingMode === "side" ? 0.9 : 0), cy + 1.0, 4.8, 3.2, "c");
    } else if (breedId === "white") {
      buf.fillEllipse(cx, cy + 3.0, 4.4, 1.4, "l");
    }

    // Strictly symmetric low-set kawaii face anchor
    const fx = Math.round(cx + (facingMode === "side" ? 1 : 0));
    const fy = Math.round(cy + 1 + lookUp);
    const hasLightIris = breedId === "tuxedo" || breedId === "white" || breedId === "grey" || breedId === "siamese";

    // Symmetric eyes around fx: left center at fx-2.5, right center at fx+2.5
    if (expr === "normal") {
      // Crisp 2x2 glossy round eyes
      buf.fillRect(fx - 3, fy - 1, 2, 2, "e");
      buf.fillRect(fx + 2, fy - 1, 2, 2, "e");
      buf.set(fx - 3, fy - 1, "w");
      buf.set(fx + 2, fy - 1, "w");
      if (hasLightIris) {
        buf.set(fx - 2, fy, "i");
        buf.set(fx + 3, fy, "i");
      }
    } else if (expr === "plead") {
      // Wide 2x3 sparkling pleading eyes
      buf.fillRect(fx - 3, fy - 1, 2, 3, "e");
      buf.fillRect(fx + 2, fy - 1, 2, 3, "e");
      buf.set(fx - 3, fy - 1, "w");
      buf.set(fx + 2, fy - 1, "w");
      buf.set(fx - 2, fy + 1, "i");
      buf.set(fx + 3, fy + 1, "i");
    } else if (expr === "grab") {
      // Cute surprised wide eyes when picked up
      buf.fillRect(fx - 3, fy - 1, 2, 2, "e");
      buf.fillRect(fx + 2, fy - 1, 2, 2, "e");
      buf.set(fx - 3, fy - 1, "w");
      buf.set(fx + 2, fy - 1, "w");
    } else if (expr === "happy") {
      // Strictly symmetric 3px arches ^ ^
      buf.set(fx - 4, fy, "e");
      buf.set(fx - 3, fy - 1, "e");
      buf.set(fx - 2, fy, "e");
      buf.set(fx + 2, fy, "e");
      buf.set(fx + 3, fy - 1, "e");
      buf.set(fx + 4, fy, "e");
    } else if (expr === "sleep") {
      // Strictly symmetric 3px closed curves ◡ ◡
      buf.set(fx - 4, fy - 1, "e");
      buf.set(fx - 3, fy, "e");
      buf.set(fx - 2, fy - 1, "e");
      buf.set(fx + 2, fy - 1, "e");
      buf.set(fx + 3, fy, "e");
      buf.set(fx + 4, fy - 1, "e");
    } else if (expr === "blink") {
      buf.fillRect(fx - 3, fy, 2, 1, "e");
      buf.fillRect(fx + 2, fy, 2, 1, "e");
    }

    // Tiny pink nose (1 full row below normal eye bottom!) + soft gentle mouth
    if (expr === "plead") {
      buf.set(fx, fy + 2, "p");
    } else if (expr === "grab") {
      buf.set(fx, fy + 1, "p");
      buf.set(fx, fy + 2, "o");
    } else if (expr === "happy") {
      buf.set(fx, fy + 1, "p");
      buf.set(fx - 1, fy + 2, "s");
      buf.set(fx + 1, fy + 2, "s");
    } else {
      buf.set(fx, fy + 1, "p");
      if (expr !== "sleep") {
        buf.set(fx - 1, fy + 2, "s");
        buf.set(fx + 1, fy + 2, "s");
      }
    }

    // Soft rosy cheek blush
    if (blush || expr === "happy" || expr === "sleep" || expr === "grab") {
      buf.set(fx - 4, fy + 1, "k");
      buf.set(fx + 4, fy + 1, "k");
    }

    void tailIsDark;
    return {
      headAnchor: [Math.round(cx), Math.round(cy - 5)],
      eyeAnchor: [fx, fy - 1]
    };
  }

  function applyBodyMarkings(buf, breedId, cx, cy, rx, ry) {
    if (breedId === "orange" || breedId === "grey") {
      // Soft tabby back stripes
      for (const ox of [-3.5, -0.5, 2.5]) {
        buf.drawThickLine(cx + ox, cy - ry + 0.8, cx + ox - 0.6, cy - 0.6, 0.7, "s");
      }
      // Subtle highlight along spine
      buf.fillEllipse(cx - 0.5, cy - ry + 1.2, rx * 0.45, 0.9, "h");
    } else if (breedId === "calico") {
      buf.fillEllipse(cx - 2.6, cy - 1.4, 3.0, 2.3, "s");
      buf.fillEllipse(cx + 2.8, cy - 1.8, 2.6, 2.1, "c");
    } else if (breedId === "white") {
      buf.fillEllipse(cx - 1.0, cy - ry + 1.3, rx * 0.5, 1.0, "h");
      buf.fillEllipse(cx, cy + ry - 1.4, rx * 0.65, 1.1, "s");
    } else if (breedId === "tuxedo") {
      buf.fillEllipse(cx - 1.0, cy - ry + 1.3, rx * 0.45, 0.9, "h");
    } else if (breedId === "siamese") {
      buf.fillEllipse(cx, cy - ry + 1.3, rx * 0.55, 1.1, "h");
    }
  }

  // ── 9 Articulated Animation Builders (36x32) ──────────────
  function buildCatPose(breedId, anim, frameIdx) {
    const buf = new PixelBuf(CAT_W, CAT_H);
    const total = ANIM_FRAME_COUNTS[anim] || 8;
    const f = ((frameIdx % total) + total) % total;
    const phase = (f / total) * Math.PI * 2;
    const groundY = 26;
    const tailTip = breedId === "siamese" ? "c" : (breedId === "tuxedo" ? "l" : (breedId === "calico" ? "c" : null));
    const tailStripe = (breedId === "orange" || breedId === "grey") ? "s" : null;
    const pawColor = breedId === "siamese" ? "c" : "l";

    let headAnchor = [18, 6];
    let eyeAnchor = [19, 11];
    let neckAnchor = [18, 16];

    if (anim === "idle") {
      const breath = Math.round(Math.sin(phase) * 0.55);
      const sway = Math.sin(phase) * 2.8;
      const blink = f === 6;
      const twitch = f === 3 ? 1 : 0;

      // Smooth S-curve tail rising on left/back
      drawTail(buf, [
        [12, 23],
        [9, 22],
        [6 + sway * 0.3, 19],
        [5 + sway * 0.7, 14.5],
        [6 + sway * 1.1, 10.5],
        [8 + sway * 1.2, 8.5]
      ], 1.35, tailTip, tailStripe);

      // Seated plump pear body
      buf.fillEllipse(17, 20.5 + breath * 0.4, 7.2, 5.4, "b");
      applyBodyMarkings(buf, breedId, 16, 20.0 + breath * 0.4, 6.2, 4.3);
      // Soft cream chest bib
      buf.fillEllipse(19.5, 20.0 + breath * 0.4, 4.2, 4.5, "l");
      // Rear haunch shadow
      buf.fillEllipse(12.2, 23.0, 3.0, 2.7, "s");
      // Tucked front paws (bottom outline sits squarely at row 29!)
      buf.fillEllipse(18.0, groundY - 0.1, 2.4, 1.5, pawColor);
      buf.fillEllipse(21.4, groundY - 0.1, 2.4, 1.5, pawColor);

      const ha = drawCatHead(buf, 19.5, 11.2 + breath * 0.5, breedId, {
        expr: blink ? "blink" : "normal",
        earTwitch: twitch,
        facingMode: "front"
      });
      headAnchor = ha.headAnchor;
      eyeAnchor = ha.eyeAnchor;
      neckAnchor = [19, 17];
    } else if (anim === "walk") {
      // Quadruped cat trot: diagonal pairs LF+RH and RF+LH
      const bob = Math.abs(Math.sin(phase)) * 1.0;
      const bodyY = 18.2 - bob;
      const tailWave = Math.sin(phase + 0.6) * 2.2;

      const step = (baseX, phi) => ({
        x: baseX + Math.sin(phi) * 3.8,
        y: groundY - Math.max(0, Math.cos(phi) * 2.3)
      });

      const pLF = step(22.0, phase);
      const pRF = step(22.0, phase + Math.PI);
      const pLH = step(12.2, phase + Math.PI + 0.45);
      const pRH = step(12.2, phase + 0.45);

      // Tail waving cheerfully upright behind
      drawTail(buf, [
        [10.2, bodyY - 0.5],
        [7.2, bodyY - 2.4],
        [5.8 + tailWave * 0.4, bodyY - 5.8],
        [6.4 + tailWave * 0.8, bodyY - 9.0],
        [8.0 + tailWave * 1.0, bodyY - 10.6]
      ], 1.3, tailTip, tailStripe);

      // Far-side legs (darker d fur for 3D depth)
      drawLeg(buf, 12.0, bodyY + 1.5, pRH.x, pRH.y, 1.5, "d", breedId === "siamese" ? "c" : "s");
      drawLeg(buf, 21.8, bodyY + 1.5, pRF.x, pRF.y, 1.4, "d", breedId === "siamese" ? "c" : "s");

      // Sleek walking torso
      buf.fillEllipse(17.0, bodyY, 7.6, 4.3, "b");
      applyBodyMarkings(buf, breedId, 17.0, bodyY, 7.0, 3.9);
      buf.fillEllipse(17.5, bodyY + 3.0, 5.2, 1.4, "l");

      // Near-side legs (bright fur + crisp paw socks)
      drawLeg(buf, 12.4, bodyY + 1.6, pLH.x, pLH.y, 1.6, "b", pawColor);
      drawLeg(buf, 21.6, bodyY + 1.6, pLF.x, pLF.y, 1.5, "b", pawColor);

      const ha = drawCatHead(buf, 24.4, 11.4 - bob * 0.8, breedId, {
        expr: "normal",
        facingMode: "side"
      });
      headAnchor = ha.headAnchor;
      eyeAnchor = ha.eyeAnchor;
      neckAnchor = [22, Math.round(16.5 - bob * 0.5)];
    } else if (anim === "run") {
      // Fluid staggered 4-leg feline chase (matches walk's cute proportions!)
      const bob = Math.abs(Math.sin(phase)) * 1.4;
      const bodyY = 17.8 - bob;
      const stretch = Math.sin(phase) * 0.45;
      const tailWave = Math.sin(phase + 0.5) * 2.0;

      const step = (baseX, phi) => ({
        x: baseX + Math.sin(phi) * 4.4,
        y: groundY - Math.max(0, Math.cos(phi) * 2.9)
      });

      // Slight natural stagger between near & far paws (rotary gallop feel)
      const pLF = step(22.2, phase);
      const pRF = step(21.8, phase + 0.85);
      const pLH = step(12.2, phase + Math.PI);
      const pRH = step(12.6, phase + Math.PI + 0.85);

      // Graceful arched S-curve tail waving behind (clean margin from x=0)
      drawTail(buf, [
        [10.0, bodyY - 0.6],
        [7.2, bodyY - 2.4 + tailWave * 0.3],
        [5.4, bodyY - 5.2 + tailWave * 0.6],
        [6.2, bodyY - 8.2 + tailWave * 0.9],
        [7.8, bodyY - 9.4 + tailWave * 1.0]
      ], 1.25, tailTip, tailStripe);

      // Far-side legs (darker d fur for 3D depth)
      drawLeg(buf, 12.6, bodyY + 1.5, pRH.x, pRH.y, 1.45, "d", breedId === "siamese" ? "c" : "s");
      drawLeg(buf, 21.8, bodyY + 1.5, pRF.x, pRF.y, 1.4, "d", breedId === "siamese" ? "c" : "s");

      // Sleek bounding torso
      buf.fillEllipse(17.0, bodyY, 7.7 + stretch, 4.1 - stretch * 0.25, "b");
      applyBodyMarkings(buf, breedId, 17.0, bodyY, 7.0, 3.7);
      buf.fillEllipse(17.5, bodyY + 2.8, 5.2, 1.35, "l");

      // Near-side legs (bright fur + crisp paw socks)
      drawLeg(buf, 12.2, bodyY + 1.6, pLH.x, pLH.y, 1.55, "b", pawColor);
      drawLeg(buf, 22.2, bodyY + 1.6, pLF.x, pLF.y, 1.45, "b", pawColor);

      const ha = drawCatHead(buf, 24.6, 11.1 - bob * 0.85, breedId, {
        expr: "normal",
        earBack: 0.45,
        blush: true,
        facingMode: "side"
      });
      headAnchor = ha.headAnchor;
      eyeAnchor = ha.eyeAnchor;
      neckAnchor = [22, Math.round(16.2 - bob * 0.55)];
    } else if (anim === "sleep") {
      // Cozy curled cat loaf with slow ribcage breath
      const breath = Math.sin(phase) * 0.85;

      // Plump curled loaf body
      buf.fillEllipse(18.0, 21.6 - breath * 0.4, 10.4, 5.4 + breath * 0.5, "b");
      applyBodyMarkings(buf, breedId, 18.0, 21.4 - breath * 0.4, 9.2, 4.4);
      buf.fillEllipse(19.0, 25.0, 8.2, 1.9, "l");

      // Tucked cozy paws under chin
      buf.fillEllipse(16.0, groundY - 0.1, 2.4, 1.3, pawColor);
      buf.fillEllipse(20.6, groundY - 0.1, 2.4, 1.3, pawColor);

      // Wrapped tail hugging side
      drawTail(buf, [
        [27.0, 24.0],
        [28.5, 25.2],
        [25.5, 26.2],
        [21.5, 26.2]
      ], 1.35, tailTip, tailStripe);

      const ha = drawCatHead(buf, 14.8, 18.4 - breath * 0.35, breedId, {
        expr: "sleep",
        earDroop: 0.7,
        blush: true,
        facingMode: "front"
      });
      headAnchor = ha.headAnchor;
      eyeAnchor = ha.eyeAnchor;
      neckAnchor = null;
    } else if (anim === "eat") {
      // Seated leaning forward dipping head into bowl on right
      const dip = Math.sin(phase) * 1.4;
      const wag = Math.sin(phase * 1.5) * 2.2;

      drawTail(buf, [
        [11.0, 23.0],
        [7.5, 21.5],
        [5.2 + wag * 0.4, 18.0],
        [5.8 + wag * 0.9, 14.0],
        [7.0 + wag * 1.1, 12.0]
      ], 1.35, tailTip, tailStripe);

      buf.fillEllipse(16.5, 20.4, 7.2, 5.1, "b");
      applyBodyMarkings(buf, breedId, 16.0, 20.0, 6.2, 4.1);
      buf.fillEllipse(19.5, 21.0, 3.6, 3.7, "l");
      buf.fillEllipse(15.2, groundY - 0.1, 2.3, 1.5, pawColor);
      buf.fillEllipse(20.6, groundY - 0.1, 2.3, 1.5, pawColor);

      const ha = drawCatHead(buf, 23.2, 16.8 + dip, breedId, {
        expr: "happy",
        earDroop: 0.4,
        blush: true,
        lookUp: 0.5,
        facingMode: "side"
      });
      headAnchor = ha.headAnchor;
      eyeAnchor = ha.eyeAnchor;
      neckAnchor = [21, Math.round(20 + dip * 0.4)];
    } else if (anim === "groom") {
      // Sitting peacefully, lifting right white paw to wash cheek
      const wipe = Math.sin(phase);
      const sway = Math.sin(phase * 0.5) * 1.8;

      drawTail(buf, [
        [12, 23],
        [8.5, 22],
        [6 + sway * 0.4, 18.5],
        [5.8 + sway * 0.8, 14.5],
        [7 + sway, 11.0]
      ], 1.3, tailTip, tailStripe);

      buf.fillEllipse(17, 20.6, 7.1, 5.3, "b");
      applyBodyMarkings(buf, breedId, 16, 20.0, 6.0, 4.2);
      buf.fillEllipse(19.5, 20.2, 4.0, 4.2, "l");
      buf.fillEllipse(16.6, groundY - 0.1, 2.4, 1.5, pawColor);

      const ha = drawCatHead(buf, 19.5, 11.2 + wipe * 0.45, breedId, {
        expr: "sleep",
        blush: true,
        facingMode: "front"
      });
      headAnchor = ha.headAnchor;
      eyeAnchor = ha.eyeAnchor;
      neckAnchor = [19, 17];

      // Lifted paw wiping cheek in oval
      const pawX = 23.8 - wipe * 1.0;
      const pawY = 13.6 + Math.abs(wipe) * 2.0;
      buf.drawThickLine(21.2, 19.0, pawX, pawY, 1.5, "b");
      buf.fillCircle(pawX, pawY, 1.85, pawColor);
    } else if (anim === "happy") {
      // Bouncy joyful hop with raised paws & excited tail
      const hop = Math.abs(Math.sin(phase)) * 3.2;
      const wag = Math.sin(phase * 2) * 3.2;
      const yShift = -hop;

      drawTail(buf, [
        [12, 23 + yShift],
        [8.5, 21 + yShift],
        [6 + wag * 0.4, 16.5 + yShift],
        [6.5 + wag * 0.9, 11.5 + yShift],
        [8.5 + wag * 1.2, 8.5 + yShift]
      ], 1.35, tailTip, tailStripe);

      buf.fillEllipse(17.5, 20.5 + yShift, 7.0, 5.2, "b");
      applyBodyMarkings(buf, breedId, 16.5, 20.0 + yShift, 5.8, 4.1);
      buf.fillEllipse(19.5, 20.4 + yShift, 4.1, 4.2, "l");

      // Raised front happy paws
      drawLeg(buf, 15.5, 19.5 + yShift, 12.8, 17.0 + yShift - Math.sin(phase) * 1.1, 1.45, "b", pawColor);
      drawLeg(buf, 22.2, 19.5 + yShift, 25.0, 17.0 + yShift + Math.sin(phase) * 1.1, 1.45, "b", pawColor);
      // Little back feet
      buf.fillEllipse(15.2, groundY - 0.6 + yShift, 2.2, 1.4, pawColor);
      buf.fillEllipse(20.6, groundY - 0.6 + yShift, 2.2, 1.4, pawColor);

      const ha = drawCatHead(buf, 19.5, 10.8 + yShift, breedId, {
        expr: "happy",
        blush: true,
        facingMode: "front"
      });
      headAnchor = ha.headAnchor;
      eyeAnchor = ha.eyeAnchor;
      neckAnchor = [19, Math.round(16.5 + yShift)];
    } else if (anim === "pounce") {
      if (f < 4) {
        // Authentic cat butt-wiggle crouch!
        const wiggle = (f % 2 === 0 ? -1.4 : 1.4);
        const tailFlick = (f % 2 === 0 ? -2.2 : 2.2);

        drawTail(buf, [
          [10, 18.5],
          [7, 16.5],
          [5.2 + tailFlick * 0.4, 13.0],
          [6.0 + tailFlick, 10.0]
        ], 1.3, tailTip, tailStripe);

        // Raised rear haunches
        buf.fillEllipse(13.2, 19.4 + wiggle * 0.35, 5.2, 4.1, "b");
        buf.fillEllipse(19.0, 21.2, 5.8, 3.5, "b");
        applyBodyMarkings(buf, breedId, 16.0, 19.8, 6.8, 3.3);
        buf.fillEllipse(19.5, 23.6, 4.6, 1.4, "l");

        // Crouched paws ready to spring
        buf.fillEllipse(11.4, groundY - 0.1, 2.2, 1.5, pawColor);
        buf.fillEllipse(23.5, groundY - 0.1, 2.4, 1.5, pawColor);

        const ha = drawCatHead(buf, 24.4, 15.2, breedId, {
          expr: "plead",
          earBack: 1.0,
          facingMode: "side"
        });
        headAnchor = ha.headAnchor;
        eyeAnchor = ha.eyeAnchor;
        neckAnchor = [22, 19];
      } else {
        // Snappy leap forward & swat!
        const sub = (f - 4) / 3;
        const arc = Math.sin(sub * Math.PI) * 3.0;
        const bodyY = 17.5 - arc;

        drawTail(buf, [
          [9.5, bodyY + 1],
          [5.8, bodyY - 0.5],
          [3.2, bodyY - 2.0],
          [2.0, bodyY - 1.4]
        ], 1.25, tailTip, tailStripe);

        drawLeg(buf, 11.5, bodyY + 2, 8.2, groundY - arc * 0.45, 1.45, "d", breedId === "siamese" ? "c" : "s");
        buf.fillEllipse(17.5, bodyY, 7.6, 3.9, "b");
        applyBodyMarkings(buf, breedId, 17.0, bodyY, 6.6, 3.5);
        buf.fillEllipse(18.0, bodyY + 2.7, 5.0, 1.3, "l");
        drawLeg(buf, 12.2, bodyY + 2, 9.8, groundY - 0.4 - arc * 0.35, 1.55, "b", pawColor);
        drawLeg(buf, 23.0, bodyY + 0.5, 29.0, bodyY - 1.5 + sub * 3.0, 1.5, "b", pawColor);

        const ha = drawCatHead(buf, 24.6, 11.5 - arc, breedId, {
          expr: "normal",
          earBack: 0.8,
          facingMode: "side"
        });
        headAnchor = ha.headAnchor;
        eyeAnchor = ha.eyeAnchor;
        neckAnchor = [22, Math.round(16 - arc * 0.5)];
      }
    } else if (anim === "grab") {
      // Cute dangling-paws pose while picked up & dragged!
      const dangle = Math.sin(phase) * 1.9;
      drawTail(buf, [
        [13.5, 20.5],
        [10.2, 22.8],
        [8.6 + dangle * 0.6, 25.5],
        [9.8 + dangle, 27.2]
      ], 1.25, tailTip, tailStripe);

      // Slightly elongated vertical dangling body
      buf.fillEllipse(18.0, 18.8, 6.2, 6.0, "b");
      applyBodyMarkings(buf, breedId, 18.0, 18.4, 5.2, 4.8);
      buf.fillEllipse(18.5, 19.2, 3.8, 4.6, "l");

      // Dangling hind legs swaying gently
      drawLeg(buf, 15.2, 22.5, 14.2 - dangle * 0.7, 26.8, 1.45, "b", pawColor);
      drawLeg(buf, 20.8, 22.5, 21.8 - dangle * 0.7, 26.8, 1.45, "b", pawColor);
      // Cute tucked-up front paws
      drawLeg(buf, 14.2, 16.5, 11.8, 19.5 + dangle * 0.4, 1.35, "b", pawColor);
      drawLeg(buf, 21.8, 16.5, 24.2, 19.5 - dangle * 0.4, 1.35, "b", pawColor);

      const ha = drawCatHead(buf, 18.0, 9.8, breedId, {
        expr: "grab",
        earDroop: 0.5,
        blush: true,
        facingMode: "front"
      });
      headAnchor = ha.headAnchor;
      eyeAnchor = ha.eyeAnchor;
      neckAnchor = [18, 15];
    } else {
      // hungry: wide pleading eyes, drooped ears, slow low tail sway
      const sway = Math.sin(phase) * 1.5;
      drawTail(buf, [
        [12, 23.5],
        [8.5, 23.2],
        [6 + sway * 0.5, 22.0],
        [4.8 + sway, 20.2]
      ], 1.3, tailTip, tailStripe);

      buf.fillEllipse(17, 20.8, 7.2, 5.2, "b");
      applyBodyMarkings(buf, breedId, 16, 20.2, 6.0, 4.1);
      buf.fillEllipse(19.5, 20.6, 4.0, 4.2, "l");
      buf.fillEllipse(17.8, groundY - 0.1, 2.4, 1.5, pawColor);
      buf.fillEllipse(21.4, groundY - 0.1, 2.4, 1.5, pawColor);

      const ha = drawCatHead(buf, 19.5, 11.6, breedId, {
        expr: "plead",
        earDroop: 1.4,
        lookUp: -0.5,
        facingMode: "front"
      });
      headAnchor = ha.headAnchor;
      eyeAnchor = ha.eyeAnchor;
      neckAnchor = [19, 17];
    }

    // Automatic crisp 1px dark outline around entire cat silhouette
    buf.applyOutline("o");

    return { buf, headAnchor, eyeAnchor, neckAnchor };
  }

  // ── Wearable Accessories (drawn onto 36x32 buffer) ────────
  const ACCESSORIES = [
    {
      id: "ribbon",
      name: "Nơ đỏ xinh",
      slot: "neck",
      price: 40,
      desc: "Chiếc nơ nhỏ nổi bật ngay cổ.",
      palette: { o: "#4a0e1b", r: "#ef4444", h: "#fca5a5", d: "#b91c1c" },
      grid: [
        "oo...oo",
        "orhoohr",
        "orrdhro",
        "oo...oo"
      ]
    },
    {
      id: "scarf",
      name: "Khăn choàng len",
      slot: "neck",
      price: 65,
      desc: "Ấm áp cho những tối cày từ.",
      palette: { o: "#134e4a", t: "#14b8a6", l: "#99f6e4", d: "#0f766e" },
      grid: [
        "ooooooooooo",
        "otltltltlto",
        "odddtltdddo",
        "ooooo.tlooo",
        "......oto..",
        "......ooo.."
      ]
    },
    {
      id: "beanie",
      name: "Mũ len mùa đông",
      slot: "head",
      price: 85,
      desc: "Đội mũ len ấm tai siêu cute.",
      palette: { o: "#1e3a5f", b: "#3b82f6", h: "#93c5fd", w: "#f8fafc" },
      grid: [
        "....ooo....",
        "...owhwo...",
        "..oobhboo..",
        ".obbbbbhbo.",
        "obbbbbbbbbo",
        "owowowowowo",
        "ooooooooooo"
      ]
    },
    {
      id: "sunglasses",
      name: "Kính râm ngầu",
      slot: "eyes",
      price: 110,
      desc: "Thần thái học sinh giỏi.",
      palette: { o: "#090b10", g: "#1e293b", s: "#60a5fa", d: "#0f172a" },
      grid: [
        "ooooooooooo",
        "ogsoooogsoo",
        "oggo...oggo",
        ".oo.....oo."
      ]
    },
    {
      id: "crown",
      name: "Vương miện Boss",
      slot: "head",
      price: 220,
      desc: "Biểu tượng của Hoàng thượng.",
      palette: { o: "#451a03", y: "#facc15", d: "#f59e0b", r: "#ef4444", h: "#fef9c3" },
      grid: [
        "o...ooo...o",
        "oo.oyhyo.oo",
        "oyoyyrryoyo",
        "oyyyyyyyyyo",
        "odddddddddo",
        "ooooooooooo"
      ]
    }
  ];

  function drawAccessoryOnCanvas(ctx, accessoryId, anchors, x, y, scale, flipX) {
    const acc = getAccessory(accessoryId);
    if (!acc || !anchors) return;

    let pt = null;
    let ox = 0;
    let oy = 0;
    const gw = acc.grid[0].length;
    const gh = acc.grid.length;

    if (acc.slot === "head") {
      pt = anchors.headAnchor;
      if (!pt) return;
      ox = Math.round(pt[0] - gw * 0.5);
      oy = Math.round(pt[1] - gh + 2);
    } else if (acc.slot === "eyes") {
      pt = anchors.eyeAnchor;
      if (!pt) return;
      ox = Math.round(pt[0] - gw * 0.5);
      oy = Math.round(pt[1] - 1);
    } else {
      pt = anchors.neckAnchor;
      if (!pt) return;
      ox = Math.round(pt[0] - gw * 0.5);
      oy = Math.round(pt[1] - 1);
    }

    const drawX = flipX ? x + (CAT_W - ox - gw) * scale : x + ox * scale;
    const drawY = y + oy * scale;
    drawGrid(ctx, acc.grid, acc.palette, drawX, drawY, scale, flipX);
  }

  // ── High-Res Food Icons & Bowls (16x14) ───────────────────
  function buildFoodItem(id, name, price, hunger, happiness, energy, xp, desc, palette, drawFn) {
    const buf = new PixelBuf(16, 14);
    drawFn(buf);
    buf.applyOutline("o");
    return {
      id,
      name,
      price,
      hunger,
      happiness,
      energy,
      xp,
      desc,
      palette,
      _buf: buf,
      grid: toGrid(buf)
    };
  }

  function toGrid(buf) {
    const rows = [];
    for (let y = 0; y < buf.h; y++) {
      let s = "";
      for (let x = 0; x < buf.w; x++) {
        s += buf.data[y * buf.w + x] || ".";
      }
      rows.push(s);
    }
    return rows;
  }

  function drawCeramicBowl(buf, color = "c", rim = "l") {
    buf.fillEllipse(8, 10.2, 6.0, 2.3, color);
    buf.fillRect(2, 8.2, 12, 2.2, color);
    buf.fillEllipse(8, 8.0, 6.2, 2.0, rim);
    buf.fillRect(4, 9.6, 3, 1, "w");
  }

  const FOODS = [
    buildFoodItem(
      "dry_fish", "Cá khô giòn", 15, 22, 6, 0, 8,
      "Món ăn vặt quen thuộc, giòn rụm.",
      { o: "#2c1e16", c: "#92400e", l: "#f59e0b", b: "#94a3b8", h: "#cbd5e1", d: "#64748b", w: "#fef3c7" },
      (b) => {
        drawCeramicBowl(b, "c", "l");
        b.fillEllipse(7.5, 6.0, 4.2, 2.0, "b");
        b.fillEllipse(7.0, 5.2, 3.0, 0.9, "h");
        b.fillTriangle(11, 6, 14, 4, 14, 8, "d");
        b.set(5, 5.5, "o");
      }
    ),
    buildFoodItem(
      "milk", "Sữa tươi ấm", 20, 18, 12, 10, 10,
      "Hồi sức nhẹ và làm mèo vui vẻ.",
      { o: "#1e293b", c: "#38bdf8", l: "#bae6fd", m: "#f8fafc", s: "#cbd5e1", w: "#ffffff" },
      (b) => {
        drawCeramicBowl(b, "c", "l");
        b.fillEllipse(8, 7.6, 4.9, 1.4, "m");
        b.fillRect(5, 7.0, 2, 1, "w");
        b.set(9.5, 7.6, "s");
        b.set(10.5, 7.2, "s");
      }
    ),
    buildFoodItem(
      "pate", "Pate cá ngừ", 35, 40, 18, 5, 18,
      "Thơm nức mũi, no lâu.",
      { o: "#291810", c: "#94a3b8", l: "#e2e8f0", p: "#b45309", h: "#d97706", w: "#ffffff" },
      (b) => {
        drawCeramicBowl(b, "c", "l");
        b.fillEllipse(8, 6.6, 4.5, 2.2, "p");
        b.fillEllipse(7.2, 5.5, 3.0, 1.2, "h");
        b.set(6, 5.5, "w");
      }
    ),
    buildFoodItem(
      "shrimp", "Tôm hấp bơ", 45, 35, 28, 8, 22,
      "Tăng độ vui vẻ siêu nhanh!",
      { o: "#431407", c: "#fef3c7", l: "#ffffff", r: "#fb923c", s: "#ea580c", w: "#fff7ed", g: "#facc15" },
      (b) => {
        drawCeramicBowl(b, "c", "l");
        b.fillEllipse(8, 5.8, 4.4, 2.5, "r");
        b.fillEllipse(8, 6.6, 2.2, 1.4, "c");
        b.drawThickLine(5.5, 5.0, 5.5, 7.0, 0.5, "s");
        b.drawThickLine(8.0, 4.0, 8.0, 5.0, 0.5, "w");
        b.drawThickLine(10.5, 5.0, 10.5, 7.0, 0.5, "s");
        b.fillCircle(12, 7.2, 1.1, "g");
      }
    ),
    buildFoodItem(
      "salmon", "Cá hồi tươi", 65, 65, 30, 15, 35,
      "Miếng phi-lê béo ngậy hảo hạng.",
      { o: "#3b1710", c: "#334155", l: "#64748b", r: "#fb7185", s: "#e11d48", w: "#ffe4e6" },
      (b) => {
        drawCeramicBowl(b, "c", "l");
        b.fillEllipse(8, 6.2, 5.0, 2.2, "r");
        b.fillEllipse(8, 7.2, 4.8, 0.9, "s");
        for (const ox of [-3, -1, 1, 3]) {
          b.set(8 + ox, 5.6, "w");
          b.set(8 + ox + 1, 6.5, "w");
        }
      }
    ),
    buildFoodItem(
      "golden_feast", "Bữa tiệc Hoàng Gia", 110, 100, 50, 40, 60,
      "Đầy ắp năng lượng, no căng bụng!",
      { o: "#422006", c: "#f59e0b", l: "#fde68a", r: "#fb7185", b: "#38bdf8", w: "#ffffff", y: "#facc15" },
      (b) => {
        drawCeramicBowl(b, "c", "l");
        b.fillEllipse(8, 6.4, 5.0, 2.2, "r");
        b.fillEllipse(8, 5.0, 3.2, 1.8, "y");
        b.set(7, 4.5, "w");
        b.set(10, 5.5, "b");
        b.set(5, 5.8, "w");
        // Crown sparkle on top
        b.set(8, 2.0, "y");
        b.set(7, 2.6, "w");
        b.set(9, 2.6, "w");
      }
    )
  ];

  // ── Upgraded Toys & 2-Layer Beds ──────────────────────────
  function buildYarnBallFrame(angleStep) {
    const b = new PixelBuf(14, 14);
    b.fillCircle(7, 7.2, 4.8, "r");
    b.fillEllipse(5.5, 5.0, 2.4, 1.5, "h");
    const offset = angleStep % 4;
    if (offset === 0) {
      b.drawThickLine(3.5, 6.5, 10.5, 8.2, 0.55, "d");
      b.drawThickLine(4.8, 10.2, 9.8, 4.5, 0.55, "d");
      b.drawThickLine(4.5, 4.8, 10.0, 9.8, 0.45, "h");
    } else if (offset === 1) {
      b.drawThickLine(4.2, 4.5, 9.8, 10.5, 0.55, "d");
      b.drawThickLine(3.8, 8.8, 10.6, 6.2, 0.55, "d");
      b.drawThickLine(6.8, 3.4, 7.4, 11.2, 0.45, "h");
    } else if (offset === 2) {
      b.drawThickLine(3.5, 8.4, 10.6, 6.2, 0.55, "d");
      b.drawThickLine(4.5, 4.6, 10.2, 10.0, 0.55, "d");
      b.drawThickLine(5.2, 10.6, 9.4, 4.0, 0.45, "h");
    } else {
      b.drawThickLine(6.4, 3.5, 7.6, 11.0, 0.55, "d");
      b.drawThickLine(3.6, 6.8, 10.6, 7.8, 0.55, "d");
      b.drawThickLine(4.6, 9.8, 9.8, 4.8, 0.45, "h");
    }
    b.applyOutline("o");
    return b;
  }

  const YARN_FRAMES = [0, 1, 2, 3].map(buildYarnBallFrame);

  function buildMouseFrame(step) {
    const b = new PixelBuf(16, 12);
    // Cute curved tail
    b.drawThickLine(1.5, 8.5 + (step ? 0.5 : -0.5), 4.8, 8.2, 0.5, "p");
    // Plump mouse body
    b.fillEllipse(9.2, 7.8, 4.4, 2.7, "g");
    b.fillEllipse(8.8, 6.2, 2.8, 1.0, "l");
    // Round ear
    b.fillCircle(10.8, 4.6, 1.6, "g");
    b.fillCircle(11.0, 4.8, 0.8, "p");
    // Eye & pink nose
    b.set(12.2, 6.6, "e");
    b.set(13.8, 7.8, "p");
    // Tiny scooting feet
    b.set(6.8 + (step ? 1 : 0), 10.2, "p");
    b.set(10.8 - (step ? 1 : 0), 10.2, "p");
    b.applyOutline("o");
    return b;
  }

  const MOUSE_FRAMES = [buildMouseFrame(0), buildMouseFrame(1)];

  function buildLaserBuf() {
    const b = new PixelBuf(16, 12);
    b.fillRect(6, 5, 7, 3, "s");
    b.fillRect(6, 5, 7, 1, "l");
    b.set(11, 6, "r");
    b.drawThickLine(1, 6.5, 5, 6.5, 0.6, "r");
    b.set(2, 6.5, "h");
    b.set(4, 5, "h");
    b.set(4, 8, "h");
    b.applyOutline("o");
    return b;
  }

  const LASER_BUF = buildLaserBuf();

  // 2-Layer cardboard box (34x18 @ 2x = 68x36px, low front rim so sleeping head peeks out!)
  function buildCardboardBox() {
    const back = new PixelBuf(34, 18);
    // Open back flaps
    back.fillRect(4, 3, 26, 4, "d");
    back.fillRect(5, 6, 24, 9, "s");
    back.fillRect(3, 5, 2, 10, "b");
    back.fillRect(29, 5, 2, 10, "b");
    back.fillRect(4, 14, 26, 2, "d");
    back.applyOutline("o");

    const front = new PixelBuf(34, 18);
    // Low 5px front wall so Mochi's cute sleeping face peeks over cleanly!
    front.fillRect(4, 11, 26, 5, "b");
    front.fillRect(5, 11, 24, 1, "l");
    front.fillRect(15, 11, 4, 3, "h");
    front.fillTriangle(1, 9, 4, 11, 4, 14, "l");
    front.fillTriangle(33, 9, 30, 11, 30, 14, "l");
    front.applyOutline("o");

    const full = new PixelBuf(34, 18);
    full.data = back.data.map((v, i) => front.data[i] || v);
    return { back, front, full };
  }

  // 2-Layer plush royal bed (34x15 @ 2x = 68x30px, sleek cozy cushion!)
  function buildPlushBed() {
    const back = new PixelBuf(34, 15);
    back.fillEllipse(17, 8.2, 14.2, 4.6, "d");
    back.fillEllipse(17, 9.0, 11.4, 3.2, "l");
    back.applyOutline("o");

    const front = new PixelBuf(34, 15);
    front.fillEllipse(17, 11.2, 14.2, 2.2, "p");
    front.fillRect(5, 10.6, 24, 1.6, "d");
    front.fillEllipse(17, 10.5, 12.0, 1.0, "p");
    front.fillRect(15.5, 10.6, 3, 2, "y");
    front.applyOutline("o");

    const full = new PixelBuf(34, 15);
    full.data = back.data.map((v, i) => front.data[i] || v);
    return { back, front, full };
  }

  // ── Helper: clear arched doorway cutout on house front layer
  function carveDoorArch(buf, cx, topY, halfW, bottomY) {
    for (let y = topY; y <= bottomY; y++) {
      for (let x = cx - halfW; x <= cx + halfW; x++) {
        if (!buf.inBounds(x, y)) continue;
        // Gentle rounded top arch corners
        if (y < topY + 3) {
          const dy = topY + 3 - y;
          const dx = Math.abs(x - cx);
          if (dx > halfW - dy * 1.1) continue;
        }
        buf.data[y * buf.w + x] = null;
      }
    }
  }

  // ── 3 New Interactive Toys ────────────────────────────────
  function buildCatnipFishFrame(step) {
    const b = new PixelBuf(16, 12);
    // Cute striped plush fish
    b.fillEllipse(7.6, 6.2 + (step ? -0.3 : 0.3), 5.0, 3.2, "c");
    b.fillEllipse(7.2, 5.2 + (step ? -0.3 : 0.3), 3.6, 1.3, "h");
    // Stripes
    b.drawThickLine(6.2, 3.8, 6.2, 8.6, 0.5, "d");
    b.drawThickLine(9.0, 4.0, 9.0, 8.4, 0.5, "d");
    // Tail fin
    b.fillTriangle(11.8, 6.2, 14.8, 3.6 + (step ? 0.5 : -0.5), 14.8, 8.8 + (step ? -0.5 : 0.5), "d");
    // Little stitched X eye
    b.set(4.5, 5.5, "e");
    b.set(4.5, 7.0, "e");
    b.applyOutline("o");
    return b;
  }

  function buildFeatherWandFrame(step) {
    const b = new PixelBuf(16, 14);
    // Handle stick
    b.drawThickLine(2, 12, 8, 5, 0.6, "w");
    // String
    b.drawThickLine(8, 5, 11, 8 + (step ? -1 : 1), 0.35, "s");
    // Bell
    b.fillCircle(11, 8 + (step ? -1 : 1), 1.3, "y");
    // Colorful feathers
    b.fillEllipse(12.2, 10.6 + (step ? -0.8 : 0.6), 2.4, 1.1, "p");
    b.fillEllipse(10.0, 10.8 + (step ? 0.5 : -0.6), 2.2, 1.0, "b");
    b.fillEllipse(13.2, 8.8 + (step ? -0.5 : 0.4), 1.8, 0.9, "l");
    b.applyOutline("o");
    return b;
  }

  function buildScratchPost() {
    const b = new PixelBuf(22, 28);
    // Plush bottom base
    b.fillEllipse(11, 24.5, 9.0, 2.2, "p");
    b.fillRect(3, 23, 16, 2, "p");
    // Sisal rope column
    b.fillRect(8, 7, 6, 17, "r");
    for (let y = 8; y < 23; y += 2) {
      b.fillRect(8, y, 6, 1, "s");
    }
    // Top plush perch cap
    b.fillEllipse(11, 6.2, 7.5, 2.0, "p");
    b.fillEllipse(11, 5.4, 6.2, 1.0, "l");
    // Dangling pom-pom toy
    b.drawThickLine(17, 7, 17, 13, 0.4, "s");
    b.fillCircle(17, 14, 1.9, "b");
    b.set(16, 13, "w");
    b.applyOutline("o");
    return b;
  }

  // ── 3 Cozy 2-Layer Cat Houses (38x34 @ 2x = 76x68px) ──────
  function buildWoodHouse() {
    const back = new PixelBuf(38, 34);
    back.fillRect(6, 13, 26, 19, "i");
    back.fillRect(6, 28, 26, 4, "c"); // cozy floor rug inside
    back.applyOutline("o");

    const front = new PixelBuf(38, 34);
    // Little chimney
    front.fillRect(25, 3, 4, 8, "r");
    front.fillRect(24, 3, 6, 2, "d");
    // Pitched warm terracotta roof
    front.fillTriangle(2, 14, 36, 14, 19, 2, "r");
    front.fillTriangle(4, 13, 34, 13, 19, 4, "h");
    front.fillRect(2, 13, 34, 2, "d");
    // Side walls framing large doorway
    front.fillRect(4, 14, 30, 18, "b");
    for (let y = 16; y < 32; y += 3) {
      front.fillRect(4, y, 30, 1, "s");
    }
    // Cut wide rounded doorway (x=7..31, y=15..32) so Mochi's face & ears are totally clear!
    carveDoorArch(front, 19, 15, 11, 32);
    // Trim around arch top
    front.fillRect(16, 12, 6, 2, "l");
    front.applyOutline("o");

    const full = new PixelBuf(38, 34);
    full.data = back.data.map((v, i) => front.data[i] || v);
    return { back, front, full };
  }

  function buildStrawberryHouse() {
    const back = new PixelBuf(38, 34);
    back.fillEllipse(19, 21, 13.5, 11.2, "i");
    back.fillRect(8, 28, 22, 4, "c");
    back.applyOutline("o");

    const front = new PixelBuf(38, 34);
    // Plump strawberry dome
    front.fillEllipse(19, 20.5, 14.5, 11.8, "r");
    front.fillEllipse(15, 15.0, 6.0, 3.2, "h");
    // Seeds
    const seeds = [[9, 17], [12, 12], [26, 12], [29, 18], [8, 24], [30, 24]];
    for (const [sx, sy] of seeds) front.set(sx, sy, "y");
    // Cute leafy green crown & stem
    front.fillRect(18, 2, 2, 5, "s");
    front.fillEllipse(19, 7.6, 8.5, 2.8, "g");
    front.fillTriangle(11, 7, 15, 12, 19, 8, "g");
    front.fillTriangle(27, 7, 23, 12, 19, 8, "g");
    front.fillEllipse(19, 6.8, 5.5, 1.3, "l");
    // Wide arched cutout
    carveDoorArch(front, 19, 15, 11, 32);
    front.applyOutline("o");

    const full = new PixelBuf(38, 34);
    full.data = back.data.map((v, i) => front.data[i] || v);
    return { back, front, full };
  }

  function buildCastleHouse() {
    const back = new PixelBuf(38, 34);
    back.fillRect(6, 13, 26, 19, "i");
    back.fillRect(6, 28, 26, 4, "p"); // royal carpet inside
    back.applyOutline("o");

    const front = new PixelBuf(38, 34);
    // Cute flag on center spire
    front.fillRect(18, 1, 1, 8, "d");
    front.fillTriangle(19, 1, 25, 3, 19, 5, "p");
    // Twin side towers & battlements
    front.fillRect(3, 8, 6, 24, "b");
    front.fillRect(29, 8, 6, 24, "b");
    for (const bx of [2, 5, 7, 28, 31, 33]) front.fillRect(bx, 6, 2, 3, "h");
    // Center wall & battlements
    front.fillRect(9, 11, 20, 21, "b");
    for (const bx of [10, 14, 18, 22, 26]) front.fillRect(bx, 9, 2, 3, "h");
    // Stone trim
    front.fillRect(9, 12, 20, 2, "s");
    // Royal crest above doorway
    front.fillCircle(19, 13, 2.0, "y");
    // Wide doorway cutout
    carveDoorArch(front, 19, 15, 11, 32);
    front.applyOutline("o");

    const full = new PixelBuf(38, 34);
    full.data = back.data.map((v, i) => front.data[i] || v);
    return { back, front, full };
  }

  // ── 8 Festive & Cozy Pixel Decorations (<=34px tall) ──────
  function buildXmasTreeFrame(step) {
    const b = new PixelBuf(26, 34);
    // Pot & trunk
    b.fillRect(11, 27, 4, 4, "d");
    b.fillRect(8, 29, 10, 3, "r");
    b.fillRect(8, 29, 10, 1, "y");
    // 3 lush pine tiers
    b.fillTriangle(2, 28, 24, 28, 13, 15, "g");
    b.fillTriangle(4, 21, 22, 21, 13, 9, "g");
    b.fillTriangle(6, 14, 20, 14, 13, 4, "l");
    // Shade bottom edges slightly
    b.fillRect(4, 27, 18, 1, "s");
    b.fillRect(6, 20, 14, 1, "s");
    // Golden topper star
    b.fillCircle(13, 3, 1.8, "y");
    b.set(13, 1, "w");
    b.set(13, 3, "w");
    // Twinkling ornaments (alternate brightness between frames 0 & 1!)
    const lights = [
      [10, 12, step ? "w" : "r"],
      [16, 13, step ? "c" : "y"],
      [9, 18, step ? "y" : "c"],
      [14, 17, step ? "r" : "w"],
      [18, 19, step ? "w" : "r"],
      [7, 25, step ? "c" : "y"],
      [12, 23, step ? "r" : "w"],
      [17, 25, step ? "y" : "r"],
      [20, 26, step ? "w" : "c"]
    ];
    for (const [lx, ly, tok] of lights) b.set(lx, ly, tok);
    b.applyOutline("o");
    return b;
  }

  function buildGiftStack() {
    const b = new PixelBuf(22, 18);
    // Large red gift box
    b.fillRect(3, 9, 10, 7, "r");
    b.fillRect(3, 9, 10, 2, "h");
    b.fillRect(7, 9, 2, 7, "y");
    b.fillRect(3, 12, 10, 2, "y");
    b.set(6, 7, "y");
    b.set(9, 7, "y");
    // Side blue gift box
    b.fillRect(12, 11, 7, 5, "b");
    b.fillRect(15, 11, 1, 5, "p");
    b.fillRect(12, 13, 7, 1, "p");
    b.set(14, 9.5, "p");
    b.set(16, 9.5, "p");
    // Tiny top green box
    b.fillRect(5, 4, 6, 4, "g");
    b.fillRect(7, 4, 2, 4, "w");
    b.set(7, 2.5, "w");
    b.set(8, 2.5, "w");
    b.applyOutline("o");
    return b;
  }

  function buildSnowmanFrame(step) {
    const b = new PixelBuf(20, 26);
    // Stick arms (gentle wave)
    b.drawThickLine(3, 12 + (step ? -1 : 1), 6, 15, 0.45, "d");
    b.drawThickLine(17, 12 + (step ? 1 : -1), 14, 15, 0.45, "d");
    // Plump snowballs
    b.fillCircle(10, 20, 5.2, "w");
    b.fillEllipse(10, 22.8, 4.4, 2.0, "s");
    b.fillCircle(10, 11.8, 3.8, "w");
    // Cozy red scarf
    b.fillRect(6, 14, 8, 2, "r");
    b.fillRect(11, 16, 2, 3, "r");
    // Coal eyes & buttons
    b.set(8.5, 10.8, "e");
    b.set(11.5, 10.8, "e");
    b.set(10, 17.8, "e");
    b.set(10, 20.5, "e");
    // Carrot nose
    b.fillRect(10, 12, 3, 1, "c");
    // Top hat
    b.fillRect(6, 7, 8, 1, "e");
    b.fillRect(7, 3, 6, 4, "e");
    b.fillRect(7, 6, 6, 1, "r");
    b.applyOutline("o");
    return b;
  }

  function buildPumpkinFrame(step) {
    const b = new PixelBuf(20, 20);
    // Stem
    b.fillRect(9, 2, 2, 4, "g");
    b.set(11, 3, "g");
    b.set(12, 2, "l");
    // Ribbed round pumpkin
    b.fillEllipse(10, 12.2, 7.6, 5.8, "b");
    b.fillEllipse(10, 12.2, 4.4, 5.8, "h");
    b.fillEllipse(6.5, 12.2, 2.6, 5.2, "s");
    b.fillEllipse(13.5, 12.2, 2.6, 5.2, "s");
    // Glowing carved Jack-o'-lantern face
    const glow = step ? "w" : "y";
    b.fillTriangle(6, 11, 9, 11, 7.5, 8.5, glow);
    b.fillTriangle(11, 11, 14, 11, 12.5, 8.5, glow);
    b.set(10, 12, glow);
    b.fillRect(6, 14, 8, 2, glow);
    b.set(8, 14, "b");
    b.set(11, 15, "b");
    b.applyOutline("o");
    return b;
  }

  function buildWitchDecorFrame(step) {
    const b = new PixelBuf(20, 22);
    // Purple witch hat on left
    b.fillEllipse(7.5, 16.5, 5.5, 1.8, "p");
    b.fillTriangle(3.5, 16.2, 11.5, 16.2, 6.2, 6.5, "p");
    b.fillRect(5, 14, 5, 1.6, "y");
    // Glowing potion bottle on right
    b.fillCircle(15.2, 16.8, 3.0, "g");
    b.fillRect(14.2, 12, 2, 2.5, "w");
    b.set(14.2, 15.8, "w");
    // Floating magic bubbles (alternate height!)
    b.set(15.0, step ? 9 : 10, "l");
    b.set(17.0, step ? 7 : 8.5, "w");
    b.applyOutline("o");
    return b;
  }

  function buildSakuraPlant() {
    const b = new PixelBuf(22, 24);
    // Terracotta pot
    b.fillRect(7, 17, 8, 5, "c");
    b.fillRect(6, 16, 10, 2, "d");
    // Trunk
    b.drawThickLine(11, 16, 10, 10, 1.1, "s");
    b.drawThickLine(10, 12, 14, 9, 0.7, "s");
    // Lush sakura blossom canopy
    b.fillCircle(10, 7.5, 4.8, "p");
    b.fillCircle(15, 8.8, 3.6, "p");
    b.fillCircle(6.5, 9.2, 3.2, "h");
    b.fillCircle(11.5, 5.6, 3.2, "h");
    b.set(9, 6, "w");
    b.set(15, 8, "w");
    b.applyOutline("o");
    return b;
  }

  function buildCozyLampFrame(step) {
    const b = new PixelBuf(16, 30);
    // Wrought iron base & post
    b.fillEllipse(8, 27.2, 4.2, 1.5, "s");
    b.fillRect(7, 11, 2, 16, "s");
    // Lantern glass & warm glow
    b.fillRect(5, 6, 6, 5, step ? "w" : "y");
    b.fillRect(6, 7, 4, 3, "w");
    // Cute lantern cap
    b.fillTriangle(3.5, 6, 12.5, 6, 8, 2.5, "s");
    b.set(8, 2, "y");
    // Subtle outer glow pixels alternating
    if (step) {
      b.set(3, 8, "y");
      b.set(13, 8, "y");
      b.set(8, 12.5, "y");
    }
    b.applyOutline("o");
    return b;
  }

  function buildBalloonBunchFrame(step) {
    const b = new PixelBuf(20, 32);
    const dy = step ? -1 : 1;
    // Strings converging to floor weight
    b.drawThickLine(6, 12 + dy, 10, 27, 0.3, "s");
    b.drawThickLine(10, 10 - dy, 10, 27, 0.3, "s");
    b.drawThickLine(14, 13 + dy, 10, 27, 0.3, "s");
    // Tiny gold weight bag
    b.fillEllipse(10, 28, 2.5, 2.0, "y");
    // 3 cheerful balloons
    b.fillEllipse(6, 8.5 + dy, 3.6, 4.2, "r");
    b.set(4.8, 6.8 + dy, "w");
    b.fillEllipse(14, 9.5 + dy, 3.4, 4.0, "b");
    b.set(12.8, 7.8 + dy, "w");
    b.fillEllipse(10, 6.2 - dy, 3.8, 4.4, "y");
    b.set(8.6, 4.4 - dy, "w");
    b.applyOutline("o");
    return b;
  }

  const BOX_LAYERS = buildCardboardBox();
  const PLUSH_LAYERS = buildPlushBed();
  const WOOD_HOUSE_LAYERS = buildWoodHouse();
  const STRAWBERRY_HOUSE_LAYERS = buildStrawberryHouse();
  const CASTLE_HOUSE_LAYERS = buildCastleHouse();

  const CATNIP_FISH_FRAMES = [buildCatnipFishFrame(0), buildCatnipFishFrame(1)];
  const FEATHER_WAND_FRAMES = [buildFeatherWandFrame(0), buildFeatherWandFrame(1)];
  const SCRATCH_POST_BUF = buildScratchPost();

  const XMAS_TREE_FRAMES = [buildXmasTreeFrame(0), buildXmasTreeFrame(1)];
  const GIFT_STACK_BUF = buildGiftStack();
  const SNOWMAN_FRAMES = [buildSnowmanFrame(0), buildSnowmanFrame(1)];
  const PUMPKIN_FRAMES = [buildPumpkinFrame(0), buildPumpkinFrame(1)];
  const WITCH_DECOR_FRAMES = [buildWitchDecorFrame(0), buildWitchDecorFrame(1)];
  const SAKURA_BUF = buildSakuraPlant();
  const LAMP_FRAMES = [buildCozyLampFrame(0), buildCozyLampFrame(1)];
  const BALLOON_FRAMES = [buildBalloonBunchFrame(0), buildBalloonBunchFrame(1)];

  const TOYS = [
    // ── Interactive Toys ──
    {
      id: "yarn_ball",
      name: "Cuộn len đỏ",
      price: 0,
      kind: "ball",
      desc: "Đặt ở đáy màn hình, bấm để ném cho mèo đuổi!",
      palette: { o: "#450a0a", r: "#ef4444", h: "#fca5a5", d: "#b91c1c" },
      frames: YARN_FRAMES,
      grid: toGrid(YARN_FRAMES[0])
    },
    {
      id: "catnip_fish",
      name: "Cá nhồi cỏ mèo",
      price: 50,
      kind: "ball",
      desc: "Cá bông mềm trượt khắp sàn cho Mochi vồ.",
      palette: { o: "#0c4a6e", c: "#38bdf8", h: "#bae6fd", d: "#0284c7", e: "#0f172a" },
      frames: CATNIP_FISH_FRAMES,
      grid: toGrid(CATNIP_FISH_FRAMES[0])
    },
    {
      id: "toy_mouse",
      name: "Chuột bông chạy cót",
      price: 55,
      kind: "mouse",
      desc: "Chạy lon ton để mèo vồ qua lại.",
      palette: { o: "#1f2937", g: "#94a3b8", l: "#cbd5e1", p: "#f472b6", e: "#0f172a" },
      frames: MOUSE_FRAMES,
      grid: toGrid(MOUSE_FRAMES[0])
    },
    {
      id: "feather_wand",
      name: "Cần câu lông vũ",
      price: 65,
      kind: "ball",
      desc: "Lông vũ kèm chuông leng keng cực cuốn!",
      palette: { o: "#3b0764", w: "#d97706", s: "#cbd5e1", y: "#facc15", p: "#fb7185", b: "#38bdf8", l: "#a7f3d0" },
      frames: FEATHER_WAND_FRAMES,
      grid: toGrid(FEATHER_WAND_FRAMES[0])
    },
    {
      id: "scratch_post",
      name: "Trụ cào móng",
      price: 85,
      kind: "scratch",
      desc: "Mochi tự tới cào móng & đùa quả bông.",
      palette: { o: "#3b1e08", p: "#f472b6", l: "#fbcfe8", r: "#d6b287", s: "#a67c52", b: "#38bdf8", w: "#ffffff" },
      frames: [SCRATCH_POST_BUF],
      grid: toGrid(SCRATCH_POST_BUF)
    },
    {
      id: "laser_pointer",
      name: "Tia laser đỏ",
      price: 90,
      kind: "laser",
      desc: "Kích hoạt chấm đỏ chạy lắt léo 14 giây!",
      palette: { o: "#1e293b", s: "#64748b", l: "#cbd5e1", r: "#ef4444", h: "#fecaca" },
      grid: toGrid(LASER_BUF)
    },
    // ── Beds ──
    {
      id: "cardboard_box",
      name: "Hộp carton huyền thoại",
      price: 75,
      kind: "bed",
      sleepRate: 1.6,
      desc: "Mèo cực mê chui vào ngủ (hồi năng lượng x1.6).",
      palette: { o: "#451a03", b: "#d99b52", l: "#ecc082", d: "#8c5722", s: "#a86e34", h: "#f5deb3" },
      layers: BOX_LAYERS,
      grid: toGrid(BOX_LAYERS.full)
    },
    {
      id: "plush_bed",
      name: "Nệm hoàng gia",
      price: 140,
      kind: "bed",
      sleepRate: 2.0,
      desc: "Nệm êm ái hồi năng lượng x2.0 & tăng vui vẻ.",
      palette: { o: "#3b0764", p: "#c084fc", d: "#7e22ce", l: "#f3e8ff", y: "#facc15" },
      layers: PLUSH_LAYERS,
      grid: toGrid(PLUSH_LAYERS.full)
    },
    // ── Cat Houses (Sleep Priority over floor; random mix with beds!) ──
    {
      id: "wood_house",
      name: "Nhà gỗ ấm cúng",
      price: 160,
      kind: "house",
      sleepRate: 2.2,
      desc: "Ngôi nhà mái ngói ấm áp (hồi NL x2.2).",
      palette: { o: "#2c1608", i: "#1a110e", c: "#9a3412", r: "#dc2626", h: "#f87171", d: "#7f1d1d", b: "#d99b52", s: "#b47b38", l: "#fef3c7" },
      layers: WOOD_HOUSE_LAYERS,
      grid: toGrid(WOOD_HOUSE_LAYERS.full)
    },
    {
      id: "strawberry_house",
      name: "Nhà dâu tây",
      price: 190,
      kind: "house",
      sleepRate: 2.3,
      desc: "Nhà trái dâu ngọt ngào siêu dễ thương (hồi NL x2.3).",
      palette: { o: "#450a0a", i: "#230f14", c: "#fde68a", r: "#f43f5e", h: "#fda4af", y: "#fef08a", g: "#22c55e", l: "#86efac", s: "#15803d" },
      layers: STRAWBERRY_HOUSE_LAYERS,
      grid: toGrid(STRAWBERRY_HOUSE_LAYERS.full)
    },
    {
      id: "castle_house",
      name: "Lâu đài Hoàng Thượng",
      price: 260,
      kind: "house",
      sleepRate: 2.6,
      desc: "Lâu đài nguy nga cho Boss (hồi NL x2.6).",
      palette: { o: "#2e1065", i: "#171029", p: "#f472b6", d: "#7e22ce", b: "#e2e8f0", h: "#f8fafc", s: "#94a3b8", y: "#facc15" },
      layers: CASTLE_HOUSE_LAYERS,
      grid: toGrid(CASTLE_HOUSE_LAYERS.full)
    },
    // ── Festive & Cozy Decorations ──
    {
      id: "xmas_tree",
      name: "Cây thông Giáng Sinh",
      price: 95,
      kind: "decor",
      desc: "Đèn nhấp nháy đón mùa lễ hội cực chill.",
      palette: { o: "#052e16", g: "#16a34a", l: "#4ade80", s: "#14532d", d: "#78350f", r: "#ef4444", y: "#facc15", c: "#38bdf8", w: "#fef9c3" },
      frames: XMAS_TREE_FRAMES,
      grid: toGrid(XMAS_TREE_FRAMES[0])
    },
    {
      id: "gift_stack",
      name: "Bộ hộp quà lễ hội",
      price: 45,
      kind: "decor",
      desc: "Chồng hộp quà ruy-băng xinh xắn đặt cạnh cây thông.",
      palette: { o: "#1f2937", r: "#ef4444", h: "#fca5a5", y: "#facc15", b: "#3b82f6", p: "#f472b6", g: "#22c55e", w: "#ffffff" },
      frames: [GIFT_STACK_BUF],
      grid: toGrid(GIFT_STACK_BUF)
    },
    {
      id: "snowman",
      name: "Người tuyết mini",
      price: 70,
      kind: "decor",
      desc: "Vẫy tay chào bạn mỗi khi học từ vựng.",
      palette: { o: "#1e293b", w: "#f8fafc", s: "#cbd5e1", r: "#ef4444", e: "#0f172a", c: "#f97316", d: "#78350f" },
      frames: SNOWMAN_FRAMES,
      grid: toGrid(SNOWMAN_FRAMES[0])
    },
    {
      id: "halloween_pumpkin",
      name: "Bí ngô Halloween",
      price: 65,
      kind: "decor",
      desc: "Đèn bí ngô Jack-o'-lantern phát sáng lung linh.",
      palette: { o: "#431407", b: "#f97316", h: "#fb923c", s: "#c2410c", g: "#16a34a", l: "#4ade80", y: "#facc15", w: "#fef9c3" },
      frames: PUMPKIN_FRAMES,
      grid: toGrid(PUMPKIN_FRAMES[0])
    },
    {
      id: "witch_hat_decor",
      name: "Góc phép thuật Halloween",
      price: 75,
      kind: "decor",
      desc: "Mũ phù thủy & bình thuốc ma thuật sủi bọt.",
      palette: { o: "#1e1b4b", p: "#9333ea", y: "#facc15", g: "#22c55e", l: "#86efac", w: "#f0fdf4" },
      frames: WITCH_DECOR_FRAMES,
      grid: toGrid(WITCH_DECOR_FRAMES[0])
    },
    {
      id: "sakura_plant",
      name: "Chậu hoa đào",
      price: 60,
      kind: "decor",
      desc: "Cây bonsai hoa anh đào dịu mắt.",
      palette: { o: "#451a03", c: "#d97706", d: "#92400e", s: "#78350f", p: "#f472b6", h: "#fbcfe8", w: "#fff1f2" },
      frames: [SAKURA_BUF],
      grid: toGrid(SAKURA_BUF)
    },
    {
      id: "cozy_lamp",
      name: "Đèn lồng ấm áp",
      price: 55,
      kind: "decor",
      desc: "Ánh đèn vàng nhẹ cho những buổi học tối.",
      palette: { o: "#0f172a", s: "#475569", y: "#facc15", w: "#fef9c3" },
      frames: LAMP_FRAMES,
      grid: toGrid(LAMP_FRAMES[0])
    },
    {
      id: "balloon_bunch",
      name: "Chùm bóng bay tiệc",
      price: 50,
      kind: "decor",
      desc: "Chùm bóng bay nhún nhảy mừng đạt mục tiêu!",
      palette: { o: "#1f2937", s: "#94a3b8", r: "#ef4444", b: "#38bdf8", y: "#facc15", w: "#ffffff" },
      frames: BALLOON_FRAMES,
      grid: toGrid(BALLOON_FRAMES[0])
    }
  ];

  const MICRO_SPRITES = {
    heart: {
      palette: { o: "#881337", r: "#fb7185", h: "#ffe4e6" },
      grid: [
        ".oo.oo.",
        "orrorro",
        "ohrrrro",
        "orrrrro",
        ".orrro.",
        "..oro..",
        "...o..."
      ]
    },
    fish: {
      palette: { o: "#1e3a5f", b: "#38bdf8", l: "#bae6fd" },
      grid: [
        "o..oooo..",
        "oooblloo.",
        "oobloobbo",
        "oobbbbbbo",
        "oooblloo.",
        "o..oooo.."
      ]
    },
    zzz: {
      palette: { w: "#93c5fd" },
      grid: [
        "wwwww..",
        "...w...",
        "..w....",
        ".w.....",
        "wwwww..",
        "......."
      ]
    },
    star: {
      palette: { y: "#facc15", w: "#fef9c3" },
      grid: [
        "...y...",
        "..ywy..",
        "yywwwyy",
        ".ywwwy.",
        "..ywy..",
        ".y...y."
      ]
    },
    coin: {
      palette: { o: "#713f12", y: "#facc15", h: "#fef08a" },
      grid: [
        "..ooo..",
        ".oyhyo.",
        "oyhyyyo",
        "oyyyyyo",
        "oyyyhyo",
        ".oyyyo.",
        "..ooo.."
      ]
    }
  };

  // ── Lookup & Caching Utilities ────────────────────────────
  const _catCache = new Map();
  const _bufCache = new Map();
  const _dataUrlCache = new Map();

  function getBreed(id) {
    return BREEDS.find((b) => b.id === id) || BREEDS[0];
  }
  function getFood(id) {
    return FOODS.find((f) => f.id === id) || null;
  }
  function getToy(id) {
    return TOYS.find((t) => t.id === id) || null;
  }
  function getAccessory(id) {
    return ACCESSORIES.find((a) => a.id === id) || null;
  }
  function getAnimFrameCount(anim) {
    return ANIM_FRAME_COUNTS[anim] || ANIM_FRAME_COUNTS.idle;
  }

  function getBakedCatFrame(breedId, anim, frameIdx, flipX) {
    const breed = getBreed(breedId);
    const total = getAnimFrameCount(anim);
    const f = ((Math.floor(frameIdx) % total) + total) % total;
    const key = `${breed.id}:${anim}:${f}:${flipX ? 1 : 0}`;
    if (_catCache.has(key)) return _catCache.get(key);
    const pose = buildCatPose(breed.id, anim, f);
    const canvas = pose.buf.bakeToCanvas(breed.palette, flipX);
    const entry = {
      canvas,
      anchors: {
        headAnchor: pose.headAnchor,
        eyeAnchor: pose.eyeAnchor,
        neckAnchor: pose.neckAnchor
      }
    };
    _catCache.set(key, entry);
    return entry;
  }

  function getBakedBuf(key, buf, palette, flipX) {
    const fullKey = `${key}:${flipX ? 1 : 0}`;
    if (_bufCache.has(fullKey)) return _bufCache.get(fullKey);
    const canvas = buf.bakeToCanvas(palette, flipX);
    _bufCache.set(fullKey, canvas);
    return canvas;
  }

  function drawGrid(ctx, grid, palette, x, y, scale, flipX = false) {
    if (!grid || !grid.length || !palette) return;
    const w = grid[0].length;
    const h = grid.length;
    const rx = Math.round(x);
    const ry = Math.round(y);
    const s = Math.max(1, Math.round(scale));
    for (let row = 0; row < h; row++) {
      const line = grid[row];
      for (let col = 0; col < line.length; col++) {
        const ch = line[col];
        if (ch === ".") continue;
        const color = palette[ch];
        if (!color) continue;
        const drawCol = flipX ? w - 1 - col : col;
        ctx.fillStyle = color;
        ctx.fillRect(rx + drawCol * s, ry + row * s, s, s);
      }
    }
  }

  function drawCat(ctx, { breedId, anim = "idle", frameIdx = 0, accessoryId = null, x = 0, y = 0, scale = 2, flipX = false }) {
    const s = Math.max(1, Math.round(scale));
    const entry = getBakedCatFrame(breedId, anim, frameIdx, flipX);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(entry.canvas, Math.round(x), Math.round(y), CAT_W * s, CAT_H * s);
    if (accessoryId) {
      drawAccessoryOnCanvas(ctx, accessoryId, entry.anchors, Math.round(x), Math.round(y), s, flipX);
    }
  }

  function drawToyFrame(ctx, toyId, frameIdx, x, y, scale = 2, flipX = false) {
    const toy = getToy(toyId);
    if (!toy) return;
    ctx.imageSmoothingEnabled = false;
    if (toy.frames && toy.frames.length) {
      const f = ((Math.floor(frameIdx) % toy.frames.length) + toy.frames.length) % toy.frames.length;
      const buf = toy.frames[f];
      const canvas = getBakedBuf(`toy:${toyId}:${f}`, buf, toy.palette, flipX);
      ctx.drawImage(canvas, Math.round(x), Math.round(y), buf.w * scale, buf.h * scale);
    } else {
      drawGrid(ctx, toy.grid, toy.palette, x, y, scale, flipX);
    }
  }

  function drawBedBack(ctx, toyId, x, y, scale = 2) {
    const toy = getToy(toyId);
    if (!toy || !toy.layers) return;
    const buf = toy.layers.back;
    const canvas = getBakedBuf(`bed_back:${toyId}`, buf, toy.palette, false);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(canvas, Math.round(x), Math.round(y), buf.w * scale, buf.h * scale);
  }

  function drawBedFront(ctx, toyId, x, y, scale = 2) {
    const toy = getToy(toyId);
    if (!toy || !toy.layers) return;
    const buf = toy.layers.front;
    const canvas = getBakedBuf(`bed_front:${toyId}`, buf, toy.palette, false);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(canvas, Math.round(x), Math.round(y), buf.w * scale, buf.h * scale);
  }

  function renderToDataUrl(grid, palette, pxScale = 3) {
    const key = `g:${pxScale}:${grid.join("/")}:${Object.values(palette).join(",")}`;
    if (_dataUrlCache.has(key)) return _dataUrlCache.get(key);
    const w = grid[0].length;
    const h = grid.length;
    const canvas = document.createElement("canvas");
    canvas.width = w * pxScale;
    canvas.height = h * pxScale;
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingEnabled = false;
    drawGrid(ctx, grid, palette, 0, 0, pxScale, false);
    const url = canvas.toDataURL();
    _dataUrlCache.set(key, url);
    return url;
  }

  function renderCatPreviewDataUrl(breedId, accessoryId = null, pxScale = 3, anim = "idle") {
    const key = `c:${breedId}:${accessoryId || "none"}:${pxScale}:${anim}`;
    if (_dataUrlCache.has(key)) return _dataUrlCache.get(key);
    const canvas = document.createElement("canvas");
    canvas.width = CAT_W * pxScale;
    canvas.height = CAT_H * pxScale;
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingEnabled = false;
    drawCat(ctx, { breedId, anim, frameIdx: 0, accessoryId, x: 0, y: 0, scale: pxScale, flipX: false });
    const url = canvas.toDataURL();
    _dataUrlCache.set(key, url);
    return url;
  }

  global.LexPetSprites = {
    CAT_W,
    CAT_H,
    CAT_GROUND_ROW,
    BREEDS,
    CAT_ANIMATIONS,
    ACCESSORIES,
    FOODS,
    TOYS,
    MICRO_SPRITES,
    getBreed,
    getFood,
    getToy,
    getAccessory,
    getAnimFrameCount,
    drawGrid,
    drawCat,
    drawToyFrame,
    drawBedBack,
    drawBedFront,
    renderToDataUrl,
    renderCatPreviewDataUrl
  };
})(window);
