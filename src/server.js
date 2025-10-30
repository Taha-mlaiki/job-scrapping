import fs from "fs";
import puppeteer from "puppeteer-extra";
import StealthPlugin from "puppeteer-extra-plugin-stealth";

import "dotenv/config"; // Loads .env file for API keys
import { checkJobWithAI } from "./utils/ai.js";
import { sendDiscordAlert } from "./utils/discord.js";
import { sendErrorToDiscord } from "./utils/discordError.js";

const JOBS_FILE = "jobs.json";
const NEW_JOBS_FILE = "new_jobs.json";
const RETRY_LIMIT = 3;

// Tell puppeteer-extra to use the stealth plugin
puppeteer.use(StealthPlugin());

// --- NEW: Load Proxy Credentials from .env ---
const PROXY_HOST = process.env.PROXY_HOST;
const PROXY_PORT = process.env.PROXY_PORT;
const PROXY_USER = process.env.PROXY_USER;
const PROXY_PASS = process.env.PROXY_PASS;

// --- CHANGE 1: Add your list of search queries ---
// Add as many as you want, in the order you want to try them.
const SEARCH_QUERIES = [
  // 🌐 Full Stack / Web Development (main targets)
  "full stack developer",
  "fullstack developer",
  "full stack web developer",
  "développeur full stack",
  "développeur web full stack",
  "full stack engineer",
  "fullstack web engineer",

  // ⚛️ Frontend / Backend specific roles
  "react developer",
  "next js developer",
  "react js developer",
  "frontend developer react",
  "frontend developer nextjs",
  "développeur frontend react",
  "développeur frontend nextjs",
  "backend developer nodejs",
  "backend developer express",
  "développeur backend nodejs",
  "développeur backend express",

  // 🧩 Node / Laravel / PHP / API / JS
  "node js developer",
  "express js developer",
  "laravel developer",
  "php developer",
  "développeur laravel",
  "développeur php",
  "api developer",
  "javascript developer",
  "typescript developer",
  "développeur javascript",
  "développeur typescript",

  // 🗄️ Databases and tools often used with full-stack
  "mongodb developer",
  "postgresql developer",
  "mysql developer",
  "prisma developer",
  "docker developer",
  "jenkins developer",
  "vercel developer",

  // 🧑‍💻 General safe fallbacks (avoid data/marketing)
  "web application developer",
  "software web developer",
  "junior web developer",
  "intern web developer",
  "stagiaire développeur web",
  "entry level full stack developer",
  "junior full stack developer"
];

// --- END OF CHANGE 1 ---

const USER_AGENTS = [
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
];

/**
 * Extracts the 'jk' parameter (Job Key) from an Indeed URL.
 * @param {string} urlString
 * @returns {string | null} The job key or null if not found.
 */
function getJobIdFromUrl(urlString) {
  try {
    const url = new URL(urlString);
    const jk = url.searchParams.get("jk");
    if (jk) {
      return jk;
    }
  } catch (err) {
    console.warn(`Could not parse URL: ${urlString}`);
  }
  return null;
}

