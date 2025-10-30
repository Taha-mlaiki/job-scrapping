// src/index.js
import "dotenv/config";
import { launchBrowser } from "./utils/browser.js";
// --- CHANGED ---
import { connectToDatabase, disconnectFromDatabase } from "./utils/database.js";
import { sendErrorToDiscord } from "./utils/discordError.js";

// Import all your scrapers
import { scrapeIndeed } from "./scrapers/indeed.js";
import { scrapeRekrute } from "./scrapers/rekrute.js";

const RUN_INTERVAL_MS = 120 * 60 * 1000; // 120 minutes

async function runAllScrapes() {
  console.log("--- Starting new master scrape run ---");
  let browser;
  try {
    // 1. Connect to DB *once*
    await connectToDatabase();

    // 2. Launch browser ONE time
    browser = await launchBrowser();

    // 3. Run all scrapers.
    // We no longer pass 'existingJobIds'.
    // The scrapers will save to the DB themselves.
    await Promise.all([
      scrapeIndeed(browser),
      scrapeRekrute(browser),
    ]);
    
    // 4. No save step needed.
    console.log("--- Master scrape run finished successfully ---");

  } catch (err) {
    console.error("--- FATAL SCRAPER ERROR ---", err);
    if (err instanceof Error) {
      await sendErrorToDiscord(err, "Fatal Scrape Run Failed");
    }
  } finally {
    // 5. Disconnect from DB and close browser
    if (browser) {
      await browser.close();
      console.log("Browser closed.");
    }
    await disconnectFromDatabase();
  }
}

// Run immediately, then on a schedule
runAllScrapes();
setInterval(runAllScrapes, RUN_INTERVAL_MS);