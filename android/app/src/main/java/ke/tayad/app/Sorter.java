package ke.tayad.app;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;

/**
 * Java twin of src/lib/sorter.ts, used by the background sync so files are sorted while the app is closed.
 * The word lists come from SorterRules (generated from the app's code); this file mirrors the algorithm.
 * Keep the two in step: tests/sorter-parity.test.ts compares them on real file names.
 */
final class Sorter {
    static final double CONFIDENT = 0.6;

    static final class Result {
        String section;
        String unit; // may be null
        String clinical; // may be null
        String kind;
        double confidence;
        String reason;
    }

    private static final class Match {
        SorterRules.Unit unit;
        int score;
        List<String> hits;
        int margin;
    }

    private static final Pattern EXT = Pattern.compile("\\.[a-z0-9]{2,5}$");
    private static final Pattern SEPARATORS = Pattern.compile("[_\\-–—.,;:()\\[\\]{}'’\"!?&+/\\\\]+");
    private static final Pattern LONG_NUMBERS = Pattern.compile("\\d{6,}");
    private static final Pattern SPACES = Pattern.compile("\\s+");
    private static final Pattern NAME_SEPARATORS = Pattern.compile("[_.-]+");
    private static final Pattern WRONG_FOLDER = Pattern.compile("gyn|obstetric|obgy|pregnan");
    private static final Pattern CLINICAL_METHODS = Pattern.compile("clinical methods", Pattern.CASE_INSENSITIVE);

    static String normalise(String s) {
        String t = s.toLowerCase(Locale.ROOT);
        t = EXT.matcher(t).replaceFirst("");
        t = SEPARATORS.matcher(t).replaceAll(" ");
        t = LONG_NUMBERS.matcher(t).replaceAll(" ");
        t = SPACES.matcher(t).replaceAll(" ").trim();
        return " " + t + " ";
    }

    private static boolean has(String hay, String w) {
        return hay.contains(w.length() <= 3 ? " " + w + " " : " " + w);
    }

    private static Match score(SorterRules.Unit unit, String hay) {
        Match m = new Match();
        m.unit = unit;
        m.hits = new ArrayList<>();
        for (String w : unit.strong) if (has(hay, w)) { m.score += 3; m.hits.add(w); }
        for (String w : unit.keys) if (has(hay, w)) { m.score += 1; m.hits.add(w); }
        return m;
    }

    private static SorterRules.Rotation rotationOf(String id) {
        String r = id.contains(".") ? id.substring(0, id.indexOf('.')) : id;
        for (SorterRules.Rotation rot : SorterRules.ROTATIONS) if (rot.self.id.equals(r)) return rot;
        return null;
    }

    private static SorterRules.Unit unitById(String id) {
        for (SorterRules.Rotation r : SorterRules.ROTATIONS) {
            if (r.self.id.equals(id)) return r.self;
            for (SorterRules.Unit u : r.units) if (u.id.equals(id)) return u;
        }
        return null;
    }

    private static Match scoreWithRotation(SorterRules.Unit unit, String hay) {
        Match own = score(unit, hay);
        SorterRules.Rotation rot = rotationOf(unit.id);
        if (rot == null || rot.self.id.equals(unit.id) || own.score == 0) return own;
        Match r = score(rot.self, hay);
        own.score += r.score;
        own.hits.addAll(r.hits);
        return own;
    }

    private static Match bestUnit(List<SorterRules.Unit> units, String hay) {
        Match best = null;
        int second = 0;
        for (SorterRules.Unit u : units) {
            Match r = scoreWithRotation(u, hay);
            if (best == null || r.score > best.score) {
                second = best == null ? 0 : best.score;
                best = r;
            } else if (r.score > second) second = r.score;
        }
        if (best == null || best.score <= 0) return null;
        best.margin = best.score - second;
        return best;
    }

    private static final class FolderHit {
        SorterRules.Rotation rot;
        SorterRules.Unit unit;
        String folder;
    }

    private static FolderHit rotationFromFolders(List<String> folders) {
        for (int i = folders.size() - 1; i >= 0; i--) {
            String hay = normalise(folders.get(i));
            for (SorterRules.Rotation r : SorterRules.ROTATIONS) {
                Match u = bestUnit(Arrays.asList(r.units), hay);
                if (u != null && score(u.unit, hay).score >= 3) {
                    FolderHit h = new FolderHit();
                    h.rot = r;
                    h.unit = u.unit;
                    h.folder = folders.get(i);
                    return h;
                }
            }
            for (SorterRules.Rotation r : SorterRules.ROTATIONS) {
                if (score(r.self, hay).score >= 3) {
                    FolderHit h = new FolderHit();
                    h.rot = r;
                    h.folder = folders.get(i);
                    return h;
                }
            }
        }
        return null;
    }

