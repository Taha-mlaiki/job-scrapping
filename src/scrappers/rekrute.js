// src/scrapers/rekrute.js
import { newPageWithProxy } from "../utils/browser.js";
import { checkJobWithAI } from "../utils/ai.js";
import { sendDiscordAlert } from "../utils/discord.js";
import { sendErrorToDiscord } from "../utils/discordError.js";
import { SEARCH_QUERIES,RETRY_LIMIT } from "../config/config.js";
import { Job } from "../utils/jobModel.js";



/**
 * Extracts the job ID from a rekrute.com URL.
 * Example: /offre-emploi-developpeur-fullstack-casablanca-144075.html
 */
function getJobIdFromUrl(urlString) {
  try {
    const regex = /-(\d+)\.html$/;
    const match = urlString.match(regex);
    return match ? match[1] : null;
  } catch (err) {
    console.warn(`ReKrute: Could not parse ID from URL: ${urlString}`);
    return null;
  }
}
// --- End ReKrute-Specific Config ---

export async function scrapeRekrute(browser) {
  console.log("--- Starting ReKrute Scrape ---");
  const page = await newPageWithProxy(browser);

  for (const query of SEARCH_QUERIES) {
    console.log(`ReKrute: Searching for query: "${query}"`);
    // --- REMOVED 'newJobsFromThisQuery' array ---

    const encodedQuery = encodeURIComponent(query);
    const url = `https://www.rekrute.com/offres.html?keyword=${encodedQuery}`;

    try {
      await page.goto(url, { waitUntil: "domcontentloaded" });
      await page.waitForSelector("li.post-id", { timeout: 10000 });
    } catch (err) {
      console.warn(`ReKrute: Could not find job titles for "${query}".`);
      if (err instanceof Error) {
        await sendErrorToDiscord(
          err,
          `ReKrute: Failed to load search page (Proxy failure?). Query: "${query}"`
        );
      }
       try {
        if (!page.isClosed()) {
            await page.screenshot({ path: `error_rekrute_search_${query}.png`, fullPage: true });
            console.log(`Screenshot saved to error_rekrute_search_${query}.png`);
        }
      } catch (e) { console.error('Could not take screenshot.', e)}
      continue; // Continue to the next query
    }

    const jobsList = await page.$$eval("li.post-id a.titreJob", (links) =>
      links.map((link) => ({
        title: link.innerText.trim(),
        url: link.href,
      }))
    );

    console.log(
      `ReKrute: Found ${jobsList.length} potential jobs for "${query}".`
    );

    for (const job of jobsList) {
      const newJobId = getJobIdFromUrl(job.url);

      if (!newJobId) {
        console.warn(`ReKrute: Could not get ID for job: ${job.title}`);
        continue; // Skip if we can't get an ID
      }

      // --- REMOVED 'existingJobIds.has(newJobId)' check ---
      // The database will handle duplicates.

      let description = "";
      let finalUrl = job.url;
      let retries = 0;
      while (retries < RETRY_LIMIT) {
        // ... (The 'while' loop for page.goto() stays exactly the same) ...
        try {
          await page.goto(job.url, { waitUntil: "domcontentloaded", timeout: 15000 });
          finalUrl = page.url();
          const descExists = await page.$("div.contentbloc"); 
          if (descExists) {
            description = await page.$eval("div.contentbloc", (el) => el.innerText.trim());
          } else {
            description = "Description not found";
          }
          break; // success
        } catch (err) {
          retries++;
          console.log(`ReKrute: Error loading job page, retry ${retries}: ${job.url}`);
          if (retries === RETRY_LIMIT) {
            if (err instanceof Error) {
              await sendErrorToDiscord(err, `ReKrute: Failed to load job page. URL: ${job.url}`);
            }
             try {
                if (!page.isClosed()) {
                    await page.screenshot({ path: `error_rekrute_job_${newJobId}.png`, fullPage: true });
                }
            } catch (e) { console.error('Could not take screenshot.', e)}
          }
        }
      }

      if (description && description !== "Description not found") {
        console.log(`ReKrute: Analyzing job: ${job.title}`);
        const aiResponse = await checkJobWithAI(description);

        if (aiResponse && aiResponse.match === "YES") {
          console.log(`+++ ReKrute: AI MATCH: ${job.title}`);
          await sendDiscordAlert(
            job.title,
            finalUrl,
            description,
            aiResponse
          );

          // --- NEW: SAVE TO MONGODB ---
          try {
            const newJob = {
              id: newJobId, 
              source: "rekrute", 
              title: job.title,
              description,
              url: finalUrl,
              email: aiResponse.email,
              motivation: aiResponse.motivation,
            };
            
            // This will create the job.
            // If the 'id' or 'url' already exists, it will throw an error.
            await Job.create(newJob);
            console.log(`ReKrute: Saved new job to MongoDB: ${job.title}`);

          } catch (err) {
            // This catches the "duplicate key" error
            if (err.code === 11000) {
              console.log(`ReKrute: Job already exists in DB. Skipping.`);
            } else {
              console.error('ReKrute: Error saving job to DB:', err.message);
            }
          }
          // --- END NEW SAVE LOGIC ---

        } else {
          console.log(`--- ReKrute: AI REJECT: ${job.title}`);
        }
      } else {
        console.log(`ReKrute: Skipping job (no description): ${job.title}`);
      }

      // Keep the slowdown delay
      console.log("Slowing down... waiting 5-10 seconds.");
      const randomDelay = Math.floor(Math.random() * 5000) + 5000;
      await new Promise((r) => setTimeout(r, randomDelay));
    }

    // --- REMOVED 'break' LOGIC ---
    // We now let it run through all queries.
    console.log(`ReKrute: Finished query "${query}". Moving to next...`);
    console.log("Slowing down... waiting 3-5 seconds before next query.");
    await new Promise((r) => setTimeout(r, Math.floor(Math.random() * 2000) + 3000));
  }

  await page.close();
  console.log("--- ReKrute Scrape Finished ---");
  // --- REMOVED 'return' statement ---
}