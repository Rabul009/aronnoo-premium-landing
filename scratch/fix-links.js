import fs from "fs";
import path from "path";

const walk = (dir, done) => {
  let results = [];
  fs.readdir(dir, (err, list) => {
    if (err) return done(err);
    let i = 0;
    (function next() {
      let file = list[i++];
      if (!file) return done(null, results);
      file = path.resolve(dir, file);
      fs.stat(file, (err, stat) => {
        if (stat && stat.isDirectory()) {
          walk(file, (err, res) => {
            results = results.concat(res);
            next();
          });
        } else {
          results.push(file);
          next();
        }
      });
    })();
  });
};

walk("src/routes", (err, files) => {
  if (err) throw err;
  files
    .filter((f) => f.endsWith(".tsx") || f.endsWith(".ts"))
    .forEach((file) => {
      let content = fs.readFileSync(file, "utf8");
      let changed = false;

      // Fix <Link to="/shop"> to <Link to="/shop" search={{}}>
      if (content.includes('to="/shop"') && !content.includes("search=")) {
        content = content.replace(/<Link\s+to="\/shop"/g, '<Link to="/shop" search={{}}');
        content = content.replace(/to:\s*"\/shop"/g, 'to: "/shop", search: {}');
        changed = true;
      }

      // Fix specific categories.tsx error (missing q)
      if (file.endsWith("categories.tsx") && content.includes("search={{ category: cat.name }}")) {
        content = content.replace(
          /search={{ category: cat\.name }}/g,
          "search={{ category: cat.name, q: undefined }}",
        );
        changed = true;
      }

      // Fix index.tsx `#` issue for /product/$id
      if (file.endsWith("index.tsx")) {
        // Replace `to={p.id ? \`/product/$id\` : "#"}` with `to={p.id ? "/product/$id" : "/shop"}` and add search
        content = content.replace(
          /to={p\.id \? `\/product\/\$id` : "#"}/g,
          'to={p.id ? "/product/$id" : "/shop"} search={p.id ? undefined : {}}',
        );
        content = content.replace(
          /to={p\.id \? "\/product\/\$id" : "#"}/g,
          'to={p.id ? "/product/$id" : "/shop"} search={p.id ? undefined : {}}',
        );
        changed = true;
      }

      // Fix admin/settings.tsx `settings` is possibly `null`
      if (file.endsWith("settings.tsx") && content.includes("payload: {")) {
        // Just find `if (!settings)` and add a return or something.
        // Wait, it already has an if (!settings) return. But maybe TS isn't narrowing it.
        // The error is `settings` is possibly `null` at line 161.
      }

      if (changed) {
        fs.writeFileSync(file, content, "utf8");
        console.log("Fixed", file);
      }
    });
});
