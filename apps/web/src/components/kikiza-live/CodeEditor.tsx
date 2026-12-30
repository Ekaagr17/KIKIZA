"use client";

import { useEffect, useRef } from "react";
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
} from "@codemirror/commands";
import { python } from "@codemirror/lang-python";
import {
  bracketMatching,
  foldGutter,
  foldKeymap,
  HighlightStyle,
  indentOnInput,
  syntaxHighlighting,
} from "@codemirror/language";
import {
  Compartment,
  EditorState,
  RangeSet,
  RangeSetBuilder,
  StateEffect,
  StateField,
} from "@codemirror/state";
import {
  Decoration,
  type DecorationSet,
  drawSelection,
  EditorView,
  gutter,
  GutterMarker,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
} from "@codemirror/view";
import { tags } from "@lezer/highlight";

const setActiveLineEffect = StateEffect.define<number | null>();
const setBreakpointsEffect = StateEffect.define<ReadonlySet<number>>();

const activeLineDeco = Decoration.line({ class: "cm-exec-active-line" });

const activeLineField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(value, tr) {
    for (const eff of tr.effects) {
      if (eff.is(setActiveLineEffect)) {
        const lineNum = eff.value;
        if (lineNum === null || lineNum < 1 || lineNum > tr.state.doc.lines) {
          return Decoration.none;
        }
        const line = tr.state.doc.line(lineNum);
        return Decoration.set([activeLineDeco.range(line.from)]);
      }
    }
    return value.map(tr.changes);
  },
  provide: (field) => EditorView.decorations.from(field),
});

class BreakpointMarker extends GutterMarker {
  override toDOM() {
    const dot = document.createElement("span");
    dot.className = "cm-bp-dot";
    dot.setAttribute("aria-hidden", "true");
    return dot;
  }
}

const bpMarker = new BreakpointMarker();

const breakpointField = StateField.define<RangeSet<GutterMarker>>({
  create: () => RangeSet.empty,
  update(value, tr) {
    for (const eff of tr.effects) {
      if (eff.is(setBreakpointsEffect)) {
        const builder = new RangeSetBuilder<GutterMarker>();
        const sorted = Array.from(eff.value).sort((a, b) => a - b);
        for (const lineNum of sorted) {
          if (lineNum >= 1 && lineNum <= tr.state.doc.lines) {
            builder.add(
              tr.state.doc.line(lineNum).from,
              tr.state.doc.line(lineNum).from,
              bpMarker,
            );
          }
        }
        return builder.finish();
      }
    }
    return value.map(tr.changes);
  },
});

const kikizaHighlightStyle = HighlightStyle.define([
  { tag: tags.keyword, color: "#d8a657", fontWeight: "500" },
  { tag: [tags.name, tags.deleted, tags.macroName], color: "#f4f4f5" },
  { tag: [tags.function(tags.variableName), tags.labelName], color: "#8ab4f8" },
  { tag: [tags.definition(tags.variableName)], color: "#e4e4e7" },
  { tag: [tags.string, tags.special(tags.string)], color: "#7fd1a0" },
  { tag: [tags.number, tags.bool, tags.null], color: "#e09f7d" },
  { tag: [tags.comment], color: "#7b7b86", fontStyle: "italic" },
  { tag: [tags.operator, tags.punctuation], color: "#a8a8b3" },
  { tag: [tags.className, tags.typeName], color: "#c9a0f5" },
  { tag: tags.invalid, color: "#e06c6c", textDecoration: "underline" },
]);

const kikizaTheme = EditorView.theme(
  {
    "&": {
      backgroundColor: "#0d0d10",
      color: "#f4f4f5",
      fontFamily: "var(--font-mono)",
      fontSize: "0.875rem",
      height: "100%",
    },
    ".cm-scroller": {
      overflow: "auto",
      fontFamily: "var(--font-mono)",
      lineHeight: "1.6",
    },
    ".cm-content": {
      padding: "0.75rem 0",
      caretColor: "#d8a657",
    },
    ".cm-gutters": {
      backgroundColor: "#0b0b0e",
      color: "#6b6b76",
      borderRight: "1px solid #25252c",
    },
    ".cm-activeLine": {
      backgroundColor: "rgba(255, 255, 255, 0.03)",
    },
    ".cm-activeLineGutter": {
      backgroundColor: "rgba(255, 255, 255, 0.05)",
      color: "#e4e4e7",
    },
    ".cm-exec-active-line": {
      backgroundColor: "rgba(216, 166, 87, 0.16) !important",
      boxShadow: "inset 3px 0 0 #d8a657",
    },
    ".cm-bp-gutter": {
      width: "16px",
      cursor: "pointer",
    },
    ".cm-bp-dot": {
      display: "inline-block",
      width: "8px",
      height: "8px",
      borderRadius: "50%",
      backgroundColor: "#e06c6c",
      marginLeft: "4px",
      verticalAlign: "middle",
    },
    ".cm-selectionBackground, ::selection": {
      backgroundColor: "rgba(216, 166, 87, 0.25) !important",
    },
    ".cm-matchingBracket": {
      backgroundColor: "rgba(82, 196, 140, 0.22)",
      outline: "1px solid rgba(82, 196, 140, 0.55)",
    },
    ".cm-foldGutter .cm-gutterElement": {
      padding: "0 4px",
      color: "#6b6b76",
    },
    "&.cm-focused": {
      outline: "2px solid var(--focus-ring)",
      outlineOffset: "-2px",
    },
  },
  { dark: true },
);

