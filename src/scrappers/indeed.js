// src/scrapers/indeed.js
import { newPageWithProxy } from "../utils/browser.js";
import { checkJobWithAI } from "../utils/ai.js";
import { sendDiscordAlert } from "../utils/discord.js";
import { sendErrorToDiscord } from "../utils/discordError.js";
import { SEARCH_QUERIES, RETRY_LIMIT } from "../config/config.js";
import { Job } from "../utils/jobModel.js";

/**
 * Extracts the 'jk' parameter (Job Key) from an Indeed URL.
 */
function getJobIdFromUrl(urlString) {
  try {
    const url = new URL(urlString);
    const jk = url.searchParams.get("jk");
    if (jk) return jk;
  } catch (err) {
    console.warn(`Could not parse URL: ${urlString}`);
  }
  return null;
}
// --- End Indeed-Specific Config ---

export async function scrapeIndeed(browser) {
  console.log("--- Starting Indeed Scrape ---");
  const page = await newPageWithProxy(browser);

  for (const query of SEARCH_QUERIES) {
    console.log(`Indeed: Searching for query: "${query}"`);
    // --- 3. REMOVED 'newJobsFromThisQuery' array ---

    const encodedQuery = encodeURIComponent(query);
    const url = `https://ma.indeed.com/jobs?q=${encodedQuery}`;

    try {
      await page.goto(url, { waitUntil: "domcontentloaded" });
      await page.waitForSelector("h2.jobTitle", { timeout: 10000 });
    } catch (err) {
      console.warn(`Indeed: Could not find job titles for "${query}".`);
      if (err instanceof Error) {
        await sendErrorToDiscord(
          err,
          `Indeed: Failed to load search page (Proxy failure?). Query: "${query}"`
        );
      }
      // Screenshot logic...
      continue;
    }

    const jobsList = await page.$$eval("h2.jobTitle a", (links) =>
      links.map((link) => ({
        title: link.innerText.trim(),
        url: link.href,
      }))
    );

    console.log(
      `Indeed: Found ${jobsList.length} potential jobs for "${query}".`
    );

    for (const job of jobsList) {
      const newJobId = getJobIdFromUrl(job.url);

      if (!newJobId) {
        console.warn(`Indeed: Could not get ID for job: ${job.title}`);
        continue;
      }

      // --- 4. REMOVED 'existingJobIds.has(newJobId)' check ---

      let description = "";
      let finalUrl = job.url;
      let retries = 0;
      while (retries < RETRY_LIMIT) {
        // ... (This 'while' loop for page.goto() stays the same) ...
        try {
          await page.goto(job.url, {
            waitUntil: "domcontentloaded",
            timeout: 15000,
          });
          finalUrl = page.url();
          const descExists = await page.$("#jobDescriptionText");
          if (descExists) {
            description = await page.$eval("#jobDescriptionText", (el) =>
              el.innerText.trim()
            );
          } else {
            description = "Description not found";
          }
          break; // success
        } catch (err) {
          retries++;
          console.log(
            `Indeed: Error loading job page, retry ${retries}: ${job.url}`
          );
          if (retries === RETRY_LIMIT) {
            if (err instanceof Error) {
              await sendErrorToDiscord(
                err,
                `Indeed: Failed to load job page after ${RETRY_LIMIT} retries. URL: ${job.url}`
              );
            }
            // Add screenshot logic here if you want
          }
          // Add a small delay before retrying
          await new Promise((r) => setTimeout(r, 2000));
        }
      }

      if (description && description !== "Description not found") {
        console.log(`Indeed: Analyzing job: ${job.title}`);
        const aiResponse = await checkJobWithAI(description);

        if (aiResponse && aiResponse.match === "YES") {
          console.log(`+++ Indeed: AI MATCH: ${job.title}`);
          await sendDiscordAlert(
            job.title,
            finalUrl,
            description,
            aiResponse
          );

          // --- 5. NEW: SAVE TO MONGODB ---
          try {
            const newJob = {
              id: newJobId,
              source: "indeed",
              title: job.title,
              description,
              url: finalUrl,
              email: aiResponse.email,
              motivation: aiResponse.motivation,
            };
            
            await Job.create(newJob);
            console.log(`Indeed: Saved new job to MongoDB: ${job.title}`);

          } catch (err) {
            if (err.code === 11000) { // Duplicate key error
              console.log(`Indeed: Job already exists in DB. Skipping.`);
            } else {
              console.error('Indeed: Error saving job to DB:', err.message);
            }
          }
          // --- END NEW SAVE LOGIC ---

        } else {
          console.log(`--- Indeed: AI REJECT: ${job.title}`);
        }
      } else {
        console.log(`Indeed: Skipping job (no description): ${job.title}`);
      }
      
      // Keep the slowdown delay
      console.log("Slowing down... waiting 5-10 seconds.");
      const randomDelay = Math.floor(Math.random() * 5000) + 5000;
      await new Promise((r) => setTimeout(r, randomDelay));
    }

    // --- 6. REMOVED 'break' LOGIC ---
    console.log(`Indeed: Finished query "${query}". Moving to next...`);
    console.log("Slowing down... waiting 3-5 seconds before next query.");
    await new Promise((r) => setTimeout(r, Math.floor(Math.random() * 2000) + 3000));
  }

  await page.close();
  console.log("--- Indeed Scrape Finished ---");
  // --- 7. REMOVED 'return' statement ---
}
