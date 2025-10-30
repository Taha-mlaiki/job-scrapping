// src/utils/browser.js
import puppeteer from "puppeteer-extra";
import StealthPlugin from "puppeteer-extra-plugin-stealth";

puppeteer.use(StealthPlugin());

// Load Proxy Credentials
const PROXY_HOST = process.env.PROXY_HOST;
const PROXY_PORT = process.env.PROXY_PORT;
const PROXY_USER = process.env.PROXY_USER;
const PROXY_PASS = process.env.PROXY_PASS;
const proxyServer = `http://${PROXY_HOST}:${PROXY_PORT}`;

const USER_AGENTS = [
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
];

export async function launchBrowser() {
  if (!PROXY_HOST || !PROXY_PORT || !PROXY_USER || !PROXY_PASS) {
    throw new Error("PROXY credentials are not set in .env file. Exiting.");
  }
  console.log("Launching browser with proxy...");
  const browser = await puppeteer.launch({
    headless: false,
    defaultViewport: null,
    args: [
      `--proxy-server=${proxyServer}`,
      "--no-sandbox",
      "--disable-setuid-sandbox",
    ],
  });
  return browser;
}

export async function newPageWithProxy(browser) {
  const page = await browser.newPage();

  const randomUserAgent =
    USER_AGENTS[Math.floor(Math.random() * USER_AGENTS.length)];
  await page.setUserAgent({ userAgent: randomUserAgent });

  await page.authenticate({
    username: PROXY_USER,
    password: PROXY_PASS,
  });
  return page;
}
