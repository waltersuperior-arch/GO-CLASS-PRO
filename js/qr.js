(function (global) {
  'use strict';

  // Pure-JS ISO/IEC 18004 QR Code Generator (Byte mode, ECC Level L, Versions 1-4)
  const GF_EXP = new Uint8Array(512);
  const GF_LOG = new Uint8Array(256);
  (function initGF() {
    let x = 1;
    for (let i = 0; i < 255; i++) {
      GF_EXP[i] = x;
      GF_LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i++) {
      GF_EXP[i] = GF_EXP[i - 255];
    }
  })();

  function gfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return GF_EXP[GF_LOG[a] + GF_LOG[b]];
  }

  function rsGeneratorPoly(degree) {
    let poly = [1];
    for (let i = 0; i < degree; i++) {
      const next = new Array(poly.length + 1).fill(0);
      const factor = GF_EXP[i];
      for (let j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], factor);
      }
      poly = next;
    }
    return poly;
  }

  function rsRemainder(data, eccLen) {
    const gen = rsGeneratorPoly(eccLen);
    const res = new Array(eccLen).fill(0);
    for (let i = 0; i < data.length; i++) {
      const factor = data[i] ^ res[0];
      res.shift();
      res.push(0);
      if (factor !== 0) {
        for (let j = 0; j < eccLen; j++) {
          res[j] ^= gfMul(gen[j + 1], factor);
        }
      }
    }
    return res;
  }

  // Single-block ECC Level L capacities for Versions 1..4
  const VERSIONS = [
    { version: 1, size: 21, dataCodewords: 19, eccCodewords: 7, align: [] },
    { version: 2, size: 25, dataCodewords: 34, eccCodewords: 10, align: [6, 18] },
    { version: 3, size: 29, dataCodewords: 55, eccCodewords: 15, align: [6, 22] },
    { version: 4, size: 33, dataCodewords: 80, eccCodewords: 20, align: [6, 26] }
  ];

  function encodeBytes(text) {
    const bytes = new TextEncoder().encode(text);
    const spec = VERSIONS.find((v) => bytes.length + 2 <= v.dataCodewords);
    if (!spec) {
      // Truncate safely if an unusually long ID is passed
      return encodeBytes(text.slice(0, 76));
    }

    const bits = [];
    const pushBits = (val, len) => {
      for (let i = len - 1; i >= 0; i--) {
        bits.push((val >>> i) & 1);
      }
    };

    // Mode 0100 (Byte), Char count (8 bits for V1-V9)
    pushBits(0b0100, 4);
    pushBits(bytes.length, 8);
    for (const b of bytes) pushBits(b, 8);

    const maxBits = spec.dataCodewords * 8;
    const terminatorLen = Math.min(4, maxBits - bits.length);
    pushBits(0, terminatorLen);
    while (bits.length % 8 !== 0) bits.push(0);

    const codewords = [];
    for (let i = 0; i < bits.length; i += 8) {
      let byte = 0;
      for (let b = 0; b < 8; b++) byte = (byte << 1) | bits[i + b];
      codewords.push(byte);
    }

    const pads = [0xec, 0x11];
    let padIdx = 0;
    while (codewords.length < spec.dataCodewords) {
      codewords.push(pads[padIdx % 2]);
      padIdx++;
    }

    const ecc = rsRemainder(codewords, spec.eccCodewords);
    const allCodewords = codewords.concat(ecc);
    return { spec, allCodewords };
  }

  function createEmptyMatrix(size) {
    return Array.from({ length: size }, () => new Int8Array(size).fill(-1));
  }

  function placeFinder(matrix, reserved, r0, c0) {
    const size = matrix.length;
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = r0 + dr;
        const c = c0 + dc;
        if (r < 0 || r >= size || c < 0 || c >= size) continue;
        const isBorder = dr === -1 || dr === 7 || dc === -1 || dc === 7;
        const isOuter = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        const isInner = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        matrix[r][c] = !isBorder && (isOuter || isInner) ? 1 : 0;
        reserved[r][c] = 1;
      }
    }
  }

  function placeAlignment(matrix, reserved, centerR, centerC) {
    for (let dr = -2; dr <= 2; dr++) {
      for (let dc = -2; dc <= 2; dc++) {
        const r = centerR + dr;
        const c = centerC + dc;
        if (reserved[r][c]) return;
      }
    }
    for (let dr = -2; dr <= 2; dr++) {
      for (let dc = -2; dc <= 2; dc++) {
        const r = centerR + dr;
        const c = centerC + dc;
        const isDark = Math.abs(dr) === 2 || Math.abs(dc) === 2 || (dr === 0 && dc === 0);
        matrix[r][c] = isDark ? 1 : 0;
        reserved[r][c] = 1;
      }
    }
  }

  function computeFormatBits(maskPattern) {
    // ECC Level L = 01
    const data = (0b01 << 3) | maskPattern;
    let rem = data << 10;
    const poly = 0x537;
    for (let bit = 14; bit >= 10; bit--) {
      if ((rem >>> bit) & 1) {
        rem ^= poly << (bit - 10);
      }
    }
    return ((data << 10) | rem) ^ 0x5412;
  }

  function applyFormat(matrix, reserved, maskPattern) {
    const size = matrix.length;
    const fmt = computeFormatBits(maskPattern);
    const getBit = (i) => (fmt >>> i) & 1;

    // Around top-left
    const coords1 = [
      [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
      [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]
    ];
    for (let i = 0; i < 15; i++) {
      const [r, c] = coords1[i];
      matrix[r][c] = getBit(14 - i);
      reserved[r][c] = 1;
    }

    // Bottom-left + top-right
    for (let i = 0; i < 7; i++) {
      matrix[size - 1 - i][8] = getBit(i);
      reserved[size - 1 - i][8] = 1;
    }
    for (let i = 0; i < 8; i++) {
      matrix[8][size - 8 + i] = getBit(7 + i);
      reserved[8][size - 8 + i] = 1;
    }

    // Dark module
    matrix[size - 8][8] = 1;
    reserved[size - 8][8] = 1;
  }

  function maskFn(maskId, r, c) {
    switch (maskId) {
      case 0: return (r + c) % 2 === 0;
      case 1: return r % 2 === 0;
      case 2: return c % 3 === 0;
      case 3: return (r + c) % 3 === 0;
      case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
      case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
      case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
      case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
      default: return false;
    }
  }

  function penaltyScore(matrix) {
    const n = matrix.length;
    let score = 0;

    // Rule 1: adjacent modules in row/col
    for (let r = 0; r < n; r++) {
      let run = 1;
      for (let c = 1; c < n; c++) {
        if (matrix[r][c] === matrix[r][c - 1]) {
          run++;
          if (run === 5) score += 3;
          else if (run > 5) score += 1;
        } else {
          run = 1;
        }
      }
    }
    for (let c = 0; c < n; c++) {
      let run = 1;
      for (let r = 1; r < n; r++) {
        if (matrix[r][c] === matrix[r - 1][c]) {
          run++;
          if (run === 5) score += 3;
          else if (run > 5) score += 1;
        } else {
          run = 1;
        }
      }
    }

    // Rule 2: 2x2 blocks
    for (let r = 0; r < n - 1; r++) {
      for (let c = 0; c < n - 1; c++) {
        const v = matrix[r][c];
        if (v === matrix[r][c + 1] && v === matrix[r + 1][c] && v === matrix[r + 1][c + 1]) {
          score += 3;
        }
      }
    }

    return score;
  }

  function buildMatrix(text) {
    const { spec, allCodewords } = encodeBytes(text);
    const size = spec.size;

    const baseMatrix = createEmptyMatrix(size);
    const reserved = createEmptyMatrix(size).map((row) => row.fill(0));

    placeFinder(baseMatrix, reserved, 0, 0);
    placeFinder(baseMatrix, reserved, 0, size - 7);
    placeFinder(baseMatrix, reserved, size - 7, 0);

    // Timing patterns
    for (let i = 8; i < size - 8; i++) {
      const bit = i % 2 === 0 ? 1 : 0;
      if (!reserved[6][i]) {
        baseMatrix[6][i] = bit;
        reserved[6][i] = 1;
      }
      if (!reserved[i][6]) {
        baseMatrix[i][6] = bit;
        reserved[i][6] = 1;
      }
    }

    // Alignment patterns
    if (spec.align.length >= 2) {
      for (const r of spec.align) {
        for (const c of spec.align) {
          placeAlignment(baseMatrix, reserved, r, c);
        }
      }
    }

    // Reserve format area before placing data
    applyFormat(baseMatrix, reserved, 0);

    const dataBits = [];
    for (const cw of allCodewords) {
      for (let b = 7; b >= 0; b--) {
        dataBits.push((cw >>> b) & 1);
      }
    }

    let bestMatrix = null;
    let bestScore = Infinity;

    for (let m = 0; m < 8; m++) {
      const mat = baseMatrix.map((row) => Int8Array.from(row));
      const res = reserved.map((row) => Int8Array.from(row));
      applyFormat(mat, res, m);

      let bitIdx = 0;
      let up = true;
      for (let col = size - 1; col > 0; col -= 2) {
        if (col === 6) col--;
        for (let step = 0; step < size; step++) {
          const row = up ? size - 1 - step : step;
          for (let d = 0; d < 2; d++) {
            const c = col - d;
            if (!res[row][c]) {
              const bit = bitIdx < dataBits.length ? dataBits[bitIdx++] : 0;
              mat[row][c] = maskFn(m, row, c) ? bit ^ 1 : bit;
            }
          }
        }
        up = !up;
      }

      const sc = penaltyScore(mat);
      if (sc < bestScore) {
        bestScore = sc;
        bestMatrix = mat;
      }
    }

    return bestMatrix;
  }

  function renderQRCodeSVG(text, pixelSize = 180) {
    const matrix = buildMatrix(String(text || 'GO-CLASS'));
    const count = matrix.length;
    const quiet = 2;
    const total = count + quiet * 2;
    let paths = '';
    for (let r = 0; r < count; r++) {
      for (let c = 0; c < count; c++) {
        if (matrix[r][c] === 1) {
          paths += `<rect x="${c + quiet}" y="${r + quiet}" width="1" height="1" />`;
        }
      }
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${pixelSize}" height="${pixelSize}" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges" role="img" aria-label="Código QR de estudiante">
      <rect width="${total}" height="${total}" fill="#ffffff"/>
      <g fill="#0f172a">${paths}</g>
    </svg>`;
  }

  global.GoClassQR = {
    renderQRCodeSVG
  };
})(window);
