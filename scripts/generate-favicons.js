import sharp from "sharp";
import pngToIco from "png-to-ico";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const inputImage = path.join(__dirname, "../public/favicon.png");
const outputDir = path.join(__dirname, "../public");

async function generateFavicons() {
  console.log("Generating favicons...");

  try {
    // Generate standard sizes
    const sizes = [16, 32, 180, 192, 512];
    for (const size of sizes) {
      let fileName = "";
      if (size === 180) {
        fileName = "apple-touch-icon.png";
      } else if (size === 192 || size === 512) {
        fileName = `android-chrome-${size}x${size}.png`;
      } else {
        fileName = `favicon-${size}x${size}.png`;
      }

      const outputPath = path.join(outputDir, fileName);
      await sharp(inputImage)
        .resize(size, size, { fit: "contain", background: { r: 255, g: 255, b: 255, alpha: 0 } })
        .toFile(outputPath);
      console.log(`Generated ${fileName}`);
    }

    // Generate favicon.ico from the 32x32 png
    const favicon32Path = path.join(outputDir, "favicon-32x32.png");
    const icoBuf = await pngToIco(favicon32Path);
    fs.writeFileSync(path.join(outputDir, "favicon.ico"), icoBuf);
    console.log("Generated favicon.ico");

    console.log("Favicon generation complete!");
  } catch (error) {
    console.error("Error generating favicons:", error);
  }
}

generateFavicons();
