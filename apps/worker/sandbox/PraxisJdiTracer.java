import com.sun.jdi.*;
import com.sun.jdi.connect.*;
import com.sun.jdi.event.*;
import com.sun.jdi.request.*;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;

/**
 * Bounded JDI execution tracer for PRAXIS LIVE (Java 21).
 * Emits trace_schema_version=1 JSON with stack frames, locals, heap objects/arrays,
 * declared_type, synthetic addresses, and points_to references.
 * Must ONLY run inside an isolated disposable sandbox container.
 */
public class PraxisJdiTracer {
    private static final int MAX_FRAMES = 24;
    private static final int MAX_LOCALS = 24;
    private static final int MAX_ITEMS = 16;
    private static final int MAX_STR_LEN = 120;

    private static final Set<String> SKIP_PREFIXES = Set.of(
            "java.", "javax.", "sun.", "com.sun.", "jdk.", "org.w3c.", "org.xml.");

    private static String esc(String s) {
        if (s == null) return "";
        StringBuilder sb = new StringBuilder(s.length() + 8);
        int lim = Math.min(s.length(), MAX_STR_LEN);
        for (int i = 0; i < lim; i++) {
            char c = s.charAt(i);
            switch (c) {
                case '\\' -> sb.append("\\\\");
                case '"' -> sb.append("\\\"");
                case '\n' -> sb.append("\\n");
                case '\r' -> sb.append("\\r");
                case '\t' -> sb.append("\\t");
                case '\0' -> {}
                default -> {
                    if (c < 0x20) sb.append(' ');
                    else sb.append(c);
                }
            }
        }
        return sb.toString();
    }

    private static boolean isUserClass(String name) {
        if (name == null || name.isEmpty()) return false;
        for (String p : SKIP_PREFIXES) {
            if (name.startsWith(p)) return false;
        }
        return !name.equals("PraxisJdiTracer");
    }

    private static String allocObjId(ObjectReference ref, Map<Long, String> idMap, int[] counter) {
        long uid = ref.uniqueID();
        String existing = idMap.get(uid);
        if (existing != null) return existing;
        String oid = "obj_" + counter[0]++;
        idMap.put(uid, oid);
        return oid;
    }

    private static String encodeValue(
            Value val,
            String declaredType,
            Map<Long, String> idMap,
            int[] counter,
            Map<String, String> heapOut,
            int depth) {
        String dt = declaredType != null ? ",\"declared_type\":\"" + esc(declaredType) + "\"" : "";
        if (val == null) {
            return "{\"kind\":\"none\"" + dt + "}";
        }
        if (val instanceof BooleanValue bv) {
            return "{\"kind\":\"bool\",\"value\":" + bv.value() + dt + "}";
        }
        if (val instanceof IntegerValue iv) {
            return "{\"kind\":\"int\",\"value\":" + iv.value() + dt + "}";
        }
        if (val instanceof LongValue lv) {
            return "{\"kind\":\"int\",\"value\":" + lv.value() + dt + "}";
        }
        if (val instanceof ShortValue sv) {
            return "{\"kind\":\"int\",\"value\":" + sv.value() + dt + "}";
        }
        if (val instanceof ByteValue byv) {
            return "{\"kind\":\"int\",\"value\":" + byv.value() + dt + "}";
        }
        if (val instanceof CharValue cv) {
            return "{\"kind\":\"str\",\"value\":\"" + esc(String.valueOf(cv.value())) + "\"" + dt + "}";
        }
        if (val instanceof DoubleValue dv) {
            double d = dv.value();
            String fv = (Double.isNaN(d) || Double.isInfinite(d)) ? "\"" + d + "\"" : String.valueOf(d);
            return "{\"kind\":\"float\",\"value\":" + fv + dt + "}";
        }
        if (val instanceof FloatValue fvObj) {
            float f = fvObj.value();
            String fv = (Float.isNaN(f) || Float.isInfinite(f)) ? "\"" + f + "\"" : String.valueOf(f);
            return "{\"kind\":\"float\",\"value\":" + fv + dt + "}";
        }
        if (val instanceof StringReference sr) {
            return "{\"kind\":\"str\",\"value\":\"" + esc(sr.value()) + "\"" + dt + "}";
        }
        if (val instanceof ObjectReference objRef) {
            if (depth >= 4) {
                return "{\"kind\":\"truncated\",\"type_name\":\"" + esc(objRef.type().name()) + "\"" + dt + "}";
            }
            String oid = allocObjId(objRef, idMap, counter);
            String addr = "0x" + Long.toHexString(0x10000L + (objRef.uniqueID() & 0xFFFFFL));
            if (!heapOut.containsKey(oid)) {
                heapOut.put(oid, ""); // placeholder to break cycles
                if (objRef instanceof ArrayReference arr) {
                    int len = arr.length();
                    int cap = Math.min(len, MAX_ITEMS);
                    StringBuilder items = new StringBuilder();
                    List<Value> elems = arr.getValues(0, cap);
                    for (int i = 0; i < elems.size(); i++) {
                        if (i > 0) items.append(',');
                        items.append(encodeValue(elems.get(i), null, idMap, counter, heapOut, depth + 1));
                    }
                    String tName = esc(arr.referenceType().name());
                    heapOut.put(oid, "{\"kind\":\"array\",\"declared_type\":\"" + tName + "\",\"address\":\"" + addr
                            + "\",\"length\":" + len + ",\"items\":[" + items + "],\"truncated\":" + (len > cap) + "}");
                } else {
                    ReferenceType rt = objRef.referenceType();
                    String tName = esc(rt.name());
                    List<Field> fields = rt.allFields();
                    StringBuilder entries = new StringBuilder();
                    int emitted = 0;
                    for (Field f : fields) {
                        if (f.isStatic() || f.isSynthetic()) continue;
                        if (emitted >= MAX_ITEMS) break;
                        if (emitted > 0) entries.append(',');
                        Value fv = objRef.getValue(f);
                        entries.append("[{\"kind\":\"str\",\"value\":\"").append(esc(f.name())).append("\"},")
                                .append(encodeValue(fv, f.typeName(), idMap, counter, heapOut, depth + 1))
                                .append(']');
                        emitted++;
                    }
                    heapOut.put(oid, "{\"kind\":\"object\",\"label\":\"" + tName + "\",\"declared_type\":\"" + tName
                            + "\",\"address\":\"" + addr + "\",\"length\":" + emitted
                            + ",\"entries\":[" + entries + "],\"truncated\":" + (fields.size() > emitted) + "}");
                }
            }
            return "{\"kind\":\"ref\",\"id\":\"" + oid + "\",\"address\":\"" + addr + "\",\"points_to\":\"" + oid + "\"" + dt + "}";
        }
        return "{\"kind\":\"opaque\",\"type_name\":\"" + esc(val.type().name()) + "\"" + dt + "}";
    }