    private static Match refine(Match m, String hay) {
        if (m == null || m.unit.id.contains(".")) return m;
        SorterRules.Rotation rot = rotationOf(m.unit.id);
        Match sub = rot != null && rot.units.length > 0 ? bestUnit(Arrays.asList(rot.units), hay) : null;
        if (sub == null) return m;
        sub.margin = Math.max(sub.margin, m.margin);
        return sub;
    }

    private static String firstHits(List<String> hits) {
        return String.join(", ", hits.subList(0, Math.min(2, hits.size())));
    }

    static Result sort(String path, long size, String text, int pages) {
        List<String> parts = new ArrayList<>();
        for (String p : path.split("/")) if (!p.isEmpty()) parts.add(p);
        String fileName = parts.isEmpty() ? path : parts.remove(parts.size() - 1);
        List<String> folders = parts;
        String ext = fileName.contains(".") ? fileName.substring(fileName.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT) : "";
        String name = normalise(fileName);
        String textHay = text != null && !text.isEmpty() ? normalise(text.length() > 8000 ? text.substring(0, 8000) : text) : "";
        Result res = new Result();

        // 1. Things that are not notes.
        boolean skipName = false;
        for (Pattern p : SorterRules.SKIP_NAME) if (p.matcher(fileName).find() || p.matcher(path).find()) { skipName = true; break; }
        if (SorterRules.NEVER_EXT.contains(ext) || skipName) {
            res.section = "skip";
            res.kind = "other";
            res.confidence = 0.95;
            res.reason = SorterRules.NEVER_EXT.contains(ext) ? "." + ext + " files aren't notes" : "Not study material";
            return res;
        }
        boolean isImage = SorterRules.IMAGE_EXT.contains(ext);
        if (!SorterRules.NOTE_EXT.contains(ext) && !isImage) {
            res.section = "skip";
            res.kind = "other";
            res.confidence = 0.8;
            res.reason = "." + (ext.isEmpty() ? "unknown" : ext) + " file";
            return res;
        }

        // 2. Which shelf.
        String folderHay = String.join(" / ", folders);
        boolean paper = SorterRules.PAST_PAPER.matcher(" " + NAME_SEPARATORS.matcher(fileName).replaceAll(" ") + " ").find()
            || SorterRules.FOLDER_PAPERS.matcher(folderHay).find();
        String clinical = null;
        if (!paper) {
            List<String> clinicalFolders = new ArrayList<>();
            for (String f : folders) {
                boolean rotFolder = false;
                for (SorterRules.Rotation r : SorterRules.ROTATIONS) if (score(r.self, normalise(f)).score >= 3) { rotFolder = true; break; }
                if (!rotFolder) clinicalFolders.add(f);
            }
            outer:
            for (String hay : new String[] { name, normalise(String.join(" / ", clinicalFolders)) }) {
                for (SorterRules.ClinicalKind k : SorterRules.CLINICAL_KINDS) {
                    for (String w : k.strong) if (has(hay, w)) { clinical = k.id; break outer; }
                }
            }
            if (clinical == null && SorterRules.FOLDER_CLINICALS.matcher(folderHay).find() && CLINICAL_METHODS.matcher(fileName).find()) clinical = "exam";
        }
        res.section = paper ? "past_papers" : clinical != null ? "clinicals" : "notes";
        res.clinical = clinical;

        // 3. Kind.
        double mb = size / 1e6;
        if (isImage) res.kind = "image";
        else if (paper) res.kind = "paper";
        else if ("protocols".equals(clinical)) res.kind = "guide";
        else if (ext.equals("pdf") && (SorterRules.TEXTBOOK.matcher(fileName).find() || mb > 25 || pages > 200)) res.kind = "textbook";
        else res.kind = "lecture";

        // 4. Which rotation and unit.
        FolderHit fromFolder = rotationFromFolders(folders);
        List<SorterRules.Unit> allUnits = new ArrayList<>();
        for (SorterRules.Rotation r : SorterRules.ROTATIONS) {
            allUnits.add(r.self);
            allUnits.addAll(Arrays.asList(r.units));
        }
        Match byName = refine(bestUnit(allUnits, name), name);
        Match byText = textHay.isEmpty() ? null : refine(bestUnit(allUnits, textHay), textHay);

        String unit = null;
        double confidence = 0;
        String reason = "";

        if (fromFolder != null) {
            SorterRules.Rotation rot = fromFolder.rot;
            Match inRot = null;
            if (rot.units.length > 0) {
                inRot = bestUnit(Arrays.asList(rot.units), name);
                if (inRot == null && !textHay.isEmpty()) inRot = bestUnit(Arrays.asList(rot.units), textHay);
            }
            int nameRotScore = score(rot.self, name).score + (inRot != null && inRot.unit.id.startsWith(rot.self.id) ? inRot.score : 0);
            if (byName != null && !rotationOf(byName.unit.id).self.id.equals(rot.self.id) && byName.score >= 3 && nameRotScore == 0 && WRONG_FOLDER.matcher(name).find()) {
                unit = byName.unit.id;
                confidence = 0.65;
                reason = "Name says " + firstHits(byName.hits);
            } else if (fromFolder.unit != null) {
                unit = fromFolder.unit.id;
                confidence = 0.95;
                reason = "In your “" + fromFolder.folder + "” folder";
            } else if (inRot != null) {
                unit = inRot.unit.id;
                confidence = inRot.score >= 3 ? 0.85 : 0.7;
                reason = "In “" + fromFolder.folder + "”, about " + firstHits(inRot.hits);
            } else {
                unit = rot.self.id;
                confidence = 0.8;
                reason = "In your “" + fromFolder.folder + "” folder";
            }
        } else {
            Match pick = byName != null && (byName.score >= 3 || byText == null) ? byName : byText != null ? byText : byName;
            if (pick != null) {
                boolean fromText = pick == byText && pick != byName;
                unit = pick.unit.id;
                boolean strong = pick.score >= 3;
                boolean clear = pick.margin >= 2;
                confidence = strong && clear ? (fromText ? 0.7 : 0.8) : strong ? 0.6 : 0.4;
                if (byName != null && byText != null && rotationOf(byName.unit.id).self.id.equals(rotationOf(byText.unit.id).self.id)) confidence = Math.max(confidence, 0.8);
                reason = (fromText ? "First page" : "Name") + " mentions " + firstHits(pick.hits);
            }
        }

        if ("textbook".equals(res.kind) && unit != null && unit.contains(".")) {
            SorterRules.Unit own = unitById(unit);
            if (own == null || score(own, name).score < 3) unit = unit.substring(0, unit.indexOf('.'));
        }
        if ("clinicals".equals(res.section) && unit != null && unit.startsWith("comh")) unit = null;
        if (!"notes".equals(res.section) && unit == null) {
            confidence = Math.max(confidence, 0.7);
            if (reason.isEmpty()) reason = "clinicals".equals(res.section) ? "Clinical skills material" : "Looks like a past paper";
        }
        if (unit == null && "notes".equals(res.section)) reason = "Name and folder give no unit";
        if (isImage && fromFolder == null) confidence = Math.min(confidence, 0.4);

        res.unit = unit;
        res.confidence = Math.round(confidence * 100) / 100.0;
        res.reason = reason;
        return res;
    }

