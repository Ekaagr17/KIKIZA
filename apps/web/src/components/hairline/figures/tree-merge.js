/**
 * Tree Merge: seven rounded node plinths arranged as a binary/Huffman merge
 * hierarchy above a recessed plate. Hovering any node highlights its ancestor
 * path straight back to the root and lifts that subtree gently.
 */
const {
  Cam, clamp, facing, fit, open, prism, proj, rings, unproj,
  tdone, tset, tval, tween, disposer, flatDot, mk, place, pointer, put, register, solid,
} = HL;

const NODES = [
  { id: 0, x: 54, y: 12, parent: -1, restH: 22, r: 22 },
  { id: 1, x: 28, y: 46, parent: 0, restH: 16, r: 18 },
  { id: 2, x: 80, y: 46, parent: 0, restH: 14, r: 18 },
  { id: 3, x: 14, y: 80, parent: 1, restH: 9, r: 15 },
  { id: 4, x: 42, y: 80, parent: 1, restH: 12, r: 15 },
  { id: 5, x: 66, y: 80, parent: 2, restH: 8, r: 15 },
  { id: 6, x: 94, y: 80, parent: 2, restH: 10, r: 15 },
];

function pathToRoot(id) {
  const set = new Set();
  let cur = id;
  while (cur >= 0) {
    set.add(cur);
    cur = NODES[cur].parent;
  }
  return set;
}

function mount({ stage, svg, read }, value) {
  const bag = disposer();
  let liftGain = clamp(value, 6, 20);

  const C = Cam(45, 0.5, 1.54);
  fit(
    C,
    [
      [-4, -4, -6],
      [112, 104, -6],
      [112, -4, 0],
      [-4, 104, 0],
      [54, 12, 48],
    ],
    200,
    166,
  );
  const P = proj(C), front = facing(C);

  const g = mk("g", {}, svg);
  const [br, bi] = rings(-2, -2, 110, 102, 8, 2);
  put(solid(g), prism(P, front, br, bi, -6, 0));

  // Back-to-front edges painted on the ground plate before node solids.
  const edgeEls = [];
  NODES.forEach((n) => {
    if (n.parent < 0) return;
    const p = NODES[n.parent];
    const el = mk(
      "path",
      {
        d: open([P(p.x, p.y, 0.3), P(n.x, n.y, 0.3)]),
        class: "nf lo dash",
      },
      g,
    );
    edgeEls.push({ child: n.id, parent: n.parent, el });
  });

  const solids = NODES.map((n) => {
    const hs = n.r * 0.5;
    const [ring, inner] = rings(n.x - hs, n.y - hs, n.x + hs, n.y + hs, 3.6, 1.1);
    const el = solid(g);
    const dot = flatDot(el.g, C, 0.95, n.id === 4 ? "dot" : "dot m");
    return { ...n, ring, inner, el, dot, h: tween(n.restH), drawn: NaN };
  });

  function drawAll(now) {
    let moving = false;
    solids.forEach((s) => {
      const h = tval(s.h, now);
      if (!tdone(s.h, now)) moving = true;
      if (h !== s.drawn) {
        s.drawn = h;
        put(s.el, prism(P, front, s.ring, s.inner, 0, h));
        place(s.dot, P(s.x, s.y, h));
      }
    });
    return moving;
  }

  let act = 4;
  function paintPath(a) {
    const active = a >= 0 ? pathToRoot(a) : pathToRoot(4);
    solids.forEach((s) => {
      const on = active.has(s.id);
      s.el.sil.classList.toggle("hi", on);
      s.dot.classList.toggle("dot", s.id === (a >= 0 ? a : 4));
      s.dot.classList.toggle("m", s.id !== (a >= 0 ? a : 4));
    });
    edgeEls.forEach((e) => {
      const on = active.has(e.child) && active.has(e.parent);
      e.el.classList.toggle("hi", on);
      e.el.classList.toggle("lo", !on);
      e.el.classList.toggle("dash", !on);
    });
  }

  const B = register(stage, (_dt, now) => drawAll(now));
  bag.add(B.unregister);
  drawAll(performance.now());
  paintPath(act);

  function setActive(a) {
    if (a === act) return;
    const now = performance.now();
    act = a;
    const active = a >= 0 ? pathToRoot(a) : new Set();
    solids.forEach((s) => {
      const dist = active.has(s.id) ? 0 : 1;
      const target = a < 0 ? s.restH : active.has(s.id) ? s.restH + liftGain : s.restH;
      tset(s.h, target, now, dist * 40);
    });
    paintPath(a);
    read.textContent = a < 0 ? "rest" : `node 0${a + 1}`;
    B.wake();
  }

  function hit([sx, sy]) {
    const w = unproj(C, sx, sy, 8);
    let best = -1;
    let bestDist = 14;
    for (const n of NODES) {
      const d = Math.hypot(w[0] - n.x, w[1] - n.y);
      if (d < bestDist) {
        bestDist = d;
        best = n.id;
      }
    }
    return best;
  }

  bag.add(pointer(stage, { move: (p) => setActive(hit(p)), leave: () => setActive(-1) }));
  bag.add(() => svg.replaceChildren());

  return {
    set: (v) => {
      liftGain = clamp(v, 6, 20);
      if (act >= 0) {
        const now = performance.now();
        const active = pathToRoot(act);
        solids.forEach((s) => {
          if (active.has(s.id)) tset(s.h, s.restH + liftGain, now, 0);
        });
        B.wake();
      }
    },
    destroy: bag.dispose,
  };
}

hairline({
  name: "tree-merge",
  means: "Seven rounded node plinths linked into a binary merge tree whose ancestor path lights toward the root.",
  rules: [1, 4, 5, 6, 9],
  range: [6, 12, 18],
  tour: [[156, 178], [218, 176], [202, 124], null],
  mount,
});