    private static String readDelta(Path stdoutPath, int[] cursor) {
        try {
            byte[] bytes = Files.readAllBytes(stdoutPath);
            int limit = Math.min(bytes.length, 65536);
            if (limit <= cursor[0]) return "";
            String delta = new String(bytes, cursor[0], limit - cursor[0], StandardCharsets.UTF_8);
            cursor[0] = limit;
            return esc(delta);
        } catch (IOException e) {
            return "";
        }
    }

    public static void main(String[] args) throws Exception {
        if (args.length < 5) {
            System.err.println("Usage: PraxisJdiTracer <classpath> <mainClass> <traceOut> <stdinFile> <stdoutFile> [maxSteps] [maxWallMs]");
            System.exit(2);
        }
        String cp = args[0];
        String mainClass = args[1];
        Path traceOut = Paths.get(args[2]);
        Path stdinFile = Paths.get(args[3]);
        Path stdoutFile = Paths.get(args[4]);
        int maxSteps = args.length >= 6 ? Math.min(500, Math.max(10, Integer.parseInt(args[5]))) : 200;
        long maxWallMs = args.length >= 7 ? Math.min(6000L, Math.max(500L, Long.parseLong(args[6]))) : 4000L;

        LaunchingConnector connector = Bootstrap.virtualMachineManager().defaultConnector();
        Map<String, Connector.Argument> params = connector.defaultArguments();
        params.get("main").setValue(mainClass);
        params.get("options").setValue("-Xmx128m -XX:+UseSerialGC -cp " + cp);

        VirtualMachine vm = connector.launch(params);
        Process targetProc = vm.process();

        // Pump stdin and capture stdout asynchronously to stdoutFile.
        Thread stdinPump = new Thread(() -> {
            try (OutputStream os = targetProc.getOutputStream()) {
                Files.copy(stdinFile, os);
            } catch (IOException ignored) {}
        });
        stdinPump.setDaemon(true);
        stdinPump.start();

        Thread stdoutPump = new Thread(() -> {
            try (InputStream is = targetProc.getInputStream();
                 OutputStream os = Files.newOutputStream(stdoutFile)) {
                byte[] buf = new byte[4096];
                int total = 0;
                int n;
                while ((n = is.read(buf)) != -1 && total < 65536) {
                    int w = Math.min(n, 65536 - total);
                    os.write(buf, 0, w);
                    os.flush();
                    total += w;
                }
            } catch (IOException ignored) {}
        });
        stdoutPump.setDaemon(true);
        stdoutPump.start();

        EventRequestManager erm = vm.eventRequestManager();
        ClassPrepareRequest cpr = erm.createClassPrepareRequest();
        for (String p : SKIP_PREFIXES) {
            cpr.addClassExclusionFilter(p + "*");
        }
        cpr.enable();

        long startMs = System.currentTimeMillis();
        int[] stdoutCursor = {0};
        List<String> steps = new ArrayList<>();
        String status = "succeeded";
        String truncReason = null;
        String errJson = "null";
        int stepCount = 0;
        boolean stepEnabled = false;

        try {
            vm.resume();
            EventQueue queue = vm.eventQueue();
            outer:
            while (true) {
                long elapsed = System.currentTimeMillis() - startMs;
                if (elapsed > maxWallMs) {
                    status = "timed_out";
                    truncReason = "timed_out";
                    break;
                }
                EventSet set = queue.remove(200);
                if (set == null) continue;
                for (Event ev : set) {
                    if (ev instanceof VMDeathEvent || ev instanceof VMDisconnectEvent) {
                        break outer;
                    }
                    if (ev instanceof ClassPrepareEvent cpe) {
                        if (!stepEnabled && isUserClass(cpe.referenceType().name())) {
                            StepRequest sr = erm.createStepRequest(cpe.thread(), StepRequest.STEP_LINE, StepRequest.STEP_INTO);
                            for (String p : SKIP_PREFIXES) {
                                sr.addClassExclusionFilter(p + "*");
                            }
                            sr.enable();
                            stepEnabled = true;
                        }
                    } else if (ev instanceof StepEvent se) {
                        String clsName = se.location().declaringType().name();
                        if (isUserClass(clsName)) {
                            if (stepCount >= maxSteps) {
                                status = "trace_truncated";
                                truncReason = "trace_truncated";
                                break outer;
                            }
                            ThreadReference tr = se.thread();
                            Map<Long, String> idMap = new HashMap<>();
                            int[] objCounter = {1};
                            Map<String, String> heapOut = new LinkedHashMap<>();
                            List<StackFrame> rawFrames = tr.frames();
                            List<String> frameJson = new ArrayList<>();
                            int depthCap = Math.min(rawFrames.size(), MAX_FRAMES);
                            for (int fi = depthCap - 1; fi >= 0; fi--) {
                                StackFrame sf = rawFrames.get(fi);
                                String fCls = sf.location().declaringType().name();
                                if (!isUserClass(fCls)) continue;
                                String fName = esc(fCls + "." + sf.location().method().name());
                                int fLine = Math.max(1, sf.location().lineNumber());
                                StringBuilder localsSb = new StringBuilder();
                                try {
                                    List<LocalVariable> vars = sf.visibleVariables();
                                    int emitted = 0;
                                    for (LocalVariable lv : vars) {
                                        if (emitted >= MAX_LOCALS) break;
                                        if (emitted > 0) localsSb.append(',');
                                        Value v = sf.getValue(lv);
                                        localsSb.append('"').append(esc(lv.name())).append("\":")
                                                .append(encodeValue(v, lv.typeName(), idMap, objCounter, heapOut, 0));
                                        emitted++;
                                    }
                                } catch (AbsentInformationException ignored) {}
                                frameJson.add("{\"name\":\"" + fName + "\",\"line\":" + fLine + ",\"locals\":{" + localsSb + "}}");
                            }
                            if (!frameJson.isEmpty()) {
                                StringBuilder heapSb = new StringBuilder();
                                boolean first = true;
                                for (Map.Entry<String, String> he : heapOut.entrySet()) {
                                    if (he.getValue().isEmpty()) continue;
                                    if (!first) heapSb.append(',');
                                    first = false;
                                    heapSb.append('"').append(he.getKey()).append("\":").append(he.getValue());
                                }
                                int curLine = Math.max(1, se.location().lineNumber());
                                String delta = readDelta(stdoutFile, stdoutCursor);
                                steps.add("{\"index\":" + stepCount + ",\"event\":\"line\",\"line\":" + curLine
                                        + ",\"depth\":" + frameJson.size()
                                        + ",\"frames\":[" + String.join(",", frameJson) + "]"
                                        + ",\"heap\":{" + heapSb + "}"
                                        + ",\"stdout_delta\":\"" + delta + "\"}");
                                stepCount++;
                            }
                        }
                    }
                }
                set.resume();
            }
        } catch (Exception exc) {
            status = "failed";
            errJson = "{\"type\":\"" + esc(exc.getClass().getSimpleName()) + "\",\"message\":\"" + esc(exc.getMessage()) + "\",\"line\":1}";
        } finally {
            try { vm.dispose(); } catch (Exception ignored) {}
            if (targetProc.isAlive()) {
                targetProc.destroyForcibly();
            }
            stdoutPump.join(500);
        }

        String json = "{\"trace_schema_version\":1,\"language\":\"java\",\"status\":\"" + status
                + "\",\"truncated\":" + (truncReason != null)
                + ",\"truncation_reason\":" + (truncReason == null ? "null" : "\"" + truncReason + "\"")
                + ",\"step_count\":" + steps.size()
                + ",\"steps\":[" + String.join(",", steps) + "]"
                + ",\"error\":" + errJson + "}";
        Files.writeString(traceOut, json, StandardCharsets.UTF_8);
        if (status.equals("timed_out")) System.exit(124);
        if (status.equals("failed")) System.exit(1);
    }
}