    private static final Pattern T_EXT = Pattern.compile("\\.[a-z0-9]{2,5}$", Pattern.CASE_INSENSITIVE);
    private static final Pattern T_SLIDESHARE = Pattern.compile("-\\d{6,}[-\\w]*$", Pattern.CASE_INSENSITIVE);
    private static final Pattern T_JUNK = Pattern.compile("[-_ ]?(conversion-gate\\d+|phpapp\\d+|wps office|\\( ?pdfdrive ?\\)|\\[autosaved\\]|medicalstudyzone\\.com|\\[pdf\\]|\\[unitedvrg\\])", Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);
    private static final Pattern T_COPY = Pattern.compile("\\s*\\(\\d+\\)");
    private static final Pattern T_UNDERSCORE = Pattern.compile("[_]+");
    private static final Pattern T_HYPHEN = Pattern.compile("(?<=\\S)-(?=\\S)");
    private static final Pattern T_CAPS = Pattern.compile("[A-Z]{3}");

    /** Same as cleanTitle in src/lib/library.ts. */
    static String cleanTitle(String fileName) {
        String t = T_EXT.matcher(fileName).replaceFirst("");
        t = T_SLIDESHARE.matcher(t).replaceFirst("");
        t = T_JUNK.matcher(t).replaceAll("");
        t = T_COPY.matcher(t).replaceAll("");
        t = T_UNDERSCORE.matcher(t).replaceAll(" ");
        t = T_HYPHEN.matcher(t).replaceAll(" ");
        t = SPACES.matcher(t).replaceAll(" ").trim();
        if (t.equals(t.toUpperCase(Locale.ROOT)) && T_CAPS.matcher(t).find()) t = t.charAt(0) + t.substring(1).toLowerCase(Locale.ROOT);
        return t.isEmpty() ? fileName : t;
    }

    private Sorter() {}
}
