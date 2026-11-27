// swift-diff — a faster drop-in for makefun-diff 1.0.0.
//
// It returns, for every input, byte for byte the patch makefun-diff 1.0.0
// returns, and it does so with much less CPU. The shape of the work:
//
//   * intern every distinct line to a small integer once, so the whole
//     search compares integers instead of strings (a line's "\n", or its
//     absence on a text's last line, is part of its identity);
//   * trim the common prefix, then the common suffix of what is left;
//   * run Myers's greedy search on the integers, keeping the full trace —
//     one flat Int32Array, row d starting at d*d — so backtracking finds
//     exactly the script the reference's tie-break picks (a deletion wins
//     when deletion and insertion reach the same point, no diagonal is
//     pruned, every snake is followed as far as it goes);
//   * build the patch from the recovered script with one join.
//
// No dependencies, no I/O, nothing read from outside this module.

/** The patch's first word. */
const FORMAT = 'makefun-diff/1';
/** The kept lines a hunk shows before and after each change run. */
const CONTEXT = 3;

const KEEP = 0;
const DELETE = 1;
const INSERT = 2;

/**
 * The search's trace, kept between calls: one flat Int32Array, row d
 * starting at d*d. It only ever grows, to the largest edit distance seen,
 * so the four cases of a set share it instead of allocating (and throwing
 * away) tens of megabytes per case. It holds no result, only scratch: every
 * row a run reads is filled with -1 before the run writes it.
 */
let traceBuf = new Int32Array(1024);