export interface CodeEditorProps {
  value: string;
  onChange: (next: string) => void;
  activeLine: number | null;
  breakpoints: ReadonlySet<number>;
  onToggleBreakpoint: (line: number) => void;
  onRunShortcut?: () => void;
  onTraceShortcut?: () => void;
  ariaLabel?: string;
  language?: "python" | "c" | "java";
}

export function CodeEditor({
  value,
  onChange,
  activeLine,
  breakpoints,
  onToggleBreakpoint,
  onRunShortcut,
  onTraceShortcut,
  ariaLabel = "Python code editor",
  language = "python",
}: CodeEditorProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const langCompartmentRef = useRef(new Compartment());
  const callbacksRef = useRef({
    onChange,
    onToggleBreakpoint,
    onRunShortcut,
    onTraceShortcut,
  });

  useEffect(() => {
    callbacksRef.current = {
      onChange,
      onToggleBreakpoint,
      onRunShortcut,
      onTraceShortcut,
    };
  }, [onChange, onToggleBreakpoint, onRunShortcut, onTraceShortcut]);

  useEffect(() => {
    const parent = hostRef.current;
    if (!parent) return;

    const bpGutter = gutter({
      class: "cm-bp-gutter",
      markers: (view) => view.state.field(breakpointField),
      domEventHandlers: {
        mousedown(view, line) {
          const lineNum = view.state.doc.lineAt(line.from).number;
          callbacksRef.current.onToggleBreakpoint(lineNum);
          return true;
        },
      },
    });

    const state = EditorState.create({
      doc: value,
      extensions: [
        bpGutter,
        lineNumbers(),
        highlightActiveLineGutter(),
        highlightActiveLine(),
        history(),
        foldGutter(),
        drawSelection(),
        indentOnInput(),
        bracketMatching(),
        langCompartmentRef.current.of(language === "python" ? python() : []),
        syntaxHighlighting(kikizaHighlightStyle),
        kikizaTheme,
        activeLineField,
        breakpointField,
        keymap.of([
          {
            key: "Mod-Enter",
            run: () => {
              callbacksRef.current.onRunShortcut?.();
              return true;
            },
          },
          {
            key: "Shift-Mod-Enter",
            run: () => {
              callbacksRef.current.onTraceShortcut?.();
              return true;
            },
          },
          indentWithTab,
          ...foldKeymap,
          ...historyKeymap,
          ...defaultKeymap,
        ]),
        EditorView.contentAttributes.of({ "aria-label": ariaLabel }),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            callbacksRef.current.onChange(update.state.doc.toString());
          }
        }),
      ],
    });

    const view = new EditorView({ state, parent });
    viewRef.current = view;

    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync external value changes (Reset / Clear) without fighting cursor while typing.
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (value !== current) {
      view.dispatch({
        changes: { from: 0, to: current.length, insert: value },
      });
    }
  }, [value]);

  // Sync active execution line highlight & scroll gently into view.
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({ effects: setActiveLineEffect.of(activeLine) });
    if (
      activeLine !== null &&
      activeLine >= 1 &&
      activeLine <= view.state.doc.lines
    ) {
      const line = view.state.doc.line(activeLine);
      view.dispatch({
        effects: EditorView.scrollIntoView(line.from, { y: "center" }),
      });
    }
  }, [activeLine]);

  // Sync language extension when switching between Python, C, and Java.
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: langCompartmentRef.current.reconfigure(
        language === "python" ? python() : [],
      ),
    });
  }, [language]);

  // Sync breakpoint gutter dots.
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({ effects: setBreakpointsEffect.of(breakpoints) });
  }, [breakpoints]);

  return <div ref={hostRef} className="cm-host" data-testid="code-editor" />;
}
