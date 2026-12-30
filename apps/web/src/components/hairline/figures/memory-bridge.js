/**
 * Memory Bridge: three stack frame slabs on the left linked by arching pointer
 * rails across an open channel to three heap blocks on the right. Hovering a
 * frame lifts it and turns its pointer arc and target heap block bright.
 */
const {
  Cam, clamp, facing, fit, open, prism, proj, rings, unproj,
  tdone, tset, tval, tween, disposer, flatDot, mk, place, pointer, put, register, solid,
} = HL;

const LINKS = [1, 2, 0];
const STACK_Y = [8, 42, 76];
const HEAP_Y = [6, 42, 78];

function arcPoints(x0, y0, z0, x1, y1, z1, peak, steps) {
  const pts = [];
  for (let k = 0; k <= steps; k++) {
    const t = k / steps;
    const x = x0 + (x1 - x0) * t;
    const y = y0 + (y1 - y0) * t;
    const z = z0 + (z1 - z0) * t + Math.sin(Math.PI * t) * peak;
    pts.push([x, y, z]);
  }
  return pts;
}

function mount({ stage, svg, read }, value) {
  const bag = disposer();
  let liftMax = clamp(value, 6, 22);

  const C = Cam(45, 0.5, 1.54);
  fit(
    C,
    [
      [-8, -6, -6],
      [134, 112, -6],
      [134, -6, 0],
      [-8, 112, 0],
      [60, 50, 56],
    ],
    200,
    166,
  );
  const P = proj(C), front = facing(C);

  const g = mk("g", {}, svg);

  // Recessed base bridge plate and channel seam
  const [br, bi] = rings(-6, -4, 132, 110, 8, 2);
  put(solid(g), prism(P, front, br, bi, -6, 0));
  const gutterA = [P(52, -2, 0.2), P(52, 108, 0.2)];
  const gutterB = [P(74, -2, 0.2), P(74, 108, 0.2)];
  mk("path", { d: open(gutterA), class: "nf lo dash" }, g);
  mk("path", { d: open(gutterB), class: "nf lo dash" }, g);

  const arcEls = [];
  for (let i = 0; i < 3; i++) {
    const el = mk("path", { class: "nf dash lo" }, g);
    arcEls.push(el);
  }

  const stacks = STACK_Y.map((y, i) => {
    const [ring, inner] = rings(4, y, 46, y + 24, 3.2, 1.1);
    const el = solid(g);
    const dots = [0, 1, 2].map((k) =>
      flatDot(el.g, C, 0.9, k === i ? "dot m" : "dot off"),
    );
    return { i, y, ring, inner, el, dots, z: tween(i === 1 ? 8 : 2), drawn: NaN };
  });

  const heaps = HEAP_Y.map((y, i) => {
    const hBase = 10 + (i === 2 ? 10 : i === 0 ? 4 : 7);
    const [ring, inner] = rings(82, y, 122, y + 22, 3.2, 1.1);
    const el = solid(g);
    const dots = [0, 1].map((k) =>
      flatDot(el.g, C, 0.85, k === 0 && i === LINKS[1] ? "dot m" : "dot off"),
    );
    return { i, y, hBase, ring, inner, el, dots, z: tween(hBase), drawn: NaN };
  });

  function drawAll(now) {
    let moving = false;
    stacks.forEach((s) => {
      const lift = tval(s.z, now);
      if (!tdone(s.z, now)) moving = true;
      if (lift !== s.drawn) {
        s.drawn = lift;
        put(s.el, prism(P, front, s.ring, s.inner, lift, lift + 10));
        s.dots.forEach((d, k) =>
          place(d, P(12 + k * 5, s.y + 12, lift + 10)),
        );
      }
    });
    heaps.forEach((h) => {
      const top = tval(h.z, now);
      if (!tdone(h.z, now)) moving = true;
      if (top !== h.drawn) {
        h.drawn = top;
        put(h.el, prism(P, front, h.ring, h.inner, 0, top));
        h.dots.forEach((d, k) =>
          place(d, P(90 + k * 6, h.y + 11, top)),
        );
      }
    });
    arcEls.forEach((el, i) => {
      const s = stacks[i];
      const h = heaps[LINKS[i]];
      const sz = s.drawn + 10;
      const hz = h.drawn;
      const pts = arcPoints(46, s.y + 12, sz, 82, h.y + 11, hz, 18 + i * 3, 14);
      el.setAttribute("d", open(pts.map((p) => P(p[0], p[1], p[2]))));
    });
    return moving;
  }

  let act = 1;
  function applyHighlight(a) {
    stacks.forEach((s, i) => {
      const on = i === a;
      s.el.sil.classList.toggle("hi", on);
      s.dots[i].classList.toggle("dot", on);
      s.dots[i].classList.toggle("m", !on);
    });
    heaps.forEach((h, i) => {
      const on = a >= 0 && LINKS[a] === i;
      h.el.sil.classList.toggle("hi", on);
      h.dots[0].classList.toggle("dot", on);
      h.dots[0].classList.toggle("m", !on);
    });
    arcEls.forEach((el, i) => {
      const on = i === a;
      el.classList.toggle("hi", on);
      el.classList.toggle("lo", !on);
      el.classList.toggle("dash", !on);
    });
  }

  const B = register(stage, (_dt, now) => drawAll(now));
  bag.add(B.unregister);
  drawAll(performance.now());
  applyHighlight(act);

  function setActive(a) {
    if (a === act) return;
    const now = performance.now();
    const from = a >= 0 ? a : act >= 0 ? act : 1;
    act = a;
    stacks.forEach((s, i) => {
      const delay = Math.abs(i - from) * 40;
      const target = a < 0 ? (i === 1 ? 8 : 2) : i === a ? liftMax : 2;
      tset(s.z, target, now, delay);
    });
    heaps.forEach((h, i) => {
      const linked = a >= 0 && LINKS[a] === i;
      tset(h.z, linked ? h.hBase + liftMax * 0.65 : h.hBase, now, 35);
    });
    applyHighlight(a >= 0 ? a : 1);
    read.textContent = a < 0 ? "rest" : `ptr 0${a + 1} · h${LINKS[a] + 1}`;
    B.wake();
  }

  function hit([sx, sy]) {
    const w = unproj(C, sx, sy, 6);
    if (w[0] < -4 || w[0] > 130 || w[1] < 0 || w[1] > 106) return -1;
    let best = -1;
    let bestDist = 18;
    for (let i = 0; i < 3; i++) {
      const d = Math.abs(w[1] - (STACK_Y[i] + 12));
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    }
    return best;
  }

  bag.add(pointer(stage, { move: (p) => setActive(hit(p)), leave: () => setActive(-1) }));
  bag.add(() => svg.replaceChildren());

  return {
    set: (v) => {
      liftMax = clamp(v, 6, 22);
      if (act >= 0) {
        const now = performance.now();
        tset(stacks[act].z, liftMax, now, 0);
        B.wake();
      }
    },
    destroy: bag.dispose,
  };
}

hairline({
  name: "memory-bridge",
  means: "Stack frame slabs bridged by arching pointer rails to heap allocations across an isolated gutter.",
  rules: [1, 4, 5, 6, 9],
  range: [8, 14, 20],
  tour: [[148, 140], [186, 178], [220, 208], null],
  mount,
});
