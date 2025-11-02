// src/scrapers/rekrute.js
import { newPageWithProxy } from "../utils/browser.js";
import { checkJobWithAI } from "../utils/ai.js";
import { sendDiscordAlert } from "../utils/discord.js";
import { sendErrorToDiscord } from "../utils/discordError.js";
import { SEARCH_QUERIES, RETRY_LIMIT } from "../config/config.js";
import { Job } from "../utils/jobModel.js";

/**
 * Extracts the job 'slug' (the last part of the URL).
 */
function getJobSlugFromUrl(urlString) {
  try {
    const url = new URL(urlString);
    const path = url.pathname;
    const parts = path.split('/');
    return parts[parts.length - 1]; // This is the slug
  } catch (err) {
    console.warn(`Jobzyn: Could not parse slug from URL: ${urlString}`);
    return null;
  }
}

export async function scrapeJobzyn(browser, existingJobIds) {
  console.log("--- Starting Jobzyn Scrape ---");
  const page = await newPageWithProxy(browser);

  for (const query of SEARCH_QUERIES) {
    console.log(`Jobzyn: Searching for query: "${query}"`);
    
    const encodedQuery = encodeURIComponent(`"${query}"`);
    const url = `https://www.jobzyn.com/fr/jobs/maroc?searchQuery=${encodedQuery}`;

    try {
      await page.goto(url, { waitUntil: "domcontentloaded" });
      await page.waitForSelector("div.grid", { timeout: 10000 });
    } catch (err) {
      console.warn(`Jobzyn: Could not find job grid for "${query}".`);
      if (err instanceof Error) {
        await sendErrorToDiscord(
          err,
          `Jobzyn: Failed to load search page (Proxy failure?). Query: "${query}"`
        );
      }
       try {
        if (!page.isClosed()) {
            await page.screenshot({ path: `error_jobzyn_search_${query}.png`, fullPage: true });
        }
      } catch (e) { console.error('Could not take screenshot.', e)}
      continue;
    }

    // =================================================================
    // ▼▼▼ THIS IS THE FIX ▼▼▼
    //
    // We now select the <h2> title tag directly.
    // Then, we find its closest <a> parent tag to get the URL.
    // This ignores all footer links, which are not <h2> tags.
    // =================================================================
    const jobsList = await page.$$eval('div.grid a[href*="/jobs/"] h2', (titles) =>
      titles.map((titleElement) => {
        const title = titleElement.innerText.trim();
        const linkElement = titleElement.closest('a');
        const url = linkElement ? linkElement.href : null;
        return { title, url };
      })
    );
    // =================================================================
    
    // Filter out any potential bad data (though this selector should be safe)
    const uniqueJobsList = Array.from(new Map(jobsList.map(job => [job.url, job])).values())
                                .filter(job => job.url && job.title !== 'Titre non trouvé');

    console.log(
      `Jobzyn: Found ${uniqueJobsList.length} potential jobs for "${query}".`
    );

    for (const job of uniqueJobsList) {
      const newJobId = getJobSlugFromUrl(job.url);

      if (!newJobId) {
        console.warn(`Jobzyn: Could not get ID (slug) for job: ${job.title}`);
        continue;
      }

      if (existingJobIds.has(newJobId)) {
        continue;
      }

      console.log(`Jobzyn: Found new job, visiting page... ${job.title}`);
      let description = "";
      let finalUrl = job.url;
      let retries = 0;
      while (retries < RETRY_LIMIT) {
        try {
          await page.goto(job.url, { waitUntil: "domcontentloaded", timeout: 15000 });
          finalUrl = page.url(); 
          
          description = await page.evaluate(() => {
            const allBlocks = document.querySelectorAll('div.w-full.h-fit.flex.flex-col.gap-\\[25px\\]');
            const descriptionParts = [];
            for (const block of allBlocks) {
                const h3 = block.querySelector('h3');
                if (h3) {
                    const titleText = h3.innerText.trim();
                    if (titleText !== 'Recruitment process') {
                         descriptionParts.push(block.innerText.trim());
                    }
                }
            }
            return descriptionParts.join('\n\n');
          });

          if (!description) {
            description = "Description not found";
          }
          break; // success
        } catch (err) {
          retries++;
          console.log(`Jobzyn: Error loading job page, retry ${retries}: ${job.url}`);
          if (retries === RETRY_LIMIT) {
            if (err instanceof Error) {
              await sendErrorToDiscord(err, `Jobzyn: Failed to load job page. URL: ${job.url}`);
            }
             try {
                if (!page.isClosed()) {
                    await page.screenshot({ path: `error_jobzyn_job_${newJobId}.png`, fullPage: true });
                }
            } catch (e) { console.error('Could not take screenshot.', e)}
          }
        }
      }

      if (description && description !== "Description not found") {
        console.log(`Jobzyn: Analyzing job: ${job.title}`);
        const aiResponse = await checkJobWithAI(description);

        if (aiResponse && aiResponse.match === "YES") {
          console.log(`+++ Jobzyn: AI MATCH: ${job.title}`);
          await sendDiscordAlert(job.title, finalUrl, description, aiResponse);

          try {
            const newJob = {
              id: newJobId,
              source: "jobzyn",
              title: job.title,
              description, url: finalUrl,
              email: aiResponse.email,
              motivation: aiResponse.motivation,
            };
            
            await Job.create(newJob);
            console.log(`Jobzyn: Saved new job to MongoDB: ${job.title}`);
            existingJobIds.add(newJobId);
          } catch (err) {
            if (err.code === 11000) {
              console.log(`Jobzyn: Job already exists in DB. Skipping.`);
            } else {
              console.error('Jobzyn: Error saving job to DB:', err.message);
            }
          }
        } else {
          console.log(`--- Jobzyn: AI REJECT: ${job.title}`);
        }
      } else {
        console.log(`Jobzyn: Skipping job (no description): ${job.title}`);
      }

      console.log("Slowing down... waiting 5-10 seconds.");
      const randomDelay = Math.floor(Math.random() * 5000) + 5000;
      await new Promise((r) => setTimeout(r, randomDelay));
    }

    console.log(`Jobzyn: Finished query "${query}". Moving to next...`);
    await new Promise((r) => setTimeout(r, Math.floor(Math.random() * 2000) + 3000));
  }

  await page.close();
  console.log("--- Jobzyn Scrape Finished ---");
}