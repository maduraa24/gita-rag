export const APP_TAGLINE =
  "Bhagavad-gita As It Is: All your questions answered in one book.";

const CARD_W = 1080;
const CARD_H = 1920;

function loadImage(src) {
  return new Promise((resolve, reject) => {
    if (!src) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Could not load image: ${src}`));
    img.src = src;
  });
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapText(ctx, text, maxWidth) {
  const paragraphs = (text || "").replace(/\s*\n\s*/g, "\n").split(/\n+/);
  const allLines = [];

  for (let p = 0; p < paragraphs.length; p++) {
    const words = paragraphs[p].trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;
    let line = "";
    for (const word of words) {
      const test = line ? `${line} ${word}` : word;
      if (ctx.measureText(test).width <= maxWidth) {
        line = test;
      } else {
        if (line) allLines.push(line);
        // Handle extremely long single token cleanly
        if (ctx.measureText(word).width > maxWidth) {
          let chunk = "";
          for (const ch of word) {
            const tryChunk = chunk + ch;
            if (ctx.measureText(tryChunk).width <= maxWidth) {
              chunk = tryChunk;
            } else {
              if (chunk) allLines.push(chunk);
              chunk = ch;
            }
          }
          line = chunk;
        } else {
          line = word;
        }
      }
    }
    if (line) allLines.push(line);
    if (p < paragraphs.length - 1) allLines.push("");
  }

  return allLines;
}

function hasTransparentBackground(img) {
  try {
    const c = document.createElement("canvas");
    c.width = Math.min(img.naturalWidth || img.width, 64);
    c.height = Math.min(img.naturalHeight || img.height, 64);
    const ctx = c.getContext("2d");
    ctx.drawImage(img, 0, 0, c.width, c.height);
    const corners = [
      ctx.getImageData(0, 0, 1, 1).data[3],
      ctx.getImageData(c.width - 1, 0, 1, 1).data[3],
      ctx.getImageData(0, c.height - 1, 1, 1).data[3],
      ctx.getImageData(c.width - 1, c.height - 1, 1, 1).data[3]
    ];
    return corners.some((a) => a < 200);
  } catch {
    return true;
  }
}

function renderTintedShlokaCanvas(img, tintColor = "#5c1818") {
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");

  if (hasTransparentBackground(img)) {
    ctx.drawImage(img, 0, 0, w, h);
    ctx.globalCompositeOperation = "source-in";
    ctx.fillStyle = tintColor;
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = "source-over";
  } else {
    ctx.drawImage(img, 0, 0, w, h);
  }
  return c;
}

function drawCoverBottomRight(ctx, img, w, h) {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  const scale = Math.max(w / iw, h / ih);
  const sw = w / scale;
  const sh = h / scale;
  const sx = iw - sw;
  const sy = ih - sh;
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
}

function paginateLines(lines, firstPageMaxLines, nextPageMaxLines) {
  const pages = [];
  let idx = 0;

  // First page
  let cap = firstPageMaxLines;
  while (idx < lines.length) {
    // Skip leading blank lines
    while (idx < lines.length && lines[idx] === "") idx++;
    if (idx >= lines.length) break;

    let end = Math.min(idx + cap, lines.length);
    // Avoid ending a page on an empty line
    while (end > idx && lines[end - 1] === "") end--;

    // If not the last chunk, prefer breaking at a sentence end inside the last 3 lines
    if (end < lines.length) {
      for (let k = end - 1; k >= Math.max(idx + 3, end - 3); k--) {
        if (/[.!?]["”’']?\s*$/.test(lines[k])) {
          end = k + 1;
          break;
        }
      }
    }

    pages.push(lines.slice(idx, end));
    idx = end;
    cap = nextPageMaxLines;
  }

  return pages.length ? pages : [[""]];
}

function drawBaseCard(ctx, bgImg) {
  // Base warm cream fill
  ctx.fillStyle = "#f1e3c6";
  ctx.fillRect(0, 0, CARD_W, CARD_H);

  // Softly blended painting background (anchored bottom-right so chariot & Krishna stay visible)
  if (bgImg) {
    ctx.save();
    ctx.globalAlpha = 0.92;
    drawCoverBottomRight(ctx, bgImg, CARD_W, CARD_H);
    ctx.restore();
  }

  // Soft warm parchment veil so the painting blends gracefully behind the card
  const veil = ctx.createLinearGradient(0, 0, 0, CARD_H);
  veil.addColorStop(0, "rgba(241, 227, 198, 0.72)");
  veil.addColorStop(0.28, "rgba(246, 234, 210, 0.56)");
  veil.addColorStop(0.62, "rgba(246, 234, 210, 0.34)");
  veil.addColorStop(1, "rgba(59, 36, 16, 0.40)");
  ctx.fillStyle = veil;
  ctx.fillRect(0, 0, CARD_W, CARD_H);

  // Outer refined vignette
  const vig = ctx.createRadialGradient(
    CARD_W * 0.5,
    CARD_H * 0.44,
    260,
    CARD_W * 0.5,
    CARD_H * 0.5,
    1180
  );
  vig.addColorStop(0, "rgba(250, 240, 218, 0)");
  vig.addColorStop(1, "rgba(42, 26, 14, 0.32)");
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, CARD_W, CARD_H);

  // Double antique gold outer border frame
  drawRoundedRect(ctx, 42, 42, CARD_W - 84, CARD_H - 84, 34);
  ctx.strokeStyle = "rgba(184, 134, 47, 0.72)";
  ctx.lineWidth = 3;
  ctx.stroke();

  drawRoundedRect(ctx, 56, 56, CARD_W - 112, CARD_H - 112, 26);
  ctx.strokeStyle = "rgba(184, 134, 47, 0.35)";
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function drawGoldDivider(ctx, cx, y, width = 220) {
  const grad = ctx.createLinearGradient(cx - width / 2, y, cx + width / 2, y);
  grad.addColorStop(0, "rgba(184, 134, 47, 0)");
  grad.addColorStop(0.5, "rgba(184, 134, 47, 0.95)");
  grad.addColorStop(1, "rgba(184, 134, 47, 0)");
  ctx.strokeStyle = grad;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(cx - width / 2, y);
  ctx.lineTo(cx + width / 2, y);
  ctx.stroke();

  // Small center diamond ornament
  ctx.save();
  ctx.translate(cx, y);
  ctx.rotate(Math.PI / 4);
  ctx.fillStyle = "#b8862f";
  ctx.fillRect(-5, -5, 10, 10);
  ctx.restore();
}

function formatChapterVerseHeading(verse) {
  const ch = verse.chapter;
  const vs = verse.verse_start ?? verse.verse;
  const ve = verse.verse_end ?? vs;
  if (vs === ve) return `Chapter ${ch}, Verse ${vs}`;
  return `Chapter ${ch}, Verses ${vs}–${ve}`;
}

function formatPageBadge(ps, pe) {
  if (!ps && !pe) return "";
  if (ps && pe && ps !== pe) return `Pages ${ps}–${pe}`;
  return `Page ${ps || pe}`;
}

/**
 * Generate one or more 1080×1920 PNG share cards for a Bhagavad-gita verse.
 * Never types or generates Sanskrit; uses only the scanned-page crop image.
 * Returns [{ blob, dataUrl, filename, index, total }].
 */
export async function generateShareCards(verse) {
  if (document.fonts && document.fonts.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // proceed with fallback fonts
    }
  }

  const [bgImg, cropImg] = await Promise.all([
    loadImage("/assets/bg.png").catch(() => null),
    verse.sanskrit_image ? loadImage(verse.sanskrit_image).catch(() => null) : Promise.resolve(null)
  ]);

  const tintedShloka = cropImg ? renderTintedShlokaCanvas(cropImg, "#5c1818") : null;

  const headingFont = `"Cormorant Garamond", Georgia, serif`;
  const bodyFont = `"Inter", system-ui, -apple-system, sans-serif`;

  const translationText = (verse.translation || "").trim();
  const chapterHeading = formatChapterVerseHeading(verse);
  const bgLabel =
    verse.label ||
    ((verse.verse_start ?? verse.verse) === (verse.verse_end ?? verse.verse_start ?? verse.verse)
      ? `BG ${verse.chapter}.${verse.verse_start ?? verse.verse}`
      : `BG ${verse.chapter}.${verse.verse_start ?? verse.verse}–${verse.verse_end}`);
  const pageBadge = formatPageBadge(verse.printed_page_start, verse.printed_page_end);

  // Content panel bounds — leaves lower ~18% open enough for the chariot painting to glow warmly
  const panelX = 88;
  const panelW = CARD_W - 176; // 904px
  const innerPadX = 62;
  const textMaxW = panelW - innerPadX * 2; // 780px

  // Header height
  const headerBrandY = 178;
  const taglineY = 236;
  const headerDividerY = 276;
  const panelTopY = 330;
  const panelMaxBottomY = 1605;

  // Measure Sanskrit crop height inside card 1
  let shlokaDrawW = 0;
  let shlokaDrawH = 0;
  let shlokaBoxH = 0;
  if (tintedShloka) {
    const maxW = textMaxW - 28;
    const maxH = 300;
    const ratio = Math.min(maxW / tintedShloka.width, maxH / tintedShloka.height);
    shlokaDrawW = Math.round(tintedShloka.width * ratio);
    shlokaDrawH = Math.round(tintedShloka.height * ratio);
    shlokaBoxH = shlokaDrawH + 68;
  }

  // Fit translation by resizing down smoothly first; if still too tall, split into extra cards
  const firstHeaderBlockH = 170 + (shlokaBoxH ? shlokaBoxH + 54 : 18); // verse label + divider + shloka + Translation label
  const nextHeaderBlockH = 160;
  const bottomPad = 68;
  const availableFirstH = panelMaxBottomY - panelTopY - firstHeaderBlockH - bottomPad;
  const availableNextH = panelMaxBottomY - panelTopY - nextHeaderBlockH - bottomPad;

  const measureCtx = document.createElement("canvas").getContext("2d");

  let chosenSize = 38;
  let lineHeight = 58;
  let pagesLines = [];

  for (let size = 44; size >= 28; size -= 2) {
    const lh = Math.round(size * 1.54);
    measureCtx.font = `500 ${size}px ${headingFont}`;
    // Slightly fuller optical serif sizing
    measureCtx.font = `500 ${size}px ${bodyFont}`;
    const wrapped = wrapText(measureCtx, translationText, textMaxW);
    const totalH = wrapped.length * lh;
    if (totalH <= availableFirstH) {
      chosenSize = size;
      lineHeight = lh;
      pagesLines = [wrapped];
      break;
    }
  }

  if (pagesLines.length === 0) {
    // Use comfortable readable size and paginate cleanly across extra cards (never cut text!)
    chosenSize = 31;
    lineHeight = Math.round(chosenSize * 1.56);
    measureCtx.font = `500 ${chosenSize}px ${bodyFont}`;
    const wrapped = wrapText(measureCtx, translationText, textMaxW);
    const firstCap = Math.max(4, Math.floor(availableFirstH / lineHeight));
    const nextCap = Math.max(6, Math.floor(availableNextH / lineHeight));
    pagesLines = paginateLines(wrapped, firstCap, nextCap);
  }

  const totalCards = pagesLines.length;
  const results = [];

  for (let pageIdx = 0; pageIdx < totalCards; pageIdx++) {
    const canvas = document.createElement("canvas");
    canvas.width = CARD_W;
    canvas.height = CARD_H;
    const ctx = canvas.getContext("2d");

    drawBaseCard(ctx, bgImg);

    // Top branding: Gita Sarathi
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = "#6b1e1e";
    ctx.font = `700 84px ${headingFont}`;
    ctx.fillText("Gita Sarathi", CARD_W / 2, headerBrandY);

    // Tagline
    ctx.fillStyle = "#3b2412";
    ctx.font = `500 24px ${bodyFont}`;
    ctx.fillText(APP_TAGLINE, CARD_W / 2, taglineY);

    drawGoldDivider(ctx, CARD_W / 2, headerDividerY, 260);

    // Calculate snug, balanced frosted parchment card height
    const lines = pagesLines[pageIdx];
    const textBlockH = lines.length * lineHeight;
    const headerBlockH = pageIdx === 0 ? firstHeaderBlockH : nextHeaderBlockH;
    const desiredPanelH = headerBlockH + textBlockH + bottomPad + (totalCards > 1 ? 42 : 0);
    const panelH = Math.min(panelMaxBottomY - panelTopY, Math.max(540, desiredPanelH));

    // Gently center short cards vertically inside the upper-middle area so chariot stays clear below
    const freeSpace = panelMaxBottomY - panelTopY - panelH;
    const cardY = panelTopY + Math.round(freeSpace * 0.28);

    // Card drop shadow + translucent warm parchment surface
    ctx.save();
    ctx.shadowColor = "rgba(42, 26, 14, 0.24)";
    ctx.shadowBlur = 42;
    ctx.shadowOffsetY = 18;
    drawRoundedRect(ctx, panelX, cardY, panelW, panelH, 32);
    ctx.fillStyle = "rgba(250, 240, 218, 0.80)";
    ctx.fill();
    ctx.restore();

    drawRoundedRect(ctx, panelX, cardY, panelW, panelH, 32);
    ctx.strokeStyle = "rgba(184, 134, 47, 0.72)";
    ctx.lineWidth = 2.5;
    ctx.stroke();

    let cursorY = cardY + 62;

    // Chapter & verse title
    ctx.textAlign = "center";
    ctx.fillStyle = "#6b1e1e";
    ctx.font = `700 48px ${headingFont}`;
    ctx.fillText(
      pageIdx === 0 ? chapterHeading : `${chapterHeading} (continued)`,
      CARD_W / 2,
      cursorY
    );
    cursorY += 38;

    // Short meta line: BG X.Y · Page N
    const metaParts = [bgLabel];
    if (pageBadge) metaParts.push(pageBadge);
    if (totalCards > 1) metaParts.push(`Card ${pageIdx + 1} of ${totalCards}`);
    ctx.fillStyle = "#8b5e24";
    ctx.font = `600 22px ${bodyFont}`;
    ctx.fillText(metaParts.join("  ·  "), CARD_W / 2, cursorY);
    cursorY += 36;

    // Sanskrit scanned-page crop (first card only)
    if (pageIdx === 0 && tintedShloka) {
      const boxX = panelX + innerPadX;
      const boxY = cursorY;
      drawRoundedRect(ctx, boxX, boxY, textMaxW, shlokaBoxH, 20);
      ctx.fillStyle = "rgba(241, 227, 198, 0.86)";
      ctx.fill();
      ctx.strokeStyle = "rgba(184, 134, 47, 0.45)";
      ctx.lineWidth = 1.8;
      ctx.stroke();

      const drawX = Math.round(CARD_W / 2 - shlokaDrawW / 2);
      const drawY = Math.round(boxY + (shlokaBoxH - shlokaDrawH) / 2);
      ctx.drawImage(tintedShloka, drawX, drawY, shlokaDrawW, shlokaDrawH);
      cursorY += shlokaBoxH + 40;
    } else {
      drawGoldDivider(ctx, CARD_W / 2, cursorY - 6, 180);
      cursorY += 28;
    }

    // "TRANSLATION" micro-heading
    ctx.fillStyle = "#8b5e24";
    ctx.font = `700 20px ${bodyFont}`;
    ctx.fillText(
      pageIdx === 0 ? "TRANSLATION" : "TRANSLATION (CONTINUED)",
      CARD_W / 2,
      cursorY
    );
    cursorY += Math.round(chosenSize * 1.38);

    // Translation body text
    ctx.textAlign = "center";
    ctx.fillStyle = "#2a1a0e";
    ctx.font = `500 ${chosenSize}px ${bodyFont}`;
    for (const line of lines) {
      if (line === "") {
        cursorY += Math.round(lineHeight * 0.55);
      } else {
        ctx.fillText(line, CARD_W / 2, cursorY);
        cursorY += lineHeight;
      }
    }

    // Subtle continuation cue
    if (totalCards > 1 && pageIdx < totalCards - 1) {
      ctx.fillStyle = "#8b5e24";
      ctx.font = `600 21px ${bodyFont}`;
      ctx.fillText(`Continued on card ${pageIdx + 2} of ${totalCards} →`, CARD_W / 2, cardY + panelH - 30);
    }

    // Bottom footer pill over painting edge for crisp contrast
    const footerText = "A.C. Bhaktivedanta Swami Prabhupada · 1972 Edition";
    const footerY = CARD_H - 96;
    ctx.font = `600 22px ${bodyFont}`;
    const fw = ctx.measureText(footerText).width + 64;
    drawRoundedRect(ctx, CARD_W / 2 - fw / 2, footerY - 30, fw, 46, 23);
    ctx.fillStyle = "rgba(42, 26, 14, 0.52)";
    ctx.fill();
    ctx.fillStyle = "#faf0da";
    ctx.fillText(footerText, CARD_W / 2, footerY + 1);

    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
    const dataUrl = canvas.toDataURL("image/png");
    const safeLabel = bgLabel.replace(/[^A-Za-z0-9.\-_]+/g, "_");
    const filename =
      totalCards === 1
        ? `GitaSarathi_${safeLabel}.png`
        : `GitaSarathi_${safeLabel}_${pageIdx + 1}of${totalCards}.png`;

    results.push({ blob, dataUrl, filename, index: pageIdx, total: totalCards });
  }

  return results;
}

export function downloadCard(card) {
  const url = URL.createObjectURL(card.blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = card.filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
