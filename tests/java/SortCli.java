package ke.tayad.app;
import java.io.*;
import java.nio.charset.StandardCharsets;
public class SortCli {
  static String q(String s) { return s == null ? "null" : "\"" + s.replace("\\", "\\\\").replace("\"", "\\\"") + "\""; }
  public static void main(String[] a) throws Exception {
    BufferedReader in = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8));
    PrintStream out = new PrintStream(System.out, true, "UTF-8");
    String line;
    while ((line = in.readLine()) != null) {
      String[] p = line.split("\t", 3);
      String[] q4 = line.split("\t", 4); Sorter.Result r = Sorter.sort(q4[0], Long.parseLong(q4[1]), q4.length > 2 && !q4[2].isEmpty() ? q4[2] : null, q4.length > 3 ? Integer.parseInt(q4[3].trim()) : 0);
      out.println("{\"section\":" + q(r.section) + ",\"unit\":" + q(r.unit) + ",\"clinical\":" + q(r.clinical) + ",\"kind\":" + q(r.kind) + ",\"confidence\":" + r.confidence + ",\"reason\":" + q(r.reason) + "}");
    }
  }
}