/** makefun-diff 1.0.0's answer for one case's input. */
export function run(input) {
  if (input === null || typeof input !== 'object' || typeof input.old !== 'string' || typeof input.new !== 'string') {
    throw new TypeError('makefun-diff: the input is { old, new }, two strings');
  }

  // ---- lines as integers -----------------------------------------------
  // One id per distinct line. Two maps so that a line ending in "\n" and a
  // bare last line with the same characters never share an id: only a
  // text's last line can lack its newline.
  const ids = new Map();
  const tailIds = new Map();
  const lineText = []; // id -> the line without its "\n"
  const lineNL = []; // id -> 1 when the line ends with "\n"
  let nextId = 0;

  // A text's lines as ids, in order. Splitting on "\n" is the rule: a "\r"
  // stays part of its line, and a last line with no "\n" is a line too.
  function toIds(s) {
    const parts = s.split('\n');
    const last = parts.length - 1;
    const hasTail = parts[last] !== '';
    const arr = new Int32Array(hasTail ? parts.length : last);
    for (let i = 0; i < last; i++) {
      const p = parts[i];
      let id = ids.get(p);
      if (id === undefined) {
        id = nextId++;
        ids.set(p, id);
        lineText.push(p);
        lineNL.push(1);
      }
      arr[i] = id;
    }
    if (hasTail) {
      const p = parts[last];
      let id = tailIds.get(p);
      if (id === undefined) {
        id = nextId++;
        tailIds.set(p, id);
        lineText.push(p);
        lineNL.push(0);
      }
      arr[last] = id;
    }
    return arr;
  }

  const a = toIds(input.old);
  const b = toIds(input.new);
  const n = a.length;
  const m = b.length;

  // ---- common prefix, then common suffix of what is left ---------------
  let prefix = 0;
  while (prefix < n && prefix < m && a[prefix] === b[prefix]) prefix++;
  let suffix = 0;
  while (suffix < n - prefix && suffix < m - prefix && a[n - 1 - suffix] === b[m - 1 - suffix]) suffix++;

  // The middle both texts differ on, as views (no copy).
  const A = a.subarray(prefix, n - suffix);
  const B = b.subarray(prefix, m - suffix);
  const N = A.length;
  const M = B.length;

  // ---- Myers's greedy search on the ids, with its trace ----------------
  // trace is one flat Int32Array: row d starts at d*d and holds 2d+1
  // entries; trace[d*d + k + d] is the old lines consumed on diagonal
  // k = x - y after d edits and its snake, -1 where no path of d edits
  // reaches k. The buffer grows by doubling as the search deepens, and is
  // kept between calls (see traceBuf).
  let trace = traceBuf;
  const ensure = (d) => {
    const need = (d + 1) * (d + 1);
    if (need <= trace.length) return;
    let cap = trace.length;
    while (cap < need) cap *= 2;
    const grown = new Int32Array(cap);
    grown.set(trace);
    trace = grown;
  };

  // d = 0: the snake from the start, along diagonal 0.
  let X = 0;
  let Y = 0;
  while (X < N && Y < M && A[X] === B[Y]) {
    X++;
    Y++;
  }
  trace[0] = X;
  let D = 0;
  let done = X >= N && Y >= M;
  for (let d = 1; !done && d <= N + M; d++) {
    ensure(d);
    const base = d * d;
    const prevBase = (d - 1) * (d - 1);
    trace.fill(-1, base, base + 2 * d + 1);
    // The (d-1)-path on diagonal k+1 sits at prevBase + k + d, and the one
    // on k-1 is the previous diagonal's k+1: it is carried from the last
    // iteration instead of read again. ri and wi walk those rows in step.
    let ri = prevBase;
    let wi = base;
    let rmX = -1;
    for (let k = -d; k <= d; k += 2) {
      const addX = k < d ? trace[ri] : -1;
      // A move past the end of either text is no candidate.
      const canRemove = rmX !== -1 && rmX < N;
      const canAdd = addX !== -1 && addX - 1 - k < M;
      if (canRemove || canAdd) {
        // The candidate further into the old text, the deletion when both
        // reach the same point.
        const byDeletion = canRemove ? rmX : -2;
        const byInsertion = canAdd ? addX - 1 : -2;
        if (byDeletion >= byInsertion) X = rmX + 1;
        else X = addX;
        Y = X - k;
        // Follow every run of equal lines as far as it goes.
        while (X < N && Y < M && A[X] === B[Y]) {
          X++;
          Y++;
        }
        trace[wi] = X;
        // The first path to reach both ends is the script.
        if (X >= N && Y >= M) {
          D = d;
          done = true;
          break;
        }
      }
      rmX = addX;
      ri += 2;
      wi += 2;
    }
  }
  if (!done) throw new Error('makefun-diff: the search ended without reaching both ends');
  traceBuf = trace;

  // ---- walk the trace back to the one edit script -----------------------
  // Runs are built in reverse, then flipped: [kind, count] with adjacent
  // equal kinds merged.
  const runs = [];
  const addRun = (kind, count) => {
    if (count <= 0) return;
    const last = runs[runs.length - 1];
    if (last !== undefined && last[0] === kind) last[1] += count;
    else runs.push([kind, count]);
  };

  if (N !== 0 || M !== 0) {
    X = N;
    Y = M;
    for (let d = D; d >= 1; d--) {
      const k = X - Y;
      const prevBase = (d - 1) * (d - 1);
      const rmX = k > -d ? trace[prevBase + k + d - 2] : -1;
      const addX = k < d ? trace[prevBase + k + d] : -1;
      const canRemove = rmX !== -1 && rmX < N;
      const canAdd = addX !== -1 && addX - 1 - k < M;
      const byDeletion = canRemove ? rmX : -2;
      const byInsertion = canAdd ? addX - 1 : -2;
      if (byDeletion >= byInsertion) {
        // A deletion from (rmX, rmX - (k-1)), then its snake.
        const prevX = rmX;
        const prevY = rmX - (k - 1);
        addRun(KEEP, X - prevX - 1);
        addRun(DELETE, 1);
        X = prevX;
        Y = prevY;
      } else {
        // An insertion from (addX, addX - (k+1)), then its snake.
        const prevX = addX;
        const prevY = addX - (k + 1);
        addRun(KEEP, X - prevX);
        addRun(INSERT, 1);
        X = prevX;
        Y = prevY;
      }
    }
    addRun(KEEP, X);
    runs.reverse();
  }

  // The full run list: common prefix, the search's runs, common suffix.
  const all = [];
  const addAll = (kind, count) => {
    if (count <= 0) return;
    const last = all[all.length - 1];
    if (last !== undefined && last[0] === kind) last[1] += count;
    else all.push([kind, count]);
  };
  addAll(KEEP, prefix);
  for (const r of runs) addAll(r[0], r[1]);
  addAll(KEEP, suffix);

  // ---- the change runs ---------------------------------------------------
  // Each a stretch of deletions and insertions between two kept lines, at
  // old line o and new line p.
  const changes = [];
  let o = 0;
  let p = 0;
  let deleted = 0;
  let inserted = 0;
  for (const r of all) {
    if (r[0] === KEEP) {
      o += r[1];
      p += r[1];
      continue;
    }
    let c = changes[changes.length - 1];
    if (c === undefined || c.o + c.dels !== o || c.p + c.ins !== p) {
      c = { o, p, dels: 0, ins: 0 };
      changes.push(c);
    }
    if (r[0] === DELETE) {
      c.dels += r[1];
      o += r[1];
      deleted += r[1];
    } else {
      c.ins += r[1];
      p += r[1];
      inserted += r[1];
    }
  }

  // ---- the hunks ---------------------------------------------------------
  // Change runs at most 2 * CONTEXT kept lines apart share one.
  const hunks = [];
  for (const c of changes) {
    const h = hunks[hunks.length - 1];
    const prev = h !== undefined ? h[h.length - 1] : undefined;
    if (prev !== undefined && c.o - (prev.o + prev.dels) <= 2 * CONTEXT) h.push(c);
    else hunks.push([c]);
  }

  // ---- the patch ---------------------------------------------------------
  const out = [`${FORMAT} old=${n} new=${m} hunks=${hunks.length} deleted=${deleted} inserted=${inserted}\n`];
  // One line as the patch writes it: its op, the line, a newline, and "%"
  // on a line of its own when the line had none. Pushed as parts, so no
  // string is built per line; the single join at the end does it all.
  const pushLine = (op, id) => {
    out.push(op, lineText[id], lineNL[id] ? '\n' : '\n%\n');
  };
  for (const h of hunks) {
    const first = h[0];
    const last = h[h.length - 1];
    const oldStart = Math.max(0, first.o - CONTEXT);
    const newStart = first.p - (first.o - oldStart);
    const after = Math.min(CONTEXT, n - (last.o + last.dels));
    const oldEnd = last.o + last.dels + after;
    const newEnd = last.p + last.ins + after;
    out.push(`@ ${oldStart + 1} ${oldEnd - oldStart} ${newStart + 1} ${newEnd - newStart}\n`);
    let at = oldStart;
    for (const c of h) {
      for (; at < c.o; at++) pushLine('=', a[at]);
      for (let i = 0; i < c.dels; i++) pushLine('-', a[c.o + i]);
      for (let i = 0; i < c.ins; i++) pushLine('+', b[c.p + i]);
      at = c.o + c.dels;
    }
    for (; at < oldEnd; at++) pushLine('=', a[at]);
  }
  return out.join('');
}