async function scrapeJobs() {
  console.log("--- Starting new scrape run ---");

  // Load existing jobs
  let existingJobs = [];
  try {
    if (fs.existsSync(JOBS_FILE)) {
      const fileData = fs.readFileSync(JOBS_FILE, "utf-8");
      if (fileData) {
        existingJobs = JSON.parse(fileData);
      }
    }
  } catch (err) {
    console.error("Error reading or parsing jobs.json, starting fresh.", err);
    existingJobs = [];
  }

  // Create a Set of existing Job IDs for fast lookup
  const existingJobIds = new Set(
    existingJobs.map((job) => getJobIdFromUrl(job.url)).filter((id) => id)
  );
  console.log(`Loaded ${existingJobIds.size} existing job IDs.`);
  const proxyServer = `http://${PROXY_HOST}:${PROXY_PORT}`;

  if (!PROXY_HOST || !PROXY_PORT || !PROXY_USER || !PROXY_PASS) {
    console.error("PROXY credentials are not set in .env file. Exiting.");
    return; // Stop the script if proxy is not configured
  }

  const browser = await puppeteer.launch({
    headless: "new", // Stealth works best with "new" headless
    defaultViewport: null,
    args: [
      `--proxy-server=${proxyServer}`, // <-- 1. ADD PROXY SERVER ARG
      "--no-sandbox",
      "--disable-setuid-sandbox",
    ],
  });

  const page = await browser.newPage();

  const randomUserAgent =
    USER_AGENTS[Math.floor(Math.random() * USER_AGENTS.length)];
  await page.setUserAgent({ userAgent: randomUserAgent });

  // This must be done *after* newPage() and *before* page.goto()
  await page.authenticate({
    username: PROXY_USER,
    password: PROXY_PASS,
  });

  // --- CHANGE 2: Create a variable to hold new jobs from a successful query ---
  let allNewJobsThisRun = [];
  // --- END OF CHANGE 2 ---

  // --- CHANGE 3: Loop through each query until we find new jobs ---
  for (const query of SEARCH_QUERIES) {
    console.log(`Searching for query: "${query}"`);

    // This will hold jobs found for *this specific query*
    const newJobsFromThisQuery = [];

    // Encode the query for the URL (handles spaces, etc.)
    const encodedQuery = encodeURIComponent(query);
    const url = `https://ma.indeed.com/jobs?q=${encodedQuery}`;

    try {
      await page.goto(url, { waitUntil: "domcontentloaded" });
      await page.waitForSelector("h2.jobTitle", { timeout: 10000 }); // 10-second timeout
    } catch (err) {
      console.warn(
        `Could not find job titles for "${query}". Original error: ${err.message}`
      ); // --- NEW: Add a nested try...catch for the screenshot ---
      if (err instanceof Error) {
        await sendErrorToDiscord(
          err,
          `Failed to load search page (Proxy failure?). Query: "${query}"`
        );
      }

      try {
        if (!page.isClosed()) {
          await page.screenshot({
            path: "debug_search_page.png",
            fullPage: true,
          });
          console.log("Screenshot saved to debug_search_page.png");
        } else {
          console.log(
            "Page was closed, could not take search page screenshot."
          );
        }
      } catch (screenshotErr) {
        console.error(`Failed to take screenshot: ${screenshotErr.message}`);
      } // --------------------------------------------------------
      continue;
    }

    const jobsList = await page.$$eval("h2.jobTitle a", (links) =>
      links.map((link) => ({
        title: link.innerText.trim(),
        url: link.href,
      }))
    );

    console.log(
      `Found ${jobsList.length} potential jobs on page for "${query}".`
    );

    for (const job of jobsList) {
      const newJobId = getJobIdFromUrl(job.url);

      // Skip if we couldn't get an ID or if the ID already exists
      if (!newJobId || existingJobIds.has(newJobId)) {
        continue;
      }

      // --- Job details scraping (same as before) ---
      let description = "";
      let finalUrl = job.url;
      let retries = 0;
      while (retries < RETRY_LIMIT) {
        try {
          await page.goto(job.url, {
            waitUntil: "domcontentloaded",
            timeout: 15000,
          });
          finalUrl = page.url(); // Get the final, clean URL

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
          console.log(
            `Error loading job page, retry ${retries + 1}: ${job.url}`
          );
          // --- ADD THIS BLOCK (only on last retry) ---
          if (retries === RETRY_LIMIT - 1) {
            // --- NEW: Add a nested try...catch for the screenshot ---
            console.log("Taking screenshot of job page...");

            if (err instanceof Error) {
              await sendErrorToDiscord(
                err,
                `Failed to load job page after ${RETRY_LIMIT} retries (Proxy failure?). URL: ${job.url}`
              );
            }
            try {
              if (!page.isClosed()) {
                await page.screenshot({
                  path: `debug_job_page_${newJobId}.png`,
                  fullPage: true,
                });
                console.log(
                  `Screenshot saved to debug_job_page_${newJobId}.png`
                );
              } else {
                console.log(
                  "Page was closed, could not take job page screenshot."
                );
              }
            } catch (screenshotErr) {
              console.error(
                `Failed to take screenshot: ${screenshotErr.message}`
              );
            } // --------------------------------------------------------
          }
          // ----------------------------------------
          retries++;
          await new Promise((r) => setTimeout(r, 2000));
        }
      }

      if (description && description !== "Description not found") {
        // --- NEW: Run the AI check ---
        console.log(`Analyzing job: ${job.title}`);

        // 1. RENAME `isMatch` to `aiResponse`
        // aiResponse is now an object: {match, reason, email} or null
        const aiResponse = await checkJobWithAI(description);

        // 2. CHECK IF `aiResponse` IS NOT NULL
        if (aiResponse) {
          // Check if AI call was successful

          // 3. CHECK THE `.match` PROPERTY
          if (aiResponse.match === "YES") {
            console.log(`+++ AI MATCH: ${job.title}`);
            console.log(`    REASON: ${aiResponse.reason}`);
            if (aiResponse.email) {
              console.log(`    EMAIL FOUND: ${aiResponse.email}`);
            }

            // 4. CALL THE DISCORD ALERT FUNCTION
            await sendDiscordAlert(
              job.title,
              finalUrl,
              description,
              aiResponse
            );

            // 5. SAVE THE EMAIL TO YOUR JSON
            newJobsFromThisQuery.push({
              title: job.title,
              description,
              url: finalUrl,
              email: aiResponse.email, // Add the email here
              motivation: aiResponse.motivation // Add the motivation here
            });
            existingJobIds.add(newJobId);
          } else {
            // This is a "NO" match
            console.log(`--- AI REJECT: ${job.title}`);
            console.log(`    REASON: ${aiResponse.reason}`);
          }
        } else {
          // This means the AI check failed (returned null)
          console.log(`Skipping job (AI check failed): ${job.title}`);
        }
      } else {
        console.log(`Skipping job (no description): ${job.title}`);
      }

      const randomDelay = Math.floor(Math.random() * 4000) + 3000;
      await new Promise((r) => setTimeout(r, randomDelay));
    }

    // --- CHANGE 4: The main decision logic ---
    // If we found new jobs with this query...
    if (newJobsFromThisQuery.length > 0) {
      console.log(
        `Found ${newJobsFromThisQuery.length} new jobs for "${query}". Stopping search for this run.`
      );
      allNewJobsThisRun = newJobsFromThisQuery; // Set the jobs to be saved
      break; // <-- This is the key: it breaks the `for (const query...` loop
    } else {
      console.log(`No new jobs found for "${query}". Trying next query...`);
    }
    // If no new jobs, the loop continues to the next query
    // --- END OF CHANGE 4 ---
  }

  // --- CHANGE 5: Save files *only* if we found new jobs this run ---
  if (allNewJobsThisRun.length > 0) {
    const allJobs = [...existingJobs, ...allNewJobsThisRun];
    fs.writeFileSync(JOBS_FILE, JSON.stringify(allJobs, null, 2));
    fs.writeFileSync(NEW_JOBS_FILE, JSON.stringify(allNewJobsThisRun, null, 2));

    console.log(
      `--- Run finished. ${allNewJobsThisRun.length} new jobs saved. Total jobs: ${allJobs.length} ---`
    );
  } else {
    console.log("--- Run finished. No new jobs found for any query. ---");
  }
  // --- END OF CHANGE 5 ---

  await browser.close();
}

// Run immediately, then every 20 minutes
scrapeJobs();
setInterval(scrapeJobs, 120 * 60 * 1000);
