/**
 * CPU Pipeline: five stepped instruction stage plates along an isometric rail.
 * Hovering any stage lifts its block and illuminates the forward bus segment
 * flowing into the next stage.
 */
const {
  Cam, clamp, facing, fit, open, prism, proj, rings, unproj,
  tdone, tset, tval, tween, disposer, flatDot, mk, place, pointer, put, register, solid,
} = HL;

const STAGES = 5;
const STEP_X = 24;
const BLOCK_W = 18;
const BLOCK_D = 34;

function mount({ stage, svg, read }, value) {
  const bag = disposer();
  let liftGain = clamp(value, 8, 28);

  const C = Cam(45, 0.5, 1.56);
  fit(
    C,
    [
      [-8, -10, -5],
      [STAGES * STEP_X + 6, BLOCK_D + 10, -5],
      [STAGES * STEP_X + 6, -10, 0],
      [-8, BLOCK_D + 10, 0],
      [STAGES * STEP_X * 0.5, BLOCK_D * 0.5, 52],
    ],
    200,
    166,
  );
  const P = proj(C), front = facing(C);

  const g = mk("g", {}, svg);
  const [br, bi] = rings(-6, -8, STAGES * STEP_X + 4, BLOCK_D + 8, 7, 2);
  put(solid(g), prism(P, front, br, bi, -5, 0));

  const railGuide = mk(
    "path",
    {
      d: open([P(0, BLOCK_D * 0.5, 0.3), P(STAGES * STEP_X - 2, BLOCK_D * 0.5, 0.3)]),
      class: "nf lo dash",
    },
    g,
  );

  const busEls = [];
  const blocks = [];
  for (let i = 0; i < STAGES; i++) {
    const x0 = i * STEP_X + 2;
    const restH = 12 + (i === 2 ? 12 : i === 1 || i === 3 ? 6 : 2);
    const [ring, inner] = rings(x0, 0, x0 + BLOCK_W, BLOCK_D, 2.8, 1);
    const el = solid(g);
    const dotCount = i + 1;
    const dots = [];
    for (let k = 0; k < dotCount; k++) {
      dots.push(flatDot(el.g, C, 0.72, i === 2 && k === 1 ? "dot" : "dot m"));
    }
    blocks.push({ i, x0, restH, ring, inner, el, dots, h: tween(restH), drawn: NaN });

    if (i < STAGES - 1) {
      const bus = mk("path", { class: "nf lo" }, g);
      busEls.push(bus);
    }
  }

  function drawAll(now) {
    let moving = false;
    blocks.forEach((b) => {
      const h = tval(b.h, now);
      if (!tdone(b.h, now)) moving = true;
      if (h !== b.drawn) {
        b.drawn = h;
        put(b.el, prism(P, front, b.ring, b.inner, 0, h));
        const span = (b.dots.length - 1) * 4;
        b.dots.forEach((d, k) => {
          place(d, P(b.x0 + BLOCK_W * 0.5, BLOCK_D * 0.5 - span * 0.5 + k * 4, h));
        });
      }
    });
    busEls.forEach((bus, i) => {
      const a = blocks[i];
      const b = blocks[i + 1];
      const midZ = Math.min(a.drawn, b.drawn) * 0.65 + 4;
      bus.setAttribute(
        "d",
        open([
          P(a.x0 + BLOCK_W, BLOCK_D * 0.5, midZ),
          P(b.x0, BLOCK_D * 0.5, midZ),
        ]),
      );
    });
    return moving;
  }

  let act = 2;
  function paintActive(a) {
    blocks.forEach((b, i) => {
      b.el.sil.classList.toggle("hi", i === a);
    });
    busEls.forEach((bus, i) => {
      bus.classList.toggle("hi", a >= 0 && (i === a || i === a - 1));
      bus.classList.toggle("lo", !(a >= 0 && (i === a || i === a - 1)));
    });
    railGuide.classList.toggle("dash", true);
  }

  const B = register(stage, (_dt, now) => drawAll(now));
  bag.add(B.unregister);
  drawAll(performance.now());
  paintActive(act);

  function setActive(a) {
    if (a === act) return;
    const now = performance.now();
    const from = a >= 0 ? a : act >= 0 ? act : 2;
    act = a;
    blocks.forEach((b, i) => {
      const delay = Math.abs(i - from) * 42;
      const target =
        a < 0
          ? b.restH
          : i === a
            ? b.restH + liftGain
            : Math.max(8, b.restH - Math.abs(i - a) * 2 + 4);
      tset(b.h, target, now, delay);
    });
    paintActive(a >= 0 ? a : 2);
    read.textContent = a < 0 ? "rest" : `stage 0${a + 1}`;
    B.wake();
  }

  function hit([sx, sy]) {
    const w = unproj(C, sx, sy, 10);
    if (w[1] < -8 || w[1] > BLOCK_D + 8 || w[0] < -4 || w[0] > STAGES * STEP_X + 4) {
      return -1;
    }
    return clamp(Math.floor(w[0] / STEP_X), 0, STAGES - 1);
  }

  bag.add(pointer(stage, { move: (p) => setActive(hit(p)), leave: () => setActive(-1) }));
  bag.add(() => svg.replaceChildren());

  return {
    set: (v) => {
      liftGain = clamp(v, 8, 28);
      if (act >= 0) {
        const now = performance.now();
        tset(blocks[act].h, blocks[act].restH + liftGain, now, 0);
        B.wake();
      }
    },
    destroy: bag.dispose,
  };
}

hairline({
  name: "cpu-pipeline",
  means: "Five stepped execution stages aligned on an isometric instruction rail.",
  rules: [1, 2, 4, 5, 9],
  range: [10, 18, 26],
  tour: [[140, 186], [202, 152], [262, 184], null],
  mount,
});
