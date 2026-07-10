import fs from "fs";
import path from "path";

function walkSync(dir, callback) {
  const files = fs.readdirSync(dir);
  files.forEach((file) => {
    var filepath = path.join(dir, file);
    const stats = fs.statSync(filepath);
    if (stats.isDirectory()) {
      walkSync(filepath, callback);
    } else if (stats.isFile() && filepath.endsWith(".tsx")) {
      callback(filepath);
    }
  });
}

const dir = "d:/Robul project/Organic food/aronnoo-premium-landing/src";

walkSync(dir, (filepath) => {
  let content = fs.readFileSync(filepath, "utf8");
  let original = content;

  // Replace literal $ followed by { (e.g. `${price}`)
  content = content.replace(/\$\{([^}]+)\}/g, (match, p1) => {
    // Wait, if it's string interpolation, maybe it is a template string `Total: $${amount}`
    return match; // don't touch standard template literals unless preceded by $
  });

  // What we really want is to replace $ symbol used for currency
  // Like `$${price}` -> `৳${price}`
  content = content.replace(/\$\$\{/g, "৳${");

  // Like `> $100` -> `> ৳100` or `Free shipping over $50` -> `Free shipping over ৳50`
  content = content.replace(/\$(\d+)/g, "৳$1");

  // Like `> ${Number(p.price).toFixed(2)}` -> Wait, in JSX it's `>${Number(p.price)}`
  // No, in JSX it is like `${Number(p.price).toFixed(2)}`? No, in JSX they wrote `>${Number(p.price)}` ?
  // Let's check `ProductCard.tsx:80`: `<span className="text-cocoa">${Number(product.price).toFixed(2)}</span>`
  // Here, `$` is a literal text node followed by a JSX expression `{Number(product.price).toFixed(2)}`
  content = content.replace(/\$\{Number/g, "৳{Number");
  content = content.replace(
    /\$\{(item\.product\.price \* item\.quantity)\.toFixed/g,
    "৳{(item.product.price * item.quantity).toFixed",
  );
  content = content.replace(/\$\{totalAmount/g, "৳{totalAmount");
  content = content.replace(/\$\{p\.price\.toFixed/g, "৳{p.price.toFixed");
  content = content.replace(/\$\{c\.ltv\.toFixed/g, "৳{c.ltv.toFixed");

  // Any remaining `$ {` or `$ {`
  // Like `Min Spend ($)` -> `Min Spend (৳)`
  content = content.replace(/\(\$\)/g, "(৳)");

  // Like `value: \`$\${metrics.revenue.toFixed(2)}\`` -> `value: \`৳\${metrics.revenue.toFixed(2)}\``
  content = content.replace(/value: `\$\$\{/g, "value: `৳${");

  // `Pay $${totalAmount().toFixed(2)}`
  content = content.replace(/Pay \$\$\{/g, "Pay ৳${");

  // `${c.type === "percentage" ? \`${c.value}% OFF\` : \`$\${c.value} OFF\`}`
  content = content.replace(/`\$\$\{c\.value\}/g, "`৳${c.value}");

  // `USD` -> `BDT`
  content = content.replace(/USD/g, "BDT");

  if (content !== original) {
    fs.writeFileSync(filepath, content, "utf8");
    console.log(`Updated ${filepath}`);
  }
});
