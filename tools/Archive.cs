using System;
using System.IO;
using System.IO.Compression;
using System.Text;
using System.Collections.Generic;

// Takes a generated, reviewed list of relative names and source files.
// No wildcard collection of the checkout or its history.
internal static class Archive {
    public static int Main(string[] args) {
        if (args.Length != 2) return 1;
        var names = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        using (var stream = new FileStream(args[1], FileMode.CreateNew, FileAccess.Write))
        using (var zip = new ZipArchive(stream, ZipArchiveMode.Create, false, Encoding.UTF8)) {
            foreach (var line in File.ReadAllLines(args[0], Encoding.UTF8)) {
                var fields = line.Split('\t');
                var name = fields[0];
                if (fields.Length != 2 || name.Contains("\\") || name.Contains(":") || name.StartsWith("/")
                    || name.Contains("../") || !names.Add(name)) throw new InvalidDataException(name);
                var item = zip.CreateEntry(name, name.EndsWith(".exe") && name != "node.exe" ?
                    CompressionLevel.NoCompression : CompressionLevel.Optimal);
                item.LastWriteTime = new DateTimeOffset(2024,1,1,0,0,0,TimeSpan.Zero);
                using (var source = File.OpenRead(fields[1]))
                using (var target = item.Open()) source.CopyTo(target);
            }
        }
        return 0;
    }
}
