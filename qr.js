// Minimal QR encoder — byte mode, EC level M, versions 1-10
// Self-contained: no external libraries, no network calls.
var QR = (function () {
  "use strict";

  // version: [totalCodewords, ecPerBlock, g1blocks, g1data, g2blocks, g2data]
  var TABLE = {
    1:  [26, 10, 1, 16, 0, 0],
    2:  [44, 16, 1, 28, 0, 0],
    3:  [70, 26, 1, 44, 0, 0],
    4:  [100, 18, 2, 32, 0, 0],
    5:  [134, 24, 2, 43, 0, 0],
    6:  [172, 16, 4, 27, 0, 0],
    7:  [196, 18, 4, 31, 0, 0],
    8:  [242, 22, 2, 38, 2, 39],
    9:  [292, 22, 3, 36, 2, 37],
    10: [346, 26, 4, 43, 1, 44]
  };

  var ALIGN = {
    1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30],
    6: [6, 34], 7: [6, 22, 38], 8: [6, 24, 42],
    9: [6, 26, 46], 10: [6, 28, 50]
  };

  var EXP = [], LOG = [];
  (function () {
    var x = 1, i;
    for (i = 0; i < 255; i++) {
      EXP[i] = x;
      LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
  })();

  function gmul(a, b) {
    if (a === 0 || b === 0) return 0;
    return EXP[LOG[a] + LOG[b]];
  }

  function rsGen(n) {
    var g = [1], i, j, ng;
    for (i = 0; i < n; i++) {
      ng = [];
      for (j = 0; j < g.length + 1; j++) ng.push(0);
      for (j = 0; j < g.length; j++) {
        ng[j] ^= g[j];
        ng[j + 1] ^= gmul(g[j], EXP[i]);
      }
      g = ng;
    }
    return g;
  }

  function rsEncode(data, ecLen) {
    var gen = rsGen(ecLen);
    var res = data.slice();
    var i, j;
    for (i = 0; i < ecLen; i++) res.push(0);
    for (i = 0; i < data.length; i++) {
      var coef = res[i];
      if (coef !== 0) {
        for (j = 0; j < gen.length; j++) {
          res[i + j] ^= gmul(gen[j], coef);
        }
      }
    }
    return res.slice(data.length);
  }

  function utf8Bytes(str) {
    var out = [], i, c;
    for (i = 0; i < str.length; i++) {
      c = str.charCodeAt(i);
      if (c < 0x80) {
        out.push(c);
      } else if (c < 0x800) {
        out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
      } else if (c < 0xd800 || c >= 0xe000) {
        out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
      } else {
        i++;
        c = 0x10000 + (((c & 0x3ff) << 10) | (str.charCodeAt(i) & 0x3ff));
        out.push(
          0xf0 | (c >> 18),
          0x80 | ((c >> 12) & 63),
          0x80 | ((c >> 6) & 63),
          0x80 | (c & 63)
        );
      }
    }
    return out;
  }

  function capacity(version) {
    var t = TABLE[version];
    return t[2] * t[3] + t[4] * t[5];
  }

  function pickVersion(byteLen) {
    var v, bits, countBits;
    for (v = 1; v <= 10; v++) {
      countBits = v < 10 ? 8 : 16;
      bits = 4 + countBits + byteLen * 8;
      if (bits <= capacity(v) * 8) return v;
    }
    return 0;
  }

  function buildCodewords(bytes, version) {
    var t = TABLE[version];
    var totalData = capacity(version);
    var bits = [];
    var i, b;

    function push(val, len) {
      for (var k = len - 1; k >= 0; k--) bits.push((val >> k) & 1);
    }

    push(4, 4);                                  // byte mode
    push(bytes.length, version < 10 ? 8 : 16);   // length

    for (i = 0; i < bytes.length; i++) push(bytes[i], 8);

    var maxBits = totalData * 8;
    var term = Math.min(4, maxBits - bits.length);
    for (i = 0; i < term; i++) bits.push(0);
    while (bits.length % 8 !== 0) bits.push(0);

    var dataBytes = [];
    for (i = 0; i < bits.length; i += 8) {
      b = 0;
      for (var j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
      dataBytes.push(b);
    }
    var pad = [0xec, 0x11], p = 0;
    while (dataBytes.length < totalData) {
      dataBytes.push(pad[p % 2]);
      p++;
    }

    var blocks = [], offset = 0;
    var ecLen = t[1];
    var specs = [];
    for (i = 0; i < t[2]; i++) specs.push(t[3]);
    for (i = 0; i < t[4]; i++) specs.push(t[5]);

    for (i = 0; i < specs.length; i++) {
      var d = dataBytes.slice(offset, offset + specs[i]);
      offset += specs[i];
      blocks.push({ data: d, ec: rsEncode(d, ecLen) });
    }

    var out = [], maxD = 0, k;
    for (i = 0; i < blocks.length; i++) {
      if (blocks[i].data.length > maxD) maxD = blocks[i].data.length;
    }
    for (i = 0; i < maxD; i++) {
      for (k = 0; k < blocks.length; k++) {
        if (i < blocks[k].data.length) out.push(blocks[k].data[i]);
      }
    }
    for (i = 0; i < ecLen; i++) {
      for (k = 0; k < blocks.length; k++) out.push(blocks[k].ec[i]);
    }

    return out;
  }

  function makeMatrix(version) {
    var size = version * 4 + 17;
    var m = [], r, c;
    for (r = 0; r < size; r++) {
      m.push([]);
      for (c = 0; c < size; c++) m[r].push(null);
    }
    return m;
  }

  function placeFinder(m, row, col) {
    var r, c;
    for (r = -1; r <= 7; r++) {
      for (c = -1; c <= 7; c++) {
        var rr = row + r, cc = col + c;
        if (rr < 0 || cc < 0 || rr >= m.length || cc >= m.length) continue;
        var on = (r >= 0 && r <= 6 && (c === 0 || c === 6)) ||
                 (c >= 0 && c <= 6 && (r === 0 || r === 6)) ||
                 (r >= 2 && r <= 4 && c >= 2 && c <= 4);
        m[rr][cc] = on ? 1 : 0;
      }
    }
  }

  function placeAlignment(m, version) {
    var pos = ALIGN[version], i, j, r, c;
    for (i = 0; i < pos.length; i++) {
      for (j = 0; j < pos.length; j++) {
        var row = pos[i], col = pos[j];
        if (m[row][col] !== null) continue;
        for (r = -2; r <= 2; r++) {
          for (c = -2; c <= 2; c++) {
            var on = Math.max(Math.abs(r), Math.abs(c)) !== 1;
            m[row + r][col + c] = on ? 1 : 0;
          }
        }
      }
    }
  }

  function bitLen(x) {
    var n = 0;
    while (x) { n++; x >>= 1; }
    return n;
  }

  function bchFormat(mask) {
    var data = (0 << 3) | mask; // EC level M = 00
    var d = data << 10;
    var g = 0x537;
    while (bitLen(d) - bitLen(g) >= 0) {
      d ^= g << (bitLen(d) - bitLen(g));
    }
    return ((data << 10) | d) ^ 0x5412;
  }

  function bchVersion(version) {
    var d = version << 12;
    var g = 0x1f25;
    while (bitLen(d) - bitLen(g) >= 0) {
      d ^= g << (bitLen(d) - bitLen(g));
    }
    return (version << 12) | d;
  }

  function placeFormat(m, mask) {
    var size = m.length;
    var bits = bchFormat(mask);
    var i;
    function bit(idx) { return (bits >> idx) & 1; }

    for (i = 0; i <= 5; i++) m[8][i] = bit(14 - i);
    m[8][7] = bit(8);
    m[8][8] = bit(7);
    m[7][8] = bit(6);
    for (i = 9; i <= 14; i++) m[14 - i][8] = bit(14 - i);

    for (i = 0; i <= 6; i++) m[size - 1 - i][8] = bit(14 - i);
    for (i = 0; i <= 7; i++) m[8][size - 8 + i] = bit(7 - i);

    m[size - 8][8] = 1;
  }

  function placeVersion(m, version) {
    if (version < 7) return;
    var size = m.length;
    var bits = bchVersion(version);
    var i;
    for (i = 0; i < 18; i++) {
      var on = (bits >> i) & 1;
      var a = Math.floor(i / 3);
      var b = i % 3;
      m[size - 11 + b][a] = on;
      m[a][size - 11 + b] = on;
    }
  }

  function reserve(m, version) {
    placeFinder(m, 0, 0);
    placeFinder(m, 0, m.length - 7);
    placeFinder(m, m.length - 7, 0);
    placeAlignment(m, version);

    var i;
    for (i = 8; i < m.length - 8; i++) {
      if (m[6][i] === null) m[6][i] = (i % 2 === 0) ? 1 : 0;
      if (m[i][6] === null) m[i][6] = (i % 2 === 0) ? 1 : 0;
    }

    for (i = 0; i < 9; i++) {
      if (m[8][i] === null) m[8][i] = 0;
      if (m[i][8] === null) m[i][8] = 0;
    }
    for (i = 0; i < 8; i++) {
      if (m[8][m.length - 1 - i] === null) m[8][m.length - 1 - i] = 0;
      if (m[m.length - 1 - i][8] === null) m[m.length - 1 - i][8] = 0;
    }
    m[m.length - 8][8] = 1;

    if (version >= 7) {
      var a, b;
      for (i = 0; i < 18; i++) {
        a = Math.floor(i / 3);
        b = i % 3;
        if (m[m.length - 11 + b][a] === null) m[m.length - 11 + b][a] = 0;
        if (m[a][m.length - 11 + b] === null) m[a][m.length - 11 + b] = 0;
      }
    }
  }

  function placeData(m, codewords) {
    var size = m.length;
    var bitIdx = 0;
    var totalBits = codewords.length * 8;
    var right = size - 1;
    var upward = true;

    while (right > 0) {
      if (right === 6) right--;
      for (var vert = 0; vert < size; vert++) {
        var row = upward ? size - 1 - vert : vert;
        for (var k = 0; k < 2; k++) {
          var col = right - k;
          if (m[row][col] !== null) continue;
          var bitVal = 0;
          if (bitIdx < totalBits) {
            bitVal = (codewords[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1;
            bitIdx++;
          }
          m[row][col] = bitVal;
        }
      }
      upward = !upward;
      right -= 2;
    }
  }

  function maskFn(mask, r, c) {
    switch (mask) {
      case 0: return (r + c) % 2 === 0;
      case 1: return r % 2 === 0;
      case 2: return c % 3 === 0;
      case 3: return (r + c) % 3 === 0;
      case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
      case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
      case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
      case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
    }
    return false;
  }

  function isFunctionModule(version, r, c) {
    var size = version * 4 + 17;
    if (r === 6 || c === 6) return true;
    if (r < 9 && c < 9) return true;
    if (r < 9 && c >= size - 8) return true;
    if (r >= size - 8 && c < 9) return true;

    if (version >= 7) {
      var vi;
      for (vi = 0; vi < 18; vi++) {
        var va = Math.floor(vi / 3), vb = vi % 3;
        if (r === size - 11 + vb && c === va) return true;
        if (c === size - 11 + vb && r === va) return true;
      }
    }

    var pos = ALIGN[version], i, j;
    for (i = 0; i < pos.length; i++) {
      for (j = 0; j < pos.length; j++) {
        if (Math.abs(r - pos[i]) <= 2 && Math.abs(c - pos[j]) <= 2) {
          if ((pos[i] < 9 && pos[j] < 9) ||
              (pos[i] < 9 && pos[j] > size - 9) ||
              (pos[i] > size - 9 && pos[j] < 9)) continue;
          return true;
        }
      }
    }
    return false;
  }

  function penalty(m) {
    var size = m.length, score = 0, r, c, i, run, dark;

    for (r = 0; r < size; r++) {
      run = 1;
      for (c = 1; c < size; c++) {
        if (m[r][c] === m[r][c - 1]) { run++; }
        else { if (run >= 5) score += 3 + (run - 5); run = 1; }
      }
      if (run >= 5) score += 3 + (run - 5);
    }
    for (c = 0; c < size; c++) {
      run = 1;
      for (r = 1; r < size; r++) {
        if (m[r][c] === m[r - 1][c]) { run++; }
        else { if (run >= 5) score += 3 + (run - 5); run = 1; }
      }
      if (run >= 5) score += 3 + (run - 5);
    }

    for (r = 0; r < size - 1; r++) {
      for (c = 0; c < size - 1; c++) {
        var v = m[r][c];
        if (v === m[r][c + 1] && v === m[r + 1][c] && v === m[r + 1][c + 1]) {
          score += 3;
        }
      }
    }

    var pat1 = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0];
    var pat2 = [0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1];
    function matchAt(get, start) {
      var a = true, b = true;
      for (i = 0; i < 11; i++) {
        if (get(start + i) !== pat1[i]) a = false;
        if (get(start + i) !== pat2[i]) b = false;
      }
      return a || b;
    }
    for (r = 0; r < size; r++) {
      for (c = 0; c + 11 <= size; c++) {
        if (matchAt(function (x) { return m[r][x]; }, c)) score += 40;
      }
    }
    for (c = 0; c < size; c++) {
      for (r = 0; r + 11 <= size; r++) {
        if (matchAt(function (x) { return m[x][c]; }, r)) score += 40;
      }
    }

    dark = 0;
    for (r = 0; r < size; r++) {
      for (c = 0; c < size; c++) if (m[r][c]) dark++;
    }
    var ratio = Math.abs((dark * 100) / (size * size) - 50);
    score += Math.floor(ratio / 5) * 10;

    return score;
  }

  function build(text) {
    var bytes = utf8Bytes(text);
    var version = pickVersion(bytes.length);
    if (!version) return null;

    var codewords = buildCodewords(bytes, version);
    var base = makeMatrix(version);
    reserve(base, version);
    placeData(base, codewords);
    placeVersion(base, version);

    var best = null, bestScore = Infinity, bestMask = 0;
    for (var mask = 0; mask < 8; mask++) {
      var m = base.map(function (row) { return row.slice(); });
      var r, c;
      for (r = 0; r < m.length; r++) {
        for (c = 0; c < m.length; c++) {
          if (isFunctionModule(version, r, c)) continue;
          if (maskFn(mask, r, c)) m[r][c] ^= 1;
        }
      }
      placeFormat(m, mask);
      var s = penalty(m);
      if (s < bestScore) { bestScore = s; best = m; bestMask = mask; }
    }

    return { version: version, size: best.length, mask: bestMask, matrix: best };
  }

  return { build: build };
})();
