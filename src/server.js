// src/index.js
import "dotenv/config";
import { launchBrowser } from "./utils/browser.js";
import { connectToDatabase, disconnectFromDatabase } from "./utils/database.js";
import { sendErrorToDiscord } from "./utils/discordError.js";

// Import all your scrapers
import { scrapeIndeed } from "./scrapers/indeed.js";
import { scrapeRekrute } from "./scrapers/rekrute.js";
import { Job } from "./utils/jobModel.js";
import { scrapeJobzyn } from "./scrapers/jobzyn.js";

const RUN_INTERVAL_MS = 120 * 60 * 1000; // 120 minutes

async function runAllScrapes() {
  console.log("--- Starting new master scrape run ---");
  let browser;
  try {
    // 1. Connect to DB
    await connectToDatabase();

    // --- 2. THIS IS THE FIX ---
    console.log("Fetching existing job IDs from database...");

    // Get the full job objects, not just the 'id' field
    const allIds = await Job.distinct("id");

    // Now, map them to the 'id' property
    const existingJobIds = new Set(allIds);

    console.log(`Loaded ${existingJobIds.size} existing job IDs.`);
    // --- END FIX ---

    // 3. Launch browser
    browser = await launchBrowser();

    // 4. Run all scrapers and PASS the Set of IDs
    console.log("Starting Indeed scraper...");
    await scrapeIndeed(browser, existingJobIds),
      console.log("Starting rekrute scraper...");
    await scrapeRekrute(browser, existingJobIds),
      console.log("Starting jobzyn scraper...");
    await scrapeJobzyn(browser, existingJobIds),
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
