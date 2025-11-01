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

export async function scrapeRekrute(browser, existingJobIds) {
  console.log("--- Starting ReKrute Scrape ---");
  const page = await newPageWithProxy(browser);

  for (const query of SEARCH_QUERIES) {
    console.log(`ReKrute: Searching for query: "${query}"`);
    const encodedQuery = encodeURIComponent(query);
    const url = `https://www.rekrute.com/offres.html?keyword=${encodedQuery}`;

    try {
      await page.goto(url, { waitUntil: "domcontentloaded" });
      await page.waitForSelector("li.post-id", { timeout: 10000 });
    } catch (err) {
      // ... (error handling code is unchanged) ...
      console.warn(`ReKrute: Could not find job titles for "${query}".`);
      if (err instanceof Error) {
        await sendErrorToDiscord(
          err,
          `ReKrute: Failed to load search page (Proxy failure?). Query: "${query}"`
        );
      }
      continue;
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
        continue;
      }

      // --- 2. THIS IS THE FIX ---
      // We check for the ID *before* visiting the page.
      if (existingJobIds.has(newJobId)) {
        continue; // Job already exists, skip to the next job
      }
      // --- END FIX ---

      // This code will now ONLY run for new jobs
      console.log(`ReKrute: Found new job, visiting page... ${job.title}`);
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
          }
        }
      }

      if (description && description !== "Description not found") {
        console.log(`ReKrute: Analyzing job: ${job.title}`);
        const aiResponse = await checkJobWithAI(description);

        if (aiResponse && aiResponse.match === "YES") {
          console.log(`+++ ReKrute: AI MATCH: ${job.title}`);
          await sendDiscordAlert(job.title, finalUrl, description, aiResponse);

          try {
            const newJob = {
              id: newJobId, 
              source: "rekrute", 
              title: job.title,
              description, url: finalUrl,
              email: aiResponse.email,
              motivation: aiResponse.motivation,
            };
            
            await Job.create(newJob);
            console.log(`ReKrute: Saved new job to MongoDB: ${job.title}`);
            // --- 3. ADD ID TO SET ---
            // This prevents us from saving it again if it appears
            // in the *next* search query (e.g., "react js")
            existingJobIds.add(newJobId);

          } catch (err) {
            if (err.code === 11000) {
              console.log(`ReKrute: Job already exists in DB (race condition). Skipping.`);
            } else {
              console.error('ReKrute: Error saving job to DB:', err.message);
            }
          }
        } else {
          console.log(`--- ReKrute: AI REJECT: ${job.title}`);
        }
      } else {
        console.log(`ReKrute: Skipping job (no description): ${job.title}`);
      }

      console.log("Slowing down... waiting 5-10 seconds.");
      const randomDelay = Math.floor(Math.random() * 5000) + 5000;
      await new Promise((r) => setTimeout(r, randomDelay));
    }

    console.log(`ReKrute: Finished query "${query}". Moving to next...`);
    await new Promise((r) => setTimeout(r, Math.floor(Math.random() * 2000) + 3000));
  }

  await page.close();
  console.log("--- ReKrute Scrape Finished ---");
}